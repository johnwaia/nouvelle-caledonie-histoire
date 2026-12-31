<script setup>
import { ref, computed, onMounted } from 'vue'
import MetaSuperficie from './MetaSuperficie.vue'
import PersonPortrait from './PersonPortrait.vue'
import PortraitsCredits from './PortraitsCredits.vue'
import PhotoFigure from './PhotoFigure.vue'
import BoldText from './BoldText.vue'
import PopulationTable from './PopulationTable.vue'
import ProposeButton from './ProposeButton.vue'
import NomLien from './NomLien.vue'
import Drapeau from './Drapeau.vue'
import { anneeDuMandat } from '../utils/camps.js'
import { communePath } from '../utils/pages.js'
import { mandatPeriode, maireActuel, MAIRES_SOURCE } from '../utils/maires.js'
import { acteChef, CHEFS_NOTE, fonctionChefMin } from '../utils/chefs.js'

const props = defineProps({
  commune: { type: Object, required: true },
  tribus: { type: Array, default: () => [] },
  // Fiches de l'aire et de la province de la commune, quand elles existent : ouvertes par un bouton (RGAA 7.3)
  aireId: { type: String, default: null },
  provinceId: { type: String, default: null },
})
const emit = defineEmits(['close', 'select-tribu', 'select-aire', 'select-province'])

const closeBtn = ref(null)
onMounted(() => closeBtn.value?.focus())

// Une ligne courte qui se termine par un point (« Époque précoloniale. ») est un sous-titre de Wikipédia.
const paragraphs = (text) =>
  String(text || '')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => ({ text: p, title: p.length < 70 && /^[^.]+\.$/.test(p) }))
const histoire = computed(() => paragraphs(props.commune.histoireManuelle || props.commune.histoire))
const resume = computed(() => paragraphs(props.commune.resume))
const POYA = 'Poya est partagée entre la province Nord et la province Sud (décret du 26 avril 1989).'
// Source du nom kanak : « libellé|adresse »
const nomKanakSource = computed(() => {
  if (!props.commune.nomKanakSource) return null
  const [label, url] = props.commune.nomKanakSource.split('|')
  return { label, url }
})
const population = computed(() => props.commune.populations?.at(-1) || null)
const maires = computed(() => props.commune.maires || [])
const grandsChefs = computed(() => props.commune.grandsChefs || [])
const maire = computed(() => maireActuel(maires.value))
</script>

