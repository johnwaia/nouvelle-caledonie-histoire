/*
 * Demandes de modification proposées par les visiteurs.
 * Partagé par le site (formulaire), le service de réception (worker/) et l'administration.
 *
 * Demande : { type, action, targetId, targetName, changes, before, sourceEdits, text, date, source, comment, author }
 *  - action « modification » : changes = nouvelles valeurs des champs, before = valeurs vues par le visiteur
 *    sourceEdits = [{ before, after }] : sources corrigées, ou supprimées si after est absent
 *  - action « creation » (événement seulement) : event = nouvelle fiche complète, sans identifiant ;
 *    targetId = identifiant souhaité, tiré du titre ; event.image.fichier = image envoyée avec la demande
 *  - fichiers joints (création seulement, voir cleanFiles) : une image et des PDF de sources, gardés à part
 *  - action « ajout » : text = informations à ajouter (date facultative pour une tribu)
 */
import { checkEvent } from './checks.js'
import { slug } from '../utils/text.js'

export const PROPOSAL_FIELDS = {
  events: {
    title: { label: 'Titre', required: true },
    date: { label: 'Date (AAAA, AAAA-MM ou AAAA-MM-JJ)', required: true },
    endDate: { label: 'Date de fin' },
    place: { label: 'Lieu', required: true },
    description: { label: 'Description', long: true, required: true },
  },
  tribus: {
    nom: { label: 'Nom', required: true },
    nomLocal: { label: 'Nom local' },
    origines: { label: 'Origines', long: true },
  },
  communes: {
    resume: { label: 'Présentation', long: true },
    histoire: { label: 'Histoire', long: true },
  },
}
export const TYPE_LABELS = { events: 'Événement', tribus: 'Tribu', communes: 'Commune' }
export const ACTION_LABELS = { ajout: 'Ajout d’informations', modification: 'Modification', creation: 'Nouvel événement' }
export const STATUS_LABELS = { en_attente: 'En attente', publiee: 'Publiée' }
const MAX_SOURCE_EDITS = 50
const MAX_LINKS = 20
const LIMITS = { name: 200, field: 8000, label: 400, url: 1000, date: 40, comment: 2000, author: 200 }

// L'histoire d'une commune est affichée (et modifiée) dans sa version manuelle si elle existe.
export function fieldValue(type, item, field) {
  if (type === 'communes' && field === 'histoire') return item.histoireManuelle || item.histoire || ''
  return item[field] ?? ''
}
const targetField = (type, field) => (type === 'communes' && field === 'histoire' ? 'histoireManuelle' : field)
const MAIN_TEXT = { events: 'description', tribus: 'origines', communes: 'histoire' }

/* ---------- Vérification ---------- */
const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

