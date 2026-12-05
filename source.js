import { parse } from '@vue/compiler-dom'

// Index authored native HTML only. Vue component internals and Markdown have
// different ownership and cannot be inferred from the rendered DOM.
export function elements(source) {
  const result = []
  function visit(node) {
    if (node.type !== 1 || node.tagType !== 0 || ['pre', 'code', 'script', 'style'].includes(node.tag))
      return
    if (node.props.some(prop => prop.type === 7))
      return
    const text = node.children.length === 1 && node.children[0].type === 2 ? node.children[0].loc : null
    result.push({ tag: node.tag, start: node.loc.start.offset, end: node.loc.end.offset, text })
    node.children.forEach(visit)
  }
  try {
    parse(source, { comments: true }).children.forEach(visit)
  } catch {
    return []
  }
  return result
}
