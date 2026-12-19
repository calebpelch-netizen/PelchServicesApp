/**
 * Pelch Services shop inventory: Google Apps Script back end.
 *
 * The Google Sheet this script is attached to is the shared save file:
 *   Parts       one row per part (edit it by hand if you like)
 *   Categories  category names, colours and display order
 *   Activity    who changed what, and when
 *
 * The tabs are created and filled with the shop list the first time the
 * app is opened. See SETUP.md for how to deploy it.
 */

const PARTS = 'Parts';
const CATS = 'Categories';
const LOG = 'Activity';
const PART_HEAD = ['ID', 'Category', 'Part', 'Status', 'Ordered on', 'On hand', 'Reorder at', 'Note', 'Updated', 'Updated by'];
const ST = { ok: 'Have', need: 'Need', ordered: 'Ordered' };
const ST_BACK = { have: 'ok', need: 'need', ordered: 'ordered' };
const DEFAULT_COLOR = '#6b7a86';
const SEED_DATE = '2026-10-16';
const DEFAULT_LATE_DAYS = 14;

const SEED_CATS = [
  ['Gas pipe, 1/2" fittings', '#e2a400'],
  ['Electrical fittings', '#c81f27'],
  ['PVC 2" fittings', '#8a96a1'],
  ['PVC 3/4" fittings', '#5d6b77'],
  ['Water heater accessories', '#c4762f'],
  ['Miscellaneous', '#1d66c4']
];
// "|o" = ordered on SEED_DATE, "|n" = need
const SEED_PARTS = [
  ['Caps', 'Tees|o', 'Unions|o', '90s', 'Couplings|o', 'Nipple, close', 'Nipple, 1"', 'Nipple, 1 1/2"', 'Nipple, 2"', 'Nipple, 2 1/2"', 'Nipple, 3"', 'Nipple, 3 1/2"|o', 'Nipple, 4"', 'Nipple, 4 1/2"', 'Nipple, 5"', 'Nipple, 5 1/2"', 'Nipple, 6"', 'Nipple, 8"|o', 'Nipple, 10"', 'Nipple, 12"', 'Gas valve|o'],
  ['Combo plug/switch', 'Switches', 'Single gang box|o', 'Double gang box', 'Red wire nuts', 'Orange wire nuts', 'Blue wire nuts|o', 'Straight connectors|o', '90 connectors', '3/8 one hole strap', 'Switch covers', 'Plug covers|o', 'Blank covers|o'],
  ['90s', '45s', 'St 90s', 'St 45s', 'Pipe', 'J hooks|o'],
  ['90s', '45s', 'St 90s', 'Tees', 'Couplings', 'Male adapters', 'Pipe'],
  ['3/4 valve|o', '3/4 straight', '1/2 x 3/4 valve', '1/2 x 3/4 straight|o', 'Pans'],
  ['Thumb gum', 'Silicone', 'Disconnects|n', 'Whips|n', 'Zip ties', '2" hole straps|o', '3/4 hole straps', 'Furnace pads|o', 'Power bar', 'Braided line|n', 'Filter covers|n', 'Copper AC fittings', 'CPVC male adapters|o']
];

/* ---------- web app ---------- */

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Shop inventory')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ---------- setup ---------- */

