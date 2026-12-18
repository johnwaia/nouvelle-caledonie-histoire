import { personnagePath } from './pages.js'

/*
 * Noms de personnes cités dans les textes (**Nom**), maires et titulaires des fonctions : un personnage du site
 * renvoie vers sa page (biographie), les autres personnes vers leur page Wikipédia quand elle existe
 * (table noms_liens). Partagé par la carte et les pages statiques (database/seo.mjs).
 */
export function makeLiens(personnages = [], noms = []) {
  const map = new Map()
  for (const p of personnages) map.set(p.nom, { personnage: p.id })
  for (const n of noms) map.set(n.nom, n.personnage ? { personnage: n.personnage } : { wikipedia: n.wikipedia })
  return map
}

// Lien d'un nom : { href, externe } ou null. root : chemin de la page vers la racine du site ;
// self : personnage de la page affichée (pas de lien vers elle-même) ; wikipedia : page connue par ailleurs
// (maire, titulaire d'une fonction), utilisée si la personne n'a pas de page sur le site.
export function lienNom(map, nom, { root = '', self = null, wikipedia = null } = {}) {
  const l = map?.get(String(nom).trim())
  if (l?.personnage) return l.personnage === self ? null : { href: root + personnagePath(l.personnage), externe: false }
  const url = wikipedia || l?.wikipedia
  return url ? { href: url, externe: true } : null
}
