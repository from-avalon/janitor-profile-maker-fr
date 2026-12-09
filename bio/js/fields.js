/* The inspector's controls, one per field type in blocks.js.
 *
 * field(def, value, ctx) -> a DOM node. ctx.set(value, structural) writes the
 * new value; "structural" means other controls depend on it (a select that
 * shows or hides fields, a list that gained a row), so the app redraws the
 * inspector. Typing never redraws it, or the caret would jump.
 */
(function () {
  'use strict';

  var U = window.JBU, h = U.h, T = window.JBM_THEMES;

  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* old browsers */ }

  // --- the variable picker ---------------------------------------------------

  var openMenu = null;
  function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; } }
  document.addEventListener('mousedown', function (e) {
    if (openMenu && !openMenu.contains(e.target)) closeMenu();
  });

  function menu(anchor, items) {
    closeMenu();
    var m = h('div', { class: 'menu' }, items.map(function (it) {
      if (it === '-') return h('div', { class: 'menu-sep' });
      if (it.label && !it.run) return h('div', { class: 'menu-label', text: it.label });
      return h('button', { class: 'menu-item' + (it.danger ? ' danger' : ''), onclick: function () { closeMenu(); it.run(); } },
        h('span', { text: it.text }), it.hint ? h('span', { class: 'menu-hint', text: it.hint }) : null);
    }));
    document.body.appendChild(m);
    var r = anchor.getBoundingClientRect();
    var top = r.bottom + 4, left = Math.min(r.left, window.innerWidth - m.offsetWidth - 8);
    if (top + m.offsetHeight > window.innerHeight - 8) top = Math.max(8, r.top - m.offsetHeight - 4);
    m.style.top = top + 'px';
    m.style.left = Math.max(8, left) + 'px';
    openMenu = m;
    return m;
  }

  function varButton(insert) {
    var b = h('button', { class: 'var-btn', type: 'button', title: 'Insert a variable from your Library', text: '[[ ]]' });
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });   // keep the caret where it is
    b.addEventListener('click', function () {
      var vars = window.JBM_LIB.data().variables;
      var items = [{ label: 'Insert a variable' }];
      vars.forEach(function (v) {
        items.push({ text: '[[' + v.name + ']]', hint: v.value ? v.value.slice(0, 28) : 'empty', run: function () { insert('[[' + v.name + ']]'); } });
      });
      items.push('-');
      items.push({ text: 'New variable…', run: function () {
        U.ask('New variable', { placeholder: 'e.g. discord', ok: 'Next', note: 'A short name: letters, numbers and _.' }).then(function (raw) {
          var name = window.JBM_LIB.cleanName(raw);
          if (!name) return;
          var cur = window.JBM_LIB.getVar(name);
          U.ask('Value of [[' + name + ']]', { value: cur ? cur.value : '', placeholder: 'https://…', ok: 'Insert', note: 'A link, a name — whatever it stands for. You can change it any time in Library.' }).then(function (value) {
            if (value == null) return;
            window.JBM_LIB.setVar(name, value);
            insert('[[' + name + ']]');
          });
        });
      } });
      menu(b, items);
    });
    return b;
  }

  function insertIntoInput(input, text) {
    var s = input.selectionStart == null ? input.value.length : input.selectionStart;
    var e = input.selectionEnd == null ? s : input.selectionEnd;
    input.value = input.value.slice(0, s) + text + input.value.slice(e);
    input.selectionStart = input.selectionEnd = s + text.length;
    input.focus();
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // --- controls ---------------------------------------------------------------

  function wrap(def, control, extra) {
    return h('div', { class: 'field field-' + def.type },
      def.label ? h('label', { class: 'field-label', text: def.label }) : null,
      control,
      extra || null,
      def.help ? h('div', { class: 'field-help', text: def.help }) : null);
  }

  function presets(def, input) {
    if (!def.presets) return null;
    return h('div', { class: 'chips' }, def.presets.map(function (p) {
      return h('button', { type: 'button', class: 'chip', text: p === '' ? 'none' : p, title: p === '' ? 'No symbol' : p,
        onclick: function () { input.value = p; input.dispatchEvent(new Event('input', { bubbles: true })); } });
    }));
  }

  var BUILD = {
    text: function (def, value, ctx) {
      var input = h('input', { type: 'text', value: value == null ? '' : value, placeholder: def.placeholder || '', spellcheck: 'true' });
      input.addEventListener('input', function () { ctx.set(input.value); });
      var row = h('div', { class: 'input-row' }, input, varButton(function (t) { insertIntoInput(input, t); }));
      return wrap(def, row, presets(def, input));
    },
    textarea: function (def, value, ctx) {
      var ta = h('textarea', { rows: 3, placeholder: def.placeholder || '' });
      ta.value = value || '';
      ta.addEventListener('input', function () { ctx.set(ta.value); });
      return wrap(def, h('div', { class: 'input-row' }, ta, varButton(function (t) { insertIntoInput(ta, t); })));
    },
    url: function (def, value, ctx) {
      var input = h('input', { type: 'text', value: value || '', placeholder: def.placeholder || 'https://…', spellcheck: 'false' });
      input.addEventListener('input', function () { ctx.set(input.value.trim()); });
      return wrap(def, h('div', { class: 'input-row' }, input, varButton(function (t) { insertIntoInput(input, t); })));
    },
    image: function (def, value, ctx) {
      var input = h('input', { type: 'text', value: value || '', placeholder: 'Paste an image link', spellcheck: 'false' });
      var thumb = h('div', { class: 'thumb' });
      function show() {
        var v = input.value.trim();
        var vars = window.JBM_LIB.varMap();
        v = v.replace(window.JBM_BLOCKS.VAR_RE, function (m, n) { return vars[n.toLowerCase()] || ''; });
        thumb.style.backgroundImage = v ? 'url("' + v.replace(/"/g, '%22') + '")' : '';
        thumb.classList.toggle('empty', !v);
      }
      input.addEventListener('input', function () { ctx.set(input.value.trim()); show(); });
      show();
      return wrap(def, h('div', { class: 'image-row' }, thumb, h('div', { class: 'input-row' }, input, varButton(function (t) { insertIntoInput(input, t); }))),
        def.help ? null : h('div', { class: 'field-help', text: 'Upload it to Janitor\'s Media Library (or any image host), then paste the link.' }));
    },
    select: function (def, value, ctx) {
      var sel = h('select', null, def.options.map(function (o) {
        return h('option', { value: o[0], text: o[1], selected: String(o[0]) === String(value) });
      }));
      sel.addEventListener('change', function () { ctx.set(sel.value, true); });
      return wrap(def, sel);
    },
    font: function (def, value, ctx) {
      var sel = h('select', null,
        h('option', { value: '', text: def.theme ? 'Theme font' : 'Janitor default', selected: !value }),
        T.fonts.filter(function (f) { return f.id; }).map(function (f) {
          return h('option', { value: f.id, text: f.name, selected: f.id === value });
        }));
      sel.addEventListener('change', function () { ctx.set(sel.value, true); });
      var f = T.fonts.filter(function (x) { return x.id === value; })[0];
      return wrap(def, sel, f && f.ios ? h('div', { class: 'field-help', text: 'Only iPhones and Macs have this font; others see the next one in line.' }) : null);
    },
    align: function (def, value, ctx) {
      var opts = [['left', '⇤', 'Left'], ['center', '↔', 'Centre'], ['right', '⇥', 'Right']];
      if (def.justify) opts.push(['justify', '☰', 'Justify']);
      var seg = h('div', { class: 'seg seg-sm' }, opts.map(function (o) {
        return h('button', { type: 'button', class: o[0] === value ? 'on' : '', title: o[2], text: o[1],
          onclick: function () { ctx.set(o[0], true); } });
      }));
      return wrap(def, seg);
    },
    range: function (def, value, ctx) {
      var v = value == null ? (def.min || 0) : value;
      var out = h('span', { class: 'range-out' });
      function label(x) { out.textContent = (+x === 0 && def.zero) ? def.zero : x + (def.unit || ''); }
      var r = h('input', { type: 'range', min: def.min, max: def.max, step: def.step || 1, value: v });
      r.addEventListener('input', function () { label(r.value); ctx.set(+r.value); });
      label(v);
      return wrap(def, h('div', { class: 'range-row' }, r, out));
    },
    toggle: function (def, value, ctx) {
      var cb = h('input', { type: 'checkbox', checked: !!value });
      cb.addEventListener('change', function () { ctx.set(cb.checked, true); });
      return h('div', { class: 'field field-toggle' }, h('label', { class: 'switch' }, cb, h('span', { class: 'switch-ui' }), h('span', { text: def.label })));
    },
    color: function (def, value, ctx) {
      var themeVal = ctx.theme && def.theme ? ctx.theme[def.theme] : '';
      var pick = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(value) ? value : (/^#[0-9a-f]{6}$/i.test(themeVal) ? themeVal : '#888888') });
      var txt = h('input', { type: 'text', value: value || '', placeholder: def.theme ? 'theme (' + themeVal + ')' : '', spellcheck: 'false' });
      var reset = h('button', { type: 'button', class: 'btn btn-sm btn-ghost', text: 'Theme', title: 'Use the theme\'s colour',
        onclick: function () { txt.value = ''; pick.value = themeVal || '#888888'; ctx.set(''); reset.disabled = true; } });
      reset.disabled = !value;
      pick.addEventListener('input', function () { txt.value = pick.value; reset.disabled = false; ctx.set(pick.value); });
      txt.addEventListener('input', function () {
        var v = txt.value.trim();
        if (/^#[0-9a-f]{6}$/i.test(v)) pick.value = v;
        reset.disabled = !v;
        ctx.set(v);
      });
      return wrap(def, h('div', { class: 'color-row' }, pick, txt, def.theme ? reset : null));
    },
    code: function (def, value, ctx) {
      var ta = h('textarea', { class: 'code', rows: 14, spellcheck: 'false' });
      ta.value = value || '';
      ta.addEventListener('input', function () { ctx.set(ta.value); });
      ta.addEventListener('keydown', function (e) {
        if (e.key === 'Tab') { e.preventDefault(); insertIntoInput(ta, '  '); }
      });
      return wrap(def, ta, h('div', { class: 'field-help', text: 'Anything Janitor would remove disappears from the preview and is listed under Checks.' }));
    },
    rich: function (def, value, ctx) {
      var ed = h('div', { class: 'rich', contenteditable: 'true', spellcheck: 'true' });
      ed.innerHTML = value || '';
      var push = U.debounce(function () { ctx.set(window.JBM_SANITIZE.rich(ed.innerHTML)); }, 220);
      ed.addEventListener('input', push);
      ed.addEventListener('blur', function () { ctx.set(window.JBM_SANITIZE.rich(ed.innerHTML)); });
      ed.addEventListener('paste', function (e) {
        var cd = e.clipboardData;
        if (!cd) return;
        e.preventDefault();
        var html = cd.getData('text/html');
        if (html) document.execCommand('insertHTML', false, window.JBM_SANITIZE.rich(html));
        else document.execCommand('insertText', false, cd.getData('text/plain'));
      });
      function cmd(c, arg) { return function (e) { e.preventDefault(); ed.focus(); document.execCommand(c, false, arg); push(); }; }
      var color = h('input', { type: 'color', value: (ctx.theme && ctx.theme.accent) || '#dc2626', title: 'Text colour' });
      var saved = null;
      color.addEventListener('mousedown', function () {
        var s = window.getSelection();
        saved = s.rangeCount && ed.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
      });
      color.addEventListener('input', function () {
        if (saved) { var s = window.getSelection(); s.removeAllRanges(); s.addRange(saved); }
        document.execCommand('styleWithCSS', false, true);
        document.execCommand('foreColor', false, color.value);
        document.execCommand('styleWithCSS', false, false);
        push();
      });
      function tool(label, title, fn, cls) {
        var b = h('button', { type: 'button', class: 'tool ' + (cls || ''), title: title, html: label });
        b.addEventListener('mousedown', fn);
        return b;
      }
      var bar = h('div', { class: 'rich-bar' },
        tool('<b>B</b>', 'Bold (Ctrl+B)', cmd('bold')),
        tool('<i>I</i>', 'Italic (Ctrl+I)', cmd('italic')),
        tool('<u>U</u>', 'Underline', cmd('underline')),
        tool('<s>S</s>', 'Strike through', cmd('strikeThrough')),
        h('label', { class: 'tool tool-color', title: 'Text colour' }, h('span', { text: 'A' }), color),
        tool('🔗', 'Link', function (e) {
          e.preventDefault();
          var s = window.getSelection();
          var range = s.rangeCount && ed.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
          U.ask('Link', { value: 'https://', ok: 'Add link', note: 'Select some text first, then add the link. A [[variable]] works here too.' }).then(function (url) {
            if (!url || url === 'https://') return;
            ed.focus();
            if (range) { var s2 = window.getSelection(); s2.removeAllRanges(); s2.addRange(range); }
            if (range && !range.collapsed) document.execCommand('createLink', false, url);
            else document.execCommand('insertHTML', false, '<a href="' + U.attr(url) + '">' + U.esc(url) + '</a>');
            push();
          });
        }),
        tool('•', 'Bulleted list', cmd('insertUnorderedList')),
        tool('⌫', 'Clear formatting', cmd('removeFormat')),
        h('span', { class: 'rich-fill' }),
        varButton(function (t) { ed.focus(); document.execCommand('insertText', false, t); push(); }));
      return wrap(def, h('div', { class: 'rich-wrap' }, bar, ed));
    },
    list: function (def, value, ctx) {
      var items = Array.isArray(value) ? value : [];
      var box = h('div', { class: 'list' });
      items.forEach(function (it, i) {
        var head = h('div', { class: 'list-head' },
          h('span', { class: 'list-title', text: summary(it) || (cap(def.itemName || 'item') + ' ' + (i + 1)) }),
          h('button', { type: 'button', class: 'icon-btn', title: 'Move up', text: '↑', disabled: i === 0, onclick: function () { move(i, -1); } }),
          h('button', { type: 'button', class: 'icon-btn', title: 'Move down', text: '↓', disabled: i === items.length - 1, onclick: function () { move(i, 1); } }),
          h('button', { type: 'button', class: 'icon-btn', title: 'Duplicate', text: '⧉', onclick: function () {
            var next = items.slice(); next.splice(i + 1, 0, U.clone(it)); ctx.set(next, true);
          } }),
          h('button', { type: 'button', class: 'icon-btn danger', title: 'Remove', text: '✕', onclick: function () {
            var next = items.slice(); next.splice(i, 1); ctx.set(next, true);
          } }));
        var body = h('div', { class: 'list-body' }, def.fields.map(function (sub) {
          return field(sub, it[sub.key], {
            theme: ctx.theme,
            set: function (v, structural) {
              var next = items.slice();
              next[i] = Object.assign({}, next[i]);
              next[i][sub.key] = v;
              items = next;
              ctx.set(next, structural);
            }
          });
        }));
        box.appendChild(h('div', { class: 'list-item' }, head, body));
      });
      function move(i, d) {
        var next = items.slice(), x = next.splice(i, 1)[0];
        next.splice(i + d, 0, x);
        ctx.set(next, true);
      }
      var blank = {};
      def.fields.forEach(function (f) { blank[f.key] = f.type === 'range' ? 50 : ''; });
      box.appendChild(h('button', { type: 'button', class: 'btn btn-sm add-row', text: '+ Add ' + (def.itemName || 'item'),
        onclick: function () { ctx.set(items.concat([blank]), true); } }));
      return wrap(def, box);
    }
  };

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function summary(it) {
    for (var k in it) {
      if (typeof it[k] === 'string' && it[k] && !/^https?:|^\[\[/.test(it[k])) return it[k].replace(/<[^>]+>/g, '').slice(0, 40);
    }
    return '';
  }

  function field(def, value, ctx) {
    var make = BUILD[def.type] || BUILD.text;
    return make(def, value, ctx);
  }

  window.JBM_FIELDS = { field: field, menu: menu, closeMenu: closeMenu };
})();
