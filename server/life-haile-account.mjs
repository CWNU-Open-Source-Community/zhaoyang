import { randomBytes } from 'node:crypto';
import { parseLifeCode } from '../shared/lifeDevices.mjs';
import { LifeError } from './life-haile.mjs';

const API = 'https://yshz-user.haier-ioc.com';
const AUTH_CODES = new Set([2, 401, 100002, 100003]);
const ROUTES = new Map([
  ['/login/getCode', 'POST'], ['/login/login', 'POST'],
  ['/goods/scan', 'GET'], ['/goods/normal/details', 'GET'],
]);
export const LIFE_COOKIE = 'cwnu_haile_session';

function text(value, max = 160) {
  return typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f<>]/g, '').slice(0, max) : '';
}

function phoneValue(value) {
  if (typeof value !== 'string' || !/^1[2-9]\d{9}$/.test(value)) throw new LifeError('请输入正确的11位手机号');
  return value;
}

function businessMessage(value, token) {
  let message = typeof value === 'string' ? value : '';
  if (token) message = message.split(token).join('[已隐藏]');
  message = message.replace(/1[2-9]\d{9}/g, value => `${value.slice(0, 3)}****${value.slice(-4)}`)
    .replace(/(?:bearer\s+|token[=:： ]+)[A-Za-z0-9._~-]+/gi, '[凭据已隐藏]');
  return text(message) || '海乐服务未返回可用数据，请稍后重试';
}

/** The four shipped-client routes are the entire allowlist; no arbitrary API proxy. */
export async function haileAccountRequest({ path, method = 'GET', data, token, fetchImpl = fetch }) {
  if (ROUTES.get(path) !== method) throw new LifeError('该海乐接口尚未接入');
  const url = new URL(path, API);
  if (method === 'GET') for (const [key, value] of Object.entries(data || {})) url.searchParams.set(key, String(value));
  let response;
  try {
    response = await fetchImpl(url.href, {
      method, redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(10_000),
      headers: {
        Accept: 'application/json', 'Content-Type': 'application/json', appType: '9', appVersion: '2.2.9',
        ...(token ? { authorization: token } : {}),
      },
      ...(method === 'POST' ? { body: JSON.stringify(data) } : {}),
    });
  } catch { throw new LifeError('暂时无法连接海乐服务，请检查网络后重试', 502, 'network'); }
  if (response.status !== 200) {
    try { await response.body?.cancel(); } catch { /* Nothing is retained. */ }
    if ([401, 403].includes(response.status)) throw new LifeError('海乐登录已失效，请重新登录', 401, 'session-expired');
    throw new LifeError('海乐服务暂时不可用，请稍后重试', 502, 'upstream-status');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new LifeError('海乐服务返回的数据为空', 502, 'invalid-response');
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 256 * 1024) {
        await reader.cancel();
        throw new LifeError('海乐服务返回的数据过大', 502, 'invalid-response');
      }
      chunks.push(Buffer.from(value));
    }
  } catch (error) {
    if (error instanceof LifeError) throw error;
    throw new LifeError('海乐服务连接中断，请重试', 502, 'network');
  } finally { reader.releaseLock(); }
  let result;
  try { result = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new LifeError('海乐服务返回的数据格式暂不支持', 502, 'invalid-response'); }
  if (!result || typeof result !== 'object' || Array.isArray(result) || !Number.isInteger(result.code)) {
    throw new LifeError('海乐服务返回的数据格式暂不支持', 502, 'invalid-response');
  }
  if (AUTH_CODES.has(result.code)) throw new LifeError('海乐登录已失效，请重新登录', 401, 'session-expired');
  if (result.code !== 0) throw new LifeError(businessMessage(result.message, token), 422, 'business-error');
  return result.data;
}

function safeGoodsId(value) {
  if (!['string', 'number'].includes(typeof value) || !/^[A-Za-z0-9_-]{1,64}$/.test(String(value))) {
    throw new LifeError('海乐未返回有效设备，请重新扫码', 502, 'invalid-response');
  }
  return String(value);
}

function detailFields(details) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) throw new LifeError('海乐未返回设备详情', 502, 'invalid-response');
  const result = {};
  for (const key of ['name', 'shopName', 'deviceErrorMsg', 'categoryCode']) {
    if (typeof details[key] === 'string') result[key] = text(details[key]);
  }
  if (/^\d{15}$/.test(details.imei)) result.imei = String(details.imei);
  for (const key of ['deviceState', 'soldState']) {
    if (Number.isInteger(details[key])) result[key] = details[key];
  }
  if (typeof details.shopClosed === 'boolean') result.shopClosed = details.shopClosed;
  if (['string', 'number'].includes(typeof details.deviceErrorCode)) result.deviceErrorCode = text(String(details.deviceErrorCode), 64);
  result.deviceStateLabel = result.soldState === 2 ? '已停用' : result.shopClosed ? '非营业时间' :
    result.deviceErrorCode && result.deviceErrorCode !== '0' ? '故障' : ({ 1: '空闲', 2: '占用', 3: '故障' }[result.deviceState] || '未知');
  return result;
}

