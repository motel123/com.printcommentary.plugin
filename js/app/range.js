/*
 * range.js — כותרות, רמות וטווח ההדפסה
 * תוכן עניינים, בחירת רמת כותרת, חישוב הטווח להדפסה, כותרת הדף ומבנה החלוקה (structure).
 */
'use strict';

/* ───────────────── כותרות וטווח ───────────────── */
function setToc(toc) {
  var list = (toc || [])
    .map(function (e) { return { text: stripTags(e.text), index: e.index, level: e.level == null ? 1 : e.level }; })
    .filter(function (e) { return e.text && Number.isInteger(e.index); });
  var stack = [];
  list.forEach(function (e) {
    while (stack.length && stack[stack.length - 1].level >= e.level) stack.pop();
    e.parent = stack.length ? stack[stack.length - 1].text : '';
    stack.push(e);
  });
  S.tocFull = list;
  S.toc = list;
  var ranks = Array.from(new Set(list.map(function (e) { return e.level; }))).sort(function (a, b) { return a - b; });
  S.levels = ranks;
  S.level = ranks.length ? ranks[0] : null;
  renderLevels();
  populateSelects(true);
}

function renderLevels() {
  var box = $('#levels');
  box.textContent = '';
  S.levels.forEach(function (lv, i) {
    var count = S.toc.filter(function (e) { return e.level === lv; }).length;
    var b = el('button', null, levelName(i));
    b.type = 'button';
    b.appendChild(el('span', 'n', String(count)));
    b.setAttribute('aria-pressed', String(lv === S.level));
    b.addEventListener('click', function () { S.level = lv; renderLevels(); populateSelects(false); });
    box.appendChild(b);
  });
}

function entriesAtLevel() {
  var out = [];
  S.toc.forEach(function (e, pos) { if (e.level === S.level) out.push(pos); });
  return out;
}

function optionLabel(e) {
  return e.parent && e.level !== S.levels[0] ? e.parent + ' › ' + e.text : e.text;
}

function populateSelects(reset) {
  var from = $('#sel-from'), to = $('#sel-to');
  var positions = entriesAtLevel();
  if (positions.length) {
    if (reset || !Number.isInteger(S.fromPos) || positions.indexOf(S.fromPos) < 0) S.fromPos = positions[0];
    if (reset || !Number.isInteger(S.toPos) || positions.indexOf(S.toPos) < 0) S.toPos = positions[0];
    from.value = optionLabel(S.toc[S.fromPos]);
    to.value = optionLabel(S.toc[S.toPos]);
  } else {
    from.value = ''; to.value = '';
  }
  closeRangeTitles('from');
  closeRangeTitles('to');
  updateRangeSummary();
}

function rangeInput(which) { return which === 'from' ? $('#sel-from') : $('#sel-to'); }
function rangeOptions(which) { return which === 'from' ? $('#from-title-options') : $('#to-title-options'); }

/** פותח רשימה מלאה או מסוננת של הכותרות, בתוך חלונית בחירה אחידה בשני השדות. */
function renderRangeTitles(which, query, open) {
  var input = rangeInput(which), list = rangeOptions(which);
  var q = String(query == null ? input.value || '' : query).trim().toLocaleLowerCase();
  list.textContent = '';
  var found = 0;
  entriesAtLevel().forEach(function (pos) {
    var label = optionLabel(S.toc[pos]);
    if (q && label.toLocaleLowerCase().indexOf(q) < 0 && S.toc[pos].text.toLocaleLowerCase().indexOf(q) < 0) return;
    var item = document.createElement('button');
    item.type = 'button';
    item.className = 'range-option';
    item.setAttribute('role', 'option');
    item.setAttribute('data-pos', String(pos));
    item.setAttribute('aria-selected', String(pos === (which === 'from' ? S.fromPos : S.toPos)));
    item.textContent = label;
    item.addEventListener('mousedown', function (e) { e.preventDefault(); });
    item.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        var siblings = Array.prototype.slice.call(list.querySelectorAll('.range-option'));
        var at = siblings.indexOf(item), next = e.key === 'ArrowDown' ? Math.min(at + 1, siblings.length - 1) : Math.max(at - 1, 0);
        if (siblings[next]) siblings[next].focus();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault(); selectRangeTitle(which, pos);
      } else if (e.key === 'Escape') {
        e.preventDefault(); closeRangeTitles(which); input.focus();
      }
    });
    item.addEventListener('click', function () { selectRangeTitle(which, pos); });
    list.appendChild(item);
    found++;
  });
  if (!found) {
    var empty = document.createElement('div');
    empty.className = 'range-options-empty';
    empty.textContent = 'לא נמצאו כותרות מתאימות';
    list.appendChild(empty);
  }
  list.hidden = !open;
  input.setAttribute('aria-expanded', String(!!open));
  var arrow = input.parentNode.querySelector('.range-picker-arrow');
  if (arrow) arrow.setAttribute('aria-expanded', String(!!open));
}

