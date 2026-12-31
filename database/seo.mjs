/*
 * Référencement : pages HTML statiques générées à la publication à partir de la base.
 *   evenements/<id>/   une page par événement (lisible sans JavaScript, indexable)
 *   evenements/        la chronologie complète, année par année
 *   communes/<id>/     une page par commune : histoire, tribus, événements liés
 *   communes/          la liste des communes, par province
 *   tribus/<id>/       une page par tribu dont l'histoire est connue (les autres sont sur la page de leur commune)
 *   personnages/<id>/  une page par personnage marquant ; personnages/ : leur liste
 *   periodes/<id>/     une page par grande période (introduction, événements, communes et tribus)
 *   aires-coutumieres/, provinces/ : les aires coutumières et les provinces (index et une page chacune)
 *   themes/patrimoine-culture-kanak/, comprendre/, ressources-pedagogiques/ : pages de synthèse
 *   glossaire/        les définitions des termes difficiles (données aussi au bas de chaque fiche)
 *   gouvernements/    les 19 gouvernements de la Nouvelle-Calédonie depuis 1999 et leurs membres
 *   partis/           les partis politiques, leurs idées, leur ligne et leurs élus en fonction
 *   api/, api/v1/*.json : l'API statique pour les développeurs (database/api.mjs) et sa documentation
 *   sitemap.xml, robots.txt, 404.html
 * La carte interactive (index.html) reste la page principale ; chaque page renvoie vers elle.
 */
import { readAll } from '../src/db/read.js'
import { formatEventDate, parseDate, toDecimal } from '../src/utils/dates.js'
import { communePath, eventPath, personnagePath, tribuHasPage, tribuPath } from '../src/utils/pages.js'
import { communeOfEvent, norm, wordRe } from '../src/utils/rattachement.js'
import { listItem } from '../src/utils/text.js'
import { MAIRES_SOURCE, maireActuel, mandatPeriode, presidentsProvince, presidentsSources, SENATEURS_SOURCES, mandatureEnCours, senateursActuels, aPartirDe } from '../src/utils/maires.js'
import { lienNom, makeLiens } from '../src/utils/liens.js'
import { glossaireAncre, termesDuTexte } from '../src/utils/glossaire.js'
import { acteChef, CHEFS_NOTE, fonctionChefMin } from '../src/utils/chefs.js'
import { GOUVERNEMENTS_PAGE, gouvernementNumero, gouvernementPeriode } from '../src/utils/gouvernements.js'
import { anneeDuMandat, campElu, campsDesPersonnes, DRAPEAUX } from '../src/utils/camps.js'
import { API_RESOURCES, API_ROOT, apiFiles } from './api.mjs'
import { DB_FILE, openDb, reader } from './db.mjs'
import { imageSize } from './image-size.mjs'

export const SITE_NAME = 'CI ROIKO'
export const SITE_TAGLINE = 'Une histoire en carte'
// Description du site : les nombres viennent de la base, ils restent donc justes quand elle grandit.
export const siteDescription = ({ events, tribus }) =>
  `Découvrez l'histoire de la Nouvelle-Calédonie – Kanaky sur une carte interactive : ${events} événements, ${tribus} tribus, aires coutumières, du peuplement aux accords.`
