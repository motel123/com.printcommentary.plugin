# מבנה התוסף — "הדפסה משודרגת" (com.printcommentary.plugin)

מסמך זה מסביר איך התוסף בנוי ואיזה קובץ אחראי על מה, כדי שאפשר יהיה לטפל בכל תיקון או שיפור
**רק בקבצים הרלוונטיים** (ולצרף לשיחה עם ה-AI רק אותם).

## מה התוסף עושה

התוסף רץ בתוך אוצריא. המשתמש בוחר ספר, טווח (לפי כותרות), מפרשים (ומפרשים על המפרשים) ואפשרויות עימוד.
התוסף שולף את הטקסטים דרך ה-API של אוצריא, מסדר אותם בדפים (מקור למעלה, מפרשים למטה, עם אפשרות לזרם נפרד למפרש השני),
מציג תצוגה מקדימה, ומדפיס או מייצא ל-PDF — כולל פריסת חוברת לקיפול.

## מודל הטעינה (חשוב לדעת לפני עריכה)

* אין bundler ואין מודולים. כל קובץ הוא סקריפט רגיל שנטען ב-`index.html` **בסדר קבוע**.
* כל הקבצים חולקים **scope גלובלי אחד**: פונקציה או משתנה שמוגדרים ברמה העליונה בקובץ אחד זמינים בכל הקבצים
  הבאים (ובזמן הרצה — גם בקודמים). אין `import`/`export`.
* לכן: **אסור שני שמות זהים ברמה העליונה** (אחד ידרוס את השני בשקט). `node tools/check.js` בודק זאת.
* קוד שרץ ברגע הטעינה (ולא בתוך פונקציה) נמצא רק ב-`config.js` (הגדרת ערכים) וב-`main.js` (אתחול).
* מנוע העימוד (`js/engine/`) לא תלוי באפליקציה. הוא נטען ראשון וחושף את `window.Paginator` (`PG` ב-app).
* סדר קבצי ה-CSS הוא סדר ה-cascade — הקבצים ממוספרים ואין לשנות את סדרם.

## זרימת העבודה

```
בחירת ספר (book.js) → כותרות וטווח (range.js) → מפרשים (commentators.js, subcommentary.js)
        │
        ▼  המשתמש לוחץ "צור תצוגה מקדימה"
build() ב-build.js:
   readOptions()        קורא את ההגדרות מהממשק ל-S ושומר אותן
   fetch.js             שולף מקור, קישורים, מפרשים ומפרשים-על דרך rpc()
   lines.js             buildLines: חיבור מקור+מפרשים לשורות, applyNameMode: שמות מפרשים
   engine/paginate.js   PG.paginate: עימוד בפועל, מדידה ב-DOM
   engine/render.js     renderPage: ציור כל דף
   output.js            buildSheets: גיליונות חוברת (אם נבחרה חוברת)
   views.js + zoom.js   הצגת התצוגה המקדימה
        │
        ▼
output.js: הדפסה / PDF
```

## קבצי JS — האפליקציה (`js/app/`, לפי סדר הטעינה)

