import { elements } from '../source.js'

export default () => ({
  pre: [({ s, options }) => {
    if (options.mode !== 'dev') return
    const source = s.toString()
    elements(source).forEach(({ start, tag }, index) => {
      s.appendLeft(start + tag.length + 1, ` data-inline-node="${index}"`)
    })
  }],
})
