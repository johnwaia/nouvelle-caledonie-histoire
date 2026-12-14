// Adresses des pages statiques publiées avec le site (database/seo.mjs), relatives à la racine du site.
// Partagé par le générateur et la carte (liens « Page à partager »).
export const eventPath = (id) => `evenements/${encodeURIComponent(id)}/`
export const communePath = (id) => `communes/${encodeURIComponent(id)}/`
export const personnagePath = (id) => `personnages/${encodeURIComponent(id)}/`

// Une tribu n'a sa propre page que si elle a une histoire (origines, événements marquants ou événements
// de la frise qui la concernent, src/utils/rattachement.js) ; les autres sont
// présentées sur la page de leur commune, à l'ancre portant leur identifiant.
export const tribuHasPage = (t) => !!(t?.origines || t?.evenements?.length || t?.evenementsLies?.length)
export function tribuPath(t, communeId) {
  if (tribuHasPage(t)) return `tribus/${encodeURIComponent(t.id)}/`
  return communeId ? `${communePath(communeId)}#${encodeURIComponent(t.id)}` : null
}
