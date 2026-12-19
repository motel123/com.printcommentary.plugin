/*
 * engine/zones.js — אזור המפרשים: טורים וזרם אחד
 * paintZone מצייר את אזור המפרשים; layoutFill מחשב שני טורים שבהם הארוך "נשפך" לרוחב מלא; כותרות טורים (appendZoneHeading).
 */
'use strict';

/* ───────── אזור מפרשים בשני טורים (או בזרם אחד) ───────── */

function itemsByCol(items) {
  var a = [], b = [];
  items.forEach(function (it) { (it.col === 1 ? b : a).push(it); });
  return [a, b];
}

/**
 * מצייר אזור מפרשים. o = { mode: 'none'|'cols'|'fill'|'auto', heads, layout }.
 * 'auto' = שני טורים גם כשיש מפרש אחד; כשיש שני מפרשים — טור לכל מפרש; layout (רק כשיש שני טורים) = { c0, c1, tail } — מה בכל טור ומה ברוחב מלא מתחתיו.
 * אם אחד הטורים ריק — כל האזור ברוחב מלא (בלי טור ריק לידו).
 */
function appendZoneHeading(doc, el, item) {
  if (!item || !item.name) return false;
  var hd = doc.createElement('div');
  hd.className = 'chd';
  hd.textContent = item.name;
  el.appendChild(hd);
  return true;
}

function paintZone(doc, el, items, o) {
  o = o || {};
  el.textContent = '';
  var cols = itemsByCol(items);
  if (o.mode === 'auto' && (cols[0].length || cols[1].length) && (!cols[0].length || !cols[1].length)) {
    var list = cols[0].length ? cols[0] : cols[1];
    // כותרת המפרש נשארת מחוץ למיכל הרב-טורי. column-span:all בתוך
    // multicol יוצר מקטעי עמודות נפרדים ועלול לשנות את גובה האזור בכל
    // הוספת קטע בזמן המדידה, ולכן לגרום לעימוד לא יציב.
    var single = doc.createElement('div'); single.className = 'cc-single';
    var hasHeading = !!(o.heads && list.length && appendZoneHeading(doc, single, list[0]));
    var flow = doc.createElement('div'); flow.className = 'cc-single-flow';
    list.forEach(function (it, i) {
      if (hasHeading && i === 0 && it.sn) { var first = cloneItem(it, it.html, it.cont); first.sn = false; flow.appendChild(renderCom(doc, first)); }
      else flow.appendChild(renderCom(doc, it));
    });
    single.appendChild(flow);
    el.appendChild(single);
    return;
  }
  if (!o.mode || o.mode === 'none' || !cols[0].length || !cols[1].length) {
    var hasHeading = !!(o.topHeading && o.heads && items.length && appendZoneHeading(doc, el, items[0]));
    items.forEach(function (it, i) {
      // הכותרת כבר מציגה את שם המפרש בראש הזרם, לכן אין לחזור עליו בתחילת הפסקה.
      if (hasHeading && i === 0 && it.sn) { var first = cloneItem(it, it.html, it.cont); first.sn = false; el.appendChild(renderCom(doc, first)); }
      else el.appendChild(renderCom(doc, it));
    });
    return;
  }
  var lay = o.layout || { c0: cols[0], c1: cols[1], tail: [] };
  var tailCol = lay.tailCol;
  var grid = doc.createElement('div');
  grid.className = 'cc' + (lay.tail && lay.tail.length ? ' has-tail tail-from-' + tailCol : '');
  [lay.c0, lay.c1].forEach(function (list, k) {
    var c = doc.createElement('div'); c.className = 'cc' + k;
    if (o.heads && cols[k].length) {
      var hd = doc.createElement('div'); hd.className = 'chd' + (cols[k][0].fk ? ' ' + cols[k][0].fk : ''); hd.textContent = cols[k][0].name || '';
      c.appendChild(hd);
    }
    list.forEach(function (it) { c.appendChild(renderCom(doc, it)); });
    grid.appendChild(c);
  });
  el.appendChild(grid);
  if (lay.tail.length) {
    var t = doc.createElement('div'); t.className = 'ctail';
    lay.tail.forEach(function (it) { t.appendChild(renderCom(doc, it)); });
    el.appendChild(t);
  }
}

