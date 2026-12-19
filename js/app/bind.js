/*
 * bind.js — חיבור אירועי הממשק
 * bind() מצמיד מאזינים לכל הכפתורים, השדות והמקשים.
 */
'use strict';

/* ───────────────── אתחול ───────────────── */
function bind() {
  document.querySelectorAll('.card-toggle, .inner-toggle').forEach(function (toggle) {
    toggle.addEventListener('click', function () {
      var body = document.getElementById(toggle.getAttribute('aria-controls'));
      var open = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      body.hidden = !open;
      var card = toggle.closest('.card');
      if (card && toggle.classList.contains('card-toggle')) card.classList.toggle('is-expanded', open);
    });
  });
  $('#book-q').addEventListener('input', function () { clearTimeout(searchTimer); searchTimer = setTimeout(searchBooks, 250); });
  $('#btn-from-reader').addEventListener('click', listReaderBooks);
  $('#btn-change-book').addEventListener('click', function () {
    $('#book-chosen').hidden = true; $('#book-picker').hidden = false; $('#book-q').focus();
  });
  ['from', 'to'].forEach(function (which) {
    var input = which === 'from' ? $('#sel-from') : $('#sel-to');
    var picker = input.parentNode;
    var arrow = picker.querySelector('.range-picker-arrow');
    input.addEventListener('focus', function () { openRangeTitles(which); });
    input.addEventListener('click', function () { if (rangeOptions(which).hidden) openRangeTitles(which); });
    input.addEventListener('input', function () { filterRangeTitles(which); });
    input.addEventListener('change', function () {
      commitRangeTitle(which);
      updateRangeSummary();
      markStale();
    });
    input.addEventListener('keydown', function (e) {
      var list = rangeOptions(which);
      var items = list.querySelectorAll('.range-option');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (list.hidden) openRangeTitles(which);
        items = list.querySelectorAll('.range-option');
        if (items.length) items[e.key === 'ArrowDown' ? 0 : items.length - 1].focus();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (!list.hidden && items.length) {
          var active = list.querySelector('.range-option:focus') || items[0];
          selectRangeTitle(which, Number(active.getAttribute('data-pos')));
          input.blur();
        } else {
          commitRangeTitle(which);
          closeRangeTitles(which);
          input.blur();
        }
      } else if (e.key === 'Escape') {
        closeRangeTitles(which);
      }
    });
    arrow.addEventListener('click', function () {
      if (rangeOptions(which).hidden) {
        openRangeTitles(which);
        input.focus();
      } else closeRangeTitles(which);
    });
  });
  document.addEventListener('click', function (e) {
    ['from', 'to'].forEach(function (which) {
      var input = rangeInput(which);
      if (!input.parentNode.contains(e.target)) closeRangeTitles(which);
    });
  });
  $('#sel-struct').addEventListener('change', function (e) { changeStructure(e.target.value); markStale(); });
  $('#com-q').addEventListener('input', renderCommentators);
  $('#btn-sub').addEventListener('click', function () { S.subOpen = !S.subOpen; renderSubBox(); });
  $('#sel-layout').addEventListener('change', function (e) { S.layout = e.target.value; syncLayoutUi(); markStale(); });
  $('#sel-page').addEventListener('change', syncLayoutUi);
  ['#sel-page', '#in-src', '#in-com', '#sel-names', '#chk-marks', '#sel-sublayout', '#sel-cols', '#chk-src-cont', '#chk-com-cont', '#chk-sub-cont'].forEach(function (sel) {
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
  $('#z-100').addEventListener('click', function () { S.zoomMode = 'manual'; S.zoomManual = 1; applyZoom(); });
  $('#btn-hide-preview-bar').addEventListener('click', function () { setPreviewBar(true); });
  $('#btn-show-preview-bar').addEventListener('click', function () { setPreviewBar(false); });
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
  $('#stage').addEventListener('touchmove', onTouchMove, { passive: false });
  $('#stage').addEventListener('touchend', onTouchEnd, { passive: true });
  $('#stage').addEventListener('touchcancel', onTouchEnd, { passive: true });
  $('#panel-handle').addEventListener('click', function () { setPanel(!S.panelHidden); });
  // צביטה/Ctrl+גלגלת בכל מקום באפליקציה (גם מעל הסרגל והפאנל) — במקום זום הדפדפן
  document.addEventListener('wheel', function (e) { if ((e.ctrlKey || e.metaKey) && !e.target.closest('#stage')) onPinchWheel(e); }, { passive: false, capture: true });
  // Safari / WebKit: אירועי gesture
  var gsZoom = 1;
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); gsZoom = S.zoom; });
  document.addEventListener('gesturechange', function (e) { e.preventDefault(); if (S.built) zoomAt(gsZoom * e.scale, e.clientX, e.clientY); });
  document.addEventListener('gestureend', function (e) { e.preventDefault(); });
  document.addEventListener('keydown', onKey);
  bindChangelog();
  bindReport();
}
