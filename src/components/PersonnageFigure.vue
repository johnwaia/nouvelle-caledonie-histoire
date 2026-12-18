<script setup>
/*
 * Personnage de l'année : portrait détouré qui apparaît en bas à gauche de la carte
 * pendant les années où il a marqué l'histoire du pays (table « personnages »).
 * Un clic sur le portrait affiche sa biographie ; la fiche liée s'ouvre depuis celle-ci.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { personnagePath } from '../utils/pages.js'
import RichText from './RichText.vue'

const props = defineProps({
  personnage: { type: Object, default: null }, // { id, nom, legende, resume, image, credit, eventId }
})
const emit = defineEmits(['select'])

const open = ref(false)
watch(
  () => props.personnage?.id,
  () => (open.value = false),
)

// Sur la carte, le résumé s'il existe (la biographie complète est sur sa page).
// Mise en forme légère de la biographie (RichText) : lignes « - … » en liste, **texte** en gras.
const bio = computed(() => String(props.personnage?.resume || props.personnage?.legende || ''))

// Un clic (ou toucher) ailleurs que sur le personnage, ou la touche Échap, referme la biographie.
const figure = ref(null)
const closeOutside = (e) => {
  if (!figure.value?.contains(e.target)) open.value = false
}
const closeOnEscape = (e) => e.key === 'Escape' && (open.value = false)
watch(open, (on) => {
  const method = on ? 'addEventListener' : 'removeEventListener'
  document[method]('pointerdown', closeOutside, true)
  document[method]('keydown', closeOnEscape)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', closeOutside, true)
  document.removeEventListener('keydown', closeOnEscape)
})
</script>

<template>
  <Transition name="personnage">
    <figure v-if="personnage" ref="figure" :key="personnage.id" class="personnage" :class="{ open }">
      <button
        type="button"
        class="personnage-portrait"
        :aria-expanded="open"
        :aria-label="`${open ? 'Masquer' : 'Afficher'} la biographie de ${personnage.nom}`"
        :title="`${open ? 'Masquer' : 'Afficher'} la biographie de ${personnage.nom}`"
        @click="open = !open"
      >
        <img :src="personnage.image" alt="" :style="{ '--echelle': personnage.echelle || 1 }" />
      </button>
      <figcaption>
        <strong>
          <a v-if="personnage.wikipedia" class="wiki-name" :href="personnage.wikipedia" target="_blank" rel="noopener" :title="`Wikipédia — ${personnage.nom} (nouvel onglet)`">{{ personnage.nom }}<span class="visually-hidden"> (Wikipédia, nouvel onglet)</span></a>
          <template v-else>{{ personnage.nom }}</template>
        </strong>
        <template v-if="open">
          <div v-if="bio.trim()" class="personnage-bio"><RichText :text="bio" :self="personnage.id" /></div>
          <button v-if="personnage.eventId" type="button" class="personnage-link" @click="emit('select', personnage.eventId)">
            Voir la fiche
          </button>
          <a class="personnage-page" :href="personnagePath(personnage.id)">Sa biographie complète</a>
          <small v-if="personnage.credit">Image : {{ personnage.credit }}</small>
        </template>
      </figcaption>
    </figure>
  </Transition>
</template>
