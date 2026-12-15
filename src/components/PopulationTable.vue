<script setup>
/*
 * Population d'une commune ou d'une province aux recensements ISEE (1996 à 2025) : fiches commune et province.
 * Évolution en nombre de personnes, d'un recensement à l'autre et de 1996 à 2025 ; tableau de données
 * avec titre et en-têtes de colonnes et de lignes (RGAA 5.4, 5.6, 5.7).
 */
import { computed } from 'vue'

const props = defineProps({
  populations: { type: Array, default: () => [] }, // { annee, municipale, totale }, par année croissante
  zone: { type: String, default: 'commune' }, // « commune » ou « province »
  note: { type: String, default: '' },
})

const SOURCE_URL = 'https://www.isee.nc/population/recensement'
const number = (n) => n.toLocaleString('fr-FR')
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + number(Math.abs(n))
// Lu « plus » ou « moins » par les lecteurs d'écran, quel que soit le signe affiché
const spoken = (n) => (n > 0 ? 'hausse de ' : n < 0 ? 'baisse de ' : 'stable, ') + number(Math.abs(n))

const rows = computed(() => props.populations.map((p, i) => ({ ...p, ecart: i ? p.municipale - props.populations[i - 1].municipale : null })))
const first = computed(() => props.populations[0])
const last = computed(() => props.populations.at(-1))
const total = computed(() => (first.value && last.value !== first.value ? last.value.municipale - first.value.municipale : null))
const percent = computed(() =>
  total.value === null ? '' : (total.value / first.value.municipale).toLocaleString('fr-FR', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }).replace('-', '−'),
)
</script>

<template>
  <section v-if="populations.length" class="tribu-section commune-population">
    <h3>Population</h3>
    <p class="pop-lead">
      <strong>{{ number(last.municipale) }}</strong> habitants en {{ last.annee }}<template v-if="total !== null"> ;
      de {{ first.annee }} à {{ last.annee }} :
      <strong :class="total > 0 ? 'pop-up' : total < 0 ? 'pop-down' : ''"><span aria-hidden="true">{{ signed(total) }}</span><span class="visually-hidden">{{ spoken(total) }}</span> habitants</strong>
      ({{ percent }})</template>.
    </p>
    <table class="pop-table">
      <caption>Population de la {{ zone }} aux recensements de {{ first.annee }} à {{ last.annee }}</caption>
      <thead>
        <tr>
          <th scope="col">Recensement</th>
          <th scope="col">Population municipale</th>
          <th scope="col">Évolution depuis le recensement précédent</th>
          <th scope="col">Population totale<span class="pop-renvoi" aria-hidden="true">*</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in rows" :key="r.annee">
          <th scope="row">{{ r.annee }}<template v-if="r.annee === 2025"><span class="pop-renvoi" aria-hidden="true">**</span></template></th>
          <td>{{ number(r.municipale) }}</td>
          <td>
            <template v-if="r.ecart === null"><span aria-hidden="true">–</span><span class="visually-hidden">premier recensement du tableau</span></template>
            <template v-else><span aria-hidden="true">{{ signed(r.ecart) }}</span><span class="visually-hidden">{{ spoken(r.ecart) }}</span></template>
          </td>
          <td>{{ number(r.totale) }}</td>
        </tr>
      </tbody>
    </table>
    <p class="pop-notes">
      Population municipale : personnes qui ont leur résidence habituelle dans la {{ zone }}.
      <span aria-hidden="true">*</span> Population totale : population municipale et personnes « comptées à part » (personnes
      rattachées à une tribu de la {{ zone }} qui résident ailleurs, élèves internes,
      militaires…), qui sont aussi comptées dans leur commune de résidence.
      <span aria-hidden="true">**</span> 2025 : population de référence ; les années précédentes : populations légales.
      <template v-if="note"> {{ note }}</template>
    </p>
    <p class="pop-notes">
      Source :
      <a :href="SOURCE_URL" target="_blank" rel="noopener noreferrer">ISEE, recensements de la population<span class="visually-hidden"> (nouvel onglet)</span></a>.
    </p>
  </section>
</template>