function cleanFields(type, values) {
  const out = {}
  for (const field of Object.keys(PROPOSAL_FIELDS[type])) {
    if (typeof values?.[field] === 'string') out[field] = clean(values[field], LIMITS.field)
  }
  return out
}
function cleanSource(source) {
  const label = clean(source?.label, LIMITS.label)
  const url = clean(source?.url, LIMITS.url)
  if (!label && !url) return undefined
  if (url && !/^https?:\/\//.test(url)) throw new Error('Le lien de la source doit commencer par https://')
  return { label: label || url, ...(url && { url }) }
}

// Une source est reconnue par son contenu : sa position peut changer avant la publication.
export const sameSource = (a, b) => a?.label === b?.label && (a?.url || '') === (b?.url || '')

function cleanSourceEdits(edits) {
  if (!Array.isArray(edits)) return []
  return edits.slice(0, MAX_SOURCE_EDITS).flatMap((edit) => {
    const before = cleanSource(edit?.before)
    const after = cleanSource(edit?.after)
    if (!before || sameSource(before, after)) return []
    return [after ? { before, after } : { before }]
  })
}

const EVENT_REQUIRED = { title: 'Titre', date: 'Date', category: 'Catégorie', place: 'Texte du lieu', description: 'Description' }
const isHttp = (url) => /^https?:\/\//.test(url)
const isHttps = (url) => /^https:\/\//.test(url)
const orUndefined = (v) => v || undefined

// Image d'un nouvel événement : un lien, ou un fichier envoyé avec la demande (fichier: true).
function cleanImage(image) {
  const url = clean(image?.url, LIMITS.url)
  const fichier = image?.fichier === true
  if (!url && !fichier) return undefined
  if (url && fichier) throw new Error("Image : donnez un lien ou un fichier, pas les deux.")
  const source = clean(image.source, LIMITS.url)
  // Image affichée dans la page : https obligatoire (sinon contenu non sécurisé, bloqué par le navigateur).
  if (url && !isHttps(url)) throw new Error("Le lien de l'image doit commencer par https://")
  if (source && !isHttp(source)) throw new Error("La page d'origine de l'image doit commencer par https://")
  return {
    ...(url ? { url } : { fichier }),
    alt: orUndefined(clean(image.alt, LIMITS.label)),
    credit: orUndefined(clean(image.credit, LIMITS.label)),
    source: orUndefined(source),
  }
}
const cleanLinks = (list, cleanLink) => (Array.isArray(list) ? list.slice(0, MAX_LINKS).map((link) => cleanLink(link)).filter(Boolean) : [])
function cleanVideo(video) {
  const label = clean(video?.label, LIMITS.label)
  const url = clean(video?.url, LIMITS.url)
  if (!label && !url) return undefined
  if (!isHttp(url)) throw new Error('Le lien de la vidéo doit commencer par https://')
  return { url, ...(label && { label }) }
}

function cleanEvent(raw) {
  const event = {
    title: clean(raw?.title, LIMITS.name),
    date: clean(raw?.date, LIMITS.date),
    endDate: orUndefined(clean(raw?.endDate, LIMITS.date)),
    dateLabel: orUndefined(clean(raw?.dateLabel, LIMITS.name)),
    category: clean(raw?.category, LIMITS.name),
    approx: raw?.approx === true || undefined,
    auSud: raw?.auSud === true || undefined,
    place: clean(raw?.place, LIMITS.name),
    coords: Array.isArray(raw?.coords) ? raw.coords : null,
    description: clean(raw?.description, LIMITS.field),
    image: cleanImage(raw?.image),
    sources: cleanLinks(raw?.sources, cleanSource),
    videos: cleanLinks(raw?.videos, cleanVideo),
  }
  const missing = Object.keys(EVENT_REQUIRED).find((f) => !event[f])
  if (missing) throw new Error(`Le champ « ${EVENT_REQUIRED[missing]} » est obligatoire.`)
  return event
}

function cleanCreation(raw) {
  if (raw.type !== 'events') throw new Error('Demande invalide')
  const event = cleanEvent(raw.event)
  const targetId = slug(event.title).slice(0, 80).replace(/-$/, '') || 'evenement'
  const { errors } = checkEvent({ id: targetId, ...event })
  if (errors.length) throw new Error(errors.join('\n'))
  return {
    type: raw.type,
    action: raw.action,
    targetId,
    targetName: event.title,
    event,
    comment: clean(raw.comment, LIMITS.comment),
    author: clean(raw.author, LIMITS.author),
  }
}

// Ne garde que les champs connus, aux bonnes longueurs. Lève une erreur compréhensible si la demande est invalide.
export function cleanProposal(raw) {
  const type = raw?.type
  const action = raw?.action
  if (!Object.hasOwn(PROPOSAL_FIELDS, type) || !Object.hasOwn(ACTION_LABELS, action)) throw new Error('Demande invalide')
  if (action === 'creation') return cleanCreation(raw)
  const p = {
    type,
    action,
    targetId: clean(raw.targetId, LIMITS.name),
    targetName: clean(raw.targetName, LIMITS.name),
    source: cleanSource(raw.source),
    comment: clean(raw.comment, LIMITS.comment),
    author: clean(raw.author, LIMITS.author),
  }
  if (!/^[a-z0-9-]+$/.test(p.targetId) || !p.targetName) throw new Error('Demande invalide')
  if (action === 'ajout') {
    p.text = clean(raw.text, LIMITS.field)
    p.date = type === 'tribus' ? clean(raw.date, LIMITS.date) : ''
    if (p.text.length < 10) throw new Error('Décrivez les informations à ajouter (10 caractères au minimum).')
    return p
  }
  p.changes = cleanFields(type, raw.changes)
  p.before = cleanFields(type, raw.before)
  p.sourceEdits = cleanSourceEdits(raw.sourceEdits)
  const names = Object.keys(p.changes)
  if (!names.length && !p.sourceEdits.length && !p.source) throw new Error('Aucune modification proposée.')
  const missing = names.find((f) => PROPOSAL_FIELDS[type][f].required && !p.changes[f])
  if (missing) throw new Error(`Le champ « ${PROPOSAL_FIELDS[type][missing].label} » ne peut pas être vide.`)
  return p
}

/* ---------- Fichiers joints ---------- */
// Une image (réduite dans le navigateur avant l'envoi) et quelques PDF de sources, envoyés en base64.
export const FILE_LIMITS = { image: 1_000_000, pdf: 1_500_000, pdfs: 3 }
export const PDF_MIME = 'application/pdf'
const SIGNATURES = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': (b) => String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP',
  [PDF_MIME]: (b) => String.fromCharCode(...b.subarray(0, 5)) === '%PDF-',
}
const fromBase64 = (data) => {
  try {
    return Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
  } catch {
    throw new Error('Fichier joint illisible.')
  }
}

