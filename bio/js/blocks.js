/* The blocks a bio is built from, and how a bio becomes HTML.
 *
 * A block type is: fields (what the inspector shows), defaults, and
 * render(props, ctx) -> one HTML element as a string. Everything a block
 * writes is inline style="" on plain tags, because that is all a JanitorAI
 * description keeps: no <style>, no classes of our own, no position, no
 * hover. Each type below sticks to what was confirmed on a live bot.
 *
 * ctx gives a block the resolved theme (t), the spacing (m() = its bottom
 * margin) and, in the preview only, ed(path) — the data-ed attribute that
 * lets a piece of text be double-clicked and typed into on the canvas.
 * Variables ([[name]]) are filled in after every block has rendered, so a
 * block never sees them.
 */
(function () {
  'use strict';

  var U = window.JBU, T = window.JBM_THEMES;
  var esc = U.esc, attr = U.attr, alpha = T.alpha;
  var TYPES = {}, ORDER = [];

  function reg(def) { TYPES[def.type] = def; ORDER.push(def.type); }

  // --- shared bits -----------------------------------------------------------

  function nl(s) { return esc(s).replace(/\n/g, '<br>'); }
  function S(style) { return ' style="' + attr(style) + '"'; }
  function cssUrl(u) { return 'url("' + String(u).replace(/"/g, '%22').replace(/[\r\n]/g, '') + '")'; }
  // An empty link gets no href at all: href="" or "#" reloads Janitor's page.
  function href(u) { return u ? ' href="' + attr(u) + '"' : ''; }

  function lum(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return 0;
    var n = parseInt(m[1], 16);
    return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  }
  function ink(bg) { return lum(bg) > 0.6 ? '#151515' : '#ffffff'; }

  var RATIOS = [['auto', 'Original'], ['1 / 1', 'Square'], ['4 / 5', 'Portrait 4:5'], ['3 / 4', 'Portrait 3:4'],
    ['16 / 9', 'Wide 16:9'], ['3 / 1', 'Banner 3:1'], ['21 / 9', 'Cinema 21:9']];
  var ALIGN = { key: 'align', type: 'align', label: 'Align' };

  // An image, or a striped "add an image" box of the same shape while the
  // address is still empty (templates ship that way).
  function picture(src, style, alt, c) {
    if (src) return '<img src="' + attr(src) + '" alt="' + attr(alt || '') + '"' + S(style) + '>';
    var t = c.t;
    return '<div' + S(style + ';display:flex;align-items:center;justify-content:center;text-align:center;min-height:90px;' +
      'background:repeating-linear-gradient(45deg,' + alpha(t.muted, 0.10) + ' 0 10px,' + alpha(t.muted, 0.20) + ' 10px 20px);' +
      'border:1px dashed ' + alpha(t.muted, 0.7) + ';color:' + t.muted + ';font-size:13px;box-sizing:border-box') + '>' +
      '🖼 ' + esc(alt || 'Add an image') + '</div>';
  }

  function shapeRadius(shape, radius) {
    if (shape === 'circle') return '50%';
    if (shape === 'square') return '0';
    if (shape === 'arch') return '999px 999px 14px 14px';
    return (radius == null ? 12 : radius) + 'px';
  }

  function fontOf(id, fallback) { return T.font(id || fallback || ''); }
  function ff(id, fallback) { var f = fontOf(id, fallback); return f ? 'font-family:' + f + ';' : ''; }

  // --- text -----------------------------------------------------------------

  reg({
    type: 'heading', name: 'Heading', group: 'Text', icon: 'H',
    blurb: 'A title for a section.',
    fields: [
      { key: 'text', type: 'text', label: 'Text' },
      { key: 'level', type: 'select', label: 'Size', options: [['h1', 'Big'], ['h2', 'Medium'], ['h3', 'Small']] },
      ALIGN,
      { key: 'effect', type: 'select', label: 'Effect', options: [['none', 'Plain'], ['gradient', 'Gradient'], ['glow', 'Glow'], ['outline', 'Outline'], ['shadow', 'Drop shadow']] },
      { key: 'color', type: 'color', label: 'Colour', theme: 'accent' },
      { key: 'font', type: 'font', label: 'Font', theme: 'headingFont' },
      { key: 'size', type: 'range', label: 'Font size', min: 0, max: 72, unit: 'px', zero: 'Auto' },
      { key: 'spacing', type: 'range', label: 'Letter spacing', min: 0, max: 12, step: 0.5, unit: 'px' },
      { key: 'caps', type: 'toggle', label: 'All capitals' },
      { key: 'before', type: 'text', label: 'Before the text', placeholder: '✦', presets: ['✦', '⋆', '❀', '☾', '✧', '◆', '♡', '⚔', '🩸', '🥀'] },
      { key: 'after', type: 'text', label: 'After the text', placeholder: '✦', presets: ['✦', '⋆', '❀', '☽', '✧', '◆', '♡', '⚔', '🩸', '🥀'] }
    ],
    defaults: { text: 'Section title', level: 'h2', align: 'center', effect: 'none', color: '', font: '', size: 0, spacing: 0, caps: false, before: '', after: '' },
    render: function (p, c) {
      var t = c.t, col = p.color || t.accent;
      var size = p.size || { h1: 30, h2: 23, h3: 18 }[p.level] || 23;
      var outer = c.m() + 'text-align:' + p.align + ';font-size:' + size + 'px;line-height:1.25;font-weight:700;' +
        ff(p.font, t.headingFont) + (p.caps ? 'text-transform:uppercase;' : '') +
        (p.spacing ? 'letter-spacing:' + p.spacing + 'px;' : '') + 'color:' + col + ';';
      var inner = '';
      if (p.effect === 'gradient') inner = 'background:linear-gradient(90deg,' + col + ',' + t.accent2 + ');-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent;';
      else if (p.effect === 'glow') inner = 'text-shadow:0 0 6px ' + alpha(col, 0.85) + ',0 0 18px ' + alpha(col, 0.55) + ';';
      else if (p.effect === 'outline') inner = 'color:transparent;-webkit-text-fill-color:transparent;-webkit-text-stroke:1.2px ' + col + ';';
      else if (p.effect === 'shadow') inner = 'text-shadow:3px 3px 0 ' + t.accent2 + ';';
      var tag = /^h[1-3]$/.test(p.level) ? p.level : 'h2';
      return '<' + tag + S(outer) + '>' +
        (p.before ? esc(p.before) + ' ' : '') +
        '<span' + c.ed('text') + (inner ? S(inner) : '') + '>' + esc(p.text) + '</span>' +
        (p.after ? ' ' + esc(p.after) : '') + '</' + tag + '>';
    }
  });

  reg({
    type: 'text', name: 'Text', group: 'Text', icon: '¶',
    blurb: 'Paragraphs with bold, italics, colour and links.',
    fields: [
      { key: 'html', type: 'rich', label: 'Text' },
      { key: 'align', type: 'align', label: 'Align', justify: true },
      { key: 'size', type: 'range', label: 'Font size', min: 0, max: 26, unit: 'px', zero: 'Auto' },
      { key: 'color', type: 'color', label: 'Colour', theme: 'text' },
      { key: 'font', type: 'font', label: 'Font', theme: 'font' }
    ],
    defaults: { html: '<p>Write something here. Double-click text in the preview to type straight into it.</p>', align: 'left', size: 0, color: '', font: '' },
    render: function (p, c) {
      return '<div' + c.ed('html', true) + S(c.m() + 'text-align:' + p.align + ';line-height:1.6;' +
        (p.size ? 'font-size:' + p.size + 'px;' : '') + (p.color ? 'color:' + p.color + ';' : '') + ff(p.font)) + '>' + p.html + '</div>';
    }
  });

  reg({
    type: 'quote', name: 'Quote', group: 'Text', icon: '❝',
    blurb: 'A line of dialogue or an epigraph.',
    fields: [
      { key: 'text', type: 'textarea', label: 'Quote' },
      { key: 'author', type: 'text', label: 'Said by' },
      { key: 'style', type: 'select', label: 'Style', options: [['bar', 'Bar on the left'], ['center', 'Centred, big quote marks'], ['card', 'Card']] },
      { key: 'color', type: 'color', label: 'Accent', theme: 'accent' }
    ],
    defaults: { text: 'You came back. They always come back.', author: '{{char}}', style: 'bar', color: '' },
    render: function (p, c) {
      var t = c.t, col = p.color || t.accent;
      var who = p.author ? '<div' + c.ed('author') + S('margin-top:6px;font-style:normal;font-size:.85em;color:' + t.muted) + '>— ' + esc(p.author) + '</div>' : '';
      var q = '<span' + c.ed('text') + '>' + nl(p.text) + '</span>';
      if (p.style === 'center') {
        return '<div' + S(c.m() + 'text-align:center;padding:4px 12px;' + ff('', t.headingFont)) + '>' +
          '<div' + S('font-size:42px;line-height:.6;color:' + col + ';margin-bottom:6px') + '>“</div>' +
          '<div' + S('font-size:1.12em;font-style:italic;line-height:1.5') + '>' + q + '</div>' + who + '</div>';
      }
      if (p.style === 'card') {
        return '<div' + S(c.m() + 'background:' + t.surface + ';border:1px solid ' + t.border + ';border-radius:12px;padding:14px 16px;font-style:italic;box-shadow:inset 3px 0 0 ' + col) + '>' + q + who + '</div>';
      }
      return '<blockquote' + S(c.m() + 'margin-left:0;margin-right:0;border-left:3px solid ' + col + ';padding:4px 0 4px 14px;font-style:italic') + '>' + q + who + '</blockquote>';
    }
  });

  reg({
    type: 'list', name: 'List', group: 'Text', icon: '☰',
    blurb: 'Numbered or bulleted rows — scenarios, rules, features.',
    fields: [
      { key: 'items', type: 'list', label: 'Rows', itemName: 'row', fields: [
        { key: 'title', type: 'text', label: 'Bold part' },
        { key: 'text', type: 'textarea', label: 'Text' }
      ] },
      { key: 'style', type: 'select', label: 'Marker', options: [['numbered', '1 •  numbers'], ['bullets', '•  bullets'], ['glyph', 'A symbol']] },
      { key: 'glyph', type: 'text', label: 'Symbol', presets: ['✦', '▸', '⋆', '♡', '✧', '➤', '❀', '◆'], show: function (p) { return p.style === 'glyph'; } },
      { key: 'color', type: 'color', label: 'Marker colour', theme: 'accent' }
    ],
    defaults: { style: 'numbered', glyph: '✦', color: '', items: [
      { title: '', text: 'The first scenario, in one line.' },
      { title: '', text: 'The second scenario.' },
      { title: '', text: 'Make your own.' }
    ] },
    render: function (p, c) {
      var col = p.color || c.t.accent;
      var rows = (p.items || []).map(function (it, i) {
        var mark = p.style === 'numbered' ? (i + 1) + ' •' : p.style === 'glyph' ? esc(p.glyph || '✦') : '•';
        return '<div' + S('display:flex;gap:10px;align-items:baseline;margin-bottom:7px') + '>' +
          '<span' + S('flex:0 0 auto;color:' + col + ';font-weight:800;white-space:nowrap') + '>' + mark + '</span>' +
          '<div' + S('min-width:0') + '>' +
          (it.title ? '<strong' + c.ed('items.' + i + '.title') + '>' + esc(it.title) + '</strong> ' : '') +
          '<span' + c.ed('items.' + i + '.text') + '>' + nl(it.text) + '</span></div></div>';
      }).join('');
      return '<div' + S(c.m()) + '>' + rows + '</div>';
    }
  });

  reg({
    type: 'tags', name: 'Tags', group: 'Text', icon: '#',
    blurb: 'Little labels: tropes, genres, content tags.',
    fields: [
      { key: 'text', type: 'text', label: 'Tags (comma separated)' },
      { key: 'style', type: 'select', label: 'Style', options: [['soft', 'Soft'], ['solid', 'Solid'], ['outline', 'Outline'], ['hash', '#hashtags']] },
      ALIGN,
      { key: 'color', type: 'color', label: 'Colour', theme: 'accent' }
    ],
    defaults: { text: 'slow burn, angst, enemies to lovers, fantasy', style: 'soft', align: 'center', color: '' },
    render: function (p, c) {
      var col = p.color || c.t.accent;
      var chip = {
        soft: 'background:' + alpha(col, 0.16) + ';color:' + col + ';border:1px solid ' + alpha(col, 0.35),
        solid: 'background:' + col + ';color:' + ink(col),
        outline: 'border:1px solid ' + col + ';color:' + col,
        hash: 'color:' + col
      }[p.style] || '';
      var tags = String(p.text || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      return '<div' + S(c.m() + 'display:flex;flex-wrap:wrap;gap:6px;justify-content:' + ({ left: 'flex-start', right: 'flex-end' }[p.align] || 'center')) + '>' +
        tags.map(function (s) {
          return '<span' + S('display:inline-block;padding:' + (p.style === 'hash' ? '0 2px' : '3px 10px') + ';border-radius:999px;font-size:.82em;font-weight:600;' + chip) + '>' + (p.style === 'hash' ? '#' : '') + esc(s) + '</span>';
        }).join('') + '</div>';
    }
  });

  reg({
    type: 'ticker', name: 'Scrolling text', group: 'Text', icon: '⇆',
    blurb: 'A line of text that slides across, like a news ticker.',
    fields: [
      { key: 'text', type: 'text', label: 'Text' },
      { key: 'speed', type: 'range', label: 'Speed', min: 1, max: 20 },
      { key: 'direction', type: 'select', label: 'Direction', options: [['left', 'Right to left'], ['right', 'Left to right']] },
      { key: 'color', type: 'color', label: 'Text colour', theme: 'accent' },
      { key: 'bg', type: 'color', label: 'Background', theme: 'surface' }
    ],
    defaults: { text: '✦ new scenario added ✦ requests open ✦ thank you for 10k chats ✦', speed: 5, direction: 'left', color: '', bg: '' },
    render: function (p, c) {
      return '<marquee scrollamount="' + (p.speed | 0 || 5) + '" direction="' + (p.direction === 'right' ? 'right' : 'left') + '"' +
        S(c.m() + 'display:block;padding:6px 0;border-radius:8px;font-weight:600;color:' + (p.color || c.t.accent) + ';background:' + (p.bg || c.t.surface)) + '>' + esc(p.text) + '</marquee>';
    }
  });

  // --- media ----------------------------------------------------------------

  reg({
    type: 'image', name: 'Image', group: 'Media', icon: '▣',
    blurb: 'One picture: a banner, an avatar, a reference.',
    fields: [
      { key: 'src', type: 'image', label: 'Image link' },
      { key: 'alt', type: 'text', label: 'Description', help: 'Shown if the image can\'t load.' },
      { key: 'width', type: 'range', label: 'Width', min: 10, max: 100, unit: '%' },
      ALIGN,
      { key: 'ratio', type: 'select', label: 'Shape', options: RATIOS },
      { key: 'shape', type: 'select', label: 'Corners', options: [['rounded', 'Rounded'], ['square', 'Square'], ['circle', 'Circle'], ['arch', 'Arch']] },
      { key: 'radius', type: 'range', label: 'Roundness', min: 0, max: 40, unit: 'px', show: function (p) { return p.shape === 'rounded'; } },
      { key: 'frame', type: 'select', label: 'Frame', options: [['none', 'None'], ['border', 'Border'], ['shadow', 'Shadow'], ['glow', 'Glow'], ['polaroid', 'Polaroid']] },
      { key: 'caption', type: 'text', label: 'Caption' },
      { key: 'link', type: 'url', label: 'Opens a link when tapped' }
    ],
    defaults: { src: '', alt: '', width: 100, align: 'center', ratio: 'auto', shape: 'rounded', radius: 12, frame: 'none', caption: '', link: '' },
    render: function (p, c) {
      var t = c.t;
      var ratio = p.shape === 'circle' && p.ratio === 'auto' ? '1 / 1' : p.ratio;
      var fr = { border: 'border:2px solid ' + t.accent + ';', shadow: 'box-shadow:0 8px 24px rgba(0,0,0,.45);',
        glow: 'box-shadow:0 0 18px ' + alpha(t.accent, 0.6) + ';', polaroid: 'background:#fff;padding:8px 8px 28px;box-sizing:border-box;box-shadow:0 6px 18px rgba(0,0,0,.35);' }[p.frame] || '';
      var st = 'display:block;width:100%;height:auto;' + (ratio !== 'auto' ? 'aspect-ratio:' + ratio + ';object-fit:cover;' : '') +
        'border-radius:' + (p.frame === 'polaroid' ? '3px' : shapeRadius(p.shape, p.radius)) + ';' + fr;
      var img = picture(p.src, st, p.alt, c);
      if (p.link) img = '<a' + href(p.link) + ' target="_blank" rel="noopener"' + S('display:block') + '>' + img + '</a>';
      var margin = p.align === 'left' ? 'margin:0 auto ' + c.gap() + 'px 0;' : p.align === 'right' ? 'margin:0 0 ' + c.gap() + 'px auto;' : 'margin:0 auto ' + c.gap() + 'px;';
      return '<div' + S(margin + 'width:' + p.width + '%;max-width:100%') + '>' + img +
        (p.caption ? '<div' + c.ed('caption') + S('margin-top:6px;font-size:.85em;font-style:italic;text-align:center;color:' + t.muted) + '>' + esc(p.caption) + '</div>' : '') + '</div>';
    }
  });

  reg({
    type: 'hero', name: 'Banner with title', group: 'Media', icon: '▤',
    blurb: 'A picture with a title written over it.',
    fields: [
      { key: 'src', type: 'image', label: 'Background image' },
      { key: 'title', type: 'text', label: 'Title' },
      { key: 'subtitle', type: 'text', label: 'Subtitle' },
      { key: 'height', type: 'range', label: 'Height', min: 100, max: 460, unit: 'px' },
      { key: 'valign', type: 'select', label: 'Text sits', options: [['flex-end', 'At the bottom'], ['center', 'In the middle'], ['flex-start', 'At the top']] },
      ALIGN,
      { key: 'shade', type: 'range', label: 'Darken the picture', min: 0, max: 90, unit: '%' },
      { key: 'font', type: 'font', label: 'Title font', theme: 'headingFont' },
      { key: 'radius', type: 'range', label: 'Roundness', min: 0, max: 40, unit: 'px' }
    ],
    defaults: { src: '', title: 'Your bot\'s name', subtitle: 'a one-line tagline', height: 220, valign: 'flex-end', align: 'left', shade: 55, font: '', radius: 14 },
    render: function (p, c) {
      var t = c.t, sh = (p.shade || 0) / 100;
      var bg = 'linear-gradient(to top, rgba(0,0,0,' + sh + '), rgba(0,0,0,' + (sh * 0.25).toFixed(2) + '))' +
        (p.src ? ', ' + cssUrl(p.src) + ' center / cover no-repeat' : '') +
        ';background-color:' + (p.src ? t.surface : 'transparent') + ';' +
        (p.src ? '' : 'background-image:linear-gradient(135deg,' + t.accent2 + ',' + t.surface + ');');
      return '<div' + S(c.m() + 'min-height:' + p.height + 'px;display:flex;flex-direction:column;justify-content:' + p.valign +
        ';padding:18px 20px;box-sizing:border-box;border-radius:' + p.radius + 'px;text-align:' + p.align + ';color:#fff;background:' + bg) + '>' +
        '<div' + c.ed('title') + S('font-size:28px;font-weight:800;line-height:1.15;text-shadow:0 2px 12px rgba(0,0,0,.6);' + ff(p.font, t.headingFont)) + '>' + esc(p.title) + '</div>' +
        (p.subtitle ? '<div' + c.ed('subtitle') + S('margin-top:4px;opacity:.9;font-style:italic;text-shadow:0 1px 8px rgba(0,0,0,.6)') + '>' + esc(p.subtitle) + '</div>' : '') + '</div>';
    }
  });

  var IMAGES_FIELD = { key: 'images', type: 'list', label: 'Images', itemName: 'image', fields: [
    { key: 'src', type: 'image', label: 'Image link' },
    { key: 'caption', type: 'text', label: 'Caption' }
  ] };

  reg({
    type: 'gallery', name: 'Gallery', group: 'Media', icon: '▦',
    blurb: 'Pictures in a grid.',
    fields: [
      IMAGES_FIELD,
      { key: 'columns', type: 'range', label: 'Columns', min: 1, max: 4 },
      { key: 'ratio', type: 'select', label: 'Shape', options: RATIOS.slice(1) },
      { key: 'gap', type: 'range', label: 'Gap', min: 0, max: 24, unit: 'px' },
      { key: 'radius', type: 'range', label: 'Roundness', min: 0, max: 30, unit: 'px' }
    ],
    defaults: { columns: 3, ratio: '1 / 1', gap: 8, radius: 10, images: [{ src: '', caption: '' }, { src: '', caption: '' }, { src: '', caption: '' }] },
    render: function (p, c) {
      var t = c.t;
      return '<div' + S(c.m() + 'display:grid;grid-template-columns:repeat(' + p.columns + ',minmax(0,1fr));gap:' + p.gap + 'px') + '>' +
        (p.images || []).map(function (im, i) {
          return '<div>' + picture(im.src, 'display:block;width:100%;aspect-ratio:' + p.ratio + ';object-fit:cover;border-radius:' + p.radius + 'px', im.caption || 'Image ' + (i + 1), c) +
            (im.caption && im.src ? '<div' + c.ed('images.' + i + '.caption') + S('margin-top:4px;font-size:.8em;text-align:center;color:' + t.muted) + '>' + esc(im.caption) + '</div>' : '') + '</div>';
        }).join('') + '</div>';
    }
  });

  reg({
    type: 'carousel', name: 'Swipe carousel', group: 'Media', icon: '⇄',
    blurb: 'Pictures you swipe through sideways.',
    fields: [
      IMAGES_FIELD,
      { key: 'height', type: 'range', label: 'Height', min: 120, max: 520, unit: 'px' },
      { key: 'slide', type: 'range', label: 'Picture width', min: 50, max: 100, unit: '%' },
      { key: 'radius', type: 'range', label: 'Roundness', min: 0, max: 30, unit: 'px' },
      { key: 'hint', type: 'text', label: 'Hint under it', placeholder: 'swipe ⟶' }
    ],
    defaults: { height: 300, slide: 82, radius: 12, hint: 'swipe ⟶', images: [{ src: '', caption: '' }, { src: '', caption: '' }, { src: '', caption: '' }] },
    render: function (p, c) {
      var t = c.t;
      return '<div' + S(c.m()) + '><div' + S('display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;padding-bottom:8px') + '>' +
        (p.images || []).map(function (im, i) {
          return '<div' + S('flex:0 0 ' + p.slide + '%;scroll-snap-align:center') + '>' +
            picture(im.src, 'display:block;width:100%;height:' + p.height + 'px;object-fit:cover;border-radius:' + p.radius + 'px', im.caption || 'Slide ' + (i + 1), c) +
            (im.caption && im.src ? '<div' + c.ed('images.' + i + '.caption') + S('margin-top:4px;font-size:.82em;text-align:center;color:' + t.muted) + '>' + esc(im.caption) + '</div>' : '') + '</div>';
        }).join('') + '</div>' +
        (p.hint ? '<div' + c.ed('hint') + S('text-align:center;font-size:.78em;color:' + t.muted) + '>' + esc(p.hint) + '</div>' : '') + '</div>';
    }
  });

  reg({
    type: 'video', name: 'Video / GIF', group: 'Media', icon: '▶',
    blurb: 'An .mp4 as a player, or looping silently like a GIF.',
    fields: [
      { key: 'src', type: 'url', label: '.mp4 link', help: 'A direct link to the file (ends in .mp4). YouTube links don\'t play on Janitor; use a Link card for those.' },
      { key: 'mode', type: 'select', label: 'Plays as', options: [['loop', 'Looping GIF (silent, starts by itself)'], ['player', 'Video player with sound']] },
      { key: 'poster', type: 'image', label: 'Cover picture (player only)', show: function (p) { return p.mode === 'player'; } },
      { key: 'width', type: 'range', label: 'Width', min: 20, max: 100, unit: '%' },
      { key: 'radius', type: 'range', label: 'Roundness', min: 0, max: 30, unit: 'px' }
    ],
    defaults: { src: '', mode: 'loop', poster: '', width: 100, radius: 12 },
    render: function (p, c) {
      var st = 'display:block;width:100%;border-radius:' + p.radius + 'px';
      var inner = !p.src ? picture('', st + ';aspect-ratio:16 / 9', 'Add an .mp4 link', c)
        : p.mode === 'player'
          ? '<video controls playsinline preload="metadata" src="' + attr(p.src) + '"' + (p.poster ? ' poster="' + attr(p.poster) + '"' : '') + S(st) + '></video>'
          : '<video autoplay muted loop playsinline src="' + attr(p.src) + '"' + S(st) + '></video>';
      return '<div' + S('margin:0 auto ' + c.gap() + 'px;width:' + p.width + '%;max-width:100%') + '>' + inner + '</div>';
    }
  });

  reg({
    type: 'audio', name: 'Music player', group: 'Media', icon: '♪',
    blurb: 'A theme song or voice line (.mp3).',
    fields: [
      { key: 'src', type: 'url', label: '.mp3 link', help: 'A direct link to the file. Spotify and YouTube links won\'t play here.' },
      { key: 'title', type: 'text', label: 'Title' },
      { key: 'subtitle', type: 'text', label: 'Artist / note' },
      { key: 'icon', type: 'text', label: 'Icon', presets: ['♪', '♫', '🎧', '🎵', '💿', '📻'] }
    ],
    defaults: { src: '', title: 'Theme song', subtitle: 'press play while you read', icon: '♪' },
    render: function (p, c) {
      var t = c.t;
      return '<div' + S(c.m() + 'background:' + t.surface + ';border:1px solid ' + t.border + ';border-radius:14px;padding:12px 14px') + '>' +
        '<div' + S('display:flex;gap:12px;align-items:center') + '>' +
        '<div' + S('flex:0 0 40px;height:40px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:20px;color:' + ink(t.accent) + ';background:linear-gradient(135deg,' + t.accent + ',' + t.accent2 + ')') + '>' + esc(p.icon || '♪') + '</div>' +
        '<div' + S('min-width:0') + '><div' + c.ed('title') + S('font-weight:700') + '>' + esc(p.title) + '</div>' +
        (p.subtitle ? '<div' + c.ed('subtitle') + S('font-size:.82em;color:' + t.muted) + '>' + esc(p.subtitle) + '</div>' : '') + '</div></div>' +
        (p.src ? '<audio controls preload="metadata" src="' + attr(p.src) + '"' + S('display:block;width:100%;margin-top:10px') + '></audio>'
          : '<div' + S('margin-top:10px;font-size:.82em;color:' + t.muted) + '>Add an .mp3 link in the panel on the right.</div>') + '</div>';
    }
  });

  reg({
    type: 'linkcard', name: 'Link card', group: 'Media', icon: '⧉',
    blurb: 'A YouTube video, playlist or page, shown as a card with a thumbnail.',
    fields: [
      { key: 'url', type: 'url', label: 'Link', help: 'Paste a YouTube link and the thumbnail fills itself in.' },
      { key: 'title', type: 'text', label: 'Title' },
      { key: 'subtitle', type: 'text', label: 'Subtitle' },
      { key: 'badge', type: 'text', label: 'Label', placeholder: '▶ YouTube' },
      { key: 'thumb', type: 'image', label: 'Thumbnail (optional for YouTube)' },
      { key: 'layout', type: 'select', label: 'Layout', options: [['row', 'Thumbnail beside'], ['stack', 'Thumbnail on top']] }
    ],
    defaults: { url: '', title: 'Theme song', subtitle: 'the playlist I wrote this to', badge: '', thumb: '', layout: 'row' },
    render: function (p, c) {
      var t = c.t, yt = U.youtubeId(p.url);
      var thumb = p.thumb || (yt ? 'https://i.ytimg.com/vi/' + yt + '/hqdefault.jpg' : '');
      var badge = p.badge || (yt ? '▶ YouTube' : 'Link');
      var stack = p.layout === 'stack';
      return '<a' + href(p.url) + ' target="_blank" rel="noopener"' + S(c.m() + 'display:flex;' + (stack ? 'flex-direction:column;' : 'align-items:center;') +
        'gap:12px;text-decoration:none;color:' + t.text + ';background:' + t.surface + ';border:1px solid ' + t.border + ';border-radius:12px;padding:10px;overflow:hidden') + '>' +
        '<div' + S((stack ? 'width:100%;' : 'flex:0 0 136px;') + 'display:grid;place-items:center') + '>' +
        picture(thumb, 'grid-area:1 / 1;display:block;width:100%;aspect-ratio:16 / 9;object-fit:cover;border-radius:8px', 'Thumbnail', c) +
        (yt ? '<span' + S('grid-area:1 / 1;width:36px;height:36px;border-radius:50%;background:rgba(0,0,0,.65);color:#fff;display:flex;align-items:center;justify-content:center;font-size:14px') + '>▶</span>' : '') +
        '</div><div' + S('min-width:0;flex:1') + '>' +
        '<div' + S('font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:' + t.accent) + '>' + esc(badge) + '</div>' +
        '<div' + c.ed('title') + S('font-weight:700;line-height:1.3') + '>' + esc(p.title) + '</div>' +
        (p.subtitle ? '<div' + c.ed('subtitle') + S('font-size:.85em;color:' + t.muted) + '>' + esc(p.subtitle) + '</div>' : '') + '</div></a>';
    }
  });

  // --- layout ---------------------------------------------------------------

  // The sparkle divider: an SVG drawn as a CSS background, the one way an SVG
  // survives Janitor, animated with SMIL because @keyframes don't.
  var SYMBOLS = {
    star: 'M60 2 L63.2 10.8 L72 14 L63.2 17.2 L60 26 L56.8 17.2 L48 14 L56.8 10.8 Z',
    heart: 'M60 24 C47 15.5 47.5 5 54.5 5 C57.5 5 60 8 60 8 C60 8 62.5 5 65.5 5 C72.5 5 73 15.5 60 24 Z',
    moon: 'M64 3.5 A10.5 10.5 0 1 0 64 24.5 A8.4 8.4 0 1 1 64 3.5 Z',
    diamond: 'M60 3 L69 14 L60 25 L51 14 Z'
  };
  function sparkleSvg(sym, col, col2) {
    var small = 'l1.5 3.3 3.3 1.5 -3.3 1.5 -1.5 3.3 -1.5 -3.3 -3.3 -1.5 3.3 -1.5z';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 28">' +
      '<path d="' + (SYMBOLS[sym] || SYMBOLS.star) + '" fill="' + col + '"><animate attributeName="opacity" values="1;.4;1" dur="2.4s" repeatCount="indefinite"/></path>' +
      '<path d="M34 9.2' + small + '" fill="' + col2 + '"><animate attributeName="opacity" values=".15;1;.15" dur="2.4s" begin=".8s" repeatCount="indefinite"/></path>' +
      '<path d="M86 9.2' + small + '" fill="' + col2 + '"><animate attributeName="opacity" values=".15;1;.15" dur="2.4s" begin="1.6s" repeatCount="indefinite"/></path></svg>';
    return 'data:image/svg+xml;utf8,' + svg.replace(/"/g, "'").replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E');
  }

  reg({
    type: 'divider', name: 'Divider', group: 'Layout', icon: '—',
    blurb: 'A line or a row of symbols between sections.',
    fields: [
      { key: 'style', type: 'select', label: 'Style', options: [['glyphs', 'Symbols'], ['sparkle', 'Animated sparkle'], ['gradient', 'Fading line'], ['line', 'Thin line'], ['double', 'Double line'], ['dotted', 'Dots']] },
      { key: 'glyphs', type: 'text', label: 'Symbols', show: function (p) { return p.style === 'glyphs'; },
        presets: ['━━━━━ ✦ ━━━━━', '✦ ─────── ⋅ ☾ ⋅ ─────── ✦', '⋆ ⋅ ⋯ ⚜ ⋯ ⋅ ⋆', '▰▰▰ ◆ ▰▰▰', '⸻⸻ ✟ ⸻⸻', '✦･ﾟ: ✧･ﾟ: ✦', '♡ ━━━ ♡ ━━━ ♡', '⚓ ──── ☠ ──── ⚓', '˚ ༘ ೀ ⋆｡˚ ❀ ˚｡⋆ ೀ ༘ ˚'] },
      { key: 'symbol', type: 'select', label: 'Symbol', options: [['star', 'Star'], ['heart', 'Heart'], ['moon', 'Moon'], ['diamond', 'Diamond']], show: function (p) { return p.style === 'sparkle'; } },
      { key: 'color', type: 'color', label: 'Colour', theme: 'accent' },
      { key: 'width', type: 'range', label: 'Width', min: 20, max: 100, unit: '%', show: function (p) { return p.style !== 'glyphs'; } },
      { key: 'size', type: 'range', label: 'Size', min: 10, max: 30, unit: 'px', show: function (p) { return p.style === 'glyphs'; } }
    ],
    defaults: { style: 'glyphs', glyphs: '━━━━━ ✦ ━━━━━', symbol: 'star', color: '', width: 80, size: 15 },
    render: function (p, c) {
      var col = p.color || c.t.accent, g = c.gap();
      var box = 'margin:' + Math.round(g * 0.4) + 'px auto ' + g + 'px;width:' + p.width + '%;';
      if (p.style === 'glyphs') {
        return '<div' + c.ed('glyphs') + S('margin:0 0 ' + g + 'px;text-align:center;line-height:1.4;font-size:' + p.size + 'px;color:' + col) + '>' + esc(p.glyphs) + '</div>';
      }
      if (p.style === 'sparkle') {
        return '<div' + S(box + 'height:28px;background:' + cssUrl(sparkleSvg(p.symbol, col, c.t.accent2)) + ' center / 120px 28px no-repeat, ' +
          'linear-gradient(90deg, transparent, ' + col + ' 12%, ' + alpha(col, 0.8) + ' 34%, transparent 40%, transparent 60%, ' + alpha(col, 0.8) + ' 66%, ' + col + ' 88%, transparent) center / 100% 1px no-repeat') + '></div>';
      }
      var line = {
        gradient: 'height:2px;background:linear-gradient(90deg, transparent, ' + col + ', transparent)',
        line: 'height:0;border-top:1px solid ' + col,
        double: 'height:3px;border-top:1px solid ' + col + ';border-bottom:1px solid ' + col,
        dotted: 'height:0;border-top:4px dotted ' + col
      }[p.style];
      return '<div' + S(box + line) + '></div>';
    }
  });

  reg({
    type: 'spacer', name: 'Space', group: 'Layout', icon: '↕',
    blurb: 'Empty room between blocks.',
    fields: [{ key: 'height', type: 'range', label: 'Height', min: 4, max: 160, unit: 'px' }],
    defaults: { height: 24 },
    render: function (p) { return '<div' + S('height:' + p.height + 'px') + '></div>'; }
  });

  var BOX_KINDS = {
    note: null, hook: null, plain: null,
    info: '#38bdf8', warning: '#fbbf24', danger: '#ef4444', success: '#4ade80'
  };

  reg({
    type: 'box', name: 'Box', group: 'Layout', icon: '▢',
    blurb: 'Text in a coloured box: a hook, a warning, a note.',
    fields: [
      { key: 'kind', type: 'select', label: 'Kind', options: [['hook', 'Hook (glowing)'], ['note', 'Note'], ['plain', 'Plain card'], ['info', 'Info (blue)'], ['warning', 'Warning (yellow)'], ['danger', 'Content warning (red)'], ['success', 'Good news (green)']] },
      { key: 'icon', type: 'text', label: 'Icon', presets: ['', '✦', '📢', '⚠️', '🔞', '💌', '📌', '🩸', '🌙', '📖'] },
      { key: 'title', type: 'text', label: 'Title' },
      { key: 'html', type: 'rich', label: 'Text' },
      { key: 'align', type: 'align', label: 'Align', justify: true },
      { key: 'color', type: 'color', label: 'Colour', theme: 'accent' },
      { key: 'radius', type: 'range', label: 'Roundness', min: 0, max: 30, unit: 'px' }
    ],
    defaults: { kind: 'note', icon: '', title: '', html: '<p>Something worth reading first.</p>', align: 'left', color: '', radius: 12 },
    render: function (p, c) {
      var t = c.t, col = p.color || BOX_KINDS[p.kind] || t.accent, look;
      if (p.kind === 'hook') look = 'background:linear-gradient(135deg,' + alpha(col, 0.20) + ',' + alpha(t.accent2, 0.16) + ');border:1px solid ' + alpha(col, 0.6) + ';box-shadow:0 0 22px ' + alpha(col, 0.28) + ';font-style:italic;';
      else if (p.kind === 'plain') look = 'background:' + t.surface + ';border:1px solid ' + t.border + ';';
      else look = 'background:' + alpha(col, 0.11) + ';border:1px solid ' + alpha(col, 0.38) + ';border-left:4px solid ' + col + ';';
      var head = (p.icon || p.title) ? '<div' + S('font-weight:800;margin-bottom:6px;font-style:normal;color:' + col) + '>' +
        (p.icon ? esc(p.icon) + ' ' : '') + '<span' + c.ed('title') + '>' + esc(p.title) + '</span></div>' : '';
      return '<div' + S(c.m() + look + 'border-radius:' + p.radius + 'px;padding:14px 16px;text-align:' + p.align) + '>' + head +
        '<div' + c.ed('html', true) + S('line-height:1.6') + '>' + p.html + '</div></div>';
    }
  });

  reg({
    type: 'scroll', name: 'Scroll box', group: 'Layout', icon: '⇵',
    blurb: 'Long text in a box of fixed height that scrolls.',
    fields: [
      { key: 'title', type: 'text', label: 'Title above it' },
      { key: 'html', type: 'rich', label: 'Text' },
      { key: 'height', type: 'range', label: 'Height', min: 80, max: 700, unit: 'px' },
      { key: 'bg', type: 'color', label: 'Background', theme: 'surface' },
      { key: 'border', type: 'toggle', label: 'Border' }
    ],
    defaults: { title: '', height: 220, bg: '', border: true, html: '<p>Lore, backstory, a changelog — anything long. Readers scroll inside the box, so the rest of the page stays short.</p>' },
    render: function (p, c) {
      var t = c.t;
      return '<div' + S(c.m()) + '>' +
        (p.title ? '<div' + c.ed('title') + S('font-weight:800;margin-bottom:6px;color:' + t.accent + ';' + ff('', t.headingFont)) + '>' + esc(p.title) + '</div>' : '') +
        '<div' + c.ed('html', true) + S('max-height:' + p.height + 'px;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px 14px;line-height:1.6;border-radius:12px;background:' + (p.bg || t.surface) + ';' +
          (p.border ? 'border:1px solid ' + t.border + ';' : '')) + '>' + p.html + '</div></div>';
    }
  });

  reg({
    type: 'accordion', name: 'Collapsible sections', group: 'Layout', icon: '▾',
    blurb: 'Titles that open when tapped: lore, characters, FAQs.',
    fields: [
      { key: 'items', type: 'list', label: 'Sections', itemName: 'section', fields: [
        { key: 'title', type: 'text', label: 'Title' },
        { key: 'html', type: 'rich', label: 'Inside' }
      ] },
      { key: 'single', type: 'toggle', label: 'Only one open at a time' },
      { key: 'style', type: 'select', label: 'Style', options: [['cards', 'Cards'], ['lines', 'Lines'], ['minimal', 'Minimal']] },
      { key: 'marker', type: 'text', label: 'Marker', presets: ['▸', '✦', '+', '❯', '♡', '☾'] },
      { key: 'color', type: 'color', label: 'Colour', theme: 'accent' }
    ],
    defaults: { single: true, style: 'cards', marker: '▸', color: '', items: [
      { title: 'Lore', html: '<p>The world, in a few paragraphs.</p>' },
      { title: 'Characters', html: '<p>Who\'s who.</p>' },
      { title: 'FAQ', html: '<p>Questions people keep asking.</p>' }
    ] },
    render: function (p, c) {
      var t = c.t, col = p.color || t.accent;
      var box = { cards: 'background:' + t.surface + ';border:1px solid ' + t.border + ';border-radius:10px;margin-bottom:8px;overflow:hidden;',
        lines: 'border-bottom:1px solid ' + t.border + ';', minimal: 'margin-bottom:4px;' }[p.style] || '';
      var name = p.single ? ' name="acc-' + c.id + '"' : '';
      return '<div' + S(c.m()) + '>' + (p.items || []).map(function (it, i) {
        return '<details' + name + S(box) + '><summary' + S('list-style:none;cursor:pointer;padding:' + (p.style === 'minimal' ? '6px 2px' : '10px 14px') + ';font-weight:700') + '>' +
          '<span' + S('color:' + col + ';margin-right:6px') + '>' + esc(p.marker || '▸') + '</span><span' + c.ed('items.' + i + '.title') + '>' + esc(it.title) + '</span></summary>' +
          '<div' + c.ed('items.' + i + '.html', true) + S('padding:' + (p.style === 'minimal' ? '2px 2px 10px 20px' : '2px 14px 12px') + ';line-height:1.6') + '>' + it.html + '</div></details>';
      }).join('') + '</div>';
    }
  });

  reg({
    type: 'columns', name: 'Two columns', group: 'Layout', icon: '◫',
    blurb: 'Two pieces of text side by side (they stack on phones).',
    fields: [
      { key: 'left', type: 'rich', label: 'Left' },
      { key: 'right', type: 'rich', label: 'Right' },
      { key: 'ratio', type: 'select', label: 'Widths', options: [['1:1', 'Half and half'], ['2:3', 'Narrow left'], ['3:2', 'Narrow right'], ['1:2', 'Third and two thirds']] },
      { key: 'card', type: 'toggle', label: 'Put each in a card' }
    ],
    defaults: { left: '<p><strong>Likes</strong><br>Rain, old books, you (maybe).</p>', right: '<p><strong>Dislikes</strong><br>Liars, mornings, being told no.</p>', ratio: '1:1', card: true },
    render: function (p, c) {
      var t = c.t, r = String(p.ratio || '1:1').split(':');
      var card = p.card ? 'background:' + t.surface + ';border:1px solid ' + t.border + ';border-radius:12px;padding:12px 14px;' : '';
      return '<div' + S(c.m() + 'display:flex;flex-wrap:wrap;gap:12px') + '>' +
        '<div' + c.ed('left', true) + S('flex:' + r[0] + ' 1 200px;min-width:0;line-height:1.6;' + card) + '>' + p.left + '</div>' +
        '<div' + c.ed('right', true) + S('flex:' + r[1] + ' 1 200px;min-width:0;line-height:1.6;' + card) + '>' + p.right + '</div></div>';
    }
  });

  // --- character --------------------------------------------------------------

  var ROWS_FIELD = { key: 'rows', type: 'list', label: 'Facts', itemName: 'fact', fields: [
    { key: 'key', type: 'text', label: 'Label' },
    { key: 'value', type: 'text', label: 'Value' }
  ] };

  function factGrid(rows, c, keyCol) {
    if (!rows || !rows.length) return '';
    return '<div' + S('display:grid;grid-template-columns:max-content 1fr;gap:4px 14px;margin:8px 0') + '>' +
      rows.map(function (r, i) {
        return '<div' + c.ed('rows.' + i + '.key') + S('white-space:nowrap;font-weight:700;color:' + keyCol) + '>' + esc(r.key) + '</div>' +
          '<div' + c.ed('rows.' + i + '.value') + S('min-width:0') + '>' + esc(r.value) + '</div>';
      }).join('') + '</div>';
  }

  reg({
    type: 'profile', name: 'Character card', group: 'Character', icon: '☺',
    blurb: 'Portrait, name, quick facts and a short bio.',
    fields: [
      { key: 'src', type: 'image', label: 'Portrait' },
      { key: 'name', type: 'text', label: 'Name' },
      { key: 'subtitle', type: 'text', label: 'Under the name' },
      ROWS_FIELD,
      { key: 'html', type: 'rich', label: 'About' },
      { key: 'layout', type: 'select', label: 'Layout', options: [['side', 'Portrait beside'], ['top', 'Portrait on top']] },
      { key: 'shape', type: 'select', label: 'Portrait shape', options: [['3 / 4', 'Portrait'], ['1 / 1', 'Square'], ['circle', 'Circle']] },
      { key: 'imgWidth', type: 'range', label: 'Portrait width', min: 80, max: 240, unit: 'px' }
    ],
    defaults: { src: '', name: '{{char}}', subtitle: '24 · the reluctant hero', layout: 'side', shape: '3 / 4', imgWidth: 140,
      rows: [{ key: 'Height', value: '178 cm' }, { key: 'Likes', value: 'tea, quiet' }, { key: 'Hates', value: 'being lied to' }],
      html: '<p>A few lines about who they are and what they want from {{user}}.</p>' },
    render: function (p, c) {
      var t = c.t, top = p.layout === 'top';
      var circle = p.shape === 'circle';
      var img = picture(p.src, 'display:block;width:100%;aspect-ratio:' + (circle ? '1 / 1' : p.shape) + ';object-fit:cover;border-radius:' + (circle ? '50%' : '10px') + ';border:2px solid ' + alpha(t.accent, 0.6), 'Portrait', c);
      return '<div' + S(c.m() + 'display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;' + (top ? 'flex-direction:column;align-items:center;text-align:center;' : '') +
        'background:' + t.surface + ';border:1px solid ' + t.border + ';border-radius:14px;padding:14px') + '>' +
        '<div' + S('flex:0 0 ' + p.imgWidth + 'px;width:' + p.imgWidth + 'px;max-width:100%;margin:0 auto') + '>' + img + '</div>' +
        '<div' + S('flex:1 1 220px;min-width:0;' + (top ? 'width:100%;' : '')) + '>' +
        '<div' + c.ed('name') + S('font-size:22px;font-weight:800;line-height:1.2;color:' + t.accent + ';' + ff('', t.headingFont)) + '>' + esc(p.name) + '</div>' +
        (p.subtitle ? '<div' + c.ed('subtitle') + S('font-size:.88em;color:' + t.muted + ';margin-top:2px') + '>' + esc(p.subtitle) + '</div>' : '') +
        (top ? '<div' + S('display:inline-block;text-align:left') + '>' + factGrid(p.rows, c, t.accent) + '</div>' : factGrid(p.rows, c, t.accent)) +
        '<div' + c.ed('html', true) + S('line-height:1.6;' + (top ? 'text-align:left;' : '')) + '>' + p.html + '</div></div></div>';
    }
  });

  reg({
    type: 'facts', name: 'Info table', group: 'Character', icon: '≡',
    blurb: 'Label / value rows: stats, settings, recommended setup.',
    fields: [
      { key: 'title', type: 'text', label: 'Title' },
      ROWS_FIELD,
      { key: 'style', type: 'select', label: 'Style', options: [['grid', 'Two columns'], ['lines', 'Rows with lines']] },
      { key: 'card', type: 'toggle', label: 'In a card' }
    ],
    defaults: { title: 'Recommended settings', style: 'grid', card: true, rows: [
      { key: 'Temperature', value: '1.1 – 1.2' }, { key: 'Max tokens', value: '800 – 1200' }, { key: 'Tested on', value: 'Gemini, GLM, Kimi' }
    ] },
    render: function (p, c) {
      var t = c.t;
      var card = p.card ? 'background:' + t.surface + ';border:1px solid ' + t.border + ';border-radius:12px;padding:12px 14px;' : '';
      var body = p.style === 'lines'
        ? (p.rows || []).map(function (r, i) {
          return '<div' + S('display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px dashed ' + t.border) + '>' +
            '<span' + c.ed('rows.' + i + '.key') + S('font-weight:700;color:' + t.accent + ';white-space:nowrap') + '>' + esc(r.key) + '</span>' +
            '<span' + c.ed('rows.' + i + '.value') + S('text-align:right;min-width:0') + '>' + esc(r.value) + '</span></div>';
        }).join('')
        : factGrid(p.rows, c, t.accent);
      return '<div' + S(c.m() + card) + '>' + (p.title ? '<div' + c.ed('title') + S('font-weight:800;margin-bottom:4px;' + ff('', t.headingFont)) + '>' + esc(p.title) + '</div>' : '') + body + '</div>';
    }
  });

  reg({
    type: 'bars', name: 'Stat bars', group: 'Character', icon: '▰',
    blurb: 'Bars that fill up: strength, affection, chaos.',
    fields: [
      { key: 'items', type: 'list', label: 'Stats', itemName: 'stat', fields: [
        { key: 'label', type: 'text', label: 'Label' },
        { key: 'value', type: 'range', label: 'Value', min: 0, max: 100, unit: '%' }
      ] },
      { key: 'height', type: 'range', label: 'Bar thickness', min: 4, max: 18, unit: 'px' },
      { key: 'showValue', type: 'toggle', label: 'Show the number' },
      { key: 'color', type: 'color', label: 'Colour', theme: 'accent' }
    ],
    defaults: { height: 8, showValue: true, color: '', items: [{ label: 'Strength', value: 80 }, { label: 'Patience', value: 25 }, { label: 'Affection', value: 55 }] },
    render: function (p, c) {
      var t = c.t, col = p.color || t.accent;
      return '<div' + S(c.m()) + '>' + (p.items || []).map(function (it, i) {
        var v = Math.max(0, Math.min(100, +it.value || 0));
        return '<div' + S('margin-bottom:8px') + '><div' + S('display:flex;justify-content:space-between;font-size:.88em;margin-bottom:3px') + '>' +
          '<span' + c.ed('items.' + i + '.label') + S('font-weight:700') + '>' + esc(it.label) + '</span>' +
          (p.showValue ? '<span' + S('color:' + t.muted) + '>' + v + '%</span>' : '') + '</div>' +
          '<div' + S('height:' + p.height + 'px;background:' + alpha(t.text, 0.12) + ';border-radius:99px;overflow:hidden') + '>' +
          '<div' + S('width:' + v + '%;height:100%;border-radius:99px;background:linear-gradient(90deg,' + col + ',' + t.accent2 + ')') + '></div></div></div>';
      }).join('') + '</div>';
    }
  });

  // --- links ----------------------------------------------------------------

  reg({
    type: 'buttons', name: 'Buttons', group: 'Links', icon: '⬭',
    blurb: 'Discord, Ko-fi, your other bots — big tappable links.',
    fields: [
      { key: 'items', type: 'list', label: 'Buttons', itemName: 'button', fields: [
        { key: 'label', type: 'text', label: 'Label' },
        { key: 'url', type: 'url', label: 'Link' },
        { key: 'icon', type: 'text', label: 'Icon', presets: ['', '💬', '☕', '🔗', '📜', '🎵', '⭐', '🌙', '🩸'] }
      ] },
      { key: 'style', type: 'select', label: 'Style', options: [['solid', 'Solid'], ['pill', 'Pill'], ['soft', 'Soft'], ['outline', 'Outline'], ['glass', 'Glass']] },
      { key: 'color', type: 'color', label: 'Colour', theme: 'accent' },
      ALIGN,
      { key: 'full', type: 'toggle', label: 'Stretch to fill the row' },
      { key: 'size', type: 'select', label: 'Size', options: [['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large']] }
    ],
    defaults: { style: 'solid', color: '', align: 'center', full: false, size: 'md', items: [{ label: 'Join my Discord', url: '[[discord]]', icon: '💬' }] },
    render: function (p, c) {
      var t = c.t, col = p.color || t.accent;
      var pad = { sm: '6px 12px;font-size:.85em', md: '9px 16px;font-size:.95em', lg: '12px 22px;font-size:1.05em' }[p.size] || '9px 16px';
      var look = {
        solid: 'background:' + col + ';color:' + ink(col) + ';border:1px solid ' + col + ';border-radius:10px',
        pill: 'background:' + col + ';color:' + ink(col) + ';border:1px solid ' + col + ';border-radius:999px',
        soft: 'background:' + alpha(col, 0.16) + ';color:' + col + ';border:1px solid ' + alpha(col, 0.4) + ';border-radius:10px',
        outline: 'background:transparent;color:' + col + ';border:2px solid ' + col + ';border-radius:10px',
        glass: 'background:rgba(255,255,255,.08);color:' + t.text + ';border:1px solid rgba(255,255,255,.2);border-radius:12px;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)'
      }[p.style];
      return '<div' + S(c.m() + 'display:flex;flex-wrap:wrap;gap:8px;justify-content:' + ({ left: 'flex-start', right: 'flex-end' }[p.align] || 'center')) + '>' +
        (p.items || []).map(function (b, i) {
          return '<a' + href(b.url) + ' target="_blank" rel="noopener"' + S('display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:' + pad + ';font-weight:700;text-decoration:none;' + look + ';' + (p.full ? 'flex:1 1 140px;' : '')) + '>' +
            (b.icon ? '<span>' + esc(b.icon) + '</span>' : '') + '<span' + c.ed('items.' + i + '.label') + '>' + esc(b.label) + '</span></a>';
        }).join('') + '</div>';
    }
  });

  // --- advanced ---------------------------------------------------------------

  reg({
    type: 'html', name: 'Custom HTML', group: 'Advanced', icon: '</>',
    blurb: 'Paste your own HTML. The preview shows what Janitor keeps, and you can double-click its text to type into it.',
    fields: [{ key: 'code', type: 'code', label: 'HTML' }],
    defaults: { code: '<p style="text-align:center">Your own <strong>HTML</strong> goes here.</p>' },
    render: function (p, c) {
      var code = p.code || '';
      if (c.preview) code = markEditables(code);
      return '<div' + S(c.m()) + '>' + code + '</div>';
    }
  });

  /* TYPING INTO CUSTOM HTML. The code stays exactly as the creator wrote it;
   * only the text can be typed into on the canvas. Each element that holds
   * text of its own (a paragraph, a heading, a table cell, one letter of a
   * collage) is a place to type, numbered in document order: its path is
   * "code#N". An edit replaces that one element's contents in the code and
   * nothing else, so every style and attribute around it is untouched.
   *
   * An element is only offered when what the preview shows of it is what the
   * code says: nothing Janitor would strip inside it (the edit would write
   * the stripped version back) and no [[variable]] (the edit would write the
   * value in its place). And only when everything inside it is inline text,
   * so a box of paragraphs is not typed into as one; its paragraphs are. */
  var INLINE = /^(SPAN|STRONG|B|EM|I|U|S|STRIKE|DEL|INS|A|BR|SMALL|SUB|SUP|MARK|CODE|KBD|ABBR|Q|TIME|FONT|RUBY|RT|RP|WBR)$/;
  var NOT_TEXT = /^(SCRIPT|STYLE|SVG|TEMPLATE|VIDEO|AUDIO|IFRAME|IMG|OBJECT|EMBED|TEXTAREA|SELECT|INPUT|BUTTON)$/;

  function ownText(el) {
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.textContent.trim()) return true;
    return false;
  }
  function allInline(el) {
    var all = el.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) if (!INLINE.test(all[i].tagName)) return false;
    return true;
  }
  function sameAfterJanitor(el) {
    var san = window.JBM_SANITIZE;
    if (!san) return true;
    var tpl = document.createElement('template');
    tpl.innerHTML = el.innerHTML;
    var round = tpl.innerHTML;
    return san.janitor(el.innerHTML).html === round;
  }

  /* The places to type in a piece of code, in order. The preview and the edit
   * both call this on the same code, so "code#N" means the same element. */
  function editables(root) {
    var out = [];
    (function walk(el) {
      Array.prototype.forEach.call(el.children, function (n) {
        if (NOT_TEXT.test(n.tagName)) return;
        if (ownText(n) && allInline(n) && !/\[\[/.test(n.innerHTML) && sameAfterJanitor(n)) { out.push(n); return; }
        walk(n);
      });
    })(root);
    return out;
  }

  function parseCode(code) {
    var tpl = document.createElement('template');
    tpl.innerHTML = code || '';
    return tpl;
  }

  function markEditables(code) {
    var tpl = parseCode(code);
    editables(tpl.content).forEach(function (n, i) {
      n.setAttribute('data-ed', 'code#' + i);
      n.setAttribute('data-rich', '1');
      n.setAttribute('data-raw', '1');
    });
    return tpl.innerHTML;
  }

  /* An edit made on the canvas, written back: the Nth place's contents are
   * replaced and the rest of the code is returned as it was parsed. Returns
   * null when there is no such place (the code changed under the edit). */
  function editCode(code, index, inner) {
    var tpl = parseCode(code);
    var n = editables(tpl.content)[index];
    if (!n) return null;
    n.innerHTML = inner;
    return tpl.innerHTML;
  }

  // --- the whole bio ---------------------------------------------------------

  function resolveTheme(doc) {
    var th = Object.assign({}, T.theme(doc.theme && doc.theme.preset), doc.theme || {});
    return th;
  }

  function wrapperStyle(doc, t) {
    var pg = doc.page || {};
    var st = 'color:' + t.text + ';line-height:1.55;' + ff(t.font);
    var pad = pg.padding == null ? 18 : pg.padding;
    if (pg.bg === 'solid') st += 'background:' + t.bg + ';';
    else if (pg.bg === 'gradient') st += 'background:linear-gradient(160deg,' + t.bg + ' 0%,' + t.surface + ' 55%,' + alpha(t.accent2, 0.55) + ' 100%);background-color:' + t.bg + ';';
    else if (pg.bg === 'image') {
      var sh = (pg.shade == null ? 60 : pg.shade) / 100;
      st += 'background:linear-gradient(rgba(0,0,0,' + sh + '),rgba(0,0,0,' + sh + '))' + (pg.image ? ', ' + cssUrl(pg.image) + ' center / cover no-repeat' : '') + ';background-color:' + t.bg + ';';
    }
    if (pg.bg !== 'none') {
      st += 'padding:' + pad + 'px;border-radius:' + (pg.radius == null ? 14 : pg.radius) + 'px;';
      if (pg.border) st += 'border:1px solid ' + t.border + ';';
    }
    return st;
  }

  var VAR_RE = /\[\[\s*([A-Za-z0-9_][\w -]{0,40}?)\s*\]\]/g;

  function fillVars(html, vars) {
    return html.replace(VAR_RE, function (m, name) {
      var v = vars && vars[name.toLowerCase()];
      return v ? attr(v) : m;
    });
  }

  function usedVars(doc) {
    var seen = {}, out = [];
    JSON.stringify(doc.blocks || []).replace(VAR_RE, function (m, name) {
      var k = name.toLowerCase();
      if (!seen[k]) { seen[k] = 1; out.push(k); }
      return m;
    });
    return out;
  }

  /* opts: { preview: bool, vars: {name: value}, compact: bool }
   * -> { html, blocks: [{ id, html }] } where blocks[i].html is that block's
   * own HTML, variables filled, for the per-block checks. */
  function render(doc, opts) {
    opts = opts || {};
    var t = resolveTheme(doc);
    var gap = (doc.page && doc.page.gap != null) ? doc.page.gap : 16;
    var list = doc.blocks || [];
    var out = [];
    list.forEach(function (b, i) {
      var def = TYPES[b.type];
      if (!def) return;
      var p = Object.assign({}, def.defaults, b.props || {});
      var last = i === list.length - 1;
      var ctx = {
        t: t, id: b.id, preview: !!opts.preview,
        gap: function () { return last ? 0 : gap; },
        m: function () { return 'margin:0 0 ' + (last ? 0 : gap) + 'px;'; },
        ed: function (path, rich) { return opts.preview ? ' data-ed="' + attr(path) + '"' + (rich ? ' data-rich="1"' : '') : ''; }
      };
      var html = def.render(p, ctx);
      if (opts.preview) html = html.replace(/^(\s*<[a-zA-Z][a-zA-Z0-9]*)/, '$1 data-bid="' + attr(b.id) + '"');
      out.push({ id: b.id, html: fillVars(html, opts.vars) });
    });
    var sep = opts.compact ? '' : '\n';
    var html = '<div style="' + attr(wrapperStyle(doc, t)) + '">' + sep +
      out.map(function (o) { return o.html; }).join(sep) + sep + '</div>';
    return { html: html, blocks: out };
  }

  function create(type, props) {
    var def = TYPES[type];
    return { id: U.uid('b'), type: type, props: Object.assign(U.clone(def.defaults), props ? U.clone(props) : {}) };
  }

  window.JBM_BLOCKS = {
    types: TYPES, order: ORDER, create: create, render: render, editCode: editCode,
    resolveTheme: resolveTheme, usedVars: usedVars, VAR_RE: VAR_RE,
    groups: ['Text', 'Media', 'Layout', 'Character', 'Links', 'Advanced']
  };
})();
