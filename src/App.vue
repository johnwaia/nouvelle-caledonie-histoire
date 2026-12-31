<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount, provide } from 'vue'
import MapView from './components/MapView.vue'
import TimelineBar from './components/TimelineBar.vue'
import EventModal from './components/EventModal.vue'
import TribuPanel from './components/TribuPanel.vue'
import CommunePanel from './components/CommunePanel.vue'
import SearchBox from './components/SearchBox.vue'
import AirePanel from './components/AirePanel.vue'
import ProvincePanel from './components/ProvincePanel.vue'
import ProposeEventButton from './components/ProposeEventButton.vue'
import QueueNotice from './components/QueueNotice.vue'
import PersonnageFigure from './components/PersonnageFigure.vue'
import MapLegend from './components/MapLegend.vue'
import FonctionsBar from './components/FonctionsBar.vue'
import PopulationBar from './components/PopulationBar.vue'
import CeJourPanel from './components/CeJourPanel.vue'
import CoincidencePanel from './components/CoincidencePanel.vue'
import LieuPanel from './components/LieuPanel.vue'
import PersonnePanel from './components/PersonnePanel.vue'
import { personnesIndex } from './utils/personnes.js'
import { campsDesPersonnes } from './utils/camps.js'
import { makeLiens } from './utils/liens.js'
import { liens } from './utils/liensStore.js'
import AProposPanel from './components/AProposPanel.vue'
import MapLayersMenu from './components/MapLayersMenu.vue'
import { animationsOn, reducedBySystem } from './utils/motion.js'
import { eventsOfVillage } from './utils/rattachement.js'
import { loadDatabase } from './db/client'
import { personnagePath } from './utils/pages.js'
import PortraitZoom from './components/PortraitZoom.vue'
import { parseDate, toDecimal, formatEventDate, yearLabel, eventsOnDay } from './utils/dates'

