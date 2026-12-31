<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, toRaw } from 'vue'
import L from 'leaflet'
import { iconFor } from '../utils/icons'
import { animationsOn, frozenVersion, logoSrc } from '../utils/motion.js'
import MapClouds from './MapClouds.vue'

const props = defineProps({
  events: { type: Array, default: () => [] },       // événements de l'année sélectionnée
  categories: { type: Object, default: () => ({}) },
  selectedEvent: { type: Object, default: null },
  year: { type: Number, default: null },
  tribus: { type: Array, default: () => [] },       // tribus visibles pour l'année choisie (une case chacune)
  selectedTribuId: { type: String, default: null },
  communes: { type: Array, default: () => [] },     // communes à afficher
  selectedCommuneId: { type: String, default: null },
  focusTarget: { type: Object, default: null },     // { coords, zoom, key } : résultat de recherche à montrer
  aires: { type: Object, default: null },            // GeoJSON des aires coutumières à afficher (ou null)
  selectedAireId: { type: String, default: null },
  provinces: { type: Object, default: null },        // GeoJSON des provinces à afficher (ou null)
  land: { type: Object, default: null },             // GeoJSON de la terre ferme (pour garder les points hors de la mer)
  relief: { type: Boolean, default: false },         // ombrage du relief (Esri World Hillshade)
  villages: { type: Array, default: null },          // villes, villages et hameaux à afficher (ou null)
  mines: { type: Array, default: null },             // centres miniers et usines à afficher (ou null)
  groupe: { type: Object, default: null },           // groupe économique dont on montre les entreprises (ou null)
  selectedProvinceId: { type: String, default: null },
})
const emit = defineEmits(['select', 'select-tribu', 'select-commune', 'select-aire', 'select-province', 'select-lieu', 'zoomed'])

const el = ref(null)
// L'objet Leaflet ne doit pas être réactif : variables simples.
let map = null
// Boîte des nuages décoratifs (volet Leaflet dédié) : voir onMounted.
const cloudsBox = ref(null)
// Carte agrandie : les nuages s'effacent (on est « sous » les nuages), et reviennent en vue d'ensemble.
const zoomedIn = ref(false)
let layer = null
let tribusLayer = null
const tribuMarkers = new Map()
let communesLayer = null
const communeMarkers = new Map()
let resizeObserver = null
let prevIds = new Set()
let lastSignature = ''
let lastYear = null
const FADE_MS = 280

const NC_BOUNDS = L.latLngBounds([-22.9, 163.5], [-19.5, 168.3])
// Vue d'ensemble : l'archipel entier, sans passer sous la recherche posée en haut de la carte (sur mobile
// elle en couvre toute la largeur et cachait Bélep) ni sous la vague de la frise en bas.
function overviewPadding() {
  const box = el.value?.getBoundingClientRect()
  const search = el.value?.closest('main')?.querySelector('.search')?.getBoundingClientRect()
  // La recherche ne gêne que si elle couvre une bonne partie de la largeur (mobile) ; sur grand écran
  // elle reste dans un coin, où la mer suffit.
  const top = box && search && search.width > box.width * 0.6 ? Math.max(0, search.bottom - box.top) + 8 : 10
  return { paddingTopLeft: [10, top], paddingBottomRight: [10, 34] }
}
function overviewZoom() {
  const { paddingTopLeft: a, paddingBottomRight: b } = overviewPadding()
  return map.getBoundsZoom(NC_BOUNDS, false, L.point(a[0] + b[0], a[1] + b[1]))
}
const fitOverview = () => map.fitBounds(NC_BOUNDS, overviewPadding())

const offMap = computed(() => props.events.filter((e) => !e.coords))
const onMapCount = computed(() => props.events.length - offMap.value.length)
const wideScreen = window.innerWidth > 760

/*
 * Fond de carte : les tuiles Esri « Light Gray » sont recolorées à la volée.
 * Les terres (gris très clair) deviennent vertes ; la mer (gris bleuté plus sombre) ne change pas.
 */
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/'
const LAND = [139, 190, 112] // vert des terres
const SEA_L = 212 // luminosité max de la mer
const LAND_L = 236 // luminosité min des terres
const GreenLandLayer = L.GridLayer.extend({
  createTile(coords, done) {
    const tile = document.createElement('canvas')
    const size = this.getTileSize()
    tile.width = size.x
    tile.height = size.y
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const ctx = tile.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(img, 0, 0, size.x, size.y)
      try {
        const data = ctx.getImageData(0, 0, size.x, size.y)
        const px = data.data
        for (let i = 0; i < px.length; i += 4) {
          const l = (px[i] + px[i + 1] + px[i + 2]) / 3
          const t = Math.min(1, Math.max(0, (l - SEA_L) / (LAND_L - SEA_L)))
          if (!t) continue
          const k = (l / 239) * t // garde les nuances (limites, reliefs)
          px[i] = px[i] * (1 - t) + LAND[0] * k
          px[i + 1] = px[i + 1] * (1 - t) + LAND[1] * k
          px[i + 2] = px[i + 2] * (1 - t) + LAND[2] * k
        }
        ctx.putImageData(data, 0, 0)
      } catch {
        /* tuile sans CORS : on la laisse telle quelle */
      }
      done(null, tile)
    }
    img.onerror = (err) => done(err, tile)
    img.src = `${ESRI}World_Light_Gray_Base/MapServer/tile/${coords.z}/${coords.y}/${coords.x}`
    return tile
  },
})

// Leaflet ne donne l'option « alt » qu'aux icônes en image : les marqueurs en HTML (divIcon), rendus
// focalisables (role="button"), reçoivent ce texte comme nom accessible (RGAA 7.1, 11.9).
// Leaflet ne déclenche pas non plus le clic au clavier (seulement pour les popups) : Entrée et Espace
// ouvrent la fiche, comme sur un vrai bouton (RGAA 7.3).
function activateOnKey(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return
  e.preventDefault()
  e.stopPropagation() // la carte n'interprète pas la touche
  this.fire('click')
}
const named = (marker) =>
  marker.on('add', () => {
    const el = marker.getElement()
    if (!el) return
    el.setAttribute('aria-label', marker.options.alt)
    el.dataset.focusKey = `marker:${marker.options.alt}` // retrouvé après un nouveau dessin du marqueur
    if (!el.dataset.keyActivate) {
      el.dataset.keyActivate = '1'
      el.addEventListener('keydown', activateOnKey.bind(marker))
    }
  })

// Infobulles des points (RGAA 10.13) : elles restent ouvertes tant que la souris passe du point à
// l'infobulle (délai de grâce), peuvent être survolées, et Échap les ferme (voir onEscape).
const TOOLTIP_GRACE_MS = 300
function hoverable(marker) {
  marker.off('mouseout', marker.closeTooltip, marker)
  let timer = 0
  const keep = () => clearTimeout(timer)
  const leave = () => {
    clearTimeout(timer)
    timer = setTimeout(() => marker.closeTooltip(), TOOLTIP_GRACE_MS)
  }
  marker.on('mouseover', keep)
  marker.on('mouseout', leave)
  marker.on('remove', keep)
  marker.on('tooltipopen', (e) => {
    const tip = e.tooltip.getElement()
    if (!tip || tip.dataset.hoverable) return
    tip.dataset.hoverable = '1'
    tip.addEventListener('mouseenter', keep)
    tip.addEventListener('mouseleave', leave)
  })
  return marker
}

