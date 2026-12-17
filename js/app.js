(function () {
  'use strict';

  var PG = window.Paginator;
  var $ = function (s) { return document.querySelector(s); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var tick = function () { return new Promise(function (r) { setTimeout(r, 0); }); };

  // כל עמוד בגודל w×h (מ"מ). בחוברת, שני עמודים מונחים זה ליד זה על גיליון sheet.w × h (מקופל לשניים).
  var PAGES = {
    a6:     { label: 'A6',     w: 105,   h: 148,   mt: 8,  mb: 10, side: 8,  sheet: { label: 'A5',      w: 210,   named: 'a5' } },
    b6:     { label: 'B6',     w: 125,   h: 176,   mt: 9,  mb: 11, side: 9,  sheet: { label: 'B5',      w: 250 } },
    a5:     { label: 'A5',     w: 148,   h: 210,   mt: 10, mb: 12, side: 10, sheet: { label: 'A4',      w: 297,   named: 'a4' } },
    b5:     { label: 'B5',     w: 176,   h: 250,   mt: 12, mb: 14, side: 12, sheet: { label: 'B4',      w: 353 } },
    a4:     { label: 'A4',     w: 210,   h: 297,   mt: 14, mb: 16, side: 14, sheet: { label: 'A3',      w: 420 } },
    letter: { label: 'Letter', w: 215.9, h: 279.4, mt: 14, mb: 16, side: 14, sheet: { label: 'Tabloid', w: 431.8 } }
  };
  var NAMED = { a4: 'a4', a5: 'a5', letter: 'letter' }; // גדלים שאוצריא מכירה בשמם; השאר נשלחים כמידות
  var LEVEL_NAMES = ['ראשית', 'משנית', 'תת-משנית', 'רביעית', 'חמישית'];
  var BIG_RANGE = 2500;

  var S = {
    book: null, toc: [], tocFull: [], altList: [], structure: '',
    levels: [], level: null, fromPos: 0, toPos: 0, lineCount: null,
    commentators: [], selected: [],
    pageKey: 'a4', srcPt: 13, comPt: 10, namesMode: 'auto',
    layout: 'single', marksMode: 'auto', orderMode: 'commentator', subLayout: 'stream', colsMode: 'none', showRules: true, continuous: { src: false, com: false, sub: false }, fonts: { c0: 'def', c1: 'def', s0: 'def', s1: 'def' }, sub: {}, subOpen: false,
    theme: null, run: 0, cancel: false, building: false, built: null,
    zoomMode: 'fit', zoomManual: 1, zoom: 1
  };

  /* ───────────────── קריאות ל-API (עם הגבלת קצב) ───────────────── */
  var nextSlot = 0;
  async function throttle() {
    var now = performance.now();
    var t = Math.max(now, nextSlot);
    nextSlot = t + 12; // ~80 קריאות בשנייה, מתחת למגבלה של 100
    if (t > now) await sleep(t - now);
  }

  function RpcError(err) {
    this.name = 'RpcError';
    this.code = err && err.code;
    this.message = (err && err.message) || 'שגיאה לא ידועה';
  }
  RpcError.prototype = Object.create(Error.prototype);

  async function rpc(method, payload) {
    for (var attempt = 0; attempt < 5; attempt++) {
      await throttle();
      var res = await Otzaria.call(method, payload || {});
      if (res && res.success) return res.data;
      var err = res && res.error;
      if (err && err.code === 'error.rate_limited') { await sleep(250 * (attempt + 1)); continue; }
      throw new RpcError(err);
    }
    throw new RpcError({ code: 'error.rate_limited', message: 'יותר מדי בקשות, נסו שוב' });
  }

  /* ───────────────── ערכת נושא ───────────────── */
  function hexToRgba(hex, a) {
    var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + a + ')';
  }
  function applyTheme(theme) {
    if (!theme || !theme.colorScheme) return;
    S.theme = theme;
    var cs = theme.colorScheme, r = document.documentElement.style;
    var map = {
      'primary': cs.primary, 'on-primary': cs.onPrimary,
      'secondary': cs.secondary, 'on-secondary': cs.onSecondary,
      'secondary-container': cs.secondaryContainer, 'on-secondary-container': cs.onSecondaryContainer,
      'surface': cs.surface, 'on-surface': cs.onSurface, 'on-surface-variant': cs.onSurfaceVariant,
      'surface-container-high': cs.surfaceContainerHigh, 'surface-container-highest': cs.surfaceContainerHighest,
      'error': cs.error, 'on-error': cs.onError, 'outline': cs.outline
    };
    Object.keys(map).forEach(function (k) { if (map[k]) r.setProperty('--color-' + k, map[k]); });
    if (cs.primary) r.setProperty('--color-primary-subtle', hexToRgba(cs.primary, 0.12));
    if (cs.secondary) r.setProperty('--color-secondary-subtle', hexToRgba(cs.secondary, 0.12));
    document.body.classList.toggle('dark-mode', theme.mode === 'dark');
    var t = theme.typography;
    if (t) {
      if (t.uiFontFamily) r.setProperty('--font-ui', "'" + t.uiFontFamily + "', system-ui, sans-serif");
      if (t.fontFamily) {
        r.setProperty('--print-src-font', "'" + t.fontFamily + "', 'David', serif");
        r.setProperty('--font-main', "'" + t.fontFamily + "', 'David', serif");
      }
      if (t.commentatorsFontFamily) {
        r.setProperty('--print-com-font', "'" + t.commentatorsFontFamily + "', '" + (t.fontFamily || 'FrankRuhlCLM') + "', 'David', serif");
      }
    }
  }

  /* ───────────────── עזרים ───────────────── */
  function stripTags(s) { return String(s == null ? '' : s).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function showNotice(msg) {
    var n = $('#notice');
    if (!msg) { n.hidden = true; n.textContent = ''; return; }
    n.textContent = msg; n.hidden = false;
  }
  function errText(e) { return (e && e.message) ? e.message : String(e); }
  function levelName(rank) { return LEVEL_NAMES[rank] || ('רמה ' + (rank + 1)); }
  function shortName(title) {
    var s = String(title || '').replace(/\s+על\s+.*$/, '').trim();
    return s || title;
  }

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

  /* ───────────────── כותרות וטווח ───────────────── */
  function setToc(toc) {
    var list = (toc || [])
      .map(function (e) { return { text: stripTags(e.text), index: e.index, level: e.level == null ? 1 : e.level }; })
      .filter(function (e) { return e.text && Number.isInteger(e.index); });
    var stack = [];
    list.forEach(function (e) {
      while (stack.length && stack[stack.length - 1].level >= e.level) stack.pop();
      e.parent = stack.length ? stack[stack.length - 1].text : '';
      stack.push(e);
    });
    S.tocFull = list;
    S.toc = list;
    var ranks = Array.from(new Set(list.map(function (e) { return e.level; }))).sort(function (a, b) { return a - b; });
    S.levels = ranks;
    S.level = ranks.length ? ranks[0] : null;
    renderLevels();
    populateSelects(true);
  }

  function renderLevels() {
    var box = $('#levels');
    box.textContent = '';
    S.levels.forEach(function (lv, i) {
      var count = S.toc.filter(function (e) { return e.level === lv; }).length;
      var b = el('button', null, levelName(i));
      b.type = 'button';
      b.appendChild(el('span', 'n', String(count)));
      b.setAttribute('aria-pressed', String(lv === S.level));
      b.addEventListener('click', function () { S.level = lv; renderLevels(); populateSelects(false); });
      box.appendChild(b);
    });
  }

  function entriesAtLevel() {
    var out = [];
    S.toc.forEach(function (e, pos) { if (e.level === S.level) out.push(pos); });
    return out;
  }

  function optionLabel(e) {
    return e.parent && e.level !== S.levels[0] ? e.parent + ' › ' + e.text : e.text;
  }

  function populateSelects(reset) {
    var from = $('#sel-from'), to = $('#sel-to');
    var positions = entriesAtLevel();
    [from, to].forEach(function (sel) {
      sel.textContent = '';
      positions.forEach(function (pos) {
        var o = document.createElement('option');
        o.value = String(pos);
        o.textContent = optionLabel(S.toc[pos]);
        sel.appendChild(o);
      });
    });
    if (positions.length) {
      S.fromPos = positions[0]; S.toPos = positions[0];
      from.value = String(S.fromPos); to.value = String(S.toPos);
    }
    updateRangeSummary();
  }

  function computeRange() {
    if (!S.toc.length) return null;
    var a = S.fromPos, b = S.toPos;
    if (b < a) { var t = a; a = b; b = t; }
    var A = S.toc[a], B = S.toc[b];
    var start = A.index, endEx = S.lineCount != null ? S.lineCount : start + 1;
    for (var j = b + 1; j < S.toc.length; j++) {
      if (S.toc[j].level <= B.level) { endEx = S.toc[j].index; break; }
    }
    if (S.lineCount != null) endEx = Math.min(endEx, S.lineCount);
    if (endEx <= start) endEx = start + 1;
    return { start: start, endEx: endEx, fromTitle: A.text, toTitle: B.text };
  }

  function rangeTitle(r) {
    return r.fromTitle === r.toTitle ? r.fromTitle : r.fromTitle + ' – ' + r.toTitle;
  }

  // בונה כותרת הדפסה מלאה לפי היררכיית תוכן העניינים, ומוסיף בטווח רק את החלק המשתנה.
  function tocPath(pos) {
    var stack = [];
    for (var i = 0; i <= pos && i < S.toc.length; i++) {
      var e = S.toc[i];
      while (stack.length && stack[stack.length - 1].level >= e.level) stack.pop();
      stack.push({ level: e.level, text: e.text });
    }
    return stack.map(function (x) { return x.text; });
  }

  function printHeading(range) {
    var a = Math.min(S.fromPos, S.toPos), b = Math.max(S.fromPos, S.toPos);
    var first = tocPath(a), second = tocPath(b);
    var bookTitle = S.book ? String(S.book.title || '').trim() : '';
    // בחלק ממבני תוכן העניינים שם הספר מופיע גם ככותרת העליונה; אין להדפיסו פעמיים.
    if (bookTitle && first.length && String(first[0]).trim() === bookTitle) first.shift();
    if (bookTitle && second.length && String(second[0]).trim() === bookTitle) second.shift();
    var title = bookTitle;
    if (first.length) title += (title ? ' · ' : '') + first.join(' · ');
    if (a !== b) {
      var common = 0;
      while (common < first.length && common < second.length && first[common] === second[common]) common++;
      var changed = second.slice(common);
      if (!changed.length && range && range.toTitle && range.toTitle !== range.fromTitle) changed = [range.toTitle];
      if (changed.length) title += ' – ' + changed.join(' · ');
    }
    return title;
  }

  function updateRangeSummary() {
    var box = $('#range-sum');
    var r = computeRange();
    if (!r) { box.textContent = 'אין כותרות לבחירה'; box.classList.remove('warn'); return; }
    var n = r.endEx - r.start;
    box.textContent = rangeTitle(r) + ' · שורות ' + r.start + '–' + (r.endEx - 1) + ' (' + n.toLocaleString('he-IL') + ')';
    box.classList.toggle('warn', n > BIG_RANGE);
    if (n > BIG_RANGE) box.textContent += ' — טווח גדול, הטעינה תארך זמן';
    $('#subtitle').textContent = (S.book ? S.book.title + ' · ' : '') + rangeTitle(r);
  }

  function renderStructSelect() {
    var wrap = $('#struct-wrap'), sel = $('#sel-struct');
    if (!S.altList.length) { wrap.hidden = true; return; }
    sel.textContent = '';
    var o0 = document.createElement('option'); o0.value = ''; o0.textContent = 'חלוקה רגילה'; sel.appendChild(o0);
    S.altList.forEach(function (a) {
      var o = document.createElement('option'); o.value = a.key; o.textContent = a.heTitle || a.title || a.key; sel.appendChild(o);
    });
    sel.value = S.structure;
    wrap.hidden = false;
  }

  async function changeStructure(key) {
    S.structure = key;
    try {
      var toc = key
        ? await rpc('library.getBookAltToc', { bookId: S.book.bookId, structureKey: key })
        : await rpc('library.getBookToc', { bookId: S.book.bookId });
      setToc(toc || []);
    } catch (e) { showNotice('טעינת החלוקה נכשלה: ' + errText(e)); }
  }

  /* ───────────────── מפרשים ───────────────── */
  async function loadCommentatorList(bookId) {
    var flat = null, grouped = null;
    try { flat = await rpc('library.getCommentators', { bookId: bookId }); } catch (e) { /* ללא מפרשים */ }
    try { grouped = await rpc('library.getCommentators', { bookId: bookId, grouped: true }); } catch (e) { /* ללא קיבוץ */ }
    var counts = {}, groups = [], all = [];
    ((flat && flat.commentators) || []).forEach(function (c) { counts[c.title] = c.linkCount; });
    if (grouped && grouped.groups && grouped.groups.length) {
      grouped.groups.forEach(function (g) {
        groups.push({
          title: g.title,
          items: (g.commentators || []).map(function (n) { return typeof n === 'string' ? n : (n.title || ''); }).filter(Boolean)
        });
      });
    } else if (flat && flat.commentators && flat.commentators.length) {
      groups.push({ title: 'מפרשים', items: flat.commentators.map(function (c) { return c.title; }) });
    }
    groups.forEach(function (g) { g.items.forEach(function (n) { all.push(n); }); });
    return { groups: groups, counts: counts, all: all };
  }

  async function loadCommentators(book) {
    var r = await loadCommentatorList(book.bookId);
    if (S.book !== book) return;
    S.groups = r.groups; S.counts = r.counts; S.commentators = r.all;
    renderCommentators(); renderOrderList(); renderSubBox(); updateComHint();
  }

  function markStale() {
    if (!S.built) return;
    $('#btn-print').disabled = true; $('#btn-pdf').disabled = true;
    $('#stale').hidden = false;
  }

  function onSelectionChanged() {
    renderOrderList();
    if (S.subOpen) renderSubBox();
    updateComHint();
    markStale();
  }

  function renderCommentators() {
    var box = $('#com-list');
    var q = $('#com-q').value.trim();
    var keep = box.scrollTop;
    box.textContent = '';
    if (!S.commentators.length) {
      box.appendChild(el('div', 'com-empty', 'אין מפרשים מקושרים לספר הזה. אפשר להדפיס את המקור בלבד.'));
      return;
    }
    var any = false;
    (S.groups || []).forEach(function (g) {
      var items = g.items.filter(function (n) { return !q || n.indexOf(q) >= 0; });
      if (!items.length) return;
      any = true;
      box.appendChild(el('div', 'com-group', g.title));
      items.forEach(function (name) {
        var row = el('label', 'com-row' + (S.selected.indexOf(name) >= 0 ? ' sel' : ''));
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = S.selected.indexOf(name) >= 0;
        cb.addEventListener('change', function () {
          var i = S.selected.indexOf(name);
          if (cb.checked && i < 0) S.selected.push(name);
          if (!cb.checked && i >= 0) S.selected.splice(i, 1);
          row.classList.toggle('sel', cb.checked);
          onSelectionChanged();
        });
        row.appendChild(cb);
        row.appendChild(el('span', 'nm', name));
        if (S.counts && S.counts[name] != null) row.appendChild(el('span', 'cnt', String(S.counts[name])));
        box.appendChild(row);
      });
    });
    if (!any) box.appendChild(el('div', 'com-empty', 'לא נמצא מפרש בשם הזה'));
    box.scrollTop = keep;
  }

  /** רשימת המפרשים שנבחרו, עם חצים לשינוי סדר ההצגה. */
  function renderOrderList() {
    var box = $('#sel-order');
    box.textContent = '';
    if (!S.selected.length) { box.hidden = true; return; }
    box.hidden = false;
    box.appendChild(el('div', 'order-title', 'סדר ההצגה'));
    function mini(label, aria, disabled, fn) {
      var b = el('button', 'mini-btn', label);
      b.type = 'button'; b.setAttribute('aria-label', aria); b.disabled = disabled;
      b.addEventListener('click', fn);
      return b;
    }
    S.selected.forEach(function (name, i) {
      var row = el('div', 'order-row');
      row.appendChild(el('span', 'order-n', String(i + 1)));
      row.appendChild(el('span', 'order-name', shortName(name)));
      row.appendChild(mini('▲', 'העברה למעלה', i === 0, function () { moveSelected(i, -1); }));
      row.appendChild(mini('▼', 'העברה למטה', i === S.selected.length - 1, function () { moveSelected(i, 1); }));
      row.appendChild(mini('✕', 'הסרה', false, function () { S.selected.splice(i, 1); renderCommentators(); onSelectionChanged(); }));
      box.appendChild(row);
    });
  }
  function moveSelected(i, d) {
    var j = i + d;
    if (j < 0 || j >= S.selected.length) return;
    var t = S.selected[i]; S.selected[i] = S.selected[j]; S.selected[j] = t;
    onSelectionChanged();
  }

  /* ───── מפרש על המפרש ───── */
  function selectedSubs() {
    var out = {};
    S.selected.forEach(function (p) {
      var st = S.sub[p];
      if (st && st.selected.length) out[p] = st.selected.slice();
    });
    return out;
  }
  function subCount() {
    var subs = selectedSubs(), n = 0;
    Object.keys(subs).forEach(function (p) { n += subs[p].length; });
    return n;
  }

  async function loadSub(parent) {
    var st = S.sub[parent];
    if (!st || st.loading || st.loaded) return;
    st.loading = true;
    var r = await loadCommentatorList(parent);
    st.groups = r.groups; st.counts = r.counts; st.loaded = true; st.loading = false;
    if (S.subOpen) renderSubBox();
  }

  function renderSubBox() {
    var box = $('#sub-box');
    $('#btn-sub').textContent = S.subOpen ? '− הסתרת מפרשים על המפרש' : '+ הוספת מפרש על המפרש' + (subCount() ? ' (' + subCount() + ')' : '');
    $('#sub-opts').hidden = !(S.subOpen || subCount());
    if (!S.subOpen) { box.hidden = true; return; }
    box.hidden = false;
    var keep = box.scrollTop;
    box.textContent = '';
    if (!S.selected.length) { box.appendChild(el('div', 'com-empty', 'בחרו קודם מפרש ראשי למעלה.')); return; }
    S.selected.forEach(function (parent) {
      var st = S.sub[parent];
      if (!st) st = S.sub[parent] = { loaded: false, loading: false, groups: [], counts: {}, selected: [] };
      box.appendChild(el('div', 'com-group', 'מפרשים על ' + shortName(parent)));
      if (!st.loaded) {
        box.appendChild(el('div', 'com-empty', 'טוען…'));
        loadSub(parent);
        return;
      }
      var total = 0;
      st.groups.forEach(function (g) {
        g.items.forEach(function (name) {
          total++;
          var row = el('label', 'com-row' + (st.selected.indexOf(name) >= 0 ? ' sel' : ''));
          var cb = document.createElement('input');
          cb.type = 'checkbox'; cb.checked = st.selected.indexOf(name) >= 0;
          cb.addEventListener('change', function () {
            var i = st.selected.indexOf(name);
            if (cb.checked && i < 0) st.selected.push(name);
            if (!cb.checked && i >= 0) st.selected.splice(i, 1);
            row.classList.toggle('sel', cb.checked);
            $('#btn-sub').textContent = '− הסתרת מפרשים על המפרש';
            updateComHint(); markStale();
          });
          row.appendChild(cb);
          row.appendChild(el('span', 'nm', name));
          if (st.counts[name] != null) row.appendChild(el('span', 'cnt', String(st.counts[name])));
          box.appendChild(row);
        });
      });
      if (!total) box.appendChild(el('div', 'com-empty', 'אין מפרשים מקושרים למפרש זה.'));
    });
    box.scrollTop = keep;
  }

  function updateComHint() {
    var n = S.selected.length, m = subCount();
    $('#com-hint').textContent = n
      ? 'נבחרו ' + n + (n === 1 ? ' מפרש' : ' מפרשים') + (m ? ' ועוד ' + m + ' על המפרש' : '') + '.'
      : 'לא נבחר מפרש — יודפס המקור בלבד.';
    if (!S.subOpen) $('#btn-sub').textContent = '+ הוספת מפרש על המפרש' + (m ? ' (' + m + ')' : '');
    $('#sub-opts').hidden = !(S.subOpen || m);
    syncColsUi();
  }

  /** שמות (קצרים) של המפרשים על המפרש שנבחרו, בלי כפילויות. */
  function subShortNames() {
    var subs = selectedSubs(), out = [];
    Object.keys(subs).forEach(function (p) {
      subs[p].forEach(function (n) { var sn = shortName(n); if (out.indexOf(sn) < 0) out.push(sn); });
    });
    return out;
  }
  function colsAvail() {
    return {
      com: S.selected.length >= 1,
      sub: $('#sel-sublayout').value === 'stream' && subShortNames().length >= 1
    };
  }
  function syncColsUi() {
    var a = colsAvail();
    $('#cols-wrap').hidden = !(a.com || a.sub);
    var where = [];
    if (a.com) where.push('על המפרשים שנבחרו, גם כשנבחר מפרש אחד');
    if (a.sub) where.push('על המפרשים שעל המפרש, גם כשנבחר אחד');
    $('#cols-hint').textContent = where.length ? 'חל ' + where.join(' ו') + '. בדפים קטנים הטורים צרים — כדאי להקטין את גודל המפרש.' : '';
    // כתב לכל מפרש
    var cn = S.selected.map(shortName), sn = subShortNames();
    $('#font-wrap').hidden = !(S.selected.length === 2 || (a.sub && sn.length === 2));
    ['c0', 'c1', 's0', 's1'].forEach(function (k) {
      var isSub = k.charAt(0) === 's', i = +k.charAt(1), on = isSub ? (a.sub && sn.length === 2) : (S.selected.length === 2);
      var nm = (isSub ? sn : cn)[i];
      $('#fr-' + k).hidden = !on;
      if (on) $('#fl-' + k).textContent = (isSub ? 'כתב — מפרש על המפרש: ' : 'כתב — ') + (nm || '');
    });
  }

  var FONT_OPTS = [['def', 'כמו בהגדרות אוצריא'], ['print', 'כתב דפוס'], ['rashi', 'כתב רש"י']];
  function buildFontRows() {
    ['c0', 'c1', 's0', 's1'].forEach(function (k) {
      var row = el('div', 'font-row'); row.id = 'fr-' + k; row.hidden = true;
      var lab = el('label', 'field-label'); lab.id = 'fl-' + k; lab.setAttribute('for', 'sel-f-' + k);
      var sel = document.createElement('select'); sel.className = 'select'; sel.id = 'sel-f-' + k;
      FONT_OPTS.forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op); });
      sel.value = S.fonts[k];
      sel.addEventListener('change', function () { S.fonts[k] = sel.value; markStale(); });
      row.appendChild(lab); row.appendChild(sel);
      $('#font-rows').appendChild(row);
    });
  }
  function fkOf(v) { return v === 'print' ? 'f-print' : v === 'rashi' ? 'f-rashi' : ''; }
  /** מסמן לכל מפרש את מחלקת הכתב שנבחרה לו (נשמרת על הפריט; משמשת גם לסימון בטקסט המקור). */
  function assignFonts(comm) {
    var two = S.selected.length === 2, ss = subShortNames(), stream = S.subLayout === 'stream', subTwo = stream && ss.length === 2;
    comm.forEach(function (list) {
      list.forEach(function (it) {
        if (it.level === 2) return;
        it.fk = two ? fkOf(S.fonts['c' + (it.ord === 1 ? 1 : 0)]) : '';
        (it.subs || []).forEach(function (sb) {
          sb.fk = subTwo ? fkOf(S.fonts['s' + Math.max(0, ss.indexOf(sb.name))]) : (stream ? '' : it.fk);
        });
      });
    });
  }

  /* ───────────────── שליפת נתונים ───────────────── */
  function pickText(d) {
    if (d == null) return '';
    if (typeof d === 'string') return d;
    var v = d.renderedText;
    if (v == null && d.rendered) v = typeof d.rendered === 'string' ? d.rendered : (d.rendered.text || d.rendered.renderedText);
    if (v == null) v = d.sourceText;
    if (v == null) v = d.text;
    return v == null ? '' : String(v);
  }

  /** מחזיר {r: טקסט מוצג, s: טקסט שמור או null}. תמיד מבקשים את שתי השכבות: מהשמורה — העיצוב והעוגנים. */
  async function fetchSource(book, start, endEx, onProgress, cancelled) {
    var n = endEx - start;
    var out = new Array(n);
    var next = 0, done = 0, failures = 0, firstErr = null, empties = 0;
    async function worker() {
      while (true) {
        if (cancelled()) return;
        var k = next++;
        if (k >= n) return;
        try {
          var d = await rpc('reader.getSectionTextMap', { bookId: book.bookId, sectionIndex: start + k, layer: 'both' });
          var t = pickText(d);
          if (!t) empties++;
          out[k] = { r: t, s: d && typeof d.sourceText === 'string' ? d.sourceText : null };
        } catch (e) {
          failures++; if (!firstErr) firstErr = e;
          out[k] = { r: '', s: null };
        }
        done++;
        if (done % 10 === 0 || done === n) onProgress(done, n);
      }
    }
    var workers = [];
    for (var w = 0; w < 6; w++) workers.push(worker());
    await Promise.all(workers);
    if (cancelled()) return null;
    if (failures === n) throw new Error('קריאת טקסט הספר נכשלה: ' + errText(firstErr));
    if (empties === n) throw new Error('לא התקבל טקסט מהספר (התשובה ריקה).');
    return out;
  }

  /** קישורים בטווח שורות (חלון עד 200); אם נקטע — מפצלים לחצאים. */
  async function collectLinks(bookId, s, e, titles, anchors) {
    var d = await rpc('library.getLinks', { bookId: bookId, startLine: s, endLine: e, targetTitles: titles, includeAnchors: !!anchors });
    if (d && d.truncated && e > s) {
      var m = (s + e) >> 1;
      var a = await collectLinks(bookId, s, m, titles, anchors);
      var b = await collectLinks(bookId, m + 1, e, titles, anchors);
      return a.concat(b);
    }
    return (d && d.links) || [];
  }

  /** שלב 1: כל הקישורים (עם עוגני מילים) בטווח, ממוינים וללא כפילויות. */
  async function fetchLinks(book, start, endEx, names, onProgress, cancelled) {
    var order = {};
    names.forEach(function (n, i) { order[n] = i; });
    var all = [];
    var total = endEx - start;
    for (var s = start; s < endEx; s += 200) {
      if (cancelled()) return null;
      var arr = await collectLinks(book.bookId, s, Math.min(s + 199, endEx - 1), names, true);
      arr.forEach(function (l) {
        if (order[l.targetTitle] == null) return;
        var an = l.anchor;
        all.push({
          l: l,
          anchorStart: an && Number.isInteger(an.start) ? an.start : null,
          anchorEnd: an && Number.isInteger(an.end) ? an.end : null,
          anchorLabel: an && an.label != null ? String(an.label) : null,
          ord: order[l.targetTitle],
          key: [l.targetTitle, l.targetLine, l.targetLineEnd == null ? '' : l.targetLineEnd, l.targetCategoryId == null ? '' : l.targetCategoryId].join('|')
        });
      });
      onProgress(Math.min(s + 200 - start, total), total);
    }
    all.sort(function (a, b) {
      return (a.l.sourceLine - b.l.sourceLine) ||
        ((a.anchorStart == null ? -1 : a.anchorStart) - (b.anchorStart == null ? -1 : b.anchorStart)) ||
        (a.ord - b.ord) ||
        (a.l.targetLine - b.l.targetLine);
    });
    var seen = {}, links = [];
    all.forEach(function (x) { if (!seen[x.key]) { seen[x.key] = 1; links.push(x); } });
    return links;
  }

  /** תוכן (HTML מנוקה) לרשימת קישורים, באותו סדר; null למי שאין לו תוכן. */
  async function contentFor(list, onProgress, cancelled) {
    var out = new Array(list.length);
    for (var i = 0; i < list.length; i += 25) {
      if (cancelled()) return null;
      var batch = list.slice(i, i + 25);
      var d = await rpc('library.getLinkContent', {
        links: batch.map(function (x) {
          var o = { targetTitle: x.l.targetTitle, targetLine: x.l.targetLine, targetIsUserBook: !!x.l.targetIsUserBook };
          if (x.l.targetLineEnd != null) o.targetLineEnd = x.l.targetLineEnd;
          if (x.l.targetCategoryId != null) o.targetCategoryId = x.l.targetCategoryId;
          return o;
        })
      });
      var items = (d && d.items) || [];
      batch.forEach(function (x, k) {
        var it = items[k];
        if (!it || it.error || !it.content) { out[i + k] = null; return; }
        var html = PG.sanitize(it.content);
        out[i + k] = PG.plainText(html) ? html : null;
      });
      onProgress(Math.min(i + 25, list.length), list.length);
    }
    return out;
  }

  /** שלב 3: תוכן המפרשים. מחזיר {map: שורת מקור -> פריטים, byKey}. */
  async function fetchLinkContent(links, onProgress, cancelled) {
    var res = await contentFor(links, onProgress, cancelled);
    if (!res) return null;
    var map = new Map(), byKey = new Map();
    links.forEach(function (x, i) {
      if (!res[i]) return;
      var it = {
        key: x.key, name: shortName(x.l.targetTitle), html: res[i], level: 1, subs: [],
        anchorStart: x.anchorStart, anchorEnd: x.anchorEnd, anchorLabel: x.anchorLabel,
        ord: x.ord, tl: x.l.targetLine
      };
      var arr = map.get(x.l.sourceLine);
      if (!arr) { arr = []; map.set(x.l.sourceLine, arr); }
      arr.push(it);
      byKey.set(x.key, it);
    });
    return { map: map, byKey: byKey };
  }

  /** שלב 4: מפרשים על המפרשים — נקשרים לפסקת המפרש הראשי שהם מבארים. */
  async function fetchSubs(links, byKey, subSel, onProgress, cancelled) {
    var parents = Object.keys(subSel), found = [], seen = {};
    for (var pi = 0; pi < parents.length; pi++) {
      var P = parents[pi], names = subSel[P];
      var pl = links.filter(function (x) { return x.l.targetTitle === P && byKey.has(x.key); });
      if (!pl.length) continue;
      var subOrd = {};
      names.forEach(function (n, i) { subOrd[n] = i; });
      var iv = pl.map(function (x) {
        return { s: x.l.targetLine, e: x.l.targetLineEnd == null ? x.l.targetLine : x.l.targetLineEnd };
      }).sort(function (a, b) { return a.s - b.s; });
      var merged = [];
      iv.forEach(function (r) {
        var last = merged[merged.length - 1];
        if (last && r.s <= last.e + 10) last.e = Math.max(last.e, r.e); else merged.push({ s: r.s, e: r.e });
      });
      for (var mi = 0; mi < merged.length; mi++) {
        for (var c = merged[mi].s; c <= merged[mi].e; c += 200) {
          if (cancelled()) return false;
          var arr = await collectLinks(P, c, Math.min(c + 199, merged[mi].e), names, true);
          arr.forEach(function (l) {
            if (subOrd[l.targetTitle] == null) return;
            var owner = null;
            for (var q = 0; q < pl.length; q++) {
              var x = pl[q], te = x.l.targetLineEnd == null ? x.l.targetLine : x.l.targetLineEnd;
              if (l.sourceLine >= x.l.targetLine && l.sourceLine <= te) { owner = x; break; }
            }
            if (!owner) return;
            var key = ['S', P, l.targetTitle, l.targetLine, l.targetLineEnd == null ? '' : l.targetLineEnd, l.targetCategoryId == null ? '' : l.targetCategoryId].join('|');
            if (seen[key]) return;
            seen[key] = 1;
            var an = l.anchor;
            found.push({ l: l, key: key, owner: owner, ord: subOrd[l.targetTitle],
              anchorStart: an && Number.isInteger(an.start) ? an.start : null,
              anchorEnd: an && Number.isInteger(an.end) ? an.end : null,
              anchorLabel: an && an.label != null ? String(an.label) : null });
          });
        }
      }
      onProgress('links', pi + 1, parents.length);
    }
    if (!found.length) return true;
    var res = await contentFor(found, function (d, tot) { onProgress('content', d, tot); }, cancelled);
    if (!res) return false;
    found.forEach(function (x, i) {
      if (!res[i]) return;
      var parent = byKey.get(x.owner.key);
      parent.subs.push({ key: x.key, name: shortName(x.l.targetTitle), html: res[i], level: 2, ord: x.ord, tl: x.l.targetLine, sl: x.l.sourceLine,
        anchorStart: x.anchorStart, anchorEnd: x.anchorEnd, anchorLabel: x.anchorLabel });
    });
    return true;
  }

  /** HTML של שורת מקור: עיצוב מהטקסט השמור (אם יש בו תגיות), תוכן מהטקסט המוצג. */
  function pickSourceHtml(t) {
    var r = t.r || '', s = t.s, tagRe = /<[a-z][^>]*>/i;
    if (tagRe.test(r) || !s || !tagRe.test(s)) return PG.sanitize(r);
    return PG.mergeFormatting(PG.sanitize(s), r) || PG.sanitize(r);
  }

  /**
   * בונה את שורות ההדפסה. שורה שיש לה מפרשים מעוגנים (למשל פסקה ארוכה אחת עם עשרות
   * מפרשים, כמו בטור) נחתכת לקטעים בנקודות העוגנים, וכל מפרש נקשר לקטע שלו.
   */
  function buildLines(range, texts, comm) {
    assignFonts(comm);
    var cmp = PG.itemCmp(S.orderMode);
    var subCmp = S.orderMode === 'position'
      ? function (a, b) { return ((a.sl || 0) - (b.sl || 0)) || ((a.ord || 0) - (b.ord || 0)) || ((a.tl || 0) - (b.tl || 0)); }
      : function (a, b) { return ((a.ord || 0) - (b.ord || 0)) || ((a.sl || 0) - (b.sl || 0)) || ((a.tl || 0) - (b.tl || 0)); };
    function expand(items) {
      var out = [];
      items.forEach(function (it) {
        if (it.subs && it.subs.length) {
          // סימון העוגנים בתוך מפרש-האב והוספת אותו ציון בתחילת מפרש-המשנה.
          // segmentize מבצע את שתי הפעולות באותו אופן שבו מסומנים עוגני מקור למפרש.
          var subItems = it.subs.slice().sort(subCmp);
          if (subItems.some(function (sb) { return sb.anchorStart != null; })) {
            var marked = PG.segmentize(it.html, null, subItems, { marks: S.marksMode, order: S.orderMode });
            it.html = marked.map(function (sg) { return sg.html; }).join('');
          }
          out.push(it);
          subItems.forEach(function (sb) {
            sb.pk = it.key; sb.nest = S.subLayout !== 'stream';
            out.push(sb);
          });
        } else out.push(it);
      });
      return out;
    }
    var tocRank = {};
    S.toc.forEach(function (e) { tocRank[e.index] = S.levels.indexOf(e.level) + 1; });
    var lines = [], out = new Map(), carry = [];
    for (var k = 0; k < texts.length; k++) {
      var idx = range.start + k;
      var items = carry.concat(comm.get(idx) || []);
      var html = pickSourceHtml(texts[k]);
      var plain = PG.plainText(html);
      if (!plain) {
        carry = items.map(function (it) { it.anchorStart = null; it.anchorEnd = null; it.anchorLabel = null; return it; });
        continue;
      }
      carry = [];
      var h = tocRank[idx] && plain.length <= 80 ? tocRank[idx] : 0;
      var anchored = !h && items.some(function (it) { return it.anchorStart != null; });
      if (!anchored) {
        lines.push({ idx: idx, html: html, h: h, ck: idx });
        if (items.length) out.set(idx, expand(items.slice().sort(cmp)));
        continue;
      }
      PG.segmentize(html, texts[k].s, items, { marks: S.marksMode, order: S.orderMode }).forEach(function (sg, si) {
        var ck = idx + '.' + si;
        lines.push({ idx: idx, html: sg.html, h: 0, seg: si, ck: ck });
        if (sg.items.length) out.set(ck, expand(sg.items));
      });
    }
    if (carry.length && lines.length) {
      var lastCk = lines[lines.length - 1].ck;
      out.set(lastCk, (out.get(lastCk) || []).concat(expand(carry)));
    }
    return { lines: lines, comm: out };
  }

  /** קובע לכל קטע מפרש אם להציג לפניו את שם המפרש. בשלושה זרמים — בנפרד לכל זרם. */
  function applyNameMode(lines, comm, mode, multi, stream, multiSub) {
    var prev = { 1: null, 2: null }, single = null;
    lines.forEach(function (ln) {
      (comm.get(ln.ck) || []).forEach(function (it) {
        var lv = stream && it.level === 2 ? 2 : 1;
        var m = stream ? (lv === 2 ? multiSub : multi) : multi;
        var p = stream ? prev[lv] : single;
        it.sn = mode === 'always' || (mode === 'auto' && m && it.name !== p);
        if (stream) prev[lv] = it.name; else single = it.name;
      });
    });
  }

  /* ───────────────── בניית התצוגה המקדימה ───────────────── */
  function setProgress(label, sub, frac) {
    $('#p-label').textContent = label;
    $('#p-sub').textContent = sub || '';
    $('#p-bar').style.width = Math.max(0, Math.min(1, frac)) * 100 + '%';
  }

  function resetPreview() {
    $('#pages').textContent = '';
    $('#preview-bar').hidden = true;
    $('#empty').hidden = false;
    $('#progress').hidden = true;
    $('#btn-print').disabled = true;
    $('#btn-pdf').disabled = true;
  }

  function effPageKey() { return S.pageKey; }

  function applyPageVars() {
    var p = PAGES[effPageKey()], r = document.documentElement.style;
    r.setProperty('--pw', p.w + 'mm');
    r.setProperty('--ph', (p.h - 0.6) + 'mm'); // מרווח ביטחון נגד גלישה לדף ריק
    r.setProperty('--mt', p.mt + 'mm');
    r.setProperty('--mb', p.mb + 'mm');
    r.setProperty('--mside', p.side + 'mm');
    r.setProperty('--fw', p.sheet.w + 'mm');
    r.setProperty('--src-size', S.srcPt + 'pt');
    r.setProperty('--com-size', S.comPt + 'pt');
  }

  async function loadFonts() {
    var t = (S.theme && S.theme.typography) || {};
    var fams = [t.fontFamily || 'FrankRuhlCLM', t.commentatorsFontFamily || 'NotoRashiHebrew'];
    var jobs = [];
    fams.forEach(function (f) {
      jobs.push(document.fonts.load('12pt "' + f + '"').catch(function () {}));
      jobs.push(document.fonts.load('bold 12pt "' + f + '"').catch(function () {}));
    });
    await Promise.all(jobs);
    try { await document.fonts.ready; } catch (e) { /* ממשיכים */ }
  }

  function syncLayoutUi() {
    var booklet = $('#sel-layout').value === 'booklet';
    var p = PAGES[$('#sel-page').value] || PAGES.a4;
    var hint = $('#booklet-hint');
    hint.hidden = !booklet;
    hint.textContent = 'עמודי ' + p.label + ' על גיליון ' + p.sheet.label + ' לרוחב: הדפסה דו-צדדית, היפוך בקצה הקצר (Flip on short edge), ואז קיפול לשניים.';
  }

  function readOptions() {
    var src = parseFloat($('#in-src').value), com = parseFloat($('#in-com').value);
    S.srcPt = isFinite(src) ? Math.min(30, Math.max(7, src)) : 13;
    S.comPt = isFinite(com) ? Math.min(24, Math.max(6, com)) : 10;
    S.pageKey = $('#sel-page').value;
    S.namesMode = $('#sel-names').value;
    S.layout = $('#sel-layout').value;
    S.marksMode = $('#sel-marks').value;
    S.orderMode = $('#sel-group').value;
    S.subLayout = $('#sel-sublayout').value;
    S.colsMode = $('#sel-cols').value;
    S.showRules = $('#chk-rules').checked;
    S.continuous = { src: $('#chk-src-cont').checked, com: $('#chk-com-cont').checked, sub: $('#chk-sub-cont').checked };
    Otzaria.call('storage.set', { key: 'settings', value: {
      pageKey: S.pageKey, srcPt: S.srcPt, comPt: S.comPt, namesMode: S.namesMode,
      layout: S.layout, marksMode: S.marksMode, orderMode: S.orderMode, subLayout: S.subLayout, colsMode: S.colsMode, showRules: S.showRules, continuous: S.continuous, fonts: S.fonts
    } }).catch(function () {});
  }

  async function build() {
    if (S.building) return;
    var range = computeRange();
    if (!S.book || !range) return;
    showNotice('');
    readOptions();

    var n = range.endEx - range.start;
    if (n > BIG_RANGE) {
      try {
        var c = await rpc('ui.showConfirm', {
          title: 'טווח גדול',
          content: 'נבחרו ' + n.toLocaleString('he-IL') + ' שורות. הטעינה והעימוד עשויים להימשך זמן רב. להמשיך?'
        });
        if (!c || !c.confirmed) return;
      } catch (e) { /* אם הדיאלוג לא זמין — ממשיכים */ }
    }

    var run = ++S.run;
    S.cancel = false; S.building = true; S.built = null;
    var cancelled = function () { return S.cancel || run !== S.run; };
    var names = S.selected.slice();
    var subSel = selectedSubs();
    var hasSubs = Object.keys(subSel).length > 0;
    var book = S.book;
    var pageKey = effPageKey();
    $('#btn-build').disabled = true;
    $('#btn-print').disabled = true; $('#btn-pdf').disabled = true;
    $('#stale').hidden = true;
    $('#pages').textContent = '';
    $('#preview-bar').hidden = true;
    $('#empty').hidden = true;
    $('#progress').hidden = false;
    setProgress('טוען את טקסט הספר…', '', 0);

    try {
      applyPageVars();
      await loadFonts();

      // 1. קישורי המפרשים (כולל עוגנים)
      var links = [];
      if (names.length) {
        setProgress('מאתר קישורי מפרשים…', '', 0);
        links = await fetchLinks(book, range.start, range.endEx, names, function (d, tot) {
          setProgress('מאתר קישורי מפרשים…', d + ' מתוך ' + tot + ' שורות', 0.1 * d / tot);
        }, cancelled);
        if (!links) throw new Error('__cancel__');
      }

      // 2. טקסט המקור (שתי שכבות: מוצג + שמור)
      var texts = await fetchSource(book, range.start, range.endEx, function (d, tot) {
        setProgress('טוען את טקסט הספר…', d + ' מתוך ' + tot + ' שורות', 0.1 + 0.4 * d / tot);
      }, cancelled);
      if (!texts) throw new Error('__cancel__');

      // 3. טקסט המפרשים
      var comm = new Map();
      if (links.length) {
        var got = await fetchLinkContent(links, function (d, tot) {
          setProgress('טוען טקסט מפרשים…', d + ' מתוך ' + tot, 0.5 + 0.15 * d / tot);
        }, cancelled);
        if (!got) throw new Error('__cancel__');
        comm = got.map;

        // 4. מפרשים על המפרשים
        if (hasSubs) {
          var okSubs = await fetchSubs(links, got.byKey, subSel, function (phase, d, tot) {
            setProgress(phase === 'links' ? 'מאתר מפרשים על המפרשים…' : 'טוען טקסט מפרשים על המפרשים…',
              d + ' מתוך ' + tot, 0.65 + (phase === 'links' ? 0.07 : 0.07) * (tot ? d / tot : 1) + (phase === 'content' ? 0.07 : 0));
          }, cancelled);
          if (!okSubs) throw new Error('__cancel__');
        }
      }

      var built = buildLines(range, texts, comm);
      var lines = built.lines;
      comm = built.comm;

      // כותרות־אב (ראשית/משנית) שנשמרות בספר מיד לפני הכותרת שנבחרה אינן חלק מהטווח
      var startEntry = S.toc[Math.min(S.fromPos, S.toPos)];
      var startRank = startEntry ? S.levels.indexOf(startEntry.level) + 1 : 0;
      while (lines.length > 1 && lines[0].h && lines[0].h < startRank) {
        var dropped = lines.shift();
        var dc = comm.get(dropped.ck);
        if (dc && dc.length) { comm.set(lines[0].ck, dc.concat(comm.get(lines[0].ck) || [])); comm.delete(dropped.ck); }
      }
      if (!lines.length) throw new Error('בטווח שנבחר אין טקסט להדפסה.');
      var streams = S.subLayout === 'stream' && hasSubs;
      var subNames = {};
      Object.keys(subSel).forEach(function (pp) { subSel[pp].forEach(function (n) { subNames[n] = 1; }); });
      applyNameMode(lines, comm, S.namesMode, streams ? names.length > 1 : (names.length > 1 || hasSubs), streams, Object.keys(subNames).length > 1);

      // תצוגה רציפה: מסירים מעברי שורה פנימיים ומציגים את הפריטים ברצף.
      function removeBreaks(html) { return String(html || '').replace(/<br\s*\/?\s*>/gi, ' '); }
      if (S.continuous.src) lines.forEach(function (ln) { ln.html = removeBreaks(ln.html); });
      if (S.continuous.com || S.continuous.sub) comm.forEach(function (list) {
        list.forEach(function (it) {
          if ((it.level === 2 && S.continuous.sub) || (it.level !== 2 && S.continuous.com)) {
            it.html = removeBreaks(it.html);
            it.continuous = true;
          }
        });
      });

      // שני מפרשים בטורים: טור לכל מפרש; שם המפרש בראש הטור (או לפני כל קטע, לפי ההגדרה)
      var subShort = subShortNames();
      var zcMode = S.colsMode !== 'none' && names.length >= 1 ? 'auto' : 'none';
      var zsMode = S.colsMode !== 'none' && streams && subShort.length >= 1 ? 'auto' : 'none';
      comm.forEach(function (list) {
        var pc = 0;
        list.forEach(function (it) {
          var inSub = streams && it.level === 2;
          if (inSub) it.col = zsMode !== 'none' ? Math.max(0, subShort.indexOf(it.name)) : 0;
          else if (it.level === 2) it.col = pc;
          else { it.col = zcMode !== 'none' && it.ord === 1 ? 1 : 0; pc = it.col; }
          if (inSub ? zsMode !== 'none' : zcMode !== 'none') it.sn = S.namesMode === 'always';
        });
      });

      // עימוד
      setProgress('מסדר דפים…', '', 0.82);
      var measure = $('#measure');
      measure.textContent = '';
      var mp = document.createElement('div'); mp.className = 'page' + (S.showRules ? '' : ' no-rules');
      var sheet = document.createElement('div'); sheet.className = 'sheet';
      var srcEl = document.createElement('div'); srcEl.className = 'src' + (S.continuous.src ? ' continuous' : '');
      var comEl = document.createElement('div'); comEl.className = 'com' + (S.continuous.com ? ' continuous' : '');
      var com2El = document.createElement('div'); com2El.className = 'com2' + (S.continuous.sub ? ' continuous' : '');
      sheet.appendChild(srcEl); sheet.appendChild(comEl); sheet.appendChild(com2El); mp.appendChild(sheet); measure.appendChild(mp);

      var pages = await PG.paginate({
        doc: document, sheet: sheet, srcEl: srcEl, comEl: comEl, sub2El: streams ? com2El : null, lines: lines, comm: comm,
        zc: { mode: zcMode, heads: S.namesMode === 'auto' }, zs: { mode: zsMode, heads: S.namesMode === 'auto' },
        pageTitle: printHeading(range), continuous: S.continuous,
        isCancelled: cancelled, tick: tick,
        onProgress: function (done, tot, np) {
          setProgress('מסדר דפים…', 'דף ' + np + ' · שורה ' + done + ' מתוך ' + tot, 0.82 + 0.18 * done / tot);
        }
      });
      measure.textContent = '';
      if (!pages) throw new Error('__cancel__');

      var box = $('#pages');
      var frag = document.createDocumentFragment();
      pages.forEach(function (pg, i) { frag.appendChild(PG.renderPage(document, pg, i + 1, S.showRules)); });
      box.appendChild(frag);

      var booklet = S.layout === 'booklet';
      S.built = { title: book.title + ' — ' + rangeTitle(range), pages: pages.length, booklet: booklet, pageKey: pageKey };
      $('#progress').hidden = true;
      $('#preview-bar').hidden = false;
      var label = pages.length + (pages.length === 1 ? ' דף' : ' דפים') + ' · ' + PAGES[pageKey].label;
      if (booklet) label += ' · חוברת: ' + (PG.imposeBooklet(pages.length).total / 4) + ' גיליונות ' + PAGES[pageKey].sheet.label;
      $('#page-count').textContent = label;
      $('#btn-print').disabled = false; $('#btn-pdf').disabled = false;
      S.zoomMode = 'fit';
      applyZoom();
      $('#stage').scrollTop = 0;
    } catch (e) {
      $('#progress').hidden = true;
      $('#measure').textContent = '';
      $('#empty').hidden = false;
      if (!(e && e.message === '__cancel__')) showNotice(errText(e));
    } finally {
      S.building = false;
      $('#btn-build').disabled = !S.toc.length;
    }
  }

  /* ───────────────── תצוגה, זום, הדפסה ───────────────── */
  function applyZoom() {
    var p = PAGES[S.built ? S.built.pageKey : effPageKey()];
    var pagePx = p.w * 96 / 25.4;
    var avail = $('#stage').clientWidth - 48;
    var fit = Math.max(0.2, Math.min(1.25, avail / pagePx));
    S.zoom = S.zoomMode === 'fit' ? fit : S.zoomManual;
    $('#pages').style.zoom = String(S.zoom);
    $('#z-val').textContent = Math.round(S.zoom * 100) + '%';
  }
  function zoomBy(f) {
    S.zoomMode = 'manual';
    S.zoomManual = Math.max(0.2, Math.min(2.5, S.zoom * f));
    applyZoom();
  }

  /** גיליונות חוברת: כל גיליון A4 לרוחב נושא שני דפי A5, בסדר שמאפשר קיפול וכריכה מימין. */
  function buildSheets() {
    var pages = [].slice.call($('#pages').children);
    var plan = PG.imposeBooklet(pages.length);
    var host = $('#sheets');
    host.textContent = '';
    plan.faces.forEach(function (f) {
      var face = el('div', 'face');
      [f.left, f.right].forEach(function (num) {
        face.appendChild(num <= pages.length ? pages[num - 1].cloneNode(true) : el('div', 'page blank'));
      });
      host.appendChild(face);
    });
    document.body.classList.add('imposed');
  }
  function clearSheets() {
    $('#sheets').textContent = '';
    document.body.classList.remove('imposed');
  }

  /** פרמטר גודל נייר ל-ui.print / ui.exportPdf: שם מוכר, או מידות (לאורך, כמו דף עומד). */
  function paperParam(w, h, named) {
    return named ? named : { widthMm: Math.min(w, h), heightMm: Math.max(w, h) };
  }

  async function output(kind) {
    if (!S.built) return;
    var b = S.built;
    if (b.booklet) buildSheets(); // סינכרוני, בתוך אירוע הלחיצה — נדרש כדי שההדפסה תותר
    var pg = PAGES[b.pageKey];
    var common = b.booklet
      ? { pageSize: paperParam(pg.sheet.w, pg.h, pg.sheet.named), orientation: 'landscape', marginMm: 0, printBackgrounds: false }
      : { pageSize: paperParam(pg.w, pg.h, NAMED[b.pageKey]), orientation: 'portrait', marginMm: 0, printBackgrounds: false };
    try {
      var res = kind === 'print'
        ? await Otzaria.call('ui.print', Object.assign({ jobName: b.title }, common))
        : await Otzaria.call('ui.exportPdf', Object.assign({ fileName: b.title, title: 'ייצוא ל-PDF' }, common));
      if (!res.success) showNotice((kind === 'print' ? 'ההדפסה נכשלה: ' : 'הייצוא נכשל: ') + ((res.error && res.error.message) || ''));
    } finally {
      if (b.booklet) clearSheets();
    }
  }
  function doPrint() { return output('print'); }
  function doPdf() { return output('pdf'); }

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
    $('#z-fit').addEventListener('click', function () { S.zoomMode = 'fit'; applyZoom(); });
    if (window.ResizeObserver) new ResizeObserver(function () { if (S.zoomMode === 'fit' && S.built) applyZoom(); }).observe($('#stage'));
  }

  async function loadSettings() {
    try {
      var res = await Otzaria.call('storage.get', { key: 'settings' });
      var s = res && res.success ? res.data : null;
      if (s) {
        if (PAGES[s.pageKey]) S.pageKey = s.pageKey;
        if (isFinite(s.srcPt)) S.srcPt = s.srcPt;
        if (isFinite(s.comPt)) S.comPt = s.comPt;
        if (['none', 'auto', 'always'].indexOf(s.namesMode) >= 0) S.namesMode = s.namesMode;
        if (['single', 'booklet'].indexOf(s.layout) >= 0) S.layout = s.layout;
        if (['auto', 'underline', 'none'].indexOf(s.marksMode) >= 0) S.marksMode = s.marksMode;
        if (['commentator', 'position'].indexOf(s.orderMode) >= 0) S.orderMode = s.orderMode;
        if (['stream', 'inline'].indexOf(s.subLayout) >= 0) S.subLayout = s.subLayout;
        if (s.colsMode === 'none' || s.colsMode === 'fill') S.colsMode = s.colsMode;
        else if (s.colsMode === 'cols') S.colsMode = 'fill';
        if (typeof s.showRules === 'boolean') S.showRules = s.showRules;
        if (s.continuous) {
          S.continuous.src = !!s.continuous.src;
          S.continuous.com = !!s.continuous.com;
          S.continuous.sub = !!s.continuous.sub;
        }
        if (s.fonts) ['c0', 'c1', 's0', 's1'].forEach(function (k) { if (['def', 'print', 'rashi'].indexOf(s.fonts[k]) >= 0) S.fonts[k] = s.fonts[k]; });
      }
    } catch (e) { /* ברירות מחדל */ }
    $('#sel-page').value = S.pageKey;
    $('#in-src').value = S.srcPt;
    $('#in-com').value = S.comPt;
    $('#sel-names').value = S.namesMode;
    $('#sel-layout').value = S.layout;
    $('#sel-marks').value = S.marksMode;
    $('#sel-group').value = S.orderMode;
    $('#sel-sublayout').value = S.subLayout;
    $('#sel-cols').value = S.colsMode;
    $('#chk-rules').checked = S.showRules;
    $('#chk-src-cont').checked = S.continuous.src;
    $('#chk-com-cont').checked = S.continuous.com;
    $('#chk-sub-cont').checked = S.continuous.sub;
    ['c0', 'c1', 's0', 's1'].forEach(function (k) { $('#sel-f-' + k).value = S.fonts[k]; });
    syncLayoutUi();
    syncColsUi();
  }

  buildFontRows();
  bind();
  if (typeof Otzaria === 'undefined') {
    showNotice('התוסף פועל רק בתוך אוצריא.');
    return;
  }
  Otzaria.on('plugin.boot', function (p) {
    applyTheme(p && p.theme);
    applyPageVars();
    loadSettings().then(function () { return useCurrentBook(true); });
  });
  Otzaria.on('theme.changed', applyTheme);
})();