// Les images de la base sont publiées comme des fichiers du site (« images/evenements/… »).
const resolveUrl = (u) => (/^https?:\/\//.test(u) ? u : import.meta.env.BASE_URL + u.replace(/^\//, ''))

const loading = ref(true)
const error = ref('')
const offline = ref(false) // copie enregistrée affichée : site injoignable
const reload = () => location.reload()
const categories = ref({})
const events = ref([])

const selectedYear = ref(null)
const caseIcon = import.meta.env.BASE_URL + 'images/case_kanak_icone.png'
// Vidéo de fond de l'en-tête (Pexels, vidéo 6003441, licence libre, 6 Mo) : sur ordinateur comme sur mobile, sans
// demande de moins d'animations, sans mode économie de données ni connexion lente. Elle n'est chargée
// qu'une fois la carte affichée et le navigateur au repos ; en attendant (et sinon), l'en-tête montre une
// image fixe extraite de la vidéo (images/entete-lagon.webp, CSS) sous le voile vert.
const headerVideo = import.meta.env.BASE_URL + 'videos/entete-lagon.mp4'
const showHeaderVideo =
  typeof window !== 'undefined' &&
  !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches &&
  !navigator.connection?.saveData &&
  !/(^|-)[23]g$/.test(navigator.connection?.effectiveType || '')
const headerVideoReady = ref(false)
function loadHeaderVideoLater() {
  if (!showHeaderVideo) return
  const start = () => (window.requestIdleCallback ? requestIdleCallback(() => (headerVideoReady.value = true), { timeout: 3000 }) : setTimeout(() => (headerVideoReady.value = true), 1500))
  if (document.readyState === 'complete') start()
  else window.addEventListener('load', start, { once: true })
}
// Réglage « Animations » (RGAA 13.8) : la vidéo s'arrête sur l'image en cours, et reprend.
const headerVideoEl = ref(null)
watch(animationsOn, (on) => {
  const v = headerVideoEl.value
  if (!v) return
  if (on) v.play().catch(() => {})
  else v.pause()
})
const selectedId = ref(null)
const tribus = ref([])
const selectedTribuId = ref(null)
const showTribus = ref(false) // affichage des tribus : bouton dans l'en-tête, indépendant des années
const communes = ref([])
const selectedCommuneId = ref(null)
const showCommunes = ref(false)
// Résultat choisi dans le moteur de recherche : la carte n'affiche alors que lui.
const focus = ref(null) // { type: 'tribu' | 'commune', id }
const aires = ref(null) // GeoJSON des aires coutumières
const showAires = ref(false)
const selectedAireId = ref(null)
const provinces = ref(null) // GeoJSON des provinces
const showProvinces = ref(false)
const showRelief = ref(false) // ombrage du relief (montagnes, vallées) sous les calques
const selectedProvinceId = ref(null)
const personnages = ref([]) // portraits détourés affichés à côté de la carte selon l'année
const fonctions = ref([]) // fonctions politiques et titulaires (chronologie d'Isabelle Leblic)
const gouvernements = ref([]) // les gouvernements de la Nouvelle-Calédonie depuis 1999 et leurs membres
const congres = ref([]) // membres du congrès par mandature
const partis = ref([]) // partis politiques et leurs élus en fonction (page partis/)
// Camp de chaque élu en fonction (drapeau kanak ou français, composant Drapeau)
provide(
  'campsPersonnes',
  computed(() => campsDesPersonnes(partis.value, { gouvernements: gouvernements.value, congres: congres.value, communes: communes.value, fonctions: fonctions.value })),
)
const recensements = ref([]) // population aux recensements (ISEE, INSEE)
const coincidences = ref([]) // coïncidences de l'histoire : bouton affiché à leur année
// Personnes citées sans page sur le site (titulaires, maires, sénateurs coutumiers, noms en gras des fiches) : recherche
const personnes = computed(() =>
  personnesIndex({ events: events.value, communes: communes.value, tribus: tribus.value, aires: aireList.value, fonctions: fonctions.value, gouvernements: gouvernements.value, congres: congres.value, liens: liens.value }),
)
const mines = ref([]) // centres miniers et usines (DIMENC)
const villages = ref([]) // villes, villages et hameaux (DITTT)
const groupes = ref([]) // groupes économiques et leurs entreprises
const glossaire = ref([]) // termes difficiles, définis au bas des fiches
// Calque d'information : 'villages', 'mines' ou l'identifiant d'un groupe économique (un seul à la fois).
const infoLayer = ref(null)
const selectedLieu = ref(null) // fiche d'une mine, d'une usine ou d'un commerce ouverte depuis la carte
const selectedPersonne = ref(null) // fiche d'une personne citée (maire, sénateur coutumier, titulaire, nom cité), depuis la recherche
const mapZoomed = ref(false) // carte agrandie : le personnage de l'année s'efface
const showLegend = ref(false) // légende des points (seuls les événements restent alors sur la carte)

function normalize(raw) {
  const start = parseDate(raw.date)
  const t = toDecimal(start)
  if (!raw.id || Number.isNaN(t)) {
    console.warn('Événement ignoré (id ou date invalide) :', raw)
    return null
  }
  const tEnd = raw.endDate ? toDecimal(parseDate(raw.endDate)) : null
  return {
    ...raw,
    t,
    year: start.y,
    month: start.m || 0, // 0 : mois inconnu
    tEnd: Number.isNaN(tEnd) ? null : tEnd,
    coords: Array.isArray(raw.coords) && raw.coords.length === 2 ? raw.coords : null,
    dateText: formatEventDate(raw),
    sources: (raw.sources || []).map((s) => (typeof s === 'string' ? { label: s } : s)),
    videos: (raw.videos || []).map((v) => (typeof v === 'string' ? { url: v } : v)),
    // Image de la base (« images/evenements/… ») ou lien (https://…)
    image: raw.image?.url ? { ...raw.image, url: resolveUrl(raw.image.url) } : raw.image,
    // Logo illustré propre à l'événement (sinon, logo de sa catégorie)
    logo: raw.logo ? resolveUrl(raw.logo) : null,
  }
}

// Toutes les informations viennent de la base SQLite (database/kanaky.sqlite).
async function load() {
  try {
    const data = await loadDatabase()
    offline.value = data.offline
    categories.value = data.categories
    events.value = data.events.map(normalize).filter(Boolean).sort((a, b) => a.t - b.t)
    tribus.value = data.tribus
    communes.value = data.communes.map((c) => (c.image ? { ...c, image: { ...c.image, url: resolveUrl(c.image.url) } } : c))
    aires.value = data.aires
    provinces.value = data.provinces
    personnages.value = (data.personnages || []).map((p) => ({ ...p, image: resolveUrl(p.image) }))
    fonctions.value = data.fonctions || []
    gouvernements.value = data.gouvernements || []
    congres.value = data.congres || []
    partis.value = data.partis || []
    liens.value = makeLiens(data.personnages || [], data.nomsLiens || [])
    recensements.value = data.recensements || []
    coincidences.value = data.coincidences || []
    mines.value = data.mines || []
    villages.value = data.villages || []
    groupes.value = data.groupes || []
    glossaire.value = data.glossaire || []
  } catch (e) {
    error.value = `Impossible de charger la base de données (${e.message}).`
  } finally {
    loading.value = false
  }
}

/* ---------- Années ---------- */

// Une entrée par année contenant au moins un événement.
const years = computed(() => {
  const counts = new Map()
  for (const e of events.value) counts.set(e.year, (counts.get(e.year) || 0) + 1)
  return [...counts].map(([year, count]) => ({ year, count })).sort((a, b) => a.year - b.year)
})
const yearEvents = computed(() => events.value.filter((e) => e.year === selectedYear.value))
const yearCoincidences = computed(() => coincidences.value.filter((c) => c.annee === selectedYear.value))

// Année chargée (au moins MONTHS_FROM événements, ou choisie dans MONTH_YEARS) : la carte montre un mois à la fois.
const MONTHS_FROM = 10
const MONTH_YEARS = new Set([1859, 1969, 1975, 1981, 1984, 1987, 1988, 1998, 2004, 2014, 2018, 2024])
const MONTH_NAMES = ['janv.', 'févr.', 'mars', 'avril', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const months = computed(() => {
  if (yearEvents.value.length < MONTHS_FROM && !MONTH_YEARS.has(selectedYear.value)) return []
  return [...new Set(yearEvents.value.map((e) => e.month))]
    .sort((a, b) => (a || 13) - (b || 13))
    .map((month) => ({ month, label: month ? MONTH_NAMES[month - 1] : 'Autres' }))
})
// Mois choisi pour une année ; par défaut, le premier mois de l'année. null : pas de choix par mois.
const monthChoice = ref({ year: null, month: null })
const selectedMonth = computed(() => {
  if (!months.value.length) return null
  if (monthChoice.value.year === selectedYear.value) return monthChoice.value.month
  return months.value[0].month
})
// Personnage de l'année choisie. Un personnage lié à un mois (champ « mois ») n'apparaît
// que pendant ce mois-là ; les autres restent affichés toute l'année.
const personnage = computed(() => {
  const list = personnages.value.filter((p) => p.debut <= selectedYear.value && selectedYear.value <= p.fin)
  if (!months.value.length) return list[0] || null
  // « Autres » (mois inconnu) : seulement un personnage sans mois.
  const month = selectedMonth.value
  return (month && list.find((p) => p.mois === month)) || list.find((p) => !p.mois) || null
})
const chooseMonth = (month) => (monthChoice.value = { year: selectedYear.value, month })
// Autre année : le choix est oublié (sauf s'il vient d'être fait pour l'événement ouvert).
watch(selectedYear, (year) => {
  if (monthChoice.value.year !== year) monthChoice.value = { year: null, month: null }
})
const visibleEvents = computed(() =>
  selectedMonth.value === null ? yearEvents.value : yearEvents.value.filter((e) => e.month === selectedMonth.value),
)

// Si l'année choisie n'existe plus (données rechargées), on passe à la plus proche.
watch(years, (list) => {
  if (!list.length || list.some((y) => y.year === selectedYear.value)) return
  const target = selectedYear.value ?? -Infinity
  selectedYear.value = list.reduce(
    (best, y) => (Math.abs(y.year - target) < Math.abs(best.year - target) ? y : best),
    list[0],
  ).year
})
const yearIndex = computed(() => years.value.findIndex((y) => y.year === selectedYear.value))
function stepYear(delta) {
  const y = years.value[Math.max(0, Math.min(years.value.length - 1, yearIndex.value + delta))]
  if (y) selectedYear.value = y.year
}

/* ---------- Tribus, communes et recherche ---------- */
// Sans recherche : les boutons de l'en-tête affichent toutes les tribus / communes.
// Avec un résultat de recherche : seul cet élément est affiché.
const visibleTribus = computed(() => {
  if (focus.value) return focus.value.type === 'tribu' ? tribus.value.filter((t) => t.id === focus.value.id) : []
  return showTribus.value ? tribus.value : []
})
const visibleCommunes = computed(() => {
  if (focus.value) return focus.value.type === 'commune' ? communes.value.filter((c) => c.id === focus.value.id) : []
  return showCommunes.value ? communes.value : []
})
const selectedTribu = computed(() => visibleTribus.value.find((t) => t.id === selectedTribuId.value) || null)
const selectedCommune = computed(() => visibleCommunes.value.find((c) => c.id === selectedCommuneId.value) || null)
const plainName = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const byName = (a, b) => a.nom.localeCompare(b.nom, 'fr')
const tribusOfCommune = (commune) => tribus.value.filter((t) => plainName(t.commune) === plainName(commune.nom)).sort(byName)
const focusTarget = computed(() => {
  if (!focus.value) return null
  const list = focus.value.type === 'tribu' ? tribus.value : communes.value
  const item = list.find((x) => x.id === focus.value.id)
  return item ? { coords: item.coords, zoom: focus.value.type === 'tribu' ? 11 : 9.5, key: focus.value.type + item.id } : null
})
watch([visibleTribus, visibleCommunes], () => {
  if (selectedTribuId.value && !selectedTribu.value) selectedTribuId.value = null
  if (selectedCommuneId.value && !selectedCommune.value) selectedCommuneId.value = null
})
// Ferme toutes les fiches (événement, tribu, commune, aire, province) avant d'en ouvrir une autre.
function clearSelections() {
  selectedId.value = null
  selectedTribuId.value = null
  selectedCommuneId.value = null
  selectedAireId.value = null
  selectedProvinceId.value = null
  selectedLieu.value = null
  selectedPersonne.value = null
}
function selectTribu(id) {
  clearSelections()
  selectedTribuId.value = id
}
function selectCommune(id) {
  clearSelections()
  selectedCommuneId.value = id
}

/* ---------- Aires coutumières ---------- */
const aireList = computed(() => (aires.value?.features || []).map((f) => f.properties))
const selectedAire = computed(() => (showAires.value ? aireList.value.find((a) => a.id === selectedAireId.value) : null) || null)
const communesOfAire = (aire) => communes.value.filter((c) => plainName(c.aire) === plainName(aire.nom))
const tribusInAire = (aire) => tribus.value.filter((t) => plainName(t.aire) === plainName(aire.nom)).length
function selectAire(id) {
  clearSelections()
  selectedAireId.value = id
}
// Aires et provinces se superposeraient : afficher l'une masque l'autre.
function toggleZone(zone) {
  const next = !zone.value
  for (const z of [showAires, showProvinces]) z.value = false
  zone.value = next
}

const toggleAires = () => toggleZone(showAires)
const toggleProvinces = () => toggleZone(showProvinces)

/* ---------- Provinces ---------- */
const provinceList = computed(() => (provinces.value?.features || []).map((f) => f.properties))
const selectedProvince = computed(
  () => (showProvinces.value ? provinceList.value.find((p) => p.id === selectedProvinceId.value) : null) || null,
)
const communesOfProvince = (prov) => communes.value.filter((c) => c.province === prov.cle)
const tribusInProvince = (prov) => {
  const names = new Set(communesOfProvince(prov).map((c) => plainName(c.nom)))
  return tribus.value.filter((t) => names.has(plainName(t.commune))).length
}
const airesOfProvince = (prov) => [...new Set(communesOfProvince(prov).map((c) => c.aire).filter(Boolean))]
function selectProvince(id) {
  clearSelections()
  selectedProvinceId.value = id
}
// Fiche d'une commune : ses boutons « aire » et « province » ouvrent la fiche correspondante
// (en affichant la couche sur la carte, comme un clic sur la zone).
const aireIdOf = (commune) => aireList.value.find((a) => plainName(a.nom) === plainName(commune.aire))?.id || null
const provinceIdOf = (commune) => provinceList.value.find((p) => p.cle === commune.province)?.id || null
function openAire(id) {
  showProvinces.value = false
  showAires.value = true
  selectAire(id)
}
function openProvince(id) {
  showAires.value = false
  showProvinces.value = true
  selectProvince(id)
}
watch(showAires, (v) => {
  if (!v) selectedAireId.value = null
})
watch(showProvinces, (v) => {
  if (!v) selectedProvinceId.value = null
})

// Depuis la fiche d'une commune : on montre la tribu choisie (comme une recherche).
function openTribu(id) {
  chooseFromSearch({ type: 'tribu', id })
}

// Depuis la fiche d'une aire ou d'une province : on montre la commune choisie (comme une recherche).
function openCommuneFromZone(id) {
  chooseFromSearch({ type: 'commune', id })
}
function chooseFromSearch(f) {
  if (f.type === 'evenement') return select(f.id)
  // Recherche générale : une aire ou une province s'ouvre dans sa fiche, un personnage sur sa page.
  if (f.type === 'aire') return openAire(f.id)
  if (f.type === 'province') return openProvince(f.id)
  if (f.type === 'personnage') return location.assign(personnagePath(f.id))
  if (f.type === 'parti') return location.assign(`${import.meta.env.BASE_URL}partis/#parti-${f.id}`)
  if (f.type === 'personne') {
    clearSelections()
    return (selectedPersonne.value = personnes.value.find((p) => p.id === f.id) || null)
  }
  if (f.type === 'village' || f.type === 'hameau') {
    const village = villages.value.find((v) => v.id === f.id)
    return village && (selectedLieu.value = { kind: 'village', key: village.id, village })
  }
  focus.value = f
  if (f.type === 'tribu') selectTribu(f.id)
  else selectCommune(f.id)
}
function clearFocus() {
  focus.value = null
  selectedTribuId.value = null
  selectedCommuneId.value = null
}
// Les boutons de l'en-tête quittent le mode « un seul résultat ».
function toggleTribus() {
  focus.value = null
  showTribus.value = !showTribus.value
}
function toggleCommunes() {
  focus.value = null
  showCommunes.value = !showCommunes.value
}
// Tribus ou communes : un seul des deux affichages à la fois.
watch(showTribus, (on) => on && (showCommunes.value = false))
watch(showCommunes, (on) => on && (showTribus.value = false))

// Un calque affiché (tribus, communes, aires coutumières, provinces, villages, mines, entreprises d'un groupe) :
// les événements, le personnage de l'année et la barre des mois s'effacent pour ne pas surcharger
// la carte ; ils reviennent quand on masque le calque. (Un événement ouvert depuis la recherche reste visible.)
// Le relief, simple fond de carte, ne masque rien.
const placesShown = computed(
  () =>
    visibleTribus.value.length > 0 ||
    visibleCommunes.value.length > 0 ||
    showAires.value ||
    showProvinces.value ||
    !!infoLayer.value,
)
const monthsShown = computed(() => months.value.length > 0 && !placesShown.value) // barre des mois affichée
const mapEvents = computed(() => (placesShown.value && !selectedId.value ? [] : visibleEvents.value))
// Changer d'année masque les calques (tribus, communes, aires, provinces, mines, groupes),
// pour revenir aux événements de cette année.
// (Sauf si le changement vient de l'ouverture d'un événement de cette année-là.)
watch(selectedYear, (year) => {
  if (events.value.find((e) => e.id === selectedId.value)?.year === year) return
  showTribus.value = false
  showCommunes.value = false
  showAires.value = false
  showProvinces.value = false
  infoLayer.value = null
  focus.value = null // tribu / commune trouvée par la recherche
})

// Légende : seuls la légende et les événements restent sur la carte.
function toggleLegend() {
  const next = !showLegend.value
  if (next) {
    focus.value = null
    for (const z of [showTribus, showCommunes, showAires, showProvinces]) z.value = false
  }
  showLegend.value = next
  if (next) {
    showFonctions.value = showPopulation.value = showCeJour.value = showCoincidence.value = false
    infoLayer.value = null
  }
}
// Fonctions politiques de l'année : panneau à la place de la légende.
const showFonctions = ref(false)
function toggleFonctions() {
  if (fonctionsSignal.value) markSeen(`fonctions-${selectedYear.value}`)
  showFonctions.value = !showFonctions.value
  if (showFonctions.value) {
    showLegend.value = showPopulation.value = showCeJour.value = showCoincidence.value = false
    infoLayer.value = null
  }
}
// Boutons signalés (animation et pastille) : « Fonctions politiques » quand un poste a pour la première fois
// un titulaire, « Population » à chaque recensement. Ce qui tombe une année sans
// événement (absente de la frise, comme les recensements de 1921 ou 1936) est signalé à l'année suivante de la
// frise. Annoncé aussi aux lecteurs d'écran.
const prevTimelineYear = computed(() => {
  const list = years.value.map((x) => x.year)
  const i = list.indexOf(selectedYear.value)
  return i > 0 ? list[i - 1] : -Infinity
})
const sinceLastYear = (y) => y > prevTimelineYear.value && y <= selectedYear.value
// Premier titulaire de chaque poste (plusieurs s'ils commencent le même jour, comme les présidents de région).
const premiersTitulaires = computed(() =>
  fonctions.value
    .filter((f) => f.mandats?.length)
    .map((f) => {
      const debut = f.mandats.map((m) => m.debut).sort()[0]
      return { id: f.id, poste: f.nom, annee: Number.parseInt(debut, 10), titulaires: f.mandats.filter((m) => m.debut === debut).map((m) => m.nom) }
    }),
)
const nouveauxTitulaires = computed(() => premiersTitulaires.value.filter((t) => sinceLastYear(t.annee)))
const fonctionsSignal = computed(() => nouveauxTitulaires.value.length > 0)
// Année du recensement signalé (null : aucun).
const populationSignalYear = computed(() => recensements.value.filter((r) => sinceLastYear(r.annee)).at(-1)?.annee ?? null)
const populationSignal = computed(() => populationSignalYear.value != null)
// Un clic sur le bouton signalé arrête son animation pour de bon (pastille comprise) ; le panneau ouvert
// indique alors la ou les nouvelles fonctions politiques, ou le recensement.
const signalsVus = ref(new Set())
const markSeen = (key) => (signalsVus.value = new Set([...signalsVus.value, key]))
const fonctionsAnime = computed(() => fonctionsSignal.value && !signalsVus.value.has(`fonctions-${selectedYear.value}`))
const populationAnime = computed(() => populationSignal.value && !signalsVus.value.has(`population-${populationSignalYear.value}`))

// Population de l'année (dernier recensement) : même place que la légende et les fonctions.
const showPopulation = ref(false)
function togglePopulation() {
  if (populationSignal.value) markSeen(`population-${populationSignalYear.value}`)
  showPopulation.value = !showPopulation.value
  if (showPopulation.value) {
    showLegend.value = showFonctions.value = showCeJour.value = showCoincidence.value = false
    infoLayer.value = null
  }
}
// « Ce jour-là » : événements survenus le même jour et le même mois qu'aujourd'hui, même place que la population.
const showCeJour = ref(false)
const ceJourEvents = computed(() => eventsOnDay(events.value)) // vide : pas de bouton
function toggleCeJour() {
  showCeJour.value = !showCeJour.value
  if (showCeJour.value) {
    showLegend.value = showFonctions.value = showPopulation.value = showCoincidence.value = false
    infoLayer.value = null
  }
}
// Coïncidences de l'histoire de l'année : bouton doré de l'en-tête (seulement s'il y en a), même place que « Ce jour-là ».
const showCoincidence = ref(false)
function toggleCoincidence() {
  showCoincidence.value = !showCoincidence.value
  if (showCoincidence.value) {
    showLegend.value = showFonctions.value = showPopulation.value = showCeJour.value = false
    infoLayer.value = null
  }
}
watch(selectedYear, () => (showCoincidence.value = false))
// Comme pour « Ce jour-là » : le focus est rendu au bouton avant d'ouvrir la fiche (s'il disparaît, il va sur la carte).
function openCoincidence(id) {
  document.querySelector('[data-coincidence-toggle]')?.focus()
  showCoincidence.value = false
  select(id)
}
// La bulle se ferme en ouvrant la fiche : le focus reviendra sur le bouton « Ce jour-là » (RGAA 12.8).
function openCeJour(id) {
  document.querySelector('[data-cejour-toggle]')?.focus()
  showCeJour.value = false
  select(id)
}
// Villages, mines ou entreprises d'un groupe : un seul calque à la fois ; chaque point ouvre sa fiche.
function toggleInfo(key) {
  infoLayer.value = infoLayer.value === key ? null : key
  if (infoLayer.value) showLegend.value = false
}
// Fiche d'un commerce : son groupe (et ses autres entreprises) accompagne le lieu cliqué ;
// fiche d'un village : sa commune et les événements qui s'y sont déroulés.
const lieuFiche = computed(() => {
  const l = selectedLieu.value
  if (l?.kind === 'village') {
    const communeId = communes.value.find((c) => c.nom === l.village.commune)?.id || null
    return { ...l, communeId, evenements: eventsOfVillage(l.village, events.value, communes.value) }
  }
  if (!l || l.kind !== 'commerce') return l
  return { ...l, groupe: groupes.value.find((g) => g.id === l.groupeId) || null }
})
// Villages et hameaux, mines, groupes économiques : ni tribus ni communes en même temps, pour ne pas surcharger
// la carte (y compris la tribu ou la commune trouvée par la recherche).
const isGroupe = (key) => !!key && groupes.value.some((g) => g.id === key)
const sansTribus = (key) => key === 'villages' || key === 'mines' || isGroupe(key)
watch(infoLayer, (key) => {
  selectedLieu.value = null
  if (sansTribus(key)) {
    showCommunes.value = false
    showTribus.value = false
    focus.value = null
  }
})
watch(showCommunes, (on) => on && sansTribus(infoLayer.value) && (infoLayer.value = null))
watch(showTribus, (on) => on && sansTribus(infoLayer.value) && (infoLayer.value = null))
watch(focus, (f) => f && sansTribus(infoLayer.value) && (infoLayer.value = null))
const shownGroupe = computed(() => groupes.value.find((g) => g.id === infoLayer.value) || null)
// Calques de la carte, regroupés sous un seul bouton « Carte ».
// count / unit : nombre d'éléments affichés sur la carte par le calque (montré quand il est sélectionné).
const pointsOf = (g) => g.entreprises.reduce((n, e) => n + (e.lieux?.length || 0), 0)
const mapLayers = computed(() => [
  { key: 'tribus', label: 'Tribus', icon: 'case', on: showTribus.value, disabled: !tribus.value.length, count: tribus.value.length, unit: 'tribus' },
  { key: 'communes', label: 'Communes', icon: 'commune', on: showCommunes.value, disabled: !communes.value.length, count: communes.value.length, unit: 'communes' },
  { key: 'aires', label: 'Aires coutumières', icon: 'aire', on: showAires.value, disabled: !aires.value, count: aireList.value.length, unit: 'aires coutumières' },
  { key: 'provinces', label: 'Provinces', icon: 'province', on: showProvinces.value, disabled: !provinces.value, count: provinceList.value.length, unit: 'provinces' },
  { key: 'relief', label: 'Relief', icon: 'relief', on: showRelief.value },
  { key: 'villages', label: 'Villages et hameaux', icon: 'village', on: infoLayer.value === 'villages', disabled: !villages.value.length, count: villages.value.length, unit: 'villes, villages et hameaux' },
  { key: 'mines', label: 'Mines', icon: 'mine', on: infoLayer.value === 'mines', disabled: !mines.value.length, count: mines.value.length, unit: 'mines et usines' },
  ...groupes.value.map((g) => ({
    key: 'groupe-' + g.id,
    label: g.court,
    icon: g.couleur,
    logo: g.logo && import.meta.env.BASE_URL + g.logo, // logo du groupe à la place de sa couleur
    on: infoLayer.value === g.id,
    section: GROUPES_SECTION,
    count: pointsOf(g),
    unit: pointsOf(g) > 1 ? 'emplacements' : 'emplacement',
  })),
])
const GROUPES_SECTION = 'Groupes économiques'
const layerHints = { [GROUPES_SECTION]: 'Entreprises de chaque groupe d’après un schéma des participations ; un groupe ou les mines à la fois, sans les événements, les communes ni les tribus. Chaque point ouvre sa fiche.' }
const LAYER_TOGGLES = {
  tribus: toggleTribus,
  communes: toggleCommunes,
  aires: toggleAires,
  provinces: toggleProvinces,
  relief: () => (showRelief.value = !showRelief.value),
  villages: () => toggleInfo('villages'),
  mines: () => toggleInfo('mines'),
}
const toggleLayer = (key) => (key.startsWith('groupe-') ? toggleInfo(key.slice(7)) : LAYER_TOGGLES[key]?.())
watch([showTribus, showCommunes, showAires, showProvinces, focus], (list) => {
  if (list.some(Boolean)) showLegend.value = false
})

/* ---------- Sélection & navigation ---------- */
const selected = computed(() => events.value.find((e) => e.id === selectedId.value) || null)
const communeIdOf = (tribu) => communes.value.find((c) => c.nom === tribu.commune)?.id || null
// Événements de la frise rattachés à la tribu (dans l'ordre de la frise)
const eventsOfTribu = (tribu) => {
  const ids = new Set(tribu.evenementsLies || [])
  return events.value.filter((e) => ids.has(e.id))
}

// Titre de l'onglet : celui de la fiche ou du panneau ouvert, puis celui de l'accueil à la fermeture.
const HOME_TITLE = document.title
watch(
  () => {
    if (selected.value) return `${selected.value.title} (${selected.value.dateText}) · CI ROIKO`
    if (selectedTribu.value) return `Tribu de ${selectedTribu.value.nom} (${selectedTribu.value.commune}) · CI ROIKO`
    if (selectedCommune.value) return `${selectedCommune.value.nom} : histoire et tribus · CI ROIKO`
    if (selectedAire.value) return `Aire coutumière ${selectedAire.value.nom} · CI ROIKO`
    if (selectedProvince.value) return `${selectedProvince.value.nom} · CI ROIKO`
    if (selectedPersonne.value) return `${selectedPersonne.value.nom} · CI ROIKO`
    return HOME_TITLE
  },
  (title) => (document.title = title),
)
const selectedIndex = computed(() => events.value.findIndex((e) => e.id === selectedId.value))
const select = (id) => {
  clearSelections()
  selectedId.value = id
}
// L'année suit l'événement ouvert (lien partagé, Précédent/Suivant, encart hors archipel…).
watch(selected, (ev) => {
  if (!ev) return
  selectedYear.value = ev.year
  // L'événement ouvert reste visible sur la carte : on passe à son mois s'il est masqué.
  if (selectedMonth.value !== null && selectedMonth.value !== ev.month) monthChoice.value = { year: ev.year, month: ev.month }
})
const close = () => (selectedId.value = null)
function go(delta) {
  const next = events.value[selectedIndex.value + delta]
  if (next) selectedId.value = next.id
}

// Liens partageables : #evenement=<id>, #tribu=<id> ou #commune=<id>
function readHash() {
  const ev = /evenement=([^&]+)/.exec(location.hash)
  const tr = /tribu=([^&]+)/.exec(location.hash)
  const co = /commune=([^&]+)/.exec(location.hash)
  selectedId.value = ev ? decodeURIComponent(ev[1]) : null
  if (tr || co) focus.value = null // un lien partagé réaffiche tout (quitte le mode « un seul résultat »)
  if (tr) {
    showTribus.value = true // un lien vers une tribu active l'affichage des tribus
    selectTribu(decodeURIComponent(tr[1]))
  } else if (co) {
    showCommunes.value = true
    selectCommune(decodeURIComponent(co[1]))
  } else if (!ev) {
    selectedTribuId.value = null
    selectedCommuneId.value = null
  }
}
// Adresse partageable correspondant à ce qui est ouvert (événement, tribu ou commune).
function shareHash(id, tribuId, communeId) {
  if (id) return `#evenement=${encodeURIComponent(id)}`
  if (tribuId) return `#tribu=${encodeURIComponent(tribuId)}`
  if (communeId) return `#commune=${encodeURIComponent(communeId)}`
  return ''
}
watch([selectedId, selectedTribuId, selectedCommuneId], ([id, tribuId, communeId]) => {
  const hash = shareHash(id, tribuId, communeId)
  if (hash && location.hash !== hash) history.replaceState(null, '', hash)
  else if (!hash && location.hash) history.replaceState(null, '', location.pathname + location.search)
})

/* ---------- Menu de l'en-tête (bouton « Menu ») ---------- */
// Menu déroulant : Échap le ferme et rend le focus au bouton ; il se ferme aussi quand le focus
// ou un clic sort du menu.
const siteMenuOpen = ref(false)
const siteMenuEl = ref(null)
const siteMenuBtn = ref(null)
function closeSiteMenu(focusButton = false) {
  if (!siteMenuOpen.value) return
  siteMenuOpen.value = false
  if (focusButton) siteMenuBtn.value?.focus()
}
function onSiteMenuFocusOut(e) {
  if (e.relatedTarget && !siteMenuEl.value?.contains(e.relatedTarget)) closeSiteMenu()
}
// Flèches haut et bas, Début, Fin : d'une rubrique à l'autre (la flèche bas ouvre le menu depuis le bouton).
function onSiteMenuKey(e) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
  e.preventDefault()
  if (!siteMenuOpen.value) {
    if (e.key !== 'ArrowDown') return
    siteMenuOpen.value = true
    nextTick(() => siteMenuEl.value?.querySelector('#site-menu-liste a, #site-menu-liste button')?.focus())
    return
  }
  const items = [...siteMenuEl.value.querySelectorAll('#site-menu-liste a, #site-menu-liste button')]
  const i = items.indexOf(document.activeElement)
  const next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key]
  items[(next + items.length) % items.length]?.focus()
}
function onSiteMenuPointer(e) {
  if (siteMenuOpen.value && !siteMenuEl.value?.contains(e.target)) closeSiteMenu()
}

