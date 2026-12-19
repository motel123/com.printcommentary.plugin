/*
 * zoom.js — זום
 * applyZoom מחשב התאמה לרוחב / לדף / ידני לפי מצב התצוגה; zoomBy משנה ידנית.
 */
'use strict';

/* ───────────────── זום ───────────────── */
function applyZoom() {
  var p = PAGES[S.built ? S.built.pageKey : effPageKey()];
  var book = S.view === 'book';
  var uw = (book ? p.w * 2 : p.w) * 96 / 25.4; // רוחב היחידה המוצגת: דף או ספר פתוח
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
var ZOOM_MIN = 0.2, ZOOM_MAX = 2.5;

/** זום ידני לערך מוחלט, כשהנקודה שמתחת לסמן (cx, cy) נשארת במקומה. בלי נקודה — מרכז האזור. */
function zoomAt(next, cx, cy) {
  var st = $('#stage'), sr = st.getBoundingClientRect();
  next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next));
  if (cx == null) { cx = sr.left + sr.width / 2; cy = sr.top + sr.height / 2; }
  // עוגן: האלמנט שמתחת לסמן (דף), אחרת כל אזור הדפים. עובד גם ב-RTL, שבו scrollLeft שלילי.
  var under = document.elementFromPoint(cx, cy);
  var ref = (under && under.closest && under.closest('.page, .face')) || $('#pages');
  var r0 = ref.getBoundingClientRect();
  var fx = r0.width ? (cx - r0.left) / r0.width : 0.5, fy = r0.height ? (cy - r0.top) / r0.height : 0.5;
  S.zoomMode = 'manual'; S.zoomManual = next;
  applyZoom();
  var r1 = ref.getBoundingClientRect();
  st.scrollLeft += (r1.left + fx * r1.width) - cx;
  st.scrollTop += (r1.top + fy * r1.height) - cy;
}
function zoomBy(f) { zoomAt(S.zoom * f); }

/** צביטה בלוח מגע (וגם Ctrl+גלגלת): חלק, מתועד לפריים אחד, ממוקד בסמן. */
var pinchAcc = 0, pinchX = 0, pinchY = 0, pinchRaf = 0;
function onPinchWheel(e) {
  e.preventDefault(); // חוסם את זום הדפדפן בכל אזור באפליקציה
  if (!S.built) return;
  var d = e.deltaY * (e.deltaMode === 1 ? 16 : (e.deltaMode === 2 ? 100 : 1));
  pinchAcc += Math.max(-30, Math.min(30, d));
  pinchX = e.clientX; pinchY = e.clientY;
  if (pinchRaf) return;
  pinchRaf = requestAnimationFrame(function () {
    pinchRaf = 0;
    var f = Math.exp(-pinchAcc * 0.012);
    pinchAcc = 0;
    zoomAt(S.zoom * f, pinchX, pinchY);
  });
}
