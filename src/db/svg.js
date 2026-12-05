/*
 * Contrôle des SVG avant publication (liste blanche).
 * Un SVG est un document qui peut contenir du code ; publié avec le site, il serait servi sur la même adresse
 * que l'administration. Plutôt que de chercher les motifs dangereux (liste noire, facile à contourner),
 * on n'accepte qu'un sous-ensemble connu du format :
 *  - XML simple, en UTF-8 : ni DOCTYPE, ni entité définie, ni CDATA, ni instruction de traitement ;
 *  - éléments de dessin, dégradés, filtres et animations seulement (ni script, ni lien, ni contenu HTML intégré) ;
 *  - aucun attribut « on… » ; liens internes (#id) ou images intégrées (data:image/…) seulement ;
 *  - styles sans ressource externe (url(#id) seulement, ni @import ni image-set) ;
 *  - animations qui ne visent pas un lien (href).
 * Partagé par l'administration (src/db/write.js) et la vérification de la base (scripts/check-data.mjs).
 */
const ELEMENTS = new Set([
  'svg', 'g', 'defs', 'title', 'desc', 'symbol', 'use', 'image',
  'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan',
  'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'pattern', 'marker',
  'filter', 'feBlend', 'feColorMatrix', 'feComponentTransfer', 'feComposite', 'feDisplacementMap', 'feDropShadow',
  'feFlood', 'feFuncA', 'feFuncB', 'feFuncG', 'feFuncR', 'feGaussianBlur', 'feMerge', 'feMergeNode',
  'feMorphology', 'feOffset', 'feTurbulence',
  'style', 'animate', 'animateTransform', 'animateMotion', 'set',
])
const ANIMATIONS = new Set(['animate', 'animateTransform', 'animateMotion', 'set'])
const NAMESPACES = { xmlns: 'http://www.w3.org/2000/svg', 'xmlns:xlink': 'http://www.w3.org/1999/xlink' }
const PREFIXED = new Set(['xlink:href', 'xml:space', 'xml:lang'])
const INTERNAL_LINK = /^#[\w.:-]+$/
const EMBEDDED_IMAGE = /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/=\s]*$/

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }
// Valeur d'attribut telle que le navigateur la lit (entités décodées) ; null : entité inconnue.
function decode(value) {
  let unknown = false
  const text = value.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);?/gi, (m, name) => {
    if (name[0] !== '#') return ENTITIES[name] ?? ((unknown = true), m)
    const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ((unknown = true), m)
  })
  return unknown ? null : text
}