/** Creates and fills any missing tab. Safe to run again: it never touches a tab that exists. */
function setup() {
  const ss = book_();
  const now = new Date();

  if (!ss.getSheetByName(CATS)) {
    const c = ss.insertSheet(CATS);
    c.getRange(1, 1, 1, 2).setValues([['Category', 'Color']]).setFontWeight('bold');
    c.getRange(2, 1, SEED_CATS.length, 2).setValues(SEED_CATS);
    c.setFrozenRows(1);
  }

  if (!ss.getSheetByName(PARTS)) {
    const p = ss.insertSheet(PARTS, 0);
    p.getRange(1, 1, 1, PART_HEAD.length).setValues([PART_HEAD]).setFontWeight('bold');
    p.setFrozenRows(1);
    p.getRange('E:E').setNumberFormat('@'); // keep "Ordered on" as plain yyyy-mm-dd text
    const rows = [];
    SEED_CATS.forEach(function (cat, ci) {
      SEED_PARTS[ci].forEach(function (raw, i) {
        const bits = raw.split('|');
        const s = bits[1] === 'o' ? 'ordered' : bits[1] === 'n' ? 'need' : 'ok';
        rows.push(['p' + ci + '-' + i, cat[0], bits[0], ST[s], s === 'ordered' ? SEED_DATE : '', '', '', '', now, 'Shop notes']);
      });
    });
    p.getRange(2, 1, rows.length, PART_HEAD.length).setValues(rows);
    p.autoResizeColumns(1, PART_HEAD.length);
  }

  if (!ss.getSheetByName(LOG)) {
    const l = ss.insertSheet(LOG);
    l.getRange(1, 1, 1, 3).setValues([['Time', 'Who', 'What']]).setFontWeight('bold');
    l.setFrozenRows(1);
    l.appendRow([now, 'Setup', 'Started from the shop notes list']);
  }

  const blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
}

/* ---------- reads ---------- */

function getData() {
  const ss = book_();
  if (!ss.getSheetByName(PARTS) || !ss.getSheetByName(CATS) || !ss.getSheetByName(LOG)) {
    withLock_(setup);
  }
  const tz = ss.getSpreadsheetTimeZone();

  const cats = ss.getSheetByName(CATS).getDataRange().getValues().slice(1)
    .filter(function (r) { return String(r[0]).trim() !== ''; })
    .map(function (r) { return { name: String(r[0]).trim(), color: cleanColor_(r[1]) }; });

  const sh = ss.getSheetByName(PARTS);
  const values = sh.getDataRange().getValues();
  const items = [];
  const missingIds = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (String(r[2]).trim() === '') continue; // no part name: skip blank rows
    let id = String(r[0]).trim();
    if (!id) { id = newId_(); missingIds.push([i + 1, id]); } // row typed in by hand
    const cat = String(r[1]).trim() || 'Uncategorized';
    items.push({
      id: id,
      cat: cat,
      name: String(r[2]).trim(),
      status: ST_BACK[String(r[3]).trim().toLowerCase()] || 'ok',
      date: dateText_(r[4], tz),
      qty: numOrNull_(r[5]),
      min: numOrNull_(r[6]),
      note: String(r[7]).trim()
    });
    if (!cats.some(function (c) { return c.name === cat; })) cats.push({ name: cat, color: DEFAULT_COLOR });
  }
  if (missingIds.length) {
    withLock_(function () {
      missingIds.forEach(function (m) {
        if (String(sh.getRange(m[0], 1).getValue()).trim() === '') sh.getRange(m[0], 1).setValue(m[1]);
      });
    });
  }

  const ls = ss.getSheetByName(LOG);
  const n = ls.getLastRow();
  const take = Math.min(30, n - 1);
  const log = take > 0 ? ls.getRange(n - take + 1, 1, take, 3).getValues().reverse().map(function (r) {
    const t = r[0] instanceof Date ? r[0].getTime() : Date.parse(r[0]) || 0;
    return { t: t, who: String(r[1]), m: String(r[2]) };
  }) : [];

  return { cats: cats, items: items, log: log, lateDays: lateDays_(), at: Date.now() };
}

/* ---------- writes (each returns fresh data) ---------- */

/** Sets the status of one or more parts. "ordered" stamps today's date. */
function setStatus(ids, status, who) {
  if (!ST[status]) throw new Error('Unknown status');
  if (!Array.isArray(ids)) ids = [ids];
  withLock_(function () {
    const sh = sheet_(PARTS);
    const rows = rowMap_(sh);
    const date = status === 'ordered' ? today_() : '';
    const names = [];
    ids.forEach(function (id) {
      const row = rows[String(id)];
      if (!row) return;
      sh.getRange(row, 4, 1, 2).setValues([[ST[status], date]]);
      sh.getRange(row, 9, 1, 2).setValues([[new Date(), who_(who)]]);
      names.push(sh.getRange(row, 3).getValue());
    });
    if (names.length === 1) log_(who, names[0] + ': ' + ST[status].toLowerCase());
    else if (names.length > 1) log_(who, 'Marked ' + names.length + ' parts ' + ST[status].toLowerCase());
  });
  return getData();
}

