import test from 'node:test';
import assert from 'node:assert/strict';
import { createHaileAccountService, haileAccountRequest, LIFE_COOKIE } from './life-haile-account.mjs';
import { startLifeServer } from './life-server.mjs';

// Device identifiers are synthetic; official responses are mocked.
const code = 'https://bcw.haier.net/barCode/GTB0000000001';
const phone = '13800138000';
const secret = 'test-private-token-should-never-reach-js';
const envelope = (data, responseCode = 0, message = '') => Response.json({ code: responseCode, data, message });
const detail = { id: 1001, name: '洗衣机1', shopName: '测试洗衣房', imei: '860000000000001', categoryCode: '00', deviceState: 1, soldState: 1, shopClosed: false, ownerPhone: phone, token: secret };
function officialFetch(calls, { scanCode = 0, details = detail } = {}) {
  return async (url, options) => {
    calls.push({ url: new URL(url), options, data: options.body ? JSON.parse(options.body) : null });
    const path = new URL(url).pathname;
    if (path === '/login/getCode') return envelope(null);
    if (path === '/login/login') return envelope({ token: secret, userId: 'test-user' });
    if (path === '/goods/scan') return envelope({ goodsId: 1001 }, scanCode);
    if (path === '/goods/normal/details') return envelope(details);
    throw new Error('unexpected route');
  };
}
async function loggedIn(service) {
  const sent = await service.sendCode(phone);
  return service.login({ phone, code: '123456', challengeId: sent.challengeId });
}

test('user SMS challenge and login use the shipped JSON fields, store token only in memory, then read safe device fields', async () => {
  const calls = [];
  const service = createHaileAccountService({ fetchImpl: officialFetch(calls), now: () => Date.UTC(2026, 10, 3) });
  const sent = await service.sendCode(phone);
  assert.deepEqual(calls[0].data, { target: phone, sendType: 1, method: 1 });
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(sent.result.retryAfter, 60);
  assert.equal(sent.result.sent, true);
  const login = await service.login({ phone, code: '123456', challengeId: sent.challengeId });
  assert.equal(calls[1].url.pathname, '/login/login');
  assert.deepEqual(calls[1].data, { account: phone, verificationCode: '123456', loginType: 2, authorizationClientType: '9' });
  assert.equal(login.result.account.phoneMasked, '138****8000');
  assert.equal(login.result.account.state, 'connected');
  assert.ok(!JSON.stringify(login.result).includes(secret));
  assert.deepEqual(service.session(login.sessionId), login.result);
  const result = await service.resolveDevice(code, login.sessionId);
  assert.equal(calls[2].url.origin, 'https://yshz-user.haier-ioc.com');
  assert.equal(calls[2].url.pathname, '/goods/scan');
  assert.equal(calls[2].url.searchParams.get('n'), 'GTB0000000001');
  assert.equal(calls[3].url.pathname, '/goods/normal/details');
  assert.equal(calls[3].url.searchParams.get('goodsId'), '1001');
  assert.ok(calls.slice(2).every(call => call.options.method === 'GET' && call.options.headers.authorization === secret));
  assert.ok(calls.every(call => call.options.redirect === 'manual' && call.options.headers.appType === '9' && call.options.headers.appVersion === '2.2.9'));
  assert.ok(calls.every(call => call.url.pathname !== '/login/bindAccount'));
  assert.equal(result.liveState, 'idle');
  assert.equal(result.device.deviceStateLabel, '空闲');
  assert.equal(result.device.name, '洗衣机1');
  assert.equal(result.device.shopName, '测试洗衣房');
  assert.equal(result.evidence.kind, 'authenticated-device-info');
  assert.ok(!JSON.stringify(result).includes(secret));
  assert.equal(result.device.ownerPhone, undefined);
  service.logout(login.sessionId);
  assert.equal(service.session(login.sessionId).account.state, 'not-connected');
  await assert.rejects(service.resolveDevice(code, login.sessionId), { status: 401 });
});

test('SMS cooldown, phone ownership challenge and code validation stop extra upstream writes', async () => {
  let now = 0;
  const calls = [];
  const service = createHaileAccountService({ fetchImpl: officialFetch(calls), now: () => now });
  for (const value of ['', 'abc', phone + '0', ' 13800138000']) await assert.rejects(service.sendCode(value), { status: 400 });
  await assert.rejects(service.login({ phone, code: '123456' }), { status: 400 });
  assert.equal(calls.length, 0);
  const sent = await service.sendCode(phone);
  await assert.rejects(service.sendCode(phone), { status: 429, retryAfter: 60 });
  await assert.rejects(service.login({ phone: '13900139000', code: '123456', challengeId: sent.challengeId }), { status: 400 });
  await assert.rejects(service.login({ phone, code: ' 12345', challengeId: sent.challengeId }), { status: 400 });
  assert.equal(calls.length, 1);
  now += 60_001;
  await service.sendCode(phone); assert.equal(calls.length, 2);
  now += 600_001;
  await assert.rejects(service.login({ phone, code: '123456', challengeId: sent.challengeId }), { status: 400 });
});

test('expiry and platform auth rejection clear local account state', async () => {
  let now = 0;
  const calls = [];
  const service = createHaileAccountService({ fetchImpl: officialFetch(calls), now: () => now, sessionMs: 1000 });
  const login = await loggedIn(service);
  now = 1001;
  assert.equal(service.session(login.sessionId).account.state, 'not-connected');
  await assert.rejects(service.resolveDevice(code, login.sessionId), { status: 401 });
  const expired = createHaileAccountService({ fetchImpl: officialFetch([], { scanCode: 2 }) });
  const other = await loggedIn(expired);
  await assert.rejects(expired.resolveDevice(code, other.sessionId), { status: 401 });
  assert.equal(expired.session(other.sessionId).account.state, 'not-connected');
});

