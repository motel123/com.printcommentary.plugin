#!/usr/bin/env node
/*
 * tools/check.js — בדיקות מהירות לתוסף אחרי עריכה (לא נדרש להרצת התוסף עצמו).
 * הרצה:  node tools/check.js          (מתיקיית התוסף)
 *
 * בודק:
 *  1. תחביר בכל קובץ JS.
 *  2. שאין שני קבצים שמגדירים את אותו שם ברמה העליונה (כל הקבצים חולקים scope גלובלי).
 *  3. שכל קריאה לפונקציה בשם חופשי מצביעה על משהו שמוגדר (תופס שגיאות כתיב והפניות שנשברו בפיצול).
 *  4. טעינת כל הקבצים בסדר של index.html בסביבת דפדפן מדומה, והרצת אירוע plugin.boot — כדי לתפוס ReferenceError.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const files = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);
const sources = files.map(f => ({ f, src: fs.readFileSync(path.join(root, f), 'utf8') }));
let failed = false;
const fail = msg => { failed = true; console.log('✗ ' + msg); };
const ok = msg => console.log('✓ ' + msg);

// 1. תחביר
sources.forEach(({ f, src }) => { try { new vm.Script(src, { filename: f }); } catch (e) { fail('תחביר ב-' + f + ': ' + e.message); } });
if (!failed) ok('תחביר תקין ב-' + files.length + ' קבצים');

// 2. שמות כפולים ברמה העליונה
const top = {};
sources.forEach(({ f, src }) => {
  src.split('\n').forEach(line => {
    let m = /^(?:async\s+)?function\s+(\w+)/.exec(line);
    const names = [];
    if (m) names.push(m[1]);
    m = /^(?:var|let|const)\s+([^=;]+?)(?:=|;|$)/.exec(line);
    if (m) m[1].split(',').forEach(n => { n = n.trim(); if (/^[\w$]+$/.test(n)) names.push(n); });
    names.forEach(n => { (top[n] = top[n] || new Set()).add(f); });
  });
});
const dups = Object.keys(top).filter(n => top[n].size > 1);
dups.forEach(n => fail('השם "' + n + '" מוגדר ביותר מקובץ אחד: ' + [...top[n]].join(', ')));
if (!dups.length) ok('אין שמות כפולים בין הקבצים (' + Object.keys(top).length + ' שמות ברמה העליונה)');

// 3. קריאות לשמות לא מוגדרים
const KNOWN = new Set(('if for while switch catch function return typeof new await async void delete in of else do try finally throw case ' +
  'Array Object String Number Boolean Math JSON Date RegExp Error Promise Map Set Symbol parseInt parseFloat isNaN isFinite ' +
  'setTimeout clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame encodeURIComponent decodeURIComponent ' +
  'require String escape Otzaria performance console document window matchMedia getComputedStyle structuredClone Intl DOMParser XMLSerializer ' +
  'Node NodeFilter Range ResizeObserver MutationObserver IntersectionObserver Blob URL URLSearchParams FileReader AbortController Event CustomEvent').split(' '));
const declared = new Set(Object.keys(top));
sources.forEach(({ src }) => {
  const clean = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
  let m;
  const re1 = /(?:function\s*\w*\s*|catch\s*)\(([^)]*)\)/g;
  while ((m = re1.exec(clean))) m[1].split(',').forEach(p => { p = p.trim().split('=')[0].trim(); if (/^[\w$]+$/.test(p)) declared.add(p); });
  const re2 = /(?:function\s+|var\s+|let\s+|const\s+)([\w$]+)/g;
  while ((m = re2.exec(clean))) declared.add(m[1]);
  const re3 = /\b(?:var|let|const)\s+([^;=]*(?:,[^;=]*)*)/g;
  while ((m = re3.exec(clean))) m[1].split(',').forEach(p => { p = p.trim().split(/\s/)[0]; if (/^[\w$]+$/.test(p)) declared.add(p); });
  const re4 = /\(?\s*(\w+)\s*\)?\s*=>/g;
  while ((m = re4.exec(clean))) declared.add(m[1]);
});
const unknown = {};
sources.forEach(({ f, src }) => {
  const clean = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1').replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, '""');
  let m; const re = /(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g;
  while ((m = re.exec(clean))) {
    const n = m[2];
    if (!declared.has(n) && !KNOWN.has(n)) (unknown[n] = unknown[n] || new Set()).add(f);
  }
});
Object.keys(unknown).forEach(n => fail('קריאה ל-"' + n + '(...)" אבל השם לא מוגדר באף קובץ — ' + [...unknown[n]].join(', ')));
if (!Object.keys(unknown).length) ok('כל הקריאות לפונקציות מצביעות על שמות מוגדרים');

// 4. טעינה בסביבה מדומה
function fake(path) {
  const t = function () {};
  return new Proxy(t, {
    get(_, p) {
      if (p === Symbol.toPrimitive) return () => '';
      if (p === 'then') return undefined;
      if (p === 'length') return 0;
      if (p === 'value' || p === 'textContent' || p === 'innerHTML') return '';
      if (p === 'children' || p === 'childNodes') return [];
      return fake(path + '.' + String(p));
    },
    set() { return true; }, apply() { return fake(path + '()'); }, construct() { return fake('new ' + path); }
  });
}
const handlers = {};
const errors = [];
const win = { Otzaria: { call: () => Promise.resolve({ success: false, error: 'stub' }), on: (e, cb) => { handlers[e] = cb; } } };
const doc = fake('document');
const ctx = vm.createContext(Object.assign(win, {
  document: doc, performance: { now: () => Date.now() }, console,
  setTimeout, clearTimeout, setInterval, clearInterval, requestAnimationFrame: cb => setTimeout(cb, 0), cancelAnimationFrame: clearTimeout,
  matchMedia: () => ({ matches: false }), getComputedStyle: () => fake('cs'), DOMParser: function () {}
}));
ctx.window = ctx; ctx.globalThis = ctx;
process.on('unhandledRejection', e => errors.push(e));
sources.forEach(({ f, src }) => { try { vm.runInContext(src, ctx, { filename: f }); } catch (e) { errors.push(e); } });
(async () => {
  try { if (handlers['plugin.boot']) await handlers['plugin.boot']({ theme: {} }); else errors.push(new Error('אירוע plugin.boot לא נרשם')); } catch (e) { errors.push(e); }
  await new Promise(r => setTimeout(r, 200));
  const refErr = errors.filter(e => e instanceof ReferenceError || (e && e.name === 'ReferenceError') || /is not defined/.test(String(e && e.message)));
  refErr.forEach(e => fail('ReferenceError בזמן טעינה/אתחול: ' + e.message + '\n   ' + String(e.stack).split('\n').slice(1, 3).join('\n   ')));
  if (!refErr.length) ok('הטעינה והאתחול רצו בלי ReferenceError');
  // גרסת ה-manifest חייבת להיות הרשומה הראשונה ב-CHANGELOG (changelog-data.js)
  const mv = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')).version;
  const cl = ctx.CHANGELOG;
  if (!Array.isArray(cl) || !cl.length) fail('CHANGELOG ריק או לא נטען');
  else {
    if (cl[0].version !== mv) fail('manifest.json בגרסה ' + mv + ' אבל הרשומה הראשונה ב-CHANGELOG היא ' + cl[0].version + ' — להוסיף רשומה ל-js/app/changelog-data.js');
    else ok('רשימת השינויים מעודכנת לגרסה ' + mv);
    const types = ['new', 'improve', 'fix'], seen = new Set();
    cl.forEach(r => {
      if (seen.has(r.version)) fail('גרסה כפולה ב-CHANGELOG: ' + r.version); seen.add(r.version);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) fail('תאריך לא תקין בגרסה ' + r.version + ' (נדרש YYYY-MM-DD)');
      if (!Array.isArray(r.changes) || !r.changes.length) fail('גרסה ' + r.version + ' בלי שינויים');
      (r.changes || []).forEach(c => { if (types.indexOf(c[0]) < 0 || !c[1]) fail('שינוי לא תקין בגרסה ' + r.version + ': ' + JSON.stringify(c)); });
    });
  }
  const other = errors.filter(e => !refErr.includes(e));
  if (other.length) console.log('ℹ ' + other.length + ' שגיאות אחרות בסביבה המדומה (לרוב לא רלוונטיות): ' + other.slice(0, 3).map(e => e && e.message).join(' | '));
  if (failed) { console.log('\nהבדיקה נכשלה.'); process.exit(1); }
  console.log('\nהכול תקין.');
})();
