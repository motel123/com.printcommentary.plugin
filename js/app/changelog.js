/*
 * changelog.js — חלון "מה חדש": רשימת השינויים בכל גרסה
 * הנתונים ב-changelog-data.js. כאן: ציור הרשימה, פתיחה וסגירה של החלון, ונקודת "חדש" על הכפתור
 * (הגרסה האחרונה שנצפתה נשמרת ב-storage תחת המפתח changelog).
 */
'use strict';

var CL_TYPES = { new: 'חדש', improve: 'שיפור', fix: 'תיקון' };
var clSeen = null, clLastFocus = null;

function currentVersion() { return CHANGELOG.length ? CHANGELOG[0].version : ''; }
function isChangelogOpen() { return !$('#cl-overlay').hidden; }

function formatClDate(iso) {
  var p = String(iso || '').split('-');
  return p.length === 3 ? p[2] + '.' + p[1] + '.' + p[0] : String(iso || '');
}

function renderChangelog() {
  var box = $('#cl-list');
  box.textContent = '';
  CHANGELOG.forEach(function (rel, i) {
    var d = el('details', 'cl-rel');
    d.open = i === 0; // רק הגרסה האחרונה פתוחה, השאר מקופלות
    var sum = el('summary', 'cl-sum');
    sum.appendChild(el('span', 'cl-ver', 'גרסה ' + rel.version));
    if (i === 0) sum.appendChild(el('span', 'cl-cur', 'נוכחית'));
    sum.appendChild(el('span', 'cl-date', formatClDate(rel.date)));
    d.appendChild(sum);
    var ul = el('ul', 'cl-items');
    rel.changes.forEach(function (c) {
      var li = el('li', 'cl-item');
      li.appendChild(el('span', 'cl-tag cl-' + c[0], CL_TYPES[c[0]] || c[0]));
      li.appendChild(el('span', 'cl-text', c[1]));
      ul.appendChild(li);
    });
    d.appendChild(ul);
    box.appendChild(d);
  });
  $('#cl-version').textContent = currentVersion();
  var oldest = CHANGELOG.length ? CHANGELOG[CHANGELOG.length - 1].version : '';
  $('#cl-foot-text').textContent = oldest ? 'תיעוד השינויים מתחיל מגרסה ' + oldest + '.' : '';
}

function updateChangelogBadge() {
  $('#cl-dot').hidden = !CHANGELOG.length || clSeen === currentVersion();
}

async function loadChangelogSeen() {
  try {
    var r = await Otzaria.call('storage.get', { key: 'changelog' });
    clSeen = r && r.success && r.data ? r.data.seen : null;
  } catch (e) { clSeen = null; }
  updateChangelogBadge();
}

function markChangelogSeen() {
  clSeen = currentVersion();
  updateChangelogBadge();
  if (typeof Otzaria === 'undefined') return;
  Otzaria.call('storage.set', { key: 'changelog', value: { seen: clSeen } }).catch(function () {});
}

function openChangelog() {
  renderChangelog();
  showReportView(false);
  clLastFocus = document.activeElement;
  $('#cl-overlay').hidden = false;
  $('#cl-close').focus();
  markChangelogSeen();
}

function closeChangelog() {
  $('#cl-overlay').hidden = true;
  if (clLastFocus && clLastFocus.focus) clLastFocus.focus();
}

function bindChangelog() {
  $('#btn-changelog').addEventListener('click', openChangelog);
  $('#cl-close').addEventListener('click', closeChangelog);
  $('#cl-overlay').addEventListener('mousedown', function (e) { if (e.target === this && !rpBusy) closeChangelog(); });
  $('#cl-overlay').addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.preventDefault(); if (isReportOpen() && !rpBusy) showReportView(false); else if (!rpBusy) closeChangelog(); return; }
    if (e.key !== 'Tab') return;
    // הפוקוס נשאר בתוך החלון
    var f = [].slice.call($('#cl-panel').querySelectorAll('button, summary, select, textarea, input')).filter(function (x) { return x.offsetParent !== null && !x.disabled; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
}