/** Adds a part, or updates it when its id is already in the sheet. */
function saveItem(item, who) {
  const it = cleanItem_(item);
  withLock_(function () {
    const existed = upsert_(it, who);
    ensureCat_(it.cat);
    log_(who, (existed ? 'Updated ' : 'Added ') + it.name);
  });
  return getData();
}

function deleteItem(id, who) {
  withLock_(function () {
    const sh = sheet_(PARTS);
    const row = rowMap_(sh)[String(id)];
    if (!row) return;
    const name = sh.getRange(row, 3).getValue();
    sh.deleteRow(row);
    log_(who, 'Deleted ' + name);
  });
  return getData();
}

/** Undo: puts parts back as they were and removes parts that were just added. */
function restore(items, removeIds, who) {
  withLock_(function () {
    (items || []).forEach(function (raw) {
      const it = cleanItem_(raw);
      upsert_(it, who);
      ensureCat_(it.cat);
    });
    if (removeIds && removeIds.length) {
      const sh = sheet_(PARTS);
      const map = rowMap_(sh);
      removeIds.map(function (id) { return map[String(id)]; })
        .filter(Boolean)
        .sort(function (a, b) { return b - a; })
        .forEach(function (row) { sh.deleteRow(row); });
    }
    log_(who, 'Undid the last change');
  });
  return getData();
}

/* ---------- settings ---------- */
/*
 * Which Google Sheet the app saves to. A sheet linked on the Settings screen wins;
 * otherwise the sheet this script is attached to (Extensions -> Apps Script).
 * Shared settings are protected by an admin PIN, chosen the first time someone
 * links a sheet or saves settings. To reset a forgotten PIN, open the script's
 * Project Settings -> Script Properties and delete ADMIN_PIN.
 */

let book;
function book_() {
  if (book) return book;
  const id = props_().getProperty('SHEET_ID');
  if (id) {
    try { book = SpreadsheetApp.openById(id); } catch (e) {
      throw new Error('Can\'t open the linked Google Sheet. It may have been deleted, or the account that deployed the app lost access. Link a sheet again in Settings.');
    }
    return book;
  }
  book = SpreadsheetApp.getActiveSpreadsheet();
  if (!book) throw new Error('NO_SHEET');
  return book;
}

function props_() {
  return PropertiesService.getScriptProperties();
}

function lateDays_() {
  const n = Number(props_().getProperty('LATE_DAYS'));
  return n >= 1 && n <= 365 ? Math.round(n) : DEFAULT_LATE_DAYS;
}

function getSettings() {
  const p = props_();
  const out = { source: 'none', name: '', url: '', lateDays: lateDays_(), hasPin: !!p.getProperty('ADMIN_PIN'), error: '' };
  try {
    const ss = book_();
    out.source = p.getProperty('SHEET_ID') ? 'linked' : 'attached';
    out.name = ss.getName();
    out.url = ss.getUrl();
  } catch (e) {
    out.error = e.message === 'NO_SHEET' ? '' : e.message;
  }
  return out;
}

