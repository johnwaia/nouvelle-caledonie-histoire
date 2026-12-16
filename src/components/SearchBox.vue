<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'

/*
 * Moteur de recherche : on choisit de chercher parmi les tribus, les communes ou les événements,
 * puis on sélectionne un résultat. Pour une tribu ou une commune, la carte n'affiche alors que l'élément choisi ;
 * un événement s'ouvre dans sa fiche.
 */
const MODES = [
  { v: 'tribu', l: 'Tribus' },
  { v: 'commune', l: 'Communes' },
  { v: 'evenement', l: 'Événements' },
]
const props = defineProps({
  tribus: { type: Array, default: () => [] },
  communes: { type: Array, default: () => [] },
  events: { type: Array, default: () => [] },
  focus: { type: Object, default: null }, // { type: 'tribu' | 'commune', id }
})
const emit = defineEmits(['choose', 'clear'])

const mode = ref('tribu')
const query = ref('')
const open = ref(false)
// Option active (flèches) : -1 tant que l'utilisateur n'a pas parcouru la liste ; Entrée choisit alors
// le premier résultat, mis en évidence (motif combobox « sélection automatique », RGAA 7.1).
const active = ref(-1)
const input = ref(null)
const list = ref(null)

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const items = computed(() => {
  if (mode.value === 'tribu')
    return props.tribus.map((t) => ({ id: t.id, label: t.nom, sub: [t.nomLocal, t.commune].filter(Boolean).join(' · '), keys: norm(`${t.nom} ${t.nomLocal || ''}`) }))
  if (mode.value === 'commune')
    return props.communes.map((c) => ({ id: c.id, label: c.nom, sub: [c.nomKanak, `Province ${c.province === 'Îles Loyauté' ? 'des îles Loyauté' : c.province}`].filter(Boolean).join(' · '), keys: norm(`${c.nom} ${c.nomKanak || ''}`) }))
  // Événements : titre, lieu ou année ; résultats dans l'ordre chronologique.
  return props.events.map((e, i) => ({ id: e.id, label: e.title, sub: `${e.dateText} · ${e.place}`, keys: norm(`${e.title} ${e.place} ${e.year}`), order: i }))
})
const PLACEHOLDERS = {
  tribu: () => `Rechercher une tribu (${props.tribus.length})…`,
  commune: () => 'Rechercher une commune…',
  evenement: () => `Rechercher un événement (${props.events.length})…`,
}
const LABELS = { tribu: 'Rechercher une tribu', commune: 'Rechercher une commune', evenement: 'Rechercher un événement' }

// Les noms qui commencent par la recherche d'abord, puis ceux qui la contiennent.
const results = computed(() => {
  const q = norm(query.value)
  if (!q) return mode.value === 'commune' ? items.value : []
  const starts = []
  const contains = []
  for (const it of items.value) {
    if (it.keys.split(' ').some((w) => w.startsWith(q)) || it.keys.startsWith(q)) starts.push(it)
    else if (it.keys.includes(q)) contains.push(it)
  }
  const byLabel = mode.value === 'evenement' ? (a, b) => a.order - b.order : (a, b) => a.label.localeCompare(b.label, 'fr')
  return [...starts.toSorted(byLabel), ...contains.toSorted(byLabel)].slice(0, 30)
})

const focusLabel = computed(() => {
  if (!props.focus) return ''
  const list = props.focus.type === 'tribu' ? props.tribus : props.communes
  const item = list.find((x) => x.id === props.focus.id)
  if (!item) return ''
  const kind = props.focus.type === 'tribu' ? 'Tribu' : 'Commune'
  return `${kind} : ${item.nom}`
})

// Combobox (RGAA 7.1) : la liste reste dans la page (masquée quand elle est fermée), pour que
// aria-controls désigne toujours un élément existant.
const listOpen = computed(() => open.value && results.value.length > 0)
const optionId = (i) => `search-opt-${i}`
const highlighted = computed(() => (active.value < 0 ? 0 : active.value)) // mise en évidence visuelle
const activeDescendant = computed(() => (listOpen.value && active.value >= 0 ? optionId(active.value) : undefined))
watch(active, async (i) => {
  if (i < 0) return
  await nextTick()
  list.value?.querySelector(`#${optionId(i)}`)?.scrollIntoView({ block: 'nearest' })
})

