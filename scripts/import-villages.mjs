// Villages et hameaux de database/kanaky.sqlite (table « villages », bouton « Carte » → « Villages et hameaux »),
// à partir de la couche officielle « Localités et zones bâties » (Gouvernement de la Nouvelle-Calédonie /
// D.I.T.T.T.), la même que pour les tribus :
//   - type VILLE : villes et villages (chefs-lieux des communes, Ouaco, Népoui, Tontouta…) ;
//   - type LDH (lieu-dit habité) : hameaux.
// Ne sont pas repris : les tribus (calque « Tribus »), les quartiers de Nouméa, et parmi les lieux-dits
// les lotissements, morcellements, zones d'activité, sites industriels, bases-vie, hôtels, îlots…
//
//   node scripts/import-villages.mjs

import { openDb, reader, transaction } from '../database/db.mjs'
import { readAll } from '../src/db/read.js'
import { distanceKm, norm } from '../src/utils/rattachement.js'

const SERVICE =
  'https://services1.arcgis.com/TZcrgU6CIbqWt9Qv/arcgis/rest/services/LOCALITES_ET_ZONES_BATIES/FeatureServer/0/query'

// Lieux-dits habités qui ne sont ni des villages ni des hameaux
const NOT_HAMLET =
  /^(lmt|mllt|zac|ziza|zico|zipad)\b|lotissement|site industriel|base vie|h[oô]tel|golf|camp militaire|champ de course|^c\.a\.p|^il[oô]t|sanatarium|^anc\. |^chez /i

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim() || null
const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
// Chefs-lieux qui ne portent pas le nom de leur commune (le point « Maré » de la couche est Tadine)
const CHEFS_LIEUX = { lifou: 'Wé', belep: 'Waala', mare: 'Tadine' }
const RENAME = { 'mare/Maré': 'Tadine' }
// « POINDIMIE » → nom de la commune tel qu'il est écrit dans la base (« Poindimié »)
const COMMUNE_FIX = { houailou: 'houaïlou', 'ile des pins': 'île des pins' }

const db = openDb()
const data = readAll(reader(db))
const communeByName = new Map(data.communes.map((c) => [norm(c.nom), c]))
const communeOf = (name) => communeByName.get(norm(COMMUNE_FIX[norm(name)] || name))

const url = SERVICE + '?' + new URLSearchParams({ where: "type IN ('VILLE','LDH')", outFields: '*', outSR: '4326', resultRecordCount: '2000', f: 'json' })
const res = await fetch(url, { headers: { 'User-Agent': 'carte-histoire-nc/1.0' } })
if (!res.ok) throw new Error(`HTTP ${res.status}`)
const json = await res.json()
if (json.exceededTransferLimit) throw new Error('trop de lieux pour une seule requête')

const rows = []
const skipped = { filtre: [], tribu: [], doublon: [] }
// Tribu de même nom à moins de 3 km : le lieu-dit est la tribu elle-même (déjà sur la carte) ;
// les villages, eux, restent (Poindimié, Sarraméa : le village et la tribu portent le même nom)
const isTribu = (nom, coords) =>
  data.tribus.some((t) => distanceKm(coords, t.coords) < 3 && [t.nom, t.nomLocal].filter(Boolean).some((n) => norm(n) === norm(nom)))

for (const f of json.features) {
  const p = f.attributes
  const coords = [+f.geometry.y.toFixed(5), +f.geometry.x.toFixed(5)]
  const commune = communeOf(p.commune)
  if (!commune) throw new Error(`commune inconnue : ${p.commune}`)
  let nom = clean(p.nom_offici)
  const type = p.type === 'VILLE' ? 'village' : 'hameau'
  if (type === 'hameau' && NOT_HAMLET.test(nom)) {
    skipped.filtre.push(nom)
    continue
  }
  // Noms en capitales : ceux des chefs-lieux, écrits comme leur commune
  nom = RENAME[`${commune.id}/${nom}`] || nom
  const chefLieu = (nom === nom.toUpperCase() && communeOf(nom)?.id === commune.id) || CHEFS_LIEUX[commune.id] === nom
  if (chefLieu && nom === nom.toUpperCase()) nom = commune.nom
  else if (nom === nom.toUpperCase()) nom = nom.charAt(0) + nom.slice(1).toLowerCase()
  nom = nom.replace(/^St /, 'Saint-').replace(/^Ste /, 'Sainte-').replace(/ - /g, '-')
  if (type === 'hameau' && isTribu(nom, coords)) {
    skipped.tribu.push(`${nom} (${commune.nom})`)
    continue
  }
  if (rows.some((r) => norm(r.nom) === norm(nom) && distanceKm(r.coords, coords) < 2)) {
    skipped.doublon.push(`${nom} (${commune.nom})`)
    continue
  }
  const local = clean(p.nom_local)
  rows.push({ nom, nomLocal: local && norm(local) !== norm(nom) ? local : null, type, chefLieu, commune, coords })
}

// Identifiants : nom-commune, numérotés en cas d'homonymes dans une même commune
const ids = new Map()
for (const r of rows) {
  const base = `${slug(r.nom)}-${r.commune.id}`
  const n = (ids.get(base) || 0) + 1
  ids.set(base, n)
  r.id = n > 1 ? `${base}-${n}` : base
}

db.exec(`CREATE TABLE IF NOT EXISTS villages (
  id         TEXT PRIMARY KEY,
  nom        TEXT NOT NULL,
  nom_local  TEXT,
  type       TEXT NOT NULL CHECK (type IN ('village', 'hameau')),
  chef_lieu  INTEGER NOT NULL DEFAULT 0 CHECK (chef_lieu IN (0, 1)),
  commune_id TEXT NOT NULL REFERENCES communes(id),
  lat        REAL NOT NULL,
  lon        REAL NOT NULL
) STRICT`)
transaction(db, () => {
  db.exec('DELETE FROM villages')
  const insert = db.prepare('INSERT INTO villages (id, nom, nom_local, type, chef_lieu, commune_id, lat, lon) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  for (const r of rows) insert.run(r.id, r.nom, r.nomLocal, r.type, r.chefLieu ? 1 : 0, r.commune.id, ...r.coords)
})
db.close()
console.log(`${rows.filter((r) => r.type === 'village').length} villes et villages, ${rows.filter((r) => r.type === 'hameau').length} hameaux écrits`)
for (const [k, list] of Object.entries(skipped)) console.log(`écartés (${k}, ${list.length}) : ${list.join(', ')}`)
