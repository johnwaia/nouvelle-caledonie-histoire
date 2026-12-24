// Chefs de tribu et grands chefs : actes du Sénat coutumier (table « chefs_coutumiers »).
// Le Sénat coutumier constate la désignation (ou la cessation de fonction) faite selon la coutume ;
// la liste n'est pas tenue à jour en continu : on affiche l'acte et sa date, jamais « chef actuel ».

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
export function dateLongue(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number)
  if (!y) return ''
  if (!m) return String(y)
  return `${d ? (d === 1 ? '1er' : d) + ' ' : ''}${MOIS[m - 1]} ${y}`
}

export const CHEFS_NOTE =
  "Désignations constatées par le Sénat coutumier, d'après ses délibérations publiées. Un changement plus récent peut ne pas encore figurer ici."

// Titre de la fonction : « Chef de la tribu », « Grand chef du district de Wagap ».
export const fonctionChef = (c) => (c.fonction === 'grand chef' ? `Grand chef du district${c.district ? ' de ' + c.district : ''}` : 'Chef de la tribu')

// Même titre, en minuscule initiale, dans une phrase : « chef de la tribu », « grand chef du district de Wagap ».
export const fonctionChefMin = (c) => fonctionChef(c).replace(/^./, (x) => x.toLowerCase())

// Phrase décrivant l'acte (sans le nom, affiché à part).
export const acteChef = (c) =>
  c.acte === 'cessation'
    ? `cessation de fonction constatée à compter du ${dateLongue(c.depuis)}`
    : `désignation constatée à compter du ${dateLongue(c.depuis)}`