/* Icône de tribu : une case, petite image avec son ombre déjà dessinée (un filtre CSS sur
 * chacune des 347 cases ralentissait beaucoup la carte sur mobile). */
const CASE_IMG = import.meta.env.BASE_URL + 'images/case_kanak_tribu.png'
// Le nom de la tribu, sous la case, n'apparaît qu'à partir de TRIBU_NAMES_ZOOM (classe « tribu-names » sur la carte).
const tribuIconOf = (nom, animated) =>
  L.divIcon({
    className: 'tribu-icon',
    html: `<span class="tribu${animated ? ' tribu-new' : ''}"><img class="tribu-case" src="${CASE_IMG}" alt=""></span><span class="tribu-label">${esc(nom)}</span>`,
    iconSize: [21, 18],
    iconAnchor: [10.5, 14.5],
  })
const ANIMATE_UP_TO = 30 // au-delà (toutes les tribus d'un coup), les cases apparaissent sans animation
const TRIBU_NAMES_ZOOM = 11 // zoom à partir duquel le nom des tribus s'affiche

/*
 * Crédits de la carte : un petit bouton « i » qui affiche les mentions obligatoires
 * (conditions d'Esri, licence ODbL d'OpenStreetMap, source DITTT pour les tribus et les villages).
 */
const CREDITS =
  'Fond de carte © <a href="https://www.esri.com" target="_blank" rel="noopener">Esri<span class="visually-hidden"> (nouvel onglet)</span></a>, HERE, Garmin' +
  ' · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">contributeurs OpenStreetMap<span class="visually-hidden"> (nouvel onglet)</span></a>' +
  ' · Relief : Esri, USGS, NASA, CGIAR et contributeurs' +
  ' · Tribus, villages et hameaux : Gouvernement de la Nouvelle-Calédonie / D.I.T.T.T.' +
  ' · Tracés routiers : OSRM, © contributeurs OpenStreetMap' +
  ' · Mines : Gouvernement de la Nouvelle-Calédonie / DIMENC / SMC (Licence Ouverte) · Emplacements des entreprises : © contributeurs OpenStreetMap' +
  ' · <a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet<span class="visually-hidden"> (nouvel onglet)</span></a>' +
  ' · <a href="evenements/">Chronologie</a>' +
  ' · <a href="admin.html">Administration</a>' +
  ' · <a href="accessibilite/">Accessibilité : non conforme</a>'
function addCreditsControl() {
  const Credits = L.Control.extend({
    options: { position: 'bottomleft' },
    onAdd() {
      const box = L.DomUtil.create('div', 'map-credits')
      box.innerHTML =
        '<button type="button" class="map-credits-btn" aria-expanded="false" aria-label="Crédits de la carte" title="Crédits de la carte">i</button>' +
        `<div class="map-credits-text" hidden>${CREDITS}</div>`
      const btn = box.querySelector('button')
      const text = box.querySelector('div')
      const toggle = (open) => {
        text.hidden = !open
        btn.setAttribute('aria-expanded', String(open))
      }
      btn.addEventListener('click', () => toggle(text.hidden))
      map.on('click movestart', () => toggle(false)) // se referme dès qu'on touche la carte
      L.DomEvent.disableClickPropagation(box)
      L.DomEvent.disableScrollPropagation(box)
      return box
    },
  })
  new Credits().addTo(map)
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c])

onMounted(() => {
  // Le script peut s'exécuter avant la feuille de style (Safari) : Leaflet, voyant un conteneur sans position,
  // lui imposerait « position: relative », qui l'emporte ensuite sur la feuille de style et le laisse à 0 px
  // de haut. La position est donc posée d'avance ; la taille suit dès l'arrivée du style (ResizeObserver).
  el.value.style.position = 'absolute'
  map = L.map(el.value, {
    zoomSnap: 0.25,
    minZoom: 6,
    maxZoom: 16,
    maxBounds: NC_BOUNDS.pad(1.5),
    attributionControl: false, // remplacée par le bouton « i » des crédits (obligatoires : Esri, OSM, DITTT)
    zoomControl: false, // pas de boutons + et − : molette, pincement, double-clic ou touches + et − du clavier
  })
  addCreditsControl()

  // Fond de carte épuré (Esri « Light Gray Canvas », terres recolorées en vert) + principaux noms de lieux.
  new GreenLandLayer({
    maxZoom: 16,
  }).addTo(map)
  L.tileLayer(ESRI + 'World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16 }).addTo(map)

  // Relief : ombrage des montagnes, fondu (multiplication) sur le fond vert, sous les aires et tous les calques.
  map.createPane('relief').style.zIndex = 300
  map.getPane('relief').style.pointerEvents = 'none'
  syncRelief()

  // Mines et entreprises d'un groupe : sous les tribus, les communes et les événements ; pas de clic ni de
  // tabulation (aucune fiche à ouvrir), le panneau de la carte en donne la liste complète en texte.
  map.createPane('lieux').style.zIndex = 565
  syncLieux()
  map.on('zoomend', spreadLieux)

  // Les tribus sont sous les points d'événements (volet dédié, juste en dessous des marqueurs).
  map.createPane('tribus').style.zIndex = 580
  tribusLayer = L.layerGroup().addTo(map)
  syncTribus()

  // Aires coutumières : sous tous les marqueurs, au-dessus du fond de carte.
  map.createPane('aires').style.zIndex = 350
  // Contours des communes affichées : au-dessus des aires ; toute la surface d'une commune ouvre sa fiche
  // (au clavier, le point de la commune fait de même).
  map.createPane('communes-contours').style.zIndex = 355
  map.createPane('aires-labels').style.zIndex = 560
  map.getPane('aires-labels').style.pointerEvents = 'none'
  syncAires()
  syncProvinces()

  // Communes : étiquettes au-dessus des tribus, sous les points d'événements.
  map.createPane('communes').style.zIndex = 590
  communesLayer = L.layerGroup().addTo(map)
  syncCommunes()

  // Chemins d'événements : sous les tribus, les communes et les points d'événements.
  map.createPane('chemins').style.zIndex = 570
  map.getPane('chemins').style.pointerEvents = 'none'
  map.createPane('chemins-labels').style.zIndex = 575 // étiquettes des étapes au-dessus des traits
  map.getPane('chemins-labels').style.pointerEvents = 'none'

  // Nuages décoratifs : au-dessus du fond de carte et des aires, sous les étiquettes, les chemins et tous
  // les points. La boîte garde la taille et la place de l'écran quand on déplace la carte : les nuages
  // suivent le vent, pas la carte.
  const cloudsPane = map.createPane('nuages')
  cloudsPane.style.zIndex = 450
  cloudsPane.style.pointerEvents = 'none'
  const box = L.DomUtil.create('div', 'clouds-box', cloudsPane)
  const fitClouds = () => {
    const size = map.getSize()
    box.style.width = size.x + 'px'
    box.style.height = size.y + 'px'
    L.DomUtil.setPosition(box, map.containerPointToLayerPoint([0, 0]))
  }
  map.on('move zoomend viewreset resize', fitClouds)
  fitClouds()
  cloudsBox.value = box

  fitOverview()
  layer = L.layerGroup().addTo(map)
  render()
  syncChemins()
  // Zoom arrière : les groupes ouverts se referment.
  let zoomBefore = map.getZoom()
  map.on('zoomstart', () => (zoomBefore = map.getZoom()))
  const showTribuNames = () => map.getContainer().classList.toggle('tribu-names', map.getZoom() >= TRIBU_NAMES_ZOOM)
  showTribuNames()
  // Carte agrandie au-delà de la vue d'ensemble (le personnage de l'année s'efface alors).
  const emitZoomed = () => {
    zoomedIn.value = map.getZoom() > overviewZoom() + 0.25
    emit('zoomed', zoomedIn.value)
  }
  // Nuages : le fondu commence dès le début de l'animation de zoom (zoom visé connu).
  map.on('zoomanim', (e) => (zoomedIn.value = e.zoom > overviewZoom() + 0.25))
  map.on('zoomend', () => {
    emitZoomed()
    if (map.getZoom() < zoomBefore) openGroup = null
    showTribuNames()
    replacePins()
    rebuildChemins()
  })
  // Clic à côté des points : le groupe se referme (et la vue revient, s'il avait fallu zoomer).
  map.on('click', () => {
    if (openGroup && groupZoomed) resetView()
    setOpenGroup(null)
  })

  // Tant que l'utilisateur n'a pas manipulé la carte, on recadre l'archipel entier
  // à chaque redimensionnement (apparition de la frise, rotation d'écran…).
  let userMoved = false
  for (const evt of ['mousedown', 'touchstart', 'wheel', 'keydown']) {
    el.value.addEventListener(evt, () => (userMoved = true), { once: true, passive: true })
  }
  resizeObserver = new ResizeObserver(() => {
    map.invalidateSize()
    if (!userMoved) fitOverview()
  })
  resizeObserver.observe(el.value)
})

// Échap ferme les infobulles ouvertes au survol ou au focus (les étiquettes permanentes restent).
function onEscape(e) {
  if (e.key !== 'Escape' || !map) return
  map.eachLayer((l) => {
    const tip = l.getTooltip?.()
    if (tip && !tip.options.permanent && l.isTooltipOpen()) l.closeTooltip()
  })
}
document.addEventListener('keydown', onEscape)

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onEscape)
  cancelAnimationFrame(cheminFrame)
  resizeObserver?.disconnect()
  map?.remove()
})

