<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { yearLabel } from '../utils/dates'
import { animationsOn } from '../utils/motion'

/*
 * Frise en carrousel : un élément par année contenant au moins un événement.
 * L'année sélectionnée est centrée et mise en avant ; faire défiler le carrousel
 * (molette, glisser, doigt) sélectionne l'année qui s'arrête au centre.
 */
const props = defineProps({
  years: { type: Array, default: () => [] }, // [{ year, count }], triés, jamais vides
  selectedYear: { type: Number, default: null },
})
const emit = defineEmits(['select-year'])

const track = ref(null)
const frise = ref(null)
const dragging = ref(false)

const index = computed(() => props.years.findIndex((y) => y.year === props.selectedYear))

/* ---------- Saisie directe de l'année ---------- */
// Champ texte avec la liste des années (datalist) : on tape une année ou on la choisit dans la liste.
// Une année sans événement mène à l'année la plus proche qui en a.
const draft = ref(null) // texte en cours de saisie ; null : le champ affiche l'année choisie
const hint = ref('')
let hintTimer = 0
// « 1985 », « 1100 av. J.-C. » ou « -1100 » : année saisie, ou null si illisible.
function parseYear(text) {
  const m = /-?\d{1,4}/.exec(String(text))
  if (!m) return null
  const n = Number(m[0])
  return /av/i.test(text) ? -Math.abs(n) : n
}
function goToTyped(text) {
  const wanted = parseYear(text)
  if (wanted === null || !props.years.length) return false
  const best = props.years.reduce((a, y) => (Math.abs(y.year - wanted) < Math.abs(a.year - wanted) ? y : a), props.years[0])
  clearTimeout(hintTimer)
  hint.value = best.year === wanted ? '' : `Aucun événement en ${yearLabel(wanted)} : ${yearLabel(best.year)}`
  if (hint.value) hintTimer = setTimeout(() => (hint.value = ''), 3500)
  if (best.year !== props.selectedYear) emit('select-year', best.year)
  return true
}
function onYearFocus() {
  draft.value = '' // champ vide : la liste propose toutes les années
}
// Écran tactile : pas de liste déroulante des années (sur certains Android, elle s'ouvre à la place
// du clavier) ; la frise sert déjà à choisir une année au doigt.
const touchScreen = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches
// Clavier fermé par l'utilisateur (bouton retour d'Android) alors que le champ garde le focus :
// un nouveau toucher ne le rouvre pas toujours. On redonne alors le focus au champ, dans le geste.
let focusedBeforeTouch = false
function onYearPointerDown(e) {
  focusedBeforeTouch = e.pointerType !== 'mouse' && document.activeElement === e.target
}
function onYearClick(e) {
  if (!focusedBeforeTouch) return
  focusedBeforeTouch = false
  e.target.blur()
  e.target.focus()
}
function onYearInput(e) {
  draft.value = e.target.value
  // Année choisie dans la liste (et non tapée) : on y va tout de suite.
  const picked = !e.inputType || e.inputType === 'insertReplacementText'
  if (picked && props.years.some((y) => yearLabel(y.year) === e.target.value)) submitYear(e)
}
function submitYear(e) {
  if (draft.value && goToTyped(draft.value)) e.target.blur()
  draft.value = null
}
function cancelYear(e) {
  draft.value = null
  e.target.blur()
}

/* ---------- Sélection ---------- */
function selectAt(i) {
  const y = props.years[Math.max(0, Math.min(props.years.length - 1, i))]
  if (y && y.year !== props.selectedYear) emit('select-year', y.year)
}
const step = (delta) => selectAt(index.value + delta)
function onItemClick(year) {
  if (suppressClick) return
  if (year === props.selectedYear) centerActive()
  else emit('select-year', year)
}

/* ---------- Centrage ---------- */
// Défilement déclenché par le code : tant qu'il n'a pas atteint sa cible, il ne doit pas
// être pris pour un défilement de l'utilisateur (qui changerait l'année sélectionnée).
let programmatic = null // { left, until }
function centerActive(behavior = 'smooth') {
  const el = track.value
  const item = el?.querySelector('.yc-item.active')
  if (!item) return
  const max = el.scrollWidth - el.clientWidth
  const left = Math.max(0, Math.min(max, item.offsetLeft + item.offsetWidth / 2 - el.clientWidth / 2))
  if (Math.abs(el.scrollLeft - left) < 1) return
  programmatic = { left, until: performance.now() + 3000 }
  el.scrollTo({ left, behavior })
}

