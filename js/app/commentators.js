/*
 * commentators.js — בחירת מפרשים וסדרם
 * רשימת המפרשים של הספר, בחירה, סדר ההצגה, והסימון שהתצוגה המקדימה התיישנה (markStale).
 */
'use strict';

/* ───────────────── מפרשים ───────────────── */
async function loadCommentatorList(book) {
  var flat = null, grouped = null;
  try { flat = await rpc('library.getCommentators', bookRef(book)); } catch (e) { /* ללא מפרשים */ }
  try { grouped = await rpc('library.getCommentators', bookRef(book, { grouped: true })); } catch (e) { /* ללא קיבוץ */ }
  var counts = {}, groups = [], all = [];
  ((flat && flat.commentators) || []).forEach(function (c) { counts[c.title] = c.linkCount; });
  if (grouped && grouped.groups && grouped.groups.length) {
    grouped.groups.forEach(function (g) {
      groups.push({
        title: g.title,
        items: (g.commentators || []).map(function (n) { return typeof n === 'string' ? n : (n.title || ''); }).filter(Boolean)
      });
    });
  } else if (flat && flat.commentators && flat.commentators.length) {
    groups.push({ title: 'מפרשים', items: flat.commentators.map(function (c) { return c.title; }) });
  }
  groups.forEach(function (g) { g.items.forEach(function (n) { all.push(n); }); });
  return { groups: groups, counts: counts, all: all };
}

async function loadCommentators(book) {
  var r = await loadCommentatorList(book);
  if (S.book !== book) return;
  S.groups = r.groups; S.counts = r.counts; S.commentators = r.all;
  renderCommentators(); renderOrderList(); renderSubBox(); updateComHint();
}

function normName(n) {
  return String(n || '').replace(/[\s"'״׳”“’‘`´]/g, '').toLowerCase();
}

/** המפרשים הפעילים בטאב הקריאה — רק אם נבחרו 1–2 (יותר מזה: לא בוחרים בשבילכם). מחזיר שמות כפי שמופיעים ברשימת התוסף. */
async function readerCommentators() {
  try {
    var st = await rpc('reader.getActiveCommentators');
    var act = (st && st.active) || [];
    if (!act.length || act.length > 2) return [];
    var map = {};
    S.commentators.forEach(function (n) { map[normName(n)] = n; });
    var out = [];
    act.forEach(function (n) { var m = map[normName(n)]; if (m && out.indexOf(m) < 0) out.push(m); });
    return out;
  } catch (e) { return []; }
}

function markStale() {
  if (!S.built) return;
  $('#btn-print').disabled = true; $('#btn-pdf').disabled = true;
  $('#stale').hidden = false;
}

function onSelectionChanged() {
  renderOrderList();
  if (S.subOpen) renderSubBox();
  updateComHint();
  markStale();
}

function renderCommentators() {
  var box = $('#com-list');
  var q = $('#com-q').value.trim();
  var keep = box.scrollTop;
  box.textContent = '';
  if (!S.commentators.length) {
    box.appendChild(el('div', 'com-empty', 'אין מפרשים מקושרים לספר הזה. אפשר להדפיס את המקור בלבד.'));
    return;
  }
  var any = false;
  (S.groups || []).forEach(function (g) {
    var items = g.items.filter(function (n) { return !q || n.indexOf(q) >= 0; });
    if (!items.length) return;
    any = true;
    box.appendChild(el('div', 'com-group', g.title));
    items.forEach(function (name) {
      var row = el('label', 'com-row' + (S.selected.indexOf(name) >= 0 ? ' sel' : ''));
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = S.selected.indexOf(name) >= 0;
      cb.addEventListener('change', function () {
        var i = S.selected.indexOf(name);
        if (cb.checked && i < 0) S.selected.push(name);
        if (!cb.checked && i >= 0) S.selected.splice(i, 1);
        row.classList.toggle('sel', cb.checked);
        onSelectionChanged();
      });
      row.appendChild(cb);
      row.appendChild(el('span', 'nm', name));
      if (S.counts && S.counts[name] != null) row.appendChild(el('span', 'cnt', String(S.counts[name])));
      box.appendChild(row);
    });
  });
  if (!any) box.appendChild(el('div', 'com-empty', 'לא נמצא מפרש בשם הזה'));
  box.scrollTop = keep;
}

/** רשימת המפרשים שנבחרו, עם חצים לשינוי סדר ההצגה. */
function renderOrderList() {
  var box = $('#sel-order');
  box.textContent = '';
  if (!S.selected.length) { box.hidden = true; return; }
  box.hidden = false;
  box.appendChild(el('div', 'order-title', 'סדר ההצגה'));
  function mini(label, aria, disabled, fn) {
    var b = el('button', 'mini-btn', label);
    b.type = 'button'; b.setAttribute('aria-label', aria); b.disabled = disabled;
    b.addEventListener('click', fn);
    return b;
  }
  S.selected.forEach(function (name, i) {
    var row = el('div', 'order-row');
    row.appendChild(el('span', 'order-n', String(i + 1)));
    row.appendChild(el('span', 'order-name', shortName(name)));
    row.appendChild(mini('▲', 'העברה למעלה', i === 0, function () { moveSelected(i, -1); }));
    row.appendChild(mini('▼', 'העברה למטה', i === S.selected.length - 1, function () { moveSelected(i, 1); }));
    row.appendChild(mini('✕', 'הסרה', false, function () { S.selected.splice(i, 1); renderCommentators(); onSelectionChanged(); }));
    box.appendChild(row);
  });
}
function moveSelected(i, d) {
  var j = i + d;
  if (j < 0 || j >= S.selected.length) return;
  var t = S.selected[i]; S.selected[i] = S.selected[j]; S.selected[j] = t;
  onSelectionChanged();
}
