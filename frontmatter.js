// Frontmatter texts (title, subtitle…) are rendered by the layout, so nothing in the page says
// where they come from. A leaf element is matched to a key by its text.
const SETTINGS = new Set(['layout', 'transition', 'class', 'background', 'image', 'src', 'theme', 'id', 'routeAlias', 'clicksStart', 'bodyClass', 'bodyStyle'])

export function texts(frontmatter) {
  return Object.fromEntries(Object.entries(frontmatter ?? {}).filter(([key, value]) =>
    !SETTINGS.has(key) && typeof value === 'string' && /\p{L}/u.test(value) && !value.trim().includes('\n')))
}

// The key shown in this text and the punctuation the layout adds around it (`/{{ subtitle }}`).
// Null when no key matches, or when several do.
export function matchKey(text, values) {
  const shown = text.trim()
  const found = []
  for (const [key, value] of Object.entries(values)) {
    const at = value.trim() ? shown.indexOf(value.trim()) : -1
    if (at < 0) continue
    const before = shown.slice(0, at), after = shown.slice(at + value.trim().length)
    if (/^[^\p{L}\p{N}]{0,3}$/u.test(before) && /^[^\p{L}\p{N}]{0,3}$/u.test(after)) found.push({ key, before, after })
  }
  return found.length === 1 ? found[0] : null
}

// What was typed, without the layout's punctuation (which may have been deleted too).
export function typedValue(text, { before, after }) {
  let value = text.trim()
  if (before && value.startsWith(before.trim())) value = value.slice(before.trim().length)
  if (after && value.endsWith(after.trim())) value = value.slice(0, value.length - after.trim().length)
  return value.trim()
}
