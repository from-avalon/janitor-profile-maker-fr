# JanitorAI Bio Studio

A visual editor for JanitorAI **bot descriptions**: the public page a bot is
listed with. It is the sibling of the Profile CSS Studio, which does the same
for profile pages, and lives in its repo as `bio/`, deployed beside it at
https://tools.from-avalon.com/janitor-profile-maker/bio/. Each app's top bar
links to the other.

It is made for people who have never written HTML:

- **Blocks.** A bio is built from blocks: headings, text, images, banners,
  galleries, swipe carousels, looping videos, a music player, link cards,
  dividers (one animated), boxes, scroll boxes, collapsible sections, two
  columns, character cards, info tables, stat bars, buttons, scrolling text
  and Custom HTML. Each one has a short form on the right.
- **The real page.** The preview is a captured JanitorAI character page with
  the bio where Janitor puts a description, as a phone or a computer shows it.
  Click a block to select it, double-click text to type into it.
- **Templates.** Six finished layouts (Starter, Classic listing, Dossier,
  Storybook, Sweetheart, Showcase), each opening as a new bio. A creator can
  save their own bio as a template.
- **Library.** *Variables* are the links and names a creator reuses:
  `[[discord]]` in any field becomes their Discord link, in every bio.
  *Chunks* are saved blocks (a Discord button, a warnings box, a settings
  table) to drop into any bio. The library exports to one file and imports
  back, merging; a value the creator has set is never overwritten by a file.
- **Themes.** Eight palettes and the fonts phones actually have. Blocks take
  their colours from the theme unless given their own.
- **Checks.** The preview runs the bio through an imitation of Janitor's
  sanitizer, so anything Janitor strips disappears there too, and the Checks
  tab says what and why. It also lists unfinished things: empty images,
  variables with no value.
- **Output.** *Copy HTML* puts the finished description on the clipboard,
  variables filled in. Bios save in the browser as you go and export as files.

## Running it

A local server is required: the preview iframe must be same-origin. The
studio's server serves both apps; from the repo root:

    python tools/serve.py 5173     # → http://localhost:5173/bio/

It is a static site: `index.html`, `css/app.css`, `js/*.js`, `preview/`.
No build step and no dependencies. The deploy ships `bio/` without `tools/`
and this folder's CLAUDE.md.

## What Janitor keeps

Everything a block writes was checked against a live bot (December 2026):

- **Kept:** inline `style=""` on ordinary tags (gradients, gradient text,
  shadows, flex, grid, `aspect-ratio`, `clip-path`, `backdrop-filter`,
  scroll-snap, `max-height` with scrolling), `<details>`/`<summary>` including
  `name=` accordions, `<marquee>`, `<audio>`/`<video>` from a direct file link,
  `<video autoplay muted loop playsinline>` as a GIF, CSS-background images,
  and SVG as a CSS-background `data:` URI (SMIL animation inside it runs).
- **Removed:** `<style>`, scripts, inline `<svg>`, `position: absolute`/`fixed`,
  `:hover`, `@keyframes`, the `width`/`height` attributes on `<img>`,
  `data:` image sources, the `open` attribute on `<details>`.
- **Broken:** YouTube embeds (Error 153; the Link card block replaces them)
  and `#section` links, which reload the page.
- **Fonts:** only what the reader's device has. The `(iOS)` fonts render on
  iPhones and Macs and fall back elsewhere.
- **Length:** a 106k-character description saved and rendered in full.

`js/sanitize.js` is that list as code, and the preview obeys it.

## The preview page

`preview/page.html` is built from a saved character page:

    python bio/tools/build_preview.py path/to/character-page.mhtml

(Save any bot's page in Chrome as *Webpage, Single File*.) The build strips
scripts, gathers the stylesheets into `preview/janitor.css`, and scrubs what
identifies the page's owner: the creator handle, the avatars, the bot's name
and its definition text. `preview/frame.js` removes the owner-only parts at
load (Delete/Edit, publish switches, analytics) and swaps the page's desktop
layout classes for their mobile twins in phone view.