function openRangeTitles(which) {
  renderRangeTitles(which, '', true);
}
function filterRangeTitles(which) {
  renderRangeTitles(which, rangeInput(which).value, true);
}
function closeRangeTitles(which) {
  var input = rangeInput(which), list = rangeOptions(which);
  if (!input || !list) return;
  list.hidden = true;
  input.setAttribute('aria-expanded', 'false');
  var arrow = input.parentNode.querySelector('.range-picker-arrow');
  if (arrow) arrow.setAttribute('aria-expanded', 'false');
}

function selectRangeTitle(which, pos) {
  if (!Number.isInteger(pos) || !S.toc[pos]) return;
  if (which === 'from') {
    S.fromPos = pos;
    if (S.toPos < pos) S.toPos = pos;
    rangeInput('to').value = optionLabel(S.toc[S.toPos]);
  } else {
    S.toPos = pos;
    if (S.fromPos > pos) S.fromPos = pos;
    rangeInput('from').value = optionLabel(S.toc[S.fromPos]);
  }
  rangeInput(which).value = optionLabel(S.toc[pos]);
  closeRangeTitles('from');
  closeRangeTitles('to');
  updateRangeSummary();
  markStale();
}

/** תמיכה בהקלדה ידנית: בחירה מדויקת, או התאמה יחידה, בעת Enter/עזיבת השדה. */
function commitRangeTitle(which) {
  var input = rangeInput(which);
  var value = String(input.value || '').trim().toLocaleLowerCase();
  if (!value) return;
  var matches = entriesAtLevel().filter(function (pos) {
    var e = S.toc[pos];
    return optionLabel(e).toLocaleLowerCase() === value || e.text.toLocaleLowerCase() === value;
  });
  if (!matches.length) matches = entriesAtLevel().filter(function (pos) {
    var e = S.toc[pos];
    return optionLabel(e).toLocaleLowerCase().indexOf(value) >= 0 || e.text.toLocaleLowerCase().indexOf(value) >= 0;
  });
  if (matches.length === 1) selectRangeTitle(which, matches[0]);
}

/** מציב את תחילת הטווח (ואת סופו, קטע אחד) בכותרת הספציפית ביותר שמכסה את שורת הקורא, כולל תת-כותרת; index הוא אינדקס שורה 0-based. */
function applyReaderPosition(index) {
  if (!Number.isInteger(index) || index < 0 || !S.toc.length) return false;
  // הכותרת האחרונה (בסדר הספר) שמתחילה בשורה הנוכחית או לפניה היא הספציפית ביותר שמכסה אותה
  var found = -1;
  S.toc.forEach(function (e, pos) { if (e.index <= index) found = pos; });
  if (found < 0) found = 0;
  S.level = S.toc[found].level;
  renderLevels();
  populateSelects(false);
  S.fromPos = found; S.toPos = found;
  $('#sel-from').value = optionLabel(S.toc[found]); $('#sel-to').value = optionLabel(S.toc[found]);
  updateRangeSummary();
  return true;
}

function computeRange() {
  if (!S.toc.length) return null;
  var a = S.fromPos, b = S.toPos;
  if (b < a) { var t = a; a = b; b = t; }
  var A = S.toc[a], B = S.toc[b];
  var start = A.index, endEx = S.lineCount != null ? S.lineCount : start + 1;
  for (var j = b + 1; j < S.toc.length; j++) {
    if (S.toc[j].level <= B.level) { endEx = S.toc[j].index; break; }
  }
  if (S.lineCount != null) endEx = Math.min(endEx, S.lineCount);
  if (endEx <= start) endEx = start + 1;
  return { start: start, endEx: endEx, fromTitle: A.text, toTitle: B.text };
}

function rangeTitle(r) {
  return r.fromTitle === r.toTitle ? r.fromTitle : r.fromTitle + ' – ' + r.toTitle;
}

