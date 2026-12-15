<script setup>
/*
 * « Ce jour-là » : bulle ouverte par le bouton de l'en-tête. Événements de la carte survenus le même jour
 * (jour et mois) que la date du jour, les années passées ; le bouton n'apparaît que s'il y en a
 * (dates précises AAAA-MM-JJ, non approximatives : utils/dates.js, eventsOnDay).
 * Fermeture : croix, touche Échap ou clic hors de la bulle (comme les panneaux Fonctions et Population).
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { MONTHS } from '../utils/dates.js'

const props = defineProps({
  events: { type: Array, default: () => [] }, // événements du jour (eventsOnDay)
  today: { type: Date, default: () => new Date() },
})
const emit = defineEmits(['close', 'select'])

const d = props.today.getDate()
const day = `${d === 1 ? '1er' : d} ${MONTHS[props.today.getMonth()]}`
const yearOf = (e) => +e.date.slice(0, 4)
const ago = (y) => {
  const n = props.today.getFullYear() - y
  return n <= 0 ? 'cette année' : n === 1 ? 'il y a 1 an' : `il y a ${n} ans`
}
// Début du texte de l'événement : première phrase (ou 220 caractères), sans mise en forme.
function excerpt(text) {
  const plain = String(text || '').replace(/\*\*|__|[#>]/g, '').replace(/\s+/g, ' ').trim()
  const sentence = plain.match(/^.{40,240}?[.!?»](?=\s|$)/)?.[0]
  if (sentence) return sentence
  return plain.length > 220 ? plain.slice(0, 220).replace(/\s+\S*$/, '') + '…' : plain
}

const panel = ref(null)
const closeOnEscape = (e) => e.key === 'Escape' && emit('close')
const closeOutside = (e) => {
  if (!panel.value?.contains(e.target) && !e.target.closest?.('[data-cejour-toggle]')) emit('close')
}
onMounted(() => {
  document.addEventListener('keydown', closeOnEscape)
  document.addEventListener('pointerdown', closeOutside, true)
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', closeOnEscape)
  document.removeEventListener('pointerdown', closeOutside, true)
})
</script>

<template>
  <aside ref="panel" class="fonctions cejour" aria-label="Ce jour-là dans l'histoire">
    <header>
      <h2>Ce jour-là <span>{{ day }}</span></h2>
      <button type="button" class="fonctions-close" aria-label="Fermer « Ce jour-là »" @click="emit('close')">×</button>
    </header>
    <p class="cejour-intro">Ce qui s'est passé un {{ day }} dans l'histoire de la Nouvelle-Calédonie – Kanaky :</p>
    <ul class="cejour-list">
      <li v-for="e in events" :key="e.id">
        <p class="cejour-date"><strong>{{ yearOf(e) }}</strong> <span>({{ ago(yearOf(e)) }})</span></p>
        <h3>{{ e.title }}</h3>
        <p v-if="e.description" class="cejour-texte">{{ excerpt(e.description) }}</p>
        <button type="button" class="cejour-open" @click="emit('select', e.id)">
          Lire la suite<span class="visually-hidden"> : {{ e.title }}</span>
        </button>
      </li>
    </ul>
  </aside>
</template>
