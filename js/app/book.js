/*
 * book.js — בחירת ספר
 * חיפוש ספרים, טעינת הספר שנבחר והערכת מספר השורות.
 */
'use strict';

/* ───────────────── בחירת ספר ───────────────── */
var searchSeq = 0, searchTimer = null;

/* סוגי ספר שהתוסף מקבל: טקסט, וגם קבצים אישיים שאוצריא פותחת בתצוגת טקסט (Word / EPUB / מסמך). PDF וקטלוגים חיצוניים — לא. */
var BOOK_TYPES = { text: 1, docx: 1, epub: 1, document: 1 };
function isTextual(type) { return !type || !!BOOK_TYPES[type]; }

/** זהות ספר מלאה כפי שאוצריא מחזירה אותה (bookUid חיוני לספרים אישיים). */
function bookMeta(b) {
  return {
    bookId: b.bookId || b.title,
    title: b.title || b.bookId,
    bookUid: b.bookUid || null,
    id: b.id != null ? b.id : null,
    type: b.type || null,
    source: b.source || null
  };
}

/* רשימת הספרים האישיים — לחיפוש משלים, כי החיפוש הכללי של אוצריא עלול לא לכלול אותם. נשמרת דקה. */
var userBooksCache = null;
function loadUserBooks() {
  if (userBooksCache && Date.now() - userBooksCache.t < 60000) return userBooksCache.p;
  var p = (async function () {
    var out = [], cursor = null, guard = 0;
    try {
      do {
        var args = { source: 'user', limit: 500 };
        if (cursor) args.cursor = cursor;
        var d = await rpc('library.getBooksPage', args);
        ((d && d.books) || []).forEach(function (b) { if (b && isTextual(b.type)) out.push(b); });
        cursor = d && d.nextCursor ? d.nextCursor : null;
      } while (cursor && ++guard < 40);
    } catch (e) { /* גרסת אוצריא ישנה או שגיאה — ממשיכים בלי */ }
    return out;
  })();
  userBooksCache = { t: Date.now(), p: p };
  return p;
}
function titleMatches(title, q) {
  var t = normName(title);
  return String(q).split(/\s+/).filter(Boolean).every(function (w) { return t.indexOf(normName(w)) >= 0; });
}

