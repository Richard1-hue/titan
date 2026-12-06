/* =========================================================
   PDF REPORT DATA  (new file - additive, nothing else is changed)

   Supplies the data for the "Download PDF" button in Reports.

   - ADMIN ONLY: uses requireAdmin(), exactly like getReportData().
   - Reads the existing ATTENDANCE and CLASSES sheets. It never writes
     anything and creates no new sheets or records.
   - Dates and the class filter are validated here on the server; the
     browser's values are never trusted.
   - All totals and percentages are WEIGHTED (sum of present divided by
     sum of totals). Class percentages are never averaged.
   - The PDF itself is drawn in the browser (see pdf-report.html).
     School name / logo come from school-details.html, which the page
     already loads, so nothing about the school is duplicated here.

   Uses only helpers that already exist in Code.gs:
   SPREADSHEET, SHEET_NAMES, requireAdmin, normalizeDate.
========================================================= */

// Safety limit for one report (about 10 years).
var PDF_REPORT_MAX_DAYS_ = 3660;

// ATTENDANCE sheet columns (0-based), identical to getReportData().
var PDF_COL_ = {
  DATE: 1, CLASS: 3,
  BOYS_TOTAL: 4, BOYS_PRESENT: 5, BOYS_ABSENT: 6,
  GIRLS_TOTAL: 9, GIRLS_PRESENT: 10, GIRLS_ABSENT: 11,
  TOTAL: 14, PRESENT: 15, ABSENT: 16
};


/**
 * ADMIN ONLY. Returns everything the PDF needs.
 *
 * classFilter 'ALL'  -> { reportType: 'ALL',   classes: [...], summary, meta }
 * classFilter <name> -> { reportType: 'CLASS', daily: [...],   summary, meta, roll, missingDays }
 * Nothing in range      -> { empty: true, message }
 */