/* ---------- À propos de la carte (dans le menu de l'en-tête) ---------- */
const showAPropos = ref(false)
// Le focus passe d'abord sur le bouton « Menu » : il y revient à la fermeture de la fiche.
function openAPropos() {
  siteMenuBtn.value?.focus()
  closeSiteMenu()
  showAPropos.value = true
}
const siteCounts = computed(() => ({ events: events.value.length, tribus: tribus.value.length, communes: communes.value.length }))

/* ---------- Clavier ---------- */
function closePanels() {
  showAPropos.value = false
  selectedTribuId.value = null
  selectedCommuneId.value = null
  selectedAireId.value = null
  selectedProvinceId.value = null
  selectedLieu.value = null
  selectedPersonne.value = null
}
const placePanelOpen = computed(
  () => !!(selectedTribu.value || selectedCommune.value || selectedAire.value || selectedProvince.value || selectedLieu.value || selectedPersonne.value),
)
/* ---------- Fiches modales (RGAA 7.1, 12.8) ---------- */
// Une fiche ouverte (événement, tribu, commune, aire, province) est modale : le reste de la page
// devient inerte (attribut inert), Tab / Maj+Tab tournent dans la fiche, et à la fermeture
// le focus revient sur l'élément qui l'a ouverte (marqueur, bouton, résultat de recherche…).
const modalOpen = computed(() => !!(selected.value || placePanelOpen.value || showAPropos.value))
const inertWhenModal = computed(() => (modalOpen.value ? true : undefined)) // undefined : attribut retiré
let triggerEl = null
let triggerKey = null // data-focus-key : retrouver un élément redessiné (marqueurs, noms des aires / provinces)
// Dernier élément focalisé hors des fiches : la recherche, par exemple, retire le focus de son champ
// juste avant d'ouvrir la fiche ; c'est alors lui, l'élément déclencheur.
let lastFocused = null
const FICHES = '.modal-backdrop, .tribu-backdrop, .portrait-zoom'
function onFocusIn(e) {
  if (!e.target.closest?.(FICHES)) lastFocused = e.target
}
const isFocusable = (el) => el?.isConnected && el.getClientRects().length > 0 && !el.closest('[inert]')
// Élément de la carte en train de disparaître (Leaflet retire les étiquettes et les points après un fondu)
const isFading = (el) => el.matches('.pin-leaving') || el.closest('.leaflet-tooltip')?.style.opacity === '0'
function restoreFocus() {
  // La clé d'abord : la carte a pu redessiner l'élément ; on prend le plus récent (le dernier dans la page).
  const byKey = triggerKey
    ? [...document.querySelectorAll(`[data-focus-key="${CSS.escape(triggerKey)}"]`)].filter((el) => isFocusable(el) && !isFading(el)).at(-1)
    : null
  const target =
    byKey ||
    (isFocusable(triggerEl) && !isFading(triggerEl) && triggerEl) ||
    document.getElementById('carte') // repli : la carte (élément d'origine retiré, ex. changement d'année)
  target?.focus({ preventScroll: true })
  triggerEl = triggerKey = null
}
// flush 'pre' : lu avant l'affichage de la fiche, document.activeElement est encore l'élément déclencheur.
watch(modalOpen, async (open, wasOpen) => {
  if (open && !wasOpen) {
    const el = document.activeElement
    triggerEl = el && el !== document.body && !el.closest(FICHES) ? el : lastFocused
    triggerKey = triggerEl?.dataset?.focusKey || null
  } else if (!open && wasOpen) {
    // La page n'est plus inerte ; on attend aussi que la carte ait redessiné ses couches
    // (les noms des aires / provinces sont recréés à la fermeture de leur fiche).
    await nextTick()
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r)))
    if (!modalOpen.value) restoreFocus()
  }
})
const FOCUSABLE = ['a[href]', 'button', 'input:not([type="hidden"])', 'select', 'textarea', 'summary', '[tabindex]']
  .map((sel) => `${sel}:not([disabled]):not([tabindex="-1"])`)
  .join(', ')
