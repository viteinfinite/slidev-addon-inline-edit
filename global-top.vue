<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useNav } from '@slidev/client'
import { editors, endTour, startTour, tour, tourSeen } from './state.js'

const { currentSlideNo, isPlaying, isPrintMode, isEmbedded } = useNav()
const usable = computed(() => import.meta.env.DEV && isPlaying.value && !isPrintMode.value && !isEmbedded.value)
const editor = computed(() => editors[currentSlideNo.value])
const shown = computed(() => usable.value && tour.active && Boolean(editor.value))

const PADDING = 6
const GAP = 14
const visible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
function boundsOf(el, words) {
  if (words) {
    const range = document.createRange()
    range.selectNodeContents(el)
    const r = range.getBoundingClientRect()
    if (r.width && r.height) return r
  }
  return el.getBoundingClientRect()
}
const inNav = name => document.querySelector(`[data-inline-tour-target="${name}"]`)
const onSlide = selector => [...document.querySelectorAll(`[data-inline-editing][data-slidev-no="${currentSlideNo.value}"] ${selector}`)].find(visible)

const steps = [
  {
    title: 'Turn on editing',
    text: 'Click the pencil. This bar is hidden while you present: move the pointer to the bottom-left corner to show it.',
    target: () => inNav('toggle'),
    action: true,
  },
  {
    title: 'Change a text',
    text: 'Click a word and type. Changes save to the Markdown file as you go.',
    target: () => onSlide('[data-inline-text]') ?? onSlide('[data-inline-text-leaf]'),
    // Only the words react to a click, not the empty rest of the line.
    words: true,
    missing: 'This slide has no text you can edit directly. On other slides, click a word and type.',
  },
  {
    title: 'Move or delete a block',
    text: 'Drag a block by its border to move it. Click its border to select it, then click the bin that appears in the bar.',
    target: () => inNav('delete') ?? onSlide('[data-inline-block]'),
    missing: 'This slide has no blocks to move. On slides with cards or columns, drag a block by its border, or click its border and then the bin.',
  },
  {
    title: 'Finish',
    text: 'Click the check mark to stop editing. The question mark next to it opens this tutorial again.',
    target: () => inNav('toggle'),
    action: true,
  },
]
const index = ref(0)
const step = computed(() => steps[index.value])
const card = ref(null)
const spot = ref(null)
const place = reactive({ left: 0, top: 0 })

// Follow the target every frame: slides scale, scroll, transition and re-render under the tutorial.
let frame
function track() {
  const el = step.value.target()
  const r = el && visible(el) ? boundsOf(el, step.value.words) : null
  const next = r && { left: r.left - PADDING, top: r.top - PADDING, width: r.width + PADDING * 2, height: r.height + PADDING * 2 }
  if (JSON.stringify(next) !== JSON.stringify(spot.value)) spot.value = next
  if (card.value) {
    const { offsetWidth: w, offsetHeight: h } = card.value
    const clamp = (value, max) => Math.max(GAP, Math.min(value, max - GAP))
    if (next) {
      const above = next.top - GAP - h
      const below = next.top + next.height + GAP
      place.left = clamp(next.left, innerWidth - w)
      place.top = clamp(below + h + GAP <= innerHeight ? below : above, innerHeight - h)
    }
    else {
      place.left = (innerWidth - w) / 2
      place.top = (innerHeight - h) / 2
    }
  }
  frame = requestAnimationFrame(track)
}
function onKey(e) {
  // While typing, Escape leaves the text first.
  if (e.key !== 'Escape' || e.target.isContentEditable) return
  e.preventDefault()
  e.stopPropagation()
  endTour()
}
function stop() {
  cancelAnimationFrame(frame)
  removeEventListener('keydown', onKey, true)
  document.documentElement.removeAttribute('data-inline-tour')
}
watch(shown, on => {
  stop()
  if (!on) return
  index.value = editor.value.editing ? 1 : 0
  document.documentElement.setAttribute('data-inline-tour', '')
  addEventListener('keydown', onKey, true)
  nextTick(track)
})
// The pencil and the check mark move the tutorial on by themselves.
watch([() => editor.value?.editing, currentSlideNo], ([editing, no], [, previousNo]) => {
  if (!shown.value) return
  if (no !== previousNo) index.value = editing ? Math.max(1, index.value) : 0
  else if (editing && index.value === 0) index.value = 1
  else if (!editing && index.value > 0) endTour()
})
let timer
onMounted(() => {
  // Let the first slide settle before pointing at anything.
  if (usable.value && !tourSeen()) timer = setTimeout(startTour, 800)
})
onBeforeUnmount(() => { clearTimeout(timer); stop() })
</script>

<template>
  <Teleport v-if="shown" to="body">
    <!-- Never catches the pointer, so the highlighted icon or text stays clickable. -->
    <div class="inline-tour__spot" :class="{ 'inline-tour__spot--none': !spot }" :style="spot && { left: `${spot.left}px`, top: `${spot.top}px`, width: `${spot.width}px`, height: `${spot.height}px` }" />
    <div ref="card" class="inline-tour__card" role="dialog" aria-labelledby="inline-tour-title" :style="{ left: `${place.left}px`, top: `${place.top}px` }">
      <div class="inline-tour__count">{{ index + 1 }} / {{ steps.length }}</div>
      <div id="inline-tour-title" class="inline-tour__title">{{ step.title }}</div>
      <div aria-live="polite">{{ !spot && step.missing ? step.missing : step.text }}</div>
      <div v-if="index === 0 && editor.status" class="inline-tour__status">{{ editor.status }}. Try another slide.</div>
      <div class="inline-tour__buttons">
        <button type="button" @click="endTour()">Skip</button>
        <button v-if="index > 1" type="button" @click="index--">Back</button>
        <button v-if="!step.action" type="button" class="inline-tour__next" @click="index++">Next</button>
      </div>
    </div>
  </Teleport>
</template>

<style>
html[data-inline-tour] div:has(> nav .inline-nav) { opacity:1 !important; pointer-events:auto !important }
.inline-tour__spot { position:fixed; z-index:9998; pointer-events:none; border-radius:8px; outline:3px solid #3377ef; box-shadow:0 0 0 200vmax rgb(0 0 0 / .5); animation:inline-tour-pulse 1.4s ease-in-out infinite }
.inline-tour__spot--none { inset:0; outline:0; background:rgb(0 0 0 / .5); box-shadow:none; animation:none }
.inline-tour__card { position:fixed; z-index:9999; width:min(300px, calc(100vw - 28px)); box-sizing:border-box; padding:14px 16px; border-radius:10px; background:#fff; color:#1c2430; font:14px/1.45 system-ui, sans-serif; text-align:left; box-shadow:0 8px 30px rgb(0 0 0 / .35) }
.inline-tour__count { font-size:12px; color:#5b6675 }
.inline-tour__title { margin:2px 0 4px; font-size:16px; font-weight:600 }
.inline-tour__status { margin-top:6px; color:#b3261e }
.inline-tour__buttons { display:flex; justify-content:flex-end; gap:8px; margin-top:12px }
.inline-tour__buttons button { padding:5px 12px; border:1px solid #c6cdd6; border-radius:6px; background:#fff; color:#1c2430; font:inherit; cursor:pointer }
.inline-tour__buttons button:focus-visible { outline:2px solid #3377ef; outline-offset:2px }
.inline-tour__buttons .inline-tour__next { border-color:#2563d9; background:#2563d9; color:#fff }
@keyframes inline-tour-pulse { 50% { outline-offset:5px } }
@media (prefers-reduced-motion:reduce) { .inline-tour__spot { animation:none } }
</style>