/* ---------- Placement des points sur la terre ferme ---------- */
// Logos plantés dans le sol (drapeau, poing levé) : position de leur pied dans l'image, en fraction de sa taille.
const FEET = { drapeau_: [0.2, 0.93], foulard_rouge: [0.44, 1], usine_nickel: [0.5, 1], rouleur: [0.45, 0.94] }
const footOf = (e) => Object.entries(FEET).find(([name]) => e.logo?.includes(name))?.[1]
const categoryName = (e) => props.categories[e.category]?.label || ''
const pinSize = (e) => {
  if (e.logo?.includes('usine_nickel')) return 56 // la fumée occupe le haut de l'image
  if (e.logo?.includes('rouleur')) return 48 // la benne levée occupe le haut de l'image
  if (e.logo?.includes('billet')) return 48
  if (e.logo?.includes('urne')) return 44 // la croix du boycott doit laisser voir l'urne
  if (e.auSud && map.getSize().x <= 760) return 32 // mobile : peu de terre au sud
  if (footOf(e)) return 42
  return e.logo ? 34 : 28
}

// Point dans un polygone GeoJSON (anneaux [lon, lat]), par la méthode du rayon.
// Anneau préparé : coordonnées en tableaux typés et côtés rangés par bandes horizontales,
// pour ne tester que les quelques côtés à la hauteur du point (le contour de la Grande Terre en compte des milliers).
function prepareRing(ring) {
  const n = ring.length
  const xs = new Float64Array(n)
  const ys = new Float64Array(n)
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (let i = 0; i < n; i++) {
    xs[i] = ring[i][0]
    ys[i] = ring[i][1]
    minX = Math.min(minX, xs[i]); maxX = Math.max(maxX, xs[i])
    minY = Math.min(minY, ys[i]); maxY = Math.max(maxY, ys[i])
  }
  const count = Math.max(1, Math.min(1024, Math.ceil(n / 4)))
  const step = (maxY - minY) / count || 1
  const band = (y) => Math.min(count - 1, Math.max(0, Math.floor((y - minY) / step)))
  const bands = Array.from({ length: count }, () => [])
  for (let i = 0, j = n - 1; i < n; j = i++) {
    for (let b = band(Math.min(ys[i], ys[j])), last = band(Math.max(ys[i], ys[j])); b <= last; b++) bands[b].push(i)
  }
  return { xs, ys, n, minX, minY, maxX, maxY, bands, band }
}
function inRing(lon, lat, r) {
  if (lon < r.minX || lon > r.maxX || lat < r.minY || lat > r.maxY) return false
  const { xs, ys, n } = r
  let inside = false
  for (const i of r.bands[r.band(lat)]) {
    const j = i === 0 ? n - 1 : i - 1
    if (ys[i] > lat !== ys[j] > lat && lon < ((xs[j] - xs[i]) * (lat - ys[i])) / (ys[j] - ys[i]) + xs[i]) inside = !inside
  }
  return inside
}
function inPolygon(lon, lat, rings) {
  if (!inRing(lon, lat, rings[0])) return false
  for (let k = 1; k < rings.length; k++) if (inRing(lon, lat, rings[k])) return false
  return true
}
// Terre ferme = intérieur des provinces (contours qui suivent le littoral).
// Index calculé une seule fois : chaque polygone avec son rectangle englobant, pour n'examiner
// en détail que les quelques polygones autour du point (plus de 2 000 îles et îlots au total).
let landIndex = null
// Polygone (liste d'anneaux) et son rectangle englobant
function withBounds(rings) {
  const prepared = rings.map(prepareRing)
  const { minX, minY, maxX, maxY } = prepared[0]
  return { minX, minY, maxX, maxY, rings: prepared }
}
const polygonsOf = (g) => (g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates])
function buildLandIndex(geojson) {
  // Données brutes : lire les coordonnées à travers la réactivité de Vue serait bien plus lent.
  const features = toRaw(geojson)?.features || []
  return features.flatMap((f) => polygonsOf(f.geometry).map(withBounds))
}
const landCache = new Map() // résultats déjà calculés (point arrondi à ~10 m)
// Île (polygone) sous un point, ou null en mer.
function landAt(latlng) {
  if (!props.land) return true // contours pas encore chargés : on ne bloque rien
  landIndex ??= buildLandIndex(props.land)
  const key = `${latlng.lat.toFixed(4)},${latlng.lng.toFixed(4)}`
  if (landCache.has(key)) return landCache.get(key)
  const { lat, lng } = latlng
  const result =
    landIndex.find(
      (p) => lng >= p.minX && lng <= p.maxX && lat >= p.minY && lat <= p.maxY && inPolygon(lng, lat, p.rings),
    ) || null
  if (landCache.size > 20000) landCache.clear()
  landCache.set(key, result)
  return result
}

