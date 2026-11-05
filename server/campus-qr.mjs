import { constants, createHash, createPrivateKey, privateDecrypt } from 'node:crypto';

export class CampusQrError extends Error {
  constructor(message) { super(message); this.name = 'CampusQrError'; }
}

function hex(value, label) {
  if (typeof value !== 'string' || !value || value.length % 2 || !/^[0-9a-f]+$/i.test(value)) {
    throw new CampusQrError(`${label}格式暂不支持`);
  }
  return Buffer.from(value, 'hex');
}

/**
 * H5 RSAKey.decrypt takes hexadecimal ciphertext and a caller-supplied PEM key.
 * PKCS#1 v1.5 private decryption unwraps key text; this performs no RSA signing.
 * Neither the official fallback key nor any session is stored in this module.
 */
export function decryptCampusQrHashKey({ encryptedUserHashKey, privateKey }) {
  try {
    if (typeof encryptedUserHashKey !== 'string' || !/^[0-9a-f]+$/i.test(encryptedUserHashKey)) throw new Error();
    const encoded = encryptedUserHashKey.length % 2 ? `0${encryptedUserHashKey}` : encryptedUserHashKey;
    // School frontConfig sends a one-line PEM, which the browser RSA parser
    // accepts. OpenSSL requires line boundaries around the PEM envelope.
    if (typeof privateKey !== 'string') throw new Error();
    const pem = privateKey
      .replace(/(-----BEGIN (?:RSA )?PRIVATE KEY-----)\s*/, '$1\n')
      .replace(/\s*(-----END (?:RSA )?PRIVATE KEY-----)/, '\n$1');
    const plaintext = privateDecrypt({
      key: createPrivateKey(pem), padding: constants.RSA_PKCS1_PADDING,
    }, Buffer.from(encoded, 'hex')).toString('utf8');
    if (plaintext.length < 32) throw new Error();
    return plaintext.slice(0, 32);
  } catch { throw new CampusQrError('付款码密钥材料无法解密'); }
}

/**
 * Pure H5 voucherStatus=1 payload encoder. This does not fetch or invalidate codes.
 * payment: selected codebarPayinfo item; offline: unwrapped offlienPar response.
 * hashKeyText: first 32 decrypted characters; unixSeconds: explicit generation time.
 * offlineCodeVersion is frontConfig's value (default "0"); a response value wins,
 * matching the official { offlineCodeVersion: config || "0", ...response } merge.
 * Legacy format returns raw bytes; extended format returns barcode + SP + Base64.
 */
export function encodeCampusQr({ barcode, payment, offline, hashKeyText, unixSeconds, offlineCodeVersion = '0' }) {
  if (typeof barcode !== 'string' || !/^\d{20}$/.test(barcode)) throw new CampusQrError('在线付款码格式暂不支持');
  const payacc = payment?.payacc;
  if (typeof payacc !== 'string' || !payacc || payacc.length > 248 || !/^[\x20-\x7e]+$/.test(payacc)) {
    throw new CampusQrError('付款账户类型格式暂不支持');
  }
  if (typeof hashKeyText !== 'string' || hashKeyText.length !== 32) throw new CampusQrError('付款码密钥材料长度不正确');
  if (!Number.isInteger(unixSeconds) || unixSeconds < 0 || unixSeconds > 0xffffffff) throw new CampusQrError('付款码生成时间格式不正确');
  const userdata = hex(offline?.offline_userdata, '脱机用户数据');
  const version = Number.parseInt(offline?.version, 10);
  const effectiveTime = Number(offline?.offline_effective_time);
  if (!Number.isInteger(version) || version < 0 || version > 255
      || !Number.isInteger(effectiveTime) || effectiveTime < 0 || effectiveTime > 255) {
    throw new CampusQrError('脱机码版本或有效时间格式暂不支持');
  }
  const mode = Object.hasOwn(offline, 'offlineCodeVersion') ? offline.offlineCodeVersion : offlineCodeVersion || '0';
  const extended = mode !== '0' || offline.version >= 3;

  // 6F { 84 <ASCII payacc>, 85 01 01 }; 01 identifies the H5 client.
  const account = Buffer.from(payacc, 'ascii');
  const tlv = Buffer.concat([
    Buffer.from([0x6f, account.length + 5, 0x84, account.length]), account,
    Buffer.from([0x85, 0x01, 0x01]),
  ]);
  const bodyLength = 13 + userdata.length + (extended ? 1 + tlv.length : 0);
  if (bodyLength > 65535) throw new CampusQrError('脱机用户数据过长');
  const header = Buffer.alloc(33);
  header.write(barcode, 0, 'ascii');
  header[20] = 0x53;
  header[21] = extended ? 0x50 : 0x4f;
  header.writeUInt16BE(bodyLength, 22);
  header[24] = version;
  header[25] = 0; // Official H5 helper's counter stays zero; mini-program differs.
  header.writeUInt32LE(unixSeconds, 26);
  header[30] = 1;
  header[31] = effectiveTime;
  header[32] = 1; // Official H5 helper's status flag.

  const extension = extended ? Buffer.concat([Buffer.from([tlv.length]), tlv]) : Buffer.alloc(0);
  // The original hashes TEXT representing hex, not the decoded binary packet.
  // offline_userdata and hashKeyText keep their original case in that text.
  const digestText = header.subarray(24).toString('hex').toUpperCase()
    + offline.offline_userdata
    + extension.toString('hex').toUpperCase()
    + hashKeyText;
  const checksum = createHash('sha1').update(Buffer.from(digestText, 'latin1')).digest().subarray(0, 4);
  const packet = Buffer.concat([header, userdata, extension, checksum]);
  return {
    format: extended ? 'text' : 'bytes',
    payload: extended ? `${barcode}SP${packet.subarray(22).toString('base64')}` : packet,
    // Its wire unit is not established by the H5 code; do not treat it as seconds.
    version, generatedAtSeconds: unixSeconds, effectiveTimeRaw: effectiveTime,
  };
}
