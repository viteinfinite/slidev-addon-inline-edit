import { reactive } from 'vue'

// One editor per mounted slide, keyed by slide number. The navigation bar
// drives the editor of the current slide.
export const editors = reactive({})