// Positions d'essai autour d'un lieu, de la plus proche à la plus éloignée (en pixels).
const SPOTS = [[0, 0]]
for (let r = 5; r <= 150; r += 5) {
  const steps = Math.max(8, Math.round(r / 2.5))
  for (let k = 0; k < steps; k++) {
    const a = -Math.PI / 2 + (2 * Math.PI * k) / steps
    SPOTS.push([r * Math.cos(a), r * Math.sin(a)])
  }
}
const ORDER_GAP = 15 // écart vertical (px) entre deux lieux à partir duquel leur ordre nord-sud est gardé
const PIN_GAP = 3 // espace minimal entre deux points
const SOUTH_REACH = 65 // éloignement maximal d'un point « auSud » (sinon il change d'île)
const FOOT_MARGIN = 7 // largeur de terre exigée autour du pied d'un logo planté

// Décalage de chaque point (en pixels) : au plus près de son lieu, sans recouvrir un autre point
// de la carte et, autant que possible, sur la terre ferme.
// Les événements « auSud » sont posés après les autres, plus bas qu'eux s'il reste de la terre.
// Les points d'un groupe ouvert viennent à la fin : les autres ne changent pas de place.
function rank(e) {
  if (e.unfolded) return 2
  return e.auSud ? 1 : 0
}
function layoutPins(list) {
  const placed = [] // centres et tailles des points déjà posés
  const spots = new Map()
  let southOf = -Infinity // bas des points ordinaires
  // Du nord au sud : un point du nord ne se fait pas repousser plus bas par un point du sud.
  for (const e of [...list].sort((a, b) => rank(a) - rank(b) || b.coords[0] - a.coords[0])) {
    const base = map.latLngToContainerPoint(e.coords)
    const size = pinSize(e)
    const [fx, fy] = footOf(e) || [0.5, 0.5]
    const center = ([dx, dy]) => ({ x: base.x + dx + size * (0.5 - fx), y: base.y + dy + size * (0.5 - fy), size })
    const isFree = (spot, tightness = 1, south = e.auSud) => {
      const c = center(spot)
      if (south && c.y < southOf) return false
      return placed.every((q) => {
        const min = ((c.size + q.size) / 2 + PIN_GAP) * tightness
        return Math.abs(c.x - q.x) >= min || Math.abs(c.y - q.y) >= min
      })
    }
    // Un lieu nettement plus au nord qu'un autre garde son point au-dessus du sien (et inversement).
    const inOrder = (spot) => {
      const c = center(spot)
      return placed.every((q) => Math.abs(base.y - q.baseY) < ORDER_GAP || base.y < q.baseY === c.y < q.y)
    }
    const m = footOf(e) ? FOOT_MARGIN : 0
    // Le point reste sur l'île de son lieu (sinon, sur un petit écran, il peut sauter sur une autre île).
    const landOf = ([dx, dy]) => landAt(map.containerPointToLatLng(base.add([dx, dy])))
    const home = landOf([0, 0]) || SPOTS.slice(0, 200).map(landOf).find(Boolean)
    const isHome = (spot) => (home ? landOf(spot) === home : !!landOf(spot))
    const footOnLand = (spot) => isHome(spot)
    const around = m ? [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]] : [[0, 0]]
    const onLand = ([dx, dy]) => around.every(([mx, my]) => isHome([dx + mx, dy + my]))
    const near = e.auSud ? SPOTS.filter(([dx, dy]) => Math.hypot(dx, dy) <= SOUTH_REACH) : SPOTS
    const spot =
      near.find((o) => isFree(o) && onLand(o) && inOrder(o)) ||
      near.find((o) => isFree(o) && onLand(o)) ||
      // Pas assez de terre au sud : plutôt poser un point « auSud » à côté des autres que dans l'eau.
      (e.auSud &&
        (near.find((o) => isFree(o, 1, false) && onLand(o)) ||
          near.find((o) => isFree(o, 0.8, false) && onLand(o)) ||
          near.find((o) => isFree(o, 0.7, false) && footOnLand(o)))) ||
      near.find((o) => isFree(o) && footOnLand(o)) ||
      near.find((o) => isFree(o)) ||
      SPOTS.find((o) => isFree(o)) ||
      SPOTS[0]
    const c = center(spot)
    placed.push({ ...c, baseY: base.y })
    if (!e.auSud) southOf = Math.max(southOf, c.y + c.size / 2)
    spots.set(e, spot)
  }
  return list.map((e) => spots.get(e))
}

/* ---------- Groupes : événements de même catégorie au même endroit ---------- */
const GROUP_ZOOM = 10 // à partir de ce zoom, les groupes sont ouverts (et zoom d'un groupe ouvert sur petit écran)
let openGroup = null // groupe dont les points sont affichés (un seul à la fois)
const groupKey = (e) => `groupe:${e.category}@${e.coords}`

// Un événement qui a son propre logo reste toujours visible.
function groupEvents(list) {
  if (map.getZoom() >= GROUP_ZOOM) return list
  const groups = new Map()
  for (const e of list) {
    const key = e.logo ? e.id : groupKey(e)
    groups.set(key, [...(groups.get(key) || []), e])
  }
  return [...groups].flatMap(([key, events]) => {
    if (events.length === 1) return events
    if (key === openGroup) return events.map((e, i) => (i ? { ...e, unfolded: true } : e))
    const { category, coords, place } = events[0]
    return [{ id: key, events, category, coords, place, title: `${events.length} événements` }]
  })
}
let groupZoomed = false // la carte a zoomé pour ouvrir le groupe
function setOpenGroup(key, coords) {
  if (key === openGroup) return
  // Petit écran : on zoome sur le lieu, puis les points s'affichent autour de lui.
  if (key && coords && map.getSize().x <= 760 && map.getZoom() < GROUP_ZOOM) {
    groupZoomed = true
    map.flyTo(coords, GROUP_ZOOM, { duration: 0.6 })
    map.once('moveend', () => setOpenGroup(key))
    return
  }
  openGroup = key
  render()
}