/** Links the app to another Google Sheet, given its link or ID, and adds the app's tabs to it. */
function linkSheet(urlOrId, pin) {
  checkPin_(pin);
  const id = sheetId_(urlOrId);
  if (!id) throw new Error('That doesn\'t look like a Google Sheets link.');
  let ss;
  try { ss = SpreadsheetApp.openById(id); } catch (e) {
    throw new Error('Can\'t open that sheet. Make sure it\'s a Google Sheet and that the Google account that deployed the app can edit it.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    props_().setProperty('SHEET_ID', id);
    book = ss;
    setup();
    log_('Settings', 'Linked this Google Sheet to the app');
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return getSettings();
}

/** Goes back to the sheet the script is attached to. */
function unlinkSheet(pin) {
  checkPin_(pin);
  props_().deleteProperty('SHEET_ID');
  book = null;
  return getSettings();
}

function saveSettings(settings, pin) {
  checkPin_(pin);
  const n = Math.round(Number(settings && settings.lateDays));
  if (!(n >= 1 && n <= 365)) throw new Error('Follow-up days must be between 1 and 365.');
  props_().setProperty('LATE_DAYS', String(n));
  return getSettings();
}

/** First use sets the PIN. After 5 wrong tries, waits 10 minutes. */
function checkPin_(pin) {
  pin = String(pin || '').trim();
  const p = props_();
  const saved = p.getProperty('ADMIN_PIN');
  if (!saved) {
    if (!/^\d{4,8}$/.test(pin)) throw new Error('Choose an admin PIN of 4 to 8 digits.');
    p.setProperty('ADMIN_PIN', pin);
    return;
  }
  const cache = CacheService.getScriptCache();
  const tries = Number(cache.get('pinTries') || 0);
  if (tries >= 5) throw new Error('Too many wrong PINs. Try again in 10 minutes.');
  if (pin !== saved) {
    cache.put('pinTries', String(tries + 1), 600);
    throw new Error('Wrong admin PIN.');
  }
  cache.remove('pinTries');
}

function sheetId_(s) {
  s = String(s || '').trim();
  const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : '';
}

/* ---------- helpers ---------- */

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    fn();
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function sheet_(name) {
  return book_().getSheetByName(name);
}

/** id -> sheet row number */
function rowMap_(sh) {
  const map = {};
  const last = sh.getLastRow();
  if (last < 2) return map;
  sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r, i) {
    const id = String(r[0]).trim();
    if (id) map[id] = i + 2;
  });
  return map;
}

function upsert_(it, who) {
  const sh = sheet_(PARTS);
  const row = rowMap_(sh)[it.id];
  const values = [[it.id, it.cat, safe_(it.name), ST[it.status], it.status === 'ordered' ? (it.date || today_()) : '',
    it.qty === null ? '' : it.qty, it.min === null ? '' : it.min, safe_(it.note), new Date(), who_(who)]];
  if (row) sh.getRange(row, 1, 1, PART_HEAD.length).setValues(values);
  else sh.getRange(sh.getLastRow() + 1, 1, 1, PART_HEAD.length).setValues(values);
  return !!row;
}

function ensureCat_(name) {
  const sh = sheet_(CATS);
  const names = sh.getDataRange().getValues().slice(1).map(function (r) { return String(r[0]).trim(); });
  if (names.indexOf(name) === -1) sh.appendRow([safe_(name), DEFAULT_COLOR]);
}

function cleanItem_(x) {
  if (!x || typeof x !== 'object') throw new Error('Missing part');
  const name = str_(x.name, 120);
  if (!name) throw new Error('Part name is required');
  const status = ST[x.status] ? x.status : 'ok';
  return {
    id: str_(x.id, 40) || newId_(),
    cat: str_(x.cat, 80) || 'Uncategorized',
    name: name,
    status: status,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(x.date || '')) ? String(x.date) : '',
    qty: numOrNull_(x.qty),
    min: numOrNull_(x.min),
    note: str_(x.note, 200)
  };
}

function log_(who, msg) {
  sheet_(LOG).appendRow([new Date(), who_(who), safe_(msg)]);
}

function who_(who) {
  const w = str_(who, 60);
  if (w) return safe_(w);
  try { return Session.getActiveUser().getEmail() || 'Someone'; } catch (e) { return 'Someone'; }
}

function str_(v, max) {
  return v === null || v === undefined ? '' : String(v).trim().slice(0, max);
}

/** Stops text like "=SUM(...)" being written into the sheet as a formula. */
function safe_(s) {
  s = String(s);
  return /^[=+@]/.test(s) ? "'" + s : s;
}

function numOrNull_(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function dateText_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/); // 10/16 or 10/16/2026
  if (m) {
    let y = m[3] ? Number(m[3]) : new Date().getFullYear();
    if (y < 100) y += 2000;
    return y + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2);
  }
  return '';
}

function today_() {
  return Utilities.formatDate(new Date(), book_().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
}

function cleanColor_(v) {
  const s = String(v).trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : DEFAULT_COLOR;
}

function newId_() {
  return 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
}
