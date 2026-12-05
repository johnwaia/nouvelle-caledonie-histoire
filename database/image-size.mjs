// Largeur et hauteur d'une image (PNG, JPEG, WebP, GIF, AVIF), lues dans son en-tête, sans bibliothèque.
// Sert aux attributs width/height des pages statiques (place réservée avant le chargement : pas de décalage).
// Renvoie null si le format n'est pas reconnu (SVG compris : il s'adapte à son cadre).
export function imageSize(buf) {
  const b = Buffer.from(buf)
  const reader = READERS.find((r) => r.matches(b))
  return reader ? reader.size(b) : null
}

const ascii = (b, start, end) => b.toString('latin1', start, end)

const READERS = [
  // PNG : en-tête IHDR
  {
    matches: (b) => b.length > 24 && b[0] === 0x89 && ascii(b, 1, 4) === 'PNG',
    size: (b) => ({ width: b.readUInt32BE(16), height: b.readUInt32BE(20) }),
  },
  // GIF
  {
    matches: (b) => ascii(b, 0, 3) === 'GIF',
    size: (b) => ({ width: b.readUInt16LE(6), height: b.readUInt16LE(8) }),
  },
  // WebP
  {
    matches: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP',
    size: webpSize,
  },
  // JPEG
  {
    matches: (b) => b[0] === 0xff && b[1] === 0xd8,
    size: jpegSize,
  },
  // AVIF (conteneur ISO) : boîte « ispe » (taille de l'image)
  {
    matches: (b) => ascii(b, 4, 8) === 'ftyp',
    size: avifSize,
  },
]

// WebP : VP8 (avec perte), VP8L (sans perte), VP8X (étendu)
function webpSize(b) {
  const kind = ascii(b, 12, 16)
  if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
  if (kind === 'VP8L') {
    const bits = b.readUInt32LE(21)
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  if (kind === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 }
  return null
}

// Marqueurs JPEG de début d'image (SOF), sauf DHT (0xc4), JPG (0xc8) et DAC (0xcc)
const isStartOfFrame = (marker) => marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc

// JPEG : premier segment SOF, en sautant les segments qui le précèdent
function jpegSize(b) {
  let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null
    const marker = b[i + 1]
    if (marker === 0xff) i++
    else if (isStartOfFrame(marker)) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) }
    else i += 2 + b.readUInt16BE(i + 2)
  }
  return null
}

function avifSize(b) {
  const at = b.indexOf('ispe', 0, 'latin1')
  if (at <= 0 || at + 16 > b.length) return null
  return { width: b.readUInt32BE(at + 8), height: b.readUInt32BE(at + 12) }
}
