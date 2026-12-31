/*
 * Camp politique d'un élu (maire, président de province, membre du gouvernement ou du congrès) : drapeau kanak pour
 * les indépendantistes, drapeau français pour les non-indépendantistes, rien pour les autres (parti charnière,
 * étiquette ambiguë ou sans rapport avec l'indépendance).
 * Le parti actuel d'un élu (page des partis) prime ; sinon on lit l'étiquette du mandat, dans son dernier état
 * (« RPCR puis Avenir ensemble » : Avenir ensemble).
 */
export const DRAPEAUX = {
  independantiste: { src: 'drapeaux/kanak.svg', alt: 'Drapeau kanak : indépendantiste', width: 22, height: 11 },
  'non-independantiste': { src: 'drapeaux/france.svg', alt: 'Drapeau français : non indépendantiste', width: 17, height: 11 },
}
export const CAMPS_LABEL = { independantiste: 'Indépendantiste', 'non-independantiste': 'Non indépendantiste', charniere: 'Parti charnière' }

// Étiquettes sans camp net : FCCI (indépendantistes alliés au RPCR), FNSC (centristes autonomistes), non-inscrits.
const AUCUN = /FCCI|FNSC|Non-Inscrit|Union océanienne/
const EVEIL = /\s*(et\s+|avec\s+)?(de\s+)?l['’]\s?[ÉE]veil\s+océanien\s*(-\s*)?|L['’]ÉO/gi
const INDEP =
  /FLNKS|\bUC\b|Union calédonienne|Palika|\bUPM\b|\bUNI\b|\bLKS\b|Libération kanak|Dynamique autochtone|\bFULK\b|\bFI\b|Front indépendantiste|Parti travailliste|\bPT\b|\bRDO\b|Rassemblement démocratique océanien|Kanaky|Nationaliste|Divers indépendantiste|Soutenu par l'UC/
const INDEP_1977 = /FLNKS|\bFI\b|Palika|FULK|LKS|UPM|Divers indépendantiste/ // l'UC n'est indépendantiste que depuis 1977
const NON_INDEP =
  /RPCR|\bRPC\b|Rassemblement|\bR-LR\b|\bR-UMP\b|Rass\.|Calédonie ensemble|Calédonie Ensemble|\bCE\b|Avenir ensemble|\bAE\b|Avenir en confiance|Loyalistes|\bLOY\b|Républicains calédoniens|Républicains de Nouvelle|\bLRC\b|Générations NC|\bGNC\b|\bMPC\b|\bMRC\b|\bLMD\b|Tous Calédoniens|LREM|Renaissance|\bUCF\b|Calédonie dans la France|Front national|\bFN\b|Les Républicains|\bLR\b|\bDVD\b|Divers droite|Calédonie Demain|\bDECA\b|Front pour l'unité|\bUMP\b/

// Année à laquelle lire l'étiquette d'un mandat (son dernier état) : fin du mandat, sinon l'année en cours.
export const anneeDuMandat = (m) => parseInt(String(m?.fin || '')) || new Date().getFullYear()

// Camp d'une étiquette : 'independantiste', 'non-independantiste', 'aucun' (connu, sans drapeau) ou null (inconnu).
export function campDuLibelle(texte, annee = null) {
  if (!texte) return null
  // Avant 1977, la question de l'indépendance ne structure pas encore les partis : seuls les partis déjà
  // indépendantistes (Palika, FULK…) ont un camp.
  if (annee && annee < 1977) return INDEP_1977.test(String(texte).split(/\s+puis\s+/).pop()) ? 'independantiste' : 'aucun'
  // « Issus de la liste du groupe X / Membre du Y » : la précision après la barre l'emporte.
  const parts = String(texte).split(' / ').reverse()
  for (const part of parts) {
    const dernier = part.split(/\s+puis\s+/).pop()
    if (AUCUN.test(dernier)) return 'aucun'
    const t = dernier.replace(EVEIL, ' ').trim()
    if (!t.replace(/^(De|Du|Des)\b/i, '').trim() && dernier.trim()) return 'aucun' // seulement L'Éveil océanien
    if (/non[- ]indépendantiste|anti-indépendantiste/i.test(t)) return 'non-independantiste'
    if (INDEP.test(t)) return 'independantiste'
    if (NON_INDEP.test(t)) return 'non-independantiste'
  }
  return null
}

// Fonctions électives : leurs titulaires ont un drapeau (pas les postes nommés : gouverneur, haut-commissaire, ministre).
export const FONCTIONS_ELUES = new Set(['senateur', 'depute', 'vice-president-conseil', 'president-gouvernement', 'president-congres', 'presidents-regions', 'presidents-provinces'])

/*
 * Camp de chaque élu : « actuel » d'après la page des partis (parti charnière : aucun) ; « autre » d'après le plus
 * récent de ses mandats étiquetés (gouvernement, congrès, mairie, fonctions électives), pour un mandat sans étiquette.
 */
export function campsDesPersonnes(partis = [], { gouvernements = [], congres = [], communes = [], fonctions = [] } = {}) {
  const map = new Map()
  const entree = (nom) => map.get(nom) || map.set(nom, { actuel: null, autre: null, annee: -Infinity }).get(nom)
  for (const p of partis) {
    if (p.historique) continue
    for (const m of p.membres || []) entree(m.nom).actuel = p.camp === 'charniere' ? 'aucun' : p.camp
  }
  const vu = (nom, libelles, annee) => {
    if (!nom) return
    for (const l of libelles) {
      const c = campDuLibelle(l, annee)
      if (!c) continue
      const e = entree(nom)
      if (annee >= e.annee) Object.assign(e, { autre: c, annee })
      return
    }
  }
  for (const g of gouvernements) for (const m of g.membres || []) vu(m.nom, [m.parti, m.groupe], parseInt(g.fin || g.debut) || null)
  for (const c of congres) for (const m of c.membres || []) vu(m.nom, [m.groupe], parseInt(c.fin || c.debut) || null)
  for (const c of communes) for (const m of c.maires || []) vu(m.nom, [m.parti], anneeDuMandat(m))
  for (const f of fonctions) if (FONCTIONS_ELUES.has(f.id)) for (const m of f.mandats || []) vu(m.nom, [m.precision], anneeDuMandat(m))
  return map
}

// Camp d'un élu : son parti actuel, sinon les étiquettes du mandat (parti, puis groupe ou liste), sinon le camp
// de ses autres mandats.
export function campElu(personnes, nom, libelles = [], annee = null) {
  const connu = personnes?.get(nom)
  const net = (c) => (c === 'aucun' ? null : c)
  if (connu?.actuel) return net(connu.actuel)
  for (const l of libelles) {
    const c = campDuLibelle(l, annee)
    if (c) return net(c)
  }
  return net(connu?.autre) || null
}

