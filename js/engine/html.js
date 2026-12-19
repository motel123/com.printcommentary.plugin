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
var SIMPLE = { b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', ins: 'u', s: 's', strike: 's', del: 's', small: 'small', big: 'big', sup: 'sup', sub: 'sub' };
var HEAD = { h1: 'hd1', h2: 'hd2', h3: 'hd3', h4: 'hd4', h5: 'hd4', h6: 'hd4' };
var KEY_SIZE = { 'xx-small': 0.6, 'x-small': 0.75, small: 0.89, medium: 1, large: 1.2, 'x-large': 1.5, 'xx-large': 2, smaller: 0.83, larger: 1.2 };
var FONT_ATTR = { 1: 0.63, 2: 0.82, 3: 1, 4: 1.13, 5: 1.5, 6: 2, 7: 3 };
var NAMED_COLORS = { red: 1, darkred: 1, maroon: 1, brown: 1, blue: 1, darkblue: 1, navy: 1, green: 1, darkgreen: 1, teal: 1, olive: 1, purple: 1, orange: 1, gray: 1, grey: 1, dimgray: 1, dimgrey: 1, crimson: 1, indigo: 1, magenta: 1, fuchsia: 1 };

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
/** גודל יחסי → עטיפה. גדולים מאוד נשארים כמחלקות (fs-xl/fs-xxl, יש להן כללי גובה שורה); השאר בגודל המדויק (em). */
function sizeWrap(r) {
  if (!isFinite(r) || r <= 0) return null;
  if (r >= 1.7) return ['span', 'fs-xxl'];
  if (r >= 1.35) return ['span', 'fs-xl'];
  if (Math.abs(r - 1) < 0.03) return null;
  r = Math.min(3, Math.max(0.4, r));
  return ['span', null, 'font-size:' + (Math.round(r * 100) / 100) + 'em'];
}
/** צבע בטוח להדפסה: רק פורמטים מוכרים; שחור ולבן/בהיר מאוד (שלא יראו על הנייר) מדולגים. */
function cleanColor(v) {
  v = String(v || '').trim().toLowerCase();
  var m, r, g, b;
  if ((m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v))) {
    var h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
    r = parseInt(h.substr(0, 2), 16); g = parseInt(h.substr(2, 2), 16); b = parseInt(h.substr(4, 2), 16);
  } else if ((m = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(v))) {
    r = +m[1]; g = +m[2]; b = +m[3];
    if (r > 255 || g > 255 || b > 255) return '';
  } else if (NAMED_COLORS[v]) {
    return v;
  } else return '';
  var lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum > 0.8 || lum < 0.06) return '';
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

/** רשימת עטיפות לאלמנט: [['b'], ['span', 'class', 'style'], ...] */
function wrapsOf(el, tag) {
  var w = [], m, sw, col;
  if (SIMPLE[tag]) w.push([SIMPLE[tag]]);
  if (HEAD[tag]) w.push(['b', HEAD[tag]]);
  if (tag === 'font') {
    if (el.getAttribute('size')) {
      var fs = el.getAttribute('size').trim(), r;
      if (/^[+-]\d$/.test(fs)) r = FONT_ATTR[Math.min(7, Math.max(1, 3 + parseInt(fs, 10)))];
      else r = FONT_ATTR[parseInt(fs, 10)];
      if ((sw = sizeWrap(r))) w.push(sw);
    }
    if (el.getAttribute('color') && (col = cleanColor(el.getAttribute('color')))) w.push(['span', null, 'color:' + col]);
  }
  var st = el.getAttribute ? (el.getAttribute('style') || '') : '';
  if (st) {
    if ((m = /font-weight\s*:\s*([^;]+)/i.exec(st))) {
      var v = m[1].trim().toLowerCase();
      if (v === 'bold' || v === 'bolder' || parseInt(v, 10) >= 600) w.push(['b']);
    }
    if (/font-style\s*:\s*italic/i.test(st)) w.push(['i']);
    if (/text-decoration[^;]*underline/i.test(st)) w.push(['u']);
    if (/text-decoration[^;]*line-through/i.test(st)) w.push(['s']);
    if ((m = /vertical-align\s*:\s*([^;]+)/i.exec(st))) {
      var va = m[1].trim().toLowerCase();
      if (va === 'super') w.push(['sup']); else if (va === 'sub') w.push(['sub']);
    }
    if ((m = /(?:^|[;\s])font-size\s*:\s*([^;]+)/i.exec(st)) && (sw = sizeWrap(parseSize(m[1])))) w.push(sw);
    if ((m = /(?:^|[;\s])color\s*:\s*([^;]+)/i.exec(st)) && (col = cleanColor(m[1]))) w.push(['span', null, 'color:' + col]);
  }
  return w;
}
function openTag(w) { return '<' + w[0] + (w[1] ? ' class="' + w[1] + '"' : '') + (w[2] ? ' style="' + w[2] + '"' : '') + '>'; }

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

