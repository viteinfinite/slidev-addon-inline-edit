<script setup>
import { computed, onMounted, onBeforeUnmount, reactive, ref } from 'vue'
import { useSlideContext } from '@slidev/client'
import { elements } from './source.js'
import { editors } from './state.js'

const panel = ref(null)
const editing = ref(false)
const selected = ref(null)
const status = ref('')
let root, url, draft, saved, timer, pending, lastSave = 0, dragged
const listeners = new AbortController()
const { $renderContext } = useSlideContext()
// The navigation bar's buttons (custom-nav-controls.vue) drive this editor.
const api = reactive({ editing, status, selected: computed(() => Boolean(selected.value)), toggle: () => toggle(), remove: () => removeOrMove() })
let slideNo
const marker = '[data-inline-node]'
const getNode = el => elements(draft)[Number(el.dataset.inlineNode)]
const isLayout = el => /^(inline-)?(flex|grid)$/.test(getComputedStyle(el).display)
// Blocks: authored <div>s and components (<Card>), which render their own root element.
const isBlock = (el, nodes = elements(draft)) => el.localName === 'div' || Boolean(nodes[el.dataset.inlineNode]?.component)
function card(el) {
  el = el?.closest(marker)
  while (el && !isBlock(el)) el = el.parentElement?.closest(marker)
  return el
}
// A flex or grid box authored in the slide, or one from the layout (outside any authored element).
const isContainer = el => Boolean(el && root.contains(el) && el !== root && isLayout(el) && (el.matches(marker) || !el.parentElement?.closest(marker)))
const eligible = (el, nodes) => Boolean(el?.matches?.(marker) && isBlock(el, nodes) && isContainer(el.parentElement))

