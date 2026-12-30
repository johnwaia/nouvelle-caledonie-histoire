import { mandatPeriode } from './maires.js'

/*
 * Gouvernements de la Nouvelle-Calédonie (depuis 1999), membres du congrès par mandature et sénateurs coutumiers :
 * libellés partagés par le panneau des fonctions politiques, la recherche des personnes et les pages statiques.
 */
export const GOUVERNEMENTS_PAGE = 'gouvernements/'
export const CONGRES_ARCHIVES = 'https://www.congres.nc/lassemblee/histoire/archives-des-mandatures/'

const an = (d) => Number.parseInt(d, 10)
const NOW = new Date().getFullYear()
const couvre = (debut, fin, y) => an(debut) <= y && y <= (fin ? an(fin) : NOW)

// « 1er gouvernement », « 12e gouvernement »
export const gouvernementNumero = (g) => `${g.numero === 1 ? '1er' : `${g.numero}e`} gouvernement`
// « 12e gouvernement (Gouvernement Martin VI) »
export const gouvernementTitre = (g) => (g.nom ? `${gouvernementNumero(g)} (${g.nom})` : gouvernementNumero(g))
// « 16 juin 2011 – 11 mai 2014 », « depuis le 31 juillet 2026 »
export const gouvernementPeriode = (g) => mandatPeriode({ debut: g.debut, fin: g.fin })

export const gouvernementsDe = (gouvernements, y) => (y == null ? [] : gouvernements.filter((g) => couvre(g.debut, g.fin, y)))
export const congresDe = (congres, y) => (y == null ? [] : congres.filter((c) => couvre(c.debut, c.fin, y)))
export const mandatureCongres = (c) => (c.fin ? `${an(c.debut)}-${an(c.fin)}` : `depuis ${an(c.debut)}`)

export const PROVINCES = { sud: 'Province Sud', nord: 'Province Nord', iles: 'Province des îles Loyauté' }
// Membres d'une mandature du congrès, par province (ordre : Sud, Nord, îles Loyauté)
export const parProvince = (membres) =>
  Object.keys(PROVINCES)
    .map((id) => ({ id, nom: PROVINCES[id], membres: membres.filter((m) => m.province === id) }))
    .filter((p) => p.membres.length)

// Sénateurs coutumiers de l'année, par mandature puis par aire : [{ debut, fin, aires: [{ id, nom, senateurs }] }]
export function senatDe(aires, y) {
  if (y == null) return []
  const out = new Map()
  for (const a of aires)
    for (const md of a.senateurs || []) {
      if (!(md.debut <= y && y <= md.fin)) continue
      const k = `${md.debut}-${md.fin}`
      if (!out.has(k)) out.set(k, { debut: md.debut, fin: md.fin, aires: [] })
      out.get(k).aires.push({ id: a.id, nom: a.nom, senateurs: md.sieges.flat() })
    }
  return [...out.values()].sort((a, b) => a.debut - b.debut)
}
