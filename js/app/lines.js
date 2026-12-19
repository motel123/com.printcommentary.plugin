/*
 * lines.js — בניית שורות ההדפסה
 * buildLines מחבר מקור ומפרשים לשורות (כולל חיתוך לפי עוגנים); applyNameMode קובע היכן להציג שם מפרש.
 */
'use strict';

/**
 * בונה את שורות ההדפסה. שורה שיש לה מפרשים מעוגנים (למשל פסקה ארוכה אחת עם עשרות
 * מפרשים, כמו בטור) נחתכת לקטעים בנקודות העוגנים, וכל מפרש נקשר לקטע שלו.
 */
function buildLines(range, texts, comm) {
  assignFonts(comm);
  var cmp = PG.itemCmp('commentator');
  var subCmp = function (a, b) { return ((a.ord || 0) - (b.ord || 0)) || ((a.sl || 0) - (b.sl || 0)) || ((a.tl || 0) - (b.tl || 0)); };
  function expand(items) {
    var out = [];
    items.forEach(function (it) {
      if (it.subs && it.subs.length) {
        // סימון העוגנים בתוך מפרש-האב והוספת אותו ציון בתחילת מפרש-המשנה.
        // segmentize מבצע את שתי הפעולות באותו אופן שבו מסומנים עוגני מקור למפרש.
        var subItems = it.subs.slice().sort(subCmp);
        if (subItems.some(function (sb) { return sb.anchorStart != null; })) {
          var marked = PG.segmentize(it.html, null, subItems, { marks: S.marksMode, order: 'commentator' });
          it.html = marked.map(function (sg) { return sg.html; }).join('');
        }
        if (S.colsMode === 'stream' && S.selected.length === 2 && it.ord === 1) it.level = 3;
        else it.level = 1;
        out.push(it);
        subItems.forEach(function (sb) {
          sb.pk = it.key; sb.parentOrd = it.ord; sb.nest = S.subLayout !== 'stream';
          out.push(sb);
        });
      } else {
        if (S.colsMode === 'stream' && S.selected.length === 2 && it.ord === 1) it.level = 3;
        else it.level = 1;
        out.push(it);
      }
    });
    return out;
  }
  var tocRank = {};
  S.toc.forEach(function (e) { tocRank[e.index] = S.levels.indexOf(e.level) + 1; });
  var lines = [], out = new Map(), carry = [];
  for (var k = 0; k < texts.length; k++) {
    var idx = range.start + k;
    var items = carry.concat(comm.get(idx) || []);
    var html = pickSourceHtml(texts[k]);
    var plain = PG.plainText(html);
    if (!plain) {
      carry = items.map(function (it) { it.anchorStart = null; it.anchorEnd = null; it.anchorLabel = null; return it; });
      continue;
    }
    carry = [];
    var h = tocRank[idx] && plain.length <= 80 ? tocRank[idx] : 0;
    var anchored = !h && items.some(function (it) { return it.anchorStart != null; });
    if (!anchored) {
      lines.push({ idx: idx, html: html, h: h, ck: idx });
      if (items.length) out.set(idx, expand(items.slice().sort(cmp)));
      continue;
    }
    PG.segmentize(html, texts[k].s, items, { marks: S.marksMode, order: 'commentator' }).forEach(function (sg, si) {
      var ck = idx + '.' + si;
      lines.push({ idx: idx, html: sg.html, h: 0, seg: si, ck: ck });
      if (sg.items.length) out.set(ck, expand(sg.items));
    });
  }
  if (carry.length && lines.length) {
    var lastCk = lines[lines.length - 1].ck;
    out.set(lastCk, (out.get(lastCk) || []).concat(expand(carry)));
  }
  return { lines: lines, comm: out };
}

/** קובע לכל קטע מפרש אם להציג לפניו את שם המפרש. בשלושה זרמים — בנפרד לכל זרם. */
function applyNameMode(lines, comm, mode, multi, stream, multiSub, separateCom) {
  var prev = { 1: null, 2: null, 3: null }, single = null;
  lines.forEach(function (ln) {
    (comm.get(ln.ck) || []).forEach(function (it) {
      var lv = stream && it.level === 2 ? 2 : (separateCom && it.level === 3 ? 3 : 1);
      var split = stream || separateCom;
      var m = lv === 2 ? multiSub : multi;
      var p = split ? prev[lv] : single;
      it.sn = mode === 'always' || (mode === 'auto' && m && it.name !== p);
      if (split) prev[lv] = it.name; else single = it.name;
    });
  });
}
