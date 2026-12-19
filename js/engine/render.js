/*
 * engine/render.js — ציור שורות מקור ופריטי מפרש
 * renderSrc, renderCom, cloneItem ו-renderPage שמרכיב דף שלם (מקור + אזורי מפרשים).
 */
'use strict';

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

/** בונה דף מוגמר: מקור, מפרש ראשון, מפרש שני בזרם נפרד (אם נבחר), ומפרש על מפרש. */
function renderPage(doc, page, number) {
  var pg = doc.createElement('div'); pg.className = 'page';
  var sheet = doc.createElement('div'); sheet.className = 'sheet';
  var continuous = page.continuous || {};
  var src = doc.createElement('div'); src.className = 'src' + (continuous.src ? ' continuous' : '');
  var com = doc.createElement('div'); com.className = 'com' + (continuous.com ? ' continuous' : '');
  var com2 = doc.createElement('div'); com2.className = 'com2' + (continuous.com ? ' continuous' : '');
  var com3 = doc.createElement('div'); com3.className = 'com3' + (continuous.sub ? ' continuous' : '');
  if (page.title) {
    var title = doc.createElement('div');
    title.className = 'page-title';
    title.textContent = page.title;
    sheet.appendChild(title);
  }
  page.src.forEach(function (ln) { appendSrcLine(doc, src, ln); });
  var zc = page.zc || {}, zm = page.zm || {}, zs = page.zs || {};
  paintZone(doc, com, page.com, { mode: zc.mode, heads: zc.heads, layout: zc.layout });
  paintZone(doc, com2, page.second || [], { mode: zm.mode, heads: zm.heads, layout: zm.layout, topHeading: true });
  paintZone(doc, com3, page.sub || [], { mode: zs.mode, heads: zs.heads, layout: zs.layout, topHeading: true });
  sheet.appendChild(src); sheet.appendChild(com);
  if (page.second && page.second.length) sheet.appendChild(com2);
  if (page.sub && page.sub.length) sheet.appendChild(com3);
  var no = doc.createElement('div'); no.className = 'pno' + (page.credit ? ' has-credit' : ''); no.textContent = String(number);
  pg.appendChild(sheet);
  if (page.header) {
    var hd = doc.createElement('div'); hd.className = 'phd'; hd.textContent = page.header;
    pg.appendChild(hd);
  }
  pg.appendChild(no);
  if (page.credit) {
    var cr = doc.createElement('div'); cr.className = 'pcredit';
    cr.textContent = 'הודפס מתוכנת אוצריא ע"י תוסף הדפסה משודרגת';
    pg.appendChild(cr);
  }
  return pg;
}
