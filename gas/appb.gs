/**
 * appb.gs  アプリB（ホーム画面アプリ。GitHub Pages で配信）用の窓口と、プッシュ通知
 *
 * これまでの Code.gs と同じ GAS プロジェクトに「ファイルを追加」して貼る。
 * Code.gs 側は doPost の先頭だけ書き換える（gas/README.md の手順）。
 *
 * しくみ
 *  1) アプリBは fetch で doPost に {action, token, ...} を送る。
 *     Content-Type を text/plain にすると、ブラウザの事前確認（CORS のプリフライト）が起きないので GAS で受けられる。
 *  2) action の中身は、これまで google.script.run から呼んでいた api〜 関数をそのまま呼ぶ（計算は二重に持たない）。
 *  3) ESP32 からログが届いたら、水切れ・センサー異常に「なった瞬間」だけ通知する（続いている間は鳴らさない）。
 *  4) 装置から一定時間ログが来ないときの通知は、時間主導のトリガー（1時間ごと）で checkOffline を動かす。
 *
 * スクリプトのプロパティ（秘密の値はここだけに置く。リポジトリには書かない）
 *  FCM_SERVICE_ACCOUNT : Firebase のサービスアカウントの JSON（中身をまるごと貼る）
 *  APP_URL            : 通知を押したときに開くURL（未設定なら https://akinori331.github.io/mizumiru/app/）
 *  OFFLINE_HOURS      : 何時間ログが来なければ「連絡なし」とするか（未設定なら 3。仕様メモの未決定事項）
 *  PUSH_TOKENS        : 通知の宛先の一覧（アプリが自動で書く。手で触らない）
 *  ALERT_STATE        : 最後に通知した状態（アプリが自動で書く。手で触らない）
 */

var APPB_DEFAULT_URL = 'https://akinori331.github.io/mizumiru/app/';
var APPB_MAX_PUSH_TOKENS = 10;          // 家族の数台まで。古いものから消す
var APPB_DEFAULT_OFFLINE_HOURS = 3;

// ---- 1) 窓口 ----
var APPB_ACTIONS = {
  dashboard:     function (b) { return withServerInfo_(apiDashboard(b.token)); },
  saveSetting:   function (b) { return apiSaveSetting(b.token, b.setting); },
  deleteSetting: function (b) { return apiDeleteSetting(b.token, b.pot); },
  markTask:      function (b) { return apiMarkTask(b.token, b.pot, b.task, b.done); },
  saveTank:      function (b) { return apiSaveTank(b.token, b.cap_ml, b.refilled); },
  refillTank:    function (b) { return apiRefillTank(b.token); },
  registerPush:  function (b) { return registerPush_(b.fcm_token); },
  unregisterPush: function (b) { return unregisterPush_(b.fcm_token); },
  testPush:      function (b) { return testPush_(b.fcm_token); }
};

