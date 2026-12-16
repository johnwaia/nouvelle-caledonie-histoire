/*
 * Fichiers joints à une demande : image réduite dans le navigateur (JPEG), PDF lus tels quels.
 * Les deux sont envoyés en base64 : { role, nom, mime, data, taille }.
 */
import { FILE_LIMITS, PDF_MIME } from '../db/proposals.js'

const MAX_SIDE = 1600 // pixels, plus grand côté
const QUALITIES = [0.85, 0.75, 0.65, 0.5]

const toBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(new Error('Fichier illisible.'))
    reader.readAsDataURL(blob)
  })

export const formatSize = (bytes) => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} ko` : `${(bytes / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`)

// Image réduite à 1600 pixels au plus et enregistrée en JPEG, sous la taille autorisée.
export async function readImage(file) {
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('Ce fichier n’est pas une image lisible (formats acceptés : JPEG, PNG, WebP).')
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff' // fond blanc pour les images transparentes
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close?.()
  for (const quality of QUALITIES) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (blob && blob.size <= FILE_LIMITS.image) {
      const nom = file.name.replace(/\.[^.]+$/, '') + '.jpg'
      return { role: 'image', nom, mime: 'image/jpeg', data: await toBase64(blob), taille: blob.size, preview: URL.createObjectURL(blob) }
    }
  }
  throw new Error('Image trop lourde, même réduite : choisissez-en une autre.')
}

export async function readPdf(file) {
  const isPdf = file.type === PDF_MIME || /\.pdf$/i.test(file.name)
  if (!isPdf) throw new Error(`« ${file.name} » n’est pas un fichier PDF.`)
  if (file.size > FILE_LIMITS.pdf) throw new Error(`« ${file.name} » pèse ${formatSize(file.size)} : 1,5 Mo au maximum.`)
  return { role: 'source', nom: file.name, mime: PDF_MIME, data: await toBase64(file), taille: file.size }
}
