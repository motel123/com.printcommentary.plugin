/*
 * util.js — פונקציות עזר כלליות
 * stripTags, el (יצירת אלמנט), showNotice, errText, levelName, shortName.
 */
'use strict';

/* ───────────────── עזרים ───────────────── */
function stripTags(s) { return String(s == null ? '' : s).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); }
function el(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function showNotice(msg) {
  var n = $('#notice');
  if (!msg) { n.hidden = true; n.textContent = ''; return; }
  n.textContent = msg; n.hidden = false;
}
function errText(e) { return (e && e.message) ? e.message : String(e); }
function levelName(rank) { return LEVEL_NAMES[rank] || ('רמה ' + (rank + 1)); }
function shortName(title) {
  var s = String(title || '').replace(/\s+על\s+.*$/, '').trim();
  return s || title;
}