| קובץ | אחריות | פונקציות עיקריות |
|---|---|---|
| `config.js` | קבועים, גדלי דפים (`PAGES`), אובייקט המצב `S`, כלי זעיר (`$`, `sleep`, `tick`) | `PAGES`, `S` |
| `api.js` | קריאות ל-API של אוצריא עם הגבלת קצב | `rpc`, `throttle`, `RpcError` |
| `theme.js` | ערכת הנושא של אוצריא ← משתני CSS | `applyTheme` |
| `util.js` | עזרים כלליים | `el`, `showNotice`, `stripTags`, `shortName`, `errText` |
| `book.js` | חיפוש ובחירת ספר, בחירה מהספרים הפתוחים בקורא, פתיחה מכפתור הסרגל | `searchBooks`, `chooseBook`, `listReaderBooks`, `openBookFromReader`, `applyReaderState` |
| `range.js` | תוכן עניינים, רמות כותרת, חיפוש והשלמה של כותרות בטווח, חישוב טווח, כותרת הדף ומבנה חלוקה | `setToc`, `populateSelects`, `filterRangeTitles`, `commitRangeTitle`, `computeRange`, `printHeading`, `changeStructure` |
| `commentators.js` | רשימת מפרשים, בחירה, סדר, סימון "התצוגה התיישנה" | `renderCommentators`, `markStale`, `onSelectionChanged` |
| `subcommentary.js` | מפרשים על המפרשים, רמזי ממשק, מצב טורים | `renderSubBox`, `selectedSubs`, `syncColsUi`, `colsAvail` |
| `changelog-data.js` | רשימת השינויים לפי גרסה (נתונים בלבד; גרסה חדשה נוספת בראש המערך) | `CHANGELOG` |
| `changelog.js` | חלון "מה חדש": ציור הרשימה, פתיחה וסגירה, נקודת "חדש" על הכפתור | `openChangelog`, `closeChangelog`, `loadChangelogSeen` |
| `report.js` | דיווח למפתח מתוך חלון "מה חדש" (`feedback.report` של אוצריא, בלי הרשאה נוספת): טופס, מידע טכני לצירוף, שליחה | `sendReport`, `buildReportInfo`, `showReportView`, `bindReport` |
| `fonts.js` | גופן לכל מפרש (דפוס / רש"י / כמו אוצריא), טעינת גופנים לפני העימוד | `buildFontRows`, `assignFonts`, `loadFonts` |
| `fetch.js` | שליפת נתונים מאוצריא | `fetchSource`, `fetchLinks`, `fetchLinkContent`, `fetchSubs` |
| `lines.js` | בניית שורות ההדפסה והחלטה היכן להציג שם מפרש | `buildLines`, `applyNameMode` |
| `build.js` | התהליך המלא של יצירת התצוגה, קריאת אפשרויות ושמירתן | `build`, `readOptions`, `applyPageVars`, `resetPreview`, `setProgress` |
| `zoom.js` | זום: התאמה לרוחב / לדף / ידני, זום ממוקד בסמן וצביטת לוח מגע | `applyZoom`, `zoomAt`, `zoomBy`, `onPinchWheel` |
| `views.js` | מצבי תצוגה (גלילה / דף בודד / ספר), ניווט בין דפים וגיליונות | `showView`, `setView`, `goTo`, `stepPage`, `updateNav`, `bookNext`/`bookPrev` |
| `bookflip.js` | אנימציית דפדוף תלת-ממדית בתצוגת ספר | `bookTurn` |
| `input.js` | הסתרת פאנל ההגדרות, מקלדת, גלגלת, לחיצה בקצה הדף, מגע | `setPanel`, `onKey`, `onWheel`, `onStageClick` |
| `output.js` | גיליונות חוברת (לתצוגה ולהדפסה), הדפסה, PDF | `buildSheets`, `clearSheets`, `output`, `doPrint`, `doPdf` |
| `bind.js` | חיבור אירועי הממשק (כפתורים, שדות, מקשים) | `bind` |
| `settings.js` | טעינת הגדרות והעדפות תצוגה שנשמרו | `loadSettings` |
| `main.js` | נקודת הכניסה: אתחול, והרשמה לאירועים `plugin.boot` ו-`reader.toolbar_item_clicked` (הכפתור שהוצהר ב-`manifest.json` תחת `contributes.startup.toolbarItems`) | — |

## קבצי JS — מנוע העימוד (`js/engine/`)

| קובץ | אחריות | פונקציות עיקריות |
|---|---|---|
| `html.js` | ניקוי HTML תוך שמירת עיצוב בסיסי, חיתוך טקסט בנקודות בטוחות (כולל צימוד סימון/כותרת פתיחה למילה הבאה) | `sanitize`, `plainText`, `tokenize`, `breakPoints`, `safeBreakPoints`, `splitAt`, `countWords`, `MIN_START_WORDS` |
| `render.js` | ציור שורת מקור ופריט מפרש, והרכבת דף שלם | `renderSrc`, `renderCom`, `cloneItem`, `renderPage` |
| `zones.js` | אזור המפרשים: טורים, זרם אחד, שני טורים עם "שפיכה" לרוחב מלא, כותרות טורים | `paintZone`, `layoutFill`, `appendZoneHeading` |
| `anchors.js` | חיתוך שורת מקור לפי עוגני המפרשים, שימור העיצוב המקורי | `visIndex`, `alignMap`, `splitMany`, `mergeFormatting` |
| `segmentize.js` | מיון מפרשים, זיהוי סימוני עוגן, חלוקת שורה לקטעים | `itemCmp`, `segmentize`, `markerCore` |
| `paginate.js` | לב העימוד: מקור, מפרש ראשון, מפרש שני בזרם נפרד ומפרש על מפרש; מדידה והעברה לדף הבא. תחילת פסקה עם פחות מ-`MIN_START_WORDS` מילים בסוף הדף — כל הפסקה עוברת לדף הבא | `paginate`, `buildUnits` |
| `booklet.js` | סדר העמודים על גיליונות לחוברת | `imposeBooklet` |
| `api.js` | חושף את `window.Paginator` | — |

## קבצי CSS (`css/`, הסדר קובע)

| קובץ | תוכן |
|---|---|
| `01-base.css` | משתני עיצוב (צבעים, גופנים) ואיפוס בסיסי |
| `02-layout.css` | שלד העמוד: סרגל עליון, פאנל הגדרות מול תצוגה, פריסה צרה |
| `03-controls.css` | רכיבי פאנל ההגדרות: כרטיסים, שדות, בחירת ספר, רמות, מפרשים, אפשרויות |
| `04-preview.css` | אזור התצוגה: סרגל, זום, הסתרת הסרגל והפאנל, תצוגת ספר, גיליונות חוברת |
| `05-page.css` | מראה הדף עצמו: מקור, אזורי המפרשים, טקסט רציף, אזור המדידה |
| `06-print.css` | כללי `@media print` (חלק א׳) |
| `07-page-details.css` | סדר הצגה, עיצוב שנשמר מהמקור, גיליונות חוברת להדפסה, שני טורים, גופן לכל מפרש |
| `08-changelog.css` | כפתור "מה חדש" וחלון רשימת השינויים |

`index.html` — מבנה הממשק (פאנל ההגדרות, סרגל התצוגה, אזור התצוגה) ורשימת הסקריפטים והסגנונות לפי סדר הטעינה.
`manifest.json` — הגדרות התוסף והרשאות; **כאן מעלים את מספר הגרסה אחרי כל תיקון**.

## המצב `S` (ב-`config.js`)

אובייקט יחיד שכל הקבצים קוראים וכותבים. השדות העיקריים:

* ספר ותוכן עניינים: `book`, `toc`, `levels`, `level`, `fromPos`/`toPos`, `lineCount`
* מפרשים: `commentators`, `selected`, `sub` (מפרשים על מפרשים)
* אפשרויות עימוד: `pageKey`, `srcPt`, `comPt`, `namesMode`, `layout`, `marksMode`, `orderMode`, `subLayout`, `colsMode` (כולל זרם נפרד למפרש השני), `continuous`, `fonts`
* תהליך: `building`, `cancel`, `run`, `built` (תוצאת העימוד האחרונה: מספר דפים, חוברת, גיליונות `faces`)
* תצוגה: `view` (`scroll` / `single` / `book`), `cur` (היחידה המוצגת), `zoomMode`, `zoom`, `panelHidden`, `flipping`

## איפה לטפל? (מפת תיקונים)

| רוצים לשנות… | קבצים |
|---|---|
| חיפוש / בחירת ספר | `book.js` |
| טווח, כותרות, רמות | `range.js` (+ `index.html` לשדות) |
| בחירת מפרשים או סדרם | `commentators.js` |
| מפרש על מפרש, פריסת טורים | `subcommentary.js`, `engine/zones.js` |
| הצגת שם המפרש | `lines.js` (`applyNameMode`), `build.js` (קביעת `sn` לפי טורים), `engine/render.js` |
| גופנים | `fonts.js`, `07-page-details.css` |
| איך נשלפים הנתונים | `fetch.js`, `api.js` |
| חיתוך לפי עוגנים וסימונים | `engine/anchors.js`, `engine/segmentize.js` |
| חוקי העימוד (מה נכנס לדף) | `engine/paginate.js` |
| מראה הדף המודפס | `05-page.css`, `07-page-details.css`, `engine/render.js` |
| תצוגה מקדימה: גלילה, דף בודד, ספר | `views.js`, `04-preview.css` |
| אנימציית דפדוף | `bookflip.js`, `04-preview.css` |
| קיצורי מקלדת, גלגלת, מגע, הסתרת פאנל | `input.js` |
| זום | `zoom.js` |
| חוברת: סדר גיליונות, תצוגה והדפסה | `engine/booklet.js`, `output.js`, `04-preview.css` |
| רשימת השינויים ("מה חדש") | `changelog-data.js` (תוכן), `changelog.js` (תצוגה), `08-changelog.css` |
| דיווח למפתח | `report.js`, `index.html` (הטופס ב-`#cl-report`), `08-changelog.css` |
| הדפסה / PDF | `output.js`, `06-print.css`, `07-page-details.css` |
| כפתורים ואירועים חדשים | `index.html` (הכפתור) + `bind.js` (האירוע) |
| הגדרה חדשה שנשמרת | `config.js` (`S`), `build.js` (`readOptions`), `settings.js` (`loadSettings`) |

## כללי עבודה

1. **להוסיף קוד בקובץ האחראי.** אם נוצר תחום חדש — קובץ חדש: להוסיף אותו ל-`index.html` במקום הנכון בסדר הטעינה ולרשום אותו בטבלה כאן.
2. **לשמור על שמות ייחודיים** ברמה העליונה (כל הקבצים חולקים scope).
3. **אחרי כל שינוי:** `node tools/check.js` (תחביר, שמות כפולים, הפניות שבורות, טעינה והרצת האתחול בסביבה מדומה).
4. **להעלות גרסה** ב-`manifest.json`, **להוסיף רשומה בראש `CHANGELOG`** (`js/app/changelog-data.js`: מספר גרסה, תאריך, ושינויים מסוג `new` / `improve` / `fix`), ולארוז מחדש את התיקייה כקובץ `.otzplugin` (zip). `tools/check.js` נכשל אם גרסת ה-manifest לא תואמת לרשומה הראשונה.
5. הממשק בעברית ובכיוון RTL; בקוד תצוגה — לשים לב שהכיוון הפיזי (ימין/שמאל) הפוך מכיוון הקריאה.
6. ב-`storage`: העדפות תצוגה תחת `view`, הגדרות העימוד תחת `settings`, והגרסה האחרונה שנצפתה בחלון "מה חדש" תחת `changelog`.

## איזה קבצים לצרף לשיחה עם AI

כדי לחסוך בהקשר: לצרף רק את הקבצים שבטבלת "איפה לטפל", ואת `config.js` (בגלל המצב `S`) כשהשינוי נוגע בהגדרות.
לשינוי בממשק ה-HTML נוסף `index.html`. לשינוי בעימוד עצמו — קבצי `js/engine/` הרלוונטיים בלבד.