// Une seule année dans l'ordre de tabulation (RGAA 12.8) : les flèches changent d'année, et le
// focus suit l'année choisie s'il était sur la frise.
watch(
  () => props.selectedYear,
  () =>
    nextTick(() => {
      centerActive()
      if (document.activeElement?.classList.contains('yc-item')) track.value?.querySelector('.yc-item.active')?.focus({ preventScroll: true })
    }),
)
watch(() => props.years, () => nextTick(() => centerActive('auto')))

/* ---------- Houle ---------- */
// Passage rapide de plusieurs années : les vagues du haut de la frise roulent dans le sens du défilement
// (une période, moins de 2 secondes ; rien si les animations sont arrêtées, RGAA 13.8).
const SWELL_YEARS = 2.5 // années parcourues d'affilée (défilement continu) avant que la houle parte
const SWELL_MS = 1400
let lastLeft = null
let lastScrollAt = 0
let burst = 0
let swelling = []
function onSwellScroll() {
  const el = track.value
  const now = performance.now()
  const dx = lastLeft === null ? 0 : el.scrollLeft - lastLeft
  burst = now - lastScrollAt < 200 && Math.sign(dx) === Math.sign(burst) ? burst + dx : dx
  lastLeft = el.scrollLeft
  lastScrollAt = now
  const itemWidth = el.querySelector('.yc-item')?.offsetWidth || 120
  if (Math.abs(burst) < SWELL_YEARS * itemWidth) return
  swell(Math.sign(burst))
  burst = 0
}
function swell(direction) {
  const box = frise.value
  if (!animationsOn.value || !box?.animate || swelling.some((a) => a.playState === 'running')) return
  // Vague blanche (période 360 px) et vague sable (560 px) : une période chacune, donc sans à-coup à la fin ;
  // vitesses différentes, effet de profondeur.
  swelling = [
    ['::before', 360],
    ['::after', 560],
  ].map(([pseudoElement, period]) => {
    const to = `bottom, ${-direction * period}px 0`
    return box.animate(
      [
        { maskPosition: 'bottom, 0 0', webkitMaskPosition: 'bottom, 0 0' },
        { maskPosition: to, webkitMaskPosition: to },
      ],
      { duration: SWELL_MS, easing: 'cubic-bezier(.3, .1, .3, 1)', pseudoElement },
    )
  })
}
watch(animationsOn, (on) => on || swelling.forEach((a) => a.cancel()))

// Quand le défilement s'arrête, l'année au centre devient l'année sélectionnée.
let settleTimer = 0
function onScroll() {
  onSwellScroll()
  clearTimeout(settleTimer)
  settleTimer = setTimeout(onSettle, 140)
}
function onSettle() {
  if (dragging.value) return
  const el = track.value
  if (programmatic) {
    const arrived = Math.abs(el.scrollLeft - programmatic.left) <= 2
    if (arrived || performance.now() > programmatic.until) programmatic = null
    if (arrived) return
    if (programmatic) {
      // Pas encore arrivé (animation interrompue ou ralentie) : on relance vers la cible.
      el.scrollTo({ left: programmatic.left, behavior: 'smooth' })
      return
    }
  }
  const center = el.scrollLeft + el.clientWidth / 2
  let best = -1
  let bestDist = Infinity
  el.querySelectorAll('.yc-item').forEach((node, i) => {
    const d = Math.abs(node.offsetLeft + node.offsetWidth / 2 - center)
    if (d < bestDist) [best, bestDist] = [i, d]
  })
  if (best === -1) return
  if (best === index.value) centerActive()
  else selectAt(best)
}

