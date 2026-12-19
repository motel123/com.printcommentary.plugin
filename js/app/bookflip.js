/*
 * bookflip.js — אנימציית דפדוף בתצוגת ספר
 * bookTurn בונה שכבת-על עם דף מסתובב בתלת-ממד סביב השדרה.
 */
'use strict';

/** דפדוף: הדף שמתהפך מסתובב סביב השדרה שבמרכז; מתחתיו נחשף הדף הבא. */
function bookTurn(target, dir) {
  if (S.flipping) return;
  var n = unitCount(), A = bookSpread(S.cur, n), B = bookSpread(target, n), els = unitEls(), box = $('#pages');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { S.cur = target; showView(); $('#stage').scrollTop = 0; return; }
  var fwd = dir === 'fwd';
  function clone(i) {
    if (i == null || !els[i]) return null;
    var c = els[i].cloneNode(true); c.classList.remove('pv-off'); return c;
  }
  var fx = el('div', 'bookfx');
  [['r', fwd ? A.right : B.right], ['l', fwd ? B.left : A.left]].forEach(function (x) {
    var slot = el('div', 'bf-slot ' + x[0]), c = clone(x[1]);
    if (c) slot.appendChild(c);
    fx.appendChild(slot);
  });
  var leaf = el('div', 'bf-leaf ' + (fwd ? 'fwd' : 'bwd'));
  var ff = el('div', 'bf-face'), bf = el('div', 'bf-face back');
  var fc = clone(fwd ? A.left : A.right), bc = clone(fwd ? B.right : B.left);
  if (fc) ff.appendChild(fc);
  if (bc) bf.appendChild(bc);
  leaf.appendChild(ff); leaf.appendChild(bf); fx.appendChild(leaf);

  S.flipping = true;
  box.classList.add('flipping');
  box.appendChild(fx);
  void leaf.offsetWidth; // מאלץ חישוב פריסה לפני תחילת האנימציה
  leaf.style.transform = 'rotateY(' + (fwd ? 180 : -180) + 'deg)';
  var done = false;
  function end() {
    if (done) return;
    done = true;
    if (fx.parentNode) fx.parentNode.removeChild(fx);
    box.classList.remove('flipping');
    S.flipping = false;
    S.cur = target;
    showView();
    $('#stage').scrollTop = 0;
  }
  leaf.addEventListener('transitionend', end);
  setTimeout(end, 950);
}
