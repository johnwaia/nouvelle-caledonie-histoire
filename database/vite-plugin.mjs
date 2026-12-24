// Publie la base avec le site : data/kanaky.sqlite (sans les images) et chaque image en fichier séparé,
// pour que le navigateur ne télécharge que celles qu'il affiche.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DB_FILE, openDb, publicDatabase } from './db.mjs'
import { SEO_PREFIXES, seoFile, seoFiles, siteCounts } from './seo.mjs'

// Service worker (src/sw.js), complété par la liste des fichiers à garder hors ligne.
function serviceWorker(bundle, images) {
  const scripts = Object.keys(bundle).filter((f) => f.startsWith('assets/') && !f.startsWith('assets/admin-'))
  const logos = images.filter((id) => id.startsWith('images/logos/'))
  const files = [...scripts, ...logos, 'images/case_kanak_icone.png', 'images/case_kanak_tribu.png']
  const source = readFileSync(new URL('../src/sw.js', import.meta.url), 'utf8')
  const version = createHash('sha256').update(source + files.toSorted((a, b) => a.localeCompare(b)).join()).digest('hex').slice(0, 12)
  return source.replace('__VERSION__', version).replace("['__FILES__']", () => JSON.stringify(files.map(encodeURI)))
}

const unix = (p) => p.replaceAll('\\', '/')
// Type des pages de référencement servies en développement (sitemap.xml, robots.txt, pages HTML, fichiers de l'API).
const CONTENT_TYPES = { xml: 'application/xml', txt: 'text/plain', json: 'application/json; charset=utf-8', geojson: 'application/geo+json; charset=utf-8' }
function contentType(path) {
  const extension = path.split('.').pop()
  return Object.hasOwn(CONTENT_TYPES, extension) ? CONTENT_TYPES[extension] : 'text/html; charset=utf-8'
}

export default function kanakyDatabase({ siteUrl }) {
  return {
    name: 'kanaky-database',

    // Accueil : nombres d'événements, de tribus et de communes lus dans la base ({{NB_…}} dans index.html).
    transformIndexHtml(html) {
      if (!html.includes('{{NB_')) return html
      const db = openDb(DB_FILE, { readOnly: true })
      const n = siteCounts(db)
      db.close()
      return html.replaceAll('{{NB_EVENEMENTS}}', n.events).replaceAll('{{NB_TRIBUS}}', n.tribus).replaceAll('{{NB_COMMUNES}}', n.communes)
    },

    // Serveur de développement : lecture directe dans la base, page rechargée si elle change.
    configureServer(server) {
      server.watcher.add(DB_FILE)
      server.watcher.on('change', (f) => {
        if (unix(f) === unix(DB_FILE)) server.ws.send({ type: 'full-reload' })
      })
      server.middlewares.use((req, res, next) => {
        const path = new URL(req.url, 'http://localhost').pathname.slice(1)
        // Pages de référencement (fiches, chronologie, communes, tribus, personnages, sitemap), produites à la demande.
        const prefix = path.split('/')[0]
        if (SEO_PREFIXES.includes(prefix) || ['sitemap.xml', 'robots.txt', '404.html'].includes(path)) {
          const db = openDb(DB_FILE, { readOnly: true })
          const page = seoFile(db, siteUrl, SEO_PREFIXES.includes(path) ? path + '/' : path)
          db.close()
          if (!page) return next()
          res.setHeader('Content-Type', contentType(path))
          res.end(page)
          return
        }
        if (path === 'data/kanaky.sqlite') {
          res.setHeader('Cache-Control', 'no-cache')
          res.end(publicDatabase())
          return
        }
        if (!path.startsWith('images/')) return next()
        const db = openDb(DB_FILE, { readOnly: true })
        const row = db.prepare('SELECT mime, data FROM image_data WHERE image_id = ?').get(decodeURIComponent(path))
        db.close()
        if (!row) return next()
        res.setHeader('Cache-Control', 'no-cache')
        res.setHeader('Content-Type', row.mime)
        res.end(Buffer.from(row.data))
      })
    },

    // En dernier : la liste des fichiers du site est alors complète.
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        // Commit publié : l'administration sait ainsi quand le site est à jour.
        const version = JSON.stringify({ commit: process.env.GITHUB_SHA || null })
        this.emitFile({ type: 'asset', fileName: 'data/version.json', source: version })
        this.emitFile({ type: 'asset', fileName: 'data/kanaky.sqlite', source: publicDatabase() })
        const db = openDb(DB_FILE, { readOnly: true })
        const images = db.prepare('SELECT image_id, data FROM image_data').all()
        for (const { image_id, data } of images) {
          this.emitFile({ type: 'asset', fileName: image_id, source: data })
        }
        // Référencement : pages HTML des événements, communes, tribus et personnages, sitemap.xml, robots.txt, 404.html.
        for (const file of seoFiles(db, siteUrl)) this.emitFile({ type: 'asset', ...file })
        db.close()
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorker(bundle, images.map((i) => i.image_id)) })
      },
    },
  }
}
