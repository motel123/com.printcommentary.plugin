/*
 * מנוע העימוד: מסדר שורות מקור ומפרשים בדפים — המקור למעלה והמפרש למטה.
 *
 * העקרון (כמו הערות שוליים): מוסיפים שורת מקור אחת אחת יחד עם המפרשים הקשורים אליה,
 * ובודקים בפועל (במדידת DOM) אם הדף עדיין מכיל הכול. מפרש שלא נכנס נמשך לראש הדף
 * הבא, ובדף הבא ממשיך גם טקסט המקור — כך אין מפרש בלי מקור (חוץ מסוף הטווח).
 */
(function (root) {
  'use strict';

  var MIN_WORDS_PARTIAL = 8; // מינימום מילות מפרש כדי לפצל מפרש בין דפים רק כדי "להכניס" עוד שורת מקור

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
    var P = root.DOMParser;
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

  function setCom(p, item, html) {
    p.innerHTML = (item.sn && item.name && !item.cont ? '<b class="cn">' + esc(item.name) + '</b> ' : '') + html;
  }

  function renderSrc(doc, ln) {
    var p = doc.createElement('p');
    p.className = 'sl' + (ln.h ? ' h h' + Math.min(ln.h, 3) : '');
    p.setAttribute('data-idx', String(ln.idx));
    p.innerHTML = ln.html;
    return p;
  }

  function isCont(ln) { return ln.seg > 0 || ln.cont; }

  /** מוסיף שורת מקור ל-srcEl; קטע המשך של אותה שורה מתמזג לפסקה הקודמת. מחזיר פונקציית ביטול. */
  function appendSrcLine(doc, srcEl, ln) {
    var last = srcEl.lastChild;
    if (isCont(ln) && last && last.getAttribute('data-idx') === String(ln.idx)) {
      var before = last.innerHTML;
      last.innerHTML = before + ' ' + ln.html;
      return function () { last.innerHTML = before; };
    }
    var p = renderSrc(doc, ln);
    srcEl.appendChild(p);
    return function () { if (p.parentNode === srcEl) srcEl.removeChild(p); };
  }

  function renderCom(doc, item) {
    var p = doc.createElement('p');
    p.className = 'ci' + (item.cont ? ' cont' : '') + (item.level === 2 && item.nest ? ' sub' : '') + (item.continuous ? ' continuous' : '') + (item.fk ? ' ' + item.fk : '');
    setCom(p, item, item.html);
    return p;
  }


  function cloneItem(item, html, cont) {
    var o = {};
    for (var k in item) if (Object.prototype.hasOwnProperty.call(item, k)) o[k] = item[k];
    o.html = html; o.cont = cont;
    return o;
  }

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
      var flow = doc.createElement('div'); flow.className = 'cc-single';
      var hasHeading = !!(o.heads && list.length && appendZoneHeading(doc, flow, list[0]));
      list.forEach(function (it, i) {
        if (hasHeading && i === 0 && it.sn) { var first = cloneItem(it, it.html, it.cont); first.sn = false; flow.appendChild(renderCom(doc, first)); }
        else flow.appendChild(renderCom(doc, it));
      });
      el.appendChild(flow);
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
    var toks = tokenize(item.html), brk = breakPoints(toks), lo = 0, hi = brk.length - 1, best = -1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      setCom(pe, item, splitAt(toks, brk[mid])[0]);
      // האזור צמוד לתחתית הדף ולכן זז כשהטקסט מתקצר — מודדים יחסית לראש הטור בכל בדיקה
      if (pe.getBoundingClientRect().bottom - lng.getBoundingClientRect().top <= splitLimit + 0.5) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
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

  /** בונה דף מוגמר (לתצוגה ולהדפסה) מנתוני דף: מקור למעלה, מפרש באמצע, מפרש על מפרש (אם יש) למטה. */
  function renderPage(doc, page, number, showRules) {
    var pg = doc.createElement('div'); pg.className = 'page' + (showRules === false ? ' no-rules' : '');
    var sheet = doc.createElement('div'); sheet.className = 'sheet';
    var continuous = page.continuous || {};
    var src = doc.createElement('div'); src.className = 'src' + (continuous.src ? ' continuous' : '');
    var com = doc.createElement('div'); com.className = 'com' + (continuous.com ? ' continuous' : '');
    var com2 = doc.createElement('div'); com2.className = 'com2' + (continuous.sub ? ' continuous' : '');
    if (page.title) {
      var title = doc.createElement('div');
      title.className = 'page-title';
      title.textContent = page.title;
      sheet.appendChild(title);
    }
    page.src.forEach(function (ln) { appendSrcLine(doc, src, ln); });
    var zc = page.zc || {}, zs = page.zs || {};
    paintZone(doc, com, page.com, { mode: zc.mode, heads: zc.heads, layout: zc.layout });
    paintZone(doc, com2, page.sub || [], { mode: zs.mode, heads: zs.heads, layout: zs.layout, topHeading: true });
    sheet.appendChild(src); sheet.appendChild(com); sheet.appendChild(com2);
    var no = doc.createElement('div'); no.className = 'pno'; no.textContent = String(number);
    pg.appendChild(sheet); pg.appendChild(no);
    return pg;
  }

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
   * cfg: { doc, sheet, srcEl, comEl, sub2El?, lines:[{idx,html,h,ck}], comm: Map(ck -> [items]),
   *        isCancelled(), onProgress(done,total,pages), tick() }
   * items לפי סדר קריאה; פריט level 2 (מפרש על מפרש) מכיל pk = מפתח המפרש שהוא מבאר.
   * אם ניתן sub2El — מפרשים על מפרשים נכנסים לאזור שלישי בתחתית הדף (שלושה זרמים מקבילים);
   * אחרת הם נשארים בזרם המפרש (משולבים).
   * מחזיר מערך דפים [{src, com, sub}], או null אם בוטל.
   *
   * הכלל (בין כל זרם לזרם שמתחתיו): פריט חדש בזרם העליון מופיע רק אחרי שכל ההמשך של
   * הזרם שמתחתיו הסתיים. כלומר מקור חדש לא מופיע לפני שהמפרש נגמר, ומפרש חדש לא מופיע
   * לפני שהמפרש על המפרש הקודם נגמר. פריט מקבל להיכנס לדף רק אחרי שהפריט שהוא מבאר התחיל.
   */
  async function paginate(cfg) {
    var doc = cfg.doc, sheet = cfg.sheet, srcEl = cfg.srcEl, comEl = cfg.comEl, sub2El = cfg.sub2El || null;
    var stream = !!sub2El;
    // אזורי המפרשים; מצב 'cols'/'fill' = שני זרמים מקבילים בטורים (ראו paintZone)
    function mkZone(el, c) { return { el: el, mode: (c && c.mode) || 'none', heads: !!(c && c.heads), items: [], layout: null }; }
    var zc = mkZone(comEl, cfg.zc), zs = sub2El ? mkZone(sub2El, cfg.zs) : null;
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
      var limit = sheet.getBoundingClientRect().bottom - 0.5;
      var nodes = sheet.querySelectorAll('.sl, .ci, .chd, .page-title');
      for (var i = 0; i < nodes.length; i++) {
        var r = nodes[i].getBoundingClientRect();
        if (r.width && r.height && r.bottom > limit) return false;
      }
      return true;
    }
    function isSub(item) { return stream && item.level === 2; }
    function zoneOf(item) { return isSub(item) ? zs : zc; }
    function laneOf(item) {
      var d = isSub(item), z = d ? zs : zc;
      return (d ? 's' : 'c') + (z.mode !== 'none' && item.col === 1 ? 1 : 0);
    }
    var clone = cloneItem;
    function paintZ(z) {
      var cols = itemsByCol(z.items);
      if (z.mode === 'fill' || (z.mode === 'auto' && cols[0].length && cols[1].length)) z.layout = layoutFill(doc, z.el, z.items, z.heads);
      else paintZone(doc, z.el, z.items, { mode: z.mode, heads: z.heads, topHeading: z === zs });
    }
    /** מניח פריט באזור שלו. מחזיר ידית: setHtml(html) לקיצור הטקסט, remove() לביטול ההנחה. */
    function place(item) {
      var z = zoneOf(item), ent;
      if (z.mode === 'none') {
        var addedHeading = false;
        if (z === zs && z.heads && !z.el.querySelector('.chd')) addedHeading = appendZoneHeading(doc, z.el, item);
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
      pg.zs = zs ? sealZone(zs, pg.sub) : null;
    }
    function wordsOf(items) { return countWords(items.map(function (x) { return x.html; }).join(' ')); }

    /**
     * מניח פריטים לפי סדר קריאה, כל אחד באזור שלו. פריט שלא נכנס במלואו מפוצל למילים;
     * ממנו והלאה הזרם שלו חסום, וכן הזרמים שמתחתיו/מעליו לפי הכלל.
     */
    function placeSeq(queue) {
      var placed = [], ents = [], leftover = [];
      var qkeys = {}, started = {};
      queue.forEach(function (it) {
        if (!isSub(it)) { qkeys[it.key] = true; if (it.cont) started[it.key] = true; }
      });
      var bl = {}; // זרמים חסומים: c0,c1 (מפרש) ו-s0,s1 (מפרש על מפרש); בלי טורים — רק c0 ו-s0
      for (var q = 0; q < queue.length; q++) {
        var item = queue[q], d = isSub(item), lane = laneOf(item);
        var blocked;
        if (!stream) blocked = !!bl[lane];
        else if (d) blocked = !!bl[lane] || !!(item.pk != null && qkeys[item.pk] && !started[item.pk]);
        else blocked = !!bl[lane] || !!(bl.s0 || bl.s1);
        if (blocked) { leftover.push(item); bl[lane] = true; continue; }
        var ent = place(item);
        if (fits()) {
          placed.push(item); ents.push(ent);
          if (!d) started[item.key] = true;
          continue;
        }
        var toks = tokenize(item.html), brk = breakPoints(toks);
        var lo = 0, hi = brk.length - 1, best = -1;
        while (lo <= hi) {
          var mid = (lo + hi) >> 1;
          ent.setHtml(splitAt(toks, brk[mid])[0]);
          if (fits()) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
        }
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
      list.forEach(function (it) { (isSub(it) ? page.sub : page.com).push(it); });
    }
    function pageEmpty(page) { return !page.src.length && !page.com.length && !page.sub.length; }

    var guard = 0, commCount = 0;
    cfg.comm.forEach(function (v) { commCount += v.length; });
    var maxIter = totalLines * 6 + commCount * 60 + 3000;

    while (ui < units.length || pend || carry.length) {
      if (cfg.isCancelled && cfg.isCancelled()) return null;
      if (++guard > maxIter) throw new Error('עימוד נכשל (לולאה ארוכה מדי)');
      srcEl.textContent = ''; comEl.textContent = ''; if (sub2El) sub2El.textContent = '';
      zc.items = []; zc.layout = null; if (zs) { zs.items = []; zs.layout = null; }
      var page = { src: [], com: [], sub: [], continuous: cfg.continuous || {}, title: pages.length === 0 ? (cfg.pageTitle || '') : '' };
      // הכותרת נכללת במדידת העמוד הראשון כדי שלא תגרום לגלישת תוכן בהדפסה.
      if (page.title) {
        var titleMeasure = doc.createElement('div');
        titleMeasure.className = 'page-title';
        titleMeasure.textContent = page.title;
        srcEl.appendChild(titleMeasure);
      }

      // 1. קודם ממשיכים את מה שנגלל מהדף הקודם (בכל הזרמים)
      if (carry.length) {
        var rc = placeSeq(carry);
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
          var r2 = cands.length ? placeSeq(cands) : { placed: [], ents: [], leftover: [] };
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
          var toks0 = tokenize(ln.html), brk0 = breakPoints(toks0);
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
    var P = root.DOMParser;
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

  /** פריסת חוברת לקיפול (כריכה מימין): מחזיר את סדר הדפים בכל צד של כל גיליון. עמוד > count = ריק. */
  function imposeBooklet(count) {
    var n = Math.ceil(Math.max(count, 1) / 4) * 4, faces = [];
    for (var k = 0; k < n / 4; k++) {
      faces.push({ left: 2 * k + 1, right: n - 2 * k });
      faces.push({ left: n - 2 * k - 1, right: 2 * k + 2 });
    }
    return { total: n, faces: faces };
  }

  var api = {
    sanitize: sanitize, plainText: plainText, tokenize: tokenize, breakPoints: breakPoints,
    splitAt: splitAt, countWords: countWords, renderPage: renderPage, renderSrc: renderSrc,
    renderCom: renderCom, paginate: paginate, paintZone: paintZone, layoutFill: layoutFill,
    visIndex: visIndex, visibleText: visibleText, alignMap: alignMap, snapToWordStart: snapToWordStart,
    splitMany: splitMany, segmentize: segmentize, balanceTags: balanceTags,
    mergeFormatting: mergeFormatting, diffEdits: diffEdits, markerCore: markerCore, imposeBooklet: imposeBooklet, itemCmp: itemCmp
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Paginator = api;
})(typeof window !== 'undefined' ? window : globalThis);
