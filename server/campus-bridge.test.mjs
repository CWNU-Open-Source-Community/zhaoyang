import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createCampusBridge, normalizeCard, normalizeTransactions, CampusError } from './campus-bridge.mjs';

const LOCAL = 'http://127.0.0.1:5178';
const student = { name: '测试学生', sno: '209900001234', departmentName: '测试学院', cardAccount: 'fixture-account' };
const card = { retcode: '0', card: [{ account: 'fixture-account', db_balance: 120, unsettle_amount: -20, elec_accamt: 300, lostflag: 0, freezeflag: 0 }] };
const config = { getEcardConfig: JSON.stringify({ type: '0' }) };
const fixtureRead = async path => path.endsWith('/user') ? student : path.endsWith('/queryCard') ? card : config;

async function start(t, options = {}) {
  const bridge = createCampusBridge(options);
  const server = http.createServer((req, res) => bridge.middleware(req, res, () => { res.writeHead(404); res.end(); }));
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => { bridge.dispose(); server.closeAllConnections(); server.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const request = (path, options = {}) => new Promise((resolve, reject) => {
    const req = http.request(`${origin}${path}`, { method: options.method || 'GET', headers: { Host: '127.0.0.1:5178', ...options.headers } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve(new Response(Buffer.concat(chunks), { status: res.statusCode, headers: res.headers })));
    });
    req.on('error', reject); req.end(options.body);
  });
  return { bridge, request };
}

const postHeaders = { 'Content-Type': 'application/json', 'X-CWNU-Local': '1', Origin: LOCAL };
const importSession = request => request('/api/campus/session', { method: 'POST', headers: postHeaders, body: JSON.stringify({ token: 'fixture-only-session', source: 'h5' }) });

test('amount units and configured wallet composition; missing values never become zero', () => {
  for (const [type, expected] of [['0', 400], ['1', 300], ['2', 100]]) {
    const result = normalizeCard(student, card, { getEcardConfig: JSON.stringify({ type }) });
    assert.equal(result.card.balanceFen, expected);
    assert.equal(result.student.studentNumberMasked, '2099******34');
    assert.equal('cardAccount' in result.student, false);
  }
  assert.throws(() => normalizeCard(student, card, {}), CampusError);
  assert.throws(() => normalizeCard(student, { retcode: '0', card: [{ ...card.card[0], db_balance: undefined }] }, config), CampusError);
  assert.throws(() => normalizeCard(student, { ...card, retcode: '1' }, config), CampusError);
});

