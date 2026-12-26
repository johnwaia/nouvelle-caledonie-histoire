import { shallowRef } from 'vue'

// Portrait affiché en grand (composant PortraitZoom, monté une fois dans App) : { nom, url, credit, source } ou null.
export const portraitZoom = shallowRef(null)
// opener : élément qui reçoit de nouveau le focus à la fermeture (la petite photo cliquée).
export const openPortrait = (nom, portrait, opener = document.activeElement) => {
  if (portrait?.url) portraitZoom.value = { nom, ...portrait, opener }
}
