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
  [from, to].forEach(function (sel) {
    sel.textContent = '';
    positions.forEach(function (pos) {
      var o = document.createElement('option');
      o.value = String(pos);
      o.textContent = optionLabel(S.toc[pos]);
      sel.appendChild(o);
    });
  });
  if (positions.length) {
    S.fromPos = positions[0]; S.toPos = positions[0];
    from.value = String(S.fromPos); to.value = String(S.toPos);
  }
  updateRangeSummary();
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

function printHeading(range) {
  var a = Math.min(S.fromPos, S.toPos), b = Math.max(S.fromPos, S.toPos);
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
    if (!changed.length && range && range.toTitle && range.toTitle !== range.fromTitle) changed = [range.toTitle];
    if (changed.length) title += ' – ' + changed.join(' · ');
  }
  return title;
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
      ? await rpc('library.getBookAltToc', { bookId: S.book.bookId, structureKey: key })
      : await rpc('library.getBookToc', { bookId: S.book.bookId });
    setToc(toc || []);
  } catch (e) { showNotice('טעינת החלוקה נכשלה: ' + errText(e)); }
}
