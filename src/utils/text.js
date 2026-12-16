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

// Mise en forme légère d'un texte (événements, biographies) : lignes « - … » ou « • … » en liste,
// **texte** en gras (noms de personnes). Renvoie des blocs { list, parts } ou { list, items }, où chaque
// morceau de rang impair est en gras. Texte découpé, sans HTML : rien n'est interprété.
const boldParts = (text) => text.split(/\*\*(.+?)\*\*/)
export function richBlocks(text) {
  const out = []
  for (const line of String(text || '').split('\n')) {
    const item = listItem(line)
    if (item !== null) {
      const last = out.at(-1)
      if (last?.list) last.items.push(boldParts(item))
      else out.push({ list: true, items: [boldParts(item)] })
    } else if (line.trim()) out.push({ list: false, parts: boldParts(line.trim()) })
  }
  return out
}
// Même texte, brut : sans astérisques ni puces (résumés, recherche).
export const plainText = (text) =>
  String(text || '')
    .replaceAll('**', '')
    .split('\n')
    .map((line) => listItem(line) ?? line)
    .join('\n')
