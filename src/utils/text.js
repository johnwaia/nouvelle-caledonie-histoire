// Texte sans accents ni majuscules, pour comparer ; et identifiant (a-z, 0-9 et tirets) tiré d'un titre.
export const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
export const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// Adresse d'image pour une propriété CSS url("…") : guillemets, barres obliques inverses et retours à la ligne encodés.
export const cssUrl = (url) => `url("${String(url).replace(/["\\\n\r]/g, encodeURIComponent)}")`

// Ligne de liste « - texte » ou « • texte » (biographies) : renvoie le texte, ou null si ce n'est pas une ligne de liste.
// (Lecture caractère par caractère plutôt qu'une expression régulière : temps de calcul proportionnel à la ligne.)
export function listItem(line) {
  const text = line.trimStart()
  if ((text[0] !== '-' && text[0] !== '•') || !/\s/.test(text[1] ?? '')) return null
  return text.slice(1).trimStart()
}
