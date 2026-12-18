import { formatEventDate } from './dates.js'

// Mandat d'un maire : dates AAAA, AAAA-MM ou AAAA-MM-JJ ; fin vide : toujours en fonction.
export const mandatPeriode = (m) =>
  m.fin ? formatEventDate({ date: m.debut, endDate: m.fin === m.debut ? null : m.fin }) : `depuis ${formatEventDate({ date: m.debut })}`

// Maire en fonction (dernier mandat sans fin), ou null.
export const maireActuel = (maires = []) => maires.findLast((m) => !m.fin) || null

export const MAIRES_SOURCE = 'Listes des maires des articles Wikipédia des communes et « Élections municipales de 2026 en Nouvelle-Calédonie »'
