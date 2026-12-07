// node gas/test/appb.test.js で実行（Code.gs の写しを gas/test/Code.gs に置く。リポジトリには入れない）
const assert = require('assert');
const crypto = require('crypto');
const { makeEnv } = require('./harness');

const TOKEN = 'x'.repeat(20);
const FCM_T = 'fcmTOKEN_abc:def-123456789012345';
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = JSON.stringify({ client_email: 'sa@p.iam.gserviceaccount.com', project_id: 'mizumiru-test',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });

let n = 0;
function test(name, fn) { fn(); n++; console.log('ok', n, name); }
const post = (env, body) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text);
const rec = (id, ts, extra) => Object.assign({ id, ts, pot: 1, soil_pct: 60, water_ok: true, ml: 0, soil_state: 'BOTH' }, extra || {});
const fcmCalls = (env) => env.fetched.filter(f => /fcm\.googleapis/.test(f.url));

test('合言葉が違えば断る', () => {
  const env = makeEnv({ props: { TOKEN } });
  assert.deepStrictEqual(post(env, { action: 'dashboard', token: 'wrong' }), { ok: false, error: 'unauthorized' });
});
test('知らない action は断る（prototype の名前も）', () => {
  const env = makeEnv({ props: { TOKEN } });
  assert.strictEqual(post(env, { action: 'toString', token: TOKEN }).ok, false);
  assert.strictEqual(post(env, { action: 'nope', token: TOKEN }).ok, false);
});
test('dashboard は今までの apiDashboard の結果に offline_hours を添える', () => {
  const env = makeEnv({ props: { TOKEN } });
  const d = post(env, { action: 'dashboard', token: TOKEN });
  assert.strictEqual(d.ok, true);
  assert.strictEqual(d.offline_hours, 3);
  assert.strictEqual(d.pots.length, 1);
  env.props.OFFLINE_HOURS = '6';
  assert.strictEqual(post(env, { action: 'dashboard', token: TOKEN }).offline_hours, 6);
});
test('refillTank / saveTank が動く', () => {
  const env = makeEnv({ props: { TOKEN } });
  assert.strictEqual(post(env, { action: 'refillTank', token: TOKEN }).ok, true);
  assert.ok(env.props.TANK_REFILL_AT);
  assert.strictEqual(post(env, { action: 'saveTank', token: TOKEN, cap_ml: 50 }).ok, false);
  assert.strictEqual(post(env, { action: 'saveTank', token: TOKEN, cap_ml: 3000 }).ok, true);
});
test('通知の宛先: 登録・重複なし・上限10・削除・形のチェック', () => {
  const env = makeEnv({ props: { TOKEN } });
  assert.strictEqual(post(env, { action: 'registerPush', token: TOKEN, fcm_token: 'bad token!' }).ok, false);
  post(env, { action: 'registerPush', token: TOKEN, fcm_token: FCM_T });
  assert.strictEqual(post(env, { action: 'registerPush', token: TOKEN, fcm_token: FCM_T }).count, 1);
  for (let i = 0; i < 12; i++) post(env, { action: 'registerPush', token: TOKEN, fcm_token: FCM_T + 'n' + i });
  const list = JSON.parse(env.props.PUSH_TOKENS);
  assert.strictEqual(list.length, 10);
  assert.ok(!list.some(x => x.t === FCM_T), '古いものから消える');
  assert.strictEqual(post(env, { action: 'unregisterPush', token: TOKEN, fcm_token: FCM_T + 'n11' }).removed, 1);
});
test('decideAlerts_: 悪くなった瞬間だけ鳴らし、続いている間・直ったときは鳴らさない', () => {
  const { ctx } = makeEnv({ props: { TOKEN } });
  const d = (prev, recs) => JSON.parse(JSON.stringify(ctx.decideAlerts_(prev, recs)));
  assert.deepStrictEqual(d({}, [rec('a', '2026-12-07T01:00:00Z', { water_ok: false })]).alerts, ['water_empty']);
  assert.deepStrictEqual(d({ water: 'empty' }, [rec('a', '2026-12-07T01:00:00Z', { water_ok: false })]).alerts, []);
  assert.deepStrictEqual(d({ water: 'empty' }, [rec('a', '2026-12-07T01:00:00Z')]), { next: { water: 'ok', sensor: 'ok' }, alerts: [] });
  assert.deepStrictEqual(d({}, [rec('a', '2026-12-07T01:00:00Z', { soil_state: 'ONLY2' })]).alerts, ['sensor_one']);
  assert.deepStrictEqual(d({ sensor: 'one' }, [rec('a', '2026-12-07T01:00:00Z', { soil_state: 'NONE' })]).alerts, ['sensor_none']);
  assert.deepStrictEqual(d({ sensor: 'none' }, [rec('a', '2026-12-07T01:00:00Z', { soil_state: 'ONLY1' })]).alerts, []);
  // 古いファーム（soil_state なし）はセンサーの状態を変えない
  assert.deepStrictEqual(d({ sensor: 'one' }, [rec('a', '2026-12-07T01:00:00Z', { soil_state: undefined })]).next.sensor, 'one');
  // 文字の 'FALSE' も水切れ
  assert.deepStrictEqual(d({}, [rec('a', '2026-12-07T01:00:00Z', { water_ok: 'FALSE' })]).alerts, ['water_empty']);
  // まとめて届いたら、いちばん新しい記録で判断（途中で水切れ→給水済みなら鳴らさない）
  assert.deepStrictEqual(d({}, [rec('b', '2026-12-07T02:00:00Z'), rec('a', '2026-12-07T01:00:00Z', { water_ok: false })]).alerts, []);
});
test('decideOffline_: 境界の時間を過ぎたら1回だけ', () => {
  const { ctx } = makeEnv({ props: { TOKEN } });
  const now = Date.parse('2026-12-07T10:00:00Z');
  assert.strictEqual(ctx.decideOffline_('2026-12-07T08:00:00Z', now, 3, false).alert, false);
  assert.strictEqual(ctx.decideOffline_('2026-12-07T07:00:00Z', now, 3, false).alert, true);
  assert.strictEqual(ctx.decideOffline_('2026-12-07T07:00:00Z', now, 3, true).alert, false);
  assert.strictEqual(ctx.decideOffline_(null, now, 3, false).alert, false);
});
test('ESP32 のログで水切れ → 全員に通知。もう一度届いても鳴らない。ログは書かれる', () => {
  const env = makeEnv({ props: { TOKEN, FCM_SERVICE_ACCOUNT: SA, PUSH_TOKENS: JSON.stringify([{ t: FCM_T }]) } });
  const r = post(env, { token: TOKEN, records: [rec('a1', '2026-12-07T01:00:00Z', { water_ok: false })] });
  assert.deepStrictEqual(r, { ok: true, accepted: 1, duplicates: 0, rejected: 0 });
  assert.strictEqual(env.logRows.length, 2);
  const calls = fcmCalls(env);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].url, 'https://fcm.googleapis.com/v1/projects/mizumiru-test/messages:send');
  assert.strictEqual(calls[0].headers.Authorization, 'Bearer AT123');
  const m = JSON.parse(calls[0].payload).message;
  assert.strictEqual(m.token, FCM_T);
  assert.strictEqual(m.webpush.notification.title, 'タンクの水がなくなりました');
  assert.ok(/水を足した/.test(m.webpush.notification.body), '次の行動が書いてある');
  assert.strictEqual(m.webpush.fcm_options.link, 'https://akinori331.github.io/mizumiru/app/');
  post(env, { token: TOKEN, records: [rec('a2', '2026-12-07T01:10:00Z', { water_ok: false })] });
  assert.strictEqual(fcmCalls(env).length, 1, '続いている間は鳴らさない');
  // 同じIDの再送では判断しない
  post(env, { token: TOKEN, records: [rec('a2', '2026-12-07T01:10:00Z', { water_ok: true })] });
  assert.strictEqual(JSON.parse(env.props.ALERT_STATE).water, 'empty');
});
test('JWT は RS256 で正しく署名され、アクセストークンは使い回す', () => {
  const env = makeEnv({ props: { TOKEN, FCM_SERVICE_ACCOUNT: SA, PUSH_TOKENS: JSON.stringify([{ t: FCM_T }]) } });
  env.ctx.sendPush_({ title: 'a', body: 'b' });
  env.ctx.sendPush_({ title: 'a', body: 'b' });
  const tokenCalls = env.fetched.filter(f => f.url === 'https://oauth2.googleapis.com/token');
  assert.strictEqual(tokenCalls.length, 1);
  const jwt = tokenCalls[0].o.payload.assertion;
  const [h, c, s] = jwt.split('.');
  const dec = (x) => JSON.parse(Buffer.from(x.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());
  assert.deepStrictEqual(dec(h), { alg: 'RS256', typ: 'JWT' });
  assert.strictEqual(dec(c).scope, 'https://www.googleapis.com/auth/firebase.messaging');
  assert.ok(crypto.verify('sha256', Buffer.from(h + '.' + c), publicKey, Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')));
  assert.ok(!/=/.test(jwt));
});
test('使われていない宛先（UNREGISTERED）は一覧から消す', () => {
  const env = makeEnv({ props: { TOKEN, FCM_SERVICE_ACCOUNT: SA, PUSH_TOKENS: JSON.stringify([{ t: FCM_T }, { t: FCM_T + 'b' }]) },
    fcm: (r) => (JSON.parse(r.payload).message.token === FCM_T ? { code: 404, text: '{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}' } : { code: 200, text: '{}' }) });
  const out = env.ctx.sendPush_({ title: 'a', body: 'b' });
  assert.strictEqual(out.sent, 1);
  assert.strictEqual(out.removed, 1);
  assert.deepStrictEqual(JSON.parse(env.props.PUSH_TOKENS).map(x => x.t), [FCM_T + 'b']);
});
test('通知の設定がなくても、ログの受け取りは成功する', () => {
  const env = makeEnv({ props: { TOKEN, PUSH_TOKENS: JSON.stringify([{ t: FCM_T }]) } });
  const r = post(env, { token: TOKEN, records: [rec('z', '2026-12-07T01:00:00Z', { water_ok: false })] });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(env.logRows.length, 2);
});
test('testPush は指定した宛先だけに送る', () => {
  const env = makeEnv({ props: { TOKEN, FCM_SERVICE_ACCOUNT: SA, PUSH_TOKENS: JSON.stringify([{ t: FCM_T + 'other' }]) } });
  assert.strictEqual(post(env, { action: 'testPush', token: TOKEN, fcm_token: FCM_T }).ok, true);
  const calls = fcmCalls(env);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(JSON.parse(calls[0].payload).message.token, FCM_T);
});
console.log('\n' + n + ' 件すべて通過');
