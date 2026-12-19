/*
 * main.js — נקודת הכניסה
 * נטען אחרון. בונה את שורות הגופנים, מחבר אירועים ומחכה לאירוע plugin.boot מאוצריא.
 */
'use strict';

buildFontRows();
bind();
if (typeof Otzaria === 'undefined') {
  showNotice('התוסף פועל רק בתוך אוצריא.');
} else {
  Otzaria.on('plugin.boot', function (p) {
    applyTheme(p && p.theme);
    applyPageVars();
    loadChangelogSeen();
    loadSettings().then(function () { return useCurrentBook(true); });
  });
  Otzaria.on('theme.changed', applyTheme);
}