function trapTab(e) {
  if (e.key !== 'Tab' || !modalOpen.value) return false
  const box = document.querySelector('.modal-backdrop > dialog, .tribu-backdrop > dialog')
  if (!box) return false
  const items = [...box.querySelectorAll(FOCUSABLE)].filter(isFocusable)
  const active = document.activeElement
  const outside = !box.contains(active)
  if (!items.length) {
    e.preventDefault()
    box.focus()
  } else if (e.shiftKey && (outside || active === box || active === items[0])) {
    e.preventDefault()
    items.at(-1).focus()
  } else if (!e.shiftKey && (outside || active === items.at(-1))) {
    e.preventDefault()
    items[0].focus()
  }
  return true
}

/* ---------- Annonce du changement d'année (RGAA 7.5) ---------- */
// Zone de statut hors des parties rendues inertes : annonce l'année (et le mois) choisis et le nombre
// d'événements sur la carte, après une courte pause (plusieurs années parcourues vite = une seule annonce).
// Pas d'annonce pendant qu'une fiche est ouverte : son titre change déjà (flèches dans la fiche).
const MONTH_FULL = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const yearStatus = ref('')
let yearStatusTimer = 0
watch([selectedYear, selectedMonth], ([year, month], [prevYear]) => {
  clearTimeout(yearStatusTimer)
  if (prevYear == null || year == null) return // premier affichage : pas d'annonce
  yearStatusTimer = setTimeout(() => {
    if (modalOpen.value) return
    const n = visibleEvents.value.length
    const when = month ? `${MONTH_FULL[month - 1]} ${yearLabel(year)}` : months.value.length ? `${yearLabel(year)}, autres mois` : yearLabel(year)
    const c = yearCoincidences.value.length
    const extra =
      (fonctionsSignal.value
        ? `, ${nouveauxTitulaires.value.length > 1 ? 'premiers titulaires de postes politiques' : 'premier titulaire d’un poste politique'}`
        : '') +
      (populationSignal.value ? ', recensement de la population' : '') +
      (c ? (c > 1 ? `, et ${c} coïncidences de l’histoire` : ', et une coïncidence de l’histoire') : '')
    yearStatus.value = `${when} : ${n ? `${n} événement${n > 1 ? 's' : ''}` : 'aucun événement'} sur la carte${extra}`
  }, 600)
})

