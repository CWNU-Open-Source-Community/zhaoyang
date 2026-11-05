import test from 'node:test';
import assert from 'node:assert/strict';
import { campusCodeLifetime, requestCampusCode } from './campusClient.js';

const now = Date.parse('2026-11-02T12:00:00.000Z');
const iso = offset => new Date(now + offset).toISOString();

test('code display ends at the earliest TTL, generation age, or absolute expiry', () => {
  assert.equal(campusCodeLifetime({ validForMs: 1000, generatedAt: iso(0), expiresAt: iso(5000) }, now), 1000);
  assert.equal(campusCodeLifetime({ validForMs: 60000, generatedAt: iso(0), expiresAt: iso(7000) }, now), 7000);
  assert.equal(campusCodeLifetime({ validForMs: 60000, generatedAt: iso(-55000), expiresAt: iso(20000) }, now), 5000);
  assert.equal(campusCodeLifetime({ validForMs: 60000, generatedAt: iso(0), expiresAt: iso(-1) }, now), -1);
});

test('HTTP 401 checks the main session and preserves the sanitized error', async t => {
  let sessionChecks = 0;
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ state: 'error', message: '会话已失效，请重新连接' }), { status: 401 }));
  await assert.rejects(requestCampusCode(new AbortController().signal, async () => { sessionChecks += 1; }), /会话已失效/);
  assert.equal(sessionChecks, 1);
});

test('code request uses the local POST contract and keeps only display fields', async t => {
  let call;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    call = { url, options };
    return new Response(JSON.stringify({ state: 'ready', dimension: 29, path: 'M0 0h1v1h-1z', validForMs: 1000,
      generatedAt: iso(0), expiresAt: iso(1000), unrelatedPrivateField: 'not-copied' }), { status: 200 });
  });
  const display = await requestCampusCode(new AbortController().signal);
  assert.equal(call.url, '/api/campus/code');
  assert.equal(call.options.method, 'POST');
  assert.equal(call.options.body, '{}');
  assert.equal(call.options.headers['Content-Type'], 'application/json');
  assert.equal(call.options.headers['X-CWNU-Local'], '1');
  assert.equal(call.options.cache, 'no-store');
  assert.deepEqual(Object.keys(display), ['dimension', 'path', 'validForMs', 'generatedAt', 'expiresAt']);
});
