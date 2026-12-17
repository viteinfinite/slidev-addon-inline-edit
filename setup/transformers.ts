import { elements, markdownToHtml } from '../source.js'

export default () => ({
  pre: [({ s, options }) => {
    if (options.mode !== 'dev') return
    const source = s.toString()
    elements(source).forEach(({ start, end, tag, text, markdown, item }, index) => {
      // A list item's text, wrapped inline: the list around it stays Markdown.
      if (item) s.overwrite(start, end, `<span data-inline-node="${index}">${markdownToHtml(source.slice(start, end))}</span>`)
      else if (markdown) {
        // Same heading or paragraph, written as HTML so it can carry the marker.
        // The blank line after it closes the HTML block before the next Markdown line.
        const content = text ? source.slice(text.start.offset, text.end.offset) : markdownToHtml(source.slice(start, end))
        s.overwrite(start, end, `<${tag} data-inline-node="${index}">${content}</${tag}>\n`)
      }
      else {
        s.appendLeft(start + tag.length + 1, ` data-inline-node="${index}"`)
      }
    })
  }],
})
