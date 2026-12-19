/*
 * engine/api.js — ממשק המנוע ל-app
 * נטען אחרון במנוע; חושף את window.Paginator שבו משתמשים קבצי js/app.
 */
'use strict';

window.Paginator = {
  sanitize: sanitize, plainText: plainText, tokenize: tokenize, breakPoints: breakPoints,
  splitAt: splitAt, countWords: countWords, renderPage: renderPage, renderSrc: renderSrc,
  renderCom: renderCom, paginate: paginate, paintZone: paintZone, layoutFill: layoutFill,
  visIndex: visIndex, visibleText: visibleText, alignMap: alignMap, snapToWordStart: snapToWordStart,
  splitMany: splitMany, segmentize: segmentize, balanceTags: balanceTags,
  mergeFormatting: mergeFormatting, diffEdits: diffEdits, markerCore: markerCore, imposeBooklet: imposeBooklet, itemCmp: itemCmp
};
