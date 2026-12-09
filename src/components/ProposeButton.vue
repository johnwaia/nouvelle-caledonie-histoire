<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { PROPOSAL_FIELDS, TYPE_LABELS, cleanProposal, fieldValue } from '../db/proposals'
import { DEMANDES_URL as API, sendDemande } from '../utils/demandes'
import { readDraft, removeDraft, writeDraft } from '../utils/storage'
import { isWebLink, useFieldErrors } from '../utils/fieldErrors'

/*
 * Boutons « Ajouter » et « Modifier » d'une fiche, et leur formulaire.
 * « Ajouter » : des informations à la suite du texte ; « Modifier » : les champs et les sources de la fiche.
 * La demande est envoyée à l'administration ; rien n'est publié directement.
 */
const props = defineProps({
  type: { type: String, required: true }, // events | tribus | communes
  item: { type: Object, required: true },
  canModify: { type: Boolean, default: true }, // faux : fiche sans contenu, rien à modifier
})
const fields = PROPOSAL_FIELDS[props.type]
const name = computed(() => props.item.title || props.item.nom)

const dialog = ref(null)
const isOpen = ref(false)
const sending = ref(false)
const sent = ref('') // 'sent' ou 'queued'
const restored = ref(false) // formulaire rempli avec un brouillon
const error = ref('')
const form = reactive({})
const formEl = ref(null)
const err = useFieldErrors()
const REQUIRED = 'Ce champ est obligatoire.'
const LINK = 'Le lien doit commencer par https:// (ou http://).'

function reset() {
  Object.assign(form, {
    action: 'ajout',
    values: Object.fromEntries(Object.keys(fields).map((f) => [f, fieldValue(props.type, props.item, f)])),
    text: '',
    date: '',
    sources: (props.item.sources || []).map((s) => ({ before: { label: s.label, url: s.url }, label: s.label || '', url: s.url || '', removed: false })),
    source: { label: '', url: '' },
    comment: '',
    author: '',
    website: '',
  })
  sent.value = ''
  error.value = ''
  err.reset()
}
/* Le brouillon est enregistré à chaque modification, jusqu'à l'envoi. */
const draftId = computed(() => `${props.type}:${props.item.id}`)
const itemContent = () => JSON.stringify({ values: form.values, sources: form.sources })
let base = '' // contenu de la fiche à l'ouverture
watch(
  form,
  ({ website, ...data }) => {
    if (isOpen.value && !sent.value) writeDraft(draftId.value, { base, form: data })
  },
  { deep: true },
)
function restore() {
  base = itemContent()
  const draft = readDraft(draftId.value)
  restored.value = !!draft
  if (!draft) return
  // Si la fiche a changé depuis, ses champs repartent de la version actuelle.
  const { values, sources, ...rest } = draft.form
  Object.assign(form, rest, draft.base === base && { values, sources })
}
async function startOver() {
  reset()
  restored.value = false
  await nextTick()
  removeDraft(draftId.value)
}
const ACTIONS = { ajout: 'Ajouter des informations', modification: 'Modifier la fiche' }
async function open(action) {
  reset()
  restore()
  form.action = action
  await nextTick()
  isOpen.value = true
  await nextTick()
  dialog.value.showModal()
}
function close() {
  isOpen.value = false
}

const isSourceChanged = (s) => s.removed || s.label.trim() !== (s.before.label || '') || s.url.trim() !== (s.before.url || '')

