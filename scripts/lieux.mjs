// Commune (et tribu) rattachée à chaque événement sur les pages de référencement : `npm run lieux`
// Rattachement déduit du lieu de l'événement, sinon de ses coordonnées (voir database/seo.mjs).
import { DB_FILE, openDb } from '../database/db.mjs'
import { eventPlaces } from '../database/seo.mjs'

const db = openDb(DB_FILE, { readOnly: true })
const list = eventPlaces(db)
db.close()
for (const e of list) {
  const how = e.how === 'coordonnées' ? `coordonnées, ${e.km} km` : e.how || 'aucune commune'
  const tribu = e.tribu ? ` / tribu ${e.tribu}` : ''
  console.log(`${e.id} | ${e.place} → ${e.commune || '—'}${tribu} (${how})`)
}
const none = list.filter((e) => !e.commune).length
console.log(`\n${list.length - none} événements rattachés à une commune, ${none} sans commune (lieu général, hors de l'archipel ou trop loin).`)
