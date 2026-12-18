<script setup>
// Texte sur une ligne dont les passages **entre doubles astérisques** (noms de personnes) sont en gras,
// avec un lien vers la page du personnage ou vers Wikipédia (NomLien).
import { computed } from 'vue'
import NomLien from './NomLien.vue'
const props = defineProps({ text: { type: String, default: '' }, self: { type: String, default: null } })
const parts = computed(() => String(props.text).split(/\*\*(.+?)\*\*/))
</script>

<template><template v-for="(s, k) in parts" :key="k"><NomLien v-if="k % 2" :nom="s" :self="self" bold /><template v-else>{{ s }}</template></template></template>
