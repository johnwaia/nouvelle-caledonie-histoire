import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import kanakyDatabase from './database/vite-plugin.mjs'
import { homeHead } from './database/seo.mjs'

// Page d'administration publiée : elle ne peut charger que les scripts du site et n'appeler que GitHub et le service des demandes,
// pour que le jeton saisi ne puisse pas partir ailleurs.
const adminPolicy = (demandesUrl) => [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  `connect-src 'self' https://api.github.com ${demandesUrl ? new URL(demandesUrl).origin : ''}`.trim(),
  "img-src 'self' https: blob: data:",
  "base-uri 'none'",
  "form-action 'none'",
  'upgrade-insecure-requests',
].join('; ')
// Site public : seuls ses propres scripts s'exécutent ; il n'envoie des données qu'au service des demandes.
// Les images peuvent venir d'autres sites (Wikimedia, fond de carte…). Styles en ligne : marqueurs de Leaflet.
const sitePolicy = (demandesUrl) => [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  `connect-src 'self' ${demandesUrl ? new URL(demandesUrl).origin : ''}`.trim(),
  "img-src 'self' https: blob: data:",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  'upgrade-insecure-requests', // toute ressource demandée en http:// l'est en https://
].join('; ')
// Page d'accueil publiée : politique de sécurité, adresse canonique, partage (Open Graph) et données structurées.
const headTags = (demandesUrl, siteUrl) => ({
  name: 'head-tags',
  apply: 'build',
  transformIndexHtml: (html, { path }) => {
    const policy = path === '/admin.html' ? adminPolicy(demandesUrl) : sitePolicy(demandesUrl)
    const tags = [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }]
    if (path === '/admin.html') return tags
    const home = homeHead(siteUrl)
    for (const [tag, attrs] of home.tags) tags.push({ tag, attrs, injectTo: 'head' })
    tags.push({ tag: 'script', attrs: { type: 'application/ld+json' }, children: JSON.stringify(home.ld).replaceAll('<', String.raw`\u003c`), injectTo: 'head' })
    return tags
  },
})

// L'administration en ligne modifie le dépôt et la branche qui publient le site (variables de GitHub Actions) :
// un site de test ne modifie donc que son propre dépôt.
const REPOSITORY = process.env.GITHUB_REPOSITORY || 'johnwaia/nouvelle-caledonie-histoire'
const define = {
  __REPO__: JSON.stringify(REPOSITORY),
  __BRANCH__: JSON.stringify(process.env.GITHUB_REF_NAME || 'main'),
}

// Adresse publique du site (adresses canoniques, sitemap, partage). SITE_URL la remplace, par exemple pour un domaine propre.
const [owner, repo] = REPOSITORY.split('/')
const SITE_URL = (process.env.SITE_URL || `https://${owner.toLowerCase()}.github.io/${repo}/`).replace(/\/?$/, '/')

// base './' : le site fonctionne dans n'importe quel sous-dossier (GitHub Pages, Netlify, serveur statique…)
export default defineConfig(({ mode }) => ({
  base: './',
  define,
  plugins: [vue(), kanakyDatabase({ siteUrl: SITE_URL }), headTags(loadEnv(mode, process.cwd()).VITE_DEMANDES_URL, SITE_URL)],
  build: { rollupOptions: { input: ['index.html', 'admin.html'] } },
}))
