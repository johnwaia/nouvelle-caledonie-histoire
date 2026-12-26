<script setup>
/*
 * Petit portrait rond d'une personne (maire, président de province, sénateur coutumier), placé devant son nom :
 * image libre de sa page Wikipédia ou de sa fiche de personnage, sinon son initiale. L'image est dans un bouton
 * qui l'affiche en grand (PortraitZoom) ; le bouton porte l'intitulé, l'image elle-même a un alt vide (RGAA 1.2).
 */
import { openPortrait } from '../utils/portraitZoom.js'

defineProps({
  nom: { type: String, required: true },
  portrait: { type: Object, default: null }, // { url, credit, source }
})
const src = (u) => (/^https?:/.test(u) ? u : import.meta.env.BASE_URL + u)
</script>

<template>
  <button v-if="portrait?.url" type="button" class="portrait-btn" :aria-label="`Agrandir le portrait de ${nom}`" @click="openPortrait(nom, portrait)">
    <img class="mini-portrait" :src="src(portrait.url)" alt="" width="28" height="28" loading="lazy" />
  </button>
  <span v-else class="mini-portrait mini-initiale" aria-hidden="true">{{ nom.trim().slice(0, 1) }}</span>
</template>
