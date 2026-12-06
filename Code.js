const SPREADSHEET = SpreadsheetApp.getActiveSpreadsheet();

const SHEET_NAMES = {
  USERS: 'USERS',
  ATTENDANCE: 'ATTENDANCE',
  CLASSES: 'CLASSES',
  SETTINGS: 'SETTINGS'
};

const SESSION_SECONDS = 21600;

// ATTENDANCE sheet has 19 columns (A..S). Column order is unchanged.
const ATTENDANCE_COLS = 19;

// Counter stored in Script Properties. Incremented after every admin
// edit/delete so the existing live-refresh mechanism can detect changes
// even when the last row of the sheet did not change.
const ATTENDANCE_REV_KEY = 'ATTENDANCE_REV';

// Created automatically on first use. Records admin actions only
// (edits, deletions, staff and class changes). Submissions are NOT
// logged here: they are read from the ATTENDANCE sheet itself.
const ACTIVITY_SHEET = 'ACTIVITY_LOG';


/* =========================================================
   WEB APP
========================================================= */


function doGet() {
  return HtmlService
    .createTemplateFromFile('index')
    .evaluate()
    .setTitle('School Attendance')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(filename) {
  return HtmlService
    .createHtmlOutputFromFile(filename)
    .getContent();
}



/* =========================================================
   LOGIN
========================================================= */

function login(username, email, serialNumber) {

  username = String(username || '').trim();
  email = String(email || '').trim().toLowerCase();
  serialNumber = String(serialNumber || '').trim();

  if (!username || !email || !serialNumber) {
    return {
      success: false,
      message: 'Please enter your username, email and serial number.'
    };
  }

  const sheet = SPREADSHEET.getSheetByName(SHEET_NAMES.USERS);

  if (!sheet) {
    return {
      success: false,
      message: 'USERS sheet could not be found.'
    };
  }

  const data = sheet.getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {

    const rowUsername = String(data[i][0] || '').trim();
    const rowEmail = String(data[i][1] || '').trim().toLowerCase();
    const rowSerial = String(data[i][2] || '').trim();
    const rowRole = String(data[i][3] || '').trim().toUpperCase();
    const rowStatus = String(data[i][4] || '').trim().toUpperCase();

    if (
      username === rowUsername &&
      email === rowEmail &&
      serialNumber === rowSerial
    ) {

      if (rowStatus !== 'ACTIVE') {
        return {
          success: false,
          message: 'This account is currently inactive.'
        };
      }

      if (rowRole !== 'ADMIN' && rowRole !== 'STAFF') {
        return {
          success: false,
          message: 'Invalid account role.'
        };
      }

      const token = Utilities.getUuid();

      const sessionData = {
        username: rowUsername,
        email: rowEmail,
        role: rowRole
      };

      CacheService
        .getScriptCache()
        .put(
          'SESSION_' + token,
          JSON.stringify(sessionData),
          SESSION_SECONDS
        );

      return {
        success: true,
        token: token,
        username: rowUsername,
        email: rowEmail,
        role: rowRole
      };
    }
  }

  return {
    success: false,
    message: 'Invalid username, email or serial number.'
  };
}


/* =========================================================
   SESSION SECURITY
========================================================= */


function getSession(token) {

  if (!token || typeof token !== 'string') {
    throw new Error(
      'Your session has expired. Please login again.'
    );
  }

  const cache = CacheService.getScriptCache();
  const cacheKey = 'SESSION_' + token;

  const raw = cache.get(cacheKey);

  if (!raw) {
    throw new Error(
      'Your session has expired. Please login again.'
    );
  }

  let session;

  try {
    session = JSON.parse(raw);
  } catch (error) {
    cache.remove(cacheKey);

    throw new Error(
      'Invalid session. Please login again.'
    );
  }

  // Validate the stored session information.
  if (
    !session ||
    !session.username ||
    !session.email ||
    !session.role
  ) {
    cache.remove(cacheKey);

    throw new Error(
      'Invalid session. Please login again.'
    );
  }

  // Check whether the account is still active.
  const usersSheet = SPREADSHEET.getSheetByName(
    SHEET_NAMES.USERS
  );

  if (!usersSheet) {
    throw new Error(
      'USERS sheet could not be found.'
    );
  }

  const users = usersSheet.getDataRange().getValues();

  let accountValid = false;

  for (let i = 1; i < users.length; i++) {

    const username = String(users[i][0] || '').trim();
    const email = String(users[i][1] || '').trim().toLowerCase();
    const role = String(users[i][3] || '').trim().toUpperCase();
    const status = String(users[i][4] || '').trim().toUpperCase();

    if (
      username === session.username &&
      email === session.email &&
      role === session.role &&
      status === 'ACTIVE'
    ) {
      accountValid = true;
      break;
    }
  }

  if (!accountValid) {

    cache.remove(cacheKey);

    throw new Error(
      'Your account is no longer active or its permissions have changed. Please contact the administrator.'
    );
  }

  return session;
}



function requireAdmin(token) {

  const session = getSession(token);

  if (session.role !== 'ADMIN') {
    throw new Error('Admin access is required.');
  }

  return session;
}


function requireStaff(token) {

  const session = getSession(token);

  if (
    session.role !== 'STAFF' &&
    session.role !== 'ADMIN'
  ) {
    throw new Error('Staff access is required.');
  }

  return session;
}


function logout(token) {

  if (token) {
    CacheService
      .getScriptCache()
      .remove('SESSION_' + token);
  }

  return true;
}

/* =========================================================
   ADMIN — STAFF ACCOUNT MANAGEMENT
========================================================= */

/**
 * Get all STAFF accounts.
 * Serial numbers are never returned to the frontend.
 */
function getStaffAccounts(token) {

  requireAdmin(token);

  const sheet = SPREADSHEET.getSheetByName(
    SHEET_NAMES.USERS
  );

  if (!sheet) {
    throw new Error('USERS sheet could not be found.');
  }

  const data = sheet.getDataRange().getValues();

  return data.slice(1)
    .filter(row =>
      String(row[3] || '').trim().toUpperCase() === 'STAFF'
    )
    .map(row => ({
      username: String(row[0] || '').trim(),
      email: String(row[1] || '').trim(),
      role: 'STAFF',
      status: String(row[4] || '').trim().toUpperCase()
    }));
}


/**
 * Add a new staff account or edit an existing one.
 *
 * For editing, leave serialNumber blank to preserve
 * the existing serial number.
 */
function saveStaffAccount(token, account) {

  requireAdmin(token);

  if (!account || typeof account !== 'object') {
    throw new Error('Staff account information is missing.');
  }

  const username = String(account.username || '').trim();
  const email = String(account.email || '').trim().toLowerCase();
  const serialNumber = String(account.serialNumber || '').trim();
  const originalUsername = String(account.originalUsername || '').trim();
  const status = String(account.status || 'ACTIVE').trim().toUpperCase();

  if (!username || !email) {
    throw new Error('Username and email are required.');
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Please enter a valid email address.');
  }

  if (!['ACTIVE', 'INACTIVE'].includes(status)) {
    throw new Error('Invalid account status.');
  }

  if (!originalUsername && !serialNumber) {
    throw new Error('A serial number is required for a new staff account.');
  }

  const sheet = SPREADSHEET.getSheetByName(
    SHEET_NAMES.USERS
  );

  if (!sheet) {
    throw new Error('USERS sheet could not be found.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {

    const data = sheet.getDataRange().getValues();

    let targetRow = -1;

    // Check existing usernames and emails.
    for (let i = 1; i < data.length; i++) {

      const oldUsername = String(data[i][0] || '').trim();
      const oldEmail = String(data[i][1] || '').trim().toLowerCase();
      const oldRole = String(data[i][3] || '').trim().toUpperCase();

      if (
        originalUsername &&
        oldUsername === originalUsername &&
        oldRole === 'STAFF'
      ) {
        targetRow = i + 1;
      }

      if (
        (oldUsername.toLowerCase() === username.toLowerCase() ||
         oldEmail === email) &&
        oldUsername !== originalUsername
      ) {
        throw new Error(
          'This username or email is already used by another account.'
        );
      }
    }

    if (originalUsername && targetRow === -1) {
      throw new Error('The staff account to edit could not be found.');
    }

    if (targetRow !== -1) {

      const oldRow = sheet.getRange(targetRow, 1, 1, 5).getValues()[0];

      const finalSerial = serialNumber || String(oldRow[2] || '').trim();

      if (!finalSerial) {
        throw new Error('The account must have a serial number.');
      }

      sheet.getRange(targetRow, 1, 1, 5).setValues([[
        username,
        email,
        finalSerial,
        'STAFF',
        status
      ]]);

      logActivity_(token, 'STAFF_UPDATED', username);

      return {
        success: true,
        message: 'Staff account updated successfully.'
      };

    } else {

      sheet.appendRow([
        username,
        email,
        serialNumber,
        'STAFF',
        status
      ]);

      logActivity_(token, 'STAFF_CREATED', username);

      return {
        success: true,
        message: 'Staff account created successfully.'
      };
    }

  } finally {
    lock.releaseLock();
  }
}


/**
 * Delete a staff account.
 * Administrator accounts cannot be deleted here.
 */
function deleteStaffAccount(token, username) {

  requireAdmin(token);

  username = String(username || '').trim();

  if (!username) {
    throw new Error('Staff username is required.');
  }

  const sheet = SPREADSHEET.getSheetByName(
    SHEET_NAMES.USERS
  );

  if (!sheet) {
    throw new Error('USERS sheet could not be found.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {

    const data = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {

      const oldUsername = String(data[i][0] || '').trim();
      const oldRole = String(data[i][3] || '').trim().toUpperCase();

      if (oldUsername === username) {

        if (oldRole !== 'STAFF') {
          throw new Error(
            'Only staff accounts can be deleted using this function.'
          );
        }

        sheet.deleteRow(i + 1);

        logActivity_(token, 'STAFF_DELETED', username);

        return {
          success: true,
          message: 'Staff account deleted successfully.'
        };
      }
    }

    throw new Error('Staff account could not be found.');

  } finally {
    lock.releaseLock();
  }
}


/* =========================================================
   ATTENDANCE VERSION TRACKING
========================================================= */

function getAttendanceRev_() {
  try {
    return PropertiesService.getScriptProperties()
      .getProperty(ATTENDANCE_REV_KEY) || '0';
  } catch (e) {
    return '0';
  }
}

// Call only while holding the script lock.
function bumpAttendanceRev_() {
  try {
    const props = PropertiesService.getScriptProperties();
    const current = Number(props.getProperty(ATTENDANCE_REV_KEY)) || 0;
    props.setProperty(ATTENDANCE_REV_KEY, String(current + 1));
  } catch (e) {
    // The rev is only a refresh hint; the sheet remains authoritative.
  }
}

/**
 * LIVE REFRESH VERSION
 * Supplies a lightweight marker for the admin dashboard.
 * Admin access is required.
 *
 * The marker changes when a row is appended, when the latest row
 * changes, and (new) after any administrator edit or deletion.
 */
function getAttendanceVersion(token) {
  requireAdmin(token);

  const sheet = SPREADSHEET.getSheetByName(SHEET_NAMES.ATTENDANCE);

  if (!sheet) {
    throw new Error('ATTENDANCE sheet could not be found.');
  }

  const rev = getAttendanceRev_();
  const lastRow = sheet.getLastRow();

  // No attendance records yet.
  if (lastRow < 2) {
    return {
      version: '0|' + rev,
      count: 0,
      last: null
    };
  }

  // ATTENDANCE columns:
  // A = Timestamp, B = Date, C = Staff, D = Class
  const last = sheet.getRange(lastRow, 1, 1, 4).getValues()[0];

  const timestamp = last[0] instanceof Date
    ? last[0].getTime()
    : String(last[0] || '');

  const date = normalizeDate(last[1]);
  const staff = String(last[2] || '').trim();
  const className = String(last[3] || '').trim();

  const count = lastRow - 1;

  const version = [
    lastRow,
    timestamp,
    date,
    staff,
    className,
    rev
  ].join('|');

  return {
    version: version,
    count: count,
    last: {
      date: date,
      className: className
    }
  };
}



/* =========================================================
   CLASSES
========================================================= */

// Return ACTIVE classes to staff and other existing features.
function getClasses(token) {
  requireStaff(token);

  const sheet = SPREADSHEET.getSheetByName(SHEET_NAMES.CLASSES);
  if (!sheet) throw new Error('CLASSES sheet could not be found.');

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const data = sheet.getRange(2, 1, lastRow - 1, 2).getValues();

  return data
    .filter(row => {
      const name = String(row[0] || '').trim();
      const status = String(row[1] || 'ACTIVE').trim().toUpperCase();
      return name && status !== 'INACTIVE';
    })
    .map(row => String(row[0]).trim());
}


// Check that a class exists AND is active.
function classExists(className) {
  const sheet = SPREADSHEET.getSheetByName(SHEET_NAMES.CLASSES);
  if (!sheet) return false;

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;

  const data = sheet.getRange(2, 1, lastRow - 1, 2).getValues();

  return data.some(row => {
    const name = String(row[0] || '').trim();
    const status = String(row[1] || 'ACTIVE').trim().toUpperCase();
    return name === className && status !== 'INACTIVE';
  });
}


/* =========================================================
   ADMIN CLASS MANAGEMENT
========================================================= */

// Return both active and inactive classes to administrators.
function getManagedClasses(token) {
  requireAdmin(token);

  const sheet = SPREADSHEET.getSheetByName(SHEET_NAMES.CLASSES);
  if (!sheet) throw new Error('CLASSES sheet could not be found.');

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  return sheet.getRange(2, 1, lastRow - 1, 2).getValues()
    .filter(row => String(row[0] || '').trim() !== '')
    .map(row => ({
      name: String(row[0]).trim(),
      status: String(row[1] || 'ACTIVE').trim().toUpperCase() === 'INACTIVE'
        ? 'INACTIVE'
        : 'ACTIVE'
    }));
}


// Add a new class.
function addClass(token, className) {
  requireAdmin(token);

  const name = String(className || '').trim();
  if (!name) throw new Error('Please enter a class name.');
  if (name.length > 60) throw new Error('Class name cannot exceed 60 characters.');

  const sheet = SPREADSHEET.getSheetByName(SHEET_NAMES.CLASSES);
  if (!sheet) throw new Error('CLASSES sheet could not be found.');

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const lastRow = sheet.getLastRow();

    if (lastRow >= 2) {
      const data = sheet.getRange(2, 1, lastRow - 1, 2).getValues();

      const exists = data.some(row =>
        String(row[0] || '').trim().toLowerCase() === name.toLowerCase()
      );

      if (exists) {
        throw new Error('This class already exists. If it is inactive, restore it instead.');
      }
    }

    // Column B stores class status. Do not overwrite another header.
    const statusHeader = String(sheet.getRange(1, 2).getValue() || '').trim();

    if (statusHeader && statusHeader.toLowerCase() !== 'status') {
      throw new Error('CLASSES column B is already in use. Please check the sheet before adding classes.');
    }

    if (!statusHeader) {
      sheet.getRange(1, 2).setValue('Status');
    }

    sheet.appendRow([name, 'ACTIVE']);

    logActivity_(token, 'CLASS_ADDED', name);

    return { success: true, message: 'Class added successfully.' };

  } finally {
    lock.releaseLock();
  }
}


// Rename a class and update all its historical attendance records.
function renameClass(token, oldName, newName) {
  requireAdmin(token);

  oldName = String(oldName || '').trim();
  newName = String(newName || '').trim();

  if (!oldName || !newName) throw new Error('Both the current and new class names are required.');
  if (newName.length > 60) throw new Error('Class name cannot exceed 60 characters.');

  const classSheet = SPREADSHEET.getSheetByName(SHEET_NAMES.CLASSES);
  const attendanceSheet = SPREADSHEET.getSheetByName(SHEET_NAMES.ATTENDANCE);

  if (!classSheet) throw new Error('CLASSES sheet could not be found.');
  if (!attendanceSheet) throw new Error('ATTENDANCE sheet could not be found.');

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const lastRow = classSheet.getLastRow();
    if (lastRow < 2) throw new Error('No classes were found.');

    const data = classSheet.getRange(2, 1, lastRow - 1, 2).getValues();

    const oldIndex = data.findIndex(row =>
      String(row[0] || '').trim() === oldName &&
      String(row[1] || 'ACTIVE').trim().toUpperCase() !== 'INACTIVE'
    );

    if (oldIndex === -1) throw new Error('The active class could not be found.');

    const duplicate = data.some(row =>
      String(row[0] || '').trim().toLowerCase() === newName.toLowerCase() &&
      String(row[0] || '').trim() !== oldName
    );

    if (duplicate) throw new Error('Another class already uses this name.');

    if (oldName === newName) {
      return { success: true, message: 'No changes were necessary.' };
    }

    classSheet.getRange(oldIndex + 2, 1).setValue(newName);

    const attendanceLastRow = attendanceSheet.getLastRow();

    if (attendanceLastRow >= 2) {
      const classRange = attendanceSheet.getRange(2, 4, attendanceLastRow - 1, 1);
      const values = classRange.getValues();

      values.forEach(row => {
        if (String(row[0] || '').trim() === oldName) {
          row[0] = newName;
        }
      });

      classRange.setValues(values);
    }

    logActivity_(token, 'CLASS_RENAMED', oldName + ' \u2192 ' + newName);

    return {
      success: true,
      message: 'Class renamed. Historical attendance records were updated.'
    };

  } finally {
    lock.releaseLock();
  }
}


// Remove a class from active use without deleting its history.
function removeClass(token, className) {
  requireAdmin(token);

  className = String(className || '').trim();
  if (!className) throw new Error('Class name is required.');

  const sheet = SPREADSHEET.getSheetByName(SHEET_NAMES.CLASSES);
  if (!sheet) throw new Error('CLASSES sheet could not be found.');

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) throw new Error('No classes were found.');

    const data = sheet.getRange(2, 1, lastRow - 1, 2).getValues();

    const index = data.findIndex(row =>
      String(row[0] || '').trim() === className &&
      String(row[1] || 'ACTIVE').trim().toUpperCase() !== 'INACTIVE'
    );

    if (index === -1) throw new Error('Active class could not be found.');

    sheet.getRange(index + 2, 2).setValue('INACTIVE');

    logActivity_(token, 'CLASS_REMOVED', className);

    return {
      success: true,
      message: 'Class removed from active use. Its attendance history has been preserved.'
    };

  } finally {
    lock.releaseLock();
  }
}


