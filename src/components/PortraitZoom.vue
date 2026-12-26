<script setup>
/*
 * Portrait d'une personne affiché en grand, au clic sur sa petite photo (fiches des communes, provinces,
 * aires et fonctions politiques). Fenêtre modale native (showModal) : le reste de la page est inerte,
 * Échap ou le bouton « Fermer » la ferment, et le focus revient sur la photo cliquée (RGAA 7.1, 12.8).
 * Les touches ne remontent pas à la page (Échap ne ferme pas aussi la fiche en dessous).
 */
import { ref, watch, nextTick } from 'vue'
import { portraitZoom } from '../utils/portraitZoom.js'

const dlg = ref(null)
let opener = null
const src = (u) => (/^https?:/.test(u) ? u : import.meta.env.BASE_URL + u)

watch(portraitZoom, async (p) => {
  if (!p) return
  opener = p.opener || document.activeElement
  await nextTick()
  if (dlg.value && !dlg.value.open) dlg.value.showModal()
  dlg.value?.querySelector('.portrait-zoom-close')?.focus()
})
const close = () => dlg.value?.open && dlg.value.close()
// Tab / Maj+Tab restent dans la fenêtre (bouton « Fermer » et lien du crédit) ; les autres touches ne remontent pas.
function onKeydown(e) {
  e.stopPropagation()
  if (e.key !== 'Tab') return
  const items = [...dlg.value.querySelectorAll('button, a[href]')]
  const i = items.indexOf(document.activeElement)
  e.preventDefault()
  items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus()
}
function onClose() {
  portraitZoom.value = null
  const el = opener
  opener = null
  // Après la fermeture native (qui peut elle-même replacer le focus), on revient sur la photo cliquée.
  requestAnimationFrame(() => el?.isConnected && el.focus({ preventScroll: true }))
}
</script>

<template>
  <dialog ref="dlg" class="portrait-zoom" aria-labelledby="portrait-zoom-titre" @close="onClose" @keydown="onKeydown" @click.self="close">
    <div v-if="portraitZoom" class="portrait-zoom-box">
      <button type="button" class="portrait-zoom-close" aria-label="Fermer le portrait" @click="close">×</button>
      <h2 id="portrait-zoom-titre">{{ portraitZoom.nom }}</h2>
      <img :src="src(portraitZoom.url)" :alt="`Portrait de ${portraitZoom.nom}`" />
      <p v-if="portraitZoom.credit" class="portrait-zoom-credit">
        Crédit :
        <a v-if="portraitZoom.source" :href="portraitZoom.source" target="_blank" rel="noopener noreferrer"
          >{{ portraitZoom.credit }}<span class="visually-hidden"> (nouvel onglet)</span></a
        ><template v-else>{{ portraitZoom.credit }}</template>
      </p>
    </div>
  </dialog>
</template>
