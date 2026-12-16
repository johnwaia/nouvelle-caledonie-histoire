<script setup>
// Texte mis en forme (utils/text.js, richBlocks) : paragraphes, listes à puces, noms en gras.
import { computed } from 'vue'
import { richBlocks } from '../utils/text.js'

const props = defineProps({ text: { type: String, default: '' } })
const blocks = computed(() => richBlocks(props.text))
</script>

<template>
  <template v-for="(b, i) in blocks" :key="i">
    <ul v-if="b.list" class="rich-list">
      <li v-for="(parts, j) in b.items" :key="j">
        <template v-for="(s, k) in parts" :key="k"><b v-if="k % 2">{{ s }}</b><template v-else>{{ s }}</template></template>
      </li>
    </ul>
    <p v-else>
      <template v-for="(s, k) in b.parts" :key="k"><b v-if="k % 2">{{ s }}</b><template v-else>{{ s }}</template></template>
    </p>
  </template>
</template>
