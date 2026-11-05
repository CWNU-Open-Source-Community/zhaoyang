import test from 'node:test';
import assert from 'node:assert/strict';
import { chargeRequest, loadElectricity } from './electricity.mjs';

// These fixtures preserve the official response shapes; all values are invented.
const SESSION = Object.freeze({ token: 'fictional-electricity-session', source: 'h5' });
const NOW = () => Date.UTC(2026, 0, 2, 3, 4, 5);
const PATHS = [
  '/charge/user/caslogin_userxx',
  '/charge/feeitem/singleFeeitem',
  '/charge/feeitem/getThirdData',
];
const SCENE = 'campus:demo-campus#$#示例校区;building:demo-building#$#示例楼栋;room:demo-room#$#示例房间';

test('missing electricity credentials return a configuration error before networking', async () => {
  const result = await loadElectricity(SESSION, {
    request: descriptor => chargeRequest({ ...descriptor, clientAuth: '' }), now: NOW,
  });
  assert.equal(result.state, 'error');
  assert.equal(result.status, 503);
  assert.match(result.message, /ELECTRICITY_CLIENT_AUTH.*\.env\.local/);
  assert.equal(result.balanceFen, null);
});

function fixtures({ sceneinfo = SCENE, balance = '12.34', subsidy = '0.05', rate = '0.5234', data } = {}) {
  return [
    { code: 200, msg: 'success', user: { account: 'fictional-account', name: '示例用户' } },
    { code: 200, msg: 'success', sceneinfo, feeitem: {
      feeitemid: 181, name: '示例电费', status: 1, bindStatus: 1,
      impl_interface: 'iECSceneServiceImpl', feeitemImplBean: { code: 'iECSceneServiceImpl', bindinfo: 1 },
    } },
    { code: 200, msg: 'success', map: {
      dataType: 'IEC',
      showData: {
        '用电单价': rate, '当前剩余电费': balance,
        '当前剩余补助电费': subsidy, '更新时间': '2026-01-02 03:00:00',
      },
      data: data ?? { campus: '示例校区', building: '示例楼栋', room: '示例房间' },
    } },
  ];
}

function stubRequest(responses) {
  const calls = [];
  const request = async descriptor => {
    calls.push(descriptor);
    const result = responses[calls.length - 1];
    assert.ok(result, 'unexpected extra request');
    return structuredClone(result);
  };
  return { request, calls };
}

test('current sceneinfo binding supplies the room and read-only electricity request', async () => {
  const { request, calls } = stubRequest(fixtures());
  const result = await loadElectricity(SESSION, { request, now: NOW });

  assert.equal(result.state, 'ready');
  assert.equal(result.roomSource, 'bound');
  assert.equal(result.roomLabel, '示例校区 示例楼栋 示例房间');
  assert.equal(result.balanceFen, 1234);
  assert.equal(result.subsidyFen, 5);
  assert.equal(result.unitPriceFen, 52.34);
  assert.equal(result.meterUpdatedAt, '2026-01-02 03:00:00');
  assert.equal(result.updatedAt, '2026-01-02T03:04:05.000Z');
  assert.deepEqual(calls.map(call => call.path), PATHS);
  assert.deepEqual(calls.map(call => call.method), ['GET', 'GET', 'POST']);
  assert.ok(calls.every(call => call.session === SESSION));
  assert.deepEqual(calls[1].query, { feeitemid: '181' });
  assert.deepEqual(calls[2].form, {
    campus: 'demo-campus', building: 'demo-building', room: 'demo-room',
    type: 'IEC', level: '3', feeitemid: '181',
  });
  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes(SESSION.token), false);
  assert.equal(serialized.includes('fictional-account'), false);
  assert.equal(serialized.includes('demo-room'), false);
});

test('missing room binding returns needs-room before querying any room balance', async () => {
  const { request, calls } = stubRequest(fixtures({ sceneinfo: '' }).slice(0, 2));
  const result = await loadElectricity(SESSION, { request, now: NOW });

  assert.equal(result.state, 'needs-room');
  assert.ok(result.message);
  assert.equal(result.balanceFen, null);
  assert.equal(result.subsidyFen, null);
  assert.equal(result.unitPriceFen, null);
  assert.equal(result.roomLabel, null);
  assert.deepEqual(calls.map(call => call.path), PATHS.slice(0, 2));
});

test('legacy sceneinfo separators retain the bound room label when meter data has no labels', async () => {
  const { request } = stubRequest(fixtures({ sceneinfo: SCENE.replaceAll('#$#', '#'), data: {} }));
  const result = await loadElectricity(SESSION, { request, now: NOW });

  assert.equal(result.state, 'ready');
  assert.equal(result.roomLabel, '示例校区 示例楼栋 示例房间');
});

test('yuan balances convert to exact integer fen and preserve zero or a negative balance', async t => {
  for (const [balance, expected] of [
    ['0', 0], ['0.00', 0], [0, 0], ['0.01', 1], ['1.1', 110], ['19.99', 1999], ['-0.01', -1],
  ]) {
    await t.test(`balance ${JSON.stringify(balance)}`, async () => {
      const { request } = stubRequest(fixtures({ balance, subsidy: '0.00', rate: '0' }));
      const result = await loadElectricity(SESSION, { request, now: NOW });
      assert.equal(result.state, 'ready');
      assert.equal(result.balanceFen, expected);
      assert.equal(result.subsidyFen, 0);
      assert.equal(result.unitPriceFen, 0);
    });
  }
});

test('unrecognized or inexact money never becomes a displayed zero', async t => {
  for (const balance of [null, '', 'unknown', '1e3', '1.001', '12元', '90071992547410.00']) {
    await t.test(`reject ${JSON.stringify(balance)}`, async () => {
      const { request } = stubRequest(fixtures({ balance }));
      const result = await loadElectricity(SESSION, { request, now: NOW });
      assert.equal(result.state, 'error');
      assert.equal(result.balanceFen, null);
      assert.equal(result.subsidyFen, null);
      assert.equal(result.unitPriceFen, null);
    });
  }
});

test('electricity tariff retains fractions of a fen while unavailable optional amounts stay null', async () => {
  const { request } = stubRequest(fixtures({ rate: '0.48765', subsidy: null }));
  const result = await loadElectricity(SESSION, { request, now: NOW });
  assert.equal(result.state, 'ready');
  assert.equal(result.unitPriceFen, 48.765);
  assert.equal(result.unitPriceYuan, '0.48765');
  assert.equal(result.subsidyFen, null);
});

test('a 401 at any electricity step stays a local error and leaves the main session usable', async t => {
  for (let step = 0; step < PATHS.length; step++) {
    await t.test(PATHS[step], async () => {
      const responses = fixtures();
      responses[step] = { code: 401, msg: 'fictional upstream diagnostic' };
      const { request, calls } = stubRequest(responses);
      const result = await loadElectricity(SESSION, { request, now: NOW });
      assert.equal(result.state, 'error');
      assert.equal(result.status, 401);
      assert.equal(result.balanceFen, null);
      assert.equal(calls.length, step + 1);
      assert.equal(JSON.stringify(result).includes('fictional upstream diagnostic'), false);
      assert.deepEqual(SESSION, { token: 'fictional-electricity-session', source: 'h5' });

      const subsequent = stubRequest(fixtures());
      assert.equal((await loadElectricity(SESSION, { request: subsequent.request, now: NOW })).state, 'ready');
    });
  }
});
