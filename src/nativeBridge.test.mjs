import test from 'node:test';
import assert from 'node:assert/strict';
import { getNativeState, nativeRequest, refreshNativeState, subscribeNativeState } from './nativeBridge.js';
import { requestNotices } from './useNotices.js';

const requests = [];
globalThis.window = new EventTarget();
window.ChaoyangNative = { postMessage: value => requests.push(JSON.parse(value)) };
globalThis.fetch = () => { throw new Error('The Android path must not call a computer helper.'); };
function reply(message) {
  const event = new Event('chaoyang-native-message');
  event.detail = message;
  window.dispatchEvent(event);
}

test('native replies are correlated even when independent operations finish out of order', async () => {
  const first = nativeRequest('getState');
  const second = nativeRequest('getNoticeSources');
  const a = requests.shift(), b = requests.shift();
  reply({ id: b.id, ok: true, result: { sources: [] } });
  reply({ id: a.id, ok: true, result: { campus: { state: 'disconnected' } } });
  assert.deepEqual(await second, { sources: [] });
  assert.deepEqual(await first, { campus: { state: 'disconnected' } });
});

test('one shared state read serves all hooks and a logout event removes prior personal data', async () => {
  let changes = 0;
  const unsubscribe = subscribeNativeState(() => { changes += 1; });
  const first = refreshNativeState(), second = refreshNativeState();
  assert.equal(first, second);
  assert.equal(requests.length, 1);
  const request = requests.shift();
  reply({ id: request.id, ok: true, result: { campus: { state: 'connected' }, learning: { courses: [] } } });
  await first;
  assert.equal(getNativeState().campus.state, 'connected');
  reply({ event: 'state', data: { campus: { state: 'disconnected' }, learning: null } });
  assert.equal(getNativeState().learning, null);
  assert.equal(changes, 2);
  unsubscribe();
});

test('an aborted college request ignores its late reply and native errors reject', async () => {
  const controller = new AbortController();
  const aborted = nativeRequest('getNotices', { collegeId: 'old' }, controller.signal);
  const old = requests.shift();
  controller.abort();
  await assert.rejects(aborted, { name: 'AbortError' });
  const next = nativeRequest('getNotices', { collegeId: 'new' });
  const current = requests.shift();
  reply({ id: old.id, ok: true, result: { items: ['stale'] } });
  reply({ id: current.id, ok: false, error: '学校公告暂时无法读取。' });
  await assert.rejects(next, /学校公告暂时无法读取/);
});

test('Android notice refresh uses the bridge and keeps the existing validation contract', async () => {
  const result = requestNotices('scs', true);
  const request = requests.shift();
  assert.equal(request.method, 'getNotices');
  assert.deepEqual(request.params, { collegeId: 'scs', refresh: true });
  reply({ id: request.id, ok: true, result: {
    items: [{ id: 'test', title: '公开通知', sourceId: 'scs', source: '计算机学院', kind: 'college', url: 'https://scs.cwnu.edu.cn/info/1001/1002.htm', date: '2026-11-05' }],
    sources: [{ id: 'scs', name: '计算机学院', url: 'https://scs.cwnu.edu.cn/', state: 'ready', updatedAt: '2026-11-05T08:00:00Z' }],
    updatedAt: '2026-11-05T08:00:00Z',
  } });
  assert.equal((await result).items[0].title, '公开通知');
});