/** doPost から呼ぶ。body.action があればアプリBからのリクエスト */
function handleAppB_(body) {
  if (!checkToken_(body.token)) return { ok: false, error: 'unauthorized' };
  var fn = Object.prototype.hasOwnProperty.call(APPB_ACTIONS, body.action) ? APPB_ACTIONS[body.action] : null;
  if (!fn) return { ok: false, error: 'unknown action: ' + String(body.action).slice(0, 40) };
  try {
    return fn(body);
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

/** 画面で「古いデータ」を判断するために、サーバーの設定値を添える */
function withServerInfo_(out) {
  if (out && out.ok) out.offline_hours = offlineHours_();
  return out;
}
function offlineHours_() {
  var h = Number(PropertiesService.getScriptProperties().getProperty('OFFLINE_HOURS'));
  return (h >= 1 && h <= 72) ? h : APPB_DEFAULT_OFFLINE_HOURS;
}

// ---- 2) 通知の宛先（FCM トークン）----
function readPushTokens_() {
  try {
    var v = JSON.parse(PropertiesService.getScriptProperties().getProperty('PUSH_TOKENS') || '[]');
    return Array.isArray(v) ? v : [];
  } catch (e) { return []; }
}
function writePushTokens_(list) {
  PropertiesService.getScriptProperties().setProperty('PUSH_TOKENS', JSON.stringify(list));
}
function validFcmToken_(t) { return typeof t === 'string' && t.length >= 20 && t.length <= 4096 && /^[A-Za-z0-9_:\-]+$/.test(t); }

function registerPush_(t) {
  if (!validFcmToken_(t)) return { ok: false, error: '通知の宛先の形が正しくありません' };
  var list = readPushTokens_().filter(function (x) { return x.t !== t; });
  list.push({ t: t, at: new Date().toISOString() });
  while (list.length > APPB_MAX_PUSH_TOKENS) list.shift();
  writePushTokens_(list);
  return { ok: true, count: list.length };
}
function unregisterPush_(t) {
  var list = readPushTokens_();
  var next = list.filter(function (x) { return x.t !== t; });
  writePushTokens_(next);
  return { ok: true, removed: list.length - next.length };
}
function testPush_(t) {
  if (!validFcmToken_(t)) return { ok: false, error: '通知の宛先の形が正しくありません' };
  var r = sendPush_({ title: 'ミズミル（テスト）', body: '通知が届きました。この端末で水切れや異常を知らせます。', tag: 'test' }, [t]);
  return r.sent > 0 ? { ok: true } : { ok: false, error: '送信に失敗しました: ' + (r.errors[0] || '不明') };
}

// ---- 3) いつ通知するか（純粋関数。テストしやすいように分離）----
var ALERT_TEXT = {
  water_empty: { title: 'タンクの水がなくなりました', body: '水やりを止めています。タンクに水を足してから、アプリの「水を足した」を押してください。', tag: 'water' },
  sensor_one:  { title: '土のセンサー1本の値がおかしいです', body: 'もう1本で水やりを続けています。センサーの線が抜けていないか確かめてください。', tag: 'sensor' },
  sensor_none: { title: '土のセンサーが2本とも読めません', body: '安全のため水やりを止めています。センサーの線と、ブレッドボードの電源の線を確かめてください。', tag: 'sensor' },
  offline:     { title: '装置から連絡がありません', body: '装置の電源とWi-Fiを確かめてください。', tag: 'offline' }
};

function isWaterEmpty_(v) { return v === false || v === 'FALSE' || v === 'false' || v === 0 || v === '0'; }
function sensorLevel_(s) {
  if (s === 'ONLY1' || s === 'ONLY2') return 'one';
  if (s === 'NONE') return 'none';
  if (s === 'BOTH' || s === 'SINGLE') return 'ok';
  return null;   // 古いファーム（列なし）は判断しない
}
var SENSOR_RANK = { ok: 0, one: 1, none: 2 };

/**
 * prev: {water:'ok'|'empty', sensor:'ok'|'one'|'none'}
 * recs: 今回届いたログ（ESP32 の形のまま）
 * 戻り値: {next, alerts:[キー]}。悪くなった瞬間だけ alerts に入る。直ったら静かに戻す。
 */
function decideAlerts_(prev, recs) {
  var next = { water: (prev && prev.water) || 'ok', sensor: (prev && prev.sensor) || 'ok' };
  var alerts = [];
  var list = (recs || []).filter(function (r) { return r && r.ts; }).slice()
    .sort(function (a, b) { return String(a.ts) < String(b.ts) ? -1 : 1; });
  if (!list.length) return { next: next, alerts: alerts };
  var last = list[list.length - 1];

  var water = isWaterEmpty_(last.water_ok) ? 'empty' : 'ok';
  if (water === 'empty' && next.water !== 'empty') alerts.push('water_empty');
  next.water = water;

  var lv = sensorLevel_(last.soil_state);
  if (lv !== null) {
    if (SENSOR_RANK[lv] > SENSOR_RANK[next.sensor]) alerts.push(lv === 'none' ? 'sensor_none' : 'sensor_one');
    next.sensor = lv;
  }
  return { next: next, alerts: alerts };
}

/** 最後の受信から offlineHours 以上たったら1回だけ通知。prevOffline は前回の状態 */
function decideOffline_(lastReceivedIso, nowMs, offlineHours, prevOffline) {
  if (!lastReceivedIso) return { offline: prevOffline, alert: false };   // まだ1件も届いていない
  var t = new Date(lastReceivedIso).getTime();
  if (!isFinite(t)) return { offline: prevOffline, alert: false };
  var off = (nowMs - t) >= offlineHours * 3600 * 1000;
  return { offline: off, alert: off && !prevOffline };
}

function readAlertState_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('ALERT_STATE') || '{}') || {}; }
  catch (e) { return {}; }
}
function writeAlertState_(s) { PropertiesService.getScriptProperties().setProperty('ALERT_STATE', JSON.stringify(s)); }

