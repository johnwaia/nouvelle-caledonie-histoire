<script setup>
import { computed, ref, onMounted, onBeforeUnmount, watch } from 'vue'
import CategoryIcon from './CategoryIcon.vue'
import RichText from './RichText.vue'
import ProposeButton from './ProposeButton.vue'
import { cssUrl } from '../utils/text.js'
import { eventPath } from '../utils/pages.js'
import { animationsOn, logoSrc } from '../utils/motion.js'
import { termesDuTexte } from '../utils/glossaire.js'

const props = defineProps({
  event: { type: Object, required: true },
  color: { type: String, default: '#555' }, // couleur de la catégorie (logo)
  glossaire: { type: Array, default: () => [] }, // termes difficiles (table « glossaire »)
})
const emit = defineEmits(['close'])

const dialog = ref(null)
onMounted(() => dialog.value?.focus())

// Termes difficiles employés dans la fiche : leur définition est donnée au bas de la fiche.
const definitions = computed(() => termesDuTexte(`${props.event.title}\n${props.event.description || ''}`, props.glossaire))

const videos = computed(() => (props.event.videos || []).filter((v) => v?.url))

// Image principale puis images supplémentaires, en défilement horizontal.
const gallery = computed(() => [props.event.image, ...(props.event.photos || [])].filter((i) => i?.url))
// Texte de remplacement propre à chaque image (RGAA 1.3) : celui de la base, sinon le titre de l'événement ;
// numéroté dans une galerie quand il manque ou se répète.
const altOf = (img, i) => {
  const list = gallery.value
  const base = img.alt || props.event.title
  const repeated = !img.alt || list.some((o, j) => j !== i && o.alt === img.alt)
  return list.length > 1 && repeated ? `${base} (image ${i + 1} sur ${list.length})` : base
}
// Origine des images, avec les sources (et non sous l'image : la légende changeait de hauteur à chaque image
// du défilement et déplaçait le texte de la fiche pendant la lecture). Un même crédit pour plusieurs images
// n'est donné qu'une fois, avec leurs numéros.
const credits = computed(() => {
  const list = []
  gallery.value.forEach((img, i) => {
    if (!img.credit) return
    const same = list.find((c) => c.credit === img.credit && c.source === img.source)
    if (same) same.numbers.push(i + 1)
    else list.push({ credit: img.credit, source: img.source, numbers: [i + 1] })
  })
  const all = list.length === 1 && list[0].numbers.length === gallery.value.length
  return list.map((c) => ({
    ...c,
    label: all
      ? gallery.value.length > 1 ? 'Images' : 'Image'
      : `${c.numbers.length > 1 ? 'Images' : 'Image'} ${c.numbers.slice(0, -1).join(', ')}${c.numbers.length > 1 ? ' et ' : ''}${c.numbers.at(-1)}`,
  }))
})
const strip = ref(null)
const current = ref(0)
const onScroll = () => (current.value = Math.round(strip.value.scrollLeft / strip.value.clientWidth))
const show = (i) => strip.value?.scrollTo({ left: i * strip.value.clientWidth, behavior: 'smooth' })
// Annonce de l'image affichée (RGAA 7.5) : seulement après un geste de l'utilisateur (Précédent / Suivant,
// glissé), jamais pendant le défilement automatique, pour ne pas interrompre la lecture toutes les 5 s.
const imageStatus = ref('')
let userNav = false
watch(current, (i) => {
  if (!userNav) return
  const img = gallery.value[i]
  imageStatus.value = `Image ${i + 1} sur ${gallery.value.length}${img?.alt ? ' : ' + img.alt : ''}`
})
const go = (step) => {
  userNav = true
  show(current.value + step)
  restartAuto()
}
const onUserSwipe = () => {
  userNav = true
  restartAuto()
}
watch(
  () => props.event.id,
  () => {
    current.value = 0
    if (strip.value) strip.value.scrollLeft = 0
  },
)

// Plusieurs images : elles défilent seules, en boucle. Le défilement s'arrête tant que la souris
// est sur l'image ou que le focus du clavier est dans la galerie, reprend son rythme après un geste
// (flèche, glissé), et n'a pas lieu si les animations sont arrêtées (réglage du site ou du système).
// Bouton pause / lecture (RGAA 13.8) : l'arrêt demandé par l'utilisateur dure jusqu'à ce qu'il relance.
const AUTO_MS = 5000
let autoTimer = 0
const hovered = ref(false)
const focusInside = ref(false)
const paused = ref(false)
const autoAvailable = computed(() => gallery.value.length > 1 && animationsOn.value && !reducedMotion())
function reducedMotion() {
  return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}
function onGalleryFocusOut(e) {
  if (!e.currentTarget.contains(e.relatedTarget)) focusInside.value = false
}
function togglePause() {
  paused.value = !paused.value
  restartAuto()
}
function autoStep() {
  if (hovered.value || focusInside.value || paused.value || document.hidden) return
  userNav = false
  show((current.value + 1) % gallery.value.length)
}
function restartAuto() {
  clearInterval(autoTimer)
  autoTimer = 0
  if (autoAvailable.value && !paused.value) autoTimer = setInterval(autoStep, AUTO_MS)
}
watch(animationsOn, restartAuto)
onMounted(restartAuto)
onBeforeUnmount(() => clearInterval(autoTimer))
</script>

