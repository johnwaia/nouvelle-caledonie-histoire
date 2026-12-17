// Vérifie database/kanaky.sqlite avant publication : `npm run check-data`
import { openDb, reader, DB_FILE, unsafeSvg } from '../database/db.mjs'
import { checkCategory, checkCommune, checkEvent, checkFonction, checkImage, checkPeriod, checkPersonnage, checkTribu, checkZone } from '../src/db/checks.js'
import { readAll } from '../src/db/read.js'

const db = openDb(DB_FILE, { readOnly: true })
const errors = []
const warnings = []

for (const row of db.prepare('PRAGMA integrity_check').all()) if (row.integrity_check !== 'ok') errors.push(`base : ${row.integrity_check}`)
for (const row of db.prepare('PRAGMA foreign_key_check').all()) errors.push(`base : lien cassé dans ${row.table} vers ${row.parent}`)
for (const { id } of db.prepare("SELECT id FROM images WHERE id NOT LIKE 'http%' AND id NOT IN (SELECT image_id FROM image_data)").all()) {
  errors.push(`image ${id} : contenu absent de la base`)
}
// Un SVG publié avec le site doit se limiter au sous-ensemble sûr du format (voir src/db/svg.js).
for (const { image_id, data } of db.prepare("SELECT image_id, data FROM image_data WHERE image_id LIKE '%.svg'").all()) {
  const danger = unsafeSvg(data)
  if (danger) errors.push(`image ${image_id} : SVG refusé (${danger})`)
}
// Toutes les images (y compris portraits et logos, hors fiches) : adresse et page d'origine.
for (const { id, source } of db.prepare('SELECT id, source FROM images').all()) {
  const r = checkImage({ url: id, source })
  for (const m of r.errors) errors.push(`image ${id} : ${m}`)
  for (const m of r.warnings) warnings.push(`image ${id} : ${m}`)
}

const data = readAll(reader(db))
const total = (table) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n
const images = total('image_data')
const tribuTotal = total('tribus')
db.close()

function check(name, list, rule) {
  for (const item of list) {
    const r = rule(item)
    for (const m of r.errors) errors.push(`${name} ${item.id} : ${m}`)
    for (const m of r.warnings) warnings.push(`${name} ${item.id} : ${m}`)
  }
}
const categories = Object.entries(data.categories).map(([id, c]) => ({ id, ...c }))
check('catégorie', categories, checkCategory)
check('période', data.periods, checkPeriod)
check('événement', data.events, checkEvent)
check('tribu', data.tribus, checkTribu)
check('commune', data.communes, checkCommune)
check('aire', data.aires.features.map((f) => f.properties), checkZone)
check('province', data.provinces.features.map((f) => f.properties), checkZone)
check('fonction', data.fonctions, checkFonction)
check('personnage', data.personnages, checkPersonnage)
// Coïncidence : au moins deux événements, bouton à l'année du plus récent
const yearOf = new Map(data.events.map((e) => [e.id, Number.parseInt(e.date, 10)]))
for (const c of data.coincidences) {
  if (!c.titre?.trim() || !c.texte?.trim()) errors.push(`coïncidence ${c.id} : titre et texte obligatoires`)
  if (c.evenements.length < 2) errors.push(`coïncidence ${c.id} : au moins deux événements`)
  const last = Math.max(...c.evenements.map((id) => yearOf.get(id) ?? -Infinity))
  if (c.evenements.length >= 2 && last !== c.annee) errors.push(`coïncidence ${c.id} : année ${c.annee}, mais l'événement le plus récent date de ${last}`)
}
if (!data.events.length) errors.push('aucun événement')
if (data.tribus.length !== tribuTotal) errors.push('des tribus ne sont rattachées à aucune commune ou aire')

warnings.forEach((w) => console.warn(`⚠ ${w}`))
if (errors.length) {
  errors.forEach((e) => console.error(`✖ ${e}`))
  console.error(`\n${errors.length} erreur(s) — à corriger avant de publier (npm run admin).`)
  process.exit(1)
}
console.log(
  `✔ ${data.events.length} événements, ${categories.length} catégories, ${data.periods.length} périodes, ` +
    `${data.tribus.length} tribus, ${data.communes.length} communes, ${data.fonctions.length} fonctions politiques, ${images} images en base.`,
)
