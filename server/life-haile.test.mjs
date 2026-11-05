import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createLifeService, haileLanding, readHaileDevice } from './life-haile.mjs';
import { startLifeServer } from './life-server.mjs';

// Device identifiers are synthetic; official responses are mocked.
const code = 'https://bcw.haier.net/barCode/GTB0000000001';
const target = 'https://api.sharewash.cn/mrhi/app.html?imei=860000000000001&deviceId=GTB0000000001';
const html = () => new Response('<html><title>海狸洗衣</title></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
const redirect = (location = target) => new Response(null, { status: 302, headers: { location } });

test('only official Haile QR codes reach the network', async () => {
  let calls = 0;
  const service = createLifeService({ fetchImpl: async () => { calls++; return redirect(); } });
  for (const raw of [
    '', 'http://bcw.haier.net/barCode/GTB0000000001', 'https://bcw.haier.net.evil.test/barCode/GTB0000000001',
    'https://x@bcw.haier.net/barCode/GTB0000000001', 'https://bcw.haier.net:8443/barCode/GTB0000000001',
    'https://bcw.haier.net/barCode/GTB0000000001?url=http://127.0.0.1',
    'https://bcw.haier.net/barCode/GTB0000000001#fragment',
    'https://bcw.haier.net/barCode/../private', 'https://bcw.haier.net/barCode/GTB0000000001\\extra',
    'KLCXKJ-Water,B,C47F00000001', 'a'.repeat(2049),
  ]) await assert.rejects(service.resolveHaile(raw), { status: 400 });
  assert.equal(calls, 0);
});

test('landing validation rejects foreign hosts, changed identities, duplicate or extra values', () => {
  assert.equal(haileLanding(target, 'GTB0000000001').href, target);
  for (const value of [
    target.replace('https:', 'http:'), target.replace('api.sharewash.cn', 'api.sharewash.cn.evil.test'),
    target.replace('api.sharewash.cn', 'user@api.sharewash.cn'), target.replace('api.sharewash.cn', 'api.sharewash.cn:8443'),
    target.replace('/mrhi/app.html', '/other.html'), target.replace('860000000000001', 'not-an-imei'),
    target.replace('GTB0000000001', 'OTHER0001'), `${target}&deviceId=GTB0000000001`,
    `${target}&imei=860000000000001`, `${target}&url=http://127.0.0.1`, `${target}#fragment`,
    '//api.sharewash.cn/mrhi/app.html', null,
  ]) assert.throws(() => haileLanding(value, 'GTB0000000001'), { status: 502 });
});

test('two bounded manual GETs return only public routing identity, with no machine availability claim', async () => {
  const calls = [];
  const service = createLifeService({ now: () => Date.UTC(2026, 10, 3), fetchImpl: async (url, options) => {
    calls.push({ url, options });
    return url === code ? redirect() : html();
  } });
  const result = await service.resolveHaile(code);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map(call => call.url), [code, target]);
  assert.ok(calls.every(call => call.options.redirect === 'manual' && call.options.method === 'GET' && call.options.signal instanceof AbortSignal));
  assert.ok(calls.every(call => call.options.headers.Accept === '*/*'));
  assert.ok(calls.every(call => !call.options.headers.Authorization && !call.options.headers.Cookie));
  assert.equal(result.state, 'resolved');
  assert.equal(result.device.id, 'GTB0000000001');
  assert.equal(result.device.imei, '860000000000001');
  assert.equal(result.device.platform, 'sharewash');
  assert.equal(result.account.state, 'not-connected');
  assert.equal(result.liveState, 'unknown');
  assert.equal(result.evidence.kind, 'public-device-redirect');
  assert.equal(result.evidence.verifiedAt, result.checkedAt);
  assert.equal(result.checkedAt, '2026-11-03T00:00:00.000Z');
});

test('untrusted redirects are never fetched, and a second redirect is not followed', async () => {
  for (const response of [redirect('https://evil.test/private'), redirect(target.replace('GTB0000000001', 'OTHER0001'))]) {
    let calls = 0;
    const service = createLifeService({ fetchImpl: async () => { calls++; return response; } });
    const result = await service.resolveHaile(code);
    assert.equal(result.state, 'unavailable');
    assert.equal(result.evidence.kind, 'qr-only');
    assert.equal(result.device.imei, undefined);
    assert.equal(calls, 1);
  }
  let calls = 0;
  const service = createLifeService({ fetchImpl: async () => { calls++; return calls === 1 ? redirect() : redirect('http://127.0.0.1'); } });
  assert.equal((await service.resolveHaile(code)).state, 'unavailable');
  assert.equal(calls, 2);
});

