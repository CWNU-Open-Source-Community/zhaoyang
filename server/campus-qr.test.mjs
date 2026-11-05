import test from 'node:test';
import assert from 'node:assert/strict';
import { constants, generateKeyPairSync, publicEncrypt } from 'node:crypto';
import qrcode from 'qrcode-generator';
import { CampusQrError, decryptCampusQrHashKey, encodeCampusQr } from './campus-qr.mjs';

// All inputs and code payloads below are fictitious. Expected vectors came from
// running the official H5 packing functions and SHA-1 in an isolated VM:
// /plat/js/chunk-db8ea976.632f3870.js, functions S/b/E/x/w/F/P (offset 286200+).
// No official PEM, captured key material or live payment code is a test fixture.
const FIXTURE = Object.freeze({
  barcode: '12345678901234567890',
  payment: Object.freeze({ payacc: 'demo17' }),
  offline: Object.freeze({ version: '2', offline_userdata: '010203aB', offline_effective_time: '57' }),
  hashKeyText: '0123456789ABCDEF0123456789abcdef',
  unixSeconds: 1700000000,
});
const LEGACY_HEX = '3132333435363738393031323334353637383930534f0011020000f15365013901010203ab8950d74e';
const EXTENDED_TEXT = '12345678901234567890SPAB8CAADxU2UBOQEBAgOrDW8LhAZkZW1vMTeFAQFDAP/G';
const SERVER_V3_TEXT = '12345678901234567890SPAB8DAADxU2UBOQEBAgOrDW8LhAZkZW1vMTeFAQGKRhxs';

test('legacy H5 payload matches the official raw-byte vector', () => {
  const result = encodeCampusQr(FIXTURE);
  assert.equal(result.format, 'bytes');
  assert.ok(Buffer.isBuffer(result.payload));
  assert.equal(result.payload.toString('hex'), LEGACY_HEX);
  assert.equal(result.payload.subarray(20, 22).toString('ascii'), 'SO');
  assert.equal(result.payload.readUInt16BE(22), 17);
  assert.equal(result.payload[24], 2);
  assert.equal(result.payload[25], 0);
  assert.equal(result.payload.readUInt32LE(26), FIXTURE.unixSeconds);
  assert.deepEqual([...result.payload.subarray(30, 33)], [1, 57, 1]);
});

test('extended H5 configuration matches the official text/Base64 vector', () => {
  const result = encodeCampusQr({ ...FIXTURE, offlineCodeVersion: '1' });
  assert.equal(result.format, 'text');
  assert.equal(result.payload, EXTENDED_TEXT);
  const body = Buffer.from(result.payload.slice(22), 'base64');
  assert.equal(body.readUInt16BE(0), 31);
  assert.equal(body[2], 2); // Configuration changes wrapping, not server version.
  assert.equal(body[3], 0);
  assert.equal(body.readUInt32LE(4), FIXTURE.unixSeconds);
  assert.equal(body.subarray(16, 29).toString('hex'), '6f0b840664656d6f3137850101');
});

test('a server version of 3 selects extended wrapping with the default configuration', () => {
  const result = encodeCampusQr({ ...FIXTURE, offline: { ...FIXTURE.offline, version: '3' } });
  assert.equal(result.payload, SERVER_V3_TEXT);
  assert.equal(result.version, 3);
});

test('response offlineCodeVersion overrides the configuration as in the official merge', () => {
  const result = encodeCampusQr({
    ...FIXTURE, offlineCodeVersion: '1', offline: { ...FIXTURE.offline, offlineCodeVersion: '0' },
  });
  assert.equal(result.format, 'bytes');
  assert.equal(result.payload.toString('hex'), LEGACY_HEX);
});

test('digest depends on timestamp, secret text and the original userdata text case', () => {
  const baseline = encodeCampusQr(FIXTURE).payload.subarray(-4);
  for (const changes of [
    { unixSeconds: FIXTURE.unixSeconds + 1 },
    { hashKeyText: '1123456789ABCDEF0123456789abcdef' },
    { offline: { ...FIXTURE.offline, offline_userdata: '010203AB' } },
  ]) {
    assert.notDeepEqual(encodeCampusQr({ ...FIXTURE, ...changes }).payload.subarray(-4), baseline);
  }
  assert.equal(FIXTURE.offline.offline_userdata, '010203aB');
});

test('legacy QR bytes survive the renderer binary string conversion without UTF-8 expansion', () => {
  const { payload } = encodeCampusQr(FIXTURE);
  const binaryString = payload.toString('latin1');
  assert.deepEqual(qrcode.stringToBytes(binaryString), [...payload]);
  const image = qrcode(4, 'M');
  image.addData(binaryString, 'Byte');
  image.make();
  assert.equal(image.getModuleCount(), 33);
});

test('PKCS#1 v1.5 private decryption unwraps hex ciphertext and takes the first 32 characters', () => {
  // Generated for this test only; PEM remains in memory and is never persisted.
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 1024 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const wrapped = publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_PADDING },
    Buffer.from(`${FIXTURE.hashKeyText}ignored-suffix`, 'utf8'));
  assert.equal(decryptCampusQrHashKey({ encryptedUserHashKey: wrapped.toString('hex'), privateKey: pem }), FIXTURE.hashKeyText);
  assert.throws(() => decryptCampusQrHashKey({ encryptedUserHashKey: 'invalid-fixture', privateKey: pem }),
    error => error instanceof CampusQrError && error.message === '付款码密钥材料无法解密');
  const tooShort = publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_PADDING }, Buffer.from('short-fixture'));
  assert.throws(() => decryptCampusQrHashKey({ encryptedUserHashKey: tooShort.toString('hex'), privateKey: pem }), CampusQrError);
});

test('unsupported byte fields or missing key material fail before producing a payload', () => {
  for (const changes of [
    { barcode: 'short-fixture' }, { hashKeyText: '' }, { unixSeconds: -1 },
    { unixSeconds: 2 ** 32 }, { payment: { payacc: '非ASCII示例' } },
    { offline: { ...FIXTURE.offline, offline_userdata: 'odd' } },
    { offline: { ...FIXTURE.offline, offline_effective_time: '256' } },
    { offline: { ...FIXTURE.offline, version: 'unknown' } },
  ]) assert.throws(() => encodeCampusQr({ ...FIXTURE, ...changes }), CampusQrError);
});

test('school one-line PKCS#1 and PKCS#8 PEM envelopes are accepted without changing key bytes', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 1024 });
  const ciphertext = publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(FIXTURE.hashKeyText)).toString('hex');
  for (const type of ['pkcs1', 'pkcs8']) {
    const oneLine = privateKey.export({ type, format: 'pem' }).replace(/[\r\n]/g, '');
    assert.equal(decryptCampusQrHashKey({ encryptedUserHashKey: ciphertext, privateKey: oneLine }), FIXTURE.hashKeyText);
  }
});
