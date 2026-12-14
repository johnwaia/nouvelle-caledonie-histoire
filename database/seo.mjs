/*
 * Référencement : pages HTML statiques générées à la publication à partir de la base.
 *   evenements/<id>/   une page par événement (lisible sans JavaScript, indexable)
 *   evenements/        la chronologie complète, année par année
 *   communes/<id>/     une page par commune : histoire, tribus, événements liés
 *   communes/          la liste des communes, par province
 *   tribus/<id>/       une page par tribu dont l'histoire est connue (les autres sont sur la page de leur commune)
 *   personnages/<id>/  une page par personnage marquant ; personnages/ : leur liste
 *   sitemap.xml, robots.txt, 404.html
 * La carte interactive (index.html) reste la page principale ; chaque page renvoie vers elle.
 */
import { readAll } from '../src/db/read.js'
import { formatEventDate, parseDate, toDecimal } from '../src/utils/dates.js'
import { communePath, eventPath, personnagePath, tribuHasPage, tribuPath } from '../src/utils/pages.js'
import { communeOfEvent, norm, wordRe } from '../src/utils/rattachement.js'
import { listItem } from '../src/utils/text.js'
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
const deCommune = (nom) => (/^Île/.test(nom) ? `de l'${nom}` : nom === 'Mont-Dore' ? 'du Mont-Dore' : `de ${nom}`)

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
function siteData(db) {
  const data = readAll(reader(db))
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
    periods: data.periods || [],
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
.brand strong { font-size: 1.2rem; letter-spacing: 0.02em; }
.brand-nom { position: relative; align-self: flex-start; cursor: help; }
.brand .brand-sens { position: absolute; left: 0; top: calc(100% + 6px); z-index: 1200; white-space: nowrap; padding: 0.25rem 0.6rem; border-radius: 6px; background: #fff; color: #1d4a2a; font-size: 0.8rem; font-weight: 600; font-style: italic; letter-spacing: 0; text-shadow: none; box-shadow: 0 3px 10px rgba(0, 0, 0, 0.25); opacity: 0; transform: translateY(-4px); pointer-events: none; transition: opacity 0.15s, transform 0.15s; }
.brand:hover .brand-sens, .brand:focus-visible .brand-sens { opacity: 1; transform: none; pointer-events: auto; }
.brand .brand-sens::before { content: ''; position: absolute; left: 0; right: 0; bottom: 100%; height: 8px; }
@media (prefers-reduced-motion: reduce) { .brand .brand-sens { transition: none; } }
.brand span { font-size: 0.82rem; opacity: 0.8; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5); }
/* Rubriques : mêmes liens texte que sur la carte interactive (rubrique courante soulignée) */
.site-header nav { display: flex; flex-wrap: wrap; gap: 0.1rem 0.9rem; margin-top: 0.25rem; font-size: 0.82rem; font-weight: 600; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5); }
.site-header nav a { border-bottom: 2px solid transparent; padding: 0.1rem 0; white-space: nowrap; }
.site-header nav a:hover { border-bottom-color: rgba(255, 255, 255, 0.75); }
.site-header nav a[aria-current] { border-bottom-color: #fff; }
.site-header a:focus-visible, .skip:focus-visible { outline: 2px solid #e07a2f; outline-offset: 2px; }
@media (max-width: 760px) {
  .site-header { padding: 0.45rem 0.8rem calc(0.45rem + var(--wave) - 8px); }
  .brand span { display: none; }
  .site-header nav { gap: 0 0.6rem; margin-top: 0.15rem; font-size: 0.75rem; }
}
main { max-width: 760px; margin: 0 auto; padding: 1.2rem 1.2rem 3rem; }
.breadcrumb { font-size: 0.85rem; color: var(--muted); margin: 0 0 1rem; }
.breadcrumb ol { list-style: none; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 0.3rem; }
.breadcrumb li + li::before { content: "›"; margin-right: 0.3rem; }
h1 { color: var(--primary); line-height: 1.25; margin: 0 0 0.8rem; font-size: 1.9rem; }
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
.years li { margin: 0.35rem 0; }
.years small, .muted { color: var(--muted); }
.columns { columns: 2 14rem; padding-left: 1.1rem; }
.columns li { break-inside: avoid; margin: 0.15rem 0; }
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
  ['communes/', 'Communes et tribus'],
  ['personnages/', 'Personnages'],
  ['accessibilite/', 'Accessibilité'],
]

// indexed = false : page hors index (404), sans adresse canonique ; root : préfixe des liens (absolu pour la 404,
// servie à n'importe quelle adresse).
function page({ siteUrl, path, title, description, image, type = 'website', body, ld, indexed = true, root }) {
  const url = siteUrl + path
  root ??= path.split('/').filter(Boolean).map(() => '../').join('') || './'
  const ogImage = isLink(image) ? image : siteUrl + image
  // Rubrique de la page courante (et bouton blanc de l'en-tête) : aria-current="page" sur la page
  // d'accueil de la rubrique elle-même, aria-current="true" sur ses sous-pages (commune, personnage…).
  const current = (href) => (href === path ? ' aria-current="page"' : href && path.startsWith(href) ? ' aria-current="true"' : '')
  const nav = NAV.map(([href, label]) => `<a href="${root}${href}"${current(href)}>${label}</a>`)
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
    <style>${STYLE.trim()}</style>
    ${ld ? jsonLd(ld) : ''}
  </head>
  <body>
    <a class="skip" href="#contenu">Aller au contenu</a>
    <header class="site-header">
      <div class="brand-col">
        <a class="brand" href="${root}"><strong class="brand-nom">${SITE_NAME}<em class="brand-sens"> toujours vivant</em></strong><span>Une histoire en carte, des premiers peuplements à aujourd'hui</span></a>
        <nav aria-label="Navigation principale">
          ${nav.join('\n          ')}
        </nav>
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
const eventItem = (root, e) => `<li><a href="${root}${eventPath(e.id)}">${esc(e.title)}</a> <small class="muted">${esc(e.dateText)}</small></li>`

// Texte des biographies : lignes « - … » en liste, **…** en gras (comme sur la carte).
function richText(text) {
  const bold = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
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
  const per = ctx.periods.find((p) => year >= p.from && (p.to == null || year < p.to)) || ctx.periods.at(-1)
  if (per) {
    const from = per.from < 0 ? `${-per.from} av. J.-C.` : String(Math.floor(per.from))
    const span = per.to == null ? `depuis ${from}` : `de ${from} à ${Math.floor(per.to)}`
    items.push(`<p><strong>Période :</strong> ${esc(per.name)}, ${esc(span)}.</p>`)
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
  const description = summary(e.description)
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
        ${paragraphs(e.description).map(paragraphHtml).join('\n        ')}
        <a class="cta" href="${root}#evenement=${encodeURIComponent(e.id)}">Voir « ${esc(e.title)} » sur la carte interactive</a>
${section(peopleTitle, people, personItem)}
${section('Vidéos', e.videos, (v) => sourceItem(v, v.label || v.url))}
${eventContext(ctx, e, root, new Set([...near.place, ...near.theme, prev, next].filter(Boolean).map((x) => x.id)))}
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
          <h3 id="${id}">${yearText(y)}</h3>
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
        <h2 id="periode-${esc(p.id)}">${esc(p.name)} <small class="muted">(${periodRange(p)})</small></h2>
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
      <p>Voir aussi : <a href="${root}communes/">l'histoire des ${ctx.communes.length} communes et de leurs tribus</a> · <a href="${root}personnages/">les personnages marquants</a>.</p>
      <nav aria-label="Périodes de la chronologie"><ul class="years">${toc}</ul></nav>
${blocks.join('\n')}
    </main>`
  return { path, lastmod, source: page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld }) }
}

/* ---------- Communes ---------- */
// Ligne courte terminée par un point (« Époque précoloniale. ») : intertitre, comme sur la carte.
const historyLine = (p) => (p.length < 70 && /^[^.]+\.$/.test(p) ? `<h3>${esc(p.slice(0, -1))}</h3>` : `<p>${esc(p)}</p>`)

function communePage(ctx, c) {
  const { siteUrl } = ctx
  const path = communePath(c.id)
  const root = '../../'
  const tribus = ctx.tribusOf(c.id)
  const events = ctx.eventsOf(c.id)
  const histoire = c.histoireManuelle || c.histoire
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
      ...(c.coords && { geo: geoLd(c.coords) }),
      ...(c.image && { image: absolute(siteUrl, c.image.url) }),
      ...(c.wikipedia && { sameAs: c.wikipedia }),
      containedInPlace: { '@type': 'AdministrativeArea', name: provinceName(c.province) },
      containsPlace: tribus.map((t) => ({ '@type': 'Place', name: t.nom, url: siteUrl + tribuPath(t, c.id) })),
    },
    breadcrumbLd(siteUrl, crumbs),
  )
  const tribuItem = (t) => {
    const local = t.nomLocal && t.nomLocal !== t.nom ? ` <span class="muted">(${esc(t.nomLocal)})</span>` : ''
    const name = tribuHasPage(t) ? `<a href="${root}${tribuPath(t)}">${esc(t.nom)}</a>` : `<strong>${esc(t.nom)}</strong>`
    return `<li id="${esc(t.id)}">${name}${local} · <a href="${root}#tribu=${encodeURIComponent(t.id)}">sur la carte</a></li>`
  }
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <article>
        <h1>Histoire ${esc(deCommune(c.nom))}</h1>
        <dl class="meta">
          <div><dt>Province</dt><dd>${esc(provinceName(c.province))}</dd></div>
          <div><dt>Aire coutumière</dt><dd>${esc(c.aire)}</dd></div>
          <div><dt>Tribus</dt><dd>${tribus.length}</dd></div>
          <div><dt>Événements</dt><dd>${events.length}</dd></div>
        </dl>
${c.image ? figure(ctx, root, c.image, c.image.alt || c.nom, true) : ''}
        ${lines(c.resume).map((p) => `<p>${esc(p)}</p>`).join('\n        ')}
        <a class="cta" href="${root}#commune=${encodeURIComponent(c.id)}">Voir ${esc(c.nom)} sur la carte interactive</a>
${histoire ? `      <h2>Histoire</h2>\n        ${lines(histoire).map(historyLine).join('\n        ')}` : ''}
${section(`Événements ${esc(aCommune(c.nom))}`, events, (e) => eventItem(root, e))}
${section(`Les ${tribus.length} tribus ${esc(deCommune(c.nom))}`, tribus, tribuItem, ' class="columns"')}
${section('Sources et pour aller plus loin', [...(c.wikipedia ? [{ label: `${c.nom} sur Wikipédia`, url: c.wikipedia }] : []), ...(c.sources || [])], (s) => sourceItem(s, s.label))}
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
              `<li><a href="${encodeURIComponent(c.id)}/">${esc(c.nom)}</a> <small>aire ${esc(c.aire)} · ${ctx.tribusOf(c.id).length} tribus · ${ctx.eventsOf(c.id).length} événements</small></li>`,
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
    summary(t.origines ? `${head}. ${t.origines}` : `${head}, Nouvelle-Calédonie – Kanaky.`, 160)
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
          <div><dt>Aire coutumière</dt><dd>${esc(t.aire)}</dd></div>
          ${t.ile ? `<div><dt>Île</dt><dd>${esc(t.ile)}</dd></div>` : ''}
        </dl>
${t.origines ? `      <h2>Origines</h2>\n        ${lines(t.origines).map((p) => `<p>${esc(p)}</p>`).join('\n        ')}` : ''}
${section('Événements marquants', t.evenements, (x) => `<li><strong>${esc(x.date)}</strong> : ${esc(x.texte)}</li>`)}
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
        ${richText(p.legende)}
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
      <p>Cette déclaration s'applique au site ${esc(siteUrl)} : la carte interactive et les pages de la chronologie, des communes, des tribus et des personnages.</p>

      <h2>État de conformité</h2>
      <p>Le site est <strong>non conforme</strong> au RGAA 4.1.2 : il n'a pas encore fait l'objet d'un audit complet de conformité. Les améliorations listées ci-dessous ont été vérifiées, sans évaluation de l'ensemble des 106 critères.</p>

      <h2>Mesures prises</h2>
      <ul>
        <li>Langue de chaque page déclarée (français) et titre de page explicite.</li>
        <li>Lien d'évitement « Aller au contenu » en tête des pages, visible dès qu'il reçoit le focus du clavier.</li>
        <li>Zones de la page structurées : en-tête, navigation principale, fil d'Ariane, contenu principal, pied de page.</li>
        <li>Même navigation principale sur la carte interactive et sur les pages statiques (Chronologie, Communes et tribus, Personnages, Accessibilité), avec la rubrique courante signalée.</li>
        <li>Navigation complète au clavier : boutons de l'en-tête, frise des années et des mois, points de la carte (tribus, communes, événements), noms des aires coutumières et des provinces, fiches et formulaires ; focus toujours visible. Entrée ou Espace ouvre la fiche d'un point de la carte. La carte n'a pas de boutons de zoom : une fois la carte sélectionnée au clavier, les touches + et − l'agrandissent ou la réduisent et les flèches la déplacent (ou la molette, le pincement, le double-clic).</li>
        <li>Parcours au clavier raccourci : un lien « Passer les points de la carte » évite les marqueurs ; la frise ne présente qu'une année dans l'ordre de tabulation, les flèches gauche et droite (Début, Fin) passant d'une année à l'autre.</li>
        <li>Points de la carte nommés pour les lecteurs d'écran (titre de l'événement, nom de la tribu ou de la commune) ; leurs infobulles restent affichées au survol de l'infobulle elle-même et se ferment avec Échap.</li>
        <li>Fiches (événement, tribu, commune, aire coutumière, province) se comportant comme de vraies boîtes de dialogue : le reste de la page est inactivé, la tabulation reste dans la fiche, Échap la ferme et le focus revient sur l'élément qui l'avait ouverte.</li>
        <li>Recherche construite comme une liste de suggestions accessible (combobox) : nombre de résultats annoncé, flèches haut et bas pour parcourir, Entrée pour choisir, Échap pour fermer ; champ doté d'une étiquette.</li>
        <li>Changement d'année annoncé aux lecteurs d'écran (année et nombre d'événements sur la carte) ; dans la galerie d'une fiche, le numéro de l'image n'est annoncé qu'après une action de l'utilisateur, et chaque image a son propre texte de remplacement.</li>
        <li>Bouton « Animations » (menu « Carte », rubrique « Mouvements », et panneau « Légendes » de l'en-tête) pour arrêter et relancer la vidéo de l'en-tête, les nuages décoratifs qui traversent la carte, la houle des vagues de la frise lors d'un passage rapide entre plusieurs années, les pulsations des points et les logos animés ; ce choix est mémorisé. Le défilement automatique de la galerie a son propre bouton pause et s'arrête dès que le focus du clavier ou la souris s'y trouve.</li>
        <li>Bouton « Carte » placé en bas à droite de la carte : il indique s'il est ouvert, ses boutons à bascule sont annoncés comme enfoncés ou non (tribus, communes, aires coutumières, provinces, relief, villages et hameaux, mines, groupes économiques, animations), Échap ferme le menu et rend le focus au bouton. Tant qu'un calque est affiché (sauf le relief), les événements de l'année, le personnage et la barre des mois sont masqués ; ils reviennent quand on retire le calque ou qu'on change d'année. Quand l'année est affichée mois par mois, ce bouton est masqué pour alléger la carte ; le réglage « Animations » reste alors disponible dans le panneau « Légendes » de l'en-tête.</li>
        <li>Villages et hameaux, mines et groupes économiques : chaque point (village, hameau, mine, usine, emplacement d'une entreprise) est un bouton accessible au clavier, avec un nom (« Village Ouaco (Kaala-Gomen) », « Mine Poum », « Leader Price (Nouméa) »…), qui ouvre sa fiche comme celle d'une tribu : le focus va au bouton Fermer, reste dans la fiche, et Échap la ferme en rendant le focus au point. Les images ont une alternative textuelle (logo, vue aérienne du lieu) et, dans la fiche d'une entreprise, les autres entreprises du groupe (y compris celles sans emplacement connu) et ses autres emplacements sont des boutons qui ouvrent leur fiche. Dans la fiche d'un village, la commune et les événements qui s'y sont déroulés sont des boutons qui ouvrent leur fiche ; de même pour les événements de la frise dans la fiche d'une tribu. Communes et mines ne s'affichent pas en même temps ; villages, mines et groupes non plus, ni les villages avec les tribus ou les communes. Pendant leur affichage, les événements de la frise sont masqués.</li>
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
    accessibilityPage(ctx),
  ]
  const files = pages.map((p) => ({ fileName: decodeURIComponent(p.path) + 'index.html', source: p.source }))
  files.push({ fileName: '404.html', source: notFoundPage(siteUrl) })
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
  const robots = `User-agent: *\nAllow: /\nDisallow: /admin.html\n\nSitemap: ${siteUrl}sitemap.xml\n`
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
export const SEO_PREFIXES = ['evenements', 'communes', 'tribus', 'personnages', 'accessibilite']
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
          about: { '@type': 'Place', name: 'Nouvelle-Calédonie', alternateName: 'Kanaky' },
        },
      ],
    },
  }
}
