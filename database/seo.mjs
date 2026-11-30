/*
 * Référencement : pages HTML statiques générées à la publication à partir de la base.
 *   evenements/<id>/   une page par événement (lisible sans JavaScript, indexable)
 *   evenements/        la chronologie complète, année par année
 *   sitemap.xml, robots.txt
 * La carte interactive (index.html) reste la page principale ; chaque fiche renvoie vers elle.
 */
import { readAll } from '../src/db/read.js'
import { formatEventDate, parseDate, toDecimal } from '../src/utils/dates.js'
import { reader } from './db.mjs'

export const SITE_NAME = 'CI ROIKO'
export const SITE_TAGLINE = 'Une histoire en carte'
export const SITE_DESCRIPTION =
  "Carte interactive de l'histoire de la Nouvelle-Calédonie – Kanaky : plus de 200 événements, des premiers peuplements à aujourd'hui, avec les 347 tribus et les 33 communes."
export const OG_IMAGE = 'images/og-ci-roiko.png'

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
// JSON-LD placé dans une balise <script> : « </ » ne doit pas pouvoir la fermer.
const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`
const paragraphs = (text) => String(text || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)

// Résumé pour la balise description : premier paragraphe, coupé proprement vers 155 caractères.
export function summary(text, max = 155) {
  const first = paragraphs(text)[0] || ''
  if (first.length <= max) return first
  const cut = first.slice(0, max - 1)
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:–-]+$/, '') + '…'
}

// Date ISO 8601 acceptée par Schema.org (années sur quatre chiffres ; rien avant notre ère).
function isoDate(date) {
  const p = parseDate(date)
  if (!p || p.y < 1) return undefined
  return [String(p.y).padStart(4, '0'), p.m && String(p.m).padStart(2, '0'), p.d && String(p.d).padStart(2, '0')].filter(Boolean).join('-')
}

const isLink = (url) => /^https?:\/\//.test(url)

function siteData(db) {
  const data = readAll(reader(db))
  const events = data.events
    .map((e, position) => ({ ...e, t: toDecimal(parseDate(e.date)), position, dateText: formatEventDate(e) }))
    .filter((e) => Number.isFinite(e.t))
    .sort((a, b) => a.t - b.t || a.position - b.position)
    .map((e) => ({ ...e, year: Math.floor(e.t) }))
  return { events, categories: data.categories }
}

/* ---------- Gabarit commun ---------- */
const STYLE = `
:root { --primary: #1f4d2e; --ink: #1d2420; --muted: #5d6b62; --sand: #f6f1e7; --line: #e2dccd; --accent: #c2410c; }
* { box-sizing: border-box; }
body { margin: 0; font: 17px/1.65 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--ink); background: #fbf9f4; }
a { color: var(--primary); }
.site-header { background: var(--primary); color: #fff; padding: 0.8rem 1.2rem; display: flex; flex-wrap: wrap; gap: 0.4rem 1.2rem; align-items: baseline; justify-content: space-between; }
.site-header a { color: #fff; text-decoration: none; }
.brand { font-weight: 800; font-size: 1.2rem; }
.site-header nav a { margin-left: 1rem; font-size: 0.95rem; opacity: 0.9; }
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
figure img { max-width: 100%; max-height: 100%; object-fit: contain; }
figcaption { font-size: 0.8rem; color: var(--muted); margin-top: 0.3rem; }
.cta { display: inline-block; margin: 1rem 0; padding: 0.6rem 1.1rem; border-radius: 10px; background: var(--primary); color: #fff; text-decoration: none; font-weight: 600; }
.pager { display: flex; justify-content: space-between; gap: 1rem; margin-top: 2.5rem; padding-top: 1rem; border-top: 1px solid var(--line); font-size: 0.95rem; }
.pager a { max-width: 48%; }
.years { list-style: none; padding: 0; }
.years li { margin: 0.35rem 0; }
.years small { color: var(--muted); }
.site-footer { border-top: 1px solid var(--line); padding: 1.2rem; text-align: center; font-size: 0.85rem; color: var(--muted); }
`

function page({ siteUrl, path, title, description, image, type = 'website', body, ld }) {
  const url = siteUrl + path
  const root = path.split('/').filter(Boolean).map(() => '../').join('') || './'
  const ogImage = isLink(image) ? image : siteUrl + image
  return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; script-src 'none'; base-uri 'none'; form-action 'none'" />
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}" />
    <link rel="canonical" href="${esc(url)}" />
    <link rel="icon" type="image/png" href="${root}images/case_kanak_icone.png" />
    <meta name="theme-color" content="#1f4d2e" />
    <meta property="og:site_name" content="${SITE_NAME}" />
    <meta property="og:locale" content="fr_FR" />
    <meta property="og:type" content="${type}" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${esc(url)}" />
    <meta property="og:image" content="${esc(ogImage)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(title)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <meta name="twitter:image" content="${esc(ogImage)}" />
    <style>${STYLE.trim()}</style>
    ${jsonLd(ld)}
  </head>
  <body>
    <header class="site-header">
      <a class="brand" href="${root}">${SITE_NAME}</a>
      <nav aria-label="Navigation principale">
        <a href="${root}">Carte interactive</a>
        <a href="${root}evenements/">Chronologie</a>
      </nav>
    </header>
${body}
    <footer class="site-footer">
      <p>${SITE_NAME} · ${SITE_TAGLINE} – histoire de la Nouvelle-Calédonie – Kanaky. <a href="${root}evenements/">Chronologie complète</a> · <a href="${root}">Carte interactive</a></p>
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

const websiteLd = (siteUrl) => ({ '@type': 'WebSite', '@id': siteUrl + '#website', url: siteUrl, name: SITE_NAME, description: SITE_DESCRIPTION, inLanguage: 'fr' })

/* ---------- Page d'un événement ---------- */
function eventPage(siteUrl, e, prev, next, categories) {
  const path = `evenements/${e.id}/`
  const root = '../../'
  const src = (url) => (isLink(url) ? url : root + url)
  const images = [e.image, ...(e.photos || [])].filter((i) => i?.url)
  const category = categories[e.category]?.label
  const description = summary(e.description)
  const crumbs = [['Accueil', ''], ['Chronologie', 'evenements/'], [e.title, path]]
  const place = e.coords
    ? { '@type': 'Place', name: e.place, geo: { '@type': 'GeoCoordinates', latitude: e.coords[0], longitude: e.coords[1] } }
    : { '@type': 'Place', name: e.place }
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      websiteLd(siteUrl),
      {
        '@type': 'Article',
        '@id': siteUrl + path + '#article',
        headline: e.title.slice(0, 110),
        description,
        url: siteUrl + path,
        mainEntityOfPage: siteUrl + path,
        inLanguage: 'fr',
        isPartOf: { '@id': siteUrl + '#website' },
        image: images.length ? images.map((i) => (isLink(i.url) ? i.url : siteUrl + i.url)) : [siteUrl + OG_IMAGE],
        articleSection: category,
        temporalCoverage: e.dateText,
        about: {
          '@type': 'Event',
          name: e.title,
          ...(isoDate(e.date) && { startDate: isoDate(e.date) }),
          ...(isoDate(e.endDate) && { endDate: isoDate(e.endDate) }),
          location: place,
        },
        citation: (e.sources || []).map((s) => ({ '@type': 'CreativeWork', name: s.label, ...(s.url && { url: s.url }) })),
      },
      breadcrumbLd(siteUrl, crumbs),
    ],
  }
  const figures = images
    .map(
      (img, i) => `      <figure>
        <div class="frame"><img src="${esc(src(img.url))}" alt="${esc(img.alt || e.title)}" ${i ? 'loading="lazy" ' : 'fetchpriority="high" '}decoding="async" /></div>
        ${img.credit ? `<figcaption>${img.source ? `<a href="${esc(img.source)}" rel="noopener noreferrer">${esc(img.credit)}</a>` : esc(img.credit)}</figcaption>` : ''}
      </figure>`,
    )
    .join('\n')
  const list = (title, items, render) => (items?.length ? `      <h2>${title}</h2>\n      <ul>${items.map(render).join('')}</ul>` : '')
  const link = (l, label) => (l.url ? `<li><a href="${esc(l.url)}" rel="noopener noreferrer">${esc(label)}</a></li>` : `<li>${esc(label)}</li>`)
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <article>
        <h1>${esc(e.title)}</h1>
        <dl class="meta">
          <div><dt>Date</dt><dd>${esc(e.dateText)}</dd></div>
          <div><dt>Lieu</dt><dd>${esc(e.place)}</dd></div>
          ${category ? `<div><dt>Thème</dt><dd>${esc(category)}</dd></div>` : ''}
        </dl>
${figures}
        ${paragraphs(e.description).map((p) => `<p>${esc(p)}</p>`).join('\n        ')}
        <a class="cta" href="${root}#evenement=${encodeURIComponent(e.id)}">Voir « ${esc(e.title)} » sur la carte interactive</a>
${list('Vidéos', e.videos, (v) => link(v, v.label || v.url))}
${list('Sources et pour aller plus loin', e.sources, (s) => link(s, s.label))}
      </article>
      <nav class="pager" aria-label="Événements voisins">
        ${prev ? `<a href="../${prev.id}/" rel="prev">← ${esc(prev.title)} (${esc(prev.dateText)})</a>` : '<span></span>'}
        ${next ? `<a href="../${next.id}/" rel="next">${esc(next.title)} (${esc(next.dateText)}) →</a>` : '<span></span>'}
      </nav>
    </main>`
  const image = images[0]?.url || OG_IMAGE
  // Titre court dans les résultats de recherche (~65 caractères) : le nom du site saute si le titre est long.
  const full = `${e.title} (${e.dateText}) · ${SITE_NAME}`
  const title = full.length <= 65 ? full : `${e.title} (${e.dateText})`
  return page({ siteUrl, path, title, description, image, type: 'article', body, ld })
}

/* ---------- Chronologie ---------- */
function chronologyPage(siteUrl, events) {
  const path = 'evenements/'
  const root = '../'
  const byYear = new Map()
  for (const e of events) byYear.set(e.year, [...(byYear.get(e.year) || []), e])
  const yearTitle = (y) => (y < 0 ? `${-y} av. J.-C.` : String(y))
  const title = `Chronologie de la Nouvelle-Calédonie – Kanaky, année par année · ${SITE_NAME}`
  const description = `Les ${events.length} événements de l'histoire de la Nouvelle-Calédonie – Kanaky, des premiers peuplements austronésiens aux accords de Matignon, de Nouméa et de Bougival.`
  const crumbs = [['Accueil', ''], ['Chronologie', path]]
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      websiteLd(siteUrl),
      {
        '@type': 'CollectionPage',
        '@id': siteUrl + path,
        url: siteUrl + path,
        name: 'Chronologie de la Nouvelle-Calédonie – Kanaky',
        description,
        inLanguage: 'fr',
        isPartOf: { '@id': siteUrl + '#website' },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: events.length,
          itemListElement: events.map((e, i) => ({ '@type': 'ListItem', position: i + 1, url: `${siteUrl}evenements/${e.id}/`, name: e.title })),
        },
      },
      breadcrumbLd(siteUrl, crumbs),
    ],
  }
  const sections = [...byYear]
    .map(
      ([y, list]) => `      <section aria-labelledby="annee-${y}">
        <h2 id="annee-${y}">${yearTitle(y)}</h2>
        <ul class="years">${list
          .map((e) => `<li><a href="${e.id}/">${esc(e.title)}</a> <small>${esc(e.dateText)} · ${esc(e.place)}</small></li>`)
          .join('')}</ul>
      </section>`,
    )
    .join('\n')
  const body = `    <main>
      ${breadcrumbHtml(root, crumbs)}
      <h1>Chronologie de la Nouvelle-Calédonie – Kanaky</h1>
      <p>${esc(SITE_DESCRIPTION)} Chaque événement a sa fiche, avec ses sources ; la <a href="${root}">carte interactive</a> les montre année par année.</p>
${sections}
    </main>`
  return page({ siteUrl, path, title, description, image: OG_IMAGE, body, ld })
}

