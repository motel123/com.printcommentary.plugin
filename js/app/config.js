/*
 * config.js — קבועים, מצב התוסף (S) וכלי עזר זעירים
 * נטען ראשון באפליקציה. כאן מגדירים את גדלי הדפים, שמות הרמות, ואת אובייקט המצב S שכל שאר הקבצים קוראים וכותבים.
 * דורש שמנוע העימוד (js/engine/*) כבר נטען — PG = window.Paginator.
 */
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
  zoomMode: 'fit', zoomManual: 1, zoom: 1,
  view: 'scroll', cur: 0, panelHidden: false, flipping: false
};
