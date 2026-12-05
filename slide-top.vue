<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { elements } from './source.js'

const panel = ref(null)
const editing = ref(false)
const selected = ref(null)
const status = ref('')
let root, url, draft, saved, timer, pending, lastSave = 0, dragged
const listeners = new AbortController()
const marker = '[data-inline-node]'
const getNode = el => elements(draft)[Number(el.dataset.inlineNode)]
const isLayout = el => /^(inline-)?(flex|grid)$/.test(getComputedStyle(el).display)
const card = el => el.closest('div[data-inline-node]')
const eligible = el => el && el.parentElement?.matches(marker) && isLayout(el.parentElement)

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
  // Clearing a text leaf removes its text node from the next parse.
  const insertion = draft.lastIndexOf('</', node.end - 1)
  const start = node.text?.start.offset ?? insertion
  const end = node.text?.end.offset ?? insertion
  const value = e.target.textContent.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('{', '&#123;')
  draft = draft.slice(0, start) + value + draft.slice(end)
  clearTimeout(timer)
  timer = setTimeout(() => flush(), Math.max(0, lastSave + 500 - Date.now()))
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
  return node && !el.children.length && (node.text || (/^(span|p|li|h[1-6])$/.test(el.localName) && !el.textContent))
}
let hoverElement, hoverKind
function setHover(el, kind) {
  if (hoverElement === el && hoverKind === kind) return
  hoverElement?.removeAttribute('data-inline-hover')
  hoverElement = el
  hoverKind = kind
  if (el) el.dataset.inlineHover = kind
}
function hitsText(e) {
  const el = e.target
  if (!el.hasAttribute('data-inline-text-leaf')) return false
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
  if (hitsText(e)) return setHover(e.target, 'text')
  setHover(null)
}
function editText(el) {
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
  const hit = e.target.closest(marker)
  if (!dragged || !hit || dragged.contains(hit)) return
  let box = hit
  while (box && !isLayout(box)) box = box.parentElement.closest(marker)
  if (!box || dragged.contains(box)) return
  let child = hit
  while (child !== box && child.parentElement !== box) child = child.parentElement.closest(marker)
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
  let next = draft.slice(0, n.start) + draft.slice(n.end)
  if (target) {
    const box = getNode(target.box)
    let pos = target.child ? getNode(target.child)[target.after ? 'end' : 'start'] : draft.lastIndexOf('</', box.end - 1)
    if (pos >= n.start && pos <= n.end) return
    if (pos >= n.end) pos -= n.end - n.start
    next = next.slice(0, pos) + draft.slice(n.start, n.end) + next.slice(pos)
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
    if (el.localName === 'div' && eligible(el) && !el.hasAttribute('data-inline-block')) {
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
  if (!mounted.length || mounted.some(el => nodes[el.dataset.inlineNode]?.tag !== el.localName)) {
    status.value = 'No matching authored HTML on this slide'
    return
  }
  prepareBlocks()
  observer.observe(root, { subtree: true, childList: true })
  sessionStorage.setItem('inline-edit:' + url, '1')
  status.value = ''
  editing.value = true
}
onMounted(() => {
  if (!panel.value) return
  root = panel.value.closest('[data-slidev-no]')
  url = '/__slidev/slides/' + root.dataset.slidevNo + '.json'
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
    else if (hitsText(e)) editText(e.target)
  })
  on('input', textInput)
  on('compositionend', textInput)
  on('beforeinput', e => {
    if (e.target.isContentEditable && ['insertParagraph', 'insertLineBreak'].includes(e.inputType)) e.preventDefault()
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
onBeforeUnmount(() => { observer?.disconnect(); listeners.abort(); if (editing.value) flush() })
const dev = import.meta.env.DEV
</script>
<template>
  <div v-if="dev" ref="panel" tabindex="-1" class="inline-panel" @click.stop>
    <button @click="toggle">{{ editing ? 'Finish editing' : 'Edit slide' }}</button>
    <template v-if="selected">
      <button @click="removeOrMove()">Delete selected block</button>
    </template>
    <small role="status">{{ status }}</small>
  </div>
</template>
<style>
.inline-panel { position:absolute; top:8px; right:8px; z-index:100; display:flex; gap:6px; align-items:center; font:16px sans-serif; color:#152033; background:white }
.inline-panel button { border:1px solid #939aa5; padding:4px 10px; cursor:pointer }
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
</style>
