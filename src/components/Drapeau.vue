<script setup>
/*
 * Drapeau du camp politique d'un élu : kanak (indépendantiste) ou français (non indépendantiste), rien sinon.
 * Le camp vient de son parti actuel (page des partis, fourni par App.vue) ou des étiquettes de son mandat.
 * L'image porte un texte de remplacement (« Drapeau kanak : indépendantiste »), lu avec le nom (RGAA 1.1).
 */
import { computed, inject } from 'vue'
import { DRAPEAUX, campElu } from '../utils/camps.js'

const props = defineProps({
  nom: { type: String, default: '' },
  libelles: { type: Array, default: () => [] }, // parti, puis groupe ou liste
  annee: { type: Number, default: null }, // année à laquelle lire l'étiquette
  camp: { type: String, default: null }, // camp déjà connu (parti)
})
const personnes = inject('campsPersonnes', null)
const drapeau = computed(() => DRAPEAUX[props.camp || campElu(personnes?.value, props.nom, props.libelles, props.annee)])
const src = computed(() => drapeau.value && import.meta.env.BASE_URL + drapeau.value.src)
</script>

<template>
  <img v-if="drapeau" class="drapeau" :src="src" :alt="drapeau.alt" :title="drapeau.alt" :width="drapeau.width" :height="drapeau.height" />
</template>
