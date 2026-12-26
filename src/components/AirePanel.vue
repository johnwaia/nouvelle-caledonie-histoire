<script setup>
import { ref, computed, onMounted } from 'vue'
import MetaSuperficie from './MetaSuperficie.vue'
import PersonPortrait from './PersonPortrait.vue'
import PortraitsCredits from './PortraitsCredits.vue'
import NomLien from './NomLien.vue'
import { SENATEURS_SOURCES, mandatureEnCours, senateursActuels, aPartirDe } from '../utils/maires.js'

const props = defineProps({
  aire: { type: Object, required: true }, // { id, nom, couleur, description, senateurs }
  communes: { type: Array, default: () => [] },
  tribuCount: { type: Number, default: 0 },
})

// Sénateurs coutumiers de l'aire à chaque mandature, et ceux en fonction
const mandatures = computed(() => props.aire.senateurs || [])
const actuels = computed(() => senateursActuels(mandatures.value))
const emit = defineEmits(['close', 'select-commune'])

const closeBtn = ref(null)
onMounted(() => closeBtn.value?.focus())
</script>

<template>
  <!-- Fermeture : croix, clic à l'extérieur du panneau ou touche Échap -->
  <div class="tribu-backdrop" @click.self="emit('close')" @keydown.esc="emit('close')">
    <dialog open class="tribu-panel" aria-modal="true" aria-labelledby="aire-title">
      <button ref="closeBtn" class="tribu-close" aria-label="Fermer" @click="emit('close')">×</button>

      <header class="tribu-head">
        <span class="commune-badge" :style="{ background: aire.couleur }" aria-hidden="true">{{ aire.nom.slice(0, 1) }}</span>
        <div>
          <p class="tribu-kicker">Aire coutumière</p>
          <h2 id="aire-title">{{ aire.nom }}</h2>
        </div>
      </header>

      <dl class="meta">
        <div><dt>Communes</dt><dd>{{ communes.length }}</dd></div>
        <div v-if="tribuCount"><dt>Tribus</dt><dd>{{ tribuCount }}</dd></div>
        <MetaSuperficie :superficie="aire.superficie" />
        <div v-if="actuels.length">
          <dt>Sénateurs coutumiers</dt>
          <dd><template v-for="(s, i) in actuels" :key="i"><template v-if="i"> et </template><NomLien :nom="s.nom" /></template></dd>
        </div>
      </dl>

      <section class="tribu-section">
        <h3>Présentation</h3>
        <p>{{ aire.description }}</p>
        <p>
          La Nouvelle-Calédonie compte huit aires coutumières. Chacune a son conseil coutumier et désigne deux
          représentants au Sénat coutumier.
        </p>
      </section>

      <!-- Sénateurs coutumiers par mandature : tableau de données avec titre et en-têtes (RGAA 5.4, 5.6, 5.7) -->
      <section v-if="mandatures.length" class="tribu-section aire-senateurs">
        <h3>Sénateurs coutumiers</h3>
        <table class="pop-table maires-table senateurs-table">
          <caption>Les deux sénateurs coutumiers de l'aire à chaque mandature du Sénat coutumier, de la première à la plus récente</caption>
          <thead>
            <tr>
              <th scope="col">Mandature</th>
              <th scope="col">Sénateurs</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="m in mandatures" :key="m.debut" :class="{ actuel: mandatureEnCours(m) }">
              <th scope="row">{{ m.debut }}-{{ m.fin }}<span v-if="mandatureEnCours(m)" class="maire-actuel"><span class="visually-hidden">, </span>en cours</span></th>
              <td>
                <ul class="senateurs-sieges">
                  <li v-for="(siege, i) in m.sieges" :key="i">
                    <template v-for="(s, j) in siege" :key="j"
                      ><template v-if="j">, puis </template><PersonPortrait :nom="s.nom" :portrait="s.portrait" /><NomLien :nom="s.nom" /><template v-if="s.depuis"> ({{ aPartirDe(s.depuis) }})</template></template
                    >
                  </li>
                </ul>
              </td>
            </tr>
          </tbody>
        </table>
        <PortraitsCredits :personnes="mandatures.flatMap((m) => m.sieges.flat())" />
        <p class="pop-notes">
          Chaque aire désigne deux sénateurs ; « puis » indique un remplacement en cours de mandature. Sources :
          <template v-for="(src, i) in SENATEURS_SOURCES" :key="i"
            ><template v-if="i"> ; </template
            ><a :href="src.url" target="_blank" rel="noopener noreferrer">{{ src.texte }}<span class="visually-hidden"> (nouvel onglet)</span></a></template
          >.
        </p>
      </section>

      <section v-if="communes.length" class="tribu-section">
        <h3>Communes de l'aire</h3>
        <ul class="aire-communes">
          <li v-for="c in communes" :key="c.id">
            <button type="button" @click="emit('select-commune', c.id)">{{ c.nom }}</button>
          </li>
        </ul>
      </section>

      <section class="sources">
        <h3>Sources</h3>
        <ul>
          <li>Contours : Gouvernement de la Nouvelle-Calédonie (Géorep), Licence Ouverte</li>
          <li>
            <a href="https://fr.wikipedia.org/w/index.php?search=Aires+coutumi%C3%A8res+de+Nouvelle-Cal%C3%A9donie" target="_blank" rel="noopener noreferrer">
              Aires coutumières de Nouvelle-Calédonie (Wikipédia)<span class="visually-hidden"> (nouvel onglet)</span>
            </a>
          </li>
        </ul>
      </section>
    </dialog>
  </div>
</template>