/* ---------- Molette : une année par cran ---------- */
let wheelAcc = 0
let wheelLock = 0
function onWheel(e) {
  programmatic = null
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return // défilement horizontal natif (pavé tactile)
  e.preventDefault()
  wheelAcc += e.deltaY
  const now = performance.now()
  if (Math.abs(wheelAcc) < 40 || now < wheelLock) return
  step(wheelAcc > 0 ? 1 : -1)
  wheelAcc = 0
  wheelLock = now + 140
}

/* ---------- Glisser à la souris (le tactile utilise le défilement natif) ---------- */
let drag = null
let suppressClick = false
function onPointerDown(e) {
  programmatic = null // l'utilisateur reprend la main
  if (e.pointerType !== 'mouse' || e.button !== 0) return
  drag = { x: e.clientX, left: track.value.scrollLeft, id: e.pointerId, moved: false }
}
function onPointerMove(e) {
  if (!drag) return
  const dx = e.clientX - drag.x
  if (!drag.moved && Math.abs(dx) > 5) {
    drag.moved = true
    dragging.value = true
    track.value.setPointerCapture(drag.id)
  }
  if (drag.moved) track.value.scrollLeft = drag.left - dx
}
function onPointerUp() {
  if (drag?.moved) {
    suppressClick = true
    setTimeout(() => (suppressClick = false), 0)
    dragging.value = false
    programmatic = null
    onSettle()
  }
  drag = null
}

let resizeObserver
onMounted(() => {
  nextTick(() => centerActive('auto'))
  resizeObserver = new ResizeObserver(() => centerActive('auto'))
  resizeObserver.observe(track.value)
})
onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  clearTimeout(settleTimer)
})
</script>

<template>
  <section id="frise" ref="frise" class="timeline" aria-label="Frise chronologique" tabindex="-1">
    <div class="yc">
      <div class="yc-pick">
        <label for="yc-input">Aller à l'année</label>
        <input
          id="yc-input"
          type="text"
          inputmode="numeric"
          enterkeyhint="go"
          autocomplete="off"
          :list="touchScreen ? null : 'yc-years'"
          :value="draft ?? yearLabel(selectedYear)"
          :placeholder="yearLabel(selectedYear)"
          :title="touchScreen ? 'Tapez une année (ex. 1878)' : 'Tapez une année (ex. 1878) ou choisissez-la dans la liste'"
          @focus="onYearFocus"
          @pointerdown="onYearPointerDown"
          @click="onYearClick"
          @input="onYearInput"
          @keydown.enter.prevent="submitYear"
          @change="submitYear"
          @keydown.esc.stop="cancelYear"
          @blur="draft = null"
        />
        <datalist v-if="!touchScreen" id="yc-years">
          <option v-for="y in years" :key="y.year" :value="yearLabel(y.year)"></option>
        </datalist>
        <output v-if="hint" class="yc-hint" for="yc-input" aria-live="polite">{{ hint }}</output>
      </div>
      <p id="yc-help" class="visually-hidden">Flèches gauche et droite, Début et Fin : changer d'année.</p>
      <button class="yc-arrow" title="Année précédente (←)" aria-label="Année précédente" :disabled="index <= 0" @click="step(-1)">‹</button>
      <ol
        ref="track"
        class="yc-track"
        :class="{ dragging }"
        @scroll.passive="onScroll"
        @wheel="onWheel"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
      >
        <li class="yc-spacer" aria-hidden="true"></li>
        <li v-for="y in years" :key="y.year">
          <button
            class="yc-item"
            :class="{ active: y.year === selectedYear }"
            :aria-current="y.year === selectedYear ? 'true' : undefined"
            :aria-label="yearLabel(y.year)"
            :tabindex="y.year === selectedYear ? 0 : -1"
            aria-describedby="yc-help"
            @click="onItemClick(y.year)"
          >
            <span class="yc-year">{{ y.year < 0 ? -y.year : yearLabel(y.year) }}<small v-if="y.year < 0">av. J.-C.</small></span>
          </button>
        </li>
        <li class="yc-spacer" aria-hidden="true"></li>
      </ol>
      <button class="yc-arrow" title="Année suivante (→)" aria-label="Année suivante" :disabled="index >= years.length - 1" @click="step(1)">›</button>
    </div>
  </section>
</template>
