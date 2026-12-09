/* demo.js  見本データ（未接続のときに「どんな画面か」を見せる。UI仕様メモ 3.1）
 * いまの装置と同じ1鉢（ラディッシュ・センサー2本）。時刻は「いま」から逆算するので、相対時刻も自然に出る。
 */
var MZDemo = (function () {
  "use strict";
  var P = { radish: 0.30, spinach: 0.20 };
  function make(nowMs) {
    var now = nowMs || Date.now(), step = 30 * 60 * 1000, t0 = now - 72 * 3600 * 1000;
    var sown = new Date(now - 19 * 86400000 + 9 * 3600000).toISOString().slice(0, 10);
    var trig = (1 - P.radish) * 100, pct = 82, last = -1e15, series = [], waterings = [], tot = 0, shots = 0, inr = 0, n = 0, todayMl = 0;
    var todayStart = new Date(new Date(now + 9 * 3600000).toISOString().slice(0, 10) + "T00:00:00+09:00").getTime();
    for (var t = t0 - (t0 % step); t <= now; t += step) {
      var h = (new Date(t).getUTCHours() + 9) % 24;
      var daylight = (h >= 6 && h < 18) ? Math.sin(Math.PI * (h - 6) / 12) : 0;
      pct -= daylight * 0.9 + 0.08;
      series.push([new Date(t).toISOString(), Math.round(pct * 10) / 10]);   // 記録は水やりの前に測った値
      if (pct <= trig && ((h >= 6 && h < 9) || (h >= 16 && h < 18)) && t - last >= 30 * 60 * 1000) {
        var ml = Math.round(Math.max(10, Math.min(150, (100 - pct) / 100 * 30 * 31.4 * 0.5)));
        pct = Math.min(95, pct + ml / 31.4 / 30 * 100 * 1.4); last = t; tot += ml; shots++;
        waterings.push({ ts: new Date(t).toISOString(), pot: 1, ml: ml });
        if (t >= todayStart) todayMl += ml;
      }
      n++; if (pct >= trig) inr++;
    }
    var lr = series[series.length - 1];
    var lastTs = new Date(now - 6 * 60000).toISOString();
    waterings.sort(function (a, b) { return a.ts < b.ts ? 1 : -1; });
    var refill = new Date(now - 4 * 86400000).toISOString(), used = 0;
    waterings.forEach(function (w) { if (w.ts >= refill) used += w.ml; });
    return {
      ok: true, demo: true, now: new Date(now).toISOString(), max_pots: 1, offline_hours: 3,
      pots: [{ pot: 1, name: "鉢1", crop: "radish", mode: "proposed", planting_date: sown, constant_ml: 100, constant_trigger_pct: 40,
               trigger_pct: trig, today_ml: todayMl,
               latest: { ts: lastTs, soil_pct: lr[1], temp_c: 9.4, water_ok: true, reason: "OK", soil_state: "BOTH", soil_diff: false } }],
      series: { 1: series }, waterings: waterings,
      log: [], stats: { 1: { total_ml: tot, shots: shots, in_range_pct: Math.round(100 * inr / n) } },
      done: { 1: {} },
      tank: { cap_ml: 2000, refill_at: refill, used_ml: used, remain_ml: Math.max(0, 2000 - used), remain_pct: Math.round(100 * Math.max(0, 2000 - used) / 2000), known: true }
    };
  }
  return { make: make };
})();
if (typeof module !== "undefined" && module.exports) module.exports = MZDemo;
