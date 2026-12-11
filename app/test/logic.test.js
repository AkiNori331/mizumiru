// node app/test/logic.test.js
const assert = require('assert');
const MZ = require('../logic.js');
let n = 0; const test = (name, fn) => { fn(); n++; console.log('ok', n, name); };

const NOW = Date.parse('2026-12-07T10:00:00+09:00');
const ago = (min) => new Date(NOW - min * 60000).toISOString();
const pot = (latest, extra) => Object.assign({ pot: 1, name: '鉢1', crop: 'radish', mode: 'proposed', planting_date: '2026-11-18',
  constant_ml: 100, constant_trigger_pct: 40, trigger_pct: 70, latest, today_ml: 0 }, extra || {});
const L = (extra) => Object.assign({ ts: ago(5), soil_pct: 85, temp_c: 10, water_ok: true, reason: 'OK', soil_state: 'BOTH', soil_diff: false }, extra || {});
const data = (pots, extra) => Object.assign({ ok: true, now: new Date(NOW).toISOString(), pots, series: {}, waterings: [], tank: { cap_ml: 2000, known: false } }, extra || {});

test('relTime', () => {
  assert.strictEqual(MZ.relTime(ago(0.5), NOW), 'たった今');
  assert.strictEqual(MZ.relTime(ago(12), NOW), '12分前');
  assert.strictEqual(MZ.relTime(ago(185), NOW), '3時間前');
  assert.strictEqual(MZ.relTime(ago(60 * 50), NOW), '2日前');
  assert.strictEqual(MZ.relTime('x', NOW), '–');
});
test('freshness: 30分で古い、OFFLINE_HOURS で連絡なし、記録なしは none', () => {
  assert.strictEqual(MZ.freshness(data([pot(L())]), NOW).level, 'fresh');
  assert.strictEqual(MZ.freshness(data([pot(L({ ts: ago(45) }))]), NOW).level, 'stale');
  assert.strictEqual(MZ.freshness(data([pot(L({ ts: ago(181) }))]), NOW).level, 'offline');
  assert.strictEqual(MZ.freshness(data([pot(L({ ts: ago(181) }))], { offline_hours: 6 }), NOW).level, 'stale');
  assert.strictEqual(MZ.freshness(data([pot(null)]), NOW).level, 'none');
});
test('summary: 順調 / そろそろ / 要確認（黄・赤）/ 連絡なし / 鉢なし', () => {
  let s = MZ.summary(data([pot(L())]), NOW);
  assert.deepStrictEqual([s.state, s.label, s.face, s.color], ['ok', '順調', 'smile', 'ok']);
  s = MZ.summary(data([pot(L({ soil_pct: 73 }))]), NOW);
  assert.deepStrictEqual([s.state, s.face], ['soon', 'worried']);
  assert.ok(/あと3%/.test(s.msg));
  s = MZ.summary(data([pot(L({ soil_pct: 60 }))]), NOW);
  assert.ok(/下回りました/.test(s.msg));
  s = MZ.summary(data([pot(L({ soil_state: 'ONLY2' }))]), NOW);
  assert.deepStrictEqual([s.state, s.color, s.face], ['check', 'warn', 'dizzy']);
  assert.ok(/1本目/.test(s.msg));
  s = MZ.summary(data([pot(L({ water_ok: false, soil_state: 'ONLY1' }))]), NOW);
  assert.deepStrictEqual([s.state, s.color], ['check', 'crit']);
  assert.ok(/タンク/.test(s.msg) && /水を足した/.test(s.act), '赤が先、行動まで書く');
  s = MZ.summary(data([pot(L({ ts: ago(300), water_ok: false }))]), NOW);
  assert.deepStrictEqual([s.state, s.face, s.label], ['offline', 'sleep', '連絡がありません']);
  assert.ok(/電源とWi-Fi/.test(s.act));
  s = MZ.summary(data([pot(null)]), NOW);
  assert.strictEqual(s.state, 'offline');
  assert.ok(/1件も/.test(s.msg));
  s = MZ.summary(data([]), NOW);
  assert.deepStrictEqual([s.state, s.act], ['empty', 'register']);
});
test('summary: 古いデータは「順調」にしない。今の状態は分からないと書き、問題は「最後の記録では」で2行目に', () => {
  let s = MZ.summary(data([pot(L({ ts: ago(50) }))]), NOW);
  assert.deepStrictEqual([s.state, s.label, s.fresh.level], ['stale', 'データが古いです', 'stale']);
  assert.strictEqual(s.msg, '最後の連絡から50分経っています。今の土の状態は分かりません。');
  s = MZ.summary(data([pot(L({ ts: ago(50), water_ok: false }))]), NOW);
  assert.ok(/^最後の記録では、タンクの水がありません/.test(s.msg2));
  s = MZ.summary(data([pot(L({ ts: ago(300) }))]), NOW);
  assert.strictEqual(s.msg, '最後の連絡から5時間経っています。今の土の状態は分かりません。');
});
test('summary: 問題が2つ（水切れ＋開始ライン以下）は、急ぐ方を1行目、もう1つを2行目に', () => {
  const s = MZ.summary(data([pot(L({ water_ok: false, soil_pct: 65 }))]), NOW);
  assert.strictEqual(s.msg, 'タンクの水がありません。');
  assert.ok(/開始ラインを下回っています（65%）/.test(s.msg2) && /水を足すと/.test(s.msg2));
});
test('nextWindowText: 時間帯の前・中・後', () => {
  const at = (hm) => Date.parse('2026-12-07T' + hm + ':00+09:00');
  assert.strictEqual(MZ.nextWindowText(at('05:00')), '今日の6時から');
  assert.strictEqual(MZ.nextWindowText(at('07:30')), 'いまの時間帯（9時まで）');
  assert.strictEqual(MZ.nextWindowText(at('10:00')), '今日の16時から');
  assert.strictEqual(MZ.nextWindowText(at('19:00')), '明日の6時から');
  assert.strictEqual(MZ.windowsText(), '6〜9時・16〜18時');
});
test('tankInfo: あと約○日分 / 未登録 / 空', () => {
  const w = [{ ts: ago(60), pot: 1, ml: 100 }, { ts: ago(60 * 25), pot: 1, ml: 100 }, { ts: ago(60 * 49), pot: 1, ml: 100 }];
  let ti = MZ.tankInfo(data([pot(L())], { waterings: w, tank: { cap_ml: 2000, known: true, remain_ml: 1500, remain_pct: 75 } }), NOW);
  assert.strictEqual(ti.daily_ml, Math.round(300 / (49 / 24)));
  assert.strictEqual(ti.days, Math.floor(1500 / (300 / (49 / 24))));
  assert.strictEqual(ti.level, 'ok');
  ti = MZ.tankInfo(data([pot(L())], { waterings: w }), NOW);
  assert.deepStrictEqual([ti.level, ti.days], ['unknown', null]);
  ti = MZ.tankInfo(data([pot(L({ water_ok: false }))], { waterings: w, tank: { cap_ml: 2000, known: true, remain_ml: 900, remain_pct: 45 } }), NOW);
  assert.deepStrictEqual([ti.empty, ti.remain_ml, ti.level, ti.days], [true, 0, 'crit', 0]);
  ti = MZ.tankInfo(data([pot(L())], { tank: { cap_ml: 2000, known: true, remain_ml: 400, remain_pct: 20 } }), NOW);
  assert.deepStrictEqual([ti.level, ti.days], ['warn', null], '水やりの記録がなければ日数は出さない');
});
test('historyWithSoil: 前後の水分をひもづける', () => {
  const series = { 1: [[ago(70), 66], [ago(60), 65], [ago(50), 70], [ago(20), 82], [ago(10), 81]] };
  const h = MZ.historyWithSoil(data([pot(L())], { series, waterings: [{ ts: ago(60), pot: 1, ml: 80 }] }));
  assert.deepStrictEqual(h[0], { ts: ago(60), pot: 1, ml: 80, before: 65, after: 82, change: 17 });
  const h2 = MZ.historyWithSoil(data([pot(L())], { series: {}, waterings: [{ ts: ago(60), pot: 1, ml: 80 }] }));
  assert.strictEqual(h2[0].change, null);
});
test('headroom と dayOf', () => {
  assert.strictEqual(MZ.headroom(pot(L({ soil_pct: 81.6 }))), 12);
  assert.strictEqual(MZ.headroom(pot(null)), null);
  assert.strictEqual(MZ.dayOf(pot(null), NOW), 20);   // 種まきの日 = 1日目
});
test('summary: フロートは「水あり」でも推定の残りが0%なら、タンクをいちばん先に出す', () => {
  const s = MZ.summary(data([pot(L({ soil_diff: true, soil_pct: 60 }))], { tank: { cap_ml: 2000, known: true, remain_ml: 0, remain_pct: 0 } }), NOW);
  assert.deepStrictEqual([s.state, s.color], ['check', 'crit']);
  assert.ok(/タンクの水が空のよう/.test(s.msg), s.msg);
  assert.ok(/センサー2本/.test(s.msg2), s.msg2);
  assert.ok(/水を足した/.test(s.act));
});
console.log('\n' + n + ' 件すべて通過');