/* ---------- Fichiers publiés ---------- */
export function seoFiles(db, siteUrl) {
  const { events, categories } = siteData(db)
  const files = [{ fileName: 'evenements/index.html', source: chronologyPage(siteUrl, events) }]
  events.forEach((e, i) => {
    files.push({ fileName: `evenements/${e.id}/index.html`, source: eventPage(siteUrl, e, events[i - 1], events[i + 1], categories) })
  })
  const urls = ['', 'evenements/', ...events.map((e) => `evenements/${e.id}/`)]
  files.push({
    fileName: 'sitemap.xml',
    source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(siteUrl + u)}</loc></url>`).join('\n')}\n</urlset>\n`,
  })
  // Pour un site publié dans un sous-dossier (GitHub Pages), les moteurs ne lisent que le robots.txt
  // de la racine du domaine : ce fichier ne sert que si le site a son propre domaine.
  files.push({ fileName: 'robots.txt', source: `User-agent: *\nAllow: /\nDisallow: /admin.html\n\nSitemap: ${siteUrl}sitemap.xml\n` })
  return files
}

// Page demandée au serveur de développement (evenements/… uniquement).
export function seoFile(db, siteUrl, path) {
  const wanted = path.endsWith('/') ? path + 'index.html' : path
  return seoFiles(db, siteUrl).find((f) => f.fileName === wanted)?.source ?? null
}