function buildProposal() {
  const p = {
    type: props.type,
    action: form.action,
    targetId: props.item.id,
    targetName: name.value,
    source: form.source,
    comment: form.comment,
    author: form.author,
  }
  if (form.action === 'ajout') return { ...p, text: form.text, date: form.date }
  // Seuls les champs réellement modifiés sont envoyés.
  const before = (f) => fieldValue(props.type, props.item, f)
  const changed = Object.keys(fields).filter((f) => form.values[f].trim() !== before(f).trim())
  return {
    ...p,
    changes: Object.fromEntries(changed.map((f) => [f, form.values[f]])),
    before: Object.fromEntries(changed.map((f) => [f, before(f)])),
    sourceEdits: form.sources.filter(isSourceChanged).map((s) => (s.removed ? { before: s.before } : { before: s.before, after: { label: s.label, url: s.url } })),
  }
}
// Vérification avant envoi (RGAA 11.10) : chaque erreur est reliée à son champ.
function validate() {
  err.reset()
  if (form.action === 'ajout') {
    const text = form.text.trim()
    if (!text) err.add('text', 'Informations à ajouter', REQUIRED)
    else if (text.length < 10) err.add('text', 'Informations à ajouter', 'Écrivez au moins 10 caractères.')
  } else {
    for (const [key, f] of Object.entries(fields)) {
      if (f.required && !form.values[key].trim()) err.add(`values-${key}`, f.label, REQUIRED)
    }
    form.sources.forEach((s, i) => {
      if (s.removed) return
      if (!s.label.trim()) err.add(`src-label-${i}`, `Source ${i + 1} : titre`, REQUIRED)
      if (s.url.trim() && !isWebLink(s.url.trim())) err.add(`src-url-${i}`, `Source ${i + 1} : lien`, LINK)
    })
  }
  if (form.source.url.trim() && !isWebLink(form.source.url.trim())) err.add('source-url', 'Lien de la source', LINK)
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
    const result = await sendDemande(cleanProposal(buildProposal()), form.website)
    sent.value = result
    await nextTick()
    removeDraft(draftId.value)
  } catch (e) {
    error.value = e.message
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <div v-if="API" class="propose">
    <div class="propose-btns">
      <button type="button" class="propose-btn btn-add" @click="open('ajout')">Ajouter</button>
      <button
        type="button"
        class="propose-btn"
        :disabled="!canModify"
        :title="canModify ? undefined : 'Aucune information à modifier : utilisez « Ajouter »'"
        @click="open('modification')"
      >
        Modifier
      </button>
    </div>

    <Teleport to="body">
      <!-- Les touches (Échap, flèches) ne doivent pas agir sur la fiche située dessous -->
      <dialog v-if="isOpen" ref="dialog" class="propose-dialog" aria-labelledby="propose-title" @close="close" @keydown.stop>
        <div v-if="sent">
          <h2 id="propose-title">Merci !</h2>
          <p v-if="sent === 'queued'">
            Le service est momentanément indisponible. Votre demande est gardée dans ce navigateur et sera envoyée
            automatiquement lors de votre passage sur le site.
          </p>
          <p v-else>
            Votre demande concernant « {{ name }} » a été envoyée. Elle sera relue par l'administration avant toute
            publication.
          </p>
          <div class="propose-actions"><button type="button" class="propose-send" autofocus @click="close">Fermer</button></div>
        </div>

        <form v-else ref="formEl" novalidate @submit.prevent="submit" @input="err.clearFrom">
          <p class="propose-kicker">{{ ACTIONS[form.action] }}</p>
          <h2 id="propose-title">{{ TYPE_LABELS[type] }} : {{ name }}</h2>
          <p class="propose-required-note">Les champs marqués d'un astérisque (<span class="req" aria-hidden="true">*</span>) sont obligatoires.</p>
          <p v-if="restored" class="propose-draft">
            Votre brouillon a été retrouvé. <button type="button" @click="startOver">Repartir de zéro</button>
          </p>

          <template v-if="form.action === 'ajout'">
            <label v-if="type === 'tribus'">
              Date <small>(facultative : pour un événement de la tribu)</small>
              <input v-model="form.date" maxlength="40" placeholder="ex. 1917" />
            </label>
            <label>
              Informations à ajouter <span class="req" aria-hidden="true">*</span>
              <textarea v-model="form.text" data-field="text" v-bind="err.attrs('text')" rows="6" maxlength="8000" required></textarea>
            </label>
            <p v-if="err.errors.text" :id="err.msgId('text')" class="field-error">{{ err.errors.text }}</p>
          </template>
          <template v-else>
            <template v-for="(f, key) in fields" :key="key">
              <label>
                {{ f.label }} <span v-if="f.required" class="req" aria-hidden="true">*</span>
                <textarea v-if="f.long" v-model="form.values[key]" :data-field="`values-${key}`" v-bind="err.attrs(`values-${key}`)" rows="7" maxlength="8000" :required="f.required"></textarea>
                <input v-else v-model="form.values[key]" :data-field="`values-${key}`" v-bind="err.attrs(`values-${key}`)" maxlength="300" :required="f.required" />
              </label>
              <p v-if="err.errors[`values-${key}`]" :id="err.msgId(`values-${key}`)" class="field-error">{{ err.errors[`values-${key}`] }}</p>
            </template>

            <fieldset v-if="form.sources.length">
              <legend>Sources actuelles <small>(titre obligatoire <span class="req" aria-hidden="true">*</span>)</small></legend>
              <div v-for="(s, i) in form.sources" :key="i" class="propose-source" :class="{ removed: s.removed }">
                <input v-model="s.label" :data-field="`src-label-${i}`" v-bind="err.attrs(`src-label-${i}`)" maxlength="400" required :disabled="s.removed" :aria-label="`Source ${i + 1} : titre`" />
                <input v-model="s.url" :data-field="`src-url-${i}`" v-bind="err.attrs(`src-url-${i}`)" type="url" maxlength="1000" placeholder="https://…" :disabled="s.removed" :aria-label="`Source ${i + 1} : lien`" />
                <button type="button" :aria-label="`${s.removed ? 'Rétablir' : 'Supprimer'} la source ${i + 1}`" @click="s.removed = !s.removed">
                  {{ s.removed ? 'Rétablir' : 'Supprimer' }}
                </button>
                <p v-if="err.errors[`src-label-${i}`]" :id="err.msgId(`src-label-${i}`)" class="field-error propose-source-error">{{ err.errors[`src-label-${i}`] }}</p>
                <p v-if="err.errors[`src-url-${i}`]" :id="err.msgId(`src-url-${i}`)" class="field-error propose-source-error">{{ err.errors[`src-url-${i}`] }}</p>
              </div>
            </fieldset>
          </template>

          <fieldset>
            <legend>{{ form.action === 'ajout' ? 'Source' : 'Nouvelle source' }} <small>(recommandée)</small></legend>
            <label>Titre ou nom <input v-model="form.source.label" maxlength="400" placeholder="livre, article, personne…" /></label>
            <label>Lien <input v-model="form.source.url" data-field="source-url" v-bind="err.attrs('source-url')" type="url" maxlength="1000" placeholder="https://…" /></label>
            <p v-if="err.errors['source-url']" :id="err.msgId('source-url')" class="field-error">{{ err.errors['source-url'] }}</p>
          </fieldset>
          <label>Message à l'administration <small>(facultatif)</small><textarea v-model="form.comment" rows="2" maxlength="2000"></textarea></label>
          <label>
            Votre nom ou contact <small>(facultatif, visible seulement par l'administration)</small>
            <input v-model="form.author" maxlength="200" autocomplete="name" />
          </label>
          <!-- Champ piège : invisible, seuls les robots le remplissent -->
          <label for="propose-website" class="propose-trap" aria-hidden="true">
            Ne pas remplir
            <input id="propose-website" v-model="form.website" name="website" tabindex="-1" autocomplete="off" />
          </label>

          <p class="propose-note">Votre proposition sera relue avant d'être publiée.</p>
          <p v-if="error" class="propose-error" role="alert">{{ error }}</p>
          <div class="propose-actions">
            <button type="button" @click="close">Annuler</button>
            <button type="submit" class="propose-send" :disabled="sending">{{ sending ? 'Envoi…' : 'Envoyer la demande' }}</button>
          </div>
        </form>
      </dialog>
    </Teleport>
  </div>
</template>