test('unrelated malformed URLs pass through without an unhandled rejection', async () => {
  let nextCalled = false;
  const bridge = createCampusBridge();
  await bridge.middleware({ url: '//[' }, {}, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

test('local session handoff keeps credentials private and returns a normalized snapshot', async t => {
  const calls = [];
  const { request } = await start(t, { read: async (path, session) => { calls.push({ path, session }); return fixtureRead(path); } });
  assert.equal((await (await request('/api/campus/status')).json()).state, 'disconnected');
  assert.equal(calls.length, 0);
  const result = await importSession(request);
  assert.equal(result.status, 200);
  const statusResponse = await request('/api/campus/status');
  const snapshot = await statusResponse.json();
  assert.equal(statusResponse.headers.get('cache-control'), 'no-store');
  assert.equal(snapshot.card.balanceFen, 400);
  assert.equal(snapshot.electricity, null);
  assert.equal(snapshot.capabilities.qr, true);
  assert.equal(snapshot.sessionAvailable, true);
  assert.equal(calls.length, 3);
  assert(calls.every(c => c.session.source === 'h5' && c.session.token === 'fixture-only-session'));
  assert(!JSON.stringify(snapshot).includes('fixture-only-session'));
  assert(!JSON.stringify(snapshot).includes('fixture-account'));
  const login = await request('/api/campus/login');
  assert.equal(login.status, 303);
  assert.equal(new URL(login.headers.get('location')).origin, 'https://mobile.cwnu.edu.cn');
  assert(!login.headers.get('location').includes('fixture-only-session'));
});

test('cross-origin, forged Host and unmarked POST cannot access or modify the session', async t => {
  const { request } = await start(t, { read: fixtureRead });
  assert.equal((await request('/api/campus/status', { headers: { Origin: 'https://example.org' } })).status, 403);
  assert.equal((await request('/api/campus/status', { headers: { Host: 'example.org' } })).status, 403);
  assert.equal((await request('/api/campus/disconnect', { method: 'POST' })).status, 403);
  assert.equal((await request('/api/campus/login', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await request('/api/campus/session', { method: 'POST', headers: { ...postHeaders, Origin: 'https://example.org' }, body: '{}' })).status, 403);
});

test('malformed credentials cannot establish a session or reach upstream', async t => {
  let calls = 0;
  const { request } = await start(t, { read: async () => { calls++; return {}; } });
  for (const body of ['{}', 'invalid-json', JSON.stringify({ token: 'token\nwith-line-break', source: 'h5' }), JSON.stringify({ token: 'fixture', source: 'arbitrary' })]) {
    assert.equal((await request('/api/campus/session', { method: 'POST', headers: postHeaders, body })).status, 400);
  }
  assert.equal(calls, 0);
  assert.equal((await (await request('/api/campus/status')).json()).sessionAvailable, false);
});

test('401 removes private data and clears the expired session', async t => {
  let expired = false;
  const { request } = await start(t, { read: path => { if (expired) throw new CampusError('登录已失效，请重新登录朝阳码', 401); return fixtureRead(path); } });
  await importSession(request);
  expired = true;
  const result = await request('/api/campus/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CWNU-Local': '1', Origin: LOCAL }, body: '{}' });
  assert.equal(result.status, 401);
  const snapshot = await result.json();
  assert.equal(snapshot.sessionAvailable, false);
  assert.equal(snapshot.student, null);
  assert.equal(snapshot.card, null);
});

test('disconnect during an in-flight refresh cannot reconnect or repopulate private data', async t => {
  let gate, release, signalStarted;
  const { request } = await start(t, { read: async path => { if (gate) { signalStarted(); await gate; } return fixtureRead(path); } });
  await importSession(request);
  gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { signalStarted = resolve; });
  const headers = { 'Content-Type': 'application/json', 'X-CWNU-Local': '1', Origin: LOCAL };
  const pending = request('/api/campus/refresh', { method: 'POST', headers, body: '{}' });
  await started;
  await request('/api/campus/disconnect', { method: 'POST', headers, body: '{}' });
  release(); await pending;
  const snapshot = await (await request('/api/campus/status')).json();
  assert.equal(snapshot.state, 'disconnected');
  assert.equal(snapshot.sessionAvailable, false);
  assert.equal(snapshot.student, null);
});

test('bill amounts retain fen units, signed direction and pagination', () => {
  const result = normalizeTransactions({ records: [
    { resume: '测试充值', typeFrom: '1', tranamt: '1000', jndatetimeStr: '2099-01-01 12:00:00' },
    { resume: '测试消费', typeFrom: '2', tranamt: 125, jndatetimeStr: '2099-01-01 12:01:00' },
  ], total: 21 }, 2, 10, () => 0);
  assert.deepEqual(result.items.map(item => item.amountFen), [1000, -125]);
  assert.equal(result.hasMore, true);
  assert.equal(normalizeTransactions({ records: [], total: 20 }, 2, 10).hasMore, false);
  assert.throws(() => normalizeTransactions({ records: [{ tranamt: null, typeFrom: '2' }] }, 1, 10), CampusError);
});

test('bill pagination reaches the scoped school query and module errors preserve the main connection', async t => {
  const calls = [];
  const { request } = await start(t, {
    read: async (path, session, params) => {
      if (path.endsWith('/turnover')) { calls.push(params); return { records: [], total: 0 }; }
      return fixtureRead(path);
    },
    electricity: async () => ({ state: 'error', status: 401, message: '电费会话已失效' }),
  });
  await importSession(request);
  assert.equal((await request('/api/campus/transactions?page=0')).status, 400);
  assert.equal(calls.length, 0);
  const bills = await request('/api/campus/transactions?page=2&pageSize=20');
  assert.equal(bills.status, 200);
  assert.deepEqual(calls, [{ size: 20, current: 2 }]);
  assert.equal((await request('/api/campus/electricity')).status, 401);
  assert.equal((await (await request('/api/campus/status')).json()).state, 'connected');
});

test('service list exposes only local entry links and resolves the selected official app', async t => {
  const { request } = await start(t, { read: async path => path.endsWith('/getAllApps')
    ? [{ bh: 'fixture-electricity', appName: '电费充值', appCode: 'elec', flagIsSelfApp: '0', website: 'https://mobile.cwnu.edu.cn/charge/feeitem/toAppitem?feeitemid=181' },
      { bh: 'fixture-library-fee', appName: '图书馆缴费', appCode: 'libraryCharge', flagIsSelfApp: '0', website: 'https://mobile.cwnu.edu.cn/charge-app/' },
      { bh: 'fixture-library', appName: '图书馆预约', appCode: 'Library', flagIsSelfApp: '1', website: 'https://zwyd.cwnu.edu.cn/index.html' },
      { bh: 'fixture-scan', appName: '扫一扫', appCode: 'scan', flagIsSelfApp: '0', website: '' }]
    : fixtureRead(path) });
  await importSession(request);
  const list = await (await request('/api/campus/services')).json();
  const electricity = list.items.find(item => item.id === 'electricity');
  assert.equal(electricity.href, '/api/campus/service/electricity');
  assert(list.items.every(item => !Object.hasOwn(item, 'appId')));
  assert(!JSON.stringify(list).includes('fixture-only-session'));
  const response = await request(electricity.href);
  assert.equal(response.status, 303);
  const target = new URL(response.headers.get('location'));
  assert.equal(target.origin, 'https://mobile.cwnu.edu.cn');
  assert.equal(target.pathname, '/charge/feeitem/toAppitem');
  assert.equal(target.searchParams.get('feeitemid'), '181');
  assert.equal(target.searchParams.get('appId'), 'fixture-electricity');
  assert.equal(target.searchParams.get('synjones-auth'), 'fixture-only-session');
  assert.equal(target.searchParams.get('loginFrom'), 'h5');
  const library = new URL((await request('/api/campus/service/library')).headers.get('location'));
  assert.equal(library.pathname, '/berserker-base/redirect');
  assert.equal(library.searchParams.get('appId'), 'fixture-library');
  assert.equal(list.items.find(item => item.id === 'scan').href, null);
  assert.equal((await request('/api/campus/service/scan')).status, 404);
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal((await request('/api/campus/service/unknown')).status, 404);
});

test('disconnect rejects a pending electricity response without restoring data', async t => {
  let release, signalStarted;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { signalStarted = resolve; });
  const { request } = await start(t, { read: fixtureRead, electricity: async () => {
    signalStarted(); await gate; return { state: 'ready', balanceFen: 12500, roomLabel: '测试寝室' };
  } });
  await importSession(request);
  const pending = request('/api/campus/electricity');
  await started;
  await request('/api/campus/disconnect', { method: 'POST', headers: postHeaders, body: '{}' });
  release();
  const response = await pending;
  assert.equal(response.status, 409);
  assert(!JSON.stringify(await response.json()).includes('测试寝室'));
  assert.equal((await (await request('/api/campus/status')).json()).state, 'disconnected');
});

