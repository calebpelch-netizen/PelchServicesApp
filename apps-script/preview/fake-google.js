/*
 * Preview only. Stands in for Google so Index.html can run outside Apps Script:
 * a pretend spreadsheet kept in this browser's localStorage, the real Code.gs
 * running on it, and google.script.run calling into it.
 * build-preview.py wraps this around Code.gs; it is never deployed to Google.
 */
var GAS = (function () {
  var KEY = 'inv-preview-v1';
  var saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}

  function Sheet(name, d) { this.name = name; this.d = d || []; }
  Sheet.prototype = {
    getName: function () { return this.name; },
    getLastRow: function () {
      for (var i = this.d.length - 1; i >= 0; i--) if ((this.d[i] || []).some(function (v) { return v !== '' && v != null; })) return i + 1;
      return 0;
    },
    getLastColumn: function () { return this.lastCol(); },
    lastCol: function () { return Math.max.apply(null, [1].concat(this.d.map(function (r) { return (r || []).length; }))); },
    getRange: function (r, c, nr, nc) {
      if (typeof r === 'string') return { setNumberFormat: function () { return this; } };
      return new Range(this, r, c, nr || 1, nc || 1);
    },
    getDataRange: function () { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), this.lastCol()); },
    setFrozenRows: function () {}, autoResizeColumns: function () {},
    appendRow: function (a) { this.d[this.getLastRow()] = a.slice(); },
    deleteRow: function (r) { this.d.splice(r - 1, 1); }
  };
  function Range(s, r, c, nr, nc) { this.s = s; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  Range.prototype = {
    getValues: function () {
      var o = [];
      for (var i = 0; i < this.nr; i++) {
        var row = [];
        for (var j = 0; j < this.nc; j++) { var v = (this.s.d[this.r - 1 + i] || [])[this.c - 1 + j]; row.push(v == null ? '' : v); }
        o.push(row);
      }
      return o;
    },
    setValues: function (v) {
      var s = this.s, r = this.r, c = this.c;
      v.forEach(function (row, i) {
        var R = s.d[r - 1 + i] || (s.d[r - 1 + i] = []);
        row.forEach(function (x, j) { R[c - 1 + j] = x; });
      });
      for (var i = 0; i < s.d.length; i++) if (!s.d[i]) s.d[i] = [];
      return this;
    },
    getValue: function () { return this.getValues()[0][0]; },
    setValue: function (v) { return this.setValues([[v]]); },
    setFontWeight: function () { return this; }, setNumberFormat: function () { return this; }
  };
  function Book(name, id, sheets) {
    this.name = name; this.id = id;
    this.sheets = sheets || [new Sheet('Sheet1')];
  }
  Book.prototype = {
    getName: function () { return this.name; },
    getUrl: function () { return ''; }, // preview: no real Google Sheet behind it
    getSheetByName: function (n) { return this.sheets.filter(function (s) { return s.name === n; })[0] || null; },
    insertSheet: function (n, i) { var s = new Sheet(n); if (i === undefined) this.sheets.push(s); else this.sheets.splice(i, 0, s); return s; },
    getSheets: function () { return this.sheets; },
    deleteSheet: function (s) { this.sheets = this.sheets.filter(function (x) { return x !== s; }); },
    getSpreadsheetTimeZone: function () { return ''; }
  };

  /* load / save the pretend Drive */
  function revive(v) { return v && typeof v === 'object' && '__d' in v ? new Date(v.__d) : v; }
  var books = {}, props = {}, cache = {};
  if (saved && saved.books) {
    Object.keys(saved.books).forEach(function (id) {
      var b = saved.books[id];
      books[id] = new Book(b.name, id, b.sheets.map(function (s) { return new Sheet(s.name, s.d.map(function (r) { return (r || []).map(revive); })); }));
    });
    props = saved.props || {};
  }
  if (!books.ATTACHED) books.ATTACHED = new Book('Pelch shop inventory', 'ATTACHED');
  function persist() {
    var out = {};
    Object.keys(books).forEach(function (id) {
      out[id] = { name: books[id].name, sheets: books[id].sheets.map(function (s) {
        return { name: s.name, d: s.d.map(function (r) { return (r || []).map(function (v) { return v instanceof Date ? { __d: v.getTime() } : v; }); }) };
      }) };
    });
    try { localStorage.setItem(KEY, JSON.stringify({ books: out, props: props })); } catch (e) {}
  }

  var SpreadsheetApp = {
    getActiveSpreadsheet: function () { return books.ATTACHED; },
    openById: function (id) {
      if (!books[id]) books[id] = new Book('Linked sheet ' + id.slice(0, 6) + '…', id);
      return books[id];
    },
    flush: function () {}
  };
  var PropertiesService = { getScriptProperties: function () { return {
    getProperty: function (k) { return k in props ? props[k] : null; },
    setProperty: function (k, v) { props[k] = String(v); },
    deleteProperty: function (k) { delete props[k]; }
  }; } };
  var CacheService = { getScriptCache: function () { return {
    get: function (k) { return k in cache ? cache[k] : null; },
    put: function (k, v) { cache[k] = v; },
    remove: function (k) { delete cache[k]; }
  }; } };
  var LockService = { getScriptLock: function () { return { waitLock: function () {}, releaseLock: function () {} }; } };
  var Utilities = { formatDate: function (d) {
    function p(n) { return ('0' + n).slice(-2); }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  } };
  var Session = { getActiveUser: function () { return { getEmail: function () { return ''; } }; } };
  var HtmlService = {};

  /*@@CODE_GS@@*/

  var fns = { getData: getData, setStatus: setStatus, saveItem: saveItem, deleteItem: deleteItem, restore: restore,
    saveCategory: saveCategory, deleteCategory: deleteCategory, moveCategory: moveCategory,
    getSettings: getSettings, linkSheet: linkSheet, unlinkSheet: unlinkSheet, saveSettings: saveSettings };
  var api = {};
  Object.keys(fns).forEach(function (n) {
    var f = fns[n];
    api[n] = function () {
      book = undefined; // each Google call starts fresh
      var out = f.apply(null, arguments);
      persist();
      return JSON.parse(JSON.stringify(out));
    };
  });
  api.reset = function () { try { localStorage.removeItem(KEY); } catch (e) {} location.reload(); };
  return api;
})();

window.google = { script: { get run() {
  var ok, fail, proxy;
  var base = {
    withSuccessHandler: function (f) { ok = f; return proxy; },
    withFailureHandler: function (f) { fail = f; return proxy; }
  };
  proxy = new Proxy(base, { get: function (t, k) {
    if (t[k]) return t[k];
    return function () {
      var args = arguments;
      setTimeout(function () { // a short wait, like a real save
        var res, err;
        try { res = GAS[k].apply(null, args); } catch (e) { err = e; }
        if (err) { if (fail) fail(err); } else if (ok) ok(res);
      }, 350);
    };
  } });
  return proxy;
} } };
