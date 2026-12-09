<script setup>
import { cssUrl } from '../utils/text.js'
// Image d'illustration d'un panneau (tribu, commune), avec son crédit.
defineProps({
  image: { type: Object, default: null },
  alt: { type: String, default: '' },
})
</script>

<template>
  <figure v-if="image?.url" class="panel-figure">
    <div class="modal-frame" :style="{ '--img': cssUrl(image.url) }">
      <img :src="image.url" :alt="image.alt || alt" loading="lazy" />
    </div>
    <figcaption v-if="image.credit">
      <a v-if="image.source" :href="image.source" target="_blank" rel="noopener noreferrer">{{ image.credit }}<span class="visually-hidden"> (nouvel onglet)</span></a>
      <template v-else>{{ image.credit }}</template>
    </figcaption>
  </figure>
</template>
