// サービスワーカー：アプリが閉じていても通知を受け取って表示する係
// importScripts はモジュール形式が使えないため、compat 版を読み込む
importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js");
importScripts("./firebase-config-sw.js");

firebase.initializeApp(self.MIZUMIRU_FIREBASE_CONFIG);
const messaging = firebase.messaging();

// data だけのメッセージ（GAS から送る形）を通知として表示する
// notification 付きのメッセージは Firebase が自動で表示するので、ここでは表示しない
messaging.onBackgroundMessage((payload) => {
  if (payload.notification) return;
  const d = payload.data || {};
  return self.registration.showNotification(d.title || "ミズミル", {
    body: d.body || "",
    icon: "icon-192.png",
    tag: d.tag || undefined,   // 同じ種類の通知は上書きして、たまりすぎないようにする
    data: { url: d.url || "./" },
  });
});

// 通知を押したらアプリを開く
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "./", self.registration.scope).href;
  event.waitUntil((async () => {
    const wins = await clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) { await w.focus(); return w.navigate(url); }
    }
    return clients.openWindow(url);
  })());
});
