/*
 * report.js — דיווח למפתח מתוך חלון "מה חדש"
 * משתמש ב-feedback.report של אוצריא: מוצג דיאלוג אישור עם תצוגה מקדימה, והדיווח מגיע למפתח דרך אתר אוצריא.
 * אין צורך בהרשאה במניפסט. feedback.report ממתין למשתמש — לכן אין עוטפים אותו ב-timeout.
 */
'use strict';

var RP_MAX = 5000; // תקרת האורך של feedback.report
var RP_TYPES = { bug: 'תקלה', suggest: 'הצעה לשיפור', other: 'אחר' };
var rpBusy = false, rpHasMail = null;

function isReportOpen() { return !$('#cl-report').hidden; }

/** מידע טכני שנשלח רק בהסכמת המשתמש. בלי תוכן ספרים. */
function buildReportInfo(withBook) {
  var L = [];
  L.push('גרסת התוסף: ' + currentVersion());
  L.push('גודל דף: ' + S.pageKey + ' · פלט: ' + S.layout + ' · תצוגה: ' + S.view);
  L.push('גודל מקור/מפרש: ' + S.srcPt + '/' + S.comPt + ' pt');
  L.push('תצוגת מפרשים: ' + S.colsMode + ' · שם מפרש: ' + S.namesMode + ' · סימון: ' + S.marksMode + ' · מפרש על מפרש: ' + S.subLayout);
  var subs = 0; try { subs = Object.keys(selectedSubs()).length; } catch (e) {}
  L.push('מפרשים שנבחרו: ' + (S.selected ? S.selected.length : 0) + ' · מפרשים על מפרשים: ' + subs);
  if (S.built) L.push('תצוגה מקדימה: ' + S.built.pages + ' דפים' + (S.built.booklet ? ' (חוברת)' : ''));
  else L.push('תצוגה מקדימה: טרם נוצרה');
  if (withBook) {
    var t = S.built ? S.built.title : (S.book ? S.book.title : '');
    L.push('ספר וטווח: ' + (t || 'לא נבחר'));
  }
  return L.join('\n');
}

function refreshReportInfo() {
  var tech = $('#rp-tech').checked;
  $('#rp-book').disabled = !tech;
  if (!tech) $('#rp-book').checked = false;
  $('#rp-info').textContent = tech ? buildReportInfo($('#rp-book').checked) : 'לא יישלח מידע טכני.';
}

function setReportStatus(msg, kind) {
  var b = $('#rp-status');
  b.hidden = !msg;
  b.textContent = msg || '';
  b.className = 'rp-status' + (kind ? ' rp-' + kind : '');
}

function showReportView(on) {
  $('#cl-report').hidden = !on;
  $('#cl-list').hidden = on;
  $('#cl-foot').hidden = on;
  $('#cl-tools').hidden = on;
  $('#cl-title').textContent = on ? 'דיווח למפתח' : 'מה חדש';
  document.querySelector('.cl-sub').textContent = on ? 'תקלה או הצעה לשיפור' : 'רשימת השינויים בכל גרסה';
  if (on) {
    setReportStatus('');
    refreshReportInfo();
    $('#rp-text').focus();
    if (rpHasMail === null) {
      rpHasMail = false;
      rpc('feedback.hasReporterEmail').then(function (v) {
        rpHasMail = v === true;
        $('#rp-mail-wrap').hidden = rpHasMail; // כתובת שמורה בהגדרות אוצריא גוברת — אין טעם לבקש
      }).catch(function () { $('#rp-mail-wrap').hidden = false; });
    }
  } else if (clLastFocus && !$('#cl-overlay').hidden) {
    $('#rp-open').focus();
  }
}

async function sendReport() {
  if (rpBusy) return;
  var text = $('#rp-text').value.trim();
  if (!text) { setReportStatus('יש לכתוב תיאור לפני השליחה.', 'err'); $('#rp-text').focus(); return; }
  var type = $('#rp-type').value;
  var details = (type === 'suggest' ? 'הצעה לשיפור:\n' : '') + text;
  if ($('#rp-tech').checked) details += '\n\n— מידע טכני —\n' + buildReportInfo($('#rp-book').checked);
  if (details.length > RP_MAX) details = details.slice(0, RP_MAX - 1) + '…';
  var payload = { details: details, reportType: type === 'bug' ? 'bug' : 'other' };
  var mail = $('#rp-mail').value.trim();
  if (mail && !rpHasMail) payload.reporterEmail = mail;

  rpBusy = true;
  $('#rp-send').disabled = true; $('#rp-cancel').disabled = true; $('#rp-back').disabled = true;
  setReportStatus('ממתין לאישור בחלון של אוצריא…', 'info');
  try {
    var res = await rpc('feedback.report', payload); // ממתין למשתמש; בלי timeout
    if (res === 'cancelled') {
      setReportStatus('השליחה בוטלה. הטקסט נשמר, אפשר לערוך ולשלוח שוב.', 'info');
    } else {
      setReportStatus(res === 'queued'
        ? 'אין כרגע חיבור — הדיווח נשמר ויישלח אוטומטית כשיהיה חיבור. תודה!'
        : 'הדיווח נשלח למפתח. תודה!', 'ok');
      $('#rp-text').value = '';
    }
  } catch (e) {
    setReportStatus('השליחה נכשלה: ' + errText(e), 'err');
  } finally {
    rpBusy = false;
    $('#rp-send').disabled = false; $('#rp-cancel').disabled = false; $('#rp-back').disabled = false;
  }
}

function bindReport() {
  $('#rp-open').addEventListener('click', function () { showReportView(true); });
  $('#rp-back').addEventListener('click', function () { showReportView(false); });
  $('#rp-cancel').addEventListener('click', function () { showReportView(false); });
  $('#rp-send').addEventListener('click', sendReport);
  $('#rp-tech').addEventListener('change', refreshReportInfo);
  $('#rp-book').addEventListener('change', refreshReportInfo);
}
