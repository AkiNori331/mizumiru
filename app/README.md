# アプリB（PWA＋プッシュ通知）

公開場所：https://akinori331.github.io/mizumiru/app/

## 試作①：iPhone に通知が届くかを確かめる

### 1. Firebase プロジェクトを作る（Google アカウントで）
1. https://console.firebase.google.com/ で「プロジェクトを追加」（名前は mizumiru など。Google アナリティクスはオフでよい）
2. 「プロジェクトの設定」→「全般」→「マイアプリ」で **ウェブアプリ（</>）** を追加 → 表示された `firebaseConfig` の値を
   `firebase-config.js` と `firebase-config-sw.js` の両方に貼る
3. 「プロジェクトの設定」→「Cloud Messaging」→「ウェブ プッシュ証明書」→「鍵ペアを生成」→ 公開鍵を `firebase-config.js` の `vapidKey` に貼る

### 2. iPhone で開く
1. iPhone の Safari で上の公開場所を開く（iOS 16.4 以降）
2. 共有ボタン →「ホーム画面に追加」→ ホーム画面のアイコンから開き直す
3. 「通知をオンにする」→ 許可
4. 「この端末だけで表示テスト」で通知が出るか確認
5. 「テスト用の宛先」をコピー → Firebase コンソール「Messaging」→「新しいキャンペーン」→「通知」→「テスト メッセージを送信」に貼って送る
6. **アプリを閉じた状態**でも届くか確認する

## ファイル
| ファイル | 役割 |
|---|---|
| index.html | 画面（文字は大きめ） |
| push.js | 通知の許可と宛先（トークン）の取得 |
| sw.js | サービスワーカー。アプリが閉じていても通知を受けて表示する |
| firebase-config.js / firebase-config-sw.js | Firebase の設定（公開してよい値だけ） |
| manifest.webmanifest | ホーム画面に追加したときの名前・アイコン |

**サービスアカウントの秘密鍵はこのリポジトリに置かない**（GAS のスクリプト プロパティにだけ置く）。
