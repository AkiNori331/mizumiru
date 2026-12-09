// Firebase の設定（Firebase コンソール →「プロジェクトの設定」→「マイアプリ」のウェブアプリからコピーする）
// この値は公開されても問題ない種類のもの（ブラウザに配る前提の値）。
// ※ サービスアカウントの秘密鍵は絶対にここへ書かない（GAS のスクリプト プロパティにだけ置く）。
export const firebaseConfig = {
  apiKey: "ここに apiKey",
  authDomain: "ここに authDomain",
  projectId: "ここに projectId",
  storageBucket: "ここに storageBucket",
  messagingSenderId: "ここに messagingSenderId",
  appId: "ここに appId",
};

// Firebase コンソール →「プロジェクトの設定」→「Cloud Messaging」→「ウェブ プッシュ証明書」の鍵ペア（公開鍵）
export const vapidKey = "ここに VAPID 公開鍵";