// Flèches : année précédente / suivante (sauf dans un champ ou sur la carte, où Leaflet les utilise).
const YEAR_KEYS = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }
function onYearKey(e) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input, textarea, select, .map, .site-menu')) return
  const delta = YEAR_KEYS[e.key]
  if (!delta) return
  e.preventDefault()
  stepYear(Number.isFinite(delta) ? delta : Math.sign(delta) * years.value.length)
}
// Dans une fiche d'événement : Échap ferme, les flèches passent à l'événement voisin.
const EVENT_KEYS = { Escape: () => close(), ArrowLeft: () => go(-1), ArrowRight: () => go(1) }

/* ---------- Traduction de « CI ROIKO » (infobulle) ---------- */
// Affichée au survol (bulle comprise) ou au focus ; un clic la fixe ; Échap la masque jusqu'au
// prochain survol ou focus.
const brandHovered = ref(false)
const brandFocused = ref(false)
const brandPinned = ref(false)
const brandDismissed = ref(false)
const brandTip = computed(() => !brandDismissed.value && (brandHovered.value || brandFocused.value || brandPinned.value))
// Délai de grâce à la sortie : la souris peut passer du nom à la bulle sans la fermer.
let brandLeaveTimer = 0
function brandHover(on) {
  clearTimeout(brandLeaveTimer)
  if (on) {
    if (!brandHovered.value) brandDismissed.value = false
    brandHovered.value = true
  } else brandLeaveTimer = setTimeout(() => (brandHovered.value = false), 300)
}
function brandFocus(on) {
  brandFocused.value = on
  if (on) brandDismissed.value = false
  else brandPinned.value = false
}
function brandClick() {
  brandPinned.value = !brandPinned.value
  brandDismissed.value = !brandPinned.value
}
function brandEscape(e) {
  if (!brandTip.value) return
  e.stopPropagation()
  brandPinned.value = false
  brandDismissed.value = true
}
function onBrandPointer(e) {
  if (brandPinned.value && !e.target.closest?.('.brand-nom')) brandPinned.value = false
}
function onBrandEscape(e) {
  // Échap ferme aussi la bulle quand elle n'est que survolée (focus ailleurs).
  if (e.key === 'Escape' && brandHovered.value && !brandFocused.value) brandDismissed.value = true
}

