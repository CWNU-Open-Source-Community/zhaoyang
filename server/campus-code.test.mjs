import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, publicEncrypt, constants } from 'node:crypto';
import { loadCampusCode } from './campus-code.mjs';

const keys = generateKeyPairSync('rsa', { modulusLength: 1024 });
const privateKey = keys.privateKey.export({ type: 'pkcs1', format: 'pem' });
const encrypted = publicEncrypt({ key: keys.publicKey, padding: constants.RSA_PKCS1_PADDING }, Buffer.from('0123456789abcdef0123456789abcdef')).toString('hex');
const payment = { status: 1, voucherStatus: 1, account: 'fictional-account', payacc: 'TEST', paytype: '0', voucher: 'TEST-VOUCHER' };
const offline = { retcode: '0', userhashkey: encrypted, offline_userdata: '0011223344556677', version: '3', offline_effective_time: 30, lostflag: 0, freezeflag: 0 };
const batch = { retcode: '0', barcode: ['12345678901234567890'], expires: 20 };
const config = { getFrontConfig: JSON.stringify({ privateKey, offlineCodeVersion: '1' }) };

test('real display loader follows scoped read parameters and returns only expiring matrix data', async () => {
  let time = 1800000000000;
  const calls = [];
  const result = await loadCampusCode({ token: 'fixture' }, { config, now: () => time, read: async (path, session, params) => {
    calls.push({ path, params });
    if (path.endsWith('/codebarPayinfo')) return [payment];
    if (path.endsWith('/offlienPar')) return offline;
    time += 1500; return batch;
  }});
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[1].params, { payacc: 'TEST', paytype: '0', voucher: 'TEST-VOUCHER' });
  assert.deepEqual(calls[2].params, { account: 'fictional-account', payacc: 'TEST', paytype: '0' });
  assert.equal(result.validForMs, 18500);
  assert(result.dimension >= 29);
  assert.match(result.path, /^M\d+ \d+h\d+v1h-\d+z/);
  for (const secret of [privateKey, encrypted, 'fixture', '12345678901234567890', '0123456789abcdef0123456789abcdef']) assert(!JSON.stringify(result).includes(secret));
});

test('missing configuration or ambiguous account cannot issue an online code', async () => {
  let calls = 0;
  await assert.rejects(loadCampusCode({}, { config: {}, read: async () => { calls++; return [payment]; } }), /未下发/);
  assert.equal(calls, 1);
  await assert.rejects(loadCampusCode({}, { config, read: async () => [payment, payment] }), /账户选择/);
});

test('transport delay consumes validity and an unusable expiry never reaches rendering', async () => {
  let time = 1800000000000;
  await assert.rejects(loadCampusCode({}, { config, now: () => time, read: async path => {
    if (path.endsWith('/codebarPayinfo')) return [payment];
    if (path.endsWith('/offlienPar')) return offline;
    time += 21000; return batch;
  }}), /临近过期/);
});