// Problème dans du CSS (élément <style> ou attribut style), sinon null.
function cssProblem(css) {
  if (/[\\<]/.test(css)) return 'caractère d’échappement dans un style'
  const banned = /@import|@font-face|@namespace|image-set|expression\s*\(|javascript:|behavior\s*:|-moz-binding/i.exec(css)
  if (banned) return `style « ${banned[0]} »`
  for (const [, inner] of css.matchAll(/url\s*\(([^)]*)\)/gi)) {
    if (!INTERNAL_LINK.test(inner.trim().replace(/^(["'])(.*)\1$/, '$2'))) return `ressource externe dans un style « url(${inner.trim()}) »`
  }
  return null
}

function attributeProblem(element, name, raw) {
  const value = decode(raw)
  if (value === null) return `entité inconnue dans « ${name} »`
  if (/^on/i.test(name)) return `gestionnaire d'événement « ${name} »`
  if (name.includes(':') && !PREFIXED.has(name) && !Object.hasOwn(NAMESPACES, name)) return `attribut « ${name} »`
  if (!/^[a-zA-Z][\w.:-]*$/.test(name)) return `attribut « ${name} »`
  if (Object.hasOwn(NAMESPACES, name)) return value === NAMESPACES[name] ? null : `espace de noms « ${value} »`
  const compact = value.replace(/[\s\u0000-\u001f]+/g, '')
  if (/(?:java|vb)script:/i.test(compact)) return `lien « ${value.slice(0, 40)} »`
  if (name === 'href' || name === 'xlink:href') {
    if (element === 'image' ? EMBEDDED_IMAGE.test(value) : INTERNAL_LINK.test(value)) return null
    return `lien « ${value.slice(0, 40)} »`
  }
  if (/data:/i.test(compact)) return `contenu intégré dans « ${name} »`
  if (ANIMATIONS.has(element) && name === 'attributeName' && !/^(?!.*href)[a-zA-Z][\w-]*$/i.test(value)) {
    return `animation de l'attribut « ${value} »`
  }
  if (name === 'style' || /url\s*\(/i.test(value)) return cssProblem(value)
  return null
}

// Balise : nom, puis attributs lus un à un (ATTRIBUTE) ; un « > » dans une valeur d'attribut n'est pas accepté.
const TAG = /<(\/?)([A-Za-z][\w:.-]*)([^<>]*)>/y
const ATTRIBUTE = /\s+([^\s=<>"'/]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y

// Texte du SVG prêt à lire (encodage vérifié, déclaration et commentaires retirés), ou { problem }.
function prepare(data) {
  let text
  try {
    text = typeof data === 'string' ? data : new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    return { problem: 'encodage autre que UTF-8' }
  }
  text = text.replace(/^\uFEFF/, '')
  const declaration = /^\s*<\?xml\s[^?]*\?>/.exec(text)
  if (declaration) {
    const encoding = /encoding\s*=\s*["']([^"']+)/i.exec(declaration[0])?.[1]
    if (encoding && !/^utf-?8$/i.test(encoding)) return { problem: `encodage « ${encoding} »` }
    text = text.slice(declaration[0].length)
  }
  text = text.replace(/<!--[\s\S]*?-->/g, '')
  if (text.includes('<!--')) return { problem: 'commentaire non fermé' }
  const special = /<[!?][^>]{0,20}/.exec(text)
  if (special) return { problem: `« ${special[0]} » (DOCTYPE, entité, CDATA ou instruction)` }
  return { text }
}

// Attributs d'une balise : chacun doit être bien formé (nom="valeur") et autorisé.
function attributesProblem(element, attributes) {
  let pos = 0
  while (pos < attributes.length) {
    ATTRIBUTE.lastIndex = pos
    const attr = ATTRIBUTE.exec(attributes)
    if (!attr) return attributes.slice(pos).trim() ? `balise illisible « <${element}${attributes.slice(0, 30)} »` : null
    const problem = attributeProblem(element, attr[1], attr[2] ?? attr[3])
    if (problem) return problem
    pos = ATTRIBUTE.lastIndex
  }
  return null
}

// Balise ouvrante : élément autorisé, à la bonne place, avec des attributs sûrs.
function openingProblem(name, attributes, stack, state) {
  if (!ELEMENTS.has(name)) return `élément « ${name} »`
  if (!stack.length && (name !== 'svg' || ++state.roots > 1)) return 'le fichier doit contenir un seul élément svg'
  if (stack.at(-1) === 'style') return 'élément dans un style'
  return attributesProblem(name, attributes)
}

// Texte entre deux balises : contenu d'un style, ou rien hors de l'élément svg.
function textProblem(text, stack) {
  if (stack.at(-1) === 'style') return cssProblem(text)
  return !stack.length && text.trim() ? 'texte hors de l’élément svg' : null
}

// Raison du refus d'un SVG (texte court), ou null s'il est sûr.
export function unsafeSvg(data) {
  const { text, problem } = prepare(data)
  if (problem) return problem
  const stack = []
  const state = { roots: 0 }
  let pos = 0
  while (pos < text.length) {
    const next = text.indexOf('<', pos)
    const between = textProblem(text.slice(pos, next < 0 ? text.length : next), stack)
    if (between) return between
    if (next < 0) break
    TAG.lastIndex = next
    const tag = TAG.exec(text)
    if (!tag) return `balise illisible « ${text.slice(next, next + 30)} »`
    const [whole, closing, name, rest] = tag
    pos = next + whole.length
    const selfClosing = rest.endsWith('/')
    const attributes = selfClosing ? rest.slice(0, -1) : rest
    if (closing) {
      if (attributes.trim() || selfClosing || stack.pop() !== name) return `balise fermante inattendue « ${name} »`
      continue
    }
    const opening = openingProblem(name, attributes, stack, state)
    if (opening) return opening
    if (!selfClosing) stack.push(name)
  }
  if (stack.length) return `élément « ${stack.at(-1)} » non fermé`
  return state.roots ? null : 'aucun élément svg'
}
