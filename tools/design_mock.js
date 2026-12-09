/* design_mock.js  デザイン確認ページ専用（本番では使わない）
 * 通信はしない。画面に出る数字は、すべて下の MOCK（1つのデータ定義）から計算して出す。
 * 時計は 12/7 10:30 に固定する（いつ開いても「○分前」「今日」が同じになるように）。
 */
(function () {
  var FIXED = Date.parse("2026-12-07T10:30:00+09:00"), real = Date.now.bind(Date), start = real();
  Date.now = function () { return FIXED + (real() - start); };
})();

var MOCK = {
  pot: { pot: 1, name: "鉢1", crop: "radish", planting_date: "2026-11-19", mode: "constant", constant_ml: 120, constant_trigger_pct: 70 },
  temp_c: 9.4,
  // 水やりの記録はこの2件だけ（どちらも自動）。今日（12/7）の記録はなし
  waterings: [
    { ts: "2026-12-06T09:47:00+09:00", ml: 120 },
    { ts: "2026-12-05T16:12:00+09:00", ml: 120 }
  ],
  tank: { cap_ml: 2000, remain_ml: 1702, refill_at: "2026-12-03T10:36:00+09:00" },
  // 土の水分の動き：水やりのときだけ上がり、それ以外は下がるだけ
  soilBefore: 80,                        // 12/4 10:30（グラフの左端）
  soilAround: { "2026-12-05T16:12:00+09:00": [68, 88], "2026-12-06T09:47:00+09:00": [69, 90] },   // 水やりの直前・直後
  // 状態ごと：最後の記録の時刻と、そのときの土の水分（この値から動かさない）
  scenes: {
    ok:      { lastTs: "2026-12-07T10:24:00+09:00", soil: 82 },
    soon:    { lastTs: "2026-12-07T10:24:00+09:00", soil: 73 },
    water:   { lastTs: "2026-12-07T10:24:00+09:00", soil: 65, water_ok: false },   // 水切れ＋開始ライン以下（問題が2つ）
    sensor:  { lastTs: "2026-12-07T10:24:00+09:00", soil: 80, soil_state: "ONLY2" },
    stale:   { lastTs: "2026-12-07T09:40:00+09:00", soil: 82 },   // 50分前
    offline: { lastTs: "2026-12-07T05:30:00+09:00", soil: 82 },   // 5時間前
    empty:   null, connect: { lastTs: "2026-12-07T10:24:00+09:00", soil: 82 }, neterror: { lastTs: "2026-12-07T10:24:00+09:00", soil: 82 }
  }
};
var MZ_SCENE = (location.hash || "#ok").slice(1);
if (!(MZ_SCENE in MOCK.scenes)) MZ_SCENE = "ok";

