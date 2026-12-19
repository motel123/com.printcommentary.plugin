/*
 * theme.js — ערכת הנושא של אוצריא
 * מתרגם את הצבעים והטיפוגרפיה שאוצריא שולחת למשתני CSS.
 */
'use strict';

/* ───────────────── ערכת נושא ───────────────── */
function hexToRgba(hex, a) {
  var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + a + ')';
}
function applyTheme(theme) {
  if (!theme || !theme.colorScheme) return;
  S.theme = theme;
  var cs = theme.colorScheme, r = document.documentElement.style;
  var map = {
    'primary': cs.primary, 'on-primary': cs.onPrimary,
    'secondary': cs.secondary, 'on-secondary': cs.onSecondary,
    'secondary-container': cs.secondaryContainer, 'on-secondary-container': cs.onSecondaryContainer,
    'surface': cs.surface, 'on-surface': cs.onSurface, 'on-surface-variant': cs.onSurfaceVariant,
    'surface-container-high': cs.surfaceContainerHigh, 'surface-container-highest': cs.surfaceContainerHighest,
    'error': cs.error, 'on-error': cs.onError, 'outline': cs.outline
  };
  Object.keys(map).forEach(function (k) { if (map[k]) r.setProperty('--color-' + k, map[k]); });
  if (cs.primary) r.setProperty('--color-primary-subtle', hexToRgba(cs.primary, 0.12));
  if (cs.secondary) r.setProperty('--color-secondary-subtle', hexToRgba(cs.secondary, 0.12));
  document.body.classList.toggle('dark-mode', theme.mode === 'dark');
  var t = theme.typography;
  if (t) {
    if (t.uiFontFamily) r.setProperty('--font-ui', "'" + t.uiFontFamily + "', system-ui, sans-serif");
    if (t.fontFamily) {
      r.setProperty('--print-src-font', "'" + t.fontFamily + "', 'David', serif");
      r.setProperty('--font-main', "'" + t.fontFamily + "', 'David', serif");
    }
    if (t.commentatorsFontFamily) {
      r.setProperty('--print-com-font', "'" + t.commentatorsFontFamily + "', '" + (t.fontFamily || 'FrankRuhlCLM') + "', 'David', serif");
    }
  }
}