// Restore an inactive class.
function restoreClass(token, className) {
  requireAdmin(token);

  className = String(className || '').trim();
  if (!className) throw new Error('Class name is required.');

  const sheet = SPREADSHEET.getSheetByName(SHEET_NAMES.CLASSES);
  if (!sheet) throw new Error('CLASSES sheet could not be found.');

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) throw new Error('No classes were found.');

    const data = sheet.getRange(2, 1, lastRow - 1, 2).getValues();

    const index = data.findIndex(row =>
      String(row[0] || '').trim() === className &&
      String(row[1] || 'ACTIVE').trim().toUpperCase() === 'INACTIVE'
    );

    if (index === -1) throw new Error('Inactive class could not be found.');

    sheet.getRange(index + 2, 2).setValue('ACTIVE');

    logActivity_(token, 'CLASS_RESTORED', className);

    return { success: true, message: 'Class restored successfully.' };

  } finally {
    lock.releaseLock();
  }
}



/* =========================================================
   SUBMIT ATTENDANCE
   (unchanged — one submission per class per date)
========================================================= */

function submitAttendance(attendance) {

  if (!attendance) {
    throw new Error(
      'Attendance information was not received.'
    );
  }

  const session =
    requireStaff(attendance.token);

  const username =
    session.username;

  const date =
    String(attendance.date || '').trim();

  const className =
    String(attendance.className || '').trim();

  const boysTotal =
    Number(attendance.boysTotal);

  const boysPresent =
    Number(attendance.boysPresent);

  const girlsTotal =
    Number(attendance.girlsTotal);

  const girlsPresent =
    Number(attendance.girlsPresent);


  
  if (!date) {
    throw new Error('Please select a date.');
  }

  // DATE FORMAT VALIDATION: require YYYY-MM-DD.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(
      'Invalid date format. Please select a valid date.'
    );
  }

  // CALENDAR VALIDATION: reject impossible dates.
  const parsedDate = new Date(date + 'T00:00:00Z');

  if (
    isNaN(parsedDate.getTime()) ||
    Utilities.formatDate(
      parsedDate,
      'UTC',
      'yyyy-MM-dd'
    ) !== date
  ) {
    throw new Error(
      'The selected date is not a valid calendar date.'
    );
  }

  // FUTURE DATE VALIDATION.
  const today = Utilities.formatDate(
    new Date(),
    Session.getScriptTimeZone(),
    'yyyy-MM-dd'
  );

  if (date > today) {
    throw new Error(
      'Future attendance dates are not allowed. Please select today or an earlier date.'
    );
  }

  if (!className) {
    throw new Error('Please select a class.');
  }


  if (!classExists(className)) {
    throw new Error(
      'The selected class does not exist in the CLASSES sheet.'
    );
  }


  if (
    !Number.isFinite(boysTotal) ||
    boysTotal < 0
  ) {
    throw new Error(
      'Boys total cannot be negative.'
    );
  }

  if (
    !Number.isFinite(girlsTotal) ||
    girlsTotal < 0
  ) {
    throw new Error(
      'Girls total cannot be negative.'
    );
  }

  if (boysTotal + girlsTotal <= 0) {
    throw new Error(
      'The class must have at least one student.'
    );
  }


  if (
    !Number.isFinite(boysPresent) ||
    boysPresent < 0
  ) {
    throw new Error(
      'Boys present cannot be negative.'
    );
  }

  if (
    !Number.isFinite(girlsPresent) ||
    girlsPresent < 0
  ) {
    throw new Error(
      'Girls present cannot be negative.'
    );
  }


  if (boysPresent > boysTotal) {
    throw new Error(
      'Boys present cannot be greater than boys total.'
    );
  }

  if (girlsPresent > girlsTotal) {
    throw new Error(
      'Girls present cannot be greater than girls total.'
    );
  }


  const boysAbsent =
    boysTotal - boysPresent;

  const girlsAbsent =
    girlsTotal - girlsPresent;

  const totalStudents =
    boysTotal + girlsTotal;

  const totalPresent =
    boysPresent + girlsPresent;

  const totalAbsent =
    boysAbsent + girlsAbsent;


  const attendancePercentage =
    totalStudents > 0
      ? totalPresent / totalStudents * 100
      : 0;

  const absencePercentage =
    totalStudents > 0
      ? totalAbsent / totalStudents * 100
      : 0;

  const boysPresentPercentage =
    boysTotal > 0
      ? boysPresent / boysTotal * 100
      : 0;

  const boysAbsentPercentage =
    boysTotal > 0
      ? boysAbsent / boysTotal * 100
      : 0;

  const girlsPresentPercentage =
    girlsTotal > 0
      ? girlsPresent / girlsTotal * 100
      : 0;

  const girlsAbsentPercentage =
    girlsTotal > 0
      ? girlsAbsent / girlsTotal * 100
      : 0;


  const sheet =
    SPREADSHEET.getSheetByName(
      SHEET_NAMES.ATTENDANCE
    );

  if (!sheet) {
    throw new Error(
      'ATTENDANCE sheet could not be found.'
    );
  }


  const lock =
    LockService.getScriptLock();

  lock.waitLock(10000);

  try {

    const data =
      sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {

      const oldDate =
        normalizeDate(data[i][1]);

      const oldClass =
        String(data[i][3] || '').trim();

      // Only ONE official submission per class per date.
      // Staff username is deliberately not considered.
      if (
        oldDate === date &&
        oldClass === className
      ) {

        throw new Error(
          'Attendance for ' + className +
          ' has already been submitted for this date. ' +
          'Please contact the administrator if a correction is needed.'
        );
      }
    }


    sheet.appendRow([

      new Date(),
      date,
      username,
      className,

      boysTotal,
      boysPresent,
      boysAbsent,
      boysPresentPercentage,
      boysAbsentPercentage,

      girlsTotal,
      girlsPresent,
      girlsAbsent,
      girlsPresentPercentage,
      girlsAbsentPercentage,

      totalStudents,
      totalPresent,
      totalAbsent,

      attendancePercentage,
      absencePercentage

    ]);

  } finally {

    lock.releaseLock();

  }


  return {
    success: true,
    message:
      'Attendance submitted successfully.'
  };
}


