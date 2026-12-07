/* api.js  GAS との通信（fetch）。合言葉はこのスマホの中（localStorage）にだけ保存する。
 *
 * Content-Type を text/plain にするのがポイント。application/json にすると、ブラウザが事前確認
 * （CORS のプリフライト = OPTIONS）を送り、GAS はそれに答えられないので失敗する。
 */
var MZApi = (function () {
  "use strict";
  var KEY = "mz_token";
  var TIMEOUT_MS = 40000;   // GAS は遅いと20秒ほどかかる

  var MSG = {
    unauthorized: "合言葉(TOKEN)が違います。もう一度入力してください。",
    network: "通信できませんでした。Wi-Fiやモバイル通信がつながっているか確かめて、もう一度お試しください。",
    timeout: "応答がありませんでした（40秒）。少し待ってから、もう一度お試しください。",
    nourl: "接続先（GAS の URL）が設定されていません。app/config.js を確かめてください。",
    server: "サーバーでエラーが起きました。"
  };

  function store(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); }
    catch (e) { return null; }
  }
  function token() { return store(KEY) || ""; }
  function saveToken(t) { store(KEY, t); }
  function clearToken() { store(KEY, null); }
  function url() { var u = (window.MZ_CONFIG && MZ_CONFIG.GAS_URL) || ""; return /^https:\/\/script\.google\.com\//.test(u) ? u : ""; }

  /** action を送り、必ず {ok, error?, message?, ...} の形で返す（例外を投げない） */
  function call(action, extra, tok) {
    var u = url();
    if (!u) return Promise.resolve({ ok: false, error: "nourl", message: MSG.nourl });
    var body = { action: action, token: tok || token() };
    for (var k in (extra || {})) body[k] = extra[k];
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, TIMEOUT_MS);
    return fetch(u, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body),
                      redirect: "follow", signal: ctl ? ctl.signal : undefined })
      .then(function (res) { return res.text(); })
      .then(function (text) {
        var r;
        try { r = JSON.parse(text); } catch (e) { return { ok: false, error: "server", message: MSG.server + "（返ってきた内容を読めません）" }; }
        if (!r.ok) r.message = MSG[r.error] || (MSG.server + "（" + String(r.error || "不明").slice(0, 120) + "）");
        return r;
      })
      .catch(function (e) {
        var to = e && e.name === "AbortError";
        return { ok: false, error: to ? "timeout" : "network", message: to ? MSG.timeout : MSG.network };
      })
      .then(function (r) { clearTimeout(timer); return r; });
  }

  return { call: call, token: token, saveToken: saveToken, clearToken: clearToken, url: url, store: store, MSG: MSG };
})();