// Lien « Passer les points de la carte » : focus juste après la carte (recherche, mois…).
const afterPointsEl = ref(null)
function skipPoints() {
  afterPointsEl.value?.focus()
}

function onKey(e) {
  onBrandEscape(e)
  if (trapTab(e)) return
  if (placePanelOpen.value) {
    if (e.key === 'Escape') closePanels()
  } else if (selected.value) {
    EVENT_KEYS[e.key]?.()
  } else {
    onYearKey(e)
  }
}

onMounted(async () => {
  await load()
  loadHeaderVideoLater()
  selectedYear.value = years.value[0]?.year ?? null
  readHash()
  window.addEventListener('hashchange', readHash)
  window.addEventListener('keydown', onKey)
  document.addEventListener('pointerdown', onSiteMenuPointer)
  document.addEventListener('focusin', onFocusIn)
  document.addEventListener('pointerdown', onBrandPointer)
})
onBeforeUnmount(() => {
  window.removeEventListener('hashchange', readHash)
  window.removeEventListener('keydown', onKey)
  document.removeEventListener('pointerdown', onSiteMenuPointer)
  document.removeEventListener('focusin', onFocusIn)
  document.removeEventListener('pointerdown', onBrandPointer)
  clearTimeout(yearStatusTimer)
})
</script>

