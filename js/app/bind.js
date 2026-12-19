/*
 * bind.js — חיבור אירועי הממשק
 * bind() מצמיד מאזינים לכל הכפתורים, השדות והמקשים.
 */
'use strict';

/* ───────────────── אתחול ───────────────── */
function bind() {
  $('#book-q').addEventListener('input', function () { clearTimeout(searchTimer); searchTimer = setTimeout(searchBooks, 250); });
  $('#btn-current').addEventListener('click', function () { useCurrentBook(false); });
  $('#btn-change-book').addEventListener('click', function () {
    $('#book-chosen').hidden = true; $('#book-picker').hidden = false; $('#book-q').focus();
  });
  $('#sel-from').addEventListener('change', function (e) {
    S.fromPos = parseInt(e.target.value, 10);
    if (S.toPos < S.fromPos) { S.toPos = S.fromPos; $('#sel-to').value = String(S.toPos); }
    updateRangeSummary(); markStale();
  });
  $('#sel-to').addEventListener('change', function (e) {
    S.toPos = parseInt(e.target.value, 10);
    if (S.toPos < S.fromPos) { S.fromPos = S.toPos; $('#sel-from').value = String(S.fromPos); }
    updateRangeSummary(); markStale();
  });
  $('#sel-struct').addEventListener('change', function (e) { changeStructure(e.target.value); markStale(); });
  $('#com-q').addEventListener('input', renderCommentators);
  $('#btn-sub').addEventListener('click', function () { S.subOpen = !S.subOpen; renderSubBox(); });
  $('#sel-layout').addEventListener('change', function (e) { S.layout = e.target.value; syncLayoutUi(); markStale(); });
  $('#sel-page').addEventListener('change', syncLayoutUi);
  ['#sel-page', '#in-src', '#in-com', '#sel-names', '#sel-marks', '#sel-group', '#sel-sublayout', '#sel-cols', '#chk-rules', '#chk-src-cont', '#chk-com-cont', '#chk-sub-cont'].forEach(function (sel) {
    $(sel).addEventListener('change', function () { syncColsUi(); markStale(); });
  });
  $('#btn-build').addEventListener('click', build);
  $('#btn-cancel').addEventListener('click', function () { S.cancel = true; });
  $('#btn-print').addEventListener('click', doPrint);
  $('#btn-pdf').addEventListener('click', doPdf);
  $('#z-in').addEventListener('click', function () { zoomBy(1.15); });
  $('#z-out').addEventListener('click', function () { zoomBy(1 / 1.15); });
  $('#z-fit').addEventListener('click', function () { S.zoomMode = 'fit'; applyZoom(); if (S.view === 'scroll') goTo(S.cur); });
  $('#z-page').addEventListener('click', function () { S.zoomMode = 'page'; applyZoom(); });
  if (window.ResizeObserver) new ResizeObserver(function () { if ((S.zoomMode === 'fit' || S.zoomMode === 'page') && S.built) applyZoom(); }).observe($('#stage'));
  $('#btn-panel').addEventListener('click', function () { setPanel(!S.panelHidden); });
  [].forEach.call(document.querySelectorAll('#view-modes button'), function (b) {
    b.addEventListener('click', function () { setView(b.getAttribute('data-view')); });
  });
  $('#pg-prev').addEventListener('click', function () { stepPage(-1); });
  $('#pg-next').addEventListener('click', function () { stepPage(1); });
  $('#pg-in').addEventListener('change', function (e) {
    var v = parseInt(e.target.value, 10);
    if (isFinite(v)) goTo(v - 1, true);
    updateNav();
  });
  $('#pg-in').addEventListener('keydown', function (e) { if (e.key === 'Enter') e.target.blur(); });
  $('#stage').addEventListener('scroll', onStageScroll, { passive: true });
  $('#stage').addEventListener('wheel', onWheel, { passive: false });
  $('#stage').addEventListener('click', onStageClick);
  $('#stage').addEventListener('mousemove', onStageMove);
  $('#stage').addEventListener('touchstart', onTouchStart, { passive: true });
  $('#stage').addEventListener('touchend', onTouchEnd, { passive: true });
  $('#panel-handle').addEventListener('click', function () { setPanel(!S.panelHidden); });
  document.addEventListener('keydown', onKey);
  bindChangelog();
}
