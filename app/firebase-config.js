// Firebase の設定（Firebase コンソール →「プロジェクトの設定」→「マイアプリ」のウェブアプリからコピーする）
// この値は公開されても問題ない種類のもの（ブラウザに配る前提の値）。
// ※ サービスアカウントの秘密鍵は絶対にここへ書かない（GAS のスクリプト プロパティにだけ置く）。
export const firebaseConfig = {
  apiKey: "AIzaSyDPLQoJ6JvqPW2X9KEm4tznRpSZtaExAug",
  authDomain: "mizumiru-6bc8e.firebaseapp.com",
  projectId: "mizumiru-6bc8e",
  storageBucket: "mizumiru-6bc8e.firebasestorage.app",
  messagingSenderId: "553745563247",
  appId: "1:553745563247:web:7485238b6ff95aa70fd79a",
};

// Firebase コンソール →「プロジェクトの設定」→「Cloud Messaging」→「ウェブ プッシュ証明書」の鍵ペア（公開鍵）
export const vapidKey = "BBwRXXXJvPupQdBNPzapuz3HH2j6MP-otUTUjbIVeZ6cF03gGVfNnLp2Ve2K_xK0gFQ7dWR49OS4CwwMIMCfPLE";
