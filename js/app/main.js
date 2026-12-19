/*
 * main.js — נקודת הכניסה
 * נטען אחרון. בונה את שורות הגופנים, מחבר אירועים ומחכה לאירוע plugin.boot מאוצריא.
 */
'use strict';

buildFontRows();
bind();
var pluginBooted = false, pendingReaderOpen = null;
if (typeof Otzaria === 'undefined') {
  showNotice('התוסף פועל רק בתוך אוצריא.');
} else {
  Otzaria.on('plugin.boot', function (p) {
    applyTheme(p && p.theme);
    applyPageVars();
    loadChangelogSeen();
    loadSettings().then(function () {
      pluginBooted = true;
      if (pendingReaderOpen) { var d = pendingReaderOpen; pendingReaderOpen = null; return openBookFromReader(d); }
      return useCurrentBook(true);
    });
  });
  // לחיצה על כפתור התוסף בסרגל הקורא — טוענת אוטומטית את הספר הפתוח
  Otzaria.on('reader.toolbar_item_clicked', function (d) {
    if (!d || d.itemId !== 'open-print-plugin') return;
    if (!pluginBooted) { pendingReaderOpen = d; return; }
    openBookFromReader(d);
  });
  Otzaria.on('theme.changed', applyTheme);
}
