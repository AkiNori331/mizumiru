// GAS のサービスを Node で真似して、Code.gs + appb.gs を読み込む（テスト用）
const vm = require('vm');
const fs = require('fs');
const crypto = require('crypto');

function makeEnv(opts) {
  opts = opts || {};
  const props = Object.assign({}, opts.props || {});
  const cache = {};
  const fetched = [];
  const logRows = [['id','received_at','ts','pot','mode','crop','soil_pct','raw','temp_c','hum_pct','water_ok','ml','reason','k','et0','kc','dr_model_mm','raw2','soil_state','soil_diff']];
  const sheet = {
    getLastRow: () => logRows.length,
    getRange: (r, c, nr, nc) => ({
      getValues: () => logRows.slice(r - 1, r - 1 + (nr || 1)).map(row => row.slice(c - 1, c - 1 + (nc || 1))),
      getValue: () => logRows[r - 1][c - 1],
      setValues: (vals) => { vals.forEach((v, i) => { logRows[r - 1 + i] = v; }); },
    }),
    getDataRange: () => ({ getValues: () => logRows }),
  };
  const settingsRows = [['pot','name','crop','planting_date','mode','constant_ml','constant_trigger_pct'], [1, '', 'radish', '2026-11-18', 'proposed', 100, 40]];
  const settings = { getDataRange: () => ({ getValues: () => settingsRows }) };
  const fcmResponder = opts.fcm || (() => ({ code: 200, text: '{"name":"x"}' }));
  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    JSON, Math, Date, Object, Array, String, Number, isFinite, RegExp, Error,
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (k in props ? props[k] : null),
      setProperty: (k, v) => { props[k] = String(v); },
    }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ text: s, setMimeType() { return this; } }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => (n === 'log' ? sheet : n === '設定' ? settings : null) }) },
    Utilities: {
      base64EncodeWebSafe: (x) => Buffer.from(typeof x === 'string' ? Buffer.from(x, 'utf8') : Buffer.from(x)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      computeRsaSha256Signature: (input, key) => Array.from(crypto.sign('sha256', Buffer.from(input), key)),
      formatDate: (d) => d.toISOString().slice(0, 10),
    },
    UrlFetchApp: {
      fetch: (url, o) => { fetched.push({ url, o }); return { getResponseCode: () => 200, getContentText: () => '{"access_token":"AT123"}' }; },
      fetchAll: (reqs) => reqs.map((r) => { fetched.push(r); const res = fcmResponder(r); return { getResponseCode: () => res.code, getContentText: () => res.text }; }),
    },
    ScriptApp: { getProjectTriggers: () => [] },
  };
  vm.createContext(ctx);
  const dir = __dirname + '/..';
  vm.runInContext(fs.readFileSync(opts.codePath || (dir + '/test/Code.gs'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(dir + '/appb.gs', 'utf8'), ctx);
  return { ctx, props, fetched, logRows, cache };
}
module.exports = { makeEnv };
