<script setup>
/**
 * Bouton unique « Afficher sur la carte » : ouvre une liste des calques (tribus, communes,
 * aires coutumières, provinces) à cocher. Se ferme par Échap ou un clic ailleurs.
 * items : [{ key, label, icon: 'case' | 'commune' | 'aire' | 'province', on, disabled }]
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  items: { type: Array, required: true },
  caseIcon: { type: String, default: '' },
  // Animations continues (vidéo, pulsation des points, logos animés, défilement des images), RGAA 13.8
  motion: { type: Boolean, default: true },
  motionLocked: { type: Boolean, default: false }, // le système demande déjà moins d'animations
})
const emit = defineEmits(['toggle', 'toggle-motion'])

const open = ref(false)
const root = ref(null)
const trigger = ref(null)
const active = computed(() => props.items.filter((i) => i.on))
const DOTS = { commune: 'commune-dot', aire: 'aire-dot', province: 'province-dot' }

function onOutside(e) {
  if (!root.value?.contains(e.target)) open.value = false
}
watch(open, (v) => {
  if (v) document.addEventListener('pointerdown', onOutside)
  else document.removeEventListener('pointerdown', onOutside)
})
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside))

async function closeAndFocus() {
  open.value = false
  await nextTick()
  trigger.value?.focus()
}
</script>

<template>
  <div ref="root" class="calques" @keydown.esc.stop="closeAndFocus">
    <button
      ref="trigger"
      class="tribus-toggle"
      :class="{ on: active.length }"
      :aria-expanded="open"
      aria-controls="calques-menu"
      @click="open = !open"
    >
      <svg class="fonction-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2 1 8l11 6 11-6zM3.6 12.2 1 13.6l11 6 11-6-2.6-1.4L12 16.8zm0 4.6L1 18.2l11 6 11-6-2.6-1.4L12 21.4z" />
      </svg>
      <span class="long">Afficher sur la carte</span>
      <span class="short">Carte</span>
      <span v-if="active.length" class="calques-count">
        {{ active.length }}<span class="visually-hidden"> {{ active.length > 1 ? 'calques affichés' : 'calque affiché' }}</span>
      </span>
      <svg class="calques-chevron" :class="{ up: open }" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    <div v-show="open" id="calques-menu" class="calques-menu">
      <p class="calques-title">Afficher sur la carte</p>
      <ul>
        <li v-for="i in items" :key="i.key">
          <button
            class="calques-item"
            :class="{ on: i.on }"
            :aria-pressed="i.on"
            :disabled="i.disabled"
            @click="emit('toggle', i.key)"
          >
            <span class="calques-check" aria-hidden="true"></span>
            <img v-if="i.icon === 'case'" :src="caseIcon" alt="" width="160" height="133" />
            <span v-else :class="DOTS[i.icon]" aria-hidden="true"></span>
            {{ i.label }}
          </button>
        </li>
      </ul>
      <p class="calques-hint">Tribus ou communes, aires ou provinces : une seule des deux à la fois.</p>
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
        {{ motionLocked ? 'Arrêtées par le réglage « réduire les animations » de votre appareil.' : 'Vidéo de l’en-tête, points qui pulsent, drapeaux au vent, défilement des images.' }}
      </p>
    </div>
  </div>
</template>
