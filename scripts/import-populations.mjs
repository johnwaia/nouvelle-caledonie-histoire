// Population des communes et des provinces aux recensements de 1996, 2004, 2009, 2014, 2019 et 2025
// (tables « commune_populations » et « province_populations », fiches commune et province de la carte).
// Chiffres recopiés du tableau de l'ISEE « Populations aux différents recensements » (données mises à jour
// le 22/07/2025) : populations légales 1996-2019, population de référence 2025.
//   - municipale : personnes qui ont leur résidence habituelle dans la commune ;
//   - totale : population totale « avec doubles comptes » = municipale + population comptée à part
//     (élèves internes, militaires, personnes rattachées à une tribu de la commune mais vivant ailleurs…).
// Poya est partagée entre les provinces Nord et Sud (décret du 26 avril 1989) : les chiffres des provinces
// sont ceux de l'ISEE, pas la somme des communes rattachées à la province dans la base.
//
//   node scripts/import-populations.mjs

import { openDb, transaction } from '../database/db.mjs'

const ANNEES = [1996, 2004, 2009, 2014, 2019, 2025]

// [municipale, totale] pour chaque année de ANNEES
const COMMUNES = {
  "belep": [[923,1270],[930,1231],[895,1480],[843,1601],[867,1719],[686,1552]],
  "boulouparis": [[1591,1748],[2089,2271],[2418,2676],[3005,3300],[3315,3700],[3359,3723]],
  "bourail": [[4243,5433],[4764,5751],[4999,5889],[5444,6448],[5531,6409],[5575,6197]],
  "canala": [[3374,4438],[3512,4673],[3341,5125],[3687,5869],[3701,6028],[3911,6214]],
  "dumbea": [[13888,13919],[18601,18736],[24103,24431],[31812,32290],[35873,36250],[34926,35295]],
  "farino": [[279,279],[459,460],[598,600],[612,636],[712,718],[736,745]],
  "hienghene": [[2208,2902],[2627,3471],[2399,3591],[2483,3897],[2454,3978],[2455,4111]],
  "houailou": [[4332,5851],[4523,6046],[3945,5851],[4240,6273],[3955,6153],[3756,6156]],
  "ile-des-pins": [[1671,2201],[1840,2403],[1969,2803],[1958,2921],[2037,3047],[2050,3181]],
  "kaala-gomen": [[1787,2083],[1881,2173],[1931,2467],[2033,2530],[1803,2353],[2112,2672]],
  "kone": [[4077,4993],[4500,5409],[5199,6416],[7340,8331],[8144,9222],[8048,9182]],
  "koumac": [[2613,3206],[3002,3532],[3690,4134],[4252,4766],[3981,4450],[4272,4759]],
  "la-foa": [[2502,2972],[2903,3394],[3323,3754],[3542,4035],[3552,4024],[3449,3776]],
  "lifou": [[10007,17937],[10320,19243],[8627,21244],[9275,22835],[9195,23153],[9225,23366]],
  "mare": [[6896,10041],[7401,11091],[5417,11500],[5648,12424],[5757,13335],[6284,13963]],
  "moindou": [[568,655],[602,682],[704,823],[709,869],[681,842],[944,1086]],
  "mont-dore": [[20568,21175],[23914,24426],[25683,26183],[27155,27939],[27620,28340],[25303,26186]],
  "noumea": [[75529,77453],[90775,92285],[97579,98806],[99926,101909],[94285,96082],[85976,87454]],
  "ouegoa": [[2034,2558],[2114,2851],[2132,2973],[2360,3198],[2118,2993],[2409,3234]],
  "ouvea": [[3974,6754],[4359,7436],[3392,7984],[3374,8302],[3401,8697],[3162,8633]],
  "paita": [[7780,8643],[11941,12904],[16358,17203],[20616,21583],[24563,25451],[27609,28410]],
  "poindimie": [[4340,5237],[4808,5869],[4818,6242],[4868,6358],[5006,6652],[4613,6379]],
  "ponerihouen": [[2691,3611],[2726,3812],[2384,3960],[2370,4153],[2420,4391],[2332,4392]],
  "pouebo": [[2352,3203],[2381,3289],[2416,3824],[2452,4036],[2144,3816],[2292,4033]],
  "pouembout": [[1188,1364],[1470,1674],[2078,2282],[2591,2872],[2752,3289],[3062,3549]],
  "poum": [[1320,1696],[1390,1846],[1388,1973],[1463,2069],[1435,2115],[1597,2369]],
  "poya": [[2522,2748],[2600,2860],[2648,3077],[3036,3541],[2802,3384],[2962,3524]],
  "sarramea": [[486,669],[610,817],[636,853],[584,856],[572,929],[581,844]],
  "thio": [[2614,2905],[2743,3111],[2629,3140],[2643,3287],[2524,3384],[2581,3407]],
  "touho": [[2233,3039],[2274,3004],[2247,3163],[2087,3112],[2380,3503],[2284,3302]],
  "voh": [[1942,2326],[2240,2694],[2408,3038],[3160,3813],[2856,3610],[3122,3767]],
  "yate": [[1554,1980],[1843,2336],[1881,2564],[1747,2683],[1667,2694],[1588,2775]],
  "kouaoua": [[1524,1739],[1586,1840],[1345,1733],[1452,1859],[1304,1830],[1335,1783]],
}
const PROVINCES = {
  iles: [[20877, 34732], [22080, 37770], [17436, 40728], [18297, 43561], [18353, 45185], [18671, 45962]],
  nord: [[41366, 52170], [44442, 56152], [45137, 61199], [50487, 68045], [49910, 69274], [50947, 70675]],
  sud: [[133367, 140126], [163206, 169698], [183007, 189855], [199983, 208989], [203144, 212082], [194978, 203382]],
}
// Totaux de la Nouvelle-Calédonie (contrôle)
const TOTAL = [[195610, 227028], [229728, 263620], [245580, 291782], [268767, 320595], [271407, 326541], [264596, 320019]]

