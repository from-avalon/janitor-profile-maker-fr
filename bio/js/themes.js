/* Colour themes and fonts.
 *
 * A theme is the bio's palette; blocks read it for every colour they are not
 * given, so switching the theme recolours a whole bio at once. Fonts are only
 * the ones a phone or PC already has: Janitor strips <style>, so no web fonts.
 * Tested on iPhone (2026-12): the "iOS" fonts render there and fall back to
 * the next font in the stack everywhere else.
 */
(function () {
  'use strict';

  var THEMES = [
    { id: 'crimson', name: 'Crimson', bg: '#0b0b0c', surface: '#17171a', text: '#ececec', muted: '#9b9b9f', accent: '#dc2626', accent2: '#7f1d1d', border: '#2c2c31', font: '', headingFont: '' },
    { id: 'midnight', name: 'Midnight', bg: '#0e0b1c', surface: '#1a1631', text: '#e8e6ff', muted: '#a49fc7', accent: '#a78bfa', accent2: '#f472b6', border: '#2e2852', font: '', headingFont: '' },
    { id: 'sakura', name: 'Sakura', bg: '#fff1f5', surface: '#ffe2ec', text: '#4a2b36', muted: '#8f6473', accent: '#e11d74', accent2: '#f9a8d4', border: '#f7c6d6', font: '', headingFont: 'georgia' },
    { id: 'parchment', name: 'Parchment', bg: '#f2e8d0', surface: '#e8dab8', text: '#3b2f1e', muted: '#7a6648', accent: '#8b4a1c', accent2: '#b8860b', border: '#cdb88c', font: 'georgia', headingFont: 'didot' },
    { id: 'neon', name: 'Neon', bg: '#05070d', surface: '#0c1324', text: '#d7f9ff', muted: '#7fa3b0', accent: '#22d3ee', accent2: '#e879f9', border: '#16304a', font: 'courier', headingFont: 'courier' },
    { id: 'forest', name: 'Forest', bg: '#0e1510', surface: '#18241b', text: '#e3efe1', muted: '#98ad98', accent: '#7cc47f', accent2: '#d4b26a', border: '#2a3b2d', font: '', headingFont: 'georgia' },
    { id: 'ocean', name: 'Ocean', bg: '#071521', surface: '#0f2233', text: '#e2f1fb', muted: '#8fb1c6', accent: '#38bdf8', accent2: '#2dd4bf', border: '#1c3a52', font: '', headingFont: '' },
    { id: 'mono', name: 'Mono', bg: '#111111', surface: '#1c1c1c', text: '#f2f2f2', muted: '#9a9a9a', accent: '#ffffff', accent2: '#8a8a8a', border: '#333333', font: '', headingFont: '' }
  ];

  // value = what goes into font-family. ios: only renders on Apple devices.
  var FONTS = [
    { id: '', name: 'Janitor default', value: '' },
    { id: 'system', name: 'System sans', value: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
    { id: 'georgia', name: 'Georgia', value: 'Georgia, "Times New Roman", serif' },
    { id: 'times', name: 'Times', value: '"Times New Roman", Times, serif' },
    { id: 'palatino', name: 'Palatino', value: 'Palatino, "Palatino Linotype", "Book Antiqua", serif' },
    { id: 'trebuchet', name: 'Trebuchet', value: '"Trebuchet MS", Verdana, sans-serif' },
    { id: 'verdana', name: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
    { id: 'courier', name: 'Courier (typewriter)', value: '"Courier New", Courier, monospace' },
    { id: 'impact', name: 'Impact', value: 'Impact, "Arial Narrow Bold", sans-serif' },
    { id: 'didot', name: 'Didot (iOS)', ios: true, value: 'Didot, "Bodoni MT", Georgia, serif' },
    { id: 'copperplate', name: 'Copperplate (iOS)', ios: true, value: 'Copperplate, "Copperplate Gothic Light", Georgia, serif' },
    { id: 'typewriter', name: 'American Typewriter (iOS)', ios: true, value: '"American Typewriter", "Courier New", monospace' },
    { id: 'snell', name: 'Snell Roundhand (iOS)', ios: true, value: '"Snell Roundhand", "Segoe Script", cursive' },
    { id: 'zapfino', name: 'Zapfino (iOS)', ios: true, value: 'Zapfino, "Snell Roundhand", cursive' },
    { id: 'marker', name: 'Marker Felt (iOS)', ios: true, value: '"Marker Felt", "Comic Sans MS", cursive' },
    { id: 'papyrus', name: 'Papyrus (iOS)', ios: true, value: 'Papyrus, fantasy' }
  ];

  function font(id) {
    for (var i = 0; i < FONTS.length; i++) if (FONTS[i].id === id) return FONTS[i].value;
    return '';
  }

  function theme(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
    return THEMES[0];
  }

  // A colour with transparency, from #rrggbb: what boxes use for soft fills.
  function alpha(hex, a) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    var n = parseInt(m[1], 16);
    return 'rgba(' + (n >> 16) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255) + ', ' + a + ')';
  }

  window.JBM_THEMES = { list: THEMES, fonts: FONTS, font: font, theme: theme, alpha: alpha };
})();
