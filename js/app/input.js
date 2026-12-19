/*
 * input.js — קלט: הסתרת פאנל, מקלדת, גלגלת, לחיצה ומגע
 * setPanel (הסתרת פאנל ההגדרות), onKey, onWheel, לחיצה בקצה הדף ומחוות החלקה.
 */
'use strict';

function setPanel(hidden, skipSave) {
  S.panelHidden = !!hidden;
  document.body.classList.toggle('panel-hidden', S.panelHidden);
  var lbl = S.panelHidden ? 'הצגת פאנל ההגדרות' : 'הסתרת פאנל ההגדרות';
  ['#btn-panel', '#panel-handle'].forEach(function (id) { $(id).setAttribute('aria-label', lbl); });
  $('#btn-panel').setAttribute('aria-pressed', S.panelHidden ? 'true' : 'false');
  if (S.built) setTimeout(function () { applyZoom(); if (S.view === 'scroll') goTo(S.cur); }, 320);
  if (!skipSave) saveView();
}

function setPreviewBar(hidden, skipSave) {
  S.previewBarHidden = !!hidden;
  document.body.classList.toggle('preview-bar-hidden', S.previewBarHidden);
  $('#btn-show-preview-bar').tabIndex = S.previewBarHidden ? 0 : -1;
  $('#btn-hide-preview-bar').setAttribute('aria-pressed', S.previewBarHidden ? 'true' : 'false');
  if (S.built) setTimeout(applyZoom, 300);
  if (!skipSave) saveView();
}

function onKey(e) {
  if (isChangelogOpen()) return; // חלון "מה חדש" פתוח — המקשים שלו
  var tag = e.target && e.target.tagName;
  if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B')) { setPanel(!S.panelHidden); e.preventDefault(); return; }
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'h' || e.key === 'H')) { setPreviewBar(!S.previewBarHidden); e.preventDefault(); return; }
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    // זום במקלדת: לפי e.code כדי שיעבוד גם במקלדת עברית, ותמיד חוסם את זום הדפדפן
    var c = e.code, k0 = e.key;
    var zin = c === 'Equal' || c === 'NumpadAdd' || k0 === '+' || k0 === '=';
    var zout = c === 'Minus' || c === 'NumpadSubtract' || k0 === '-' || k0 === '_';
    var zrst = c === 'Digit0' || c === 'Numpad0' || k0 === '0';
    if (zin || zout || zrst) {
      e.preventDefault();
      if (!S.built) return;
      if (zrst) { S.zoomMode = S.view === 'scroll' ? 'fit' : 'page'; applyZoom(); }
      else zoomBy(zin ? 1.15 : 1 / 1.15);
      return;
    }
  }
  if (!S.built || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.altKey || e.metaKey || e.ctrlKey) return;
  var k = e.key;
  if (S.view === 'scroll') return; // בגלילה — המקלדת הרגילה גוללת
  if (k === 'ArrowLeft' || k === 'PageDown' || (k === ' ' && tag !== 'BUTTON')) { stepPage(1); e.preventDefault(); }
  else if (k === 'ArrowRight' || k === 'PageUp') { stepPage(-1); e.preventDefault(); }
  else if (k === 'Home') { goTo(0); e.preventDefault(); }
  else if (k === 'End') { goTo(unitCount() - 1); e.preventDefault(); }
}

/** גלגלת, לחיצה בקצה הדף ומחוות החלקה: מדפדפים כמו בספר. */
var wheelAcc = 0, wheelLast = 0, wheelLock = 0;
function onWheel(e) {
  if (e.ctrlKey || e.metaKey) { onPinchWheel(e); return; } // צביטה בלוח מגע מגיעה כגלגלת עם ctrl
  if (!S.built) return;
  if (S.view === 'scroll') return;
  if (S.flipping) { e.preventDefault(); return; }
  var st = $('#stage'), dy = e.deltaY;
  if (!dy) return;
  var canDown = st.scrollTop + st.clientHeight < st.scrollHeight - 2, canUp = st.scrollTop > 2;
  if ((dy > 0 && canDown) || (dy < 0 && canUp)) { wheelAcc = 0; return; } // יש עוד מה לגלול בדף עצמו
  e.preventDefault();
  var now = Date.now();
  if (now < wheelLock) return;
  if (now - wheelLast > 250) wheelAcc = 0;
  wheelLast = now;
  wheelAcc += dy;
  if (Math.abs(wheelAcc) >= 50) {
    var d = wheelAcc > 0 ? 1 : -1;
    wheelAcc = 0;
    wheelLock = now + (S.view === 'book' ? 850 : 350);
    stepPage(d);
  }
}
function bookEdge(e) {
  var r = $('#pages').getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return 0;
  var f = (e.clientX - r.left) / r.width;
  return f < 0.15 ? 1 : (f > 0.85 ? -1 : 0); // קצה שמאל = קדימה, קצה ימין = אחורה
}
function onStageClick(e) {
  if (S.view !== 'book' || !S.built || S.flipping) return;
  if (window.getSelection && String(window.getSelection())) return;
  var d = bookEdge(e);
  if (d) stepPage(d);
}
function onStageMove(e) {
  if (S.view !== 'book' || !S.built) return;
  $('#pages').style.cursor = bookEdge(e) ? 'pointer' : '';
}
var touchStart = null, pinchStart = null;
function touchDistance(a, b) { var x = a.clientX - b.clientX, y = a.clientY - b.clientY; return Math.sqrt(x * x + y * y); }
function onTouchStart(e) {
  if (e.touches.length === 2 && S.built) {
    pinchStart = { distance: touchDistance(e.touches[0], e.touches[1]), zoom: S.zoom };
    touchStart = null;
  } else {
    pinchStart = null;
    touchStart = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }
}
function onTouchMove(e) {
  if (e.touches.length !== 2 || !pinchStart || !S.built) return;
  e.preventDefault();
  var a = e.touches[0], b = e.touches[1];
  zoomAt(pinchStart.zoom * touchDistance(a, b) / Math.max(1, pinchStart.distance), (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
}
function onTouchEnd(e) {
  var t0 = touchStart, st = $('#stage');
  if (e.touches.length < 2) pinchStart = null;
  touchStart = null;
  if (!t0 || S.view === 'scroll' || !S.built || !e.changedTouches.length) return;
  if (st.scrollWidth > st.clientWidth + 2) return;
  var dx = e.changedTouches[0].clientX - t0.x, dy = e.changedTouches[0].clientY - t0.y;
  if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) stepPage(dx > 0 ? 1 : -1);
}