<template>
  <div class="app">
    <!-- Liens d'évitement (RGAA 12.7) : visibles seulement quand ils reçoivent le focus du clavier -->
    <nav class="skip-links" aria-label="Accès rapide" :inert="inertWhenModal">
      <a href="#carte">Aller à la carte</a>
      <a href="#frise">Aller à la frise chronologique</a>
    </nav>
    <header class="app-header" :inert="inertWhenModal">
      <div class="header-bg" aria-hidden="true">
        <video v-if="headerVideoReady" ref="headerVideoEl" :src="headerVideo" :autoplay="animationsOn" muted loop playsinline preload="auto" disablepictureinpicture></video>
      </div>
      <div class="brand">
        <!-- Mêmes rubriques que les pages statiques (RGAA 12.3), dans un menu déroulant (bouton à trois traits, à gauche du titre) -->
        <nav ref="siteMenuEl" class="site-menu" aria-label="Navigation principale" @keydown.esc.stop="closeSiteMenu(true)" @keydown="onSiteMenuKey" @focusout="onSiteMenuFocusOut">
          <button ref="siteMenuBtn" type="button" class="site-menu-btn" :aria-expanded="siteMenuOpen" aria-controls="site-menu-liste" aria-label="Menu" @click="siteMenuOpen = !siteMenuOpen">
            <span class="burger" aria-hidden="true"><span></span><span></span><span></span></span>
          </button>
          <ul id="site-menu-liste" class="site-menu-liste" :hidden="!siteMenuOpen">
            <li><a href="./" aria-current="page">Carte</a></li>
            <li><a href="./evenements/">Chronologie</a></li>
            <li><a href="./comprendre/">Comprendre</a></li>
            <li><a href="./communes/">Communes et tribus</a></li>
            <li><a href="./personnages/">Personnages</a></li>
            <li><a href="./partis/">Partis politiques</a></li>
            <li><a href="./ressources-pedagogiques/">Ressources pédagogiques</a></li>
            <li><a href="./glossaire/">Glossaire</a></li>
            <li><a href="./api/">API</a></li>
            <li><button type="button" aria-haspopup="dialog" @click="openAPropos">À propos de la carte</button></li>
            <li><a href="./accessibilite/">Accessibilité</a></li>
          </ul>
        </nav>
        <!-- Traduction de « CI ROIKO » : infobulle au survol ou au focus, qu'on peut survoler et fermer avec Échap (RGAA 10.13) -->
        <h1>
          <span class="brand-nom" :class="{ show: brandTip }" @mouseenter="brandHover(true)" @mouseleave="brandHover(false)">
            <button type="button" class="brand-btn" aria-describedby="brand-sens" @focus="brandFocus(true)" @blur="brandFocus(false)" @click="brandClick" @keydown.esc="brandEscape">CI ROIKO</button><em id="brand-sens" class="brand-sens" role="tooltip"> toujours vivant</em>
          </span>
          <!-- Séparateur lu par les moteurs de recherche et les lecteurs d'écran (sinon « vivantCarte ») -->
          <span class="visually-hidden"> – </span>
          <span class="brand-titre">Carte interactive de l'histoire de la Nouvelle-Calédonie – Kanaky</span>
        </h1>
      </div>
      <div class="header-actions">
        <button
          class="tribus-toggle"
          :class="{ on: showLegend }"
          :aria-pressed="showLegend"
          data-legend-toggle
          :disabled="loading || !!error"
          @click="toggleLegend"
        >
          <span class="legend-dot" aria-hidden="true">?</span>
          <span class="long">Légendes</span>
          <span class="short">Légendes</span>
        </button>
        <button
          class="tribus-toggle"
          :class="{ on: showFonctions, signal: fonctionsAnime }"
          :aria-pressed="showFonctions"
          :disabled="loading || !!error || !fonctions.length"
          data-fonctions-toggle
          @click="toggleFonctions"
        >
          <svg class="fonction-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2 2 7v2h20V7zM4 11v7h3v-7zm6.5 0v7h3v-7zM17 11v7h3v-7zM2 20v2h20v-2z" />
          </svg>
          <span class="long">Fonctions politiques</span>
          <span class="short">Fonctions</span>
        </button>
        <button
          class="tribus-toggle"
          :class="{ on: showPopulation, signal: populationAnime }"
          :aria-pressed="showPopulation"
          :disabled="loading || !!error || !recensements.length"
          data-population-toggle
          @click="togglePopulation"
        >
          <svg class="fonction-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm7.5 0a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM1 21v-1.5C1 16.5 5.5 14 9 14s8 2.5 8 5.5V21zm17.5 0v-1.5c0-1.8-.8-3.3-2-4.5 3 .3 6.5 2 6.5 4.5V21z" />
          </svg>
          <span class="long">Population</span>
          <span class="short">Population</span>
        </button>
        <button
          v-if="ceJourEvents.length"
          class="tribus-toggle"
          :class="{ on: showCeJour }"
          :aria-pressed="showCeJour"
          data-cejour-toggle
          @click="toggleCeJour"
        >
          <svg class="fonction-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2zM5 9h14v11H5zm2 2v4h4v-4z" />
          </svg>
          <span class="long">Ce jour-là</span>
          <span class="short">Ce jour</span>
        </button>
        <button
          v-if="yearCoincidences.length && !loading && !error"
          type="button"
          class="tribus-toggle coincidence-toggle"
          :class="{ on: showCoincidence }"
          :aria-pressed="showCoincidence"
          data-coincidence-toggle
          @click="toggleCoincidence"
        >
          <span class="coincidence-star" aria-hidden="true">✦</span>
          <span class="long">{{ yearCoincidences.length > 1 ? 'Coïncidences' : 'Coïncidence' }}</span>
          <span class="short">{{ yearCoincidences.length > 1 ? 'Coïncidences' : 'Coïncidence' }}</span>
        </button>
        <ProposeEventButton
          :categories="categories"
          :communes="communes"
          :tribus="tribus"
          :disabled="loading || !!error"
        />
      </div>
    </header>

    <main id="carte" tabindex="-1" class="app-map" :inert="inertWhenModal" :class="{ 'has-months': months.length && !placesShown }">
      <!-- Les points de la carte forment une longue suite de tabulations : ce lien permet de les sauter (RGAA 12.7) -->
      <a class="skip-points" href="#apres-points" @click.prevent="skipPoints">Passer les points de la carte</a>
      <MapView
        :events="mapEvents"
        :categories="categories"
        :selected-event="selected"
        :year="selectedYear"
        :tribus="visibleTribus"
        :selected-tribu-id="selectedTribuId"
        :communes="visibleCommunes"
        :selected-commune-id="selectedCommuneId"
        :focus-target="focusTarget"
        :aires="showAires ? aires : null"
        :selected-aire-id="selectedAireId"
        :provinces="showProvinces ? provinces : null"
        :relief="showRelief"
        :mines="infoLayer === 'mines' ? mines : null"
        :villages="infoLayer === 'villages' ? villages : null"
        :groupe="shownGroupe"
        :land="provinces"
        :selected-province-id="selectedProvinceId"
        @select="select"
        @select-tribu="selectTribu"
        @select-lieu="(l) => (selectedLieu = l)"
        @select-commune="selectCommune"
        @select-aire="selectAire"
        @select-province="selectProvince"
        @zoomed="mapZoomed = $event"
      />
      <span id="apres-points" ref="afterPointsEl" tabindex="-1"></span>
      <!-- Calques de la carte : en bas à droite, à l'opposé du bouton « i » des crédits -->
      <!-- Masqué quand l'année est affichée mois par mois (carte moins chargée) ; « Animations » reste dans la légende -->
      <MapLayersMenu
        v-if="!monthsShown"
        class="calques-dock"
        placement="up"
        :items="mapLayers"
        :section-hints="layerHints"
        :case-icon="caseIcon"
        :motion="animationsOn"
        :motion-locked="reducedBySystem"
        :disabled="loading || !!error"
        @toggle="toggleLayer"
        @toggle-motion="animationsOn = !animationsOn"
      />
      <!-- Année chargée : un mois à la fois -->
      <nav v-if="monthsShown" class="month-bar" aria-label="Mois de l'année">
        <button
          v-for="m in months"
          :key="m.month"
          type="button"
          :class="{ on: selectedMonth === m.month }"
          :aria-pressed="selectedMonth === m.month"
          @click="chooseMonth(m.month)"
        >
          {{ m.label }}
        </button>
      </nav>
      <SearchBox
        v-if="!loading && !error"
        :tribus="tribus"
        :communes="communes"
        :events="events"
        :personnages="personnages"
        :aires="aireList"
        :villages="villages"
        :provinces="provinceList"
        :personnes="personnes"
        :partis="partis"
        :focus="focus"
        @choose="chooseFromSearch"
        @clear="clearFocus"
      />
      <div v-if="loading" class="app-status">Chargement de la chronologie…</div>
      <div v-else-if="error" class="app-status error">
        <span>{{ error }} <button type="button" @click="reload">Réessayer</button></span>
      </div>
      <PersonnageFigure v-if="!loading && !error" :personnage="mapZoomed || placesShown ? null : personnage" @select="select" />
      <MapLegend
        v-if="showLegend"
        :categories="categories"
        :motion="animationsOn"
        :motion-locked="reducedBySystem"
        @close="showLegend = false"
        @toggle-motion="animationsOn = !animationsOn"
      />
      <FonctionsBar v-if="showFonctions" :fonctions="fonctions" :year="selectedYear" :nouveaux="nouveauxTitulaires" :gouvernements="gouvernements" :congres="congres" :aires="aireList" @close="showFonctions = false" />
      <PopulationBar v-if="showPopulation" :recensements="recensements" :year="selectedYear" @close="showPopulation = false" />
      <CoincidencePanel
        v-if="showCoincidence && yearCoincidences.length"
        :coincidences="yearCoincidences"
        :events="events"
        @close="showCoincidence = false"
        @select="openCoincidence"
      />
      <CeJourPanel v-if="showCeJour && ceJourEvents.length" :events="ceJourEvents" @close="showCeJour = false" @select="openCeJour" />
      <div class="app-notices">
        <output v-if="offline" class="queue-notice">
          <span class="notice-line">Site injoignable : voici la version enregistrée lors de votre dernière visite.</span>
          <button type="button" @click="reload">Réessayer</button>
        </output>
        <QueueNotice />
      </div>
    </main>

    <TimelineBar
      v-if="!loading && !error"
      :inert="inertWhenModal"
      :years="years"
      :selected-year="selectedYear"
      @select-year="selectedYear = $event"
    />

    <!-- Année choisie et nombre d'événements : annoncés par les lecteurs d'écran (hors des zones inertes) -->
    <p class="visually-hidden" role="status">{{ yearStatus }}</p>

    <EventModal
      v-if="selected"
      :key="selected.id"
      :event="selected"
      :color="categories[selected.category]?.color"
      :glossaire="glossaire"
      @close="close"
    />

    <LieuPanel
      v-if="lieuFiche"
      :key="lieuFiche.key"
      :lieu="lieuFiche"
      @close="selectedLieu = null"
      @open="(l) => (selectedLieu = l)"
      @select-commune="openCommuneFromZone"
      @select-event="select"
    />

    <PersonnePanel
      v-if="selectedPersonne"
      :key="selectedPersonne.id"
      :personne="selectedPersonne"
      @close="selectedPersonne = null"
      @select-event="select"
      @select-commune="openCommuneFromZone"
      @select-aire="openAire"
      @select-tribu="selectTribu"
    />

    <AProposPanel :open="showAPropos" :counts="siteCounts" @close="showAPropos = false" />

    <TribuPanel
      v-if="selectedTribu"
      :key="selectedTribu.id"
      :tribu="selectedTribu"
      :commune-id="communeIdOf(selectedTribu)"
      :evenements="eventsOfTribu(selectedTribu)"
      @close="selectedTribuId = null"
      @select-event="select"
    />

    <CommunePanel
      v-if="selectedCommune"
      :key="selectedCommune.id"
      :commune="selectedCommune"
      :tribus="tribusOfCommune(selectedCommune)"
      :aire-id="aireIdOf(selectedCommune)"
      :province-id="provinceIdOf(selectedCommune)"
      @close="selectedCommuneId = null"
      @select-tribu="openTribu"
      @select-aire="openAire"
      @select-province="openProvince"
    />

    <AirePanel
      v-if="selectedAire"
      :key="selectedAire.id"
      :aire="selectedAire"
      :communes="communesOfAire(selectedAire)"
      :tribu-count="tribusInAire(selectedAire)"
      @close="selectedAireId = null"
      @select-commune="openCommuneFromZone"
    />

    <ProvincePanel
      v-if="selectedProvince"
      :key="selectedProvince.id"
      :province="selectedProvince"
      :communes="communesOfProvince(selectedProvince)"
      :aires="airesOfProvince(selectedProvince)"
      :tribu-count="tribusInProvince(selectedProvince)"
      :fonctions="fonctions"
      @close="selectedProvinceId = null"
      @select-commune="openCommuneFromZone"
    />

    <PortraitZoom />
  </div>
</template>
