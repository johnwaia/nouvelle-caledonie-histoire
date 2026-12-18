<script setup>
/*
 * Nom d'une personne : lien vers la page du personnage sur le site, sinon vers sa page Wikipédia (nouvel onglet,
 * annoncé aux lecteurs d'écran), sinon simple texte. bold : nom cité en gras dans un texte.
 */
import { computed } from 'vue'
import { lienNom } from '../utils/liens.js'
import { liens } from '../utils/liensStore.js'

const props = defineProps({
  nom: { type: String, required: true },
  self: { type: String, default: null }, // personnage de la fiche affichée
  wikipedia: { type: String, default: null },
  bold: { type: Boolean, default: false },
})
const lien = computed(() => lienNom(liens.value, props.nom, { self: props.self, wikipedia: props.wikipedia }))
</script>

<template>
  <a v-if="lien?.externe" class="wiki-name" :href="lien.href" target="_blank" rel="noopener noreferrer"><b v-if="bold">{{ nom }}</b><template v-else>{{ nom }}</template><span class="visually-hidden"> (Wikipédia, nouvel onglet)</span></a>
  <a v-else-if="lien" class="wiki-name" :href="lien.href"><b v-if="bold">{{ nom }}</b><template v-else>{{ nom }}</template><span class="visually-hidden"> (biographie)</span></a>
  <b v-else-if="bold">{{ nom }}</b>
  <template v-else>{{ nom }}</template>
</template>
