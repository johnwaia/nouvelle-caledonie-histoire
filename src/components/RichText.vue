<script setup>
// Texte mis en forme (utils/text.js, richBlocks) : paragraphes, listes à puces, noms en gras.
import { computed } from 'vue'
import { richBlocks } from '../utils/text.js'
import NomLien from './NomLien.vue'

// self : personnage de la fiche affichée (son nom n'est pas un lien vers sa propre page)
const props = defineProps({ text: { type: String, default: '' }, self: { type: String, default: null } })
const blocks = computed(() => richBlocks(props.text))
</script>

<template>
  <template v-for="(b, i) in blocks" :key="i">
    <ul v-if="b.list" class="rich-list">
      <li v-for="(parts, j) in b.items" :key="j">
        <template v-for="(s, k) in parts" :key="k"><NomLien v-if="k % 2" :nom="s" :self="self" bold /><template v-else>{{ s }}</template></template>
      </li>
    </ul>
    <p v-else>
      <template v-for="(s, k) in b.parts" :key="k"><NomLien v-if="k % 2" :nom="s" :self="self" bold /><template v-else>{{ s }}</template></template>
    </p>
  </template>
</template>
