<script setup>
import { computed, ref, onMounted } from 'vue'
import MetaSuperficie from './MetaSuperficie.vue'
import PersonPortrait from './PersonPortrait.vue'
import PortraitsCredits from './PortraitsCredits.vue'
import PopulationTable from './PopulationTable.vue'
import NomLien from './NomLien.vue'
import Drapeau from './Drapeau.vue'
import { mandatPeriode, presidentsProvince, presidentsSources } from '../utils/maires.js'

const props = defineProps({
  province: { type: Object, required: true }, // { id, nom, couleur, chefLieu, description }
  communes: { type: Array, default: () => [] },
  aires: { type: Array, default: () => [] }, // noms des aires coutumières présentes dans la province
  tribuCount: { type: Number, default: 0 },
  fonctions: { type: Array, default: () => [] }, // fonctions politiques : les présidents de province en sont tirés
})

// Présidents successifs de l'assemblée de province, depuis 1989
const presidents = computed(() => presidentsProvince(props.fonctions, props.province.id))
const president = computed(() => presidents.value.findLast((m) => !m.fin) || null)
const presidentsSrc = computed(() => presidentsSources(presidents.value, props.fonctions))
const emit = defineEmits(['close', 'select-commune'])

// La commune de Poya est partagée entre deux provinces : les chiffres sont ceux de l'ISEE, pas la somme des communes.
const POYA = computed(() =>
  props.province.id === 'iles' ? '' : 'La commune de Poya est partagée entre la province Nord et la province Sud : chacune compte les habitants de sa partie.',
)
// Logo officiel de chaque province (public/images)
const LOGOS = { nord: 'Logo-Province-Nord.jpg', sud: 'logo_p_Sud.jpg', iles: 'logo_p_iles.webp' }
const logo = computed(() => LOGOS[props.province.id] && import.meta.env.BASE_URL + 'images/' + LOGOS[props.province.id])

const population = computed(() => props.province.populations?.at(-1) || null)

const closeBtn = ref(null)
onMounted(() => closeBtn.value?.focus())
</script>

<template>
  <!-- Fermeture : croix, clic à l'extérieur du panneau ou touche Échap -->
  <div class="tribu-backdrop" @click.self="emit('close')" @keydown.esc="emit('close')">
    <dialog open class="tribu-panel" aria-modal="true" aria-labelledby="province-title">
      <button ref="closeBtn" class="tribu-close" aria-label="Fermer" @click="emit('close')">×</button>

      <header class="tribu-head">
        <img v-if="logo" class="province-logo" :src="logo" :alt="'Logo de la ' + province.nom" />
        <span v-else class="commune-badge" :style="{ background: province.couleur }" aria-hidden="true">P</span>
        <div>
          <p class="tribu-kicker">Province</p>
          <h2 id="province-title">{{ province.nom }}</h2>
        </div>
      </header>

      <dl class="meta">
        <div><dt>Chef-lieu</dt><dd>{{ province.chefLieu }}</dd></div>
        <div v-if="president"><dt>Présidence</dt><dd><NomLien :nom="president.nom" :wikipedia="president.wikipedia" /></dd></div>
        <div><dt>Communes</dt><dd>{{ communes.length }}</dd></div>
        <div v-if="tribuCount"><dt>Tribus</dt><dd>{{ tribuCount }}</dd></div>
        <div v-if="population"><dt>Population ({{ population.annee }})</dt><dd>{{ population.municipale.toLocaleString('fr-FR') }} habitants</dd></div>
        <MetaSuperficie :superficie="province.superficie" />
      </dl>

      <section class="tribu-section">
        <h3>Présentation</h3>
        <p>{{ province.description }}</p>
        <p>
          Les trois provinces ont été créées par les accords de Matignon-Oudinot (1988) ; les premières élections
          provinciales ont eu lieu en 1989. Chaque province est administrée par une assemblée élue, dont une partie
          des membres siège au Congrès de la Nouvelle-Calédonie.
        </p>
      </section>

      <!-- Présidents successifs : tableau de données avec titre et en-têtes (RGAA 5.4, 5.6, 5.7) -->
      <section v-if="presidents.length" class="tribu-section province-presidents">
        <h3>Présidents de la province</h3>
        <table class="pop-table maires-table">
          <caption>Les {{ presidents.length }} mandats de président de l'assemblée de la province, du premier au plus récent</caption>
          <thead>
            <tr>
              <th scope="col">Mandat</th>
              <th scope="col">Nom</th>
              <th scope="col">Parti</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(m, i) in presidents" :key="i" :class="{ actuel: !m.fin }">
              <td>{{ mandatPeriode(m) }}</td>
              <th scope="row"><PersonPortrait :nom="m.nom" :portrait="m.portrait" /><NomLien :nom="m.nom" :wikipedia="m.wikipedia" /><span v-if="!m.fin" class="maire-actuel"><span class="visually-hidden">, </span>en fonction</span><small v-if="m.note" class="maire-note">{{ m.note }}</small></th>
              <td><Drapeau :nom="m.nom" :libelles="[m.parti]" /> {{ m.parti || '–' }}</td>
            </tr>
          </tbody>
        </table>
        <PortraitsCredits :personnes="presidents" />
        <p class="pop-notes">
          Sources :
          <template v-for="(s, i) in presidentsSrc" :key="i"
            ><template v-if="i"> ; </template
            ><a v-if="s.url" :href="s.url" target="_blank" rel="noopener noreferrer">{{ s.texte }}<span class="visually-hidden"> (nouvel onglet)</span></a
            ><template v-else>{{ s.texte }}</template></template
          >.
        </p>
      </section>

      <PopulationTable :populations="province.populations || []" zone="province" :note="POYA" />

      <section v-if="aires.length" class="tribu-section">
        <h3>Aires coutumières</h3>
        <p>{{ aires.join(' · ') }}</p>
      </section>

      <section v-if="communes.length" class="tribu-section">
        <h3>Communes de la province</h3>
        <ul class="aire-communes">
          <li v-for="c in communes" :key="c.id">
            <button type="button" @click="emit('select-commune', c.id)">{{ c.nom }}</button>
          </li>
        </ul>
      </section>

      <section class="sources">
        <h3>Sources</h3>
        <ul>
          <li>Contours : Gouvernement de la Nouvelle-Calédonie (Géorep, limites administratives), Licence Ouverte</li>
          <li>
            <a href="https://fr.wikipedia.org/w/index.php?search=Provinces+de+la+Nouvelle-Cal%C3%A9donie" target="_blank" rel="noopener noreferrer">
              Provinces de la Nouvelle-Calédonie (Wikipédia)<span class="visually-hidden"> (nouvel onglet)</span>
            </a>
          </li>
        </ul>
      </section>
    </dialog>
  </div>
</template>
