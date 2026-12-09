/* tasks.js  作業の目安（間引き・追肥・収穫）を、野菜・播種日・今日の日付から計算する。
 *
 * 方針
 *  - 使う人の手間を増やさない: 入力は今までの「野菜」と「播種日」だけ。季節は播種日から自動で決める。
 *  - 日数は「目安の幅」。必ず見た目の目安（cue）と一緒に出す。最後は見た目で判断してもらう。
 *  - 根拠（出典）を各項目に持たせ、画面に出す。出典の弱いものは weak=true（「参考」と表示）。
 *  - 追肥は実験的な機能（experimental=true）。
 *  - ブラウザ(アプリ)とNode(テスト)の両方で動く ES5。外部ライブラリなし。
 *
 * 季節の区切り: 国立天文台 暦要項の二十四節気（立春・立夏・立秋・立冬）。
 *   年により1日ずれるため、2026年の日付（2/4・5/5・8/7・11/7）で固定する（目安なので十分）。
 *
 * 種まきの説明は、本制作で使う 6号鉢（直径18cm）に土のセンサー2本を差す前提。
 *   1か所の粒数・すじの間隔などは公開情報、「何か所」「すじ何本」は鉢の大きさとセンサーの場所から決めた本制作の目安。
 */
var SWTasks = (function () {
  "use strict";

  var SEASONS = {
    spring: { label: "春まき", range: "立春〜立夏の前日" },
    summer: { label: "夏まき", range: "立夏〜立秋の前日" },
    autumn: { label: "秋まき", range: "立秋〜立冬の前日" },
    winter: { label: "冬まき", range: "立冬〜立春の前日" }
  };
  var SRC_SEASON = "国立天文台 暦要項（二十四節気）";

  // 野菜ごとの目安。harvest[季節] = [最短日, 最長日, 出典, weak] / null は「日数の目安なし（見た目で判断）」
  var DATA = {
    radish: {
      harvest: {
        spring: [30, 40, "アタリヤ農園（春・秋 30〜40日）"],
        summer: [20, 30, "サカタのタネ（温かい時期 20〜30日）"],
        autumn: [30, 40, "アタリヤ農園（春・秋 30〜40日）"],
        winter: [50, 80, "アタリヤ農園（冬 50〜80日）"]
      },
      harvestCue: "根の直径が2〜3cmになったら",
      harvestCueSrc: "タキイ種苗",
      sow: { how: "3か所に3粒ずつ（点まき）", detail: "1か所ごとに5cmくらいあけ、土のセンサー2本を差す場所（鉢のふちの向かい合う2か所）はあけておく。まいたら周りの土を薄くかぶせ、芽が出るまで表面を乾かさない", plants: "最後は1か所1本、合計3本",
             src: "甲州市（1か所3粒）／か所数と間隔は本制作の目安" },
      thin: { cue: "本葉が2〜4枚になったら、1か所1本に（元気な株を残し、ほかは根元から抜く）", src: "JAしまね・甲州市" },
      fert: { none: true, cue: "野菜用の培養土（元肥入り）なら、途中の肥料は基本いりません", src: "タキイ種苗" }
    },
    spinach: {
      harvest: {
        spring: [30, 40, "園芸サイトの目安（春まき 30〜40日）", true],
        summer: null,
        autumn: [30, 50, "甲州市（秋まき 30〜50日）"],
        winter: [40, 60, "農林水産省 aff 2019年11月号（冬が旬の品種 40〜60日）"]
      },
      harvestCue: "草丈が20cmくらいになったら",
      harvestCueSrc: "甲州市",
      sow: { how: "真ん中に1本のすじまき（約10粒）", detail: "長さ10cm・深さ1cmくらいの溝をつけ、種を1cm間隔でまく。土のセンサー2本は、すじの両側（鉢のふちの向かい合う2か所）に差す。土をかぶせ、芽が出るまで表面を乾かさない", plants: "最後は3〜5cm間隔で、3〜4本",
              src: "甲州市（1cm間隔・深さ1cm）／すじの本数と長さは本制作の目安" },
      thin: { cue: "本葉が2〜3枚になったら、株の間を3〜5cmに", src: "甲州市" },
      fert: { cue: "葉の色が薄い・育ちが遅いときだけ、本葉3〜4枚のころに1回", src: "園芸サイトの目安", weak: true }
    }
  };

  var DAY = 86400000;

  function ymd(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }
  // 日本時間の日付（播種日）→ その日の0時(JST)のミリ秒
  function jstMidnight(s) { var t = ymd(s); return t ? Date.UTC(t.y, t.m - 1, t.d) - 9 * 3600000 : NaN; }

  function seasonOf(dateStr) {
    var t = ymd(dateStr);
    if (!t) return null;
    var md = t.m * 100 + t.d, k;
    if (md >= 204 && md < 505) k = "spring";
    else if (md >= 505 && md < 807) k = "summer";
    else if (md >= 807 && md < 1107) k = "autumn";
    else k = "winter";
    return { key: k, label: SEASONS[k].label, range: SEASONS[k].range, src: SRC_SEASON };
  }

  function dayOf(dateStr, nowMs) { return Math.max(0, Math.floor((nowMs - jstMidnight(dateStr)) / DAY)); }

  // 1つの作業の状態: later(まだ先) / soon(もうすぐ) / now(時期) / late(過ぎている) / done(済み)
  function stateOf(day, from, to, done, soonDays) {
    if (done) return "done";
    if (day < from - soonDays) return "later";
    if (day < from) return "soon";
    if (to != null && day > to) return "late";
    return "now";
  }

  /**
   * crop: "radish" | "spinach", plantingDate: "yyyy-MM-dd", nowMs: 今の時刻(ms)
   * done: { thin: true, fert: true, harvest: true } のように済んだ作業（任意）
   * 戻り値: { day, season, harvest:{min,max,src,weak}|null, tasks:[...], next: tasks のうち画面に出す1つ（なければ null） }
   */
  function plan(crop, plantingDate, nowMs, done) {
    var c = DATA[crop];
    var season = seasonOf(plantingDate);
    if (!c || !season || !isFinite(nowMs)) return null;
    done = done || {};
    var day = dayOf(plantingDate, nowMs);
    var hv = c.harvest[season.key];
    var harvest = hv ? { min: hv[0], max: hv[1], src: hv[2], weak: !!hv[3] } : null;
    var tasks = [];

    // 種まき（播種日）。説明用。播種日そのものが記録なので「やった」は出さない
    tasks.push({ key: "sow", label: "種まき", none: true, from: 0, to: 0, cue: c.sow.how + "。" + c.sow.detail + "。" + c.sow.plants,
                 src: c.sow.src, state: day >= 1 ? "done" : "now", info: true });

    // 間引き: 収穫の最短日の約1/4から（発芽〜本葉2〜3枚のころ）。日数は目安で、見た目（本葉の枚数）で判断する
    var thinFrom = harvest ? Math.max(5, Math.round(harvest.min / 4)) : 7;
    var thinTo = harvest ? harvest.min : thinFrom + 21;
    tasks.push({ key: "thin", label: "間引き", from: thinFrom, to: thinTo, cue: c.thin.cue, src: c.thin.src,
                 state: stateOf(day, thinFrom, thinTo, done.thin, 3) });

    // 追肥（実験的）: 不要な野菜は「不要」とだけ伝え、作業としては出さない
    if (c.fert.none) {
      tasks.push({ key: "fert", label: "追肥", none: true, experimental: true, cue: c.fert.cue, src: c.fert.src, state: "none" });
    } else {
      var fFrom = thinFrom + 7, fTo = harvest ? Math.max(fFrom, harvest.min - 7) : fFrom + 14;
      tasks.push({ key: "fert", label: "追肥", experimental: true, from: fFrom, to: fTo, cue: c.fert.cue, src: c.fert.src,
                   weak: !!c.fert.weak, state: stateOf(day, fFrom, fTo, done.fert, 3) });
    }

    // 収穫: 最短日の7日前から「もうすぐ」。最長日を7日過ぎたら「過ぎている（取り遅れに注意）」
    if (harvest) {
      tasks.push({ key: "harvest", label: "収穫", from: harvest.min, to: harvest.max + 7, cue: c.harvestCue, src: harvest.src,
                   cueSrc: c.harvestCueSrc, weak: harvest.weak, state: stateOf(day, harvest.min, harvest.max + 7, done.harvest, 7) });
    } else {
      tasks.push({ key: "harvest", label: "収穫", from: null, to: null, cue: c.harvestCue, src: "この季節の日数の目安は未設定（見た目で判断）",
                   cueSrc: c.harvestCueSrc, weak: true, state: done.harvest ? "done" : "unknown" });
    }

    tasks.forEach(function (t) {
      if (t.from != null) {
        t.days_left = Math.max(0, t.from - day);
        t.date_from = new Date(jstMidnight(plantingDate) + t.from * DAY + 9 * 3600000).toISOString().slice(0, 10);
      }
    });

    // 画面に出す1つ: 「時期」→「過ぎている」→「もうすぐ」の順。収穫が済んだら何も出さない
    var next = null, order = ["now", "late", "soon"];
    if (!done.harvest) {
      for (var i = 0; i < order.length && !next; i++) {
        for (var j = 0; j < tasks.length; j++) { if (!tasks[j].info && tasks[j].state === order[i]) { next = tasks[j]; break; } }
      }
    }
    return { day: day, season: season, harvest: harvest, tasks: tasks, next: next };
  }

  // 種まきのしかた（鉢の登録・編集画面で、野菜を選んだときに出す）
  function sowGuide(crop) {
    var c = DATA[crop];
    if (!c) return null;
    return { how: c.sow.how, detail: c.sow.detail, plants: c.sow.plants, src: c.sow.src, thin: c.thin.cue };
  }

  // ホームのカードに出す短い1行（出すものがなければ ""）。見た目の目安などの説明は鉢の詳細画面に出す
  function line(p) {
    if (!p || !p.next) return "";
    var t = p.next;
    if (t.state === "soon") return t.label + "の目安まで あと" + t.days_left + "日ごろ";
    if (t.state === "late") return t.label + "の時期を過ぎています（" + (t.key === "harvest" ? "取り遅れに注意" : "様子を見て") + "）";
    return t.label + "の時期です（くわしくはタップ）";
  }

  return { plan: plan, line: line, sowGuide: sowGuide, seasonOf: seasonOf, DATA: DATA, SEASONS: SEASONS };
})();
if (typeof module !== "undefined" && module.exports) module.exports = SWTasks;

