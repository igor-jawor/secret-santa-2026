// Loads Code.gs into a Node vm with in-memory Google Apps Script shims.
// Lets us run the real backend code locally (dev server and tests) without Google.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function loadBackend(initialProps) {
  const props = Object.assign({ GROUP_CODE: 'xmas', ADMIN_PASSWORD: 'admin', SITE_URL: 'http://localhost:8080' }, initialProps);
  const sheets = {};
  const outbox = [];

  function makeSheet(name) {
    const rows = [];
    const sh = {
      rows,
      getMaxRows: () => 1000,
      getLastRow: () => rows.length,
      getRange(r, c, nr = 1, nc = 1) {
        return {
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (rows[r - 1 + i] || [])[c - 1 + j] ?? '')),
          setValues(vals) {
            vals.forEach((rowVals, i) => {
              const row = (rows[r - 1 + i] = rows[r - 1 + i] || []);
              rowVals.forEach((v, j) => { row[c - 1 + j] = v; });
            });
          },
          setNumberFormat() {}
        };
      },
      deleteRow: (r) => { rows.splice(r - 1, 1); },
      deleteRows: (r, n) => { rows.splice(r - 1, n); }
    };
    return sh;
  }

  const sandbox = {
    console,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (n) => sheets[n] || null,
        insertSheet: (n) => (sheets[n] = makeSheet(n))
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in props ? props[k] : null),
        setProperty: (k, v) => { props[k] = String(v); },
        deleteProperty: (k) => { delete props[k]; }
      })
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      sleep() {},
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, str) => Array.from(crypto.createHash(alg).update(str, 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b))
    },
    MailApp: { sendEmail: (m) => { outbox.push(m); } },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ text, setMimeType() { return this; }, getContent() { return text; } })
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8'), sandbox, { filename: 'Code.gs' });

  return {
    call(body) {
      const out = sandbox.doPost({ postData: { contents: JSON.stringify(body) } });
      return JSON.parse(out.getContent());
    },
    outbox, props, sheets
  };
}

module.exports = { loadBackend };
