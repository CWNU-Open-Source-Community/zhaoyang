import assert from 'node:assert/strict';
import test from 'node:test';
import { readXiaodingAccount, readXiaodingWaterState, requestXiaoding, xiaodingMoneyText } from './xiaodingClient.js';

test('校钉元金额保留有效第三位，缺失金额保持未知', () => {
  for (const amount of ['0.00', '12.34', '1.234']) assert.equal(xiaodingMoneyText(amount), amount);
  for (const amount of [null, undefined, 0, 'NaN', '¥12.34']) assert.equal(xiaodingMoneyText(amount), null);
});

test('账户视图只保留显示字段', () => {
  const account = readXiaodingAccount({ account: { state: 'connected', phoneMasked: '138****0000', displayName: '同学', token: 'private', refreshToken: 'private-refresh', password: 'private-password' } });
  assert.equal(account.phoneMasked, '138****0000');
  assert.equal(account.displayName, '同学');
  assert.equal('token' in account, false);
  assert.equal('refreshToken' in account, false);
  assert.equal('password' in account, false);
  assert.throws(() => readXiaodingAccount({ account: { state: 'bound' } }), /状态无法读取/);
});

test('读取会话不触发短信，主动短信请求使用同源JSON提交', async () => {
  const original = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return Response.json({ provider: 'xiaoding', account: { state: 'not-connected' } });
  };
  try {
    await requestXiaoding('session');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, '/api/xiaoding/session');
    assert.equal(requests[0].options.method, 'GET');
    assert.equal(requests[0].options.body, undefined);
    await requestXiaoding('auth/code', { body: { phone: '13800000000' } });
    assert.equal(requests[1].options.method, 'POST');
    assert.equal(requests[1].options.credentials, 'same-origin');
    assert.equal(requests[1].options.redirect, 'error');
    assert.deepEqual(JSON.parse(requests[1].options.body), { phone: '13800000000' });
  } finally { globalThis.fetch = original; }
});

test('会话失效与错误响应不会被当成成功账户', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ error: '校钉登录已失效，请重新登录' }, { status: 401 });
    await assert.rejects(requestXiaoding('wallet'), error => error.sessionExpired === true && /登录已失效/.test(error.message));
    globalThis.fetch = async () => Response.json({ provider: 'haile', account: { state: 'connected' } });
    await assert.rejects(requestXiaoding('session'), /信息有误/);
  } finally { globalThis.fetch = original; }
});

test('淋浴无记录与饮水读取失败保持部分失败，不能显示全部无用水', () => {
  const partial = { state: 'partial', records: [], deviceAssociation: 'unverified', sources: [{ kind: 'shower', state: 'empty' }, { kind: 'drinking', state: 'unavailable', message: '连接失败' }] };
  assert.equal(readXiaodingWaterState(partial).state, 'partial');
  assert.throws(() => readXiaodingWaterState({ ...partial, state: 'empty' }), /记录格式/);
});

test('饮水记录独立保留分支与金额，两路明确无记录才整体为空', () => {
  const drinking = { state: 'read', records: [{ id: 'own-water', kind: 'drinking', statusCode: 0, amountYuan: '1.234', unit: 'CNY' }], deviceAssociation: 'unverified', sources: [{ kind: 'shower', state: 'empty' }, { kind: 'drinking', state: 'read' }] };
  const record = readXiaodingWaterState(drinking).records[0];
  assert.equal(record.kind, 'drinking');
  assert.equal(record.statusCode, 0);
  assert.equal(record.amountYuan, '1.234');
  const empty = { ...drinking, state: 'empty', records: [], sources: [{ kind: 'shower', state: 'empty' }, { kind: 'drinking', state: 'empty' }] };
  assert.equal(readXiaodingWaterState(empty).state, 'empty');
  assert.throws(() => readXiaodingWaterState({ ...empty, sources: [{ kind: 'shower', state: 'unavailable' }, { kind: 'drinking', state: 'unavailable' }] }), /记录格式/);
});
