<script setup>
/*
 * Fiche d'une personne citée sur le site sans avoir de page (titulaire d'une fonction, maire, sénateur coutumier,
 * nom cité dans une fiche), ouverte depuis la recherche : ses rôles et les fiches qui la citent, chacune ouvrant
 * sa fiche. Même cadre modal que la fiche d'une tribu (RGAA 7.1, 12.8).
 */
import { ref, onMounted } from 'vue'

defineProps({
  personne: { type: Object, required: true }, // utils/personnes.js
})
const emit = defineEmits(['close', 'select-event', 'select-commune', 'select-aire', 'select-tribu'])

const closeBtn = ref(null)
onMounted(() => closeBtn.value?.focus())
</script>

<template>
  <div class="tribu-backdrop" @click.self="emit('close')" @keydown.esc="emit('close')">
    <dialog open class="tribu-panel" aria-modal="true" aria-labelledby="personne-title">
      <button ref="closeBtn" class="tribu-close" aria-label="Fermer" @click="emit('close')">×</button>

      <header class="tribu-head">
        <span class="commune-badge personne-badge" aria-hidden="true">{{ personne.nom.slice(0, 1) }}</span>
        <div>
          <p class="tribu-kicker">Personne citée</p>
          <h2 id="personne-title">{{ personne.nom }}</h2>
        </div>
      </header>

      <p v-if="personne.wikipedia" class="personne-wiki">
        <a :href="personne.wikipedia" target="_blank" rel="noopener noreferrer">Sa page Wikipédia<span class="visually-hidden"> : {{ personne.nom }} (nouvel onglet)</span></a>
      </p>

      <section v-if="personne.fonctions.length" class="tribu-section">
        <h3>Fonctions</h3>
        <ul class="personne-roles">
          <li v-for="(f, i) in personne.fonctions" :key="i">
            <strong>{{ f.fonction }}</strong>, {{ f.periode }}<template v-if="f.precision"> <span class="muted">({{ f.precision }})</span></template>
          </li>
        </ul>
      </section>

      <section v-if="personne.maires.length" class="tribu-section">
        <h3>Maire</h3>
        <ul class="aire-communes personne-liens">
          <li v-for="(m, i) in personne.maires" :key="i">
            <button type="button" @click="emit('select-commune', m.communeId)">{{ m.commune }}</button>
            <span class="muted">{{ m.periode }}<template v-if="m.parti"> · {{ m.parti }}</template></span>
          </li>
        </ul>
      </section>

      <section v-if="personne.chefferies?.length" class="tribu-section">
        <h3>Chefferie</h3>
        <ul class="aire-communes personne-liens">
          <li v-for="(c, i) in personne.chefferies" :key="i">
            <button v-if="c.tribuId" type="button" @click="emit('select-tribu', c.tribuId)">{{ c.lieu }}</button>
            <button v-else type="button" @click="emit('select-commune', c.communeId)">{{ c.fonction }}</button>
            <span class="muted">{{ c.tribuId ? c.fonction + ' : ' : '' }}{{ c.acte }}</span>
          </li>
        </ul>
      </section>

      <section v-if="personne.senats.length" class="tribu-section">
        <h3>Sénateur coutumier</h3>
        <ul class="aire-communes personne-liens">
          <li v-for="(s, i) in personne.senats" :key="i">
            <button type="button" @click="emit('select-aire', s.aireId)">Aire {{ s.aire }}</button>
            <span class="muted">mandature {{ s.periode }}<template v-if="s.depuis">, depuis {{ s.depuis }}</template></span>
          </li>
        </ul>
      </section>

      <section v-if="personne.evenements.length" class="tribu-section">
        <h3>Cité dans les événements</h3>
        <ul class="aire-communes personne-liens">
          <li v-for="e in personne.evenements" :key="e.id">
            <button type="button" @click="emit('select-event', e.id)">{{ e.title }}</button>
            <span class="muted">{{ e.dateText }}</span>
          </li>
        </ul>
      </section>

      <section v-if="personne.communes.length" class="tribu-section">
        <h3>Cité dans l'histoire des communes</h3>
        <ul class="aire-communes personne-liens">
          <li v-for="c in personne.communes" :key="c.id">
            <button type="button" @click="emit('select-commune', c.id)">{{ c.nom }}</button>
          </li>
        </ul>
      </section>
    </dialog>
  </div>
</template>
