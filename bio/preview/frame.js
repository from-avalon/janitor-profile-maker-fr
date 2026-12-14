/* The preview's side of the canvas.
 *
 * page.html is a captured JanitorAI character page; this script turns it into
 * a visitor's view (the owner-only parts removed), puts the bio where Janitor
 * puts a description, and reports clicks and inline text edits to the editor.
 * It never changes the bio itself: the editor owns the document and sends
 * finished HTML back through render().
 */
(function () {
  'use strict';

  var host = window.parent && window.parent !== window ? window.parent : null;
  function tell(name, data) {
    if (host && host.JBM && host.JBM.frame) host.JBM.frame(name, data || {});
  }

  // Owner-only parts of the capture. A visitor sees none of them, and the
  // analytics box and publish switches would only confuse someone new.
  [
    '[class*="_box2_"]',                 // Delete / Edit and the publish switches
    '[class^="_container_1t11f"]',       // Analytics (beta)
    'button[class^="_trigger_4i2wy"]',   // "Playing as" persona picker
    '[class*="_reverse_"]',              // Character definition (private here)
    '[role="dialog"]', '[role="menu"]', 'textarea[aria-hidden]'
  ].forEach(function (sel) {
    document.querySelectorAll(sel).forEach(function (n) { n.remove(); });
  });

  var desc = document.querySelector('[class*="_description_"]');
  var slot = desc && (desc.querySelector('[class*="_flush_"]') || desc);
  if (!slot) {
    slot = document.createElement('div');
    (document.querySelector('main') || document.body).appendChild(slot);
  }
  slot.id = 'jbm-slot';

  var editing = null;   // the element being typed into, if any
  var selected = [];

  function render(html) {
    if (editing) return;                // never pull text out from under the caret
    slot.innerHTML = html || '<div class="jbm-empty">Your bio is empty. Pick a template or add a block on the left.</div>';
    mark();
  }

  function mark() {
    slot.querySelectorAll('[data-bid]').forEach(function (n) {
      n.classList.toggle('jbm-sel', selected.indexOf(n.getAttribute('data-bid')) !== -1);
    });
  }

  function select(ids, scroll) {
    selected = ids || [];
    mark();
    if (scroll && selected.length) scrollTo(selected[selected.length - 1]);
  }

  function scrollTo(id) {
    var n = slot.querySelector('[data-bid="' + id + '"]');
    if (!n) return;
    var r = n.getBoundingClientRect();
    if (r.top < 60 || r.bottom > window.innerHeight - 20) {
      n.scrollIntoView({ block: r.height > window.innerHeight * 0.7 ? 'start' : 'center', behavior: 'smooth' });
    }
  }

  function setMeta(meta) {
    meta = meta || {};
    var name = meta.name || 'Your bot';
    var title = document.querySelector('h2[class*="_title_"]');
    if (title) title.textContent = name;
    document.querySelectorAll('button').forEach(function (b) {
      var last = b.lastChild;
      if (last && last.nodeType === 3 && /^Chat with /.test(last.textContent)) last.textContent = 'Chat with ' + name;
    });
    var av = document.querySelector('img.avatar-image');
    if (av) av.src = meta.avatar || 'assets/avatar.svg';
    document.querySelectorAll('[style*="--text-accent-second"]').forEach(function (s) {
      if (/^@/.test(s.textContent.trim())) s.textContent = '@' + (meta.creator || 'creator').replace(/^@/, '') + ' ';
    });
    var tagList = document.querySelector('ul[class*="chakra-wrap__list"]');
    if (tagList) {
      var tags = (meta.tags || '').split(',').map(function (t) { return t.trim(); }).filter(Boolean);
      if (!tags.length) tags = ['Limitless'];
      var proto = tagList.querySelector('li');
      if (proto) {
        tagList.innerHTML = '';
        tags.forEach(function (t) {
          var li = proto.cloneNode(true);
          var span = li.querySelector('span');
          if (span) span.textContent = t;
          tagList.appendChild(li);
        });
      }
    }
  }

  // --- gestures -------------------------------------------------------------

  slot.addEventListener('click', function (e) {
    if (editing && editing.contains(e.target)) {
      // Clicking to place the caret in a collapsible's title must not fold it.
      if (e.target.closest('summary')) e.preventDefault();
      return;
    }
    var a = e.target.closest('a');
    if (a) e.preventDefault();          // a click is a selection, not a visit
    var b = e.target.closest('[data-bid]');
    tell('select', { id: b ? b.getAttribute('data-bid') : null, add: e.shiftKey || e.ctrlKey || e.metaKey });
  });

  // Outside the bio, a click clears the selection, like a click on empty canvas.
  document.addEventListener('click', function (e) {
    if (slot.contains(e.target)) return;
    e.preventDefault();
    tell('select', { id: null });
  }, true);

  slot.addEventListener('dblclick', function (e) {
    var n = e.target.closest('[data-ed]');
    if (!n || editing) return;
    e.preventDefault();
    begin(n);
  });

  function begin(n) {
    editing = n;
    n.setAttribute('contenteditable', n.getAttribute('data-rich') ? 'true' : 'plaintext-only');
    n.classList.add('jbm-editing');
    n.focus();
    var range = document.createRange();
    range.selectNodeContents(n);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    tell('editing', { on: true });
  }

  function finish(commit) {
    var n = editing;
    if (!n) return;
    editing = null;
    n.removeAttribute('contenteditable');
    n.classList.remove('jbm-editing');
    var b = n.closest('[data-bid]');
    if (commit && b) {
      tell('edit', {
        id: b.getAttribute('data-bid'),
        path: n.getAttribute('data-ed'),
        rich: !!n.getAttribute('data-rich'),
        value: n.getAttribute('data-rich') ? n.innerHTML : n.innerText.replace(/\n+$/, '')
      });
    }
    tell('editing', { on: false });
  }

  slot.addEventListener('focusout', function (e) {
    if (editing && e.target === editing) finish(true);
  });
  slot.addEventListener('keydown', function (e) {
    if (!editing) return;
    var raw = !!editing.getAttribute('data-raw');
    if (e.key === 'Escape') { e.preventDefault(); finish(true); }
    else if (e.key === 'Enter' && !editing.getAttribute('data-rich')) { e.preventDefault(); finish(true); }
    // Text in Custom HTML is one element of the creator's code: Enter is done,
    // Shift+Enter is a line break (<br>), never a new paragraph of the
    // browser's own making.
    else if (e.key === 'Enter' && raw) {
      e.preventDefault();
      if (e.shiftKey) document.execCommand('insertLineBreak');
      else finish(true);
    }
    // A space in a collapsible's title would fold it.
    else if (e.key === ' ' && editing.closest('summary')) {
      e.preventDefault();
      document.execCommand('insertText', false, ' ');
    }
  });

  // Pasted into Custom HTML text, a web page's formatting would land inside
  // the creator's own styled element; only the words come in.
  slot.addEventListener('paste', function (e) {
    if (!editing || !editing.getAttribute('data-raw')) return;
    e.preventDefault();
    var text = (e.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, text.replace(/\r?\n/g, ' '));
  });

  // Keys typed on the canvas belong to the editor (undo, delete, arrows).
  document.addEventListener('keydown', function (e) {
    if (editing) return;
    tell('key', { key: e.key, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey });
  });

  // The capture was saved on a computer, so React rendered the page's desktop
  // classes (_containerDesktop_…). Janitor picks those in script, not with
  // media queries, so a narrow frame alone still shows the desktop layout.
  // Its stylesheet carries the Mobile twin of each one; swap them.
  var twins = null;
  function findTwins() {
    var names = {};
    Array.prototype.forEach.call(document.styleSheets, function (sh) {
      var rules;
      try { rules = sh.cssRules; } catch (e) { return; }
      Array.prototype.forEach.call(rules || [], function (r) {
        (r.selectorText || '').replace(/\.(_[A-Za-z0-9]+Mobile_[a-z0-9]+_\d+)/g, function (m, c) { names[c] = 1; return m; });
      });
    });
    twins = [];
    document.querySelectorAll('[class*="Desktop_"]').forEach(function (el) {
      Array.prototype.forEach.call(el.classList, function (c) {
        var m = /^(_[A-Za-z0-9]+)Desktop_([a-z0-9]+)_\d+$/.exec(c);
        if (!m) return;
        var re = new RegExp('^' + m[1] + 'Mobile_' + m[2] + '_\\d+$');
        var mob = Object.keys(names).filter(function (n) { return re.test(n); })[0];
        if (mob) twins.push({ el: el, desk: c, mob: mob });
      });
    });
  }
  function setDevice(phone) {
    if (!twins) findTwins();
    twins.forEach(function (t) {
      t.el.classList.toggle(t.desk, !phone);
      t.el.classList.toggle(t.mob, !!phone);
    });
  }

  window.JBMFrame = { render: render, select: select, setMeta: setMeta, scrollTo: scrollTo, setDevice: setDevice };
  tell('ready');
})();
