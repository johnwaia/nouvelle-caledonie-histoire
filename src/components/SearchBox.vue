<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { plainText } from '../utils/text.js'
import { rolesTexte } from '../utils/personnes.js'
import { CAMPS_LABEL, DRAPEAUX } from '../utils/camps.js'

/*
 * Moteur de recherche unique : une seule saisie cherche à la fois parmi les événements, les personnages,
 * les communes, les tribus, les villages et hameaux, les aires coutumières et les provinces, par leur nom et par leur texte,
 * ainsi que parmi les personnes citées sans page (titulaires des fonctions, maires, sénateurs coutumiers, noms des fiches)
 * (fiches des événements, biographies, histoire des communes…) : un nom cité dans un texte est donc trouvé.
 * Pour une tribu ou une commune, la carte n'affiche alors que l'élément choisi ; un événement s'ouvre dans
 * sa fiche, un village, un hameau, une aire ou une province dans la sienne, un personnage sur la page de sa biographie.
 */
const props = defineProps({
  tribus: { type: Array, default: () => [] },
  communes: { type: Array, default: () => [] },
  events: { type: Array, default: () => [] },
  personnages: { type: Array, default: () => [] },
  aires: { type: Array, default: () => [] },
  provinces: { type: Array, default: () => [] },
  villages: { type: Array, default: () => [] }, // villes, villages et hameaux (fiche « lieu »)
  personnes: { type: Array, default: () => [] }, // personnes citées sans page (utils/personnes.js)
  partis: { type: Array, default: () => [] }, // partis politiques (page partis/)
  focus: { type: Object, default: null }, // { type: 'tribu' | 'commune', id }
})
const emit = defineEmits(['choose', 'clear'])

const query = ref('')
const open = ref(false)
// Option active (flèches) : -1 tant que l'utilisateur n'a pas parcouru la liste ; Entrée choisit alors
// le premier résultat, mis en évidence (motif combobox « sélection automatique », RGAA 7.1).
const active = ref(-1)
const input = ref(null)
const list = ref(null)

// Comparaison sans accents ni majuscules. « fold » garde la longueur du texte (pour en extraire un passage),
// « norm » ne garde que lettres et chiffres séparés par une espace.
const fold = (s) => String(s ?? '').normalize('NFC').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const norm = (s) => fold(s).replace(/[^a-z0-9]+/g, ' ').trim()
// Texte d'une seule ligne : un titre sans ponctuation finale (« Les débuts ») est séparé de la suite par « · ».
const flat = (s) =>
  plainText(s)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (/[.:;,!?…»)]$/.test(l) ? l : `${l} ·`))
    .join(' ')