/**
 * שני טורים שבהם הטור הארוך "נשפך" לרוחב מלא: שני המפרשים מתחילים זה ליד זה; כשהקצר נגמר,
 * ממשיך הארוך (אותה פסקה, באותו רצף) ברוחב כל האזור מתחת לשניהם. נמדד בפועל ב-DOM — האלמנט
 * חייב להיות מחובר למסמך. מחזיר layout (או null כשאין שני טורים) וגם מצייר אותו ב-el.
 */
function layoutFill(doc, el, items, heads) {
  var cols = itemsByCol(items);
  if (!cols[0].length || !cols[1].length) { paintZone(doc, el, items, { mode: 'none' }); return null; }
  var lay = { c0: cols[0], c1: cols[1], tail: [] };
  paintZone(doc, el, items, { mode: 'cols', heads: heads, layout: lay });
  var grid = el.firstChild, k0 = grid.children[0], k1 = grid.children[1];
  var h0 = k0.getBoundingClientRect().height, h1 = k1.getBoundingClientRect().height;
  var li = h0 >= h1 ? 0 : 1, lng = li ? k1 : k0, sht = li ? k0 : k1;
  var lh = parseFloat(doc.defaultView.getComputedStyle(lng).lineHeight);
  if (!isFinite(lh) || lh <= 0) {
    var firstLine = lng.querySelector('.ci');
    lh = firstLine ? parseFloat(doc.defaultView.getComputedStyle(firstLine).lineHeight) : 14;
  }
  if (!isFinite(lh) || lh <= 0) lh = 14;
  // קובעים את נקודת המעבר לפי תחתית הטור הקצר בפועל, ולא לפי גובה
  // משוער. כך נשמרת שורה נוספת בטור הארוך באופן זהה בשני צדי ה-RTL.
  var splitLimit = sht.getBoundingClientRect().bottom - lng.getBoundingClientRect().top + lh;
  var list = li ? lay.c1 : lay.c0;
  var paras = [].slice.call(lng.children).filter(function (e) { return e.className.indexOf('ci') >= 0; });
  var top = lng.getBoundingClientRect().top, j = -1, q;
  for (q = 0; q < paras.length; q++) {
    if (paras[q].getBoundingClientRect().bottom - top > splitLimit + 0.5) { j = q; break; }
  }
  if (j < 0 || j >= list.length) return lay;
  var item = list[j], pe = paras[j];
  var toks = tokenize(item.html), brk = safeBreakPoints(toks, item.cont), lo = 0, hi = brk.length - 1, best = -1;
  while (lo <= hi) {
    var mid = (lo + hi) >> 1;
    setCom(pe, item, splitAt(toks, brk[mid])[0]);
    // האזור צמוד לתחתית הדף ולכן זז כשהטקסט מתקצר — מודדים יחסית לראש הטור בכל בדיקה
    if (pe.getBoundingClientRect().bottom - lng.getBoundingClientRect().top <= splitLimit + 0.5) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
  }
  // תחילת פסקה שרק כמה מילים בודדות ממנה נכנסו בתחתית הטור — כל הפסקה יורדת אל הרוחב המלא
  if (best >= 0 && j > 0 && !item.cont && countWords(splitAt(toks, brk[best])[0]) < MIN_START_WORDS) best = -1;
  var keep = list.slice(0, j), after = list.slice(j + 1);
  if (best >= 0) {
    var parts = splitAt(toks, brk[best]);
    keep.push(cloneItem(item, parts[0], item.cont));
    lay.tail = [cloneItem(item, parts[1], true)].concat(after);
  } else {
    lay.tail = [item].concat(after);
  }
  if (li) lay.c1 = keep; else lay.c0 = keep;
  lay.tailCol = li;
  paintZone(doc, el, items, { mode: 'cols', heads: heads, layout: lay });
  return lay;
}
