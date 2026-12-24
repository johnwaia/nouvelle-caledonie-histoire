// Glossaire : repère dans le texte d'une fiche les termes difficiles définis dans la table « glossaire ».
// Chaque terme a ses formes (expressions régulières) ; la casse ne compte que pour les sigles (casse = 1).

const cache = new WeakMap()
function motifs(t) {
  if (!cache.has(t)) {
    const flags = t.casse ? 'u' : 'iu'
    cache.set(t, t.formes.map((f) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${f})(?![\\p{L}\\p{N}])`, flags)))
  }
  return cache.get(t)
}

// Termes du glossaire présents dans le texte, dans l'ordre de leur première apparition.
export function termesDuTexte(text, glossaire = []) {
  const s = String(text || '')
  const found = []
  for (const t of glossaire) {
    let at = -1
    for (const re of motifs(t)) {
      const m = re.exec(s)
      if (m && (at < 0 || m.index < at)) at = m.index
    }
    if (at >= 0) found.push({ t, at })
  }
  return found.sort((a, b) => a.at - b.at).map((x) => x.t)
}

// Ancre d'un terme sur la page du glossaire.
export const glossaireAncre = (t) => `terme-${t.id}`
