import { createCipheriv, createDecipheriv } from 'node:crypto';
import { LocalConfigurationError, requiredLocalSetting } from './local-config.mjs';

export const XIAODING_CLIENT_ID = "OAUTH2_CLIENT_HUIYOU_APP";

export function createXiaodingCrypto(settings = process.env) {
  const key = requiredLocalSetting('XIAODING_AES_KEY', settings);
  const iv = requiredLocalSetting('XIAODING_AES_IV', settings);
  const clientSecret = requiredLocalSetting('XIAODING_CLIENT_SECRET', settings);
  for (const [name, value] of [['XIAODING_AES_KEY', key], ['XIAODING_AES_IV', iv]]) {
    if (Buffer.byteLength(value) !== 16) throw new LocalConfigurationError(name, '必须为16个UTF-8字节');
  }
  return {
    clientId: XIAODING_CLIENT_ID,
    loginPayload(phone, mode, secret) {
      return { username: phone, [mode === 'password' ? 'password' : 'captcha']: secret, clientID: XIAODING_CLIENT_ID, clientSecret };
    },
    encrypt(value) {
      const cipher = createCipheriv('aes-128-cbc', Buffer.from(key), Buffer.from(iv));
      return Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]).toString('base64');
    },
    decrypt(value) {
      if (typeof value !== 'string' || value.length > 512_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new Error('invalid encrypted response');
      const cipher = createDecipheriv('aes-128-cbc', Buffer.from(key), Buffer.from(iv));
      return JSON.parse(Buffer.concat([cipher.update(Buffer.from(value, 'base64')), cipher.final()]).toString('utf8'));
    },
  };
}

export function encryptXiaodingPoint(value, key) {
  if (typeof key !== 'string' || ![16, 24, 32].includes(Buffer.byteLength(key))) throw new Error('invalid captcha key');
  const cipher = createCipheriv(`aes-${Buffer.byteLength(key) * 8}-ecb`, Buffer.from(key), null);
  return Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]).toString('base64');
}
