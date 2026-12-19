/*
 * engine/paginate.js — לב העימוד
 * paginate(cfg) מוסיף שורת מקור אחת אחת יחד עם המפרשים שלה, מודד בפועל ב-DOM אם הדף מכיל הכול, ומעביר את מה שלא נכנס לדף הבא.
 * (העיקרון כמו הערות שוליים: אין מפרש בלי מקור, חוץ מסוף הטווח.)
 */
'use strict';

var MIN_WORDS_PARTIAL = 8; // מינימום מילות מפרש כדי לפצל מפרש בין דפים רק כדי "להכניס" עוד שורת מקור

/** מקבץ כותרות רצופות יחד עם שורת הטקסט שאחריהן ליחידה אחת שלא נפרדת בין דפים. */
function buildUnits(lines, comm) {
  var units = [], cur = [];
  lines.forEach(function (ln) {
    cur.push({ ln: ln, cands: comm.get(ln.ck !== undefined ? ln.ck : ln.idx) || [] });
    if (!ln.h) { units.push({ items: cur }); cur = []; }
  });
  if (cur.length) units.push({ items: cur });
  return units;
}
function unitCands(u) {
  var out = [];
  u.items.forEach(function (it) { out = out.concat(it.cands); });
  return out;
}

/**
 * cfg: { doc, sheet, srcEl, comEl, com2El?, sub3El?, separateCom?, lines, comm, ... }
 * level 3 הוא המפרש השני בזרם נפרד; level 2 הוא מפרש על המפרש.
 * com2El מקבל את המפרש השני, ו-sub3El מקבל מפרשים על מפרשים בזרם נפרד.
 * מחזיר מערך דפים [{src, com, second, sub}], או null אם בוטל.
 *
 * הכלל (בין כל זרם לזרם שמתחתיו): פריט חדש בזרם העליון מופיע רק אחרי שכל ההמשך של
 * הזרם שמתחתיו הסתיים. כלומר מקור חדש לא מופיע לפני שהזרמים שמתחתיו הושלמו; המפרש השני מופרד מתחת לראשון,
 * ומפרש על מפרש נשאר תלוי בכך שפסקת האב שלו התחילה. פריט מקבל להיכנס לדף רק אחרי שהפריט שהוא מבאר התחיל.
 */
