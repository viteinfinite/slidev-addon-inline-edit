import { parse } from '@vue/compiler-dom'

// Index authored native HTML, components used in the slide (as whole blocks) and
// plain-text Markdown headings and paragraphs. Component internals and other
// Markdown have different ownership and cannot be inferred from the rendered DOM.
const BUILTIN = /^(v-|V[A-Z]|Transition|TransitionGroup|KeepAlive|Teleport|Suspense|component$|slot$|RenderWhen|ClientOnly)/
const VOID = new Set(['br', 'wbr', 'img'])
const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'data', 'del', 'dfn', 'em', 'i', 'ins', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr'])
// Text, or an inline native element (no v-for / v-html / v-text) holding only text and inline elements.
function inlineChild(node) {
  if (node.type === 2) return true
  if (node.type !== 1 || node.tagType !== 0 || !INLINE.has(node.tag)) return false
  if (node.props.some(prop => prop.type === 7 && ['for', 'html', 'text'].includes(prop.name))) return false
  return node.children.every(inlineChild)
}

export function elements(source) {
  const result = []
  function visit(node) {
    if (node.type !== 1) return
    // <template v-slot> and the like render no element: index what they hold.
    if (node.tagType === 3) { node.children.forEach(visit); return }
    // v-for repeats one source element, and v-html / v-text replace its children:
    // the DOM no longer maps to the source. Other directives (v-click, :class, @click)
    // leave the authored element and its text in place.
    if (node.props.some(prop => prop.type === 7 && ['for', 'html', 'text'].includes(prop.name)))
      return
    // A component (<Card>) carries the marker on its root element through attribute
    // fallthrough, so it can be moved or deleted as a block. Its slot content is authored here.
    // Built-ins (<v-click>, <Transition>) render no element of their own.
    if (node.tagType === 1) {
      if (!BUILTIN.test(node.tag))
        result.push({ tag: node.tag, start: node.loc.start.offset, end: node.loc.end.offset, text: null, inner: null, component: true })
      node.children.forEach(visit)
      return
    }
    if (node.tagType !== 0 || ['pre', 'code', 'script', 'style'].includes(node.tag))
      return
    // A bare <br> is not indexed: adding one with Enter must not renumber the markers.
    if (node.tag === 'br' && !node.props.length) return
    const text = node.children.length === 1 && node.children[0].type === 2 ? node.children[0].loc : null
    const start = node.loc.start.offset, end = node.loc.end.offset
    const first = node.children[0], last = node.children.at(-1)
    // Source of the opening tag, to write inline children back as they were authored.
    const open = source.slice(start, VOID.has(node.tag) ? end : first ? first.loc.start.offset : source.lastIndexOf('</', end - 1))
    // Text, possibly mixed with inline tags (`puis <b>un mois</b> dans`), is edited as a whole,
    // which also lets Cmd+B / Cmd+I add and remove tags.
    // A blank line inside means Markdown blocks, rendered as other elements: not a text run.
    const markdownBlocks = node.children.some(c => c.type === 2 && /\n[ \t]*\n/.test(source.slice(c.loc.start.offset, c.loc.end.offset)))
    const inner = !markdownBlocks && node.children.some(c => c.type === 2) && node.children.every(inlineChild)
      ? { start: first.loc.start.offset, end: last.loc.end.offset }
      : null
    result.push({ tag: node.tag, start, end, text, open, inner })
    node.children.forEach(visit)
  }
  try {
    parse(source, { comments: true }).children.forEach(visit)
  } catch {
    return []
  }
  // A heading inside native HTML is not Markdown, so only headings outside it count.
  const html = result.filter(el => !el.component)
  const outside = h => !html.some(el => h.start > el.start && h.start < el.end)
  return result.concat(headings(source).filter(outside), paragraphs(source), listItems(source)).sort((a, b) => a.start - b.start)
}

