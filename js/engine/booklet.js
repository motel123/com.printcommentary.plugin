/*
 * engine/booklet.js — פריסת חוברת לקיפול
 * imposeBooklet(count): סדר העמודים בכל צד של כל גיליון (כריכה מימין).
 */
'use strict';

/** פריסת חוברת לקיפול (כריכה מימין): מחזיר את סדר הדפים בכל צד של כל גיליון. עמוד > count = ריק. */
function imposeBooklet(count) {
  var n = Math.ceil(Math.max(count, 1) / 4) * 4, faces = [];
  for (var k = 0; k < n / 4; k++) {
    faces.push({ left: 2 * k + 1, right: n - 2 * k });
    faces.push({ left: n - 2 * k - 1, right: 2 * k + 2 });
  }
  return { total: n, faces: faces };
}
