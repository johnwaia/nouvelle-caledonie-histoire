<script setup>
/*
 * Crédits des portraits affichés dans une fiche (auteur, licence et lien vers la page du fichier),
 * repliés sous le tableau : une seule ligne par personne.
 */
import { computed } from 'vue'

const props = defineProps({
  personnes: { type: Array, default: () => [] }, // [{ nom, portrait }]
})
const credits = computed(() => [...new Map(props.personnes.filter((p) => p.portrait?.credit).map((p) => [p.nom, p])).values()])
</script>

<template>
  <details v-if="credits.length" class="fonctions-credits portraits-credits">
    <summary>Crédits des portraits</summary>
    <ul>
      <li v-for="p in credits" :key="p.nom">
        {{ p.nom }} :
        <a v-if="p.portrait.source" :href="p.portrait.source" target="_blank" rel="noopener noreferrer">{{ p.portrait.credit }}<span class="visually-hidden"> (nouvel onglet)</span></a>
        <template v-else>{{ p.portrait.credit }}</template>
      </li>
    </ul>
  </details>
</template>