test('expired service launch clears the main snapshot and renders a login page without leaking the old token', async t => {
  let expired = false;
  const { request } = await start(t, { read: async path => {
    if (expired) throw new CampusError('登录已失效', 401);
    if (path.endsWith('/getAllApps')) return [{ bh: 'fee', appName: '电费', appCode: 'elec', flagIsSelfApp: '0', website: 'https://mobile.cwnu.edu.cn/charge/feeitem/toAppitem?feeitemid=181' }];
    return fixtureRead(path);
  }});
  await importSession(request);
  await request('/api/campus/services');
  expired = true;
  const response = await request('/api/campus/service/electricity');
  assert.equal(response.status, 401);
  assert.equal(response.headers.get('location'), null);
  assert.match(response.headers.get('content-type'), /text\/html/);
  const body = await response.text();
  assert.match(body, /学校登录/);
  assert(!body.includes('fixture-only-session'));
  const snapshot = await (await request('/api/campus/status')).json();
  assert.equal(snapshot.sessionAvailable, false);
  assert.equal(snapshot.card, null);
  assert.equal(snapshot.state, 'error');
});

test('a rejected bill session invalidates cached connection data', async t => {
  let expired = false;
  const { request } = await start(t, { read: async path => {
    if (expired) throw new CampusError('登录已失效', 401);
    return fixtureRead(path);
  }});
  await importSession(request);
  expired = true;
  assert.equal((await request('/api/campus/transactions')).status, 401);
  const snapshot = await (await request('/api/campus/status')).json();
  assert.equal(snapshot.sessionAvailable, false);
  assert.equal(snapshot.student, null);
});
