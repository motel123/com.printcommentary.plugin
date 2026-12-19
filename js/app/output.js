/*
 * output.js — גיליונות חוברת, הדפסה ו-PDF
 * buildSheets/clearSheets בונים את הגיליונות המקופלים (משמשים גם לתצוגה וגם להדפסה); output() שולח להדפסה או ל-PDF.
 */
'use strict';

/** גיליונות חוברת: כל גיליון A4 לרוחב נושא שני דפי A5, בסדר שמאפשר קיפול וכריכה מימין. */
function buildSheets() {
  var pages = [].slice.call($('#pages').children);
  var plan = PG.imposeBooklet(pages.length);
  var host = $('#sheets');
  host.textContent = '';
  plan.faces.forEach(function (f) {
    var face = el('div', 'face');
    [f.left, f.right].forEach(function (num) {
      var pgEl = num <= pages.length ? pages[num - 1].cloneNode(true) : el('div', 'page blank');
      pgEl.classList.remove('pv-off');
      face.appendChild(pgEl);
    });
    host.appendChild(face);
  });
  document.body.classList.add('imposed');
}
function clearSheets() {
  $('#sheets').textContent = '';
  document.body.classList.remove('imposed');
}

/** פרמטר גודל נייר ל-ui.print / ui.exportPdf: שם מוכר, או מידות (לאורך, כמו דף עומד). */
function paperParam(w, h, named) {
  return named ? named : { widthMm: Math.min(w, h), heightMm: Math.max(w, h) };
}

async function output(kind) {
  if (!S.built) return;
  var b = S.built;
  var pg = PAGES[b.pageKey];
  var common = b.booklet
    ? { pageSize: paperParam(pg.sheet.w, pg.h, pg.sheet.named), orientation: 'landscape', marginMm: 0, printBackgrounds: false }
    : { pageSize: paperParam(pg.w, pg.h, NAMED[b.pageKey]), orientation: 'portrait', marginMm: 0, printBackgrounds: false };
  try {
    var res = kind === 'print'
      ? await Otzaria.call('ui.print', Object.assign({ jobName: b.title }, common))
      : await Otzaria.call('ui.exportPdf', Object.assign({ fileName: b.title, title: 'ייצוא ל-PDF' }, common));
    if (!res.success) showNotice((kind === 'print' ? 'ההדפסה נכשלה: ' : 'הייצוא נכשל: ') + ((res.error && res.error.message) || ''));
  } finally {
    /* הגיליונות נבנים פעם אחת בסוף יצירת התצוגה ונשארים לתצוגה ולהדפסה */
  }
}
function doPrint() { return output('print'); }
function doPdf() { return output('pdf'); }
