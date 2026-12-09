/* Everything that is kept between visits, in localStorage.
 *
 *   jbm.library.v1  variables, saved chunks and the creator's own templates:
 *                   shared by every bio, because they are what a creator
 *                   reuses from one bot to the next
 *   jbm.bios.v1     the list of bios (id, name, updated)
 *   jbm.bio.<id>    one bio
 *   jbm.current     the bio that was open last
 *
 * Files: one format for everything that leaves the app, told apart by
 * "kind" — a library (or any part of one: a single chunk is a library with
 * one chunk in it) or a bio. Importing a library merges; nothing is removed.
 */
(function () {
  'use strict';

  var U = window.JBU;
  var LIB_KEY = 'jbm.library.v1', BIOS_KEY = 'jbm.bios.v1', CUR_KEY = 'jbm.current';
  var listeners = [];

  function read(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function write(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { console.warn('save failed', e); return false; }
  }

  var lib = read(LIB_KEY, null) || {
    // Seeded with the links most bios end up needing, empty, so the first
    // template a newcomer opens already shows where they go.
    variables: [
      { name: 'discord', value: '', note: 'Your Discord invite link' },
      { name: 'preset', value: '', note: 'The preset you recommend' },
      { name: 'profile', value: '', note: 'Your Janitor profile link' },
      { name: 'kofi', value: '', note: 'Ko-fi or tip jar' }
    ],
    chunks: [],
    templates: []
  };
  lib.variables = lib.variables || [];
  lib.chunks = lib.chunks || [];
  lib.templates = lib.templates || [];

  function changed() {
    write(LIB_KEY, lib);
    listeners.forEach(function (fn) { fn(); });
  }

  function cleanName(n) { return String(n || '').trim().toLowerCase().replace(/[^\w -]/g, '').replace(/\s+/g, '_').slice(0, 40); }

  // name -> value, for rendering.
  function varMap() {
    var m = {};
    lib.variables.forEach(function (v) { if (v.name) m[v.name.toLowerCase()] = v.value || ''; });
    return m;
  }
  function getVar(name) {
    name = cleanName(name);
    for (var i = 0; i < lib.variables.length; i++) if (lib.variables[i].name === name) return lib.variables[i];
    return null;
  }
  function setVar(name, value, note) {
    name = cleanName(name);
    if (!name) return null;
    var v = getVar(name);
    if (!v) { v = { name: name, value: '', note: '' }; lib.variables.push(v); }
    if (value != null) v.value = value;
    if (note != null) v.note = note;
    changed();
    return v;
  }
  function renameVar(oldName, newName) {
    var v = getVar(oldName), n = cleanName(newName);
    if (!v || !n || (n !== v.name && getVar(n))) return false;
    v.name = n;
    changed();
    return true;
  }
  function removeVar(name) {
    lib.variables = lib.variables.filter(function (v) { return v.name !== name; });
    changed();
  }
  // Make sure every variable a bio uses exists, so the Library lists it with
  // an empty value to fill in rather than leaving a mystery [[token]].
  function ensureVars(names) {
    var added = false;
    names.forEach(function (n) {
      if (!getVar(n)) { lib.variables.push({ name: cleanName(n), value: '', note: '' }); added = true; }
    });
    if (added) changed();
  }

  // Chunks keep blocks without ids; each insert gets fresh ones.
  function strip(blocks) { return blocks.map(function (b) { return { type: b.type, props: U.clone(b.props) }; }); }

  function addChunk(name, blocks) {
    var c = { id: U.uid('c'), name: name || 'Untitled chunk', blocks: strip(blocks), created: Date.now() };
    lib.chunks.unshift(c);
    changed();
    return c;
  }
  function updateChunk(id, patch) {
    lib.chunks.forEach(function (c) { if (c.id === id) Object.assign(c, patch); });
    changed();
  }
  function removeChunk(id) { lib.chunks = lib.chunks.filter(function (c) { return c.id !== id; }); changed(); }

  function addTemplate(doc, name) {
    var t = { id: U.uid('t'), name: name || doc.name || 'My template', blurb: 'Saved ' + new Date().toLocaleDateString(),
      theme: U.clone(doc.theme), page: U.clone(doc.page), blocks: strip(doc.blocks), mine: true };
    lib.templates.unshift(t);
    changed();
    return t;
  }
  function removeTemplate(id) { lib.templates = lib.templates.filter(function (t) { return t.id !== id; }); changed(); }

  // --- files ----------------------------------------------------------------

  function libraryFile(only) {
    return JSON.stringify({
      kind: 'janitor-bio-library', version: 1, exported: new Date().toISOString(),
      variables: only ? (only.variables || []) : lib.variables,
      chunks: only ? (only.chunks || []) : lib.chunks,
      templates: only ? (only.templates || []) : lib.templates
    }, null, 2);
  }

  function bioFile(doc) {
    var vars = {};
    var m = varMap();
    window.JBM_BLOCKS.usedVars(doc).forEach(function (n) { if (m[n]) vars[n] = m[n]; });
    return JSON.stringify({ kind: 'janitor-bio', version: 1, exported: new Date().toISOString(), doc: doc, variables: vars }, null, 2);
  }

  /* -> { kind: 'library', added: {...} } | { kind: 'bio', doc } | throws */
  function importText(text) {
    var data = JSON.parse(text);
    if (data && data.kind === 'janitor-bio' && data.doc) {
      if (data.variables) Object.keys(data.variables).forEach(function (k) {
        var v = getVar(k);
        if (!v || !v.value) setVar(k, data.variables[k]);
      });
      return { kind: 'bio', doc: data.doc };
    }
    if (data && data.kind === 'janitor-bio-library') {
      var n = { variables: 0, chunks: 0, templates: 0, kept: 0 };
      (data.variables || []).forEach(function (v) {
        var cur = getVar(v.name);
        if (!cur) { lib.variables.push({ name: cleanName(v.name), value: v.value || '', note: v.note || '' }); n.variables++; }
        else if (!cur.value && v.value) { cur.value = v.value; n.variables++; }
        else if (cur.value !== v.value) n.kept++;     // yours wins; the file can't overwrite a value you set
      });
      (data.chunks || []).forEach(function (c) {
        if (lib.chunks.some(function (x) { return x.id === c.id; })) return;
        lib.chunks.push({ id: c.id || U.uid('c'), name: c.name || 'Imported chunk', blocks: c.blocks || [], created: c.created || Date.now() });
        n.chunks++;
      });
      (data.templates || []).forEach(function (t) {
        if (lib.templates.some(function (x) { return x.id === t.id; })) return;
        t.mine = true;
        lib.templates.push(t);
        n.templates++;
      });
      changed();
      return { kind: 'library', added: n };
    }
    throw new Error('This file isn\'t a bio or a library from this app.');
  }

  // --- bios -----------------------------------------------------------------

  var bios = {
    list: function () { return read(BIOS_KEY, []); },
    load: function (id) { return read('jbm.bio.' + id, null); },
    save: function (doc) {
      var list = bios.list().filter(function (x) { return x.id !== doc.id; });
      list.unshift({ id: doc.id, name: doc.name || 'Untitled bio', updated: Date.now() });
      var ok = write('jbm.bio.' + doc.id, doc) && write(BIOS_KEY, list);
      write(CUR_KEY, doc.id);
      return ok;
    },
    remove: function (id) {
      write(BIOS_KEY, bios.list().filter(function (x) { return x.id !== id; }));
      try { localStorage.removeItem('jbm.bio.' + id); } catch (e) { /* ignore */ }
    },
    current: function () { return read(CUR_KEY, null); }
  };

  window.JBM_LIB = {
    data: function () { return lib; },
    on: function (fn) { listeners.push(fn); },
    varMap: varMap, getVar: getVar, setVar: setVar, renameVar: renameVar, removeVar: removeVar, ensureVars: ensureVars, cleanName: cleanName,
    addChunk: addChunk, updateChunk: updateChunk, removeChunk: removeChunk,
    addTemplate: addTemplate, removeTemplate: removeTemplate,
    libraryFile: libraryFile, bioFile: bioFile, importText: importText,
    bios: bios
  };
})();
