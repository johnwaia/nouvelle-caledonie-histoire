<script setup>
import { nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import L from 'leaflet'
import { placeField } from '../../admin/place.js'
import { FILE_LIMITS, cleanProposal } from '../db/proposals'
import { formatSize, readImage, readPdf } from '../utils/files'
import { DEMANDES_URL as API, sendDemande } from '../utils/demandes'
import { readDraft, removeDraft, writeDraft } from '../utils/storage'
import { DATE_FORMAT, isWebLink, useFieldErrors } from '../utils/fieldErrors'

/*
 * Bouton « Ajouter un événement » de l'en-tête : même formulaire que l'administration.
 * L'événement est envoyé comme une demande ; il n'est créé que si l'administration le publie.
 */
const props = defineProps({
  categories: { type: Object, required: true }, // { id: { label } }
  communes: { type: Array, required: true },
  tribus: { type: Array, required: true },
  disabled: { type: Boolean, default: false },
})
const LINK_LISTS = [
  { key: 'sources', legend: 'Sources', hint: 'recommandé' },
  { key: 'videos', legend: 'Vidéos', hint: 'facultatif' },
]

const dialog = ref(null)
const placeBox = ref(null)
const isOpen = ref(false)
const sending = ref(false)
const sent = ref('') // 'sent' ou 'queued'
const restored = ref(false) // formulaire rempli avec un brouillon
const error = ref('')
const form = reactive({})
const formEl = ref(null)
// Fichiers joints : gardés à part (trop lourds pour le brouillon du navigateur)
const imageFile = ref(null)
const pdfs = ref([])
const reading = ref(false)
const imageInput = ref(null)
const removeImageBtn = ref(null)
const err = useFieldErrors()
const REQUIRED = 'Ce champ est obligatoire.'
const LINK = 'Le lien doit commencer par https:// (ou http://).'
let place = null // champ « Lieu », partagé avec l'administration

const DRAFT = 'nouvel-evenement'
const emptyLink = () => ({ label: '', url: '' })

function reset() {
  Object.assign(form, {
    event: {
      title: '',
      date: '',
      endDate: '',
      dateLabel: '',
      category: '',
      approx: false,
      auSud: false,
      description: '',
      image: { url: '', alt: '', credit: '', source: '' },
      sources: [emptyLink()],
      videos: [],
    },
    comment: '',
    author: '',
    lieu: null, // lieu choisi : { place, coords }
    website: '',
  })
  sent.value = ''
  error.value = ''
  err.reset()
  clearFiles()
}
function clearFiles() {
  if (imageFile.value) URL.revokeObjectURL(imageFile.value.preview)
  imageFile.value = null
  pdfs.value = []
}

/* ---------- Fichiers joints ---------- */
async function readFiles(field, label, work) {
  delete err.errors[field]
  reading.value = true
  try {
    await work()
  } catch (e) {
    err.add(field, label, e.message)
  } finally {
    reading.value = false
  }
}
function pickImage(e) {
  const file = e.target.files[0]
  if (!file) return
  return readFiles('image-file', 'Image', async () => {
    imageFile.value = await readImage(file)
    form.event.image.url = '' // le fichier remplace le lien
    await nextTick()
    removeImageBtn.value?.focus()
  })
}
async function removeImage() {
  URL.revokeObjectURL(imageFile.value.preview)
  imageFile.value = null
  await nextTick()
  imageInput.value?.focus()
}
function pickPdfs(e) {
  const files = [...e.target.files]
  e.target.value = ''
  return readFiles('pdf-files', 'Sources en PDF', async () => {
    if (pdfs.value.length + files.length > FILE_LIMITS.pdfs) throw new Error(`${FILE_LIMITS.pdfs} fichiers PDF au maximum.`)
    for (const file of files) pdfs.value.push(await readPdf(file))
  })
}
function destroyPlace() {
  place?.destroy()
  place = null
}
function showPlace() {
  destroyPlace()
  place = placeField(form.lieu || {}, { L, state: { communes: props.communes, tribus: props.tribus }, isNew: !form.lieu })
  placeBox.value.replaceChildren(place.node)
}
function keepPlace() {
  try {
    form.lieu = place.get()
  } catch {
    form.lieu = null // choix incomplet
  }
}
// Le brouillon est enregistré à chaque modification, jusqu'à l'envoi.
watch(
  form,
  ({ website, ...data }) => {
    if (isOpen.value && !sent.value) writeDraft(DRAFT, data)
  },
  { deep: true },
)
async function open() {
  reset()
  const draft = readDraft(DRAFT)
  restored.value = !!draft
  if (draft) Object.assign(form, draft)
  await nextTick()
  isOpen.value = true
  await nextTick()
  showPlace()
  dialog.value.showModal()
}
async function startOver() {
  reset()
  restored.value = false
  await nextTick()
  showPlace()
  removeDraft(DRAFT)
}
function close() {
  clearFiles()
  destroyPlace()
  isOpen.value = false
}
onBeforeUnmount(destroyPlace)

// Vérification avant envoi (RGAA 11.10) : chaque erreur est reliée à son champ.
function validate() {
  err.reset()
  const e = form.event
  const t = (v) => String(v ?? '').trim()
  if (!t(e.title)) err.add('title', 'Titre', REQUIRED)
  if (!t(e.date)) err.add('date', 'Date', REQUIRED)
  else if (!DATE_FORMAT.test(t(e.date))) err.add('date', 'Date', 'Format attendu : AAAA, AAAA-MM ou AAAA-MM-JJ (ex. 1878-06-25).')
  if (t(e.endDate) && !DATE_FORMAT.test(t(e.endDate))) err.add('endDate', 'Date de fin', 'Format attendu : AAAA, AAAA-MM ou AAAA-MM-JJ.')
  if (!e.category) err.add('category', 'Catégorie', 'Choisissez une catégorie.')
  if (!t(e.description)) err.add('description', 'Description', REQUIRED)
  if (t(e.image.url) && !/^https:\/\//i.test(t(e.image.url))) err.add('image-url', 'Lien de l’image', 'Le lien de l’image doit commencer par https://')
  if (t(e.image.source) && !isWebLink(t(e.image.source))) err.add('image-source', 'Page d’origine', LINK)
  for (const { key, legend } of LINK_LISTS) {
    e[key].forEach((link, i) => {
      if (t(link.url) && !isWebLink(t(link.url))) err.add(`${key}-url-${i}`, `${legend} ${i + 1} : lien`, LINK)
    })
  }
  return !err.count()
}
async function submit() {
  error.value = ''
  if (!validate()) {
    error.value = err.summary()
    await err.focusFirst(formEl.value)
    return
  }
  sending.value = true
  try {
    let lieu
    try {
      lieu = place.get()
    } catch (e) {
      // Champ « Lieu » (partagé avec l'administration) : message global, et le focus va sur ce champ.
      placeBox.value?.querySelector('input, select')?.focus()
      throw new Error(`Lieu : ${e.message}`, { cause: e })
    }
    const event = { ...form.event, ...lieu }
    if (imageFile.value) event.image = { ...event.image, url: '', fichier: true }
    const fichiers = [imageFile.value, ...pdfs.value].filter(Boolean).map(({ role, nom, mime, data }) => ({ role, nom, mime, data }))
    const result = await sendDemande(
      cleanProposal({ type: 'events', action: 'creation', event, comment: form.comment, author: form.author }),
      form.website,
      fichiers,
    )
    destroyPlace()
    sent.value = result
    await nextTick()
    removeDraft(DRAFT)
  } catch (e) {
    error.value = e.message
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <button v-if="API" type="button" class="tribus-toggle add-event" :disabled="disabled" @click="open">
    <span class="plus" aria-hidden="true">+</span>
    <span class="long">Ajouter un événement</span>
    <span class="short">Événement</span>
  </button>

  <Teleport to="body">
    <!-- Les touches (Échap, flèches) ne doivent pas agir sur la carte située dessous -->
    <dialog v-if="isOpen" ref="dialog" class="propose-dialog" aria-labelledby="propose-event-title" @close="close" @keydown.stop>
      <div v-if="sent">
        <h2 id="propose-event-title">Merci !</h2>
        <p v-if="sent === 'queued'">
          Le service est momentanément indisponible. Votre demande est gardée dans ce navigateur et sera envoyée
          automatiquement lors de votre passage sur le site.
        </p>
        <p v-else>
          L'événement « {{ form.event.title }} » a été envoyé. Il sera relu par l'administration avant toute publication.
        </p>
        <div class="propose-actions"><button type="button" class="propose-send" autofocus @click="close">Fermer</button></div>
      </div>

      <form v-else ref="formEl" novalidate @submit.prevent="submit" @input="err.clearFrom" @change="err.clearFrom">
        <h2 id="propose-event-title">Ajouter un événement</h2>
        <p class="propose-required-note">Les champs marqués d'un astérisque (<span class="req" aria-hidden="true">*</span>) sont obligatoires.</p>
        <p v-if="restored" class="propose-draft">
          Votre brouillon a été retrouvé. <button type="button" @click="startOver">Repartir de zéro</button>
        </p>
        <label>Titre <span class="req" aria-hidden="true">*</span> <input v-model="form.event.title" data-field="title" v-bind="err.attrs('title')" name="title" maxlength="200" required autofocus /></label>
        <p v-if="err.errors.title" :id="err.msgId('title')" class="field-error">{{ err.errors.title }}</p>
        <div class="propose-grid">
          <div>
            <label>
              Date <span class="req" aria-hidden="true">*</span> <small>(AAAA, AAAA-MM ou AAAA-MM-JJ)</small>
              <input v-model="form.event.date" data-field="date" v-bind="err.attrs('date')" name="date" maxlength="11" placeholder="ex. 1878-06-25" required />
            </label>
            <p v-if="err.errors.date" :id="err.msgId('date')" class="field-error">{{ err.errors.date }}</p>
          </div>
          <div>
            <label>Date de fin <small>(facultatif)</small><input v-model="form.event.endDate" data-field="endDate" v-bind="err.attrs('endDate')" maxlength="11" /></label>
            <p v-if="err.errors.endDate" :id="err.msgId('endDate')" class="field-error">{{ err.errors.endDate }}</p>
          </div>
          <label>
            Texte affiché à la place de la date <small>(facultatif)</small>
            <input v-model="form.event.dateLabel" maxlength="200" />
          </label>
          <div>
            <label>
              Catégorie <span class="req" aria-hidden="true">*</span>
              <select v-model="form.event.category" data-field="category" v-bind="err.attrs('category')" required>
                <option value="">— choisir —</option>
                <option v-for="(c, id) in categories" :key="id" :value="id">{{ c.label }}</option>
              </select>
            </label>
            <p v-if="err.errors.category" :id="err.msgId('category')" class="field-error">{{ err.errors.category }}</p>
          </div>
          <label class="check"><input v-model="form.event.approx" type="checkbox" /> Date approximative</label>
          <label class="check"><input v-model="form.event.auSud" type="checkbox" /> Placer sous les autres points de l’année</label>
        </div>

        <div ref="placeBox" @input="keepPlace" @change="keepPlace"></div>

        <label>
          Description <span class="req" aria-hidden="true">*</span> <small>(une ligne vide sépare les paragraphes)</small>
          <textarea v-model="form.event.description" data-field="description" v-bind="err.attrs('description')" name="description" rows="8" maxlength="8000" required></textarea>
        </label>
        <p v-if="err.errors.description" :id="err.msgId('description')" class="field-error">{{ err.errors.description }}</p>
        <fieldset>
          <legend>Image <small>(facultatif)</small></legend>
          <div v-if="imageFile" class="propose-image">
            <img :src="imageFile.preview" alt="" />
            <p>{{ imageFile.nom }} — {{ formatSize(imageFile.taille) }} après réduction</p>
            <button ref="removeImageBtn" type="button" :aria-label="`Retirer l’image ${imageFile.nom}`" @click="removeImage">Retirer l’image</button>
          </div>
          <template v-else>
            <label>
              Envoyer une image <small>(JPEG, PNG ou WebP ; réduite automatiquement avant l’envoi)</small>
              <input ref="imageInput" type="file" accept="image/jpeg,image/png,image/webp" v-bind="err.attrs('image-file')" @change="pickImage" />
            </label>
            <p v-if="err.errors['image-file']" :id="err.msgId('image-file')" class="field-error">{{ err.errors['image-file'] }}</p>
            <label>Ou lien de l’image <input v-model="form.event.image.url" data-field="image-url" v-bind="err.attrs('image-url')" type="url" maxlength="1000" placeholder="https://…" /></label>
            <p v-if="err.errors['image-url']" :id="err.msgId('image-url')" class="field-error">{{ err.errors['image-url'] }}</p>
          </template>
          <label>Description de l’image <input v-model="form.event.image.alt" maxlength="400" /></label>
          <label>Crédit <input v-model="form.event.image.credit" maxlength="400" placeholder="auteur, licence" /></label>
          <label>Page d’origine <input v-model="form.event.image.source" data-field="image-source" v-bind="err.attrs('image-source')" type="url" maxlength="1000" placeholder="https://…" /></label>
          <p v-if="err.errors['image-source']" :id="err.msgId('image-source')" class="field-error">{{ err.errors['image-source'] }}</p>
        </fieldset>

        <fieldset v-for="{ key, legend, hint } in LINK_LISTS" :key="key">
          <legend>{{ legend }} <small>({{ hint }})</small></legend>
          <div v-for="(link, i) in form.event[key]" :key="i" class="propose-link">
            <input v-model="link.label" maxlength="400" placeholder="Libellé" :aria-label="`${legend} ${i + 1} : libellé`" />
            <input v-model="link.url" :data-field="`${key}-url-${i}`" v-bind="err.attrs(`${key}-url-${i}`)" type="url" maxlength="1000" placeholder="https://…" :aria-label="`${legend} ${i + 1} : lien`" />
            <button type="button" :aria-label="`${legend} : retirer la ligne ${i + 1}`" @click="form.event[key].splice(i, 1)">×</button>
            <p v-if="err.errors[`${key}-url-${i}`]" :id="err.msgId(`${key}-url-${i}`)" class="field-error propose-link-error">{{ err.errors[`${key}-url-${i}`] }}</p>
          </div>
          <button v-if="form.event[key].length < 20" type="button" class="btn-add" @click="form.event[key].push(emptyLink())">Ajouter une ligne</button>
        </fieldset>

        <fieldset>
          <legend>Sources en PDF <small>(facultatif ; {{ FILE_LIMITS.pdfs }} fichiers de 1,5 Mo au maximum, lus par l’administration et non publiés)</small></legend>
          <ul v-if="pdfs.length" class="propose-files">
            <li v-for="(f, i) in pdfs" :key="i">
              {{ f.nom }} <small>({{ formatSize(f.taille) }})</small>
              <button type="button" :aria-label="`Retirer le fichier ${f.nom}`" @click="pdfs.splice(i, 1)">Retirer</button>
            </li>
          </ul>
          <label v-if="pdfs.length < FILE_LIMITS.pdfs">
            Ajouter un fichier PDF
            <input type="file" accept="application/pdf,.pdf" multiple v-bind="err.attrs('pdf-files')" @change="pickPdfs" />
          </label>
          <p v-if="err.errors['pdf-files']" :id="err.msgId('pdf-files')" class="field-error">{{ err.errors['pdf-files'] }}</p>
        </fieldset>

        <label>Message à l'administration <small>(facultatif)</small><textarea v-model="form.comment" rows="2" maxlength="2000"></textarea></label>
        <label>
          Votre nom ou contact <small>(facultatif, visible seulement par l'administration)</small>
          <input v-model="form.author" maxlength="200" autocomplete="name" />
        </label>
        <!-- Champ piège : invisible, seuls les robots le remplissent -->
        <label for="propose-event-website" class="propose-trap" aria-hidden="true">
          Ne pas remplir
          <input id="propose-event-website" v-model="form.website" name="website" tabindex="-1" autocomplete="off" />
        </label>

        <p class="propose-note">Votre événement sera relu avant d'être publié.</p>
        <p class="visually-hidden" role="status">{{ reading ? 'Préparation du fichier…' : '' }}</p>
        <p v-if="error" class="propose-error" role="alert">{{ error }}</p>
        <div class="propose-actions">
          <button type="button" @click="close">Annuler</button>
          <button type="submit" class="propose-send" :disabled="sending || reading">{{ sending ? 'Envoi…' : 'Envoyer la demande' }}</button>
        </div>
      </form>
    </dialog>
  </Teleport>
</template>
