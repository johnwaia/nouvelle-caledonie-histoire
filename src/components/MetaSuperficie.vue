<script setup>
/*
 * Ligne « Superficie » des fiches (commune, province, aire coutumière), dans la liste de définitions .meta :
 * valeur en km² (« kilomètres carrés » pour les lecteurs d'écran), précision éventuelle et source.
 */
defineProps({
  superficie: { type: Object, default: null }, // { km2, note, source }
})
const km2 = (v) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
</script>

<template>
  <div v-if="superficie?.km2">
    <dt>Superficie</dt>
    <dd>
      {{ km2(superficie.km2) }} <span aria-hidden="true">km²</span><span class="visually-hidden">kilomètres carrés</span>
      <small v-if="superficie.note" class="meta-note">{{ superficie.note }}</small>
      <small v-if="superficie.source" class="meta-note">Source : {{ superficie.source }}</small>
    </dd>
  </div>
</template>