/* =========================================================
   ADMIN DAILY DATA
========================================================= */

function getAttendanceByDate(
  token,
  date,
  classFilter
) {

  requireAdmin(token);

  const sheet =
    SPREADSHEET.getSheetByName(
      SHEET_NAMES.ATTENDANCE
    );

  if (!sheet) {
    throw new Error(
      'ATTENDANCE sheet could not be found.'
    );
  }

  const data =
    sheet.getDataRange().getValues();

  const results = [];

  let totalStudents = 0;
  let totalPresent = 0;
  let totalAbsent = 0;

  let boysTotal = 0;
  let boysPresent = 0;
  let boysAbsent = 0;

  let girlsTotal = 0;
  let girlsPresent = 0;
  let girlsAbsent = 0;


  for (let i = 1; i < data.length; i++) {

    const rowDate =
      normalizeDate(data[i][1]);

    if (rowDate !== date) {
      continue;
    }


    const className =
      String(data[i][3] || '').trim();


    if (
      classFilter &&
      classFilter !== 'ALL' &&
      className !== classFilter
    ) {
      continue;
    }


    const bt = Number(data[i][4]) || 0;
    const bp = Number(data[i][5]) || 0;
    const ba = Number(data[i][6]) || 0;

    const gt = Number(data[i][9]) || 0;
    const gp = Number(data[i][10]) || 0;
    const ga = Number(data[i][11]) || 0;

    const total = Number(data[i][14]) || 0;
    const present = Number(data[i][15]) || 0;
    const absent = Number(data[i][16]) || 0;


    results.push({

      className: className,

      boysTotal: bt,
      boysPresent: bp,
      boysAbsent: ba,

      boysPresentPercentage:
        bt > 0 ? bp / bt * 100 : 0,

      boysAbsentPercentage:
        bt > 0 ? ba / bt * 100 : 0,

      girlsTotal: gt,
      girlsPresent: gp,
      girlsAbsent: ga,

      girlsPresentPercentage:
        gt > 0 ? gp / gt * 100 : 0,

      girlsAbsentPercentage:
        gt > 0 ? ga / gt * 100 : 0,

      total: total,
      present: present,
      absent: absent,

      percentage:
        total > 0
          ? present / total * 100
          : 0,

      absencePercentage:
        total > 0
          ? absent / total * 100
          : 0

    });


    totalStudents += total;
    totalPresent += present;
    totalAbsent += absent;

    boysTotal += bt;
    boysPresent += bp;
    boysAbsent += ba;

    girlsTotal += gt;
    girlsPresent += gp;
    girlsAbsent += ga;

  }


  return {

    rows: results,

    summary: {

      totalStudents: totalStudents,

      totalPresent: totalPresent,

      totalAbsent: totalAbsent,

      attendancePercentage:
        totalStudents > 0
          ? totalPresent / totalStudents * 100
          : 0,

      absencePercentage:
        totalStudents > 0
          ? totalAbsent / totalStudents * 100
          : 0,

      boysTotal: boysTotal,
      boysPresent: boysPresent,
      boysAbsent: boysAbsent,

      boysPresentPercentage:
        boysTotal > 0
          ? boysPresent / boysTotal * 100
          : 0,

      boysAbsentPercentage:
        boysTotal > 0
          ? boysAbsent / boysTotal * 100
          : 0,

      girlsTotal: girlsTotal,
      girlsPresent: girlsPresent,
      girlsAbsent: girlsAbsent,

      girlsPresentPercentage:
        girlsTotal > 0
          ? girlsPresent / girlsTotal * 100
          : 0,

      girlsAbsentPercentage:
        girlsTotal > 0
          ? girlsAbsent / girlsTotal * 100
          : 0

    }

  };
}


