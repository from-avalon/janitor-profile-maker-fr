/* Starting points. A template is a whole bio — theme, page and blocks — that
 * a newcomer can pick and then rewrite. Images are left empty on purpose: an
 * empty image shows as a striped "add an image" box, which says what to do
 * better than a stock picture would. Links use variables ([[discord]]) so a
 * creator fills them in once, in the Library, for every bio.
 */
(function () {
  'use strict';

  function b(type, props) { return { type: type, props: props || {} }; }

  var CW = '<p>Dark themes, violence, mentions of death. Nothing explicit unless you take it there.</p>';
  var SETTINGS = [{ key: 'Preset', value: '[[preset]]' }, { key: 'Tested on', value: 'Gemini, GLM, Kimi' }, { key: 'Temperature', value: '1.1 – 1.2' }, { key: 'Max tokens', value: '800 – 1200' }];

  var LIST = [
    {
      id: 'starter', name: 'Starter', blurb: 'Five blocks. The quickest way to a tidy bio.',
      theme: { preset: 'midnight' }, page: { bg: 'gradient', padding: 18, radius: 14, gap: 16 },
      blocks: [
        b('box', { kind: 'hook', align: 'center', html: '<p>✦ <em>One line that makes someone stop scrolling.</em> ✦</p>' }),
        b('image', { alt: 'Your banner', ratio: '16 / 9' }),
        b('heading', { text: 'About', before: '☾', after: '☽' }),
        b('text', { html: '<p>Who {{char}} is, where this happens, and what {{user}} walked into. Two or three short paragraphs is plenty.</p><p>Double-click any text in the preview to change it.</p>' }),
        b('buttons', { items: [{ label: 'Join my Discord', url: '[[discord]]', icon: '💬' }] })
      ]
    },
    {
      id: 'classic', name: 'Classic listing', blurb: 'Hook, setting, you, the cast, scenarios, notes, warnings, links — every section a listing usually has.',
      theme: { preset: 'crimson' }, page: { bg: 'solid', padding: 18, radius: 12, gap: 16, border: true },
      blocks: [
        b('box', { kind: 'hook', align: 'center', html: '<p>◆ <em>"You were supposed to stay dead."</em> ◆</p>' }),
        b('hero', { title: '{{char}}', subtitle: 'a one-line tagline for your bot' }),
        b('divider', { style: 'glyphs', glyphs: '━━━━━ ✦ ━━━━━' }),
        b('heading', { text: 'Context', before: '🩸', level: 'h2' }),
        b('text', { html: '<p>Where and when this happens, and the situation {{user}} is walking into. Two to four sentences.</p>' }),
        b('heading', { text: 'Who are you?', before: '🎭', level: 'h2' }),
        b('text', { html: '<p>You are… Write {{user}}\'s role in second person: their history, their reputation, what they\'re doing here. Say what\'s up to the reader and what\'s fixed.</p>' }),
        b('divider', { style: 'glyphs', glyphs: '━━━━━ ✦ ━━━━━' }),
        b('heading', { text: 'Characters', before: '🖤', level: 'h2' }),
        b('profile', {}),
        b('divider', { style: 'glyphs', glyphs: '━━━━━ ✦ ━━━━━' }),
        b('heading', { text: 'Scenarios', before: '🎬', level: 'h2' }),
        b('list', { style: 'numbered', items: [{ title: '', text: 'The first greeting, in one line.' }, { title: '', text: 'The second greeting.' }, { title: '', text: 'Make your own scenario.' }] }),
        b('divider', { style: 'glyphs', glyphs: '━━━━━ ✦ ━━━━━' }),
        b('heading', { text: 'Creator notes', before: '📝', level: 'h2' }),
        b('text', { html: '<p>Talk to your readers as yourself: thanks, updates, why you made this.</p>' }),
        b('box', { kind: 'danger', icon: '⚠️', title: 'Content warnings', html: CW }),
        b('facts', { title: 'Guide', rows: SETTINGS }),
        b('heading', { text: 'Find me', before: '💬', level: 'h2' }),
        b('buttons', { style: 'solid', items: [{ label: 'Discord', url: '[[discord]]', icon: '💬' }, { label: 'More bots', url: '[[profile]]', icon: '🔗' }] })
      ]
    },
    {
      id: 'dossier', name: 'Dossier', blurb: 'A classified file: stat bars, an info table, sealed sections.',
      theme: { preset: 'neon' }, page: { bg: 'solid', padding: 16, radius: 6, gap: 14, border: true },
      blocks: [
        b('ticker', { text: '▲ CLASSIFIED ▲ EYES ONLY ▲ DO NOT DISTRIBUTE ▲ CLEARANCE LEVEL 4 ▲', speed: 6 }),
        b('heading', { text: 'SUBJECT FILE', level: 'h1', effect: 'glow', caps: true, spacing: 4, before: '◢', after: '◣' }),
        b('profile', { name: '{{char}}', subtitle: 'Codename: ——— · Status: ACTIVE', shape: '1 / 1',
          rows: [{ key: 'Age', value: '29' }, { key: 'Affiliation', value: 'Unknown' }, { key: 'Threat', value: 'High' }],
          html: '<p>Last seen three days ago. Approach with caution.</p>' }),
        b('bars', { items: [{ label: 'Combat', value: 90 }, { label: 'Loyalty', value: 30 }, { label: 'Sanity', value: 45 }] }),
        b('divider', { style: 'glyphs', glyphs: '▰▰▰ ◈ ▰▰▰' }),
        b('accordion', { marker: '❯', items: [
          { title: 'Incident report', html: '<p>What happened, as the file tells it.</p>' },
          { title: 'Your assignment', html: '<p>Why {{user}} was handed this file.</p>' },
          { title: 'Redacted', html: '<p>█████ ██ ████████ ███.</p>' }
        ] }),
        b('box', { kind: 'warning', icon: '⚠️', title: 'Content notice', html: CW }),
        b('facts', { title: 'Operator setup', style: 'lines', rows: SETTINGS }),
        b('buttons', { style: 'outline', items: [{ label: 'Report to the Discord', url: '[[discord]]', icon: '💬' }] })
      ]
    },
    {
      id: 'storybook', name: 'Storybook', blurb: 'Parchment and serif type: an epigraph, chapters, a map.',
      theme: { preset: 'parchment' }, page: { bg: 'solid', padding: 22, radius: 6, gap: 16, border: true },
      blocks: [
        b('divider', { style: 'glyphs', glyphs: '⋆ ⋅ ⋯ ⚜ ⋯ ⋅ ⋆', size: 18 }),
        b('heading', { text: 'The Tale of {{char}}', level: 'h1', font: 'didot' }),
        b('quote', { style: 'center', text: 'Every road out of this valley leads back to it.', author: 'an old saying' }),
        b('image', { alt: 'A map or an illustration', width: 90, frame: 'polaroid', caption: 'the valley, drawn from memory' }),
        b('text', { align: 'justify', html: '<p>Once upon a time — set the scene the way a storyteller would. Where are we, and why has {{user}} come?</p>' }),
        b('accordion', { style: 'lines', marker: '❦', items: [
          { title: 'Chapter I — The Arrival', html: '<p>The first greeting.</p>' },
          { title: 'Chapter II — The Bargain', html: '<p>The second greeting.</p>' },
          { title: 'Appendix — The World', html: '<p>Places, factions, magic.</p>' }
        ] }),
        b('divider', { style: 'glyphs', glyphs: '⋆ ⋅ ⋯ ⚜ ⋯ ⋅ ⋆', size: 18 }),
        b('text', { align: 'center', html: '<p><em>A note from the author — thanks for reading.</em></p>' }),
        b('buttons', { style: 'outline', items: [{ label: 'Visit the library (Discord)', url: '[[discord]]', icon: '📜' }] })
      ]
    },
    {
      id: 'sweet', name: 'Sweetheart', blurb: 'Soft and pink: a swipe gallery, a song, likes and dislikes.',
      theme: { preset: 'sakura' }, page: { bg: 'solid', padding: 18, radius: 18, gap: 14 },
      blocks: [
        b('divider', { style: 'sparkle', symbol: 'heart', width: 70 }),
        b('heading', { text: '{{char}}', level: 'h1', effect: 'gradient', before: '♡', after: '♡' }),
        b('tags', { text: 'fluff, slice of life, comfort, slow burn' }),
        b('carousel', { height: 260 }),
        b('box', { kind: 'hook', align: 'center', html: '<p><em>"You\'re late. I saved you the last strawberry anyway."</em></p>' }),
        b('columns', {}),
        b('audio', { title: 'our song', subtitle: 'put it on while you read ♡', icon: '🎧' }),
        b('text', { align: 'center', html: '<p>A few lines from you — what this bot is for and why you made it.</p>' }),
        b('buttons', { style: 'pill', items: [{ label: 'Discord', url: '[[discord]]', icon: '💬' }, { label: 'Ko-fi', url: '[[kofi]]', icon: '☕' }] })
      ]
    },
    {
      id: 'gallery', name: 'Showcase', blurb: 'Pictures first: a banner, a looping clip, a grid and a video card.',
      theme: { preset: 'ocean' }, page: { bg: 'gradient', padding: 16, radius: 16, gap: 14 },
      blocks: [
        b('hero', { title: '{{char}}', subtitle: 'swipe, scroll, press play', height: 260, valign: 'center', align: 'center' }),
        b('video', { mode: 'loop' }),
        b('gallery', { columns: 3 }),
        b('linkcard', { title: 'Theme song', subtitle: 'the playlist this bot was written to' }),
        b('scroll', { title: 'Lore', height: 180 }),
        b('buttons', { style: 'glass', full: true, items: [{ label: 'Discord', url: '[[discord]]', icon: '💬' }, { label: 'More bots', url: '[[profile]]', icon: '⭐' }] })
      ]
    },
    {
      id: 'blank', name: 'Blank', blurb: 'Nothing yet. Build it from the blocks.',
      theme: { preset: 'crimson' }, page: { bg: 'none', padding: 16, radius: 12, gap: 16 },
      blocks: []
    }
  ];

  // Ready-made blocks (or short runs of blocks) for the Add panel: the pieces
  // people put in nearly every bio.
  var CHUNKS = [
    { name: 'Discord button', blocks: [b('buttons', { items: [{ label: 'Join my Discord', url: '[[discord]]', icon: '💬' }] })] },
    { name: 'Content warnings', blocks: [b('box', { kind: 'danger', icon: '⚠️', title: 'Content warnings', html: CW })] },
    { name: 'Hook', blocks: [b('box', { kind: 'hook', align: 'center', html: '<p>✦ <em>One line that makes someone stop scrolling.</em> ✦</p>' })] },
    { name: 'Recommended settings', blocks: [b('facts', { title: 'Recommended settings', rows: SETTINGS })] },
    { name: 'Anti-puppeting tip', blocks: [b('box', { kind: 'info', icon: '📌', title: 'If the bot talks for you', html: '<p><em>[OOC: The next message should avoid controlling {{user}}\'s dialogue, actions, thoughts and feelings.]</em></p>' })] },
    { name: 'Section title + divider', blocks: [b('divider', {}), b('heading', { text: 'New section', before: '✦' })] },
    { name: 'Scenarios', blocks: [b('heading', { text: 'Scenarios', before: '🎬' }), b('list', {})] },
    { name: 'Changelog', blocks: [b('scroll', { title: 'Changelog', height: 140, html: '<p><strong>v1.1</strong> — new greeting.</p><p><strong>v1.0</strong> — released.</p>' })] }
  ];

  window.JBM_TEMPLATES = { list: LIST, chunks: CHUNKS };
})();
