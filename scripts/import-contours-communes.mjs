// Contours des 33 communes (limites communales simplifiées du Gouvernement de la Nouvelle-Calédonie, Géorep,
// Licence Ouverte), enregistrés dans database/kanaky.sqlite (colonne communes.contour, géométrie GeoJSON).
// La carte les trace quand les communes sont affichées.
//
//   node scripts/import-contours-communes.mjs
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const SOURCE =
  'https://services1.arcgis.com/TZcrgU6CIbqWt9Qv/arcgis/rest/services/Limites_administratives_simplifi%C3%A9es/FeatureServer/3/query' +
  '?where=1%3D1&outFields=nom_minus&returnGeometry=true&outSR=4326&geometryPrecision=4&maxAllowableOffset=0.001&f=geojson'
const key = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '')

const res = await fetch(SOURCE, { headers: { 'User-Agent': 'carte-histoire-nc/1.0' } })
if (!res.ok) throw new Error(`Géorep : ${res.status}`)
const { features } = await res.json()

const db = new DatabaseSync(fileURLToPath(new URL('../database/kanaky.sqlite', import.meta.url)))
if (!db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name = ?').get('communes', 'contour')) db.exec('ALTER TABLE communes ADD COLUMN contour TEXT')
const communes = db.prepare('SELECT id, nom FROM communes').all()
const byKey = new Map(communes.map((c) => [key(c.nom), c]))

db.exec('BEGIN')
const done = new Set()
for (const f of features) {
  const c = byKey.get(key(f.properties.nom_minus))
  if (!c) throw new Error(`Commune inconnue : ${f.properties.nom_minus}`)
  db.prepare('UPDATE communes SET contour = ? WHERE id = ?').run(JSON.stringify(f.geometry), c.id)
  done.add(c.id)
}
const missing = communes.filter((c) => !done.has(c.id)).map((c) => c.nom)
if (missing.length) throw new Error(`Sans contour : ${missing.join(', ')}`)
db.exec('COMMIT')
console.log(`${done.size} contours de communes enregistrés`)
