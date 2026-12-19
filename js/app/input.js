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

function onKey(e) {
  if (isChangelogOpen()) return; // חלון "מה חדש" פתוח — המקשים שלו
  var tag = e.target && e.target.tagName;
  if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B')) { setPanel(!S.panelHidden); e.preventDefault(); return; }
  if (!S.built || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.altKey || e.metaKey) return;
  var k = e.key;
  if (e.ctrlKey) {
    if (k === '+' || k === '=') { zoomBy(1.15); e.preventDefault(); }
    else if (k === '-' || k === '_') { zoomBy(1 / 1.15); e.preventDefault(); }
    else if (k === '0') { S.zoomMode = S.view === 'scroll' ? 'fit' : 'page'; applyZoom(); e.preventDefault(); }
    return;
  }
  if (S.view === 'scroll') return; // בגלילה — המקלדת הרגילה גוללת
  if (k === 'ArrowLeft' || k === 'PageDown' || (k === ' ' && tag !== 'BUTTON')) { stepPage(1); e.preventDefault(); }
  else if (k === 'ArrowRight' || k === 'PageUp') { stepPage(-1); e.preventDefault(); }
  else if (k === 'Home') { goTo(0); e.preventDefault(); }
  else if (k === 'End') { goTo(unitCount() - 1); e.preventDefault(); }
}

/** גלגלת, לחיצה בקצה הדף ומחוות החלקה: מדפדפים כמו בספר. */
var wheelAcc = 0, wheelLast = 0, wheelLock = 0;
function onWheel(e) {
  if (!S.built) return;
  if (e.ctrlKey) { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1); return; }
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
var touchStart = null;
function onTouchStart(e) { touchStart = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }
function onTouchEnd(e) {
  var t0 = touchStart, st = $('#stage');
  touchStart = null;
  if (!t0 || S.view === 'scroll' || !S.built || !e.changedTouches.length) return;
  if (st.scrollWidth > st.clientWidth + 2) return;
  var dx = e.changedTouches[0].clientX - t0.x, dy = e.changedTouches[0].clientY - t0.y;
  if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) stepPage(dx > 0 ? 1 : -1);
}
