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
const PART_HEAD = ['ID', 'Category', 'Subcategory', 'Part', 'Status', 'Ordered on', 'On hand', 'Reorder at', 'Note', 'Updated', 'Updated by'];
const CAT_HEAD = ['Category', 'Subcategory', 'Color'];
const ST = { ok: 'Have', need: 'Need', ordered: 'Ordered' };
const ST_BACK = { have: 'ok', need: 'need', ordered: 'ordered' };
const DEFAULT_COLOR = '#6b7a86';
const SEED_DATE = '2026-10-16';
const DEFAULT_LATE_DAYS = 14;

const SEED_CATS = [
  ['Gas pipe, 1/2" fittings', '#e2a400', ['Nipples']],
  ['Electrical fittings', '#c81f27', []],
  ['PVC 2" fittings', '#8a96a1', []],
  ['PVC 3/4" fittings', '#5d6b77', []],
  ['Water heater accessories', '#c4762f', []],
  ['Miscellaneous', '#1d66c4', []]
];
// "Sub>Part" puts a part in a subcategory. "|o" = ordered on SEED_DATE, "|n" = need.
const SEED_PARTS = [
  ['Caps', 'Tees|o', 'Unions|o', '90s', 'Couplings|o', 'Gas valve|o', 'Nipples>Close', 'Nipples>1"', 'Nipples>1 1/2"', 'Nipples>2"', 'Nipples>2 1/2"', 'Nipples>3"', 'Nipples>3 1/2"|o', 'Nipples>4"', 'Nipples>4 1/2"', 'Nipples>5"', 'Nipples>5 1/2"', 'Nipples>6"', 'Nipples>8"|o', 'Nipples>10"', 'Nipples>12"'],
  ['Combo plug/switch', 'Switches', 'Single gang box|o', 'Double gang box', 'Red wire nuts', 'Orange wire nuts', 'Blue wire nuts|o', 'Straight connectors|o', '90 connectors', '3/8 one hole strap', 'Switch covers', 'Plug covers|o', 'Blank covers|o'],
  ['90s', '45s', 'St 90s', 'St 45s', 'Pipe', 'J hooks|o'],
  ['90s', '45s', 'St 90s', 'Tees', 'Couplings', 'Male adapters', 'Pipe'],
  ['3/4 valve|o', '3/4 straight', '1/2 x 3/4 valve', '1/2 x 3/4 straight|o', 'Pans'],
  ['Thumb gum', 'Silicone', 'Disconnects|n', 'Whips|n', 'Zip ties', '2" hole straps|o', '3/4 hole straps', 'Furnace pads|o', 'Power bar', 'Braided line|n', 'Filter covers|n', 'Copper AC fittings', 'CPVC male adapters|o']
];
const PALETTE = ['#e2a400', '#c81f27', '#c4762f', '#1d66c4', '#2a9d8f', '#7b4fb5', '#8a96a1', '#5d6b77', '#6b7a86'];

/* ---------- web app ---------- */

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Shop inventory')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    // When saved to a phone's home screen: open full screen like an app, with a
    // dark status bar instead of a white strip above the header.
    .addMetaTag('apple-mobile-web-app-capable', 'yes')
    .addMetaTag('mobile-web-app-capable', 'yes')
    .addMetaTag('apple-mobile-web-app-status-bar-style', 'black')
    .addMetaTag('apple-mobile-web-app-title', 'Inventory');
}

/* ---------- setup ---------- */

/**
 * Creates and fills any missing tab, and upgrades older tabs (adds the
 * Subcategory columns). Safe to run again: it never removes data.
 */
