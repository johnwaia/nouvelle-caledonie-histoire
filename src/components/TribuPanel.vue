<script setup>
import { ref, computed, onMounted } from 'vue'
import ProposeButton from './ProposeButton.vue'
import BoldText from './BoldText.vue'
import { tribuHasPage, tribuPath } from '../utils/pages.js'
import { acteChef, CHEFS_NOTE, fonctionChefMin } from '../utils/chefs.js'

const props = defineProps({
  tribu: { type: Object, required: true },
  communeId: { type: String, default: null }, // page de la commune, où sont présentées les tribus sans page propre
  // Événements de la frise qui concernent la tribu (rattachés automatiquement : src/utils/rattachement.js)
  evenements: { type: Array, default: () => [] },
})
const emit = defineEmits(['close', 'select-event'])

const closeBtn = ref(null)
onMounted(() => closeBtn.value?.focus())

const CASE_IMG = import.meta.env.BASE_URL + 'images/case_kanak_icone.png'
// « Ouvéa — Ouvéa (îles Loyauté) » → « Ouvéa (îles Loyauté) »
const localisation = computed(() => {
  const { commune = '', ile } = props.tribu
  if (!ile) return commune
  return ile.startsWith(commune) ? ile : `${commune} — ${ile}`
})
const chefs = computed(() => props.tribu.chefs || [])
const hasInfos = computed(() => !!(props.tribu.origines || props.tribu.evenements?.length || props.evenements.length))
</script>

<template>
  <!-- Fermeture : croix, clic à l'extérieur du panneau ou touche Échap -->
  <div class="tribu-backdrop" @click.self="emit('close')" @keydown.esc="emit('close')">
    <dialog open class="tribu-panel" aria-modal="true" aria-labelledby="tribu-title">
      <button ref="closeBtn" class="tribu-close" aria-label="Fermer" @click="emit('close')">×</button>

      <header class="tribu-head">
        <img :src="CASE_IMG" alt="" width="160" height="133" />
        <div>
          <p class="tribu-kicker">Tribu</p>
          <h2 id="tribu-title">{{ tribu.nom }}</h2>
          <p v-if="tribu.nomLocal && tribu.nomLocal !== tribu.nom" class="tribu-local"><span class="visually-hidden">Nom en langue : </span>{{ tribu.nomLocal }}</p>
        </div>
      </header>

      <dl class="meta">
        <div><dt>Localisation</dt><dd>{{ localisation }}</dd></div>
        <div v-if="tribu.aire"><dt>Aire coutumière</dt><dd>{{ tribu.aire }}</dd></div>
      </dl>

      <section v-if="chefs.length" class="tribu-section" aria-labelledby="tribu-chefs">
        <h3 id="tribu-chefs">Chefferie</h3>
        <ul class="chefs-liste">
          <li v-for="(c, i) in chefs" :key="i">
            <strong>{{ c.nom }}</strong>, {{ fonctionChefMin(c) }} : {{ acteChef(c) }}
            (<a v-if="c.source" :href="c.source" target="_blank" rel="noopener noreferrer">{{ c.deliberation }} du Sénat coutumier<span class="visually-hidden"> (nouvel onglet)</span></a><template v-else>{{ c.deliberation }} du Sénat coutumier</template>).
          </li>
        </ul>
        <p class="pop-notes">{{ CHEFS_NOTE }}</p>
      </section>

      <section v-if="tribu.origines" class="tribu-section">
        <h3>Origines</h3>
        <p><BoldText :text="tribu.origines" /></p>
      </section>

      <section v-if="tribu.evenements?.length || evenements.length" class="tribu-section">
        <h3>Événements marquants</h3>
        <ol v-if="tribu.evenements?.length" class="tribu-events">
          <li v-for="(ev, i) in tribu.evenements" :key="i">
            <strong>{{ ev.date }}</strong>
            <span><BoldText :text="ev.texte" /></span>
          </li>
        </ol>
        <!-- Événements de la frise : chacun ouvre sa fiche -->
        <ol v-if="evenements.length" class="tribu-events">
          <li v-for="ev in evenements" :key="ev.id">
            <strong>{{ ev.dateText }}</strong>
            <span><button type="button" class="meta-link" :aria-label="`${ev.title} : ouvrir la fiche de l'événement`" @click="emit('select-event', ev.id)">{{ ev.title }}</button></span>
          </li>
        </ol>
      </section>

      <p v-if="!hasInfos" class="tribu-todo">
        L'histoire de cette tribu n'a pas encore été rédigée.
      </p>

      <section v-if="tribu.sources?.length" class="sources">
        <h3>Sources et pour aller plus loin</h3>
        <ul>
          <li v-for="(s, i) in tribu.sources" :key="i">
            <a v-if="s.url" :href="s.url" target="_blank" rel="noopener noreferrer">{{ s.label }}<span class="visually-hidden"> (nouvel onglet)</span></a>
            <span v-else>{{ s.label }}</span>
          </li>
        </ul>
      </section>

      <!-- Page lisible sans la carte (référencement) : la tribu, ou sa commune qui la présente -->
      <p v-if="tribuPath(tribu, communeId)" class="ev-permalink">
        <a :href="tribuPath(tribu, communeId)">{{ tribuHasPage(tribu) ? `Page de la tribu ${tribu.nom}` : `Page de la commune ${tribu.commune}` }}</a>
      </p>

      <ProposeButton type="tribus" :item="tribu" :can-modify="hasInfos" />
    </dialog>
  </div>
</template>