async function save(structural = false) {
  clearTimeout(timer)
  while (pending) await pending
  if (draft === saved) return
  const body = draft
  lastSave = Date.now()
  pending = (async () => {
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: body || '\n', skipHmr: !structural }),
    })
    if (!response.ok) throw Error('Save failed')
    saved = body
  })()
  try { await pending }
  finally { pending = null }
}
function flush(structural = false) {
  return save(structural).catch(() => { status.value = 'Save failed — retry by finishing editing' })
}
function textInput(e) {
  if (!e.target.isContentEditable || e.isComposing) return
  const node = getNode(e.target)
  if (!node) return
  if (node.inner) {
    let value
    // Markdown: no spaces around the line, or it would change meaning (indented code) or leave trailing blanks.
    try { value = node.markdown ? serializeMarkdown(e.target).trim() : serialize(e.target) }
    catch { status.value = 'Cannot save this text'; return }
    const next = draft.slice(0, node.inner.start) + value + draft.slice(node.inner.end)
    const structural = elements(next).length !== elements(draft).length
    draft = next
    // An inline tag was emptied and dropped: markers are renumbered, so re-render the slide.
    if (structural) { e.target.blur(); flush(true); return }
  }
  else {
    // Clearing a text leaf removes its text node from the next parse.
    const insertion = draft.lastIndexOf('</', node.end - 1)
    const start = node.text?.start.offset ?? insertion
    const end = node.text?.end.offset ?? insertion
    // serialize keeps the <br>s typed with Enter.
    draft = draft.slice(0, start) + (node.markdown ? escapeMarkdown(e.target.textContent.trim()) : serialize(e.target)) + draft.slice(end)
  }
  clearTimeout(timer)
  timer = setTimeout(() => flush(), Math.max(0, lastSave + 500 - Date.now()))
}
const FORMAT = ['b', 'strong', 'i', 'em']
const INLINE_TAGS = ['a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'data', 'del', 'dfn', 'em', 'i', 'ins', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr']
// Cmd+B / Cmd+I: unwrap the bold (italic) tag around the selection, or wrap the selection in one.
function format(host, key) {
  const node = getNode(host)
  const selection = getSelection()
  if (!node?.inner || !selection.rangeCount) return
  const range = selection.getRangeAt(0)
  if (!host.contains(range.commonAncestorContainer)) return
  const tags = key === 'b' ? ['b', 'strong'] : ['i', 'em']
  let el = range.commonAncestorContainer
  if (el.nodeType !== Node.ELEMENT_NODE) el = el.parentElement
  const existing = el.closest(tags.join(','))
  if (existing && existing !== host && host.contains(existing)) existing.replaceWith(...existing.childNodes)
  else if (!range.collapsed) {
    const wrap = document.createElement(node.markdown ? (key === 'b' ? 'strong' : 'em') : key)
    wrap.append(range.extractContents())
    range.insertNode(wrap)
    selection.selectAllChildren(wrap)
  }
  else return
  host.normalize()
  host.dispatchEvent(new InputEvent('input', { bubbles: true }))
}
// Enter: a <br> in HTML, Markdown paragraphs and list items. Markdown titles stay on one line.
const CARET = '\u200b'
function lineBreak(host) {
  const node = getNode(host)
  const selection = getSelection()
  if (!node || (node.markdown && /^h\d$/.test(node.tag)) || !selection.rangeCount) return
  const range = selection.getRangeAt(0)
  if (!host.contains(range.commonAncestorContainer)) return
  range.deleteContents()
  const br = document.createElement('br')
  range.insertNode(br)
  // A <br> at the very end shows no new line until something follows it: a zero-width placeholder, never saved.
  let after = br.nextSibling
  if (!after || (after.nodeType === Node.TEXT_NODE && !after.textContent && !after.nextSibling)) {
    after = document.createTextNode(CARET)
    br.after(after)
  }
  range.setStart(after.nodeType === Node.TEXT_NODE ? after : br.parentNode, after.nodeType === Node.TEXT_NODE ? 0 : [...br.parentNode.childNodes].indexOf(after))
  range.collapse(true)
  selection.removeAllRanges()
  selection.addRange(range)
  host.dispatchEvent(new InputEvent('input', { bubbles: true }))
}
// Markdown keeps & as typed; < and { would start HTML or a Vue interpolation.
function escapeMarkdown(value) {
  return value.replaceAll('<', '&lt;').replaceAll('{', '&#123;')
}
function escapeText(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('{', '&#123;')
}
// Text mixed with inline tags, written back with each tag's authored opening tag.
function serialize(el) {
  let out = ''
  for (const child of el.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) out += escapeText(child.textContent.replaceAll(CARET, ''))
    else if (child.nodeType === Node.ELEMENT_NODE) {
      const n = child.matches(marker) ? getNode(child) : null
      // Tags added with Cmd+B / Cmd+I have no marker yet.
      if (!n && child.localName === 'br') out += '<br>'
      else if (!n) out += FORMAT.includes(child.localName) ? `<${child.localName}>${serialize(child)}</${child.localName}>` : serialize(child)
      else if (n.open === undefined) throw Error('Not authored HTML')
      else if (['br', 'wbr', 'img'].includes(n.tag)) out += n.open
      else out += n.open + serialize(child) + `</${n.tag}>`
    }
  }
  return out
}
// A Markdown paragraph, written back as Markdown (**strong**, *em*, `code`).
function serializeMarkdown(el) {
  let out = ''
  for (const child of el.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) out += escapeMarkdown(child.textContent.replaceAll(CARET, '').replaceAll('\n', ' '))
    else if (child.localName === 'br') out += '<br>'
    else if (child.nodeType === Node.ELEMENT_NODE) {
      const inner = serializeMarkdown(child)
      if (!inner) continue
      out += { strong: `**${inner}**`, b: `**${inner}**`, em: `*${inner}*`, i: `*${inner}*`, code: `\`${inner}\`` }[child.localName] ?? inner
    }
  }
  return out
}
function blockAt(el) {
  let block = card(el)
  while (block && !eligible(block)) block = card(block.parentElement)
  return block
}
function select(block) {
  selected.value?.removeAttribute('data-inline-selected')
  selected.value = block
  block?.setAttribute('data-inline-selected', '')
}
function endText() {
  const field = root.querySelector('[data-inline-text]')
  if (!field) return
  field.removeAttribute('contenteditable')
  field.removeAttribute('data-inline-text')
  flush()
}
function canEditText(el, node) {
  if (!node) return false
  // The rendered element must hold only text and inline tags, as its source does.
  if (node.inner) return [...el.children].every(child => INLINE_TAGS.includes(child.localName))
  return !el.children.length && (node.text || (/^(span|p|li|h[1-6])$/.test(el.localName) && !el.textContent))
}
// Inside mixed text, edit the whole run (`puis <b>un mois</b> dans`), not only the tag clicked.
function textHost(el) {
  while (el.parentElement?.matches(marker) && canEditText(el.parentElement, getNode(el.parentElement)) && getNode(el.parentElement).inner) el = el.parentElement
  return el
}
let hoverElement, hoverKind
function setHover(el, kind) {
  if (hoverElement === el && hoverKind === kind) return
  hoverElement?.removeAttribute('data-inline-hover')
  hoverElement = el
  hoverKind = kind
  if (el) el.dataset.inlineHover = kind
}
// The editable text under the pointer: clicking a <strong> in a Markdown paragraph edits the paragraph.
const leafAt = el => el.closest?.('[data-inline-text-leaf]')
function hitsText(e) {
  const el = leafAt(e.target)
  if (!el) return false
  if (!el.textContent) return true
  const range = document.createRange()
  range.selectNodeContents(el)
  return [...range.getClientRects()].some(rect =>
    e.clientX >= rect.left && e.clientX < rect.right && e.clientY >= rect.top && e.clientY < rect.bottom)
}
function atBlockEdge(e) {
  const block = e.target.closest('[data-inline-block]')
  if (!block) return false
  const rect = block.getBoundingClientRect()
  const distance = Math.min(e.clientX - rect.left, rect.right - e.clientX, e.clientY - rect.top, rect.bottom - e.clientY)
  return distance >= 0 && distance <= 4
}
function updateHover(e) {
  if (atBlockEdge(e)) return setHover(e.target, 'edge')
  if (hitsText(e)) return setHover(leafAt(e.target), 'text')
  setHover(null)
}
function editText(el) {
  if (el.matches(marker)) el = textHost(el)
  if (el.isContentEditable || !el.matches(marker) || !canEditText(el, getNode(el))) return
  endText()
  const block = blockAt(el)
  if (block) block.draggable = false
  el.contentEditable = 'plaintext-only'
  el.dataset.inlineText = ''
  el.focus()
}
let dropBox, dropEdge
function clearTarget() {
  dropBox?.removeAttribute('data-inline-drop')
  dropEdge?.removeAttribute('data-inline-edge')
  dropBox = dropEdge = null
}
function dropTarget(e) {
  const hit = e.target.closest(marker) ?? (isContainer(e.target) ? e.target : null)
  if (!dragged || !hit || dragged.contains(hit)) return
  let box = hit
  while (box && !isContainer(box)) box = box.parentElement
  if (!box || dragged.contains(box)) return
  let child = hit
  while (child && child !== box && child.parentElement !== box) child = child.parentElement.closest(marker)
  if (!child || child === box) return { box }
  const rect = child.getBoundingClientRect()
  const style = getComputedStyle(box)
  const horizontal = style.display.includes('flex')
    ? style.flexDirection.startsWith('row')
    : style.gridTemplateColumns.split(' ').length > 1
  const reverse = horizontal ? style.direction === 'rtl' : false
  const inverted = reverse !== (style.display.includes('flex') && style.flexDirection.endsWith('reverse'))
  const far = horizontal ? e.clientX > rect.left + rect.width / 2 : e.clientY > rect.top + rect.height / 2
  return { box, child, after: far !== inverted, edge: horizontal ? (far ? 'right' : 'left') : (far ? 'bottom' : 'top') }
}
function endDrag() {
  clearTarget()
  dragged?.removeAttribute('data-inline-dragging')
  dragged = null
}
async function removeOrMove(target) {
  const el = dragged || selected.value
  if (!eligible(el)) return
  const n = getNode(el)
  if (!n) return
  const block = draft.slice(n.start, n.end)
  // A block on its own line takes the blank lines after it along, so no gap is left behind.
  let end = n.end
  if (n.start === 0 || draft[n.start - 1] === '\n') end += draft.slice(n.end).match(/^\s*\n/)?.[0].length ?? 0
  let next = draft.slice(0, n.start) + draft.slice(end)
  if (target) {
    let pos, text
    if (target.child) {
      const child = getNode(target.child)
      pos = child[target.after ? 'end' : 'start']
      text = target.after ? '\n\n' + block : block + '\n\n'
    }
    else if (target.box.matches(marker)) {
      pos = draft.lastIndexOf('</', getNode(target.box).end - 1)
      text = '\n\n' + block + '\n\n'
    }
    else {
      // A layout's box has no source: drop after its last authored child.
      const last = [...target.box.children].filter(c => c.matches(marker)).at(-1)
      if (!last) return
      pos = getNode(last).end
      text = '\n\n' + block
    }
    if (pos >= n.start && pos <= end) return
    if (pos > end) pos -= end - n.start
    next = next.slice(0, pos) + text + next.slice(pos)
  }
  draft = next
  endDrag()
  select(null)
  await flush(true)
}
function prepareBlocks() {
  const nodes = elements(draft)
  for (const el of root.querySelectorAll(marker)) {
    el.toggleAttribute('data-inline-text-leaf', Boolean(canEditText(el, nodes[el.dataset.inlineNode])))
    if (eligible(el, nodes) && !el.hasAttribute('data-inline-block')) {
      el.dataset.inlineBlock = el.getAttribute('draggable') ?? ''
      el.draggable = true
    }
  }
}
let observer
function disable() {
  observer.disconnect()
  setHover(null)
  for (const el of root.querySelectorAll('[data-inline-text-leaf]')) el.removeAttribute('data-inline-text-leaf')
  editing.value = false
  root.removeAttribute('data-inline-editing')
  sessionStorage.removeItem('inline-edit:' + url)
  endText()
  endDrag()
  select(null)
  for (const el of root.querySelectorAll('[data-inline-block]')) {
    if (el.dataset.inlineBlock) el.setAttribute('draggable', el.dataset.inlineBlock)
    else el.removeAttribute('draggable')
    el.removeAttribute('data-inline-block')
  }
}
async function toggle() {
  if (editing.value) {
    await flush()
    if (saved === draft) disable()
    return
  }
  const response = await fetch(url)
  if (!response.ok) { status.value = 'Cannot load slide'; return }
  const info = await response.json()
  draft = saved = info.source.contentRaw
  const nodes = elements(draft)
  const mounted = [...root.querySelectorAll(marker)]
  // A component's root element has its own tag name.
  const wrong = mounted.find(el => { const n = nodes[el.dataset.inlineNode]; return !n || (!n.component && n.tag !== el.localName) })
  if (!mounted.length || wrong) {
    // A mismatch means the page and the editor disagree on the source (stale page or cache).
    status.value = wrong
      ? `Page out of date (#${wrong.dataset.inlineNode}: ${wrong.localName} vs ${nodes[wrong.dataset.inlineNode]?.tag ?? 'none'}): reload`
      : 'No matching authored HTML on this slide'
    return
  }
  prepareBlocks()
  observer.observe(root, { subtree: true, childList: true })
  sessionStorage.setItem('inline-edit:' + url, '1')
  status.value = ''
  root.setAttribute('data-inline-editing', '')
  editing.value = true
}
onMounted(() => {
  if (!panel.value) return
  root = panel.value.closest('[data-slidev-no]')
  url = '/__slidev/slides/' + root.dataset.slidevNo + '.json'
  slideNo = Number(root.dataset.slidevNo)
  // Presenter previews and overviews also mount slides: only the main view edits.
  if ($renderContext.value !== 'slide') return
  editors[slideNo] = api
  function on(type, fn) {
    root.addEventListener(type, e => { if (editing.value) fn(e) }, { signal: listeners.signal })
  }
  on('pointermove', updateHover)
  on('pointerleave', () => setHover(null))
  // Enable editing before the browser places its native selection on mousedown.
  on('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return
    if (atBlockEdge(e)) {
      // Blur on press, so hovering preserves the caret and native drag can start immediately.
      root.querySelector('[data-inline-text]')?.blur()
    }
    else if (hitsText(e)) editText(leafAt(e.target))
  })
  on('input', textInput)
  on('compositionend', textInput)
  on('beforeinput', e => {
    if (e.target.isContentEditable && ['insertParagraph', 'insertLineBreak'].includes(e.inputType)) {
      e.preventDefault()
      lineBreak(e.target)
    }
  })
  observer = new MutationObserver(prepareBlocks)
  if (sessionStorage.getItem('inline-edit:' + url)) toggle()
  on('focusout', e => {
    if (!e.target.isContentEditable) return
    const block = blockAt(e.target)
    if (block) block.draggable = true
    endText()
  })
  on('keydown', e => {
    if (e.target.isContentEditable) {
      e.stopPropagation()
      if (e.key === 'Escape') e.target.blur()
      else if ((e.metaKey || e.ctrlKey) && !e.altKey && ['b', 'i'].includes(e.key.toLowerCase())) {
        e.preventDefault()
        format(e.target, e.key.toLowerCase())
      }
    }
    else if (selected.value && ['Backspace', 'Delete'].includes(e.key)) {
      e.preventDefault()
      e.stopPropagation()
      removeOrMove()
    }
  })
  on('click', e => {
    if (panel.value.contains(e.target)) return
    const block = blockAt(e.target)
    select(block)
    if (block && !e.target.isContentEditable) panel.value.focus({ preventScroll: true })
  })
  on('dragstart', e => {
    const block = e.target.closest('[data-inline-block]')
    if (!block || root.querySelector('[data-inline-text]')?.contains(e.target)) return
    dragged = block
    select(block)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', block.textContent)
    block.dataset.inlineDragging = ''
  })
  on('dragover', e => {
    clearTarget()
    const target = dropTarget(e)
    if (!target) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    dropBox = target.box
    dropBox.dataset.inlineDrop = ''
    dropEdge = target.child
    if (dropEdge) dropEdge.dataset.inlineEdge = target.edge
  })
  on('dragleave', e => { if (!root.contains(e.relatedTarget)) clearTarget() })
  on('dragend', endDrag)
  on('drop', e => {
    const target = dropTarget(e)
    if (target) { e.preventDefault(); removeOrMove(target) }
    endDrag()
  })
})
onBeforeUnmount(() => { if (editors[slideNo] === api) delete editors[slideNo]; observer?.disconnect(); listeners.abort(); if (editing.value) flush() })
const dev = import.meta.env.DEV
</script>
<template>
  <!-- Focus target only: the buttons live in the navigation bar -->
  <div v-if="dev" ref="panel" tabindex="-1" class="inline-panel" />
</template>
<style>
.inline-panel { position:absolute; width:0; height:0; overflow:hidden }
[data-inline-text] { user-select:text }
[data-inline-text]:focus { outline:2px solid #3980db }
[data-inline-block] { cursor:default }
[data-inline-hover="edge"] { cursor:grab }
[data-inline-hover="text"] { cursor:text }
[data-inline-block]:hover, [data-inline-selected] { outline:2px solid #3377ef; outline-offset:-2px }
[data-inline-dragging] { opacity:.55 }
[data-inline-drop] { outline:2px dashed #3377ef; outline-offset:-2px }
[data-inline-edge="top"] { box-shadow:inset 0 4px #3377ef !important }
[data-inline-edge="bottom"] { box-shadow:inset 0 -4px #3377ef !important }
[data-inline-edge="left"] { box-shadow:inset 4px 0 #3377ef !important }
[data-inline-edge="right"] { box-shadow:inset -4px 0 #3377ef !important }
.inline-panel:focus { outline:none }
/* While editing, show content that v-click / v-after would hide at the current click */
[data-inline-editing] .slidev-vclick-hidden { opacity:1 !important; pointer-events:auto !important; user-select:auto !important; translate:none !important; transform:none !important; filter:none !important }
</style>
