<script setup>
/*
 * Personnage de l'année : portrait détouré qui apparaît en bas à gauche de la carte
 * pendant les années où il a marqué l'histoire du pays (table « personnages »).
 * Un clic sur le portrait affiche sa biographie ; la fiche liée s'ouvre depuis celle-ci.
 */
import { onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  personnage: { type: Object, default: null }, // { id, nom, legende, image, credit, eventId }
})
const emit = defineEmits(['select'])

const open = ref(false)
watch(
  () => props.personnage?.id,
  () => (open.value = false),
)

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
        :title="open ? 'Masquer la biographie' : 'Afficher la biographie'"
        @click="open = !open"
      >
        <img :src="personnage.image" :alt="personnage.nom" :style="{ '--echelle': personnage.echelle || 1 }" />
      </button>
      <figcaption>
        <strong>{{ personnage.nom }}</strong>
        <template v-if="open">
          <span v-if="personnage.legende" class="personnage-bio">{{ personnage.legende }}</span>
          <button v-if="personnage.eventId" type="button" class="personnage-link" @click="emit('select', personnage.eventId)">
            Voir la fiche
          </button>
          <small v-if="personnage.credit">Image : {{ personnage.credit }}</small>
        </template>
      </figcaption>
    </figure>
  </Transition>
</template>