var MIN_START_WORDS = 6; // פחות מילים מזה מתחילת פסקה בסוף דף/טור — הפסקה כולה עוברת הלאה (paginate.js, zones.js)

/** האם המילה היא סימון מספור של פסקה: (א)  [ב]  ג)  (יא  12.  א.  וגם גרשיים כמו (י"ב). */
var MARK_NUM = '(?:[א-ת]{1,3}|[א-ת]{1,2}["\u05f4\u05f3\'][א-ת]|\\d{1,3})';
var MARK_OPEN = new RegExp('^[(\\[{]' + MARK_NUM + '[)\\]}]?[.:,]?$');
var MARK_CLOSE = new RegExp('^' + MARK_NUM + '[)\\]}][.:,]?$');
var MARK_DOT = /^(?:[א-ת]|\d{1,3})[.:]$/;
function isMarkerWord(w) {
  w = String(w || '').replace(/[\u0591-\u05c7]/g, '');
  return MARK_OPEN.test(w) || MARK_CLOSE.test(w) || MARK_DOT.test(w);
}

/**
 * נקודות פיצול מותרות כמו breakPoints, אבל בלי להשאיר בסוף הדף כותרת או סימון של תחילת פסקה לבדם:
 *  1. אחרי סימון מספור — (א), ב), ג. — אסור לפצל; הוא נשאר צמוד למילה שאחריו.
 *  2. פסקה (שאינה המשך) שפותחת בכותרת מודגשת קצרה (עד 4 מילים, למשל "פסוק ב") — הכותרת נשארת צמודה למילה הראשונה שאחריה.
 * isCont = הקטע הוא המשך פסקה מהדף הקודם, ולכן אין בו כותרת פתיחה.
 */
function safeBreakPoints(toks, isCont) {
  var all = breakPoints(toks), forbid = {}, i, lastWord = '';
  for (i = 0; i < toks.length; i++) {
    if (toks[i].k === 'w') lastWord = toks[i].s;
    else if (toks[i].k === 'sp' && isMarkerWord(lastWord)) forbid[i] = true;
  }
  if (!isCont) {
    var j = 0;
    while (j < toks.length && toks[j].k === 'sp') j++;
    var t0 = toks[j], m0 = t0 && t0.k === 'tag' ? /^<([a-z0-9]+)/i.exec(t0.s) : null;
    if (m0 && m0[1].toLowerCase() !== 'br' && t0.s.charAt(1) !== '/') {
      var name = m0[1].toLowerCase(), depth = 0, words = 0, brs = false, end = -1, k;
      for (k = j; k < toks.length; k++) {
        var t = toks[k];
        if (t.k === 'w') words++;
        else if (t.k === 'tag') {
          var mt = /^<(\/?)([a-z0-9]+)/i.exec(t.s), nm = mt[2].toLowerCase();
          if (nm === 'br') brs = true;
          else if (nm === name) { depth += mt[1] ? -1 : 1; if (depth === 0) { end = k; break; } }
        }
      }
      if (end > 0 && words > 0 && words <= 4 && !brs) {
        k = end + 1;
        while (k < toks.length && toks[k].k !== 'w') k++;
        if (k < toks.length) for (i = 0; i <= k; i++) forbid[i] = true;
      }
    }
  }
  return all.filter(function (b) { return !forbid[b]; });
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