// Balises de la page d'accueil (carte interactive).
export function homeHead(siteUrl) {
  const title = `${SITE_NAME} · Histoire de la Nouvelle-Calédonie – Kanaky en carte`
  return {
    title,
    tags: [
      ['link', { rel: 'canonical', href: siteUrl }],
      ['meta', { property: 'og:site_name', content: SITE_NAME }],
      ['meta', { property: 'og:locale', content: 'fr_FR' }],
      ['meta', { property: 'og:type', content: 'website' }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: SITE_DESCRIPTION }],
      ['meta', { property: 'og:url', content: siteUrl }],
      ['meta', { property: 'og:image', content: siteUrl + OG_IMAGE }],
      ['meta', { property: 'og:image:width', content: '1200' }],
      ['meta', { property: 'og:image:height', content: '630' }],
      ['meta', { property: 'og:image:alt', content: `${SITE_NAME} · ${SITE_TAGLINE}` }],
      ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
      ['meta', { name: 'twitter:title', content: title }],
      ['meta', { name: 'twitter:description', content: SITE_DESCRIPTION }],
      ['meta', { name: 'twitter:image', content: siteUrl + OG_IMAGE }],
    ],
    ld: {
      '@context': 'https://schema.org',
      '@graph': [
        { ...websiteLd(siteUrl), image: siteUrl + OG_IMAGE },
        {
          '@type': 'WebApplication',
          name: SITE_NAME,
          url: siteUrl,
          applicationCategory: 'EducationalApplication',
          operatingSystem: 'Tous (navigateur web)',
          inLanguage: 'fr',
          isAccessibleForFree: true,
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
          about: { '@type': 'Place', name: 'Nouvelle-Calédonie', alternateName: 'Kanaky' },
        },
      ],
    },
  }
}
