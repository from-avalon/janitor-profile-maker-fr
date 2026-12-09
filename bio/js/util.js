/* Small helpers every other file uses. */
(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function attr(s) { return esc(s).replace(/"/g, '&quot;'); }

  var n = 0;
  function uid(prefix) {
    n += 1;
    return (prefix || 'b') + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 6) + n.toString(36);
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function debounce(fn, ms) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  /* h('div', {class: 'x', onclick: fn}, child, 'text', [more]) */
  function h(tag, props) {
    var node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v == null || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), v);
        else if (k in node && k !== 'list' && typeof v !== 'string') node[k] = v;
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) add(node, arguments[i]);
    return node;
  }
  function add(node, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { add(node, x); }); return; }
    node.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type || 'text/plain' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function pickFile(accept) {
    return new Promise(function (resolve) {
      var input = h('input', { type: 'file', accept: accept || '' });
      input.addEventListener('change', function () {
        var f = input.files && input.files[0];
        if (!f) return resolve(null);
        var r = new FileReader();
        r.onload = function () { resolve({ name: f.name, text: String(r.result) }); };
        r.readAsText(f);
      });
      input.click();
    });
  }

  // The clipboard API, falling back to the old copy command when the browser
  // refuses it (no focus, an embedding page that doesn't allow it).
  function copy(text) {
    function old() {
      var ta = h('textarea', { style: { position: 'fixed', opacity: '0', top: '0' } });
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      return ok ? Promise.resolve() : Promise.reject(new Error('copy refused'));
    }
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).catch(old);
    return old();
  }

  function slug(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bio';
  }

  // YouTube's id from any of its link shapes, or null.
  function youtubeId(url) {
    var m = String(url || '').match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/);
    return m ? m[1] : null;
  }

  // In-app dialogs instead of prompt()/confirm(): the browser's own boxes look
  // like an error to someone new, and they freeze the page while open.
  function modal(title, body, actions) {
    var back = h('div', { class: 'modal-back' });
    function close() { back.remove(); document.removeEventListener('keydown', onKey, true); }
    function onKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); close(); var c = actions.filter(function (a) { return a.cancel; })[0]; if (c && c.run) c.run(); }
    }
    var box = h('div', { class: 'modal', role: 'dialog' }, h('h2', { text: title }), body,
      h('div', { class: 'modal-actions' }, actions.map(function (a) {
        return h('button', { class: 'btn' + (a.primary ? ' btn-primary' : '') + (a.danger ? ' danger' : ''), text: a.text, 'data-primary': a.primary ? '1' : null,
          onclick: function () { if (a.keepOpen && a.keepOpen() === false) return; close(); if (a.run) a.run(); } });
      })));
    back.appendChild(box);
    back.addEventListener('mousedown', function (e) { if (e.target === back) { close(); var c = actions.filter(function (a) { return a.cancel; })[0]; if (c && c.run) c.run(); } });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(back);
    return close;
  }

  /* ask('Name this chunk', {value, placeholder, note, ok}) -> Promise<string|null> */
  function ask(title, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var input = h('input', { type: 'text', class: 'modal-input', value: opts.value || '', placeholder: opts.placeholder || '', spellcheck: 'false' });
      var done = false;
      function finish(v) { if (!done) { done = true; resolve(v); } }
      var close = modal(title, h('div', null, opts.note ? h('p', { class: 'p-note', text: opts.note }) : null, input), [
        { text: 'Cancel', cancel: true, run: function () { finish(null); } },
        { text: opts.ok || 'OK', primary: true, run: function () { finish(input.value); } }
      ]);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); close(); finish(input.value); }
      });
      setTimeout(function () { input.focus(); input.select(); }, 20);
    });
  }

  /* sure('Delete it?', {ok: 'Delete', danger: true}) -> Promise<boolean> */
  function sure(text, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      modal(opts.title || 'Are you sure?', h('p', { class: 'p-note', text: text }), [
        { text: 'Cancel', cancel: true, run: function () { resolve(false); } },
        { text: opts.ok || 'OK', primary: !opts.danger, danger: !!opts.danger, run: function () { resolve(true); } }
      ]);
    });
  }

  window.JBU = {
    esc: esc, attr: attr, uid: uid, clone: clone, debounce: debounce, h: h,
    download: download, pickFile: pickFile, copy: copy, slug: slug, youtubeId: youtubeId,
    modal: modal, ask: ask, sure: sure
  };
})();
