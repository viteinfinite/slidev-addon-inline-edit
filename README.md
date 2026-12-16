# Slidev inline edit

Edit text on the slide canvas and drag cards between CSS flex and grid containers. Changes save back to the slide’s Markdown source while the Slidev development server is running. Tested with Slidev 53.2.1 and desktop Chrome.

## Add it to a deck

1. From the directory containing the deck’s `package.json`, install the addon from GitHub.

   ```sh
   pnpm add 'git+https://github.com/viteinfinite/slidev-addon-inline-edit.git'
   ```

2. In `slides.md`, add `inline-edit` to the `addons` list in the **first** frontmatter block. Keep any existing addons and settings.

   ```yaml
   ---
   addons:
     - inline-edit
   ---
   ```

3. Restart the deck’s development server with `pnpm exec slidev slides.md`. Open the local URL it prints and click the pencil (**Edit slide**) in the bottom navigation bar; the check mark finishes editing. The editor appears in development mode only.

## Try it

Paste this into the body of a slide. The addon detects literal HTML and the containers’ computed CSS automatically. Existing CSS classes work too.

```html
<h2>Project board</h2>

<section style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px">
  <section style="display: flex; flex-direction: column; gap: 8px; padding: 16px; border: 1px solid #aaa">
    <h3>Backlog</h3>
    <div style="padding: 12px; border: 1px solid #aaa">Sketch the layout</div>
  </section>
  <section style="display: flex; flex-direction: column; gap: 8px; padding: 16px; border: 1px solid #aaa">
    <h3>In progress</h3>
    <div style="padding: 12px; border: 1px solid #aaa">Review the slides</div>
  </section>
</section>
```

- **Edit text.** Click a word to place the caret and type. Saves are throttled to 500 ms while typing, and leaving the field flushes the latest edit.
- **Move a block.** Grab the border of “Sketch the layout” and drag it to “In progress.” A blue line marks the insertion edge when hovering over a sibling. Drop in the container’s open space to append.
- **Delete a block.** Click its border to select it, then press Delete or click the bin in the navigation bar.
- **Undo and redo.** Cmd+Z and Shift+Cmd+Z (Ctrl on Windows, also Ctrl+Y) cover text, formatting, moves and deletions. Each slide has its own history, kept until the page reloads or the slide’s file content changes outside the editor.

## What can be edited?

Text editing supports text inside authored HTML elements, including text mixed with inline tags (`puis <b>un mois</b> dans`), plain-text Markdown headings (`## Title`), and one-line Markdown paragraphs between blank lines that use only `**strong**`, `*em*` and `` `code` ``. Enter inserts a `<br>` line break, in HTML and in Markdown paragraphs (titles stay on one line). In those, Cmd+B / Cmd+I (Ctrl on Windows) add or remove bold and italic: `<b>` / `<i>` in HTML, `**` / `*` in Markdown. Elements with `v-click` and other directives are editable, except `v-for`, `v-html` and `v-text`; while editing, all click steps are shown. Block movement and deletion support authored `div` elements and components (such as `<Card>`, whose root element receives the marker through attribute fallthrough) placed directly inside a flex or grid container: one authored in the slide, or the layout’s own (a `cards` layout that is a grid). The editor skips Vue component internals, interpolations, and plain Markdown text.

Frontmatter texts shown by the layout (`title`, `subtitle`, and any other text key) are editable too, and saved back to the slide’s frontmatter. The editor finds them by comparing what is displayed with the frontmatter values, so a text is skipped when two keys hold the same value or when the layout transforms it. CSS such as `text-transform` is fine, as is punctuation around the value (`/{{ subtitle }}`).

Use one editor per slide at a time. Slidev’s development endpoint writes the entire slide body, so concurrent edits can overwrite each other.