// Annonce du nombre de résultats (RGAA 7.5), après une courte pause dans la frappe pour ne pas
// interrompre le lecteur d'écran à chaque lettre.
const status = ref('')
let statusTimer = 0
watch([results, query, open], () => {
  clearTimeout(statusTimer)
  statusTimer = setTimeout(() => {
    const n = results.value.length
    if (!open.value || (!query.value && !n)) status.value = ''
    else if (!n) status.value = 'Aucun résultat'
    else
      status.value = `${n === 30 ? '30 premiers résultats' : n > 1 ? `${n} résultats` : '1 résultat'} : flèches haut et bas pour parcourir, Entrée pour choisir`
  }, 500)
})
onBeforeUnmount(() => clearTimeout(statusTimer))

watch([query, mode], () => (active.value = -1))
watch(mode, () => {
  query.value = ''
  open.value = true
  input.value?.focus()
})

function choose(it) {
  clearTimeout(statusTimer)
  status.value = ''
  if (!it) return
  emit('choose', { type: mode.value, id: it.id })
  query.value = ''
  open.value = false
  input.value?.blur()
}
// Touches de la liste de résultats : chaque fonction renvoie true si elle a traité la touche.
const KEYS = {
  ArrowDown() {
    if (!listOpen.value) open.value = true
    else active.value = Math.min(results.value.length - 1, active.value + 1)
    return true
  },
  ArrowUp() {
    if (listOpen.value) active.value = Math.max(0, active.value - 1)
    return true
  },
  Enter() {
    if (!listOpen.value) return false
    choose(results.value[highlighted.value])
    return true
  },
  // Échap ferme la liste ; liste déjà fermée : vide le champ. Le focus reste dans le champ.
  Escape() {
    if (listOpen.value) open.value = false
    else if (query.value) query.value = ''
    else return false
    active.value = -1
    return true
  },
}
function onKeydown(e) {
  if (!Object.hasOwn(KEYS, e.key) || !KEYS[e.key]()) return
  e.preventDefault()
  e.stopPropagation()
}
// Laisse le temps au clic sur un résultat d'être pris en compte avant de fermer la liste.
const onBlur = () => setTimeout(() => (open.value = false), 150)
</script>

<template>
  <div class="search" role="search" @keydown.stop>
    <!-- Choix du type de recherche : vrais boutons radio, présentés comme deux onglets -->
    <fieldset class="search-modes">
      <legend class="visually-hidden">Rechercher parmi</legend>
      <label v-for="m in MODES" :key="m.v" :class="{ on: mode === m.v }">
        <input v-model="mode" type="radio" name="search-mode" :value="m.v" />
        {{ m.l }}
      </label>
    </fieldset>

    <div class="search-field">
      <!-- Vraie étiquette (RGAA 11.1) : masquée visuellement, l'onglet choisi et le texte indicatif
           (« Rechercher une tribu… », même début que l'étiquette) en tiennent lieu à l'écran. -->
      <label for="search-input" class="visually-hidden">{{ LABELS[mode] }}</label>
      <span class="search-icon" aria-hidden="true">⌕</span>
      <input
        id="search-input"
        ref="input"
        v-model="query"
        type="search"
        role="combobox"
        :placeholder="PLACEHOLDERS[mode]()"
        aria-autocomplete="list"
        aria-controls="search-results"
        :aria-expanded="listOpen"
        :aria-activedescendant="activeDescendant"
        autocomplete="off"
        @focus="open = true"
        @input="open = true"
        @blur="onBlur"
        @keydown="onKeydown"
      />
    </div>

    <!-- Résultats : liste d'options (combobox). Le focus reste dans le champ ; les flèches déplacent
         l'option active (aria-activedescendant), Entrée choisit, Échap ferme ; ou clic sur une option. -->
    <ul v-show="listOpen" id="search-results" ref="list" class="search-results" role="listbox" :aria-label="`Résultats : ${LABELS[mode].replace('Rechercher ', '')}`">
      <li
        v-for="(it, i) in results"
        :id="optionId(i)"
        :key="it.id"
        role="option"
        :aria-selected="i === active"
        :class="{ active: i === highlighted }"
        @mousedown.prevent="choose(it)"
        @mouseenter="active = i"
      >
        <strong>{{ it.label }}</strong>
        <small v-if="it.sub">{{ it.sub }}</small>
      </li>
    </ul>
    <p v-if="open && query && !results.length" class="search-empty" aria-hidden="true">Aucun résultat</p>
    <!-- Nombre de résultats, lu par les lecteurs d'écran (le texte visible ci-dessus n'est pas répété) -->
    <p class="visually-hidden" role="status">{{ status }}</p>

    <div v-if="focusLabel" class="search-focus">
      <span>Affiché : <strong>{{ focusLabel }}</strong></span>
      <button type="button" aria-label="Tout réafficher" title="Tout réafficher" @click="emit('clear')">×</button>
    </div>
  </div>
</template>
