# Slidev inline edit

Edit text on the slide canvas and drag cards between CSS flex and grid containers. Changes save back to the slide’s Markdown source while the Slidev development server is running. Tested with Slidev 53.2.1 and desktop Chrome.

## Add it to a deck

1. From the directory containing the deck’s `package.json`, install the addon from GitHub. This command uses your GitHub SSH credentials.

   ```sh
   pnpm add 'git+ssh://git@github.com/viteinfinite/slidev-addon-inline-edit.git'
   ```

2. In `slides.md`, add `inline-edit` to the `addons` list in the **first** frontmatter block. Keep any existing addons and settings.

   ```yaml
   ---
   addons:
     - inline-edit
   ---
   ```

3. Restart the deck’s development server with `pnpm exec slidev slides.md`. Open the local URL it prints and click **Edit slide** in the upper-right corner of the slide canvas. The editor appears in development mode only.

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
- **Delete a block.** Click its border to select it, then press Delete or choose **Delete selected block**.

## What can be edited?

Text editing supports literal text inside authored HTML elements. Block movement and deletion support authored `div` elements directly inside authored flex or grid containers. The editor skips Vue component internals, interpolations, plain Markdown text, and frontmatter titles.

Use one editor per slide at a time. Slidev’s development endpoint writes the entire slide body, so concurrent edits can overwrite each other.
