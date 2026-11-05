import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLifeCode, lifeDeviceIntent } from './lifeDevices.mjs';

// All device identifiers below are synthetic.
test('recognizes synthetic washing machine and water device codes', () => {
  const washer = parseLifeCode('https://bcw.haier.net/barCode/GTB0000000001');
  assert.equal(washer.provider, 'haile');
  assert.equal(washer.id, 'GTB0000000001');
  for (const id of ['C47F00000001', 'C47F00000002']) {
    const water = parseLifeCode(`KLCXKJ-Water,B,${id}`);
    assert.equal(water.provider, 'xiaoding');
    assert.equal(water.mac.replaceAll(':', ''), id);
  }
});

test('normalizes device codes and produces only known native routes', () => {
  const device = parseLifeCode('  KLCXKJ-Water,B,C47F00000001\n');
  assert.equal(device.raw, 'KLCXKJ-Water,B,C47F00000001');
  const intent = new URL(lifeDeviceIntent(device));
  assert.equal(intent.hostname, 'life');
  assert.equal(intent.pathname, '/device');
  assert.equal(intent.searchParams.get('code'), device.raw);
});

test('rejects unrelated, credential-bearing or ambiguous URLs', () => {
  for (const value of [
    'http://bcw.haier.net/barCode/GTB0000000001',
    'https://bcw.haier.net.evil.test/barCode/GTB0000000001',
    'https://evil.test@bcw.haier.net/barCode/GTB0000000001',
    'https://bcw.haier.net:8080/barCode/GTB0000000001',
    'https://bcw.haier.net/barCode/GTB0000000001?token=secret',
    'https://bcw.haier.net/barCode/GTB0000000001#fragment',
    'https://bcw.haier.net/barCode/%2Fetc',
    'https://bcw.haier.net/anything/../barCode/GTB0000000001',
    'https://bcw.haier.net/barCode/../barCode/GTB0000000001',
    'javascript:alert(1)', 'file:///etc/passwd', '<svg onload=alert(1)>',
    'KLCXKJ-Water,C,C47F00000001', 'KLCXKJ-Water,B,000000000000',
    'KLCXKJ-Water,B,FFFFFFFFFFFF', 'KLCXKJ-Water,B,C47F0000000',
    null, {}, 'a'.repeat(2049),
  ]) assert.throws(() => parseLifeCode(value), undefined, String(value));
});
