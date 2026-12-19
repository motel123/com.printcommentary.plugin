/*
 * subcommentary.js — מפרש על המפרש ופריסת טורים
 * בחירת מפרשים על המפרשים, רמזים בממשק (updateComHint), ומצב הטורים (syncColsUi).
 */
'use strict';

/* ───── מפרש על המפרש ───── */
function selectedSubs() {
  var out = {};
  S.selected.forEach(function (p) {
    var st = S.sub[p];
    if (st && st.selected.length) out[p] = st.selected.slice();
  });
  return out;
}
function subCount() {
  var subs = selectedSubs(), n = 0;
  Object.keys(subs).forEach(function (p) { n += subs[p].length; });
  return n;
}

async function loadSub(parent) {
  var st = S.sub[parent];
  if (!st || st.loading || st.loaded) return;
  st.loading = true;
  var r = await loadCommentatorList(parent);
  st.groups = r.groups; st.counts = r.counts; st.loaded = true; st.loading = false;
  if (S.subOpen) renderSubBox();
}

function renderSubBox() {
  var box = $('#sub-box');
  $('#btn-sub').textContent = S.subOpen ? '− הסתרת מפרשים על המפרש' : '+ הוספת מפרש על המפרש' + (subCount() ? ' (' + subCount() + ')' : '');
  $('#sub-opts').hidden = !(S.subOpen || subCount());
  if (!S.subOpen) { box.hidden = true; return; }
  box.hidden = false;
  var keep = box.scrollTop;
  box.textContent = '';
  if (!S.selected.length) { box.appendChild(el('div', 'com-empty', 'בחרו קודם מפרש ראשי למעלה.')); return; }
  S.selected.forEach(function (parent) {
    var st = S.sub[parent];
    if (!st) st = S.sub[parent] = { loaded: false, loading: false, groups: [], counts: {}, selected: [] };
    box.appendChild(el('div', 'com-group', 'מפרשים על ' + shortName(parent)));
    if (!st.loaded) {
      box.appendChild(el('div', 'com-empty', 'טוען…'));
      loadSub(parent);
      return;
    }
    var total = 0;
    st.groups.forEach(function (g) {
      g.items.forEach(function (name) {
        total++;
        var row = el('label', 'com-row' + (st.selected.indexOf(name) >= 0 ? ' sel' : ''));
        var cb = document.createElement('input');
        cb.type = 'checkbox'; cb.checked = st.selected.indexOf(name) >= 0;
        cb.addEventListener('change', function () {
          var i = st.selected.indexOf(name);
          if (cb.checked && i < 0) st.selected.push(name);
          if (!cb.checked && i >= 0) st.selected.splice(i, 1);
          row.classList.toggle('sel', cb.checked);
          $('#btn-sub').textContent = '− הסתרת מפרשים על המפרש';
          updateComHint(); markStale();
        });
        row.appendChild(cb);
        row.appendChild(el('span', 'nm', name));
        if (st.counts[name] != null) row.appendChild(el('span', 'cnt', String(st.counts[name])));
        box.appendChild(row);
      });
    });
    if (!total) box.appendChild(el('div', 'com-empty', 'אין מפרשים מקושרים למפרש זה.'));
  });
  box.scrollTop = keep;
}

function updateComHint() {
  var n = S.selected.length, m = subCount();
  $('#com-hint').textContent = n
    ? 'נבחרו ' + n + (n === 1 ? ' מפרש' : ' מפרשים') + (m ? ' ועוד ' + m + ' על המפרש' : '') + '.'
    : 'לא נבחר מפרש — יודפס המקור בלבד.';
  if (!S.subOpen) $('#btn-sub').textContent = '+ הוספת מפרש על המפרש' + (m ? ' (' + m + ')' : '');
  $('#sub-opts').hidden = !(S.subOpen || m);
  syncColsUi();
}

/** שמות (קצרים) של המפרשים על המפרש שנבחרו, בלי כפילויות. */
function subShortNames() {
  var subs = selectedSubs(), out = [];
  Object.keys(subs).forEach(function (p) {
    subs[p].forEach(function (n) { var sn = shortName(n); if (out.indexOf(sn) < 0) out.push(sn); });
  });
  return out;
}
function colsAvail() {
  return {
    com: S.selected.length >= 1,
    sub: $('#sel-sublayout').value === 'stream' && subShortNames().length >= 1
  };
}
function syncColsUi() {
  var a = colsAvail();
  $('#cols-wrap').hidden = !(a.com || a.sub);
  var where = [];
  if (a.com) where.push('על המפרשים שנבחרו, גם כשנבחר מפרש אחד');
  if (a.sub) where.push('על המפרשים שעל המפרש, גם כשנבחר אחד');
  $('#cols-hint').textContent = where.length ? 'חל ' + where.join(' ו') + '. בדפים קטנים הטורים צרים — כדאי להקטין את גודל המפרש.' : '';
  // כתב לכל מפרש
  var cn = S.selected.map(shortName), sn = subShortNames();
  $('#font-wrap').hidden = !(S.selected.length === 2 || (a.sub && sn.length === 2));
  ['c0', 'c1', 's0', 's1'].forEach(function (k) {
    var isSub = k.charAt(0) === 's', i = +k.charAt(1), on = isSub ? (a.sub && sn.length === 2) : (S.selected.length === 2);
    var nm = (isSub ? sn : cn)[i];
    $('#fr-' + k).hidden = !on;
    if (on) $('#fl-' + k).textContent = (isSub ? 'כתב — מפרש על המפרש: ' : 'כתב — ') + (nm || '');
  });
}
