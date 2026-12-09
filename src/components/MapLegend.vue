<script setup>
/*
 * Légende de la carte : ce que représentent les points des événements.
 * Affichée par le bouton « Légendes » de l'en-tête.
 */
import CategoryIcon from './CategoryIcon.vue'
import { logoSrc } from '../utils/motion.js'

defineProps({
  categories: { type: Object, default: () => ({}) }, // { id: { label, color } }
})
defineEmits(['close'])
const logo = import.meta.env.BASE_URL + 'images/logos/usine_nickel.svg'
</script>

<template>
  <aside class="map-legend" aria-label="Légende de la carte">
    <header>
      <h2>Légende</h2>
      <button type="button" class="map-legend-close" aria-label="Fermer la légende" @click="$emit('close')">×</button>
    </header>
    <ul>
      <li v-for="(c, id) in categories" :key="id">
        <span class="legend-pin" :style="{ '--c': c.color }"><CategoryIcon :category="id" /></span>
        {{ c.label }}
      </li>
    </ul>
    <ul class="map-legend-more">
      <li>
        <span class="legend-pin" style="--c: #777"><CategoryIcon category="" /><b class="pin-count">3</b></span>
        Plusieurs événements au même endroit : cliquer pour les afficher
      </li>
      <li>
        <img class="legend-logo" :src="logoSrc(logo)" alt="" />
        Certains événements ont leur propre dessin (bateau, drapeau, urne, usine…)
      </li>
      <li>
        <svg class="legend-portrait" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="8" r="4" /><path d="M4 22c0-5 3.5-8 8-8s8 3 8 8z" />
        </svg>
        En bas à gauche : un personnage marquant de l'année (cliquer pour sa biographie)
      </li>
    </ul>
  </aside>
</template>
