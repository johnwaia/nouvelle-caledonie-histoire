/*
 * Rattachement des événements aux lieux : commune, puis tribus.
 * La base ne relie pas un événement à une commune ni à une tribu : on le déduit de son lieu, de son texte
 * et de ses coordonnées. Partagé par la carte (fiche d'une tribu) et les pages statiques (database/seo.mjs) :
 * un événement ajouté à la frise apparaît ainsi tout seul dans l'histoire des tribus qu'il concerne.
 */

// Minuscules sans accents, tirets et apostrophes remplacés par des espaces.
export const norm = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[-'’]/g, ' ')
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
// Nom entier (pas une partie de mot), dans un texte passé par norm().
export const wordRe = (name) => new RegExp(`(^|[^a-z0-9])${escapeRegExp(name)}([^a-z0-9]|$)`, 'g')

export function distanceKm([lat1, lon1], [lat2, lon2]) {
  const rad = Math.PI / 180
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(a))
}

/* ---------- Commune ---------- */
// On cherche le nom de la commune (ou un autre nom usuel) dans le lieu de l'événement, sinon on prend
// la commune la plus proche de ses coordonnées. Un lieu général (« Nouvelle-Calédonie », « Grande Terre »,
// « lagons »…) n'est rattaché à aucune commune.
const ALIASES = {
  'ile-des-pins': ['kunie'],
  lifou: ['drehu', 'dehu'],
  mare: ['nengone'],
  ouvea: ['iaai'],
  noumea: ['ducos', 'nouville'],
}
const MAX_KM = 30
// Lieu général : l'un de ces noms n'importe où, ou « îles Loyauté » en fin de lieu.
const GENERAL = /(?:nouvelle caledonie|grande terre|lagons)|(?:iles loyaute$)/

export function communeOfEvent(e, communes) {
  const place = norm(e.place)
  let found = null
  for (const c of communes) {
    for (const name of [c.nom, ...(ALIASES[c.id] || [])]) {
      // Première commune nommée : « Mont-Dore, près de Nouméa », « Région de Koné et Hienghène ».
      const m = wordRe(norm(name)).exec(place)
      if (m && (!found || m.index < found.at)) found = { commune: c, at: m.index, how: 'nom' }
    }
  }
  if (found) return found
  if (!e.coords || GENERAL.test(place)) return null
  const near = communes
    .filter((c) => c.coords)
    .map((c) => ({ commune: c, km: distanceKm(e.coords, c.coords) }))
    .sort((a, b) => a.km - b.km)[0]
  return near && near.km <= MAX_KM ? { commune: near.commune, how: 'coordonnées', km: Math.round(near.km) } : null
}

/* ---------- Tribus ---------- */
// Un événement concerne une tribu :
//  - s'il a lieu dans sa commune et que son lieu, son titre ou son texte nomme la tribu (sauf si la tribu
//    porte le nom de la commune : « Poindimié » désigne alors la commune) ;
//  - où qu'il soit, si son texte dit « tribu de X » (ou « tribu X ») et qu'une seule tribu porte ce nom.
const tribuNames = (t) => [...new Set([t.nom, t.nomLocal].filter(Boolean).map(norm))].filter((n) => n.trim().length >= 3)

export function linkEventsToTribus(events, tribus, communes) {
  const communeOfTribu = new Map(communes.map((c) => [c.nom, c.id]))
  const byCommune = new Map()
  const homonyms = new Map() // nom → nombre de tribus qui le portent
  for (const t of tribus) {
    const cid = communeOfTribu.get(t.commune)
    if (!byCommune.has(cid)) byCommune.set(cid, [])
    byCommune.get(cid).push(t)
    for (const n of tribuNames(t)) homonyms.set(n, (homonyms.get(n) || 0) + 1)
  }
  const links = new Map(tribus.map((t) => [t.id, []]))
  for (const e of events) {
    const commune = communeOfEvent(e, communes)?.commune
    const text = norm(`${e.place} ${e.title} ${e.description || ''}`)
    const found = new Set()
    for (const t of commune ? byCommune.get(commune.id) || [] : []) {
      if (tribuNames(t).some((n) => n !== norm(commune.nom) && wordRe(n).test(text))) found.add(t)
    }
    for (const t of tribus) {
      if (found.has(t)) continue
      const named = tribuNames(t).some((n) => homonyms.get(n) === 1 && new RegExp(`(^|[^a-z0-9])tribus? (de |d |du )?${escapeRegExp(n)}([^a-z0-9]|$)`).test(text))
      if (named) found.add(t)
    }
    for (const t of found) links.get(t.id).push(e.id)
  }
  return links
}

/* ---------- Villages et hameaux ---------- */
// Événements d'un village ou d'un hameau : dans sa commune, son nom figure dans le lieu ou le titre
// (« Ouaco, Kaala-Gomen »). Un chef-lieu qui porte le nom de sa commune n'en a pas : la fiche de la commune
// présente déjà ses événements.
export function eventsOfVillage(v, events, communes) {
  const name = norm(v.nom)
  if (name.trim().length < 3 || name === norm(v.commune)) return []
  const re = wordRe(name)
  return events.filter((e) => {
    if (communeOfEvent(e, communes)?.commune.nom !== v.commune) return false
    re.lastIndex = 0
    return re.test(norm(`${e.place} ${e.title}`))
  })
}
