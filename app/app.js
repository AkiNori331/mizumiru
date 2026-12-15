/* app.js  ミズミル アプリB（本番UI）
 *
 * UI仕様メモ（documents/app-b/ミズミル_本番UI仕様メモ_1207.md）の原則
 *  1. 空白で不安にさせない（未接続・読み込み中・データなしでも「いまの状態＋次にすること」を出す）
 *  2. 状態は色＋文字の両方で伝える
 *  3. 送信は「処理中（進捗＋二重押し不可）→ 完了（トースト）／失敗（理由＋再試行）」の3点セット
 *  4. 数値は判断できる形で（あと何日分・何分前・開始ラインまであと何%）
 *  5. 警告は次の行動まで書く
 *
 * 計算は logic.js（MZ）、作業の目安は tasks.js（SWTasks）、通信は api.js（MZApi）、通知は push.js（MZPush）。
 */
(function () {
  "use strict";

  // ---------------- 小物 ----------------
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const tf = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  const hf = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hour12: false });
  const fmt = (ts) => { try { return tf.format(new Date(ts)); } catch (e) { return "–"; } };
  const comma = (n) => Math.round(n).toLocaleString("ja-JP");
  const now = () => Date.now();
  const todayStr = () => new Date(now() + 9 * 3600000).toISOString().slice(0, 10);
  const md = (s) => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(s || ""); return m ? (+m[1]) + "/" + (+m[2]) : ""; };

  const METHODS = {
    proposed: { label: "野菜に合わせて自動", tag: "おすすめ", desc: "野菜と生育の段階から、水の量とタイミングを装置が自動で決めて水をやります。" },
    constant: { label: "毎回同じ量", tag: "詳細モード", desc: "開始ライン（10〜90%）と1回の量（10〜150mL）を自分で決めます。水やりは装置が自動で行います。" }
  };
  const DEF_ML = 100, DEF_TRIG = 40;
  const LIMITS = "1回 150mL・1日 400mL・ポンプは1回30秒まで";

  const ICO = {
    back: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>'
  };

  /** 水滴マスコット（点目2つ＋笑顔＋双葉）。表情は状態と1対1。必ず文字のラベルと一緒に使う */
  function mascot(face, cls) {
    const faces = {
      smile: '<circle cx="40" cy="63" r="3.6"/><circle cx="60" cy="63" r="3.6"/><path d="M42 72 Q50 80 58 72" fill="none" stroke-width="3.2"/>',
      worried: '<circle cx="40" cy="64" r="3.6"/><circle cx="60" cy="64" r="3.6"/><path d="M33 57 L44 53 M67 57 L56 53" fill="none" stroke-width="3"/><path d="M42 78 Q50 71 58 78" fill="none" stroke-width="3.2"/><path d="M76 44 q4 6 0 9 q-4 -3 0 -9z" fill="#9FD4F5" stroke="none"/>',
      sleep: '<path d="M35 64 Q40 68 45 64 M55 64 Q60 68 65 64" fill="none" stroke-width="3.2"/><path d="M46 75 Q50 78 54 75" fill="none" stroke-width="3"/><text x="70" y="38" font-size="16" font-weight="800" fill="#1F6E9C" stroke="none">z</text><text x="80" y="26" font-size="12" font-weight="800" fill="#1F6E9C" stroke="none">z</text>',
      dizzy: '<path d="M40 63 m-5 0 a5 5 0 1 0 10 0 a3 3 0 1 0 -6 0 a1.2 1.2 0 1 0 2.4 0 M60 63 m-5 0 a5 5 0 1 0 10 0 a3 3 0 1 0 -6 0 a1.2 1.2 0 1 0 2.4 0" fill="none" stroke-width="2.4"/><path d="M41 77 q4.5 -4 9 0 q4.5 4 9 0" fill="none" stroke-width="3"/>'
    };
    return '<svg class="' + (cls || "mascot") + '" viewBox="0 0 100 100" aria-hidden="true">' +
      '<path d="M50 4 v12" stroke="#3C9A3A" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M50 9 C42 0 32 3 31 9 C38 13 46 12 50 9z M50 9 C58 0 68 3 69 9 C62 13 54 12 50 9z" fill="#4CAF50"/>' +
      '<path d="M50 15 C40 30 20 48 20 66 A30 30 0 0 0 80 66 C80 48 60 30 50 15z" fill="#2F8FE0"/>' +
      '<path d="M33 52 C34 44 39 38 43 35" stroke="#8CC8F5" stroke-width="5" stroke-linecap="round" fill="none" opacity=".8"/>' +
      '<g fill="#17201B" stroke="#17201B" stroke-linecap="round">' + (faces[face] || faces.smile) + '</g></svg>';
  }

  // ---------------- 状態 ----------------
  const S = {
    data: null,          // GAS の dashboard の結果
    fetchedAt: null,
    loading: false,
    view: "home",        // connect / home / pot / log / set / register / error
    origin: "home",      // 登録の画面をどのタブから開いたか（下のタブの選択に使う）
    pot: 1,
    edit: false,
    reg: null,           // 鉢登録の入力 {step, rows}
    visible: {},
    loadError: ""
  };
  const pots = () => (S.data && S.data.pots) || [];
  const potOf = (n) => pots().find((p) => p.pot === n) || null;
  const maxPot = () => { const n = Number(S.data && S.data.max_pots); return n >= 1 && n <= 8 ? n : 1; };
  const cropLabel = (k) => (MZ.CROPS[k] || { label: k }).label;
  const custom = (p) => !!p.name && !/^鉢\s?\d+$/.test(p.name) && p.name !== cropLabel(p.crop);
  const title = (p) => custom(p) ? p.name : cropLabel(p.crop);
  const mlabel = (p) => (METHODS[p.mode] || { label: p.mode }).label;
  const doneOf = (p) => ((S.data && S.data.done) || {})[p.pot] || {};
  const planOf = (p) => window.SWTasks ? SWTasks.plan(p.crop, p.planting_date, now(), doneOf(p)) : null;
  const lastWater = (d, pot) => (d.waterings || []).find((w) => w.pot === pot) || null;

  // ---------------- トースト・確認・送信（原則3）----------------
  let toastTimer = null;
  function toast(msg, kind) {
    const box = $("toast");
    box.innerHTML = '<div class="' + (kind === "err" ? "err" : "") + '" role="status">' + esc(msg) + "</div>";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.innerHTML = ""; }, kind === "err" ? 6000 : 3500);
  }

  /** 取り消しにくい操作の前に必ず出す確認（どの操作でも同じ形） */
  function confirmDialog(o) {
    return new Promise((resolve) => {
      const m = document.createElement("div");
      m.className = "modal";
      m.setAttribute("role", "alertdialog");
      m.setAttribute("aria-modal", "true");
      m.innerHTML = '<div class="box"><h2>' + esc(o.title) + "</h2>" + (o.body ? '<div>' + o.body + "</div>" : "") +
        '<div class="btnrow"><button type="button" class="btn secondary" data-r="0">' + esc(o.cancel || "やめる") + '</button>' +
        '<button type="button" class="btn ' + (o.danger ? "danger solid" : "primary") + '" data-r="1">' + esc(o.ok || "OK") + "</button></div></div>";
      m.addEventListener("click", (e) => {
        const b = e.target.closest("[data-r]");
        if (!b && e.target !== m) return;
        m.remove();
        resolve(!!b && b.getAttribute("data-r") === "1");
      });
      document.body.appendChild(m);
      m.querySelector('[data-r="1"]').focus();
    });
  }

  /**
   * 送信の3点セット。area: 進み具合とエラーを出す要素、buttons: 押せなくするボタン
   * 処理中は経過秒を出す（GAS は15秒ほどかかることがあるため、止まっていないと分かるように）
   */
  async function send(o) {
    const area = o.area, btns = (o.buttons || []).filter(Boolean);
    btns.forEach((b) => { b.disabled = true; });
    const t0 = now();
    const paint = () => { if (area) area.innerHTML = '<div class="busy"><span class="spin"></span><span>' + esc(o.busy) + "（" + Math.floor((now() - t0) / 1000) + "秒）</span></div>"; };
    paint();
    const tick = setInterval(paint, 1000);
    let r;
    try { r = await o.run(); } finally { clearInterval(tick); }
    btns.forEach((b) => { b.disabled = false; });
    if (r && r.ok) {
      if (area) area.innerHTML = "";
      if (o.done) toast(o.done);
      if (o.after) await o.after(r);
      return r;
    }
    if (r && r.error === "unauthorized") { logout(r.message); return r; }
    const msg = (r && r.message) || "うまくいきませんでした。";
    if (area) {
      area.innerHTML = '<div class="errbox" role="alert">' + esc(o.fail || "できませんでした") + "：" + esc(msg) +
        '<button type="button" class="btn secondary">もう一度ためす</button></div>';
      area.querySelector("button").onclick = () => send(o);
    } else toast(msg, "err");
    return r;
  }
  const call = (action, extra) => MZApi.call(action, extra);

  // ---------------- 読み込み ----------------
  async function load(opts) {
    if (!MZApi.token()) { S.view = "connect"; render(); return; }
    S.loading = true; paintHeader();
    if (!S.data) render();   // スケルトン
    const r = await call("dashboard");
    S.loading = false;
    if (!r.ok) {
      if (r.error === "unauthorized") { logout(r.message); return; }
      if (!S.data) { S.loadError = r.message; S.view = "error"; render(); }
      else { paintHeader(); toast("更新できませんでした：" + r.message, "err"); }
      return;
    }
    S.data = r; S.fetchedAt = now(); S.loadError = "";
    if (S.view === "error" || S.view === "connect") S.view = "home";
    render();
    if (opts && opts.toast) toast(opts.toast);
  }
  function logout(msg) {
    MZApi.clearToken();
    S.data = null; S.view = "connect"; S.connectErr = msg || "";
    render();
  }

  // ---------------- 上の帯・下のタブ ----------------
  function paintHeader() {
    const w = $("when"), b = $("reload");
    const connected = !!MZApi.token() && S.view !== "connect";
    b.hidden = !connected;
    b.disabled = S.loading;
    b.textContent = S.loading ? "更新中…" : "最新にする";
    w.innerHTML = connected && S.fetchedAt ? "更新 " + esc(hf.format(new Date(S.fetchedAt))) : "";
  }
  function paintNav() {
    // ログイン画面・エラー画面ではナビは押しても何も起きないので出さない。編集中は誤タップで入力が消えないよう出さない
    const editing = S.view === "set" && !!S.edit;
    document.body.classList.toggle("nonav", S.view === "connect" || S.view === "error" || editing);
    document.body.classList.toggle("editing", editing);
    const tab = S.view === "pot" ? "home" : (S.view === "register" ? S.origin : S.view);
    document.querySelectorAll("nav.bar button").forEach((b) => {
      b.disabled = S.view === "connect" || S.view === "error" || S.view === "register" && S.reg && S.reg.sending;
      if (b.getAttribute("data-tab") === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
  }

  // ---------------- 描画 ----------------
  function render() {
    paintHeader(); paintNav();
    const box = $("view");
    if (S.view === "connect") { box.innerHTML = connectHtml(); afterConnect(); return; }
    if (S.view === "error") { box.innerHTML = errorHtml(); return; }
    if (!S.data) { box.innerHTML = skeletonHtml(); return; }
    if (S.view === "home") box.innerHTML = homeHtml(S.data, false);
    else if (S.view === "pot") { box.innerHTML = potHtml(S.data); drawCharts(); }
    else if (S.view === "log") { box.innerHTML = logHtml(S.data); drawCharts(); }
    else if (S.view === "set") { box.innerHTML = setHtml(S.data); paintPush(); }
    else if (S.view === "register") box.innerHTML = regHtml();
  }
  function go(v, opts) {
    if (v === "register") { S.origin = (S.view === "pot" ? "home" : (["home", "log", "set"].includes(S.view) ? S.view : "home")); S.reg = newReg(); }
    if (v !== "set") S.edit = false;
    S.view = v;
    if (opts && opts.pot) S.pot = opts.pot;
    render();
    window.scrollTo(0, 0);
  }

  function skeletonHtml() {
    return '<div class="skel" style="height:170px" aria-label="読み込み中"></div><div class="busy"><span class="spin"></span>装置の記録を読み込んでいます…</div>' +
      '<div class="skel" style="height:190px"></div><div class="skel" style="height:150px"></div>';
  }
  function errorHtml() {
    return '<div class="card summary crit">' + mascot("dizzy") + '<div><div class="label">読み込めませんでした</div><div class="msg">' + esc(S.loadError) + "</div></div>" +
      '<div class="act">電波のよい場所で「もう一度読み込む」を押してください。直らないときは、合言葉を入れ直してください。</div></div>' +
      '<button type="button" class="btn primary" data-act="retry">もう一度読み込む</button>' +
      '<button type="button" class="btn secondary" data-act="relogin">合言葉を入れ直す</button>';
  }

  // ---------------- 3.1 接続・初回 ----------------
  function connectHtml() {
    return '<div class="card stack">' +
      '<div class="cohead">' + mascot("smile", "mascot") +
      '<div><h2>水やり装置につなぎます</h2><div class="sub">合言葉を入れると、あなたの鉢の様子が表示されます。一度入れれば、このスマホが覚えるので次からは入力いりません。</div></div></div>' +
      '<form id="connectForm" class="stack" novalidate><label class="f" id="tokField">合言葉（TOKEN）<input id="tokIn" type="password" autocomplete="current-password" placeholder="16文字以上" aria-describedby="tokErr"></label>' +
      '<div class="ferr" id="tokErr" role="alert">' + esc(S.connectErr || "") + "</div>" +
      '<button class="btn primary" id="tokGo" type="submit">接続する</button><div id="tokBusy"></div></form>' +
      '<div class="sub small">合言葉は、装置に書きこんだものと同じです。</div>' +
      '<div class="orline"><span>または</span></div>' +
      '<button type="button" class="btn secondary" data-act="scan" id="scanBtn">QRを読み取って接続する</button>' +
      '<div class="sub small">つながっているスマホの「設定 → 接続 → つなぐ用QRを出す」で出したQRや、装置に貼ったQRを読みます。</div><div id="scanArea"></div></div>';
  }
  function afterConnect() {
    const f = $("connectForm");
    if (!f) return;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const v = $("tokIn").value.trim(), fld = $("tokField"), err = $("tokErr");
      if (!v) { fld.classList.add("err"); err.textContent = "合言葉を入力してください。"; $("tokIn").focus(); return; }
      if (v.length < 16) { fld.classList.add("err"); err.textContent = "合言葉は16文字以上です。入力をもう一度確かめてください。"; return; }
      fld.classList.remove("err"); err.textContent = "";
      await tryConnect(v, $("tokBusy"), [$("tokGo")]);
    };
    $("tokIn").oninput = () => { $("tokField").classList.remove("err"); $("tokErr").textContent = ""; };
  }
  async function tryConnect(tok, area, buttons) {
    const r = await send({ area, buttons, busy: "接続しています…", fail: "接続できませんでした",
      run: () => MZApi.call("dashboard", {}, tok) });
    if (r && r.ok) {
      MZApi.saveToken(tok); S.connectErr = "";
      S.data = r; S.fetchedAt = now(); S.view = "home"; render();
      toast("装置とつながりました");
    } else if (r && r.error === "unauthorized") {
      const err = $("tokErr"); if (err) { err.textContent = r.message; $("tokField").classList.add("err"); }
      if (area) area.innerHTML = "";
    }
  }

  // ---------------- 3.2 ホーム ----------------
  /**
   * ホームは「植物が主役」（12/7 大木さんの方針）
   *  1) マスコットの一言（状態はここで全部伝わる）
   *  2) 植物のヒーロー（双葉の絵・何日目・次の節目・土の水分）
   *  3) タンク・装置・今日の水やりは細いステータス行。異常なときだけカードに昇格
   */
  function homeHtml(d, demo) {
    const s = MZ.summary(d, now());
    let h = summaryHtml(s);
    if (s.state === "empty") return h + (demo ? "" : '<button type="button" class="btn primary" data-go="register">鉢を登録する</button>');
    (d.pots || []).forEach((p) => { h += potCardHtml(d, p, demo); });
    return h + statusHtml(d, s, demo);
  }
  /** 状態カード。どの状態でも同じ組み立て：［小さいマスコット｜見出し］→ 本文（2つ目の問題は下の行）→ やること → 最後の記録 */
  function summaryHtml(s) {
    const fr = s.fresh || {};
    const seen = fr.last ? "最後の記録 " + MZ.relTime(fr.last, now()) + "（" + fmt(fr.last) + "）" : "最後の記録 まだ届いていません";
    return '<section class="card summary ' + s.color + (fr.level === "stale" ? " stale" : "") + '" aria-label="いまの状態">' + mascot(s.face) +
      '<h2 class="label">' + esc(s.label) + '</h2><div class="sbody"><p class="msg">' + esc(s.msg) + "</p>" +
      (s.msg2 ? '<p class="msg msg2">' + esc(s.msg2) + "</p>" : "") + "</div>" +
      (s.act && s.act !== "register" ? '<p class="act">' + esc(s.act) + "</p>" : "") +
      (s.issues && s.issues.length > 2 ? '<ul class="issues">' + s.issues.slice(2).map((x) => '<li class="' + x.c + '"><b>' + esc(x.say) + "</b>" + esc(x.act) + "</li>").join("") + "</ul>" : "") +
      '<p class="seen">' + esc(seen) + "</p></section>";
  }
  /** 鉢のカード（12/8 大木さんが選んだ形）：名前 → 今の作業 → 次の節目 → 種まきから収穫までの道のり → 水分の帯。写真や絵は入れない */
  function potCardHtml(d, p, demo) {
    const l = p.latest || {}, day = MZ.dayOf(p, now()), pl = planOf(p), past = isPast(d);
    const trig = Math.round(MZ.triggerOf(p)), pct = typeof l.soil_pct === "number" ? Math.round(l.soil_pct) : null, room = MZ.headroom(p);
    let nowTask = "", next = "";
    if (pl) {
      const t = pl.next;
      if (t && (t.state === "now" || t.state === "late")) nowTask = t.label + (t.state === "late" ? "の時期を過ぎています" : "の時期です");
      const up = pl.tasks.filter((x) => !x.info && !x.none && x.from != null && x.state !== "done" && day < x.from + 1).sort((a, b) => a.from - b.from)[0];
      if (up) next = up.label + "まで あと約" + Math.max(0, up.from + 1 - day) + "日（" + md(up.date_from) + "ごろ）";
      else if (t && t.state === "soon") next = SWTasks.line(pl);
    }
    const goal = pl && pl.harvest ? pl.harvest.min : null;
    const marks = pl ? pl.tasks.filter((x) => x.from != null && !x.none && !x.info && goal).map((x) => '<span class="mk' + (day - 1 >= x.from ? " past" : "") + '" style="left:' + Math.min(100, Math.round(100 * x.from / goal)) + '%"><i></i>' + esc(x.label) + "</span>").join("") : "";
    const prog = goal ? Math.min(100, Math.round(100 * (day - 1) / goal)) : null;
    let roomTxt = "まだ記録がありません", roomCls = "";
    if (room !== null) {
      if (room <= 0) { roomTxt = "開始ラインを下回っています"; roomCls = "warn"; }
      else { roomTxt = "開始ラインまで あと" + room + "%"; roomCls = room <= 5 ? "warn" : ""; }
    }
    const tag = demo ? "div" : "button";
    return "<" + tag + (demo ? "" : ' type="button" data-pot="' + p.pot + '"') + ' class="card potcard" aria-label="' + esc(title(p)) + 'の育ち方を見る">' +
      '<div class="pgrid">' + gaugeSvg(pct, trig, roomCls, past) +
      '<div class="pinfo"><div class="crop"><span class="dot ' + esc(p.crop) + '"></span>' + esc(title(p)) + "</div>" +
      '<div class="pday">鉢' + p.pot + "・" + day + "日目</div>" +
      '<div class="room ' + roomCls + '">' + esc(roomTxt) + "</div>" +
      (nowTask ? '<div class="nowtask">' + esc(nowTask) + "</div>" : "") + "</div></div>" + oneSensorNote(l) +
      (next ? '<div class="next">次の節目：<b>' + esc(next) + "</b></div>" : "") +
      (goal ? '<div class="journey" role="img" aria-label="種まきから収穫まで ' + prog + '%"><div class="track"><i style="width:' + prog + '%"></i></div>' + '<span class="mk past" style="left:0%"><i></i>種まき</span>' + marks.replace(">収穫<", ">収穫（" + goal + "日〜）<") + "</div>" : "") +
      (demo ? "" : '<div class="go more">育ち方と作業の目安を見る' + ICO.next + "</div>") + "</" + tag + ">";
  }
  /** 土の水分の丸いメーター（12/15 C 計器ダッシュボード）。270度の弧＋開始ラインの目盛り。
   *  色は 青＝水まわり、開始ラインに近い・下回ったら 黄。数字と文字も必ず添える */
  function gaugeSvg(pct, trig, cls, past) {
    const C = 2 * Math.PI * 66, arc = C * 0.75, v = pct === null ? 0 : Math.max(0, Math.min(100, pct));
    const col = cls === "warn" ? "var(--warn-line)" : "var(--water)";
    const rot = 225 + 2.7 * Math.max(0, Math.min(100, trig));
    return '<svg class="gauge" viewBox="0 0 160 160" role="img" aria-label="' + (past ? "最後の記録では " : "") + "土の水分 " + (pct === null ? "不明" : pct + "%") + "、開始ライン " + trig + '%">' +
      '<circle cx="80" cy="80" r="66" fill="none" style="stroke:var(--track)" stroke-width="14" stroke-linecap="round" stroke-dasharray="' + arc.toFixed(1) + " " + C.toFixed(1) + '" transform="rotate(135 80 80)"/>' +
      (v > 0 ? '<circle cx="80" cy="80" r="66" fill="none" style="stroke:' + col + '" stroke-width="14" stroke-linecap="round" stroke-dasharray="' + (arc * v / 100).toFixed(1) + " " + C.toFixed(1) + '" transform="rotate(135 80 80)"/>' : "") +
      '<line x1="80" y1="4" x2="80" y2="26" style="stroke:var(--fg)" stroke-width="3.5" stroke-linecap="round" transform="rotate(' + rot.toFixed(1) + ' 80 80)"/>' +
      '<text x="80" y="86" text-anchor="middle" class="gnum">' + (pct === null ? "–" : pct) + '<tspan class="gunit">%</tspan></text>' +
      '<text x="80" y="110" text-anchor="middle" class="glab">' + (past ? "最後の記録" : "土の水分") + "</text>" +
      '<text x="80" y="152" text-anchor="middle" class="glab">▲ 開始ライン' + trig + "%</text></svg>";
  }
  /** 鉢の下の4つのパネル（水タンク・今日の水やり・気温・装置）。12/15 C 計器ダッシュボード。
   *  異常なパネルは枠の色＋文字で目立たせ、タンクが少ない時は「水を足した」を全幅で出す。
   *  古いデータの時は、数値に「最後の記録では」を付ける */
  function statusHtml(d, s, demo) {
    const t = MZ.tankInfo(d, now()), fr = s.fresh, p = (d.pots || [])[0], l = p && p.latest, past = isPast(d);
    const pre = past ? "最後の記録では" : "";
    const tankBad = t.empty || t.level === "crit" || t.level === "warn" || t.level === "unknown";
    const devBad = fr.level !== "fresh" || (l && (MZ.potIssues(p).some((x) => x.key !== "water")));
    // 水タンク
    let tn, ts, tc = "";
    if (t.empty) { tn = "空"; ts = "フロートが「水なし」"; tc = "crit"; }
    else if (!t.known) { tn = "–"; ts = "残りは未登録です"; tc = "warn"; }
    else {
      tn = t.remain_pct + '<small>%</small>';
      ts = "約" + comma(t.remain_ml) + "mL" + (t.days !== null ? "<br>あと約" + t.days + "日分" : "");
      if (tankBad) tc = t.level === "crit" ? "crit" : "warn";
    }
    const tword = t.empty ? "空です" : !t.known ? "未登録" : tc === "crit" ? "残りわずか" : tc === "warn" ? "少なめ" : "";
    const fill = t.empty ? 0 : (t.remain_pct || 0);
    let h = '<section class="dtiles" aria-label="今日のこと">';
    h += '<div class="dtile ' + tc + '"><div class="k">水タンク' + (tword ? '<span class="tag ' + (tc || "warn") + '">' + tword + "</span>" : "") + "</div>" +
      (pre ? '<div class="pre">' + pre + "</div>" : "") + '<div class="n">' + tn + '</div><div class="s">' + ts + "</div>" +
      '<div class="tankg ' + tc + '" role="img" aria-label="タンク残量 ' + (t.known && !t.empty ? t.remain_pct + "%" : t.empty ? "0%" : "不明") + '"><i style="height:' + fill + '%"></i></div></div>';
    // 今日の水やり
    const ml = (d.pots || []).reduce((a, q) => a + (q.today_ml || 0), 0);
    const below = (d.pots || []).some((q) => { const r = MZ.headroom(q); return r !== null && r <= 0; });
    const nextTxt = t.empty ? "タンクが空なので止まっています" : past ? "いまの様子は分かりません" : (below ? "次は" + MZ.nextWindowText(now()) : "開始ラインを下回ったら、" + MZ.nextWindowText(now()));
    h += '<div class="dtile ' + (t.empty || past ? "warn" : "") + '"><div class="k">今日の水やり</div>' + (pre ? '<div class="pre">' + pre + "</div>" : "") +
      '<div class="n">' + comma(ml) + '<small>mL</small></div><div class="s">' + esc(nextTxt) + "</div></div>";
    // 気温
    const temp = l && typeof l.temp_c === "number" ? l.temp_c.toFixed(1) + "<small>℃</small>" : "–";
    h += '<div class="dtile"><div class="k">気温</div>' + (pre ? '<div class="pre">' + pre + "</div>" : "") + '<div class="n">' + temp + '</div><div class="s">装置のまわりの気温</div></div>';
    // 装置
    const dn = fr.level === "offline" || fr.level === "none" ? ["連絡なし", "crit"] : fr.level === "stale" ? ["遅れ", "warn"] : devBad ? ["要確認", "warn"] : ["正常", "ok"];
    h += '<div class="dtile ' + (dn[1] === "ok" ? "" : dn[1]) + '"><div class="k">装置</div><div class="n ' + dn[1] + '">' + dn[0] + "</div>" +
      '<div class="s">' + (fr.last ? esc(MZ.relTime(fr.last, now())) + "に連絡" : "まだ連絡がありません") + (l && l.soil_state === "BOTH" && !past ? "<br>センサー2本とも正常" : "") + "</div></div>";
    h += "</section>";
    if (tankBad && !demo) h += '<button type="button" class="btn primary tankbtn" data-act="refill">水を足した</button>';
    if (devBad) h += deviceHtml(d, s);
    h += '<div class="autonote"><span>水やりは自動のみ（' + esc(MZ.windowsText()) + "）</span>" +
      (!tankBad && !demo ? '<button type="button" class="link small" data-act="refill">水を足した</button>' : "") + "</div>";
    return h + (demo ? "" : '<div id="tankArea"></div>');
  }
  const srow = (k, v, c, extra) => '<div class="srow"><span class="sdot ' + c + '" aria-hidden="true"></span><span class="sk">' + esc(k) + '</span><span class="sv">' + esc(v) + "</span>" + (extra || "") + "</div>";

  /** 最後の連絡から時間がたっているとき、値は「いま」ではなく「最後の記録」の話として出す */
  const isPast = (d) => ["stale", "offline"].includes(MZ.freshness(d, now()).level);
  const soilLabel = (d) => isPast(d) ? "最後の記録では 土の水分" : "土の水分";
  const oneSensor = (l) => l && (l.soil_state === "ONLY1" || l.soil_state === "ONLY2" || l.soil_state === "SINGLE");
  const oneSensorNote = (l) => oneSensor(l) ? '<div class="note warn small" style="margin-top:6px">残り1本のセンサーで測っています</div>' : "";

  function tankHtml(d, demo) {
    const t = MZ.tankInfo(d, now());
    const tag = t.empty ? '<span class="tag crit">空です</span>' : t.level === "crit" ? '<span class="tag crit">残りわずか</span>' :
      t.level === "warn" ? '<span class="tag warn">少なめ</span>' : t.level === "ok" ? '<span class="tag water">十分</span>' : '<span class="tag warn">残量は未登録</span>';
    let main, cap;
    if (t.empty) { main = "残り 0 mL（0%）"; cap = "フロートスイッチが「水なし」を検知しています。水を足してから「水を足した」を押してください。"; }
    else if (!t.known) { main = "残りは分かりません"; cap = "水を満タンにしたら「水を足した」を押してください。そこから使った量を引いて残りを計算します。"; }
    else {
      main = "残り 約" + comma(t.remain_ml) + " mL（" + t.remain_pct + "%）";
      cap = "容量 " + comma(t.cap_ml) + "mL・最後に足したのは " + fmt(t.refill_at) + "（推定）";
    }
    const days = t.empty ? '<div class="room" style="color:var(--crit)">あと <span class="num">0</span> 日分</div>' : (t.days !== null ? '<div class="room" style="color:var(--water)">あと約 <span class="num">' + t.days + "</span> 日分</div>" +
      '<div class="sub small">最近の使用量 1日あたり約' + comma(t.daily_ml) + "mL から計算</div>" : (t.known ? '<div class="sub small">最近の水やりの記録がないので、あと何日分かはまだ出せません</div>' : ""));
    return '<section class="card" aria-label="水タンク"><div class="hd"><b>水タンク</b><span class="r">' + tag + "</span></div>" +
      '<div style="font-size:26px;font-weight:800">' + esc(main) + "</div>" + days +
      '<div class="bar tank ' + (t.level === "unknown" ? "" : t.level) + '" role="img" aria-label="タンク残量 ' + (t.remain_pct === null ? "不明" : t.remain_pct + "%") + '"><i style="width:' + (t.remain_pct || 0) + '%"></i></div>' +
      '<div class="sub small">' + esc(cap) + "</div>" +
      (demo ? "" : '<button type="button" class="btn primary" style="margin-top:12px" data-act="refill">水を足した</button><div id="tankArea"></div>') + "</section>";
  }

  function tile(l, v, why, wide) {
    return '<div class="tile' + (wide ? " wide" : "") + '"><span class="l">' + esc(l) + '</span><span class="v"' + (String(v).length > 12 ? ' style="font-size:18px"' : "") + ">" + esc(v) + "</span>" + (why ? '<span class="why">' + esc(why) + "</span>" : "") + "</div>";
  }
  function sensorText(l, past) {
    const m = past
      ? { BOTH: "センサー2本とも正常でした", ONLY1: "2本目が異常でした（1本目で判断）", ONLY2: "1本目が異常でした（2本目で判断）", SINGLE: "1本で判断していました", NONE: "使えるセンサーがありませんでした" }
      : { BOTH: "2本とも正常", ONLY1: "2本目が異常（1本目で判断中）", ONLY2: "1本目が異常（2本目で判断中）", SINGLE: "1本で判断", NONE: "使えるセンサーなし" };
    if (!l || !l.soil_state) return "–";
    const t = (m[l.soil_state] || l.soil_state) + (l.soil_diff ? "・2本の差が大きい" : "");
    return past ? "最後の連絡では、" + t + "。" : t;
  }
  function deviceHtml(d, s) {
    const fr = s.fresh, p = (d.pots || [])[0], l = p && p.latest;
    const st = fr.level === "fresh" ? '<span class="tag ok">つながっています</span>' : fr.level === "stale" ? '<span class="tag warn">記録が遅れています</span>' : '<span class="tag crit">連絡がありません</span>';
    return '<section class="card" aria-label="装置"><div class="hd"><b>装置</b><span class="r">' + st + "</span></div>" +
      '<div class="rows"><div><span class="l">最後の連絡</span><span class="v">' + (fr.last ? esc(MZ.relTime(fr.last, now())) + "<br><small>" + esc(fmt(fr.last)) + "</small>" : "まだありません") + "</span></div>" +
      '<div><span class="l">土のセンサー</span><span class="v">' + esc(sensorText(l, isPast(d))) + "</span></div>" +
      '<div><span class="l">水やり</span><span class="v">自動のみです</span></div></div>' +
      (fr.level === "offline" || fr.level === "none" ? '<div class="note warn" style="margin-top:10px">装置の電源とWi-Fiを確かめてください。装置は10〜15分ごとに記録を送ります。</div>' : "") +
      "</section>";
  }

  // ---------------- 3.4 鉢の詳細 ----------------
  function potHtml(d) {
    const p = potOf(S.pot) || pots()[0];
    if (!p) return emptyHtml("鉢がまだ登録されていません", "鉢を登録すると、ここに土の湿りのグラフと作業の目安が出ます。");
    S.pot = p.pot;
    const l = p.latest || {}, lw = lastWater(d, p.pot), day = MZ.dayOf(p, now());
    const iss = MZ.potIssues(p);
    const room = MZ.headroom(p);
    const tagH = iss.length ? '<span class="tag ' + iss[0].c + '">' + esc(iss[0].say) + "</span>" : room !== null && room <= 5 ? '<span class="tag warn">そろそろ水やり</span>' : l.ts ? '<span class="tag ok">順調</span>' : '<span class="tag warn">記録待ち</span>';
    const nodata = "まだデータがありません", past = isPast(d);
    return '<div class="backrow"><button type="button" class="back" data-go="home" aria-label="ホームにもどる">' + ICO.back + "</button>" +
      '<div><h2>' + esc(title(p)) + '</h2><div class="sub">鉢' + p.pot + "・" + esc(mlabel(p)) + "・種まきから" + day + "日目</div></div></div>" +
      '<section class="card"><div class="sub">' + esc(soilLabel(d)) + '</div><div style="display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap"><div class="big">' + (typeof l.soil_pct === "number" ? Math.round(l.soil_pct) : "–") + "<small>%</small></div>" + tagH + "</div>" + oneSensorNote(l) +
      '<h3 style="margin-top:10px">土の湿り（直近3日）</h3><div class="sub small">青い線＝土の水分（センサー2本の平均）、点線＝開始ライン、しずく＝水やり</div><div id="potChart" data-chart="pot"></div></section>' +
      '<div class="tiles">' +
      tile("今日あげた水", comma(p.today_ml || 0) + " mL", p.today_ml ? "" : "今日はまだです") +
      tile("最後の水やり", lw ? fmt(lw.ts) : "–", lw ? Math.round(lw.ml) + " mL" : "記録の期間にありません") +
      tile(past ? "最後の記録では 気温" : "気温", typeof l.temp_c === "number" ? l.temp_c.toFixed(1) + " ℃" : "–", typeof l.temp_c === "number" ? "" : nodata) +
      tile("開始ライン", Math.round(MZ.triggerOf(p)) + " %", p.mode === "constant" ? "自分で決めた値" : "野菜に合わせて自動") +
      tile("土のセンサー", sensorText(l, past), l.soil_state ? "" : nodata, true) + "</div>" +
      (iss.length ? '<ul class="issues">' + iss.map((x) => '<li class="' + x.c + '"><b>' + esc(x.say) + "</b>" + esc(x.act) + "</li>").join("") + "</ul>" : "") +
      tasksHtml(p);
  }
  const CHIP = { now: ["時期です", "ok"], soon: ["もうすぐ", "water"], late: ["過ぎています", "warn"], later: ["まだ先", ""], done: ["済み", "ok"], unknown: ["見た目で判断", "warn"], none: ["不要", ""] };
  function tasksHtml(p) {
    const pl = planOf(p);
    if (!pl) return "";
    const dn = doneOf(p);
    let h = '<section class="card stack"><div><h3>作業の目安</h3><div class="sub small">' + esc(pl.season.label) + "・日数は目安です。最後は見た目で判断してください。</div></div>";
    pl.tasks.forEach((t) => {
      let when = "";
      if (t.key === "sow") when = "種まき " + md(p.planting_date);
      else if (t.state === "done") when = "済み " + md(dn[t.key]);
      else if (t.from != null) when = (t.state === "soon" || t.state === "later" ? "あと" + t.days_left + "日ごろ・" : "") + md(t.date_from) + "ごろから" + (t.key === "harvest" && pl.harvest ? "（" + pl.harvest.min + "〜" + pl.harvest.max + "日）" : "");
      const chip = CHIP[t.state] || [t.state, ""];
      const active = ["now", "late", "soon"].includes(t.state) || (t.state === "unknown" && !t.info);
      const head = '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b style="font-size:18px">' + esc(t.label) + "</b>" +
        (t.experimental ? '<span class="tag warn">実験的</span>' : "") + '<span class="tag ' + chip[1] + '" style="margin-left:auto">' + esc(chip[0]) + "</span></div>";
      const body = '<div>' + esc(t.cue) + '</div><div class="sub small">' + esc(when) + '</div><div class="sub small">出典：' + esc(t.src) + (t.cueSrc ? "／見た目：" + esc(t.cueSrc) : "") + (t.weak ? "（参考）" : "") + "</div>";
      let acts = "";
      if (!t.none && !t.info) {
        if (t.state === "done") acts = '<button type="button" class="link" data-task="' + t.key + '" data-on="0">取り消す（押し間違えたとき）</button>';
        else if (["now", "late", "unknown"].includes(t.state)) acts = '<button type="button" class="btn secondary inline" data-task="' + t.key + '" data-on="1">やった</button><div class="sub small">押さなくても大丈夫です（押すと記録に残ります）</div>';
      }
      if (active) h += '<div class="card flat stack" style="padding:12px">' + head + body + acts + '<div data-taskarea="' + t.key + '"></div></div>';
      else h += '<details class="note"><summary>' + esc(t.label) + "：" + esc(chip[0]) + (when ? "（" + esc(when) + "）" : "") + "</summary>" + body + acts + '<div data-taskarea="' + t.key + '"></div></details>';
    });
    return h + "</section>";
  }

  // ---------------- グラフ ----------------
  function chartSvg(d, list, opt) {
    const W = 380, H = opt.h || 220, L = 46, R = 12, T = 26, B = 28, pw = W - L - R, ph = H - T - B;
    const end = now(), start = end - 72 * 3600 * 1000;
    const X = (t) => L + (t - start) / (end - start) * pw, Y = (v) => T + (100 - v) / 100 * ph;
    let s = '<svg class="ch" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="土の水分の推移グラフ（直近3日）">';
    [0, 50, 100].forEach((v) => { s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" style="stroke:var(--line)"/><text x="' + (L - 6) + '" y="' + (Y(v) + 5) + '" text-anchor="end">' + v + "%</text>"; });
    for (let i = 0; i <= 3; i++) { const t = start + i * 24 * 3600 * 1000; s += '<text x="' + X(t) + '" y="' + (H - 6) + '" text-anchor="' + (i === 0 ? "start" : i === 3 ? "end" : "middle") + '">' + esc(fmt(t).replace(/\s.*/, "")) + "</text>"; }
    if (opt.thresh != null) s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(opt.thresh) + '" y2="' + Y(opt.thresh) + '" style="stroke:var(--fg)" stroke-width="1.6" stroke-dasharray="6 4"/><text x="' + (W - R) + '" y="' + (Y(opt.thresh) + 16) + '" text-anchor="end" style="fill:var(--fg);font-weight:700">開始ライン ' + Math.round(opt.thresh) + "%</text>";
    list.forEach((p) => {
      const pts = ((d.series || {})[p.pot] || []).filter((r) => { const t = Date.parse(r[0]); return t >= start && t <= end; });
      const col = opt.thresh != null ? "var(--water)" : (p.crop === "spinach" ? "var(--spinach)" : "var(--radish)");
      if (opt.marks) (d.waterings || []).filter((w) => w.pot === p.pot && Date.parse(w.ts) >= start).forEach((w) => {
        const x = X(Date.parse(w.ts));
        s += '<line x1="' + x + '" x2="' + x + '" y1="' + (T - 2) + '" y2="' + (T + ph) + '" style="stroke:var(--water)" stroke-width="1.2" opacity=".35"/>' +
          '<path transform="translate(' + (x - 6) + "," + (T - 22) + ')" d="M6 0 C6 0 0 8 0 12 A6 6 0 0 0 12 12 C12 8 6 0 6 0z" style="fill:var(--water)"><title>' + esc(fmt(w.ts)) + " " + Math.round(w.ml) + "mL</title></path>";
      });
      if (!pts.length) return;
      const path = pts.map((r, i) => (i ? "L" : "M") + X(Date.parse(r[0])).toFixed(1) + " " + Y(r[1]).toFixed(1)).join("");
      s += '<path d="' + path + '" fill="none" style="stroke:' + col + '" stroke-width="3.5" stroke-linejoin="round"' + (opt.thresh == null && p.mode === "constant" ? ' stroke-dasharray="7 4"' : "") + "/>";
      // いちばん新しい点に「水分の%」を添える（mL と混ざらないように、単位は必ず %）
      const lp = pts[pts.length - 1], lx = X(Date.parse(lp[0])), ly = Y(lp[1]);
      s += '<circle cx="' + lx.toFixed(1) + '" cy="' + ly.toFixed(1) + '" r="5" style="fill:' + col + ';stroke:var(--surface)" stroke-width="2"/>' +
        '<text x="' + (lx - 8).toFixed(1) + '" y="' + (ly - 10).toFixed(1) + '" text-anchor="end" style="fill:' + col + ';font-weight:800;font-size:15px">水分 ' + Math.round(lp[1]) + "%</text>";
    });
    if (!list.some((p) => ((d.series || {})[p.pot] || []).length)) s += '<text x="' + (W / 2) + '" y="' + (H / 2) + '" text-anchor="middle" style="font-size:16px">まだデータがありません（装置の記録が届くと線が出ます）</text>';
    return s + "</svg>";
  }
  function drawCharts() {
    const d = S.data;
    const pc = document.querySelector('[data-chart="pot"]');
    if (pc) { const p = potOf(S.pot); if (p) pc.innerHTML = chartSvg(d, [p], { thresh: MZ.triggerOf(p), marks: true, h: 230 }); }
    const lc = document.querySelector('[data-chart="log"]');
    if (lc) lc.innerHTML = chartSvg(d, pots().filter((p) => S.visible[p.pot] !== false), { marks: pots().length === 1, h: 240 });
  }

  // ---------------- 3.6 記録 ----------------
  function emptyHtml(head, body) {
    return '<section class="card stack" style="text-align:center">' + mascot("smile") + "<h2>" + esc(head) + '</h2><div class="sub">' + esc(body) + "</div>" +
      '<button type="button" class="btn primary" data-go="register">鉢を登録する</button></section>';
  }
  function logHtml(d) {
    if (!pots().length) return emptyHtml("まず鉢を登録してください", "鉢を登録すると、ここに水やりの記録とグラフが出ます。");
    const names = {}; pots().forEach((p) => { names[p.pot] = title(p) + (pots().length > 1 ? "（鉢" + p.pot + "）" : ""); });
    let h = '<section class="card"><h3>土の湿りの推移（直近3日）</h3>';
    if (pots().length > 1) h += '<div class="legend">' + pots().map((p) => '<label><input type="checkbox" data-vis="' + p.pot + '"' + (S.visible[p.pot] !== false ? " checked" : "") + ">" + esc(names[p.pot]) + "</label>").join("") + "</div>";
    else h += '<div class="sub small">しずく＝水やりをしたとき</div>';
    h += '<div data-chart="log"></div></section>';
    const hist = MZ.historyWithSoil(d, 20);
    h += '<section class="card"><h3>水やりの履歴</h3><ul class="history">';
    if (!hist.length) h += '<li><span class="when">まだ水やりの記録がありません</span><span class="chg">土が開始ラインを下回ると、水やりの時間帯（' + esc(MZ.windowsText()) + "）に自動で水をやります。</span></li>";
    hist.forEach((w) => {
      const chg = w.change !== null ? "水分 " + Math.round(w.before) + "% → " + Math.round(w.after) + "%（" + (w.change >= 0 ? "+" : "") + w.change + "%）"
        : (w.before !== null ? "水やり前の水分 " + Math.round(w.before) + "%（後の値はまだありません）" : "前後の水分：記録の期間外です");
      h += '<li><span class="when">' + esc(fmt(w.ts)) + (pots().length > 1 ? "・" + esc(names[w.pot] || "鉢" + w.pot) : "") + '</span><span class="ml">' + Math.round(w.ml) + ' mL</span><span class="chg">' + esc(chg) + "</span></li>";
    });
    h += '</ul></section><section class="card"><h3>鉢ごとのまとめ</h3><div class="sub small">記録のある期間の合計です。「ちょうどよい割合」は、土の水分が開始ライン以上だった時間の割合です。</div>';
    pots().forEach((p) => {
      const st = (d.stats || {})[p.pot] || {};
      h += '<div class="rows" style="margin-top:6px">' + (pots().length > 1 ? row("鉢", names[p.pot]) : "") + row("水やりの方法", mlabel(p)) +
        row("給水の合計", st.total_ml == null ? "–" : comma(st.total_ml) + " mL") + row("水やりの回数", st.shots == null ? "–" : st.shots + " 回") +
        row("1回の平均", st.shots ? comma(st.total_ml / st.shots) + " mL" : "–（まだ水やりがありません）") +
        row("ちょうどよい割合", st.in_range_pct == null ? "–（まだデータがありません）" : st.in_range_pct + " %") + "</div>";
    });
    return h + "</section>";
  }

  // ---------------- 3.7 設定 ----------------
  function setHtml(d) {
    let h = "";
    const p = potOf(S.pot) || pots()[0];
    if (!p) h += emptyHtml("鉢がまだ登録されていません", "育てる野菜と種まきの日を登録すると、水やりが始まります。");
    else if (S.edit) return editHtml(p);
    else {
      S.pot = p.pot;
      if (pots().length > 1) h += '<div class="btnrow">' + pots().map((q) => '<button type="button" class="btn ' + (q.pot === p.pot ? "primary" : "secondary") + ' inline" data-setpot="' + q.pot + '">鉢' + q.pot + "</button>").join("") + "</div>";
      h += '<section class="card stack"><h3>鉢' + p.pot + "の設定</h3>" + '<div class="rows">' +
        row("名前", title(p)) + row("野菜", cropLabel(p.crop)) + row("種まきの日", md(p.planting_date) + "（" + MZ.dayOf(p, now()) + "日目）") +
        row("水やりの方法", mlabel(p)) + (p.mode === "constant" ? row("1回の量", Math.round(p.constant_ml) + " mL") : "") +
        row("開始ライン", Math.round(MZ.triggerOf(p)) + " %" + (p.mode === "constant" ? "" : "（自動）")) + "</div>" +
        '<button type="button" class="btn secondary" data-act="edit">鉢' + p.pot + "の設定を編集する</button></section>";
      if (pots().length < maxPot()) h += '<button type="button" class="btn secondary" data-go="register">鉢を追加する</button>';
    }
    const t = d.tank || {};
    h += '<section class="card stack"><h3>水タンクの容量</h3><form id="capForm" class="stack" novalidate><label class="f" id="capField">容量（mL）<input id="capIn" type="number" inputmode="numeric" min="100" max="50000" step="100" value="' + esc(t.cap_ml || 2000) + '"></label>' +
      '<div class="ferr" id="capErr" role="alert"></div><button class="btn primary" type="submit" id="capGo">容量を保存する</button><div id="capArea"></div></form>' +
      '<div class="sub small">残りの量は「容量 − 水を足してから装置が出した水の合計」で計算した<b>推定</b>です。ポンプの流量の誤差で、実際とずれることがあります。</div></section>';
    const th = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
    h += '<section class="card stack"><h3>画面の色</h3><div class="seg" role="group" aria-label="画面の色">' +
      '<button type="button" data-act="theme" data-v="dark" aria-pressed="' + (th === "dark") + '">暗い（標準）</button>' +
      '<button type="button" data-act="theme" data-v="light" aria-pressed="' + (th === "light") + '">明るい</button></div>' +
      '<div class="sub small">明るい場所や日なたでは「明るい」が見やすいです。このスマホに保存されます。</div></section>';
    h += '<section class="card stack" id="pushCard"><h3>通知</h3><div id="pushBody" class="sub">確認しています…</div><div id="pushArea"></div></section>';
    h += '<section class="card stack"><h3>安全のための上限</h3><div>' + esc(LIMITS) + "。</div>" +
      '<div class="sub small">装置の中で決めてあり、アプリからは変えられません。水やりは自動のみです。</div>' +
      '<div class="sub small">' + esc(deviceNote()) + "</div></section>";
    h += '<section class="card stack"><h3>接続</h3><div class="sub">合言葉はこのスマホに保存されています。別の装置につなぐときや、スマホを人に渡すときは解除してください。</div>' +
      '<button type="button" class="btn secondary" data-act="qr" id="qrBtn">つなぐ用QRを出す</button><div id="qrArea"></div>' +
      '<button type="button" class="btn danger" data-act="logout">接続を解除する</button></section>';
    return h;
  }
  const row = (l, v) => '<div><span class="l">' + esc(l) + '</span><span class="v">' + esc(v) + "</span></div>";
  function deviceNote() {
    const n = maxPot();
    return n === 1 ? "いまの装置は鉢1つに対応しています（ポンプ1台・土のセンサー2本）。" : "いまの装置は鉢" + n + "つまで対応しています。";
  }

  // ---- 鉢の入力欄（登録と編集で共通）----
  function potFields(pf, v) {
    const crops = Object.keys(MZ.CROPS).map((k) => '<option value="' + k + '"' + (k === v.crop ? " selected" : "") + ">" + esc(cropLabel(k)) + "</option>").join("");
    let h = '<div class="grid2"><label class="f full">名前（なくてもよい）<input id="' + pf + 'name" type="text" maxlength="20" value="' + esc(v.name || "") + '" placeholder="空欄なら「' + esc(cropLabel(v.crop)) + '」"></label>' +
      '<label class="f full">野菜<select id="' + pf + 'crop" data-cropsel="' + pf + '">' + crops + "</select></label>" +
      '<label class="f full" id="' + pf + 'dateF">種まきの日<input id="' + pf + 'date" type="date" value="' + esc(v.planting_date) + '" max="' + todayStr() + '"></label>' +
      '<div class="ferr full" id="' + pf + 'dateErr"></div><div class="full" id="' + pf + 'sow">' + sowHtml(v.crop) + "</div></div>";
    h += '<fieldset><legend>水やりの方法</legend><div class="sub small">どちらを選んでも、水やりは装置が自動で行います（手で水やりする機能はありません）。</div>';
    Object.keys(METHODS).forEach((k) => {
      h += '<label class="opt"><input type="radio" name="' + pf + 'm" value="' + k + '"' + (k === v.mode ? " checked" : "") + ' data-mode="' + pf + '"><span><b>' + METHODS[k].label + "（" + METHODS[k].tag + "）</b><small>" + METHODS[k].desc + "</small></span></label>";
    });
    h += '<div class="grid2" id="' + pf + 'cf"' + (v.mode === "constant" ? "" : " hidden") + '><label class="f" id="' + pf + 'mlF">1回の量（mL）<input id="' + pf + 'ml" type="number" inputmode="numeric" min="10" max="150" step="5" value="' + esc(v.constant_ml) + '"></label>' +
      '<label class="f" id="' + pf + 'trigF">開始ライン（%）<input id="' + pf + 'trig" type="number" inputmode="numeric" min="10" max="90" step="5" value="' + esc(v.constant_trigger_pct) + '"></label><div class="ferr full" id="' + pf + 'cErr"></div></div></fieldset>';
    return h;
  }
  function sowHtml(crop) {
    const g = window.SWTasks ? SWTasks.sowGuide(crop) : null;
    if (!g) return "";
    return '<details class="note"><summary>種のまき方：' + esc(g.how) + "</summary><div>6号鉢（直径18cm）の場合。" + esc(g.detail) + "。<br>間引き：" + esc(g.thin) + "。" + esc(g.plants) + '。<br><small class="sub">出典：' + esc(g.src) + "</small></div></details>";
  }
  /** 入力を読んで確かめる。間違いはその場の入力欄に出す */
  function readFields(pf, pot) {
    const v = { pot, name: $(pf + "name").value.trim(), crop: $(pf + "crop").value, planting_date: $(pf + "date").value,
      mode: (document.querySelector('input[name="' + pf + 'm"]:checked') || {}).value || "proposed",
      constant_ml: Number($(pf + "ml").value), constant_trigger_pct: Number($(pf + "trig").value) };
    let ok = true;
    const bad = (fid, eid, msg) => { if (fid) $(fid).classList.add("err"); $(eid).textContent = msg; ok = false; };
    [pf + "dateF", pf + "mlF", pf + "trigF"].forEach((id) => $(id).classList.remove("err"));
    $(pf + "dateErr").textContent = ""; $(pf + "cErr").textContent = "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.planting_date)) bad(pf + "dateF", pf + "dateErr", "種まきの日を入れてください。");
    else if (v.planting_date > todayStr()) bad(pf + "dateF", pf + "dateErr", "種まきの日に、未来の日付は入れられません。");
    if (v.mode === "constant") {
      if (!(v.constant_ml >= 10 && v.constant_ml <= 150)) bad(pf + "mlF", pf + "cErr", "1回の量は10〜150mLで入れてください。");
      if (!(v.constant_trigger_pct >= 10 && v.constant_trigger_pct <= 90)) bad(pf + "trigF", pf + "cErr", ($(pf + "cErr").textContent ? $(pf + "cErr").textContent + " " : "") + "開始ラインは10〜90%で入れてください。");
    } else { v.constant_ml = v.constant_ml >= 10 && v.constant_ml <= 150 ? v.constant_ml : DEF_ML; v.constant_trigger_pct = v.constant_trigger_pct >= 10 && v.constant_trigger_pct <= 90 ? v.constant_trigger_pct : DEF_TRIG; }
    return ok ? v : null;
  }
  function summaryRows(v) {
    return '<div class="rows">' + row("鉢", "鉢" + v.pot) + row("名前", v.name || cropLabel(v.crop) + "（自動）") + row("野菜", cropLabel(v.crop)) +
      row("種まきの日", md(v.planting_date)) + row("水やりの方法", METHODS[v.mode].label) +
      (v.mode === "constant" ? row("1回の量", v.constant_ml + " mL") + row("開始ライン", v.constant_trigger_pct + " %") : "") + "</div>";
  }

  // ---- 編集 ----
  function editHtml(p) {
    return '<div class="backrow"><button type="button" class="back" data-act="cancel" aria-label="編集をやめる">' + ICO.back + '</button><h2>鉢' + p.pot + "の設定を編集</h2></div>" +
      '<form class="card stack" id="editForm" novalidate>' + potFields("e", { name: custom(p) ? p.name : "", crop: p.crop, planting_date: p.planting_date, mode: p.mode, constant_ml: p.constant_ml, constant_trigger_pct: p.constant_trigger_pct }) +
      '<div id="editArea"></div></form>' +
      '<button type="button" class="btn danger" data-act="del">この鉢を削除する</button><div id="delArea"></div>' +
      '<div class="actbar" role="group" aria-label="編集の操作"><div class="btnrow"><button type="button" class="btn secondary" data-act="cancel">やめる</button>' +
      '<button class="btn primary" type="submit" form="editForm" id="editGo">保存する</button></div></div>';
  }

  // ---------------- 3.3 鉢の登録（入力 → 確認 → 完了）----------------
  function newReg() {
    const free = [];
    for (let n = 1; n <= maxPot(); n++) if (!potOf(n)) free.push(n);
    return { step: 1, free, use: free.length ? [free[0]] : [], rows: {}, sending: false, result: null };
  }
  function regHtml() {
    const R = S.reg;
    const steps = ["入力", "確認", "完了"].map((s, i) => '<li class="' + (R.step === i + 1 ? "on" : R.step > i + 1 ? "done" : "") + '">' + (i + 1) + ". " + s + "</li>").join("");
    let h = '<div class="backrow">' + (R.step === 3 || R.sending ? "" : '<button type="button" class="back" data-act="regback" aria-label="もどる">' + ICO.back + "</button>") +
      '<div><h2>鉢を登録する</h2><div class="sub small">' + esc(deviceNote()) + "</div></div></div>" + '<ol class="steps" aria-label="進み具合">' + steps + "</ol>";
    if (R.step === 1) {
      if (!R.free.length) return h + '<section class="card">登録できる鉢は、すべて登録済みです。' + esc(deviceNote()) + "</section>";
      h += '<form id="regForm" class="stack" novalidate>';
      R.free.forEach((n) => {
        const v = R.rows[n] || { name: "", crop: "radish", planting_date: todayStr(), mode: "proposed", constant_ml: DEF_ML, constant_trigger_pct: DEF_TRIG };
        const on = R.use.includes(n);
        h += '<section class="card stack">' + (R.free.length > 1 || maxPot() > 1 ? '<label class="chk"><input type="checkbox" data-use="' + n + '"' + (on ? " checked" : "") + ">鉢" + n + "を使う</label>" : "<h3>鉢" + n + "</h3>") +
          '<div id="regBody' + n + '" class="stack"' + (on ? "" : " hidden") + ">" + potFields("r" + n, v) + "</div></section>";
      });
      h += '<div class="ferr" id="regErr" role="alert"></div><button class="btn primary" type="submit">確認へ進む</button></form>';
    } else if (R.step === 2) {
      h += '<section class="card stack"><h3>この内容で登録しますか？</h3>' + R.use.map((n) => summaryRows(R.rows[n])).join("") +
        '<div class="sub small">登録すると、装置は数分以内にこの内容で水やりを始めます。あとから設定で変えられます。</div></section>' +
        '<div class="btnrow"><button type="button" class="btn secondary" data-act="regback" id="regBack">直す</button><button type="button" class="btn primary" data-act="regsend" id="regGo">登録する</button></div><div id="regArea"></div>';
    } else {
      h += '<section class="card stack" style="text-align:center">' + mascot("smile") + "<h2>登録しました</h2>" +
        '<div>鉢' + R.use.join("・") + "を登録しました。装置は数分以内に、この内容で水やりを始めます。</div></section>" +
        '<button type="button" class="btn primary" data-go="home">ホームへ</button>';
    }
    return h;
  }
  async function regSend() {
    const R = S.reg;
    R.sending = true; paintNav();
    let i = 0;
    const r = await send({ area: $("regArea"), buttons: [$("regGo"), $("regBack")], busy: "登録しています…画面はそのままでお待ちください", fail: "登録できませんでした",
      run: async () => {
        for (; i < R.use.length; i++) {
          const n = R.use[i], v = R.rows[n];
          const res = await call("saveSetting", { setting: { pot: v.pot, name: v.name, crop: v.crop, planting_date: v.planting_date, mode: v.mode, constant_ml: v.constant_ml, constant_trigger_pct: v.constant_trigger_pct } });
          if (!res.ok) { res.message = "鉢" + n + "：" + (res.message || ""); return res; }
        }
        return { ok: true };
      } });
    R.sending = false;
    if (r && r.ok) {
      R.step = 3; render(); toast("登録しました");
      const d = await call("dashboard");   // 裏で最新にする（ホームに戻ったときに新しい鉢が出る）
      if (d.ok) { S.data = d; S.fetchedAt = now(); if (S.view === "register") paintHeader(); else render(); }
    } else paintNav();
  }

  // ---------------- 通知の欄 ----------------
  function paintPush() {
    const body = $("pushBody"), area = $("pushArea");
    if (!body) return;
    if (!window.MZPush) { body.textContent = "通知の準備をしています…"; return; }
    const st = MZPush.status();
    let h = "<div>" + esc(st.text) + "</div>";
    if (st.state === "install") h += '<ol style="margin:8px 0 0;padding-left:1.3em"><li>Safari の下にある共有ボタン（四角から矢印）を押す</li><li>「ホーム画面に追加」を押す</li><li>ホーム画面のミズミルのアイコンから開き直す</li></ol>';
    if (st.state === "off") h += '<button type="button" class="btn primary" style="margin-top:10px" data-act="pushon" id="pushOn">通知をオンにする</button>';
    if (st.state === "on") h += '<button type="button" class="btn secondary" style="margin-top:10px" data-act="pushtest" id="pushTest">テスト通知を送る</button>' +
      '<button type="button" class="btn secondary" style="margin-top:10px" data-act="pushoff">通知をオフにする</button>';
    h += '<div class="sub small" style="margin-top:8px">知らせるのは「タンクの水切れ」「土のセンサーの異常」「装置から連絡がないとき」だけです。水やりのたびには鳴りません。</div>';
    body.innerHTML = h;
    if (area) area.innerHTML = "";
  }
  window.addEventListener("mzpush-ready", () => { if (S.view === "set") paintPush(); });

  /** 画面の色（暗い＝標準／明るい）。index.html の先頭でも同じ値を読み、開いた瞬間のちらつきを防ぐ */
  function setTheme(v) {
    const light = v === "light";
    if (light) document.documentElement.setAttribute("data-theme", "light"); else document.documentElement.removeAttribute("data-theme");
    try { localStorage.setItem("mz_theme", light ? "light" : "dark"); } catch (e) { /* 保存できなくても表示は切り替える */ }
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", light ? "#F1F4F1" : "#0E1511");
  }

  // ---------------- 操作 ----------------
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-tab],[data-go],[data-pot],[data-act],[data-task],[data-setpot]");
    if (!t || t.disabled) return;
    if (t.hasAttribute("data-tab")) return go(t.getAttribute("data-tab"));
    if (t.hasAttribute("data-go")) return go(t.getAttribute("data-go"));
    if (t.hasAttribute("data-pot")) return go("pot", { pot: Number(t.getAttribute("data-pot")) });
    if (t.hasAttribute("data-setpot")) { S.pot = Number(t.getAttribute("data-setpot")); return render(); }
    if (t.hasAttribute("data-task")) return markTask(t);
    const a = t.getAttribute("data-act");
    if (a === "retry") return load();
    if (a === "theme") { setTheme(t.getAttribute("data-v")); return render(); }
    if (a === "relogin") return logout("");
    if (a === "refill") return refill(t);
    if (a === "edit") { S.edit = true; render(); window.scrollTo(0, 0); return; }
    if (a === "cancel") { S.edit = false; render(); return; }
    if (a === "del") return delPot(t);
    if (a === "scan") return startScan();
    if (a === "scanstop") return stopScan("");
    if (a === "qr") return showPairQr(t);
    if (a === "qrhide") { $("qrArea").innerHTML = ""; $("qrBtn").hidden = false; return; }
    if (a === "logout") {
      if (await confirmDialog({ title: "接続を解除しますか？", body: "このスマホから合言葉を消します。次に使うときは、合言葉をもう一度入れてください。装置と記録はそのままです。", ok: "解除する", danger: true })) {
        const ft = window.MZPush && MZPush.currentToken();
        if (ft) { await call("unregisterPush", { fcm_token: ft }); MZPush.forget(); }
        logout(""); toast("接続を解除しました");
      }
      return;
    }
    if (a === "regback") { if (S.reg.step === 2) { S.reg.step = 1; render(); } else go(S.origin); return; }
    if (a === "regsend") return regSend();
    if (a === "pushon") return pushOn(t);
    if (a === "pushtest") return send({ area: $("pushArea"), buttons: [t], busy: "テスト通知を送っています…", done: "送りました。数秒で届きます", fail: "送れませんでした",
      run: () => call("testPush", { fcm_token: MZPush.currentToken() }) });
    if (a === "pushlocal") { try { await MZPush.localTest(); } catch (err) { toast("表示できませんでした：" + err.message, "err"); } return; }
    if (a === "pushoff") {
      if (!(await confirmDialog({ title: "通知をオフにしますか？", body: "水切れや異常が起きても、このスマホには知らせなくなります。", ok: "オフにする", danger: true }))) return;
      return send({ area: $("pushArea"), buttons: [t], busy: "オフにしています…", done: "通知をオフにしました", fail: "オフにできませんでした",
        run: () => call("unregisterPush", { fcm_token: MZPush.currentToken() }), after: () => { MZPush.forget(); paintPush(); } });
    }
  });

  async function refill(btn) {
    if (!(await confirmDialog({ title: "タンクを満タンにしましたか？", body: "いまの時刻から、使った水の量を数え直します。満タンにしてから押してください。", ok: "満タンにした" }))) return;
    await send({ area: $("tankArea"), buttons: [btn], busy: "記録しています…", done: "満タンとして記録しました", fail: "記録できませんでした",
      run: () => call("refillTank"), after: () => load() });
  }
  async function markTask(btn) {
    const p = potOf(S.pot), key = btn.getAttribute("data-task"), on = btn.getAttribute("data-on") === "1";
    if (!p) return;
    const area = document.querySelector('[data-taskarea="' + key + '"]');
    await send({ area, buttons: [btn], busy: on ? "記録しています…" : "取り消しています…", done: on ? "記録しました" : "取り消しました", fail: "記録できませんでした",
      run: () => call("markTask", { pot: p.pot, task: key, done: on }), after: () => load() });
  }
  async function delPot(btn) {
    const p = potOf(S.pot);
    if (!p) return;
    if (!(await confirmDialog({ title: "鉢" + p.pot + "（" + title(p) + "）を削除しますか？", body: "装置はこの鉢への水やりをやめます。これまでの記録は残ります。", ok: "削除する", danger: true }))) return;
    await send({ area: $("delArea"), buttons: [btn], busy: "削除しています…", done: "鉢" + p.pot + "を削除しました", fail: "削除できませんでした",
      run: () => call("deleteSetting", { pot: p.pot }), after: () => { S.edit = false; return load(); } });
  }
  async function pushOn(btn) {
    const area = $("pushArea");
    btn.disabled = true;
    let tok;
    try { tok = await MZPush.enable(); }
    catch (err) { btn.disabled = false; area.innerHTML = '<div class="errbox" role="alert">' + esc(err.message) + "</div>"; return; }
    await send({ area, buttons: [btn], busy: "通知の宛先を登録しています…", done: "通知をオンにしました", fail: "登録できませんでした",
      run: () => call("registerPush", { fcm_token: tok }), after: () => paintPush() });
  }

  document.addEventListener("submit", async (e) => {
    const f = e.target;
    if (!f.id) return;
    e.preventDefault();
    if (f.id === "regForm") {
      const R = S.reg, err = $("regErr");
      err.textContent = "";
      if (!R.use.length) { err.textContent = "使う鉢を1つ以上選んでください。"; return; }
      let ok = true;
      R.use.forEach((n) => { const v = readFields("r" + n, n); if (v) R.rows[n] = v; else ok = false; });
      if (!ok) { err.textContent = "赤い欄を直してください。"; return; }
      R.step = 2; render(); window.scrollTo(0, 0);
    } else if (f.id === "editForm") {
      const p = potOf(S.pot), v = readFields("e", p.pot);
      if (!v) return;
      const changed = v.mode !== p.mode ? "<p><b>水やりの方法が変わります。</b>これまでの記録とは条件が変わります。</p>" : "";
      if (!(await confirmDialog({ title: "この内容で保存しますか？", body: summaryRows(v) + changed, ok: "保存する" }))) return;
      await send({ area: $("editArea"), buttons: [$("editGo")], busy: "保存しています…", done: "保存しました。装置は数分以内に反映します", fail: "保存できませんでした",
        run: () => call("saveSetting", { setting: v }), after: () => { S.edit = false; return load(); } });
    } else if (f.id === "capForm") {
      const cap = Number($("capIn").value), fld = $("capField"), err = $("capErr");
      fld.classList.remove("err"); err.textContent = "";
      if (!(cap >= 100 && cap <= 50000)) { fld.classList.add("err"); err.textContent = "容量は100〜50000mLで入れてください。"; return; }
      if (!(await confirmDialog({ title: "タンクの容量を " + comma(cap) + " mL にしますか？", body: "残りの量の計算に使います。", ok: "保存する" }))) return;
      await send({ area: $("capArea"), buttons: [$("capGo")], busy: "保存しています…", done: "容量を保存しました", fail: "保存できませんでした",
        run: () => call("saveTank", { cap_ml: cap, refilled: false }), after: () => load() });
    }
  });

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.hasAttribute("data-vis")) { S.visible[t.getAttribute("data-vis")] = t.checked; drawCharts(); return; }
    if (t.hasAttribute("data-mode")) { const cf = $(t.getAttribute("data-mode") + "cf"); if (cf) cf.hidden = t.value !== "constant"; return; }
    if (t.hasAttribute("data-cropsel")) {
      const pf = t.getAttribute("data-cropsel");
      $(pf + "sow").innerHTML = sowHtml(t.value);
      $(pf + "name").placeholder = "空欄なら「" + cropLabel(t.value) + "」";
      return;
    }
    if (t.hasAttribute("data-use")) {
      const n = Number(t.getAttribute("data-use")), R = S.reg;
      R.use = R.use.filter((x) => x !== n);
      if (t.checked) R.use.push(n);
      R.use.sort();
      $("regBody" + n).hidden = !t.checked;
    }
  });

  $("reload").addEventListener("click", () => load({ toast: "最新にしました" }));
  document.addEventListener("visibilitychange", () => {   // アプリに戻ってきたら、古ければ読み直す
    if (document.visibilityState === "visible" && S.data && MZApi.token() && now() - (S.fetchedAt || 0) > 5 * 60 * 1000) load();
  });
  setInterval(() => { if (S.view === "home" && S.data) render(); }, 60 * 1000);   // 「○分前」を進める

  // ---------------- つなぐ用QR ----------------
  /** 合言葉入りのURL（…/app/#pair=合言葉）をQRにする。# の後ろはブラウザの外（GitHub のサーバー）に送られない */
  function pairUrl() { return location.origin + location.pathname + "#pair=" + encodeURIComponent(MZApi.token() || ""); }
  async function showPairQr(btn) {
    if (!(await confirmDialog({ title: "つなぐ用QRを出しますか？", body: "このQRには合言葉が入っています。読んだ人は誰でも、この装置の記録を見たり設定を変えたりできます。家族のスマホをつなぐ時だけ使い、写真をSNSなどに載せないでください。", ok: "QRを出す" }))) return;
    const qr = qrcode(0, "M"); qr.addData(pairUrl()); qr.make();
    $("qrArea").innerHTML = '<div class="qrbox">' + qr.createSvgTag({ cellSize: 6, margin: 4, scalable: true }) + "</div>" +
      '<div class="sub small">つなぎたいスマホでミズミルを開き、接続画面の「QRを読み取って接続する」でこのQRを読んでください。iPhone は、先に「共有 → ホーム画面に追加」をして、ホーム画面のミズミルから読むと合言葉がそちらに入ります。</div>' +
      '<button type="button" class="btn secondary" data-act="qrhide">QRをしまう</button>';
    btn.hidden = true;
  }

  // ---------------- QRの読み取り（接続画面） ----------------
  // iPhone はホーム画面のアプリと Safari で保存場所が別なので、カメラアプリで読むとホーム画面のアプリには合言葉が入らない。
  // そのため、アプリの中でカメラを使って読む。読み取りの部品（jsQR）は大きいので、押した時だけ読み込む。
  let scan = null;
  function loadJsQR() {
    if (window.jsQR) return Promise.resolve();
    return new Promise((ok, ng) => { const sc = document.createElement("script"); sc.src = "vendor/jsQR.js"; sc.onload = ok; sc.onerror = () => ng(new Error("load")); document.head.appendChild(sc); });
  }
  /** QRの中身から合言葉を取り出す（…#pair=合言葉 / …?pair=合言葉 / 合言葉そのもの） */
  function tokenFromQr(text) {
    const t = String(text || "").trim();
    const m = /[#?&]pair=([^&#\s]+)/.exec(t);
    if (m) { try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } }
    return /^[\x21-\x7e]{16,}$/.test(t) && !/^https?:/i.test(t) ? t : "";
  }
  async function startScan() {
    const area = $("scanArea"), btn = $("scanBtn");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { area.innerHTML = '<div class="errbox">このブラウザではカメラが使えません。合言葉を入力してください。</div>'; return; }
    btn.hidden = true;
    area.innerHTML = '<div class="scanbox"><video id="scanVideo" playsinline muted></video><i class="scanframe" aria-hidden="true"></i></div>' +
      '<div class="sub small" id="scanMsg">カメラを準備しています…</div><button type="button" class="btn secondary" data-act="scanstop">やめる</button>';
    try {
      const [stream] = await Promise.all([navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }), loadJsQR()]);
      const v = $("scanVideo");
      if (!v) { stream.getTracks().forEach((x) => x.stop()); return; }
      scan = { stream, canvas: document.createElement("canvas"), raf: 0 };
      v.srcObject = stream; await v.play();
      $("scanMsg").textContent = "QRを枠の中に映してください。";
      scanLoop();
    } catch (e) {
      stopScan(e && e.name === "NotAllowedError" ? "カメラの使用が許可されていません。iPhone の「設定 → Safari → カメラ」で許可するか、合言葉を入力してください。" :
        e && e.message === "load" ? "読み取りの準備ができませんでした。通信を確かめて、もう一度押してください。" : "カメラを起動できませんでした。合言葉を入力してください。");
    }
  }
  function scanLoop() {
    if (!scan) return;
    const v = $("scanVideo");
    if (v && v.readyState >= 2 && v.videoWidth) {
      const w = Math.min(640, v.videoWidth), h = Math.round(v.videoHeight * w / v.videoWidth), c = scan.canvas;
      c.width = w; c.height = h;
      const ctx = c.getContext("2d", { willReadFrequently: true }); ctx.drawImage(v, 0, 0, w, h);
      const r = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
      if (r && r.data) {
        const tok = tokenFromQr(r.data);
        if (tok) { stopScan(""); tryConnect(tok, $("tokBusy"), [$("tokGo")]); return; }
        $("scanMsg").textContent = "ミズミルのつなぐ用QRではないようです。別のQRを映してください。";
      }
    }
    scan.raf = requestAnimationFrame(scanLoop);
  }
  function stopScan(msg) {
    if (scan) { cancelAnimationFrame(scan.raf); scan.stream.getTracks().forEach((x) => x.stop()); scan = null; }
    const area = $("scanArea"), btn = $("scanBtn");
    if (area) area.innerHTML = msg ? '<div class="errbox">' + esc(msg) + "</div>" : "";
    if (btn) btn.hidden = false;
  }

  // ---------------- はじめに ----------------
  // つなぐ用QR（…/app/#pair=合言葉）で開いたとき：合言葉を使って接続し、アドレスからは消す（古い ?pair= も読む）
  const pair = new URLSearchParams(location.hash.slice(1)).get("pair") || new URLSearchParams(location.search).get("pair");
  if (pair) history.replaceState(null, "", location.pathname);
  const startTab = new URLSearchParams(location.search).get("tab");
  if (["log", "set"].includes(startTab)) S.view = startTab;
  if (pair && pair.length >= 16) {
    S.view = "connect"; render();
    tryConnect(pair, $("tokBusy"), [$("tokGo")]);
  } else load();
})();
