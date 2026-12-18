<script setup>
/*
 * « À propos de la carte » (lien de l'en-tête) : présentation du site, avec des liens vers les pages
 * de référence. Même texte que l'accueil affiché avant le chargement de la carte (index.html).
 * Toujours présent dans la page (lu par les moteurs de recherche), affiché comme une fiche modale
 * quand on l'ouvre : même cadre que la fiche d'une tribu (RGAA 7.1, 12.8).
 */
import { ref, watch, nextTick } from 'vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  counts: { type: Object, required: true }, // { events, tribus, communes }
})
const emit = defineEmits(['close'])

const closeBtn = ref(null)
watch(
  () => props.open,
  async (open) => {
    if (!open) return
    await nextTick()
    closeBtn.value?.focus()
  },
)
</script>

<template>
  <!-- Fermé : texte gardé dans la page mais masqué (attribut hidden), hors du piège de tabulation des fiches -->
  <div :class="{ 'tribu-backdrop': open }" :hidden="!open" @click.self="emit('close')" @keydown.esc="emit('close')">
    <dialog :open="open" class="tribu-panel a-propos" aria-modal="true" aria-labelledby="a-propos-titre">
      <button ref="closeBtn" class="tribu-close" aria-label="Fermer" @click="emit('close')">×</button>
      <h2 id="a-propos-titre">À propos de la carte</h2>
      <p>
        CI ROIKO est une carte interactive pour découvrir l'histoire de la Nouvelle-Calédonie – Kanaky, des premiers peuplements
        austronésiens (culture Lapita, vers 1100 av. J.-C.) à aujourd'hui. Chacun des {{ counts.events }} événements historiques est
        placé sur son lieu : premiers contacts européens à <a href="./tribus/balade-pouebo/">Balade</a>, prise de possession de 1853,
        bagne et colonisation, <a href="./evenements/insurrection-1878/">guerre de 1878</a> menée par Ataï, guerres mondiales,
        Événements de 1984-1988, <a href="./evenements/matignon-1988/">accords de Matignon</a> et
        <a href="./evenements/accord-noumea-1998/">de Nouméa</a>, référendums d'autodétermination.
      </p>
      <p>
        La carte montre aussi la géographie historique et coutumière du pays :
        <a href="./communes/">les {{ counts.tribus }} tribus</a>, les <a href="./aires-coutumieres/">8 aires coutumières</a> et les
        {{ counts.communes }} communes, réparties dans les <a href="./provinces/">trois provinces</a>, chacune avec son histoire et ses événements.
      </p>
      <p>
        Pour une lecture suivie, la <a href="./evenements/">chronologie de l'histoire de la Nouvelle-Calédonie</a> présente tous les
        événements année par année, et les <a href="./personnages/">personnages marquants</a> ont leur biographie. Pour une vue
        d'ensemble, la page <a href="./comprendre/">Comprendre l'histoire</a> résume les grandes périodes ; les
        <a href="./ressources-pedagogiques/">ressources pédagogiques</a> proposent des parcours pour la classe.
      </p>
      <h3>Utiliser la carte</h3>
      <ul>
        <li>La frise, en bas, choisit l'année ; chaque point de la carte ouvre la fiche de son événement.</li>
        <li>Le bouton « Carte », en bas à droite, affiche les tribus, les communes, les aires coutumières, les provinces, les villages et d'autres calques.</li>
        <li>La recherche, en haut à gauche, trouve un événement, un personnage, une commune, une tribu, une aire ou une province, par son nom ou par un nom cité dans les textes.</li>
      </ul>
    </dialog>
  </div>
</template>