// Vérifie les fichiers joints d'une demande déjà vérifiée : [{ role, nom, mime, bytes }].
// Le contenu est contrôlé (signature du format), pas seulement le type annoncé.
export function cleanFiles(list, proposal) {
  if (list === undefined || list === null) list = []
  if (!Array.isArray(list)) throw new Error('Fichiers joints invalides.')
  const wantsImage = proposal.event?.image?.fichier === true
  if (list.length && proposal.action !== 'creation') throw new Error('Fichiers joints acceptés seulement pour un nouvel événement.')
  const files = list.map((f) => {
    const role = f?.role
    const mime = String(f?.mime || '')
    const bytes = fromBase64(String(f?.data || ''))
    const nom = clean(f?.nom, LIMITS.label) || (role === 'image' ? 'image' : 'source.pdf')
    if (role === 'image') {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) throw new Error('Image : format JPEG, PNG ou WebP attendu.')
      if (bytes.length > FILE_LIMITS.image) throw new Error('Image trop lourde.')
    } else if (role === 'source') {
      if (mime !== PDF_MIME) throw new Error('Sources : seuls les fichiers PDF sont acceptés.')
      if (bytes.length > FILE_LIMITS.pdf) throw new Error(`« ${nom} » est trop lourd (1,5 Mo au maximum).`)
    } else throw new Error('Fichier joint invalide.')
    if (!bytes.length || !SIGNATURES[mime](bytes)) throw new Error(`« ${nom} » n’est pas un fichier ${role === 'image' ? 'image' : 'PDF'} valide.`)
    return { role, nom, mime, bytes }
  })
  const images = files.filter((f) => f.role === 'image').length
  if (images > 1 || images !== (wantsImage ? 1 : 0)) throw new Error('Image jointe manquante ou en trop.')
  if (files.length - images > FILE_LIMITS.pdfs) throw new Error(`${FILE_LIMITS.pdfs} fichiers PDF au maximum.`)
  return files
}

/* ---------- Application ---------- */
const append = (text, extra) => (text ? `${text}\n\n${extra}` : extra)

function applySourceEdits(sources, edits) {
  return edits.reduce((list, { before, after }) => {
    const i = list.findIndex((s) => sameSource(s, before))
    if (i < 0) return list
    const replacement = after ? [after] : []
    return list.toSpliced(i, 1, ...replacement)
  }, sources || [])
}

// Nouvelle fiche d'une demande de création : si l'identifiant est déjà pris, un numéro lui est ajouté.
export function createdEvent(p, events) {
  const taken = new Set(events.map((e) => e.id))
  let id = p.targetId
  let n = 1
  while (taken.has(id)) {
    n++
    id = `${p.targetId}-${n}`
  }
  return { id, ...p.event }
}

// Fiche telle qu'elle serait après publication de la demande.
export function applyProposal(item, p) {
  const next = { ...item }
  if (p.action === 'modification') {
    for (const [field, value] of Object.entries(p.changes || {})) next[targetField(p.type, field)] = value || undefined
    if (p.sourceEdits?.length) next.sources = applySourceEdits(item.sources, p.sourceEdits)
  } else if (p.date) {
    next.evenements = [...(item.evenements || []), { date: p.date, texte: p.text }]
  } else {
    const field = MAIN_TEXT[p.type]
    next[targetField(p.type, field)] = append(fieldValue(p.type, item, field), p.text)
  }
  if (p.source) next.sources = [...(next.sources || []), p.source]
  return next
}

const sourceText = (s) => [...new Set([s.label, s.url])].filter(Boolean).join(' — ')

// Différences à montrer : { label, before, after, added, stale }. « stale » : le champ a changé depuis la demande.
export function describeProposal(item, p) {
  const rows = []
  if (p.action === 'modification') {
    for (const [field, after] of Object.entries(p.changes || {})) {
      const before = fieldValue(p.type, item, field)
      const stale = p.before?.[field] !== undefined && p.before[field] !== before.trim()
      rows.push({ label: PROPOSAL_FIELDS[p.type][field].label, before, after, stale })
    }
    for (const { before, after } of p.sourceEdits || []) {
      const stale = !item.sources?.some((s) => sameSource(s, before))
      rows.push({ label: 'Source', before: sourceText(before), after: after ? sourceText(after) : '', stale })
    }
  } else {
    const label = p.date ? `Événement de la tribu (${p.date})` : PROPOSAL_FIELDS[p.type][MAIN_TEXT[p.type]].label
    rows.push({ label, before: '', after: p.text, added: true })
  }
  if (p.source) rows.push({ label: 'Source', before: '', after: sourceText(p.source), added: true })
  return rows
}

// Contenu d'une demande de création, dans l'ordre du formulaire
export function describeCreation({ event }, categories) {
  const rows = [
    ['Titre', event.title],
    ['Date', event.date],
    ['Date de fin', event.endDate],
    ['Texte affiché à la place de la date', event.dateLabel],
    ['Catégorie', categories.find((c) => c.id === event.category)?.label || event.category],
    ['Date approximative', event.approx && 'Oui'],
    ['Placer sous les autres points de l’année', event.auSud && 'Oui'],
    ['Lieu', event.place],
    ['Point sur la carte', event.coords ? event.coords.join(', ') : 'Aucun (hors de l’archipel)'],
    ['Description', event.description],
    ['Image', event.image && [event.image.url || (event.image.fichier && 'Fichier joint (voir ci-dessous)'), event.image.alt, event.image.credit, event.image.source].filter(Boolean).join('\n')],
    ['Sources', event.sources.map(sourceText).join('\n')],
    ['Vidéos', event.videos.map(sourceText).join('\n')],
  ]
  return rows.filter(([, after]) => after).map(([label, after]) => ({ label, before: '', after, added: true }))
}
