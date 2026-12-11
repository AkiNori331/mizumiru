// push.js  通知の準備（許可 → 宛先（FCM トークン）の取得 → GAS に登録）
// Firebase の部品は、使うときにだけ読み込む（設定が空のときや電波が弱いときに、画面の表示を遅らせない）
import { firebaseConfig, vapidKey } from "./firebase-config.js";

const SDK = "https://www.gstatic.com/firebasejs/13.4.0/";
const TOKEN_KEY = "mz_fcm_token";

const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const configured = () => !String(firebaseConfig.apiKey).startsWith("ここに");

let messaging = null, swReg = null;

async function setup() {
  if (messaging) return messaging;
  const [{ initializeApp }, m] = await Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-messaging.js")]);
  if (!(await m.isSupported())) throw new Error("この端末・ブラウザでは通知が使えません");
  swReg = await navigator.serviceWorker.register("./sw.js", { scope: "./" });
  messaging = m.getMessaging(initializeApp(firebaseConfig));
  // アプリを開いている間に届いた通知は Firebase が出さないので、自分で出す
  m.onMessage(messaging, (p) => {
    const n = p.notification || p.data || {};
    swReg.showNotification(n.title || "ミズミル", { body: n.body || "", icon: "icon-192.png", tag: n.tag });
  });
  messaging._mod = m;
  return messaging;
}

/** いまの状態。画面の「通知」欄の出し分けに使う */
function status() {
  if (!("serviceWorker" in navigator) || !("Notification" in window)) {
    if (isIOS && !isStandalone()) return { state: "install", text: "ホーム画面に追加すると、通知を受け取れます。" };
    return { state: "unsupported", text: "この端末・ブラウザでは通知が使えません。" };
  }
  if (isIOS && !isStandalone()) return { state: "install", text: "ホーム画面に追加すると、通知を受け取れます。" };
  if (!configured()) return { state: "noconfig", text: "通知の設定（Firebase）がまだ入っていません。" };
  if (Notification.permission === "denied") return { state: "denied", text: "通知が拒否されています。iPhone の「設定」→「通知」→「ミズミル」でオンにしてください。" };
  if (Notification.permission === "granted" && localStorage.getItem(TOKEN_KEY)) return { state: "on", text: "通知はオンです。タンクの水切れ、土のセンサーの異常、装置から連絡がないときに知らせます。" };
  return { state: "off", text: "通知はオフです。" };
}

/** ボタンを押したときに呼ぶ（iPhone は、ユーザーの操作からでないと許可を求められない） */
async function enable() {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("通知が許可されませんでした。");
  const ms = await setup();
  const token = await ms._mod.getToken(ms, { vapidKey, serviceWorkerRegistration: swReg });
  if (!token) throw new Error("通知の宛先を取得できませんでした。");
  localStorage.setItem(TOKEN_KEY, token);
  return token;
}
function currentToken() { return localStorage.getItem(TOKEN_KEY) || ""; }
function forget() { localStorage.removeItem(TOKEN_KEY); }

/** Firebase を通さず、この端末で通知が表示できるかだけを試す */
async function localTest() {
  const reg = swReg || (await navigator.serviceWorker.register("./sw.js", { scope: "./" }));
  await reg.showNotification("ミズミル（表示テスト）", { body: "この端末で通知が表示できました。", icon: "icon-192.png" });
}

window.MZPush = { status, enable, currentToken, forget, localTest, isIOS, isStandalone };
window.dispatchEvent(new Event("mzpush-ready"));
