import { ref, watch } from 'vue'

/*
 * Animations continues du site (RGAA 13.8) : vidéo de l'en-tête, nuages sur la carte, houle de la frise, pulsation des points,
 * logos animés (drapeaux au vent, fumée de l'usine…), défilement automatique des images.
 * Réglage « Animations » du menu « Carte » : l'utilisateur peut les arrêter
 * et les relancer sans toucher au réglage du système ; son choix est retenu dans ce navigateur.
 * Si le système demande déjà moins d'animations (prefers-reduced-motion), elles restent arrêtées.
 */
const KEY = 'ciroiko-animations'
const hasWindow = typeof window !== 'undefined'

export const reducedBySystem = hasWindow && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function stored() {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export const animationsOn = ref(!reducedBySystem && stored() !== 'off')

// Classe sur <html> : la feuille de style arrête les animations CSS (pulsation des points).
function apply(on) {
  if (hasWindow) document.documentElement.classList.toggle('motion-off', !on)
}
apply(animationsOn.value)
watch(animationsOn, (on) => {
  apply(on)
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // stockage indisponible (navigation privée) : le choix vaut pour cette visite
  }
})

/*
 * Logos SVG animés : une image (<img>) ne reçoit pas la feuille de style de la page. Animations arrêtées :
 * on affiche une copie du SVG où toute animation est coupée (première image de l'animation).
 * frozenVersion change quand une copie est prête : la carte redessine alors ses points.
 */
const frozen = new Map() // adresse du logo → adresse de la copie figée (ou 'pending')
export const frozenVersion = ref(0)
const FREEZE = '<style>*,*::before,*::after{animation:none!important;transition:none!important}</style>'

export function logoSrc(url) {
  if (animationsOn.value || !url || !/\.svg(\?|$)/i.test(url)) return url
  // Lecture de frozenVersion (dépendance) : les composants se mettent à jour quand la copie est prête.
  const copy = frozenVersion.value >= 0 ? frozen.get(url) : undefined
  if (copy && copy !== 'pending') return copy
  if (!copy) {
    frozen.set(url, 'pending')
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.status))))
      .then((svg) => {
        const still = svg.replace(/<\/svg>\s*$/i, `${FREEZE}</svg>`)
        frozen.set(url, URL.createObjectURL(new Blob([still], { type: 'image/svg+xml' })))
      })
      .catch(() => frozen.set(url, url)) // copie impossible : logo d'origine
      .finally(() => frozenVersion.value++)
  }
  return url
}
