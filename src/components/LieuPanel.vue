<script setup>
/*
 * Fiche d'un point des calques « Villages et hameaux », « Mines » et « Groupes économiques » du bouton
 * « Carte » : ville, village ou hameau (table « villages »), centre minier ou usine métallurgique (table
 * « mines »), ou emplacement d'une entreprise d'un groupe (table « groupe_entreprises »). Même cadre modal que la fiche d'une tribu (RGAA 7.1, 12.8).
 */
import { ref, computed, onMounted, toRaw } from 'vue'
import { GROUPES_SOURCE } from '../utils/groupes.js'

const props = defineProps({
  // { kind: 'village', village, communeId, evenements } ; { kind: 'mine' | 'usine', mine } ;
  // ou { kind: 'commerce', entreprise, lieu (null : emplacement non connu), groupe }
  lieu: { type: Object, required: true },
})
// open : fiche d'une autre entreprise du groupe (ou d'un autre emplacement) ; select-commune, select-event :
// fiche de la commune d'un village, d'un événement qui s'y est déroulé
const emit = defineEmits(['close', 'open', 'select-commune', 'select-event'])

const closeBtn = ref(null)
onMounted(() => closeBtn.value?.focus())

const MINE_LOGO = import.meta.env.BASE_URL + 'images/logo_mine.jpg'
const MINES_URL = 'https://georep-dtsi-sgt.opendata.arcgis.com/maps/4e485fd6879142d9b52fe1bcea0c2cb1/about'
const OSM_URL = 'https://www.openstreetmap.org/copyright'
const GEOREP_URL = 'https://georep-dtsi-sgt.opendata.arcgis.com/'
const resolve = (src) => (/^https?:/.test(src) ? src : import.meta.env.BASE_URL + src)

const v = computed(() => props.lieu.village)
const m = computed(() => props.lieu.mine)
const e = computed(() => props.lieu.entreprise)
const l = computed(() => props.lieu.lieu)
const g = computed(() => props.lieu.groupe)
const villageKind = computed(() => {
  if (!v.value) return null
  if (v.value.chefLieu) return v.value.commune === 'Nouméa' ? 'Ville, chef-lieu de la commune' : 'Chef-lieu de la commune'
  return v.value.type === 'village' ? 'Village' : 'Hameau'
})
const kicker = computed(() =>
  ({ village: villageKind.value, mine: 'Centre minier', usine: 'Usine métallurgique', commerce: g.value?.nom || 'Groupe économique' })[props.lieu.kind],
)
const titre = computed(() => ({ commerce: e.value?.nom, village: v.value?.nom })[props.lieu.kind] || m.value.nom)
// Nom de l'emplacement quand il diffère de celui de l'entreprise (« Leader Price » → « Leader Price Magenta »)
const lieuNom = computed(() => (l.value?.nom && l.value.nom !== e.value?.nom ? l.value.nom : null))
const titulaire = computed(() => {
  const { titulaire: t, sigle } = m.value || {}
  return t && sigle && t !== sigle ? `${t} (${sigle})` : t || sigle
})
// Les autres entreprises du groupe, chacune ouvrant sa fiche (même sans emplacement connu).
const autres = computed(() => (g.value?.entreprises || []).map((x, i) => ({ x, i })).filter(({ x }) => x.nom !== e.value?.nom))
// Les autres emplacements de la même entreprise (plusieurs magasins d'une enseigne).
const autresLieux = computed(() => (e.value?.lieux || []).map((x, li) => ({ x, li })).filter(({ x }) => x !== l.value && x.coords.join() !== l.value?.coords.join()))
function open(x, i, li) {
  const lieu = x.lieux?.[li]
  emit('open', { kind: 'commerce', key: `${g.value.id}-${i}-${lieu ? li : 'x'}`, groupeId: g.value.id, entreprise: toRaw(x), lieu: lieu ? toRaw(lieu) : null })
}
const entrepriseIndex = computed(() => (g.value?.entreprises || []).findIndex((x) => x.nom === e.value?.nom))
const lieuLabel = (x) => [x.nom !== e.value?.nom && x.nom, x.adresse, x.commune].filter(Boolean).join(', ')
const viaNote = (x) => [x.via && `par ${x.via}`, x.note].filter(Boolean).join(' ; ')
const isMineSite = computed(() => l.value?.nom?.startsWith('centre minier'))
// Vue aérienne centrée sur le point (Esri World Imagery, comme les fonds de la carte) : quelques
// centaines de mètres autour d'un magasin, quelques kilomètres autour d'une mine ou d'une usine.
const AERIAL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export'
const aerial = computed(() => {
  if (props.lieu.kind === 'commerce' && !l.value) return null
  const [lat, lon] = ({ commerce: l.value?.coords, village: v.value?.coords })[props.lieu.kind] || m.value.coords
  const width = { commerce: isMineSite.value ? 3000 : 450, village: v.value?.type === 'hameau' ? 900 : 2000 }[props.lieu.kind] || 3000 // mètres
  const dLon = width / 2 / (111320 * Math.cos((lat * Math.PI) / 180))
  const dLat = (dLon * Math.cos((lat * Math.PI) / 180) * 9) / 16
  const bbox = [lon - dLon, lat - dLat, lon + dLon, lat + dLat].map((v) => v.toFixed(5)).join(',')
  const lieuText = props.lieu.kind === 'commerce' ? lieuNom.value || e.value.nom : titre.value
  return {
    src: `${AERIAL}?bbox=${bbox}&bboxSR=4326&imageSR=3857&size=640,360&format=jpg&f=image`,
    alt: `Vue aérienne des environs : ${lieuText}, au centre de l’image (repère rouge)`,
  }
})
const site = computed(() => (l.value?.site ? l.value.site.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : null))
</script>

