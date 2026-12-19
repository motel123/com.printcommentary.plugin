/*
 * engine/html.js — ניקוי HTML והפיכתו לאסימונים
 * sanitize (משמר רק עיצוב בסיסי), plainText, tokenize/breakPoints/splitAt (חיתוך טקסט בנקודות בטוחות) ו-countWords.
 */
'use strict';

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* ───────── ניקוי HTML תוך שמירת עיצוב ─────────
 * נשמרים: הדגשה, נטוי, קו תחתון, גדול/קטן, כתב עילי/תחתי, כותרות (כהדגשה בגודל), וגודל גופן יחסי
 * (כמחלקות fs-*). כל השאר — מאפיינים, צבעים, גופנים, סקריפטים — מוסר. */
var SIMPLE = { b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', ins: 'u', small: 'small', big: 'big', sup: 'sup', sub: 'sub' };
var HEAD = { h1: 'hd1', h2: 'hd2', h3: 'hd3', h4: 'hd4', h5: 'hd4', h6: 'hd4' };
var KEY_SIZE = { 'xx-small': 0.6, 'x-small': 0.75, small: 0.89, medium: 1, large: 1.2, 'x-large': 1.5, 'xx-large': 2, smaller: 0.83, larger: 1.2 };
var FONT_ATTR = { 1: 0.63, 2: 0.82, 3: 1, 4: 1.13, 5: 1.5, 6: 2, 7: 3 };

function parseSize(v) {
  v = String(v).trim().toLowerCase();
  if (KEY_SIZE[v] != null) return KEY_SIZE[v];
  var m = /^([\d.]+)\s*(em|rem|%|px|pt)?$/.exec(v);
  if (!m) return NaN;
  var n = parseFloat(m[1]);
  switch (m[2]) {
    case 'em': case 'rem': return n;
    case '%': return n / 100;
    case 'px': return n / 16;
    case 'pt': return n / 12;
    default: return NaN;
  }
}
function sizeClass(r) {
  if (!isFinite(r) || r <= 0) return '';
  if (r >= 1.7) return 'fs-xxl';
  if (r >= 1.35) return 'fs-xl';
  if (r >= 1.1) return 'fs-l';
  if (r <= 0.65) return 'fs-xs';
  if (r <= 0.92) return 'fs-s';
  return '';
}

/** רשימת עטיפות לאלמנט: [['b'], ['span','fs-l'], ...] */
function wrapsOf(el, tag) {
  var w = [], m;
  if (SIMPLE[tag]) w.push([SIMPLE[tag]]);
  if (HEAD[tag]) w.push(['b', HEAD[tag]]);
  if (tag === 'font' && el.getAttribute('size')) {
    var fs = el.getAttribute('size').trim(), r;
    if (/^[+-]\d$/.test(fs)) r = FONT_ATTR[Math.min(7, Math.max(1, 3 + parseInt(fs, 10)))];
    else r = FONT_ATTR[parseInt(fs, 10)];
    var c = sizeClass(r);
    if (c) w.push(['span', c]);
  }
  var st = el.getAttribute ? (el.getAttribute('style') || '') : '';
  if (st) {
    if ((m = /font-weight\s*:\s*([^;]+)/i.exec(st))) {
      var v = m[1].trim().toLowerCase();
      if (v === 'bold' || v === 'bolder' || parseInt(v, 10) >= 600) w.push(['b']);
    }
    if (/font-style\s*:\s*italic/i.test(st)) w.push(['i']);
    if (/text-decoration[^;]*underline/i.test(st)) w.push(['u']);
    if ((m = /font-size\s*:\s*([^;]+)/i.exec(st))) {
      var c2 = sizeClass(parseSize(m[1]));
      if (c2) w.push(['span', c2]);
    }
  }
  return w;
}
function openTag(w) { return '<' + w[0] + (w[1] ? ' class="' + w[1] + '"' : '') + '>'; }

/** מנקה HTML: משאיר רק עיצוב בטוח; כל השאר הופך לטקסט. */
function sanitize(input) {
  if (input == null) return '';
  var s = String(input);
  if (!/[<&]/.test(s)) return s.trim();
  var P = window.DOMParser;
  var doc = new P().parseFromString('<!doctype html><body>' + s, 'text/html');
  var out = '';
  (function walk(n) {
    var kids = n.childNodes;
    for (var k = 0; k < kids.length; k++) {
      var c = kids[k];
      if (c.nodeType === 3) {
        out += esc(c.nodeValue);
      } else if (c.nodeType === 1) {
        var tag = c.tagName.toLowerCase();
        if (tag === 'br') { out += '<br>'; continue; }
        if (tag === 'script' || tag === 'style') continue;
        var wr = wrapsOf(c, tag), q;
        for (q = 0; q < wr.length; q++) out += openTag(wr[q]);
        walk(c);
        for (q = wr.length - 1; q >= 0; q--) out += '</' + wr[q][0] + '>';
        if (HEAD[tag] || /^(p|div|li|tr)$/.test(tag)) out += '<br>';
      }
    }
  })(doc.body);
  return out
    .replace(/(<br>\s*){3,}/g, '<br><br>')
    .replace(/^(\s*<br>)+/, '')
    .replace(/(<br>\s*)+$/, '')
    .trim();
}

/** טקסט נקי בלי תגיות (לספירה/בדיקות). */
function plainText(html) {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

function tokenize(html) {
  var toks = [];
  var re = /<\/?[a-z][a-z0-9]*(?:\s[^<>]*)?>|\s+|[^\s<]+/gi;
  var m;
  while ((m = re.exec(html))) {
    var s = m[0];
    if (s.charAt(0) === '<' && /^<\/?[a-z][a-z0-9]*(?:\s[^<>]*)?>$/i.test(s)) toks.push({ k: 'tag', s: s });
    else if (/^\s+$/.test(s)) toks.push({ k: 'sp', s: s });
    else toks.push({ k: 'w', s: s });
  }
  return toks;
}

/** אינדקסים של רווחים שבהם מותר לפצל (יש מילה לפניהם ומילה אחריהם). */
function breakPoints(toks) {
  var first = -1, last = -1, i;
  for (i = 0; i < toks.length; i++) {
    if (toks[i].k === 'w') { if (first < 0) first = i; last = i; }
  }
  var b = [];
  for (i = 0; i < toks.length; i++) {
    if (toks[i].k === 'sp' && i > first && i < last) b.push(i);
  }
  return b;
}

/** מפצל ב-i: [ראש, זנב] ומסגור תגיות פתוחות כך שכל חצי תקין. */
function splitAt(toks, i) {
  var stack = [], head = '', j;
  for (j = 0; j < i; j++) {
    var t = toks[j];
    head += t.s;
    if (t.k === 'tag') {
      var m = /^<(\/?)([a-z][a-z0-9]*)/i.exec(t.s);
      var name = m[2].toLowerCase();
      if (name === 'br') continue;
      if (m[1]) { for (var p = stack.length - 1; p >= 0; p--) { if (stack[p].name === name) { stack.splice(p, 1); break; } } }
      else stack.push({ name: name, open: t.s });
    }
  }
  for (var q = stack.length - 1; q >= 0; q--) head += '</' + stack[q].name + '>';
  var tail = '';
  for (q = 0; q < stack.length; q++) tail += stack[q].open;
  j = i + 1;
  while (j < toks.length && toks[j].k === 'sp') j++;
  for (; j < toks.length; j++) tail += toks[j].s;
  return [head.trim(), tail];
}

function countWords(html) {
  var t = plainText(html);
  return t ? t.split(' ').length : 0;
}