async function paginate(cfg) {
  var doc = cfg.doc, sheet = cfg.sheet, srcEl = cfg.srcEl, comEl = cfg.comEl;
  var com2El = cfg.com2El || null, sub3El = cfg.sub3El || null;
  var stream = !!sub3El, separateCom = !!(cfg.separateCom && com2El);
  // אזורי המפרשים; מצב 'cols'/'fill' = שני זרמים מקבילים בטורים (ראו paintZone)
  function mkZone(el, c) { return { el: el, mode: (c && c.mode) || 'none', heads: !!(c && c.heads), items: [], layout: null }; }
  var zc = mkZone(comEl, cfg.zc), zm = com2El ? mkZone(com2El, cfg.zm) : null, zs = sub3El ? mkZone(sub3El, cfg.zs) : null;
  var units = buildUnits(cfg.lines, cfg.comm);
  var totalLines = cfg.lines.length;
  var pages = [], carry = [], ui = 0, pend = null, linesDone = 0;

  // מדידה שמרנית: scrollHeight/clientHeight הם ערכים שלמים, ולכן
  // הסובלנות הקודמת (+1px) אפשרה לשורה האחרונה לגלוש אל מחוץ לאזור ההדפסה.
  // בודקים גם את גבולות התוכן בפועל, ולא רק את גובה הגלילה של המעטפת.
  function fits() {
    var h = sheet.clientHeight;
    if (!h) return sheet.scrollHeight <= 1;
    if (sheet.scrollHeight > h) return false;
    var sheetBottom = sheet.getBoundingClientRect().bottom;
    // גבולות האזורים עצמם (בלוקים) כוללים את תיבות השורות המלאות, בניגוד ל-getBoundingClientRect
    // של פסקאות inline (טקסט רציף) שמחזיר רק את אזור התוכן של הגופן ומפספס חריגה של שורה אחרונה.
    var zones = [srcEl, comEl, com2El, sub3El];
    for (var z = 0; z < zones.length; z++) {
      var ze = zones[z];
      if (ze && ze.offsetHeight && ze.getBoundingClientRect().bottom > sheetBottom + 0.25) return false;
    }
    var limit = sheetBottom - 0.5;
    var nodes = sheet.querySelectorAll('.sl, .ci, .chd, .page-title');
    for (var i = 0; i < nodes.length; i++) {
      var r = nodes[i].getBoundingClientRect();
      if (r.width && r.height && r.bottom > limit) return false;
    }
    return true;
  }
  function isSub(item) { return stream && item.level === 2; }
  function isSecond(item) { return separateCom && item.level === 3; }
  function zoneOf(item) {
    if (isSub(item)) return zs;
    if (isSecond(item)) return zm;
    if (separateCom && item.level === 2 && item.parentOrd === 1) return zm;
    return zc;
  }
  function laneOf(item) {
    var d = isSub(item), m = isSecond(item) || (separateCom && item.level === 2 && item.parentOrd === 1);
    var z = d ? zs : (m ? zm : zc);
    return (d ? 's' : (m ? 'm' : 'c')) + (z.mode !== 'none' && item.col === 1 ? 1 : 0);
  }
  var clone = cloneItem;
  function paintZ(z) {
    var cols = itemsByCol(z.items);
    if (z.mode === 'fill' || (z.mode === 'auto' && cols[0].length && cols[1].length)) z.layout = layoutFill(doc, z.el, z.items, z.heads);
    else paintZone(doc, z.el, z.items, { mode: z.mode, heads: z.heads, topHeading: z === zm || z === zs });
  }
  /** מניח פריט באזור שלו. מחזיר ידית: setHtml(html) לקיצור הטקסט, remove() לביטול ההנחה. */
  function place(item) {
    var z = zoneOf(item), ent;
    if (z.mode === 'none') {
      var addedHeading = false;
      if ((z === zm || z === zs) && z.heads && !z.el.querySelector('.chd')) addedHeading = appendZoneHeading(doc, z.el, item);
      var shownItem = item;
      if (addedHeading && item.sn) { shownItem = clone(item, item.html, item.cont); shownItem.sn = false; }
      var el = renderCom(doc, shownItem); z.el.appendChild(el);
      return {
        setHtml: function (h) { setCom(el, shownItem, h); },
        remove: function () { if (el.parentNode) el.parentNode.removeChild(el); if (addedHeading && z.el.firstChild && z.el.firstChild.classList && z.el.firstChild.classList.contains('chd')) z.el.removeChild(z.el.firstChild); }
      };
    }
    ent = { item: item };
    z.items.push(item); paintZ(z);
    ent.setHtml = function (h) {
      var i = z.items.indexOf(ent.item);
      ent.item = clone(ent.item, h, ent.item.cont);
      if (i >= 0) z.items[i] = ent.item;
      paintZ(z);
    };
    ent.remove = function () {
      var i = z.items.indexOf(ent.item);
      if (i >= 0) z.items.splice(i, 1);
      paintZ(z);
    };
    return ent;
  }
  function removeEnts(ents) { for (var q = ents.length - 1; q >= 0; q--) ents[q].remove(); }
  function sealZone(z, list) {
    var o = { mode: z.mode, heads: z.heads, layout: null };
    var cols = itemsByCol(list);
    if (z.mode === 'fill' || (z.mode === 'auto' && cols[0].length && cols[1].length)) o.layout = layoutFill(doc, z.el, list, z.heads);
    return o;
  }
  function sealPage(pg) {
    pg.zc = sealZone(zc, pg.com);
    pg.zm = zm ? sealZone(zm, pg.second) : null;
    pg.zs = zs ? sealZone(zs, pg.sub) : null;
  }
  function wordsOf(items) { return countWords(items.map(function (x) { return x.html; }).join(' ')); }

  /**
   * מניח פריטים לפי סדר קריאה, כל אחד באזור שלו. פריט שלא נכנס במלואו מפוצל למילים;
   * ממנו והלאה הזרם שלו חסום, וכן הזרמים שמתחתיו/מעליו לפי הכלל.
   */
  function placeSeq(queue, hasContent) {
    var placed = [], ents = [], leftover = [];
    var qkeys = {}, started = {};
    queue.forEach(function (it) {
      if (!isSub(it)) { qkeys[it.key] = true; if (it.cont) started[it.key] = true; }
    });
    var bl = {}; // c = מפרש ראשון, m = מפרש שני בזרם נפרד, s = מפרש על המפרש
    for (var q = 0; q < queue.length; q++) {
      var item = queue[q], d = isSub(item), second = isSecond(item), lane = laneOf(item);
      var blocked;
      if (!stream && !separateCom) blocked = !!bl[lane];
      else if (d) blocked = !!bl[lane] || !!(item.pk != null && qkeys[item.pk] && !started[item.pk]);
      else if (second) blocked = !!bl[lane] || !!(bl.c0 || bl.c1) || !!(bl.s0 || bl.s1);
      else if (separateCom) blocked = !!bl[lane] || !!(bl.m0 || bl.m1) || !!(bl.s0 || bl.s1);
      else blocked = !!bl[lane] || !!(bl.s0 || bl.s1);
      if (blocked) { leftover.push(item); bl[lane] = true; continue; }
      var ent = place(item);
      if (fits()) {
        placed.push(item); ents.push(ent);
        if (!d) started[item.key] = true;
        continue;
      }
      var toks = tokenize(item.html), brk = safeBreakPoints(toks, item.cont);
      var lo = 0, hi = brk.length - 1, best = -1;
      while (lo <= hi) {
        var mid = (lo + hi) >> 1;
        ent.setHtml(splitAt(toks, brk[mid])[0]);
        if (fits()) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
      }
      // תחילת פסקה שרק כמה מילים בודדות ממנה נכנסו בסוף הדף — כל הפסקה עוברת לדף הבא.
      // לא נעשה כשהפריט הוא הראשון בדף (אין מה לפנות, וזה היה יוצר לולאה).
      if (best >= 0 && !item.cont && (hasContent || placed.length) && countWords(splitAt(toks, brk[best])[0]) < MIN_START_WORDS) best = -1;
      if (best >= 0) {
        var parts = splitAt(toks, brk[best]);
        ent.setHtml(parts[0]);
        placed.push(clone(item, parts[0], item.cont)); ents.push(ent);
        leftover.push(clone(item, parts[1], true));
        if (!d) started[item.key] = true;
      } else {
        ent.remove();
        leftover.push(item);
      }
      bl[lane] = true;
    }
    return { placed: placed, ents: ents, leftover: leftover };
  }

  function appendSrc(u) {
    return u.items.map(function (it) { return appendSrcLine(doc, srcEl, it.ln); });
  }
  function undoSrc(undos) { for (var q = undos.length - 1; q >= 0; q--) undos[q](); }
  function commitSrc(page, u) { u.items.forEach(function (it) { page.src.push(it.ln); }); linesDone += u.items.length; }
  function addPlaced(page, list) {
    list.forEach(function (it) { if (isSub(it)) page.sub.push(it); else if (isSecond(it)) page.second.push(it); else page.com.push(it); });
  }
  function pageEmpty(page) { return !page.src.length && !page.com.length && !page.second.length && !page.sub.length; }

  var guard = 0, commCount = 0;
  cfg.comm.forEach(function (v) { commCount += v.length; });
  var maxIter = totalLines * 6 + commCount * 60 + 3000;

  while (ui < units.length || pend || carry.length) {
    if (cfg.isCancelled && cfg.isCancelled()) return null;
    if (++guard > maxIter) throw new Error('עימוד נכשל (לולאה ארוכה מדי)');
    // הכותרת מהדף הקודם (אם נשארה) מוסרת; היא נמדדת כאח של srcEl, בדיוק כמו בציור הסופי (render.js).
    var oldTitle = sheet.querySelector('.page-title');
    if (oldTitle && oldTitle.parentNode) oldTitle.parentNode.removeChild(oldTitle);
    srcEl.textContent = ''; comEl.textContent = ''; if (com2El) com2El.textContent = ''; if (sub3El) sub3El.textContent = '';
    zc.items = []; zc.layout = null; if (zm) { zm.items = []; zm.layout = null; } if (zs) { zs.items = []; zs.layout = null; }
    var page = { src: [], com: [], second: [], sub: [], continuous: cfg.continuous || {}, title: pages.length === 0 ? (cfg.pageTitle || '') : '' };
    // הכותרת נכללת במדידת העמוד הראשון כדי שלא תגרום לגלישת תוכן בהדפסה.
    // חשוב: היא ילדה של ה-sheet לפני srcEl (כמו ב-renderPage). כשהייתה בתוך srcEl, המרווח שלה
    // התמזג (margin collapsing) עם margin-top של כותרת המקור הראשונה (.sl.h), ובציור הסופי המרווחים
    // נחתכו ולא התמזגו — הדף יצא גבוה יותר מהמדידה והשורה האחרונה נחתכה ב-overflow:hidden.
    if (page.title) {
      var titleMeasure = doc.createElement('div');
      titleMeasure.className = 'page-title';
      titleMeasure.textContent = page.title;
      sheet.insertBefore(titleMeasure, srcEl);
    }

    // 1. קודם ממשיכים את מה שנגלל מהדף הקודם (בכל הזרמים)
    if (carry.length) {
      var rc = placeSeq(carry, false);
      if (!rc.placed.length) { // הגנה מלולאה: פריט שלא נכנס כלל מונח בכוח
        var forced = carry[0];
        place(forced);
        rc = { placed: [forced], leftover: carry.slice(1), ents: [] };
      }
      addPlaced(page, rc.placed);
      carry = rc.leftover;
      if (carry.length) { // כל הדף הוא המשך — מקור חדש עוד לא מגיע
        sealPage(page); pages.push(page);
        if (cfg.onProgress) cfg.onProgress(linesDone, totalLines, pages.length);
        if (cfg.tick && pages.length % 2 === 0) await cfg.tick();
        continue;
      }
    }

    // 2. מוסיפים יחידות מקור (כותרות + טקסט) יחד עם המפרשים שלהן
    while (ui < units.length || pend) {
      var u = pend || units[ui];
      var fromPend = !!pend;
      var cands = fromPend ? [] : unitCands(u);
      var sUndo = appendSrc(u);
      var cEnts = cands.map(function (it) { return place(it); });

      if (fits()) { // נכנס במלואו
        commitSrc(page, u); addPlaced(page, cands);
        if (fromPend) pend = null; else ui++;
        continue;
      }
      removeEnts(cEnts);

      if (fits()) { // המקור נכנס, המפרשים לא — מנסים להתחיל אותם כאן
        var emptyPage = pageEmpty(page);
        var r2 = cands.length ? placeSeq(cands, !pageEmpty(page)) : { placed: [], ents: [], leftover: [] };
        var ok = cands.length && r2.placed.length && (wordsOf(r2.placed) >= MIN_WORDS_PARTIAL || !r2.leftover.length);
        if (ok || emptyPage) {
          commitSrc(page, u); addPlaced(page, r2.placed);
          carry = r2.leftover;
          if (fromPend) pend = null; else ui++;
        } else {
          removeEnts(r2.ents); undoSrc(sUndo);
        }
        break;
      }

      // המקור עצמו לא נכנס
      undoSrc(sUndo);
      if (pageEmpty(page)) {
        if (u.items.length > 1) { // יחידה ארוכה מדף: מפרקים לשורה ראשונה ושאר
          var first = u.items[0], restItems = u.items.slice(1);
          units.splice(ui, 1, { items: [first] }, { items: restItems });
          continue;
        }
        // שורה אחת ארוכה מדף שלם: מפצלים גם אותה
        var ln = u.items[0].ln;
        var el0 = renderSrc(doc, ln); srcEl.appendChild(el0);
        var toks0 = tokenize(ln.html), brk0 = safeBreakPoints(toks0, isCont(ln));
        var lo0 = 0, hi0 = brk0.length - 1, best0 = -1;
        while (lo0 <= hi0) {
          var m0 = (lo0 + hi0) >> 1;
          el0.innerHTML = splitAt(toks0, brk0[m0])[0];
          if (fits()) { best0 = m0; lo0 = m0 + 1; } else { hi0 = m0 - 1; }
        }
        if (fromPend) pend = null; else ui++;
        if (best0 >= 0) {
          var sp0 = splitAt(toks0, brk0[best0]);
          el0.innerHTML = sp0[0];
          page.src.push({ idx: ln.idx, html: sp0[0], h: ln.h, seg: ln.seg, ck: ln.ck });
          pend = { items: [{ ln: { idx: ln.idx, html: sp0[1], h: ln.h, cont: true, ck: ln.ck }, cands: [] }] };
        } else {
          page.src.push(ln);
        }
        linesDone += 1;
        carry = cands;
      }
      break;
    }

    sealPage(page); pages.push(page);
    if (cfg.onProgress) cfg.onProgress(linesDone, totalLines, pages.length);
    if (cfg.tick && pages.length % 2 === 0) await cfg.tick();
  }
  return pages;
}
