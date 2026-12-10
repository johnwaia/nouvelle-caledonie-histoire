<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { animationsOn } from '../utils/motion.js'

// hidden : carte agrandie, les nuages s'effacent en fondu (ils continuent leur route, invisibles).
defineProps({ hidden: { type: Boolean, default: false } })

/*
 * Nuages décoratifs : quelques nuages et leur ombre portée traversent la carte au gré du vent,
 * à des hauteurs, tailles et vitesses tirées au hasard, pour donner un peu de vie à la carte.
 * Purement décoratifs : ignorés des lecteurs d'écran, ne captent ni clic ni toucher.
 * Arrêtés avec le réglage « Animations » (et si l'appareil demande moins d'animations, RGAA 13.8).
 */
const MAX_CLOUDS = 3
const clouds = ref([])
let nextId = 0
let timer = 0

const rand = (min, max) => min + Math.random() * (max - min)

// Un nuage : position verticale, taille, durée de traversée, forme (bourrelets) et altitude (décalage de l'ombre).
function makeCloud(progress = 0) {
  const duration = rand(70, 130)
  const scale = rand(0.4, 0.7)
  return {
    id: nextId++,
    // Moitié haute de la carte seulement : rien ne défile en bas de l'écran (frise, mois, personnage).
    top: rand(-5, 40),
    scale,
    duration,
    // Déjà en route au chargement : la traversée commence au milieu (délai négatif).
    delay: -progress * duration,
    opacity: rand(0.55, 0.85),
    shape: Math.floor(Math.random() * 3),
    flip: Math.random() < 0.5,
    shadow: rand(40, 80) * scale,
  }
}

function spawn() {
  if (clouds.value.length < MAX_CLOUDS) clouds.value.push(makeCloud())
  timer = setTimeout(spawn, rand(6, 14) * 1000)
}
function remove(id) {
  clouds.value = clouds.value.filter((c) => c.id !== id)
}

function start() {
  stop()
  // Deux ou trois nuages déjà répartis sur la carte (à différents points de leur traversée),
  // puis un autre arrive dès qu'une place se libère (trois au plus).
  const count = Math.random() < 0.5 ? 2 : 3
  clouds.value = Array.from({ length: count }, (_, i) => makeCloud((i + rand(0.15, 0.85)) / count))
  timer = setTimeout(spawn, rand(4, 10) * 1000)
}
function stop() {
  clearTimeout(timer)
  clouds.value = []
}

watch(animationsOn, (on) => (on ? start() : stop()))
onMounted(() => animationsOn.value && start())
onBeforeUnmount(stop)
</script>

<template>
  <div v-if="clouds.length" class="clouds" :class="{ 'clouds-hidden': hidden }" aria-hidden="true">
    <div
      v-for="c in clouds"
      :key="c.id"
      class="cloud"
      :style="{
        top: c.top + '%',
        animationDuration: c.duration + 's',
        animationDelay: c.delay + 's',
        '--scale': c.scale,
        '--flip': c.flip ? -1 : 1,
        '--shadow': c.shadow + 'px',
        '--opacity': c.opacity,
      }"
      @animationend="remove(c.id)"
    >
      <span class="cloud-shadow" :class="'shape-' + c.shape"></span>
      <span class="cloud-body" :class="'shape-' + c.shape"></span>
    </div>
  </div>
</template>