test('unrecognized token shape and mismatched device identities never report account or machine success', async () => {
  const malformed = createHaileAccountService({ fetchImpl: async url => envelope(new URL(url).pathname === '/login/login' ? secret : null) });
  await assert.rejects(loggedIn(malformed), { status: 502, reason: 'invalid-response' });
  const mismatched = createHaileAccountService({ fetchImpl: officialFetch([], { details: { ...detail, id: 1002 } }) });
  const login = await loggedIn(mismatched);
  await assert.rejects(mismatched.resolveDevice(code, login.sessionId), { status: 502, reason: 'identity-mismatch' });
});

test('disabled, closed and error states do not become idle from deviceState alone', async () => {
  for (const [fields, liveState, label] of [
    [{ deviceState: 2 }, 'busy', '占用'], [{ deviceState: 3 }, 'fault', '故障'],
    [{ soldState: 2 }, 'unknown', '已停用'], [{ shopClosed: true }, 'unknown', '非营业时间'],
    [{ deviceErrorCode: 'E01' }, 'fault', '故障'], [{ deviceState: 9 }, 'unknown', '未知'],
  ]) {
    const service = createHaileAccountService({ fetchImpl: officialFetch([], { details: { ...detail, ...fields } }) });
    const login = await loggedIn(service);
    const result = await service.resolveDevice(code, login.sessionId);
    assert.equal(result.liveState, liveState); assert.equal(result.device.deviceStateLabel, label);
  }
});

test('bounded fixed-route transport preserves readable business errors and hides credentials', async () => {
  await assert.rejects(haileAccountRequest({ path: '/trade/pay', method: 'POST' }), { status: 400 });
  await assert.rejects(haileAccountRequest({ path: '/login/bindAccount', method: 'POST' }), { status: 400 });
  const base = { path: '/goods/scan', data: { n: 'GTB0000000001' }, token: secret };
  await assert.rejects(haileAccountRequest({ ...base, fetchImpl: async () => envelope(null, 100005, `设备维护中 ${secret} ${phone}`) }), error => {
    assert.equal(error.status, 422); assert.ok(error.message.includes('设备维护中'));
    assert.ok(!error.message.includes(secret)); assert.ok(!error.message.includes(phone)); return true;
  });
  const longToken = 'private-'.repeat(100);
  await assert.rejects(haileAccountRequest({ ...base, token: longToken, fetchImpl: async () => envelope(null, 100005, `错误 ${longToken}`) }), error => !error.message.includes('private-'));
  for (const response of [
    new Response(null, { status: 302, headers: { location: 'http://127.0.0.1' } }),
    new Response('<html>no json</html>'), Response.json({ data: {} }),
    new Response('x'.repeat(257 * 1024)),
  ]) await assert.rejects(haileAccountRequest({ ...base, fetchImpl: async () => response }), { status: 502 });
  await assert.rejects(haileAccountRequest({ ...base, fetchImpl: async () => new Response(null, { status: 401 }) }), { status: 401 });
  await assert.rejects(haileAccountRequest({ ...base, fetchImpl: async () => { throw new Error(secret); } }), error => !error.message.includes(secret));
});

test('HTTP auth requires trusted Origin and JSON; HttpOnly cookies hold only local random IDs', async t => {
  const calls = [];
  const accounts = createHaileAccountService({ fetchImpl: officialFetch(calls) });
  const server = await startLifeServer({ port: 0, accountService: accounts });
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}/api/life/haile`;
  const headers = { Origin: 'http://127.0.0.1:5178', 'Content-Type': 'application/json' };
  const post = (path, data, extra = {}) => fetch(base + path, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(data) });
  assert.equal((await post('/auth/code', { phone }, { Origin: '' })).status, 403);
  assert.equal((await post('/auth/code', { phone }, { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await post('/auth/code', { phone }, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await post('/auth/code', { phone, token: secret })).status, 400);
  assert.equal((await fetch(base + '/auth/code?phone=' + phone)).status, 405);
  assert.equal(calls.length, 0);
  const preflight = await fetch(base + '/auth/code', { method: 'OPTIONS', headers: { Origin: headers.Origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } });
  assert.equal(preflight.status, 204);
  const sent = await post('/auth/code', { phone });
  assert.equal(sent.status, 200);
  const challengeCookie = sent.headers.get('set-cookie');
  assert.match(challengeCookie, /HttpOnly; SameSite=Strict/); assert.ok(!challengeCookie.includes(phone));
  const challenge = challengeCookie.split(';')[0];
  const login = await post('/auth/login', { phone, code: '123456' }, { Cookie: challenge });
  assert.equal(login.status, 200);
  const body = await login.json(); assert.equal(body.account.state, 'connected'); assert.ok(!JSON.stringify(body).includes(secret));
  const setCookies = login.headers.getSetCookie();
  const localCookie = setCookies.find(value => value.startsWith(LIFE_COOKIE + '='));
  assert.match(localCookie, /HttpOnly; SameSite=Strict/); assert.ok(!localCookie.includes(secret));
  const session = localCookie.split(';')[0];
  assert.equal((await (await fetch(base + '/session', { headers: { Cookie: session } })).json()).account.state, 'connected');
  const resolved = await (await fetch(base + '/resolve?code=' + encodeURIComponent(code), { headers: { Cookie: session } })).json();
  assert.equal(resolved.liveState, 'idle'); assert.equal(resolved.account.state, 'connected');
  const logout = await post('/auth/logout', {}, { Cookie: session });
  assert.equal((await logout.json()).account.state, 'not-connected');
  assert.equal((await (await fetch(base + '/session', { headers: { Cookie: session } })).json()).account.state, 'not-connected');
});
