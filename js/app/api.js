/*
 * api.js — קריאות ל-API של אוצריא
 * rpc() עוטף את Otzaria.call עם הגבלת קצב (throttle) וטיפול בשגיאות.
 */
'use strict';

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

/**
 * זהות ספר לקריאות API: bookUid (המזהה היציב של אוצריא — חובה לספרים אישיים, שלא ניתן לאתר לפי שם בלבד)
 * יחד עם הכותרת (חלק מהקריאות דורשות אותה גם כשיש bookUid). extra = שדות נוספים לקריאה.
 */
function bookRef(book, extra) {
  if (typeof book === 'string') book = { bookId: book }; // מפרשים וספרי יעד מזוהים לפי כותרת
  var o = { bookId: book.bookId };
  if (book.bookUid) o.bookUid = book.bookUid;
  if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) o[k] = extra[k];
  return o;
}