function render() {
  if (!map) return
  const selId = props.selectedEvent?.id
  if (props.year !== lastYear) openGroup = null
  // Fiche ouverte depuis la frise ou la recherche : son point est montré.
  if (props.selectedEvent?.coords) openGroup = props.selectedEvent.logo ? null : groupKey(props.selectedEvent)
  const items = groupEvents(props.events.filter((e) => e.coords)).map((e) => ({ e }))
  // Le réglage « Animations » et les copies figées des logos font partie de la signature : on redessine.
  const signature = items.map((i) => i.e.id).join('|') + '#' + selId + '#' + animationsOn.value + frozenVersion.value
  if (signature === lastSignature) return
  lastSignature = signature

  // Changement d'année : les anciens points s'effacent en fondu pendant que les nouveaux apparaissent.
  const yearChanged = props.year !== lastYear
  lastYear = props.year
  if (yearChanged && layer.getLayers().length) {
    const old = layer
    old.eachLayer((m) => {
      m.closeTooltip()
      m.getElement()?.classList.add('pin-leaving')
    })
    setTimeout(() => map?.removeLayer(old), FADE_MS)
    layer = L.layerGroup().addTo(map)
    prevIds = new Set()
  } else {
    layer.clearLayers()
  }

  // Les points trop proches sont écartés les uns des autres, en restant sur la terre ferme.
  const offsets = layoutPins(items.map((it) => it.e))
  const nextIds = new Set()
  items.forEach((it, i) => {
    const [dx, dy] = offsets[i]
    const selected = it.e.id === selId
    const fresh = !prevIds.has(it.e.id)
    const foot = footOf(it.e)
    const cls = [
      'pin',
      it.e.logo && 'pin-logo',
      /urne|billet/.test(it.e.logo) && 'pin-grand',
      foot && 'pin-flag',
      selected && 'selected',
      fresh && (yearChanged ? 'entering' : 'fresh'),
    ]
      .filter(Boolean)
      .join(' ')
    const color = props.categories[it.e.category]?.color || '#555'
    const size = pinSize(it.e)
    // Point d'ancrage : centre du rond, ou pied d'un logo planté dans le sol
    const [fx, fy] = foot || [0.5, 0.5]
    const [ax, ay] = [size * fx, size * fy]

    // Logo de l'événement (selon sa catégorie) dans un rond de la couleur de la catégorie
    const logo = it.e.logo ? '<img src="' + esc(logoSrc(it.e.logo)) + '" alt="">' : iconFor(it.e.category)
    const count = it.e.events ? '<b class="pin-count">' + it.e.events.length + '</b>' : ''
    const icon = L.divIcon({
      className: 'pin-icon',
      html: `<span class="${cls}" style="--c:${color};--size:${size}px;--foot:${fx * 100}% ${fy * 100}%">${logo}${count}</span>`,
      iconSize: [size, size],
      iconAnchor: [ax - dx, ay - dy],
    })
    const marker = L.marker(it.e.coords, {
      icon,
      keyboard: true,
      alt: it.e.events ? `${it.e.title}, ${categoryName(it.e)} : afficher` : it.e.title,
      zIndexOffset: selected ? 1000 : 0,
    })
    marker.bindTooltip(
      `<strong>${esc(it.e.title)}</strong><br><span>${esc(it.e.events ? categoryName(it.e) : it.e.dateText)} · ${esc(it.e.place)}</span>`,
      { direction: 'top', offset: [dx, dy - (foot ? size * 0.85 : 14)], className: 'pin-tooltip' },
    )
    marker.on('click', () => (it.e.events ? setOpenGroup(it.e.id, it.e.coords) : emit('select', it.e.id)))
    named(hoverable(marker)).addTo(layer)
    nextIds.add(it.e.id)
  })
  prevIds = nextIds
}

watch(() => [props.events, props.selectedEvent, props.categories, props.year], render)
// Animations arrêtées / relancées (RGAA 13.8) : les logos animés sont remplacés par leur copie figée.
watch([animationsOn, frozenVersion], render)

/* ---------- Relief ---------- */
let reliefLayer = null
function syncRelief() {
  if (!map) return
  if (!props.relief) return reliefLayer?.remove()
  reliefLayer ??= L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}', {
    pane: 'relief',
    maxZoom: 16,
  })
  reliefLayer.addTo(map)
}
watch(() => props.relief, syncRelief)

/* ---------- Villages, mines et entreprises des groupes ---------- */
// Chaque point est un bouton (clavier, nom accessible) qui ouvre sa fiche (événement « select-lieu »).
const MINE_LOGO = import.meta.env.BASE_URL + 'images/logo_mine.jpg'
const USINE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 21V9l6 4V9l6 4V3h4v18zm4-3h2v-2H6zm5 0h2v-2h-2zm5 0h2v-2h-2z"/></svg>'
let lieuxLayer = null
let lieuxMarkers = [] // [{ marker, w, h }] : points du calque, pour les écarter les uns des autres
let lieuxFramed = false // la vue a été recadrée sur les points (mobile) : elle revient ensuite à l'ensemble
// Mobile : la vue se cale sur les points du calque, sous la barre de recherche.
function frameLieux(points) {
  if (!map || window.innerWidth > 760 || !points.length) return
  map.flyToBounds(L.latLngBounds(points), { ...overviewPadding(), maxZoom: 11, duration: 0.6 })
  lieuxFramed = true
}
// Enseigne connue (logo vérifié dans la base) : son logo, cadré de la couleur du groupe ; sinon la pastille du groupe.
function brandIcon(e, couleur) {
  const logo = e.images?.find((i) => i.marker) || e.images?.find((i) => i.logo)
  if (!logo) return L.divIcon({ className: '', html: `<span class="lieu-dot" style="--c:${couleur}"></span>`, iconSize: [18, 18], iconAnchor: [9, 9] })
  return L.divIcon({
    className: '',
    html: `<span class="lieu-logo" style="--c:${couleur}"><img src="${esc(/^https?:/.test(logo.src) ? logo.src : import.meta.env.BASE_URL + logo.src)}" alt=""></span>`,
    iconSize: [54, 32],
    iconAnchor: [27, 16],
  })
}
function syncLieux() {
  if (!map) return
  lieuxLayer?.remove()
  lieuxLayer = null
  const items = []
  for (const v of props.villages || []) {
    const kind = v.chefLieu ? 'Chef-lieu' : v.type === 'village' ? 'Village' : 'Hameau'
    const size = v.chefLieu ? 16 : v.type === 'village' ? 14 : 12
    items.push({
      coords: v.coords,
      alt: `${kind} ${v.nom} (${v.commune})`,
      icon: L.divIcon({ className: '', html: `<span class="village-pin ${v.chefLieu ? 'chef-lieu' : v.type}"></span>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] }),
      tip: `<strong>${esc(v.nom)}</strong><br><span>${kind} · ${esc(v.commune)}</span>`,
      lieu: { kind: 'village', key: v.id, village: toRaw(v) },
    })
  }
  for (const m of props.mines || []) {
    const usine = m.type === 'usine'
    const kind = usine ? 'usine' : m.statut === 'fermeture' ? 'fermeture' : 'exploitation'
    const titre = usine ? `Usine de ${m.nom}` : `Mine ${m.nom}`
    const detail = usine
      ? `Usine métallurgique · ${esc(m.sigle)} · ${esc(m.statut)}`
      : `${esc(m.titulaire || m.sigle)} · ${m.statut === 'fermeture' ? 'en fermeture' : 'exploitation autorisée'}`
    items.push({
      coords: m.coords,
      alt: titre,
      icon: L.divIcon({
        className: '',
        html: usine ? `<span class="mine-pin usine">${USINE_SVG}</span>` : `<span class="mine-pin ${kind}"><img src="${MINE_LOGO}" alt=""></span>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      }),
      tip: `<strong>${esc(titre)}</strong><br><span>${detail}</span>`,
      lieu: { kind: usine ? 'usine' : 'mine', key: m.id, mine: m },
    })
  }
  const g = props.groupe
  for (const [ei, e] of (g?.entreprises || []).entries()) {
    for (const [li, l] of (e.lieux || []).entries()) {
      const titre = l.nom && l.nom !== e.nom ? `${e.nom}, ${l.nom}` : e.nom
      items.push({
        coords: l.coords,
        alt: `${titre} (${l.commune})`,
        icon: brandIcon(e, g.couleur),
        tip: `<strong>${esc(e.nom)}</strong><br><span>${esc(l.nom)} · ${esc(l.commune)}</span>`,
        lieu: { kind: 'commerce', key: `${g.id}-${ei}-${li}`, groupeId: g.id, entreprise: toRaw(e), lieu: toRaw(l) },
      })
    }
  }
  // Noms accessibles uniques (deux magasins d'une même enseigne dans une commune) : adresse, sinon numéro.
  const counts = new Map()
  for (const it of items) counts.set(it.alt, (counts.get(it.alt) || 0) + 1)
  const seen = new Map()
  for (const it of items) {
    if (counts.get(it.alt) < 2) continue
    const l = it.lieu.lieu
    if (l?.adresse) {
      it.alt = it.alt.replace(/ \((.+)\)$/, `, ${l.adresse} ($1)`)
      continue
    }
    const n = (seen.get(it.alt) || 0) + 1
    seen.set(it.alt, n)
    it.alt = `${it.alt} n° ${n}`
  }
  if (!items.length) {
    if (lieuxFramed) map.flyToBounds(NC_BOUNDS, { ...overviewPadding(), duration: 0.6 })
    lieuxFramed = false
    return
  }
  frameLieux(items.map((it) => it.coords))
  lieuxLayer = L.layerGroup().addTo(map)
  lieuxMarkers = []
  for (const it of items) {
    const marker = L.marker(it.coords, { pane: 'lieux', icon: it.icon, keyboard: true, alt: it.alt })
    marker.bindTooltip(it.tip, { direction: 'top', offset: [0, -12], className: 'pin-tooltip' })
    marker.on('click', () => emit('select-lieu', it.lieu))
    named(hoverable(marker)).addTo(lieuxLayer)
    const [w, h] = it.icon.options.iconSize
    lieuxMarkers.push({ marker, w, h })
  }
  spreadLieux()
}
// Zoomé sur une ville : les points (logos surtout) qui se recouvriraient sont écartés au plus près de leur
// lieu, du nord au sud, sur la spirale des positions d'essai. En vue d'ensemble, ils restent sur leur lieu
// (les écarter les éloignerait trop de leur ville). Le décalage est visuel : le point reste ancré à son lieu.
const SPREAD_ZOOM = 12
const LIEU_GAP = 3
function spreadLieux() {
  if (!map || !lieuxMarkers.length) return
  const spread = map.getZoom() >= SPREAD_ZOOM
  const placed = []
  const sorted = [...lieuxMarkers].sort((a, b) => b.marker.getLatLng().lat - a.marker.getLatLng().lat)
  for (const { marker, w, h } of sorted) {
    const box = marker.getElement()?.firstElementChild
    if (!box) continue
    let spot = [0, 0]
    if (spread) {
      const p = map.latLngToContainerPoint(marker.getLatLng())
      const free = ([dx, dy]) =>
        placed.every((q) => Math.abs(p.x + dx - q.x) >= (w + q.w) / 2 + LIEU_GAP || Math.abs(p.y + dy - q.y) >= (h + q.h) / 2 + LIEU_GAP)
      spot = SPOTS.find(free) || [0, 0]
      placed.push({ x: p.x + spot[0], y: p.y + spot[1], w, h })
    }
    box.style.transform = spot[0] || spot[1] ? `translate(${Math.round(spot[0])}px, ${Math.round(spot[1])}px)` : ''
    const tip = marker.getTooltip()
    if (tip) tip.options.offset = L.point(Math.round(spot[0]), Math.round(spot[1]) - 12) // infobulle au-dessus du point déplacé
  }
}
watch(() => [props.villages, props.mines, props.groupe], syncLieux)

