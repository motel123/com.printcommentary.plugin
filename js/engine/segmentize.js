/*
 * engine/segmentize.js — מיון מפרשים וסימונים
 * itemCmp (סדר הצגה), זיהוי ושילוב סימוני עוגן, ו-segmentize שמחלק שורה לקטעים ומקשר לכל קטע את המפרשים שלו.
 */
'use strict';

/* ───────── מיון מפרשים, סימונים ───────── */

function itemCmp(order) {
  if (order === 'position') {
    return function (x, y) { return ((x.off || 0) - (y.off || 0)) || ((x.ord || 0) - (y.ord || 0)) || ((x.tl || 0) - (y.tl || 0)); };
  }
  return function (x, y) { return ((x.ord || 0) - (y.ord || 0)) || ((x.off || 0) - (y.off || 0)) || ((x.tl || 0) - (y.tl || 0)); };
}

/** סימן קצר (אות/שתי אותיות/ספרה/כוכבית) לעומת מילים. מחזיר את גרעין הסימן או ''. */
function markerCore(label) {
  var t = String(label == null ? '' : label).trim();
  if (!t || /\s/.test(t)) return '';
  var core = t.replace(/[()\[\]{}"'׳״.,:;]/g, '');
  if (!core) return '';
  if (/^[*†‡•]+$/.test(core) && core.length <= 3) return core;
  if (/^\d{1,3}$/.test(core)) return core;
  if (/^[\u05D0-\u05EA]{1,2}$/.test(core)) return core;
  return '';
}

// אות סימון נחשבת קיימת רק כשהיא עומדת בפני עצמה, ולא כשהיא מופיעה
// במקרה בתוך מילה סמוכה (למשל אות א' בתוך מילה עברית).
function hasStandaloneMarker(text, core, completeStart, completeEnd) {
  if (!core) return false;
  var tokens = String(text || '').split(/[\s()[\]{}"'׳״.,:;]+/);
  // הקטע נחתך בכוונה משני צדי העוגן; אין לספור אות שנמצאת
  // בקצה חתוך, כי ייתכן שהיא רק תחילתה/סיומה של מילה סמוכה.
  return tokens.some(function (token, index) {
    if (!token) return false;
    if (index === 0 && !completeStart) return false;
    if (index === tokens.length - 1 && !completeEnd) return false;
    return token.replace(/^[*†‡•]+|[*†‡•]+$/g, '') === core;
  });
}

function applyOps(html, ops) {
  if (!ops.length) return html;
  var vi = visIndex(html), len = vi.text.length;
  ops.sort(function (x, y) { return (y.at - x.at) || (x.pri - y.pri); });
  var out = html;
  ops.forEach(function (o) {
    var at = o.at >= len ? out.length : vi.pos[Math.max(0, o.at)];
    out = out.slice(0, at) + o.s + out.slice(at);
    // המיקומים של פעולות מאוחרות (קטנות יותר) אינם מושפעים כי מכניסים מהסוף להתחלה
  });
  return balanceTags(out);
}

/**
 * מחלק שורת מקור לקטעים לפי עוגני המפרשים, ומשייך לכל קטע את המפרשים שלו.
 * items: [{anchorStart, anchorEnd, anchorLabel, ord, tl, html, ...}]
 * opts: { marks: 'auto'|'underline'|'none', order: 'commentator'|'position' }
 */
function segmentize(html, srcRaw, items, opts) {
  opts = opts || {};
  var cmp = itemCmp(opts.order);
  var vi = visIndex(html);
  var srcVis = srcRaw == null ? vi.text : visibleText(srcRaw);
  var map = srcVis === vi.text ? null : alignMap(srcVis, vi.text);
  function mp(o) { return map ? map[Math.min(o, srcVis.length)] : o; }

  items.forEach(function (it) {
    if (it.anchorStart != null && it.anchorStart >= 0 && it.anchorStart <= srcVis.length) {
      var endA = it.anchorEnd != null ? Math.min(it.anchorEnd, srcVis.length) : it.anchorStart;
      it.anchorEndVis = mp(endA);
      it.off = snapToWordStart(vi.text, mp(it.anchorStart));
      it.offEnd = Math.max(it.off, snapToWordEnd(vi.text, mp(endA)));
      it.srcSliceStart = Math.max(0, it.anchorStart - 2);
    it.srcSliceEnd = Math.min(srcVis.length, endA + 4);
    it.srcSlice = srcVis.slice(it.srcSliceStart, it.srcSliceEnd);
    } else { it.off = 0; it.offEnd = 0; it.srcSlice = ''; }
  });

  var bounds = [];
  items.forEach(function (it) { if (it.off > 0 && it.off < vi.text.length && bounds.indexOf(it.off) < 0) bounds.push(it.off); });
  bounds.sort(function (x, y) { return x - y; });
  var pieces = splitMany(html, vi, bounds);
  var segs = pieces.map(function (h, k) { return { html: h, items: [], start: k ? bounds[k - 1] : 0 }; });
  items.forEach(function (it) {
    var k = 0;
    while (k < bounds.length && bounds[k] <= it.off) k++;
    segs[k].items.push(it);
  });

  // סימונים: סימן קצר שאינו במקור מתווסף; בקו תחתון — מסמנים את הקטע המפורש
  var marks = opts.marks || 'auto';
  segs.forEach(function (sg) {
    sg.items.sort(cmp);
    if (marks === 'none') return;
    var ops = [], len = visIndex(sg.html).text.length, lastEnd = -1;
    sg.items.slice().sort(function (x, y) { return x.off - y.off; }).forEach(function (it) {
      var core = markerCore(it.anchorLabel);
      var rel = Math.max(0, it.off - sg.start), relEnd = Math.min(Math.max(it.offEnd - sg.start, rel), len);
      if (core) {
        var mk = '<sup class="mk' + (it.fk ? ' ' + it.fk : '') + '">' + esc(String(it.anchorLabel).trim()) + '</sup>';
        var afterAnchor = vi.text.slice(it.anchorEndVis, it.anchorEndVis + core.length);
        var afterMarkerChar = vi.text.charAt(it.anchorEndVis + core.length);
        var attachedMarker = afterAnchor === core && (!afterMarkerChar || /[\s.,:;!?()[\]{}]/.test(afterMarkerChar));
        if (attachedMarker) {
          // הסימן כבר נמצא במקור אך צמוד למילה: מפרידים אותו ברווח, בלי לשכפל אותו.
          ops.push({ at: Math.max(0, it.anchorEndVis - sg.start), s: ' ', pri: 0 });
        } else if (!hasStandaloneMarker(it.srcSlice, core, it.srcSliceStart === 0, it.srcSliceEnd === srcVis.length)) {
          // מוסיפים רווח לפני סימון חדש, כדי שלא יידבק למילת העוגן.
          var before = visIndex(sg.html).text.charAt(Math.max(0, relEnd - 1));
          var gap = relEnd > 0 && !/\s/.test(before) ? ' ' : '';
          ops.push({ at: relEnd, s: gap + mk, pri: 1 });
        }
        var lead = plainText(it.html).replace(/^[\s(\[]+/, '').slice(0, core.length + 3);
        if (lead.indexOf(core) < 0) it.html = mk + ' ' + it.html;
      } else if (marks === 'underline' && relEnd > rel && rel >= lastEnd) {
        ops.push({ at: rel, s: '<u class="am">', pri: 0 });
        ops.push({ at: relEnd, s: '</u>', pri: 2 });
        lastEnd = relEnd;
      }
    });
    sg.html = applyOps(sg.html, ops);
  });

  // קטעים ריקים (כגון עוגן בסוף השורה) מתמזגים לקודמיהם
  var out = [];
  segs.forEach(function (sg) {
    if (!plainText(sg.html) && out.length) out[out.length - 1].items = out[out.length - 1].items.concat(sg.items);
    else out.push(sg);
  });
  return out;
}
