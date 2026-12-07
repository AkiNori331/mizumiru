// サービスワーカー用の Firebase 設定（firebase-config.js と同じ値を書く）
// サービスワーカーでは import が使えないため、別ファイルにしている
self.MIZUMIRU_FIREBASE_CONFIG = {
  apiKey: "ここに apiKey",
  authDomain: "ここに authDomain",
  projectId: "ここに projectId",
  storageBucket: "ここに storageBucket",
  messagingSenderId: "ここに messagingSenderId",
  appId: "ここに appId",
};