/* =========================================================
   ATTENDANCE HISTORY
========================================================= */

function getAttendanceHistory(
  token,
  startDate,
  endDate
) {

  requireAdmin(token);

  const sheet =
    SPREADSHEET.getSheetByName(
      SHEET_NAMES.ATTENDANCE
    );

  if (!sheet) {
    throw new Error(
      'ATTENDANCE sheet could not be found.'
    );
  }

  const data =
    sheet.getDataRange().getValues();

  const results = [];


  for (let i = 1; i < data.length; i++) {

    const date =
      normalizeDate(data[i][1]);

    if (
      startDate &&
      date < startDate
    ) {
      continue;
    }

    if (
      endDate &&
      date > endDate
    ) {
      continue;
    }


    results.push({

      date: date,

      staff:
        String(data[i][2] || ''),

      className:
        String(data[i][3] || ''),

      boysTotal:
        Number(data[i][4]) || 0,

      boysPresent:
        Number(data[i][5]) || 0,

      boysAbsent:
        Number(data[i][6]) || 0,

      girlsTotal:
        Number(data[i][9]) || 0,

      girlsPresent:
        Number(data[i][10]) || 0,

      girlsAbsent:
        Number(data[i][11]) || 0,

      total:
        Number(data[i][14]) || 0,

      present:
        Number(data[i][15]) || 0,

      absent:
        Number(data[i][16]) || 0,

      percentage:
        Number(data[i][17]) || 0

    });

  }


  results.sort(
    (a, b) =>
      b.date.localeCompare(a.date)
  );


  return results;
}


