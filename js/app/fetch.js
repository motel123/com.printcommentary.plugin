/*
 * fetch.js — שליפת נתונים מאוצריא
 * טקסט המקור, קישורים למפרשים, תוכן המפרשים והמפרשים על המפרשים.
 */
'use strict';

/* ───────────────── שליפת נתונים ───────────────── */
function pickText(d) {
  if (d == null) return '';
  if (typeof d === 'string') return d;
  var v = d.renderedText;
  if (v == null && d.rendered) v = typeof d.rendered === 'string' ? d.rendered : (d.rendered.text || d.rendered.renderedText);
  if (v == null) v = d.sourceText;
  if (v == null) v = d.text;
  return v == null ? '' : String(v);
}

/** מחזיר {r: טקסט מוצג, s: טקסט שמור או null}. תמיד מבקשים את שתי השכבות: מהשמורה — העיצוב והעוגנים. */
async function fetchSource(book, start, endEx, onProgress, cancelled) {
  var n = endEx - start;
  var out = new Array(n);
  var next = 0, done = 0, failures = 0, firstErr = null, empties = 0;
  async function worker() {
    while (true) {
      if (cancelled()) return;
      var k = next++;
      if (k >= n) return;
      try {
        var d = await rpc('reader.getSectionTextMap', bookRef(book, { sectionIndex: start + k, layer: 'both' }));
        var t = pickText(d);
        if (!t) empties++;
        out[k] = { r: t, s: d && typeof d.sourceText === 'string' ? d.sourceText : null };
      } catch (e) {
        failures++; if (!firstErr) firstErr = e;
        out[k] = { r: '', s: null };
      }
      done++;
      if (done % 10 === 0 || done === n) onProgress(done, n);
    }
  }
  var workers = [];
  for (var w = 0; w < 6; w++) workers.push(worker());
  await Promise.all(workers);
  if (cancelled()) return null;
  if (failures === n) {
    var hint = (book.source === 'user' || (book.type && book.type !== 'text'))
      ? ' (ספר אישי או קובץ: אם הבעיה חוזרת, פתחו את הספר בקורא של אוצריא ונסו שוב)' : '';
    throw new Error('קריאת טקסט הספר נכשלה: ' + errText(firstErr) + hint);
  }
  if (empties === n) throw new Error('לא התקבל טקסט מהספר (התשובה ריקה).');
  return out;
}

/** קישורים בטווח שורות (חלון עד 200); אם נקטע — מפצלים לחצאים. */
async function collectLinks(book, s, e, titles, anchors) {
  var d = await rpc('library.getLinks', bookRef(book, { startLine: s, endLine: e, targetTitles: titles, includeAnchors: !!anchors }));
  if (d && d.truncated && e > s) {
    var m = (s + e) >> 1;
    var a = await collectLinks(book, s, m, titles, anchors);
    var b = await collectLinks(book, m + 1, e, titles, anchors);
    return a.concat(b);
  }
  return (d && d.links) || [];
}

/** שלב 1: כל הקישורים (עם עוגני מילים) בטווח, ממוינים וללא כפילויות. */
async function fetchLinks(book, start, endEx, names, onProgress, cancelled) {
  var order = {};
  names.forEach(function (n, i) { order[n] = i; });
  var all = [];
  var total = endEx - start;
  for (var s = start; s < endEx; s += 200) {
    if (cancelled()) return null;
    var arr = await collectLinks(book, s, Math.min(s + 199, endEx - 1), names, true);
    arr.forEach(function (l) {
      if (order[l.targetTitle] == null) return;
      var an = l.anchor;
      all.push({
        l: l,
        anchorStart: an && Number.isInteger(an.start) ? an.start : null,
        anchorEnd: an && Number.isInteger(an.end) ? an.end : null,
        anchorLabel: an && an.label != null ? String(an.label) : null,
        ord: order[l.targetTitle],
        key: [l.targetTitle, l.targetLine, l.targetLineEnd == null ? '' : l.targetLineEnd, l.targetCategoryId == null ? '' : l.targetCategoryId].join('|')
      });
    });
    onProgress(Math.min(s + 200 - start, total), total);
  }
  all.sort(function (a, b) {
    return (a.l.sourceLine - b.l.sourceLine) ||
      ((a.anchorStart == null ? -1 : a.anchorStart) - (b.anchorStart == null ? -1 : b.anchorStart)) ||
      (a.ord - b.ord) ||
      (a.l.targetLine - b.l.targetLine);
  });
  var seen = {}, links = [];
  all.forEach(function (x) { if (!seen[x.key]) { seen[x.key] = 1; links.push(x); } });
  return links;
}