async function searchBooks() {
  var q = $('#book-q').value.trim();
  var box = $('#book-results');
  if (q.length < 2) { box.hidden = true; return; }
  var seq = ++searchSeq;
  try {
    var data = await rpc('library.findBooks', { query: q, limit: 30 });
    var users = await loadUserBooks();
    if (seq !== searchSeq) return;
    var list = (data || []).filter(function (b) { return isTextual(b.type); });
    var seen = {};
    list.forEach(function (b) { seen[b.bookUid || ('t:' + b.title)] = true; });
    users.forEach(function (b) {
      if (!titleMatches(b.title || b.bookId || '', q)) return;
      var key = b.bookUid || ('t:' + b.title);
      if (seen[key]) return;
      seen[key] = true; list.push(b);
    });
    box.textContent = '';
    if (!list.length) {
      box.appendChild(el('li', 'r-empty', 'לא נמצאו ספרי טקסט'));
    } else {
      list.forEach(function (b) {
        var li = el('li');
        li.tabIndex = 0;
        li.appendChild(el('span', 'r-title', b.title || b.bookId));
        var meta = [b.source === 'user' ? 'ספר אישי' : '', (b.topics && !Array.isArray(b.topics) ? String(b.topics) : (b.topics || []).slice(0, 2).join(' · '))].filter(Boolean).join(' · ');
        if (meta) li.appendChild(el('span', 'r-meta', meta));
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
    if (!title || (st.currentType && !isTextual(st.currentType))) {
      if (!silent) showNotice('אין כרגע ספר טקסט פתוח בקורא.');
      return;
    }
    chooseBook(readerIdentity(st, title), { fromReader: true, index: st.currentIndex, commentators: true });
  } catch (e) { if (!silent) showNotice(errText(e)); }
}

/** זהות הספר הפעיל בקורא (כולל bookUid ומקור — כך גם ספר אישי מזוהה נכון). */
function readerIdentity(st, title) {
  return bookMeta({
    bookId: st.currentBookId || title, title: st.currentBook || title,
    bookUid: st.bookUid, id: st.currentId, type: st.currentType, source: st.currentSource
  });
}

/* בחירה מתוך הספרים (טקסט) הפתוחים כרגע בקורא */
async function listReaderBooks() {
  var box = $('#book-results');
  clearTimeout(searchTimer); searchSeq++;
  try {
    var st = await rpc('reader.getCurrentState');
    var seen = {}, list = [];
    ((st && st.openTabs) || []).forEach(function (t) {
      if (!t || t.isSelf || t.toolId || !t.bookId || (t.type && !isTextual(t.type))) return;
      var key = t.bookUid || t.bookId;
      if (seen[key]) return;
      seen[key] = true;
      list.push({ meta: bookMeta({ bookId: t.bookId, title: t.book || t.bookId, bookUid: t.bookUid, id: t.id, type: t.type, source: t.source }), ref: t.currentRef || '', index: t.index, cur: t.bookUid ? t.bookUid === (st && st.bookUid) : t.bookId === (st && st.currentBookId) });
    });
    list.sort(function (a, b) { return (b.cur ? 1 : 0) - (a.cur ? 1 : 0); });
    box.textContent = '';
    if (!list.length) {
      box.appendChild(el('li', 'r-empty', 'אין ספרי טקסט פתוחים בקורא'));
    } else {
      list.forEach(function (b) {
        var li = el('li');
        li.tabIndex = 0;
        li.appendChild(el('span', 'r-title', b.meta.title));
        var meta = [b.cur ? 'הספר הפעיל' : '', b.meta.source === 'user' ? 'ספר אישי' : '', b.ref].filter(Boolean).join(' · ');
        if (meta) li.appendChild(el('span', 'r-meta', meta));
        var pick = function () { chooseBook(b.meta, { fromReader: true, index: b.index, commentators: b.cur }); };
        li.addEventListener('click', pick);
        li.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') pick(); });
        box.appendChild(li);
      });
    }
    box.hidden = false;
  } catch (e) { showNotice('לא ניתן לקרוא את הספרים הפתוחים בקורא: ' + errText(e)); }
}

/* פתיחה מכפתור הסרגל שבקורא: טוען אוטומטית את הספר שנלחץ בו */
async function openBookFromReader(d) {
  var title = d && (d.currentBookId || d.currentBook);
  if (!title) return;
  if (d.currentType && !isTextual(d.currentType)) { showNotice('התוסף תומך בספרי טקסט בלבד.'); return; }
  // האירוע מהסרגל אינו נושא bookUid; מושכים אותו ממצב הקורא כדי לזהות נכון ספר אישי.
  var meta = bookMeta({ bookId: title, title: d.currentBook || title, id: d.currentId, type: d.currentType });
  try {
    var st = await rpc('reader.getCurrentState');
    if (st && (st.currentBookId === title || st.currentBook === d.currentBook) && st.bookUid) meta = readerIdentity(st, title);
  } catch (e) { /* ממשיכים בזיהוי לפי כותרת */ }
  if (S.book && (S.book.bookUid ? S.book.bookUid === meta.bookUid : S.book.bookId === meta.bookId) && S.toc.length) { // כבר טעון — רק מסנכרנים מיקום ומפרשים
    showNotice('');
    return applyReaderState(S.book, d.currentIndex, true);
  }
  return chooseBook(meta, { fromReader: true, index: d.currentIndex, commentators: true });
}

/* סנכרון עם הקורא: תחילת הטווח במקום שבו עמדתם, ומפרשים שכבר נבחרו (עד 2) */
async function applyReaderState(book, index, withCommentators) {
  var changed = applyReaderPosition(index);
  if (withCommentators) {
    var names = await readerCommentators();
    if (S.book !== book) return;
    if (names.length) { S.selected = names; renderCommentators(); onSelectionChanged(); changed = true; }
  }
  if (changed) markStale();
}

async function chooseBook(meta, opts) {
  showNotice('');
  $('#book-results').hidden = true;
  $('#book-q').value = '';
  S.book = bookMeta(meta);
  S.toc = []; S.altList = []; S.structure = ''; S.selected = []; S.commentators = []; S.sub = {};
  S.lineCount = null; S.built = null;
  resetPreview();
  $('#book-picker').hidden = true;
  $('#book-chosen').hidden = false;
  $('#book-name').textContent = S.book.title;
  $('#book-meta').textContent = 'טוען כותרות ומפרשים…';
  ['#card-range', '#card-com', '#card-display', '#card-opts'].forEach(function (s) { $(s).classList.add('is-disabled'); });
  $('#btn-build').disabled = true;
  $('#subtitle').textContent = S.book.title;
  var myBook = S.book;

  var tocP = rpc('library.getBookToc', bookRef(myBook)).catch(function (e) { return e; });
  var altP = rpc('library.listBookAltStructures', bookRef(myBook)).catch(function () { return []; });
  var detP = rpc('library.getBookDetails', bookRef(myBook)).catch(function () { return null; });
  var comP = loadCommentators(myBook);
  var toc = await tocP, alt = await altP, det = await detP;
  await comP;
  if (S.book !== myBook) return;

  if (toc instanceof Error) { showNotice('לא ניתן לטעון את כותרות הספר: ' + errText(toc)); $('#book-meta').textContent = ''; return; }
  S.altList = alt || [];
  S.lineCount = det && Number.isInteger(det.lineCount) && det.lineCount > 0 ? det.lineCount : null;
  setToc(toc || []);
  // ספר בלי תוכן עניינים (למשל קובץ אישי): טווח אחד שמכסה את כל הספר
  var noToc = !S.toc.length;
  if (noToc) setToc([{ text: myBook.title, index: 0, level: 1 }]);
  renderStructSelect();
  if (S.lineCount == null) await guessLineCount(myBook);
  if (S.book !== myBook) return;

  $('#book-meta').textContent = S.commentators.length
    ? S.commentators.length + ' מפרשים זמינים' : 'אין מפרשים מקושרים לספר זה';
  ['#card-range', '#card-com', '#card-display', '#card-opts'].forEach(function (s) { $(s).classList.remove('is-disabled'); });
  updateRangeSummary();
  if (opts && opts.fromReader) {
    await applyReaderState(myBook, opts.index, !!opts.commentators);
    if (S.book !== myBook) return;
  }
  $('#btn-build').disabled = !S.toc.length;
  if (noToc) showNotice('לספר זה אין תוכן עניינים — יודפס כל הספר.');
}

/** מספר השורות כשאוצריא לא מדווחת אותו: חיפוש בינארי על אינדקס השורה האחרון שאפשר לקרוא. */
async function probeLineCount(book, from) {
  async function ok(i) {
    try { await rpc('reader.getSectionTextMap', bookRef(book, { sectionIndex: i, layer: 'rendered' })); return true; }
    catch (e) { return false; }
  }
  var lo = Math.max(0, from || 0);
  if (!(await ok(lo))) { lo = 0; if (!(await ok(0))) return null; }
  var step = 256, hi = lo + step;
  while (hi < 5000000 && (await ok(hi))) { lo = hi; step *= 2; hi = lo + step; }
  while (hi - lo > 1) {
    var mid = (lo + hi) >> 1;
    if (await ok(mid)) lo = mid; else hi = mid;
  }
  return lo + 1;
}

async function guessLineCount(book) {
  var lastToc = S.tocFull.length ? S.tocFull[S.tocFull.length - 1].index : 0;
  try {
    var s = await rpc('library.getLinkTargetsSummary', bookRef(book));
    if (s && Number.isInteger(s.maxSourceLine) && s.maxSourceLine >= 0) {
      S.lineCount = Math.max(s.maxSourceLine + 1, lastToc + 1);
      return;
    }
  } catch (e) { /* ספר אישי או בלי קישורים — מחפשים את סוף הספר ישירות */ }
  var n = await probeLineCount(book, lastToc);
  S.lineCount = n != null ? Math.max(n, lastToc + 1) : lastToc + 400;
}
