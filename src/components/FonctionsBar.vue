<script setup>
/*
 * Fonctions politiques (table « fonctions ») : panneau ouvert par le bouton « Fonctions politiques » de l'en-tête.
 * Un bouton par poste existant l'année choisie ; un clic affiche le ou les titulaires de cette année :
 * jusqu'en 2018 d'après la chronologie d'Isabelle Leblic, ensuite d'après la source indiquée pour chacun.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { formatEventDate } from '../utils/dates'
import NomLien from './NomLien.vue'
import { openPortrait } from '../utils/portraitZoom.js'

const props = defineProps({
  fonctions: { type: Array, default: () => [] }, // { id, nom, description, periodes: [{ debut, fin }], mandats: [{ nom, precision, debut, fin, page, source, url }] }
  year: { type: Number, default: null },
  nouveaux: { type: Array, default: () => [] }, // postes pourvus pour la première fois : { id, poste, annee, titulaires }
})
const emit = defineEmits(['close'])

// Mandat sans fin : toujours en fonction aujourd'hui.
const NOW = new Date().getFullYear()
const SOURCE = 'Isabelle Leblic, « Chronologie de Kanaky Nouvelle-Calédonie (1774-2018) », Journal de la Société des Océanistes, n° 147, 2018'
const SOURCE_URL = 'https://journals.openedition.org/jso/9574'

const yearOf = (d) => Number.parseInt(d, 10)
const exists = (f, y) => f.periodes.some((p) => p.debut <= y && (p.fin == null || y <= p.fin))
const active = computed(() => (props.year == null ? [] : props.fonctions.filter((f) => exists(f, props.year))))

// Postes qui ont pour la première fois un titulaire (cette année, ou depuis l'année précédente de la frise).
const pourvu = (t) => `${t.poste} — ${t.titulaires.join(', ')}${t.annee !== props.year ? ` (${t.annee})` : ''}`
const selectedId = ref(null)
const selected = computed(() => active.value.find((f) => f.id === selectedId.value) || null)
// Le poste disparaît avec l'année choisie : le détail se referme.
watch(active, () => {
  if (!selected.value) selectedId.value = null
})
const toggle = (id) => (selectedId.value = selectedId.value === id ? null : id)

const holders = computed(() => {
  const f = selected.value
  const y = props.year
  if (!f) return []
  return f.mandats
    .filter((m) => yearOf(m.debut) <= y && y <= (m.fin ? yearOf(m.fin) : NOW))
    .sort((a, b) => a.debut.localeCompare(b.debut))
})
// Portraits : images de la base publiées comme fichiers du site ; crédits (auteur, licence) des portraits affichés.
const imageUrl = (u) => import.meta.env.BASE_URL + u
const credits = computed(() => [...new Map(holders.value.filter((m) => m.portrait).map((m) => [m.nom, m])).values()])

const period = (m) =>
  m.fin
    ? formatEventDate({ date: m.debut, endDate: m.fin === m.debut ? null : m.fin })
    : `depuis ${formatEventDate({ date: m.debut })} (en fonction)`

// Fermeture : touche Échap, ou clic n'importe où hors du panneau (le bouton de l'en-tête gère lui-même son clic).
const panel = ref(null)
const closeOnEscape = (e) => e.key === 'Escape' && emit('close')
const closeOutside = (e) => {
  if (!panel.value?.contains(e.target) && !e.target.closest?.('[data-fonctions-toggle], .portrait-zoom')) emit('close')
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
  <aside ref="panel" class="fonctions" aria-label="Fonctions politiques de l'année">
    <header>
      <h2>Fonctions politiques <span>en {{ year }}</span></h2>
      <button type="button" class="fonctions-close" aria-label="Fermer les fonctions politiques" @click="emit('close')">×</button>
    </header>
    <p v-if="nouveaux.length" class="signal-note">
      {{ nouveaux.length > 1 ? 'Premiers titulaires de ces postes' : 'Premier titulaire de ce poste' }} :
      {{ nouveaux.map((t) => pourvu(t)).join(' ; ') }}.
    </p>
    <div v-if="active.length" class="fonctions-buttons">
      <button
        v-for="f in active"
        :key="f.id"
        type="button"
        :class="{ on: selectedId === f.id }"
        :aria-pressed="selectedId === f.id"
        :title="f.description"
        @click="toggle(f.id)"
      >
        {{ f.nom }}
      </button>
    </div>
    <p v-else class="fonctions-empty">Aucune de ces fonctions n'existe encore cette année.</p>
    <p v-if="active.length && !selected" class="fonctions-desc">Choisir une fonction pour voir qui l'occupait cette année.</p>

    <section v-if="selected" class="fonctions-detail" aria-live="polite">
      <h3>{{ selected.nom }}</h3>
      <p v-if="selected.description" class="fonctions-desc">{{ selected.description }}</p>
      <ul v-if="holders.length" class="fonctions-list">
        <li v-for="(m, i) in holders" :key="i" class="fonction-titulaire">
          <!-- Portrait : bouton qui l'affiche en grand (image à alt vide, intitulé sur le bouton), ou initiale -->
          <button v-if="m.portrait" type="button" class="portrait-btn" :aria-label="`Agrandir le portrait de ${m.nom}`" @click="openPortrait(m.nom, m.portrait)">
            <img class="fonction-portrait" :src="imageUrl(m.portrait.url)" alt="" width="44" height="44" loading="lazy" />
          </button>
          <span v-else class="fonction-portrait fonction-initiale" aria-hidden="true">{{ m.nom.slice(0, 1) }}</span>
          <div class="fonction-infos">
          <strong>
            <NomLien :nom="m.nom" :wikipedia="m.wikipedia" />
          </strong>
          <span v-if="m.precision">{{ m.precision }}</span>
          <small>
            {{ period(m) }}
            <template v-if="m.page"> · Leblic p. {{ m.page }}</template>
            <template v-else-if="m.source">
              · <a v-if="m.url" :href="m.url" target="_blank" rel="noopener">{{ m.source }}<span class="visually-hidden"> (nouvel onglet)</span></a><template v-else>{{ m.source }}</template>
            </template>
          </small>
          </div>
        </li>
      </ul>
      <p v-else class="fonctions-empty">Les sources consultées ne nomment pas de titulaire pour cette année.</p>
      <details v-if="credits.length" class="fonctions-credits">
        <summary>Crédits des portraits</summary>
        <ul>
          <li v-for="m in credits" :key="m.nom">
            {{ m.nom }} :
            <a v-if="m.portrait.source" :href="m.portrait.source" target="_blank" rel="noopener noreferrer">{{ m.portrait.credit }}<span class="visually-hidden"> (nouvel onglet)</span></a>
            <template v-else>{{ m.portrait.credit }}</template>
          </li>
        </ul>
      </details>
    </section>
    <p class="fonctions-source">
      Jusqu'en 2018 : <a :href="SOURCE_URL" target="_blank" rel="noopener">{{ SOURCE }}<span class="visually-hidden"> (nouvel onglet)</span></a>. Ensuite : source indiquée pour chaque titulaire.
    </p>
  </aside>
</template>