/** MOCK から、GAS の dashboard と同じ形のデータを作る（合計・回数・今日の量などは全部ここで計算） */
function mockDashboard(sceneKey) {
  var sc = MOCK.scenes[sceneKey], now = Date.now(), H = 3600e3;
  var p = MOCK.pot, trig = p.mode === "constant" ? p.constant_trigger_pct : (1 - MZ.CROPS[p.crop].p) * 100;
  var d = { ok: true, demo: false, now: new Date(now).toISOString(), max_pots: 1, offline_hours: 3, pots: [], series: {}, waterings: [], log: [], stats: {}, done: {} };
  var tk = MOCK.tank;
  d.tank = { cap_ml: tk.cap_ml, refill_at: new Date(tk.refill_at).toISOString(), used_ml: tk.cap_ml - tk.remain_ml, remain_ml: tk.remain_ml,
             remain_pct: Math.round(100 * tk.remain_ml / tk.cap_ml), known: true };
  if (!sc) return d;
  var lastMs = Date.parse(sc.lastTs);
  // グラフの点（30分ごと）：アンカーの間を直線で結ぶ。上がるのは水やりの瞬間だけ
  var anchors = [[now - 72 * H, MOCK.soilBefore]];
  Object.keys(MOCK.soilAround).sort().forEach(function (ts) { var t = Date.parse(ts); anchors.push([t - 1, MOCK.soilAround[ts][0]]); anchors.push([t, MOCK.soilAround[ts][1]]); });
  anchors.push([lastMs, sc.soil]);
  function soilAt(t) {
    for (var i = 1; i < anchors.length; i++) if (t <= anchors[i][0]) {
      var a = anchors[i - 1], b = anchors[i]; return a[1] + (b[1] - a[1]) * (t - a[0]) / Math.max(1, b[0] - a[0]);
    }
    return sc.soil;
  }
  var series = [], step = 30 * 60e3;
  for (var t = lastMs; t >= now - 72 * H; t -= step) series.unshift([new Date(t).toISOString(), Math.round(soilAt(t) * 10) / 10]);
  MOCK.waterings.forEach(function (w) { var t = Date.parse(w.ts); series.push([new Date(t - 1).toISOString(), soilAt(t - 1)]); });   // 水やり直前の値も記録にある
  series.sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
  d.series[p.pot] = series;
  d.waterings = MOCK.waterings.map(function (w) { return { ts: new Date(w.ts).toISOString(), pot: p.pot, ml: w.ml }; });
  var today = new Date(now + 9 * H).toISOString().slice(0, 10), todayMl = 0, total = 0;
  d.waterings.forEach(function (w) { total += w.ml; if (new Date(Date.parse(w.ts) + 9 * H).toISOString().slice(0, 10) === today) todayMl += w.ml; });
  var inr = series.filter(function (r) { return r[1] >= (1 - MZ.CROPS[p.crop].p) * 100; }).length;
  d.stats[p.pot] = { total_ml: total, shots: d.waterings.length, in_range_pct: Math.round(100 * inr / series.length) };
  d.pots.push({ pot: p.pot, name: p.name, crop: p.crop, mode: p.mode, planting_date: p.planting_date, constant_ml: p.constant_ml,
    constant_trigger_pct: p.constant_trigger_pct, trigger_pct: trig, today_ml: todayMl,
    latest: { ts: new Date(lastMs).toISOString(), soil_pct: sc.soil, temp_c: MOCK.temp_c, water_ok: sc.water_ok !== false, reason: "OK",
              soil_state: sc.soil_state || "BOTH", soil_diff: false } });
  d.done[p.pot] = {};
  return d;
}
// 接続画面の「見本」も同じデータ定義から出す
MZDemo.make = function () { return mockDashboard("ok"); };

var MZApi = (function () {
  "use strict";
  var mem = { token: MZ_SCENE === "connect" ? "" : "demo-token-1234567890" };
  var MSG = { unauthorized: "合言葉(TOKEN)が違います。もう一度入力してください。",
    network: "通信できませんでした。Wi-Fiやモバイル通信がつながっているか確かめて、もう一度お試しください。" };
  var data = null;
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function call(action, extra, tok) {
    extra = extra || {};
    return wait(action === "saveSetting" ? 2500 : 900).then(function () {
      if (MZ_SCENE === "neterror") return { ok: false, error: "network", message: MSG.network };
      if ((tok || mem.token).length < 16) return { ok: false, error: "unauthorized", message: MSG.unauthorized };
      if (!data) data = mockDashboard(MZ_SCENE);
      var d = data;
      if (action === "dashboard") return JSON.parse(JSON.stringify(d));
      if (action === "refillTank") { d.tank.refill_at = new Date(Date.now()).toISOString(); d.tank.used_ml = 0; d.tank.remain_ml = d.tank.cap_ml; d.tank.remain_pct = 100;
        if (d.pots[0]) d.pots[0].latest.water_ok = true; }
      if (action === "saveTank") { d.tank.cap_ml = extra.cap_ml; d.tank.remain_ml = Math.min(d.tank.remain_ml, extra.cap_ml); d.tank.remain_pct = Math.round(100 * d.tank.remain_ml / extra.cap_ml); }
      if (action === "saveSetting") {
        var s = extra.setting, p = d.pots.find(function (x) { return x.pot === s.pot; });
        if (!p) { var full = mockDashboard("ok"); d.pots = full.pots; d.series = full.series; d.waterings = full.waterings; d.stats = full.stats; d.done = full.done; p = d.pots[0]; }
        p.name = s.name || "鉢" + s.pot; p.crop = s.crop; p.planting_date = s.planting_date; p.mode = s.mode;
        p.constant_ml = s.constant_ml; p.constant_trigger_pct = s.constant_trigger_pct;
        p.trigger_pct = s.mode === "constant" ? s.constant_trigger_pct : (1 - MZ.CROPS[s.crop].p) * 100;
      }
      if (action === "deleteSetting") d.pots = d.pots.filter(function (x) { return x.pot !== extra.pot; });
      if (action === "markTask") { d.done[extra.pot] = d.done[extra.pot] || {}; if (extra.done) d.done[extra.pot][extra.task] = new Date(Date.now()).toISOString(); else delete d.done[extra.pot][extra.task]; }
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