const photoSrc = (u) => (/^https?:/.test(u) ? u : import.meta.env.BASE_URL + u.replace(/^\.?\//, ''))

// Ordre des types quand deux résultats se valent.
const TYPES = {
  personnage: { label: 'Personnage', rank: 0 },
  personne: { label: 'Personne', rank: 1 },
  parti: { label: 'Parti politique', rank: 1.5 },
  commune: { label: 'Commune', rank: 2 },
  tribu: { label: 'Tribu', rank: 3 },
  village: { label: 'Village', rank: 4 },
  hameau: { label: 'Hameau', rank: 5 },
  aire: { label: 'Aire coutumière', rank: 6 },
  province: { label: 'Province', rank: 7 },
  evenement: { label: 'Événement', rank: 8 },
}

// Chaque élément : nom affiché, autres noms (nom kanak, lieu, année…) et texte libre (fiche, biographie).
const items = computed(() => {
  const out = []
  const add = (type, id, label, sub, names, text, order = 0, photo = null, drapeau = null) => {
    const body = flat(text)
    out.push({ type, id, label, sub: [TYPES[type].label, sub].filter(Boolean).join(' · '), title: norm(label), names: norm(`${label} ${names}`), body, bodyKeys: norm(body), order, photo, drapeau })
  }
  props.personnages.forEach((p) => add('personnage', p.id, p.nom, 'biographie', '', `${p.resume || ''}\n${p.legende || ''}`, 0, p.image || null))
  props.personnes.forEach((p) => add('personne', p.id, p.nom, rolesTexte(p), '', '', 0, p.portrait?.url || null))
  // Partis : nom (et sigle), camp et coalition ; drapeau du camp (kanak ou français), rien pour un parti charnière.
  const nomParti = (p) => (p.sigle && !p.nom.includes(p.sigle) ? `${p.nom} (${p.sigle})` : p.nom)
  props.partis.forEach((p) => {
    const coalition = props.partis.find((x) => x.id === p.coalition)
    const sub = [CAMPS_LABEL[p.camp], coalition && `membre de ${coalition.sigle || coalition.nom}`, p.historique && 'historique'].filter(Boolean).join(' · ')
    add('parti', p.id, nomParti(p), sub, p.sigle || '', [p.resume, p.idees, p.ligne].filter(Boolean).join('\n'), 0, null, DRAPEAUX[p.camp] || null)
  })
  props.communes.forEach((c) => add('commune', c.id, c.nom, [c.nomKanak, c.aire].filter(Boolean).join(' · '), `${c.nomKanak || ''} ${c.aire || ''}`, `${c.resume || ''}\n${c.histoire || ''}`))
  props.tribus.forEach((t) => add('tribu', t.id, t.nom, [t.nomLocal, t.commune].filter(Boolean).join(' · '), `${t.nomLocal || ''} ${t.commune || ''}`, ''))
  props.villages.forEach((v) => add(v.type === 'hameau' ? 'hameau' : 'village', v.id, v.nom, [v.chefLieu ? 'chef-lieu' : '', v.nomLocal, v.commune].filter(Boolean).join(' · '), `${v.nomLocal || ''} ${v.commune || ''}`, ''))
  props.aires.forEach((a) => add('aire', a.id, a.nom, '', '', a.description))
  props.provinces.forEach((p) => add('province', p.id, p.nom, p.chefLieu ? `chef-lieu : ${p.chefLieu}` : '', p.chefLieu || '', p.description))
  props.events.forEach((e, i) => add('evenement', e.id, e.title, `${e.dateText} · ${e.place}`, `${e.place} ${e.year}`, e.description, i))
  return out
})

// Passage du texte autour du premier mot trouvé, pour montrer où le nom est cité.
function excerpt(body, word) {
  const text = fold(body)
  let at = text.indexOf(word)
  while (at > 0 && /[a-z0-9]/.test(text[at - 1])) at = text.indexOf(word, at + 1) // au début d'un mot
  if (at < 0) return ''
  const start = Math.max(0, body.lastIndexOf(' ', Math.max(0, at - 40)) + 1)
  const end = body.indexOf(' ', Math.min(body.length, at + word.length + 50))
  return `${start > 0 ? '…' : ''}${body.slice(start, end < 0 ? undefined : end)}${end < 0 ? '' : '…'}`
}

// Tous les mots de la recherche doivent être trouvés, chacun au début d'un mot (« atai » trouve Ataï, pas
// « bataillon »). Par ordre : nom qui commence par la recherche, nom qui la contient, autres noms
// (nom kanak, lieu, année), puis texte de la fiche (au moins 3 lettres).
const MAX = 40
const results = computed(() => {
  const q = norm(query.value)
  if (!q) return []
  const words = q.split(' ')
  const has = (keys) => words.every((w) => ` ${keys}`.includes(` ${w}`))
  const found = []
  for (const it of items.value) {
    let tier
    if (has(it.title)) tier = it.title.startsWith(words[0]) ? 0 : 1
    else if (has(it.names)) tier = 2
    else if (q.length >= 3 && has(`${it.names} ${it.bodyKeys}`)) tier = 3
    else continue
    found.push({ ...it, tier, sub: tier === 3 ? `${it.sub} — ${excerpt(it.body, words.find((w) => !` ${it.names}`.includes(` ${w}`)) || words[0])}` : it.sub })
  }
  const byLabel = (a, b) => (a.type === 'evenement' && b.type === 'evenement' ? a.order - b.order : a.label.localeCompare(b.label, 'fr'))
  return found.sort((a, b) => a.tier - b.tier || TYPES[a.type].rank - TYPES[b.type].rank || byLabel(a, b)).slice(0, MAX)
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
    if (!open.value || !query.value) status.value = ''
    else if (!n) status.value = 'Aucun résultat'
    else
      status.value = `${n === MAX ? `${MAX} premiers résultats` : n > 1 ? `${n} résultats` : '1 résultat'} : flèches haut et bas pour parcourir, Entrée pour choisir`
  }, 500)
})
onBeforeUnmount(() => clearTimeout(statusTimer))

watch(query, () => (active.value = -1))

function choose(it) {
  clearTimeout(statusTimer)
  status.value = ''
  if (!it) return
  emit('choose', { type: it.type, id: it.id })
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
    <div class="search-field">
      <!-- Vraie étiquette (RGAA 11.1), masquée visuellement : le texte indicatif en tient lieu à l'écran. -->
      <label for="search-input" class="visually-hidden">Rechercher sur la carte : événement, personnage, lieu, nom cité dans les textes</label>
      <span class="search-icon" aria-hidden="true">⌕</span>
      <input
        id="search-input"
        ref="input"
        v-model="query"
        type="search"
        role="combobox"
        placeholder="Rechercher un nom, un lieu, un événement…"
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
         l'option active (aria-activedescendant), Entrée choisit, Échap ferme ; ou clic sur une option.
         Chaque résultat indique son type (Personnage, Commune, Événement…) et, s'il est trouvé dans le
         texte de sa fiche, le passage où le nom est cité. -->
    <ul v-show="listOpen" id="search-results" ref="list" class="search-results" role="listbox" aria-label="Résultats de la recherche">
      <li
        v-for="(it, i) in results"
        :id="optionId(i)"
        :key="`${it.type}-${it.id}`"
        role="option"
        :aria-selected="i === active"
        :class="{ active: i === highlighted }"
        @mousedown.prevent="choose(it)"
        @mouseenter="active = i"
      >
        <!-- Photo de la personne : décorative (le nom suit) -->
        <img v-if="it.photo" class="search-photo" :src="photoSrc(it.photo)" alt="" width="32" height="32" loading="lazy" />
        <!-- Drapeau d'un parti : son camp est aussi écrit dans le sous-titre, l'image est donc décorative -->
        <span v-else-if="it.drapeau" class="search-drapeau"><img :src="photoSrc(it.drapeau.src)" alt="" :width="it.drapeau.width * 2" :height="it.drapeau.height * 2" /></span>
        <span class="search-text">
          <strong>{{ it.label }}</strong>
          <small>{{ it.sub }}</small>
        </span>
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