// Lines outside code fences and HTML comments, with their offsets.
function lines(source) {
  const out = []
  let offset = 0, fence = null, comment = false
  for (const line of source.split('\n')) {
    const start = offset
    offset += line.length + 1
    if (comment) {
      if (line.includes('-->')) comment = false
      out.push(null)
      continue
    }
    const marker = line.match(/^\s*(`{3,}|~{3,})/)
    if (marker) {
      if (!fence) fence = marker[1]
      else if (marker[1].startsWith(fence)) fence = null
      out.push(null)
      continue
    }
    if (fence) { out.push(null); continue }
    if (line.includes('<!--') && !line.slice(line.indexOf('<!--')).includes('-->')) {
      comment = true
      out.push(null)
      continue
    }
    out.push({ line, start })
  }
  return out
}

// Markdown inline syntax the editor can round-trip: **strong**, *em*, `code`.
export function markdownToHtml(text) {
  const html = text
    .replace(/\*\*([^*`]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*`]+?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+?)`/g, '<code>$1</code>')
  return /[*`]/.test(html) ? null : html
}

// One-line Markdown paragraphs between blank lines, with no syntax beyond
// markdownToHtml. Markdown renders them even inside an HTML block, since the
// blank line before them closes it.
const notParagraph = /^(#|>|[-+*] |\d+[.)] |\||<|:::|---|===|\s{4})/
const unsupported = /[[\]<>{}\\|~$_]/
// Line breaks typed with Enter.
const BR = /<br\s*\/?>/g
export function paragraphs(source) {
  const found = []
  const all = lines(source)
  all.forEach((entry, i) => {
    if (!entry) return
    const text = entry.line.trim()
    const blank = l => l === undefined || (l && !l.line.trim())
    if (!text || notParagraph.test(entry.line) || unsupported.test(text.replace(BR, ''))) return
    if (!blank(all[i - 1]) || !blank(all[i + 1]) || markdownToHtml(text) === null) return
    const start = entry.start + entry.line.indexOf(text)
    found.push({ tag: 'p', start, end: start + text.length, markdown: true, inner: { start, end: start + text.length } })
  })
  return found
}

// One-line Markdown list items (`- text`, `1. text`) with the same syntax as paragraphs.
// Only the text after the marker is edited: the transformer wraps it in an inline
// <span>, so the list, its numbering and the blocks nested under an item stay Markdown.
const listItem = /^([ \t]*(?:[-+*]|\d{1,9}[.)])[ \t]+)(.*?)[ \t]*$/
// The next line must not continue the item's text (a lazy or indented continuation line).
const endsItem = /^\s*($|[-+*][ \t]|\d{1,9}[.)][ \t]|`{3,}|~{3,})/
export function listItems(source) {
  const found = []
  const raw = source.split('\n')
  lines(source).forEach((entry, i) => {
    const match = entry?.line.match(listItem)
    if (!match) return
    const text = match[2]
    if (!text || unsupported.test(text.replace(BR, '')) || markdownToHtml(text) === null) return
    if (raw[i + 1] !== undefined && !endsItem.test(raw[i + 1])) return
    const start = entry.start + match[1].length
    found.push({ tag: 'span', start, end: start + text.length, markdown: true, item: true, inner: { start, end: start + text.length } })
  })
  return found
}

// ATX headings (`## Title`) whose text has no Markdown or HTML syntax, outside
// code fences and HTML comments. `markdown: true` tells the transformer to
// render them as HTML headings so they can carry a marker in development.
const plainHeading = /^(#{1,6})[ \t]+([^*_`[\]<>{}\\|~$]+?)[ \t]*$/
export function headings(source) {
  const found = []
  let offset = 0, fence = null, comment = false
  for (const line of source.split('\n')) {
    const start = offset
    offset += line.length + 1
    if (comment) {
      if (line.includes('-->')) comment = false
      continue
    }
    const marker = line.match(/^\s*(`{3,}|~{3,})/)
    if (marker) {
      if (!fence) fence = marker[1]
      else if (marker[1].startsWith(fence)) fence = null
      continue
    }
    if (fence) continue
    if (line.includes('<!--') && !line.slice(line.indexOf('<!--')).includes('-->')) {
      comment = true
      continue
    }
    const match = line.match(plainHeading)
    if (!match) continue
    const textStart = start + line.indexOf(match[2], match[1].length)
    found.push({
      tag: `h${match[1].length}`, start, end: start + line.length, markdown: true,
      text: { start: { offset: textStart }, end: { offset: textStart + match[2].length } },
    })
  }
  return found
}
