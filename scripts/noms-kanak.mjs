// Noms kanak des communes (colonnes « nom_kanak » et « nom_kanak_source » de la table communes) :
//   - IRD : J.-C. Gay, « La Nouvelle-Calédonie, un destin peu commun », IRD Éditions, 2014, index des lieux
//     (nom des communes « en français et en langue kanak ») ;
//   - Province Nord : page « Découvrir le Nord » (carte des communes, nom en langue entre parenthèses) ;
//   - DITTT : couche officielle « Localités et zones bâties » (nom en langue du chef-lieu), pour Koumac.
// Pour les communes du Nord, les deux premières sources concordent (à l'orthographe près ; la forme de l'IRD est retenue).
// Ouégoa n'a pas de nom kanak dans ces sources : la colonne reste vide.
// Tribus et villages : nom en langue de la couche officielle (scripts/import-tribus.mjs, import-villages.mjs).
//
//   node scripts/noms-kanak.mjs

import { openDb, transaction } from '../database/db.mjs'

const IRD = 'J.-C. Gay, La Nouvelle-Calédonie, un destin peu commun, IRD Éditions, 2014 (index des lieux)|https://books.openedition.org/irdeditions/34167'
const NORD = 'Province Nord, « Découvrir le Nord » (carte des communes)|https://www.province-nord.nc/decouvrir-nord'
const DITTT = 'Gouvernement de la Nouvelle-Calédonie (DITTT), couche « Localités et zones bâties » : nom en langue du chef-lieu|https://georep.nc'

const NOMS = {
  belep: ['Dau Ar', IRD],
  boulouparis: ['Berepwari', IRD],
  bourail: ['Burhai', IRD],
  canala: ['Xârâcùù', NORD],
  dumbea: ['Drubea', IRD],
  farino: ['Udi Pwé', IRD],
  hienghene: ['Hyehen', IRD],
  houailou: ['Waa Wi Luu', IRD],
  'ile-des-pins': ['Kwényi', IRD],
  'kaala-gomen': ['Bwapanu', NORD],
  kone: ['Koohnê', IRD],
  kouaoua: ['Kaa Wi Paa', IRD],
  koumac: ['Kumak', DITTT],
  'la-foa': ['Foha', IRD],
  lifou: ['Drehu', IRD],
  mare: ['Nengone', IRD],
  moindou: ['Mwârhuu', IRD],
  'mont-dore': ['Murare', IRD],
  noumea: ['Numea', IRD],
  ouvea: ['Iaai', IRD],
  paita: ['Pöita', IRD],
  poindimie: ['Pwêêdi Wiimîâ', IRD],
  ponerihouen: ['Pwäräiriwâ', IRD],
  pouebo: ['Pweevo', IRD],
  pouembout: ['Pwëbuu', IRD],
  poum: ['Pum', NORD],
  poya: ['Nèkö', IRD],
  sarramea: ['Xûâ Chârâmèa', IRD],
  thio: ['Cöö', IRD],
  touho: ['Tuo-Cèmuhî', IRD],
  voh: ['Vook', IRD],
  yate: ['Yatré', IRD],
}
const db = openDb()
const cols = db.prepare("SELECT name FROM pragma_table_info('communes')").all().map((r) => r.name)
transaction(db, () => {
  if (!cols.includes('nom_kanak')) db.exec('ALTER TABLE communes ADD COLUMN nom_kanak TEXT')
  if (!cols.includes('nom_kanak_source')) db.exec('ALTER TABLE communes ADD COLUMN nom_kanak_source TEXT')
  const set = db.prepare('UPDATE communes SET nom_kanak = ?, nom_kanak_source = ? WHERE id = ?')
  for (const [id, [nom, source]] of Object.entries(NOMS)) if (set.run(nom, source, id).changes !== 1) throw new Error('commune inconnue : ' + id)
})
console.log(db.prepare('SELECT count(nom_kanak) AS n FROM communes').get().n, 'communes avec un nom kanak')
db.close()
