/* Two cleaners.
 *
 * rich(): what a rich-text field may hold. Text typed or pasted into the
 * editor is cut down to a few inline tags and colour styles, so a paste from
 * a web page can't smuggle in layout that breaks the bio.
 *
 * janitor(): an imitation of JanitorAI's own sanitizer for descriptions, built
 * from live tests on a real bot (2026-12, see README "What Janitor keeps").
 * The preview shows the bio *after* this runs, so anything Janitor would strip
 * disappears in the preview too, and each removal comes back as an issue the
 * Checks tab lists. Blocks never produce these problems; Custom HTML and
 * imported HTML can.
 */
(function () {
  'use strict';

  var RICH_TAGS = {
    P: 'p', DIV: 'p', BR: 'br', STRONG: 'strong', B: 'strong', EM: 'em', I: 'em',
    U: 'u', S: 's', STRIKE: 's', DEL: 's', A: 'a', SPAN: 'span', FONT: 'span',
    MARK: 'mark', SMALL: 'small', SUB: 'sub', SUP: 'sup', CODE: 'code',
    UL: 'ul', OL: 'ol', LI: 'li', BLOCKQUOTE: 'blockquote', H1: 'p', H2: 'p', H3: 'p', H4: 'p'
  };
  var RICH_STYLE = ['color', 'background-color', 'font-size', 'font-family', 'font-weight',
    'font-style', 'text-decoration-line', 'text-decoration-color', 'text-align', 'letter-spacing'];

  function rich(html) {
    var tpl = document.createElement('template');
    tpl.innerHTML = String(html || '');
    var out = document.createElement('div');
    walkRich(tpl.content, out);
    // Bare text at the top level goes into paragraphs, so Janitor spaces it
    // the same way it spaces everything else.
    var res = document.createElement('div');
    var para = null;
    Array.prototype.slice.call(out.childNodes).forEach(function (n) {
      var block = n.nodeType === 1 && /^(P|UL|OL|BLOCKQUOTE)$/.test(n.tagName);
      if (block) { para = null; res.appendChild(n); return; }
      if (n.nodeType === 3 && !n.textContent.trim() && !para) return;
      if (!para) { para = document.createElement('p'); res.appendChild(para); }
      para.appendChild(n);
    });
    // Drop empty trailing paragraphs that contenteditable leaves behind.
    while (res.lastChild && res.lastChild.nodeType === 1 && res.lastChild.tagName === 'P' &&
           !res.lastChild.textContent.trim() && !res.lastChild.querySelector('img')) {
      res.removeChild(res.lastChild);
    }
    return res.innerHTML.replace(/<p><br><\/p>/g, '<p>&nbsp;</p>');
  }

  function walkRich(from, to) {
    Array.prototype.slice.call(from.childNodes).forEach(function (n) {
      if (n.nodeType === 3) { to.appendChild(document.createTextNode(n.textContent)); return; }
      if (n.nodeType !== 1) return;
      var tag = RICH_TAGS[n.tagName];
      if (!tag) {
        if (/^(SCRIPT|STYLE|SVG|IFRAME|OBJECT|TEMPLATE|HEAD|META|LINK)$/.test(n.tagName)) return;
        walkRich(n, to);            // unknown wrapper: keep its text
        return;
      }
      var el = document.createElement(tag);
      if (tag === 'a') {
        var href = n.getAttribute('href') || '';
        if (/^\s*javascript:/i.test(href)) href = '';
        el.setAttribute('href', href);
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener');
        var ac = n.style && n.style.color;
        if (ac) el.style.color = ac;
      }
      if (n.tagName === 'FONT' && n.getAttribute('color')) el.style.color = n.getAttribute('color');
      if (n.style && tag !== 'a') {
        RICH_STYLE.forEach(function (p) {
          var v = n.style.getPropertyValue(p);
          if (v) el.style.setProperty(p, v);
        });
      }
      if (tag === 'span' && !el.getAttribute('style')) { walkRich(n, to); return; }
      if (tag !== 'br') walkRich(n, el);
      to.appendChild(el);
    });
  }

  // --- JanitorAI's sanitizer, as observed -----------------------------------

  var DROP_TAGS = /^(SCRIPT|STYLE|SVG|LINK|META|BASE|NOSCRIPT|TEMPLATE|OBJECT|EMBED|FRAME|FRAMESET|HEAD|TITLE)$/;

  function janitor(html) {
    var issues = [];
    function issue(level, text) {
      for (var i = 0; i < issues.length; i++) if (issues[i].text === text) return;
      issues.push({ level: level, text: text });
    }
    var tpl = document.createElement('template');
    tpl.innerHTML = String(html || '');
    var all = tpl.content.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var n = all[i];
      if (!n.parentNode) continue;
      var tag = n.tagName.toUpperCase();
      if (DROP_TAGS.test(tag)) {
        issue('strip', tag === 'STYLE' ? '<style> blocks are removed by Janitor; use inline style="" instead.'
          : tag === 'SVG' ? 'Inline <svg> is removed by Janitor. An SVG only shows as a CSS background (the Divider block\'s "sparkle" style does this).'
          : '<' + tag.toLowerCase() + '> is removed by Janitor.');
        n.remove();
        continue;
      }
      Array.prototype.slice.call(n.attributes).forEach(function (a) {
        var name = a.name.toLowerCase();
        if (name.slice(0, 2) === 'on') { n.removeAttribute(a.name); issue('strip', 'Event attributes (onclick and the like) are removed; Janitor runs no scripts.'); }
        if ((name === 'href' || name === 'src') && /^\s*javascript:/i.test(a.value)) { n.removeAttribute(a.name); issue('strip', 'javascript: links are removed.'); }
      });
      if (tag === 'IMG') {
        if (n.hasAttribute('width') || n.hasAttribute('height')) {
          n.removeAttribute('width'); n.removeAttribute('height');
          issue('strip', 'The width/height attributes on <img> are ignored. Size images with style="width: …" instead.');
        }
        if (/^\s*data:/i.test(n.getAttribute('src') || '')) {
          n.removeAttribute('src');
          issue('strip', 'Images with a data: address are blocked. Upload the picture and use its link.');
        }
      }
      if (tag === 'DETAILS' && n.hasAttribute('open')) {
        n.removeAttribute('open');
        issue('advisory', 'A collapsible section always starts closed on Janitor ("open" is ignored).');
      }
      if (tag === 'A') {
        var href = n.getAttribute('href') || '';
        if (/^#/.test(href)) issue('advisory', 'Links to #a-section reload the whole page on Janitor instead of jumping.');
      }
      if (tag === 'IFRAME' && /youtube(-nocookie)?\.com|youtu\.be/i.test(n.getAttribute('src') || '')) {
        issue('advisory', 'YouTube embeds show "Error 153" on Janitor. Use the Link card block, which shows the video\'s thumbnail and opens it.');
      }
      var st = n.getAttribute('style');
      if (st) {
        var cleaned = st.replace(/(^|;)\s*position\s*:\s*(absolute|fixed|sticky)\s*(!important)?\s*(?=;|$)/gi, function (m, sep) {
          issue('strip', 'position: absolute / fixed is removed by Janitor, so the element falls back into the normal flow. Negative margins or grid stacking still work.');
          return sep;
        });
        if (/text-decoration\s*:[^;]*wavy/i.test(cleaned)) {
          issue('advisory', 'The text-decoration shorthand with "wavy" shows no underline on iPhone; use text-decoration-line / -style / -color.');
        }
        if (cleaned !== st) n.setAttribute('style', cleaned);
      }
    }
    return { html: tpl.innerHTML, issues: issues };
  }

  window.JBM_SANITIZE = { rich: rich, janitor: janitor };
})();
