// Règles de validation des données, communes à `npm run check-data` et à l'administration.
const DATE_RE = /^-?\d{1,4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/
const URL_RE = /^https?:\/\//
const HTTPS_RE = /^https:\/\//
const LOCAL_IMAGE_RE = /^images\//
const ID_RE = /^[a-z0-9-]+$/
const COLOR_RE = /^#[0-9a-f]{6}$/i
const WIKIPEDIA_RE = /^https:\/\/fr\.wikipedia\.org\/wiki\/[^\s]+$/

const toNum = (d) => {
  const [y, m = '1', j = '1'] = String(d).replace(/^-/, 'N').split('-')
  return (y.startsWith('N') ? -+y.slice(1) : +y) + (+m - 1) / 12 + (+j - 1) / 365
}
const isNum = (n) => typeof n === 'number' && Number.isFinite(n)
const isLatLon = (c) => Array.isArray(c) && c.length === 2 && c.every(isNum)
const outsideArchipelago = ([lat, lon]) => lat < -23.5 || lat > -18.5 || lon < 158 || lon > 169

// Accumule erreurs (bloquantes) et avertissements.
function report() {
  const errors = []
  const warnings = []
  return { errors, warnings, error: (m) => errors.push(m), warn: (m) => warnings.push(m) }
}

function checkId(o, r) {
  if (!ID_RE.test(o.id || '')) r.error('identifiant obligatoire : uniquement a-z, 0-9 et tirets')
}
function checkRequired(o, fields, r) {
  for (const f of fields) if (typeof o[f] !== 'string' || !o[f].trim()) r.error(`champ « ${f} » obligatoire`)
}
function checkCoords(coords, r) {
  if (!isLatLon(coords)) r.error('coordonnées : latitude et longitude attendues')
  else if (outsideArchipelago(coords)) r.warn("coordonnées hors de l'archipel (inversion latitude/longitude ?)")
}
function checkLinks(list, name, { labelRequired = true, urlRequired = false } = {}, r) {
  for (const l of list || []) {
    if (labelRequired && !l.label) r.error(`${name} : libellé obligatoire`)
    if ((urlRequired || l.url) && !URL_RE.test(l.url || '')) r.error(`${name} : lien invalide « ${l.url || ''} »`)
    else if (l.url) warnHttp(l.url, name, r)
  }
}
// Lien en http:// : accepté (certains sites anciens n'ont pas https), mais signalé.
function warnHttp(url, name, r) {
  if (!HTTPS_RE.test(url)) r.warn(`${name} : lien non sécurisé « ${url} » (préférer https://)`)
}
// Image : fichier publié avec le site, ou lien https:// (en http://, le navigateur la bloquerait ou la signalerait
// comme contenu non sécurisé). Sa page d'origine (lien du crédit) doit être un lien web.
export function checkImage(img, name = 'image', r = report()) {
  if (!img?.url) return r
  if (!LOCAL_IMAGE_RE.test(img.url) && !HTTPS_RE.test(img.url)) r.error(`${name} : adresse « ${img.url} » invalide (fichier du site ou lien https://)`)
  if (img.source && !URL_RE.test(img.source)) r.error(`${name} : page d'origine invalide « ${img.source} »`)
  else if (img.source) warnHttp(img.source, `${name} (page d'origine)`, r)
  return r
}
function checkColor(color, r) {
  if (!COLOR_RE.test(color || '')) r.error('couleur attendue au format #rrggbb')
}

function checkEventDates(e, r) {
  if (e.date && !DATE_RE.test(e.date)) r.error(`date « ${e.date} » invalide (AAAA, AAAA-MM ou AAAA-MM-JJ)`)
  if (e.endDate && !DATE_RE.test(e.endDate)) r.error(`date de fin « ${e.endDate} » invalide`)
  else if (e.date && e.endDate && toNum(e.endDate) < toNum(e.date)) r.error('date de fin antérieure à la date')
}
// Chemin parcouru : au moins deux étapes, chacune nommée et placée.
function checkChemin(chemin, r) {
  if (chemin?.length === 1) r.error('chemin : au moins deux étapes')
  for (const s of chemin || []) {
    if (!s.nom) r.error('chemin : étape sans nom')
    if (s.trace !== undefined && (!Array.isArray(s.trace) || s.trace.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)))) {
      r.error(`chemin : tracé invalide après « ${s.nom || ''} »`)
    }
    checkCoords(s.coords, r)
  }
}
// Image principale et autres images : adresse valide, crédit attendu.
function checkGallery(e, r) {
  if (e.image && !e.image.credit) r.warn('image sans crédit')
  checkImage(e.image, 'image', r)
  for (const p of e.photos || []) {
    if (!p.url) r.error('autre image : image obligatoire')
    else if (!p.credit) r.warn(`image ${p.url} sans crédit`)
    checkImage(p, 'autre image', r)
  }
}

