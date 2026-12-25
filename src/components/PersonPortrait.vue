<script setup>
/*
 * Petit portrait rond d'une personne (maire, président de province, sénateur coutumier), placé devant son nom :
 * image libre de sa page Wikipédia ou de sa fiche de personnage, sinon son initiale. Décoratif (alt vide,
 * RGAA 1.2) : le nom est écrit juste à côté.
 */
defineProps({
  nom: { type: String, required: true },
  portrait: { type: Object, default: null }, // { url, credit, source }
})
const src = (u) => (/^https?:/.test(u) ? u : import.meta.env.BASE_URL + u)
</script>

<template>
  <img v-if="portrait?.url" class="mini-portrait" :src="src(portrait.url)" alt="" width="28" height="28" loading="lazy" />
  <span v-else class="mini-portrait mini-initiale" aria-hidden="true">{{ nom.trim().slice(0, 1) }}</span>
</template>
