<script setup>
import { computed } from 'vue'
import { useNav } from '@slidev/client'
import { editors, startTour } from './state.js'

const { currentSlideNo } = useNav()
const editor = computed(() => editors[currentSlideNo.value])
const dev = import.meta.env.DEV
</script>

<template>
  <template v-if="dev && editor">
    <button
      class="slidev-icon-btn inline-nav"
      data-inline-tour-target="toggle"
      :class="{ 'inline-nav--on': editor.editing }"
      :title="editor.editing ? 'Finish editing' : 'Edit slide'"
      @click="editor.toggle()"
    >
      <svg v-if="editor.editing" viewBox="0 0 32 32" width="1.2em" height="1.2em" aria-hidden="true"><path fill="currentColor" d="m13 24l-9-9l1.41-1.41L13 21.17L26.59 7.58L28 9z" /></svg>
      <svg v-else viewBox="0 0 32 32" width="1.2em" height="1.2em" aria-hidden="true"><path fill="currentColor" d="M2 26h28v2H2zM25.4 9c.8-.8.8-2 0-2.8l-3.6-3.6c-.8-.8-2-.8-2.8 0l-15 15V24h6.4zm-5-5L24 7.6l-3 3L17.4 7zM6 22v-3.6l10-10l3.6 3.6l-10 10z" /></svg>
    </button>
    <button v-if="editor.selected" class="slidev-icon-btn inline-nav" data-inline-tour-target="delete" title="Delete selected block" @click="editor.remove()">
      <svg viewBox="0 0 32 32" width="1.2em" height="1.2em" aria-hidden="true"><path fill="currentColor" d="M12 12h2v12h-2zm6 0h2v12h-2z" /><path fill="currentColor" d="M4 6v2h2v20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8h2V6zm4 22V8h16v20zm4-26h8v2h-8z" /></svg>
    </button>
    <button class="slidev-icon-btn inline-nav" title="How to edit slides" @click="startTour()">
      <svg viewBox="0 0 32 32" width="1.2em" height="1.2em" aria-hidden="true"><path fill="currentColor" d="M16 2a14 14 0 1 0 14 14A14 14 0 0 0 16 2m0 26a12 12 0 1 1 12-12a12 12 0 0 1-12 12" /><circle cx="16" cy="23.5" r="1.5" fill="currentColor" /><path fill="currentColor" d="M17 8h-1.5a4.49 4.49 0 0 0-4.5 4.5v.5h2v-.5a2.5 2.5 0 0 1 2.5-2.5H17a2.5 2.5 0 0 1 0 5h-2v4.5h2V17a4.5 4.5 0 0 0 0-9" /></svg>
    </button>
    <span v-if="editor.status" class="inline-nav__status">{{ editor.status }}</span>
  </template>
</template>

<style>
.inline-nav--on { color: #3377ef; opacity: 1 !important; }
.inline-nav__status { align-self: center; padding: 0 .5rem; font-size: .75rem; opacity: .8; }
</style>