<template>
  <!-- Fermeture : croix, clic à l'extérieur du panneau ou touche Échap -->
  <div class="tribu-backdrop" @click.self="emit('close')" @keydown.esc="emit('close')">
    <dialog open class="tribu-panel" aria-modal="true" aria-labelledby="lieu-title">
      <button ref="closeBtn" class="tribu-close" aria-label="Fermer" @click="emit('close')">×</button>

      <header class="tribu-head">
        <span v-if="lieu.kind === 'village'" class="lieu-badge village" :class="v.type" aria-hidden="true"></span>
        <span v-else-if="lieu.kind === 'mine'" class="lieu-badge"><img :src="MINE_LOGO" alt="" /></span>
        <span v-else-if="lieu.kind === 'usine'" class="lieu-badge usine" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M2 21V9l6 4V9l6 4V3h4v18zm4-3h2v-2H6zm5 0h2v-2h-2zm5 0h2v-2h-2z" /></svg>
        </span>
        <span v-else class="lieu-badge commerce" :style="{ '--c': g?.couleur }" aria-hidden="true"></span>
        <div>
          <p class="tribu-kicker">{{ kicker }}</p>
          <h2 id="lieu-title">{{ titre }}</h2>
          <p v-if="lieuNom" class="tribu-local">{{ lieuNom }}</p>
        </div>
      </header>

      <!-- Ville, village ou hameau -->
      <template v-if="lieu.kind === 'village'">
        <figure class="lieu-aerial">
          <span class="lieu-aerial-frame"><img :src="aerial.src" :alt="aerial.alt" width="640" height="360" loading="lazy" /><span class="lieu-aerial-mark" aria-hidden="true"></span></span>
          <figcaption>Vue aérienne : Esri, Maxar, Earthstar Geographics</figcaption>
        </figure>
        <dl class="lieu-facts">
          <template v-if="v.nomLocal"><dt>Nom en langue</dt><dd>{{ v.nomLocal }}</dd></template>
          <dt>Commune</dt>
          <dd>
            <button v-if="lieu.communeId" type="button" class="meta-link" :aria-label="`${v.commune} : ouvrir la fiche de la commune`" @click="emit('select-commune', lieu.communeId)">{{ v.commune }}</button>
            <template v-else>{{ v.commune }}</template>
          </dd>
        </dl>
        <section v-if="lieu.evenements?.length" class="tribu-section">
          <h3>Événements</h3>
          <ol class="tribu-events">
            <li v-for="ev in lieu.evenements" :key="ev.id">
              <strong>{{ ev.dateText }}</strong>
              <span><button type="button" class="meta-link" :aria-label="`${ev.title} : ouvrir la fiche de l'événement`" @click="emit('select-event', ev.id)">{{ ev.title }}</button></span>
            </li>
          </ol>
        </section>
      </template>

      <!-- Centre minier -->
      <template v-else-if="lieu.kind === 'mine'">
        <figure class="lieu-aerial">
          <span class="lieu-aerial-frame"><img :src="aerial.src" :alt="aerial.alt" width="640" height="360" loading="lazy" /><span class="lieu-aerial-mark" aria-hidden="true"></span></span>
          <figcaption>Vue aérienne : Esri, Maxar, Earthstar Geographics</figcaption>
        </figure>
        <dl class="lieu-facts">
          <template v-if="m.massif && m.massif !== m.nom"><dt>Massif</dt><dd>{{ m.massif }}</dd></template>
          <dt>Commune</dt><dd>{{ m.commune }}</dd>
          <dt>Titulaire</dt><dd>{{ titulaire }}</dd>
          <template v-if="m.sousTraitant"><dt>Sous-traitant</dt><dd>{{ m.sousTraitant }}</dd></template>
          <dt>Autorisation</dt><dd>{{ m.statut === 'fermeture' ? 'En fermeture (travaux de fin d’exploitation)' : 'Exploitation autorisée' }}</dd>
        </dl>
      </template>

      <!-- Usine métallurgique -->
      <template v-else-if="lieu.kind === 'usine'">
        <figure class="lieu-aerial">
          <span class="lieu-aerial-frame"><img :src="aerial.src" :alt="aerial.alt" width="640" height="360" loading="lazy" /><span class="lieu-aerial-mark" aria-hidden="true"></span></span>
          <figcaption>Vue aérienne : Esri, Maxar, Earthstar Geographics</figcaption>
        </figure>
        <dl class="lieu-facts">
          <dt>Société</dt><dd>{{ titulaire }}</dd>
          <template v-if="m.commune"><dt>Commune</dt><dd>{{ m.commune }}</dd></template>
          <template v-if="m.procede"><dt>Procédé</dt><dd>{{ m.procede }}</dd></template>
          <template v-if="m.depuis"><dt>Mise en service</dt><dd>{{ m.depuis }}</dd></template>
          <template v-if="m.statut"><dt>État</dt><dd>{{ m.statut }}</dd></template>
        </dl>
      </template>

      <!-- Emplacement d'une entreprise d'un groupe -->
      <template v-else>
        <div class="lieu-photos">
          <figure v-for="(img, i) in [...(e.images || []), ...(l?.photos || [])]" :key="i">
            <img :src="resolve(img.src)" :alt="img.alt || ''" :class="{ logo: img.logo }" loading="lazy" />
            <figcaption v-if="img.credit">
              <a v-if="img.url" :href="img.url" target="_blank" rel="noopener noreferrer">{{ img.credit }}<span class="visually-hidden"> (nouvel onglet)</span></a>
              <template v-else>{{ img.credit }}</template>
            </figcaption>
          </figure>
          <figure v-if="aerial" class="lieu-aerial">
            <span class="lieu-aerial-frame"><img :src="aerial.src" :alt="aerial.alt" width="640" height="360" loading="lazy" /><span class="lieu-aerial-mark" aria-hidden="true"></span></span>
            <figcaption>Vue aérienne : Esri, Maxar, Earthstar Geographics</figcaption>
          </figure>
        </div>
        <dl class="lieu-facts">
          <template v-if="l">
            <template v-if="l.adresse"><dt>Adresse</dt><dd>{{ l.adresse }}</dd></template>
            <dt>Commune</dt><dd>{{ l.commune }}</dd>
            <template v-if="site"><dt>Site</dt><dd><a :href="l.site" target="_blank" rel="noopener noreferrer">{{ site }}<span class="visually-hidden"> (nouvel onglet)</span></a></dd></template>
          </template>
          <template v-else><dt>Emplacement</dt><dd>non connu (absent de la carte)</dd></template>
          <dt>Groupe</dt><dd>{{ g?.nom }}</dd>
          <template v-if="viaNote(e)"><dt>Lien</dt><dd>{{ viaNote(e) }}</dd></template>
        </dl>
        <p class="tribu-todo">Lien de propriété d’après le schéma : il a pu changer depuis (vente, fusion, changement d’enseigne).</p>
        <section v-if="autresLieux.length" class="tribu-section">
          <h3>{{ l ? 'Autres emplacements' : 'Emplacements' }} de {{ e.nom }}</h3>
          <ul class="lieu-others">
            <li v-for="{ x, li } in autresLieux" :key="li">
              <button type="button" class="lieu-link" @click="open(e, entrepriseIndex, li)">{{ lieuLabel(x) }}</button>
            </li>
          </ul>
        </section>
        <section v-if="autres.length" class="tribu-section">
          <h3>Autres entreprises du groupe</h3>
          <ul class="lieu-others">
            <li v-for="{ x, i } in autres" :key="i">
              <button type="button" class="lieu-link" @click="open(x, i, 0)">{{ x.nom }}</button>
              <small v-if="viaNote(x)"> — {{ viaNote(x) }}</small><small v-if="!x.lieux?.length"> (emplacement non connu)</small>
            </li>
          </ul>
        </section>
      </template>

      <section class="sources">
        <h3>Sources</h3>
        <ul>
          <li v-if="lieu.kind === 'village'">
            Gouvernement de la Nouvelle-Calédonie / D.I.T.T.T., couche « Localités et zones bâties »
            (<a :href="GEOREP_URL" target="_blank" rel="noopener noreferrer">Géorep<span class="visually-hidden"> (nouvel onglet)</span></a>).
          </li>
          <li v-else-if="lieu.kind !== 'commerce' || isMineSite">
            Gouvernement de la Nouvelle-Calédonie / DIMENC / SMC,
            <a :href="MINES_URL" target="_blank" rel="noopener noreferrer">couche « Exploitation minière »<span class="visually-hidden"> (nouvel onglet)</span></a>
            (Licence Ouverte) : situation actuelle, quelle que soit l’année de la frise.
          </li>
          <template v-if="lieu.kind === 'commerce'">
            <li>Liens entre entreprises : {{ GROUPES_SOURCE.texte }}.</li>
            <li v-if="!isMineSite">
              Emplacement :
              <a :href="OSM_URL" target="_blank" rel="noopener noreferrer">© contributeurs OpenStreetMap<span class="visually-hidden"> (nouvel onglet)</span></a>.
            </li>
          </template>
        </ul>
      </section>
    </dialog>
  </div>
</template>
