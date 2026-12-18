import { formatEventDate } from './dates.js'

// Mandat d'un maire : dates AAAA, AAAA-MM ou AAAA-MM-JJ ; fin vide : toujours en fonction.
export const mandatPeriode = (m) =>
  m.fin ? formatEventDate({ date: m.debut, endDate: m.fin === m.debut ? null : m.fin }) : `depuis ${formatEventDate({ date: m.debut })}`

// Maire en fonction (dernier mandat sans fin), ou null.
export const maireActuel = (maires = []) => maires.findLast((m) => !m.fin) || null

export const MAIRES_SOURCE = 'Listes des maires des articles Wikipédia des communes et « Élections municipales de 2026 en Nouvelle-Calédonie »'

// Présidents successifs d'une province : mandats de la fonction « Présidents de province » dont la précision
// commence par le nom de la province (« province Sud, Les Loyalistes ; réélue le… ») ; parti et note en sont tirés.
const PROVINCE_PREFIX = { nord: 'province Nord', sud: 'province Sud', iles: 'province des îles Loyauté' }
export const LEBLIC_SOURCE = 'Isabelle Leblic, « Chronologie de Kanaky Nouvelle-Calédonie (1774-2018) », Journal de la Société des Océanistes, n° 147, 2018'
export function presidentsProvince(fonctions = [], provinceId) {
  const prefix = PROVINCE_PREFIX[provinceId]
  const f = fonctions.find((x) => x.id === 'presidents-provinces')
  if (!prefix || !f) return []
  return (f.mandats || [])
    .filter((m) => (m.precision || '').startsWith(prefix))
    .map((m) => {
      const [parti, ...notes] = m.precision.slice(prefix.length).replace(/^,\s*/, '').split(' ; ')
      return { ...m, parti: parti || null, note: notes.join(' ; ') || null }
    })
    .sort((a, b) => a.debut.localeCompare(b.debut))
}
// Sources des mandats : la chronologie d'Isabelle Leblic jusqu'en 2018, puis la source de chaque mandat récent,
// et les articles rattachés aux autres provinces qui citent un président de celle-ci (élections de 2026).
export function presidentsSources(mandats = [], fonctions = []) {
  const out = mandats.some((m) => m.page) ? [{ texte: LEBLIC_SOURCE }] : []
  const noms = mandats.map((m) => m.nom.split(' ').at(-1))
  const tous = fonctions.find((x) => x.id === 'presidents-provinces')?.mandats || []
  const add = (m) => m.source && !out.some((s) => s.texte === m.source) && out.push({ texte: m.source, url: m.url })
  for (const m of mandats) if (!m.page) add(m)
  for (const m of tous) if (m.source && noms.some((n) => m.source.includes(n))) add(m)
  return out
}

// Sénateurs coutumiers d'une aire : mandatures { debut, fin, sieges: [[{ nom, depuis }…], […]] }, du site du Sénat coutumier.
export const SENATEURS_SOURCES = [
  { texte: 'Sénat coutumier de la Nouvelle-Calédonie, « Historique »', url: 'https://www.senat-coutumier.nc/le-senat-coutumier/historique' },
  { texte: 'Sénat coutumier de la Nouvelle-Calédonie, « Les sénateurs coutumiers »', url: 'https://www.senat-coutumier.nc/mandature-actuelle/les-senateurs-coutumiers' },
]
export const mandatureEnCours = (m, annee = new Date().getFullYear()) => !!m && m.debut <= annee && annee <= m.fin
// Sénateurs en fonction : dernier titulaire de chaque siège de la mandature en cours.
export const senateursActuels = (mandatures = []) => (mandatureEnCours(mandatures.at(-1)) ? mandatures.at(-1).sieges.map((s) => s.at(-1)) : [])
// « à partir du 22 novembre 2003 », « de 2018 », « d'août 2008 », « de fin 2024 »
export const aPartirDe = (d) => `à partir ${/^\d{1,2}(er)? /.test(d) ? 'du ' : /^[aeiouéè]/i.test(d) ? 'd’' : 'de '}${d}`
