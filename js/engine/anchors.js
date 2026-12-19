/*
 * engine/anchors.js — עוגנים ושימור עיצוב המקור
 * חיתוך שורת מקור ארוכה לקטעים לפי מיקום עוגני המפרשים (visIndex, alignMap, splitMany…) ומיזוג העיצוב השמור עם הטקסט המוצג.
 */
'use strict';

/* ───────── עוגנים: חיתוך שורת מקור ארוכה לקטעים לפי מיקום המפרשים ───────── */

/** אינדקס התווים הגלויים של HTML: text = התווים הגלויים, pos[k] = מקום התו ה-k בתוך ה-HTML. */
function visIndex(html) {
  var chars = [], pos = [], i = 0, ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>' };
  while (i < html.length) {
    var c = html.charAt(i);
    if (c === '<') { var j = html.indexOf('>', i); if (j < 0) break; i = j + 1; continue; }
    if (c === '&') {
      var e = html.indexOf(';', i);
      if (e > 0 && e - i <= 5 && ENT[html.slice(i, e + 1)] !== undefined) { chars.push(ENT[html.slice(i, e + 1)]); pos.push(i); i = e + 1; continue; }
    }
    if (c === '\u2060') { i++; continue; }
    chars.push(c); pos.push(i); i++;
  }
  pos.push(html.length);
  return { text: chars.join(''), pos: pos };
}

/** הטקסט הגלוי של טקסט שמור (ייתכנו בו תגיות), ללא U+2060 — לחישוב אופסטים של עוגנים. */
function visibleText(raw) {
  var s = String(raw == null ? '' : raw);
  if (/[<&]/.test(s)) s = plainTextExact(s);
  return s.replace(/\u2060/g, '');
}
function plainTextExact(s) {
  var P = window.DOMParser;
  var doc = new P().parseFromString('<!doctype html><body>' + s, 'text/html');
  return doc.body.textContent || '';
}

/** מיפוי אופסט בטקסט המקור השמור לאופסט בטקסט המוצג (שונים רק בהחלפת שמות קודש). */
function alignMap(a, b) {
  var map = new Array(a.length + 1), i = 0, j = 0, K = 6;
  while (i < a.length) {
    if (j < b.length && a.charAt(i) === b.charAt(j)) { map[i] = j; i++; j++; continue; }
    var found = false;
    for (var d = 1; d <= 60 && !found; d++) {
      for (var x = 0; x <= d; x++) {
        var y = d - x;
        if (i + x + K <= a.length && j + y + K <= b.length && a.substr(i + x, K) === b.substr(j + y, K)) {
          for (var k = 0; k < x; k++) map[i + k] = j;
          i += x; j += y; found = true; break;
        }
      }
    }
    if (!found) { map[i] = Math.min(j, b.length); i++; j++; }
  }
  map[a.length] = b.length;
  return map;
}

/** מקדם אופסט לתחילת המילה שהוא נמצא בה. */
function snapToWordStart(text, off) {
  if (off <= 0) return 0;
  if (off >= text.length) return text.length;
  if (/\s/.test(text.charAt(off)) ) return off;
  while (off > 0 && !/\s/.test(text.charAt(off - 1))) off--;
  return off;
}

/** מאזן תגיות: סוגר פתוחות, מסיר סוגרות יתומות, ומתקן חפיפות. */
function balanceTags(html) {
  var re = /<(\/?)([a-z][a-z0-9]*)(?:\s[^<>]*)?>/gi, out = '', last = 0, stack = [], m, q;
  while ((m = re.exec(html))) {
    out += html.slice(last, m.index);
    last = re.lastIndex;
    var name = m[2].toLowerCase();
    if (name === 'br') { out += m[0]; continue; }
    if (!m[1]) { stack.push({ name: name, open: m[0] }); out += m[0]; continue; }
    var p = -1;
    for (q = stack.length - 1; q >= 0; q--) { if (stack[q].name === name) { p = q; break; } }
    if (p < 0) continue;
    var reopen = [];
    for (q = stack.length - 1; q > p; q--) { out += '</' + stack[q].name + '>'; reopen.unshift(stack[q]); }
    out += '</' + name + '>';
    stack.splice(p);
    reopen.forEach(function (x) { out += x.open; stack.push(x); });
  }
  out += html.slice(last);
  for (q = stack.length - 1; q >= 0; q--) out += '</' + stack[q].name + '>';
  return out;
}

