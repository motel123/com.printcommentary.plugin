/*
 * build.js — בניית התצוגה המקדימה
 * build() מריץ את כל התהליך: שליפה ← בניית שורות ← עימוד (js/engine) ← ציור הדפים. כולל התקדמות ואיפוס.
 */
'use strict';

/* ───────────────── בניית התצוגה המקדימה ───────────────── */
function setProgress(label, sub, frac) {
  $('#p-label').textContent = label;
  $('#p-sub').textContent = sub || '';
  $('#p-bar').style.width = Math.max(0, Math.min(1, frac)) * 100 + '%';
}

function resetPreview() {
  $('#pages').textContent = '';
  clearSheets();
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
  S.marksMode = $('#chk-marks').checked ? 'auto' : 'none';
  S.subLayout = $('#sel-sublayout').value;
  S.colsMode = $('#sel-cols').value;
  S.continuous = { src: $('#chk-src-cont').checked, com: $('#chk-com-cont').checked, sub: $('#chk-sub-cont').checked };
  Otzaria.call('storage.set', { key: 'settings', value: {
    pageKey: S.pageKey, srcPt: S.srcPt, comPt: S.comPt, namesMode: S.namesMode,
    layout: S.layout, marksMode: S.marksMode, subLayout: S.subLayout, colsMode: S.colsMode, continuousDefaultsVersion: 2, layoutDefaultsVersion: 1, continuous: S.continuous, fonts: S.fonts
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
  clearSheets();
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
    var separateCom = S.colsMode === 'stream' && names.length === 2;
    var subNames = {};
    Object.keys(subSel).forEach(function (pp) { subSel[pp].forEach(function (n) { subNames[n] = 1; }); });
    applyNameMode(lines, comm, S.namesMode, names.length > 1 || hasSubs, streams, Object.keys(subNames).length > 1, separateCom);

    // תצוגה רציפה: מסירים מעברי שורה פנימיים ומציגים את הפריטים ברצף.
    function removeBreaks(html) { return String(html || '').replace(/<br\s*\/?\s*>/gi, ' ').replace(/^(?:\s|&nbsp;|\u00a0)+/i, ''); }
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
    var zcMode = S.colsMode === 'fill' && names.length >= 1 ? 'auto' : 'none';
    var zsMode = S.colsMode === 'fill' && streams && subShort.length >= 1 ? 'auto' : 'none';
    comm.forEach(function (list) {
      var pc = 0;
      list.forEach(function (it) {
        var inSub = streams && it.level === 2;
        if (inSub) it.col = zsMode !== 'none' ? Math.max(0, subShort.indexOf(it.name)) : 0;
        else if (it.level === 2) it.col = 0;
        else if (it.level === 3) it.col = 0;
        else { it.col = zcMode !== 'none' && it.ord === 1 ? 1 : 0; pc = it.col; }
        // שם המפרש מוצג בכותרת הטור/האזור, ולכן מכבים אותו בתוך הטקסט.
        var nestedSub = it.level === 2 && !streams;
        if (!nestedSub && (inSub ? zsMode !== 'none' : (it.level === 1 && zcMode !== 'none'))) it.sn = S.namesMode === 'always';
      });
    });

    // עימוד
    setProgress('מסדר דפים…', '', 0.82);
    var measure = $('#measure');
    measure.textContent = '';
    var mp = document.createElement('div'); mp.className = 'page';
    var sheet = document.createElement('div'); sheet.className = 'sheet';
    var srcEl = document.createElement('div'); srcEl.className = 'src' + (S.continuous.src ? ' continuous' : '');
    var comEl = document.createElement('div'); comEl.className = 'com' + (S.continuous.com ? ' continuous' : '');
    var com2El = document.createElement('div'); com2El.className = 'com2' + (S.continuous.com ? ' continuous' : '');
    var com3El = document.createElement('div'); com3El.className = 'com3' + (S.continuous.sub ? ' continuous' : '');
    sheet.appendChild(srcEl); sheet.appendChild(comEl);
    if (separateCom) sheet.appendChild(com2El);
    if (streams) sheet.appendChild(com3El);
    mp.appendChild(sheet); measure.appendChild(mp);

    var pages = await PG.paginate({
      doc: document, sheet: sheet, srcEl: srcEl, comEl: comEl,
      com2El: separateCom ? com2El : null, sub3El: streams ? com3El : null,
      separateCom: separateCom, lines: lines, comm: comm,
      zc: { mode: zcMode, heads: S.namesMode === 'auto' },
      zm: { mode: 'none', heads: S.namesMode === 'auto' },
      zs: { mode: zsMode, heads: S.namesMode === 'auto' },
      pageTitle: printHeading(range), continuous: S.continuous,
      isCancelled: cancelled, tick: tick,
      onProgress: function (done, tot, np) {
        setProgress('מסדר דפים…', 'דף ' + np + ' · שורה ' + done + ' מתוך ' + tot, 0.82 + 0.18 * done / tot);
      }
    });
    measure.textContent = '';
    if (!pages) throw new Error('__cancel__');

    assignPageHeaders(pages);
    if (pages.length) pages[pages.length - 1].credit = true;
    var box = $('#pages');
    var frag = document.createDocumentFragment();
    pages.forEach(function (pg, i) { frag.appendChild(PG.renderPage(document, pg, i + 1)); });
    box.appendChild(frag);

    var booklet = S.layout === 'booklet';
    S.built = { title: book.title + ' — ' + rangeTitle(range), pages: pages.length, booklet: booklet, pageKey: pageKey, faces: booklet ? PG.imposeBooklet(pages.length).faces : null };
    // הגיליונות המקופלים נוצרים לצורך הדפסה בלבד; התצוגה נשארת בסדר קריאה.
    if (booklet) buildSheets(); else clearSheets();
    $('#progress').hidden = true;
    $('#preview-bar').hidden = false;
    var meta = PAGES[pageKey].label;
    if (booklet) meta += ' · הדפסה כחוברת (' + (PG.imposeBooklet(pages.length).total / 4) + ' גיליונות)';
    $('#page-count').textContent = pages.length + (pages.length === 1 ? ' דף' : ' דפים');
    $('#page-meta').textContent = meta;
    $('#btn-print').disabled = false; $('#btn-pdf').disabled = false;
    S.cur = 0;
    S.zoomMode = S.view === 'scroll' ? 'fit' : 'page';
    showView();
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