/* ---------- Chemins ---------- */
// Événement à plusieurs étapes (ex. le chemin du pardon de juillet 2004) : étapes numérotées, reliées
// par un trait en pointillé de la couleur de sa catégorie, qui suit le tracé enregistré entre deux étapes
// (route maritime, routes) ou va en ligne droite. La fiche de l'événement les cite aussi en texte.
// À chaque niveau de zoom, le tracé est simplifié à quelques pixels près puis arrondi : courbe douce vue de
// loin, qui suit fidèlement les routes quand on zoome.
// Le trait se dessine depuis la première étape jusqu'à la dernière, une seule fois et en moins de 5 secondes
// (pas de bouton d'arrêt nécessaire, RGAA 13.8) ; tracé d'emblée si l'on a demandé moins d'animations.
const CHEMIN_MS = 4200
let cheminsLayer = null
let cheminsSignature = ''
let cheminFrame = 0
let cheminDraws = []
const CHEMIN_TOLERANCE_PX = 4 // écart toléré au tracé réel, en pixels d'écran
const CHEMIN_ROUNDING = 3 // passes d'arrondi des angles

// Douglas-Peucker : garde les points qui s'écartent de plus de tol (degrés) de la ligne simplifiée.
function simplifyLine(pts, tol) {
  if (pts.length < 3) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const stack = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [ax, ay] = pts[a]
    const dx = pts[b][0] - ax
    const dy = pts[b][1] - ay
    const len = Math.hypot(dx, dy) || 1e-12
    let best = -1
    let dmax = 0
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / len
      if (d > dmax) [dmax, best] = [d, i]
    }
    if (dmax > tol) {
      keep[best] = 1
      stack.push([a, best], [best, b])
    }
  }
  return pts.filter((_, i) => keep[i])
}
// Chaikin : chaque angle est remplacé par deux points au quart et aux trois quarts ; extrémités conservées.
function roundLine(pts, passes) {
  for (let n = 0; n < passes && pts.length > 2; n++) {
    const out = [pts[0]]
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]]
      if (i > 0) out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]])
      if (i < pts.length - 2) out.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]])
    }
    out.push(pts[pts.length - 1])
    pts = out
  }
  return pts
}
// Tracé d'un chemin pour un zoom donné : points et indice de chaque étape dans ces points.
function cheminShape(e, zoom) {
  const tol = (CHEMIN_TOLERANCE_PX * 360) / (256 * 2 ** zoom)
  const points = []
  const stepAt = []
  e.chemin.forEach((s, i) => {
    stepAt.push(points.length)
    const next = e.chemin[i + 1]
    if (!next) return points.push(L.latLng(s.coords))
    const leg = roundLine(simplifyLine([s.coords, ...(s.trace || []), next.coords], tol), CHEMIN_ROUNDING)
    for (const p of leg.slice(0, -1)) points.push(L.latLng(p))
  })
  return { points, stepAt }
}
function rebuildChemins() {
  cheminDraws.forEach((draw) => draw.rebuild())
}
function syncChemins() {
  if (!map) return
  const list = props.events.filter((e) => e.chemin?.length > 1)
  const signature = list.map((e) => e.id).join('|')
  if (signature === cheminsSignature) return
  cheminsSignature = signature
  cancelAnimationFrame(cheminFrame)
  cheminsLayer?.remove()
  cheminsLayer = null
  cheminDraws = []
  if (!list.length) return
  cheminsLayer = L.layerGroup().addTo(map)
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !animationsOn.value
  const draws = list.map((e) => drawChemin(e, cheminsLayer))
  cheminDraws = draws
  if (reduced) return draws.forEach((draw) => draw(1))
  const start = performance.now()
  const frame = (now) => {
    const t = Math.min(1, (now - start) / CHEMIN_MS)
    const eased = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2 // départ et arrivée en douceur
    draws.forEach((draw) => draw(eased))
    if (t < 1) cheminFrame = requestAnimationFrame(frame)
  }
  draws.forEach((draw) => draw(0))
  cheminFrame = requestAnimationFrame(frame)
}
// Prépare le tracé d'un chemin ; la fonction rendue le dessine jusqu'à la fraction p (0 à 1) de sa longueur.
function drawChemin(e, group) {
  const color = props.categories[e.category]?.color || '#555'
  // Tracé complet (étapes et tracés entre elles), refait à chaque changement de zoom.
  let points, stepAt, at, total
  let progress = 0
  function build() {
    ;({ points, stepAt } = cheminShape(e, map.getZoom()))
    // Longueur cumulée à chaque point (degrés : suffisant à cette échelle)
    at = [0]
    for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i].lat - points[i - 1].lat, points[i].lng - points[i - 1].lng))
    total = at[at.length - 1]
  }
  build()
  const style = { pane: 'chemins', interactive: false, lineCap: 'round', lineJoin: 'round' }
  const under = L.polyline([], { ...style, color: '#fff', weight: 7, opacity: 0.85 }).addTo(group)
  const line = L.polyline([], { ...style, color, weight: 4, dashArray: '10 9' }).addTo(group)
  const head = L.circleMarker(points[0], { pane: 'chemins', interactive: false, radius: 7, color, weight: 3, fillColor: '#fff', fillOpacity: 1 })
  const stops = e.chemin.map((s, i) => {
    // Étiquette du côté opposé à l'étape voisine (précédente, ou suivante pour la première) : deux étapes
    // proches ne se recouvrent pas.
    const east = s.coords[1] > e.chemin[i ? i - 1 : 1].coords[1]
    return L.circleMarker(s.coords, { pane: 'chemins', interactive: false, radius: 6, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 })
      .bindTooltip(`${i + 1}. ${esc(s.nom)}`, { permanent: true, direction: east ? 'right' : 'left', offset: [east ? 6 : -6, 0], className: 'chemin-label', pane: 'chemins-labels' })
  })
  const draw = (p) => {
    progress = p
    const d = p * total
    const shown = [points[0]]
    let i = 1
    for (; i < points.length && at[i] <= d; i++) shown.push(points[i])
    if (i < points.length) {
      const k = (d - at[i - 1]) / (at[i] - at[i - 1] || 1)
      const a = points[i - 1]
      const b = points[i]
      shown.push(L.latLng(a.lat + (b.lat - a.lat) * k, a.lng + (b.lng - a.lng) * k))
    }
    under.setLatLngs(shown)
    line.setLatLngs(shown)
    stops.forEach((stop, j) => stepAt[j] < i && !group.hasLayer(stop) && stop.addTo(group))
    if (p < 1) {
      head.setLatLng(shown[shown.length - 1])
      if (!group.hasLayer(head)) head.addTo(group)
    } else head.remove()
  }
  draw.rebuild = () => {
    build()
    draw(progress)
  }
  return draw
}
watch(() => [props.events, props.categories], syncChemins)
// Le décalage en pixels change de sens géographique avec le zoom : on replace les points.
function replacePins() {
  lastSignature = ''
  render()
}
watch(
  () => props.land,
  () => {
    landIndex = null // nouveaux contours : index et cache à refaire
    landCache.clear()
    replacePins()
  },
)
/* ---------- Zones colorées : aires coutumières et provinces ---------- */
// Point où écrire le nom d'une zone : centre de sa plus grande partie (et non du rectangle
// englobant toutes ses îles, qui tombe souvent en mer).
function labelPoint(lyr) {
  const parts = lyr.feature.geometry.type === 'MultiPolygon' ? lyr.getLatLngs() : [lyr.getLatLngs()]
  let best = null
  let bestArea = -1
  for (const part of parts) {
    const bounds = L.latLngBounds(part[0] || part)
    const area = (bounds.getNorth() - bounds.getSouth()) * (bounds.getEast() - bounds.getWest())
    if (area > bestArea) [best, bestArea] = [bounds, area]
  }
  return best ? best.getCenter() : lyr.getBounds().getCenter()
}