/** doPost でログを書いたあとに呼ぶ。通知に失敗してもログの受け取りは成功のまま */
function notifyFromRecords_(recs) {
  try {
    var st = readAlertState_();
    var d = decideAlerts_(st, recs);
    st.water = d.next.water; st.sensor = d.next.sensor; st.offline = false;   // ログが届いた = 連絡あり
    writeAlertState_(st);
    d.alerts.forEach(function (k) { sendPush_(ALERT_TEXT[k]); });
    return d.alerts;
  } catch (err) {
    console.error('notifyFromRecords_: ' + err);
    return [];
  }
}

/** 時間主導のトリガー（1時間ごと）に登録する。setupAppBTriggers を1回実行すれば登録される */
function checkOffline() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_LOG);
  if (!sh || sh.getLastRow() < 2) return;
  var last = sh.getRange(sh.getLastRow(), 2).getValue();   // received_at
  var st = readAlertState_();
  var d = decideOffline_(toIso_(last), Date.now(), offlineHours_(), !!st.offline);
  st.offline = d.offline;
  writeAlertState_(st);
  if (d.alert) sendPush_(ALERT_TEXT.offline);
}
function setupAppBTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (tr) {
    if (tr.getHandlerFunction() === 'checkOffline') ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('checkOffline').timeBased().everyHours(1).create();
}

// ---- 4) FCM で送る ----
function serviceAccount_() {
  var raw = PropertiesService.getScriptProperties().getProperty('FCM_SERVICE_ACCOUNT');
  if (!raw) throw new Error('FCM_SERVICE_ACCOUNT が設定されていません');
  var sa = JSON.parse(raw);
  if (!sa.client_email || !sa.private_key || !sa.project_id) throw new Error('FCM_SERVICE_ACCOUNT の中身が足りません');
  return sa;
}
function b64url_(s) { return Utilities.base64EncodeWebSafe(s).replace(/=+$/, ''); }

/** サービスアカウントで署名した JWT を、Google のアクセストークンに引き換える（約1時間有効なので覚えておく） */
function fcmAccessToken_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('FCM_ACCESS_TOKEN');
  if (hit) return hit;
  var sa = serviceAccount_();
  var now = Math.floor(Date.now() / 1000);
  var input = b64url_(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64url_(JSON.stringify({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  var jwt = input + '.' + b64url_(Utilities.computeRsaSha256Signature(input, sa.private_key));
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post', muteHttpExceptions: true,
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt } });
  var j = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() !== 200 || !j.access_token) throw new Error('アクセストークンを取れません: ' + res.getContentText().slice(0, 200));
  cache.put('FCM_ACCESS_TOKEN', j.access_token, 3000);   // 50分
  return j.access_token;
}

/**
 * msg = {title, body, tag}。tokens を省くと登録済みの全員に送る。
 * もう使われていない宛先（アプリを消した等）は一覧から消す。
 */
function sendPush_(msg, tokens) {
  var list = tokens || readPushTokens_().map(function (x) { return x.t; });
  var out = { sent: 0, removed: 0, errors: [] };
  if (!list.length) return out;
  var sa = serviceAccount_();
  var at = fcmAccessToken_();
  var url = PropertiesService.getScriptProperties().getProperty('APP_URL') || APPB_DEFAULT_URL;
  var endpoint = 'https://fcm.googleapis.com/v1/projects/' + sa.project_id + '/messages:send';
  var reqs = list.map(function (t) {
    return { url: endpoint, method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + at },
      payload: JSON.stringify({ message: { token: t, webpush: {
        headers: { Urgency: 'high', TTL: '86400' },
        notification: { title: msg.title, body: msg.body, icon: url + 'icon-192.png', tag: msg.tag || 'mizumiru' },
        fcm_options: { link: url } } } }) };
  });
  var dead = {};
  UrlFetchApp.fetchAll(reqs).forEach(function (res, i) {
    var code = res.getResponseCode();
    if (code === 200) { out.sent++; return; }
    var text = res.getContentText() || '';
    if (code === 404 || /UNREGISTERED|registration-token-not-registered/.test(text)) dead[list[i]] = true;
    out.errors.push(code + ' ' + text.slice(0, 200));
  });
  var names = Object.keys(dead);
  if (names.length && !tokens) {
    writePushTokens_(readPushTokens_().filter(function (x) { return !dead[x.t]; }));
    out.removed = names.length;
  }
  if (out.errors.length) console.warn('sendPush_: ' + out.errors.join(' / '));
  return out;
}
