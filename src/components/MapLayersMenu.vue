<script setup>
/**
 * Bouton unique « Carte » : ouvre une liste des calques (tribus, communes, aires coutumières,
 * provinces, relief, villages et hameaux, mines, groupes économiques) à sélectionner (cercle plein quand le calque est affiché). Se ferme par Échap ou un clic ailleurs.
 * items : [{ key, label, icon: 'case' | 'commune' | 'aire' | 'province' | 'relief' | 'village' | 'mine' | couleur, on, disabled, section, count, unit }]
 * logo : image du groupe économique, montrée à la place de sa pastille de couleur.
 * count / unit : nombre d'éléments que le calque affiche, montré à droite quand il est sélectionné (« 352 », lu « 352 tribus »).
 * Les éléments qui ont une « section » forment une rubrique à part, avec son titre et son aide (sectionHints).
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  items: { type: Array, required: true },
  caseIcon: { type: String, default: '' },
  // Animations continues (vidéo, pulsation des points, logos animés, défilement des images), RGAA 13.8
  motion: { type: Boolean, default: true },
  motionLocked: { type: Boolean, default: false }, // le système demande déjà moins d'animations
  sectionHints: { type: Object, default: () => ({}) }, // aide affichée sous chaque rubrique
  placement: { type: String, default: 'down' }, // 'up' : la liste s'ouvre au-dessus du bouton (bas de la carte)
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['toggle', 'toggle-motion'])

const open = ref(false)
const root = ref(null)
const trigger = ref(null)
const active = computed(() => props.items.filter((i) => i.on))
const DOTS = { village: 'village-dot', commune: 'commune-dot', aire: 'aire-dot', province: 'province-dot', relief: 'relief-dot' }
const MINE_LOGO = import.meta.env.BASE_URL + 'images/logo_mine.jpg' // même pioche que les points de la carte
// Calques sans rubrique d'abord, puis une rubrique par « section », dans l'ordre d'apparition.
const groups = computed(() => {
  const list = [{ title: null, items: [] }]
  for (const i of props.items) {
    const title = i.section || null
    let g = list.find((x) => x.title === title)
    if (!g) list.push((g = { title, items: [] }))
    g.items.push(i)
  }
  return list.filter((g) => g.items.length)
})

function onOutside(e) {
  if (!root.value?.contains(e.target)) open.value = false
}
// Ouverte vers le haut : la liste ne dépasse pas le haut de la carte (elle défile si besoin).
const maxHeight = ref(null)
function fitMenu() {
  if (props.placement !== 'up' || !trigger.value) return
  const area = root.value?.closest('main') || document.body
  maxHeight.value = Math.max(160, trigger.value.getBoundingClientRect().top - area.getBoundingClientRect().top - 16) + 'px'
}
watch(open, (v) => {
  if (v) {
    fitMenu()
    document.addEventListener('pointerdown', onOutside)
    window.addEventListener('resize', fitMenu)
  } else {
    document.removeEventListener('pointerdown', onOutside)
    window.removeEventListener('resize', fitMenu)
  }
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onOutside)
  window.removeEventListener('resize', fitMenu)
})

// Échap ne concerne le menu que s'il est ouvert ; fermé, il laisse passer (infobulles de la carte).
async function onEsc(e) {
  if (!open.value) return
  e.stopPropagation()
  await closeAndFocus()
}
async function closeAndFocus() {
  open.value = false
  await nextTick()
  trigger.value?.focus()
}
</script>

<template>
  <div ref="root" class="calques" :class="{ 'calques-up': placement === 'up' }" @keydown.esc="onEsc">
    <button
      ref="trigger"
      class="tribus-toggle"
      :class="{ on: active.length }"
      :aria-expanded="open"
      aria-controls="calques-menu"
      :disabled="disabled"
      @click="open = !open"
    >
      <svg class="fonction-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2 1 8l11 6 11-6zM3.6 12.2 1 13.6l11 6 11-6-2.6-1.4L12 16.8zm0 4.6L1 18.2l11 6 11-6-2.6-1.4L12 21.4z" />
      </svg>
      Carte<span class="visually-hidden"> : éléments à afficher</span>
      <span v-if="active.length" class="calques-count">
        <span class="visually-hidden">, </span>{{ active.length }}<span class="visually-hidden">{{ active.length > 1 ? ' calques affichés' : ' calque affiché' }}</span>
      </span>
      <svg class="calques-chevron" :class="{ up: open }" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    <div v-show="open" id="calques-menu" class="calques-menu" :style="maxHeight ? { maxHeight } : null">
      <template v-for="(g, gi) in groups" :key="g.title || 'calques'">
        <p class="calques-title" :class="{ 'calques-title-2': gi }">{{ g.title || 'Afficher sur la carte' }}</p>
        <ul>
          <li v-for="i in g.items" :key="i.key">
            <button
              class="calques-item"
              :class="{ on: i.on }"
              :aria-pressed="i.on"
              :disabled="i.disabled"
              @click="emit('toggle', i.key)"
            >
              <span class="calques-check" aria-hidden="true"></span>
              <img v-if="i.icon === 'case'" :src="caseIcon" alt="" width="160" height="133" />
              <span v-else-if="i.logo" class="calques-logo" aria-hidden="true"><img :src="i.logo" alt="" /></span>
              <span v-else-if="i.icon === 'mine'" class="mine-dot" aria-hidden="true"><img :src="MINE_LOGO" alt="" width="16" height="16" /></span>
              <span v-else-if="DOTS[i.icon]" :class="DOTS[i.icon]" aria-hidden="true"></span>
              <span v-else class="calques-swatch" :style="{ background: i.icon }" aria-hidden="true"></span>
              <span class="calques-label">{{ i.label }}</span>
              <span v-if="i.on && i.count" class="calques-n"><span class="visually-hidden">{{ ', ' }}</span>{{ i.count }}<span class="visually-hidden">{{ ` ${i.unit} sur la carte` }}</span></span>
            </button>
          </li>
        </ul>
        <p v-if="g.title ? sectionHints[g.title] : true" class="calques-hint">
          {{ g.title ? sectionHints[g.title] : 'Un seul à la fois : tribus ou communes, aires ou provinces, communes ou mines ; villages sans tribus ni communes ; villages, mines ou un groupe. Les événements s’effacent tant qu’un calque est affiché (sauf le relief).' }}
        </p>
      </template>
      <p class="calques-title calques-title-2">Mouvements</p>
      <ul>
        <li>
          <button
            class="calques-item"
            :class="{ on: motion }"
            :aria-pressed="motion"
            :disabled="motionLocked"
            aria-describedby="calques-motion-hint"
            @click="emit('toggle-motion')"
          >
            <span class="calques-check" aria-hidden="true"></span>
            Animations
          </button>
        </li>
      </ul>
      <p id="calques-motion-hint" class="calques-hint">
        {{ motionLocked ? 'Arrêtées par le réglage « réduire les animations » de votre appareil.' : 'Vidéo de l’en-tête, nuages, houle de la frise, points qui pulsent, drapeaux au vent, défilement des images.' }}
      </p>
    </div>
  </div>
</template>
