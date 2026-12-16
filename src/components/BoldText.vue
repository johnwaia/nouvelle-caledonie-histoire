<script setup>
// Texte sur une ligne dont les passages **entre doubles astérisques** (noms de personnes) sont en gras.
import { computed } from 'vue'
const props = defineProps({ text: { type: String, default: '' } })
const parts = computed(() => String(props.text).split(/\*\*(.+?)\*\*/))
</script>

<template><template v-for="(s, k) in parts" :key="k"><b v-if="k % 2">{{ s }}</b><template v-else>{{ s }}</template></template></template>