// Dessine un découpage (GeoJSON) : polygones colorés, nom au centre, clic → fiche.
// opacity : remplissage des zones (plus fort pour les provinces, pour que leurs couleurs ressortent sur les terres vertes).
function zoneLayer(geojson, selectedId, eventName, opacity = 0.25) {
  const group = L.layerGroup()
  const shapes = L.geoJSON(geojson, {
    pane: 'aires',
    style: (f) => ({
      color: f.properties.couleur,
      weight: f.properties.id === selectedId ? 3 : 1.5,
      fillColor: f.properties.couleur,
      fillOpacity: f.properties.id === selectedId ? opacity + 0.2 : opacity,
    }),
    onEachFeature: (f, lyr) => {
      lyr.on('click', () => emit(eventName, f.properties.id))
      lyr.on('mouseover', () => lyr.setStyle({ fillOpacity: opacity + 0.15 }))
      lyr.on('mouseout', () => shapes.resetStyle(lyr))
      // Nom de la zone : un vrai bouton (clavier, lecteur d'écran), qui ouvre la même fiche que le clic
      // sur le polygone (RGAA 7.3). data-focus-key : le focus y revient à la fermeture de la fiche,
      // même si la couche a été redessinée entre-temps.
      const kind = eventName === 'select-aire' ? 'Aire coutumière' : 'Province'
      const btn = L.DomUtil.create('button', 'aire-label-btn')
      btn.type = 'button'
      btn.textContent = f.properties.nom
      btn.setAttribute('aria-label', `${kind} ${f.properties.nom} : ouvrir la fiche`)
      btn.dataset.focusKey = `${eventName}:${f.properties.id}`
      L.DomEvent.disableClickPropagation(btn)
      L.DomEvent.on(btn, 'click', () => emit(eventName, f.properties.id))
      L.tooltip({ permanent: true, direction: 'center', className: 'aire-label', pane: 'aires-labels' })
        .setLatLng(labelPoint(lyr))
        .setContent(btn)
        .addTo(group)
    },
  })
  shapes.addTo(group)
  return group.addTo(map)
}

let airesLayer = null
function syncAires() {
  if (!map) return
  if (airesLayer) map.removeLayer(airesLayer)
  airesLayer = props.aires ? zoneLayer(props.aires, props.selectedAireId, 'select-aire') : null
}
watch(() => [props.aires, props.selectedAireId], syncAires)

let provincesLayer = null
function syncProvinces() {
  if (!map) return
  if (provincesLayer) map.removeLayer(provincesLayer)
  provincesLayer = props.provinces ? zoneLayer(props.provinces, props.selectedProvinceId, 'select-province', 0.45) : null
}
watch(() => [props.provinces, props.selectedProvinceId], syncProvinces)

/* ---------- Tribus ---------- */
// Ajoute / retire les cases selon l'année : les nouvelles tribus apparaissent avec une petite animation.
function syncTribus() {
  if (!map) return
  const wanted = new Map(props.tribus.filter((t) => Array.isArray(t.coords)).map((t) => [t.id, t]))
  for (const [id, m] of tribuMarkers) {
    if (!wanted.has(id)) {
      tribusLayer.removeLayer(m)
      tribuMarkers.delete(id)
    }
  }
  const added = [...wanted.keys()].filter((id) => !tribuMarkers.has(id)).length
  const animated = added <= ANIMATE_UP_TO
  for (const [id, t] of wanted) {
    if (tribuMarkers.has(id)) continue
    const marker = L.marker(t.coords, { pane: 'tribus', icon: tribuIconOf(t.nom, animated), keyboard: true, alt: `Tribu de ${t.nom}` })
    marker.bindTooltip(`<strong>Tribu de ${esc(t.nom)}</strong><br><span>${esc(t.commune)}${t.aire ? ' · aire ' + esc(t.aire) : ''}</span>`, {
      direction: 'top',
      offset: [0, -11],
      className: 'pin-tooltip',
    })
    marker.on('click', () => emit('select-tribu', id))
    named(hoverable(marker)).addTo(tribusLayer)
    tribuMarkers.set(id, marker)
  }
  highlightTribu()
}
function highlightTribu() {
  for (const [id, m] of tribuMarkers) m.getElement()?.classList.toggle('active', id === props.selectedTribuId)
}
watch(() => props.tribus, syncTribus)
watch(() => props.selectedTribuId, highlightTribu)

