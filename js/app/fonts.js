/*
 * fonts.js — גופנים
 * בחירת גופן לכל מפרש (דפוס / רש"י / כמו אוצריא), הקצאתו לפריטים, וטעינת הגופנים לפני העימוד.
 */
'use strict';

var FONT_OPTS = [['def', 'כמו בהגדרות אוצריא'], ['print', 'כתב דפוס'], ['rashi', 'כתב רש"י']];
function buildFontRows() {
  ['c0', 'c1', 's0', 's1'].forEach(function (k) {
    var row = el('div', 'font-row'); row.id = 'fr-' + k; row.hidden = true;
    var lab = el('label', 'field-label'); lab.id = 'fl-' + k; lab.setAttribute('for', 'sel-f-' + k);
    var sel = document.createElement('select'); sel.className = 'select'; sel.id = 'sel-f-' + k;
    FONT_OPTS.forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op); });
    sel.value = S.fonts[k];
    sel.addEventListener('change', function () { S.fonts[k] = sel.value; markStale(); });
    row.appendChild(lab); row.appendChild(sel);
    $('#font-rows').appendChild(row);
  });
}
function fkOf(v) { return v === 'print' ? 'f-print' : v === 'rashi' ? 'f-rashi' : ''; }
/** מסמן לכל מפרש את מחלקת הכתב שנבחרה לו (נשמרת על הפריט; משמשת גם לסימון בטקסט המקור). */
function assignFonts(comm) {
  var two = S.selected.length === 2, ss = subShortNames(), stream = S.subLayout === 'stream', subTwo = stream && ss.length === 2;
  comm.forEach(function (list) {
    list.forEach(function (it) {
      if (it.level === 2) return;
      it.fk = two ? fkOf(S.fonts['c' + (it.ord === 1 ? 1 : 0)]) : '';
      (it.subs || []).forEach(function (sb) {
        sb.fk = subTwo ? fkOf(S.fonts['s' + Math.max(0, ss.indexOf(sb.name))]) : (stream ? '' : it.fk);
      });
    });
  });
}

async function loadFonts() {
  var t = (S.theme && S.theme.typography) || {};
  // כל הגופנים שעלולים להופיע בדף, כולל כתב רש"י וכתב דפוס שנבחרים לכל מפרש בנפרד.
  // בלי טעינה מוקדמת העימוד נמדד בגופן חלופי, ורק אחר כך הגופן האמיתי נטען ומשנה את הגובה.
  var fams = [t.fontFamily || 'FrankRuhlCLM', t.commentatorsFontFamily || 'NotoRashiHebrew', 'NotoRashiHebrew', 'FrankRuhlCLM'];
  var seen = {}, jobs = [];
  // טקסט לדוגמה בעברית — בלי זה גופן עם unicode-range לא מוריד את תת-הקבוצה העברית
  var sample = 'אבגדהוזחטיכלמנסעפצקרשת \u05B0\u05B8';
  fams.forEach(function (f) {
    if (seen[f]) return; seen[f] = true;
    ['', 'bold ', 'italic '].forEach(function (w) {
      jobs.push(document.fonts.load(w + '12pt "' + f + '"', sample).catch(function () {}));
    });
  });
  await Promise.all(jobs);
  try { await document.fonts.ready; } catch (e) { /* ממשיכים */ }
}
