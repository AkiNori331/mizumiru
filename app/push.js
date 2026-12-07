// 通知の準備をする処理（アプリB 試作①）
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getMessaging, getToken, onMessage, isSupported } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging.js";
import { firebaseConfig, vapidKey } from "./firebase-config.js";

const $ = (id) => document.getElementById(id);
const statusEl = $("status");
const enableBtn = $("enableBtn");

// ホーム画面から開いたか（standalone 表示か）
const isStandalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const iosVer = (navigator.userAgent.match(/OS (\d+)_(\d+)/) || []).slice(1).join(".");

function setStatus(text, cls) {
  statusEl.textContent = text;
  statusEl.className = cls || "";
}

function showEnv(supported) {
  const rows = [
    ["iPhone/iPad", isIOS ? `はい（iOS ${iosVer || "不明"}）` : "いいえ"],
    ["ホーム画面から開いた", isStandalone ? "はい" : "いいえ"],
    ["通知の機能", "Notification" in window ? "あり" : "なし"],
    ["サービスワーカー", "serviceWorker" in navigator ? "あり" : "なし"],
    ["Firebase の通知", supported ? "使える" : "使えない"],
    ["通知の許可", "Notification" in window ? Notification.permission : "-"],
  ];
  $("env").innerHTML = rows.map(([k, v]) => `<li>${k}：${v}</li>`).join("");
}

let messaging = null;
let swReg = null;

async function main() {
  const supported = await isSupported().catch(() => false);
  showEnv(supported);

  if (isIOS && !isStandalone) {
    $("needInstall").classList.remove("hidden");
    setStatus("ホーム画面に追加してから開いてください。", "ng");
    return;
  }
  if (!supported) {
    setStatus("この端末・ブラウザでは通知が使えません。", "ng");
    return;
  }
  if (firebaseConfig.apiKey.startsWith("ここに")) {
    setStatus("Firebase の設定がまだ入っていません（firebase-config.js）。", "ng");
    return;
  }

  // サービスワーカーはこのフォルダ（/mizumiru/app/）の範囲で登録する
  swReg = await navigator.serviceWorker.register("./sw.js", { scope: "./" });
  messaging = getMessaging(initializeApp(firebaseConfig));

  // アプリを開いている間に届いた通知は、Firebase が自動で出さないので自分で出す
  onMessage(messaging, (payload) => {
    const n = payload.notification || payload.data || {};
    swReg.showNotification(n.title || "ミズミル", { body: n.body || "", icon: "icon-192.png" });
  });

  if (Notification.permission === "granted") {
    await fetchToken();
  } else if (Notification.permission === "denied") {
    setStatus("通知が拒否されています。設定アプリ →「通知」→「ミズミル」でオンにしてください。", "ng");
  } else {
    setStatus("下のボタンを押して、通知を許可してください。");
    enableBtn.disabled = false;
  }
}

// iPhone では、許可のお願いはボタンを押したとき（ユーザーの操作）にしか出せない
enableBtn.addEventListener("click", async () => {
  enableBtn.disabled = true;
  const perm = await Notification.requestPermission();
  showEnv(true);
  if (perm === "granted") {
    await fetchToken();
  } else {
    setStatus("通知が許可されませんでした。", "ng");
    enableBtn.disabled = false;
  }
});

async function fetchToken() {
  try {
    const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: swReg });
    if (!token) throw new Error("宛先を取得できませんでした");
    localStorage.setItem("mizumiru_fcm_token", token);
    $("token").value = token;
    $("tokenCard").classList.remove("hidden");
    setStatus("通知はオンです。", "ok");
  } catch (e) {
    setStatus("宛先の取得に失敗しました：" + e.message, "ng");
  }
}

$("copyBtn").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("token").value);
  $("copyBtn").textContent = "コピーしました";
});

// Firebase を通さず、この端末で通知が表示できるかだけを試す
$("localBtn").addEventListener("click", () => {
  swReg.showNotification("ミズミル（表示テスト）", { body: "この端末で通知が表示できました。", icon: "icon-192.png" });
});

main().catch((e) => setStatus("エラー：" + e.message, "ng"));