/* =========================================================
   ADMIN: ATTENDANCE RECORD MANAGEMENT (EDIT / DELETE)
========================================================= */

// Stable text form of the Timestamp cell (column A).
function attendanceStamp_(value) {
  if (value instanceof Date) {
    return String(value.getTime());
  }
  return String(value == null ? '' : value).trim();
}


/**
 * Retrieve attendance records for one class (admin only).
 *
 * Each record carries the sheet row number plus identity fields
 * (stamp, date, className). The edit/delete functions re-verify
 * these before touching the sheet, so a row that has moved is
 * never modified by mistake.
 */
function getClassAttendanceRecords(
  token,
  className,
  startDate,
  endDate
) {

  requireAdmin(token);

  className = String(className || '').trim();
  startDate = String(startDate || '').trim();
  endDate = String(endDate || '').trim();

  if (!className) {
    throw new Error('Please select a class.');
  }

  const sheet = SPREADSHEET.getSheetByName(
    SHEET_NAMES.ATTENDANCE
  );

  if (!sheet) {
    throw new Error(
      'ATTENDANCE sheet could not be found.'
    );
  }

  const lastRow = sheet.getLastRow();

  if (lastRow < 2) {
    return [];
  }

  const data = sheet.getRange(
    2, 1, lastRow - 1, ATTENDANCE_COLS
  ).getValues();

  const results = [];

  for (let i = 0; i < data.length; i++) {

    const row = data[i];

    const recordDate = normalizeDate(row[1]);
    const recordClass = String(row[3] || '').trim();

    if (recordClass !== className) {
      continue;
    }

    if (startDate && recordDate < startDate) {
      continue;
    }

    if (endDate && recordDate > endDate) {
      continue;
    }

    results.push({

      // Actual spreadsheet row number (admin operations only).
      rowNumber: i + 2,

      // Identity check value for safe edit / delete.
      stamp: attendanceStamp_(row[0]),

      date: recordDate,
      staff: String(row[2] || ''),
      className: recordClass,

      boysTotal: Number(row[4]) || 0,
      boysPresent: Number(row[5]) || 0,
      boysAbsent: Number(row[6]) || 0,

      girlsTotal: Number(row[9]) || 0,
      girlsPresent: Number(row[10]) || 0,
      girlsAbsent: Number(row[11]) || 0,

      total: Number(row[14]) || 0,
      present: Number(row[15]) || 0,
      absent: Number(row[16]) || 0,

      percentage: Number(row[17]) || 0

    });

  }

  results.sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  return results;
}


// Parse a whole-number count supplied by the browser.
function parseCount_(value, label) {

  if (value === null || value === undefined || String(value).trim() === '') {
    throw new Error(label + ' is required.');
  }

  const n = Number(value);

  if (!Number.isFinite(n) || !Number.isInteger(n)) {
    throw new Error(label + ' must be a whole number.');
  }

  if (n < 0) {
    throw new Error(label + ' cannot be negative.');
  }

  return n;
}


// Validate a YYYY-MM-DD attendance date (same rules as submitAttendance).
function validateAttendanceDate_(date) {

  if (!date) {
    throw new Error('Please select a date.');
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Invalid date format. Please select a valid date.');
  }

  const parsed = new Date(date + 'T00:00:00Z');

  if (
    isNaN(parsed.getTime()) ||
    Utilities.formatDate(parsed, 'UTC', 'yyyy-MM-dd') !== date
  ) {
    throw new Error('The selected date is not a valid calendar date.');
  }

  const today = Utilities.formatDate(
    new Date(),
    Session.getScriptTimeZone(),
    'yyyy-MM-dd'
  );

  if (date > today) {
    throw new Error(
      'Future attendance dates are not allowed. Please select today or an earlier date.'
    );
  }
}


/**
 * Confirm that the row still holds the record the administrator saw.
 * Must be called while holding the script lock.
 * Returns the row's current values.
 */
function verifyAttendanceRow_(sheet, target) {

  if (!target || typeof target !== 'object') {
    throw new Error('The attendance record could not be identified. Please reload the records.');
  }

  const rowNumber = Number(target.rowNumber);

  if (!Number.isInteger(rowNumber) || rowNumber < 2) {
    throw new Error('The attendance record could not be identified. Please reload the records.');
  }

  if (rowNumber > sheet.getLastRow()) {
    throw new Error('This attendance record no longer exists. Please reload the records.');
  }

  const row = sheet.getRange(rowNumber, 1, 1, ATTENDANCE_COLS).getValues()[0];

  const stampMatches =
    attendanceStamp_(row[0]) === String(target.stamp == null ? '' : target.stamp).trim();

  const dateMatches =
    normalizeDate(row[1]) === String(target.date || '').trim();

  const classMatches =
    String(row[3] || '').trim() === String(target.className || '').trim();

  if (!stampMatches || !dateMatches || !classMatches) {
    throw new Error(
      'This record has changed or moved since it was loaded. ' +
      'Please reload the records and try again.'
    );
  }

  return row;
}


