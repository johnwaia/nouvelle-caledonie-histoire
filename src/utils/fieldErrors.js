import { nextTick, reactive, useId } from 'vue'

/*
 * Erreurs de saisie reliées à leur champ (RGAA 11.10) : chaque champ en erreur reçoit
 * aria-invalid="true" et aria-describedby vers son message ; un récapitulatif global (role="alert")
 * liste les champs à corriger, et le focus est placé sur le premier.
 *
 *   const err = useFieldErrors()
 *   <input data-field="title" v-bind="err.attrs('title')" />
 *   <p v-if="err.errors.title" :id="err.msgId('title')" class="field-error">{{ err.errors.title }}</p>
 *   <form @input="err.clearFrom">
 */
export function useFieldErrors() {
  const uid = useId()
  const errors = reactive({}) // clé du champ → message
  const labels = {} // clé du champ → nom du champ, pour le récapitulatif

  const msgId = (key) => `${uid}-err-${key.replace(/[^\w-]/g, '-')}`
  const attrs = (key) =>
    errors[key] ? { 'aria-invalid': 'true', 'aria-describedby': msgId(key) } : { 'aria-invalid': undefined, 'aria-describedby': undefined }

  function reset() {
    for (const k of Object.keys(errors)) delete errors[k]
  }
  function add(key, label, message) {
    errors[key] = message
    labels[key] = label
  }
  // Le message d'un champ disparaît dès qu'on le modifie.
  function clearFrom(e) {
    const key = e.target?.dataset?.field
    if (key && errors[key]) delete errors[key]
  }
  const count = () => Object.keys(errors).length
  const summary = () => {
    const names = Object.keys(errors).map((k) => labels[k])
    return names.length > 1
      ? `${names.length} champs sont à corriger : ${names.join(', ')}.`
      : `Un champ est à corriger : ${names[0]}.`
  }
  async function focusFirst(container) {
    await nextTick()
    container?.querySelector('[aria-invalid="true"]')?.focus()
  }
  return { errors, attrs, msgId, reset, add, clearFrom, count, summary, focusFirst }
}

export const isWebLink = (url) => /^https?:\/\//i.test(url)
export const DATE_FORMAT = /^-?\d{1,4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/