function setup() {
  const ss = book_();
  const now = new Date();

  if (!ss.getSheetByName(CATS)) {
    const c = ss.insertSheet(CATS);
    c.getRange(1, 1, 1, CAT_HEAD.length).setValues([CAT_HEAD]).setFontWeight('bold');
    c.setFrozenRows(1);
    writeCats_(SEED_CATS.map(function (x) { return { name: x[0], color: x[1], subs: x[2].slice() }; }));
  }

  if (!ss.getSheetByName(PARTS)) {
    const p = ss.insertSheet(PARTS, 0);
    p.getRange(1, 1, 1, PART_HEAD.length).setValues([PART_HEAD]).setFontWeight('bold');
    p.setFrozenRows(1);
    p.getRange('F:F').setNumberFormat('@'); // keep "Ordered on" as plain yyyy-mm-dd text
    const rows = [];
    SEED_CATS.forEach(function (cat, ci) {
      SEED_PARTS[ci].forEach(function (raw, i) {
        const bits = raw.split('|');
        const path = bits[0].split('>');
        const sub = path.length > 1 ? path[0] : '';
        const name = path[path.length - 1];
        const s = bits[1] === 'o' ? 'ordered' : bits[1] === 'n' ? 'need' : 'ok';
        rows.push(['p' + ci + '-' + i, cat[0], sub, name, ST[s], s === 'ordered' ? SEED_DATE : '', '', '', '', now, 'Shop notes']);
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

  upgrade_();

  const blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
}

function needsSetup_(ss) {
  if (!ss.getSheetByName(PARTS) || !ss.getSheetByName(CATS) || !ss.getSheetByName(LOG)) return true;
  const ph = headRow_(ss.getSheetByName(PARTS));
  const ch = ss.getSheetByName(CATS).getRange(1, 1, 1, 3).getValues()[0];
  return PART_HEAD.some(function (h) { return ph.indexOf(h) === -1; }) || String(ch[1]).trim() !== 'Subcategory';
}

/** Older sheets: add missing Parts columns at the end, and a Subcategory column to Categories. */
function upgrade_() {
  const p = sheet_(PARTS);
  const head = headRow_(p);
  let col = head.length;
  PART_HEAD.forEach(function (h) {
    if (head.indexOf(h) === -1) { col++; p.getRange(1, col).setValue(h); }
  });
  const c = sheet_(CATS);
  const v = c.getDataRange().getValues();
  if (String(v[0][1]).trim() !== 'Subcategory') { // was: Category | Color
    const rows = v.slice(1).filter(function (r) { return String(r[0]).trim() !== ''; })
      .map(function (r) { return [r[0], '', r[1]]; });
    c.getRange(1, 1, 1, 3).setValues([CAT_HEAD]);
    if (rows.length) c.getRange(2, 1, rows.length, 3).setValues(rows);
  }
}

/* ---------- reads ---------- */

function getData() {
  const ss = book_();
  if (needsSetup_(ss)) withLock_(setup);
  const tz = ss.getSpreadsheetTimeZone();
  const cats = readCats_();

  const sh = ss.getSheetByName(PARTS);
  const values = sh.getDataRange().getValues();
  const C = colIndex_(values[0]);
  const items = [];
  const missingIds = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    const name = String(r[C.Part]).trim();
    if (name === '') continue; // no part name: skip blank rows
    let id = String(r[C.ID]).trim();
    if (!id) { id = newId_(); missingIds.push([i + 1, id]); } // row typed in by hand
    const cat = String(r[C.Category]).trim() || 'Uncategorized';
    const sub = String(r[C.Subcategory]).trim();
    items.push({
      id: id,
      cat: cat,
      sub: sub,
      name: name,
      status: ST_BACK[String(r[C.Status]).trim().toLowerCase()] || 'ok',
      date: dateText_(r[C['Ordered on']], tz),
      qty: numOrNull_(r[C['On hand']]),
      min: numOrNull_(r[C['Reorder at']]),
      note: String(r[C.Note]).trim()
    });
    addCat_(cats, cat, sub); // typed on the Parts tab but missing from Categories
  }
  if (missingIds.length) {
    withLock_(function () {
      const idCol = C.ID + 1;
      missingIds.forEach(function (m) {
        if (String(sh.getRange(m[0], idCol).getValue()).trim() === '') sh.getRange(m[0], idCol).setValue(m[1]);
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

  return { cats: cats, items: items, log: log, lateDays: lateDays_(), palette: PALETTE, at: Date.now() };
}

/* ---------- part writes (each returns fresh data) ---------- */

/** Sets the status of one or more parts. "ordered" stamps today's date. */
function setStatus(ids, status, who) {
  if (!ST[status]) throw new Error('Unknown status');
  if (!Array.isArray(ids)) ids = [ids];
  withLock_(function () {
    const sh = sheet_(PARTS);
    const C = colIndex_(headRow_(sh));
    const rows = rowMap_(sh, C);
    const date = status === 'ordered' ? today_() : '';
    const names = [];
    ids.forEach(function (id) {
      const row = rows[String(id)];
      if (!row) return;
      setCells_(sh, row, C, { 'Status': ST[status], 'Ordered on': date, 'Updated': new Date(), 'Updated by': who_(who) });
      names.push(sh.getRange(row, C.Part + 1).getValue());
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
    ensureCat_(it.cat, it.sub);
    log_(who, (existed ? 'Updated ' : 'Added ') + it.name);
  });
  return getData();
}

function deleteItem(id, who) {
  withLock_(function () {
    const sh = sheet_(PARTS);
    const C = colIndex_(headRow_(sh));
    const row = rowMap_(sh, C)[String(id)];
    if (!row) return;
    const name = sh.getRange(row, C.Part + 1).getValue();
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
      ensureCat_(it.cat, it.sub);
    });
    if (removeIds && removeIds.length) {
      const sh = sheet_(PARTS);
      const map = rowMap_(sh, colIndex_(headRow_(sh)));
      removeIds.map(function (id) { return map[String(id)]; })
        .filter(Boolean)
        .sort(function (a, b) { return b - a; })
        .forEach(function (row) { sh.deleteRow(row); });
    }
    log_(who, 'Undid the last change');
  });
  return getData();
}

/* ---------- category writes ---------- */

/**
 * Adds or edits a category or subcategory.
 * c = { parent: '' for a category, or the category a subcategory belongs to,
 *       oldName: current name when editing, '' when adding,
 *       name, color (categories only) }
 */
function saveCategory(c, who) {
  c = c || {};
  const parent = str_(c.parent, 80);
  const oldName = str_(c.oldName, 80);
  const name = str_(c.name, 80);
  if (!name) throw new Error('Give it a name.');
  const color = PALETTE.indexOf(c.color) !== -1 || /^#[0-9a-fA-F]{6}$/.test(String(c.color || '')) ? String(c.color) : '';
  withLock_(function () {
    const cats = readCats_();
    const same = function (a, b) { return a.toLowerCase() === b.toLowerCase(); };
    if (!parent) {
      const taken = cats.some(function (x) { return same(x.name, name) && x.name !== oldName; });
      if (taken) throw new Error('There is already a category called "' + name + '".');
      if (oldName) {
        const cat = findCat_(cats, oldName);
        cat.name = name;
        if (color) cat.color = color;
        if (name !== oldName) renameInParts_(function (cat_, sub_) { return cat_ === oldName; }, 'Category', name);
        log_(who, name === oldName ? 'Edited category ' + name : 'Renamed category ' + oldName + ' to ' + name);
      } else {
        cats.push({ name: name, color: color || DEFAULT_COLOR, subs: [] });
        log_(who, 'Added category ' + name);
      }
    } else {
      const cat = findCat_(cats, parent);
      const taken = cat.subs.some(function (x) { return same(x, name) && x !== oldName; });
      if (taken) throw new Error('"' + parent + '" already has a subcategory called "' + name + '".');
      if (oldName) {
        const i = cat.subs.indexOf(oldName);
        if (i === -1) throw new Error('That subcategory no longer exists. Tap Refresh.');
        cat.subs[i] = name;
        if (name !== oldName) renameInParts_(function (cat_, sub_) { return cat_ === parent && sub_ === oldName; }, 'Subcategory', name);
        log_(who, 'Renamed subcategory ' + oldName + ' to ' + name + ' in ' + parent);
      } else {
        cat.subs.push(name);
        log_(who, 'Added subcategory ' + name + ' to ' + parent);
      }
    }
    writeCats_(cats);
  });
  return getData();
}

/** Deletes an empty category or subcategory. c = { parent, name } */
function deleteCategory(c, who) {
  c = c || {};
  const parent = str_(c.parent, 80);
  const name = str_(c.name, 80);
  withLock_(function () {
    const cats = readCats_();
    const n = countParts_(function (cat_, sub_) { return parent ? cat_ === parent && sub_ === name : cat_ === name; });
    if (n) throw new Error('Move or delete the ' + n + ' part' + (n > 1 ? 's' : '') + ' in "' + name + '" first.');
    if (parent) {
      const cat = findCat_(cats, parent);
      cat.subs = cat.subs.filter(function (x) { return x !== name; });
      log_(who, 'Deleted subcategory ' + name + ' from ' + parent);
    } else {
      findCat_(cats, name);
      writeCats_(cats.filter(function (x) { return x.name !== name; }));
      log_(who, 'Deleted category ' + name);
      return;
    }
    writeCats_(cats);
  });
  return getData();
}

/** Moves a category or subcategory up (-1) or down (+1) in the list. c = { parent, name } */
function moveCategory(c, dir, who) {
  c = c || {};
  const parent = str_(c.parent, 80);
  const name = str_(c.name, 80);
  dir = dir < 0 ? -1 : 1;
  withLock_(function () {
    const cats = readCats_();
    const list = parent ? findCat_(cats, parent).subs : cats;
    const i = list.findIndex(function (x) { return (parent ? x : x.name) === name; });
    const j = i + dir;
    if (i === -1 || j < 0 || j >= list.length) return;
    const t = list[i]; list[i] = list[j]; list[j] = t;
    writeCats_(cats);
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

function headRow_(sh) {
  const last = Math.max(1, sh.getLastColumn());
  return sh.getRange(1, 1, 1, last).getValues()[0].map(function (h) { return String(h).trim(); });
}

/** Header name -> 0-based column, so columns can be in any order. */
function colIndex_(head) {
  const C = {};
  head.forEach(function (h, i) { h = String(h).trim(); if (h && !(h in C)) C[h] = i; });
  PART_HEAD.forEach(function (h) { if (!(h in C)) throw new Error('The Parts tab is missing its "' + h + '" column.'); });
  return C;
}

/** id -> sheet row number */
function rowMap_(sh, C) {
  const map = {};
  const last = sh.getLastRow();
  if (last < 2) return map;
  sh.getRange(2, C.ID + 1, last - 1, 1).getValues().forEach(function (r, i) {
    const id = String(r[0]).trim();
    if (id) map[id] = i + 2;
  });
  return map;
}

function setCells_(sh, row, C, vals) {
  Object.keys(vals).forEach(function (h) { sh.getRange(row, C[h] + 1).setValue(vals[h]); });
}

function upsert_(it, who) {
  const sh = sheet_(PARTS);
  const head = headRow_(sh);
  const C = colIndex_(head);
  let row = rowMap_(sh, C)[it.id];
  const existed = !!row;
  const line = row ? sh.getRange(row, 1, 1, head.length).getValues()[0] : head.map(function () { return ''; });
  const vals = {
    'ID': it.id, 'Category': safe_(it.cat), 'Subcategory': safe_(it.sub), 'Part': safe_(it.name), 'Status': ST[it.status],
    'Ordered on': it.status === 'ordered' ? (it.date || today_()) : '',
    'On hand': it.qty === null ? '' : it.qty, 'Reorder at': it.min === null ? '' : it.min,
    'Note': safe_(it.note), 'Updated': new Date(), 'Updated by': who_(who)
  };
  Object.keys(vals).forEach(function (h) { line[C[h]] = vals[h]; });
  if (!row) row = sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, head.length).setValues([line]);
  return existed;
}

/** Categories tab -> [{ name, color, subs: [names] }] in sheet order. */
function readCats_() {
  const cats = [];
  sheet_(CATS).getDataRange().getValues().slice(1).forEach(function (r) {
    const name = String(r[0]).trim();
    if (!name) return;
    const sub = String(r[1]).trim();
    let cat = cats.filter(function (x) { return x.name === name; })[0];
    if (!cat) { cat = { name: name, color: DEFAULT_COLOR, subs: [] }; cats.push(cat); }
    if (sub) { if (cat.subs.indexOf(sub) === -1) cat.subs.push(sub); }
    else cat.color = cleanColor_(r[2]);
  });
  return cats;
}

/** Writes the whole Categories tab: each category's row, then its subcategories. */
function writeCats_(cats) {
  const sh = sheet_(CATS);
  const rows = [];
  cats.forEach(function (c) {
    rows.push([safe_(c.name), '', c.color || DEFAULT_COLOR]);
    c.subs.forEach(function (s) { rows.push([safe_(c.name), safe_(s), '']); });
  });
  const old = Math.max(0, sh.getLastRow() - 1);
  while (rows.length < old) rows.push(['', '', '']);
  if (rows.length) sh.getRange(2, 1, rows.length, 3).setValues(rows);
}

function addCat_(cats, name, sub) {
  let cat = cats.filter(function (x) { return x.name === name; })[0];
  if (!cat) { cat = { name: name, color: DEFAULT_COLOR, subs: [] }; cats.push(cat); }
  if (sub && cat.subs.indexOf(sub) === -1) cat.subs.push(sub);
  return cats;
}

function ensureCat_(name, sub) {
  const cats = readCats_();
  const before = JSON.stringify(cats);
  addCat_(cats, name, sub);
  if (JSON.stringify(cats) !== before) writeCats_(cats);
}

function findCat_(cats, name) {
  const cat = cats.filter(function (x) { return x.name === name; })[0];
  if (!cat) throw new Error('The category "' + name + '" no longer exists. Tap Refresh.');
  return cat;
}

/** Sets column `col` to `value` on every part where test(category, subcategory) is true. */
function renameInParts_(test, col, value) {
  const sh = sheet_(PARTS);
  const v = sh.getDataRange().getValues();
  const C = colIndex_(v[0]);
  for (let i = 1; i < v.length; i++) {
    if (test(String(v[i][C.Category]).trim(), String(v[i][C.Subcategory]).trim())) sh.getRange(i + 1, C[col] + 1).setValue(safe_(value));
  }
}

function countParts_(test) {
  const v = sheet_(PARTS).getDataRange().getValues();
  const C = colIndex_(v[0]);
  let n = 0;
  for (let i = 1; i < v.length; i++) {
    if (String(v[i][C.Part]).trim() && test(String(v[i][C.Category]).trim() || 'Uncategorized', String(v[i][C.Subcategory]).trim())) n++;
  }
  return n;
}

function cleanItem_(x) {
  if (!x || typeof x !== 'object') throw new Error('Missing part');
  const name = str_(x.name, 120);
  if (!name) throw new Error('Part name is required');
  const status = ST[x.status] ? x.status : 'ok';
  return {
    id: str_(x.id, 40) || newId_(),
    cat: str_(x.cat, 80) || 'Uncategorized',
    sub: str_(x.sub, 80),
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
