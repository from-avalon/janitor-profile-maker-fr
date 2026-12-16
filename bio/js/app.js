/* The editor: one bio (the document), its undo history, the panels, the
 * preview and the output.
 *
 * The document is plain data — { theme, page, meta, blocks: [{id, type,
 * props}] } — and HTML is always generated from it, never edited directly.
 * Every change goes through commit(), which records an undo step, saves to
 * localStorage and redraws the preview and the HTML. Panels and the
 * inspector are redrawn from the document too; the only thing that is not is
 * a control the creator is typing into, so the caret never jumps.
 */
(function () {
  'use strict';

  var U = window.JBU, h = U.h, B = window.JBM_BLOCKS, LIB = window.JBM_LIB, F = window.JBM_FIELDS;
  var TPL = window.JBM_TEMPLATES, TH = window.JBM_THEMES, SAN = window.JBM_SANITIZE;
  var $ = function (id) { return document.getElementById(id); };

  var doc = null;
  var sel = [];                       // selected block ids, in click order
  var hist = { stack: [], i: -1, key: null, t: 0 };
  var ui = { tab: 'add', device: localStorage.getItem('jbm.device') || 'phone', dock: 'code', addFilter: '' };
  var frame = { win: null, ready: false };
  var last = { exportHtml: '', issues: [] };

  // --- the document -----------------------------------------------------------

  var PAGE_DEFAULTS = { bg: 'solid', padding: 18, radius: 14, gap: 16, border: false, image: '', shade: 60 };

  function docFrom(tpl, name) {
    tpl = tpl || { theme: { preset: 'crimson' }, page: {}, blocks: [] };
    return {
      id: U.uid('d'), name: name || 'Untitled bio', version: 1,
      theme: U.clone(tpl.theme || { preset: 'crimson' }),
      page: Object.assign({}, PAGE_DEFAULTS, U.clone(tpl.page || {})),
      meta: { name: '', avatar: '', creator: '', tags: '' },
      blocks: (tpl.blocks || []).map(function (b) { return B.create(b.type, b.props); })
    };
  }

  function normalise(d) {
    d.page = Object.assign({}, PAGE_DEFAULTS, d.page || {});
    d.theme = d.theme || { preset: 'crimson' };
    d.meta = Object.assign({ name: '', avatar: '', creator: '', tags: '' }, d.meta || {});
    d.blocks = (d.blocks || []).filter(function (b) { return B.types[b.type]; });
    d.blocks.forEach(function (b) { if (!b.id) b.id = U.uid('b'); b.props = b.props || {}; });
    return d;
  }

  function open(d, keepHistory) {
    doc = normalise(d);
    sel = [];
    if (!keepHistory) { hist = { stack: [JSON.stringify(doc)], i: 0, key: null, t: 0 }; }
    LIB.ensureVars(B.usedVars(doc));
    LIB.bios.save(doc);
    $('doc-name').value = doc.name;
    redrawAll();
  }

  function blockById(id) {
    for (var i = 0; i < doc.blocks.length; i++) if (doc.blocks[i].id === id) return doc.blocks[i];
    return null;
  }
  function indexOf(id) {
    for (var i = 0; i < doc.blocks.length; i++) if (doc.blocks[i].id === id) return i;
    return -1;
  }
  function selectedBlocks() {
    return doc.blocks.filter(function (b) { return sel.indexOf(b.id) !== -1; });
  }

  var saveSoon = U.debounce(function () {
    if (!LIB.bios.save(doc)) toast('Couldn\'t save in this browser (storage full?). Export the bio to keep it.', 'warn');
  }, 300);

  /* Record what just changed. key: edits with the same key within a moment
   * are one undo step (typing a word is one step, not one per letter). */
  function commit(key, opts) {
    opts = opts || {};
    var snap = JSON.stringify(doc);
    if (hist.stack[hist.i] === snap) { if (opts.redraw) redrawAll(); return; }
    var now = Date.now();
    if (key && key === hist.key && now - hist.t < 900 && hist.i === hist.stack.length - 1) {
      hist.stack[hist.i] = snap;
    } else {
      hist.stack = hist.stack.slice(0, hist.i + 1);
      hist.stack.push(snap);
      if (hist.stack.length > 200) hist.stack.shift();
      hist.i = hist.stack.length - 1;
    }
    hist.key = key || null;
    hist.t = now;
    saveSoon();
    if (opts.redraw) redrawAll();
    else { refresh(); if (opts.layers !== false && ui.tab === 'layers') drawPanel(); }
    updateUndo();
  }

  function undo(step) {
    var j = hist.i + step;
    if (j < 0 || j >= hist.stack.length) return;
    hist.i = j;
    hist.key = null;
    var before = {};
    doc.blocks.forEach(function (b) { before[b.id] = 1; });
    doc = JSON.parse(hist.stack[j]);
    // Whatever came back (an undone delete, a redone insert) is what the
    // creator is looking for, so select it.
    var back = doc.blocks.filter(function (b) { return !before[b.id]; }).map(function (b) { return b.id; });
    sel = back.length ? back : sel.filter(function (id) { return blockById(id); });
    if (back.length) scrollPreviewTo(back[0]);
    $('doc-name').value = doc.name;
    saveSoon();
    redrawAll();
  }

  function updateUndo() {
    $('btn-undo').disabled = hist.i <= 0;
    $('btn-redo').disabled = hist.i >= hist.stack.length - 1;
  }

  // --- block operations --------------------------------------------------------

  function insert(blocks, label) {
    var at = sel.length ? Math.max.apply(null, sel.map(indexOf)) + 1 : doc.blocks.length;
    var made = blocks.map(function (b) { return B.create(b.type, b.props); });
    Array.prototype.splice.apply(doc.blocks, [at, 0].concat(made));
    LIB.ensureVars(B.usedVars({ blocks: made }));
    sel = made.map(function (b) { return b.id; });
    commit(null, { redraw: true });
    scrollPreviewTo(sel[0]);
    toast((label || B.types[made[0].type].name) + ' added');
  }

  function removeSelected() {
    if (!sel.length) return;
    var n = sel.length, first = Math.min.apply(null, sel.map(indexOf));
    doc.blocks = doc.blocks.filter(function (b) { return sel.indexOf(b.id) === -1; });
    var next = doc.blocks[Math.min(first, doc.blocks.length - 1)];
    sel = next ? [next.id] : [];
    commit(null, { redraw: true });
    toast(n === 1 ? 'Block deleted — Ctrl+Z brings it back' : n + ' blocks deleted — Ctrl+Z brings them back');
  }

  function duplicateSelected() {
    var picked = selectedBlocks();
    if (!picked.length) return;
    var at = indexOf(picked[picked.length - 1].id) + 1;
    var copies = picked.map(function (b) { return { id: U.uid('b'), type: b.type, props: U.clone(b.props) }; });
    Array.prototype.splice.apply(doc.blocks, [at, 0].concat(copies));
    sel = copies.map(function (b) { return b.id; });
    commit(null, { redraw: true });
  }

  function moveSelected(d) {
    var idx = sel.map(indexOf).sort(function (a, b) { return a - b; });
    if (!idx.length) return;
    if ((d < 0 && idx[0] === 0) || (d > 0 && idx[idx.length - 1] === doc.blocks.length - 1)) return;
    var picked = idx.map(function (i) { return doc.blocks[i]; });
    var rest = doc.blocks.filter(function (b) { return picked.indexOf(b) === -1; });
    var at = d < 0 ? idx[0] - 1 : idx[0] + 1;
    Array.prototype.splice.apply(rest, [at, 0].concat(picked));
    doc.blocks = rest;
    commit(null, { redraw: true });
    scrollPreviewTo(sel[0]);
  }

  function moveTo(ids, beforeId) {
    var picked = doc.blocks.filter(function (b) { return ids.indexOf(b.id) !== -1; });
    if (!picked.length || ids.indexOf(beforeId) !== -1) return;
    var rest = doc.blocks.filter(function (b) { return ids.indexOf(b.id) === -1; });
    var at = beforeId ? rest.indexOf(blockById(beforeId)) : rest.length;
    if (at < 0) at = rest.length;
    Array.prototype.splice.apply(rest, [at, 0].concat(picked));
    doc.blocks = rest;
    commit(null, { redraw: true });
  }

  function select(ids, scroll) {
    sel = ids.filter(function (id) { return blockById(id); });
    if (frame.ready) frame.win.JBMFrame.select(sel, scroll);
    drawInspector();
    if (ui.tab === 'layers') drawPanel();
  }

  /* What contenteditable leaves in typed Custom HTML text that the creator
   * didn't write: the editing marks, a trailing <br> it adds to keep an empty
   * line open, and Janitor-stripped things a paste could carry in. */
  function cleanTyped(html) {
    var tpl = document.createElement('template');
    tpl.innerHTML = String(html || '');
    tpl.content.querySelectorAll('[contenteditable],[data-ed],[data-bid]').forEach(function (n) {
      n.removeAttribute('contenteditable'); n.removeAttribute('data-ed'); n.removeAttribute('data-bid');
      n.removeAttribute('data-rich'); n.removeAttribute('data-raw');
    });
    var last = tpl.content.lastChild;
    if (last && last.nodeType === 1 && last.tagName === 'BR') tpl.content.removeChild(last);
    return SAN.janitor(tpl.innerHTML).html;
  }

  function setPath(obj, path, value) {
    var parts = path.split('.');
    var o = obj;
    for (var i = 0; i < parts.length - 1; i++) {
      var k = /^\d+$/.test(parts[i]) ? +parts[i] : parts[i];
      if (o[k] == null) return;
      o = o[k];
    }
    o[parts[parts.length - 1]] = value;
  }

  function saveSelectionAsChunk() {
    var picked = selectedBlocks();
    if (!picked.length) return;
    var guess = picked.length === 1 ? (summaryOf(picked[0]) || B.types[picked[0].type].name) : B.types[picked[0].type].name + ' + ' + (picked.length - 1) + ' more';
    U.ask('Save to your library', { value: guess.slice(0, 40), ok: 'Save', note: 'Give it a name you\'ll recognise. It will be in Add and Library, ready for any bio.' }).then(function (name) {
      if (name == null) return;
      LIB.addChunk(name.trim() || guess, picked);
      toast('Saved to your Library. Insert it into any bio from Add or Library.', 'ok');
    });
  }

  // --- rendering ---------------------------------------------------------------

  var refreshQueued = false;
  function refresh() {
    if (refreshQueued) return;
    refreshQueued = true;
    var run = function () { if (refreshQueued) { refreshQueued = false; refreshNow(); } };
    requestAnimationFrame(run);
    setTimeout(run, 80);     // a background tab never runs the frame callback
  }

  function refreshNow() {
    var vars = LIB.varMap();
    if (frame.ready) {
      var prev = B.render(doc, { preview: true, vars: vars });
      frame.win.JBMFrame.render(doc.blocks.length ? SAN.janitor(prev.html).html : '');
      frame.win.JBMFrame.select(sel, false);
    }
    var out = B.render(doc, { vars: vars, compact: $('opt-compact').checked });
    last.exportHtml = doc.blocks.length ? out.html : '';
    $('code').value = last.exportHtml;
    last.issues = checks(out, vars);
    drawChecks();
    var n = last.exportHtml.length;
    $('dock-info').textContent = n.toLocaleString() + ' characters · ' + doc.blocks.length + ' block' + (doc.blocks.length === 1 ? '' : 's');
  }

  function sendMeta() {
    if (frame.ready) frame.win.JBMFrame.setMeta(doc.meta);
  }

  /* Things worth telling the creator, per block. Three levels:
   *   strip    — Janitor will remove it (only Custom HTML can cause these)
   *   todo     — not finished yet: an empty image, a variable with no value
   *   advisory — works, but there's a catch */
  function checks(out, vars) {
    var issues = [];
    var hosts = false;
    out.blocks.forEach(function (ob) {
      var b = blockById(ob.id);
      if (!b) return;
      var def = B.types[b.type];
      var p = Object.assign({}, def.defaults, b.props);
      SAN.janitor(ob.html).issues.forEach(function (x) { issues.push({ id: b.id, level: x.level, text: x.text }); });
      function emptyImages(fields, props, where) {
        fields.forEach(function (f) {
          if (f.show && !f.show(props)) return;
          if (f.type === 'image' && !/poster|thumb/.test(f.key) && !props[f.key]) issues.push({ id: b.id, level: 'todo', text: (where || '') + f.label + ' is empty — it shows as a striped box until you add a link.' });
          if ((f.type === 'url') && f.key !== 'link' && !props[f.key]) issues.push({ id: b.id, level: 'todo', text: (where || '') + f.label + ' is empty.' });
          if (f.type === 'list') (props[f.key] || []).forEach(function (it, i) { emptyImages(f.fields, it, (f.itemName ? f.itemName.charAt(0).toUpperCase() + f.itemName.slice(1) + ' ' + (i + 1) + ': ' : '')); });
        });
      }
      emptyImages(def.fields, p);
      var used = B.usedVars({ blocks: [b] });
      used.forEach(function (n) {
        if (!vars[n]) issues.push({ id: b.id, level: 'todo', text: '[[' + n + ']] has no value yet. Set it once in Library → Variables and every bio that uses it fills in.' });
      });
      if (/<img[^>]+src="https?:\/\/(?!ella\.janitorai\.com)/.test(ob.html)) hosts = true;
    });
    if (hosts) issues.push({ id: null, level: 'advisory', text: 'Some images are hosted outside Janitor. If one doesn\'t show on the live page, upload it in Janitor\'s Media Library and use that link instead.' });
    if (last.exportHtml.length > 100000) issues.push({ id: null, level: 'advisory', text: 'This bio is over 100,000 characters. 106k has been tested and works; beyond that is untested.' });
    return issues;
  }

  // --- the preview frame ------------------------------------------------------

  window.JBM = {
    frame: function (name, data) {
      if (name === 'ready') {
        frame.win = $('frame').contentWindow;
        frame.ready = true;
        frame.win.JBMFrame.setDevice(ui.device === 'phone');
        sendMeta();
        refreshNow();
      } else if (name === 'select') {
        if (!data.id) { if (sel.length) select([]); return; }
        if (data.add) {
          var i = sel.indexOf(data.id);
          select(i === -1 ? sel.concat([data.id]) : sel.filter(function (x) { return x !== data.id; }));
        } else select([data.id]);
      } else if (name === 'edit') {
        var b = blockById(data.id);
        if (!b) return;
        // Text typed into Custom HTML: "code#N" is the Nth place to type in the
        // block's code (blocks.js, editables). Only that element's contents are
        // replaced, so the creator's own styles stay; it is not cut down to
        // what a rich-text field allows.
        var raw = /^code#(\d+)$/.exec(data.path || '');
        if (raw) {
          var code = B.editCode(b.props.code || '', +raw[1], cleanTyped(data.value));
          if (code == null) return;
          b.props.code = code;
          sel = [data.id];
          commit(null, { redraw: true });
          return;
        }
        var value = data.rich ? SAN.rich(data.value) : data.value;
        setPath(b.props, data.path, value);
        sel = [data.id];
        commit(null, { redraw: true });
      } else if (name === 'key') {
        onKey(data);
      }
    }
  };

  function scrollPreviewTo(id) {
    if (frame.ready && id) setTimeout(function () { frame.win.JBMFrame.scrollTo(id); }, 60);
  }

  function layoutStage() {
    var stage = $('stage'), box = $('device-box'), fr = $('frame');
    var sw = stage.clientWidth - 32, sh = stage.clientHeight - 32;
    var w = ui.device === 'phone' ? 390 : 1280;
    var scale = Math.min(1, sw / w);
    var hgt = ui.device === 'phone' ? Math.min(sh / scale, 900) : sh / scale;
    fr.style.width = w + 'px';
    fr.style.height = hgt + 'px';
    fr.style.transform = 'scale(' + scale + ')';
    box.style.width = (w * scale) + 'px';
    box.style.height = (hgt * scale) + 'px';
    box.className = 'device device-' + ui.device;
    if (frame.ready) frame.win.JBMFrame.setDevice(ui.device === 'phone');
    document.querySelectorAll('#device button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-device') === ui.device); });
  }

  // --- panels ----------------------------------------------------------------

  function redrawAll() {
    drawPanel();
    drawInspector();
    sendMeta();
    refresh();
    updateUndo();
  }

  function drawPanel() {
    var p = $('panel');
    var keep = p.scrollTop;
    p.innerHTML = '';
    document.querySelectorAll('#rail button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === ui.tab); });
    ({ add: panelAdd, layers: panelLayers, templates: panelTemplates, library: panelLibrary, style: panelStyle, help: panelHelp }[ui.tab] || panelAdd)(p);
    p.scrollTop = keep;
  }

  function section(title, sub) {
    return h('div', { class: 'p-head' }, h('h2', { text: title }), sub ? h('p', { class: 'p-sub', text: sub }) : null);
  }

  function panelAdd(p) {
    p.appendChild(section('Add a block', sel.length ? 'New blocks go under the selected one.' : 'New blocks go at the end of the bio.'));
    var search = h('input', { type: 'search', class: 'search', placeholder: 'Search blocks…', value: ui.addFilter });
    p.appendChild(search);
    var list = h('div');
    p.appendChild(list);
    function draw() {
      list.innerHTML = '';
      var q = ui.addFilter.toLowerCase();
      B.groups.forEach(function (g) {
        var types = B.order.filter(function (t) {
          var d = B.types[t];
          return d.group === g && (!q || (d.name + ' ' + d.blurb).toLowerCase().indexOf(q) !== -1);
        });
        if (!types.length) return;
        list.appendChild(h('div', { class: 'p-group', text: g }));
        list.appendChild(h('div', { class: 'tiles' }, types.map(function (t) {
          var d = B.types[t];
          return h('button', { class: 'tile', title: d.blurb, onclick: function () { insert([{ type: t }]); } },
            h('span', { class: 'tile-icon', text: d.icon }), h('span', { class: 'tile-name', text: d.name }));
        })));
      });
      var chunks = TPL.chunks.filter(function (c) { return !q || c.name.toLowerCase().indexOf(q) !== -1; });
      if (chunks.length) {
        list.appendChild(h('div', { class: 'p-group', text: 'Ready-made' }));
        list.appendChild(h('div', { class: 'rows' }, chunks.map(function (c) {
          return h('button', { class: 'row-btn', onclick: function () { insert(c.blocks, c.name); } },
            h('span', { class: 'row-icons', text: c.blocks.map(function (b) { return B.types[b.type].icon; }).join(' ') }),
            h('span', { text: c.name }));
        })));
      }
      var mine = LIB.data().chunks.filter(function (c) { return !q || c.name.toLowerCase().indexOf(q) !== -1; });
      list.appendChild(h('div', { class: 'p-group', text: 'Your saved chunks' }));
      if (!mine.length) list.appendChild(h('p', { class: 'p-empty', text: 'Select a block and press "Save to library" to keep it for other bios.' }));
      else list.appendChild(h('div', { class: 'rows' }, mine.map(function (c) {
        return h('button', { class: 'row-btn', onclick: function () { insert(c.blocks, c.name); } },
          h('span', { class: 'row-icons', text: c.blocks.map(function (b) { return (B.types[b.type] || {}).icon || '?'; }).join(' ') }),
          h('span', { text: c.name }));
      })));
    }
    search.addEventListener('input', function () { ui.addFilter = search.value; draw(); });
    draw();
  }

  function summaryOf(b) {
    var p = b.props || {};
    var s = p.text || p.title || p.name || p.label || p.glyphs || p.html || p.left || p.code || '';
    if (!s && p.items && p.items[0]) s = p.items[0].title || p.items[0].label || p.items[0].text || '';
    return String(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48);
  }

  var dragIds = null;
  function panelLayers(p) {
    p.appendChild(section('Layers', 'Drag to reorder. Ctrl- or Shift-click to pick several.'));
    if (!doc.blocks.length) {
      p.appendChild(h('p', { class: 'p-empty', text: 'No blocks yet. Add one, or start from a template.' }));
      return;
    }
    var rows = h('div', { class: 'layers' });
    doc.blocks.forEach(function (b, i) {
      var d = B.types[b.type];
      var row = h('div', { class: 'layer' + (sel.indexOf(b.id) !== -1 ? ' on' : ''), draggable: 'true', 'data-id': b.id },
        h('span', { class: 'layer-grip', text: '⠿' }),
        h('span', { class: 'layer-icon', text: d.icon }),
        h('span', { class: 'layer-text' }, h('span', { class: 'layer-name', text: d.name }), h('span', { class: 'layer-sum', text: summaryOf(b) })),
        h('span', { class: 'layer-acts' },
          h('button', { class: 'icon-btn', title: 'Move up', text: '↑', disabled: i === 0, onclick: function (e) { e.stopPropagation(); sel = [b.id]; moveSelected(-1); } }),
          h('button', { class: 'icon-btn', title: 'Move down', text: '↓', disabled: i === doc.blocks.length - 1, onclick: function (e) { e.stopPropagation(); sel = [b.id]; moveSelected(1); } }),
          h('button', { class: 'icon-btn danger', title: 'Delete', text: '✕', onclick: function (e) { e.stopPropagation(); sel = [b.id]; removeSelected(); } })));
      row.addEventListener('click', function (e) {
        if (e.shiftKey && sel.length) {
          var a = indexOf(sel[sel.length - 1]), z = i, lo = Math.min(a, z), hi = Math.max(a, z);
          select(doc.blocks.slice(lo, hi + 1).map(function (x) { return x.id; }), true);
        } else if (e.ctrlKey || e.metaKey) {
          select(sel.indexOf(b.id) === -1 ? sel.concat([b.id]) : sel.filter(function (x) { return x !== b.id; }), true);
        } else select([b.id], true);
      });
      row.addEventListener('dragstart', function (e) {
        dragIds = sel.indexOf(b.id) !== -1 ? sel.slice() : [b.id];
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', b.id);
        row.classList.add('dragging');
      });
      row.addEventListener('dragend', function () { dragIds = null; row.classList.remove('dragging'); clearDrop(); });
      row.addEventListener('dragover', function (e) {
        if (!dragIds) return;
        e.preventDefault();
        var r = row.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
        clearDrop();
        row.classList.add(after ? 'drop-after' : 'drop-before');
      });
      row.addEventListener('drop', function (e) {
        if (!dragIds) return;
        e.preventDefault();
        var r = row.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
        var target = after ? (doc.blocks[i + 1] ? doc.blocks[i + 1].id : null) : b.id;
        var ids = dragIds;
        dragIds = null;
        clearDrop();
        moveTo(ids, target);
      });
      rows.appendChild(row);
    });
    function clearDrop() { rows.querySelectorAll('.drop-before,.drop-after').forEach(function (n) { n.classList.remove('drop-before', 'drop-after'); }); }
    p.appendChild(rows);
    if (sel.length) {
      p.appendChild(h('div', { class: 'p-actions' },
        h('button', { class: 'btn btn-sm', text: '❖ Save to library', onclick: saveSelectionAsChunk }),
        h('button', { class: 'btn btn-sm', text: '⧉ Duplicate', onclick: duplicateSelected }),
        h('button', { class: 'btn btn-sm danger', text: 'Delete', onclick: removeSelected })));
    }
  }

  function swatches(themeId, extra) {
    var t = Object.assign({}, TH.theme(themeId), extra || {});
    return h('span', { class: 'swatches' }, [t.bg, t.surface, t.accent, t.accent2, t.text].map(function (c) { return h('span', { style: { background: c } }); }));
  }

  function panelTemplates(p) {
    p.appendChild(section('Templates', 'Each one opens as a new bio — the one you have open is kept under My bios.'));
    function card(t, mine) {
      return h('div', { class: 'tpl' },
        h('button', { class: 'tpl-main', onclick: function () { startFrom(t); } },
          swatches(t.theme && t.theme.preset, t.theme),
          h('span', { class: 'tpl-name', text: t.name }),
          h('span', { class: 'tpl-blurb', text: t.blurb || '' }),
          h('span', { class: 'tpl-icons', text: (t.blocks || []).slice(0, 12).map(function (b) { return (B.types[b.type] || {}).icon || ''; }).join(' ') })),
        mine ? h('button', { class: 'icon-btn danger tpl-del', title: 'Delete this template', text: '✕', onclick: function () {
          U.sure('Delete the template "' + t.name + '"? Bios made from it are not affected.', { ok: 'Delete', danger: true }).then(function (y) { if (y) { LIB.removeTemplate(t.id); drawPanel(); } });
        } }) : null);
    }
    var mine = LIB.data().templates;
    if (mine.length) {
      p.appendChild(h('div', { class: 'p-group', text: 'Yours' }));
      mine.forEach(function (t) { p.appendChild(card(t, true)); });
      p.appendChild(h('div', { class: 'p-group', text: 'Built in' }));
    }
    TPL.list.forEach(function (t) { p.appendChild(card(t)); });
    p.appendChild(h('div', { class: 'p-actions' },
      h('button', { class: 'btn btn-sm', text: '＋ Save this bio as a template', onclick: saveAsTemplate })));
  }

  function startFrom(t) {
    open(docFrom(t, t.id === 'blank' ? 'Untitled bio' : t.name + ' bio'));
    ui.tab = doc.blocks.length ? 'layers' : 'add';
    drawPanel();
    toast('New bio from "' + t.name + '". Your previous bio is under My bios.', 'ok');
  }

  function saveAsTemplate() {
    U.ask('Save as a template', { value: doc.name, ok: 'Save', note: 'Keeps this layout, its colours and its text, so a new bio can start from it.' }).then(function (name) {
      if (name == null) return;
      LIB.addTemplate(doc, name.trim() || doc.name);
      toast('Saved as a template. It\'s at the top of Templates.', 'ok');
      if (ui.tab === 'templates') drawPanel();
    });
  }

  function panelLibrary(p) {
    p.appendChild(section('Library', 'Shared by all your bios, and saved as one file to back up or move to another device.'));
    p.appendChild(h('div', { class: 'p-actions' },
      h('button', { class: 'btn btn-sm', text: '⭳ Export library', onclick: function () { U.download('janitor-bio-library.json', LIB.libraryFile(), 'application/json'); } }),
      h('button', { class: 'btn btn-sm', text: '⭱ Import', onclick: importFile })));

    // Variables
    var used = B.usedVars(doc);
    p.appendChild(h('div', { class: 'p-group', text: 'Variables' }));
    p.appendChild(h('p', { class: 'p-note', html: 'Write <code>[[discord]]</code> anywhere — a button link, a sentence — and it becomes the value below. Change a value once and every bio that uses it changes.' }));
    var vars = h('div', { class: 'vars' });
    LIB.data().variables.forEach(function (v) {
      var name = h('input', { type: 'text', class: 'var-name', value: v.name, spellcheck: 'false', title: 'Variable name' });
      var val = h('input', { type: 'text', class: 'var-val', value: v.value || '', placeholder: v.note || 'value', spellcheck: 'false' });
      name.addEventListener('change', function () {
        var old = v.name, nn = LIB.cleanName(name.value);
        if (!nn || nn === old) { name.value = old; return; }
        if (!LIB.renameVar(old, nn)) { name.value = old; toast('There is already a variable called ' + nn + '.', 'warn'); return; }
        // Rename its uses in this bio too, so nothing breaks.
        var re = new RegExp('\\[\\[\\s*' + old.replace(/[-\s]/g, '[-_ ]') + '\\s*\\]\\]', 'gi');
        var json = JSON.stringify(doc.blocks).replace(re, '[[' + nn + ']]');
        doc.blocks = JSON.parse(json);
        commit(null, { redraw: true });
      });
      val.addEventListener('input', function () { LIB.setVar(v.name, val.value); });
      vars.appendChild(h('div', { class: 'var' + (used.indexOf(v.name) !== -1 ? ' used' : '') },
        h('span', { class: 'var-br', text: '[[' }), name, h('span', { class: 'var-br', text: ']]' }), val,
        h('button', { class: 'icon-btn', title: 'Copy [[' + v.name + ']]', text: '⧉', onclick: function () { U.copy('[[' + v.name + ']]'); toast('[[' + v.name + ']] copied — paste it into any field'); } }),
        h('button', { class: 'icon-btn danger', title: 'Delete', text: '✕', onclick: function () {
          if (used.indexOf(v.name) === -1) { LIB.removeVar(v.name); return; }
          U.sure('This bio uses [[' + v.name + ']]. Delete it anyway? Those places will show "[[' + v.name + ']]" as plain text.', { ok: 'Delete', danger: true })
            .then(function (y) { if (y) LIB.removeVar(v.name); });
        } })));
    });
    p.appendChild(vars);
    p.appendChild(h('button', { class: 'btn btn-sm add-row', text: '+ Add variable', onclick: function () {
      U.ask('New variable', { placeholder: 'e.g. tiktok', ok: 'Add', note: 'A short name: letters, numbers and _. You\'ll write it as [[name]].' }).then(function (raw) {
        var n = LIB.cleanName(raw);
        if (!n) return;
        if (LIB.getVar(n)) { toast('There is already a variable called ' + n + '.', 'warn'); return; }
        LIB.setVar(n, '');
      });
    } }));

    // Chunks
    p.appendChild(h('div', { class: 'p-group', text: 'Saved chunks' }));
    var chunks = LIB.data().chunks;
    if (!chunks.length) p.appendChild(h('p', { class: 'p-empty', text: 'Nothing saved yet. Select one or more blocks and press "Save to library" — your Discord buttons, warning boxes, settings tables — then drop them into any bio.' }));
    chunks.forEach(function (c) {
      var more = h('button', { class: 'icon-btn', title: 'More', text: '⋯' });
      more.addEventListener('click', function () {
        F.menu(more, [
          { text: 'Rename', run: function () { U.ask('Rename chunk', { value: c.name, ok: 'Rename' }).then(function (n) { if (n && n.trim()) LIB.updateChunk(c.id, { name: n.trim() }); }); } },
          { text: 'Replace with the selected blocks', run: function () {
            var picked = selectedBlocks();
            if (!picked.length) { toast('Select the blocks to save first.', 'warn'); return; }
            LIB.updateChunk(c.id, { blocks: picked.map(function (b) { return { type: b.type, props: U.clone(b.props) }; }) });
            toast('Chunk updated.', 'ok');
          } },
          { text: 'Copy its HTML', run: function () {
            var tmp = Object.assign({}, doc, { blocks: c.blocks.map(function (b) { return B.create(b.type, b.props); }) });
            var out = B.render(tmp, { vars: LIB.varMap() });
            U.copy(out.blocks.map(function (o) { return o.html; }).join('\n'));
            toast('HTML copied (in this bio\'s colours).');
          } },
          { text: 'Export as a file', run: function () { U.download(U.slug(c.name) + '.chunk.json', LIB.libraryFile({ chunks: [c] }), 'application/json'); } },
          '-',
          { text: 'Delete', danger: true, run: function () { U.sure('Delete "' + c.name + '" from your library?', { ok: 'Delete', danger: true }).then(function (y) { if (y) LIB.removeChunk(c.id); }); } }
        ]);
      });
      p.appendChild(h('div', { class: 'chunk' },
        h('div', { class: 'chunk-text' }, h('span', { class: 'chunk-name', text: c.name }),
          h('span', { class: 'chunk-icons', text: c.blocks.map(function (b) { return (B.types[b.type] || {}).icon || '?'; }).join(' ') + '  · ' + c.blocks.length + ' block' + (c.blocks.length === 1 ? '' : 's') })),
        h('button', { class: 'btn btn-sm', text: 'Insert', onclick: function () { insert(c.blocks, c.name); } }),
        more));
    });
  }

  function panelStyle(p) {
    p.appendChild(section('Style', 'The whole bio: colours, fonts, background. Blocks follow it unless you give them their own colour.'));
    var t = B.resolveTheme(doc);
    p.appendChild(h('div', { class: 'p-group', text: 'Theme' }));
    p.appendChild(h('div', { class: 'themes' }, TH.list.map(function (th) {
      return h('button', { class: 'theme' + (doc.theme.preset === th.id ? ' on' : ''), onclick: function () {
        doc.theme = { preset: th.id };
        commit(null, { redraw: true });
      } }, swatches(th.id), h('span', { text: th.name }));
    })));

    function themeField(def) {
      return F.field(def, doc.theme[def.key] || '', { theme: TH.theme(doc.theme.preset), set: function (v, structural) {
        if (v === '' || v == null) delete doc.theme[def.key]; else doc.theme[def.key] = v;
        commit('theme.' + def.key, { redraw: !!structural, layers: false });
      } });
    }
    p.appendChild(h('div', { class: 'p-group', text: 'Colours' }));
    var grid = h('div', { class: 'color-grid' });
    [['bg', 'Background'], ['surface', 'Cards'], ['text', 'Text'], ['muted', 'Faint text'], ['accent', 'Accent'], ['accent2', 'Second accent'], ['border', 'Borders']].forEach(function (c) {
      grid.appendChild(themeField({ key: c[0], type: 'color', label: c[1], theme: c[0] }));
    });
    p.appendChild(grid);
    p.appendChild(h('div', { class: 'p-group', text: 'Fonts' }));
    p.appendChild(themeField({ key: 'font', type: 'font', label: 'Text' }));
    p.appendChild(themeField({ key: 'headingFont', type: 'font', label: 'Headings' }));

    function pageField(def) {
      return F.field(def, doc.page[def.key], { theme: t, set: function (v, structural) {
        doc.page[def.key] = v;
        commit('page.' + def.key, { redraw: !!structural, layers: false });
      } });
    }
    p.appendChild(h('div', { class: 'p-group', text: 'Background' }));
    p.appendChild(pageField({ key: 'bg', type: 'select', label: 'Behind the bio', options: [['solid', 'Theme colour'], ['gradient', 'Gradient'], ['image', 'A picture'], ['none', 'Nothing (Janitor\'s own)']] }));
    if (doc.page.bg === 'image') {
      p.appendChild(pageField({ key: 'image', type: 'image', label: 'Picture' }));
      p.appendChild(pageField({ key: 'shade', type: 'range', label: 'Darken it', min: 0, max: 95, unit: '%' }));
    }
    if (doc.page.bg !== 'none') {
      p.appendChild(pageField({ key: 'padding', type: 'range', label: 'Padding', min: 0, max: 48, unit: 'px' }));
      p.appendChild(pageField({ key: 'radius', type: 'range', label: 'Roundness', min: 0, max: 40, unit: 'px' }));
      p.appendChild(pageField({ key: 'border', type: 'toggle', label: 'Border' }));
    }
    p.appendChild(pageField({ key: 'gap', type: 'range', label: 'Space between blocks', min: 0, max: 48, unit: 'px' }));

    p.appendChild(h('div', { class: 'p-group', text: 'Preview only' }));
    p.appendChild(h('p', { class: 'p-note', text: 'Fills in the page around the bio so the preview looks like your bot. None of this goes into the HTML.' }));
    function metaField(def) {
      return F.field(def, doc.meta[def.key], { theme: t, set: function (v) {
        doc.meta[def.key] = v;
        sendMeta();
        commit('meta.' + def.key, { layers: false });
      } });
    }
    p.appendChild(metaField({ key: 'name', type: 'text', label: 'Bot name' }));
    p.appendChild(metaField({ key: 'avatar', type: 'image', label: 'Bot picture' }));
    p.appendChild(metaField({ key: 'creator', type: 'text', label: 'Your username' }));
    p.appendChild(metaField({ key: 'tags', type: 'text', label: 'Tags (comma separated)' }));
  }

  function panelHelp(p) {
    p.appendChild(section('How it works'));
    p.appendChild(h('div', { class: 'help', html: [
      '<p><b>1. Start.</b> Pick a template, or add blocks one by one from <b>Add</b>.</p>',
      '<p><b>2. Edit.</b> Click a block in the preview to select it; its settings open on the right. Double-click text in the preview to type straight into it.</p>',
      '<p><b>3. Reuse.</b> Put links you use everywhere — Discord, your preset, your profile — in <b>Library → Variables</b> and write <code>[[discord]]</code> instead of the link. Save blocks you reuse as <b>chunks</b>.</p>',
      '<p><b>4. Publish.</b> Press <b>Copy HTML</b> and paste it into your bot\'s <i>Description</i> on JanitorAI.</p>',
      '<h3>What Janitor allows</h3>',
      '<p>Janitor keeps inline styles on ordinary tags, so every block here is built that way. It removes <code>&lt;style&gt;</code>, scripts, inline <code>&lt;svg&gt;</code>, <code>position: absolute</code> and hover effects; YouTube embeds don\'t play (use a Link card), and links to <code>#sections</code> reload the page. The preview applies the same rules, and <b>Checks</b> lists anything that would be removed.</p>',
      '<p>Pictures: upload them in Janitor\'s Media Library (or any image host) and paste the link. Audio and video need a direct link to an .mp3 / .mp4 file.</p>',
      '<p>Fonts: only fonts already on the reader\'s device. The ones marked <i>(iOS)</i> show on iPhones and Macs only.</p>',
      '<h3>Your work</h3>',
      '<p>Everything saves in this browser as you go. <b>Export → Save bio file</b> and <b>Library → Export library</b> make files you can back up or open on another device.</p>',
      '<h3>Keys</h3>',
      '<p><kbd>Ctrl</kbd>+<kbd>Z</kbd> undo · <kbd>Ctrl</kbd>+<kbd>Y</kbd> redo · <kbd>Del</kbd> delete block · <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicate · <kbd>Alt</kbd>+<kbd>↑</kbd>/<kbd>↓</kbd> move · <kbd>Esc</kbd> deselect</p>'
    ].join('') }));
  }

  // --- inspector ----------------------------------------------------------------

  function drawInspector() {
    var box = $('inspector');
    var active = document.activeElement;
    if (active && box.contains(active) && (active.isContentEditable || /INPUT|TEXTAREA/.test(active.tagName)) && active.type !== 'range' && active.type !== 'checkbox' && box.dataset.for === sel.join(',')) {
      return;    // the creator is typing here; leave the controls alone
    }
    var keep = box.dataset.for === sel.join(',') ? box.scrollTop : 0;
    box.innerHTML = '';
    box.dataset.for = sel.join(',');
    if (sel.length === 0) { inspectorEmpty(box); return; }
    if (sel.length > 1) {
      box.appendChild(h('div', { class: 'i-head' }, h('span', { class: 'i-icon', text: '▤' }), h('span', { class: 'i-title', text: sel.length + ' blocks selected' })));
      box.appendChild(h('div', { class: 'i-actions' },
        h('button', { class: 'btn btn-sm', text: '❖ Save to library', onclick: saveSelectionAsChunk }),
        h('button', { class: 'btn btn-sm', text: '⧉ Duplicate', onclick: duplicateSelected }),
        h('button', { class: 'btn btn-sm', text: '↑', title: 'Move up', onclick: function () { moveSelected(-1); } }),
        h('button', { class: 'btn btn-sm', text: '↓', title: 'Move down', onclick: function () { moveSelected(1); } }),
        h('button', { class: 'btn btn-sm danger', text: 'Delete', onclick: removeSelected })));
      box.appendChild(h('p', { class: 'p-note', text: 'Saving several blocks as one chunk keeps them together — a heading with its text and buttons, say.' }));
      return;
    }
    var b = blockById(sel[0]);
    var def = B.types[b.type];
    var p = Object.assign({}, def.defaults, b.props);
    var t = B.resolveTheme(doc);
    box.appendChild(h('div', { class: 'i-head' },
      h('span', { class: 'i-icon', text: def.icon }),
      h('span', { class: 'i-title', text: def.name }),
      h('button', { class: 'icon-btn', title: 'Deselect (Esc)', text: '✕', onclick: function () { select([]); } })));
    box.appendChild(h('p', { class: 'i-blurb', text: def.blurb }));
    box.appendChild(h('div', { class: 'i-actions' },
      h('button', { class: 'btn btn-sm', text: '❖ Save to library', title: 'Keep this block to reuse in other bios', onclick: saveSelectionAsChunk }),
      h('button', { class: 'btn btn-sm', text: '⧉', title: 'Duplicate (Ctrl+D)', onclick: duplicateSelected }),
      h('button', { class: 'btn btn-sm', text: '↑', title: 'Move up (Alt+↑)', onclick: function () { moveSelected(-1); } }),
      h('button', { class: 'btn btn-sm', text: '↓', title: 'Move down (Alt+↓)', onclick: function () { moveSelected(1); } }),
      h('button', { class: 'btn btn-sm danger', text: '🗑', title: 'Delete (Del)', onclick: removeSelected })));
    var fields = h('div', { class: 'fields' });
    def.fields.forEach(function (f) {
      if (f.show && !f.show(p)) return;
      fields.appendChild(F.field(f, p[f.key], {
        theme: t,
        set: function (v, structural) {
          b.props[f.key] = v;
          if (structural) { commit(null); drawInspector(); }
          else commit(b.id + '.' + f.key);
        }
      }));
    });
    box.appendChild(fields);
    var own = last.issues.filter(function (x) { return x.id === b.id; });
    if (own.length) {
      box.appendChild(h('div', { class: 'p-group', text: 'Checks' }));
      own.forEach(function (x) { box.appendChild(h('div', { class: 'issue issue-' + x.level, text: x.text })); });
    }
    box.scrollTop = keep;
  }

  function inspectorEmpty(box) {
    var n = doc.blocks.length;
    box.appendChild(h('div', { class: 'i-head' }, h('span', { class: 'i-icon', text: '✦' }), h('span', { class: 'i-title', text: 'Nothing selected' })));
    box.appendChild(h('div', { class: 'help', html: n
      ? '<p>Click a block in the preview, or in <b>Layers</b>, to change it.</p><p>Double-click any text in the preview to type into it.</p><p>When you\'re happy, press <b>Copy HTML</b> and paste it into your bot\'s description on Janitor.</p>'
      : '<p>This bio is empty.</p><p>Open <b>Templates</b> for a finished layout to rewrite, or <b>Add</b> blocks one at a time.</p>' }));
    box.appendChild(h('div', { class: 'i-actions' },
      h('button', { class: 'btn btn-sm', text: '▦ Templates', onclick: function () { ui.tab = 'templates'; drawPanel(); } }),
      h('button', { class: 'btn btn-sm', text: '◐ Style', onclick: function () { ui.tab = 'style'; drawPanel(); } })));
  }

  // --- checks ----------------------------------------------------------------

  function drawChecks() {
    var box = $('checks');
    var real = last.issues;
    $('check-count').textContent = real.length;
    $('check-count').className = 'pill' + (real.some(function (x) { return x.level === 'strip'; }) ? ' pill-bad' : real.length ? ' pill-warn' : ' pill-ok');
    box.innerHTML = '';
    if (!real.length) { box.appendChild(h('p', { class: 'p-empty', text: 'Nothing to fix. Janitor will show this bio as you see it.' })); return; }
    var order = { strip: 0, todo: 1, advisory: 2 };
    real.slice().sort(function (a, b) { return order[a.level] - order[b.level]; }).forEach(function (x) {
      var blk = x.id && blockById(x.id);
      box.appendChild(h('button', { class: 'issue issue-' + x.level, onclick: function () { if (blk) select([blk.id], true); } },
        h('span', { class: 'issue-tag', text: { strip: 'Removed', todo: 'To do', advisory: 'Note' }[x.level] }),
        blk ? h('span', { class: 'issue-block', text: B.types[blk.type].name + (summaryOf(blk) ? ' · ' + summaryOf(blk).slice(0, 24) : '') }) : null,
        h('span', { text: x.text })));
    });
    if (sel.length === 1 && document.activeElement && !$('inspector').contains(document.activeElement)) drawInspector();
  }

  // --- import / export -----------------------------------------------------------

  function copyHtml(compact) {
    if (!doc.blocks.length) { toast('The bio is empty — nothing to copy yet.', 'warn'); return; }
    var out = B.render(doc, { vars: LIB.varMap(), compact: !!compact });
    U.copy(out.html).then(function () {
      var missing = B.usedVars(doc).filter(function (n) { return !LIB.varMap()[n]; });
      if (missing.length) toast('Copied — but ' + missing.map(function (n) { return '[[' + n + ']]'; }).join(', ') + ' ' + (missing.length === 1 ? 'has' : 'have') + ' no value yet (Library → Variables).', 'warn');
      else toast('Copied! Paste it into your bot\'s Description on JanitorAI.', 'ok');
    }, function () { toast('Couldn\'t reach the clipboard — copy it from the HTML tab below instead.', 'warn'); });
  }

  function exportMenu(anchor) {
    F.menu(anchor, [
      { text: 'Copy HTML', hint: 'for Janitor', run: function () { copyHtml(false); } },
      { text: 'Copy HTML, compact', hint: 'no line breaks', run: function () { copyHtml(true); } },
      { text: 'Download as .html', run: function () {
        var out = B.render(doc, { vars: LIB.varMap() });
        U.download(U.slug(doc.name) + '.html', out.html, 'text/html');
      } },
      '-',
      { text: 'Save bio file (.json)', hint: 'to open again here', run: function () { U.download(U.slug(doc.name) + '.bio.json', LIB.bioFile(doc), 'application/json'); } },
      { text: 'Export library (.json)', hint: 'variables + chunks', run: function () { U.download('janitor-bio-library.json', LIB.libraryFile(), 'application/json'); } },
      { text: 'Save as my template', run: saveAsTemplate }
    ]);
  }

  function importMenu(anchor) {
    F.menu(anchor, [
      { text: 'Open a file…', hint: '.json or .html', run: importFile },
      { text: 'Paste existing HTML…', hint: 'from an old bio', run: pasteHtml }
    ]);
  }

  function importFile() {
    U.pickFile('.json,.html,.htm,.txt').then(function (f) {
      if (!f) return;
      if (/\.(html?|txt)$/i.test(f.name) || /^\s*</.test(f.text)) { importHtml(f.text, f.name.replace(/\.[^.]+$/, '')); return; }
      try {
        var r = LIB.importText(f.text);
        if (r.kind === 'bio') {
          var d = r.doc;
          if (LIB.bios.load(d.id)) d.id = U.uid('d');      // never overwrite a bio you already have
          open(d);
          toast('Opened "' + d.name + '".', 'ok');
        } else {
          var a = r.added;
          toast('Library merged: ' + a.variables + ' variables, ' + a.chunks + ' chunks, ' + a.templates + ' templates added' + (a.kept ? ' (' + a.kept + ' of your values kept)' : '') + '.', 'ok');
          drawPanel();
        }
      } catch (e) { toast(e.message || 'That file couldn\'t be read.', 'warn'); }
    });
  }

  function pasteHtml() {
    var ta = h('textarea', { class: 'code', rows: 12, placeholder: 'Paste the HTML of a description here…' });
    U.modal('Paste existing HTML', h('div', null,
      h('p', { class: 'p-note', text: 'Each top-level piece becomes a Custom HTML block you can reorder, restyle by hand, or delete. The preview shows what Janitor keeps.' }), ta), [
      { text: 'Cancel', cancel: true },
      { text: 'Add to this bio', run: function () { importHtml(ta.value, null, true); } },
      { text: 'Open as a new bio', primary: true, run: function () { importHtml(ta.value, 'Imported bio'); } }
    ]);
    setTimeout(function () { ta.focus(); }, 30);
  }

  function importHtml(text, name, intoCurrent) {
    var tpl = document.createElement('template');
    tpl.innerHTML = String(text || '').replace(/^[\s\S]*<body[^>]*>|<\/body>[\s\S]*$/gi, '');
    var nodes = Array.prototype.slice.call(tpl.content.childNodes).filter(function (n) {
      return n.nodeType === 1 || (n.nodeType === 3 && n.textContent.trim());
    });
    // One plain wrapper around everything: split its children instead, so
    // there is something to reorder. A styled wrapper (a background, say) is
    // kept whole, or its look would be lost.
    if (nodes.length === 1 && nodes[0].nodeType === 1 && nodes[0].children.length > 1 && nodes[0].tagName === 'DIV' && !nodes[0].getAttribute('style')) nodes = Array.prototype.slice.call(nodes[0].childNodes).filter(function (n) {
      return n.nodeType === 1 || (n.nodeType === 3 && n.textContent.trim());
    });
    if (!nodes.length) { toast('No HTML found there.', 'warn'); return; }
    var blocks = nodes.map(function (n) {
      return { type: 'html', props: { code: n.nodeType === 1 ? n.outerHTML : '<p>' + U.esc(n.textContent.trim()) + '</p>' } };
    });
    if (intoCurrent) { insert(blocks, blocks.length + ' imported pieces'); return; }
    var d = docFrom({ theme: { preset: 'crimson' }, page: { bg: 'none' }, blocks: blocks }, name || 'Imported bio');
    open(d);
    toast('Imported ' + blocks.length + ' piece' + (blocks.length === 1 ? '' : 's') + '. Check the Checks tab for anything Janitor would remove.', 'ok');
  }

  function biosMenu(anchor) {
    var items = [{ label: 'Your bios' }];
    LIB.bios.list().slice(0, 30).forEach(function (x) {
      items.push({ text: (x.id === doc.id ? '● ' : '') + x.name, hint: new Date(x.updated).toLocaleDateString(), run: function () {
        if (x.id === doc.id) return;
        var d = LIB.bios.load(x.id);
        if (d) open(d); else toast('That bio couldn\'t be loaded.', 'warn');
      } });
    });
    items.push('-');
    items.push({ text: 'New blank bio', run: function () { startFrom(TPL.list.filter(function (t) { return t.id === 'blank'; })[0]); } });
    items.push({ text: 'New from a template…', run: function () { ui.tab = 'templates'; drawPanel(); } });
    items.push({ text: 'Duplicate this bio', run: function () {
      var d = U.clone(doc); d.id = U.uid('d'); d.name = doc.name + ' (copy)'; open(d); toast('Duplicated.', 'ok');
    } });
    items.push({ text: 'Delete this bio', danger: true, run: function () {
      U.sure('Delete "' + doc.name + '" from this browser? This can\'t be undone — export it first if you want a copy.', { ok: 'Delete', danger: true }).then(function (y) {
        if (!y) return;
        LIB.bios.remove(doc.id);
        var rest = LIB.bios.list();
        var next = rest.length && LIB.bios.load(rest[0].id);
        open(next || docFrom(null, 'Untitled bio'));
      });
    } });
    F.menu(anchor, items);
  }

  // --- small UI pieces ---------------------------------------------------------

  function toast(text, kind) {
    var t = h('div', { class: 'toast' + (kind ? ' toast-' + kind : ''), text: text });
    $('toasts').appendChild(t);
    setTimeout(function () { t.classList.add('out'); }, kind === 'warn' ? 5200 : 2800);
    setTimeout(function () { t.remove(); }, kind === 'warn' ? 5600 : 3200);
  }


  // --- keys --------------------------------------------------------------------

  function onKey(k) {
    if (k.ctrl && (k.key === 'z' || k.key === 'Z')) { undo(k.shift ? 1 : -1); return true; }
    if (k.ctrl && (k.key === 'y' || k.key === 'Y')) { undo(1); return true; }
    if (k.ctrl && (k.key === 'd' || k.key === 'D')) { duplicateSelected(); return true; }
    if (k.alt && k.key === 'ArrowUp') { moveSelected(-1); return true; }
    if (k.alt && k.key === 'ArrowDown') { moveSelected(1); return true; }
    if (k.key === 'Delete' || k.key === 'Backspace') { if (sel.length) { removeSelected(); return true; } }
    if (k.key === 'Escape') { if (sel.length) { select([]); return true; } }
    return false;
  }

  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (t && (t.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(t.tagName))) {
      if (e.key === 'Escape') t.blur();
      return;
    }
    if (onKey({ key: e.key, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, alt: e.altKey })) e.preventDefault();
  });

  // --- wiring -----------------------------------------------------------------

  $('rail').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-tab]');
    if (!b) return;
    ui.tab = b.getAttribute('data-tab');
    drawPanel();
  });
  $('device').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-device]');
    if (!b) return;
    ui.device = b.getAttribute('data-device');
    localStorage.setItem('jbm.device', ui.device);
    layoutStage();
  });
  $('doc-name').addEventListener('input', function () { doc.name = $('doc-name').value || 'Untitled bio'; commit('name', { layers: false }); });
  $('btn-undo').addEventListener('click', function () { undo(-1); });
  $('btn-redo').addEventListener('click', function () { undo(1); });
  $('btn-copy').addEventListener('click', function () { copyHtml(false); });
  $('btn-export').addEventListener('click', function () { exportMenu($('btn-export')); });
  $('btn-import').addEventListener('click', function () { importMenu($('btn-import')); });
  $('btn-bios').addEventListener('click', function () { biosMenu($('btn-bios')); });
  $('opt-compact').addEventListener('change', refresh);
  document.querySelector('.dock-tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-dock]');
    if (!b) return;
    ui.dock = b.getAttribute('data-dock');
    document.querySelectorAll('.dock-tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
    $('code').hidden = ui.dock !== 'code';
    $('checks').hidden = ui.dock !== 'checks';
    $('dock').classList.remove('collapsed');
    setTimeout(layoutStage, 0);
  });
  $('dock-toggle').addEventListener('click', function () {
    $('dock').classList.toggle('collapsed');
    $('dock-toggle').textContent = $('dock').classList.contains('collapsed') ? '▴' : '▾';
    setTimeout(layoutStage, 0);
  });
  $('code').addEventListener('focus', function () { $('code').select(); });
  window.addEventListener('resize', layoutStage);

  // A variable changed in the Library: every [[token]] in the preview follows.
  LIB.on(function () {
    refresh();
    if (ui.tab === 'library' || ui.tab === 'add' || ui.tab === 'templates') {
      var a = document.activeElement;
      if (!(a && $('panel').contains(a) && /INPUT|TEXTAREA/.test(a.tagName))) drawPanel();
    }
  });

  // --- start ------------------------------------------------------------------

  (function boot() {
    var cur = LIB.bios.current();
    var d = cur && LIB.bios.load(cur);
    if (!d) {
      var list = LIB.bios.list();
      d = list.length ? LIB.bios.load(list[0].id) : null;
    }
    if (!d) {
      d = docFrom(TPL.list[0], 'My first bio');
      ui.tab = 'templates';
    }
    open(d);
    layoutStage();
    // The frame may have finished loading before this script ran.
    try {
      var w = $('frame').contentWindow;
      if (w && w.JBMFrame && !frame.ready) window.JBM.frame('ready');
    } catch (e) { /* file:// — see README */ }
  })();
})();
