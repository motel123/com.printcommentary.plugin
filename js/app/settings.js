/*
 * settings.js — טעינה ושמירה של הגדרות
 * loadSettings קורא הגדרות שמורות (storage) ומעדכן את הממשק.
 * השמירה: הגדרות העימוד נשמרות ב-readOptions (build.js), והעדפות התצוגה (מצב תצוגה, פאנל מוסתר) ב-saveView (views.js).
 */
'use strict';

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
      S.marksMode = s.marksMode === 'none' ? 'none' : 'auto';
      if (s.layoutDefaultsVersion === 1) {
        if (['stream', 'inline'].indexOf(s.subLayout) >= 0) S.subLayout = s.subLayout;
        if (s.colsMode === 'none' || s.colsMode === 'fill' || s.colsMode === 'stream') S.colsMode = s.colsMode;
        else if (s.colsMode === 'cols') S.colsMode = 'fill';
      } else {
        S.subLayout = 'stream';
        S.colsMode = 'fill';
      }
      if (s.continuousDefaultsVersion === 2 && s.continuous) {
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
  $('#chk-marks').checked = S.marksMode !== 'none';
  $('#sel-sublayout').value = S.subLayout;
  $('#sel-cols').value = S.colsMode;
  $('#chk-src-cont').checked = S.continuous.src;
  $('#chk-com-cont').checked = S.continuous.com;
  $('#chk-sub-cont').checked = S.continuous.sub;
  ['c0', 'c1', 's0', 's1'].forEach(function (k) { $('#sel-f-' + k).value = S.fonts[k]; });
  syncLayoutUi();
  syncColsUi();
  try {
    var rv = await Otzaria.call('storage.get', { key: 'view' });
    var v = rv && rv.success ? rv.data : null;
    if (v && v.view === 'spread') v.view = 'book';
    if (v && ['scroll', 'single', 'book'].indexOf(v.view) >= 0) S.view = v.view;
    if (v && typeof v.panelHidden === 'boolean') S.panelHidden = v.panelHidden;
    if (v && typeof v.previewBarHidden === 'boolean') S.previewBarHidden = v.previewBarHidden;
  } catch (e) { /* ברירות מחדל */ }
  S.zoomMode = S.view === 'scroll' ? 'fit' : 'page';
  showView();
  setPanel(S.panelHidden, true);
  setPreviewBar(S.previewBarHidden, true);
}
