/*
 * views.js — מצבי תצוגה וניווט
 * גלילה / דף בודד / ספר, מעבר בין דפים וגיליונות, הספרייה של תצוגת הספר (bookNext/bookPrev), ועדכון סרגל הניווט.
 */
'use strict';

/* ───────── תצוגה מקדימה: גלילה / דף בודד / ספר, ניווט והסתרת ההגדרות ───────── */
// בחוברת, גלילה ודף בודד מציגים את הגיליונות כפי שיודפסו (דף לרוחב, העמוד הראשון משמאל);
// תצוגת ספר מציגה את הדפים כסדר הקריאה.
function isSheetView() { return !!(S.built && S.built.booklet && S.view !== 'book'); }
function boxEl() { return $(isSheetView() ? '#sheets' : '#pages'); }
function unitEls() { return [].slice.call(boxEl().children); }
function unitCount() { return S.built ? (isSheetView() ? S.built.faces.length : S.built.pages) : 0; }

function pageToFace(p) {
  var pn = p + 1, faces = S.built.faces;
  for (var i = 0; i < faces.length; i++) if (faces[i].left === pn || faces[i].right === pn) return i;
  return 0;
}
function faceToPage(fi) {
  var f = S.built.faces[fi] || S.built.faces[0];
  return Math.max(0, Math.min(S.built.pages - 1, Math.min(f.left, f.right) - 1));
}

// ספר עברי: העמוד הראשון לבדו בצד שמאל; אחריו זוגות (2 מימין, 3 משמאל), (4 מימין, 5 משמאל)…
function bookNorm(i) { return i <= 0 ? 0 : (i % 2 ? i : i - 1); }
function bookSpread(cur, n) {
  cur = bookNorm(cur);
  if (cur === 0) return { cur: 0, right: null, left: 0 };
  return { cur: cur, right: cur, left: cur + 1 < n ? cur + 1 : null };
}
function bookNext(cur, n) { cur = bookNorm(cur); var t = cur === 0 ? 1 : cur + 2; return t < n ? t : null; }
function bookPrev(cur) { cur = bookNorm(cur); return cur === 0 ? null : (cur === 1 ? 0 : cur - 2); }

function saveView() {
  if (typeof Otzaria === 'undefined') return;
  Otzaria.call('storage.set', { key: 'view', value: { view: S.view, panelHidden: S.panelHidden } }).catch(function () {});
}

function syncViewLabels() {
  var bk = !!(S.built && S.built.booklet);
  var t = {
    scroll: bk ? ['גלילה', 'כל הגיליונות ברצף, כפי שיודפסו (דף לרוחב)'] : ['גלילה', 'כל הדפים ברצף, בגלילה'],
    single: bk ? ['גיליון', 'גיליון אחד בכל פעם, כפי שיודפס'] : ['דף בודד', 'דף אחד בכל פעם'],
    book: ['ספר', 'ספר פתוח עם דפדוף: גלילה, מקשי החצים או לחיצה בקצה הדף מדפדפים']
  };
  [].forEach.call(document.querySelectorAll('#view-modes button'), function (b) {
    var k = b.getAttribute('data-view');
    b.textContent = t[k][0]; b.title = t[k][1];
    b.classList.toggle('on', k === S.view);
  });
}

function showView() {
  var sheet = isSheetView(), n = unitCount(), els = unitEls();
  document.body.classList.toggle('sv-sheets', sheet);
  if (n) S.cur = Math.max(0, Math.min(n - 1, S.cur));
  if (S.view === 'book') S.cur = bookNorm(S.cur);
  $('#pages').className = 'pages';
  $('#sheets').className = 'sheets';
  var sp = null;
  if (S.view === 'book') {
    sp = bookSpread(S.cur, n);
    $('#pages').className = 'pages book' + (sp.right == null ? ' solo-l' : (sp.left == null ? ' solo-r' : ''));
  }
  $('#stage').classList.toggle('paged', S.view !== 'scroll');
  els.forEach(function (p, i) {
    var on = S.view === 'scroll' || (S.view === 'book' ? (i === sp.right || i === sp.left) : i === S.cur);
    p.classList.toggle('pv-off', !on);
  });
  syncViewLabels();
  updateNav();
}

function updateNav() {
  var n = unitCount(), inp = $('#pg-in'), prevOff, nextOff, note = '';
  inp.max = String(n || 1);
  if (document.activeElement !== inp) inp.value = String(n ? S.cur + 1 : 1);
  if (S.view === 'book' && n) {
    var sp = bookSpread(S.cur, n);
    note = (sp.right == null || sp.left == null)
      ? 'דף ' + ((sp.right == null ? sp.left : sp.right) + 1)
      : 'דפים ' + (sp.right + 1) + '–' + (sp.left + 1);
    prevOff = bookPrev(S.cur) == null;
    nextOff = bookNext(S.cur, n) == null;
  } else {
    if (isSheetView() && n) note = 'גיליון ' + (Math.floor(S.cur / 2) + 1) + ' · צד ' + (S.cur % 2 ? 'אחורי' : 'קדמי');
    prevOff = !n || S.cur <= 0;
    nextOff = !n || S.cur >= n - 1;
  }
  $('#pg-of').textContent = n ? 'מתוך ' + n : '';
  $('#pg-note').textContent = note;
  $('#pg-prev').disabled = !!prevOff;
  $('#pg-next').disabled = !!nextOff;
}

function goTo(i, smooth) {
  var n = unitCount();
  if (!n) return;
  S.cur = Math.max(0, Math.min(n - 1, i));
  if (S.view === 'scroll') {
    var p = unitEls()[S.cur];
    if (p) p.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
    updateNav();
  } else {
    showView();
    $('#stage').scrollTop = 0;
  }
}

function stepPage(d) {
  var n = unitCount();
  if (!n) return;
  if (S.view === 'book') {
    var t = d > 0 ? bookNext(S.cur, n) : bookPrev(S.cur);
    if (t != null) bookTurn(t, d > 0 ? 'fwd' : 'bwd');
  } else {
    goTo(S.cur + d, S.view === 'scroll');
  }
}

function setView(v) {
  if (['scroll', 'single', 'book'].indexOf(v) < 0 || S.flipping) return;
  var was = isSheetView(), old = S.cur;
  S.view = v;
  S.zoomMode = v === 'scroll' ? 'fit' : 'page';
  if (S.built) {
    var now = isSheetView();
    if (was !== now) S.cur = now ? pageToFace(old) : faceToPage(old);
    showView();
    applyZoom();
    if (v === 'scroll') goTo(S.cur); else $('#stage').scrollTop = 0;
  } else {
    showView();
  }
  saveView();
}

var scrollRaf = 0;
function onStageScroll() {
  if (S.view !== 'scroll' || !S.built || scrollRaf) return;
  scrollRaf = requestAnimationFrame(function () {
    scrollRaf = 0;
    var top = $('#stage').getBoundingClientRect().top + 30, els = unitEls(), best = 0;
    for (var i = 0; i < els.length; i++) {
      best = i;
      if (els[i].getBoundingClientRect().bottom > top) break;
    }
    if (best !== S.cur) { S.cur = best; updateNav(); }
  });
}
