/* logic.js  画面に出す「判断できる形」の値を作る純粋関数（DOM を使わない。Node のテストでも動く ES5）
 *
 * UI仕様メモの原則4「数値は判断できる形で出す」と、3.2 ホームの状態サマリーの中身をここで決める。
 * 入力は GAS の apiDashboard の結果（d）と、いまの時刻（nowMs）だけ。
 */
var MZ = (function () {
  "use strict";

  var CROPS = {
    radish: { label: "ラディッシュ", p: 0.30 },
    spinach: { label: "ほうれん草", p: 0.20 }
  };
  // 古いデータの段階（UI仕様メモ 4。境界は未決定のため仮の値。連絡なしの時間は GAS の OFFLINE_HOURS に合わせる）
  var STALE_MIN = 30;            // これより古いと「○分前のデータです」（装置は10〜15分ごとに送る）
  var DEFAULT_OFFLINE_H = 3;     // これより古いと「連絡がありません」
  var SOON_MARGIN = 5;           // 開始ラインまで あと5%以下なら「そろそろ水やり」
  var WINDOWS = [[6, 9], [16, 18]];   // 水やり時間帯（時、日本時間）
  var HOUR = 3600 * 1000, MIN = 60 * 1000, DAY = 24 * HOUR;

  function t(ts) { var x = new Date(ts).getTime(); return isFinite(x) ? x : null; }
  function cropOf(p) { return CROPS[p.crop] || { label: p.crop, p: 0.3 }; }
  function triggerOf(p) {
    if (typeof p.trigger_pct === "number") return p.trigger_pct;
    return p.mode === "constant" ? p.constant_trigger_pct : (1 - cropOf(p).p) * 100;
  }

  /** 「たった今」「5分前」「3時間前」「2日前」 */
  function relTime(ts, nowMs) {
    var x = t(ts);
    if (x === null) return "–";
    var m = Math.max(0, Math.floor((nowMs - x) / MIN));
    if (m < 1) return "たった今";
    if (m < 60) return m + "分前";
    var h = Math.floor(m / 60);
    if (h < 24) return h + "時間前";
    return Math.floor(h / 24) + "日前";
  }

  /** いちばん新しい受信（全部の鉢の latest.ts の最大） */
  function lastReceived(d) {
    var best = null;
    (d.pots || []).forEach(function (p) {
      var x = p.latest && t(p.latest.ts);
      if (x !== null && x !== undefined && (best === null || x > best)) best = x;
    });
    return best;
  }

  /** データの新しさ: fresh / stale（古い）/ offline（連絡なし）/ none（まだ1件もない） */
  function freshness(d, nowMs) {
    var last = lastReceived(d);
    var offH = (d.offline_hours >= 1 && d.offline_hours <= 72) ? d.offline_hours : DEFAULT_OFFLINE_H;
    if (last === null) return { level: "none", last: null, ageMin: null, offlineHours: offH };
    var age = Math.max(0, (nowMs - last) / MIN);
    var level = age >= offH * 60 ? "offline" : (age >= STALE_MIN ? "stale" : "fresh");
    return { level: level, last: new Date(last).toISOString(), ageMin: Math.floor(age), offlineHours: offH };
  }

  /** 鉢ごとの困りごと。c: crit（赤）/ warn（黄）。say: 何が起きたか、act: 次にすること */
  function potIssues(p) {
    var l = p.latest, out = [];
    if (!l) return out;
    if (l.water_ok === false) out.push({ c: "crit", key: "water", say: "タンクの水がありません", act: "水やりは止まっています。水を足したら「水を足した」を押してください。" });
    if (l.soil_state === "NONE" || l.reason === "SENSOR_FAULT") out.push({ c: "crit", key: "sensor", say: "土のセンサーが読めません", act: "センサーの線と、ブレッドボードの電源の線を確かめてください。安全のため水やりは止まっています。" });
    else if (l.soil_state === "ONLY1" || l.soil_state === "ONLY2") out.push({ c: "warn", key: "sensor1", say: "土のセンサー" + (l.soil_state === "ONLY1" ? "2" : "1") + "本目が異常です", act: "もう1本で水やりを続けています。線が抜けていないか確かめてください。" });
    if (l.soil_diff && l.soil_state === "BOTH") out.push({ c: "warn", key: "diff", say: "センサー2本の値が離れています", act: "2本の差す深さと場所をそろえてください。" });
    if (l.reason === "FREEZE") out.push({ c: "warn", key: "freeze", say: "寒いので水やりを止めています", act: "暖かくなると自動で再開します。何もしなくて大丈夫です。" });
    return out;
  }

  /** 開始ラインまでの余裕（%）。マイナスなら下回っている */
  function headroom(p) {
    var l = p.latest;
    if (!l || typeof l.soil_pct !== "number") return null;
    return Math.round(l.soil_pct - triggerOf(p));
  }

  /**
   * ホーム先頭の状態サマリー。
   * state: ok（順調）/ soon（そろそろ水やり）/ offline（連絡なし）/ check（要確認）/ empty（鉢なし）
   * face : smile / worried / sleep / dizzy（マスコットの表情。必ず label と一緒に出す）
   * color: ok / warn / crit
   */
  function summary(d, nowMs) {
    var pots = d.pots || [];
    var fr = freshness(d, nowMs);
    var base = { fresh: fr, issues: [], msg2: "" };
    function out(o) { for (var k in base) if (!(k in o)) o[k] = base[k]; return o; }
    if (!pots.length) return out({ state: "empty", label: "鉢が未登録です", face: "smile", color: "warn",
      msg: "育てる野菜と種まきの日を登録すると、水やりが始まります。", act: "register" });
    if (fr.level === "none") return out({ state: "offline", label: "連絡がありません", face: "sleep", color: "warn",
      msg: "装置からの記録がまだ1件も届いていません。", act: "装置の電源を入れて、Wi-Fiにつながるまで10〜15分お待ちください。" });

    // 困りごとを急ぐ順に並べる（赤 → 黄 → 開始ライン以下）。1つ目を見出しの一言に、2つ目をその下の1行に出す
    var issues = [];
    pots.forEach(function (p) { potIssues(p).forEach(function (x) { x.pot = p.pot; issues.push(x); }); });
    // タンク：フロートスイッチが「水なし」でなくても、推定の残りが10%以下なら知らせる（水切れはいつも先頭）
    var tk = tankInfo(d, nowMs);
    if (!tk.empty && tk.known && tk.level === "crit") issues.push({ c: "crit", key: "tank",
      say: tk.remain_ml <= 0 ? "タンクの水が空のようです（推定）" : "タンクの水が残りわずかです（推定 約" + Math.round(tk.remain_ml) + "mL）",
      act: "タンクに水を足してから、「水を足した」を押してください。" });
    var rank = function (x) { return (x.key === "water" || x.key === "tank") ? 0 : (x.c === "crit" ? 1 : 2); };
    issues.sort(function (a, b) { return rank(a) - rank(b); });
    var low = null;
    pots.forEach(function (p) { var h = headroom(p); if (h !== null && h <= SOON_MARGIN && (low === null || h < low.h)) low = { p: p, h: h }; });
    var waterEmpty = issues.some(function (x) { return x.key === "water"; });
    var lowLine = low ? (low.h <= 0
      ? "土の水分が開始ラインを下回っています（" + Math.round(low.p.latest.soil_pct) + "%）。" + (waterEmpty ? "水を足すと、" + nextWindowText(nowMs) + "水やりします。" : "")
      : "開始ラインまで あと" + low.h + "%です。") : "";
    var lines = issues.map(function (x) { return x.say + "。"; });
    if (lowLine) lines.push(lowLine);
    base.issues = issues;
    var past = "最後の記録では、";

    if (fr.level === "offline") return out({ state: "offline", label: "連絡がありません", face: "sleep", color: "crit",
      msg: "最後の連絡から" + ageText(fr.ageMin) + "経っています。今の土の状態は分かりません。", msg2: lines.length ? past + lines[0] : "",
      act: "装置の電源とWi-Fiを確かめてください。" });
    if (fr.level === "stale") return out({ state: "stale", label: "データが古いです", face: "sleep", color: "warn",
      msg: "最後の連絡から" + ageText(fr.ageMin) + "経っています。今の土の状態は分かりません。", msg2: lines.length ? past + lines[0] : "",
      act: "装置は10〜15分ごとに記録を送ります。しばらく待っても戻らないときは、装置の電源とWi-Fiを確かめてください。" });
    if (issues.length) return out({ state: "check", label: "要確認", face: "dizzy", color: issues[0].c === "crit" ? "crit" : "warn",
      msg: lines[0], msg2: lines[1] || "", act: issues[0].act });
    if (low) return out({ state: "soon", label: "そろそろ水やり", face: "worried", color: "warn",
      msg: low.h <= 0 ? "土が開始ラインを下回りました。" : "開始ラインまで あと" + low.h + "%です。",
      act: nextWindowText(nowMs) + "、自動で水をやります。何もしなくて大丈夫です。" });
    return out({ state: "ok", label: "順調", face: "smile", color: "ok", msg: "土の水分は足りています。今日も放っておいて大丈夫です。", act: "" });
  }

  /** 経過時間を「50分」「5時間」「2日」で */
  function ageText(min) {
    if (min < 60) return min + "分";
    if (min < 24 * 60) return Math.floor(min / 60) + "時間";
    return Math.floor(min / 1440) + "日";
  }

  /** 日本時間の「時」 */
  function jstHour(ms) { return new Date(ms + 9 * HOUR).getUTCHours() + new Date(ms + 9 * HOUR).getUTCMinutes() / 60; }

  /** 次の（またはいまの）水やり時間帯の説明 */
  function nextWindowText(nowMs) {
    var h = jstHour(nowMs);
    for (var i = 0; i < WINDOWS.length; i++) {
      if (h >= WINDOWS[i][0] && h < WINDOWS[i][1]) return "いまの時間帯（" + WINDOWS[i][1] + "時まで）";
      if (h < WINDOWS[i][0]) return "今日の" + WINDOWS[i][0] + "時から";
    }
    return "明日の" + WINDOWS[0][0] + "時から";
  }
  function windowsText() { return WINDOWS.map(function (w) { return w[0] + "〜" + w[1] + "時"; }).join("・"); }

  /** 1日あたりの使用量（直近3日の給水の平均。記録が3日分ないときは、ある日数で割る） */
  function dailyUse(d, nowMs) {
    var since = nowMs - 3 * DAY, sum = 0, first = null;
    (d.waterings || []).forEach(function (w) {
      var x = t(w.ts);
      if (x !== null && x >= since && x <= nowMs) { sum += w.ml; if (first === null || x < first) first = x; }
    });
    if (!sum) return 0;
    var days = Math.max(1, (nowMs - Math.min(first, nowMs)) / DAY);
    days = Math.min(3, Math.max(days, 1));
    return sum / days;
  }

  /** タンク: 残量と「あと約○日分」。empty はフロートが水なしを検知しているとき */
  function tankInfo(d, nowMs) {
    var tk = d.tank || {};
    var empty = (d.pots || []).some(function (p) { return p.latest && p.latest.water_ok === false; });
    var use = dailyUse(d, nowMs);
    var known = !!tk.known;
    var remain = empty ? 0 : (known ? tk.remain_ml : null);
    var days = (remain !== null && use > 0) ? Math.floor(remain / use) : null;
    var level = empty ? "crit" : (!known ? "unknown" : (tk.remain_pct <= 10 ? "crit" : (tk.remain_pct <= 25 ? "warn" : "ok")));
    return { empty: empty, known: known, cap_ml: tk.cap_ml, remain_ml: remain, remain_pct: empty ? 0 : (known ? tk.remain_pct : null),
             daily_ml: Math.round(use), days: days, level: level, refill_at: tk.refill_at || null };
  }

  /** 水やりの履歴に、その前後の土の湿りをひもづける（前＝水やり時刻以前で最も近い値、後＝30分〜3時間後の最初の値） */
  function historyWithSoil(d, limit) {
    var out = [];
    (d.waterings || []).slice(0, limit || 20).forEach(function (w) {
      var s = (d.series || {})[w.pot] || [], x = t(w.ts), before = null, after = null;
      for (var i = 0; i < s.length; i++) {
        var y = t(s[i][0]);
        if (y === null) continue;
        if (y <= x) before = s[i][1];
        else if (after === null && y >= x + 30 * MIN && y <= x + 3 * HOUR) after = s[i][1];
      }
      out.push({ ts: w.ts, pot: w.pot, ml: w.ml, before: before, after: after,
                 change: (before !== null && after !== null) ? Math.round(after - before) : null });
    });
    return out;
  }

  /** 種まきから何日目か（日本時間の日付で数える。種まきの日を1日目とする） */
  function dayOf(p, nowMs) {
    return Math.max(0, Math.floor((nowMs - new Date(p.planting_date + "T00:00:00+09:00").getTime()) / DAY)) + 1;
  }

  return { CROPS: CROPS, STALE_MIN: STALE_MIN, WINDOWS: WINDOWS, cropOf: cropOf, triggerOf: triggerOf, relTime: relTime,
           lastReceived: lastReceived, freshness: freshness, potIssues: potIssues, headroom: headroom, summary: summary,
           nextWindowText: nextWindowText, ageText: ageText, windowsText: windowsText, dailyUse: dailyUse, tankInfo: tankInfo,
           historyWithSoil: historyWithSoil, dayOf: dayOf };
})();
if (typeof module !== "undefined" && module.exports) module.exports = MZ;