<template>
  <!-- Fermeture : croix, clic à l'extérieur du panneau ou touche Échap -->
  <div class="tribu-backdrop" @click.self="emit('close')" @keydown.esc="emit('close')">
    <dialog open class="tribu-panel" aria-modal="true" aria-labelledby="commune-title">
      <button ref="closeBtn" class="tribu-close" aria-label="Fermer" @click="emit('close')">×</button>

      <PhotoFigure :image="commune.image" :alt="commune.nom" />

      <header class="tribu-head">
        <span class="commune-badge" aria-hidden="true">{{ commune.nom.slice(0, 1) }}</span>
        <div>
          <p class="tribu-kicker">Commune</p>
          <h2 id="commune-title">{{ commune.nom }}</h2>
          <p v-if="commune.nomKanak" class="tribu-local"><span class="visually-hidden">Nom kanak : </span>{{ commune.nomKanak }}</p>
        </div>
      </header>

      <dl class="meta">
        <div>
          <dt>Province</dt>
          <dd>
            <button v-if="provinceId" type="button" class="meta-link" :aria-label="`Province ${commune.province} : ouvrir la fiche`" @click="emit('select-province', provinceId)">{{ commune.province }}</button>
            <template v-else>{{ commune.province }}</template>
          </dd>
        </div>
        <div>
          <dt>Aire coutumière</dt>
          <dd>
            <button v-if="aireId" type="button" class="meta-link" :aria-label="`Aire coutumière ${commune.aire} : ouvrir la fiche`" @click="emit('select-aire', aireId)">{{ commune.aire }}</button>
            <template v-else>{{ commune.aire }}</template>
          </dd>
        </div>
        <div v-if="tribus.length"><dt>Tribus</dt><dd>{{ tribus.length }}</dd></div>
        <div v-if="maire"><dt>Maire</dt><dd><Drapeau :nom="maire.nom" :libelles="[maire.parti]" :annee="anneeDuMandat(maire)" /><NomLien :nom="maire.nom" :wikipedia="maire.wikipedia" /></dd></div>
        <div v-if="population"><dt>Population ({{ population.annee }})</dt><dd>{{ population.municipale.toLocaleString('fr-FR') }} habitants</dd></div>
        <MetaSuperficie :superficie="commune.superficie" />
      </dl>

      <section v-if="resume.length" class="tribu-section">
        <h3>Présentation</h3>
        <p v-for="(p, i) in resume" :key="i"><BoldText :text="p.text" /></p>
      </section>

      <PopulationTable :populations="commune.populations || []" zone="commune" :note="commune.id === 'poya' ? POYA : ''" />

      <!-- Maires successifs : tableau de données avec titre et en-têtes (RGAA 5.4, 5.6, 5.7) -->
      <section v-if="maires.length" class="tribu-section commune-maires">
        <h3>Maires</h3>
        <table class="pop-table maires-table">
          <caption>Les {{ maires.length }} mandats de maire de la commune, du premier au plus récent</caption>
          <thead>
            <tr>
              <th scope="col">Mandat</th>
              <th scope="col">Maire</th>
              <th scope="col">Parti</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(m, i) in maires" :key="i" :class="{ actuel: !m.fin }">
              <td>{{ mandatPeriode(m) }}</td>
              <th scope="row"><PersonPortrait :nom="m.nom" :portrait="m.portrait" /><NomLien :nom="m.nom" :wikipedia="m.wikipedia" /><span v-if="!m.fin" class="maire-actuel"><span class="visually-hidden">, </span>en fonction</span><small v-if="m.note" class="maire-note">{{ m.note }}</small></th>
              <td><Drapeau :nom="m.nom" :libelles="[m.parti]" :annee="anneeDuMandat(m)" /> {{ m.parti || '–' }}</td>
            </tr>
          </tbody>
        </table>
        <p class="pop-notes">Source : {{ MAIRES_SOURCE }}.</p>
        <PortraitsCredits :personnes="maires" />
      </section>

      <section v-if="grandsChefs.length" class="tribu-section" aria-labelledby="commune-chefs">
        <h3 id="commune-chefs">Grande chefferie</h3>
        <ul class="chefs-liste">
          <li v-for="(c, i) in grandsChefs" :key="i">
            <strong>{{ c.nom }}</strong>, {{ fonctionChefMin(c) }} : {{ acteChef(c) }}
            (<a v-if="c.source" :href="c.source" target="_blank" rel="noopener noreferrer">{{ c.deliberation }} du Sénat coutumier<span class="visually-hidden"> (nouvel onglet)</span></a><template v-else>{{ c.deliberation }} du Sénat coutumier</template>).
          </li>
        </ul>
        <p class="pop-notes">{{ CHEFS_NOTE }}</p>
      </section>

      <section v-if="tribus.length" class="tribu-section">
        <h3>Tribus de la commune</h3>
        <ul class="aire-communes">
          <li v-for="t in tribus" :key="t.id">
            <button type="button" @click="emit('select-tribu', t.id)">{{ t.nom }}</button>
          </li>
        </ul>
      </section>

      <section v-if="histoire.length" class="tribu-section">
        <h3>Histoire</h3>
        <template v-for="(p, i) in histoire" :key="i">
          <h4 v-if="p.title" class="commune-subtitle">{{ p.text.slice(0, -1) }}</h4>
          <p v-else><BoldText :text="p.text" /></p>
        </template>
      </section>
      <p v-else class="tribu-todo">L'histoire de cette commune n'est pas encore disponible.</p>

      <section class="sources">
        <h3>Sources et pour aller plus loin</h3>
        <ul>
          <li v-if="commune.wikipedia">
            <a :href="commune.wikipedia" target="_blank" rel="noopener noreferrer">{{ commune.nom }} (Wikipédia)<span class="visually-hidden"> (nouvel onglet)</span></a>
            — extraits sous licence
            <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.fr" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0<span class="visually-hidden"> (nouvel onglet)</span></a>
          </li>
          <li v-if="commune.contour">Contour : Gouvernement de la Nouvelle-Calédonie (Géorep, limites communales simplifiées), Licence Ouverte</li>
          <li v-if="nomKanakSource">
            Nom kanak :
            <a v-if="nomKanakSource.url" :href="nomKanakSource.url" target="_blank" rel="noopener noreferrer">{{ nomKanakSource.label }}<span class="visually-hidden"> (nouvel onglet)</span></a>
            <template v-else>{{ nomKanakSource.label }}</template>
          </li>
          <li v-for="(s, i) in commune.sources || []" :key="i">
            <a v-if="s.url" :href="s.url" target="_blank" rel="noopener noreferrer">{{ s.label }}<span class="visually-hidden"> (nouvel onglet)</span></a>
            <span v-else>{{ s.label }}</span>
          </li>
        </ul>
      </section>

      <!-- Page lisible sans la carte (référencement) -->
      <p class="ev-permalink"><a :href="communePath(commune.id)">Page de la commune {{ commune.nom }}</a></p>

      <ProposeButton type="communes" :item="commune" />
    </dialog>
  </div>
</template>
