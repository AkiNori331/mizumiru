# アプリB（ミズミル 本番UI＋プッシュ通知）

公開場所：https://akinori331.github.io/mizumiru/app/
仕様：プロジェクトの「ミズミル_本番UI仕様メモ_1207.md」

ホーム画面に追加して使うアプリ（PWA）です。データは今までどおり GAS（スプレッドシート）にあり、
アプリは `fetch` で GAS に取りに行きます。GAS 側の準備は `../gas/README.md`。

## ファイル
| ファイル | 役割 |
|---|---|
| index.html / style.css | 画面の枠と見た目（色の役割は固定、文字は大きめ） |
| app.js | 画面（接続・ホーム・鉢の詳細・記録・設定・鉢の登録・通知の欄） |
| logic.js | 「判断できる形」の計算（状態サマリー、古いデータ、あと何日分、前後の水分）。`node test/logic.test.js` |
| tasks.js | 作業の目安（アプリAと同じもの） |
| demo.js | 未接続のときに見せる見本データ |
| api.js | GAS との通信。合言葉はこのスマホの中だけに保存 |
| push.js / sw.js | 通知（Firebase）。sw.js はアプリが閉じていても通知を受ける係 |
| config.js | GAS の URL |
| firebase-config.js / firebase-config-sw.js | Firebase の設定（公開してよい値だけ） |

## 使えるようにする手順
1. `config.js` に GAS の `/exec` の URL を書く
2. GAS に `../gas/appb.gs` を入れて、doPost を入れ替え、新バージョンでデプロイ
3. （通知）Firebase プロジェクトを作る
   - 「プロジェクトの設定」→「マイアプリ」でウェブアプリを追加 → `firebaseConfig` を `firebase-config.js` と `firebase-config-sw.js` に貼る
   - 「Cloud Messaging」→「ウェブ プッシュ証明書」→「鍵ペアを生成」→ 公開鍵を `firebase-config.js` の `vapidKey` に貼る
   - 「サービスアカウント」→「新しい秘密鍵を生成」→ JSON を GAS のスクリプトのプロパティ `FCM_SERVICE_ACCOUNT` に貼る（**リポジトリやチャットには貼らない**）

## iPhone で確かめる
1. Safari で公開場所を開く（iOS 16.4 以降）→ 共有 →「ホーム画面に追加」→ アイコンから開き直す
2. 合言葉を入れて接続（次からは自動で接続）
3. 設定タブ →「通知」→「通知をオンにする」→ 許可 →「テスト通知を送る」
4. **アプリを閉じた状態**でも届くか確かめる

## つなぐ用QR
`https://akinori331.github.io/mizumiru/app/?pair=合言葉` を QR にすると、読むだけで接続できます（開いたあと、アドレスから合言葉は消します）。