/** תוכן (HTML מנוקה) לרשימת קישורים, באותו סדר; null למי שאין לו תוכן. */
async function contentFor(list, onProgress, cancelled) {
  var out = new Array(list.length);
  for (var i = 0; i < list.length; i += 25) {
    if (cancelled()) return null;
    var batch = list.slice(i, i + 25);
    var d = await rpc('library.getLinkContent', {
      links: batch.map(function (x) {
        var o = { targetTitle: x.l.targetTitle, targetLine: x.l.targetLine, targetIsUserBook: !!x.l.targetIsUserBook };
        if (x.l.targetLineEnd != null) o.targetLineEnd = x.l.targetLineEnd;
        if (x.l.targetCategoryId != null) o.targetCategoryId = x.l.targetCategoryId;
        return o;
      })
    });
    var items = (d && d.items) || [];
    batch.forEach(function (x, k) {
      var it = items[k];
      if (!it || it.error || !it.content) { out[i + k] = null; return; }
      var html = PG.sanitize(it.content);
      out[i + k] = PG.plainText(html) ? html : null;
    });
    onProgress(Math.min(i + 25, list.length), list.length);
  }
  return out;
}

/** שלב 3: תוכן המפרשים. מחזיר {map: שורת מקור -> פריטים, byKey}. */
async function fetchLinkContent(links, onProgress, cancelled) {
  var res = await contentFor(links, onProgress, cancelled);
  if (!res) return null;
  var map = new Map(), byKey = new Map();
  links.forEach(function (x, i) {
    if (!res[i]) return;
    var it = {
      key: x.key, name: shortName(x.l.targetTitle), html: res[i], level: 1, subs: [],
      anchorStart: x.anchorStart, anchorEnd: x.anchorEnd, anchorLabel: x.anchorLabel,
      ord: x.ord, tl: x.l.targetLine
    };
    var arr = map.get(x.l.sourceLine);
    if (!arr) { arr = []; map.set(x.l.sourceLine, arr); }
    arr.push(it);
    byKey.set(x.key, it);
  });
  return { map: map, byKey: byKey };
}

/** שלב 4: מפרשים על המפרשים — נקשרים לפסקת המפרש הראשי שהם מבארים. */
async function fetchSubs(links, byKey, subSel, onProgress, cancelled) {
  var parents = Object.keys(subSel), found = [], seen = {};
  for (var pi = 0; pi < parents.length; pi++) {
    var P = parents[pi], names = subSel[P];
    var pl = links.filter(function (x) { return x.l.targetTitle === P && byKey.has(x.key); });
    if (!pl.length) continue;
    var subOrd = {};
    names.forEach(function (n, i) { subOrd[n] = i; });
    var iv = pl.map(function (x) {
      return { s: x.l.targetLine, e: x.l.targetLineEnd == null ? x.l.targetLine : x.l.targetLineEnd };
    }).sort(function (a, b) { return a.s - b.s; });
    var merged = [];
    iv.forEach(function (r) {
      var last = merged[merged.length - 1];
      if (last && r.s <= last.e + 10) last.e = Math.max(last.e, r.e); else merged.push({ s: r.s, e: r.e });
    });
    for (var mi = 0; mi < merged.length; mi++) {
      for (var c = merged[mi].s; c <= merged[mi].e; c += 200) {
        if (cancelled()) return false;
        var arr = await collectLinks(P, c, Math.min(c + 199, merged[mi].e), names, true);
        arr.forEach(function (l) {
          if (subOrd[l.targetTitle] == null) return;
          var owner = null;
          for (var q = 0; q < pl.length; q++) {
            var x = pl[q], te = x.l.targetLineEnd == null ? x.l.targetLine : x.l.targetLineEnd;
            if (l.sourceLine >= x.l.targetLine && l.sourceLine <= te) { owner = x; break; }
          }
          if (!owner) return;
          var key = ['S', P, l.targetTitle, l.targetLine, l.targetLineEnd == null ? '' : l.targetLineEnd, l.targetCategoryId == null ? '' : l.targetCategoryId].join('|');
          if (seen[key]) return;
          seen[key] = 1;
          var an = l.anchor;
          found.push({ l: l, key: key, owner: owner, ord: subOrd[l.targetTitle],
            anchorStart: an && Number.isInteger(an.start) ? an.start : null,
            anchorEnd: an && Number.isInteger(an.end) ? an.end : null,
            anchorLabel: an && an.label != null ? String(an.label) : null });
        });
      }
    }
    onProgress('links', pi + 1, parents.length);
  }
  if (!found.length) return true;
  var res = await contentFor(found, function (d, tot) { onProgress('content', d, tot); }, cancelled);
  if (!res) return false;
  found.forEach(function (x, i) {
    if (!res[i]) return;
    var parent = byKey.get(x.owner.key);
    parent.subs.push({ key: x.key, name: shortName(x.l.targetTitle), html: res[i], level: 2, ord: x.ord, tl: x.l.targetLine, sl: x.l.sourceLine,
      anchorStart: x.anchorStart, anchorEnd: x.anchorEnd, anchorLabel: x.anchorLabel });
  });
  return true;
}

/** HTML של שורת מקור: עיצוב מהטקסט השמור (אם יש בו תגיות), תוכן מהטקסט המוצג. */
function pickSourceHtml(t) {
  var r = t.r || '', s = t.s, tagRe = /<[a-z][^>]*>/i;
  if (tagRe.test(r) || !s || !tagRe.test(s)) return PG.sanitize(r);
  return PG.mergeFormatting(PG.sanitize(s), r) || PG.sanitize(r);
}