function getPdfReportData(token, startDate, endDate, classFilter) {

  const session = requireAdmin(token);

  startDate = String(startDate || '').trim();
  endDate = String(endDate || '').trim();
  classFilter = String(classFilter || 'ALL').trim() || 'ALL';

  pdfCheckDate_(startDate, 'start');
  pdfCheckDate_(endDate, 'end');

  if (startDate > endDate) {
    throw new Error('The start date cannot be after the end date.');
  }

  const spanDays = Math.round(
    (Date.parse(endDate + 'T00:00:00Z') -
     Date.parse(startDate + 'T00:00:00Z')) / 86400000
  ) + 1;

  if (spanDays > PDF_REPORT_MAX_DAYS_) {
    throw new Error(
      'The selected period is too long for a PDF report. ' +
      'Please choose a period of 10 years or less.'
    );
  }

  const sheet = SPREADSHEET.getSheetByName(SHEET_NAMES.ATTENDANCE);
  if (!sheet) throw new Error('ATTENDANCE sheet could not be found.');

  const classList = pdfReadClasses_();          // [{name, active}] in sheet order
  const known = {};
  classList.forEach(function (c) { known[c.name] = true; });

  const isAll = classFilter === 'ALL';

  if (!isAll && !known[classFilter]) {
    throw new Error('The selected class could not be found.');
  }

  const tz = Session.getScriptTimeZone();
  const now = new Date();
  const today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  const generatedAt = Utilities.formatDate(now, tz, 'dd MMM yyyy, HH:mm');

  const lastRow = sheet.getLastRow();
  const base = {
    reportType: isAll ? 'ALL' : 'CLASS',
    startDate: startDate,
    endDate: endDate,
    classFilter: classFilter,
    generatedAt: generatedAt,
    timeZone: tz,
    generatedBy: String(session.username || '')
  };

  if (lastRow < 2) return pdfEmpty_(base);

  const values = sheet
    .getRange(2, 1, lastRow - 1, 17)
    .getValues();

  const num = function (v) { return Number(v) || 0; };

  // ---- one pass over the sheet ---------------------------------------
  const allDates = {};          // every date (whole school) with a record, inside the period
  let classFirstEver = '';      // earliest record ever for the selected class
  const inRange = [];

  for (let i = 0; i < values.length; i++) {

    const r = values[i];
    const date = normalizeDate(r[PDF_COL_.DATE]);
    const cls = String(r[PDF_COL_.CLASS] || '').trim();

    if (!date || !cls) continue;

    if (!isAll && cls === classFilter) {
      if (!classFirstEver || date < classFirstEver) classFirstEver = date;
    }

    if (date < startDate || date > endDate) continue;

    allDates[date] = true;

    if (!isAll && cls !== classFilter) continue;

    inRange.push({
      date: date,
      cls: cls,
      bt: num(r[PDF_COL_.BOYS_TOTAL]),
      bp: num(r[PDF_COL_.BOYS_PRESENT]),
      ba: num(r[PDF_COL_.BOYS_ABSENT]),
      gt: num(r[PDF_COL_.GIRLS_TOTAL]),
      gp: num(r[PDF_COL_.GIRLS_PRESENT]),
      ga: num(r[PDF_COL_.GIRLS_ABSENT]),
      total: num(r[PDF_COL_.TOTAL]),
      present: num(r[PDF_COL_.PRESENT]),
      absent: num(r[PDF_COL_.ABSENT])
    });
  }

  if (!inRange.length) return pdfEmpty_(base);

  const pct = function (p, t) { return t > 0 ? p / t * 100 : 0; };

  const blank = function () {
    return {
      records: 0,
      boysTotal: 0, boysPresent: 0, boysAbsent: 0,
      girlsTotal: 0, girlsPresent: 0, girlsAbsent: 0,
      total: 0, present: 0, absent: 0
    };
  };

  const add = function (acc, r) {
    acc.records += 1;
    acc.boysTotal += r.bt; acc.boysPresent += r.bp; acc.boysAbsent += r.ba;
    acc.girlsTotal += r.gt; acc.girlsPresent += r.gp; acc.girlsAbsent += r.ga;
    acc.total += r.total; acc.present += r.present; acc.absent += r.absent;
    return acc;
  };

  const finish = function (acc) {
    acc.percentage = pct(acc.present, acc.total);
    acc.boysPercentage = pct(acc.boysPresent, acc.boysTotal);
    acc.girlsPercentage = pct(acc.girlsPresent, acc.girlsTotal);
    return acc;
  };

  const summary = blank();
  inRange.forEach(function (r) { add(summary, r); });
  finish(summary);

  const datesWithRecords = {};
  inRange.forEach(function (r) { datesWithRecords[r.date] = true; });

  const out = base;
  out.summary = summary;
  out.meta = {
    recordCount: inRange.length,
    datesWithRecords: Object.keys(datesWithRecords).length,
    schoolDaysWithRecords: Object.keys(allDates).length,
    firstRecordDate: inRange.reduce(function (m, r) { return !m || r.date < m ? r.date : m; }, ''),
    lastRecordDate: inRange.reduce(function (m, r) { return !m || r.date > m ? r.date : m; }, '')
  };

  // ---- TYPE A: all classes -------------------------------------------
  if (isAll) {

    const byClass = {};
    inRange.forEach(function (r) {
      if (!byClass[r.cls]) byClass[r.cls] = blank();
      add(byClass[r.cls], r);
    });

    const rows = [];
    const placed = {};

    // Sheet order first. Active classes always appear (so a class with no
    // submissions is visible); inactive classes only if they have records.
    classList.forEach(function (c) {
      if (byClass[c.name] || c.active) {
        const a = byClass[c.name] || blank();
        a.name = c.name;
        a.hasRecords = a.records > 0;
        rows.push(finish(a));
        placed[c.name] = true;
      }
    });

    // Any class name found in the records but not in CLASSES (defensive).
    Object.keys(byClass).sort().forEach(function (name) {
      if (placed[name]) return;
      const a = byClass[name];
      a.name = name;
      a.hasRecords = true;
      rows.push(finish(a));
    });

    out.classes = rows;
    out.meta.classesListed = rows.length;
    out.meta.classesWithRecords = rows.filter(function (r) { return r.hasRecords; }).length;

    return out;
  }

  // ---- TYPE B: single class ------------------------------------------
  const byDate = {};
  inRange.forEach(function (r) {
    if (!byDate[r.date]) byDate[r.date] = blank();
    add(byDate[r.date], r);
  });

  const daily = Object.keys(byDate).sort().map(function (d) {
    const a = finish(byDate[d]);
    a.date = d;
    return a;
  });

  out.daily = daily;
  out.className = classFilter;

  // Students on roll: latest record in the period, plus the range seen.
  const totals = daily.map(function (d) { return d.total; });
  out.roll = {
    latest: daily[daily.length - 1].total,
    latestDate: daily[daily.length - 1].date,
    min: Math.min.apply(null, totals),
    max: Math.max.apply(null, totals)
  };

  // Missing submissions. A school day = a date on which at least one class
  // submitted. The selected class is "missing" on a school day when it has no
  // record, counted only from its first-ever record and never beyond today.
  // Days nobody submitted (weekends, holidays) are never counted.
  const own = {};
  daily.forEach(function (d) { own[d.date] = true; });

  const limit = endDate < today ? endDate : today;

  out.missingDays = Object.keys(allDates).sort().filter(function (d) {
    return d <= limit && d >= classFirstEver && !own[d];
  });

  return out;
}


/* ---------- helpers (names end in "_" so they never clash with existing ones) ---------- */

function pdfEmpty_(base) {
  base.empty = true;
  base.message = 'No attendance records were found for the selected period' +
    (base.reportType === 'CLASS' ? ' and class.' : '.');
  return base;
}

// Strict YYYY-MM-DD and a real calendar date.
function pdfCheckDate_(value, label) {

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('Please select a valid report ' + label + ' date.');
  }

  const parsed = new Date(value + 'T00:00:00Z');

  if (
    isNaN(parsed.getTime()) ||
    Utilities.formatDate(parsed, 'UTC', 'yyyy-MM-dd') !== value
  ) {
    throw new Error('The report ' + label + ' date is not a valid calendar date.');
  }
}

// Same CLASSES sheet and layout used everywhere else: A = name, B = status.
function pdfReadClasses_() {

  const sheet = SPREADSHEET.getSheetByName(SHEET_NAMES.CLASSES);
  if (!sheet) throw new Error('CLASSES sheet could not be found.');

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const seen = {};
  const list = [];

  sheet.getRange(2, 1, lastRow - 1, 2).getValues().forEach(function (row) {
    const name = String(row[0] || '').trim();
    if (!name || seen[name]) return;
    seen[name] = true;
    list.push({
      name: name,
      active: String(row[1] || 'ACTIVE').trim().toUpperCase() !== 'INACTIVE'
    });
  });

  return list;
}