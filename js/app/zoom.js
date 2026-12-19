/*
 * zoom.js — זום
 * applyZoom מחשב התאמה לרוחב / לדף / ידני לפי מצב התצוגה; zoomBy משנה ידנית.
 */
'use strict';

/* ───────────────── זום ───────────────── */
function applyZoom() {
  var p = PAGES[S.built ? S.built.pageKey : effPageKey()];
  var sheet = isSheetView(), book = S.view === 'book';
  var uw = (sheet ? p.sheet.w : (book ? p.w * 2 : p.w)) * 96 / 25.4; // רוחב היחידה המוצגת: דף, ספר פתוח או גיליון
  var uh = p.h * 96 / 25.4;
  var stage = $('#stage');
  var availW = Math.max(100, stage.clientWidth - 48), availH = Math.max(100, stage.clientHeight - 48);
  var fit = availW / uw;
  if (S.zoomMode === 'page') fit = Math.min(fit, availH / uh);
  fit = Math.max(0.2, Math.min(2.5, fit));
  S.zoom = S.zoomMode === 'manual' ? S.zoomManual : fit;
  $('#pages').style.zoom = String(S.zoom);
  $('#sheets').style.zoom = String(S.zoom);
  $('#z-val').textContent = Math.round(S.zoom * 100) + '%';
  $('#z-fit').classList.toggle('on', S.zoomMode === 'fit');
  $('#z-page').classList.toggle('on', S.zoomMode === 'page');
}
function zoomBy(f) {
  S.zoomMode = 'manual';
  S.zoomManual = Math.max(0.2, Math.min(2.5, S.zoom * f));
  applyZoom();
}