export function checkEvent(e) {
  const r = report()
  checkId(e, r)
  checkRequired(e, ['title', 'date', 'place', 'category', 'description'], r)
  checkEventDates(e, r)
  if (e.coords !== null && e.coords !== undefined) checkCoords(e.coords, r)
  if (!e.sources?.length) r.warn('aucune source')
  checkLinks(e.sources, 'source', {}, r)
  checkLinks(e.videos, 'vidéo', { labelRequired: false, urlRequired: true }, r)
  checkChemin(e.chemin, r)
  checkGallery(e, r)
  return r
}
export function checkTribu(t) {
  const r = report()
  checkId(t, r)
  checkRequired(t, ['nom', 'commune', 'aire'], r)
  checkCoords(t.coords, r)
  checkLinks(t.sources, 'source', {}, r)
  for (const e of t.evenements || []) checkRequired(e, ['date', 'texte'], r)
  return r
}
export function checkCommune(c) {
  const r = report()
  checkId(c, r)
  checkRequired(c, ['nom', 'province', 'aire'], r)
  checkCoords(c.coords, r)
  checkLinks(c.sources, 'source', {}, r)
  if (c.wikipedia && !URL_RE.test(c.wikipedia)) r.error('lien Wikipédia invalide')
  else if (c.wikipedia) warnHttp(c.wikipedia, 'lien Wikipédia', r)
  return r
}
export function checkZone(z) {
  const r = report()
  checkId(z, r)
  checkRequired(z, ['nom'], r)
  checkColor(z.couleur, r)
  return r
}
export function checkCategory(c) {
  const r = report()
  checkId(c, r)
  checkRequired(c, ['label'], r)
  checkColor(c.color, r)
  return r
}
export function checkPeriod(p) {
  const r = report()
  checkId(p, r)
  checkRequired(p, ['name'], r)
  checkColor(p.color, r)
  if (!isNum(p.from)) r.error('année de début obligatoire')
  if (isNum(p.to) && p.to <= p.from) r.error('année de fin antérieure au début')
  return r
}
// Fonction politique : années d'existence et titulaires datés.
export function checkFonction(f) {
  const r = report()
  checkId(f, r)
  checkRequired(f, ['nom'], r)
  if (!f.periodes?.length) r.error('au moins une période d’existence du poste')
  for (const p of f.periodes || []) checkPeriode(p, r)
  for (const m of f.mandats || []) checkMandat(m, r)
  return r
}
function checkPeriode(p, r) {
  if (!Number.isInteger(p.debut)) r.error('période : année de début obligatoire')
  else if (p.fin != null && p.fin < p.debut) r.error(`période ${p.debut} : fin antérieure au début`)
}
function checkMandatDates(m, name, r) {
  if (!DATE_RE.test(m.debut || '')) r.error(`${name} : date de début invalide « ${m.debut || ''} »`)
  if (m.fin && !DATE_RE.test(m.fin)) r.error(`${name} : date de fin invalide « ${m.fin} »`)
  else if (m.fin && Number.parseInt(m.fin, 10) < Number.parseInt(m.debut, 10)) r.error(`${name} : fin antérieure au début`)
}
function checkMandat(m, r) {
  const name = `titulaire « ${m.nom || ''} »`
  if (!m.nom?.trim()) r.error('titulaire : nom obligatoire')
  checkMandatDates(m, name, r)
  if (!m.page && !m.source) r.error(`${name} : page de la chronologie Leblic ou autre source obligatoire`)
  if (m.url && !HTTPS_RE.test(m.url)) r.error(`${name} : lien invalide « ${m.url} »`)
  if (m.wikipedia && !WIKIPEDIA_RE.test(m.wikipedia)) r.error(`${name} : lien Wikipédia invalide « ${m.wikipedia} »`)
}
// Personnage : lien Wikipédia facultatif (page de la personne).
export function checkPersonnage(p) {
  const r = report()
  if (p.wikipedia && !WIKIPEDIA_RE.test(p.wikipedia)) r.error(`lien Wikipédia invalide « ${p.wikipedia} »`)
  return r
}
