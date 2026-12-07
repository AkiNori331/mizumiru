/* デザイン確認用の偽物の通信（本物の GAS にはつながない）。状態は上の切り替えで選ぶ */
var MZ_SCENE = (location.hash || "#ok").slice(1);
var MZApi = (function () {
  "use strict";
  var mem = { token: MZ_SCENE === "connect" ? "" : "demo-token-1234567890" };
  var MSG = { unauthorized: "合言葉(TOKEN)が違います。もう一度入力してください。",
    network: "通信できませんでした。Wi-Fiやモバイル通信がつながっているか確かめて、もう一度お試しください。" };
  var data = null;
  function make() {
    var d = MZDemo.make(Date.now()); d.demo = false;
    var l = d.pots[0].latest;
    if (MZ_SCENE === "ok") l.soil_pct = 84;
    if (MZ_SCENE === "soon") l.soil_pct = 73;
    if (MZ_SCENE === "water") { l.water_ok = false; l.soil_pct = 66; }
    if (MZ_SCENE === "sensor") { l.soil_state = "ONLY2"; l.soil_pct = 80; }
    if (MZ_SCENE === "offline") { l.ts = new Date(Date.now() - 5 * 3600e3).toISOString(); l.soil_pct = 78; }
    if (MZ_SCENE === "stale") { l.ts = new Date(Date.now() - 50 * 60e3).toISOString(); l.soil_pct = 82; }
    if (MZ_SCENE === "empty") { d.pots = []; d.series = {}; d.waterings = []; d.stats = {}; d.done = {}; }
    return d;
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function call(action, extra, tok) {
    extra = extra || {};
    return wait(action === "saveSetting" ? 2500 : 900).then(function () {
      if (MZ_SCENE === "neterror") return { ok: false, error: "network", message: MSG.network };
      if ((tok || mem.token).length < 16) return { ok: false, error: "unauthorized", message: MSG.unauthorized };
      if (!data) data = make();
      var d = data;
      if (action === "dashboard") return JSON.parse(JSON.stringify(d));
      if (action === "refillTank") { d.tank.refill_at = new Date().toISOString(); d.tank.used_ml = 0; d.tank.remain_ml = d.tank.cap_ml; d.tank.remain_pct = 100; d.tank.known = true;
        if (d.pots[0]) d.pots[0].latest.water_ok = true; }
      if (action === "saveTank") { d.tank.cap_ml = extra.cap_ml; d.tank.remain_ml = Math.min(d.tank.remain_ml, extra.cap_ml); d.tank.remain_pct = Math.round(100 * d.tank.remain_ml / extra.cap_ml); }
      if (action === "saveSetting") {
        var s = extra.setting, p = d.pots.find(function (x) { return x.pot === s.pot; });
        if (!p) { var tmp = MZDemo.make(Date.now()); p = tmp.pots[0]; d.pots.push(p); d.series[1] = tmp.series[1]; d.waterings = tmp.waterings; d.stats = tmp.stats; d.done = { 1: {} }; }
        p.name = s.name || "鉢" + s.pot; p.crop = s.crop; p.planting_date = s.planting_date; p.mode = s.mode;
        p.constant_ml = s.constant_ml; p.constant_trigger_pct = s.constant_trigger_pct;
        p.trigger_pct = s.mode === "constant" ? s.constant_trigger_pct : (1 - MZ.CROPS[s.crop].p) * 100;
      }
      if (action === "deleteSetting") d.pots = d.pots.filter(function (x) { return x.pot !== extra.pot; });
      if (action === "markTask") { d.done[extra.pot] = d.done[extra.pot] || {}; if (extra.done) d.done[extra.pot][extra.task] = new Date().toISOString(); else delete d.done[extra.pot][extra.task]; }
      return { ok: true };
    });
  }
  return { call: call, token: function () { return mem.token; }, saveToken: function (t) { mem.token = t; }, clearToken: function () { mem.token = ""; },
           url: function () { return "demo"; }, MSG: MSG };
})();
/* 通知は、この確認ページでは動かない（ホーム画面アプリでだけ動く）。見た目だけ確かめる */
window.MZPush = (function () {
  var on = false;
  return {
    status: function () { return on ? { state: "on", text: "通知はオンです。水切れと、装置・センサーの異常を知らせます。" } : { state: "off", text: "通知はオフです。" }; },
    enable: function () { on = true; return Promise.resolve("demo-fcm-token-xxxxxxxxxxxx"); },
    currentToken: function () { return on ? "demo" : ""; }, forget: function () { on = false; },
    localTest: function () { return Promise.reject(new Error("この確認ページでは通知を表示できません（ホーム画面アプリでだけ動きます）")); }
  };
})();
document.addEventListener("DOMContentLoaded", function () {});
