// Mines et usines métallurgiques de database/kanaky.sqlite (table « mines »), à partir de la couche
// « Exploitation minière » de la DIMENC (centres miniers autorisés ou en fermeture, usines), Licence Ouverte.
// Source à citer : Gouvernement de la Nouvelle-Calédonie / DIMENC / SMC.
//
//   node scripts/import-mines.mjs

import { openDb, transaction } from '../database/db.mjs'

const SERVICE = 'https://services1.arcgis.com/TZcrgU6CIbqWt9Qv/arcgis/rest/services/Exploitation_mini%C3%A8re_v2_vue/FeatureServer'

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim() || null
const slug = (s) => clean(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
// Les noms des sites sont en capitales dans la couche : « NAKETY PLATEAU » → « Nakety Plateau » ;
// sigles (RDO, SGM 29, PB2…) conservés, petits mots en minuscules (« Étoile du Nord »).
const ACRONYMS = new Set(['RDO', 'SGM', 'SMMO', 'PB2', 'NIGL'])
const SMALL = new Set(['du', 'de', 'des', 'et', 'la', 'le'])
const title = (s) =>
  clean(s)
    ?.replace(/^ETOILE/, 'ÉTOILE')
    .split(/(\s+|-)/)
    .map((w, i) => {
      if (/^(\s+|-)$/.test(w) || ACRONYMS.has(w) || /\d/.test(w)) return w
      const low = w.toLowerCase()
      return i && SMALL.has(low) ? low : low.charAt(0).toUpperCase() + low.slice(1)
    })
    .join('')
const coords = (f) => [+f.geometry.coordinates[1].toFixed(5), +f.geometry.coordinates[0].toFixed(5)]

async function layer(id) {
  const res = await fetch(`${SERVICE}/${id}/query?where=1%3D1&outFields=*&outSR=4326&f=geojson`)
  if (!res.ok) throw new Error(`couche ${id} : HTTP ${res.status}`)
  return (await res.json()).features
}

const rows = []
for (const f of await layer(0)) {
  const p = f.properties
  const nom = title(p.SITE_MINIE)
  rows.push({
    id: 'centre-' + slug(nom),
    type: 'centre',
    nom,
    massif: clean(p.MASSIF_MIN),
    commune: clean(p.COMMUNE)?.replace('Houailou', 'Houaïlou'),
    titulaire: clean(p.TITULAIRE),
    sigle: clean(p.TITULAIRE_),
    sous_traitant: clean(p.TACHERON),
    statut: clean(p.TYPE_AUTOR) === 'Fermeture' ? 'fermeture' : 'exploitation',
    procede: null,
    depuis: null,
    coords: coords(f),
  })
}
// Nom complet des sociétés des usines (la couche des usines ne donne que leur sigle)
const NAMES = Object.fromEntries(rows.map((r) => [r.sigle, r.titulaire]))
for (const f of await layer(1)) {
  const p = f.properties
  rows.push({
    id: 'usine-' + slug(p.SITE),
    type: 'usine',
    nom: clean(p.SITE),
    massif: null,
    commune: null,
    titulaire: NAMES[clean(p.SOCIETE)] || null,
    sigle: clean(p.SOCIETE),
    sous_traitant: null,
    statut: clean(p.ETAT)?.replace(/^A l'/, 'À l’'),
    procede: clean(p.PROCEDE),
    depuis: p.DATE_MISE_ || null,
    coords: coords(f),
  })
}

const db = openDb()
db.exec(`CREATE TABLE IF NOT EXISTS mines (
  id            TEXT PRIMARY KEY,
  type          TEXT NOT NULL CHECK (type IN ('centre', 'usine')),
  nom           TEXT NOT NULL,
  massif        TEXT,
  commune       TEXT,
  titulaire     TEXT,
  sigle         TEXT,
  sous_traitant TEXT,
  statut        TEXT NOT NULL,
  procede       TEXT,
  depuis        INTEGER,
  lat           REAL NOT NULL,
  lon           REAL NOT NULL
) STRICT`)
transaction(db, () => {
  db.exec('DELETE FROM mines')
  const insert = db.prepare(
    'INSERT INTO mines (id, type, nom, massif, commune, titulaire, sigle, sous_traitant, statut, procede, depuis, lat, lon) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
  for (const r of rows) insert.run(r.id, r.type, r.nom, r.massif, r.commune, r.titulaire, r.sigle, r.sous_traitant, r.statut, r.procede, r.depuis, ...r.coords)
})
db.close()
console.log(`${rows.filter((r) => r.type === 'centre').length} centres miniers et ${rows.filter((r) => r.type === 'usine').length} usines écrits`)