// Titre de l'accueil (≤ 60 caractères), le même que dans index.html
export const HOME_TITLE = "Carte interactive de l'histoire de la Nouvelle-Calédonie"
export const OG_IMAGE = 'images/og-ci-roiko.png'
const LOGO = { path: 'favicon-512.png', size: 512 }

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
// JSON-LD placé dans une balise <script> : « </ » ne doit pas pouvoir la fermer.
const ldText = (data) => JSON.stringify(data).replaceAll('<', String.raw`\u003c`)
const jsonLd = (data) => `<script type="application/ld+json">${ldText(data)}</script>`
const paragraphs = (text) => String(text || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
const lines = (text) => String(text || '').split(/\n+/).map((p) => p.trim()).filter(Boolean)
const byName = (a, b) => a.localeCompare(b, 'fr')

// Résumé pour la balise description : premier paragraphe, coupé proprement vers 155 caractères.
export function summary(text, max = 155) {
  const first = paragraphs(text)[0] || ''
  if (first.length <= max) return first
  const cut = first.slice(0, max - 1)
  return trimPunctuation(cut.slice(0, cut.lastIndexOf(' '))) + '…'
}
// Retire espaces et ponctuation en fin de texte (lecture depuis la fin, sans expression régulière à retour arrière).
function trimPunctuation(text) {
  let end = text.length
  while (end > 0 && /[\s,;:–-]/.test(text[end - 1])) end--
  return text.slice(0, end)
}

// Titres des pages : 60 caractères au plus (au-delà, Google les coupe). Un titre trop long est raccourci
// au dernier mot entier, sans finir sur un petit mot (« de », « la »…), puis suivi de « … ».
const TITLE_MAX = 60
const SMALL_WORDS = new Set(['de', 'du', 'des', 'la', 'le', 'les', "l'", "d'", 'à', 'au', 'aux', 'et', 'en', 'par', 'pour', 'sur', 'contre', 'entre', 'avec', 'dans', 'un', 'une', ':', '–', '-'])
export function shorten(text, max) {
  if (text.length <= max) return text
  const words = text.slice(0, max - 1).split(' ')
  if (words.length > 1) words.pop() // dernier mot coupé
  const dangling = (w) => SMALL_WORDS.has(w.toLowerCase().replace(/[’]/g, "'")) || /['’«]$/.test(w)
  while (words.length > 1 && dangling(words.at(-1))) words.pop()
  return trimPunctuation(words.join(' ')).replace(/[(«]$/, '').trim() + '…'
}
// Premier titre de la liste qui tient en 60 caractères (sinon le dernier, raccourci)
const fitTitle = (...options) => options.find((t) => t.length <= TITLE_MAX) || shorten(options.at(-1), TITLE_MAX)
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`
const yearText = (y) => (y < 0 ? `${-y} av. J.-C.` : String(y))
// Titre d'un événement : « {titre} ({année}) – Nouvelle-Calédonie » s'il tient en 60 caractères ; sinon sans
// l'année quand le titre la contient déjà, ou sans le complément entre parenthèses ou après « : ». À défaut,
// le titre est raccourci au dernier mot entier, à condition d'en garder au moins 85 % ; sinon on garde le
// titre entier avec son année, sans « – Nouvelle-Calédonie » (un titre mutilé serait moins clair).
function eventTitle(e) {
  const year = yearText(e.year)
  const suffix = ` (${year}) – Nouvelle-Calédonie`
  const short = e.title.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s*:.*$/, '').trim()
  const options = [e.title + suffix]
  if (e.title.includes(year)) options.push(`${e.title} – Nouvelle-Calédonie`)
  if (short && short !== e.title) options.push(short + suffix, ...(short.includes(year) ? [`${short} – Nouvelle-Calédonie`] : []))
  const fit = options.find((t) => t.length <= TITLE_MAX)
  if (fit) return fit
  const cut = shorten(e.title, TITLE_MAX - suffix.length)
  if (cut.length - 1 >= e.title.length * 0.85) return cut + suffix
  const withYear = [e.title, short].filter(Boolean).map((t) => (t.includes(year) ? t : `${t} (${year})`)).find((t) => t.length <= TITLE_MAX)
  return withYear || shorten(e.title, TITLE_MAX - year.length - 3) + ` (${year})`
}
// « à Lifou », « à l'Île des Pins », « au Mont-Dore » ; « de Lifou », « de l'Île des Pins », « du Mont-Dore »
const aCommune = (nom) => (/^Île/.test(nom) ? `à l'${nom}` : nom === 'Mont-Dore' ? 'au Mont-Dore' : `à ${nom}`)
const deCommune = (nom) => (/^Île/.test(nom) ? `de l'${nom}` : nom === 'Mont-Dore' ? 'du Mont-Dore' : /^[AEIOUÉ]/.test(nom) ? `d'${nom}` : `de ${nom}`)

// Date ISO 8601 acceptée par Schema.org (années sur quatre chiffres ; rien avant notre ère).
function isoDate(date) {
  const p = parseDate(date)
  if (!p || p.y < 1) return undefined
  return [String(p.y).padStart(4, '0'), p.m && String(p.m).padStart(2, '0'), p.d && String(p.d).padStart(2, '0')].filter(Boolean).join('-')
}

const isLink = (url) => /^https?:\/\//.test(url)
const latest = (dates) => dates.filter(Boolean).sort().at(-1)

/* ---------- Rattachement des événements aux communes ---------- */
// Commune et tribus d'un événement : src/utils/rattachement.js (partagé avec la carte).

/* ---------- Données ---------- */
// Noms de personnes (src/utils/liens.js) : page du personnage sur le site, sinon page Wikipédia.
// Toutes les pages statiques qui citent des noms sont à deux niveaux de la racine (evenements/<id>/…).
let LIENS = new Map()
// Camp de chaque élu en fonction (page des partis) : drapeau kanak ou français devant son parti.
let CAMPS_ELUS = new Map()
function drapeauHtml(root, camp) {
  const d = DRAPEAUX[camp]
  return d ? `<img class="drapeau" src="${root}${d.src}" alt="${esc(d.alt)}" title="${esc(d.alt)}" width="${d.width}" height="${d.height}" /> ` : ''
}
const drapeauElu = (root, nom, libelles, annee = null) => drapeauHtml(root, campElu(CAMPS_ELUS, nom, libelles, annee))
function nameHtml(name, { root = '../../', self = null, wikipedia = null, bold = false } = {}) {
  const text = bold ? `<strong>${esc(name)}</strong>` : esc(name)
  const l = lienNom(LIENS, name, { root, self, wikipedia })
  if (!l) return text
  return l.externe ? `<a href="${esc(l.href)}" rel="noopener noreferrer">${text}<span class="sr-only"> (Wikipédia)</span></a>` : `<a href="${esc(l.href)}">${text}</a>`
}
// Texte avec des noms **en gras** : liens des noms (nameHtml).
const boldHtml = (s, opts = {}) =>
  String(s ?? '')
    .split(/\*\*(.+?)\*\*/)
    .map((part, i) => (i % 2 ? nameHtml(part, { ...opts, bold: true }) : esc(part)))
    .join('')

function siteData(db) {
  const data = readAll(reader(db))
  LIENS = makeLiens(data.personnages, data.nomsLiens)
  CAMPS_ELUS = campsDesPersonnes(data.partis || [], data)
  const events = data.events
    .map((e, position) => ({ ...e, t: toDecimal(parseDate(e.date)), position, dateText: formatEventDate(e) }))
    .filter((e) => Number.isFinite(e.t))
    .sort((a, b) => a.t - b.t || a.position - b.position)
    .map((e) => ({ ...e, year: Math.floor(e.t) }))
  const counts = { events: events.length, tribus: data.tribus.length, communes: data.communes.length }
  return { data, events, counts, description: siteDescription(counts) }
}

// Nombres affichés sur l'accueil (description, texte d'introduction).
export function siteCounts(db) {
  return siteData(db).counts
}

// Tout ce que les pages utilisent, relié : communes ↔ tribus ↔ événements ↔ personnages.
function context(db, siteUrl) {
  const { data, events, description } = siteData(db)
  const modified = (table) => new Map(db.prepare(`SELECT id, modifie_le FROM ${table}`).all().map((r) => [r.id, r.modifie_le]))
  const dates = { events: modified('events'), tribus: modified('tribus'), communes: modified('communes') }
  const sizes = new Map(db.prepare('SELECT image_id, data FROM image_data').all().map((r) => [r.image_id, imageSize(r.data)]))

  const communes = [...data.communes].sort((a, b) => byName(a.nom, b.nom))
  const communeByName = new Map(communes.map((c) => [c.nom, c]))
  const tribus = data.tribus.map((t) => ({ ...t, communeId: communeByName.get(t.commune)?.id }))
  const placeOf = new Map(events.map((e) => [e.id, communeOfEvent(e, communes)]))
  const eventsOf = new Map(communes.map((c) => [c.id, events.filter((e) => placeOf.get(e.id)?.commune.id === c.id)]))
  const tribusOf = new Map(communes.map((c) => [c.id, tribus.filter((t) => t.communeId === c.id).sort((a, b) => byName(a.nom, b.nom))]))
  // Tribus homonymes d'une même commune (deux « Tiéti » à Poindimié) : leur nom en langue les distingue,
  // sinon leur position (« nord », « sud ») ou un numéro, pour des titres de pages différents.
  const tribuLabels = new Map()
  const sameName = Map.groupBy(tribus, (t) => `${t.communeId}/${norm(t.nom)}`)
  for (const group of sameName.values()) {
    if (group.length < 2) continue
    const byLat = [...group].sort((a, b) => b.coords[0] - a.coords[0])
    for (const t of group) {
      const local = t.nomLocal && norm(t.nomLocal) !== norm(t.nom) && group.filter((x) => x.nomLocal === t.nomLocal).length === 1
      const where = group.length === 2 ? (byLat[0] === t ? 'nord' : 'sud') : `n° ${byLat.indexOf(t) + 1}`
      tribuLabels.set(t.id, `${t.nom} – ${local ? t.nomLocal : where}`)
    }
  }
  // Tribus concernées par l'événement (rattachement automatique, src/utils/rattachement.js).
  const tribusOfEvent = new Map()
  for (const t of tribus) for (const id of t.evenementsLies || []) tribusOfEvent.set(id, [...(tribusOfEvent.get(id) || []), t])
  // Grande période d'un événement (même découpage que la chronologie : date décimale)
  const periods = data.periods || []
  const periodOf = (e) => periods.find((p) => e.t >= p.from && (p.to == null || e.t < p.to)) || periods.at(-1)
  const aires = (data.aires?.features || []).map((f) => f.properties)
  const provinces = (data.provinces?.features || []).map((f) => f.properties)
  const glossaire = [...(data.glossaire || [])].sort((a, b) => byName(a.terme, b.terme))
  const termesOf = new Map(events.map((e) => [e.id, termesDuTexte(`${e.title}\n${e.description || ''}`, glossaire)]))
  const personnages = [...data.personnages].sort((a, b) => a.debut - b.debut || (a.mois || 0) - (b.mois || 0) || byName(a.nom, b.nom))
  return {
    siteUrl,
    description,
    categories: data.categories,
    events,
    communes,
    tribus,
    personnages,
    fonctions: data.fonctions || [],
    gouvernements: data.gouvernements || [],
    congres: data.congres || [],
    partis: data.partis || [],
    glossaire,
    termesOf: (e) => termesOf.get(e.id) || [],
    periods,
    periodOf,
    aires,
    provinces,
    aireByName: new Map(aires.map((a) => [a.nom, a])),
    provinceByKey: new Map(provinces.map((p) => [p.cle, p])),
    recensements: [...(data.recensements || [])].sort((a, b) => a.annee - b.annee),
    dates,
    eventById: new Map(events.map((e) => [e.id, e])),
    communeOf: (e) => placeOf.get(e.id)?.commune || null,
    placeOf,
    eventsOf: (id) => eventsOf.get(id) || [],
    tribusOf: (id) => tribusOf.get(id) || [],
    tribusOfEvent: (e) => tribusOfEvent.get(e.id) || [],
    aireCount: data.aires?.features?.length || 0,
    tribuLabel: (t) => tribuLabels.get(t.id) || t.nom,
    communeById: new Map(communes.map((c) => [c.id, c])),
    size: (url) => (url && !isLink(url) ? sizes.get(url) : null),
  }
}

/* ---------- Gabarit commun ---------- */
// Police des titres (« CI ROIKO Gothique ») : alphabet gothique aux motifs kanak, vectorisé à partir d'un dessin.
// Elle ne contient que les lettres, accents, chiffres et la ponctuation courante : le reste (parenthèses,
// guillemets…) s'affiche dans la police de repli. Le chemin dépend de la profondeur de la page.
const TITLE_FONT = "'CI ROIKO Gothique', Georgia, 'Times New Roman', serif"
const fontFace = (root) =>
  `@font-face { font-family: 'CI ROIKO Gothique'; src: url('${root}fonts/ciroiko-gothique.woff') format('woff'); font-weight: 400; font-style: normal; font-display: swap; }`
const STYLE = `
:root { color-scheme: only light; --primary: #1f4d2e; --ink: #1d2420; --muted: #5d6b62; --sand: #f6f1e7; --line: #e2dccd; --accent: #c2410c; }
* { box-sizing: border-box; }
body { margin: 0; font: 17px/1.65 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--ink); background: #fbf9f4; }
a { color: var(--primary); }
/* En-tête : même dessin que la carte interactive (dégradé vert, bas en vagues), sans la vidéo. */
.skip { position: absolute; left: 0.5rem; top: -4rem; z-index: 10; padding: 0.5rem 0.9rem; border-radius: 8px; background: #fff; color: var(--primary); font-weight: 700; }
.skip:focus { top: 0.5rem; }
main:focus { outline: none; }
.site-header { --wave: 26px; position: relative; isolation: isolate; color: #fff; padding: 0.55rem 1.1rem calc(0.55rem + var(--wave) - 8px); display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; align-items: center; justify-content: space-between; }
.site-header::before, .site-header::after { content: ''; position: absolute; inset: 0; pointer-events: none; -webkit-mask-repeat: no-repeat, repeat-x; mask-repeat: no-repeat, repeat-x; -webkit-mask-position: top, bottom left; mask-position: top, bottom left; }
.site-header::after { z-index: -1; background: linear-gradient(90deg, rgba(29, 74, 42, 0.86), rgba(29, 74, 42, 0.72) 45%, rgba(29, 74, 42, 0.8)), linear-gradient(90deg, #1d4a2a, #2f6b3c); -webkit-mask-image: linear-gradient(#000, #000), url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 360 26' preserveAspectRatio='none'%3E%3Cpath d='M0 13Q90 37 180 13T360 13V0H0Z'/%3E%3C/svg%3E"); mask-image: linear-gradient(#000, #000), url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 360 26' preserveAspectRatio='none'%3E%3Cpath d='M0 13Q90 37 180 13T360 13V0H0Z'/%3E%3C/svg%3E"); -webkit-mask-size: 100% calc(100% - var(--wave) + 1px), 360px var(--wave); mask-size: 100% calc(100% - var(--wave) + 1px), 360px var(--wave); }
.site-header::before { z-index: -2; background: #2f6b3c; opacity: 0.55; -webkit-mask-image: linear-gradient(#000, #000), url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 560 26' preserveAspectRatio='none'%3E%3Cpath d='M0 15Q140 -7 280 15T560 15V0H0Z'/%3E%3C/svg%3E"); mask-image: linear-gradient(#000, #000), url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 560 26' preserveAspectRatio='none'%3E%3Cpath d='M0 15Q140 -7 280 15T560 15V0H0Z'/%3E%3C/svg%3E"); -webkit-mask-size: 100% calc(100% - var(--wave) + 1px), 560px var(--wave); mask-size: 100% calc(100% - var(--wave) + 1px), 560px var(--wave); }
.site-header a { color: #fff; text-decoration: none; }
.brand { display: flex; flex-direction: column; line-height: 1.3; }
.brand strong { font-family: ${TITLE_FONT}; font-weight: 400; font-size: 1.5rem; line-height: 1.15; letter-spacing: 0.03em; text-transform: lowercase; } /* le I majuscule gothique ressemble à un J */
.brand-nom { position: relative; align-self: flex-start; cursor: help; }
.brand .brand-sens { position: absolute; left: 0; top: calc(100% + 6px); z-index: 1200; white-space: nowrap; padding: 0.25rem 0.6rem; border-radius: 6px; background: #fff; color: #1d4a2a; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; font-size: 0.8rem; font-weight: 600; font-style: italic; letter-spacing: 0; text-transform: none; text-shadow: none; box-shadow: 0 3px 10px rgba(0, 0, 0, 0.25); opacity: 0; transform: translateY(-4px); pointer-events: none; transition: opacity 0.15s, transform 0.15s; }
.brand:hover .brand-sens, .brand:focus-visible .brand-sens { opacity: 1; transform: none; pointer-events: auto; }
.brand .brand-sens::before { content: ''; position: absolute; left: 0; right: 0; bottom: 100%; height: 8px; }
@media (prefers-reduced-motion: reduce) { .brand .brand-sens { transition: none; } }
.brand span { font-size: 0.82rem; opacity: 0.8; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5); }
/* Rubriques : même menu déroulant que sur la carte interactive (bouton à trois traits à gauche du titre,
   nommé « Menu » pour les lecteurs d'écran), sans JavaScript : élément details/summary, ouvert et fermé
   au clavier (Entrée, Espace) ; rubrique courante soulignée. */
.brand-col { display: flex; align-items: center; gap: 0.7rem; }
.pop-table { width: 100%; max-width: 40rem; border-collapse: collapse; font-size: 0.9rem; font-variant-numeric: tabular-nums; margin: 0.4rem 0 0.6rem; }
.pop-table caption { text-align: left; font-size: 0.85rem; color: var(--muted); padding-bottom: 0.3rem; }
.pop-table th, .pop-table td { padding: 0.3rem 0.5rem; border-bottom: 1px solid var(--line); text-align: right; vertical-align: bottom; }
.pop-table thead th { font-size: 0.78rem; font-weight: 600; color: var(--muted); line-height: 1.2; }
.pop-table th[scope='row'], .pop-table thead th:first-child { text-align: left; }
.maires-table th, .maires-table td { text-align: left; vertical-align: top; }
.maires-table td:first-child { width: 28%; color: var(--muted); }
.maires-table th[scope="row"] { width: 47%; }
.maires-table tbody th { font-weight: 600; }
.maires-table tr.actuel th, .maires-table tr.actuel td { background: #edf5ee; }
.maire-actuel { display: inline-block; margin-left: 0.2rem; padding: 0 0.35rem; border-radius: 999px; background: #1d4a2a; color: #fff; font-size: 0.72rem; font-weight: 600; }
.gouv-table { table-layout: fixed; max-width: 56rem; }
.drapeau { display: inline-block; height: 11px; width: auto; vertical-align: -1px; border: 1px solid rgba(0, 0, 0, 0.25); margin-right: 0.2em; }
h3 .drapeau { height: 0.8em; vertical-align: 0; }
.parti-entete { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin-top: 2rem; }
.parti-entete h3 { margin: 0; }
.parti-logo { height: 48px; width: auto; max-width: 12rem; object-fit: contain; }
.gouv-table th, .gouv-table td { text-align: left; vertical-align: top; overflow-wrap: anywhere; hyphens: auto; }
.gouv-table th[scope="row"] { width: 32%; font-weight: 600; }
.gouv-table td:nth-child(2) { width: 30%; color: var(--muted); }
.parti-table th[scope="row"] { width: 40%; }
.parti-table td:nth-child(2) { width: auto; color: inherit; }
.gouv-sommaire { padding-left: 2rem; }
.gouv-sommaire li { margin: 0.2rem 0; }
.gouv-infos { margin: 0.3rem 0 0.6rem; padding-left: 1.1rem; }
.maire-note { display: block; font-weight: 400; color: var(--muted); font-size: 0.8rem; line-height: 1.3; }
.senateurs-table th[scope="row"] { width: 30%; }
.senateurs-sieges { margin: 0; padding-left: 1rem; }
.senateurs-sieges li + li { margin-top: 0.2rem; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.site-menu { position: relative; flex: none; }
.site-menu summary { display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; box-sizing: border-box; border: 1px solid rgba(255, 255, 255, 0.85); border-radius: 50%; background: rgba(0, 0, 0, 0.18); cursor: pointer; list-style: none; }
.site-menu summary::-webkit-details-marker { display: none; }
.site-menu summary:hover, .site-menu[open] summary { background: rgba(255, 255, 255, 0.18); }
.site-menu summary:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.burger { display: inline-flex; flex-direction: column; justify-content: space-between; width: 18px; height: 14px; }
.burger span { display: block; height: 2px; border-radius: 1px; background: currentColor; }
.site-menu[open] .burger span:nth-child(1) { transform: translateY(6px) rotate(45deg); }
.site-menu[open] .burger span:nth-child(2) { opacity: 0; }
.site-menu[open] .burger span:nth-child(3) { transform: translateY(-6px) rotate(-45deg); }
.site-menu ul { position: absolute; left: 0; top: calc(100% + 6px); z-index: 20; min-width: 15rem; margin: 0; padding: 0.35rem 0; list-style: none; background: #fff; border-radius: 10px; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.28); }
.site-header .site-menu ul a { display: block; padding: 0.55rem 1rem; color: var(--primary); font-size: 0.92rem; font-weight: 600; text-shadow: none; }
.site-header .site-menu ul a:hover { background: #eef4ef; }
.site-header .site-menu ul a:focus-visible { outline: 2px solid var(--primary); outline-offset: -3px; border-radius: 6px; }
.site-header .site-menu ul a[aria-current] { box-shadow: inset 4px 0 0 var(--primary); text-decoration: underline; text-underline-offset: 3px; }
.site-header a:focus-visible, .skip:focus-visible { outline: 2px solid #e07a2f; outline-offset: 2px; }
@media (max-width: 760px) {
  .site-header { padding: 0.45rem 0.8rem calc(0.45rem + var(--wave) - 8px); }
  .brand span { display: none; }
  .brand-col { gap: 0.5rem; }
  .site-menu summary { width: 34px; height: 34px; }
}
main { max-width: 760px; margin: 0 auto; padding: 1.2rem 1.2rem 3rem; }
.breadcrumb { font-size: 0.85rem; color: var(--muted); margin: 0 0 1rem; }
.breadcrumb ol { list-style: none; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 0.3rem; }
.breadcrumb li + li::before { content: "›"; margin-right: 0.3rem; }
h1 { color: var(--primary); line-height: 1.25; margin: 0 0 0.8rem; font-size: 2.1rem; font-family: ${TITLE_FONT}; font-weight: 400; letter-spacing: 0.01em; font-synthesis: none; }
@media (max-width: 760px) { h1 { font-size: 1.75rem; } }
h2 { color: var(--primary); font-size: 1.25rem; margin: 2rem 0 0.6rem; }
.meta { display: flex; flex-wrap: wrap; gap: 0.4rem 1.6rem; margin: 0 0 1.2rem; padding: 0.7rem 0.9rem; background: var(--sand); border-radius: 8px; }
.meta dt { font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }
.meta dd { margin: 0; font-weight: 600; }
figure { margin: 0 0 1.2rem; }
figure .frame { height: 320px; background: #1f2a22; border-radius: 10px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
figure img { max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain; }
figure.portrait .frame { background: var(--sand); }
figcaption { font-size: 0.8rem; color: var(--muted); margin-top: 0.3rem; }
.cta { display: inline-block; margin: 1rem 0; padding: 0.6rem 1.1rem; border-radius: 10px; background: var(--primary); color: #fff; text-decoration: none; font-weight: 600; }
.pager { display: flex; justify-content: space-between; gap: 1rem; margin-top: 2.5rem; padding-top: 1rem; border-top: 1px solid var(--line); font-size: 0.95rem; }
.pager a { max-width: 48%; }
.years { list-style: none; padding: 0; }
h3.annee { font-family: ${TITLE_FONT}; font-weight: 400; font-size: 1.6rem; letter-spacing: 0.02em; font-synthesis: none; margin-bottom: 0.3rem; }
.years li { margin: 0.35rem 0; }
.years small, .muted { color: var(--muted); }
.columns { columns: 2 14rem; padding-left: 1.1rem; }
.columns li { break-inside: avoid; margin: 0.15rem 0; }
.definitions > div { margin: 0 0 0.6rem; }
.definitions dt { font-weight: 700; }
.definitions dd { margin: 0.1rem 0 0; }
.lettres { display: flex; flex-wrap: wrap; gap: 0.25rem 0.6rem; list-style: none; padding: 0; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; background: #fff; border: 1px solid var(--line); border-radius: 6px; padding: 0.7rem 0.9rem; font-size: 0.82rem; line-height: 1.45; }
code { font-family: ui-monospace, SFMono-Regular, Consolas, 'Liberation Mono', monospace; font-size: 0.9em; }
.api-table th[scope='row'] { text-align: left; overflow-wrap: anywhere; }
.api-table td { text-align: left; vertical-align: top; }
.mini-portrait { display: inline-block; width: 28px; height: 28px; margin-right: 0.4rem; vertical-align: middle; border-radius: 50%; object-fit: cover; background: var(--sand); border: 1px solid var(--line); } .meta-note { display: block; margin-top: 0.15rem; font-size: 0.8rem; font-weight: 400; } .portrait-lien { display: inline-block; vertical-align: middle; margin-right: 0.4rem; border-radius: 50%; } .portrait-lien .mini-portrait { margin-right: 0; } .portrait-lien:focus-visible { outline: 3px solid #1d4a2a; outline-offset: 2px; }
.mini-initiale { display: inline-flex; align-items: center; justify-content: center; font-size: 0.8rem; font-weight: 700; color: var(--primary); box-sizing: border-box; }
.portraits-credits { margin: 0.3rem 0 1rem; font-size: 0.8rem; color: var(--muted); }
.portraits-credits summary { cursor: pointer; color: var(--primary); font-weight: 600; }
.lettres a { display: inline-block; min-width: 1.6rem; padding: 0.2rem; text-align: center; }
.site-footer { border-top: 1px solid var(--line); padding: 1.2rem; text-align: center; font-size: 0.85rem; color: var(--muted); }
`

// Icônes et manifeste, les mêmes que sur l'accueil (index.html).
const iconLinks = (root) => `<link rel="icon" href="${root}favicon.ico" sizes="16x16 32x32 48x48 96x96" />
    <link rel="icon" type="image/png" sizes="48x48" href="${root}favicon-48.png" />
    <link rel="icon" type="image/png" sizes="96x96" href="${root}favicon-96.png" />
    <link rel="icon" type="image/png" sizes="192x192" href="${root}favicon-192.png" />
    <link rel="apple-touch-icon" href="${root}apple-touch-icon.png" />
    <link rel="manifest" href="${root}site.webmanifest" />`

const NAV = [
  ['', 'Carte'],
  ['evenements/', 'Chronologie'],
  ['comprendre/', 'Comprendre'],
  ['communes/', 'Communes et tribus'],
  ['personnages/', 'Personnages'],
  ['partis/', 'Partis politiques'],
  ['ressources-pedagogiques/', 'Ressources pédagogiques'],
  ['glossaire/', 'Glossaire'],
  ['api/', 'API'],
  ['accessibilite/', 'Accessibilité'],
]
const SECTION_OF = { 'gouvernements/': 'comprendre/', 'periodes/': 'evenements/', 'themes/': 'comprendre/', 'aires-coutumieres/': 'communes/', 'provinces/': 'communes/' }

// indexed = false : page hors index (404), sans adresse canonique ; root : préfixe des liens (absolu pour la 404,
// servie à n'importe quelle adresse).
function page({ siteUrl, path, title, description, image, type = 'website', body, ld, indexed = true, root }) {
  const url = siteUrl + path
  root ??= path.split('/').filter(Boolean).map(() => '../').join('') || './'
  const ogImage = isLink(image) ? image : siteUrl + image
  // Rubrique de la page courante (et bouton blanc de l'en-tête) : aria-current="page" sur la page
  // d'accueil de la rubrique elle-même, aria-current="true" sur ses sous-pages (commune, personnage…).
  // Pages rangées sous une autre rubrique : périodes → Chronologie, thème → Comprendre, aires et provinces → Communes et tribus.
  const within = Object.entries(SECTION_OF).find(([prefix]) => path.startsWith(prefix))?.[1]
  const current = (href) => (href === path ? ' aria-current="page"' : href && (path.startsWith(href) || href === within) ? ' aria-current="true"' : '')
  const nav = NAV.map(([href, label]) => `<li><a href="${root}${href}"${current(href)}>${label}</a></li>`)
  const footerNav = NAV.filter(([href]) => href !== 'accessibilite/').map(([href, label]) => `<a href="${root}${href}">${label}</a>`)
  return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <!-- Site conçu en clair : pas d'assombrissement automatique (mode sombre forcé de Chrome, Samsung Internet) -->
    <meta name="color-scheme" content="only light" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; script-src 'none'; base-uri 'none'; form-action 'none'; upgrade-insecure-requests" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}" />
    ${indexed ? `<link rel="canonical" href="${esc(url)}" />` : '<meta name="robots" content="noindex" />'}
    ${iconLinks(root)}
    <meta name="theme-color" content="#1f4d2e" />
    <meta property="og:site_name" content="${SITE_NAME}" />
    <meta property="og:locale" content="fr_FR" />
    <meta property="og:type" content="${type}" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    ${indexed ? `<meta property="og:url" content="${esc(url)}" />` : ''}
    <meta property="og:image" content="${esc(ogImage)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(title)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <meta name="twitter:image" content="${esc(ogImage)}" />
    <link rel="preload" href="${root}fonts/ciroiko-gothique.woff" as="font" type="font/woff" crossorigin />
    <style>${fontFace(root)}
${STYLE.trim()}</style>
    ${ld ? jsonLd(ld) : ''}
  </head>
  <body>
    <a class="skip" href="#contenu">Aller au contenu</a>
    <header class="site-header">
      <div class="brand-col">
        <nav aria-label="Navigation principale">
          <details class="site-menu">
            <summary><span class="burger" aria-hidden="true"><span></span><span></span><span></span></span><span class="sr-only">Menu</span></summary>
            <ul>
              ${nav.join('\n              ')}
            </ul>
          </details>
        </nav>
        <a class="brand" href="${root}"><strong class="brand-nom">${SITE_NAME}<em class="brand-sens"> toujours vivant</em></strong><span class="sr-only"> – </span><span>Une histoire en carte, des premiers peuplements à aujourd'hui</span></a>
      </div>
    </header>
${body.replace('<main>', '<main id="contenu" tabindex="-1">')}
    <footer class="site-footer">
      <p>${SITE_NAME} · ${SITE_TAGLINE} – histoire de la Nouvelle-Calédonie – Kanaky. ${footerNav.join(' · ')}</p>
      <p><a href="${root}accessibilite/">Accessibilité : non conforme</a></p>
    </footer>
  </body>
</html>
`
}

const breadcrumbLd = (siteUrl, items) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: siteUrl + path })),
})
const breadcrumbHtml = (root, items) =>
  `<nav class="breadcrumb" aria-label="Fil d'Ariane"><ol>${items
    .map(([name, path], i) => (i === items.length - 1 ? `<li aria-current="page">${esc(name)}</li>` : `<li><a href="${root}${path}">${esc(name)}</a></li>`))
    .join('')}</ol></nav>`

// Site et éditeur, référencés par leur @id dans toutes les pages.
const organizationLd = (siteUrl) => ({
  '@type': 'Organization',
  '@id': siteUrl + '#organisation',
  name: SITE_NAME,
  url: siteUrl,
  logo: { '@type': 'ImageObject', url: siteUrl + LOGO.path, width: LOGO.size, height: LOGO.size },
})
const ORG = (siteUrl) => ({ '@id': siteUrl + '#organisation' })
const websiteLd = (siteUrl, description) => ({
  '@type': 'WebSite',
  '@id': siteUrl + '#website',
  url: siteUrl,
  name: SITE_NAME,
  description,
  inLanguage: 'fr',
  publisher: ORG(siteUrl),
})
const graph = (ctx, ...items) => ({
  '@context': 'https://schema.org',
  '@graph': [websiteLd(ctx.siteUrl, ctx.description), organizationLd(ctx.siteUrl), ...items],
})
const geoLd = (coords) => coords && { '@type': 'GeoCoordinates', latitude: coords[0], longitude: coords[1] }
const absolute = (siteUrl, url) => (isLink(url) ? url : siteUrl + encodeURI(url))
const provinceName = (p) => (p === 'Îles Loyauté' ? 'Province des îles Loyauté' : `Province ${p}`)

/* ---------- Éléments de page ---------- */
// Image avec ses dimensions (place réservée avant le chargement) quand elle est publiée avec le site.
function imgTag(ctx, root, img, alt, first) {
  const size = ctx.size(img.url)
  const src = isLink(img.url) ? img.url : root + img.url
  const dims = size ? `width="${size.width}" height="${size.height}" ` : ''
  return `<img src="${esc(src)}" alt="${esc(alt)}" ${dims}${first ? 'fetchpriority="high" ' : 'loading="lazy" '}decoding="async" />`
}
// Crédit d'une image : lien vers sa page d'origine s'il y en a une.
function creditHtml(img) {
  if (!img.credit) return ''
  const text = img.source ? link(img.source, img.credit) : esc(img.credit)
  return `<figcaption>${text}</figcaption>`
}
const link = (url, label) => `<a href="${esc(url)}" rel="noopener noreferrer">${esc(label)}</a>`
function figure(ctx, root, img, alt, first, className = '') {
  const classAttr = className ? ` class="${className}"` : ''
  return `      <figure${classAttr}>
        <div class="frame">${imgTag(ctx, root, img, alt, first)}</div>
        ${creditHtml(img)}
      </figure>`
}
const section = (title, items, render, attrs = '') =>
  items?.length ? `      <h2>${title}</h2>\n      <ul${attrs}>${items.map(render).join('')}</ul>` : ''
const sourceItem = (l, label) => (l.url ? `<li><a href="${esc(l.url)}" rel="noopener noreferrer">${esc(label)}</a></li>` : `<li>${esc(label)}</li>`)
// Population aux recensements ISEE (1996-2025) d'une commune ou d'une province : chiffres, évolution, tableau.
const nombre = (n) => n.toLocaleString('fr-FR')
const ecart = (n) => `<span aria-hidden="true">${n > 0 ? '+' : n < 0 ? '−' : ''}${nombre(Math.abs(n))}</span><span class="sr-only">${n > 0 ? 'hausse de ' : n < 0 ? 'baisse de ' : 'stable, '}${nombre(Math.abs(n))}</span>`
// Superficie (km²), avec précision et source : { km2, note, source }
const superficieMeta = (sup) =>
  sup?.km2
    ? `<div><dt>Superficie</dt><dd>${sup.km2.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} <abbr title="kilomètres carrés">km²</abbr>${sup.note ? `<small class="meta-note">${esc(sup.note)}</small>` : ''}${sup.source ? `<small class="meta-note">Source : ${esc(sup.source)}</small>` : ''}</dd></div>`
    : ''
const populationMeta = (pops) => (pops?.length ? `<div><dt>Population (${pops.at(-1).annee})</dt><dd>${nombre(pops.at(-1).municipale)} habitants</dd></div>` : '')
function populationHtml(pops, zone, note = '') {
  if (!pops?.length) return ''
  const first = pops[0], last = pops.at(-1), total = last.municipale - first.municipale
  const pct = (total / first.municipale).toLocaleString('fr-FR', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }).replace('-', '−')
  const rows = pops
    .map((p, i) => `<tr><th scope="row">${p.annee}${p.annee === 2025 ? '<span aria-hidden="true">**</span>' : ''}</th><td>${nombre(p.municipale)}</td><td>${i ? ecart(p.municipale - pops[i - 1].municipale) : '<span aria-hidden="true">–</span><span class="sr-only">premier recensement du tableau</span>'}</td><td>${nombre(p.totale)}</td></tr>`)
    .join('')
  return `      <h2>Population</h2>
        <p><strong>${nombre(last.municipale)}</strong> habitants en ${last.annee} ; de ${first.annee} à ${last.annee} : <strong>${ecart(total)} habitants</strong> (${pct}).</p>
        <table class="pop-table">
          <caption>Population de la ${zone} aux recensements de ${first.annee} à ${last.annee}</caption>
          <thead><tr><th scope="col">Recensement</th><th scope="col">Population municipale</th><th scope="col">Évolution depuis le recensement précédent</th><th scope="col">Population totale<span aria-hidden="true">*</span></th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <p class="muted"><small>Population municipale : personnes qui ont leur résidence habituelle dans la ${zone}. <span aria-hidden="true">*</span> Population totale : population municipale et personnes « comptées à part » (personnes rattachées à une tribu de la ${zone} qui résident ailleurs, élèves internes, militaires…), qui sont aussi comptées dans leur commune de résidence. <span aria-hidden="true">**</span> 2025 : population de référence ; les années précédentes : populations légales.${note ? ' ' + esc(note) : ''} Source : <a href="https://www.isee.nc/population/recensement" rel="noopener noreferrer">ISEE, recensements de la population</a>.</small></p>`
}
// Maires successifs d'une commune : tableau de données (titre, en-têtes de colonnes et de lignes).
// Portrait rond devant un nom (image libre, sinon initiale) et crédits des portraits sous le tableau.
// Ces tableaux sont sur des pages à deux niveaux (communes/x/, provinces/x/, aires-coutumieres/x/).
const ROOT2 = '../../'
const miniPortrait = (p, nom) =>
  p?.url
    ? `<a class="portrait-lien" href="${ROOT2}${encodeURI(p.url)}"><img class="mini-portrait" src="${ROOT2}${encodeURI(p.url)}" alt="Portrait de ${esc(nom)} en grand" width="28" height="28" loading="lazy" /></a>`
    : `<span class="mini-portrait mini-initiale" aria-hidden="true">${esc(String(nom).trim().slice(0, 1))}</span>`
function portraitsCreditsHtml(personnes) {
  const list = [...new Map(personnes.filter((p) => p.portrait?.credit).map((p) => [p.nom, p])).values()]
  if (!list.length) return ''
  const item = (p) => `<li>${esc(p.nom)} : ${p.portrait.source ? link(p.portrait.source, p.portrait.credit) : esc(p.portrait.credit)}</li>`
  return `
        <details class="portraits-credits"><summary>Crédits des portraits</summary><ul>${list.map(item).join('')}</ul></details>`
}
function mairesHtml(maires) {
  if (!maires?.length) return ''
  const rows = maires
    .map((m) => `<tr${m.fin ? '' : ' class="actuel"'}><td>${esc(mandatPeriode(m))}</td><th scope="row">${miniPortrait(m.portrait, m.nom)}${nameHtml(m.nom, { wikipedia: m.wikipedia })}${m.fin ? '' : ' <span class="maire-actuel">en fonction</span>'}${m.note ? `<small class="maire-note">${esc(m.note)}</small>` : ''}</th><td>${drapeauElu(ROOT2, m.nom, [m.parti], anneeDuMandat(m))}${m.parti ? esc(m.parti) : '–'}</td></tr>`)
    .join('')
  return `      <h2>Maires</h2>
        <table class="pop-table maires-table">
          <caption>Les ${maires.length} mandats de maire de la commune, du premier au plus récent</caption>
          <thead><tr><th scope="col">Mandat</th><th scope="col">Maire</th><th scope="col">Parti</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <p class="muted"><small>Source : ${esc(MAIRES_SOURCE)}.</small></p>${portraitsCreditsHtml(maires)}`
}
// Présidents successifs d'une province (mandats de la fonction « Présidents de province ») : tableau de données.
function presidentsHtml(ctx, presidents) {
  if (!presidents.length) return ''
  const rows = presidents
    .map((m) => `<tr${m.fin ? '' : ' class="actuel"'}><td>${esc(mandatPeriode(m))}</td><th scope="row">${miniPortrait(m.portrait, m.nom)}${nameHtml(m.nom, { wikipedia: m.wikipedia })}${m.fin ? '' : ' <span class="maire-actuel">en fonction</span>'}${m.note ? `<small class="maire-note">${esc(m.note)}</small>` : ''}</th><td>${drapeauElu(ROOT2, m.nom, [m.parti])}${m.parti ? esc(m.parti) : '–'}</td></tr>`)
    .join('')
  const sources = presidentsSources(presidents, ctx.fonctions)
    .map((x) => (x.url ? `<a href="${esc(x.url)}" rel="noopener noreferrer">${esc(x.texte)}</a>` : esc(x.texte)))
    .join(' ; ')
  return `        <h2>Présidents de la province</h2>
        <table class="pop-table maires-table">
          <caption>Les ${presidents.length} mandats de président de l'assemblée de la province, du premier au plus récent</caption>
          <thead><tr><th scope="col">Mandat</th><th scope="col">Nom</th><th scope="col">Parti</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <p class="muted"><small>Sources : ${sources}.</small></p>${portraitsCreditsHtml(presidents)}`
}
// Sénateurs coutumiers d'une aire à chaque mandature (remplaçants : « puis … (à partir de …) ») : tableau de données.
function senateursHtml(mandatures = []) {
  if (!mandatures.length) return ''
  const siege = (titulaires) => titulaires.map((t) => miniPortrait(t.portrait, t.nom) + nameHtml(t.nom) + (t.depuis ? ` (${esc(aPartirDe(t.depuis))})` : '')).join(', puis ')
  const rows = mandatures
    .map((m) => {
      const cours = mandatureEnCours(m)
      return `<tr${cours ? ' class="actuel"' : ''}><th scope="row">${m.debut}-${m.fin}${cours ? ' <span class="maire-actuel">en cours</span>' : ''}</th><td><ul class="senateurs-sieges">${m.sieges.map((t) => `<li>${siege(t)}</li>`).join('')}</ul></td></tr>`
    })
    .join('')
  const sources = SENATEURS_SOURCES.map((x) => `<a href="${esc(x.url)}" rel="noopener noreferrer">${esc(x.texte)}</a>`).join(' ; ')
  return `        <h2>Sénateurs coutumiers</h2>
        <table class="pop-table maires-table senateurs-table">
          <caption>Les deux sénateurs coutumiers de l'aire à chaque mandature du Sénat coutumier, de la première à la plus récente</caption>
          <thead><tr><th scope="col">Mandature</th><th scope="col">Sénateurs</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <p class="muted"><small>Chaque aire désigne deux sénateurs ; « puis » indique un remplacement en cours de mandature. Sources : ${sources}.</small></p>${portraitsCreditsHtml(mandatures.flatMap((m) => m.sieges.flat()))}`
}
const eventItem = (root, e) => `<li><a href="${root}${eventPath(e.id)}">${esc(e.title)}</a> <small class="muted">${esc(e.dateText)}</small></li>`

// Texte des biographies : lignes « - … » en liste, **…** en gras (comme sur la carte).
function richText(text, opts = {}) {
  const bold = (s) => boldHtml(s, opts)
  const out = []
  let list = null
  for (const line of String(text || '').split('\n')) {
    const item = listItem(line)
    if (item !== null) {
      if (!list) {
        list = []
        out.push(list)
      }
      list.push(`<li>${bold(item)}</li>`)
    } else if (line.trim()) {
      list = null
      out.push(`<p>${bold(line.trim())}</p>`)
    }
  }
  return out.map((b) => (Array.isArray(b) ? `<ul>${b.join('')}</ul>` : b)).join('\n        ')
}
// Texte brut (balise description) : sans gras ni puces.
const plain = (text) =>
  String(text || '')
    .replaceAll('**', '')
    .split('\n')
    .map((line) => listItem(line) ?? line)
    .join('\n')

/* ---------- Page d'un événement ---------- */
// Événements voisins par le lieu ou par le thème, les plus proches dans le temps.
function related(ctx, e, exclude) {
  const close = (list) => list.filter((x) => !exclude.has(x.id)).sort((a, b) => Math.abs(a.t - e.t) - Math.abs(b.t - e.t))
  const commune = ctx.communeOf(e)
  const place = commune ? close(ctx.eventsOf(commune.id)).slice(0, 4) : []
  place.forEach((x) => exclude.add(x.id))
  const theme = close(ctx.events.filter((x) => x.category === e.category)).slice(0, 4)
  return { commune, place: place.sort((a, b) => a.t - b.t), theme: theme.sort((a, b) => a.t - b.t) }
}

const metaRow = (label, html) => `<div><dt>${label}</dt><dd>${html}</dd></div>`
const paragraphHtml = (p) => `<p>${esc(p)}</p>`
// Lien vers l'événement précédent ou suivant (case vide s'il n'y en a pas).
function pagerLink(e, rel) {
  if (!e) return '<span></span>'
  const text = `${esc(e.title)} (${esc(e.dateText)})`
  const label = rel === 'prev' ? `← ${text}` : `${text} →`
  return `<a href="../${encodeURIComponent(e.id)}/" rel="${rel}">${label}</a>`
}

// Données structurées d'une fiche : article sur l'événement, son lieu, ses personnages et ses sources.
// Pas de type schema.org « Event » : Google le réserve aux événements à venir (concerts, spectacles…)
// et y exige date, adresse, billetterie, statut… La période est donnée par temporalCoverage
// (date ou intervalle ISO 8601, sinon texte) et le lieu par contentLocation.
function eventLd(ctx, e, { path, description, modified, images, category, people, commune }) {
  const { siteUrl } = ctx
  const place = { '@type': 'Place', name: e.place, ...(e.coords && { geo: geoLd(e.coords) }) }
  if (commune) place.containedInPlace = { '@id': siteUrl + communePath(commune.id) + '#lieu' }
  const start = isoDate(e.date)
  const end = isoDate(e.endDate)
  const period = start && (end ? `${start}/${end}` : start)
  return {
    '@type': 'Article',
    '@id': siteUrl + path + '#article',
    headline: e.title.slice(0, 110),
    description,
    url: siteUrl + path,
    mainEntityOfPage: siteUrl + path,
    inLanguage: 'fr',
    isPartOf: { '@id': siteUrl + '#website' },
    author: ORG(siteUrl),
    publisher: ORG(siteUrl),
    ...(modified && { dateModified: modified }),
    image: images.length ? images.map((i) => absolute(siteUrl, i.url)) : [siteUrl + OG_IMAGE],
    articleSection: category,
    temporalCoverage: period || e.dateText,
    contentLocation: place,
    ...(people.length && { mentions: people.map((p) => ({ '@type': 'Person', name: p.nom, url: siteUrl + personnagePath(p.id) })) }),
    citation: (e.sources || []).map((s) => ({ '@type': 'CreativeWork', name: s.label, ...(s.url && { url: s.url }) })),
  }
}

/* Contexte d'un événement, tiré des autres données du site (déjà sourcées) : période historique,
   commune, personnes en fonction à cette date, dernier recensement, autres faits de l'année.
   Chaque page gagne ainsi un contenu propre, relié au reste du site. */
const fmtInt = (n) => n.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')
const firstSentences = (text, max = 320) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.'))
  return end > 80 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '') + '…'
}
// Date ISO comparable (« 1984 » → 1984-07-01 : milieu d'année, « 1984-11 » → 1984-11-15)
function pointDate(date) {
  const [y, m, d] = String(date || '').split('-')
  if (!/^-?\d+$/.test(y || '')) return null
  return `${y.padStart(4, '0')}-${m || '07'}-${d || (m ? '15' : '01')}`
}
function eventContext(ctx, e, root, shown) {
  const items = []
  const year = e.year
  const per = ctx.periodOf(e)
  if (per) {
    const from = per.from < 0 ? `${-per.from} av. J.-C.` : String(Math.floor(per.from))
    const span = per.to == null ? `depuis ${from}` : `de ${from} à ${Math.floor(per.to)}`
    const name = PERIOD_PAGES[per.id] ? `<a href="${root}${periodPath(per)}">${esc(per.name)}</a>` : esc(per.name)
    items.push(`<p><strong>Période :</strong> ${name}, ${esc(span)}.</p>`)
  }
  const commune = ctx.communeOf(e)
  if (commune?.resume) {
    items.push(`<p><strong>${esc(commune.nom)} :</strong> ${esc(firstSentences(commune.resume))} <a href="${root}${communePath(commune.id)}">Histoire de la commune ${esc(commune.nom)}</a>.</p>`)
  }
  // Personnes en fonction à la date de l'événement (gouverneurs, hauts-commissaires, présidents…)
  const at = pointDate(e.date)
  if (at) {
    const inOffice = []
    for (const f of ctx.fonctions) {
      for (const m of f.mandats || []) {
        if (m.debut && m.debut <= at && (!m.fin || m.fin >= at)) inOffice.push(`${esc(f.nom)} : ${esc(m.nom)}${m.precision ? ` <small class="muted">(${esc(m.precision)})</small>` : ''}`)
      }
    }
    if (inOffice.length) items.push(`<p><strong>En fonction à cette date :</strong></p>\n<ul>${inOffice.map((x) => `<li>${x}</li>`).join('')}</ul>`)
  }
  // Dernier recensement avant l'événement (au plus 15 ans plus tôt)
  const census = ctx.recensements.filter((r) => r.annee <= year).at(-1)
  if (census && year - census.annee <= 15) {
    const kanak = census.kanak ? `, dont ${fmtInt(census.kanak)} Kanak` : ''
    const src = census.url ? `<a href="${esc(census.url)}" rel="noopener noreferrer">${esc(census.source)}</a>` : esc(census.source)
    items.push(`<p><strong>Population :</strong> au recensement de ${census.annee}, la Nouvelle-Calédonie comptait ${fmtInt(census.population)} habitants${kanak} <small class="muted">(${src})</small>.</p>`)
  }
  // Autres faits de la même année (ceux déjà listés plus bas exceptés)
  const sameYear = ctx.events.filter((x) => x.year === year && x.id !== e.id && !shown.has(x.id)).slice(0, 6)
  const yearLink = year > 0 ? `<p><a href="${root}evenements/#annee-${year}">Tous les événements de ${year} dans la chronologie</a></p>` : ''
  const yearList = sameYear.length ? `<h3>La même année</h3>\n<ul>${sameYear.map((x) => eventItem(root, x)).join('')}</ul>` : ''
  if (!items.length && !yearList) return ''
  return `      <section aria-labelledby="contexte">
        <h2 id="contexte">Contexte</h2>
        ${items.join('\n        ')}
        ${yearList}
        ${yearLink}
      </section>`
}

function eventPage(ctx, e, prev, next) {
  const { siteUrl } = ctx
  const path = eventPath(e.id)
  const root = '../../'
  const images = [e.image, ...(e.photos || [])].filter((i) => i?.url)
  const category = ctx.categories[e.category]?.label
  const description = summary(plain(e.description))
  const modified = ctx.dates.events.get(e.id)
  const crumbs = [['Accueil', ''], ['Chronologie', 'evenements/'], [e.title, path]]
  const near = related(ctx, e, new Set([e.id, prev?.id, next?.id]))
  const tribusLiees = ctx.tribusOfEvent(e)
  const people = ctx.personnages.filter((p) => p.eventId === e.id)
  const ld = graph(
    ctx,
    eventLd(ctx, e, { path, description, modified, images, category, people, commune: near.commune }),
    breadcrumbLd(siteUrl, crumbs),
  )
  const where = [
    near.commune && metaRow('Commune', `<a href="${root}${communePath(near.commune.id)}">${esc(near.commune.nom)}</a>`),
    tribusLiees.length && metaRow(tribusLiees.length > 1 ? 'Tribus' : 'Tribu', tribusLiees.map((t) => `<a href="${root}${tribuPath(t)}">${esc(t.nom)}</a>`).join(', ')),
    category && metaRow('Thème', esc(category)),
    THEME_IDS.has(e.id) && metaRow('Dossier', `<a href="${root}${THEME_PATH}">Patrimoine et culture kanak</a>`),
    e.chemin?.length > 1 && metaRow('Chemin', e.chemin.map((x) => esc(x.nom)).join(' → ')),
  ].filter(Boolean)
  const peopleTitle = people.length > 1 ? 'Personnages' : 'Personnage'
  const personItem = (p) => `<li><a href="${root}${personnagePath(p.id)}">${esc(p.nom)}</a></li>`
  const placeTitle = near.commune ? `Autres événements à ${esc(near.commune.nom)}` : ''
  const themeLabel = category ? ` (${esc(category.toLowerCase())})` : ''
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <article>
        <h1>${esc(e.title)}</h1>
        <dl class="meta">
          <div><dt>Date</dt><dd>${esc(e.dateText)}</dd></div>
          <div><dt>Lieu</dt><dd>${esc(e.place)}</dd></div>
          ${where.join('\n          ')}
        </dl>
${images.map((img, i) => figure(ctx, root, img, img.alt || e.title, i === 0)).join('\n')}
        ${richText(e.description)}
        <a class="cta" href="${root}#evenement=${encodeURIComponent(e.id)}">Voir « ${esc(e.title)} » sur la carte interactive</a>
${section(peopleTitle, people, personItem)}
${section('Vidéos', e.videos, (v) => sourceItem(v, v.label || v.url))}
${eventContext(ctx, e, root, new Set([...near.place, ...near.theme, prev, next].filter(Boolean).map((x) => x.id)))}
${definitionsHtml(root, ctx.termesOf(e))}
${section('Sources et pour aller plus loin', e.sources, (s) => sourceItem(s, s.label))}
      </article>
      <aside aria-label="Événements liés">
${section(placeTitle, near.place, (x) => eventItem(root, x))}
${section(`Même thème${themeLabel}, à la même époque`, near.theme, (x) => eventItem(root, x))}
      </aside>
      <nav class="pager" aria-label="Événements voisins">
        ${pagerLink(prev, 'prev')}
        ${pagerLink(next, 'next')}
      </nav>
    </main>`
  const image = images[0]?.url || OG_IMAGE
  // Titre court dans les résultats de recherche (~65 caractères) : le nom du site saute si le titre est long.
  const title = eventTitle(e)
  return {
    path,
    lastmod: modified,
    images: images.filter((i) => !isLink(i.url)).map((i) => i.url),
    source: page({ siteUrl, path, title, description, image, type: 'article', body, ld }),
  }
}

// Définitions des termes difficiles de la fiche, avec un lien vers chacun sur la page du glossaire.
function definitionsHtml(root, termes) {
  if (!termes.length) return ''
  const item = (t) => `<div><dt><a href="${root}glossaire/#${glossaireAncre(t)}">${esc(t.terme)}</a></dt><dd>${esc(t.definition)}</dd></div>`
  return `      <h2>Définitions</h2>
      <dl class="definitions">${termes.map(item).join('')}</dl>`
}

// Chefs de tribu ou grands chefs : acte du Sénat coutumier, avec un lien vers la délibération.
const chefItem = (c) =>
  `<li><strong>${esc(c.nom)}</strong>, ${esc(fonctionChefMin(c))} : ${esc(acteChef(c))} (${c.source ? link(c.source, c.deliberation + ' du Sénat coutumier') : esc(c.deliberation + ' du Sénat coutumier')}).</li>`
function chefsHtml(title, chefs) {
  if (!chefs?.length) return ''
  return `      <h2>${title}</h2>
      <ul>${chefs.map(chefItem).join('')}</ul>
      <p class="muted"><small>${esc(CHEFS_NOTE)}</small></p>`
}

/* ---------- Glossaire ---------- */
function glossairePage(ctx) {
  const { siteUrl, glossaire } = ctx
  const path = 'glossaire/'
  const root = '../'
  const title = "Glossaire de l'histoire de la Nouvelle-Calédonie – Kanaky"
  const description = `${glossaire.length} définitions pour lire l'histoire de la Nouvelle-Calédonie – Kanaky : coutume, chefferie, indigénat, cantonnement, bagne, statuts, partis politiques.`
  const crumbs = [['Accueil', ''], ['Glossaire', path]]
  const usedIn = new Map(glossaire.map((t) => [t.id, []]))
  for (const e of ctx.events) for (const t of ctx.termesOf(e)) usedIn.get(t.id).push(e)
  const ld = graph(
    ctx,
    {
      '@type': 'DefinedTermSet',
      '@id': siteUrl + path,
      url: siteUrl + path,
      name: "Glossaire de l'histoire de la Nouvelle-Calédonie – Kanaky",
      description,
      inLanguage: 'fr',
      isPartOf: { '@id': siteUrl + '#website' },
      publisher: ORG(siteUrl),
      hasDefinedTerm: glossaire.map((t) => ({ '@type': 'DefinedTerm', '@id': `${siteUrl}${path}#${glossaireAncre(t)}`, name: t.terme, description: t.definition })),
    },
    breadcrumbLd(siteUrl, crumbs),
  )
  const letter = (t) => norm(t.terme)[0].toUpperCase()
  const groups = Map.groupBy(glossaire, letter)
  const MAX = 6
  const uses = (t) => {
    const list = usedIn.get(t.id)
    if (!list.length) return ''
    const shown = list.slice(0, MAX).map((e) => `<a href="${root}${eventPath(e.id)}">${esc(e.title)}</a>`).join(', ')
    const more = list.length > MAX ? ` et ${plural(list.length - MAX, 'autre fiche', 'autres fiches')}` : ''
    return `<br /><small class="muted">Dans les fiches : ${shown}${more}.</small>`
  }
  const term = (t) => `<div id="${glossaireAncre(t)}"><dt>${esc(t.terme)}</dt><dd>${esc(t.definition)}${uses(t)}</dd></div>`
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>Glossaire</h1>
      <p>Les mots de l'histoire de la Nouvelle-Calédonie – Kanaky qui ne vont pas de soi : organisation coutumière, colonisation, bagne, institutions et partis politiques. Chaque fiche d'événement donne aussi, à la fin, la définition des termes qu'elle emploie.</p>
      <nav aria-label="Lettres du glossaire"><ul class="lettres">${[...groups.keys()].map((l) => `<li><a href="#lettre-${l}">${l}</a></li>`).join('')}</ul></nav>
${[...groups].map(([l, list]) => `      <h2 id="lettre-${l}">${l}</h2>\n      <dl class="definitions">${list.map(term).join('')}</dl>`).join('\n')}
    </main>`
  return { path, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* ---------- Gouvernements de la Nouvelle-Calédonie ---------- */
function gouvernementsPage(ctx) {
  const { siteUrl, gouvernements } = ctx
  const path = GOUVERNEMENTS_PAGE
  const root = '../'
  const n = gouvernements.length
  const title = `Les ${n} gouvernements de Nouvelle-Calédonie et leurs membres`
  const description = `Les ${n} gouvernements de la Nouvelle-Calédonie depuis l'accord de Nouméa (1999) : dates, président, vice-président, membres et secteurs de compétence.`
  const crumbs = [['Accueil', ''], ['Comprendre', 'comprendre/'], ['Gouvernements', path]]
  const ld = graph(
    ctx,
    { '@type': 'CollectionPage', '@id': siteUrl + path, url: siteUrl + path, name: title, description, inLanguage: 'fr', isPartOf: { '@id': siteUrl + '#website' }, publisher: ORG(siteUrl) },
    breadcrumbLd(siteUrl, crumbs),
  )
  const portrait = (p, nom) =>
    p?.url
      ? `<a class="portrait-lien" href="${root}${encodeURI(p.url)}"><img class="mini-portrait" src="${root}${encodeURI(p.url)}" alt="Portrait de ${esc(nom)} en grand" width="28" height="28" loading="lazy" /></a>`
      : `<span class="mini-portrait mini-initiale" aria-hidden="true">${esc(String(nom).trim().slice(0, 1))}</span>`
  const titre = (g) => `${gouvernementNumero(g)}${g.nom ? ` : ${g.nom}` : ''}`
  const liste = (m) => drapeauElu(root, m.nom, [m.parti, m.groupe]) + ([m.groupe, m.parti && !String(m.groupe || '').includes(m.parti) ? m.parti : ''].filter(Boolean).map(esc).join(' – ') || '–')
  const ligne = (m) =>
    `<tr><th scope="row">${portrait(m.portrait, m.nom)}${nameHtml(m.nom, { root })}${m.note ? `<small class="maire-note">${esc(m.note)}</small>` : ''}</th><td>${liste(m)}</td><td>${m.secteurs ? esc(m.secteurs) : '–'}</td></tr>`
  const section = (g) => `      <section aria-labelledby="gouvernement-${g.numero}">
        <h2 id="gouvernement-${g.numero}">${esc(titre(g))}</h2>
        <ul class="gouv-infos">
          <li>${g.fin ? 'Période' : 'En fonction'} : ${esc(gouvernementPeriode(g))}</li>
          <li>Présidence : ${nameHtml(g.president, { root })}</li>
          ${g.vicePresident ? `<li>Vice-présidence : ${nameHtml(g.vicePresident, { root })}</li>` : ''}
        </ul>
        <table class="pop-table gouv-table">
          <caption>Les ${g.membres.length} membres du ${esc(gouvernementNumero(g))}, avec ceux entrés en cours de mandat</caption>
          <thead><tr><th scope="col">Membre</th><th scope="col">Liste et parti</th><th scope="col">Secteurs de compétence</th></tr></thead>
          <tbody>${g.membres.map(ligne).join('')}</tbody>
        </table>
        <p class="muted"><small>Source : ${link(g.url, g.source)}.</small></p>
      </section>`
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>Les ${n} gouvernements de la Nouvelle-Calédonie</h1>
      <p>Depuis l'accord de Nouméa (1998) et la loi organique du 19 mars 1999, le gouvernement de la Nouvelle-Calédonie est l'exécutif du pays. Ses membres, de cinq à onze, sont élus par le congrès à la proportionnelle des groupes politiques ; ils élisent ensuite parmi eux le président et le vice-président. Quand un membre démissionne avec tous les suivants de sa liste, le gouvernement tombe : ${n} gouvernements se sont ainsi succédé depuis 1999.</p>
      <p>Pour chaque gouvernement : ses dates, son président, son vice-président et ses membres, avec la liste dont ils sont issus et leurs secteurs de compétence. La <a href="${root}">carte interactive</a> les donne aussi, année par année, dans le panneau « Fonctions politiques ». Les <a href="${root}partis/">partis politiques</a> ont leur propre page.</p>
      <nav aria-label="Les ${n} gouvernements"><ol class="gouv-sommaire">${gouvernements.map((g) => `<li><a href="#gouvernement-${g.numero}">${esc(titre(g))}</a> <small class="muted">${esc(gouvernementPeriode(g))}</small></li>`).join('')}</ol></nav>
${gouvernements.map(section).join('\n')}
${portraitsCreditsHtml(gouvernements.flatMap((g) => g.membres))}
    </main>`
  return { path, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* ---------- Partis politiques ---------- */
const PARTIS_PAGE = 'partis/'
const CAMPS = [
  ['independantiste', 'Les partis indépendantistes', "Ils demandent l'accession du pays à la pleine souveraineté (Kanaky). Depuis 2024, ils sont divisés entre le FLNKS, élargi, et l'UNI, qui l'a quitté."],
  ['non-independantiste', 'Les partis non indépendantistes', 'Ils défendent le maintien de la Nouvelle-Calédonie dans la France, avec une large autonomie ; on les appelle aussi « loyalistes ».'],
  ['charniere', 'Partis charnières', "Ils ne se rangent dans aucun des deux camps : ils s'allient à l'un ou à l'autre selon les périodes, ou se tiennent à distance des deux."],
]
const CAMP_COURT = { independantiste: 'Indépendantiste', 'non-independantiste': 'Non indépendantiste', charniere: 'Charnière' }
const PROVINCE_LABEL = { sud: 'province Sud', nord: 'province Nord', iles: 'îles Loyauté' }
const partiNom = (p) => (p.sigle && !p.nom.includes(p.sigle) ? `${p.nom} (${p.sigle})` : p.nom)
function partisPage(ctx) {
  const { siteUrl, partis } = ctx
  const path = PARTIS_PAGE
  const root = '../'
  const actifs = partis.filter((p) => !p.historique)
  const disparus = partis.filter((p) => p.historique)
  const byId = new Map(partis.map((p) => [p.id, p]))
  const title = 'Partis politiques de Nouvelle-Calédonie, idées et élus'
  const description = `Les ${actifs.length} partis et coalitions de Nouvelle-Calédonie : idées, ligne sur l'avenir du pays et élus en fonction au Congrès, au gouvernement et dans les mairies.`
  const crumbs = [['Accueil', ''], ['Comprendre', 'comprendre/'], ['Partis politiques', path]]
  const ld = graph(
    ctx,
    { '@type': 'CollectionPage', '@id': siteUrl + path, url: siteUrl + path, name: title, description, inLanguage: 'fr', isPartOf: { '@id': siteUrl + '#website' }, publisher: ORG(siteUrl) },
    breadcrumbLd(siteUrl, crumbs),
  )
  const portrait = (p, nom) =>
    p?.url
      ? `<a class="portrait-lien" href="${root}${encodeURI(p.url)}"><img class="mini-portrait" src="${root}${encodeURI(p.url)}" alt="Portrait de ${esc(nom)} en grand" width="28" height="28" loading="lazy" /></a>`
      : `<span class="mini-portrait mini-initiale" aria-hidden="true">${esc(String(nom).trim().slice(0, 1))}</span>`
  const ancre = (p) => `parti-${p.id}`
  const lienParti = (p) => `<a href="#${ancre(p)}">${esc(partiNom(p))}</a>`
  const precision = (m) =>
    m.fonction === 'maire'
      ? `Maire ${esc(deCommune(m.commune || '').slice(0, -(m.commune || '').length || undefined))}${m.communeId ? `<a href="${root}${communePath(m.communeId)}">${esc(m.commune)}</a>` : esc(m.commune || '')}`
      : m.fonction === 'congres'
        ? `Membre du Congrès${esc([PROVINCE_LABEL[m.province], m.groupe && `groupe ${m.groupe}`, m.note].filter(Boolean).map((s) => ', ' + s).join(''))}`
        : `Membre du gouvernement${esc([m.note, m.secteurs].filter(Boolean).map((s) => ' – ' + s).join(''))}`
  const elus = (p) =>
    p.membres?.length
      ? `<table class="pop-table gouv-table parti-table">
          <caption>Élus en fonction : ${esc(partiNom(p))}</caption>
          <thead><tr><th scope="col">Élu</th><th scope="col">Mandat</th></tr></thead>
          <tbody>${p.membres.map((m) => `<tr><th scope="row">${portrait(m.portrait, m.nom)}${nameHtml(m.nom, { root })}</th><td>${drapeauHtml(root, p.camp)}${precision(m)}</td></tr>`).join('')}</tbody>
        </table>`
      : totalCoalition(p) ? '' : `<p class="muted">${p.historique ? 'Pas d\u2019élu en fonction.' : 'Aucun élu en fonction recensé ici (Congrès, gouvernement, maires).'}</p>`
  // Coalition : élus de ses composantes, comptés par fonction ; ses propres élus sont ceux dont le parti n'est pas connu.
  const compte = (liste, f) => liste.filter((m) => m.fonction === f).length
  const totalCoalition = (p) => {
    if (p.type !== 'coalition') return ''
    const tous = partis.filter((x) => x.coalition === p.id || x.id === p.id).flatMap((x) => x.membres || [])
    if (!tous.length) return ''
    const parts = [[compte(tous, 'congres'), 'membre du Congrès', 'membres du Congrès'], [compte(tous, 'gouvernement'), 'membre du gouvernement', 'membres du gouvernement'], [compte(tous, 'maire'), 'maire', 'maires']].filter(([n]) => n).map(([n, a, b]) => plural(n, a, b))
    return `<p>Avec ses composantes : ${esc(listText(parts))}. ${p.membres?.length ? 'Ci-dessous, les élus de la coalition dont le parti n\u2019est pas précisé ; les autres figurent sous leur parti.' : 'Ils figurent sous leur parti.'}</p>
        `
  }
  const fiche = (p) => {
    const composantes = partis.filter((x) => x.coalition === p.id)
    const infos = [
      p.fondation && metaRow('Fondation', esc(p.fondation)),
      p.disparition && metaRow('Disparition', esc(p.disparition)),
      p.positionnement && metaRow('Positionnement', esc(p.positionnement)),
      p.coalition && byId.get(p.coalition) && metaRow('Membre de', lienParti(byId.get(p.coalition))),
      composantes.length && metaRow('Composantes', composantes.map(lienParti).join(', ')),
    ].filter(Boolean)
    const idees = String(p.idees || '').split(';').map((s) => s.trim()).filter(Boolean).map((s) => s[0].toUpperCase() + s.slice(1))
    // Logo du parti (décoratif : le nom suit dans le titre) ; à défaut, drapeau du camp devant le nom.
    const logo = p.logo?.url ? `<img class="parti-logo" src="${root}${encodeURI(p.logo.url)}" alt="" height="48" loading="lazy" />` : ''
    return `      <section class="parti" aria-labelledby="${ancre(p)}">
        <div class="parti-entete">${logo}<h3 id="${ancre(p)}">${logo ? '' : drapeauHtml(root, p.camp)}${esc(partiNom(p))}${p.type === 'coalition' ? ' <small class="muted">(coalition)</small>' : ''}</h3></div>
        ${infos.length ? `<dl class="meta">${infos.join('')}</dl>` : ''}
        <p>${esc(p.resume)}</p>
        ${idees.length ? `<h4>Idées principales</h4><ul>${idees.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}
        ${p.ligne ? `<h4>Ligne directrice</h4><p>${esc(p.ligne)}</p>` : ''}
        <h4>Élus en fonction</h4>
        ${totalCoalition(p)}${elus(p)}
        <p class="muted"><small>Source : ${link(p.url, p.source)}.</small></p>
      </section>`
  }
  // Ordre de lecture : chaque coalition suivie de ses composantes.
  const ordre = (liste) => liste.filter((p) => !p.coalition || !liste.some((x) => x.id === p.coalition)).flatMap((p) => [p, ...liste.filter((x) => x.coalition === p.id)])
  const blocs = CAMPS.map(([camp, titre, intro]) => [camp, titre, intro, ordre(actifs.filter((p) => p.camp === camp))]).filter((b) => b[3].length)
  // Sièges du Congrès par parti (dernière mandature)
  const congres = ctx.congres.at(-1)
  const sieges = actifs.map((p) => [p, p.membres?.filter((m) => m.fonction === 'congres').length || 0]).filter(([, n]) => n)
  const totalSieges = sieges.reduce((s, [, n]) => s + n, 0)
  const tableSieges = sieges.length && congres
    ? `<table class="pop-table">
        <caption>Sièges au Congrès par parti depuis le ${esc(new Date(congres.debut + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }))} (${totalSieges} élus)</caption>
        <thead><tr><th scope="col">Parti</th><th scope="col">Camp</th><th scope="col">Sièges</th></tr></thead>
        <tbody>${sieges.map(([p, n]) => `<tr><th scope="row">${lienParti(p)}</th><td>${drapeauHtml(root, p.camp)}${CAMP_COURT[p.camp]}</td><td>${n}</td></tr>`).join('')}</tbody>
      </table>`
    : ''
  const avecLogo = partis.filter((p) => p.logo?.credit)
  const logosCredits = avecLogo.length
    ? `\n        <details class="portraits-credits"><summary>Crédits des logos</summary><ul>${avecLogo.map((p) => `<li>${esc(partiNom(p))} : ${p.logo.source ? link(p.logo.source, p.logo.credit) : esc(p.logo.credit)}</li>`).join('')}</ul></details>`
    : ''
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>Les partis politiques de la Nouvelle-Calédonie</h1>
      <p>La vie politique calédonienne s'organise d'abord autour de la question de l'indépendance : les partis indépendantistes, issus pour la plupart du mouvement kanak, font face aux partis non indépendantistes, dits « loyalistes ». Les partis se regroupent souvent en coalitions, au Congrès comme aux élections provinciales.</p>
      <p>Pour chaque parti : sa date de fondation, son positionnement, ses idées principales, sa ligne directrice et ses élus en fonction (membres du Congrès, du ${esc(gouvernementNumero(ctx.gouvernements.at(-1) || { numero: 19 }))} et maires). Les présentations résument les articles Wikipédia cités en source, dans la version indiquée ; les idées sont celles que ces articles attribuent aux partis. Le rattachement des membres du Congrès suit la composition des groupes publiée en 2026 ; un élu dont le parti n'est pas connu figure sous sa coalition. Le drapeau kanak signale les partis indépendantistes, le drapeau français les partis non indépendantistes ; les partis charnières n'en ont pas. Un parti n'a pas de logo quand aucun logo sous licence libre n'est disponible.</p>
      <nav aria-label="Partis politiques"><ul class="gouv-sommaire">${blocs.map(([camp, titre, , liste]) => `<li><a href="#camp-${camp}">${esc(titre)}</a> : ${liste.map(lienParti).join(', ')}</li>`).join('')}${disparus.length ? `<li><a href="#camp-disparus">Partis et alliances historiques</a> : ${disparus.map(lienParti).join(', ')}</li>` : ''}</ul></nav>
      ${tableSieges}
${blocs.map(([camp, titre, intro, liste]) => `      <h2 id="camp-${camp}">${esc(titre)}</h2>
      <p>${esc(intro)}</p>
${liste.map(fiche).join('\n')}`).join('\n')}
${disparus.length ? `      <h2 id="camp-disparus">Partis et alliances historiques</h2>
      <p>Quelques formations qui ont marqué l'histoire politique du pays.</p>
${disparus.map(fiche).join('\n')}` : ''}
      <p>Voir aussi : les <a href="${root}gouvernements/">${ctx.gouvernements.length} gouvernements de la Nouvelle-Calédonie</a> et la <a href="${root}">carte interactive</a> (panneau « Fonctions politiques »).</p>
${portraitsCreditsHtml(partis.flatMap((p) => p.membres || []))}${logosCredits}
    </main>`
  return { path, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* ---------- API pour les développeurs ---------- */
function apiPage(ctx) {
  const { siteUrl } = ctx
  const path = 'api/'
  const root = '../'
  const title = `API des données pour les développeurs · ${SITE_NAME}`
  const description = `API libre et sans clé de ${SITE_NAME} : événements, personnages, communes, tribus, aires coutumières, provinces et glossaire en fichiers JSON.`
  const crumbs = [['Accueil', ''], ['API', path]]
  const base = siteUrl + API_ROOT
  const ld = graph(
    ctx,
    {
      '@type': 'Dataset',
      '@id': siteUrl + path,
      url: siteUrl + path,
      name: "Données de l'histoire de la Nouvelle-Calédonie – Kanaky (CI ROIKO)",
      description,
      inLanguage: 'fr',
      isAccessibleForFree: true,
      isPartOf: { '@id': siteUrl + '#website' },
      publisher: ORG(siteUrl),
      spatialCoverage: { '@id': ncId(siteUrl) },
      distribution: API_RESOURCES.map(([file]) => ({ '@type': 'DataDownload', encodingFormat: file.endsWith('.geojson') ? 'application/geo+json' : 'application/json', contentUrl: base + file })),
    },
    breadcrumbLd(siteUrl, crumbs),
  )
  // Exemple réel : un événement court de la base, tel qu'il est publié.
  const sample = apiFiles(ctx, apiPaths).find((f) => f.fileName.endsWith('evenements.json'))
  const events = JSON.parse(sample.source)
  const example = events.filter((e) => e.texte && e.texte.length < 260 && e.images?.length && e.sources?.length && e.commune).at(0) || events[0]
  const row = ([file, desc, count]) => `<tr><th scope="row"><a href="${esc(base + file)}"><code>${esc(file)}</code></a></th><td>${esc(desc)}</td><td>${count(ctx)}</td></tr>`
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>API des données</h1>
      <p>Les données de ${SITE_NAME} (événements, personnages, communes, tribus, aires coutumières, provinces, fonctions politiques, gouvernements, membres du congrès, partis politiques, glossaire) sont publiées en fichiers JSON, pour que d'autres développeurs puissent les réutiliser dans leurs sites, applications ou travaux de recherche.</p>
      <ul>
        <li><strong>Sans clé ni inscription.</strong> Les fichiers sont publics et statiques : il suffit de les télécharger. Il n'y a donc pas de clé à générer, ni de quota par clé.</li>
        <li><strong>Toujours à jour.</strong> Les fichiers sont produits à partir de la base du site à chaque publication : ils contiennent exactement ce qu'affiche la carte.</li>
        <li><strong>Utilisable depuis un autre site.</strong> Les fichiers sont servis avec l'en-tête <code>Access-Control-Allow-Origin: *</code> : un script d'une autre origine peut les lire directement.</li>
        <li><strong>Lecture seule.</strong> Pour proposer une correction ou un ajout, utilisez le bouton « Ajouter un événement » de la carte ou <a href="${REPO_ISSUES}">ouvrez un signalement</a>.</li>
      </ul>

      <h2>Point d'entrée</h2>
      <p><a href="${esc(base)}index.json"><code>${esc(base)}index.json</code></a> liste les ressources, leur adresse et leur nombre d'éléments.</p>

      <h2>Ressources</h2>
      <table class="pop-table api-table">
        <caption>Fichiers de l'API (version ${esc(API_ROOT.split('/')[1])}), sous ${esc(base)}</caption>
        <thead><tr><th scope="col">Fichier</th><th scope="col">Contenu</th><th scope="col">Éléments</th></tr></thead>
        <tbody>${API_RESOURCES.map(row).join('')}</tbody>
      </table>

      <h2>Exemples</h2>
      <h3>JavaScript (navigateur ou Node.js)</h3>
      <pre><code>const reponse = await fetch('${esc(base)}evenements.json')
const evenements = await reponse.json()
// Événements de 1878, avec leur page
const annee = evenements.filter((e) =&gt; e.date.startsWith('1878'))
console.log(annee.map((e) =&gt; \`\${e.date_texte} : \${e.titre} (\${e.page})\`))</code></pre>
      <h3>Python</h3>
      <pre><code>import json, urllib.request

with urllib.request.urlopen('${esc(base)}tribus.json') as r:
    tribus = json.load(r)
print(len(tribus), 'tribus')
print([t['nom'] for t in tribus if t.get('commune') == 'hienghene'])</code></pre>
      <h3>Ligne de commande</h3>
      <pre><code>curl -s ${esc(base)}glossaire.json</code></pre>

      <h2>Exemple d'événement</h2>
      <p>« ${esc(example.titre)} », tel qu'il figure dans <code>evenements.json</code> :</p>
      <pre><code>${esc(JSON.stringify(example, null, 2))}</code></pre>

      <h2>Conventions</h2>
      <ul>
        <li><strong>Identifiants</strong> (<code>id</code>) : stables, ce sont aussi ceux des adresses des pages (<code>evenements/&lt;id&gt;/</code>, <code>communes/&lt;id&gt;/</code>…). Les champs <code>commune</code>, <code>tribus</code>, <code>personnages</code>, <code>evenement</code>, <code>categorie</code>, <code>periode</code> et <code>termes</code> renvoient aux identifiants des autres fichiers.</li>
        <li><strong>Dates</strong> : <code>AAAA-MM-JJ</code>, <code>AAAA-MM</code> ou <code>AAAA</code> selon la précision connue (années négatives avant notre ère) ; <code>date_texte</code> est la date en clair, en français.</li>
        <li><strong>Coordonnées</strong> : latitude et longitude en degrés décimaux (WGS 84).</li>
        <li><strong>Textes</strong> (<code>texte</code>, <code>biographie</code>) : <code>**…**</code> marque le gras (noms propres, intertitres), une ligne commençant par « - » est un élément de liste, une ligne vide sépare les paragraphes.</li>
        <li><strong>Champs absents</strong> : un champ sans valeur est omis plutôt que vide.</li>
        <li><strong>Versions</strong> : les noms et le sens des champs ne changent pas dans <code>${esc(API_ROOT)}</code> ; de nouveaux champs peuvent s'ajouter. Un changement incompatible passerait par une nouvelle version, publiée à côté de l'ancienne.</li>
      </ul>

      <h2>Réutilisation et sources</h2>
      <ul>
        <li>Citez ${SITE_NAME} (<a href="${esc(siteUrl)}">${esc(siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a>) et, pour chaque événement, les sources indiquées dans le champ <code>sources</code>.</li>
        <li>Les images restent sous la licence de leur source : voir les champs <code>credit</code> et <code>source</code> de chaque image et de chaque portrait.</li>
        <li>Contours des communes : Gouvernement de la Nouvelle-Calédonie, Géorep, Licence Ouverte. Recensements : ISEE et sources indiquées dans <code>recensements.json</code>.</li>
        <li>Le texte d'histoire des communes, repris de Wikipédia, n'est pas inclus : le champ <code>wikipedia</code> renvoie à l'article.</li>
      </ul>
    </main>`
  return { path, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* ---------- Chronologie ---------- */
// Introduction de chaque grande période de la chronologie (périodes de la base, table « periods »).
const PERIOD_INTROS = {
  pre: "Les navigateurs austronésiens porteurs de la culture Lapita peuplent l'archipel il y a environ 3 000 ans ; leurs descendants, les Kanak, s'organisent en clans et en chefferies.",
  contacts: "De l'arrivée de James Cook à Balade en 1774 à la prise de possession de 1853 : navigateurs, santaliers, baleiniers et missionnaires protestants et catholiques.",
  colonie: "Après la prise de possession par la France en 1853 : colonisation agricole et minière, bagne, cantonnement des Kanak dans des réserves, guerre de 1878 et régime de l'indigénat.",
  guerres: "Calédoniens et Kanak dans les deux guerres mondiales, guerre de 1917 dans le Nord, ralliement à la France libre et présence américaine dans le Pacifique.",
  emancip: "L'abolition de l'indigénat en 1946 ouvre la citoyenneté aux Kanak : naissance des partis politiques, boom du nickel et montée de la revendication d'indépendance.",
  evenements: "De 1984 à 1988, les « Événements » : boycott des élections, affrontements, Hienghène, Ouvéa, jusqu'à la poignée de main des accords de Matignon.",
  accords: "Des accords de Matignon-Oudinot (1988) à l'accord de Nouméa (1998) : provinces, rééquilibrage, transferts de compétences et citoyenneté calédonienne.",
  referendums: "Les trois référendums d'autodétermination (2018, 2020, 2021), la révolte de 2024 et les discussions sur l'avenir institutionnel, dont le projet de Bougival.",
}
const periodRange = (p) => (p.to == null ? `depuis ${yearText(Math.floor(p.from))}` : `${yearText(Math.floor(p.from))} – ${Math.floor(p.to)}`)

function chronologyPage(ctx) {
  const { siteUrl, events } = ctx
  const path = 'evenements/'
  const root = '../'
  const title = "Chronologie de l'histoire de la Nouvelle-Calédonie – Kanaky"
  const description =
    "La chronologie complète de l'histoire de la Nouvelle-Calédonie : peuplement kanak, colonisation, bagne, Événements, accords de Matignon et de Nouméa, Bougival."
  const crumbs = [['Accueil', ''], ['Chronologie', path]]
  const lastmod = latest([...ctx.dates.events.values()])
  const ld = graph(
    ctx,
    {
      '@type': 'CollectionPage',
      '@id': siteUrl + path,
      url: siteUrl + path,
      name: title,
      description,
      inLanguage: 'fr',
      isPartOf: { '@id': siteUrl + '#website' },
      publisher: ORG(siteUrl),
      ...(lastmod && { dateModified: lastmod }),
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: events.length,
        itemListElement: events.map((e, i) => ({ '@type': 'ListItem', position: i + 1, url: siteUrl + eventPath(e.id), name: e.title })),
      },
    },
    breadcrumbLd(siteUrl, crumbs),
  )
  // Périodes (H2), puis années (H3). Une année partagée entre deux périodes (1988) apparaît dans les deux ;
  // l'ancre « annee-AAAA » (liens des fiches) va à sa première apparition.
  const periods = ctx.periods.length ? ctx.periods : [{ id: 'tout', name: 'Tous les événements', from: -Infinity, to: null }]
  const periodOf = (e) => periods.find((p) => e.t >= p.from && (p.to == null || e.t < p.to)) || periods.at(-1)
  const anchors = new Set()
  const yearBlock = (y, list) => {
    const id = anchors.has(y) ? `annee-${y}-suite` : `annee-${y}`
    anchors.add(y)
    return `        <section aria-labelledby="${id}">
          <h3 id="${id}" class="annee">${yearText(y)}</h3>
          <ul class="years">${list
            .map((e) => `<li><a href="${encodeURIComponent(e.id)}/">${esc(e.title)}</a> <small>${esc(e.dateText)} · ${esc(e.place)}</small></li>`)
            .join('')}</ul>
        </section>`
  }
  const blocks = periods
    .map((p) => {
      const list = events.filter((e) => periodOf(e) === p)
      if (!list.length) return ''
      const byYear = new Map()
      for (const e of list) byYear.set(e.year, [...(byYear.get(e.year) || []), e])
      return `      <section aria-labelledby="periode-${esc(p.id)}">
        <h2 id="periode-${esc(p.id)}">${PERIOD_PAGES[p.id] ? `<a href="${root}${periodPath(p)}">${esc(p.name)}</a>` : esc(p.name)} <small class="muted">(${periodRange(p)})</small></h2>
        ${PERIOD_INTROS[p.id] ? `<p>${esc(PERIOD_INTROS[p.id])} <small class="muted">(${plural(list.length, 'événement', 'événements')})</small></p>` : ''}
${[...byYear].map(([y, l]) => yearBlock(y, l)).join('\n')}
      </section>`
    })
    .filter(Boolean)
  const toc = periods
    .filter((p) => events.some((e) => periodOf(e) === p))
    .map((p) => `<li><a href="#periode-${esc(p.id)}">${esc(p.name)}</a> <small class="muted">${periodRange(p)}</small></li>`)
    .join('')
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>${esc(title)}</h1>
      <p>Les ${events.length} événements historiques de la Nouvelle-Calédonie – Kanaky, classés par grande période puis par année, des premiers peuplements austronésiens aux accords de Matignon, de Nouméa et de Bougival. Chaque événement a sa fiche, avec ses sources ; la <a href="${root}">carte interactive</a> les situe sur leur lieu.</p>
      <p>Voir aussi : <a href="${root}comprendre/">comprendre l'histoire du pays, période par période</a> · <a href="${root}communes/">l'histoire des ${ctx.communes.length} communes et de leurs tribus</a> · <a href="${root}personnages/">les personnages marquants</a>.</p>
      <nav aria-label="Périodes de la chronologie"><ul class="years">${toc}</ul></nav>
${blocks.join('\n')}
    </main>`
  return { path, lastmod, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* ---------- Communes ---------- */
// Ligne courte terminée par un point (« Époque précoloniale. ») : intertitre, comme sur la carte.
// Noms de personnes **en gras** dans les textes des fiches
const historyLine = (p) => (p.length < 70 && /^[^.]+\.$/.test(p) ? `<h3>${esc(p.slice(0, -1))}</h3>` : `<p>${boldHtml(p)}</p>`)

// Nom kanak d'une commune : source (« libellé|adresse ») et mention dans les listes
const nomKanakSourceOf = (c) => {
  const [label, url] = c.nomKanakSource.split('|')
  return { label: `Nom kanak (${c.nomKanak}) : ${label}`, url }
}
const kanakOf = (c) => (c.nomKanak ? ` <span class="muted">(${esc(c.nomKanak)})</span>` : '')
function communePage(ctx, c) {
  const { siteUrl } = ctx
  const path = communePath(c.id)
  const root = '../../'
  const tribus = ctx.tribusOf(c.id)
  const events = ctx.eventsOf(c.id)
  const histoire = c.histoireManuelle || c.histoire
  const province = ctx.provinceByKey.get(c.province)
  const aire = ctx.aireByName.get(c.aire)
  // Description rédigée à partir des données (pas la première phrase de Wikipédia, qui commence parfois
  // par une prononciation) : province, aire, nombres d'événements et de tribus.
  const counts = [events.length && plural(events.length, 'événement', 'événements'), tribus.length && plural(tribus.length, 'tribu', 'tribus')].filter(Boolean)
  const description = [
    `Histoire ${deCommune(c.nom)}, ${provinceName(c.province)} (aire ${c.aire})${counts.length ? ` : ${counts.join(', ')} et lieux historiques` : ''}, sur la carte de la Nouvelle-Calédonie.`,
    `Histoire ${deCommune(c.nom)}, ${provinceName(c.province)}${counts.length ? ` : ${counts.join(', ')}` : ''}, sur la carte de la Nouvelle-Calédonie.`,
  ].find((d) => d.length <= 160)
  const modified = latest([ctx.dates.communes.get(c.id), ...tribus.map((t) => ctx.dates.tribus.get(t.id))])
  const crumbs = [['Accueil', ''], ['Communes et tribus', 'communes/'], [c.nom, path]]
  const ld = graph(
    ctx,
    {
      '@type': 'WebPage',
      '@id': siteUrl + path,
      url: siteUrl + path,
      name: `Histoire ${deCommune(c.nom)}`,
      description,
      inLanguage: 'fr',
      isPartOf: { '@id': siteUrl + '#website' },
      publisher: ORG(siteUrl),
      ...(modified && { dateModified: modified }),
      about: { '@id': siteUrl + path + '#lieu' },
    },
    {
      '@type': 'AdministrativeArea',
      '@id': siteUrl + path + '#lieu',
      name: c.nom,
      description,
      ...(c.nomKanak && { alternateName: c.nomKanak }),
      ...(c.coords && { geo: geoLd(c.coords) }),
      ...(c.image && { image: absolute(siteUrl, c.image.url) }),
      ...(c.wikipedia && { sameAs: c.wikipedia }),
      containedInPlace: province
        ? { '@type': 'AdministrativeArea', '@id': siteUrl + provincePath(province) + '#lieu', name: province.nom, url: siteUrl + provincePath(province) }
        : { '@type': 'AdministrativeArea', name: provinceName(c.province) },
      containsPlace: tribus.map((t) => ({ '@type': 'Place', name: t.nom, url: siteUrl + tribuPath(t, c.id) })),
    },
    breadcrumbLd(siteUrl, crumbs),
  )
  const tribuItem = (t) => {
    const local = t.nomLocal && t.nomLocal !== t.nom ? ` <span class="muted">(${esc(t.nomLocal)})</span>` : ''
    const name = tribuHasPage(t) ? `<a href="${root}${tribuPath(t)}">${esc(t.nom)}</a>` : `<strong>${esc(t.nom)}</strong>`
    const chef = t.chefs?.at(-1)
    const chefTxt = chef ? `<br /><small class="muted">${chef.acte === 'cessation' ? `Fin de fonction du chef ${esc(chef.nom)} (${esc(chef.deliberation)})` : `Chef : ${esc(chef.nom)} (${esc(chef.deliberation)} du Sénat coutumier)`}</small>` : ''
    return `<li id="${esc(t.id)}">${name}${local} · <a href="${root}#tribu=${encodeURIComponent(t.id)}">sur la carte</a>${chefTxt}</li>`
  }
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <article>
        <h1>Histoire ${esc(deCommune(c.nom))}</h1>
        <dl class="meta">
          ${c.nomKanak ? `<div><dt>Nom kanak</dt><dd>${esc(c.nomKanak)}</dd></div>` : ''}
          <div><dt>Province</dt><dd>${province ? `<a href="${root}${provincePath(province)}">${esc(province.nom)}</a>` : esc(provinceName(c.province))}</dd></div>
          <div><dt>Aire coutumière</dt><dd>${aire ? `<a href="${root}${airePath(aire)}">${esc(c.aire)}</a>` : esc(c.aire)}</dd></div>
          <div><dt>Tribus</dt><dd>${tribus.length}</dd></div>
          <div><dt>Événements</dt><dd>${events.length}</dd></div>
          ${maireActuel(c.maires) ? `<div><dt>Maire</dt><dd>${drapeauElu(ROOT2, maireActuel(c.maires).nom, [maireActuel(c.maires).parti], anneeDuMandat(maireActuel(c.maires)))}${nameHtml(maireActuel(c.maires).nom, { wikipedia: maireActuel(c.maires).wikipedia })}</dd></div>` : ''}
          ${populationMeta(c.populations)}
          ${superficieMeta(c.superficie)}
        </dl>
${c.image ? figure(ctx, root, c.image, c.image.alt || c.nom, true) : ''}
        ${lines(c.resume).map((p) => `<p>${boldHtml(p)}</p>`).join('\n        ')}
        <a class="cta" href="${root}#commune=${encodeURIComponent(c.id)}">Voir ${esc(c.nom)} sur la carte interactive</a>
${populationHtml(c.populations, 'commune', c.id === 'poya' ? 'Poya est partagée entre la province Nord et la province Sud (décret du 26 avril 1989).' : '')}
${mairesHtml(c.maires)}
${chefsHtml('Grande chefferie', c.grandsChefs)}
${histoire ? `      <h2>Histoire</h2>\n        ${lines(histoire).map(historyLine).join('\n        ')}` : ''}
${section(`Événements ${esc(aCommune(c.nom))}`, events, (e) => eventItem(root, e))}
${section(`Les ${tribus.length} tribus ${esc(deCommune(c.nom))}`, tribus, tribuItem, ' class="columns"')}
${section('Sources et pour aller plus loin', [...(c.wikipedia ? [{ label: `${c.nom} sur Wikipédia`, url: c.wikipedia }] : []), ...(c.nomKanakSource ? [nomKanakSourceOf(c)] : []), ...(c.sources || [])], (s) => sourceItem(s, s.label))}
        ${c.wikipedia ? `<p class="muted"><small>Présentation et histoire extraites de l'article Wikipédia, sous licence <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.fr" rel="noopener noreferrer license">CC BY-SA 4.0</a>.</small></p>` : ''}
      </article>
    </main>`
  const title = fitTitle(`Histoire ${deCommune(c.nom)} (Nouvelle-Calédonie) : tribus, événements`, `Histoire ${deCommune(c.nom)} (Nouvelle-Calédonie)`, `Histoire ${deCommune(c.nom)}`)
  return {
    path,
    lastmod: modified,
    images: c.image && !isLink(c.image.url) ? [c.image.url] : [],
    source: page({ siteUrl, path, title, description, image: c.image?.url || OG_IMAGE, body, ld }),
  }
}

function communesIndexPage(ctx) {
  const { siteUrl, communes } = ctx
  const path = 'communes/'
  const root = '../'
  const title = 'Tribus, communes et aires coutumières de Kanaky – carte'
  const description = `Les ${ctx.tribus.length} tribus, ${communes.length} communes et ${ctx.aireCount} aires coutumières de la Nouvelle-Calédonie – Kanaky, par province, avec l'histoire et les événements de chaque lieu.`
  const crumbs = [['Accueil', ''], ['Communes et tribus', path]]
  const lastmod = latest([...ctx.dates.communes.values(), ...ctx.dates.tribus.values()])
  const byProvince = new Map()
  for (const c of communes) byProvince.set(c.province, [...(byProvince.get(c.province) || []), c])
  const ld = graph(
    ctx,
    {
      '@type': 'CollectionPage',
      '@id': siteUrl + path,
      url: siteUrl + path,
      name: 'Tribus, communes et aires coutumières de Nouvelle-Calédonie – Kanaky',
      description,
      inLanguage: 'fr',
      isPartOf: { '@id': siteUrl + '#website' },
      publisher: ORG(siteUrl),
      ...(lastmod && { dateModified: lastmod }),
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: communes.length,
        itemListElement: communes.map((c, i) => ({ '@type': 'ListItem', position: i + 1, url: siteUrl + communePath(c.id), name: c.nom })),
      },
    },
    breadcrumbLd(siteUrl, crumbs),
  )
  const withHistory = ctx.tribus.filter(tribuHasPage).sort((a, b) => byName(a.nom, b.nom))
  const sections = [...byProvince]
    .sort(([a], [b]) => byName(a, b))
    .map(
      ([province, list]) => `      <section aria-labelledby="province-${norm(province).replace(/\s+/g, '-')}">
        <h2 id="province-${norm(province).replace(/\s+/g, '-')}">${esc(provinceName(province))}</h2>
        <ul class="years">${list
          .map(
            (c) =>
              `<li><a href="${encodeURIComponent(c.id)}/">${esc(c.nom)}</a>${kanakOf(c)} <small>aire ${esc(c.aire)} · ${ctx.tribusOf(c.id).length} tribus · ${ctx.eventsOf(c.id).length} événements</small></li>`,
          )
          .join('')}</ul>
      </section>`,
    )
    .join('\n')
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>Tribus, communes et aires coutumières de Nouvelle-Calédonie – Kanaky</h1>
      <p>Les ${communes.length} communes du pays, réparties dans les trois provinces et les ${ctx.aireCount} aires coutumières, avec leurs ${ctx.tribus.length} tribus et les événements historiques qui s'y sont déroulés. La <a href="${root}">carte interactive</a> les situe toutes.</p>
${sections}
${section("Tribus dont l'histoire est racontée", withHistory, (t) => `<li><a href="${root}${tribuPath(t)}">${esc(t.nom)}</a> <small class="muted">${esc(t.commune)}</small></li>`, ' class="columns"')}
    </main>`
  return { path, lastmod, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* ---------- Tribus (celles dont l'histoire est connue) ---------- */
function tribuPage(ctx, t) {
  const { siteUrl } = ctx
  const path = tribuPath(t)
  const root = '../../'
  const modified = ctx.dates.tribus.get(t.id)
  const label = ctx.tribuLabel(t) // nom, distingué de ses homonymes de la même commune
  const crumbs = [['Accueil', ''], ['Communes et tribus', 'communes/'], [t.commune, communePath(t.communeId)], [t.nom, path]]
  const linked = new Set(t.evenementsLies || [])
  const events = ctx.events.filter((e) => linked.has(e.id))
  // Description : la tribu, sa commune et son aire, puis ses événements (du premier au dernier) ou ses origines.
  const local = t.nomLocal && norm(t.nomLocal) !== norm(t.nom) ? ` (${t.nomLocal})` : ''
  const head = `Histoire de la tribu de ${t.nom}${local}, à ${t.commune} (aire ${t.aire})`
  const [first, last] = [events[0], events.at(-1)]
  const quoted = (e) => `« ${e.title} » (${yearText(e.year)})`
  const eventsText = !events.length
    ? []
    : events.length === 1
      ? [`${head} : ${quoted(first)}.`]
      : [
          `${head} : ${events.length} événements, de ${quoted(first)} à ${quoted(last)}.`,
          `${head} : ${events.length} événements, de ${yearText(first.year)} à ${yearText(last.year)}, dont ${quoted(first)}.`,
          `${head} : ${events.length} événements, de ${yearText(first.year)} à ${yearText(last.year)}.`,
        ]
  const manual = t.evenements?.length ? [`${head} : ${plural(t.evenements.length, 'événement marquant', 'événements marquants')}, de ${t.evenements[0].date} à ${t.evenements.at(-1).date}.`] : []
  const description =
    [...eventsText, ...manual].find((d) => d.length <= 160) ||
    summary(t.origines ? `${head}. ${plain(t.origines)}` : `${head}, Nouvelle-Calédonie – Kanaky.`, 160)
  const ld = graph(
    ctx,
    {
      '@type': 'WebPage',
      '@id': siteUrl + path,
      url: siteUrl + path,
      name: `Tribu de ${t.nom}`,
      description,
      inLanguage: 'fr',
      isPartOf: { '@id': siteUrl + '#website' },
      publisher: ORG(siteUrl),
      ...(modified && { dateModified: modified }),
      about: { '@id': siteUrl + path + '#lieu' },
    },
    {
      '@type': 'Place',
      '@id': siteUrl + path + '#lieu',
      name: t.nom,
      ...(t.nomLocal && t.nomLocal !== t.nom && { alternateName: t.nomLocal }),
      description,
      ...(t.coords && { geo: geoLd(t.coords) }),
      containedInPlace: { '@id': siteUrl + communePath(t.communeId) + '#lieu' },
    },
    breadcrumbLd(siteUrl, crumbs),
  )
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <article>
        <h1>Tribu de ${esc(t.nom)}</h1>
        <dl class="meta">
          ${t.nomLocal && t.nomLocal !== t.nom ? `<div><dt>Nom en langue</dt><dd>${esc(t.nomLocal)}</dd></div>` : ''}
          <div><dt>Commune</dt><dd><a href="${root}${communePath(t.communeId)}">${esc(t.commune)}</a></dd></div>
          <div><dt>Aire coutumière</dt><dd>${ctx.aireByName.has(t.aire) ? `<a href="${root}${airePath(ctx.aireByName.get(t.aire))}">${esc(t.aire)}</a>` : esc(t.aire)}</dd></div>
          ${t.ile ? `<div><dt>Île</dt><dd>${esc(t.ile)}</dd></div>` : ''}
        </dl>
${chefsHtml('Chefferie', t.chefs)}
${t.origines ? `      <h2>Origines</h2>\n        ${lines(t.origines).map((p) => `<p>${boldHtml(p)}</p>`).join('\n        ')}` : ''}
${section('Événements marquants', t.evenements, (x) => `<li><strong>${esc(x.date)}</strong> : ${boldHtml(x.texte)}</li>`)}
        <a class="cta" href="${root}#tribu=${encodeURIComponent(t.id)}">Voir la tribu de ${esc(t.nom)} sur la carte interactive</a>
${section(`Histoire de la tribu de ${esc(t.nom)}`, events, (e) => eventItem(root, e))}
${section('Sources', t.sources, (s) => sourceItem(s, s.label))}
        <p>Les autres tribus de la commune sont présentées sur la page <a href="${root}${communePath(t.communeId)}">${esc(t.commune)}</a>.</p>
      </article>
    </main>`
  const title = fitTitle(`Tribu de ${label} (${t.commune}) : histoire et événements`, `Tribu de ${label} (${t.commune}) : histoire`, `Tribu de ${label} (${t.commune})`)
  return { path, lastmod: modified, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* ---------- Personnages ---------- */
const period = (p) => (p.debut === p.fin ? String(p.debut) : `${p.debut}–${p.fin}`)

function personnagePage(ctx, p) {
  const { siteUrl } = ctx
  const path = personnagePath(p.id)
  const root = '../../'
  const event = p.eventId && ctx.eventById.get(p.eventId)
  const description = summary(plain(p.legende) || `${p.nom}, personnage marquant de l'histoire de la Nouvelle-Calédonie – Kanaky (${period(p)}).`)
  const crumbs = [['Accueil', ''], ['Personnages', 'personnages/'], [p.nom, path]]
  // Tout ce que le site sait de la personne : fonctions occupées et événements où elle est nommée.
  const nameRe = new RegExp(wordRe(norm(p.nom)).source) // sans « g » : test() sans état
  const sameName = (m) => (p.wikipedia && m.wikipedia ? m.wikipedia === p.wikipedia : norm(m.nom) === norm(p.nom))
  const roles = ctx.fonctions.flatMap((f) => f.mandats.filter(sameName).map((m) => ({ fonction: f.nom, ...m })))
  const mentions = ctx.events.filter((e) => e.id === p.eventId || nameRe.test(norm(`${e.title} ${e.description}`)))
  const roleItem = (m) =>
    `<li>${esc(m.fonction)}${m.precision ? ` (${esc(m.precision)})` : ''} <small class="muted">${esc(formatEventDate({ date: m.debut, endDate: m.fin || null }))}${m.fin ? '' : ' · en fonction'}</small></li>`
  const ld = graph(
    ctx,
    {
      '@type': 'ProfilePage',
      '@id': siteUrl + path,
      url: siteUrl + path,
      name: p.nom,
      description,
      inLanguage: 'fr',
      isPartOf: { '@id': siteUrl + '#website' },
      publisher: ORG(siteUrl),
      mainEntity: {
        '@type': 'Person',
        '@id': siteUrl + path + '#personne',
        name: p.nom,
        description,
        image: absolute(siteUrl, p.image),
        ...(p.wikipedia && { sameAs: [p.wikipedia] }),
        ...(event && { subjectOf: { '@id': siteUrl + eventPath(event.id) + '#article' } }),
      },
    },
    breadcrumbLd(siteUrl, crumbs),
  )
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <article>
        <h1>${esc(p.nom)}</h1>
        <dl class="meta">
          <div><dt>Sur la carte</dt><dd>${esc(period(p))}</dd></div>
          ${event ? `<div><dt>Événement</dt><dd><a href="${root}${eventPath(event.id)}">${esc(event.title)}</a></dd></div>` : ''}
          ${p.wikipedia ? `<div><dt>Wikipédia</dt><dd><a href="${esc(p.wikipedia)}" rel="noopener noreferrer">${esc(p.nom)}</a></dd></div>` : ''}
        </dl>
${figure(ctx, root, { url: p.image, credit: p.credit }, p.nom, true, 'portrait')}
        ${richText(p.legende, { self: p.id })}
${section('Fonctions occupées', roles, roleItem)}
${section('Événements liés', mentions, (e) => eventItem(root, e))}
        <a class="cta" href="${root}${event ? `#evenement=${encodeURIComponent(event.id)}` : ''}">${event ? `Voir « ${esc(event.title)} » sur la carte interactive` : 'Ouvrir la carte interactive'}</a>
      </article>
    </main>`
  const title = fitTitle(`${p.nom} (${period(p)}) – Nouvelle-Calédonie`, `${p.nom} (${period(p)}) · ${SITE_NAME}`, `${p.nom} (${period(p)})`, p.nom)
  return {
    path,
    images: isLink(p.image) ? [] : [p.image],
    source: page({ siteUrl, path, title, description, image: p.image || OG_IMAGE, type: 'profile', body, ld }),
  }
}

function personnagesIndexPage(ctx) {
  const { siteUrl, personnages } = ctx
  const path = 'personnages/'
  const root = '../'
  const title = "Personnages de l'histoire de la Nouvelle-Calédonie – Kanaky"
  const description = `${personnages.length} figures de l'histoire de la Nouvelle-Calédonie – Kanaky, de la colonisation à aujourd'hui : biographies et événements liés.`
  const crumbs = [['Accueil', ''], ['Personnages', path]]
  const ld = graph(
    ctx,
    {
      '@type': 'CollectionPage',
      '@id': siteUrl + path,
      url: siteUrl + path,
      name: "Personnages marquants de l'histoire de la Nouvelle-Calédonie – Kanaky",
      description,
      inLanguage: 'fr',
      isPartOf: { '@id': siteUrl + '#website' },
      publisher: ORG(siteUrl),
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: personnages.length,
        itemListElement: personnages.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: siteUrl + personnagePath(p.id), name: p.nom })),
      },
    },
    breadcrumbLd(siteUrl, crumbs),
  )
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>Personnages marquants</h1>
      <p>Sur la <a href="${root}">carte interactive</a>, chaque année a son personnage marquant. Voici leurs biographies, dans l'ordre chronologique.</p>
      <ul class="years">${personnages
        .map((p) => `<li><a href="${encodeURIComponent(p.id)}/">${esc(p.nom)}</a> <small>${esc(period(p))}</small></li>`)
        .join('')}</ul>
    </main>`
  return { path, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* ---------- Déclaration d'accessibilité (RGAA 4.1.2) ---------- */
const REPO_ISSUES = 'https://github.com/johnwaia/nouvelle-caledonie-histoire/issues'
function accessibilityPage(ctx) {
  const { siteUrl } = ctx
  const path = 'accessibilite/'
  const root = '../'
  const title = `Déclaration d'accessibilité · ${SITE_NAME}`
  const description = `Déclaration d'accessibilité de ${SITE_NAME} au regard du RGAA 4.1.2 : état de conformité, mesures prises, contenus non accessibles et voies de recours.`
  const crumbs = [['Accueil', ''], ['Accessibilité', path]]
  const ld = graph(
    ctx,
    { '@type': 'WebPage', '@id': siteUrl + path, url: siteUrl + path, name: "Déclaration d'accessibilité", description, inLanguage: 'fr', isPartOf: { '@id': siteUrl + '#website' } },
    breadcrumbLd(siteUrl, crumbs),
  )
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>Déclaration d'accessibilité</h1>
      <p>${SITE_NAME} s'engage à rendre son site accessible à toutes et à tous, conformément au référentiel général d'amélioration de l'accessibilité (RGAA), version 4.1.2.</p>
      <p>Cette déclaration s'applique au site ${esc(siteUrl)} : la carte interactive et les pages de la chronologie, des périodes, des communes, des tribus, des aires coutumières, des provinces, des personnages, ainsi que les pages « Comprendre », « Ressources pédagogiques », « Glossaire » et « API ».</p>

      <h2>État de conformité</h2>
      <p>Le site est <strong>non conforme</strong> au RGAA 4.1.2 : il n'a pas encore fait l'objet d'un audit complet de conformité. Les améliorations listées ci-dessous ont été vérifiées, sans évaluation de l'ensemble des 106 critères.</p>

      <h2>Mesures prises</h2>
      <ul>
        <li>Langue de chaque page déclarée (français) et titre de page explicite.</li>
        <li>Lien d'évitement « Aller au contenu » en tête des pages, visible dès qu'il reçoit le focus du clavier.</li>
        <li>Zones de la page structurées : en-tête, navigation principale, fil d'Ariane, contenu principal, pied de page.</li>
        <li>Même navigation principale sur la carte interactive et sur les pages statiques (Carte, Chronologie, Comprendre, Communes et tribus, Personnages, Ressources pédagogiques, Glossaire, API, Accessibilité ; sur la carte, aussi « À propos de la carte »), regroupée dans un menu déroulant ouvert par le bouton à trois traits placé à gauche du titre (nommé « Menu » pour les lecteurs d'écran), avec la rubrique courante signalée (trait et soulignement, pas seulement la couleur). Le bouton annonce si le menu est ouvert ou fermé ; sur la carte, les flèches haut et bas (Début, Fin) passent d'une rubrique à l'autre, Échap ferme le menu et rend le focus au bouton, et le menu se ferme quand le focus ou un clic en sort. Sur les pages statiques, sans JavaScript, le menu s'ouvre et se ferme avec Entrée ou Espace sur le bouton.</li>
        <li>Navigation complète au clavier : boutons de l'en-tête, frise des années et des mois, points de la carte (tribus, communes, événements), noms des aires coutumières et des provinces, fiches et formulaires ; focus toujours visible. Entrée ou Espace ouvre la fiche d'un point de la carte. La carte n'a pas de boutons de zoom : une fois la carte sélectionnée au clavier, les touches + et − l'agrandissent ou la réduisent et les flèches la déplacent (ou la molette, le pincement, le double-clic).</li>
        <li>Parcours au clavier raccourci : un lien « Passer les points de la carte » évite les marqueurs ; la frise ne présente qu'une année dans l'ordre de tabulation, les flèches gauche et droite (Début, Fin) passant d'une année à l'autre.</li>
        <li>Points de la carte nommés pour les lecteurs d'écran (titre de l'événement, nom de la tribu ou de la commune) ; leurs infobulles restent affichées au survol de l'infobulle elle-même et se ferment avec Échap.</li>
        <li>Fiches (événement, tribu, commune, aire coutumière, province) se comportant comme de vraies boîtes de dialogue : le reste de la page est inactivé, la tabulation reste dans la fiche, Échap la ferme et le focus revient sur l'élément qui l'avait ouverte.</li>
        <li>Recherche construite comme une liste de suggestions accessible (combobox) : nombre de résultats annoncé, flèches haut et bas pour parcourir, Entrée pour choisir, Échap pour fermer ; champ doté d'une étiquette.</li>
        <li>Changement d'année annoncé aux lecteurs d'écran (année et nombre d'événements sur la carte) ; dans la galerie d'une fiche, le numéro de l'image n'est annoncé qu'après une action de l'utilisateur, et chaque image a son propre texte de remplacement.</li>
        <li>Bouton « Animations » (menu « Carte », rubrique « Mouvements », et panneau « Légendes » de l'en-tête) pour arrêter et relancer la vidéo de l'en-tête, les nuages décoratifs qui traversent la carte, la houle des vagues de la frise lors d'un passage rapide entre plusieurs années, les pulsations des points et les logos animés ; ce choix est mémorisé. Le défilement automatique de la galerie a son propre bouton pause et s'arrête dès que le focus du clavier ou la souris s'y trouve.</li>
        <li>Bouton « Carte » placé en bas à droite de la carte : il indique s'il est ouvert, ses boutons à bascule sont annoncés comme enfoncés ou non (tribus, communes, aires coutumières, provinces, relief, villages et hameaux, mines, groupes économiques, animations), Échap ferme le menu et rend le focus au bouton. Tant qu'un calque est affiché (sauf le relief), les événements de l'année, le personnage et la barre des mois sont masqués ; ils reviennent quand on retire le calque ou qu'on change d'année. Quand l'année est affichée mois par mois, ce bouton est masqué pour alléger la carte ; le réglage « Animations » reste alors disponible dans le panneau « Légendes » de l'en-tête.</li>
        <li>Villages et hameaux, mines et groupes économiques : chaque point (village, hameau, mine, usine, emplacement d'une entreprise) est un bouton accessible au clavier, avec un nom (« Village Ouaco (Kaala-Gomen) », « Mine Poum », « Leader Price (Nouméa) »…), qui ouvre sa fiche comme celle d'une tribu : le focus va au bouton Fermer, reste dans la fiche, et Échap la ferme en rendant le focus au point. Les images ont une alternative textuelle (logo, vue aérienne du lieu) et, dans la fiche d'une entreprise, les autres entreprises du groupe (y compris celles sans emplacement connu) et ses autres emplacements sont des boutons qui ouvrent leur fiche. Dans la fiche d'un village, la commune et les événements qui s'y sont déroulés sont des boutons qui ouvrent leur fiche ; de même pour les événements de la frise dans la fiche d'une tribu. Villages, mines et groupes ne s'affichent pas en même temps, ni avec les tribus ou les communes. Pendant leur affichage, les événements de la frise sont masqués.</li>
        <li>Informations de la carte disponibles aussi en texte : fiche de chaque événement (lieu, date, étapes du chemin parcouru), et pages de la chronologie, des communes, des tribus et des personnages.</li>
        <li>Images décoratives ignorées des lecteurs d'écran ; images d'illustration accompagnées d'un texte de remplacement et de leur crédit.</li>
        <li>Vidéo décorative de l'en-tête : sans son ; elle peut être mise en pause avec le bouton « Animations », et n'est pas lancée si le système demande de réduire les animations ou si l'économiseur de données est actif.</li>
        <li>Animations désactivées lorsque le système demande de réduire les animations.</li>
        <li>Traduction de « CI ROIKO » (« toujours vivant ») affichée au survol ou au focus du clavier ; sur la carte interactive, elle se ferme avec Échap et reste affichée tant que la souris la survole.</li>
        <li>Formulaires de proposition : champs associés à leur étiquette, champs obligatoires signalés par un astérisque expliqué en tête de formulaire, erreurs indiquées sous chaque champ concerné (et reliées à lui pour les lecteurs d'écran) avec un récapitulatif, focus placé sur le premier champ en erreur ; champ « Votre nom ou contact » avec saisie automatique du nom.</li>
        <li>Liens ouvrant un nouvel onglet signalés comme tels ; liens vers Wikipédia nommés d'après la personne concernée.</li>
        <li>Contrastes des années de la frise renforcés ; boutons à bascule annoncés comme enfoncés ou non.</li>
      </ul>

      <h2>Contenus non accessibles</h2>
      <ul>
        <li>Fond de carte : les tuiles fournies par Esri sont des images sans texte de remplacement ; les noms de lieux qu'elles affichent sont repris dans les pages des communes et des tribus.</li>
        <li>Aires coutumières, provinces et tracés des chemins (routes, traversées en bateau) : leur tracé n'est disponible que sur la carte ; les étapes des chemins sont listées dans la fiche de l'événement.</li>
        <li>Relief : image d'ombrage fournie par Esri, sans texte de remplacement ; elle est purement visuelle.</li>
        <li>Certaines images et vidéos proviennent d'autres sites (Wikimedia Commons, YouTube…) : leur accessibilité dépend de ces sites.</li>
        <li>Recensements coloniaux de 1887 à 1951 (panneau « Population ») : leur source est un document PDF tiers, numérisé (J. Malignac, ORSTOM, 1957, consulté via l'Internet Archive), qui n'est pas accessible ; les chiffres utilisés sont repris en texte dans le panneau.</li>
        <li>Pages statiques (chronologie, communes, personnages…) : publiées sans JavaScript, la traduction de « CI ROIKO » affichée au survol ou au focus du lien ne peut pas y être fermée avec Échap (elle disparaît dès que le pointeur ou le focus quitte le lien).</li>
      </ul>

      <h2>Établissement de cette déclaration</h2>
      <p>Déclaration établie le 9 décembre 2026, après vérification par l'équipe du site (navigateur Chrome, navigation au clavier seul, mouvements réduits).</p>

      <h2>Retour d'information et contact</h2>
      <p>Si vous ne parvenez pas à accéder à un contenu ou à un service, signalez-le pour être orienté vers une alternative accessible ou obtenir le contenu sous une autre forme : <a href="${REPO_ISSUES}">ouvrir un signalement</a>, ou utilisez le bouton « Proposer un événement » de la carte interactive.</p>

      <h2>Voies de recours</h2>
      <p>Si vous constatez un défaut d'accessibilité qui vous empêche d'accéder à un contenu ou à un service, que vous l'avez signalé et que vous n'avez pas obtenu de réponse satisfaisante, vous pouvez :</p>
      <ul>
        <li>écrire un message au <a href="https://formulaire.defenseurdesdroits.fr/">Défenseur des droits</a> ;</li>
        <li>contacter <a href="https://www.defenseurdesdroits.fr/carte-des-delegues">le délégué du Défenseur des droits</a> de votre région ;</li>
        <li>envoyer un courrier (gratuit, sans timbre) : Défenseur des droits, Libre réponse 71120, 75342 Paris CEDEX 07.</li>
      </ul>
    </main>`
  return { path, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* ---------- Pages de synthèse : périodes, aires coutumières, provinces, thème, comprendre, ressources ---------- */
// La Nouvelle-Calédonie, sujet du site : un seul nœud, relié à Wikidata et à Wikipédia.
const WIKIDATA_NC = 'https://www.wikidata.org/wiki/Q33788'
const WIKIPEDIA_NC = 'https://fr.wikipedia.org/wiki/Nouvelle-Cal%C3%A9donie'
const ncId = (siteUrl) => siteUrl + '#nouvelle-caledonie'
const ncPlaceLd = (siteUrl) => ({ '@type': 'Place', '@id': ncId(siteUrl), name: 'Nouvelle-Calédonie', alternateName: 'Kanaky', sameAs: [WIKIDATA_NC, WIKIPEDIA_NC] })

// Page de collection (index, période, thème) : liste ordonnée de liens.
function collectionLd(ctx, { path, name, description, lastmod, items, about, extra = {} }) {
  const { siteUrl } = ctx
  return {
    '@type': 'CollectionPage',
    '@id': siteUrl + path,
    url: siteUrl + path,
    name,
    description,
    inLanguage: 'fr',
    isPartOf: { '@id': siteUrl + '#website' },
    publisher: ORG(siteUrl),
    ...(lastmod && { dateModified: lastmod }),
    ...(about && { about }),
    ...extra,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: items.length,
      itemListElement: items.map(([url, label], i) => ({ '@type': 'ListItem', position: i + 1, url: siteUrl + url, name: label })),
    },
  }
}
const eventLine = (root, e) => `<li><a href="${root}${eventPath(e.id)}">${esc(e.title)}</a> <small class="muted">${esc(e.dateText)} · ${esc(e.place)}</small></li>`
const eventsLastmod = (ctx, events) => latest(events.map((e) => ctx.dates.events.get(e.id)))
const byTime = (a, b) => a.t - b.t || a.position - b.position
const listText = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : names[0] || '')
// Description : la première qui tient en 160 caractères.
const fitDescription = (...options) => options.find((d) => d.length <= 160) || summary(options.at(-1), 160)
// Communes d'une liste d'événements, des plus concernées aux moins concernées.
function communesOfEvents(ctx, events) {
  const count = new Map()
  for (const e of events) {
    const c = ctx.communeOf(e)
    if (c) count.set(c, (count.get(c) || 0) + 1)
  }
  return [...count].sort(([a, n], [b, m]) => m - n || byName(a.nom, b.nom))
}
const communeCountItem = (root, [c, n]) => `<li><a href="${root}${communePath(c.id)}">${esc(c.nom)}</a>${kanakOf(c)} <small class="muted">${plural(n, 'événement', 'événements')}</small></li>`
const tribuLinkItem = (ctx, root) => (t) => `<li><a href="${root}${tribuPath(t)}">${esc(ctx.tribuLabel(t))}</a> <small class="muted">${esc(t.commune)}</small></li>`

/* Périodes */
const PERIOD_PAGES = {
  pre: {
    slug: 'pre-europeenne',
    title: 'Peuplement de la Nouvelle-Calédonie : histoire et Lapita',
    description: 'Le peuplement de la Nouvelle-Calédonie, de la culture Lapita vers 1100 av. J.-C. aux sociétés kanak : clans, chefferies, tarodières et arrivées polynésiennes.',
    h1: 'Période pré-européenne',
    text: [
      "Vers 1100 avant notre ère, des navigateurs austronésiens atteignent l'archipel. On les reconnaît à leur poterie décorée, dite Lapita, du nom d'un site de la presqu'île de Foué, à Koné. Au fil des siècles, leurs descendants façonnent les sociétés kanak.",
      "Celles-ci s'organisent en clans reliés par la parole, les alliances et les échanges coutumiers. Elles cultivent l'igname et le taro sur des billons et des tarodières en terrasses, dont les traces marquent encore les vallées. Des groupes venus de Polynésie s'installent plus tard aux îles Loyauté, notamment à Ouvéa, où l'on parle encore le fagauvea.",
      "Quand les Européens arrivent, l'archipel compte des dizaines de langues et des chefferies dont les noms et les lieux structurent toujours la Grande Terre et les îles.",
    ],
  },
  contacts: {
    slug: 'premiers-contacts',
    title: 'Premiers contacts européens en Nouvelle-Calédonie',
    description: 'De James Cook à Balade en 1774 à la prise de possession de 1853 : navigateurs, santal, missions protestantes et catholiques et premières résistances kanak.',
    h1: 'Premiers contacts (1774-1853)',
    text: [
      "En septembre 1774, James Cook mouille à Balade et donne à la Grande Terre le nom de « New Caledonia ». Viennent ensuite les navigateurs français, d'Entrecasteaux puis Dumont d'Urville, puis les baleiniers et les santaliers. Ces derniers exploitent le bois de santal des îles Loyauté et de l'île des Pins.",
      "Les échanges apportent des outils de fer, mais aussi des épidémies qui frappent durement les populations. À partir des années 1840, des catéchistes protestants de la London Missionary Society s'installent aux Loyauté, et les maristes catholiques à Balade en 1843. Rivalités religieuses, conflits et alliances se mêlent.",
      "Le 24 septembre 1853, à Balade, la France prend possession de l'archipel.",
    ],
  },
  colonie: {
    slug: 'colonisation-et-bagne',
    title: 'Histoire coloniale de la Nouvelle-Calédonie (1853-1914)',
    description: 'La colonisation de la Nouvelle-Calédonie de 1853 à 1914 : prise de possession, bagne, nickel, cantonnement, guerre de 1878, indigénat et colonisation libre.',
    h1: 'Colonisation et bagne (1853-1914)',
    text: [
      "Après 1853, la colonie s'organise autour de Port-de-France, qui devient Nouméa. De 1864 à 1897, l'administration pénitentiaire envoie des milliers de forçats. Après 1872, elle déporte aussi les communards et les insurgés kabyles. L'exploitation du nickel, identifié par Jules Garnier, se développe à partir des années 1870.",
      "La colonisation agricole repose sur la spoliation des terres : les Kanak sont cantonnés dans des réserves. En 1878, la guerre menée par Ataï dans la région de La Foa est réprimée dans le sang. Le régime de l'indigénat, appliqué à partir de 1887, soumet les Kanak au travail forcé et à l'impôt de capitation, et restreint leurs déplacements.",
      "Des travailleurs venus d'Asie et du Pacifique arrivent sous contrat. Des colons libres s'installent, notamment avec les familles du programme Feillet.",
    ],
  },
  guerres: {
    slug: 'guerres-mondiales',
    title: 'La Nouvelle-Calédonie dans les guerres mondiales',
    description: 'De 1914 à 1946 : Calédoniens et Kanak dans les deux guerres mondiales, guerre de 1917, Exposition coloniale, France libre et présence américaine.',
    h1: 'Guerres mondiales (1914-1946)',
    text: [
      "Pendant la Première Guerre mondiale, des volontaires calédoniens et des tirailleurs kanak partent pour l'Europe ; beaucoup n'en reviennent pas. En 1917, une guerre éclate dans le nord de la Grande Terre, autour de Koné et de Hienghène, et la répression est sévère.",
      "En 1931, des Kanak sont exhibés à l'Exposition coloniale de Paris. En 1940, la colonie se rallie à la France libre. À partir de 1942, l'armée américaine installe dans l'archipel l'une de ses principales bases du Pacifique, ce qui transforme le pays.",
      "En 1946, l'abolition de l'indigénat clôt la période.",
    ],
  },
  emancip: {
    slug: 'vers-l-emancipation',
    title: "Vers l'émancipation : Nouvelle-Calédonie de 1946 à 1984",
    description: "De l'abolition de l'indigénat en 1946 à 1984 : citoyenneté, Union calédonienne, boom du nickel, réveil kanak et montée de la revendication d'indépendance.",
    h1: "Vers l'émancipation (1946-1984)",
    text: [
      "La fin de l'indigénat ouvre une période de conquête des droits. Les Kanak obtiennent la citoyenneté, puis le droit de vote, élargi par étapes. L'Union calédonienne, fondée en 1953, adopte la devise « Deux couleurs, un seul peuple ». Les lois des années 1960 reviennent sur l'autonomie de la loi-cadre.",
      "À la fin des années 1960, le boom du nickel attire de nombreux travailleurs et transforme Nouméa. Des étudiants kanak revenus de France fondent les Foulards rouges. Le festival Mélanésia 2000, en 1975, affirme la culture kanak.",
      "La revendication d'indépendance s'organise, jusqu'à la table ronde de Nainville-les-Roches en 1983.",
    ],
  },
  evenements: {
    slug: 'evenements-1984-1988',
    title: 'Les Événements (1984-1988) : mémoire et histoire de Kanaky',
    description: 'De 1984 à 1988, les Événements en Nouvelle-Calédonie – Kanaky : FLNKS, boycott actif, Tiendanite, Éloi Machoro, Ouvéa, jusqu’aux accords de Matignon.',
    h1: 'La guerre coloniale : les « Événements » (1984-1988)',
    text: [
      "En septembre 1984, les indépendantistes fondent le Front de libération nationale kanak et socialiste (FLNKS). Le 18 novembre, ils lancent le boycott actif des élections, marqué à Canala par l'urne brisée par Éloi Machoro. Le Gouvernement provisoire de Kanaky est proclamé le 1er décembre. Le 5 décembre, l'embuscade de Tiendanite tue dix Kanak.",
      "En janvier 1985, Éloi Machoro et Marcel Nonnaro sont tués par le GIGN. Les statuts se succèdent : Lemoine, Fabius-Pisani, Pons. En avril 1988, la prise d'otages de la gendarmerie de Fayaoué aboutit à l'assaut de la grotte de Gossanah, à Ouvéa. Les accords de Matignon-Oudinot mettent fin à ces années de violence.",
      "Le terme « Événements » est l'usage courant pour désigner cette période de conflit colonial.",
    ],
  },
  accords: {
    slug: 'temps-des-accords',
    title: 'Accords de Matignon et de Nouméa : histoire (1988-2018)',
    description: 'Les accords de Matignon-Oudinot (1988) et de Nouméa (1998) : provinces, rééquilibrage, transferts de compétences, Sénat coutumier, jusqu’aux référendums.',
    h1: 'Le temps des accords (1988-2018)',
    text: [
      "Signés en 1988, les accords de Matignon-Oudinot créent trois provinces et lancent le rééquilibrage économique. Ils créent aussi huit aires coutumières. Le 4 mai 1989, à Ouvéa, Jean-Marie Tjibaou et Yeiwéné Yeiwéné sont assassinés.",
      "L'accord de Nouméa, signé le 5 mai 1998, reconnaît les « ombres » de la colonisation. Il organise des transferts progressifs de compétences, une citoyenneté calédonienne et des consultations sur l'accession à la pleine souveraineté.",
      "Le Sénat coutumier, l'usine du Nord et le centre culturel Tjibaou marquent cette période. Des cérémonies de pardon et de réconciliation y ont aussi lieu.",
    ],
  },
  referendums: {
    slug: 'referendums-et-apres',
    title: 'Référendums d’autodétermination en Nouvelle-Calédonie',
    description: 'Les référendums de 2018, 2020 et 2021, la révolte de 2024 contre le dégel du corps électoral et le projet d’accord de Bougival : l’histoire récente du pays.',
    h1: 'Référendums et après (depuis 2018)',
    text: [
      "Prévus par l'accord de Nouméa, trois référendums se tiennent en 2018, 2020 et 2021. Le « non » à l'indépendance l'emporte. La troisième consultation est boycottée par les indépendantistes, qui en contestent la légitimité.",
      "Le projet de dégel du corps électoral provoque en mai 2024 une révolte, avec des morts, l'état d'urgence et de lourdes destructions. En 2025, le projet d'accord de Bougival est proposé, puis rejeté par le FLNKS. En 2026, un dégel partiel fait entrer les natifs dans le corps électoral.",
    ],
  },
}
const periodPath = (p) => `periodes/${PERIOD_PAGES[p.id].slug}/`
const eventsOfPeriod = (ctx, p) => ctx.events.filter((e) => ctx.periodOf(e) === p)

function periodPage(ctx, p, prev, next) {
  const { siteUrl } = ctx
  const info = PERIOD_PAGES[p.id]
  const path = periodPath(p)
  const root = '../../'
  const events = eventsOfPeriod(ctx, p)
  const communes = communesOfEvents(ctx, events)
  const tribuIds = new Set()
  const tribus = events
    .flatMap((e) => ctx.tribusOfEvent(e))
    .filter((t) => tribuHasPage(t) && t.communeId && !tribuIds.has(t.id) && tribuIds.add(t.id))
    .sort((a, b) => byName(a.nom, b.nom))
  const crumbs = [['Accueil', ''], ['Chronologie', 'evenements/'], [p.name, path]]
  const lastmod = eventsLastmod(ctx, events)
  const range = periodRange(p)
  const [first, last] = [events[0], events.at(-1)]
  const ld = graph(
    ctx,
    ncPlaceLd(siteUrl),
    collectionLd(ctx, {
      path,
      name: info.h1,
      description: info.description,
      lastmod,
      about: { '@id': ncId(siteUrl) },
      extra: { temporalCoverage: range },
      items: events.map((e) => [eventPath(e.id), e.title]),
    }),
    breadcrumbLd(siteUrl, crumbs),
  )
  const pagerItem = (q, rel) =>
    q ? `<a href="${root}${periodPath(q)}" rel="${rel}">${rel === 'prev' ? '← ' : ''}${esc(PERIOD_PAGES[q.id].h1)}${rel === 'next' ? ' →' : ''}</a>` : '<span></span>'
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>${esc(info.h1)}</h1>
      ${info.text.map(paragraphHtml).join('\n      ')}
      <p>Cette page rassemble les ${events.length} événements de la période (${esc(range)})${first ? `, de « ${esc(first.title)} » à « ${esc(last.title)} »` : ''}, avec les communes et les tribus où ils se sont déroulés. Chaque événement a sa fiche, avec ses sources ; la <a href="${root}">carte interactive</a> les situe sur leur lieu, et la <a href="${root}evenements/#periode-${esc(p.id)}">chronologie</a> les replace dans l'ensemble de l'histoire du pays.</p>
${section(`Les ${events.length} événements de la période`, events, (e) => eventLine(root, e), ' class="years"')}
${section('Communes concernées', communes, (x) => communeCountItem(root, x), ' class="columns"')}
${section('Tribus concernées', tribus, tribuLinkItem(ctx, root), ' class="columns"')}
      <p>Pour une vue d'ensemble : <a href="${root}comprendre/">comprendre l'histoire de la Nouvelle-Calédonie, période par période</a>.</p>
      <nav class="pager" aria-label="Périodes voisines">
        ${pagerItem(prev, 'prev')}
        ${pagerItem(next, 'next')}
      </nav>
    </main>`
  return { path, lastmod, source: page({ siteUrl, path, title: info.title, description: info.description, image: OG_IMAGE, body, ld }) }
}

/* Aires coutumières */
const airePath = (a) => `aires-coutumieres/${a.id}/`
const AIRE_COMMON =
  "Les aires coutumières, créées par les accords de Matignon-Oudinot en 1988 et reprises par l'accord de Nouméa, regroupent les chefferies et les tribus qui partagent des liens de langue, de parenté et d'histoire. Chacune a son conseil coutumier et ses représentants au Sénat coutumier."
const AIRE_TEXTS = {
  'hoot-ma-whaap':
    "L'aire Hoot ma Whaap couvre le nord de la Grande Terre et les îles Belep, avec une dizaine de langues. C'est à Balade que James Cook aborde la Grande Terre en 1774 et que la France prend possession de l'archipel en 1853. Hienghène et la vallée de Tiendanite, où vivait Jean-Marie Tjibaou, sont au cœur de l'histoire des années 1980.",
  'paici-cemuhi':
    "L'aire Paicî-Cèmuhî couvre le centre-nord de la Grande Terre, de Koné à Touho, de part et d'autre de la chaîne. Le site de Foué, à Koné, a donné son nom à la poterie Lapita, trace des premiers peuplements de l'archipel.",
  'ajie-arho':
    "L'aire Ajië-Arhö couvre le centre de la Grande Terre, de Houaïlou à Bourail, Poya et Moindou. À Houaïlou, le missionnaire Maurice Leenhardt fonde au début du XXe siècle la mission de Do Néva, qui forme des pasteurs kanak.",
  xaracuu:
    "L'aire Xârâcùù couvre le centre-sud de la Grande Terre, de Canala à Thio et La Foa. La guerre de 1878 menée par Ataï s'y déclenche ; les mines de Thio y lancent l'exploitation du nickel ; l'urne brisée de Canala ouvre le boycott actif en 1984, et le kaneka y naît à Nonhoué en 1986.",
  'drubea-kapume':
    "L'aire Drubea-Kapumë couvre le sud de la Grande Terre, de Païta à Yaté, et l'île des Pins. Nouméa, fondée en 1854 sous le nom de Port-de-France, s'est construite sur ces terres, ce qui explique le grand nombre d'événements rattachés à l'aire.",
  nengone:
    "L'aire Nengone correspond à l'île de Maré, aux îles Loyauté. L'arrivée des missions protestantes et catholiques y a profondément marqué le XIXe siècle. Yeiwéné Yeiwéné, l'un des dirigeants du FLNKS assassiné en 1989, en était originaire.",
  drehu:
    "L'aire Drehu correspond à l'île de Lifou, la plus grande des îles Loyauté, où l'on parle le drehu, la langue kanak la plus parlée. L'évangile y arrive en 1842 ; Wé, sur la côte est, est aujourd'hui le chef-lieu de la province des îles Loyauté.",
  iaai:
    "L'aire Iaai correspond à l'île d'Ouvéa, où l'on parle le iaai et le fagauvea, langue d'origine polynésienne. L'île est marquée par la prise d'otages et l'assaut de la grotte de Gossanah en 1988, puis par les chemins du pardon et de la réconciliation, en 2004 et en 2014.",
}
function aireData(ctx, a) {
  const communes = ctx.communes.filter((c) => c.aire === a.nom)
  const tribus = ctx.tribus.filter((t) => t.aire === a.nom).sort((x, y) => byName(x.commune, y.commune) || byName(x.nom, y.nom))
  const events = communes.flatMap((c) => ctx.eventsOf(c.id)).sort(byTime)
  return { communes, tribus, events }
}

function airesIndexPage(ctx) {
  const { siteUrl } = ctx
  const path = 'aires-coutumieres/'
  const root = '../'
  const title = 'Aires coutumières de Kanaky : carte et histoire'
  const names = ctx.aires.map((a) => a.nom)
  const description = fitDescription(
    `Les ${ctx.aires.length} aires coutumières de Kanaky – Nouvelle-Calédonie : ${names.slice(0, -1).join(', ')} et ${names.at(-1)}.`,
    `Les ${ctx.aires.length} aires coutumières de Kanaky – Nouvelle-Calédonie : leurs tribus, leurs communes et leur histoire.`,
  )
  const crumbs = [['Accueil', ''], ['Aires coutumières', path]]
  const ld = graph(
    ctx,
    ncPlaceLd(siteUrl),
    collectionLd(ctx, { path, name: 'Aires coutumières de Kanaky – Nouvelle-Calédonie', description, about: { '@id': ncId(siteUrl) }, items: ctx.aires.map((a) => [airePath(a), `Aire ${a.nom}`]) }),
    breadcrumbLd(siteUrl, crumbs),
  )
  const item = (a) => {
    const d = aireData(ctx, a)
    return `<li><a href="${encodeURIComponent(a.id)}/">${esc(a.nom)}</a> <small class="muted">${esc(a.description || '')} · ${plural(d.tribus.length, 'tribu', 'tribus')} · ${plural(d.communes.length, 'commune', 'communes')}</small></li>`
  }
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>Les aires coutumières de Kanaky – Nouvelle-Calédonie</h1>
      <p>${esc(AIRE_COMMON)} Le pays en compte ${ctx.aires.length} : cinq sur la Grande Terre et ses îles proches (Belep, île des Pins), trois aux îles Loyauté.</p>
      <p>Chaque page présente l'aire, ses communes, ses tribus et les événements historiques qui s'y sont déroulés. La <a href="${root}">carte interactive</a> montre leurs limites (bouton « Carte », calque « Aires coutumières »). Voir aussi les <a href="${root}provinces/">trois provinces</a> et la <a href="${root}communes/">liste des communes et des tribus</a>.</p>
${section(`Les ${ctx.aires.length} aires coutumières`, ctx.aires, item, ' class="years"')}
    </main>`
  return { path, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

function airePage(ctx, a) {
  const { siteUrl } = ctx
  const path = airePath(a)
  const root = '../../'
  const { communes, tribus, events } = aireData(ctx, a)
  const crumbs = [['Accueil', ''], ['Aires coutumières', 'aires-coutumieres/'], [a.nom, path]]
  const title = fitTitle(`Aire coutumière ${a.nom} : tribus, communes, histoire`, `Aire coutumière ${a.nom} : histoire`)
  const territory = a.description ? a.description.split(/\s*[;.]/)[0] : ''
  const where = territory ? ` (${territory[0].toLowerCase()}${territory.slice(1)})` : ''
  const counts = `${plural(tribus.length, 'tribu', 'tribus')}, ${plural(communes.length, 'commune', 'communes')}`
  const description = fitDescription(
    `Aire coutumière ${a.nom}${where} : ${counts}, ses langues et ${plural(events.length, 'événement historique', 'événements historiques')}, sur la carte de Kanaky.`,
    `Aire coutumière ${a.nom}${where} : ${counts}, ses langues et ${plural(events.length, 'événement historique', 'événements historiques')}.`,
    `Aire coutumière ${a.nom} : ${counts} et ${plural(events.length, 'événement historique', 'événements historiques')}, sur la carte de Kanaky.`,
  )
  const lastmod = latest([eventsLastmod(ctx, events), ...tribus.map((t) => ctx.dates.tribus.get(t.id))])
  const ld = graph(
    ctx,
    ncPlaceLd(siteUrl),
    {
      '@type': 'WebPage',
      '@id': siteUrl + path,
      url: siteUrl + path,
      name: `Aire coutumière ${a.nom}`,
      description,
      inLanguage: 'fr',
      isPartOf: { '@id': siteUrl + '#website' },
      publisher: ORG(siteUrl),
      ...(lastmod && { dateModified: lastmod }),
      about: { '@id': siteUrl + path + '#lieu' },
    },
    {
      '@type': 'Place',
      '@id': siteUrl + path + '#lieu',
      name: `Aire coutumière ${a.nom}`,
      ...(a.description && { description: a.description }),
      containedInPlace: { '@id': ncId(siteUrl) },
      containsPlace: communes.map((c) => ({ '@type': 'AdministrativeArea', '@id': siteUrl + communePath(c.id) + '#lieu', name: c.nom, url: siteUrl + communePath(c.id) })),
    },
    breadcrumbLd(siteUrl, crumbs),
  )
  const byCommune = Map.groupBy(tribus, (t) => t.commune)
  // Faits tirés des données : communes, commune qui compte le plus de tribus (les langues sont dans l'encadré).
  const [topCommune, topTribus] = [...byCommune].sort(([, x], [, y]) => y.length - x.length)[0] || []
  const aireFacts = [
    communes.length > 1 ? `L'aire s'étend sur les communes de ${listText(communes.map((c) => c.nom))}.` : communes.length ? `Son territoire est celui de la commune ${deCommune(communes[0].nom)}.` : '',
    topCommune && byCommune.size > 1 && `C'est ${aCommune(topCommune)} que se trouvent le plus grand nombre de ses tribus (${topTribus.length}).`,
    'Sur la carte interactive, le calque « Aires coutumières » du bouton « Carte » montre ses limites.',
  ]
    .filter(Boolean)
    .join(' ')
  const tribuItem = (t) => {
    const local = t.nomLocal && t.nomLocal !== t.nom ? ` <span class="muted">(${esc(t.nomLocal)})</span>` : ''
    return `<li>${tribuHasPage(t) && t.communeId ? `<a href="${root}${tribuPath(t)}">${esc(t.nom)}</a>` : esc(t.nom)}${local}</li>`
  }
  const tribuBlocks = [...byCommune]
    .map(([commune, list]) => `        <h3>${esc(commune)} <small class="muted">(${plural(list.length, 'tribu', 'tribus')})</small></h3>\n        <ul class="columns">${list.map(tribuItem).join('')}</ul>`)
    .join('\n')
  const communeItem = (c) => `<li><a href="${root}${communePath(c.id)}">${esc(c.nom)}</a>${kanakOf(c)} <small class="muted">${plural(ctx.eventsOf(c.id).length, 'événement', 'événements')}</small></li>`
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <article>
        <h1>Aire coutumière ${esc(a.nom)}</h1>
        <dl class="meta">
          ${a.description ? `<div><dt>Territoire et langues</dt><dd>${esc(a.description)}</dd></div>` : ''}
          <div><dt>Communes</dt><dd>${communes.length}</dd></div>
          <div><dt>Tribus</dt><dd>${tribus.length}</dd></div>
          <div><dt>Événements</dt><dd>${events.length}</dd></div>
          ${senateursActuels(a.senateurs).length ? `<div><dt>Sénateurs coutumiers</dt><dd>${senateursActuels(a.senateurs).map((x) => nameHtml(x.nom)).join(' et ')}</dd></div>` : ''}
          ${superficieMeta(a.superficie)}
        </dl>
        <p>${esc(AIRE_TEXTS[a.id] || '')}</p>
        <p>${esc(aireFacts)}</p>
        <p>${esc(AIRE_COMMON)}</p>
        <p>Cette page présente ${communes.length > 1 ? `les ${communes.length} communes` : 'la commune'} de l'aire, ses ${plural(tribus.length, 'tribu', 'tribus')} et les ${plural(events.length, 'événement historique', 'événements historiques')} qui s'y sont déroulés. Les noms en langue des tribus sont donnés entre parenthèses quand ils sont connus.</p>
${senateursHtml(a.senateurs)}
        <a class="cta" href="${root}">Voir les aires coutumières sur la carte interactive</a>
${section(`Communes de l'aire ${esc(a.nom)}`, communes, communeItem, ' class="columns"')}
${tribus.length ? `        <h2>Les ${tribus.length} tribus de l'aire ${esc(a.nom)}</h2>\n${tribuBlocks}` : ''}
${section(`Événements dans l'aire ${esc(a.nom)}`, events, (e) => eventLine(root, e), ' class="years"')}
        <p>Voir aussi : <a href="${root}aires-coutumieres/">les ${ctx.aires.length} aires coutumières</a> · <a href="${root}provinces/">les trois provinces</a> · <a href="${root}${THEME_PATH}">patrimoine et culture kanak</a>.</p>
      </article>
    </main>`
  return { path, lastmod, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* Provinces */
const provincePath = (p) => `provinces/${p.id}/`
// Adresses des pages, pour les liens des fichiers de l'API (database/api.mjs).
const apiPaths = { periodPath: (p) => (PERIOD_PAGES[p.id] ? periodPath(p) : null), airePath, provincePath }
const PROVINCE_COMMON =
  "Les trois provinces ont été créées par les accords de Matignon-Oudinot de 1988 ; les premières élections provinciales ont eu lieu le 11 juin 1989. Chaque province a son assemblée, élue au suffrage universel, et des compétences étendues : développement économique, aménagement, enseignement primaire, culture, environnement. Les élus des trois assemblées forment ensemble le Congrès de la Nouvelle-Calédonie."
const PROVINCE_TEXTS = {
  nord: {
    tail: 'du nord de la Grande Terre aux îles Belep',
    text: "La province Nord, dont le chef-lieu est Koné, couvre le nord de la Grande Terre et les îles Belep. Elle a porté la politique de rééquilibrage voulue par les accords : le protocole de Bercy (1998) lui a permis d'accéder au massif du Koniambo et de construire l'usine du Nord, mise en sommeil en 2024 avec la crise du nickel.",
  },
  sud: {
    tail: "du Grand Nouméa à l'île des Pins",
    text: "La province Sud, dont le chef-lieu est Nouméa, couvre le sud de la Grande Terre et l'île des Pins. Elle réunit le Grand Nouméa, où vit la majorité de la population, et concentre la plus grande partie des événements de la carte, de la fondation de Port-de-France en 1854 aux accords et aux révoltes récentes.",
  },
  iles: {
    tail: 'de Maré, Lifou et Ouvéa à Tiga',
    text: "La province des îles Loyauté, dont le chef-lieu est Wé, à Lifou, réunit Maré, Lifou, Ouvéa et Tiga. Ses terres sont presque entièrement coutumières. Évangélisées dès les années 1840, les îles sont aussi le lieu de grands moments de l'histoire contemporaine, de la grotte de Gossanah en 1988 à la cérémonie de pardon d'Ouvéa en 2014.",
  },
}
function provinceData(ctx, p) {
  const communes = ctx.communes.filter((c) => c.province === p.cle)
  const ids = new Set(communes.map((c) => c.id))
  const tribus = ctx.tribus.filter((t) => ids.has(t.communeId))
  const events = communes.flatMap((c) => ctx.eventsOf(c.id)).sort(byTime)
  return { communes, tribus, events }
}

function provincesIndexPage(ctx) {
  const { siteUrl } = ctx
  const path = 'provinces/'
  const root = '../'
  const title = 'Provinces de la Nouvelle-Calédonie : Nord, Sud, îles Loyauté'
  const description = 'Les trois provinces de la Nouvelle-Calédonie, créées par les accords de Matignon : Nord, Sud et îles Loyauté, leurs communes, tribus et événements historiques.'
  const crumbs = [['Accueil', ''], ['Provinces', path]]
  const ld = graph(
    ctx,
    ncPlaceLd(siteUrl),
    collectionLd(ctx, { path, name: 'Les provinces de la Nouvelle-Calédonie', description, about: { '@id': ncId(siteUrl) }, items: ctx.provinces.map((p) => [provincePath(p), p.nom]) }),
    breadcrumbLd(siteUrl, crumbs),
  )
  const item = (p) => {
    const d = provinceData(ctx, p)
    return `<li><a href="${encodeURIComponent(p.id)}/">${esc(p.nom)}</a> <small class="muted">chef-lieu ${esc(p.chefLieu || '')} · ${plural(d.communes.length, 'commune', 'communes')} · ${plural(d.tribus.length, 'tribu', 'tribus')} · ${plural(d.events.length, 'événement', 'événements')}</small></li>`
  }
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>Les provinces de la Nouvelle-Calédonie</h1>
      <p>${esc(PROVINCE_COMMON)}</p>
      <p>Chaque page présente la province, ses communes, ses tribus et les événements historiques qui s'y sont déroulés. Voir aussi les <a href="${root}aires-coutumieres/">${ctx.aires.length} aires coutumières</a>, dont les limites ne suivent pas celles des provinces, et la <a href="${root}${periodPath({ id: 'accords' })}">période des accords</a>.</p>
${section('Les trois provinces', ctx.provinces, item, ' class="years"')}
    </main>`
  return { path, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

function provincePage(ctx, p) {
  const { siteUrl } = ctx
  const path = provincePath(p)
  const root = '../../'
  const { communes, tribus, events } = provinceData(ctx, p)
  const presidents = presidentsProvince(ctx.fonctions, p.id)
  const president = presidents.findLast((m) => !m.fin)
  const info = PROVINCE_TEXTS[p.id] || {}
  const crumbs = [['Accueil', ''], ['Provinces', 'provinces/'], [p.nom, path]]
  const title = fitTitle(`${p.nom} : histoire, communes et tribus`, `${p.nom} : histoire`)
  const chef = p.chefLieu ? ` (chef-lieu ${p.chefLieu.replace(/\s*\((.+)\)$/, ', $1')})` : ''
  const counts = `histoire, ${plural(communes.length, 'commune', 'communes')}, ${plural(tribus.length, 'tribu', 'tribus')} et ${plural(events.length, 'événement historique', 'événements historiques')}`
  const description = fitDescription(`${p.nom}${chef} : ${counts}, ${info.tail}.`, `${p.nom}${chef} : ${counts}.`, `${p.nom} : ${counts}.`)
  const lastmod = latest([eventsLastmod(ctx, events), ...communes.map((c) => ctx.dates.communes.get(c.id))])
  const ld = graph(
    ctx,
    ncPlaceLd(siteUrl),
    {
      '@type': 'WebPage',
      '@id': siteUrl + path,
      url: siteUrl + path,
      name: p.nom,
      description,
      inLanguage: 'fr',
      isPartOf: { '@id': siteUrl + '#website' },
      publisher: ORG(siteUrl),
      ...(lastmod && { dateModified: lastmod }),
      about: { '@id': siteUrl + path + '#lieu' },
    },
    {
      '@type': 'AdministrativeArea',
      '@id': siteUrl + path + '#lieu',
      name: p.nom,
      ...(p.description && { description: p.description }),
      containedInPlace: { '@id': ncId(siteUrl) },
      containsPlace: communes.map((c) => ({ '@type': 'AdministrativeArea', '@id': siteUrl + communePath(c.id) + '#lieu', name: c.nom, url: siteUrl + communePath(c.id) })),
    },
    breadcrumbLd(siteUrl, crumbs),
  )
  const communeItem = (c) => {
    const aire = ctx.aireByName.get(c.aire)
    const aireLink = aire ? `<a href="${root}${airePath(aire)}">aire ${esc(c.aire)}</a>` : `aire ${esc(c.aire)}`
    return `<li><a href="${root}${communePath(c.id)}">${esc(c.nom)}</a>${kanakOf(c)} <small class="muted">${aireLink} · ${plural(ctx.tribusOf(c.id).length, 'tribu', 'tribus')} · ${plural(ctx.eventsOf(c.id).length, 'événement', 'événements')}</small></li>`
  }
  const withHistory = tribus.filter(tribuHasPage).sort((a, b) => byName(a.nom, b.nom))
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <article>
        <h1>${esc(p.nom)}</h1>
        <dl class="meta">
          ${p.chefLieu ? `<div><dt>Chef-lieu</dt><dd>${esc(p.chefLieu)}</dd></div>` : ''}
          ${president ? `<div><dt>Présidence</dt><dd>${nameHtml(president.nom, { wikipedia: president.wikipedia })}</dd></div>` : ''}
          <div><dt>Communes</dt><dd>${communes.length}</dd></div>
          <div><dt>Tribus</dt><dd>${tribus.length}</dd></div>
          <div><dt>Événements</dt><dd>${events.length}</dd></div>
          ${populationMeta(p.populations)}
          ${superficieMeta(p.superficie)}
        </dl>
        ${info.text ? `<p>${esc(info.text)}</p>` : ''}
        <p>Ses ${communes.length} communes : ${esc(listText(communes.map((c) => c.nom)))}. Elles comptent ${plural(tribus.length, 'tribu', 'tribus')}, dont ${plural(withHistory.length, 'a', 'ont')} une page racontant ${withHistory.length > 1 ? 'leur' : 'son'} histoire.</p>
${presidentsHtml(ctx, presidents)}
${populationHtml(p.populations, 'province', p.id === 'iles' ? '' : 'La commune de Poya est partagée entre la province Nord et la province Sud : chacune compte les habitants de sa partie.')}
        <h2>Contexte institutionnel</h2>
        <p>${esc(PROVINCE_COMMON)}</p>
        <p>Les communes de la province relèvent de plusieurs aires coutumières, indiquées ci-dessous avec le nombre de tribus et d'événements de chacune. Les tribus dont l'histoire est racontée ont leur propre page.</p>
        <a class="cta" href="${root}">Voir les provinces sur la carte interactive</a>
${section(`Les ${communes.length} communes`, communes, communeItem, ' class="years"')}
${section("Tribus dont l'histoire est racontée", withHistory, tribuLinkItem(ctx, root), ' class="columns"')}
${section(`Événements dans la ${esc(p.nom.replace(/^Province/, 'province'))}`, events, (e) => eventLine(root, e), ' class="years"')}
        <p>Voir aussi : <a href="${root}provinces/">les trois provinces</a> · <a href="${root}aires-coutumieres/">les aires coutumières</a> · <a href="${root}${periodPath({ id: 'accords' })}">le temps des accords</a>.</p>
      </article>
    </main>`
  return { path, lastmod, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* Thème : patrimoine et culture kanak (liste choisie : la catégorie « culture » mêle d'autres sujets) */
const THEME_PATH = 'themes/patrimoine-culture-kanak/'
const THEME_GROUPS = [
  ['Origines et sociétés kanak', ['lapita', 'societes-kanak', 'polynesiens-ouvea', 'tribu-ro-1854']],
  [
    'Affirmation culturelle',
    ['premiers-bacheliers-kanak', 'anova-1965', 'melanesia-2000', 'epk-1985', 'radio-djiido-1985', 'kaneka-1986', 'manuel-histoire-1992', 'festival-arts-2000'],
  ],
  ['Institutions coutumières et culturelles', ['aires-coutumieres-1988', 'conseil-coutumier-1990', 'centre-tjibaou-1998', 'senat-coutumier-1999', 'socle-valeurs-2014', 'grands-chefs-2017']],
  [
    'Mémoire et réconciliation',
    ['pardon-eglise-1993', 'reconciliation-ouvea-1998', 'reconciliation-tjibaou-wea-2003', 'sentier-coutumier-2004', 'pardon-tiendanite-2004', 'retour-atai-2014', 'pardon-ouvea-2014'],
  ],
]
const THEME_IDS = new Set(THEME_GROUPS.flatMap(([, ids]) => ids))
const themeEvents = (ctx, ids) => ids.map((id) => ctx.eventById.get(id)).filter(Boolean).sort(byTime)

function themePage(ctx) {
  const { siteUrl } = ctx
  const path = THEME_PATH
  const root = '../../'
  const title = 'Patrimoine et culture kanak : histoire et lieux'
  const description = 'Le patrimoine et la culture kanak dans l’histoire de la Nouvelle-Calédonie : Lapita, chefferies, Mélanésia 2000, kaneka, centre Tjibaou, Sénat coutumier.'
  const crumbs = [['Accueil', ''], ['Comprendre', 'comprendre/'], ['Patrimoine et culture kanak', path]]
  const groups = THEME_GROUPS.map(([name, ids]) => [name, themeEvents(ctx, ids)]).filter(([, list]) => list.length)
  const events = groups.flatMap(([, list]) => list)
  const lastmod = eventsLastmod(ctx, events)
  const ld = graph(
    ctx,
    ncPlaceLd(siteUrl),
    collectionLd(ctx, {
      path,
      name: 'Patrimoine et culture kanak',
      description,
      lastmod,
      about: [{ '@type': 'Thing', name: 'Culture kanak' }, { '@id': ncId(siteUrl) }],
      items: events.map((e) => [eventPath(e.id), e.title]),
    }),
    breadcrumbLd(siteUrl, crumbs),
  )
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>Patrimoine et culture kanak</h1>
      <p>La culture kanak s'enracine dans plus de trois millénaires d'histoire, depuis l'arrivée des navigateurs porteurs de la poterie Lapita. Elle repose sur la parole et la coutume, qui relient les clans entre eux, sur les langues, parlées dans les ${ctx.aires.length} <a href="${root}aires-coutumieres/">aires coutumières</a>, et sur les lieux : tertres, chemins, tarodières, sites sacrés dont les noms portent l'histoire des clans.</p>
      <p>La colonisation, le cantonnement et l'indigénat ont nié cette culture pendant près d'un siècle. Sa reconnaissance est le fruit d'une longue affirmation : premiers diplômés et écrivains kanak, festival Mélanésia 2000 en 1975, écoles populaires kanak et Radio Djiido pendant les Événements, naissance du kaneka. Les accords de Matignon et de Nouméa lui donnent des institutions : aires coutumières, Sénat coutumier et centre culturel Tjibaou.</p>
      <p>Cette page rassemble ${plural(events.length, 'événement', 'événements')} de la carte qui jalonnent cette histoire, jusqu'aux gestes de pardon et de réconciliation qui ont suivi les violences du XXe siècle. Chacun a sa fiche, avec ses sources.</p>
${groups.map(([name, list]) => section(esc(name), list, (e) => eventLine(root, e), ' class="years"')).join('\n')}
      <p>Voir aussi : <a href="${root}${periodPath({ id: 'pre' })}">la période pré-européenne</a> · <a href="${root}comprendre/">comprendre l'histoire du pays</a> · <a href="${root}ressources-pedagogiques/">ressources pédagogiques</a>.</p>
    </main>`
  return { path, lastmod, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* Comprendre */
const KEY_EVENTS = {
  pre: ['lapita', 'societes-kanak', 'polynesiens-ouvea'],
  contacts: ['cook-1774', 'arrivee-de-l-evangile-a-lifou', 'prise-possession-1853'],
  colonie: ['bagne-1864', 'insurrection-1878', 'indigenat-1887'],
  guerres: ['revolte-1917', 'france-libre-1940', 'americains-1942'],
  emancip: ['tom-1946', 'uc-1953', 'melanesia-2000'],
  evenements: ['flnks-1984', 'tiendanite-1984', 'ouvea-1988'],
  accords: ['matignon-1988', 'tjibaou-1989', 'accord-noumea-1998'],
  referendums: ['referendum-2018', 'emeutes-2024', 'bougival-2025'],
}
function comprendrePage(ctx) {
  const { siteUrl } = ctx
  const path = 'comprendre/'
  const root = '../'
  const title = 'Comprendre l’histoire de la Nouvelle-Calédonie – Kanaky'
  const description = 'Comprendre l’histoire de la Nouvelle-Calédonie – Kanaky en huit périodes : peuplement, colonisation, bagne, Événements, accords, référendums, géographie.'
  const crumbs = [['Accueil', ''], ['Comprendre', path]]
  const periods = ctx.periods.filter((p) => PERIOD_PAGES[p.id])
  const ld = graph(
    ctx,
    ncPlaceLd(siteUrl),
    {
      '@type': 'WebPage',
      '@id': siteUrl + path,
      url: siteUrl + path,
      name: "Comprendre l'histoire de la Nouvelle-Calédonie – Kanaky",
      description,
      inLanguage: 'fr',
      isPartOf: { '@id': siteUrl + '#website' },
      publisher: ORG(siteUrl),
      about: { '@id': ncId(siteUrl) },
      hasPart: periods.map((p) => ({ '@type': 'CollectionPage', url: siteUrl + periodPath(p), name: PERIOD_PAGES[p.id].h1 })),
    },
    breadcrumbLd(siteUrl, crumbs),
  )
  const periodBlock = (p) => {
    const key = themeEvents(ctx, KEY_EVENTS[p.id] || [])
    const n = eventsOfPeriod(ctx, p).length
    return `      <section aria-labelledby="comprendre-${esc(p.id)}">
        <h3 id="comprendre-${esc(p.id)}"><a href="${root}${periodPath(p)}">${esc(PERIOD_PAGES[p.id].h1)}</a></h3>
        <p>${esc(PERIOD_INTROS[p.id] || '')} <small class="muted">(${plural(n, 'événement', 'événements')})</small></p>
        ${key.length ? `<ul>${key.map((e) => eventItem(root, e)).join('')}</ul>` : ''}
      </section>`
  }
  const memory = themeEvents(ctx, THEME_GROUPS.find(([name]) => name === 'Mémoire et réconciliation')[1])
  const provinceLinks = ctx.provinces.map((p) => `<a href="${root}${provincePath(p)}">${esc(p.nom)}</a>`).join(', ')
  const aireLinks = ctx.aires.map((a) => `<a href="${root}${airePath(a)}">${esc(a.nom)}</a>`).join(', ')
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>Comprendre l'histoire de la Nouvelle-Calédonie – Kanaky</h1>
      <p>L'histoire du pays se lit en huit grandes périodes, des premiers peuplements austronésiens, il y a plus de trois mille ans, aux référendums d'autodétermination et aux discussions actuelles sur l'avenir institutionnel. Chaque période a sa page, avec une introduction, la liste de ses événements et les lieux concernés ; la <a href="${root}evenements/">chronologie complète</a> les présente toutes, année par année, et la <a href="${root}">carte interactive</a> situe chaque événement sur son lieu.</p>
      <h2>L'histoire en huit périodes</h2>
${periods.map(periodBlock).join('\n')}
      <h2>Géographie historique</h2>
      <p>La Nouvelle-Calédonie – Kanaky réunit la Grande Terre, les îles Belep, l'île des Pins et les îles Loyauté. Son organisation reflète son histoire : les ${ctx.communes.length} <a href="${root}communes/">communes</a> héritées de la période coloniale, les ${ctx.tribus.length} tribus, souvent issues du cantonnement de la fin du XIXe siècle, les trois <a href="${root}provinces/">provinces</a> et les ${ctx.aires.length} <a href="${root}aires-coutumieres/">aires coutumières</a> créées par les accords de Matignon-Oudinot en 1988.</p>
      <ul>
        <li>Provinces : ${provinceLinks}.</li>
        <li>Aires coutumières : ${aireLinks}.</li>
      </ul>
      <h2>Les institutions de l'accord de Nouméa</h2>
      <p>Depuis 1999, le pays est dirigé par un gouvernement collégial élu par le congrès, lui-même formé d'élus des trois assemblées de province ; le Sénat coutumier réunit deux représentants de chaque aire coutumière. La page des <a href="${root}gouvernements/">${ctx.gouvernements.length} gouvernements de la Nouvelle-Calédonie</a> en donne les membres, gouvernement par gouvernement. Les <a href="${root}partis/">partis politiques</a>, indépendantistes et non indépendantistes, y sont présentés avec leurs idées et leurs élus.</p>
      <h2>Mémoire et réconciliation</h2>
      <p>Après les violences de la colonisation et des Événements, des gestes de pardon et de réconciliation ont marqué les dernières décennies : entre l'Église catholique et les Kanak, entre familles, entre chefferies et entre coutumiers et gendarmes. Le retour du crâne d'Ataï en 2014 et la cérémonie de pardon d'Ouvéa la même année en sont des moments forts. Le dossier <a href="${root}${THEME_PATH}">patrimoine et culture kanak</a> les replace dans l'histoire de la culture kanak.</p>
      ${memory.length ? `<ul class="years">${memory.map((e) => eventLine(root, e)).join('')}</ul>` : ''}
      <p>Pour l'enseignement : <a href="${root}ressources-pedagogiques/">ressources pédagogiques</a> (parcours, sources et crédits). Les mots difficiles sont expliqués dans le <a href="${root}glossaire/">glossaire</a>.</p>
    </main>`
  return { path, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* Ressources pédagogiques */
const ROUTES = [
  ['Le bagne', ['transportation-1863', 'bagne-1864']],
  ['Le nickel', ['nickel-garnier', 'sln-1880', 'doniambo-1910', 'boom-nickel', 'bercy-1998', 'kns-2024']],
  ['La guerre de 1878', ['insurrection-1878', 'mort-atai-1878', 'retour-atai-2014']],
  ['Des Événements aux accords', ['flnks-1984', 'canala-1984', 'tiendanite-1984', 'machoro-1985', 'ouvea-1988', 'matignon-1988', 'tjibaou-1989', 'accord-noumea-1998']],
]
function ressourcesPage(ctx) {
  const { siteUrl } = ctx
  const path = 'ressources-pedagogiques/'
  const root = '../'
  const title = 'Ressources pédagogiques : histoire de la Nouvelle-Calédonie'
  const description = 'Carte, chronologie et fiches pour enseigner l’histoire de la Nouvelle-Calédonie – Kanaky : parcours par période et par thème, sources et crédits des images.'
  const crumbs = [['Accueil', ''], ['Ressources pédagogiques', path]]
  const periods = ctx.periods.filter((p) => PERIOD_PAGES[p.id])
  // Sources citées par les fiches (une seule fois chacune) et crédits des images publiées.
  const sources = new Map()
  for (const e of ctx.events) for (const s of e.sources || []) if (s.label && !sources.has(s.url || s.label)) sources.set(s.url || s.label, s)
  const sourceList = [...sources.values()].sort((a, b) => byName(a.label, b.label))
  const credits = new Map()
  const addCredit = (img) => {
    if (!img?.credit) return
    const c = credits.get(img.credit) || { credit: img.credit, source: img.source, n: 0 }
    c.n++
    credits.set(img.credit, c)
  }
  for (const e of ctx.events) [e.image, ...(e.photos || [])].forEach(addCredit)
  for (const c of ctx.communes) addCredit(c.image)
  const creditList = [...credits.values()].sort((a, b) => byName(a.credit, b.credit))
  const ld = graph(
    ctx,
    ncPlaceLd(siteUrl),
    {
      '@type': 'LearningResource',
      '@id': siteUrl + path,
      url: siteUrl + path,
      name: "Ressources pédagogiques sur l'histoire de la Nouvelle-Calédonie – Kanaky",
      description,
      inLanguage: 'fr',
      isAccessibleForFree: true,
      learningResourceType: ['carte interactive', 'chronologie', 'fiche'],
      isPartOf: { '@id': siteUrl + '#website' },
      publisher: ORG(siteUrl),
      about: { '@id': ncId(siteUrl) },
    },
    breadcrumbLd(siteUrl, crumbs),
  )
  const route = ([name, ids]) => {
    const list = themeEvents(ctx, ids)
    return list.length ? `        <h3>${esc(name)}</h3>\n        <ol>${list.map((e) => eventItem(root, e)).join('')}</ol>` : ''
  }
  const creditItem = (c) => `<li>${c.source ? link(c.source, c.credit) : esc(c.credit)} <small class="muted">(${plural(c.n, 'image', 'images')})</small></li>`
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>Ressources pédagogiques sur l'histoire de la Nouvelle-Calédonie</h1>
      <p>${SITE_NAME} rassemble ${ctx.events.length} événements de l'histoire de la Nouvelle-Calédonie – Kanaky, chacun avec sa fiche, ses sources et, souvent, une image. Cette page propose des pistes pour les utiliser en classe ou en autonomie : parcours chronologique, parcours thématiques, sources et crédits des images. Elle ne se substitue pas aux programmes officiels.</p>
      <h2>Utiliser la carte en classe</h2>
      <ul>
        <li>La <a href="${root}">carte interactive</a> : la frise, en bas, choisit l'année ; chaque point ouvre la fiche de son événement. Le bouton « Carte » affiche les tribus, les communes, les aires coutumières, les provinces, les villages et le relief.</li>
        <li>La <a href="${root}evenements/">chronologie</a> et les pages de chaque fiche sont lisibles sans la carte, au clavier ou avec un lecteur d'écran, et s'impriment facilement.</li>
        <li>Les pages des <a href="${root}communes/">communes et des tribus</a> permettent de partir de l'histoire d'un lieu proche des élèves.</li>
        <li>Les <a href="${root}personnages/">personnages marquants</a> ont chacun leur biographie, reliée à un événement.</li>
        <li>Les <a href="${root}gouvernements/">19 gouvernements de la Nouvelle-Calédonie</a> depuis 1999, avec leurs membres.</li>
        <li>Les <a href="${root}partis/">partis politiques</a> : idées, ligne sur l'avenir du pays et élus en fonction.</li>
        <li>Le <a href="${root}glossaire/">glossaire</a> définit les termes difficiles (coutume, chefferie, indigénat, cantonnement, statuts…) ; chaque fiche donne aussi, à la fin, ceux qu'elle emploie.</li>
      </ul>
      <h2>Parcours chronologique</h2>
      <ol>${periods.map((p) => `<li><a href="${root}${periodPath(p)}">${esc(PERIOD_PAGES[p.id].h1)}</a> <small class="muted">${plural(eventsOfPeriod(ctx, p).length, 'événement', 'événements')}</small></li>`).join('')}</ol>
      <p>Une synthèse de ces périodes est proposée sur la page <a href="${root}comprendre/">Comprendre l'histoire de la Nouvelle-Calédonie</a>.</p>
      <h2>Parcours thématiques</h2>
${ROUTES.map(route).filter(Boolean).join('\n')}
        <h3>Patrimoine et culture kanak</h3>
        <p>Le dossier <a href="${root}${THEME_PATH}">patrimoine et culture kanak</a> suit l'histoire de la culture kanak, des origines aux gestes de réconciliation. Les <a href="${root}aires-coutumieres/">aires coutumières</a> et les <a href="${root}provinces/">provinces</a> ont aussi leur page.</p>
      <h2>Sources citées</h2>
      <p>Les ${sourceList.length} sources citées par les fiches des événements (ouvrages, articles, archives, sites institutionnels). Chaque fiche donne les siennes.</p>
      <ul class="columns">${sourceList.map((s) => sourceItem(s, s.label)).join('')}</ul>
      <h2>Crédits et licences des images</h2>
      <p>Les images viennent de ${plural(creditList.length, 'source', 'sources')}. La licence de chaque image est celle de sa page d'origine, accessible par le lien de son crédit ; les textes de présentation des communes extraits de Wikipédia sont sous licence <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.fr" rel="noopener noreferrer license">CC BY-SA 4.0</a>.</p>
      <ul class="columns">${creditList.map(creditItem).join('')}</ul>
      <p>Une erreur, une source à ajouter ? Utilisez le bouton « Proposer un événement » de la carte interactive ou <a href="${REPO_ISSUES}">ouvrez un signalement</a>.</p>
    </main>`
  return { path, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* ---------- Page introuvable ---------- */
// GitHub Pages sert 404.html pour toute adresse inconnue, à n'importe quelle profondeur : liens absolus.
function notFoundPage(siteUrl) {
  const body = `    <main>
      <h1>Page introuvable</h1>
      <p>Cette adresse ne correspond à aucune page du site. Elle a peut-être changé, ou contient une faute de frappe.</p>
      <p><a class="cta" href="${esc(siteUrl)}">Ouvrir la carte interactive</a></p>
      <p><a href="${esc(siteUrl)}evenements/">Parcourir la chronologie complète, année par année</a></p>
    </main>`
  const title = `Page introuvable · ${SITE_NAME}`
  return page({ siteUrl, path: '404.html', title, description: title, image: OG_IMAGE, body, indexed: false, root: siteUrl })
}

/* ---------- Fichiers publiés ---------- */
export function seoFiles(db, siteUrl) {
  const ctx = context(db, siteUrl)
  const pages = [
    chronologyPage(ctx),
    ...ctx.events.map((e, i) => eventPage(ctx, e, ctx.events[i - 1], ctx.events[i + 1])),
    communesIndexPage(ctx),
    ...ctx.communes.map((c) => communePage(ctx, c)),
    ...ctx.tribus.filter((t) => tribuHasPage(t) && t.communeId).map((t) => tribuPage(ctx, t)),
    personnagesIndexPage(ctx),
    ...ctx.personnages.map((p) => personnagePage(ctx, p)),
    ...ctx.periods.filter((p) => PERIOD_PAGES[p.id]).map((p, i, list) => periodPage(ctx, p, list[i - 1], list[i + 1])),
    airesIndexPage(ctx),
    ...ctx.aires.map((a) => airePage(ctx, a)),
    provincesIndexPage(ctx),
    ...ctx.provinces.map((p) => provincePage(ctx, p)),
    themePage(ctx),
    comprendrePage(ctx),
    ressourcesPage(ctx),
    glossairePage(ctx),
    ...(ctx.gouvernements.length ? [gouvernementsPage(ctx)] : []),
    ...(ctx.partis.length ? [partisPage(ctx)] : []),
    apiPage(ctx),
    accessibilityPage(ctx),
  ]
  const files = pages.map((p) => ({ fileName: decodeURIComponent(p.path) + 'index.html', source: p.source }))
  files.push({ fileName: '404.html', source: notFoundPage(siteUrl) })
  files.push(...apiFiles(ctx, apiPaths))
  const paths = new Set(pages.map((p) => p.path))
  for (const [from, to] of Object.entries(MOVED)) {
    if (paths.has(to) && !paths.has(from)) files.push({ fileName: from + 'index.html', source: movedPage(siteUrl, to) })
  }

  // Sitemap : date de dernière modification et images publiées avec le site.
  const home = { path: '', lastmod: latest(pages.map((p) => p.lastmod)), images: [OG_IMAGE] }
  const entry = ({ path, lastmod, images = [] }) =>
    [
      `  <url>`,
      `    <loc>${esc(siteUrl + path)}</loc>`,
      lastmod && `    <lastmod>${esc(lastmod)}</lastmod>`,
      ...images.map((i) => `    <image:image><image:loc>${esc(siteUrl + encodeURI(i))}</image:loc></image:image>`),
      `  </url>`,
    ]
      .filter(Boolean)
      .join('\n')
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${[home, ...pages].map(entry).join('\n')}
</urlset>
`
  // Pour un site publié dans un sous-dossier (GitHub Pages), les moteurs ne lisent que le robots.txt
  // de la racine du domaine : ce fichier ne sert que si le site a son propre domaine.
  // admin.html n'est pas bloquée : son <meta name="robots" content="noindex"> doit pouvoir être lu
  // (une page bloquée par robots.txt peut quand même être indexée sans son contenu).
  const robots = `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}sitemap.xml\n`
  files.push({ fileName: 'sitemap.xml', source: sitemap }, { fileName: 'robots.txt', source: robots })
  return files
}

// Anciennes adresses de pages renommées : page de redirection (GitHub Pages ne permet pas de redirection serveur).
// Ancienne adresse → nouvelle ; ajoutée seulement si la nouvelle page existe et que l'ancienne n'existe plus.
const MOVED = {
  'evenements/palais-justice-1995/': 'evenements/palais-justice-1985/',
}
function movedPage(siteUrl, to) {
  const url = esc(siteUrl + to)
  return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <title>Page déplacée</title>
    <link rel="canonical" href="${url}" />
    <meta http-equiv="refresh" content="0; url=${url}" />
  </head>
  <body>
    <p>Cette page a changé d'adresse : <a href="${url}">${url}</a>.</p>
  </body>
</html>
`
}

// Page demandée au serveur de développement (evenements/…, communes/…, tribus/…, personnages/…).
export const SEO_PREFIXES = ['evenements', 'communes', 'tribus', 'personnages', 'accessibilite', 'periodes', 'aires-coutumieres', 'provinces', 'themes', 'comprendre', 'ressources-pedagogiques', 'glossaire', 'gouvernements', 'partis', 'api']
export function seoFile(db, siteUrl, path) {
  const wanted = decodeURIComponent(path.endsWith('/') ? path + 'index.html' : path)
  return seoFiles(db, siteUrl).find((f) => f.fileName === wanted)?.source ?? null
}

// Liste des rattachements événement → commune, pour les relire : npm run lieux
export function eventPlaces(db) {
  const ctx = context(db, '')
  return ctx.events.map((e) => {
    const p = ctx.placeOf.get(e.id)
    return { id: e.id, place: e.place, commune: p?.commune.nom || null, how: p?.how || null, km: p?.km, tribu: ctx.tribusOfEvent(e).map((t) => t.nom).join(', ') || null }
  })
}

// Balises de la page d'accueil (carte interactive).
export function homeHead(siteUrl) {
  const title = HOME_TITLE
  const db = openDb(DB_FILE, { readOnly: true })
  const description = siteData(db).description
  db.close()
  return {
    title,
    tags: [
      ['link', { rel: 'canonical', href: siteUrl }],
      ['meta', { property: 'og:site_name', content: SITE_NAME }],
      ['meta', { property: 'og:locale', content: 'fr_FR' }],
      ['meta', { property: 'og:type', content: 'website' }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:url', content: siteUrl }],
      ['meta', { property: 'og:image', content: siteUrl + OG_IMAGE }],
      ['meta', { property: 'og:image:width', content: '1200' }],
      ['meta', { property: 'og:image:height', content: '630' }],
      ['meta', { property: 'og:image:alt', content: `${SITE_NAME} · ${SITE_TAGLINE}` }],
      ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
      ['meta', { name: 'twitter:title', content: title }],
      ['meta', { name: 'twitter:description', content: description }],
      ['meta', { name: 'twitter:image', content: siteUrl + OG_IMAGE }],
    ],
    ld: {
      '@context': 'https://schema.org',
      '@graph': [
        { ...websiteLd(siteUrl, description), image: siteUrl + OG_IMAGE },
        organizationLd(siteUrl),
        {
          '@type': 'WebApplication',
          name: SITE_NAME,
          url: siteUrl,
          applicationCategory: 'EducationalApplication',
          operatingSystem: 'Tous (navigateur web)',
          inLanguage: 'fr',
          isAccessibleForFree: true,
          publisher: ORG(siteUrl),
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
          about: ncPlaceLd(siteUrl),
        },
      ],
    },
  }
}