export function createHaileAccountService({ fetchImpl = fetch, now = Date.now, sessionMs = 8 * 60 * 60 * 1000 } = {}) {
  const sessions = new Map();
  const cooldowns = new Map();
  const challenges = new Map();
  let sending = false;
  const call = options => haileAccountRequest({ ...options, fetchImpl });
  const account = record => record ? {
    state: 'connected', phoneMasked: record.phoneMasked,
    connectedAt: new Date(record.createdAt).toISOString(), expiresAt: new Date(record.expires).toISOString(),
  } : { state: 'not-connected' };
  function find(id) {
    const record = sessions.get(id);
    if (record && record.expires > now()) return record;
    sessions.delete(id); return null;
  }
  function prune() {
    for (const [key, value] of sessions) if (value.expires <= now()) sessions.delete(key);
    for (const [key, value] of cooldowns) if (value <= now()) cooldowns.delete(key);
    for (const [key, value] of challenges) if (value.expires <= now()) challenges.delete(key);
  }
  return {
    session(id) { return { provider: 'haile', account: account(find(id)) }; },
    async sendCode(phone) {
      phone = phoneValue(phone); prune();
      const retryAfter = Math.ceil(((cooldowns.get(phone) || 0) - now()) / 1000);
      if (retryAfter > 0 || sending) {
        const error = new LifeError('验证码发送较频繁，请稍后重试', 429, 'cooldown');
        error.retryAfter = Math.max(1, retryAfter); throw error;
      }
      if (challenges.size >= 16) throw new LifeError('登录请求较多，请稍后重试', 429, 'busy');
      // Reserve before the network call so parallel requests cannot send duplicate SMS.
      cooldowns.set(phone, now() + 60_000); sending = true;
      try {
        await call({ path: '/login/getCode', method: 'POST', data: { target: phone, sendType: 1, method: 1 } });
        const challengeId = randomBytes(32).toString('hex');
        challenges.set(challengeId, { phone, expires: now() + 10 * 60_000, attempts: 0 });
        return { result: { provider: 'haile', sent: true, retryAfter: 60, message: '验证码已发送，请查看手机短信' }, challengeId };
      } finally { sending = false; }
    },
    async login({ phone, code, challengeId, sessionId }) {
      phone = phoneValue(phone); prune();
      if (typeof code !== 'string' || !/^\d{6}$/.test(code)) throw new LifeError('请输入6位短信验证码');
      const challenge = challenges.get(challengeId);
      if (!challenge || challenge.phone !== phone) throw new LifeError('请先在本页面获取该手机号的验证码');
      if (challenge.pending) throw new LifeError('正在核验验证码，请稍候', 429, 'busy');
      if (challenge.attempts >= 5) throw new LifeError('验证码尝试较多，请重新获取验证码', 429, 'attempts');
      challenge.attempts++;
      challenge.pending = true;
      let loginData;
      try {
        loginData = await call({ path: '/login/login', method: 'POST', data: {
          account: phone, verificationCode: code, loginType: 2, authorizationClientType: '9',
        } });
      } finally { challenge.pending = false; }
      if (!challenges.has(challengeId)) throw new LifeError('登录已取消，请重新获取验证码');
      // Independent App v2.2.9 LoginWidget's success handler reads data.token.
      const token = loginData && typeof loginData === 'object' && !Array.isArray(loginData) ? loginData.token : null;
      if (typeof token !== 'string' || !token || token.length > 8192 || /[\s\x00-\x1f\x7f]/.test(token)) {
        throw new LifeError('海乐登录响应暂不支持，请联系接入方核对', 502, 'invalid-response');
      }
      challenges.delete(challengeId);
      sessions.delete(sessionId);
      if (sessions.size >= 16) sessions.delete(sessions.keys().next().value);
      const id = randomBytes(32).toString('hex');
      const record = { token, phoneMasked: `${phone.slice(0, 3)}****${phone.slice(-4)}`, createdAt: now(), expires: now() + sessionMs };
      sessions.set(id, record);
      return { sessionId: id, result: { provider: 'haile', account: account(record) }, maxAge: Math.floor(sessionMs / 1000) };
    },
    logout(id, challengeId) {
      sessions.delete(id); challenges.delete(challengeId);
      return { provider: 'haile', account: { state: 'not-connected' } };
    },
    async resolveDevice(raw, id) {
      const record = find(id);
      if (!record) throw new LifeError('请先登录海乐生活账号', 401, 'session-expired');
      let parsed;
      try { parsed = parseLifeCode(raw); } catch (error) { throw new LifeError(error.message); }
      if (parsed.provider !== 'haile') throw new LifeError('请扫描海乐生活洗衣设备上的二维码');
      try {
        const scanned = await call({ path: '/goods/scan', data: { n: parsed.id }, token: record.token });
        const goodsId = safeGoodsId(scanned?.goodsId);
        const details = await call({ path: '/goods/normal/details', data: { goodsId }, token: record.token });
        if (find(id) !== record) throw new LifeError('海乐会话已退出，请重新登录', 401, 'session-expired');
        if (safeGoodsId(details?.id) !== goodsId) throw new LifeError('海乐返回的设备详情编号不一致，请重新扫码', 502, 'identity-mismatch');
        const checkedAt = new Date(now()).toISOString();
        const fields = detailFields(details);
        const liveState = ({ '空闲': 'idle', '占用': 'busy', '故障': 'fault' })[fields.deviceStateLabel] || 'unknown';
        return {
          provider: 'haile', state: 'resolved',
          device: { id: parsed.id, label: fields.name || parsed.label, officialUrl: parsed.officialUrl, platform: 'haile', goodsId, ...fields },
          account: account(record), liveState, checkedAt,
          evidence: { kind: 'authenticated-device-info', source: `${API}/goods/normal/details`, verifiedAt: checkedAt },
          message: '已从海乐读取设备信息，状态以本次查询时间为准。',
        };
      } catch (error) {
        if (error.status === 401) sessions.delete(id);
        throw error;
      }
    },
  };
}
