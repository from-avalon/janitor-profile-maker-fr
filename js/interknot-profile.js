/*
 * Inter-Knot: a whole game interface in place of the page, in the manner of
 * Zenless Zone Zero. A lobby with a character on the wallpaper and a dock of
 * screens; the profile; a file per character with story, gallery and squad; a
 * community feed; an inbox; an events board; and Signal Search, where a pull
 * tunes a wall of televisions and brings a character out on stage.
 *
 * What is the design's own, and the same on every profile: the interface, its
 * icons, the tower of televisions and its recording (FILM), the stage, the
 * odds and the timing. What is the creator's: characters, avatar, friends,
 * links, posts and messages. An imported profile is enough for all of it; a
 * field left empty is written from what the import does know.
 *
 * Pictures. An import brings one picture per character, a framed avatar. That
 * is a *photo*: it is shown as a card, over itself out of focus. Give a
 * character Stage art of its own and it is taken for a cut-out and stands in
 * the room; give it Hover art and that is the room.
 *
 * State is one :target key per screen, read with :has() from the column. The
 * markup holds each character's cards once (`deck`), and a draw only says
 * which of them to show.
 */
(function (global) {
  'use strict';

  var MAX_FILES = 40;
  var STABLE = 4;          // the everyone channel's number, whatever comes before it

  // The recording of the television wall: 128 frames on four sheets.
  var FILM = [
    'https://ella.janitorai.com/media-approved/5G0CFZ4GrJj5qcXj_EuDv.webp',
    'https://ella.janitorai.com/media-approved/WZtxWsl2ojlr8zkzGoTgM.webp',
    'https://ella.janitorai.com/media-approved/ddi-9CMrDdcEAKTPH3MVg.webp',
    'https://ella.janitorai.com/media-approved/tjO9WQElqNkR35tVoQpsT.webp'
  ];

  // The ten screens on the recording's last frame (504 × 224), centre first:
  // x, y, width, height, turn, skew, tilt. A light sits on each.
  var SCREENS = [
    [251, 101, 59, 40, -4, 7, 0], [221, 16, 31, 19, -23, -8, -3],
    [257, 38, 37, 17, 16, 13, 1], [198, 72, 34, 26, -11, -25, -7],
    [278, 63, 42, 34, 6, 9, 3], [139, 121, 29, 34, -9, -10, -6],
    [341, 122, 19, 32, -5, 16, 10], [106, 166, 40, 33, 3, -6, 0],
    [183, 152, 70, 58, 0, -2, 0], [376, 169, 31, 33, 1, 10, 0]
  ];

  var STAMPS = ['TEST', 'PROJECT', 'HERO', 'TRIAL', 'FM'];
  var MOODS = ['petals', 'snow', 'embers'];
  var STACK = '.profile-info-stack';
  // Tags that say who may play, not what the story is.
  var DULL = /^(oc|male|female|non-binary|anypov|fempov|malepov|smut|limitless|limited|multiple|multiple characters|switch|dominant|dominant character|submissive|dead dove)$/i;

  // ------------------------------------------------------------------ text

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function lines(value) { return esc(String(value || '').trim()).replace(/\s*\r?\n\s*/g, '<br>'); }
  function usable(src) { return global.JaiHardcode.usable(src); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* Struck-out letters, emoji and rules drawn in characters: decoration in a
   * bot's name, noise on a name plate. */
  function plain(value) {
    return String(value || '')
      .replace(/\S[\u0335-\u0338]/g, '').replace(/[\u0300-\u036f]/g, '')
      .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ' ')
      .replace(/\ufe0f|\u200d/g, '').replace(/[\u2500-\u27bf\u3164\u200b\u200c\u200e\u200f\u2060]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  function clip(value, max) {
    var text = plain(value);
    if (text.length <= max) return text;
    return text.slice(0, max).replace(/\s+\S*$/, '').replace(/[\s,;:.\-–—]+$/, '') + '…';
  }

  /* A callsign for the name plates: what comes before the first divider, cut
   * at a word. The creator's own (`ikName`) is better, and wins. */
  function callsign(f) {
    if (f.ikName) return f.ikName;
    var whole = plain(f.name).replace(/["“”«»*]/g, '').trim();
    var first = whole.split(/\s+[-–—~/•]\s+|\s*[|:(,[]\s*/).filter(Boolean)[0] || whole;
    if (first.length <= 14) return first;
    var out = '';
    first.split(' ').some(function (word) {
      var next = out ? out + ' ' + word : word;
      if (out && next.length > 14) return true;
      out = next;
      return false;
    });
    var tidy = out.replace(/(\s+(a|an|and|at|for|her|his|in|is|my|of|on|the|to|with|you|your))+$/i, '');
    return (tidy || out).slice(0, 16);
  }

  function hash(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  /* "1.8k" and "224k" as numbers. */
  function count(text) {
    var m = /([\d.,]+)\s*([km]?)/i.exec(String(text || ''));
    if (!m) return 0;
    return (parseFloat(m[1].replace(/,/g, '')) || 0) * ({ k: 1e3, m: 1e6 }[m[2].toLowerCase()] || 1);
  }

  // ------------------------------------------------------------- characters

  function roster(files) { return files.slice(0, MAX_FILES); }

  function isPhoto(f) { return !usable(f.art) || f.art === f.portrait; }

  /*
   * S, A or B for each character. By hand it is the shared `rarity` (5 and 6
   * stars are S, 4 is A, 3 is B); otherwise by where they stand in chats: the
   * top few, then two fifths of the rest. There is always an S, because the
   * exclusive channels are theirs, and never so many that a draw of ten could
   * not be filled from the others.
   */
  function ranks(list) {
    var order = list.map(function (f, i) { return { i: i, n: count(f.chats) }; })
      .sort(function (a, b) { return b.n - a.n || a.i - b.i; });
    var top = Math.max(1, Math.min(4, list.length - 10));
    var next = top + Math.ceil((list.length - top) * 0.4);
    var of = [];
    order.forEach(function (row, at) {
      var star = parseInt(list[row.i].rarity, 10);
      of[row.i] = star >= 5 ? 'S' : star === 4 ? 'A' : star === 3 ? 'B' : at < top ? 'S' : at < next ? 'A' : 'B';
    });
    if (order.length && of.indexOf('S') === -1) of[order[0].i] = 'S';
    function tier(letter) {
      return order.filter(function (row) { return of[row.i] === letter; }).map(function (row) { return row.i; });
    }
    return { S: tier('S'), A: tier('A'), B: tier('B'), of: of, order: order.map(function (row) { return row.i; }) };
  }

  /* Whose turn at the front: featured characters in their order, then the rest
   * by chats. A list of names typed by the creator goes ahead of both. */
  function leads(list, names, order, wanted) {
    var out = [];
    function add(i) { if (i >= 0 && out.indexOf(i) === -1) out.push(i); }
    String(wanted || '').split(',').forEach(function (name) { add(find(list, names, name)); });
    list.forEach(function (f, i) { if (f.featured) add(i); });
    order.forEach(add);
    return out;
  }

  /* A character by callsign, or by part of the bot's name. */
  function find(list, names, wanted) {
    var want = String(wanted || '').trim().toLowerCase();
    if (!want) return -1;
    var lower = names.map(function (n) { return n.toLowerCase(); });
    var at = lower.indexOf(want);
    if (at !== -1) return at;
    for (var i = 0; i < list.length; i++) if (list[i].name.toLowerCase().indexOf(want) !== -1) return i;
    return -1;
  }

  /* Where a character belongs: said by the creator, or the creator-made tag
   * most of the roster shares, or the first tag that says
   * something about the story. */
  function factions(list) {
    var shared = {};
    list.forEach(function (f) { f.tags.forEach(function (t) { shared[t.toLowerCase()] = (shared[t.toLowerCase()] || 0) + 1; }); });
    return list.map(function (f) {
      if (f.ikGroup) return f.ikGroup;
      var tags = f.tags.map(function (t) { return global.JaiTags.label(t); });
      var own = tags.filter(function (t) {
        return global.JaiTags.isLinkable(t) && global.JaiTags.idOf(t) == null && !DULL.test(t) && !/\d|pov$|user/i.test(t) && shared[t.toLowerCase()] > 1;
      }).sort(function (a, b) { return shared[b.toLowerCase()] - shared[a.toLowerCase()]; })[0];
      var known = tags.filter(function (t) { return global.JaiTags.idOf(t) != null && !DULL.test(t); })[0];
      var name = own || known || 'New Eridu';
      return name.charAt(0).toUpperCase() + name.slice(1);
    });
  }

  /* Blocks typed one to a line, with "> …" lines under each: posts with their
   * replies, conversations with their messages. */
  function threads(text) {
    var out = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var row = line.trim();
      if (!row) return;
      if (row.charAt(0) === '>') {
        if (out.length) out[out.length - 1].under.push(row.slice(1).trim());
        return;
      }
      out.push({ parts: row.split('|').map(function (p) { return p.trim(); }), under: [] });
    });
    return out;
  }

  // --------------------------------------------------------------- the draw

  function take(from, start, n) {
    var out = [];
    for (var i = 0; i < Math.min(n, from.length); i++) out.push(from[(start + i) % from.length]);
    return out;
  }

  /* An exclusive channel has its own S and a hand of the others. */
  function poolFor(tiers, n, head) {
    if (n === STABLE) return { S: tiers.S, A: tiers.A, B: tiers.B };
    return { S: [head], A: take(tiers.A, 3 * n, 3), B: take(tiers.B, 5 * n, 10) };
  }

  /* Ten different characters, or as many as there are: from the ninth hand on
   * one of them is an S, and there is always an A when the roster has one. A
   * roster with nobody below S deals those. */
  function pack(pool, k, everyone) {
    var cards = k >= 9 && pool.S.length ? [pool.S[(k - 9) % pool.S.length]] : [];
    function add(ids) { ids.forEach(function (i) { if (cards.length < 10 && cards.indexOf(i) === -1) cards.push(i); }); }
    add(take(pool.A, k, k % 2 ? 2 : 1));
    add(take(pool.B, k * 3, 10));
    add(pool.A);
    add(everyone);
    if (!cards.length) add(pool.S);
    return cards;
  }

  /* The draw is a clock: the button is a stack of links and only one is
   * visible at a time, each for its share of the cycle. 1% S, 14% A, 85% B. */
  function windows(pool, ten) {
    var slots = [];
    if (ten) {
      for (var i = 0; i < 9; i++) slots.push({ id: i, weight: 10 });
      var gold = pool.S.map(function (_, s) { return { id: 9 + s, weight: 10 / pool.S.length }; });
      Array.prototype.splice.apply(slots, [4, 0].concat(gold));
    } else {
      [[pool.B, 85], [pool.A, 14], [pool.S, 1]].forEach(function (share) {
        share[0].forEach(function (id, n) {
          slots.push({ id: id, weight: share[1] / share[0].length, at: (n + 0.5) / share[0].length });
        });
      });
      // Spread out, so two presses a moment apart seldom land on neighbours.
      slots.sort(function (a, b) { return a.at - b.at; });
    }
    var total = slots.reduce(function (sum, s) { return sum + s.weight; }, 0);
    slots.forEach(function (s) { s.weight = s.weight * 100 / total; });
    return slots;
  }

  function clockCss(name, slots, seconds) {
    var cursor = 0;
    return slots.map(function (slot, i) {
      var start = Number(cursor.toFixed(6));
      cursor += slot.weight;
      var from = start ? '0%{visibility:hidden}' + start + '%' : '0%';
      var end = i === slots.length - 1 ? '' : Number(cursor.toFixed(6)) + '%{visibility:hidden}';
      return '@keyframes z' + name + i + '{' + from + '{visibility:visible}' + end + '}.' + name +
        ' a:nth-of-type(' + (i + 1) + '){animation:z' + name + i + ' ' + seconds + 's steps(1) infinite}';
    }).join('\n');
  }

  // ----------------------------------------------------------------- markup

  function div(cls, body) { return '<div class="' + cls + '">' + body + '</div>'; }
  function span(cls, body) { return '<span' + (cls ? ' class="' + cls + '"' : '') + '>' + body + '</span>'; }
  function join(items, render) { return items.map(render).join(''); }

  /* A link, or the same thing unlinked when there is nowhere to go: friends
   * and characters are allowed to have no address. */
  function link(to, cls, body, title) {
    var attrs = (cls ? ' class="' + cls + '"' : '') + (title ? ' title="' + esc(title) + '"' : '');
    if (!to) return '<span' + attrs + '>' + body + '</span>';
    return '<a' + attrs + ' href="' + esc(to) + '">' + body + '</a>';
  }

  /* A picture, or a plate with the initial where there is none. */
  function img(src, cls, alt) {
    var c = 'zz-img' + (cls ? ' ' + cls : '');
    if (!usable(src)) return '<span class="' + c + ' zz-blank">' + esc((plain(alt) || '?').charAt(0).toUpperCase()) + '</span>';
    return '<img class="' + c + '" src="' + esc(src) + '" alt="' + esc(alt || '') + '">';
  }

  /* The place behind a character: their own scene, or their picture out of
   * focus. `thumb` is a small one, where the picture itself is the point. */
  function scene(f, cls, thumb) {
    if (usable(f.hover)) return img(f.hover, cls, f.name);
    return img(f.art, cls + (thumb ? ' ik-face' : ' ik-soft'), f.name);
  }

  /*
   * Everything at once: the markup, and the rules that depend on who is in it.
   * markup() and css() each take their half.
   */
  function build(files, o) {
    var list = roster(files);
    var rules = [];
    var keys = [];
    var identity = o.identity || {};
    var names = list.map(callsign);
    var groups = factions(list);
    var tiers = ranks(list);
    var front = leads(list, names, tiers.order, '');
    var walls = leads(list, names, tiers.order, o.ikWalls).slice(0, 5);
    var username = String(identity.username || o.username || 'Proxy').replace(/^@/, '');
    var total = Math.max(list.length, count(identity.characterCount));
    var mascot = o.fpMascot || identity.avatar;

    function key(id, group) {
      keys.push('<span class="zz-key zz-k-' + group + '" id="zz-' + id + '"></span>');
      return STACK + ':has(#zz-' + id + ':target)';
    }
    function agent(i) { return '#zz-agent-' + i; }
    function rank(i) { return span('zz-rank zz-' + tiers.of[i], tiers.of[i]); }
    function title(i) { return esc(clip(list[i].name, 72)); }
    function face(i, cls) { return img(list[i].portrait, cls, names[i]); }
    // Copy the creator wrote, not another design's placeholder for it.
    function written(name) { var v = o[name]; return v && v !== global.JaiHardcode.defaults[name] ? v : ''; }
    /* The line under a name: the tagline, the bot's whole name where the plate
     * holds only its start, or a tag that is not already the faction. */
    function sub(i, max) {
      var f = list[i];
      var full = plain(f.name);
      var tag = f.tags.map(function (t) { return global.JaiTags.label(t); }).filter(function (t) {
        return !DULL.test(t) && t.toLowerCase() !== groups[i].toLowerCase() && !/\d|pov$|user/i.test(t);
      })[0];
      return esc(clip(f.tagline || (full.toLowerCase() !== names[i].toLowerCase() ? full : tag || (f.chats ? f.chats + ' chats' : groups[i])), max));
    }
    function line(i, max) { return clip(list[i].quote || list[i].description || list[i].summary || list[i].name, max); }
    function chat(i) { return list[i].link ? link(list[i].link, 'zz-btn zz-gold', 'Start Chat <b>›</b>') : ''; }
    function size(text) { return text.length > 13 ? ' ik-xlong' : text.length > 8 ? ' ik-long' : ''; }

    key('home', 'home');
    key('friends', 'friends');
    key('index', 'index');

    // ---- the frame

    var tabs = div('zz-tabs', link('#zz-lobby', 'zz-t-lobby', 'Menu') + link('#zz-home', 'zz-t-home', 'Profile') +
      link(agent(0), 'zz-t-agent', 'Agents') + link('#zz-channel-0', 'zz-t-search', 'Signal Search') +
      link('#zz-feed', 'zz-t-feed', 'Inter-Knot') + link('#zz-friends', 'zz-t-friends', 'Friends'));
    var paper = div('zz-paper', '<b>ZENLESS</b><b>ZONE ZERO</b><b>NEW ERIDU</b><b>ZENLESS</b>');
    rules.push('.pp-uc-avatar-container:before{content:"' + total + '"}');

    // ---- the profile

    var uid = o.ikUid || ('0000000' + hash(username).toString(16)).slice(-8).toUpperCase();
    var lineup = front.slice(0, 6);
    var shots = div('zz-shots', join(lineup, function (i, n) {
      var f = list[i];
      if (n) rules.push(STACK + ':has(.zz-pick-' + i + ':is(:hover,:focus-visible)) .zz-shot-' + i + '{opacity:1;transform:scale(1)}');
      return div('zz-shot zz-shot-' + i, scene(f, 'zz-setting') + face(i, 'zz-close' + (isPhoto(f) ? ' ik-photo' : '')) +
        span('zz-caption', esc(line(i, 110))));
    }));
    var home = div('zz-top', div('zz-uid', '<b>UID</b> ' + esc(uid)) + link('#zz-index', 'zz-index-btn', 'Characters <b>' + total + '</b>')) +
      shots + div('zz-title', esc(clip(o.ikTitle || written('aboutTitle') || 'Proxy', 34))) +
      div('zz-row', join(lineup, function (i, n) {
        return link(agent(i), 'zz-pick zz-pick-' + i, span('zz-frame', face(i, 'zz-cover') + span('zz-foot', esc(names[i]))) +
          (n ? '' : span('zz-new', 'NEW!')), list[i].name);
      }));

    // ---- friends and links

    var friends = (o.friends || []).filter(function (f) { return f && String(f.name || '').trim(); });
    var socials = (o.socials || []).filter(function (s) { return s && usable(s.link); });
    var about = [written('aboutBody'), written('creatorNotes')].filter(function (t) { return String(t || '').trim(); }).map(lines).join('<br><br>');
    var buddies = div('zz-friends zz-panel', div('zz-bio', img(mascot, 'zz-mascot', username) + '<h2>Proxy Info</h2>' +
      div('zz-body', about || 'This Proxy has not written an introduction yet.') +
      (socials.length ? div('zz-social', join(socials, function (s) {
        return link(s.link, 'zz-btn', esc(s.label || s.link.replace(/^(https?:)?\/\/(www\.)?/i, '').split('/')[0]) + ' ↗');
      })) : '')) +
      (!friends.length ? '' : div('zz-buddies', '<h2>My Friends <b>' + friends.length + '</b></h2>' + div('zz-contacts', join(friends, function (f) {
        return link(usable(f.link) ? f.link : '', 'zz-person', img(f.image, '', f.name) + esc(f.name) + (usable(f.link) ? '<b>›</b>' : ''), f.note);
      })))));

    // ---- the lobby

    key('lobby', 'lobby');
    var backdrops = join(walls, function (i, n) {
      var f = list[i];
      var mood = MOODS.indexOf(f.ikMood) !== -1 ? f.ikMood : MOODS[n % MOODS.length];
      var state = n ? key('wall-' + n, 'lobby') : '';
      if (n) rules.push(state + ' .ik-shot-' + n + '{display:block}' + state + ' .ik-switch-' + n + '{outline-color:#ffef00;transform:translateY(-4px)}');
      // On a phone the cut-out is fitted by its own rule, so only wider pages are resized.
      var zoom = parseFloat(f.ikZoom);
      if (zoom >= 40 && zoom <= 250 && !isPhoto(f)) rules.push('@media(min-width:701px){.ik-shot-' + n + ' .ik-art{height:' + Math.round(1.57 * zoom) + '%}}');
      return div('ik-shot ik-shot-' + n + ' ik-mood-' + mood, scene(f, 'ik-place') + div('ik-light', '') +
        img(f.art, 'ik-art' + (isPhoto(f) ? ' ik-photo' : ''), names[i]) + div('ik-fx', '<i></i><i></i><i></i><i></i><i></i><i></i>') +
        link(agent(i), 'ik-caption' + size(names[i]), div('ik-location', '<i></i>' + esc(clip(groups[i], 22))) + '<h2>' + esc(names[i]) + '</h2>' +
          div('ik-tag', sub(i, 30)) + '<b>›</b>', 'View ' + names[i]));
    });
    var switches = div('ik-walls', join(walls, function (i, n) {
      return link(n ? '#zz-wall-' + n : '#zz-lobby', 'ik-switch ik-switch-' + n, face(i, ''), 'Wallpaper · ' + names[i]);
    }));
    // The strip scrolls through five and starts over on the first three.
    var ads = [0, 1, 2, 3, 4].map(function (n) { return front[n % front.length]; });
    var strip = div('ik-events', '<h3>EVENTS</h3>' + div('ik-reel', div('ik-tape', join(ads.concat(ads.slice(0, 3)), function (i, n) {
      return link(agent(i), 'ik-ad ik-ad-' + (n % 5), scene(list[i], '', true) + '<b>' + esc(names[i]) + '</b><span>' + sub(i, 34) + '</span>', list[i].name);
    }))) + link('#zz-events', 'ik-all', 'All Events ›'));
    var dock = div('ik-dock', join([
      ['id', 'Profile', '#zz-home'], ['friends', 'Friends', '#zz-friends'], ['mail', 'Messages', '#zz-mail', '!'],
      ['news', 'Events', '#zz-events'], ['globe', 'Inter-Knot', '#zz-feed', 'NEW!'], ['grid', 'Characters', '#zz-index'],
      ['planet', 'Agents', agent(0)], ['tv', 'Signal Search', '#zz-channel-0', 'NEW!']
    ], function (d) {
      return link(d[2], 'ik-launch', span('ik-icon ik-' + d[0], '<i></i><b></b>') + '<strong>' + d[1] + '</strong>' + (d[3] ? span('ik-flag', d[3]) : ''));
    }));
    var lobby = div('ik-start',
      link('#zz-home', 'ik-proxy', img(identity.avatar, '', username) + span('ik-level', total + '<small>AGENTS</small>') + '<i></i>', 'Personal Homepage') +
      div('ik-stage', backdrops + switches + strip) + dock +
      link('#zz-lobby', 'ik-boot', div('ik-ear', '<b></b>') + img(mascot, 'ik-pet', username) + '<b>INTER-KNOT</b><i></i>'));

    // ---- a file for every character

    var files_ = join(list, function (f, i) {
      var team = f.members || [];
      var states = ['agent-' + i, 'story-' + i, 'gallery-' + i].concat(team.map(function (_, k) { return 'squad-' + i + '-' + k; }));
      states.forEach(function (id) { key(id, 'agent'); });
      var state = STACK + ':has(:is(' + states.map(function (id) { return '#zz-' + id; }).join(',') + '):target)';
      rules.push(state + ' .zz-file-' + i + '{display:flex}' + state + ' .zz-mini-' + i +
        '{border-color:#ffeb00;z-index:2;background:#f9b000;transform:scale(1.04)}' + state + ' .zz-mini-' + i + ' .zz-foot{background:#ffeb00;color:#080808}');
      var tags = f.tags.map(function (t) { return global.JaiTags.label(t); })
        .filter(function (t) { return !/^(limitless|limited|oc)$/i.test(t); }).slice(0, 6);
      var squad = join(team, function (m, k) {
        var on = STACK + ':has(#zz-squad-' + i + '-' + k + ':target)';
        rules.push(on + ' .ik-member-' + i + '-' + k + '{display:flex}' + on + ' .ik-unit-' + i + '-' + k + '{outline:3px solid #ffeb00}');
        return div('ik-member ik-member-' + i + '-' + k, img(m.art || f.art, 'ik-unit-art', m.name) +
          div('ik-bio', '<h2>' + esc(m.name) + '</h2>' + (m.title ? '<h3>' + esc(m.title) + '</h3>' : '') + (m.line ? div('zz-body', esc(m.line)) : '')));
      });
      var picks = team.length ? div('ik-picks', join(team, function (m, k) {
        return link('#zz-squad-' + i + '-' + k, 'ik-unit-' + i + '-' + k, img(m.chibi || m.art, '', m.name), m.name);
      })) : '';
      var pictures = [f.art, f.portrait, f.hover, f.chibi].concat(team.map(function (m) { return m.art; }))
        .filter(function (src, n, all) { return usable(src) && all.indexOf(src) === n; });
      var gallery = div('ik-gallery', join(pictures, function (src, k) { return link(src, '', img(src, '', names[i] + ' • ' + (k + 1)) + '<b>↗</b>'); }));
      var stats = [f.chats && esc(f.chats) + ' chats', f.tokens && esc(f.tokens) + ' tokens'].filter(Boolean).join(' <b>•</b> ');
      var base = div('ik-base' + size(names[i]), div('ik-id', span('ik-seal ik-seal-' + (hash(groups[i]) % 4), '<b></b>') +
          span('', esc(clip(groups[i], 24)) + '<small>' + rank(i) + ' No. ' + pad(i + 1) + '</small>')) +
        '<h2>' + esc(names[i]) + '</h2><h3>' + title(i) + '</h3>' + (tags.length ? div('zz-tags', join(tags, function (t) { return span('', esc(t)); })) : '') +
        (stats ? div('zz-stats', stats) : ''));
      var story = div('ik-story', '<h3>' + title(i) + '</h3>' + div('zz-body', esc(clip(f.summary || f.description || line(i, 400), 520))));
      return div('zz-file zz-file-' + i, scene(f, 'zz-setting') + div('zz-figure' + (isPhoto(f) ? ' zz-photo' : ''), img(f.art, '', names[i])) + squad +
        div('zz-brief', base + story + gallery + picks + chat(i)) +
        div('ik-subtabs', join(['Base', 'Story', 'Gallery'], function (word, k) { return link('#zz-' + states[k], 'ik-sub-' + k, word); })));
    });
    var agents = div('zz-agents zz-panel', files_ + div('zz-guide', link('#zz-index', 'zz-btn', 'Character List <b>›</b>') +
      div('zz-rail', join(list, function (f, i) {
        return link(agent(i), 'zz-mini zz-mini-' + i, face(i, 'zz-cover') + span('zz-foot', rank(i) + span('ik-cut', esc(names[i]))), f.name);
      }))));

    // ---- Inter-Knot, Messages, Events

    /* Whoever a post or a reply is signed by: a character, the creator, or a
     * name that is only a name. */
    function person(who) {
      var i = find(list, names, who);
      if (i !== -1) return link(agent(i), 'ik-who', face(i, '') + esc(names[i]));
      var mine = !who || who.replace(/^@/, '').toLowerCase() === username.toLowerCase();
      return link(mine ? '#zz-home' : '', 'ik-who', img(mine ? identity.avatar : '', '', who || username) + esc(who || username));
    }
    var posts = threads(o.ikPosts).map(function (t) {
      return { who: t.parts[0], title: t.parts[1] || t.parts[0], body: t.parts.slice(2).join(' | '), at: find(list, names, t.parts[0]),
        replies: t.under.map(function (r) { var p = r.split('|'); return { who: p[0].trim(), text: p.slice(1).join('|').trim() }; }) };
    }).concat((o.sections || []).filter(function (s) { return s && (s.title || s.body); }).map(function (s) {
      return { who: '', title: s.title || clip(s.body, 40), body: s.body, at: -1, replies: [] };
    }));
    front.forEach(function (i) {
      if (posts.length >= 5 || posts.some(function (p) { return p.at === i; })) return;
      posts.push({ who: names[i], title: plain(list[i].name), body: list[i].summary || list[i].description || '', at: i, replies: [], auto: true });
    });
    posts = posts.slice(0, 12);
    key('feed', 'feed');
    var entries = join(posts, function (p, n) {
      var i = p.at === -1 ? front[n % front.length] : p.at;
      return link('#zz-post-' + n, 'ik-entry', scene(list[i], 'ik-thumbnail', true) +
        (n && p.at !== -1 && usable(list[i].hover) && !isPhoto(list[i]) ? face(i, 'ik-author') : '') +
        span('ik-copy', '<b>' + esc(clip(p.title, 60)) + '</b><small>@' + esc(p.who || username) + '　 ● ' +
          (p.auto && list[i].chats ? esc(list[i].chats) + ' chats' : p.replies.length + ' replies') + '</small>'));
    });
    var pages = join(posts, function (p, n) {
      var on = key('post-' + n, 'feed');
      rules.push(on + ' .ik-post-' + n + '{display:flex}');
      return div('ik-post ik-post-' + n, link('#zz-feed', 'ik-back', '‹ All posts') + person(p.who) + '<h2>' + esc(plain(p.title)) + '</h2>' +
        (p.body ? div('zz-body', lines(p.body)) : '') +
        (p.at === -1 ? '' : link(agent(p.at), 'ik-attached', scene(list[p.at], '', true) + span('', title(p.at) + ' ›'))) +
        (p.replies.length ? div('ik-comments', join(p.replies, function (r) { return div('ik-reply', person(r.who) + div('zz-body', esc(r.text))); })) : '') +
        (p.at === -1 ? '' : link(agent(p.at), 'zz-btn zz-gold', 'View Agent ›')));
    });

    var inbox = threads(o.ikMessages).map(function (t) {
      return { at: find(list, names, t.parts[0]), subject: t.parts[1] || '', says: t.under };
    }).filter(function (m) { return m.at !== -1 && m.says.length; });
    // Nothing written: each says their own opening line, a sentence to a bubble.
    if (!inbox.length) {
      inbox = walls.slice(0, 4).map(function (i) {
        var said = [list[i].quote, list[i].description].filter(Boolean).map(plain).filter(function (t, n, all) { return t && all.indexOf(t) === n; }).join(' ');
        var bits = (clip(said || list[i].name, 300).match(/[^.!?…]+[.!?…]*["”']?\s*/g) || [said || list[i].name]).map(function (t) { return t.trim(); })
          .filter(function (t) { return /[a-z0-9\u00c0-\uffff]/i.test(t); });
        return { at: i, subject: '', says: bits.slice(0, 2).concat(bits.length > 2 ? [bits.slice(2).join(' ')] : []) };
      });
    }
    inbox = inbox.slice(0, 5);
    key('mail', 'mail');
    var senders = join(inbox, function (m, n) {
      var on = key('msg-' + n, 'mail');
      rules.push(on + ' .ik-thread-' + n + '{display:flex}' + on + ' .ik-from-' + n + '{background:#ffe500;color:#101010}');
      return link('#zz-msg-' + n, 'ik-from ik-from-' + n, face(m.at, '') + span('', esc(names[m.at]) + '<small>' + (m.subject ? esc(m.subject) : sub(m.at, 26)) + '</small>'));
    });
    var talks = join(inbox, function (m, n) {
      return div('ik-thread ik-thread-' + n, scene(list[m.at], 'ik-chat-bg') + person(names[m.at]) +
        join(m.says, function (s) { return div('ik-bubble', esc(s)); }) + chat(m.at));
    });

    key('events', 'events');
    function head(big, small) { return div('ik-head', '<h2>' + big + '</h2><small>' + small + '</small>' + link('#zz-lobby', 'zz-btn', '‹ Menu')); }
    var network = div('ik-network zz-panel',
      div('ik-social', head('Inter-Knot', 'New Eridu  /  Community') + div('ik-feed', entries) + pages) +
      div('ik-mail', head('Messages', 'Agent inbox') + div('ik-mailbox', div('ik-inbox', senders) + talks)) +
      div('ik-board', head('Events', 'Featured stories') + div('ik-notices', join(front.slice(0, 5), function (i, n) {
        return link(agent(i), 'ik-notice', scene(list[i], '', true) + span('', '<small>FILE ' + pad(n + 1) + '</small><b>' + esc(names[i]) + '</b>' + sub(i, 60)));
      }))));

    // ---- Signal Search

    // The everyone channel shows whoever is not on a channel already, lobby first.
    var others = walls.concat(front).filter(function (i) { return tiers.S.slice(0, 4).indexOf(i) === -1; }).concat(front);
    var channels = tiers.S.slice(0, 4).map(function (i, n) {
      return { n: n, kind: 'Exclusive', name: names[i], title: clip(list[i].tagline || plain(list[i].name), 40), i: i, line: [i], pool: poolFor(tiers, n, i) };
    });
    channels.push({ n: STABLE, kind: 'Stable', name: 'All Agents', title: 'All Frequencies', i: others[0], pool: poolFor(tiers, STABLE),
      line: others.filter(function (i, n, all) { return all.indexOf(i) === n; }).slice(0, 3) });
    var common = tiers.B.concat(tiers.A);
    var clocks = {};
    var pulls = [];
    var bands = div('zz-channels', join(channels, function (c) {
      return link('#zz-channel-' + c.n, 'zz-band zz-band-' + c.n, face(c.i, '') + span('', '<b>' + c.kind + '</b>' + esc(c.name)));
    }));
    var boards = join(channels, function (c) {
      var state = key('channel-' + c.n, 'search');
      rules.push(state + ' .zz-board-' + c.n + '{display:flex}' + state + ' .zz-band-' + c.n +
        '{background:#ffea00;color:#080808;transform:translateX(5%)}' + state + ' .zz-band-' + c.n + ' b{color:#7e4600}');
      var stable = c.n === STABLE;
      var f = list[c.i];
      function roll(ten) {
        var clock = windows(c.pool, ten);
        var name = 'clk' + (ten ? 'T' : 'H') + (stable ? 'all' : 'one');
        if (!clocks[name]) { rules.push(clockCss(name, clock, ten ? 4 : stable ? 40 : 16)); clocks[name] = true; }
        var word = ten ? pack(c.pool, 0, common).length + ' Signals' : 'Single Signal Search';
        return div('zz-spin ' + name + (ten ? ' zz-ten' : ''), '<i></i>' + word + join(clock, function (slot) {
          pulls.push({ ten: ten, c: c, k: slot.id });
          return link('#zz-' + (ten ? 'ten-' : 'hit-') + c.n + '-' + slot.id, '', '<span>' + word + '</span>');
        }));
      }
      var art = scene(f, 'zz-setting') + join(c.line, function (i, k) {
        return img(list[i].art, 'zz-star zz-star-' + k + (isPhoto(list[i]) ? ' ik-photo' : ''), names[i]);
      });
      var brand = div('ik-brand ik-brand-' + c.n, '<i></i><i></i><i></i><i></i><i></i><i></i>' + span('ik-stamp', STAMPS[c.n] + '  ' + pad(stable ? total : c.i + 1)));
      var preview = c.pool.A.concat(c.pool.B).slice(0, 3);
      return div('zz-board zz-board-' + c.n, div('zz-poster', art + brand +
          div('zz-rates' + (c.title.length > 16 ? ' ik-long' : ''), span('zz-role', c.kind + ' Channel') + '<h2>' + esc(c.title) + '</h2>' +
            div('zz-rate-text', stable ? 'All ' + list.length + ' agents in rotation' : 'Featured ' + rank(c.i) + ' ' + esc(names[c.i])) +
            (preview.length ? div('zz-previews', join(preview, function (i) { return link(agent(i), '', face(i, ''), names[i]); })) : '')) +
          link(agent(c.i), 'zz-name', rank(c.i) + esc(names[c.i]) + ' ›')) +
        div('zz-pulls', link(agent(c.i), 'zz-btn', 'Details') + roll(false) + roll(true)));
    });

    // Every character's result card once, for one card and for ten.
    var deck = join(list, function (f, i) { return link(agent(i), 'zz-win ik-w' + i, face(i, 'zz-cover') + rank(i) + span('zz-foot', span('ik-cut', esc(names[i])))); });
    var confirm = join(channels, function (c) { return link('#zz-channel-' + c.n, 'zz-btn ik-confirm ik-r' + c.n, 'Confirm'); });
    var start = join(list, function (f, i) { return f.link ? link(f.link, 'zz-btn zz-gold ik-chat ik-chat' + i, 'Start Chat <b>›</b>') : ''; });
    var results = div('zz-result ik-solo', '<h2>Search Results</h2>' + div('zz-wins zz-single', deck) + div('zz-actions', confirm + start)) +
      div('zz-result ik-many', '<h2>Search Results</h2>' + div('zz-wins', deck) + div('zz-actions', confirm));

    /*
     * A draw's key says all there is to know about it: which cards (dsN), which
     * televisions light violet or gold (vN, gN: the cards are sorted, so the
     * lights are too), who takes the stage, and how grand the stage is. The
     * second key is the same draw with the show skipped.
     */
    var skips = [];
    var staged = [];
    pulls.forEach(function (p) {
      var cards = p.ten ? pack(p.c.pool, p.k, common) : [p.k];
      var weight = { S: 0, A: 1, B: 2 };
      cards.sort(function (a, b) { return weight[tiers.of[a]] - weight[tiers.of[b]] || a - b; });
      var slot = 'ds' + skips.length;
      var lead = cards[0];
      var tier = tiers.of[lead];
      var group = 'search ' + slot + cards.map(function (i, at) {
        return tiers.of[i] === 'B' ? '' : (tiers.of[i] === 'S' ? ' g' : ' v') + at;
      }).join('') + ' take' + lead;
      var id = (p.ten ? 'ten-' : 'hit-') + p.c.n + '-' + p.k;
      if (tier !== 'B' && staged.indexOf(lead) === -1) staged.push(lead);
      key(id, group + (tier === 'S' ? '' : ' grade-' + tier.toLowerCase()));
      key(id + '-skip', group + ' fast');
      skips.push(link('#zz-' + id + '-skip', 'zz-skip ' + slot, 'Skip'));
      rules.push(STACK + ':has(.' + slot + ':target) :is(.zz-skip.' + slot + ',.enc' + lead + ',' +
        cards.map(function (i) { return '.ik-w' + i; }).join(',') + (p.ten ? '' : ',.ik-chat' + p.k) + '){display:flex}');
    });
    channels.forEach(function (c) {
      rules.push(STACK + ':has(:is([id^="zz-hit-' + c.n + '-"],[id^="zz-ten-' + c.n + '-"]):target) .ik-r' + c.n + '{display:flex}');
    });

    // The ten cards turn over best first.
    var gold = 0, rest = 0;
    list.forEach(function (f, i) {
      var wait = tiers.of[i] === 'S' ? gold++ * 0.045 : 0.38 + rest++ * 0.029;
      rules.push(STACK + ':has(.g0:target) .ik-many .ik-w' + i + '{animation-delay:' + (14.96 + wait).toFixed(3) + 's}');
      rules.push('.ik-many .ik-w' + i + '{animation-delay:' + (8.98 + wait).toFixed(3) + 's}');
    });

    var solo = join(staged, function (i) {
      var f = list[i];
      var rare = tiers.of[i] === 'S';
      if (rare) rules.push(STACK + ':has(.take' + i + ':target) .ik-many .ik-w' + i + '{order:-3;animation-delay:14.91s}');
      return div('enc enc' + i + (isPhoto(f) ? ' monitor' : '') + (rare ? ' rare' : ''),
        (rare ? div('location', scene(f, 'view')) : '') + img(f.art, 'actor', names[i]) +
        (rare ? div('splash' + size(names[i]), div('serial-line', '<b>S</b>' + span('serial', 'AGENT &nbsp; / &nbsp; ' + pad(i + 1))) + '<strong>' + esc(names[i]) + '</strong><i></i>') : '') +
        span('contract-name', esc(names[i])));
    });
    var cabinet = '<i></i><b></b><i></i><em></em>';
    var show = div('encore', div('proscenium', div('rafters', '<i></i>') + div('banner-pair', '<b>S</b><b>S</b>') +
        div('cabinet', cabinet) + div('cabinet mirror', cabinet) + div('runway', '') + div('truss', '<i></i><i></i>')) + div('burst', '') +
      div('insignia', '<b><i>SUPER</i><br>AGENT</b><span>特级代理人</span>') + div('insignia right', '<b>缔约达成</b><span>CONTRACTED</span>') +
      solo + div('dust', '<i></i><i></i>') + div('aperture', '<i></i><i></i>'));
    var tower = o.ikFilm === false || o.ikFilm === 'false'
      ? div('zz-crt', div('speaker-bank', '<i></i><i></i><i></i><i></i><i></i><i></i>') + div('lens', div('glass', div('reel', '<b>REC</b>'))) + div('cord', ''))
      : div('zz-film zz-hd', join(FILM, function (src) { return div('zz-strip', img(src)); }));
    var stage = div('zz-broadcast', div('rig', div('transport', tower) + join(SCREENS, function (s, n) { return div('tube tv' + n, div('phosphor', '<b></b>')); })));
    var search = div('zz-search zz-panel', bands + boards + results + stage + show + skips.join(''));

    return {
      html: [paper, div('zz-keys', keys.join('')), tabs, lobby, home, agents, search, network, buddies].join('\n'),
      css: rules.join('\n')
    };
  }

  function markup(files, o) { return files.length ? build(files, o).html : ''; }
  function css(files, o) { return files.length ? build(files, o).css : ''; }

  // ------------------------------------------------------------- stylesheet

  /* The lights on the recorded televisions, and the recording itself: frames
   * on a sheet, stepped through by moving it. The last frame is held. */
  function broadcast() {
    var out = [];
    function percent(n, of) { return (100 * n / of).toFixed(2) + '%'; }
    SCREENS.forEach(function (s, i) {
      var tv = '.tv' + i;
      out.push(tv + '{left:' + percent(s[0], 504) + ';top:' + percent(s[1], 224) + ';width:' + percent(s[2], 504) + ';height:' + percent(s[3], 224) +
        ';transform:rotate(' + s[4] + 'deg) skew(' + s[5] + 'deg,' + s[6] + 'deg);font-size:' + (s[3] / 40).toFixed(2) + 'em}');
      out.push(tv + ' .phosphor{animation-delay:' + (6.305 + i * 0.128).toFixed(3) + 's}');
      [['v', '#ffcffe,#d923f7 65%,#420583', '#f332ff', 'A'], ['g', '#ffe887,#ff8e00 65%,#7e2904', '#ffa41e', 'S']].forEach(function (lit) {
        var on = STACK + ':has(.' + lit[0] + i + ':target) ' + tv;
        out.push(on + ' .phosphor{background:radial-gradient(' + lit[1] + ');color:' + lit[2] + '}');
        out.push(on + ' b:before{content:"' + lit[3] + '"}');
      });
    });
    var frames = '';
    for (var n = 0; n < 32; n++) {
      frames += (n * 100 / 32) + '%{visibility:visible;transform:translate(' + (-(n % 4) * 100) + '%,' + (-Math.floor(n / 4) * 100) + '%)}';
    }
    out.push('@keyframes hd-tape{' + frames + '100%{visibility:visible;transform:translate(-300%,-700%)}}');
    return out;
  }

  var SHEET = [
    'html,body,.pp-page-background{background:#050505!important;color:#fff}',
    '.profile-background-effect-image,.profile-background-box-1,.profile-background-box-2,.profile-background-box-3{display:none!important}',
    'main,.profile-page-container,.profile-page-flex,.pp-uc-background,.profile-info-wrapper-box{',
    'margin:0!important;padding:0!important;max-width:none!important;min-width:0!important;width:100%!important;',
    'background:transparent!important;border:0!important;box-shadow:none!important;overflow:visible!important',
    '}',
    '.profile-page-flex{display:block!important;position:relative;z-index:1}',
    '.profile-info-wrapper-box{height:auto!important}',
    '.profile-info-stack{',
    'position:relative;z-index:0;display:grid!important;grid-template-columns:100%;gap:0!important;',
    'grid-template-rows:clamp(70px,6vw,104px) clamp(56px,5.2vw,88px) clamp(190px,17.1vw,316px) clamp(42px,3.1vw,62px) auto;',
    'width:93vw;max-width:1700px;margin:0 auto!important;padding:0 1.35vw 1.4vw!important;',
    'color:white;font:900 16px/1.12 "Arial Black",Arial,sans-serif;letter-spacing:-.035em;text-align:left',
    '}',
    '.pp-uc-about-me{display:contents!important}',
    '.pp-uc-about-me *{box-sizing:border-box;margin:0;padding:0;letter-spacing:inherit;line-height:inherit;font-family:inherit;color:inherit;font-weight:inherit;text-align:inherit}',
    '.pp-uc-about-me a,.pp-uc-about-me a:hover{color:inherit;text-decoration:none!important}',
    '.pp-uc-about-me a:focus-visible{outline:3px solid #fff;outline-offset:2px}',
    '.pp-uc-about-me .zz-img{display:block;border:0;border-radius:0;max-width:none;max-height:none;box-shadow:none;margin:0;object-fit:cover;pointer-events:none}',
    '.zz-keys,.zz-key{position:absolute;left:0;top:0;width:1px;height:1px;pointer-events:none}',
    '.zz-paper{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:-3;background:repeating-linear-gradient(43deg,#ffffff05 0 2px,transparent 2px 6px),#030303}',
    '.zz-paper b{position:relative;display:block;font:1000 25vw/.82 "Arial Black",Arial,sans-serif;letter-spacing:-.105em;white-space:nowrap;transform:translate(-10%,-20%) rotate(-13deg) skewX(-12deg);color:#181818;-webkit-text-stroke:1.3vw #181818}',
    '.zz-paper b:nth-child(even){left:-16%}',
    '.zz-paper:after,.zz-panel:before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(43deg,#0003 0 2px,transparent 2px 5px);pointer-events:none}',
    '.profile-info-stack:before{',
    'content:"";position:absolute;grid-area:2/1/6/2;inset:0 -1.35vw 0;z-index:-1;pointer-events:none;',
    'border:4px solid #080808;border-radius:clamp(24px,2vw,40px);',
    'background:radial-gradient(#0002 1px,transparent 1.2px) 0 0/4px 4px,linear-gradient(175deg,#373737,#222 19%,#030303 58%,#1c1c1c);',
    'box-shadow:0 0 0 3px #343434,0 0 0 6px black,inset 0 2px #555',
    '}',
    '.pp-top-bar-outer,.pp-top-bar{',
    'position:absolute!important;inset:0 0 auto!important;width:100%!important;height:clamp(70px,6vw,104px)!important;',
    'min-height:0!important;pointer-events:none;background:transparent!important;box-shadow:none!important;border:0!important',
    '}',
    '.pp-top-bar-outer{z-index:20!important}',
    '.pp-top-bar{display:flex!important;align-items:center!important;gap:1.4vw!important;padding:0 max(3.5vw,calc(50vw - 850px))!important;backdrop-filter:blur(0px)!important}',
    '.pp-top-bar-left,.pp-top-bar-right,.profile-top-bar-search-wrapper{pointer-events:auto;flex:0 0 auto!important;width:auto!important;margin:0!important}',
    '.pp-top-bar-right{margin-left:auto!important}',
    '.pp-top-bar-right>div{gap:10px!important}',
    '.pp-top-bar-tabs,.pp-top-bar-search-spacer-top,.pp-top-bar-search-spacer-bottom,.pp-top-bar-logo>*,.pp-top-bar-create-char>*,.pp-top-bar-search-right{display:none!important}',
    '.pp-top-bar .profile-top-bar-logo-box,.pp-top-bar .pp-top-bar-logo{display:flex!important;align-items:center;justify-content:center;width:clamp(55px,4.8vw,86px)!important;height:clamp(38px,3.25vw,58px)!important}',
    '.pp-top-bar .pp-top-bar-logo{border:4px solid #d32a05;border-radius:18px 35px 35px 40px;transform:skew(13deg);background:#070707;box-shadow:0 0 0 3px #080808}',
    '.pp-top-bar-logo:before{content:"";width:43%;height:60%;background:#da2d02;transform:skew(-13deg);clip-path:polygon(0 30%,41% 0,41% 18%,74% 18%,89% 25%,100% 44%,100% 73%,90% 91%,74% 100%,35% 100%,35% 76%,72% 76%,80% 68%,80% 52%,72% 43%,41% 43%,41% 59%)}',
    '.pp-top-bar-logo:hover{border-color:#ffeb00}',
    '.pp-top-bar-logo:hover:before{background:#ffeb00}',
    '.pp-top-bar .profile-top-bar-search-wrapper,.pp-top-bar .pp-top-bar-search-box{width:clamp(120px,14vw,250px)!important;min-width:0!important;max-width:none!important;position:relative!important;left:auto!important;transform:none!important}',
    '.pp-top-bar .pp-top-bar-search-input{border-radius:50px!important;background:#111!important;border:2px solid #3a3a3a!important;box-shadow:none!important;padding-right:4px!important}',
    '.pp-top-bar .pp-top-bar-search-input:focus-within{border-color:#ffeb00!important}',
    '.pp-top-bar .pp-top-bar-create-char,.pp-top-bar .pp-top-bar-notifications-button,.pp-top-bar .pp-top-bar-app-menu{',
    'display:flex;align-items:center;justify-content:center;box-sizing:border-box;color:white!important;width:38px!important;min-width:0!important;height:38px!important;min-height:0!important;padding:0!important;',
    'border:2px solid #444!important;border-radius:50%!important;box-shadow:0 0 0 2px #000!important;background:#111!important',
    '}',
    '.pp-top-bar .pp-top-bar-create-char:before{content:"+"!important;display:block!important;position:static!important;font:bold 24px/1 Arial;color:white!important;opacity:1!important;background:none!important;filter:none!important;width:auto!important;height:auto!important;z-index:auto!important}',
    '.pp-top-bar .pp-top-bar-create-char:after{display:none}',
    '.pp-top-bar .pp-top-bar-notifications-button svg{color:white!important}',
    '.pp-top-bar .pp-top-bar-app-menu img,.pp-top-bar .pp-top-bar-app-menu span,.pp-top-bar .pp-top-bar-app-menu div{border-radius:50%!important}',
    '.pp-top-bar .pp-top-bar-right :is(.pp-top-bar-app-menu,.pp-top-bar-create-char,.pp-top-bar-notifications-button):hover{border-color:#ffec00!important}',
    '.pp-top-bar-app-menu-list,.pp-top-bar-notifications-popover{background:#171717!important;border:2px solid #474747!important;border-radius:20px!important;color:white!important}',
    '.pp-top-bar-app-menu-list-item{color:#fafafa!important;background:transparent!important}',
    '.pp-top-bar-app-menu-list-item:hover{background:#333!important}',
    '.zz-tabs{',
    'grid-area:1/1;align-self:center;justify-self:end;margin-right:clamp(150px,11vw,210px);display:flex;',
    'width:57%;height:clamp(44px,3.5vw,63px);border-radius:60px;border:3px solid #373737;',
    'background:radial-gradient(#222 1px,transparent 1px) 0 0/4px 4px,#050505;box-shadow:0 0 0 3px black',
    '}',
    '.zz-tabs a{display:flex;position:relative;z-index:0;flex:1;align-items:center;justify-content:center;text-align:center;font-size:clamp(14px,1.37vw,25px);line-height:.94;font-style:italic;white-space:nowrap;-webkit-text-stroke:.02em;transition:transform .16s}',
    '.zz-tabs a:first-child{font-size:clamp(13px,1.18vw,22px)}',
    '.zz-tabs a:before{content:"";position:absolute;inset:-4px -2px;z-index:-1;border-radius:16px;transform:skewX(-22deg)}',
    '.zz-tabs a:first-child:before{border-radius:50px 20px 20px 50px}',
    '.zz-tabs a:last-child:before{border-radius:20px 50px 50px 20px}',
    '.zz-tabs a:hover{transform:scale(1.045);z-index:2}',
    '.zz-tabs a:hover:before{background:#383838}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-home):target)) .zz-t-home,',
    '.profile-info-stack:has(:is(.zz-k-agent,.zz-k-index):target) .zz-t-agent,',
    '.profile-info-stack:has(.zz-k-friends:target) .zz-t-friends,',
    '.profile-info-stack:has(.zz-k-search:target) .zz-t-search{color:#050505!important;z-index:1}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-home):target)) .zz-t-home:before,',
    '.profile-info-stack:has(:is(.zz-k-agent,.zz-k-index):target) .zz-t-agent:before,',
    '.profile-info-stack:has(.zz-k-friends:target) .zz-t-friends:before,',
    '.profile-info-stack:has(.zz-k-search:target) .zz-t-search:before{background:#ffe000}',
    '.zz-t-search:after,.zz-new{position:absolute;top:-10px;right:5%;font:italic 900 clamp(11px,.95vw,17px)/1 "Arial Black",Arial;color:#fff500;text-shadow:1px 2px #000,-1px -1px #000,1px -1px #000,-1px 1px #000;transform:rotate(-6deg);z-index:4}',
    '.zz-t-search:after{content:"NEW!"}',
    '.zz-top{grid-area:2/1;display:flex;align-items:center;justify-content:space-between;position:relative;z-index:0;padding:0 258px 0 .45vw}',
    '.zz-top:before{content:"INTER-KNOT";position:absolute;right:4%;bottom:-.28em;font-size:clamp(58px,6vw,110px);color:#ffffff0c;font-style:italic;letter-spacing:-.095em;z-index:-1}',
    '.zz-uid{background:#080808;border-radius:60px;padding:.32em 1.1em;font-size:clamp(14px,1.2vw,22px);box-shadow:0 2px 2px #fff2;letter-spacing:.01em}',
    '.zz-uid b{color:#aaa;margin-right:.5em}',
    '.zz-index-btn,.profile-info-stack-inner>button,.pp-uc-follow-button,.pp-uc-options-menu,.zz-btn,.zz-spin{',
    'display:inline-flex;align-items:center;justify-content:center;gap:.5em;padding:0 1.3em!important;height:36px!important;min-height:0!important;',
    'background:radial-gradient(#202020 1px,transparent 1.3px) 0 0/4px 4px,#050505!important;color:#fff!important;box-shadow:0 0 0 2px black!important;',
    'border:3px solid #434343!important;border-radius:50px!important;font:italic 900 15px/1 "Arial Black",Arial,sans-serif!important;',
    'letter-spacing:-.04em!important;transition:transform .16s,border-color .16s!important',
    '}',
    '.zz-index-btn b{color:#ffe300}',
    '.profile-info-stack>div:last-child:not(.pp-uc-about-me),.profile-info-stack-inner>button{grid-area:2/1;justify-self:end;align-self:center;margin:0 5px 0 0!important;width:auto!important;z-index:3}',
    '.profile-info-stack>div:last-child:not(.pp-uc-about-me)>div{display:flex;gap:12px;align-items:center;margin:0!important}',
    '.pp-uc-follow-button:before,.pp-uc-follow-button:after{display:none!important}',
    '.pp-uc-follow-text{font:inherit!important;color:inherit!important}',
    '.pp-uc-options-menu{flex-direction:row!important;gap:6px!important}',
    '.profile-info-stack>div:first-child:not(.profile-info-hstack){position:absolute!important;top:auto!important;right:10px!important;bottom:8px!important;z-index:6;grid-area:3/1}',
    '.profile-info-stack:has(.profile-info-stack-inner>button) .zz-top{padding-right:172px}',
    '.pp-uc-about-me .zz-btn:hover,.zz-index-btn:hover,.profile-info-stack-inner>button:hover,.pp-uc-follow-button:hover,.pp-uc-options-menu:hover,.zz-spin:hover{border-color:#ffed00!important;transform:scale(1.035)}',
    '.zz-shots{position:relative;grid-area:3/1/5/2;overflow:hidden;border-radius:clamp(16px,1.35vw,26px);border:2px solid black;box-shadow:0 0 0 2px #333,0 0 0 4px #121212,0 -7px 0 7px #262524;background:#202020}',
    '.zz-shot{position:absolute;inset:0;overflow:hidden;opacity:0;transition:opacity .16s,transform .35s;transform:scale(1.025);background:#242424}',
    '.zz-shot:first-child{opacity:1;transform:none}',
    '.zz-shot:after{content:"";position:absolute;inset:0 0 clamp(40px,3vw,60px);background:linear-gradient(93deg,#212121 9%,#212121f2 25%,#21212100 56%),linear-gradient(270deg,#05050530,transparent 22%);border-radius:0 0 1.3vw 1.3vw;box-shadow:inset 0 -2px 1px #000,inset 0 2px #ffffff21}',
    '.zz-img.zz-wide,.zz-shot .zz-setting{position:absolute;right:0;top:0;width:71%;height:calc(100% - clamp(40px,3vw,60px));object-position:50% 49%}',
    '.zz-shot .zz-setting{opacity:.75}',
    '.zz-shot .zz-close{position:absolute;right:2%;top:-11%;width:56%;height:210%;object-position:50% 14%;filter:drop-shadow(-12px 3px 0 #08080888)}',
    '.zz-caption{position:absolute;bottom:0;left:0;width:100%;height:clamp(40px,3vw,60px);background:radial-gradient(#333 1px,transparent 1px) 0 0/4px 4px,linear-gradient(#252525,#171717);display:flex;align-items:center;padding:0 25% 0 1.9%;font-size:clamp(14px,1.25vw,23px);color:#eee;text-shadow:1px 2px black}',
    '.profile-info-hstack,.profile-info-stack-inner{display:contents!important}',
    '.pp-uc-avatar-container,.profile-info-stack-inner-flex,.pp-uc-followers-count,.profile-badges,.zz-title{grid-area:3/1;position:relative;justify-self:start;align-self:start}',
    '.pp-uc-avatar-container{margin:2.5vw 0 0 1.8vw!important;width:clamp(76px,7vw,128px)!important;height:clamp(76px,7vw,128px)!important}',
    '.pp-uc-avatar{width:100%!important;height:100%!important;object-fit:cover!important;border-radius:50%!important;border:4px solid #000!important;box-shadow:0 2px 1px #777!important}',
    '.pp-uc-avatar-container:before{position:absolute;left:0;top:0;background:#090909;color:white;border-radius:50%;display:grid;align-items:center;text-align:center;width:1.75em;height:1.75em;font-size:clamp(14px,1.2vw,20px);z-index:1}',
    '.profile-info-stack-inner-flex{margin:3vw 0 0 max(10vw,104px)!important}',
    '.pp-uc-title{font:900 clamp(24px,2.15vw,40px)/1 "Arial Black",Arial,sans-serif!important;color:#fff!important;letter-spacing:-.055em!important;text-shadow:-2px 0 #050505,2px 0 #050505,0 -2px #050505,0 2px #050505,-1.5px -1.5px #050505,1.5px -1.5px #050505,-1.5px 1.5px #050505,1.5px 1.5px #050505,0 3px #000;margin:0!important}',
    '.zz-title{margin:5.8vw 0 0 max(10vw,104px);padding:.32em .85em;border-radius:60px;font-size:clamp(15px,1.37vw,26px);background:linear-gradient(#ffb06e 18%,#ff4077 85%) text,#0a0a0a;color:transparent;line-height:1.05}',
    '.profile-badges{align-self:end;align-items:center;gap:.7vw!important;margin:0 0 1.65vw 1.9vw!important}',
    '.profile-badges .profile-badge,.profile-badges .profile-badge-img{height:clamp(32px,3.5vw,65px)!important;width:clamp(32px,3.5vw,65px)!important;object-fit:contain;filter:drop-shadow(0 2px 1px #000)}',
    '.pp-uc-followers-count{margin:0 0 2.15vw max(24vw,206px)!important;align-self:end;background:#080808;border-radius:40px;padding:.48em .85em;display:flex;gap:.32em;color:white!important;font:900 clamp(13px,1.06vw,20px)/1 "Arial Black",Arial!important}',
    '.pp-uc-followers-count span:first-child{color:#ffe300}',
    '.pp-uc-member-since{grid-area:4/1;justify-self:end;align-self:center;position:relative;margin:0 1.7vw 0 0!important;color:#ddd!important;font:900 clamp(12px,.95vw,18px)/1 "Arial Black",Arial!important}',
    '.pp-uc-member-since:before{content:"★";color:#ffdf00;background:#000;padding:.16em .36em;border-radius:50%;margin-right:.5em}',
    '.zz-row{grid-area:5/1;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:.78vw;padding-top:1vw}',
    '.zz-pick,.zz-mini,.zz-win{display:block;position:relative;min-width:0;z-index:0;border-radius:1.35vw;background:linear-gradient(160deg,#353535,#1e1e1e);border:2px solid #000;box-shadow:inset 0 2px #ffffff0c,0 1px #050505;transition:transform .18s,background .18s}',
    '.zz-pick{aspect-ratio:.653;padding:.52vw}',
    '.zz-frame,.zz-mini,.zz-win{display:block;position:relative;height:100%;overflow:hidden;border-radius:.9vw;background:radial-gradient(#ffffff0a 1px,transparent 1.3px) 0 0/4px 4px,radial-gradient(#3b3b3b,#141414)}',
    '.zz-frame:after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 14px #000b}',
    '.zz-img.zz-cover{position:absolute;inset:0;width:100%;height:100%;object-position:50% 15%;transition:transform .27s}',
    '.zz-pick .zz-cover{object-fit:cover;transform:scale(1.05);transform-origin:50% 20%;filter:drop-shadow(3px 1px 0 #070707)}',
    '.zz-foot{position:absolute;bottom:0;left:0;width:100%;display:flex;align-items:center;justify-content:center;gap:.4em;color:#fff;background:#000d;font-size:clamp(12px,1.12vw,20px);padding:.35em .15em;z-index:2}',
    '.zz-new{top:3%;right:7%;font-size:clamp(13px,1.25vw,25px)}',
    '.zz-pick:hover,.zz-pick:focus-visible,.zz-win:hover,.zz-mini:hover{background:#ffea00;transform:translateY(-4px) rotate(-1deg);z-index:3}',
    '.zz-pick:hover .zz-cover{transform:scale(1.13)}',
    '.zz-pick:hover .zz-foot,.zz-win:hover .zz-foot{background:#ffea00;color:#050505}',
    '.zz-panel,.profile-page-container-flex-box{display:none!important}',
    '.profile-info-stack:before{bottom:-1.1vw}',
    '.pp-uc-avatar-container,.profile-info-stack-inner-flex,.profile-badges,.pp-uc-followers-count,.pp-uc-member-since,.zz-title{z-index:2}',
    '.profile-info-stack:has(.pp-uc-follow-button) .zz-top{padding-right:265px}',
    '.zz-shot:after{background:linear-gradient(90deg,#212121 16%,#212121 29%,#212121ac 36%,transparent 54%)}',
    '.zz-panel{position:relative;z-index:0;overflow:hidden;grid-area:2/1/6/2;margin:0 -1.35vw -1.1vw;border:5px solid #080808;box-shadow:0 0 0 3px #363636;border-radius:2vw;background:#121214;min-height:clamp(540px,48vw,880px)}',
    '.zz-panel:before{z-index:-1}',
    '.profile-info-stack:has(.zz-key:not(.zz-k-home):target){grid-template-rows:clamp(70px,6vw,104px) auto auto auto auto}',
    '.profile-info-stack:has(.zz-key:not(.zz-k-home):target):before,',
    '.profile-info-stack:has(.zz-key:not(.zz-k-home,.zz-k-lobby):target)>div:not(.pp-uc-about-me),',
    '.profile-info-stack:has(.zz-key:not(.zz-k-home):target) :is(.zz-shots,.zz-top,.zz-row,.zz-title){display:none!important}',
    '.profile-info-stack:has(.zz-k-agent:target) .zz-agents,',
    '.profile-info-stack:has(.zz-k-search:target) .zz-search,',
    '.profile-info-stack:has(.zz-k-friends:target) .zz-friends{display:flex!important}',
    '.zz-panel :is(h2,h3){font-family:"Arial Black",Arial,sans-serif;font-weight:900}',
    '.zz-panel h2{font-size:clamp(30px,3.5vw,70px);line-height:1;font-style:italic;letter-spacing:-.045em}',
    '.zz-body{font:600 clamp(15px,1.13vw,21px)/1.42 Arial,sans-serif;letter-spacing:0;color:#e4e4e4;white-space:normal}',
    '.zz-btn,.zz-spin{height:clamp(43px,3.5vw,65px)!important;font-size:clamp(15px,1.23vw,22px)!important}',
    '.zz-btn b{font-size:1.5em;line-height:.75}',
    '.zz-gold,.zz-spin:not(.zz-ten){background:#ffdf00!important;border-color:#ffe500!important;color:#030303!important}',
    '.zz-gold:hover,.zz-spin:not(.zz-ten):hover{background:#efff00!important}',
    '.zz-panel .zz-rank{flex:none;display:inline-flex;align-items:center;justify-content:center;width:1.2em;height:1.2em;border-radius:50%;color:#201403;background:linear-gradient(#ffed4d,#ff8c00);font-style:italic;font-weight:1000;box-shadow:0 0 0 2px black}',
    '.zz-panel .zz-A{background:linear-gradient(#ffcfff,#c68aff)}',
    '.zz-panel .zz-setting{position:absolute;inset:0;width:100%;height:100%;z-index:-2}',
    '.zz-file,.zz-board,.zz-result{display:none;z-index:0;position:relative}',
    '.zz-file{align-items:flex-end;width:100%;padding:3%}',
    '.zz-file .zz-setting{opacity:.25;filter:grayscale(.55)}',
    '.zz-file:before{content:"AGENTS";position:absolute;z-index:-1;top:0;left:-5%;font:italic 900 17vw/1 "Arial Black",Arial;letter-spacing:-.12em;transform:rotate(-11deg);color:#ffffff0b}',
    '.zz-file:after{content:"";position:absolute;inset:0;background:linear-gradient(60deg,#000 3%,transparent 53%),linear-gradient(-70deg,#000 28%,transparent 28.1%);z-index:-1}',
    '.zz-figure{position:absolute;left:23%;bottom:0;width:50%;height:98%;pointer-events:none;animation:zz-in .32s ease-out}',
    '.zz-figure .zz-img{width:100%;height:100%;object-fit:contain;object-position:center bottom;filter:drop-shadow(10px 0 #0007)}',
    '.zz-figure.zz-photo{width:34%;height:auto;left:30%;bottom:15%;transform:rotate(5deg);border:7px solid black;border-radius:9%;overflow:hidden;box-shadow:0 0 0 3px #494949}',
    '.zz-figure.zz-photo .zz-img{width:100%;height:auto}',
    '.zz-brief{display:flex;flex-direction:column;gap:1vw;align-items:flex-start;position:relative;width:34%;text-shadow:0 2px 3px #000}',
    '.zz-brief h2{font-size:clamp(32px,4.2vw,80px);overflow-wrap:anywhere;text-shadow:-2px 0 #050505,2px 0 #050505,0 -2px #050505,0 2px #050505,-1.5px -1.5px #050505,1.5px -1.5px #050505,-1.5px 1.5px #050505,1.5px 1.5px #050505,0 3px #000}',
    '.zz-brief h3{font-size:clamp(15px,1.42vw,24px);color:#ffde00}',
    '.zz-brief .zz-body{background:linear-gradient(90deg,#080808ea,#08080888);padding:1em;border-radius:16px}',
    '.zz-brief .zz-btn,.zz-rank{text-shadow:none}',
    '.zz-role,.zz-stats,.zz-tags,.zz-team,.zz-social,.zz-actions,.zz-previews,.zz-rate-text{display:flex;align-items:center;gap:.55em;flex-wrap:wrap}',
    '.zz-role{font-size:clamp(14px,1.33vw,24px);font-style:italic}',
    '.zz-stats{color:#ddd;font-size:clamp(12px,1vw,18px)}',
    '.zz-stats b{color:#ffea00}',
    '.zz-tags span{padding:.35em .75em;border-radius:50px;background:#151515;border:1px solid #555;font-size:clamp(11px,.93vw,17px)}',
    '.zz-team img.zz-img{height:clamp(34px,3vw,64px);width:clamp(34px,3vw,64px);border-radius:50%;background:white}',
    '.zz-guide{position:absolute;right:1.4%;top:0;height:100%;width:32%;display:flex;flex-direction:column;align-items:center;padding-top:1.3%;gap:.7vw}',
    '.zz-guide .zz-btn{width:75%;background:#171719!important}',
    '.zz-rail{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));width:100%;overflow-y:auto;overflow-x:hidden;gap:5px;padding:12px 6% 28px 4%;transform:skewX(6deg)}',
    '.zz-mini{height:auto;aspect-ratio:.93;border:4px solid #080808;background:linear-gradient(140deg,#525260,#19191c)}',
    '.zz-mini .zz-cover{transform:skewX(-6deg) scale(1.14);object-position:50% 10%}',
    '.zz-mini .zz-foot{font-size:clamp(10px,.84vw,16px);white-space:nowrap;gap:.28em;letter-spacing:-.04em}',
    '.zz-mini:nth-child(3n+2){top:1.25vw}',
    '.zz-mini:hover{border-color:#ffea00}',
    '.zz-friends{align-items:center;gap:6%;padding:4%;background:radial-gradient(#ffffff08 1px,transparent 1px) 0 0/5px 5px,linear-gradient(118deg,#252526 48%,#0b0b0d 48.1%)}',
    '.zz-bio,.zz-buddies{width:47%;display:flex;flex-direction:column;gap:1.4vw;align-items:flex-start}',
    '.zz-bio .zz-mascot{width:clamp(98px,10vw,170px);aspect-ratio:1;border-radius:50%;background:#ffdf00;box-shadow:0 0 0 5px #000}',
    '.zz-bio .zz-body{font-size:clamp(16px,1.33vw,24px)}',
    '.zz-buddies h2 b{color:#ffdc00}',
    '.zz-contacts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%;gap:1vw}',
    '.zz-person{display:flex;align-items:center;gap:.75em;background:#212121;border-radius:60px;padding:5px 1em 5px 5px;font-size:clamp(13px,1.2vw,24px);border:2px solid #454545}',
    '.zz-person .zz-img{width:clamp(34px,3.65vw,66px);aspect-ratio:1;border-radius:50%}',
    '.zz-person b{margin-left:auto;font-size:1.6em;color:#ffe500}',
    '.zz-person:hover{border-color:#ffe500}',
    '.zz-search{background:#030303}',
    '.zz-channels{position:absolute;left:2%;top:4%;width:18%;height:78%;display:flex;flex-direction:column;justify-content:space-evenly;z-index:3}',
    '.zz-band{display:flex;align-items:center;gap:4%;padding:0 3% 0 0;text-shadow:0 2px 3px #0004;border:3px solid #060606;background:linear-gradient(105deg,#777 0%,#191919 40%,#070707);border-radius:18px 65px 65px 18px;box-shadow:0 0 0 2px #444;transition:transform .16s;font-size:clamp(12px,1.15vw,21px);font-style:italic;line-height:1.04}',
    '.zz-band:hover{box-shadow:0 0 0 3px #fce903}',
    '.zz-band .zz-img{width:32%;aspect-ratio:1.12;border-radius:15px 50% 50% 15px;object-position:50% 15%}',
    '.zz-band b{display:block;color:#ffe300;font-size:.8em}',
    '.zz-board{width:100%;flex-direction:column}',
    '.zz-poster{position:relative;flex:1;z-index:0;overflow:hidden}',
    '.zz-poster:after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,#000b,transparent 36%,transparent 57%,#0008),linear-gradient(0deg,#0007,transparent 25%)}',
    '.zz-poster:before{content:"";position:absolute;inset:0;background:radial-gradient(#ffffff15 1px,transparent 1.2px) 0 0/5px 5px;z-index:-1}',
    '.zz-star{position:absolute;left:21%;bottom:-39%;height:137%;width:56%;object-fit:contain!important;object-position:center top;filter:drop-shadow(10px 4px 0 #0007);animation:zz-in .35s ease-out}',
    '.zz-board-4 .zz-star{height:110%;bottom:-22%;width:40%}',
    '.zz-board-4 .zz-star-0{z-index:1}',
    '.zz-board-4 .zz-star-1{left:10%;bottom:-15%}',
    '.zz-board-4 .zz-star-2{left:33%;bottom:-17%}',
    '.zz-rates{position:absolute;right:2.5%;top:7%;width:34%;text-align:right;display:flex;align-items:flex-end;flex-direction:column;gap:1.45vw;text-shadow:0 2px 4px #000,1px 1px #000;z-index:2}',
    '.zz-rates h2{font:900 italic clamp(32px,3.48vw,68px)/.96 Georgia,serif;letter-spacing:-.065em;color:#ffdf23;text-shadow:-2px 0 #050505,2px 0 #050505,0 -2px #050505,0 2px #050505,-1.5px -1.5px #050505,1.5px -1.5px #050505,-1.5px 1.5px #050505,1.5px 1.5px #050505,3px 4px #000}',
    '.zz-rate-text{justify-content:flex-end;font-size:clamp(15px,1.38vw,26px)}',
    '.zz-previews{padding:.6vw;border:3px solid black;background:#151515;border-radius:1vw;box-shadow:0 0 0 2px #666}',
    '.zz-previews a,.zz-previews .zz-img{border-radius:.6vw;background:linear-gradient(#5e4725,#d48b2f);width:5.1vw;max-width:98px;aspect-ratio:.84}',
    '.zz-previews a:hover{outline:3px solid #ffdf00}',
    '.zz-name{position:absolute;bottom:5%;left:29%;z-index:2;display:flex;align-items:center;gap:.5em;background:#fff;color:#080808!important;padding:.3em 1em .3em .4em;border-radius:48px;font-size:clamp(20px,2.1vw,38px);font-style:italic;box-shadow:0 0 0 4px black}',
    '.zz-name:hover{background:#ffe300}',
    '.zz-pulls{display:flex;align-items:center;gap:1.2vw;padding:1.65vw 3%}',
    '.zz-pulls>.zz-btn{margin-right:auto}',
    '.zz-spin{position:relative;overflow:hidden;min-width:20%;gap:.85em;cursor:pointer}',
    '.zz-spin i{display:block;width:1.4em;height:1.4em;border:2px solid #bbb;border-radius:50%;background:radial-gradient(circle,black 0 12%,#495061 13% 23%,transparent 24%),conic-gradient(#000,#a6d5ff,#303544,#ffd5ab,#08080a,#9cfffb,#000)}',
    '.zz-spin a{position:absolute;inset:0;visibility:hidden}',
    '.zz-spin a:first-of-type{visibility:visible}',
    '.zz-spin:has(:active) a{animation-play-state:paused}',
    '.zz-spin a span{position:absolute;width:1px;height:1px;overflow:hidden}',
    '.profile-info-stack:has(.zz-k-search:target:not([id^="zz-channel-"])) .zz-channels{display:none}',
    '@keyframes zz-in{from{opacity:0;translate:-5% 0}to{opacity:1;translate:0 0}}',
    '.profile-page-flex:has(.zz-k-index:target) .profile-page-container-flex-box{display:block!important;width:93vw!important;max-width:1700px!important;margin:0 auto 92px!important;padding:1.4vw;border:4px solid #373737;background:#101010;border-radius:24px}',
    '.pp-tabs-indicator,.pp-cc-wrapper>div:not(.profile-character-card-stack),.pp-cc-star-line,.profile-character-card-creator-name-link,.profile-character-card-description-box,.pp-cc-tags,.profile-character-card-box{display:none!important}',
    '.pp-tabs-wrapper{border:0!important;gap:8px}',
    '.pp-tabs-button{background:#212121!important;color:#fff!important;font:italic 900 16px "Arial Black",Arial!important;border:0!important;border-radius:60px!important}',
    '.pp-tabs-button[aria-selected=true]{background:#ffdf00!important;color:#000!important}',
    '.characters-list-container-flex{gap:20px!important}',
    '.pp-cc-list-container{display:grid!important;grid-template-columns:repeat(6,minmax(0,1fr))!important;gap:12px!important}',
    '.pp-cc-wrapper{background:#252525!important;padding:7px!important;border:2px solid black!important;border-radius:16px!important;min-width:0!important;overflow:hidden}',
    '.pp-cc-wrapper:hover{background:#ffdf00!important}',
    '.profile-character-card-stack,.profile-character-card-stack-link-component{padding:0!important;display:flex!important;flex-direction:column!important;gap:0!important;width:100%!important;min-width:0!important;border-radius:10px!important;overflow:hidden;background:#090909!important}',
    '.profile-character-card-avatar-aspect-ratio{order:-1;aspect-ratio:.8;width:100%!important}',
    '.profile-character-card-avatar-aspect-ratio:before{display:none!important}',
    '.pp-cc-avatar{width:100%!important;height:100%!important;object-fit:cover!important}',
    '.pp-cc-name{display:block!important;color:white!important;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:900 14px/2.2 "Arial Black",Arial!important;padding:0 6px!important}',
    '.pp-cc-ribbon{background:#0a0a0add!important;clip-path:none!important}',
    '.pp-cc-chats-count{color:#ffe400!important}',
    '.character-list-pagination-flex input,.react-select__control,.character-list-pagination-flex button,.pp-pg-page-button,.character-list-pagination-box>div{color:#fff!important;background:#212121!important;border:2px solid #454545!important;border-radius:24px!important}',
    '.zz-top,.profile-info-stack:has(.profile-info-stack-inner>button) .zz-top,.profile-info-stack:has(.pp-uc-follow-button) .zz-top{justify-content:flex-start;gap:1vw;padding-right:0}',
    '.zz-rail{grid-auto-rows:max-content;align-content:start;min-height:0;flex:1}',
    '.zz-guide>.zz-btn{flex:none}',
    '.zz-mini{width:100%}',
    '.zz-brief .zz-btn{margin-top:4px}',
    '@media(min-width:1850px){',
    '.profile-info-stack{padding:0 24px 24px!important}',
    '.profile-info-stack:before{left:-24px;right:-24px;bottom:-20px}',
    '.zz-panel{margin:0 -24px -20px}',
    '.pp-uc-avatar-container{margin:46px 0 0 33px!important}',
    '.profile-info-stack-inner-flex{margin:55px 0 0 185px!important}',
    '.zz-title{margin:107px 0 0 185px}',
    '.profile-badges{margin:0 0 30px 35px!important;gap:13px!important}',
    '.pp-uc-followers-count{margin:0 0 40px 444px!important}',
    '.zz-tabs{margin-right:170px}',
    '}',
    '@media(max-width:1130px){',
    '.zz-tabs{width:54%;margin-right:140px}',
    '.pp-top-bar-right>div{gap:6px!important}',
    '.zz-title{margin-top:64px}',
    '.profile-info-stack-inner-flex{margin-top:31px!important}',
    '.zz-mini .zz-rank{display:none}',
    '.zz-brief{width:36%}',
    '.zz-guide{width:34%}',
    '.zz-tags{gap:4px}',
    '.zz-brief h2{font-size:36px}',
    '.zz-brief .zz-body{font-size:14px}',
    '.pp-cc-list-container{grid-template-columns:repeat(4,minmax(0,1fr))!important}',
    '}',
    '@media(max-width:960px){',
    '.pp-top-bar-outer,.pp-top-bar{height:55px!important}',
    '.pp-top-bar{padding:0 3.5vw!important}',
    '.pp-top-bar .profile-top-bar-search-wrapper,.pp-top-bar .pp-top-bar-search-box{width:36vw!important}',
    '.profile-info-stack{grid-template-rows:115px 62px 180px 46px auto}',
    '.profile-info-stack:has(.zz-key:not(.zz-k-home):target){grid-template-rows:115px auto auto auto auto}',
    '.zz-tabs{align-self:end;margin:0 0 13px;width:100%;height:40px}',
    '.zz-tabs a,.zz-tabs a:first-child{font-size:16px}',
    '.zz-title{margin-top:66px}',
    '.profile-badges{margin-bottom:16px!important}',
    '.pp-uc-followers-count{margin-bottom:16px!important}',
    '.zz-caption{height:44px;padding-right:30%;font-size:12px}',
    '.pp-uc-member-since{font-size:10px!important}',
    '.zz-mini .zz-foot{font-size:9px}',
    '.zz-brief{width:39%}',
    '.zz-brief .zz-body{font-size:13px}',
    '.zz-figure{left:26%;width:47%}',
    '.zz-figure.zz-photo{bottom:31%}',
    '.zz-channels{width:21%}',
    '.zz-rates{width:37%}',
    '.zz-bio,.zz-buddies{gap:15px}',
    '.zz-friends{padding:3%;gap:4%}',
    '.zz-contacts{grid-template-columns:1fr}',
    '.zz-person{padding:3px 12px 3px 3px}',
    '.zz-panel{min-height:590px}',
    '}',
    '@media(max-width:700px){',
    '.profile-info-stack{width:94vw;padding:0 2vw 85px!important;grid-template-rows:111px 58px clamp(172px,41vw,240px) 58px auto}',
    '.profile-info-stack:before{inset:0 -2vw -2vw;border-radius:19px}',
    '.profile-info-stack:has(.zz-key:not(.zz-k-home):target){grid-template-rows:111px auto auto auto auto}',
    '.profile-info-stack:has(.zz-k-index:target){padding-bottom:0!important}',
    '.pp-top-bar .profile-top-bar-search-wrapper,.pp-top-bar .pp-top-bar-search-box{width:36vw!important;min-width:0!important}',
    '.pp-top-bar .pp-top-bar-search-input{width:100%!important;min-width:0!important;padding-left:27px!important}',
    '.pp-top-bar .pp-top-bar-search-icon{width:26px!important}',
    '.pp-top-bar .pp-top-bar-create-char,.pp-top-bar .pp-top-bar-notifications-button,.pp-top-bar .pp-top-bar-app-menu{width:34px!important;height:34px!important}',
    '.pp-top-bar .profile-top-bar-logo-box,.pp-top-bar .pp-top-bar-logo{width:46px!important;height:32px!important}',
    '.pp-top-bar .pp-top-bar-logo{border-width:3px}',
    '.pp-top-bar-notifications-popover{position:fixed!important;left:2vw!important;right:auto!important;width:96vw!important;top:calc(100% + 4px)!important}',
    '.zz-tabs{height:37px;margin-bottom:12px}',
    '.zz-tabs a,.zz-tabs a:first-child{font-size:clamp(11px,3vw,15px);white-space:normal}',
    '.zz-tabs a:before{border-radius:10px}',
    '.zz-tabs a:first-child:before{border-radius:35px 13px 13px 35px}',
    '.zz-t-search:after{font-size:10px;right:2%}',
    '.zz-top{gap:2vw}',
    '.zz-top:before,.zz-uid,.zz-index-btn b{display:none}',
    '.zz-index-btn,.profile-info-stack-inner>button,.pp-uc-follow-button,.pp-uc-options-menu{height:31px!important;min-width:0!important;font-size:clamp(11px,3.15vw,14px)!important;padding:0 2.3vw!important;border-width:2px!important;white-space:nowrap;gap:3px!important}',
    '.profile-info-stack>div:last-child:not(.pp-uc-about-me)>div{gap:2vw!important}',
    '.zz-shots{border-radius:14px;box-shadow:0 0 0 2px #333,0 0 0 3px #151515}',
    '.zz-shot .zz-wide,.zz-shot .zz-setting{width:100%;height:calc(100% - 56px);object-position:36% 50%}',
    '.zz-shot:after{bottom:56px;background:linear-gradient(90deg,#121212da,transparent 76%),linear-gradient(0deg,#121212de,transparent 55%)}',
    '.zz-caption{height:56px;display:block;padding:5px 9px 0;font-size:clamp(11px,2.9vw,14px);line-height:1.25}',
    '.pp-uc-avatar-container{margin:12px 0 0 11px!important;width:57px!important;height:57px!important}',
    '.pp-uc-avatar-container:before{font-size:11px}',
    '.pp-uc-avatar{border-width:3px!important}',
    '.profile-info-stack-inner-flex{margin:74px 0 0 12px!important}',
    '.pp-uc-title{font-size:19px!important}',
    '.zz-title{margin:99px 0 0 10px;font-size:11px}',
    '.profile-badges{margin:0 0 12px 12px!important;gap:5px!important}',
    '.profile-badges .profile-badge,.profile-badges .profile-badge-img{width:clamp(22px,6.5vw,32px)!important;height:clamp(22px,6.5vw,32px)!important}',
    '.pp-uc-followers-count{margin:0 10px 13px 0!important;font-size:11px!important;justify-self:end}',
    '.pp-uc-member-since{align-self:end;font-size:9px!important;margin:0 12px 7px 0!important}',
    '.profile-info-stack>div:first-child:not(.profile-info-hstack){top:5px!important;bottom:auto!important;right:6px!important}',
    '.zz-row{padding-top:2vw;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.25vw}',
    '.zz-pick{padding:4px;aspect-ratio:.70;border-radius:13px}',
    '.zz-foot{font-size:clamp(10px,2.8vw,14px)}',
    '.zz-frame,.zz-mini,.zz-win{border-radius:9px}',
    '.zz-panel{margin:0 -2vw -2vw;border-width:3px;border-radius:18px;min-height:0}',
    '.zz-panel h2{font-size:28px}',
    '.zz-agents{flex-direction:column}',
    '.zz-file{width:100%;min-height:355px;padding:13px 12px;align-items:flex-end}',
    '.zz-file:after{background:linear-gradient(45deg,#0009,transparent 60%)}',
    '.zz-brief{width:62%;gap:7px}',
    '.zz-brief h2{font-size:clamp(24px,6.1vw,31px)}',
    '.zz-brief h3{font-size:12px}',
    '.zz-brief .zz-body{font-size:12px;line-height:1.3;padding:8px}',
    '.zz-tags span{font-size:10px;padding:3px 5px}',
    '.zz-stats{font-size:11px}',
    '.zz-figure{left:45%;width:65%;height:96%}',
    '.zz-figure .zz-img{object-fit:cover;object-position:center top}',
    '.zz-figure.zz-photo{width:53%;left:47%;bottom:auto;top:8%;border-width:3px}',
    '.zz-team img.zz-img{height:25px;width:25px}',
    '.zz-guide{position:relative;right:auto;top:auto;width:100%;height:auto;border-top:2px solid #393939;background:#0b0b0b;gap:8px;padding:10px 0 0}',
    '.zz-guide .zz-btn{width:auto}',
    '.zz-rail{width:100%;flex:none;grid-template-columns:repeat(4,minmax(0,1fr));transform:none;gap:3px;padding:4px 7px 16px;max-height:59vw}',
    '.zz-mini{border-width:2px;aspect-ratio:.82}',
    '.zz-mini .zz-foot{font-size:clamp(8px,2.28vw,12px)}',
    '.zz-mini .zz-cover{transform:none}',
    '.zz-mini:nth-child(3n+2){top:0}',
    '.zz-mini:nth-child(even){top:7px}',
    '.zz-btn,.zz-spin{font-size:13px!important;height:37px!important;padding:0 .88em!important;border-width:2px!important}',
    '.zz-friends{padding:20px 14px;flex-direction:column;gap:22px}',
    '.zz-bio,.zz-buddies{width:100%}',
    '.zz-bio .zz-body{font-size:14px}',
    '.zz-bio .zz-mascot{width:75px}',
    '.zz-contacts{grid-template-columns:1fr 1fr;gap:7px}',
    '.zz-person{gap:5px;padding-right:6px;font-size:11px}',
    '.zz-person .zz-img{width:29px}',
    '.zz-person b{font-size:14px}',
    '.zz-social .zz-btn{font-size:11px!important}',
    '.zz-search{min-height:530px}',
    '.zz-channels{left:0;top:0;width:100%;height:94px;flex-direction:row;align-items:center;gap:4px;padding:5px}',
    '.zz-band{width:19%;flex-direction:column;gap:3px;border-radius:12px;padding:4px 0 6px;box-shadow:none;font-size:clamp(8px,2.15vw,13px);border-width:1px;text-align:center}',
    '.zz-band .zz-img{width:43px;border-radius:50%;aspect-ratio:1}',
    '.zz-band b{font-size:8px}',
    '.zz-board{padding-top:94px}',
    '.zz-poster .zz-setting{object-position:51% 50%}',
    '.zz-poster:after{background:linear-gradient(0deg,#050505eb,transparent 46%,transparent 65%,#05050599)}',
    '.zz-star{width:100%;left:-12%;height:112%;bottom:-15%;object-fit:cover!important}',
    '.zz-board-4 .zz-star{width:72%;height:94%;bottom:-7%;left:13%}',
    '.zz-board-4 .zz-star-1{left:-19%}',
    '.zz-board-4 .zz-star-2{left:42%}',
    '.zz-rates{width:82%;top:5%;gap:8px;right:4%}',
    '.zz-rates h2{font-size:30px}',
    '.zz-rate-text,.zz-role{font-size:13px}',
    '.zz-previews{position:absolute;top:265px;right:0;gap:4px;border-radius:9px;padding:4px}',
    '.zz-previews a,.zz-previews .zz-img{width:9.4vw;max-width:42px;border-radius:4px}',
    '.zz-name{left:4%;bottom:8%;font-size:clamp(15px,4.3vw,21px)}',
    '.zz-pulls{gap:5px;padding:12px 2%;justify-content:space-evenly}',
    '.zz-pulls .zz-btn,.zz-spin{font-size:clamp(10px,2.72vw,14px)!important;padding:0 .65em!important;gap:.45em}',
    '.zz-pulls>.zz-btn{margin:0}',
    '.zz-spin i{width:1.1em;height:1.1em}',
    '.pp-cc-list-container{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:5px!important}',
    '.character-list-pagination-flex{flex-wrap:wrap!important;gap:6px!important}',
    '.profile-page-flex:has(.zz-k-index:target) .profile-page-container-flex-box{padding:10px 5px}',
    '}',
    '@media(prefers-reduced-motion:reduce){',
    '.pp-uc-about-me *,.pp-uc-about-me *:before,.pp-uc-about-me *:after{animation:none!important;transition:none!important}',
    '}',
    '.pp-top-bar .pp-top-bar-search-input input{padding-right:4px!important;min-width:0!important}',
    '.pp-top-bar .pp-top-bar-filter-button button{background:#171717!important;border-radius:50%;border:2px solid #444;color:#ddd}',
    '.profile-character-card-stats-box{top:8px!important;right:6px!important;left:auto!important;transform:none!important;width:auto!important}',
    '.pp-cc-ribbon,.pp-cc-ribbon-wrap{background:#101010ed!important;padding:0!important;border-radius:36px!important;box-shadow:none!important;transform:none!important;clip-path:none!important}',
    '.pp-cc-ribbon:before,.pp-cc-ribbon:after,.pp-cc-ribbon-wrap:before,.pp-cc-ribbon-wrap:after{display:none!important}',
    '.pp-cc-chats{padding:4px 7px!important;background:#101010!important;color:#ffe000!important}',
    '.pp-cc-public-chats{display:none!important}',
    '.character-list-pagination-flex input::placeholder{color:#bbb!important}',
    '.zz-tabs a:before{z-index:-1}',
    '.zz-tabs a.zz-t-search{flex:1.17}',
    '.zz-tabs a.zz-t-agent{flex:.8}',
    '@media(max-width:700px){',
    '.pp-top-bar .profile-top-bar-search-wrapper,.pp-top-bar .pp-top-bar-search-box{width:calc(93vw - 184px)!important}',
    '.pp-top-bar .pp-top-bar-search-input{font-size:13px!important}',
    '.zz-tabs a,.zz-tabs a:first-child{font-size:clamp(10px,2.93vw,16px)}',
    '.zz-tabs a:before{inset:-4px 1px}',
    '.zz-caption{padding-right:7px}',
    '.zz-shot .zz-wide{object-position:26% center}',
    '.zz-shot .zz-close{width:74%;right:-10%}',
    '}',
    '.ik-start{display:none}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) .ik-start{display:contents}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)){',
    'width:100%!important;max-width:2200px;grid-template-rows:clamp(70px,6vw,104px) clamp(460px,41.5vw,924px) clamp(92px,8.4vw,185px)!important;',
    'padding:0!important;background:#040404',
    '}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)):before,',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) :is(.zz-tabs,.zz-top,.zz-shots,.zz-title,.zz-row,.pp-uc-avatar-container,.pp-uc-member-since,.profile-badges){display:none!important}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) :is(.profile-info-stack-inner-flex,.pp-uc-followers-count){',
    'grid-area:1/1;align-self:center;justify-self:start;margin:0 0 0 calc(26% + 62px)!important;pointer-events:none;z-index:4',
    '}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) .profile-info-stack-inner-flex{transform:translateY(-9px)}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) .pp-uc-title{font-size:17px!important;text-shadow:none}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) .pp-uc-followers-count{transform:translateY(9px);font-size:11px!important;background:none;letter-spacing:0;padding:0}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) .profile-info-stack-inner>button,',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target))>div:last-child:not(.pp-uc-about-me){grid-area:1/1;margin:0 max(17%,230px) 0 0!important}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target))>div:first-child:not(.profile-info-hstack){grid-area:2/1;top:14px!important;bottom:auto!important}',
    '.ik-proxy{grid-area:1/1;align-self:center;justify-self:start;display:flex;align-items:center;margin-left:26%;border-radius:50px;width:275px;padding:4px 13px 4px 4px;background:linear-gradient(100deg,#2b2930,#0d0d11);border:2px solid #37363b;position:relative}',
    '.ik-proxy .zz-img{width:44px;height:44px;border-radius:50%;border:2px solid black}',
    '.ik-proxy i{height:3px;background:linear-gradient(90deg,#4aaeff 68%,#49454e 68%);position:absolute;bottom:6px;left:62px;width:139px}',
    '.ik-level{margin-left:auto;text-align:center;font-size:21px;font-style:italic}',
    '.ik-level small{display:block;color:#aaa;font-size:8px;letter-spacing:.04em}',
    '.ik-proxy:hover{border-color:#ffe500}',
    '.ik-stage{position:relative;z-index:0;grid-area:2/1;overflow:hidden;background:#161420}',
    '.ik-shot:not(.ik-shot-0){display:none}',
    '.ik-shot,.ik-light,.ik-fx,.ik-stage .ik-place{position:absolute;inset:0;width:100%;height:100%}',
    '.ik-shot{overflow:hidden}',
    '.profile-info-stack:has(.zz-k-lobby:target:not(#zz-lobby)) .ik-shot-0{display:none}',
    '.ik-stage .ik-place{object-position:center 54%;filter:saturate(1.22) brightness(1.1);animation:ik-pan 18s ease-in-out infinite alternate}',
    '.ik-light{background:linear-gradient(0deg,#050710c9,transparent 32%,transparent 90%,#05061355),linear-gradient(90deg,#03061565,transparent 44%,#04061543),radial-gradient(ellipse at 52% 30%,#e5b4ff4a,transparent 53%)}',
    '.ik-stage .ik-art{position:absolute;top:1%;height:157%;width:66%;left:15%;object-fit:contain;object-position:center top;filter:drop-shadow(14px 16px 18px #11001f70);transform-origin:50% 70%;animation:ik-idle 6s ease-in-out infinite alternate}',
    '.ik-mood-snow .ik-light{background:linear-gradient(0deg,#0314239e,transparent),radial-gradient(ellipse at 55% 22%,#99eaff77,transparent 70%)}',
    '.ik-mood-embers .ik-light{background:linear-gradient(0deg,#29090ec7,transparent 70%)}',
    '.ik-fx{pointer-events:none}',
    '.ik-fx i,.ik-brand i{position:absolute;left:8%;top:99%;width:.55vw;height:1.08vw;border-radius:90% 0;background:#ffbfea;box-shadow:0 0 12px #ff90f6;animation:ik-dust 9s linear infinite}',
    '.ik-fx i:nth-child(2),.ik-brand i:nth-child(2){left:30%;animation-delay:-3s}',
    '.ik-fx i:nth-child(3),.ik-brand i:nth-child(3){left:50%;animation-delay:-1.8s;filter:blur(2px)}',
    '.ik-fx i:nth-child(4),.ik-brand i:nth-child(4){left:61%;animation-delay:-6s}',
    '.ik-fx i:nth-child(5),.ik-brand i:nth-child(5){left:74%;animation-delay:-5s;filter:blur(1px)}',
    '.ik-fx i:nth-child(6),.ik-brand i:nth-child(6){left:90%;animation-delay:-7.6s}',
    '.ik-mood-snow .ik-fx i,.ik-brand-1 i{background:white;border-radius:50%;height:.48vw;box-shadow:0 0 8px #e3f6ff,4vw 7vw 1px #fff8,-3vw -16vw 0 #fffc,8vw -4vw 3px #fff8;animation-direction:reverse}',
    '.ik-mood-embers .ik-fx i,.ik-brand-2 i,.ik-brand-3 i{border-radius:1px;width:.25vw;height:.5vw;background:#ffc159;box-shadow:0 0 12px #ff3300}',
    '@keyframes ik-dust{0%{transform:translate(0,4vw);opacity:0}25%,70%{opacity:.88}100%{transform:translate(-10vw,-70vw) rotate(510deg);opacity:0}}',
    '@keyframes ik-pan{to{transform:scale(1.055)}}',
    '@keyframes ik-idle{to{transform:translateY(.45%) rotate(.35deg) scale(1.013)}}',
    '.ik-caption{position:absolute;left:5.2%;bottom:21%;display:block;padding-right:3vw;text-shadow:0 2px 5px #0009;animation:ik-rise .4s ease-out}',
    '.ik-caption h2{font:italic 1000 clamp(54px,5.7vw,124px)/1 "Arial Black",Arial;letter-spacing:-.065em;transform:skewX(-5deg);text-shadow:-2px 0 #050505,2px 0 #050505,0 -2px #050505,0 2px #050505,-1.5px -1.5px #050505,1.5px -1.5px #050505,-1.5px 1.5px #050505,1.5px 1.5px #050505,3px 4px 0 #080808}',
    '.ik-caption>b{position:absolute;right:0;top:40%;font-size:clamp(30px,3vw,60px);color:#ffec00;transition:transform .2s}',
    '.ik-caption:hover>b{transform:translateX(5px)}',
    '.ik-tag{display:inline-block;margin:.4em 0 0 .36em;padding:.33em .95em;background:#07070af2;border-radius:30px;font-size:clamp(15px,1.35vw,30px);font-style:italic}',
    '.ik-location{font:italic 900 clamp(13px,1vw,23px)/1 "Arial Black",Arial;color:#090909;background:#ffed04;display:inline-flex;gap:.6em;align-items:center;transform:skew(-11deg) rotate(-3deg);text-transform:uppercase;text-shadow:none;padding:.4em .87em;border:2px solid black;border-radius:7px;margin-left:.8em}',
    '.ik-location i{width:.8em;height:.8em;border:3px solid black;border-radius:50% 50% 50% 0;transform:rotate(-45deg)}',
    '.ik-walls{position:absolute;left:5.7%;bottom:6%;display:flex;gap:clamp(6px,.74vw,18px);background:#08080db8;border:2px solid #000;border-radius:60px;padding:7px}',
    '.ik-switch{width:clamp(40px,3.8vw,84px);aspect-ratio:1;background:linear-gradient(155deg,#7b7c88,#1b1821);outline:2px solid #5f5f64;border-radius:50%;overflow:hidden;transition:transform .2s}',
    '.ik-switch .zz-img{width:100%;height:100%;object-position:50% 15%}',
    '.profile-info-stack:not(:has(.zz-k-lobby:target:not(#zz-lobby))) .ik-switch-0,.ik-switch:hover{outline:3px solid #ffef00;transform:translateY(-4px)}',
    '.ik-events{position:absolute;top:6%;right:5.1%;height:88%;aspect-ratio:.425;background:linear-gradient(90deg,#121212,#373737 4%,#0a0a0a 8%,#080808 92%,#383838 96%,#171717);border-radius:8%;border:3px solid #080808;box-shadow:0 5px 0 black,0 10px 28px #0009}',
    '.ik-events h3{position:absolute;top:-1%;left:-3%;width:106%;height:12%;display:flex;align-items:center;justify-content:space-evenly;border:3px solid #080808;border-radius:12px;background:linear-gradient(#4d4c4c,#272728);color:#fff;text-shadow:0 2px #080808;font:900 clamp(18px,1.85vw,41px)/1 Impact,"Arial Black",Arial;letter-spacing:-.035em}',
    '.ik-events h3:before,.ik-events h3:after{content:"";width:14%;height:48%;background:radial-gradient(#141414 1.4px,transparent 1.5px) 0 0/6px 6px}',
    '.ik-events:after{content:"!";position:absolute;top:-3%;left:1%;width:14%;aspect-ratio:1.06;text-align:center;background:#f51c06;clip-path:polygon(0 0,100% 0,100% 53%,50% 100%,0 53%);color:#000;font-size:clamp(15px,1.55vw,28px)}',
    '.ik-reel{position:absolute;inset:11% 8% 9%;overflow:hidden;background:#050505}',
    '.ik-tape{height:100%;animation:ik-events 24s ease-in-out infinite}',
    '.ik-ad{display:block;position:relative;width:100%;height:33.3333%;overflow:hidden;border:3px solid #050505;border-radius:8px;background:#141414}',
    '.ik-ad .zz-img{position:absolute;inset:0;width:100%;height:100%;object-position:center 45%}',
    '.ik-ad .ik-overlay{height:165%;top:-12%}',
    '.ik-ad b,.ik-ad span{position:absolute;bottom:16%;left:0;width:100%;font:italic 900 clamp(13px,1.44vw,33px)/1.4 "Arial Black",Arial;letter-spacing:-.045em;color:#fff;text-align:center;text-shadow:-1px -1px #080808,1px -1px #080808,-1px 1px #080808,1px 1px #080808,1px 2px #000;transform:rotate(-6deg)}',
    '.ik-ad span{bottom:0;text-shadow:0 1px #000;background:#151313eb;transform:none;font:900 clamp(9px,.86vw,18px)/1.6 Arial;letter-spacing:-.025em}',
    '.ik-ad-0 b{color:#ffb4dc}.ik-ad-1 b{color:#ffd356}.ik-ad-2 b{color:#f85144}.ik-ad-4 b{color:#9ff5ff}',
    '.ik-ad:hover,.ik-ad:focus-visible{border-color:#ffe800}',
    '.ik-all{position:absolute;bottom:0;left:0;width:100%;height:9%;display:grid;align-items:center;text-align:center;font-size:clamp(12px,1vw,22px);font-style:italic}',
    '.ik-all:hover{color:#ffdf00!important}',
    '.ik-events:is(:hover,:focus-within) .ik-tape{animation-play-state:paused}',
    '@keyframes ik-events{0%,15%{transform:none}20%,35%{transform:translateY(-33.333%)}40%,55%{transform:translateY(-66.666%)}60%,75%{transform:translateY(-100%)}80%,95%{transform:translateY(-133.333%)}100%{transform:translateY(-166.666%)}}',
    '@keyframes ik-rise{from{transform:translateX(-16px);opacity:0}to{transform:none;opacity:1}}',
    '.ik-dock{grid-area:3/1;display:grid;grid-template-columns:repeat(8,1fr);padding:0 11%;background:linear-gradient(#101014 68%,#030303 68%);z-index:3}',
    '.ik-launch{position:relative;display:flex;align-items:center;justify-content:center;flex-direction:column;text-align:center;gap:.72vw;transition:transform .18s}',
    '.ik-launch strong{position:absolute;bottom:6%;width:100%;font-size:clamp(13px,1.12vw,24px);color:#c9c9cc;border-right:1px solid #323235;letter-spacing:-.045em}',
    '.ik-launch:last-child strong{border:0}',
    '.ik-launch:hover,.ik-launch:focus-visible{transform:translateY(-5px)}',
    '.ik-launch:hover strong,.ik-launch:focus-visible strong,.ik-launch:hover .ik-icon{color:#ffeb00}',
    '.ik-flag{position:absolute;top:-8%;right:7%;color:#fff400;font:italic 900 clamp(12px,1.05vw,23px)/1 "Arial Black",Arial;transform:rotate(-6deg);text-shadow:-1px -1px #080808,1px -1px #080808,-1px 1px #080808,1px 1px #080808,2px 2px black;animation:ik-bob 1.5s ease-in-out infinite alternate}',
    '.ik-launch:nth-child(3) .ik-flag{background:red;color:black;font-style:normal;border-radius:50%;width:1.5em;height:1.5em;line-height:1.5;text-shadow:none}',
    '@keyframes ik-bob{to{transform:translateY(3px) rotate(2deg)}}',
    '.ik-icon{width:1em;height:1em;display:block;position:relative;margin-bottom:.7em;font-size:clamp(36px,3.45vw,76px);color:white;filter:drop-shadow(0 3px 0 #050505)}',
    '.ik-icon:before,.ik-icon:after,.ik-icon b,.ik-icon i{content:"";position:absolute;display:block;box-sizing:border-box}',
    '.ik-icon.ik-id:before{inset:8% -5%;border:solid .09em;border-radius:17%;transform:skewX(-9deg)}',
    '.ik-icon.ik-id i,.ik-friends i{width:32%;height:32%;border-radius:50%;background:currentColor;top:21%;left:14%}',
    '.ik-icon.ik-id b,.ik-friends b{width:48%;height:21%;background:currentColor;border-radius:70% 70% 0 0;bottom:21%;left:5%}',
    '.ik-icon.ik-id:after{height:8%;width:27%;background:currentColor;top:36%;left:61%;box-shadow:0 .17em}',
    '.ik-friends{transform:scale(1.14)}',
    '.ik-friends i{left:31%;top:13%;height:38%;width:38%;box-shadow:0 0 0 .05em #101014,-.36em .11em 0 -.05em,.36em .11em 0 -.05em;z-index:1}',
    '.ik-friends b{left:19%;width:62%;height:34%;bottom:10%;box-shadow:0 0 0 .05em #101014,-.35em 0 0 -.05em,.35em 0 0 -.05em;border-radius:60% 60% 18% 18%}',
    '.ik-icon.ik-mail:before{inset:12% -4%;background:currentColor;clip-path:polygon(0 0,100% 0,50% 48%,0 0,0 16%,50% 65%,100% 16%,100% 100%,0 100%);border-radius:.12em}',
    '.ik-news:before{inset:5% 13% 10% 0;background:currentColor;clip-path:polygon(0 35%,32% 35%,100% 0,100% 93%,33% 67%,48% 100%,23% 100%,12% 68%,0 67%)}',
    '.ik-news:after{inset:26% -10% 38% 89%;background:currentColor;border-radius:0 60% 60% 0}',
    '.ik-globe:before,.ik-globe b{inset:0;border:.085em solid;border-radius:50%}',
    '.ik-globe b{inset:0 26%;border-width:.06em}',
    '.ik-globe:after{inset:30% 6%;border-top:.07em solid;border-bottom:.07em solid}',
    '.ik-grid{background:radial-gradient(currentColor 49%,transparent 53%) 0 0/33.33% 33.33%}',
    '.ik-planet:before{inset:11% 15% 19%;border-radius:50%;background:currentColor;transform:skew(-20deg)}',
    '.ik-planet:after{inset:40% -17% 23%;border:.09em solid;border-radius:50%;transform:rotate(-15deg)}',
    '.ik-planet i{z-index:2;inset:21% 39% 34%;transform:skew(-26deg);background:#101014}',
    '.ik-tv:before{inset:15% 0 3%;background:currentColor;border-radius:.16em;box-shadow:0 0 0 .04em #111}',
    '.ik-tv i{left:33%;top:-5%;width:34%;height:30%;border:solid currentColor;border-width:0 .065em .065em 0;transform:rotate(45deg)}',
    '.ik-tv b{inset:26% 9% 16%;background:linear-gradient(#dc40ff,#459eff,#60e89e,#ffdb00,#ff4438);border:.07em solid #080808;border-radius:.13em}',
    '.ik-boot{position:fixed;inset:0;z-index:7;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;background:repeating-linear-gradient(-45deg,#080808 0 4px,#101010 4px 8px);animation:ik-boot 1.12s ease-out forwards}',
    '.ik-boot .ik-pet{width:106px;height:106px;background:#ffe400;border-radius:50%;border:5px solid #101010;outline:3px solid #ffe400;z-index:2}',
    '.ik-ear{width:82px;height:38px;position:relative;margin-bottom:-6px}',
    '.ik-ear:before,.ik-ear:after{content:"";position:absolute;left:10%;width:24px;height:66px;transform:rotate(-16deg);background:#161616;border:4px solid #ffe400;border-radius:50px}',
    '.ik-ear:after{left:62%;transform:rotate(16deg)}',
    '.ik-boot>b{font:italic 900 27px/2 "Arial Black",Arial}',
    '.ik-boot>i{height:5px;width:186px;transform-origin:left;background:#ffe500;animation:ik-load .82s ease-out}',
    '@keyframes ik-load{from{transform:scaleX(0)}to{transform:scaleX(1)}}',
    '@keyframes ik-boot{0%,73%{opacity:1}99%{opacity:0}100%{opacity:0;visibility:hidden;top:100%}}',
    '.profile-info-stack:has(.zz-key:target) .ik-boot{display:none}',
    '@media(max-width:1130px){',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target))>div:last-child:not(.pp-uc-about-me){margin-right:18%!important}',
    '.ik-dock{padding:0 5%}',
    '}',
    '@media(max-width:960px){',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)){grid-template-rows:54px 410px 82px!important}',
    '.ik-proxy{grid-area:2/1;align-self:start;position:relative;top:13px;margin-left:3.5%;z-index:2;width:230px}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) :is(.profile-info-stack-inner-flex,.pp-uc-followers-count){grid-area:2/1;align-self:start;margin:42px 0 0 calc(3.5% + 58px)!important}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) .profile-info-stack-inner-flex{transform:translateY(-15px)}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) .pp-uc-followers-count{transform:translateY(4px)}',
    '.ik-proxy i{left:58px;width:105px}',
    '.ik-level{font-size:16px}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) .profile-info-stack-inner>button,',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target))>div:last-child:not(.pp-uc-about-me){grid-area:2/1;align-self:start;justify-self:start;margin:79px 0 0 3.5%!important}',
    '.ik-dock{padding:0 1%}',
    '.ik-launch strong{font-size:11px}',
    '.ik-caption{left:3.5%}',
    '.ik-walls{left:3.5%}',
    '.ik-events{right:3%}',
    '}',
    '@media(max-width:700px) and (orientation:portrait), (max-width:570px){',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)){grid-template-rows:55px clamp(432px,123vw,675px) clamp(158px,40vw,200px)!important;padding-bottom:68px!important}',
    '.ik-proxy{top:9px;width:196px;padding:2px 9px 2px 2px}',
    '.ik-proxy .zz-img{height:36px;width:36px}',
    '.ik-proxy i{left:45px;width:97px;bottom:3px}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) :is(.profile-info-stack-inner-flex,.pp-uc-followers-count){margin:32px 0 0 calc(3.5% + 45px)!important}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) .pp-uc-title{font-size:14px!important}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) .pp-uc-followers-count{font-size:10px!important;transform:translateY(2px)}',
    '.ik-level{font-size:14px}',
    '.ik-level small{font-size:7px}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) .profile-info-stack-inner>button,',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target))>div:last-child:not(.pp-uc-about-me){margin:60px 0 0 3.5%!important}',
    '.ik-stage .ik-art{height:119%;width:134%;left:-24%;top:14%}',
    '.ik-stage .ik-place{object-position:65% center}',
    '.ik-events{top:19%;height:55%;right:2%}',
    '.ik-events h3{font-size:14px;border-width:2px}',
    '.ik-events h3:before,.ik-events h3:after{background-size:4px 4px}',
    '.ik-ad{border-width:2px}',
    '.ik-ad b{font-size:clamp(10px,2.65vw,15px);bottom:20%}',
    '.ik-ad span{font-size:clamp(8px,1.86vw,12px);line-height:1.15;min-height:20%;display:grid;align-items:center}',
    '.ik-all{font-size:10px}',
    '.ik-caption{bottom:17%;padding-right:23px}',
    '.ik-caption h2{font-size:clamp(42px,11vw,65px)}',
    '.ik-location{font-size:10px}',
    '.ik-tag{font-size:12px}',
    '.ik-walls{bottom:4%;gap:8px}',
    '.ik-switch{width:clamp(32px,9vw,46px)}',
    '.ik-dock{grid-template-columns:repeat(4,1fr);background:#0a0a0c;padding:0}',
    '.ik-launch{background:linear-gradient(#151519 66%,#050506 66%)}',
    '.ik-flag{top:-4%;font-size:11px}',
    '.ik-icon{font-size:clamp(30px,8.7vw,42px)}',
    '.ik-launch strong{font-size:clamp(10px,2.75vw,15px)}',
    '}',
    '@media(orientation:landscape) and (max-height:560px) and (min-width:571px){',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)){grid-template-rows:55px max(238px,calc(100vh - 121px)) 66px!important}',
    '.ik-events{height:94%;top:3%}',
    '.ik-events h3{font-size:14px}',
    '.ik-ad b{font-size:11px}',
    '.ik-ad span,.ik-all{font-size:9px}',
    '.ik-caption h2{font-size:39px}',
    '.ik-location,.ik-tag{font-size:10px}',
    '.ik-walls{padding:4px;bottom:4%}',
    '.ik-switch{width:28px}',
    '.ik-launch strong{font-size:10px}',
    '.ik-icon{font-size:29px}',
    '.ik-proxy{transform:scale(.85);transform-origin:top left;top:7px}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) :is(.profile-info-stack-inner-flex,.pp-uc-followers-count){margin:31px 0 0 calc(3.5% + 48px)!important}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) .pp-uc-title{font-size:14px!important}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) .profile-info-stack-inner>button,',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target))>div:last-child:not(.pp-uc-about-me){margin-top:59px!important}',
    '}',
    '@media(prefers-reduced-motion:reduce){.ik-boot{display:none!important}}',
    '.ik-art{mask-image:linear-gradient(90deg,transparent,black 12%,black 74%,transparent 86%)}',
    '.zz-tabs a,.zz-tabs a:first-child{font-size:clamp(12px,1.1vw,21px)}',
    '.zz-tabs a.zz-t-search{flex:1.42}',
    '.zz-tabs a.zz-t-feed{flex:1.15}',
    '.zz-tabs a.zz-t-lobby{flex:.84;color:#ffdd00!important}',
    '.profile-info-stack:has(.zz-k-feed:target) .zz-t-feed{color:#000!important}',
    '.profile-info-stack:has(.zz-k-feed:target) .zz-t-feed:before{background:#ffdf00}',
    '.zz-panel{animation:ik-enter .28s ease-out}',
    '@keyframes ik-enter{from{opacity:.35;transform:translateY(8px)}to{opacity:1;transform:none}}',
    '.zz-mini:hover,.zz-pick:hover,.zz-spin:hover,.zz-btn:hover,.ik-launch:hover .ik-icon{animation:ik-pulse .8s infinite alternate}',
    '@keyframes ik-pulse{to{filter:hue-rotate(19deg) brightness(1.12)}}',
    '.zz-file{padding:2.8%;align-items:flex-end}',
    '.zz-file:after{background:linear-gradient(60deg,#010107b0,transparent 48%),linear-gradient(-74deg,#15151a 27%,#030303 27% 32%,transparent 32.1%)}',
    '.zz-file .zz-setting{opacity:.31;filter:grayscale(.66)}',
    '.zz-file .zz-figure:not(.zz-photo){left:7%;height:100%;width:52%;bottom:0}',
    '.zz-figure:not(.zz-photo) .zz-img,.ik-member .ik-unit-art{animation:ik-idle 5s ease-in-out infinite alternate}',
    '.zz-figure.zz-photo{left:13%;bottom:15%;width:37%}',
    '.zz-file .zz-brief{gap:1.25vw;width:34%;z-index:1;pointer-events:none}',
    '.zz-file .zz-brief a{pointer-events:auto}',
    '.ik-base,.ik-story,.ik-gallery,.ik-subtabs,.ik-bio{display:flex;flex-direction:column;align-items:flex-start;gap:1vw}',
    '.ik-base{padding:1.1vw 1.5vw;background:linear-gradient(95deg,#08080be8,#16161ccb 65%,transparent);border-left:5px solid #ffe600;border-radius:1.2vw}',
    '.ik-base h2{font-size:clamp(30px,3.4vw,75px)}',
    '.ik-base .ik-id{display:flex;gap:13px;align-items:center;font-size:clamp(15px,1.32vw,26px);font-style:italic}',
    '.ik-id small{display:block;color:#ddd;font-size:.7em;margin-top:.38em;letter-spacing:.05em}',
    '.ik-seal{position:relative;display:block;border-radius:50%;width:2.55em;height:2.55em;background:#1d1e24;outline:3px solid #ffe600;border:3px solid black}',
    '.ik-seal b{position:absolute;inset:16%;background:#fff;clip-path:polygon(0 0,50% 38%,100% 0,81% 73%,50% 100%,19% 73%)}',
    '.ik-seal-1{outline-color:#dc79ff}',
    '.ik-seal-1 b{clip-path:polygon(50% 0,66% 34%,100% 50%,66% 66%,50% 100%,34% 66%,0 50%,34% 34%)}',
    '.ik-seal-2{outline-color:#7ee5ff}',
    '.ik-seal-2 b{clip-path:polygon(50% 0,100% 32%,79% 32%,89% 65%,50% 100%,11% 65%,21% 32%,0 32%)}',
    '.ik-seal-3{outline-color:#ff6b64}',
    '.ik-seal-3 b{clip-path:polygon(0 15%,33% 48%,50% 0,67% 48%,100% 15%,93% 90%,7% 90%)}',
    '.ik-subtabs{position:absolute;left:48%;bottom:10%;width:14%;align-items:stretch;gap:.8vw}',
    '.ik-subtabs a,.ik-back{border-radius:40px;background:#0c0c10eb;border:2px solid #48484c;box-shadow:0 0 0 2px #080808;font-size:clamp(14px,1.3vw,24px);font-style:italic;line-height:1.85;text-align:center;transform:skewX(-10deg)}',
    '.ik-subtabs a:hover,.ik-back:hover{border-color:#ffeb00}',
    '.profile-info-stack:has([id^="zz-agent-"]:target) .ik-sub-0,',
    '.profile-info-stack:has([id^="zz-story-"]:target) .ik-sub-1,',
    '.profile-info-stack:has([id^="zz-gallery-"]:target) .ik-sub-2{color:#040404;background:#ffeb00;border-color:#ffeb00}',
    '.ik-gallery,.ik-story,.ik-member{display:none}',
    '.profile-info-stack:has(:is([id^="zz-story-"],[id^="zz-gallery-"],[id^="zz-squad-"]):target) .ik-base,',
    '.profile-info-stack:has([id^="zz-squad-"]:target) .zz-figure{display:none}',
    '.profile-info-stack:has([id^="zz-story-"]:target) .ik-story{display:flex}',
    '.profile-info-stack:has([id^="zz-gallery-"]:target) .ik-gallery{display:grid}',
    '.ik-story{padding:1.2em;border-radius:1.25em;background:#080809dd}',
    '.ik-story .zz-body{background:none;padding:0}',
    '.ik-gallery{width:100%;grid-template-columns:repeat(3,1fr);gap:.55vw}',
    '.ik-gallery a{position:relative;border-radius:14px;overflow:hidden;border:3px solid #444;background:#131318}',
    '.ik-gallery a:hover{border-color:#ffeb00}',
    '.ik-gallery .zz-img{width:100%;aspect-ratio:.81;object-position:50% 15%}',
    '.ik-gallery b{position:absolute;bottom:4px;right:5px;background:#000a;padding:3px}',
    '.ik-picks{display:flex;gap:.7vw}',
    '.ik-picks a{width:clamp(36px,4.1vw,86px);aspect-ratio:1;overflow:hidden;border-radius:12px;background:white;border:2px solid #000}',
    '.ik-picks a:hover{outline:3px solid #ffe800}',
    '.ik-picks .zz-img{width:100%;height:100%}',
    '.ik-member{position:absolute;inset:0;pointer-events:none}',
    '.ik-member .ik-unit-art{position:absolute;left:7%;width:52%;height:100%;object-fit:contain;object-position:center bottom}',
    '.ik-bio{position:absolute;bottom:32%;left:3%;width:32%;padding:1vw;background:#08080bdf;border-radius:15px}',
    '.ik-bio h2{font-size:clamp(20px,2.5vw,46px)}',
    '.ik-bio h3{color:#ffe500}',
    '.zz-guide{right:3%;width:32%}',
    '.zz-rail{transform:skewX(11deg);padding:10px 4% 38px}',
    '.zz-mini .zz-cover{transform:skewX(-11deg) scale(1.2)}',
    '.zz-mini{aspect-ratio:.94;border-radius:8px}',
    '.zz-mini:nth-child(3n+2){top:2.9vw}',
    '.zz-guide>.zz-btn{transform:skewX(-12deg)}',
    '.profile-info-stack:has(:is(.zz-k-feed,.zz-k-mail,.zz-k-events):target) .ik-network{display:block!important}',
    '.ik-network{padding:2.2%;background:radial-gradient(#ffffff08 1px,transparent 1px) 0 0/5px 5px,linear-gradient(120deg,#25252c,#0a0a0e)}',
    '.ik-social,.ik-board,div.ik-mail,.ik-thread,.ik-post{display:none}',
    '.profile-info-stack:has(.zz-k-feed:target) .ik-social,',
    '.profile-info-stack:has(.zz-k-events:target) .ik-board,',
    '.profile-info-stack:has(.zz-k-mail:target) div.ik-mail{display:block}',
    '.ik-head{display:flex;align-items:center;gap:1.3em;margin-bottom:1.5vw}',
    '.ik-head h2{font-size:clamp(30px,3vw,65px);color:#ffea00}',
    '.ik-head small{color:#acabb1;font-size:clamp(13px,1vw,20px)}',
    '.ik-head a{margin-left:auto}',
    '.ik-feed{display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(2,minmax(200px,18vw));gap:1.1vw}',
    '.ik-entry,.ik-notice{position:relative;overflow:hidden;border-radius:1.45vw;border:3px solid #060606;box-shadow:0 0 0 2px #39393f;z-index:0;transition:transform .2s}',
    '.ik-entry:first-child{grid-row:span 2}',
    '.ik-entry:hover,.ik-notice:hover{transform:rotate(-1deg) scale(1.016);box-shadow:0 0 0 3px #ffeb00}',
    '.ik-entry .ik-thumbnail,.ik-notice .zz-img,.ik-chat-bg{position:absolute;inset:0;width:100%;height:100%;z-index:-2}',
    '.ik-entry .ik-author{position:absolute;right:-5%;top:0;width:72%;height:120%;object-position:50% 12%;z-index:-1}',
    '.ik-copy,.ik-notice span{position:absolute;bottom:0;width:100%;background:linear-gradient(transparent,#08080bea 50%);padding:2.7vw 1.2vw 1.2vw}',
    '.ik-copy b,.ik-notice b{display:block;font-size:clamp(18px,1.7vw,36px);text-shadow:0 2px 2px black;letter-spacing:-.055em}',
    '.ik-copy small{display:block;margin-top:.6em;color:#ffe800;font-size:clamp(12px,1vw,20px)}',
    '.profile-info-stack:has([id^="zz-post-"]:target) .ik-feed{display:none}',
    '.ik-post{position:relative;flex-direction:column;gap:13px;padding:2%;background:#08080d;border-radius:22px;max-width:980px;margin:auto}',
    '.ik-post h2{font-size:clamp(25px,2.3vw,50px)}',
    '.ik-back{position:absolute;right:3%;padding:0 14px;font-size:15px}',
    '.ik-who{display:flex;gap:10px;align-items:center;font-size:clamp(14px,1.3vw,24px)}',
    '.ik-who .zz-img,.ik-from .zz-img{width:46px;height:46px;object-position:50% 15%;border-radius:50%;background:#35353d}',
    '.ik-who:hover{color:#ffe500!important}',
    '.ik-attached{position:relative;border:2px solid #353538;border-radius:13px;overflow:hidden}',
    '.ik-attached .zz-img{width:100%;height:clamp(100px,10vw,200px)}',
    '.ik-attached span{position:absolute;bottom:8px;left:8px;padding:7px 12px;background:#09090ded;border-radius:40px;font-size:14px}',
    '.ik-reply{display:flex;align-items:center;gap:16px;padding:7px;border-bottom:1px solid #333}',
    '.ik-reply .ik-who{flex:none;width:24%;font-size:15px}',
    '.ik-reply .zz-img{width:30px;height:30px}',
    '.ik-reply .zz-body{font-size:15px}',
    '.ik-post>.zz-btn{align-self:flex-end}',
    '.ik-mailbox{display:grid;grid-template-columns:31% 1fr;gap:2vw;min-height:clamp(420px,36vw,720px)}',
    '.ik-inbox,.ik-thread{flex-direction:column;gap:1.2vw}',
    '.ik-inbox{display:flex}',
    '.ik-from{display:flex;align-items:center;gap:1.1vw;color:white;background:#08080b;border-radius:100px;border:3px solid #404044;padding:.58vw;font-size:clamp(16px,1.6vw,28px)}',
    '.ik-from small{display:block;font-size:.61em;opacity:.8;margin-top:3px}',
    '.ik-from:hover{border-color:#ffea00}',
    '.ik-from .zz-img{width:clamp(48px,5.4vw,98px);height:auto;aspect-ratio:1}',
    '.profile-info-stack:has(#zz-mail:target) .ik-thread-0{display:flex}',
    '.profile-info-stack:has(#zz-mail:target) .ik-from-0{background:#ffe500;color:black}',
    '.ik-thread{position:relative;z-index:0;padding:4%;border-radius:25px;overflow:hidden;align-items:flex-start;background:#04040a}',
    '.ik-chat-bg{opacity:.42}',
    '.ik-thread .ik-who{background:black;border-radius:60px;padding:4px 20px 4px 4px}',
    '.ik-bubble{color:#101014;background:white;border-radius:0 22px 22px 22px;padding:14px 22px;margin-left:50px;max-width:78%;font:800 clamp(16px,1.3vw,25px)/1.25 Arial;animation:ik-rise .32s ease-out backwards}',
    '.ik-bubble:nth-child(4){animation-delay:.2s}',
    '.ik-bubble:nth-child(5){animation-delay:.4s}',
    '.ik-thread>.zz-btn{margin-top:auto;align-self:flex-end}',
    '.ik-notices{display:grid;grid-template-columns:repeat(6,1fr);grid-template-rows:repeat(2,minmax(195px,18vw));gap:1.25vw}',
    '.ik-notice{grid-column:span 2}',
    '.ik-notice:nth-child(-n+2){grid-column:span 3}',
    '.ik-notice small{color:#ffeb00;letter-spacing:.1em}',
    '.ik-notice b{font-size:clamp(25px,2.7vw,56px);font-style:italic}',
    '.ik-brand{position:absolute;inset:0;pointer-events:none}',
    '.ik-stamp{position:absolute;bottom:6%;right:3%;transform:rotate(-8deg) skewX(-10deg);font:1000 clamp(18px,2vw,44px)/1 "Arial Black",Arial;letter-spacing:-.05em;border:4px solid;padding:.22em .48em;border-radius:.3em;color:#ffd000;opacity:.86}',
    '.ik-stamp:before{content:"";position:absolute;inset:-.53em 0 auto;height:.28em;background:repeating-linear-gradient(90deg,currentColor 0 3px,transparent 3px 5px,currentColor 5px 6px,transparent 6px 10px)}',
    '.zz-board-0 h2{font-family:"Arial Black",Arial;color:#ff96ce;transform:rotate(-6deg);text-shadow:-2px 0 #050505,2px 0 #050505,0 -2px #050505,0 2px #050505,-1.5px -1.5px #050505,1.5px -1.5px #050505,-1.5px 1.5px #050505,1.5px 1.5px #050505,4px 6px #5c1137,7px 9px #1c0715}',
    '.ik-brand-0 .ik-stamp{color:#ffbada;border-radius:60px}',
    '.ik-brand-0 i{clip-path:polygon(50% 100%,0 40%,10% 0,35% 0,50% 20%,65% 0,90% 0,100% 40%);height:1.8vw;width:2vw;background:#ff9dcc}',
    '.zz-board-1 h2{color:#cafbff;font-family:Impact,"Arial Black",Arial;font-size:clamp(48px,5.7vw,100px);text-transform:uppercase;letter-spacing:-.035em;text-shadow:-2px 0 #050505,2px 0 #050505,0 -2px #050505,0 2px #050505,-1.5px -1.5px #050505,1.5px -1.5px #050505,-1.5px 1.5px #050505,1.5px 1.5px #050505,4px 4px #177899}',
    '.ik-brand-1 .ik-stamp{color:#b7f9ff;transform:rotate(-2deg);border-radius:0}',
    '.zz-board-1 .zz-poster:before{background:repeating-linear-gradient(55deg,#b9eeff22 0 2px,transparent 2px 8px);clip-path:polygon(0 0,45% 0,22% 100%,0 100%)}',
    '.zz-board-2 h2{color:#ffedbd;font-style:normal;line-height:1.02;text-shadow:-2px 0 #050505,2px 0 #050505,0 -2px #050505,0 2px #050505,-1.5px -1.5px #050505,1.5px -1.5px #050505,-1.5px 1.5px #050505,1.5px 1.5px #050505,3px 4px #970027}',
    '.ik-brand-2 .ik-stamp{color:#ff6868;background:#250509;border:5px double;transform:rotate(4deg)}',
    '.ik-brand-2 i{height:3vw;width:1.2vw;clip-path:polygon(60% 0,100% 100%,0 66%);background:linear-gradient(115deg,#ffe29c,#d41f21)}',
    '.zz-board-3 h2{font-size:clamp(36px,4.5vw,84px);letter-spacing:-.08em;color:#ffe652}',
    '.ik-brand-3 .ik-stamp{color:#170e00;background:#ffcd47;border:6px double #170e00}',
    '.ik-brand-3 i{height:1.35vw;width:1.35vw;border:3px double #b67400;border-radius:50%}',
    '.ik-brand-4 i{background:#68ffca;box-shadow:0 0 6px #00fffa;border-radius:0}',
    '@media(max-width:1130px){',
    '.zz-tabs a,.zz-tabs a:first-child{font-size:clamp(11px,1.2vw,14px)}',
    '.zz-tabs a.zz-t-search{flex:1.56}',
    '.ik-base{padding:12px}',
    '.ik-subtabs{left:45%}',
    '.zz-file .zz-brief{width:40%}',
    '.zz-guide{right:2%}',
    '.ik-gallery{grid-template-columns:repeat(3,1fr)}',
    '.ik-seal{font-size:14px}',
    '.ik-board .ik-notice span,.ik-copy{padding:30px 12px 13px}',
    '}',
    '@media(max-width:960px){',
    '.zz-tabs a,.zz-tabs a:first-child{font-size:clamp(11px,1.75vw,16px)}',
    '.zz-file .zz-figure:not(.zz-photo),.ik-member .ik-unit-art{left:3%;width:58%}',
    '.zz-file .zz-figure.zz-photo{bottom:33%}',
    '.zz-guide{width:35%}',
    '.zz-mini .zz-foot{font-size:9px}',
    '.ik-story{padding:12px}',
    '.ik-subtabs{left:44%;width:16%}',
    '.ik-subtabs a{font-size:13px}',
    '.ik-rates{gap:9px}',
    '.zz-board-1 h2{font-size:41px}',
    '.ik-head{margin-bottom:16px}',
    '.ik-mailbox{grid-template-columns:33% 1fr}',
    '}',
    '@media(max-width:700px){',
    '.zz-tabs a,.zz-tabs a:first-child{font-size:clamp(9px,2.49vw,14px);line-height:1.07}',
    '.zz-tabs a.zz-t-search{flex:1.16;white-space:normal;padding:0 1.3vw}',
    '.zz-tabs a.zz-t-feed{flex:1.18}',
    '.zz-tabs a.zz-t-agent{flex:.94}',
    '.zz-tabs a:before{transform:skewX(-13deg)}',
    '.zz-tabs a:hover{transform:none}',
    '.zz-file{padding:0 11px 60px;min-height:380px}',
    '.zz-file .zz-brief{width:63%;gap:8px}',
    '.ik-subtabs{position:absolute;left:4%;width:92%;bottom:12px;flex-direction:row;gap:8px}',
    '.ik-subtabs a{flex:1;line-height:2.25}',
    '.zz-file .zz-figure:not(.zz-photo),.ik-member .ik-unit-art{left:35%;width:76%;height:97%;object-fit:cover;object-position:center top;top:2%}',
    '.zz-file .zz-figure.zz-photo{left:41%;top:6%;width:56%}',
    '.zz-file .zz-figure:not(.zz-photo) .zz-img{height:100%;object-fit:cover;object-position:center top}',
    '.ik-base{border-radius:12px;padding:9px 4px 9px 8px;gap:9px;border-left-width:3px}',
    '.ik-base h2{font-size:clamp(22px,5.8vw,30px)}',
    '.ik-base .ik-id{font-size:13px;gap:9px}',
    '.ik-seal{font-size:12px}',
    '.ik-story{gap:7px;padding:9px}',
    '.ik-story .zz-body{padding:0;font-size:12px}',
    '.ik-picks{gap:4px}',
    '.ik-picks a{width:clamp(29px,8.3vw,41px);border-radius:8px}',
    '.ik-bio{width:56%;padding:11px;bottom:41%}',
    '.ik-bio .zz-body{font-size:11px}',
    '.ik-bio h3{font-size:13px}',
    '.ik-bio h2{font-size:21px}',
    '.ik-gallery{width:91%;gap:3px}',
    '.ik-gallery .zz-img{aspect-ratio:.77}',
    '.ik-gallery a{border-radius:9px;border-width:2px}',
    '.zz-guide{width:100%;right:auto}',
    '.zz-rail{transform:none;padding:8px 8px 20px}',
    '.zz-mini:nth-child(3n+2){top:0}',
    '.zz-mini:nth-child(even){top:6px}',
    '.zz-mini .zz-cover{transform:none}',
    '.zz-mini{aspect-ratio:.82}',
    '.zz-mini .zz-foot{font-size:clamp(8px,2.2vw,12px)}',
    '.ik-network{padding:12px 9px 20px}',
    '.ik-head{gap:6px}',
    '.ik-head small{display:none}',
    '.ik-head h2{font-size:25px}',
    '.ik-head .zz-btn{font-size:11px!important;height:31px!important}',
    '.ik-feed{grid-template-columns:1fr 1fr;grid-template-rows:repeat(3,clamp(138px,40vw,225px));gap:8px}',
    '.ik-entry,.ik-notice{border-radius:12px}',
    '.ik-entry:first-child{grid-row:auto;grid-column:span 2}',
    '.ik-entry .ik-author{width:95%;height:110%}',
    '.ik-copy b,.ik-notice b{font-size:clamp(14px,3.7vw,23px)}',
    '.ik-copy small{font-size:10px}',
    '.ik-board .ik-notice span,.ik-copy{padding:28px 8px 8px}',
    '.ik-post{border-radius:16px;padding:12px;gap:11px}',
    '.ik-post h2{font-size:23px}',
    '.ik-post .zz-body,.ik-reply .zz-body{font-size:13px}',
    '.ik-who .zz-img{width:34px;height:34px}',
    '.ik-back{font-size:11px;line-height:2.3}',
    '.ik-reply{align-items:flex-start;gap:6px;flex-direction:column}',
    '.ik-reply .zz-img{width:23px;height:23px}',
    '.ik-reply .ik-who{width:auto;font-size:12px}',
    '.ik-attached span{font-size:11px}',
    '.ik-notices{grid-template-rows:repeat(2,145px) 164px;gap:8px}',
    '.ik-board .ik-notice{grid-column:span 3;font-size:11px}',
    '.ik-board .ik-notice:first-child{grid-column:span 6}',
    '.ik-mailbox{display:flex;flex-direction:column;gap:14px}',
    '.ik-inbox{flex-direction:row;gap:5px}',
    '.ik-from{flex:1;min-width:0;flex-direction:column;border-radius:14px;font-size:11px;padding:6px 0}',
    '.ik-from small{display:none}',
    '.ik-from .zz-img{width:38px}',
    '.ik-thread{min-height:365px;gap:14px}',
    '.ik-bubble{font-size:14px;margin-left:25px;padding:12px}',
    '.ik-stamp{display:none}',
    '.zz-board .zz-rates h2{font-size:clamp(24px,6vw,39px)}',
    '.zz-board-1 .zz-rates h2{font-size:clamp(32px,9vw,55px)}',
    '.zz-board .zz-star{top:17%;bottom:auto}',
    '.zz-board-4 .zz-star{top:21%}',
    '.zz-board-0 .zz-rates{top:2%}',
    '}',
    '@media(max-height:560px) and (orientation:landscape) and (min-width:701px){',
    '.zz-panel{min-height:clamp(312px,calc(100vh - 126px),420px)}',
    '.zz-file{padding:15px}',
    '.zz-file .zz-figure:not(.zz-photo),.ik-member .ik-unit-art{width:48%;left:8%}',
    '.zz-file .zz-figure.zz-photo{width:29%;bottom:18%;top:auto}',
    '.zz-file .zz-brief{gap:7px}',
    '.ik-base h2{font-size:25px}',
    '.ik-base h3,.ik-story h3,.ik-bio h3{font-size:13px}',
    '.ik-base,.ik-story{padding:8px;gap:5px}',
    '.ik-story .zz-body,.ik-bio .zz-body{font-size:12px;line-height:1.22}',
    '.ik-base .ik-id{font-size:12px}',
    '.ik-seal{font-size:10px}',
    '.ik-picks a{width:30px}',
    '.ik-bio{bottom:35%;width:39%;padding:6px}',
    '.zz-btn,.zz-spin{height:32px!important;font-size:12px!important}',
    '.zz-pulls{padding:8px 2%}',
    '.zz-channels{width:17%;height:86%;top:1%}',
    '.zz-band{font-size:10px}',
    '.zz-board .zz-rates h2{font-size:30px}',
    '.zz-name{font-size:16px}',
    '.zz-guide{right:2%}',
    '.ik-stamp{font-size:13px}',
    '.ik-gallery{width:75%}',
    '}',
    '@media(prefers-reduced-motion:reduce){',
    '.pp-uc-about-me *,.pp-uc-about-me *:before,.pp-uc-about-me *:after{transition:none!important;animation:none!important}',
    '}',
    '.zz-win,.ik-chat,.ik-confirm{display:none}',
    '.profile-info-stack:has([id^="zz-hit-"]:target) .ik-solo,.profile-info-stack:has([id^="zz-ten-"]:target) .ik-many{display:flex}',
    '.zz-result .zz-win{min-width:0;width:100%}',
    '@media(max-width:960px) and (min-width:701px){',
    '.ik-proxy{width:248px}',
    '}',
    '@media(orientation:landscape) and (max-height:560px) and (min-width:701px){',
    '.profile-info-stack:has(.zz-key:not(.zz-k-home,.zz-k-lobby):target){grid-template-rows:98px auto auto auto auto;padding-bottom:6px!important}',
    '.zz-tabs{height:33px;margin-bottom:9px}',
    '.zz-tabs .zz-t-search:after{right:1%;top:-5px}',
    '.zz-panel{min-height:clamp(250px,calc(100vh - 108px),445px);margin-bottom:0}',
    '.zz-file{padding:10px}',
    '.ik-base,.ik-story{gap:4px;padding:6px 8px}',
    '.ik-story .zz-body{font-size:11.5px}',
    '.ik-tags span,.zz-tags span{font-size:10px}',
    '.ik-base h2{font-size:22px}',
    '.ik-subtabs{bottom:6%}',
    '.ik-subtabs a{font-size:12px}',
    '.ik-walls{bottom:5%}',
    '.ik-seal{font-size:9px}',
    '.ik-picks a{width:27px}',
    '.ik-bio{bottom:37%;width:36%}',
    '.zz-guide{padding-top:6px}',
    '.zz-channels{height:83%;width:16%}',
    '.zz-band .zz-img{width:29%;aspect-ratio:1.17}',
    '.ik-ad b{display:none}',
    '.ik-ad span{white-space:nowrap;letter-spacing:-.045em;font-size:8px;line-height:1.35}',
    '.zz-rates{gap:6px}',
    '.zz-name{font-size:14px}',
    '.zz-pulls{padding:6px 2%}',
    '.ik-gallery{width:72%}',
    '}',
    '@media(min-width:961px) and (max-width:1130px){',
    '.ik-proxy{width:253px}',
    '}',
    '@media(min-width:961px) and (max-height:560px) and (orientation:landscape){',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)){grid-template-rows:70px max(260px,calc(100vh - 136px)) 66px!important}',
    '.ik-proxy{transform:none;top:auto}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) :is(.profile-info-stack-inner-flex,.pp-uc-followers-count){margin:0 0 0 calc(26% + 62px)!important}',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)) .profile-info-stack-inner>button,',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target))>div:last-child:not(.pp-uc-about-me){margin-top:0!important}',
    '}',
    '@media(max-width:570px){',
    '.zz-tabs a,.zz-tabs a:first-child{font-size:clamp(9px,2.65vw,14px)}',
    '}',
    '@media(min-width:961px) and (min-height:561px){',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)){grid-template-rows:clamp(70px,6vw,104px) clamp(34vw,calc(100vh - 14.4vw),46vw) clamp(92px,8.4vw,185px)!important}',
    '.ik-events{max-width:18vw}',
    '}',
    '@media(min-width:701px) and (max-width:960px) and (min-height:561px){',
    '.profile-info-stack:not(:has(.zz-key:not(.zz-k-lobby):target)){grid-template-rows:55px min(64vw,calc(100vh - 137px)) 82px!important}',
    '}',
    '@media(prefers-reduced-motion:reduce){.ik-ad:nth-child(n+4){display:none}}',
    '.zz-broadcast{display:none;position:absolute;inset:0;align-items:center;justify-content:center;overflow:hidden;pointer-events:none;background:radial-gradient(ellipse at 50% 28%,#1d3453,#04101e 74%,#02050b);z-index:1}',
    '.profile-info-stack:has(.zz-k-search:target:not([id^="zz-channel-"])) .zz-broadcast{display:flex}',
    '.rig{width:100%;aspect-ratio:9/4;position:relative;flex:none;font-size:min(8vw,145px);transform-origin:55.65% 54%}',
    '.transport,.zz-crt,.zz-film,.zz-strip,.speaker-bank{position:absolute;inset:0}',
    '.zz-film{overflow:hidden}',
    '.zz-strip{animation:tape 6.4s steps(1) both}',
    '.zz-strip .zz-img{width:800%!important;height:1600%!important;object-fit:fill!important}',
    '.rig:after{content:"";position:absolute;inset:-2px;pointer-events:none;background:linear-gradient(#06112088,transparent 6%,transparent 93%,#040a15b3),repeating-linear-gradient(transparent 0 2px,#0001 2px 3px)}',
    '.zz-skip{display:none;position:absolute;right:4%;top:4%;z-index:4;background:#07070bdd;border:2px solid #444;border-radius:50px;width:clamp(83px,12vw,190px);height:clamp(33px,3.2vw,50px);color:white;align-items:center;justify-content:center;font-size:clamp(14px,1.25vw,24px);font-style:italic;visibility:hidden;animation:skip-window 8.72s steps(1)}',
    '.zz-skip:hover,.zz-skip:focus-visible{background:#fbec00;color:#111!important}',
    '@keyframes skip-window{0%{visibility:visible}100%{visibility:hidden}}',
    '.zz-crt{background:radial-gradient(ellipse at 50% -20%,#445372,transparent 65%),repeating-conic-gradient(from 268deg at 50% 110%,#557bbe17 0 3deg,transparent 6deg 12deg),linear-gradient(#061428,#071321 80%,#01030b)}',
    '.speaker-bank{inset:4% 18% 1%;background:linear-gradient(110deg,#192943,#040811 40%,#101d33);clip-path:polygon(40% 9%,55% 0,79% 28%,84% 52%,91% 55%,94% 78%,99% 78%,100% 98%,0 99%,5% 74%,10% 74%,14% 48%,22% 44%,25% 29%);animation:rack 1.45s 3.86s cubic-bezier(.16,.72,.19,1) both;transform-origin:50% 18%}',
    '.speaker-bank i{position:absolute;width:17%;aspect-ratio:1;left:52%;bottom:0;background:radial-gradient(circle,#02050c 9%,#283852 12%,#091022 42%,#02050b 47%,#293a55 52%,#040912 56%,#0e1b31 60%);border:2px solid #22324a;box-shadow:0 0 .14em #000;transform:skewY(-3deg)}',
    '.speaker-bank i:nth-child(2){left:69%}',
    '.speaker-bank i:nth-child(3){left:34%;bottom:33%;width:12%}',
    '.speaker-bank i:nth-child(4){left:34%;bottom:50%;width:12%}',
    '.speaker-bank i:nth-child(5){left:48%;bottom:59%;width:10%}',
    '.speaker-bank i:nth-child(6){left:72%;bottom:26%;width:11%}',
    '@keyframes rack{from{transform:scale(3) rotate(-8deg)}to{transform:none}}',
    '.lens{position:absolute;left:33%;top:17%;width:34%;height:65%;border-radius:8%;background:linear-gradient(122deg,#5e6670,#142031 32%,#030911 95%);box-shadow:.25em .14em .08em #060b16,0 .2em .7em black,inset 0 .02em #9cb0c4;animation:lens-shots 4.12s linear both}',
    '.lens:after{content:"";position:absolute;left:75%;bottom:4%;width:2%;aspect-ratio:1;border-radius:100%;background:#37fc86;box-shadow:-.1em 0 #68b7fb,-.2em 0 #fff,-1.4em 0 #fb4444}',
    '.glass{position:absolute;inset:6% 5% 11%;overflow:hidden;border-radius:12%;background:radial-gradient(#d6ebff,#829fc4);box-shadow:0 0 .33em #8cadf34d,0 0 0 .04em #03040c}',
    '.glass:after,.phosphor:after{content:"";position:absolute;inset:0;background:linear-gradient(130deg,#fff5,transparent 33%),repeating-linear-gradient(transparent 0 2px,#030a181f 2px 3px);box-shadow:inset 0 0 .25em #0305137a;pointer-events:none}',
    '.reel{position:absolute;width:99%;aspect-ratio:1;top:50%;left:50%;border-radius:50%;background:radial-gradient(circle at 50% 14%,#162852 10%,transparent 11%),radial-gradient(circle at 50% 86%,#162852 10%,transparent 11%),radial-gradient(circle at 14% 50%,#162852 10%,transparent 11%),radial-gradient(circle at 86% 50%,#162852 10%,transparent 11%),conic-gradient(#ff8d5b,#3faaf0,#ffd477,#70bfff,#ff8d5b);box-shadow:0 0 0 .025em #172044,.06em .07em #293454;animation:rewind 4.12s ease-in-out both}',
    '.reel b{position:absolute;inset:25%;background:linear-gradient(125deg,#00b8ea,#344db9 70%,#fff 71%);border-radius:100%;display:grid;align-items:center;text-align:center;color:#eee;font:italic 900 .33em/1 "Arial Black",Arial;letter-spacing:-.06em;box-shadow:0 0 0 .12em #ffdaab,0 0 0 .17em #223166}',
    '.cord{position:absolute;left:47%;top:0;height:100%;width:.4%;background:#070e1c;box-shadow:.02em 0 #0e1c31;animation:cord-cut 4.12s steps(1) both}',
    '@keyframes cord-cut{0%,65%,96%,100%{opacity:0}66%,95%{opacity:1}}',
    '@keyframes rewind{0%{transform:translate(-50%,-50%) rotate(-75deg) scale(1.5)}44%{transform:translate(-50%,-50%) rotate(520deg)}65%{transform:translate(-50%,-50%) rotate(870deg) scale(1.55)}100%{transform:translate(-50%,-50%) rotate(1420deg) scale(.69)}}',
    '@keyframes lens-shots{',
    '0%{opacity:0;transform:perspective(900px) rotateY(26deg) rotate(9deg) scale(2.1)}',
    '5%{opacity:1}33%{transform:perspective(900px) rotateY(8deg) rotate(2deg) scale(.92)}',
    '33.1%{transform:perspective(900px) rotateY(-36deg) rotate(-5deg) scale(1.85)}',
    '65%{transform:perspective(900px) rotateY(-27deg) rotate(-4deg) scale(.86)}',
    '65.1%{transform:perspective(900px) rotateY(-4deg) scale(1.83)}',
    '94%{opacity:1;transform:rotate(-4deg) scale(.88)}99%,100%{opacity:0;transform:scale(.75)}}',
    '.tube{position:absolute;overflow:visible}',
    '.rig:has(.zz-crt) .tube{background:linear-gradient(130deg,#8ebaff,#153a70 64%,#081427);border-radius:11%;box-shadow:0 0 0 .064em #070e1a,0 0 0 .09em #24334a,.08em .14em .14em #000;animation:stack-in .81s 4.3s cubic-bezier(.18,.75,.24,1) backwards}',
    '.rig:has(.zz-crt) .tube:nth-child(3n){background:linear-gradient(145deg,#ff826d,#932036)}',
    '.rig:has(.zz-crt) .tube:before{content:"◉";position:absolute;inset:0;display:grid;text-align:center;align-items:center;color:#021025b3;font-size:.78em}',
    '@keyframes stack-in{0%{opacity:0;translate:0 65%}100%{opacity:1;translate:0 0}}',
    '.phosphor{position:absolute;inset:-2%;border-radius:10%;overflow:hidden;background:radial-gradient(#a6f7ff,#098fee 65%,#122978);color:#26baff;box-shadow:0 0 .2em currentColor,0 0 .44em currentColor;animation:lock-in .54s ease-out both}',
    '.phosphor b{position:absolute;inset:0;display:grid;align-items:center;text-align:center;font:1000 .87em/.95 "Arial Black",Arial;transform:scaleX(1.32)}',
    '.phosphor b:before{content:"B";color:white;text-shadow:0 0 .12em white,0 .065em #1817257a}',
    '.profile-info-stack:has([id^="zz-hit-"]:target) .tube:not(.tv0) .phosphor{display:none}',
    '@keyframes lock-in{0%{opacity:0;transform:scaleY(.05)}18%{opacity:1;transform:scaleY(1);filter:brightness(1.75)}100%{opacity:1;filter:brightness(1)}}',
    '.zz-result{flex:1;flex-direction:column;align-items:center;justify-content:center;position:relative;z-index:2;gap:clamp(13px,2vw,38px);background:radial-gradient(#04041063 1px,transparent 1px) 0 0/4px 4px,linear-gradient(#06060cb8,transparent 50%,#07070ed9);animation:show-grid .62s 8.62s backwards}',
    '.zz-result h2{font:italic 900 clamp(32px,4.7vw,86px)/1 Impact,"Arial Black",Arial;text-transform:uppercase;letter-spacing:.01em;text-shadow:3px 4px #06060e;transform:skew(-6deg) scaleX(1.16);animation:sync-title .52s 8.77s backwards}',
    '.zz-result .zz-wins{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:.63vw;width:86%}',
    '.zz-result .zz-single{width:34%;grid-template-columns:1fr}',
    '.zz-result .zz-win{position:relative;aspect-ratio:1.5;overflow:hidden;border:2px solid #ffd685;background:linear-gradient(140deg,#32233a,#f99925);border-radius:.75vw;box-shadow:0 0 13px #ffaa4040;animation:decode .51s 9.01s cubic-bezier(.2,.85,.33,1) backwards}',
    '.zz-win:has(.zz-S){order:-2}',
    '.zz-win:has(.zz-A){order:-1}',
    '.zz-result .zz-win:has(.zz-A){border-color:#d58dff;background:linear-gradient(140deg,#201b44,#a935ce);box-shadow:0 0 13px #cd48ef50}',
    '.zz-result .zz-cover{object-position:center 23%}',
    '.zz-result .zz-win:after{content:"";position:absolute;inset:0;background:linear-gradient(36deg,#ff8400b8,transparent 44%),linear-gradient(transparent 68%,#080813de)}',
    '.zz-result .zz-win:has(.zz-A):after{background:linear-gradient(36deg,#af1cf7b8,transparent 44%),linear-gradient(transparent 68%,#080813de)}',
    '.zz-result .zz-win .zz-rank{position:absolute;z-index:2;bottom:5%;left:3%;font-size:clamp(19px,2.4vw,46px);background:none;color:#fff7b3;text-shadow:0 2px #e86500,0 0 10px #ff9a00;box-shadow:none}',
    '.zz-result .zz-win .zz-A{color:#ffe0ff;text-shadow:0 2px #aa00eb,0 0 10px #fa16ff}',
    '.zz-win .zz-foot{justify-content:flex-end;padding:4% 5% 4% 0;white-space:nowrap;background:none;font-size:clamp(10px,1vw,19px);text-shadow:1px 2px #000}',
    '.zz-single .zz-foot{font-size:clamp(14px,1.6vw,32px)}',
    '.zz-result .zz-win:hover,.zz-result .zz-win:focus-visible{border-color:#ffec00;box-shadow:0 0 0 3px #ffec00}',
    '.zz-actions{animation:show-grid .48s 9.55s backwards;justify-content:center}',
    '.zz-result .ik-confirm{background:#ffe100!important;border-color:#ffe100!important;color:#080808!important;min-width:clamp(118px,15vw,280px)}',
    '.zz-result .ik-chat{background:#0a0a10!important;border-color:#585862!important;color:white!important}',
    '@keyframes show-grid{from{opacity:0;visibility:hidden}to{opacity:1;visibility:visible}}',
    '@keyframes sync-title{0%{opacity:0;transform:skew(-14deg) scaleX(1.45);text-shadow:-18px 0 #9beeff,16px 0 #ff93ec}42%{opacity:1;text-shadow:5px 0 #b0defa,-3px 0 #ffc5fd}70%{text-shadow:-2px 0 #a2efff,1px 0 #ffa9fe}}',
    '@media(max-width:960px){',
    '.zz-result .zz-wins{width:87%}',
    '.zz-result .zz-single{width:32%}',
    '.zz-result .zz-win .zz-foot{font-size:1.1vw}',
    '.zz-result .zz-single .zz-foot{font-size:1.8vw}',
    '}',
    '.rig:has(.zz-film) .tv0:before{content:"";position:absolute;inset:-4%;border-radius:11%;background:repeating-linear-gradient(#b3eaff44 0 1px,transparent 1px 4px),radial-gradient(ellipse,#ccefff,#2985d9 47%,#123a78 90%);box-shadow:0 0 .25em #46adff;opacity:0;animation:track-screen 1.315s 5.09s linear}',
    '.rig{overflow:hidden}',
    '@keyframes track-screen{',
    '0%{opacity:0;transform:translate(38%,267%) scale(1.95)}',
    '4%{opacity:1;transform:translate(36%,232%) scale(1.87)}',
    '12%{transform:translate(28%,175%) scale(1.7)}',
    '20%{transform:translate(24%,134%) scale(1.5)}',
    '32%{transform:translate(18%,102%) scale(1.38)}',
    '48%{transform:translate(10%,58%) scale(1.22)}',
    '63%{transform:translate(5%,28%) scale(1.12)}',
    '80%{transform:translate(1%,6%) scale(1.05)}',
    '98%{opacity:1;transform:none}100%{opacity:0}}',
    '.zz-result .zz-win:hover .zz-foot{color:white;background:none}',
    '@media(max-width:700px){',
    '.rig{width:151%;font-size:12vw}',
    '.zz-result{gap:23px}',
    '.zz-result h2{font-size:7.2vw}',
    '.zz-result .zz-wins{width:95%;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}',
    '.zz-result .zz-single{grid-template-columns:1fr;width:84%}',
    '.zz-result .zz-win{aspect-ratio:1.98;border-radius:7px;border-width:1px}',
    '.zz-result .zz-single .zz-win{aspect-ratio:1.15}',
    '.zz-result .zz-win .zz-foot{font-size:2.6vw;min-height:0}',
    '.zz-result .zz-single .zz-foot{font-size:4vw}',
    '.zz-result .zz-win .zz-rank{font-size:5vw}',
    '.zz-result .zz-single .zz-rank{font-size:9vw}',
    '.zz-result .zz-win .zz-cover{object-position:50% 25%}',
    '.zz-result.ik-many{padding:20px 0}',
    '}',
    '@media(max-height:510px) and (orientation:landscape){',
    '.zz-result{gap:10px}',
    '.zz-result .zz-wins{width:min(67%,130vh);grid-template-columns:repeat(5,minmax(0,1fr))}',
    '.zz-result .zz-single{width:min(26%,59vh);grid-template-columns:1fr}',
    '.zz-result .zz-win{aspect-ratio:1.5}',
    '.zz-result .zz-win .zz-foot{font-size:1vw}',
    '.zz-result .zz-win .zz-rank{font-size:2.1vw}',
    '.zz-result h2{font-size:7vh}',
    '.rig{width:100%;font-size:8vw}',
    '}',
    '.profile-info-stack:has(.zz-key.fast:target) .zz-search :is(.zz-result,.zz-result *,.zz-skip,.rig,.rig *){animation:none!important}',
    '.profile-info-stack:has(.zz-key.fast:target) .rig{opacity:.27;filter:blur(4px)}',
    '.profile-info-stack:has(.zz-key.fast:target) .zz-strip{transform:translate(-700%,-1500%)}',
    '.profile-info-stack:has(.zz-key.fast:target) .zz-crt :is(.lens,.cord){display:none}',
    '@media(prefers-reduced-motion:reduce){',
    '.zz-search .rig{opacity:.27;filter:blur(4px)}',
    '.zz-strip{transform:translate(-700%,-1500%)}',
    '.zz-crt :is(.lens,.cord){display:none}',
    '}',
    '.zz-hd .zz-strip{visibility:hidden;animation:hd-tape 1.6s steps(1)}',
    '.zz-hd .zz-strip:nth-child(2){animation-delay:1.6s}',
    '.zz-hd .zz-strip:nth-child(3){animation-delay:3.2s}',
    '.zz-hd .zz-strip:nth-child(4){animation-delay:4.8s;animation-fill-mode:forwards}',
    '.zz-hd .zz-strip .zz-img{width:400%!important;height:800%!important}',
    '.zz-broadcast .rig{transform-origin:55.65% 54%;animation:tune-through 1.32s 8.12s both}',
    '.zz-broadcast:after{content:"";position:absolute;inset:0;background:#03070f;opacity:0;animation:black-in .55s ease-out}',
    '@keyframes black-in{from{opacity:1}}',
    '.encore,.enc{display:none;position:absolute;inset:0;overflow:hidden;pointer-events:none}',
    '.profile-info-stack:has(.g0:target:not(.fast)) .encore{display:block}',
    '.profile-info-stack:has(.g0:target) .zz-skip{animation-duration:14.70s}',
    '.profile-info-stack:has(.g0:target) .zz-result{animation-delay:14.57s}',
    '.profile-info-stack:has(.g0:target) .zz-result h2{animation-delay:14.74s}',
    '.profile-info-stack:has(.g0:target) .zz-result .zz-win{animation-delay:14.97s}',
    '.profile-info-stack:has(.g0:target) .zz-result .zz-actions{animation-delay:15.52s}',
    '.encore{z-index:3;opacity:0;background:radial-gradient(ellipse at 50% 57%,#798496,#262836 51%,#040715 87%);animation:house 6.56s 8.58s linear both;font-size:min(1vw,18px)}',
    '@keyframes house{0%,100%{opacity:0}4%,92%{opacity:1}}',
    '.proscenium,.burst{position:absolute;inset:0}',
    '.proscenium{background:radial-gradient(ellipse at 50% 98%,#e7ad6a9c,transparent 55%),linear-gradient(0deg,#03020a 3%,transparent 25%),repeating-linear-gradient(0deg,transparent 0 5em,#171f2b80 5em 5.2em);animation:dolly 5.6s 8.92s both}',
    '.proscenium:before{content:"";position:absolute;inset:0;background:linear-gradient(105deg,transparent 30%,#ffebb73b 31%,transparent 38%),linear-gradient(-105deg,transparent 30%,#ffebb73b 31%,transparent 38%);filter:blur(6px)}',
    '@keyframes dolly{0%{filter:brightness(.32);transform:scale(1.28) rotate(-5deg)}19%{filter:brightness(.75);transform:scale(.97)}24%{filter:brightness(1.65)}35%,58%{filter:brightness(1);transform:scale(1.05)}67%{filter:brightness(1.3) blur(5px);transform:scale(1.72) rotate(4deg)}78%,100%{filter:brightness(.8);transform:scale(1.54) rotate(-2deg)}}',
    '.rafters{position:absolute;left:27%;width:46%;height:42%;top:-25%;background:repeating-linear-gradient(90deg,#151722 0 2%,#434558 2.3% 2.8%,#0d0e19 3% 9%);border:1em solid #262432;box-shadow:0 .7em #080812,0 1em 2em #02020c;transform:perspective(35em) rotateX(-36deg) rotate(2deg);z-index:2}',
    '.rafters:before,.rafters:after{content:"";position:absolute;bottom:10%;width:36%;height:12%;background:radial-gradient(circle,#fffcf2 15%,#ffd891 21%,#ffc95d42 40%,transparent 60%) 0 0/20% 100%;filter:drop-shadow(0 0 .35em #ffc870)}',
    '.rafters:after{right:0}',
    '.rafters i{position:absolute;left:40%;bottom:0;width:20%;aspect-ratio:1;border-radius:50%;background:radial-gradient(#fffbe6 28%,#fbb361 35%,#37323e 42%,#151928 49%,#ffdfac 52%,#141729 60%);box-shadow:0 0 3em #ffc768}',
    '.banner-pair{position:absolute;left:29%;right:29%;top:13%;height:69%;display:flex;justify-content:space-between}',
    '.banner-pair b{background:linear-gradient(90deg,#725437,#e2cb99 10%,#ad986a 35%,#fce9b4 80%,#917144);color:#584425ba;box-shadow:inset 0 0 0 .04em #493c35,0 0 0 .016em #ffe9aa;display:flex;width:43%;align-items:center;justify-content:center;font:italic 1000 13em/1 "Arial Black",Arial;transform:skewY(10deg);text-shadow:0 .015em #fff4be7d}',
    '.banner-pair b:before{content:"";position:absolute;inset:19% 9%;border:.035em solid #47382b99;border-radius:44% 44% 47% 47%}',
    '.banner-pair b:last-child{transform:skewY(-10deg)}',
    '.cabinet{position:absolute;bottom:9%;left:12%;width:18%;height:65%;display:flex;flex-direction:column;justify-content:flex-end;transform:perspective(40em) rotateY(22deg)}',
    '.cabinet.mirror{right:12%;left:auto;transform:perspective(40em) rotateY(-22deg)}',
    '.cabinet i,.cabinet b{position:relative;background:linear-gradient(130deg,#525565,#0e1018 55%,#202333);border:.26em solid #181925;border-radius:.65em;box-shadow:0 0 0 .11em #696578,0 .6em 1.4em #0e0714;overflow:hidden}',
    '.cabinet i{width:100%;height:39%}',
    '.cabinet i:before,.cabinet i:after{content:"";position:absolute;top:0;left:0;height:100%;width:72%;background:radial-gradient(circle,#020206 8%,#616572 12%,#1a1d28 19%,#070812 35%,#343945 38%,#090d16 43%,#4a5363 46%,#090b18 49%,transparent 51%)}',
    '.cabinet i:after{left:64%;width:37%}',
    '.cabinet b{height:20%;background:radial-gradient(#ffb45f 15%,#613e23 22%,#34313b 36%,transparent 40%) 0 50%/17% 90% repeat-x,#0e1019}',
    '.runway{position:absolute;left:8%;bottom:-3%;width:84%;height:23%;clip-path:polygon(20% 0,80% 0,100% 100%,0 100%);background:linear-gradient(#898799,#393644 19%,#f3d9ae 20%,#242032 24%,#221e2e 47%,#a28b74 49%,#0c0a12 56%,#04040b)}',
    '.burst{background:radial-gradient(ellipse at 50% 85%,#fffcdf 1%,#ffb6337d 37%,transparent 68%),linear-gradient(transparent 43%,#ffc24edb 83%,transparent);animation:footlights 4.85s 9.64s both}',
    '@keyframes footlights{0%{opacity:0}11%{opacity:1;filter:brightness(2.4)}22%{opacity:.67;filter:brightness(1)}51%{opacity:.42}63%,100%{opacity:0}}',
    '.insignia{position:absolute;top:32%;left:2%;width:34%;text-align:center;color:#171622;transform:perspective(34em) rotateY(23deg) rotateZ(7deg);animation:stencil 2.54s 10.01s both;z-index:1}',
    '.insignia.right{left:auto;right:2%;transform:perspective(34em) rotateY(-23deg) rotateZ(-7deg)}',
    '.insignia b,.insignia span{display:block;font:1000 7.25em/.92 Impact,"Arial Black",Arial,sans-serif;letter-spacing:.005em;color:#22222d;text-shadow:-1px -1px #fff5d0,1px -1px #ffecba,1px 1px #f6d699,-1px 1px #e4bb7b,0 .038em #efe2cb,0 .078em #484551,0 .11em #a7a4a2,0 .136em #24232e,0 .2em .12em #100e19}',
    '.insignia span{font-size:3.16em;margin-top:.44em;letter-spacing:.035em}',
    '.insignia.right b{font:bold 6.4em/1.22 "Microsoft YaHei",sans-serif;letter-spacing:-.06em}',
    '.insignia.right span{font-size:4.45em;margin-top:.22em;letter-spacing:-.01em}',
    '@keyframes stencil{0%{opacity:0;scale:2;filter:blur(7px)}12%{opacity:1;scale:.91;filter:brightness(1.6)}19%,80%{scale:1;opacity:1;filter:none}100%{scale:1.55;opacity:0;filter:blur(6px)}}',
    '.enc{align-items:flex-start;justify-content:center;z-index:2}',
    '.enc .actor{position:absolute;top:5%;height:92%;width:65%;object-fit:contain;object-position:center top;transform-origin:50% 10%;filter:drop-shadow(0 .5em .6em #11081787);animation:entrance 5.35s 9.13s both}',
    '@keyframes entrance{0%{opacity:0;transform:translateY(4%) scale(.95);filter:brightness(.01)}12%{opacity:1;filter:brightness(.1)}21%{filter:brightness(.26) drop-shadow(0 0 .65em #ffdd88)}31%{filter:brightness(1.16) drop-shadow(0 0 .42em #ffde9d)}43%,58%{transform:scale(1.04);filter:drop-shadow(0 .25em .43em #1c1526)}66%{transform:translate(-29%,12%) scale(2.72);filter:blur(2px)}72%{filter:drop-shadow(0 .24em .48em #1c152680)}100%{transform:translate(-28%,10%) scale(2.38)}}',
    '.monitor .actor{top:21%;width:28%;height:54%;border-radius:12%;object-fit:cover;object-position:50% 30%;border:.8em solid #14141c;box-shadow:0 0 0 .3em #514e50,0 0 0 .54em #151320,0 .2em 2em #ffc05a;transform-origin:50% 40%;animation-name:screen-entry}',
    '@keyframes screen-entry{0%{opacity:0;transform:scaleY(.05)}14%{opacity:1;filter:brightness(.14)}24%{filter:brightness(1.7)}40%,58%{transform:scale(1.04);filter:brightness(1)}67%{transform:translate(-65%,16%) scale(2.03);filter:blur(3px)}73%{filter:none}100%{transform:translate(-64%,14%) scale(1.85)}}',
    '.contract-name{position:absolute;bottom:5%;padding:.28em 1.65em;background:#090811;border:.12em solid #eec075;border-radius:8em;box-shadow:0 .2em .5em #000a;color:white;font:italic 900 1.67em/1.15 "Arial Black",Arial;animation:badge-in .47s 10.28s both}',
    '@keyframes badge-in{from{opacity:0;transform:translateY(55%)}}',
    '@media(max-width:700px) and (orientation:portrait){',
    '.encore{font-size:1.26vw}',
    '.proscenium{inset:0 -31%}',
    '.enc .actor{height:72%;top:22%;width:103%}',
    '.enc.monitor .actor{width:58%;height:auto;aspect-ratio:1;top:31%}',
    '.insignia{font-size:.9em;left:4%;top:12%;width:40%;transform:rotate(5deg)}',
    '.insignia.right{right:4%;transform:rotate(-5deg)}',
    '.contract-name{font-size:3.2em}',
    '.monitor .actor{animation-name:portrait-entry}',
    '@keyframes portrait-entry{0%{opacity:0;transform:scaleY(.1)}16%{opacity:1;filter:brightness(.1)}26%{filter:brightness(1.4)}41%,58%{transform:scale(1.04);filter:none}68%{transform:translate(-8%,-8%) scale(2.12)}100%{transform:translate(-6%,-7%) scale(1.87)}}',
    '}',
    '@media(prefers-reduced-motion:reduce){.encore{display:none!important}.zz-hd .zz-strip:last-child{visibility:visible;transform:translate(-300%,-700%)}}',
    '.profile-info-stack:has(.zz-key.fast:target) .zz-hd .zz-strip:last-child{visibility:visible;transform:translate(-300%,-700%)}',
    '.insignia i{font-style:normal}',
    '.profile-info-stack:has(.grade-a:target) .encore{display:block;animation-duration:4.23s}',
    '.profile-info-stack:has(.grade-a:target) .zz-skip{animation-duration:12.43s}',
    '.profile-info-stack:has(.grade-a:target) .zz-result{animation-delay:12.31s}',
    '.profile-info-stack:has(.grade-a:target) .zz-result h2{animation-delay:12.45s}',
    '.profile-info-stack:has(.grade-a:target) .zz-result .zz-win{animation-delay:12.68s}',
    '.profile-info-stack:has(.grade-a:target) .zz-result .zz-actions{animation-delay:13.11s}',
    '.profile-info-stack:has(.grade-a:target) .proscenium{animation-name:purple}',
    '.profile-info-stack:has(.grade-a:target) .burst{filter:hue-rotate(-115deg);animation-name:purple-light}',
    '.profile-info-stack:has(.grade-a:target) .insignia i,.profile-info-stack:has(.grade-a:target) .insignia:not(.right) span,.profile-info-stack:has(.grade-a:target) .banner-pair b{font-size:0}',
    '.profile-info-stack:has(.grade-a:target) .insignia i:after{content:"ADEPT";font-size:min(7.6vw,137px)}',
    '.profile-info-stack:has(.grade-a:target) .insignia:not(.right) span:after{content:"高级代理人";font-size:min(3vw,54px);line-height:1.6}',
    '.profile-info-stack:has(.grade-a:target) .banner-pair b:after{content:"A";font-size:min(13vw,234px)}',
    '.profile-info-stack:has(.grade-a:target) .contract-name{border-color:#e0acff}',
    '@keyframes purple{0%{filter:hue-rotate(-115deg) brightness(.15);transform:scale(1.2) rotate(-6deg)}19%{filter:hue-rotate(-115deg) brightness(.7);transform:scale(.97)}24%{filter:hue-rotate(-115deg) brightness(1.6)}36%,100%{filter:hue-rotate(-115deg);transform:scale(1.04)}}',
    '@keyframes purple-light{0%{opacity:0}11%{opacity:1}24%{opacity:.68}65%,100%{opacity:0}}',
    '@media(prefers-reduced-motion:reduce){.zz-search .encore{display:none!important}}',
    '@keyframes tune-through{',
    '0%{transform:scale(1);opacity:1}',
    '16%{transform:scale(.982);opacity:1}',
    '40%{transform:scale(1.86) rotate(2deg);filter:brightness(1.18)}',
    '54%{transform:scale(6.2) rotate(4deg);opacity:1;filter:brightness(1.32)}',
    '64%{transform:scale(6.6);opacity:0}',
    '66%{transform:scale(1.1);opacity:0}',
    '100%{transform:scale(1.04);filter:blur(3px);opacity:.39}',
    '}',
    '.encore{background:radial-gradient(ellipse at 50% 61%,#afbacc,#363845 48%,#11131f 76%,#060811)}',
    '.encore:after{content:"";position:absolute;inset:0;z-index:6;pointer-events:none;background:radial-gradient(ellipse,transparent 55%,#06051170 105%),repeating-linear-gradient(transparent 0 3px,#0a0a1512 3px 4px)}',
    '.aperture{position:absolute;inset:0;z-index:5;animation:power 1.42s 8.57s both}',
    '.aperture i{position:absolute;top:-8%;bottom:-8%;width:52%;background:repeating-linear-gradient(0deg,#ffffff04 0 1px,transparent 1px 3px),radial-gradient(#0e0f1b99 1px,transparent 1.6px) 0 0/5px 5px,linear-gradient(120deg,#151622,#303749 34%,#0f1520 75%,#212330);border:solid #11131e;border-width:0 1.4em;box-shadow:inset 0 0 0 .25em #444758,0 0 2em #000;animation:gate-l 1.02s 8.73s cubic-bezier(.55,.04,.19,1) both}',
    '.aperture i:before{content:"";position:absolute;inset:0 1.4em 0 auto;width:.9em;background:repeating-linear-gradient(135deg,#ffce4c 0 1.5em,#18171e 1.5em 3em);box-shadow:0 0 0 .45em #060714}',
    '.aperture i:after{content:"";position:absolute;right:-1.45em;width:.22em;top:0;bottom:0;background:#fff7cd;box-shadow:0 0 1em .3em #ffbe7a,0 0 4em 1em #ffc58699}',
    '.aperture i:last-child{right:0;animation-name:gate-r}',
    '@keyframes gate-l{0%,9%{transform:translateX(0)}24%{transform:translateX(-7%)}38%{transform:translateX(-8%)}100%{transform:translateX(-109%)}}',
    '@keyframes gate-r{0%,9%{transform:translateX(0) scaleX(-1)}24%{transform:translateX(7%) scaleX(-1)}38%{transform:translateX(8%) scaleX(-1)}100%{transform:translateX(109%) scaleX(-1)}}',
    '@keyframes power{0%{opacity:0;filter:brightness(4)}15%{opacity:1;filter:brightness(1.55)}35%,80%{opacity:1;filter:none}100%{opacity:0}}',
    '.truss{position:absolute;inset:0;overflow:hidden}',
    '.truss i{position:absolute;top:8%;left:25%;width:24%;height:95%;transform-origin:50% 0;background:linear-gradient(180deg,#fff9eb8a,#fffbf226 58%,transparent 100%);clip-path:polygon(42% 0,58% 0,100% 100%,0% 100%);animation:spot-left 3.4s 9.13s ease-in-out both}',
    '.truss i:last-child{left:auto;right:25%;animation-name:spot-right}',
    '@keyframes spot-left{0%{opacity:.1;transform:rotate(30deg)}30%{opacity:.93;transform:rotate(-14deg)}100%{opacity:.37;transform:rotate(24deg)}}',
    '@keyframes spot-right{0%{opacity:.1;transform:rotate(-30deg)}30%{opacity:.93;transform:rotate(14deg)}100%{opacity:.37;transform:rotate(-24deg)}}',
    '.cabinet{height:71%;bottom:10%;width:19%;left:10%;background:#0b0c12;border-radius:1em;box-shadow:-1.4em .8em #10121d,-1.6em .9em #424653,0 1em 2em #0009;animation:lift 1s 8.97s cubic-bezier(.16,.74,.28,1) both}',
    '.cabinet.mirror{right:10%;left:auto;box-shadow:1.4em .8em #10121d,1.6em .9em #424653,0 1em 2em #0009}',
    '.cabinet i{background:radial-gradient(#111218 1px,transparent 1.3px) 0 0/4px 4px,linear-gradient(126deg,#373949,#171926)}',
    '.cabinet i:before,.cabinet i:after{background:radial-gradient(circle,#0d0e14 6%,#2c2e3f 10%,#090a10 14%,#171925 18%,#04060d 29%,#222636 31%,#090a10 37%,#656878 40%,#1c2130 41%,#070711 45%,transparent 46%);filter:drop-shadow(0 .35em .24em #0009)}',
    '.cabinet b{background:repeating-linear-gradient(0deg,#0e1018 0 .19em,#222432 .19em .28em);border:.4em solid #0e111d}',
    '.cabinet b:before{content:"";position:absolute;inset:22% 6% 20%;background:radial-gradient(circle,#f2f4fc 0 18%,#696e7f 22%,#0f111e 24% 42%,transparent 44%) 0 50%/16% 100% repeat-x}',
    '.cabinet em{position:absolute;height:1.6%;width:63%;left:6%;bottom:37%;background:repeating-linear-gradient(90deg,#ffc372 0 .3em,#221f26 .32em .51em);box-shadow:0 0 .34em #ffb74a;transform-origin:left;animation:levels .49s 9s ease-in-out 10 alternate}',
    '@keyframes levels{0%,100%{transform:scaleX(.34)}43%{transform:scaleX(.96)}78%{transform:scaleX(.58)}}',
    '@keyframes lift{0%{translate:0 24%}100%{translate:0 0}}',
    '.runway{background:linear-gradient(#8d8a98,#2c2939 12%,#f8e8cc 13%,#24232c 16%,#121421 33%,#413f4f 34%,#aa9e91 37%,#171827 39%,#111220 64%,#6a6471 65%,#afaa9e 67%,#141522 69%,#070914)}',
    '.runway:after{content:"";position:absolute;left:12%;width:76%;top:35%;height:1.2%;background:repeating-linear-gradient(90deg,#fffae3 0 6%,#4f4b56 6.1% 7%);box-shadow:0 0 .55em #ffc16b}',
    '.banner-pair{animation:unfold .79s 9.27s cubic-bezier(.23,.7,.13,1) both;transform-origin:50% 0}',
    '@keyframes unfold{0%{transform:scaleY(.07)}78%{transform:scaleY(1.045)}100%{transform:scaleY(1)}}',
    '.banner-pair b{background:linear-gradient(90deg,#30241870,transparent 18%,#33241166 44%,transparent 78%,#352a2066),repeating-linear-gradient(45deg,#26180a11 0 2px,transparent 2px 5px),linear-gradient(145deg,#ffeaac,#cfad6e 51%,#91703e);border-bottom:.055em double #473328}',
    '.insignia b{color:#171721}',
    '.insignia span{color:#2d2a32}',
    '.insignia b:after{content:"";position:absolute;inset:0 -2%;background:linear-gradient(108deg,transparent 35%,#fff6d481 48%,transparent 51%) 100% 0/320% 100%;animation:glint .65s 10.26s both}',
    '@keyframes glint{from{background-position:100% 0}to{background-position:0 0}}',
    '.dust{position:absolute;inset:0;overflow:hidden;z-index:3;animation:embers 2.8s 9.72s both}',
    '.dust i{position:absolute;left:9%;top:87%;width:.22em;height:.48em;background:#ffe5ae;box-shadow:4em -2em #fff,7em 3em #ffb924,12em 6em #ffc544,27em -7em #fff,33em 4em #fff,37em -4em #fff,41em 2em #ffdc90,46em -2em #ff9b33,50em 4em #ff9b33,57em -17em #ffec92,67em -7em #ffec92,74em -5em #fff;filter:drop-shadow(0 0 .32em #ffd962);animation:drift 2.8s 9.78s both}',
    '.dust i:last-child{left:14%;animation-delay:10.01s;animation-duration:2.44s}',
    '@keyframes embers{0%,100%{opacity:0}16%{opacity:.92}52%{opacity:.54}}',
    '@keyframes drift{0%{transform:translateY(1em) rotate(2deg)}100%{transform:translateY(-32em) rotate(-16deg)}}',
    '.location{position:absolute;inset:0;overflow:hidden;background:#14172b;animation:open-world .62s 12.14s both}',
    '.location .view{width:100%;height:100%;object-position:center;animation:world-pan 2.85s 12.15s both}',
    '.location:after{content:"";position:absolute;inset:0;background:linear-gradient(95deg,#10132833,transparent 39%,#080717c9 89%),linear-gradient(transparent 63%,#0d0e2199),repeating-linear-gradient(120deg,#ffffff07 0 1px,transparent 1px 5px)}',
    '@keyframes open-world{0%{opacity:0;transform:scale(1.3)}54%{opacity:1;filter:brightness(1.65)}100%{opacity:1;filter:none}}',
    '@keyframes world-pan{from{transform:scale(1.33) translateX(6%)}to{transform:scale(1.08) translateX(-2%)}}',
    '.rare .contract-name{animation:plate 2.42s 10.19s both}',
    '@keyframes plate{0%,100%{opacity:0;transform:translateY(50%)}15%,84%{opacity:1;transform:none}}',
    '.splash{position:absolute;right:5%;top:42%;width:45%;text-align:right;transform:rotate(-5deg);font-style:italic;animation:credit 2.3s 12.55s both}',
    '.splash strong{display:block;color:white;font:italic 900 7.3em/1.08 "Arial Black",Arial;letter-spacing:-.07em;text-shadow:.025em .035em #000,.054em .075em #13131c,0 0 .19em #060714}',
    '.splash i{display:block;margin:1.35em 0 0 auto;height:.62em;transform:skew(-24deg);width:81%;background:linear-gradient(90deg,transparent,#ffd92d 60%,#ffed52 84%,transparent 84%),repeating-linear-gradient(90deg,transparent 0 86%,#ffe929 86% 89%,transparent 89% 91%,#ffe929 91% 94%,transparent 94% 96%,#ffe929 96% 99%)}',
    '.serial-line{display:flex;align-items:center;justify-content:flex-end;gap:.5em}',
    '.serial-line b{color:#211000;font-size:2.4em;display:block;line-height:1.26;width:1.26em;text-align:center;border-radius:50%;background:linear-gradient(#fff9a3,#ff9a19);box-shadow:0 0 0 .13em #080811,0 0 .6em #ffbf35bb}',
    '.serial{background:#ffe443;color:#090811;padding:.34em 1.1em;letter-spacing:.05em;transform:skewX(-12deg);font-size:1.26em}',
    '@keyframes credit{0%{opacity:0;transform:translateX(45%) rotate(-5deg)}14%{opacity:1;transform:translateX(-3%) rotate(-5deg)}22%,87%{opacity:1;transform:rotate(-5deg)}100%{opacity:0;transform:translateX(9%) rotate(-5deg)}}',
    '@media(max-width:700px) and (orientation:portrait){',
    '.splash{width:89%;right:6%;top:auto;bottom:10%;font-size:1.5em}',
    '.rare .actor{width:96%;transform-origin:30% 12%}',
    '.serial{font-size:1.65em}',
    '.location:after{background:linear-gradient(transparent 42%,#071022a8)}',
    '}',
    '.zz-panel .zz-B{background:linear-gradient(#c4f9ff,#4398ff);color:#051536}',
    '.zz-result .zz-win:has(.zz-B){border-color:#52bfff;background:linear-gradient(140deg,#0a1839,#1d69ae);box-shadow:0 0 13px #148fff48}',
    '.zz-result .zz-win:has(.zz-B):after{background:linear-gradient(36deg,#0475f5bb,transparent 44%),linear-gradient(transparent 68%,#070915df)}',
    '.zz-result .zz-win .zz-B{background:none;color:#b5fbff;text-shadow:0 2px #0960d7,0 0 10px #2bb3ff}',
    '.profile-info-stack:has(.grade-b:target) .zz-broadcast .rig{animation:low-tune .82s 8.12s both}',
    '@keyframes low-tune{from{opacity:1}to{opacity:.38;transform:scale(1.09);filter:blur(3px)}}',
    '.zz-spin:has(:active) a{animation-play-state:paused!important}',
    '.zz-board-0 .zz-rates h2{color:#8fffff;text-shadow:2px 2px #07132a,4px 5px #075196,6px 7px #021734}',
    '.ik-brand-0 .ik-stamp{color:#81f4ff}',
    '.ik-brand-0 i{background:#4cc6ee;clip-path:polygon(32% 0,68% 0,68% 32%,100% 32%,100% 68%,68% 68%,68% 100%,32% 100%,32% 68%,0 68%,0 32%,32% 32%)}',
    '@keyframes decode{0%{opacity:0;transform:perspective(460px) rotateY(-72deg) scale(.91);filter:brightness(.15)}38%{opacity:1;filter:brightness(.6)}66%{transform:perspective(460px) rotateY(5deg) scale(1.05);filter:brightness(1.47)}100%{transform:none;filter:none}}',
    '.zz-win:before{content:"";position:absolute;inset:0;z-index:1;background:linear-gradient(110deg,transparent 35%,#ffffff65 49%,transparent 60%) 110% 0/320% 100%;transition:background-position .4s;pointer-events:none}',
    '.zz-win:hover:before,.zz-win:focus-visible:before{background-position:-10% 0}',
    '.zz-blank{display:grid!important;align-items:center;justify-content:center;text-align:center;background:linear-gradient(150deg,#6b6c78,#24242b)!important;color:#ffe500;font-style:italic}',
    '.ik-face{object-position:50% 18%!important}',
    '.ik-soft{filter:blur(16px) saturate(1.15) brightness(.72)!important;scale:1.14}',
    '.ik-cut{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}',
    '.zz-foot{overflow:hidden}',
    '.ik-tag{max-width:30vw}',
    '.ik-caption.ik-long h2{font-size:clamp(40px,4.3vw,92px)}',
    '.ik-caption.ik-xlong h2{font-size:clamp(32px,3.3vw,72px)}',
    '.ik-base.ik-long h2{font-size:clamp(26px,2.8vw,60px)}',
    '.ik-base.ik-xlong h2{font-size:clamp(23px,2.3vw,48px)}',
    '.zz-rates.ik-long h2{font-size:clamp(25px,2.7vw,54px)!important;line-height:1.04}',
    '.splash.ik-long strong{font-size:5.2em}',
    '.splash.ik-xlong strong{font-size:3.9em}',
    '.ik-base h3,.ik-story h3{line-height:1.2}',
    '.ik-feed{grid-auto-rows:minmax(200px,18vw)}',
    '.ik-stage .ik-art.ik-photo{left:37%;top:7%;width:31%;height:86%;object-fit:cover;object-position:50% 18%;mask-image:none;border:.42vw solid #0a0a0c;border-radius:1.7vw;outline:.16vw solid #4c4c52;filter:drop-shadow(.6vw .8vw 0 #06060a8c)}',
    '.zz-shot .zz-close.ik-photo{top:0;right:5%;width:46%;height:calc(100% - clamp(40px,3vw,60px));object-position:50% 18%;filter:none;mask-image:linear-gradient(90deg,transparent,black 22%,black 80%,transparent)}',
    '.zz-star.ik-photo{left:32%;top:8%;bottom:auto;width:27%;height:76%;object-fit:cover!important;object-position:50% 18%;border:.4vw solid #08080a;border-radius:1.5vw;outline:.16vw solid #55555c;transform:rotate(3deg)}',
    '.zz-board-4 .zz-star.ik-photo{width:21%;height:62%;left:35%;top:15%;bottom:auto}',
    '.zz-board-4 .zz-star-1.ik-photo{left:23%;top:9%;transform:rotate(-6deg);filter:brightness(.72)}',
    '.zz-board-4 .zz-star-2.ik-photo{left:48%;top:10%;transform:rotate(8deg);filter:brightness(.72)}',
    '.zz-file .zz-figure.zz-photo{left:14%;bottom:auto;top:8%;width:31%;height:auto;aspect-ratio:.74;transform:rotate(3deg)}',
    '.zz-file .zz-figure.zz-photo .zz-img{width:100%;height:100%;object-fit:cover;object-position:50% 18%}',
    '@media(max-width:960px){',
    '.ik-tag{max-width:46vw}',
    '}',
    '@media(max-width:700px){',
    '.ik-stage .ik-art.ik-photo{left:5%;top:19%;width:56%;height:50%;border-width:3px;border-radius:14px;outline-width:2px}',
    '.ik-caption.ik-long h2{font-size:clamp(32px,8.6vw,52px)}',
    '.ik-caption.ik-xlong h2{font-size:clamp(26px,6.9vw,42px)}',
    '.ik-base.ik-long h2{font-size:clamp(19px,5vw,27px)}',
    '.ik-base.ik-xlong h2{font-size:clamp(17px,4.4vw,24px)}',
    '.zz-rates.ik-long h2{font-size:clamp(20px,5.4vw,34px)!important}',
    '.zz-shot .zz-close.ik-photo{right:0;width:62%;height:calc(100% - 56px)}',
    '.zz-board .zz-star.ik-photo{left:8%;top:27%;width:52%;height:56%;border-width:3px;border-radius:14px;outline-width:2px}',
    '.zz-board-4 .zz-star.ik-photo{left:24%;top:30%;width:42%;height:48%}',
    '.zz-board-4 .zz-star-1.ik-photo{left:3%;top:27%}',
    '.zz-board-4 .zz-star-2.ik-photo{left:46%;top:27%}',
    '.zz-file .zz-figure.zz-photo{left:46%;top:5%;width:48%}',
    '.ik-feed{grid-auto-rows:clamp(138px,40vw,225px)}',
    '}'
  ];

  function style() { return SHEET.concat(broadcast()).join('\n') + '\n'; }

  global.JaiInterKnot = {
    roster: roster,
    ranks: ranks,
    callsign: callsign,
    pack: pack,
    windows: windows,
    markup: markup,
    css: css,
    style: style
  };
})(window);
