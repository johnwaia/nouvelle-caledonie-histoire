// Portraits des titulaires des fonctions politiques (fenêtre « Fonctions politiques », présidents de province),
// des maires et des sénateurs coutumiers : image libre de la page Wikipédia de chaque personne (Wikimedia,
// licence libre uniquement), avec son auteur et sa licence. Les personnes déjà illustrées sont sautées.
// Les personnages du site gardent le portrait de leur fiche ; les autres personnes sans image libre, une initiale.
//
//   node scripts/import-portraits.mjs
//
// Enregistre une miniature par personne (table images, image_data) et le lien nom → image (table portraits).
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const UA = { 'User-Agent': 'carte-histoire-nc/1.0' }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()

async function api(host, params) {
  const url = `https://${host}/w/api.php?` + new URLSearchParams({ format: 'json', formatversion: '2', ...params })
  for (let i = 0; i < 4; i++) {
    const res = await fetch(url, { headers: UA })
    if (res.ok) return res.json()
    await wait(2000 * (i + 1))
  }
  throw new Error(`${host} : échec`)
}

const db = new DatabaseSync(fileURLToPath(new URL('../database/kanaky.sqlite', import.meta.url)))
db.exec(`CREATE TABLE IF NOT EXISTS portraits (
  nom      TEXT PRIMARY KEY, -- nom tel qu'il figure dans les mandats
  image_id TEXT NOT NULL REFERENCES images(id) ON DELETE CASCADE
) STRICT`)

// Personnes à illustrer : titulaires, maires et sénateurs coutumiers avec une page Wikipédia (leur fiche ou
// noms_liens), hors personnages du site et personnes qui ont déjà un portrait.
const personnages = new Set(db.prepare('SELECT nom FROM personnages').all().map((r) => r.nom))
const liens = new Map(db.prepare('SELECT nom, personnage_id, wikipedia FROM noms_liens').all().map((r) => [r.nom, r]))
const dejaFaits = new Set(db.prepare('SELECT nom FROM portraits').all().map((r) => r.nom))
const existe = (t) => db.prepare("SELECT 1 FROM sqlite_master WHERE name = ?").get(t)
const personnes = [
  ...db.prepare('SELECT nom, wikipedia FROM mandats').all(),
  ...(existe('maires') ? db.prepare('SELECT nom, wikipedia FROM maires').all() : []),
  ...(existe('senateurs_coutumiers') ? db.prepare('SELECT DISTINCT nom, NULL AS wikipedia FROM senateurs_coutumiers').all() : []),
]
const pages = new Map()
for (const { nom, wikipedia } of personnes) {
  if (pages.has(nom) || dejaFaits.has(nom) || personnages.has(nom) || liens.get(nom)?.personnage_id) continue
  const url = wikipedia || liens.get(nom)?.wikipedia
  const m = url?.match(/^https:\/\/fr\.wikipedia\.org\/wiki\/(.+)$/)
  if (m) pages.set(nom, decodeURIComponent(m[1]).replace(/_/g, ' '))
}
console.log(`${pages.size} personnes avec une page Wikipédia`)

// 1. Image libre de chaque page (pilicense=free : jamais d'image non libre)
const fichiers = new Map() // nom → titre du fichier
const entries = [...pages]
for (let i = 0; i < entries.length; i += 40) {
  const lot = entries.slice(i, i + 40)
  const r = await api('fr.wikipedia.org', { action: 'query', prop: 'pageimages', piprop: 'name', pilicense: 'free', redirects: '1', titles: lot.map(([, t]) => t).join('|') })
  const alias = new Map()
  for (const n of [...(r.query.normalized || []), ...(r.query.redirects || [])]) alias.set(n.to, n.from)
  const original = (t) => {
    let x = t
    while (alias.has(x)) x = alias.get(x)
    return x
  }
  for (const p of r.query.pages || []) {
    if (!p.pageimage) continue
    for (const [nom, titre] of lot) if (titre === original(p.title) || titre === p.title) fichiers.set(nom, p.pageimage)
  }
  await wait(1000)
}
console.log(`${fichiers.size} images libres trouvées`)

// 2. Auteur, licence et miniature (Commons, ou fichier libre de Wikipédia) : informations par lots de 50
const infos = new Map() // titre du fichier → imageinfo
const titres = [...new Set(fichiers.values())]
for (const host of ['commons.wikimedia.org', 'fr.wikipedia.org']) {
  const restants = titres.filter((t) => !infos.has(t))
  for (let i = 0; i < restants.length; i += 50) {
    const lot = restants.slice(i, i + 50)
    const r = await api(host, { action: 'query', prop: 'imageinfo', iiprop: 'url|extmetadata|mime', iiurlwidth: '160', titles: lot.map((t) => `File:${t}`).join('|') })
    const alias = new Map((r.query.normalized || []).map((x) => [x.to, x.from]))
    for (const p of r.query.pages || []) {
      const info = p.imageinfo?.[0]
      if (info) infos.set((alias.get(p.title) || p.title).replace(/^File:/, ''), info)
    }
    await wait(3000)
  }
}
let n = 0
db.exec('BEGIN')
for (const [nom, fichier] of fichiers) {
  const info = infos.get(fichier) || infos.get(fichier.replace(/_/g, ' '))
  const meta = info?.extmetadata || {}
  const licence = strip(meta.LicenseShortName?.value)
  if (!info?.thumburl || !licence || /non[- ]?free|fair use/i.test(licence + (meta.UsageTerms?.value || ''))) {
    console.log('sans licence libre lisible :', nom)
    continue
  }
  let res = null
  for (let i = 0; i < 4; i++) {
    res = await fetch(info.thumburl, { headers: UA })
    if (res.ok) break
    await wait(5000 * (i + 1))
  }
  if (!res.ok) {
    console.log('miniature indisponible :', nom, res.status)
    continue
  }
  const mime = res.headers.get('content-type')?.split(';')[0] || 'image/jpeg'
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[mime]
  if (!ext) continue
  const auteur = strip(meta.Artist?.value).replace(/(Unknown author)+/gi, '').trim() || 'Auteur inconnu'
  const credit = `${auteur}, ${licence.replace(/^Public domain$/i, 'domaine public')}, via Wikimedia Commons`
  const id = `images/portraits/${slug(nom)}.${ext}`
  db.prepare('INSERT OR REPLACE INTO images (id, credit, source) VALUES (?, ?, ?)').run(id, credit, info.descriptionurl)
  db.prepare('INSERT OR REPLACE INTO image_data (image_id, mime, data) VALUES (?, ?, ?)').run(id, mime, new Uint8Array(await res.arrayBuffer()))
  db.prepare('INSERT OR REPLACE INTO portraits (nom, image_id) VALUES (?, ?)').run(nom, id)
  n++
  await wait(1500)
}
db.exec('COMMIT')
console.log(`${n} portraits enregistrés`)
