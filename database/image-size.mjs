// Largeur et hauteur d'une image (PNG, JPEG, WebP, GIF, AVIF), lues dans son en-tête, sans bibliothèque.
// Sert aux attributs width/height des pages statiques (place réservée avant le chargement : pas de décalage).
// Renvoie null si le format n'est pas reconnu (SVG compris : il s'adapte à son cadre).
export function imageSize(buf) {
  const b = Buffer.from(buf)
  const ascii = (start, end) => b.toString('latin1', start, end)
  // PNG : en-tête IHDR
  if (b.length > 24 && b[0] === 0x89 && ascii(1, 4) === 'PNG') return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
  // GIF
  if (ascii(0, 3) === 'GIF') return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) }
  // WebP : VP8 (avec perte), VP8L (sans perte), VP8X (étendu)
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    const kind = ascii(12, 16)
    if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
    if (kind === 'VP8L') {
      const bits = b.readUInt32LE(21)
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
    }
    if (kind === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 }
    return null
  }
  // JPEG : premier segment SOF (début d'image)
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null
      const marker = b[i + 1]
      if (marker === 0xff) {
        i++
        continue
      }
      const sof = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
      if (sof) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) }
      i += 2 + b.readUInt16BE(i + 2)
    }
    return null
  }
  // AVIF (conteneur ISO) : boîte « ispe » (taille de l'image)
  if (ascii(4, 8) === 'ftyp') {
    const at = b.indexOf('ispe', 0, 'latin1')
    if (at > 0 && at + 16 <= b.length) return { width: b.readUInt32BE(at + 8), height: b.readUInt32BE(at + 12) }
  }
  return null
}
