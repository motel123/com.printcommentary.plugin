/*
 * book.js — בחירת ספר
 * חיפוש ספרים, שימוש בספר הפתוח באוצריא, טעינת הספר שנבחר והערכת מספר השורות.
 */
'use strict';

/* ───────────────── בחירת ספר ───────────────── */
var searchSeq = 0, searchTimer = null;

async function searchBooks() {
  var q = $('#book-q').value.trim();
  var box = $('#book-results');
  if (q.length < 2) { box.hidden = true; return; }
  var seq = ++searchSeq;
  try {
    var data = await rpc('library.findBooks', { query: q, limit: 30 });
    if (seq !== searchSeq) return;
    var list = (data || []).filter(function (b) { return !b.type || b.type === 'text'; });
    box.textContent = '';
    if (!list.length) {
      box.appendChild(el('li', 'r-empty', 'לא נמצאו ספרי טקסט'));
    } else {
      list.forEach(function (b) {
        var li = el('li');
        li.tabIndex = 0;
        li.appendChild(el('span', 'r-title', b.title || b.bookId));
        var topics = (b.topics || []).slice(0, 2).join(' · ');
        if (topics) li.appendChild(el('span', 'r-meta', topics));
        var pick = function () { chooseBook(b); };
        li.addEventListener('click', pick);
        li.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') pick(); });
        box.appendChild(li);
      });
    }
    box.hidden = false;
  } catch (e) { showNotice('החיפוש נכשל: ' + errText(e)); }
}

async function useCurrentBook(silent) {
  try {
    var st = await rpc('reader.getCurrentState');
    var title = st && (st.currentBookId || st.currentBook);
    if (!title || (st.currentType && st.currentType !== 'text')) {
      if (!silent) showNotice('אין כרגע ספר טקסט פתוח בקורא.');
      return;
    }
    var found = await rpc('library.findBooks', { query: title, limit: 10 });
    var m = (found || []).filter(function (b) { return b.bookId === st.currentBookId || b.title === st.currentBook; })[0];
    if (m) chooseBook(m);
    else if (!silent) showNotice('לא הצלחתי לזהות את הספר הפתוח.');
  } catch (e) { if (!silent) showNotice(errText(e)); }
}

async function chooseBook(meta) {
  showNotice('');
  $('#book-results').hidden = true;
  $('#book-q').value = '';
  S.book = { bookId: meta.bookId || meta.title, title: meta.title || meta.bookId };
  S.toc = []; S.altList = []; S.structure = ''; S.selected = []; S.commentators = []; S.sub = {};
  S.lineCount = null; S.built = null;
  resetPreview();
  $('#book-picker').hidden = true;
  $('#book-chosen').hidden = false;
  $('#book-name').textContent = S.book.title;
  $('#book-meta').textContent = 'טוען כותרות ומפרשים…';
  ['#card-range', '#card-com', '#card-opts'].forEach(function (s) { $(s).classList.add('is-disabled'); });
  $('#btn-build').disabled = true;
  $('#subtitle').textContent = S.book.title;
  var myBook = S.book;

  var tocP = rpc('library.getBookToc', { bookId: myBook.bookId }).catch(function (e) { return e; });
  var altP = rpc('library.listBookAltStructures', { bookId: myBook.bookId }).catch(function () { return []; });
  var detP = rpc('library.getBookDetails', { bookId: myBook.bookId }).catch(function () { return null; });
  var comP = loadCommentators(myBook);
  var toc = await tocP, alt = await altP, det = await detP;
  await comP;
  if (S.book !== myBook) return;

  if (toc instanceof Error) { showNotice('לא ניתן לטעון את כותרות הספר: ' + errText(toc)); $('#book-meta').textContent = ''; return; }
  S.altList = alt || [];
  S.lineCount = det && Number.isInteger(det.lineCount) && det.lineCount > 0 ? det.lineCount : null;
  setToc(toc || []);
  renderStructSelect();
  if (S.lineCount == null) await guessLineCount(myBook);
  if (S.book !== myBook) return;

  $('#book-meta').textContent = S.commentators.length
    ? S.commentators.length + ' מפרשים זמינים' : 'אין מפרשים מקושרים לספר זה';
  ['#card-range', '#card-com', '#card-opts'].forEach(function (s) { $(s).classList.remove('is-disabled'); });
  updateRangeSummary();
  $('#btn-build').disabled = !S.toc.length;
  if (!S.toc.length) showNotice('לספר זה אין תוכן עניינים — לא ניתן לבחור טווח לפי כותרות.');
}

async function guessLineCount(book) {
  try {
    var s = await rpc('library.getLinkTargetsSummary', { bookId: book.bookId });
    if (s && Number.isInteger(s.maxSourceLine) && s.maxSourceLine >= 0) {
      var lastToc = S.tocFull.length ? S.tocFull[S.tocFull.length - 1].index : 0;
      S.lineCount = Math.max(s.maxSourceLine + 1, lastToc + 1);
      return;
    }
  } catch (e) { /* ממשיכים להערכה גסה */ }
  var last = S.tocFull.length ? S.tocFull[S.tocFull.length - 1].index : 0;
  S.lineCount = last + 400;
}
