<script setup>
/*
 * Population (table « recensements ») : panneau ouvert par le bouton « Population » de l'en-tête.
 * Pour l'année choisie sur la frise : son recensement, ou à défaut le dernier recensement fait avant ;
 * population totale, et population kanak quand elle a été recensée (pas en 2004 ; 2025 pas encore publiée).
 * Recensements coloniaux (1887-1951) : chiffres arrondis, signalés comme tels.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  recensements: { type: Array, default: () => [] }, // { annee, population, kanak, source, url }, par année croissante
  year: { type: Number, default: null },
})
const emit = defineEmits(['close'])

const number = (n) => n.toLocaleString('fr-FR')
const percent = (part, total) => (part / total).toLocaleString('fr-FR', { style: 'percent', maximumFractionDigits: 1 })
// Source en PDF (recensements coloniaux, J. Malignac) : format indiqué (RGAA 13.3), document tiers non accessible.
const isPdf = (url) => /\.pdf($|[?#])/i.test(url)
const current = computed(() => (props.year == null ? null : props.recensements.filter((r) => r.annee <= props.year).at(-1) || null))
const first = computed(() => props.recensements[0] || null)
const others = computed(() => (current.value?.kanak ? current.value.population - current.value.kanak : null))

// Fermeture : touche Échap, ou clic n'importe où hors du panneau (le bouton de l'en-tête gère lui-même son clic).
const panel = ref(null)
const closeOnEscape = (e) => e.key === 'Escape' && emit('close')
const closeOutside = (e) => {
  if (!panel.value?.contains(e.target) && !e.target.closest?.('[data-population-toggle]')) emit('close')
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
  <aside ref="panel" class="fonctions population" aria-label="Population de la Nouvelle-Calédonie">
    <header>
      <h2>Population <span>en {{ year }}</span></h2>
      <button type="button" class="fonctions-close" aria-label="Fermer la population" @click="emit('close')">×</button>
    </header>
    <div aria-live="polite">
    <template v-if="current">
      <p v-if="current.annee === year" class="signal-note">Il y a eu un recensement en {{ year }}.</p>
      <p v-if="current.annee !== year" class="population-note">Pas de recensement en {{ year }} : dernier recensement, en {{ current.annee }}.</p>
      <p v-else-if="current.note" class="population-note">Recensement colonial de {{ current.annee }}.</p>
      <dl class="population-now">
        <div><dt>Population totale</dt><dd><strong>{{ number(current.population) }}</strong> habitants</dd></div>
        <template v-if="current.kanak">
          <div class="kanak">
            <dt>Population kanak</dt>
            <dd><strong>{{ number(current.kanak) }}</strong> habitants <small>({{ percent(current.kanak, current.population) }})</small></dd>
          </div>
          <div>
            <dt>Autres communautés</dt>
            <dd><strong>{{ number(others) }}</strong> habitants <small>({{ percent(others, current.population) }})</small></dd>
          </div>
        </template>
      </dl>
      <p v-if="!current.kanak" class="fonctions-empty">
        {{ current.annee === 2004 ? "La communauté d'appartenance n'a pas été demandée au recensement de 2004." : "La population kanak de ce recensement n'est pas encore publiée." }}
      </p>
      <p class="fonctions-source">
        <template v-if="current.note">{{ current.note }}. </template>
        <template v-else>Recensement de {{ current.annee }} (population municipale{{ current.kanak ? ' ; communauté déclarée par chaque habitant' : '' }}). </template>Source :
        <a v-if="current.url" :href="current.url" target="_blank" rel="noopener">{{ current.source }}<template v-if="isPdf(current.url)"> (PDF)</template><span class="visually-hidden">{{ isPdf(current.url) ? ', document tiers non accessible' : '' }} (nouvel onglet)</span></a><template v-else>{{ current.source }}</template>.
      </p>
    </template>
    <p v-else-if="first" class="fonctions-empty">Pas de recensement en {{ year }} : le premier recensement de toute la population date de {{ first.annee }}.</p>
    </div>
  </aside>
</template>
