# GAS（アプリBの窓口と通知）

アプリB（`app/`）は GitHub Pages から、今の GAS の Webアプリ（`/exec` のURL）に `fetch` でデータを取りに行きます。
計算や保存は、今までの `Code.gs` の api〜 関数をそのまま使います。

## 入れ替えの手順
1. GAS のエディタで「ファイルを追加 → スクリプト」→ 名前 `appb` → `appb.gs` の中身を貼る
2. `Code.gs` の `doPost` 関数を、下の「新しい doPost」と入れ替える（変わるのは3か所：先頭の action の振り分け、`accepted.push(r)`、最後の通知）
3. 「デプロイ → デプロイを管理 → 編集（鉛筆）→ バージョン：新バージョン → デプロイ」（URLは変わらない。ESP32 はそのまま）
4. 通知を使うとき（Firebase の準備のあと）
   - スクリプトのプロパティ `FCM_SERVICE_ACCOUNT` に、Firebase の「サービスアカウント → 新しい秘密鍵の生成」でダウンロードした JSON の中身をまるごと貼る
     **この JSON は合言葉と同じくらい大事な秘密。リポジトリやチャットには貼らない**
   - エディタで `setupAppBTriggers` を1回実行（「装置から連絡なし」を1時間ごとに確かめるトリガーができる）
   - 初回は「外部サービスへの接続」の許可を求められるので許可する

## スクリプトのプロパティ（追加分）
| 名前 | 内容 | 未設定のとき |
|---|---|---|
| FCM_SERVICE_ACCOUNT | Firebase のサービスアカウント JSON（秘密） | 通知は送らない（ログの受け取りは今までどおり） |
| APP_URL | 通知を押したときに開くURL | https://akinori331.github.io/mizumiru/app/ |
| OFFLINE_HOURS | 何時間ログが来なければ「連絡なし」にするか（1〜72） | 3 |
| PUSH_TOKENS / ALERT_STATE | アプリが自動で書く。手で触らない | — |

## 通知する場面（UI仕様メモ 5）
| 場面 | いつ鳴るか | 文 |
|---|---|---|
| タンクの水切れ | 届いた最新のログが water_ok=false に**なった瞬間**だけ | 「水を足した」を押すまで案内 |
| 土のセンサー1本が異常 | soil_state が ONLY1/ONLY2 になった瞬間 | 線が抜けていないか |
| 土のセンサー2本とも異常 | soil_state が NONE になった瞬間 | 線と電源を確認 |
| 装置から連絡なし | 最後の受信から OFFLINE_HOURS 時間たったとき（1時間ごとに確認） | 電源とWi-Fiを確認 |

続いている間は鳴らしません（しょっちゅう鳴ると通知を切られるため）。直ったら静かに元に戻ります。水やり完了は通知しません。

## テスト
`Code.gs` の写しを `gas/test/Code.gs` に置いて（リポジトリには入れない）、`node gas/test/appb.test.js`。

## 新しい doPost
```js
function doPost(e) {
  var body;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return json_({ ok: false, error: String(err) }); }
  // アプリB（ホーム画面アプリ）からのリクエストは action が付いている → appb.gs へ
  if (body && typeof body.action === 'string') return json_(handleAppB_(body));

  // ここから下は ESP32 からのログ（これまでと同じ）
  var result, accepted = [];
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    if (!checkToken_(body.token)) return json_({ ok: false, error: 'unauthorized' });
    var recs = body.records;
    if (!Array.isArray(recs)) return json_({ ok: false, error: 'records must be an array' });
    if (recs.length > MAX_BATCH) return json_({ ok: false, error: 'batch too large (max ' + MAX_BATCH + ')' });

    var sheet = getSheet_(SHEET_LOG);
    ensureLogHeaders_(sheet);
    var known = existingIds_(sheet);
    var now = new Date().toISOString();
    var rows = [];
    var dup = 0, bad = 0;
    for (var i = 0; i < recs.length; i++) {
      var r = recs[i];
      if (!r || typeof r.id !== 'string' || r.id.length === 0 || r.id.length > 64) { bad++; continue; }
      if (known[r.id]) { dup++; continue; }
      known[r.id] = true;  // 同一バッチ内の重複も除く
      accepted.push(r);    // ← 追加: 通知の判断に使う
      rows.push([r.id, now, r.ts, r.pot, r.mode, r.crop, num_(r.soil_pct), num_(r.raw), num_(r.temp_c),
                 num_(r.hum_pct), r.water_ok, num_(r.ml), r.reason, num_(r.k), num_(r.et0), num_(r.kc),
                 num_(r.dr_model_mm), num_(r.raw2), soilState_(r.soil_state), r.soil_diff === true]);
    }
    if (rows.length > 0) {
      sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, LOG_HEADERS.length).setValues(rows);
    }
    result = { ok: true, accepted: rows.length, duplicates: dup, rejected: bad };
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
  // 追加: 水切れ・センサー異常に「なった瞬間」だけ通知する（ロックを外してから。失敗してもログは受け取り済み）
  if (accepted.length > 0) notifyFromRecords_(accepted);
  return json_(result);
}

```
