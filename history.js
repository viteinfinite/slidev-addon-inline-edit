// Undo and redo, one history per slide. It lives outside the editor component, which
// Slidev can mount again after a structural save.
// A step holds the slide (body and frontmatter texts, as JSON) before and after it. A text step also holds its field
// (marker index, HTML and caret on both sides), so it is restored in place, without a re-render.
const GROUP_MS = 1000
const LIMIT = 200
const histories = new Map()

export function createHistory() {
  return { past: [], future: [], source: null, open: false, queue: Promise.resolve() }
}
export function historyFor(key) {
  if (!histories.has(key)) histories.set(key, createHistory())
  return histories.get(key)
}
// The file changed outside the editor: older steps would overwrite that change.
export function syncHistory(history, source) {
  if (history.source !== null && history.source !== source) {
    history.past = []
    history.future = []
  }
  history.source = source
  history.open = false
}
// Continuous typing in one field is a single step, until a pause or until the field is left.
export function record(history, step, now = Date.now()) {
  if (step.before === step.after) return
  const last = history.past.at(-1)
  if (history.open && step.field && last?.field?.index === step.field.index && last.field.front === step.field.front && now - last.time < GROUP_MS) {
    last.after = step.after
    last.time = now
    Object.assign(last.field, { htmlAfter: step.field.htmlAfter, caretAfter: step.field.caretAfter })
  }
  else history.past.push({ ...step, time: now })
  if (history.past.length > LIMIT) history.past.shift()
  history.future = []
  history.source = step.after
  history.open = Boolean(step.field)
}
export function closeStep(history) {
  history.open = false
}
// Returns what to restore, or null when there is nothing left.
export function travel(history, redo) {
  const step = (redo ? history.future : history.past).pop()
  if (!step) return null
  ;(redo ? history.past : history.future).push(step)
  history.open = false
  history.source = redo ? step.after : step.before
  const { field } = step
  return {
    source: history.source,
    field: field && { index: field.index, front: field.front, html: redo ? field.htmlAfter : field.htmlBefore, caret: redo ? field.caretAfter : field.caretBefore },
  }
}