ANNEES.forEach((annee, i) => {
  for (const [nom, table] of [['communes', COMMUNES], ['provinces', PROVINCES]]) {
    for (const k of [0, 1]) {
      const sum = Object.values(table).reduce((s, rows) => s + rows[i][k], 0)
      if (sum !== TOTAL[i][k]) throw new Error(`${annee} : la somme des ${nom} (${sum}) ne donne pas le total (${TOTAL[i][k]})`)
    }
  }
})

const db = openDb()
db.exec(`
CREATE TABLE IF NOT EXISTS commune_populations (
  commune_id TEXT NOT NULL REFERENCES communes(id),
  annee      INTEGER NOT NULL,
  municipale INTEGER NOT NULL,
  totale     INTEGER NOT NULL,
  PRIMARY KEY (commune_id, annee)
) STRICT;
CREATE TABLE IF NOT EXISTS province_populations (
  province_id TEXT NOT NULL REFERENCES provinces(id),
  annee       INTEGER NOT NULL,
  municipale  INTEGER NOT NULL,
  totale      INTEGER NOT NULL,
  PRIMARY KEY (province_id, annee)
) STRICT;`)

const ids = new Set(db.prepare('SELECT id FROM communes').all().map((r) => r.id))
const missing = [...ids].filter((id) => !COMMUNES[id])
if (missing.length || Object.keys(COMMUNES).some((id) => !ids.has(id))) throw new Error('communes à revoir : ' + missing.join(', '))

transaction(db, () => {
  for (const [table, key, data] of [['commune_populations', 'commune_id', COMMUNES], ['province_populations', 'province_id', PROVINCES]]) {
    db.exec(`DELETE FROM ${table}`)
    const insert = db.prepare(`INSERT INTO ${table} (${key}, annee, municipale, totale) VALUES (?, ?, ?, ?)`)
    for (const [id, rows] of Object.entries(data)) rows.forEach(([m, t], i) => insert.run(id, ANNEES[i], m, t))
  }
})
const n = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n
console.log(`${n('commune_populations')} chiffres de communes, ${n('province_populations')} chiffres de provinces`)
db.close()