<template>
  <!-- Fermeture : bouton ×, clic à côté de la fiche ou touche Échap -->
  <div class="modal-backdrop" @click.self="emit('close')" @keydown.esc="emit('close')">
    <dialog open ref="dialog" class="modal" aria-modal="true" aria-labelledby="ev-title" tabindex="-1">
      <button class="modal-close" aria-label="Fermer" title="Fermer (Échap)" @click="emit('close')">×</button>

      <figure v-if="gallery.length" class="modal-figure">
        <div
          class="modal-gallery"
          @pointerenter="hovered = $event.pointerType === 'mouse'"
          @pointerleave="hovered = false"
          @focusin="focusInside = true"
          @focusout="onGalleryFocusOut"
        >
          <div ref="strip" class="modal-strip" @scroll.passive="onScroll" @pointerdown="onUserSwipe">
            <div v-for="(img, i) in gallery" :key="img.url" class="modal-frame" :style="{ '--img': cssUrl(img.url) }">
              <img :src="img.url" :alt="altOf(img, i)" :loading="i ? 'lazy' : undefined" />
            </div>
          </div>
          <template v-if="gallery.length > 1">
            <button type="button" class="gallery-nav prev" aria-label="Image précédente" :disabled="current === 0" @click="go(-1)">‹</button>
            <button type="button" class="gallery-nav next" aria-label="Image suivante" :disabled="current === gallery.length - 1" @click="go(1)">›</button>
            <span class="gallery-count">{{ current + 1 }} / {{ gallery.length }}</span>
            <button
              v-if="autoAvailable"
              type="button"
              class="gallery-pause"
              :aria-pressed="paused"
              aria-label="Mettre en pause le défilement automatique des images"
              :title="paused ? 'Reprendre le défilement automatique' : 'Mettre en pause le défilement automatique'"
              @click="togglePause"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-if="paused" d="M8 5v14l11-7z" />
                <path v-else d="M7 5h4v14H7zm6 0h4v14h-4z" />
              </svg>
            </button>
            <span class="visually-hidden" role="status">{{ imageStatus }}</span>
          </template>
        </div>
      </figure>

      <div class="modal-body">
        <div class="ev-head">
          <img v-if="event.logo" class="ev-logo ev-logo-img" :src="logoSrc(event.logo)" alt="" />
          <span v-else class="ev-logo" :style="{ '--c': color }"><CategoryIcon :category="event.category" /></span>
          <h2 id="ev-title">{{ event.title }}</h2>
        </div>
        <dl class="meta">
          <div><dt>Date</dt><dd class="cap">{{ event.dateText }}</dd></div>
          <div><dt>Lieu</dt><dd>{{ event.place }}</dd></div>
          <div v-if="event.chemin?.length"><dt>Chemin (tracé sur la carte)</dt><dd>{{ event.chemin.map((s) => s.nom).join(' → ') }}</dd></div>
        </dl>
        <RichText :text="event.description || ''" />

        <section v-if="videos.length" class="sources videos">
          <h3>Vidéos</h3>
          <ul>
            <li v-for="(v, i) in videos" :key="i">
              <a :href="v.url" target="_blank" rel="noopener noreferrer">▶ {{ v.label || v.url }}<span class="visually-hidden"> (nouvel onglet)</span></a>
            </li>
          </ul>
        </section>

        <section v-if="definitions.length" class="sources definitions" aria-labelledby="ev-definitions">
          <h3 id="ev-definitions">Définitions</h3>
          <dl>
            <div v-for="t in definitions" :key="t.id">
              <dt>{{ t.terme }}</dt>
              <dd>{{ t.definition }}</dd>
            </div>
          </dl>
          <p class="definitions-lien"><a href="./glossaire/">Glossaire : toutes les définitions</a></p>
        </section>

        <section v-if="event.sources?.length || credits.length" class="sources">
          <h3>Sources et pour aller plus loin</h3>
          <ul>
            <li v-for="(s, i) in event.sources" :key="i">
              <a v-if="s.url" :href="s.url" target="_blank" rel="noopener noreferrer">{{ s.label }}<span class="visually-hidden"> (nouvel onglet)</span></a>
              <span v-else>{{ s.label }}</span>
            </li>
            <li v-for="(c, i) in credits" :key="'img' + i">
              {{ c.label }} :
              <a v-if="c.source" :href="c.source" target="_blank" rel="noopener noreferrer">{{ c.credit }}<span class="visually-hidden"> (nouvel onglet)</span></a>
              <template v-else>{{ c.credit }}</template>
            </li>
          </ul>
        </section>

        <!-- Page de la fiche, lisible sans la carte : c'est elle que les moteurs de recherche indexent -->
        <p class="ev-permalink"><a :href="eventPath(event.id)">Page de la fiche « {{ event.title }} »</a></p>

        <ProposeButton type="events" :item="event" />
      </div>
    </dialog>
  </div>
</template>
