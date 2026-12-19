import test from 'node:test';
import assert from 'node:assert/strict';

test('a transport timeout only permits observing state, not replaying destructive work', async t => {
  const { clearNativeRecords } = await import('./nativeBridge.js');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = [];
  const win = { addEventListener() {}, ChaoyangNative: { postMessage(raw) {
    const { id, method } = JSON.parse(raw);
    calls.push(method);
    if (method === 'getState') win.__chaoyangNativeReceive({ id, ok: true, result: { timetable: null } });
  } } };
  globalThis.window = win;
  try {
    const request = clearNativeRecords('clearTimetable').catch(error => error);
    t.mock.timers.tick(30_000);
    const failure = await request;
    assert.equal(typeof failure.reconcile, 'function');
    await failure.reconcile();
    assert.deepEqual(calls, ['clearTimetable', 'getState']);
  } finally { delete globalThis.window; }
});
