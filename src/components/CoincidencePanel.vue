<script setup>
/*
 * Coïncidences de l'histoire (table « coincidences ») : bulle ouverte par le bouton doré de l'en-tête, qui n'apparaît
 * qu'à l'année de la coïncidence (année de l'événement le plus récent). Même place que « Ce jour-là » et la population.
 * Chaque coïncidence est racontée, avec un bouton vers chacun des événements liés.
 * Fermeture : croix, touche Échap ou clic hors de la bulle ; le focus revient alors sur le bouton de l'en-tête.
 */
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import RichText from './RichText.vue'

const props = defineProps({
  coincidences: { type: Array, default: () => [] }, // coïncidences de l'année affichée
  events: { type: Array, default: () => [] }, // tous les événements (titres et années des liens)
})
const emit = defineEmits(['close', 'select'])

const panel = ref(null)
const plural = props.coincidences.length > 1
const linked = (c) => c.evenements.map((id) => props.events.find((e) => e.id === id)).filter(Boolean)
const yearLabel = (y) => (y < 0 ? `${-y} av. J.-C.` : y)

const toggle = () => document.querySelector('[data-coincidence-toggle]')
function close() {
  toggle()?.focus()
  emit('close')
}
const closeOnEscape = (e) => e.key === 'Escape' && close()
const closeOutside = (e) => {
  if (!panel.value?.contains(e.target) && !e.target.closest?.('[data-coincidence-toggle]')) emit('close')
}
onMounted(async () => {
  document.addEventListener('keydown', closeOnEscape)
  document.addEventListener('pointerdown', closeOutside, true)
  await nextTick()
  panel.value?.querySelector('h2')?.focus()
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', closeOnEscape)
  document.removeEventListener('pointerdown', closeOutside, true)
})
</script>

<template>
  <aside ref="panel" class="fonctions coincidence-panel" :aria-label="plural ? 'Coïncidences de l’histoire' : 'Coïncidence de l’histoire'">
    <header>
      <h2 tabindex="-1">{{ plural ? 'Coïncidences de l’histoire' : 'Coïncidence de l’histoire' }}</h2>
      <button type="button" class="fonctions-close" aria-label="Fermer la coïncidence" @click="close">×</button>
    </header>
    <article v-for="c in coincidences" :key="c.id">
      <h3>{{ c.titre }}</h3>
      <RichText :text="c.texte" />
      <ul class="coincidence-liens" :aria-label="`Événements liés : ${c.titre}`">
        <li v-for="e in linked(c)" :key="e.id">
          <button type="button" @click="emit('select', e.id)">
            <span class="coincidence-annee">{{ yearLabel(e.year) }}</span> {{ e.title }}
          </button>
        </li>
      </ul>
    </article>
  </aside>
</template>