/** מקדם אופסט לסוף המילה שהוא נמצא בה. */
function snapToWordEnd(text, off) {
  if (off <= 0) return 0;
  if (off >= text.length) return text.length;
  if (/\s/.test(text.charAt(off - 1))) return off;
  while (off < text.length && !/\s/.test(text.charAt(off))) off++;
  return off;
}

/** חותך HTML לקטעים בנקודות גלויות עולות; כל קטע תקין מבחינת תגיות. */
function splitMany(html, vi, offs) {
  var pieces = [], stack = [], prevHi = 0, scanned = 0;
  function advance(to) {
    var re = /<(\/?)([a-z][a-z0-9]*)(?:\s[^<>]*)?>/gi, m, seg = html.slice(scanned, to);
    while ((m = re.exec(seg))) {
      var name = m[2].toLowerCase();
      if (name === 'br') continue;
      if (m[1]) { for (var p = stack.length - 1; p >= 0; p--) { if (stack[p].name === name) { stack.splice(p, 1); break; } } }
      else stack.push({ name: name, open: m[0] });
    }
    scanned = to;
  }
  function opens() { return stack.map(function (x) { return x.open; }).join(''); }
  function closes() { return stack.slice().reverse().map(function (x) { return '</' + x.name + '>'; }).join(''); }
  var prefix = '';
  offs.concat([vi.text.length]).forEach(function (o, k) {
    var hi = k === offs.length ? html.length : vi.pos[o];
    if (k < offs.length) { // לא משאירים תגית פותחת "תלויה" בסוף הקטע הקודם
      var tm = /(?:<[a-z][a-z0-9]*(?:\s[^<>]*)?>)+$/i.exec(html.slice(prevHi, hi));
      if (tm) hi -= tm[0].length;
    }
    advance(hi);
    pieces.push((prefix + html.slice(prevHi, hi) + closes()).trim());
    prefix = opens();
    prevHi = hi;
  });
  return pieces;
}

/* ───────── שמירת עיצוב המקור: עיצוב מהטקסט השמור, ותוכן (שמות קודש) מהטקסט המוצג ───────── */

function diffEdits(a, b) {
  var edits = [], i = 0, j = 0, K = 6;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a.charAt(i) === b.charAt(j)) { i++; j++; continue; }
    var found = false;
    for (var d = 1; d <= 60 && !found; d++) {
      for (var x = 0; x <= d; x++) {
        var y = d - x;
        if (i + x + K <= a.length && j + y + K <= b.length && a.substr(i + x, K) === b.substr(j + y, K)) {
          edits.push({ a0: i, a1: i + x, b: b.slice(j, j + y) });
          i += x; j += y; found = true; break;
        }
      }
    }
    if (!found) { edits.push({ a0: i, a1: a.length, b: b.slice(j) }); break; }
  }
  return edits;
}

/** srcHtml = HTML מנוקה של הטקסט השמור; renderedRaw = הטקסט המוצג. מחזיר HTML או null אם הם שונים מדי. */
function mergeFormatting(srcHtml, renderedRaw) {
  var vi = visIndex(srcHtml), B = visibleText(renderedRaw);
  if (vi.text === B) return srcHtml;
  var edits = diffEdits(vi.text, B);
  if (edits.length > 25) return null;
  var out = srcHtml;
  for (var k = edits.length - 1; k >= 0; k--) {
    var e = edits[k];
    out = out.slice(0, vi.pos[e.a0]) + esc(e.b) + out.slice(vi.pos[e.a1]);
  }
  return balanceTags(out);
}