/**
 * ADMIN ONLY — correct an existing attendance record.
 *
 * update = {
 *   rowNumber, stamp, originalDate, originalClassName,   // identity
 *   date, className,                                     // new values
 *   boysTotal, boysPresent, girlsTotal, girlsPresent
 * }
 * All derived values are recalculated here; browser totals are ignored.
 * The original Timestamp and Staff columns are left untouched.
 */
function updateAttendanceRecord(token, update) {

  requireAdmin(token);

  if (!update || typeof update !== 'object') {
    throw new Error('Attendance information was not received.');
  }

  const date = String(update.date || '').trim();
  const className = String(update.className || '').trim();

  validateAttendanceDate_(date);

  if (!className) {
    throw new Error('Please select a class.');
  }

  const boysTotal = parseCount_(update.boysTotal, 'Boys total');
  const boysPresent = parseCount_(update.boysPresent, 'Boys present');
  const girlsTotal = parseCount_(update.girlsTotal, 'Girls total');
  const girlsPresent = parseCount_(update.girlsPresent, 'Girls present');

  if (boysPresent > boysTotal) {
    throw new Error('Boys present cannot be greater than boys total.');
  }

  if (girlsPresent > girlsTotal) {
    throw new Error('Girls present cannot be greater than girls total.');
  }

  if (boysTotal + girlsTotal <= 0) {
    throw new Error('The class must have at least one student.');
  }

  const boysAbsent = boysTotal - boysPresent;
  const girlsAbsent = girlsTotal - girlsPresent;

  // If the browser also sent absent figures, they must agree.
  if (
    update.boysAbsent !== undefined && update.boysAbsent !== null &&
    String(update.boysAbsent).trim() !== '' &&
    Number(update.boysAbsent) !== boysAbsent
  ) {
    throw new Error('Boys present plus boys absent must equal boys total.');
  }

  if (
    update.girlsAbsent !== undefined && update.girlsAbsent !== null &&
    String(update.girlsAbsent).trim() !== '' &&
    Number(update.girlsAbsent) !== girlsAbsent
  ) {
    throw new Error('Girls present plus girls absent must equal girls total.');
  }

  const totalStudents = boysTotal + girlsTotal;
  const totalPresent = boysPresent + girlsPresent;
  const totalAbsent = boysAbsent + girlsAbsent;

  const attendancePercentage = totalPresent / totalStudents * 100;
  const absencePercentage = totalAbsent / totalStudents * 100;

  const boysPresentPercentage = boysTotal > 0 ? boysPresent / boysTotal * 100 : 0;
  const boysAbsentPercentage = boysTotal > 0 ? boysAbsent / boysTotal * 100 : 0;
  const girlsPresentPercentage = girlsTotal > 0 ? girlsPresent / girlsTotal * 100 : 0;
  const girlsAbsentPercentage = girlsTotal > 0 ? girlsAbsent / girlsTotal * 100 : 0;

  const sheet = SPREADSHEET.getSheetByName(SHEET_NAMES.ATTENDANCE);

  if (!sheet) {
    throw new Error('ATTENDANCE sheet could not be found.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {

    const target = {
      rowNumber: update.rowNumber,
      stamp: update.stamp,
      date: update.originalDate,
      className: update.originalClassName
    };

    const currentRow = verifyAttendanceRow_(sheet, target);
    const rowNumber = Number(update.rowNumber);

    const originalClass = String(currentRow[3] || '').trim();

    // A class may only be changed to an ACTIVE class. A record that stays
    // in its existing class (even one since made inactive) may be corrected.
    if (className !== originalClass && !classExists(className)) {
      throw new Error('The selected class does not exist or is not active.');
    }

    // One official record per class per date (same rule as submission).
    const lastRow = sheet.getLastRow();

    if (lastRow >= 2) {
      const keys = sheet.getRange(2, 2, lastRow - 1, 3).getValues(); // B..D

      for (let i = 0; i < keys.length; i++) {

        if (i + 2 === rowNumber) {
          continue;
        }

        if (
          normalizeDate(keys[i][0]) === date &&
          String(keys[i][2] || '').trim() === className
        ) {
          throw new Error(
            'Attendance for ' + className + ' already exists on ' + date +
            '. A class can only have one record per date.'
          );
        }
      }
    }

    sheet.getRange(rowNumber, 2).setValue(date);
    sheet.getRange(rowNumber, 4).setValue(className);

    sheet.getRange(rowNumber, 5, 1, 15).setValues([[
      boysTotal,
      boysPresent,
      boysAbsent,
      boysPresentPercentage,
      boysAbsentPercentage,

      girlsTotal,
      girlsPresent,
      girlsAbsent,
      girlsPresentPercentage,
      girlsAbsentPercentage,

      totalStudents,
      totalPresent,
      totalAbsent,

      attendancePercentage,
      absencePercentage
    ]]);

    SpreadsheetApp.flush();
    bumpAttendanceRev_();
    logActivity_(token, 'ATTENDANCE_EDITED', className + ' \u00b7 ' + date);

  } finally {
    lock.releaseLock();
  }

  return {
    success: true,
    message: 'Attendance record updated successfully.'
  };
}


/**
 * ADMIN ONLY — delete one attendance record.
 *
 * target = { rowNumber, stamp, date, className }
 */
function deleteAttendanceRecord(token, target) {

  requireAdmin(token);

  if (!target || typeof target !== 'object') {
    throw new Error('The attendance record could not be identified. Please reload the records.');
  }

  const sheet = SPREADSHEET.getSheetByName(SHEET_NAMES.ATTENDANCE);

  if (!sheet) {
    throw new Error('ATTENDANCE sheet could not be found.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {

    verifyAttendanceRow_(sheet, target);

    sheet.deleteRow(Number(target.rowNumber));

    SpreadsheetApp.flush();
    bumpAttendanceRev_();
    logActivity_(
      token,
      'ATTENDANCE_DELETED',
      String(target.className || '') + ' \u00b7 ' + String(target.date || '')
    );

  } finally {
    lock.releaseLock();
  }

  return {
    success: true,
    message: 'Attendance record deleted successfully.'
  };
}


/* =========================================================
   ACTIVITY LOG + NOTIFICATIONS (read-only feeds for the UI)
========================================================= */

// Display name of the session owner (no sheet lookup; best effort).
function actorOf_(token) {
  try {
    const raw = CacheService.getScriptCache().get('SESSION_' + token);
    return raw ? String(JSON.parse(raw).username || '') : '';
  } catch (e) {
    return '';
  }
}

// Stops spreadsheet formula execution of untrusted text.
function safeCell_(value) {
  const text = String(value == null ? '' : value).slice(0, 200);
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

/**
 * Append one line to the ACTIVITY_LOG sheet.
 * Never throws: a logging problem must not break the real operation.
 */
function logActivity_(token, action, detail) {
  try {
    let sheet = SPREADSHEET.getSheetByName(ACTIVITY_SHEET);

    if (!sheet) {
      sheet = SPREADSHEET.insertSheet(ACTIVITY_SHEET);
      sheet.appendRow(['Time', 'User', 'Action', 'Detail']);
    }

    sheet.appendRow([
      new Date(),
      safeCell_(actorOf_(token)),
      String(action),
      safeCell_(detail)
    ]);

    // Keep the log small.
    if (sheet.getLastRow() > 1200) {
      sheet.deleteRows(2, 200);
    }
  } catch (e) {
    // Intentionally ignored.
  }
}


/**
 * ADMIN ONLY — recent system activity, newest first.
 * Combines recorded admin actions with attendance submissions
 * read directly from the ATTENDANCE sheet.
 */
function getRecentActivity(token, limit) {

  requireAdmin(token);

  limit = Math.max(1, Math.min(Number(limit) || 20, 50));

  const out = [];

  const log = SPREADSHEET.getSheetByName(ACTIVITY_SHEET);

  if (log && log.getLastRow() >= 2) {
    const n = Math.min(log.getLastRow() - 1, 60);
    const rows = log.getRange(log.getLastRow() - n + 1, 1, n, 4).getValues();

    rows.forEach(function (r) {
      const t = r[0] instanceof Date ? r[0].getTime() : Date.parse(r[0]);
      if (!t) return;

      out.push({
        id: 'L|' + t + '|' + r[2] + '|' + r[3],
        time: t,
        action: String(r[2] || ''),
        user: String(r[1] || ''),
        detail: String(r[3] || '')
      });
    });
  }

  const att = SPREADSHEET.getSheetByName(SHEET_NAMES.ATTENDANCE);

  if (att && att.getLastRow() >= 2) {
    const n = Math.min(att.getLastRow() - 1, 60);
    const rows = att.getRange(att.getLastRow() - n + 1, 1, n, 4).getValues();

    rows.forEach(function (r) {
      const t = r[0] instanceof Date ? r[0].getTime() : Date.parse(r[0]);
      if (!t) return;

      const cls = String(r[3] || '').trim();
      const date = normalizeDate(r[1]);

      out.push({
        id: 'S|' + t + '|' + cls + '|' + date,
        time: t,
        action: 'ATTENDANCE_SUBMITTED',
        user: String(r[2] || ''),
        detail: cls + ' \u00b7 ' + date
      });
    });
  }

  out.sort(function (a, b) { return b.time - a.time; });

  return out.slice(0, limit);
}


/**
 * STAFF or ADMIN — data for the logged-in user's notifications.
 *   recent  : the user's own latest submissions
 *   pending : active classes with no attendance recorded today
 */
function getMyNotifications(token) {

  const session = requireStaff(token);

  const today = Utilities.formatDate(
    new Date(),
    Session.getScriptTimeZone(),
    'yyyy-MM-dd'
  );

  const submittedToday = {};
  const mine = [];

  const att = SPREADSHEET.getSheetByName(SHEET_NAMES.ATTENDANCE);

  if (att && att.getLastRow() >= 2) {
    const rows = att.getRange(2, 1, att.getLastRow() - 1, 4).getValues();

    rows.forEach(function (r) {
      const date = normalizeDate(r[1]);
      const cls = String(r[3] || '').trim();

      if (date === today) {
        submittedToday[cls] = true;
      }

      if (String(r[2] || '').trim() === session.username) {
        const t = r[0] instanceof Date ? r[0].getTime() : Date.parse(r[0]);
        if (t) {
          mine.push({
            id: 'S|' + t + '|' + cls + '|' + date,
            time: t,
            className: cls,
            date: date
          });
        }
      }
    });
  }

  mine.sort(function (a, b) { return b.time - a.time; });

  const pending = [];
  const cls = SPREADSHEET.getSheetByName(SHEET_NAMES.CLASSES);

  if (cls && cls.getLastRow() >= 2) {
    cls.getRange(2, 1, cls.getLastRow() - 1, 2).getValues().forEach(function (r) {
      const name = String(r[0] || '').trim();
      const status = String(r[1] || 'ACTIVE').trim().toUpperCase();

      if (name && status !== 'INACTIVE' && !submittedToday[name]) {
        pending.push(name);
      }
    });
  }

  return {
    today: today,
    recent: mine.slice(0, 8),
    pending: pending
  };
}


/* =========================================================
   REPORT DATA
========================================================= */

function getReportData(
  token,
  startDate,
  endDate,
  classFilter
) {

  requireAdmin(token);

  startDate =
    String(startDate || '').trim();

  endDate =
    String(endDate || '').trim();

  classFilter =
    String(classFilter || 'ALL').trim();


  const sheet =
    SPREADSHEET.getSheetByName(
      SHEET_NAMES.ATTENDANCE
    );

  if (!sheet) {
    throw new Error(
      'ATTENDANCE sheet could not be found.'
    );
  }


  const data =
    sheet.getDataRange().getValues();


  const rows = [];


  let totalStudents = 0;
  let totalPresent = 0;
  let totalAbsent = 0;

  let boysTotal = 0;
  let boysPresent = 0;
  let boysAbsent = 0;

  let girlsTotal = 0;
  let girlsPresent = 0;
  let girlsAbsent = 0;


  for (let i = 1; i < data.length; i++) {

    const date =
      normalizeDate(data[i][1]);

    const className =
      String(data[i][3] || '').trim();


    if (
      startDate &&
      date < startDate
    ) continue;


    if (
      endDate &&
      date > endDate
    ) continue;


    if (
      classFilter !== 'ALL' &&
      className !== classFilter
    ) continue;


    const bt = Number(data[i][4]) || 0;
    const bp = Number(data[i][5]) || 0;
    const ba = Number(data[i][6]) || 0;

    const gt = Number(data[i][9]) || 0;
    const gp = Number(data[i][10]) || 0;
    const ga = Number(data[i][11]) || 0;

    const total = Number(data[i][14]) || 0;
    const present = Number(data[i][15]) || 0;
    const absent = Number(data[i][16]) || 0;


    rows.push({

      date: date,

      staff:
        String(data[i][2] || ''),

      className: className,

      boysTotal: bt,
      boysPresent: bp,
      boysAbsent: ba,

      boysPresentPercentage:
        bt > 0 ? bp / bt * 100 : 0,

      girlsTotal: gt,
      girlsPresent: gp,
      girlsAbsent: ga,

      girlsPresentPercentage:
        gt > 0 ? gp / gt * 100 : 0,

      total: total,
      present: present,
      absent: absent,

      percentage:
        total > 0
          ? present / total * 100
          : 0

    });


    totalStudents += total;
    totalPresent += present;
    totalAbsent += absent;

    boysTotal += bt;
    boysPresent += bp;
    boysAbsent += ba;

    girlsTotal += gt;
    girlsPresent += gp;
    girlsAbsent += ga;

  }


  rows.sort(
    (a, b) =>
      b.date.localeCompare(a.date)
  );


  return {

    rows: rows,

    summary: {

      totalStudents:
        totalStudents,

      totalPresent:
        totalPresent,

      totalAbsent:
        totalAbsent,

      attendancePercentage:
        totalStudents > 0
          ? totalPresent / totalStudents * 100
          : 0,

      absencePercentage:
        totalStudents > 0
          ? totalAbsent / totalStudents * 100
          : 0,


      boysTotal:
        boysTotal,

      boysPresent:
        boysPresent,

      boysAbsent:
        boysAbsent,

      boysPresentPercentage:
        boysTotal > 0
          ? boysPresent / boysTotal * 100
          : 0,


      girlsTotal:
        girlsTotal,

      girlsPresent:
        girlsPresent,

      girlsAbsent:
        girlsAbsent,

      girlsPresentPercentage:
        girlsTotal > 0
          ? girlsPresent / girlsTotal * 100
          : 0

    }

  };
}


/* =========================================================
   ATTENDANCE MONITORING
========================================================= */

function getAttendanceMonitoring(
  token,
  date
) {

  requireAdmin(token);

  date =
    String(date || '').trim();


  if (!date) {
    throw new Error(
      'Please select a monitoring date.'
    );
  }


  const attendanceSheet =
    SPREADSHEET.getSheetByName(
      SHEET_NAMES.ATTENDANCE
    );


  const classesSheet =
    SPREADSHEET.getSheetByName(
      SHEET_NAMES.CLASSES
    );


  const usersSheet =
    SPREADSHEET.getSheetByName(
      SHEET_NAMES.USERS
    );


  if (!attendanceSheet) {
    throw new Error(
      'ATTENDANCE sheet could not be found.'
    );
  }


  if (!classesSheet) {
    throw new Error(
      'CLASSES sheet could not be found.'
    );
  }


  if (!usersSheet) {
    throw new Error(
      'USERS sheet could not be found.'
    );
  }


  /* -------------------------------------------------------
     CLASSES
  ------------------------------------------------------- */

  const classData =
    classesSheet
      .getDataRange()
      .getValues();


  const classes =
    classData
      .slice(1)
      .map(
        row =>
          String(
            row[0] || ''
          ).trim()
      )
      .filter(
        name =>
          name !== ''
      );


  /* -------------------------------------------------------
     ACTIVE STAFF
  ------------------------------------------------------- */

  const userData =
    usersSheet
      .getDataRange()
      .getValues();


  const staff = [];


  for (
    let i = 1;
    i < userData.length;
    i++
  ) {

    const username =
      String(
        userData[i][0] || ''
      ).trim();


    const role =
      String(
        userData[i][3] || ''
      )
      .trim()
      .toUpperCase();


    const status =
      String(
        userData[i][4] || ''
      )
      .trim()
      .toUpperCase();


    if (
      role === 'STAFF' &&
      status === 'ACTIVE'
    ) {

      staff.push({
        username: username
      });

    }

  }


  /* -------------------------------------------------------
     ATTENDANCE RECORDS FOR DATE
  ------------------------------------------------------- */

  const attendanceData =
    attendanceSheet
      .getDataRange()
      .getValues();


  const records = [];


  for (
    let i = 1;
    i < attendanceData.length;
    i++
  ) {

    const rowDate =
      normalizeDate(
        attendanceData[i][1]
      );


    if (
      rowDate !== date
    ) {
      continue;
    }


    records.push({

      staff:
        String(
          attendanceData[i][2] || ''
        ).trim(),

      className:
        String(
          attendanceData[i][3] || ''
        ).trim(),

      timestamp:
        attendanceData[i][0]

    });

  }


  /* -------------------------------------------------------
     CLASS MONITORING
  ------------------------------------------------------- */

  const classMonitoring = [];


  let submittedClasses = 0;
  let missingClasses = 0;


  classes.forEach(
    function(className) {

      const classRecords =
        records.filter(
          record =>
            record.className ===
            className
        );


      const submittingStaff =
        [
          ...new Set(
            classRecords.map(
              record =>
                record.staff
            )
          )
        ];


      const submitted =
        classRecords.length > 0;


      if (submitted) {
        submittedClasses++;
      } else {
        missingClasses++;
      }


      classMonitoring.push({

        className:
          className,

        status:
          submitted
            ? 'SUBMITTED'
            : 'MISSING',

        submittedBy:
          submittingStaff,

        submissionCount:
          classRecords.length

      });

    }
  );


  /* -------------------------------------------------------
     STAFF MONITORING
  ------------------------------------------------------- */

  const staffMonitoring = [];


  let staffWithSubmissions = 0;
  let staffWithoutSubmissions = 0;


  staff.forEach(
    function(person) {

      const personRecords =
        records.filter(
          record =>
            record.staff ===
            person.username
        );


      const classesSubmitted =
        [
          ...new Set(
            personRecords.map(
              record =>
                record.className
            )
          )
        ];


      const hasSubmitted =
        personRecords.length > 0;


      if (hasSubmitted) {
        staffWithSubmissions++;
      } else {
        staffWithoutSubmissions++;
      }


      let lastSubmission = '';


      if (
        personRecords.length > 0
      ) {

        const timestamps =
          personRecords
            .map(
              record =>
                record.timestamp
            )
            .filter(
              value =>
                value
            );


        if (
          timestamps.length > 0
        ) {

          const latest =
            new Date(
              Math.max(
                ...timestamps.map(
                  value =>
                    new Date(
                      value
                    ).getTime()
                )
              )
            );


          lastSubmission =
            Utilities.formatDate(
              latest,
              Session.getScriptTimeZone(),
              'yyyy-MM-dd HH:mm'
            );

        }

      }


      staffMonitoring.push({

        username:
          person.username,

        status:
          hasSubmitted
            ? 'SUBMITTED'
            : 'NO SUBMISSION',

        submissionCount:
          personRecords.length,

        classesSubmitted:
          classesSubmitted,

        lastSubmission:
          lastSubmission

      });

    }
  );


  return {

    date: date,

    summary: {

      totalClasses:
        classes.length,

      submittedClasses:
        submittedClasses,

      missingClasses:
        missingClasses,

      totalStaff:
        staff.length,

      staffWithSubmissions:
        staffWithSubmissions,

      staffWithoutSubmissions:
        staffWithoutSubmissions,

      totalSubmissions:
        records.length

    },

    classes:
      classMonitoring,

    staff:
      staffMonitoring

  };
}


/* =========================================================
   DATE NORMALIZATION
========================================================= */

function normalizeDate(value) {

  if (value instanceof Date) {

    return Utilities.formatDate(
      value,
      Session.getScriptTimeZone(),
      'yyyy-MM-dd'
    );

  }

  return String(
    value || ''
  ).trim();
}

/* =========================================================
   OSCAR
   Everything for Oscar (askOscar, his data helpers and the new
   intents) now lives in OscarPlus.gs, next to OscarLibrary.gs.
   Nothing Oscar-related remains in this file.
========================================================= */