// בונה כותרת הדפסה מלאה לפי היררכיית תוכן העניינים, ומוסיף בטווח רק את החלק המשתנה.
function tocPath(pos) {
  var stack = [];
  for (var i = 0; i <= pos && i < S.toc.length; i++) {
    var e = S.toc[i];
    while (stack.length && stack[stack.length - 1].level >= e.level) stack.pop();
    stack.push({ level: e.level, text: e.text });
  }
  return stack.map(function (x) { return x.text; });
}

function headingText(a, b) {
  var first = tocPath(a), second = tocPath(b);
  var bookTitle = S.book ? String(S.book.title || '').trim() : '';
  // בחלק ממבני תוכן העניינים שם הספר מופיע גם ככותרת העליונה; אין להדפיסו פעמיים.
  if (bookTitle && first.length && String(first[0]).trim() === bookTitle) first.shift();
  if (bookTitle && second.length && String(second[0]).trim() === bookTitle) second.shift();
  var title = bookTitle;
  if (first.length) title += (title ? ' · ' : '') + first.join(' · ');
  if (a !== b) {
    var common = 0;
    while (common < first.length && common < second.length && first[common] === second[common]) common++;
    var changed = second.slice(common);
    if (!changed.length && a === Math.min(S.fromPos, S.toPos) && b === Math.max(S.fromPos, S.toPos)) {
      var A = S.toc[a], B = S.toc[b];
      if (A && B && B.text !== A.text) changed = [B.text];
    }
    if (changed.length) title += ' – ' + changed.join(' · ');
  }
  return title;
}

function printHeading(range) {
  return headingText(Math.min(S.fromPos, S.toPos), Math.max(S.fromPos, S.toPos));
}

/** הכותרת (ברמה שנבחרה או מעליה) שבתוקף בשורת ספר נתונה, בתוך הטווח שנבחר. */
function headingPosForLine(idx) {
  var a = Math.min(S.fromPos, S.toPos), b = Math.max(S.fromPos, S.toPos), found = a;
  for (var i = a; i <= b && i < S.toc.length; i++) {
    if (S.toc[i].index <= idx && S.toc[i].level <= S.level) found = i;
  }
  return found;
}

/**
 * כותרת עליונה לכל דף (מהדף השני). בטווח של כותרת אחת היא קבועה; בטווח שבין כותרות
 * היא מתחלפת לפי הכותרת שבדף (ראשונה ואחרונה). דף בלי שורות מקור ממשיך מהדף הקודם.
 */
function assignPageHeaders(pages) {
  var a = Math.min(S.fromPos, S.toPos), b = Math.max(S.fromPos, S.toPos);
  var full = printHeading(), last = a;
  pages.forEach(function (pg, i) {
    var pf = last, pl = last;
    if (pg.src.length) {
      pf = headingPosForLine(pg.src[0].idx);
      pl = headingPosForLine(pg.src[pg.src.length - 1].idx);
      last = pl;
    }
    pg.header = i === 0 ? '' : (a === b ? full : headingText(pf, pl));
  });
}

function updateRangeSummary() {
  var box = $('#range-sum');
  var r = computeRange();
  if (!r) { box.textContent = 'אין כותרות לבחירה'; box.classList.remove('warn'); return; }
  var n = r.endEx - r.start;
  box.textContent = rangeTitle(r) + ' · שורות ' + r.start + '–' + (r.endEx - 1) + ' (' + n.toLocaleString('he-IL') + ')';
  box.classList.toggle('warn', n > BIG_RANGE);
  if (n > BIG_RANGE) box.textContent += ' — טווח גדול, הטעינה תארך זמן';
  $('#subtitle').textContent = (S.book ? S.book.title + ' · ' : '') + rangeTitle(r);
}

function renderStructSelect() {
  var wrap = $('#struct-wrap'), sel = $('#sel-struct');
  if (!S.altList.length) { wrap.hidden = true; return; }
  sel.textContent = '';
  var o0 = document.createElement('option'); o0.value = ''; o0.textContent = 'חלוקה רגילה'; sel.appendChild(o0);
  S.altList.forEach(function (a) {
    var o = document.createElement('option'); o.value = a.key; o.textContent = a.heTitle || a.title || a.key; sel.appendChild(o);
  });
  sel.value = S.structure;
  wrap.hidden = false;
}

async function changeStructure(key) {
  S.structure = key;
  try {
    var toc = key
      ? await rpc('library.getBookAltToc', bookRef(S.book, { structureKey: key }))
      : await rpc('library.getBookToc', bookRef(S.book));
    setToc(toc || []);
  } catch (e) { showNotice('טעינת החלוקה נכשלה: ' + errText(e)); }
}