/* ---------- Communes ---------- */
// Limites des communes affichées (Géorep) : simple trait, plus épais pour la commune ouverte.
let contoursLayer = null
function syncContours() {
  if (contoursLayer) map.removeLayer(contoursLayer)
  const features = props.communes.filter((c) => c.contour).map((c) => ({ type: 'Feature', properties: { id: c.id, nom: c.nom }, geometry: c.contour }))
  contoursLayer = features.length
    ? L.geoJSON(features, {
        pane: 'communes-contours',
        bubblingMouseEvents: false,
        // Surface remplie (transparente) pour être cliquable partout ; teintée au survol et pour la commune ouverte.
        style: (f) => {
          const on = f.properties.id === props.selectedCommuneId
          return { color: '#3b2a1a', weight: on ? 2.6 : 1.1, opacity: on ? 0.95 : 0.7, dashArray: on ? null : '4 3', fill: true, fillColor: '#3b2a1a', fillOpacity: on ? 0.08 : 0 }
        },
        onEachFeature: (f, layer) => {
          layer.bindTooltip(esc(f.properties.nom), { sticky: true, direction: 'top', offset: [0, -8], className: 'pin-tooltip' })
          layer.on('click', () => emit('select-commune', f.properties.id))
          layer.on('mouseover', () => f.properties.id !== props.selectedCommuneId && layer.setStyle({ fillOpacity: 0.12 }))
          layer.on('mouseout', () => contoursLayer?.resetStyle(layer))
        },
      }).addTo(map)
    : null
}
// Côte ouest de la Grande Terre : du côté sud-ouest de l'axe de l'île (de Poum à la baie de Prony). Le nom s'y
// affiche à gauche du point, côté mer, pour ne pas couvrir les limites des communes voisines.
const AXE = [[-20.05, 163.95], [-22.45, 167.0]]
const coteOuest = ([lat, lng]) => (lng - AXE[0][1]) * (AXE[1][0] - AXE[0][0]) - (lat - AXE[0][0]) * (AXE[1][1] - AXE[0][1]) > 0
function syncCommunes() {
  if (!map) return
  syncContours()
  const wanted = new Map(props.communes.filter((c) => Array.isArray(c.coords)).map((c) => [c.id, c]))
  for (const [id, m] of communeMarkers) {
    if (!wanted.has(id)) {
      communesLayer.removeLayer(m)
      communeMarkers.delete(id)
    }
  }
  for (const [id, c] of wanted) {
    if (communeMarkers.has(id)) continue
    const marker = L.marker(c.coords, {
      pane: 'communes',
      icon: L.divIcon({
        className: `commune-icon${coteOuest(c.coords) ? ' commune-gauche' : ''}`,
        html: `<span class="commune-pin"></span><span class="commune-label">${esc(c.nom)}</span>`,
        iconSize: [12, 12],
        iconAnchor: [6, 6],
      }),
      keyboard: true,
      alt: `Commune de ${c.nom}`,
    })
    marker.on('click', () => emit('select-commune', id))
    named(marker).addTo(communesLayer)
    communeMarkers.set(id, marker)
  }
  highlightCommune()
}
function highlightCommune() {
  for (const [id, m] of communeMarkers) m.getElement()?.classList.toggle('active', id === props.selectedCommuneId)
  contoursLayer?.resetStyle()
}
watch(() => props.communes, syncCommunes)
watch(() => props.selectedCommuneId, highlightCommune)

// Résultat du moteur de recherche : on centre la carte dessus.
watch(
  () => props.focusTarget?.key,
  () => {
    const t = props.focusTarget
    if (!map || !t?.coords) return
    map.flyTo(t.coords, t.zoom, { duration: 0.9 })
    // Le panneau d'information couvre la droite (ordinateur) ou le bas (mobile) : on décale la vue.
    map.once('moveend', () => {
      const size = map.getSize()
      if (window.innerWidth > 760) map.panBy([Math.min(210, size.x / 4), 0])
      else map.panBy([0, Math.round(size.y * 0.3)])
    })
  },
)

// La carte ne zoome que pour un événement regroupé avec d'autres (même catégorie, même lieu) :
// il faut s'approcher pour distinguer ses points. Un événement seul s'ouvre sans bouger la carte.
// Fiche fermée (une fois le groupe parcouru) ou autre année : retour à la vue de tout l'archipel.
const EVENT_ZOOM = 10
const inGroup = (ev) =>
  !ev.logo && props.events.some((e) => e.id !== ev.id && !e.logo && e.coords && groupKey(e) === groupKey(ev))
let eventZoomed = false // la carte a zoomé pour un événement regroupé
// Fiche fermée d'un événement groupé : la carte reste zoomée tant que les autres événements
// du groupe n'ont pas été ouverts.
const visited = new Set()
const groupDone = (ev) =>
  !!ev.logo || props.events.filter((e) => !e.logo && e.coords && groupKey(e) === groupKey(ev)).every((e) => visited.has(e.id))
function resetView() {
  groupZoomed = false
  eventZoomed = false
  visited.clear()
  map.flyToBounds(NC_BOUNDS, { ...overviewPadding(), duration: 0.8 })
}
watch(
  () => [props.selectedEvent, props.year],
  ([ev, year], [prevEv, prevYear]) => {
    if (!map) return
    if (ev?.coords && inGroup(ev)) {
      visited.add(ev.id)
      eventZoomed = true
      map.flyTo(ev.coords, Math.max(map.getZoom(), EVENT_ZOOM), { duration: 0.8 })
    } else if (year !== prevYear) resetView()
    else if (ev && eventZoomed) resetView() // événement seul après un groupe : vue d'ensemble
    else if (!ev && prevEv && (eventZoomed || groupZoomed) && (!prevEv.coords || groupDone(prevEv))) resetView()
  },
)
</script>

<template>
  <div class="map-wrap">
    <div ref="el" class="map" role="region" aria-label="Carte de la Nouvelle-Calédonie"></div>
    <Teleport v-if="cloudsBox" :to="cloudsBox"><MapClouds :hidden="zoomedIn" /></Teleport>

    <details v-if="offMap.length" class="map-panel map-offmap" :open="wideScreen">
      <summary>Hors de l'archipel ({{ offMap.length }})</summary>
      <button v-for="e in offMap" :key="e.id" class="offmap-item" @click="emit('select', e.id)">
        <span class="swatch" :style="{ background: categories[e.category]?.color }"></span>
        <span>{{ e.title }}<small>{{ e.dateText }} · {{ e.place }}</small></span>
      </button>
    </details>

    <!-- Tous les événements affichés ont eu lieu ailleurs : ils sont listés dans « Hors de l'archipel » -->
    <div v-if="events.length && !onMapCount" class="map-empty">Pas d’événement sur l’archipel</div>
  </div>
</template>