test('bad network and body responses preserve the scanned identity with a truthful unavailable reason', async () => {
  for (const [response, reason] of [
    [new Response('unavailable', { status: 503 }), 'upstream-status'],
    [new Response('{"connected":true}', { headers: { 'content-type': 'application/json' } }), 'invalid-response'],
    [new Response('', { headers: { 'content-type': 'text/html' } }), 'invalid-response'],
    [new Response('x'.repeat(65 * 1024), { headers: { 'content-type': 'text/html' } }), 'invalid-response'],
    [new Response('<html></html>', { headers: { 'content-type': 'text/html', 'content-length': 1_000_000 } }), 'invalid-response'],
  ]) {
    let calls = 0;
    const result = await createLifeService({ fetchImpl: async () => ++calls === 1 ? redirect() : response }).resolveHaile(code);
    assert.equal(result.state, 'unavailable');
    assert.equal(result.reason, reason);
    assert.equal(result.device.id, 'GTB0000000001');
    assert.equal(result.evidence.verifiedAt, undefined);
  }
  for (const [error, reason] of [[new Error('contains a private URL'), 'network'], [new DOMException('timeout', 'TimeoutError'), 'timeout']]) {
    const result = await createLifeService({ fetchImpl: async () => { throw error; } }).resolveHaile(code);
    assert.equal(result.reason, reason);
    assert.ok(!result.message.includes(error.message));
  }
  await assert.rejects(readHaileDevice(code, { fetchImpl: async () => new Response('<html>home</html>') }), { reason: 'upstream-status' });
});

test('cache coalesces reads, expires, protects returned objects, and retries failures', async () => {
  let now = Date.UTC(2026, 10, 3), calls = 0, fail = false;
  const service = createLifeService({ now: () => now, cacheMs: 1000, failureCacheMs: 50, fetchImpl: async url => {
    calls++; if (fail) throw new Error('network');
    await Promise.resolve(); return url === code ? redirect() : html();
  } });
  const [first, concurrent] = await Promise.all([service.resolveHaile(code), service.resolveHaile(code)]);
  assert.deepEqual(first, concurrent); assert.equal(calls, 2);
  first.device.id = 'mutated';
  assert.equal((await service.resolveHaile(code)).device.id, 'GTB0000000001'); assert.equal(calls, 2);
  now += 1001; fail = true;
  const failed = await service.resolveHaile(code);
  assert.equal(failed.state, 'unavailable'); assert.equal(calls, 3);
  assert.notEqual(failed.checkedAt, concurrent.checkedAt);
  assert.equal(failed.device.imei, undefined);
  await service.resolveHaile(code); assert.equal(calls, 3);
  now += 51; fail = false;
  assert.equal((await service.resolveHaile(code)).state, 'resolved'); assert.equal(calls, 5);
});

test('HTTP endpoint validates host, origin, method and exactly one code parameter', async t => {
  let reads = 0;
  const server = await startLifeServer({ port: 0, service: { resolveHaile: async raw => { reads++; assert.equal(raw, code); return { provider: 'haile', state: 'resolved' }; } } });
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const path = `/api/life/haile/resolve?code=${encodeURIComponent(code)}`;
  const good = await fetch(base + path, { headers: { Origin: 'http://127.0.0.1:5178' } });
  assert.equal(good.status, 200); assert.equal(good.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5178');
  assert.equal(good.headers.get('cache-control'), 'no-store'); assert.equal(reads, 1);
  assert.equal((await fetch(base + path, { headers: { Origin: 'https://evil.test' } })).status, 403);
  assert.equal((await fetch(base + path, { method: 'POST' })).status, 405);
  for (const query of ['', '?code=a&code=b', '?code=a&url=https://evil.test']) {
    assert.equal((await fetch(`${base}/api/life/haile/resolve${query}`)).status, 400);
  }
  assert.equal((await fetch(base + '/api/life/unknown')).status, 404);
  const hostStatus = await new Promise((resolve, reject) => {
    const req = http.get(base + path, { headers: { Host: 'evil.test' } }, res => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject);
  });
  assert.equal(hostStatus, 403); assert.equal(reads, 1);
});

test('HTTP invalid code fails before networking and generic failures do not expose internal messages', async t => {
  const server = await startLifeServer({ port: 0 });
  const failing = await startLifeServer({ port: 0, service: { resolveHaile: async () => { throw new Error('secret token'); } } });
  t.after(() => { server.closeAllConnections(); server.close(); failing.closeAllConnections(); failing.close(); });
  assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/api/life/haile/resolve?code=https://evil.test`)).status, 400);
  const res = await fetch(`http://127.0.0.1:${failing.address().port}/api/life/haile/resolve?code=a`);
  assert.equal(res.status, 500); assert.ok(!(await res.text()).includes('secret token'));
});
