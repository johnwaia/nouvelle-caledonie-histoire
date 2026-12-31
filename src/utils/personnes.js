import { mandatPeriode } from './maires.js'
import { acteChef, fonctionChef } from './chefs.js'
import { gouvernementPeriode, gouvernementTitre, mandatureCongres, PROVINCES } from './gouvernements.js'
import { anneeDuMandat } from './camps.js'

/*
 * Personnes citées sur le site sans être des personnages (qui ont leur page) : titulaires des fonctions politiques,
 * maires, sénateurs coutumiers, chefs de tribu et grands chefs, et noms cités en gras (**Nom**) dans les fiches des événements et l'histoire des
 * communes. Chaque personne réunit ses rôles et les fiches qui la citent ; la recherche la trouve par son nom.
 */
const isTitre = (s) => /[.:!?]$/.test(s) // « **Les faits.** » : titre de section, pas un nom
export const nomsCites = (text) => [...new Set([...String(text || '').matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1].trim()).filter((s) => s && !isTitre(s)))]

// Même personne écrite autrement selon les sources (sénat coutumier, gouvernement…) : une seule fiche, au nom retenu.
export const MEMES_PERSONNES = {
  'Eloi Boehe': 'Éloi Boehe',
  'Mickaël Meureureu Gowe': 'Mickaël Meureureu-Gowé',
  'Barnabé Pebou Hamene': 'Barnabé Pébou-Hamène',
  'Georges Mandaoue': 'Georges Mandaoué',
  'Sonia Backes': 'Sonia Backès',
}

export function personnesIndex({ events = [], communes = [], tribus = [], aires = [], fonctions = [], gouvernements = [], congres = [], liens = new Map() }) {
  const map = new Map()
  // portrait : { url, credit, source } du titulaire d'une fonction, d'un maire ou d'un sénateur coutumier
  const get = (nom, wikipedia = null, portrait = null) => {
    const k = MEMES_PERSONNES[String(nom || '').trim()] || String(nom || '').trim()
    if (!k || liens.get(k)?.personnage) return null // personnage du site : sa page le présente déjà
    if (!map.has(k)) map.set(k, { id: k, nom: k, wikipedia: null, portrait: null, fonctions: [], gouvernements: [], congres: [], maires: [], senats: [], chefferies: [], evenements: [], communes: [] })
    const p = map.get(k)
    if (wikipedia && !p.wikipedia) p.wikipedia = wikipedia
    if (portrait?.url && !p.portrait) p.portrait = portrait
    return p
  }
  for (const f of fonctions)
    for (const m of f.mandats || []) get(m.nom, m.wikipedia, m.portrait)?.fonctions.push({ fonction: f.nom, precision: m.precision || '', periode: mandatPeriode(m) })
  for (const g of gouvernements)
    for (const m of g.membres || [])
      get(m.nom, null, m.portrait)?.gouvernements.push({ titre: gouvernementTitre(g), periode: gouvernementPeriode(g), secteurs: m.secteurs || '', note: m.note || '', libelles: [m.parti, m.groupe] })
  for (const c of congres)
    for (const m of c.membres || [])
      get(m.nom, null, m.portrait)?.congres.push({ mandature: mandatureCongres(c), province: PROVINCES[m.province], groupe: m.groupe || '' })
  for (const c of communes)
    for (const m of c.maires || []) get(m.nom, m.wikipedia, m.portrait)?.maires.push({ communeId: c.id, commune: c.nom, periode: mandatPeriode(m), parti: m.parti || '', annee: anneeDuMandat(m) })
  for (const a of aires)
    for (const md of a.senateurs || [])
      for (const s of md.sieges.flat()) get(s.nom, null, s.portrait)?.senats.push({ aireId: a.id, aire: a.nom, periode: `${md.debut}-${md.fin}`, depuis: s.depuis || '' })
  // Chefs de tribu et grands chefs (actes du Sénat coutumier)
  for (const t of tribus)
    for (const c of t.chefs || []) get(c.nom)?.chefferies.push({ tribuId: t.id, lieu: `Tribu ${t.nom} (${t.commune})`, fonction: fonctionChef(c), acte: acteChef(c) })
  for (const co of communes)
    for (const c of co.grandsChefs || []) get(c.nom)?.chefferies.push({ communeId: co.id, lieu: co.nom, fonction: fonctionChef(c), acte: acteChef(c) })
  for (const e of events) for (const n of nomsCites(e.description)) get(n)?.evenements.push({ id: e.id, title: e.title, dateText: e.dateText })
  for (const c of communes) for (const n of nomsCites(c.histoire)) get(n)?.communes.push({ id: c.id, nom: c.nom })
  for (const p of map.values()) p.wikipedia ||= liens.get(p.nom)?.wikipedia || null
  return [...map.values()]
}

// Résumé des rôles d'une personne (sous-titre d'un résultat de recherche).
export function rolesTexte(p) {
  const out = []
  if (p.fonctions.length) out.push([...new Set(p.fonctions.map((f) => f.fonction))].join(', '))
  if (p.gouvernements?.length) out.push(`membre du gouvernement`)
  if (p.congres?.length) out.push(`membre du congrès`)
  if (p.maires.length) out.push(`maire de ${[...new Set(p.maires.map((m) => m.commune))].join(', ')}`)
  if (p.chefferies?.length) out.push(p.chefferies.map((c) => `${c.fonction.replace('Chef de la tribu', 'chef de tribu').replace(/^./, (x) => x.toLowerCase())} (${c.lieu})`).join(', '))
  if (p.senats.length) out.push(`sénateur coutumier (${[...new Set(p.senats.map((s) => s.aire))].join(', ')})`)
  const n = p.evenements.length + p.communes.length
  if (n) out.push(`cité dans ${n} fiche${n > 1 ? 's' : ''}`)
  return out.join(' · ')
}
