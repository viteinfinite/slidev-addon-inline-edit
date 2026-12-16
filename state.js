import { reactive } from 'vue'

// One editor per mounted slide, keyed by slide number. The navigation bar
// drives the editor of the current slide.
export const editors = reactive({})

// The tutorial (global-top.vue). A cookie remembers that it was seen: unlike localStorage, cookies are
// shared between ports, and the development server may get a new port on every start.
const SEEN = 'slidev-inline-edit-tour'
export const tour = reactive({ active: false })
export const tourSeen = () => document.cookie.split('; ').includes(SEEN + '=1')
export function startTour() { tour.active = true }
export function endTour() {
  tour.active = false
  document.cookie = SEEN + '=1; path=/; max-age=31536000; SameSite=Lax'
}
