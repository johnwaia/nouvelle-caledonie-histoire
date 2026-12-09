<script setup>
/*
 * Personnage de l'année : portrait détouré qui apparaît en bas à gauche de la carte
 * pendant les années où il a marqué l'histoire du pays (table « personnages »).
 * Un clic sur le portrait affiche sa biographie ; la fiche liée s'ouvre depuis celle-ci.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { personnagePath } from '../utils/pages.js'
import { listItem } from '../utils/text.js'

const props = defineProps({
  personnage: { type: Object, default: null }, // { id, nom, legende, resume, image, credit, eventId }
})
const emit = defineEmits(['select'])

const open = ref(false)
watch(
  () => props.personnage?.id,
  () => (open.value = false),
)

// Sur la carte, le résumé s'il existe (la biographie complète est sur sa page).
// Mise en forme légère de la biographie : lignes « - … » en liste, **texte** en gras.
// (Texte découpé en morceaux, sans HTML : rien n'est interprété.)
const bold = (text) => text.split(/\*\*(.+?)\*\*/)
const blocks = computed(() => {
  const out = []
  for (const line of String(props.personnage?.resume || props.personnage?.legende || '').split('\n')) {
    const item = listItem(line)
    if (item !== null) {
      const last = out.at(-1)
      if (last?.list) last.items.push(bold(item))
      else out.push({ list: true, items: [bold(item)] })
    } else if (line.trim()) out.push({ list: false, parts: bold(line.trim()) })
  }
  return out
})

// Un clic (ou toucher) ailleurs que sur le personnage, ou la touche Échap, referme la biographie.
const figure = ref(null)
const closeOutside = (e) => {
  if (!figure.value?.contains(e.target)) open.value = false
}
const closeOnEscape = (e) => e.key === 'Escape' && (open.value = false)
watch(open, (on) => {
  const method = on ? 'addEventListener' : 'removeEventListener'
  document[method]('pointerdown', closeOutside, true)
  document[method]('keydown', closeOnEscape)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', closeOutside, true)
  document.removeEventListener('keydown', closeOnEscape)
})
</script>

<template>
  <Transition name="personnage">
    <figure v-if="personnage" ref="figure" :key="personnage.id" class="personnage" :class="{ open }">
      <button
        type="button"
        class="personnage-portrait"
        :aria-expanded="open"
        :aria-label="`${open ? 'Masquer' : 'Afficher'} la biographie de ${personnage.nom}`"
        :title="`${open ? 'Masquer' : 'Afficher'} la biographie de ${personnage.nom}`"
        @click="open = !open"
      >
        <img :src="personnage.image" alt="" :style="{ '--echelle': personnage.echelle || 1 }" />
      </button>
      <figcaption>
        <strong>
          <a v-if="personnage.wikipedia" class="wiki-name" :href="personnage.wikipedia" target="_blank" rel="noopener" :title="`Wikipédia — ${personnage.nom} (nouvel onglet)`">{{ personnage.nom }}<span class="visually-hidden"> (Wikipédia, nouvel onglet)</span></a>
          <template v-else>{{ personnage.nom }}</template>
        </strong>
        <template v-if="open">
          <div v-if="blocks.length" class="personnage-bio">
            <template v-for="(b, i) in blocks" :key="i">
              <ul v-if="b.list">
                <li v-for="(parts, j) in b.items" :key="j">
                  <template v-for="(s, k) in parts" :key="k"><b v-if="k % 2">{{ s }}</b><template v-else>{{ s }}</template></template>
                </li>
              </ul>
              <p v-else>
                <template v-for="(s, k) in b.parts" :key="k"><b v-if="k % 2">{{ s }}</b><template v-else>{{ s }}</template></template>
              </p>
            </template>
          </div>
          <button v-if="personnage.eventId" type="button" class="personnage-link" @click="emit('select', personnage.eventId)">
            Voir la fiche
          </button>
          <a class="personnage-page" :href="personnagePath(personnage.id)">Sa biographie complète</a>
          <small v-if="personnage.credit">Image : {{ personnage.credit }}</small>
        </template>
      </figcaption>
    </figure>
  </Transition>
</template>
