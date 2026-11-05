import { randomBytes } from 'node:crypto';
import { createXiaodingCrypto, encryptXiaodingPoint } from './xiaoding-crypto.mjs';
import { LocalConfigurationError } from './local-config.mjs';

const BASE = 'https://xiaodingoo.com/gateway';
const AUTH = '/authorization/oauth2/whole/encrypt';
const PAGE_SIZE = 20;
const MAX_RESPONSE = 2 * 1024 * 1024;
const SESSION_MS = 8 * 60 * 60_000;
const clean = (value, max = 160) => typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f<>]/g, '').slice(0, max) : '';
const identifier = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const phoneValid = value => typeof value === 'string' && /^1\d{10}$/.test(value);
const opaqueToken = value => typeof value === 'string' && value.length > 0 && value.length <= 8192 && !/[\s\x00-\x1f\x7f]/.test(value);

export class XiaodingError extends Error {
  constructor(message, status = 400, reason = 'invalid-input') { super(message); this.status = status; this.reason = reason; }
}

function errorMessage(value, account) {
  let message = typeof value === 'string' ? value : '';
  for (const secret of [account?.token, account?.refreshToken]) if (secret) message = message.split(secret).join('[已隐藏]');
  return clean(message.replace(/1\d{10}/g, phone => `${phone.slice(0, 3)}****${phone.slice(-4)}`)
    .replace(/(?:bearer\s+|(?:access_)?token[=:： ]+)[A-Za-z0-9._~-]+/gi, '[凭据已隐藏]')) || '校钉服务暂未返回可用数据，请稍后重试';
}

/** The official yuan formatter supports three fractional digits; never round to fen. */
export function xiaodingYuan(value) {
  if (!['number', 'string'].includes(typeof value) || !/^-?\d{1,10}(?:\.\d{1,3})?$/.test(String(value))) {
    throw new XiaodingError('校钉金额格式暂不支持，请联系接入方核对', 502, 'invalid-response');
  }
  const raw = String(value), [whole, fraction = ''] = raw.replace(/^-/, '').split('.');
  const sign = raw.startsWith('-') && /[1-9]/.test(whole + fraction) ? '-' : '';
  return `${sign}${BigInt(whole)}.${fraction.padEnd(2, '0').replace(/(\d\d)0$/, '$1')}`;
}

function imageInfo(value) {
  if (typeof value !== 'string' || value.length > 1_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new XiaodingError('校钉验证图片格式暂不支持', 502, 'invalid-response');
  }
  const bytes = Buffer.from(value, 'base64');
  let width, height, mime;
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && bytes.toString('ascii', 12, 16) === 'IHDR') {
    width = bytes.readUInt32BE(16); height = bytes.readUInt32BE(20); mime = 'image/png';
  } else if (bytes.length > 4 && bytes[0] === 255 && bytes[1] === 216) {
    for (let i = 2; i + 8 < bytes.length;) {
      if (bytes[i++] !== 255) break;
      const marker = bytes[i++];
      if (marker === 217 || marker === 218) break;
      const size = bytes.readUInt16BE(i);
      if (size < 2 || i + size > bytes.length) break;
      if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)) {
        height = bytes.readUInt16BE(i + 3); width = bytes.readUInt16BE(i + 5); mime = 'image/jpeg'; break;
      }
      i += size;
    }
  }
  if (!width || !height || width > 2048 || height > 2048) throw new XiaodingError('校钉验证图片尺寸暂不支持', 502, 'invalid-response');
  return { width, height, url: `data:${mime};base64,${value}` };
}

function routeSpec(operation, account, data, crypto) {
  switch (operation) {
    case 'captcha': return { path: `${AUTH}/captcha/get`, method: 'POST', json: { captchaType: 'blockPuzzle' } };
    case 'captchaCheck': return { path: `${AUTH}/captcha/check`, method: 'POST', json: data };
    case 'sms': return { path: '/notice/api/sms/encrypt/send', method: 'POST', json: { encryptParam: crypto.encrypt({ phone: data.phone }) } };
    case 'login': return { path: `${AUTH}/login${data.mode === 'sms' ? '/captcha' : ''}`, method: 'POST', json: { encryptParam: crypto.encrypt(crypto.loginPayload(data.phone, data.mode, data.secret)) } };
    case 'wallet': return { path: `/payment/service/wallet/outside/${account.userId}`, method: 'GET', authenticated: true };
    case 'bills': return {
      path: '/payment/service/order/fuzzy', method: 'GET', authenticated: true,
      query: { pageNum: data.page, pageSize: PAGE_SIZE, serviceEnterpriseGuid: account.wallet.consumeEnterpriseGuid || '', walletGuid: account.wallet.guid, bizTypeCode: 'notin,024300,024301,024302' },
    };
    case 'waterState': return { path: data.kind === 'drinking' ? '/drinking/service/consume/water-state' : '/singleroom/service/water-consume/water-state', method: 'GET', authenticated: true, query: { userGuid: account.wallet.guid } };
    default: throw new XiaodingError('该校钉接口尚未接入');
  }
}

export function createXiaodingService({ fetchImpl = fetch, now = Date.now, contexts = new Map(), cooldowns = new Map(), config = process.env } = {}) {
  let smsPending = false;
  let crypto;
  function configuredCrypto() {
    try { return crypto ??= createXiaodingCrypto(config); }
    catch (error) {
      if (!(error instanceof LocalConfigurationError)) throw error;
      throw new XiaodingError(error.message, 503, 'configuration-required');
    }
  }
  function context(id, create = false) {
    for (const [key, entry] of contexts) if (entry.expires <= now()) contexts.delete(key);
    let entry = contexts.get(id);
    if (!entry && create) {
      if (contexts.size >= 32) throw new XiaodingError('登录请求较多，请稍后重试', 429, 'busy');
      id = randomBytes(32).toString('hex'); entry = { id, expires: now() + SESSION_MS, account: null, captcha: null };
      contexts.set(id, entry);
    }
    return entry;
  }
  function accountRequired(id) {
    const entry = context(id);
    if (!entry?.account || entry.account.expires <= now()) {
      if (entry) entry.account = null;
      throw new XiaodingError('请先登录校钉账号', 401, 'session-expired');
    }
    return entry;
  }
  function accountView(entry) {
    const account = entry?.account;
    if (!account || account.expires <= now()) return { state: 'not-connected' };
    return { state: 'connected', phoneMasked: account.phoneMasked, displayName: account.displayName, connectedAt: new Date(account.connectedAt).toISOString(), expiresAt: new Date(account.expires).toISOString() };
  }
  async function request(operation, entry, data = {}) {
    const account = entry?.account;
    const client = configuredCrypto();
    const spec = routeSpec(operation, account, data, client);
    if (spec.authenticated && (!account || !identifier(account.userId) || account.wallet && !identifier(account.wallet.guid))) throw new XiaodingError('校钉登录数据无效，请重新登录', 401, 'session-expired');
    const url = new URL(BASE + spec.path);
    for (const [key, value] of Object.entries(spec.query || {})) url.searchParams.set(key, String(value));
    const headers = {
      Accept: 'application/json', 'User-Agent': 'CWNU-Xiaoding-Integration/0.1',
      // Identify this local bridge truthfully rather than inventing an Android device.
      User_System_Info: encodeURIComponent(JSON.stringify({ tn: 'CWNU Campus Integration', sn: 'node', sy: process.platform })),
    };
    if (spec.json) headers['Content-Type'] = 'application/json; charset=utf-8';
    if (spec.authenticated) {
      headers.Authorization = `Bearer ${account.token}`;
      headers['Tenant-Guid'] = client.clientId;
      headers['Tenant-User-Guid'] = account.userId;
      if (account.wallet) headers['Tenant-User-Wallet-Guid'] = account.wallet.guid;
    }
    let response;
    try {
      response = await fetchImpl(url.href, { method: spec.method, headers, redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(15_000), ...(spec.json ? { body: JSON.stringify(spec.json) } : {}) });
    } catch { throw new XiaodingError('暂时无法连接校钉服务，请检查网络后重试', 502, 'network'); }
    if (response.status !== 200) {
      try { await response.body?.cancel(); } catch { /* No body or credentials are retained. */ }
      if (response.status === 401) {
        if (entry) entry.account = null;
        throw new XiaodingError('校钉登录已失效，请重新登录', 401, 'session-expired');
      }
      throw new XiaodingError(`校钉服务暂时不可用（${response.status}）`, 502, 'upstream-status');
    }
    const reader = response.body?.getReader();
    if (!reader) throw new XiaodingError('校钉服务返回数据为空', 502, 'invalid-response');
    let size = 0; const chunks = [];
    try {
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > MAX_RESPONSE) { await reader.cancel(); throw new XiaodingError('校钉返回数据过大', 502, 'invalid-response'); }
        chunks.push(Buffer.from(value));
      }
    } catch (error) {
      if (error instanceof XiaodingError) throw error;
      throw new XiaodingError('校钉服务连接中断，请重试', 502, 'network');
    } finally { reader.releaseLock(); }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { throw new XiaodingError('校钉返回数据格式暂不支持', 502, 'invalid-response'); }
    if (!body || typeof body !== 'object' || Array.isArray(body) || !Number.isInteger(body.code)) throw new XiaodingError('校钉返回数据格式暂不支持', 502, 'invalid-response');
    if (body.code !== 1) {
      if (operation === 'waterState' && data.kind === 'shower' && typeof body.message === 'string' && body.message.includes('Tenant-Enterprise-No')) {
        throw new XiaodingError('请在 Android 端选择用水项目后查询。', 409, 'project-required');
      }
      throw new XiaodingError(errorMessage(body.message, account), 422, 'business-error');
    }
    if (spec.authenticated && entry.account === account) {
      const rotated = response.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
      if (opaqueToken(rotated)) account.token = rotated;
    }
    return body;
  }
  function current(entry) { if (contexts.get(entry.id) !== entry) throw new XiaodingError('校钉连接已退出，请重新登录', 401, 'session-expired'); }
  async function loadWallet(entry) {
    const { data } = await request('wallet', entry);
    current(entry);
    if (!data || !identifier(data.guid) || data.userGuid && data.userGuid !== entry.account.userId) throw new XiaodingError('校钉钱包身份信息不一致，请重新登录', 502, 'identity-mismatch');
    xiaodingYuan(data.money);
    entry.account.wallet = { guid: data.guid, money: data.money, consumeEnterpriseGuid: identifier(data.consumeEnterpriseGuid) ? data.consumeEnterpriseGuid : '', consumeEnterpriseAlias: clean(data.consumeEnterpriseAlias || data.consumeEnterpriseName, 80), status: data.status, payStatus: data.payStatus };
    return entry.account.wallet;
  }
  const api = {
    session(id) { return { provider: 'xiaoding', account: accountView(context(id)) }; },
    async sendCode(id, phone) {
      if (!phoneValid(phone)) throw new XiaodingError('请输入正确的11位手机号');
      const retryAfter = Math.ceil(((cooldowns.get(phone) || 0) - now()) / 1000);
      if (smsPending || retryAfter > 0) { const error = new XiaodingError('验证码发送较频繁，请稍后重试', 429, 'cooldown'); error.retryAfter = Math.max(1, retryAfter); throw error; }
      const existing = context(id), entry = context(id, true);
      for (const [key, expiry] of cooldowns) if (expiry <= now()) cooldowns.delete(key);
      cooldowns.set(phone, now() + 60_000); smsPending = true;
      try {
        await request('sms', entry, { phone }); current(entry);
        entry.smsPhone = phone; entry.smsExpires = now() + 10 * 60_000;
        return { id: entry.id, result: { provider: 'xiaoding', sent: true, retryAfter: 60, message: '验证码已发送，请查看手机短信' } };
      } catch (error) { if (!existing) contexts.delete(entry.id); throw error; }
      finally { smsPending = false; }
    },
    async captcha(id) {
      const existing = context(id), entry = context(id, true);
      entry.captcha = null;
      let data;
      try { ({ data } = await request('captcha', entry)); current(entry); }
      catch (error) { if (!existing) contexts.delete(entry.id); throw error; }
      if (!data || !opaqueToken(data.token) || typeof data.secretKey !== 'string' || ![16,24,32].includes(Buffer.byteLength(data.secretKey))) throw new XiaodingError('校钉验证信息暂不支持，请重试', 502, 'invalid-response');
      const cover = imageInfo(data.originalImageBase64), piece = imageInfo(data.jigsawImageBase64);
      if (piece.width >= cover.width || piece.height > cover.height) throw new XiaodingError('校钉验证图片尺寸不匹配', 502, 'invalid-response');
      const challenge = { id: randomBytes(24).toString('hex'), token: data.token, key: data.secretKey, maxX: cover.width - piece.width, expires: now() + 120_000, checked: false, verified: false };
      entry.captcha = challenge;
      return { id: entry.id, result: { provider: 'xiaoding', challengeId: challenge.id, originalImage: cover.url, jigsawImage: piece.url, width: cover.width, height: cover.height, pieceWidth: piece.width, pieceHeight: piece.height, initialX: 0 } };
    },
    async checkCaptcha(id, challengeId, x) {
      const entry = context(id), captcha = entry?.captcha;
      if (!captcha || captcha.id !== challengeId || captcha.expires <= now() || captcha.checked) throw new XiaodingError('拼图已失效，请手动刷新后重试', 409, 'captcha-expired');
      if (typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > captcha.maxX) throw new XiaodingError('滑块位置不正确，请手动拖动拼图');
      captcha.checked = true;
      const body = await request('captchaCheck', entry, { captchaType: 'blockPuzzle', token: captcha.token, pointJson: encryptXiaodingPoint({ x, y: 5 }, captcha.key) }); current(entry);
      if (entry.captcha !== captcha || captcha.expires <= now() || body.data?.result !== true) throw new XiaodingError('拼图验证未通过，请手动刷新后重试', 422, 'captcha-rejected');
      captcha.verified = true;
      return { provider: 'xiaoding', verified: true };
    },
    async login(id, body) {
      const { phone, mode, password, code, challengeId } = body;
      if (!phoneValid(phone) || !['password','sms'].includes(mode)) throw new XiaodingError('请选择登录方式并输入正确手机号');
      if (mode === 'password' && (typeof password !== 'string' || !/^(?![0-9]+$)(?![a-zA-Z]+$)[0-9A-Za-z]{6,16}$/.test(password))) throw new XiaodingError('请输入6至16位数字及字母组成的校钉密码');
      if (mode === 'sms' && (typeof code !== 'string' || !/^\d{5,8}$/.test(code))) throw new XiaodingError('请输入正确的短信验证码');
      const entry = context(id), captcha = entry?.captcha;
      if (!captcha || captcha.id !== challengeId || !captcha.verified || captcha.expires <= now()) throw new XiaodingError('请先手动完成校钉拼图验证', 409, 'captcha-required');
      if (mode === 'sms' && (entry.smsPhone !== phone || entry.smsExpires <= now())) throw new XiaodingError('请先在本页面获取该手机号验证码');
      entry.captcha = null;
      const { data } = await request('login', entry, { phone, mode, secret: mode === 'password' ? password : code }); current(entry);
      let decoded;
      try { decoded = configuredCrypto().decrypt(data); } catch { throw new XiaodingError('校钉登录响应暂不支持，请联系接入方核对', 502, 'invalid-response'); }
      if (!opaqueToken(decoded?.access_token) || !identifier(decoded?.user?.guid) || decoded.user.phone && decoded.user.phone !== phone) throw new XiaodingError('校钉登录身份响应无效，请重新登录', 502, 'identity-mismatch');
      const expires = now() + Math.min(SESSION_MS, Number.isFinite(Number(decoded.expires_in)) && Number(decoded.expires_in) > 0 ? Number(decoded.expires_in) * 1000 : SESSION_MS);
      entry.account = { token: decoded.access_token, userId: decoded.user.guid, phoneMasked: `${phone.slice(0,3)}****${phone.slice(-4)}`, displayName: clean(decoded.user.alias, 48), connectedAt: now(), expires };
      try { await loadWallet(entry); } catch (error) { entry.account = null; throw error; }
      contexts.delete(entry.id); entry.id = randomBytes(32).toString('hex'); entry.expires = expires; contexts.set(entry.id, entry);
      delete entry.smsPhone; delete entry.smsExpires;
      return { id: entry.id, result: { provider: 'xiaoding', account: accountView(entry) }, maxAge: Math.max(1, Math.floor((expires - now()) / 1000)) };
    },
    logout(id) { contexts.delete(id); return { provider: 'xiaoding', account: { state: 'not-connected' } }; },
    async wallet(id) {
      const entry = accountRequired(id), wallet = await loadWallet(entry);
      return { provider: 'xiaoding', unit: 'CNY', balanceYuan: xiaodingYuan(wallet.money), merchantName: wallet.consumeEnterpriseAlias, merchantId: wallet.consumeEnterpriseGuid, scope: wallet.consumeEnterpriseGuid ? 'merchant' : 'unknown', availability: 'project-required', checkedAt: new Date(now()).toISOString(), message: '钱包金额按所属商户及用水项目使用，当前尚未核对设备项目可用余额。' };
    },
    async waterState(id) {
      const entry = accountRequired(id);
      const records = [], sources = [];
      let failure;
      // A QR MAC alone does not identify which service owns a transaction. Query both own-wallet branches.
      for (const kind of ['shower', 'drinking']) {
        try {
          const { data } = await request('waterState', entry, { kind }); current(entry);
          // The live success envelope omits data when there is no current drinking record.
          if (data == null) { sources.push({ kind, state: 'empty' }); continue; }
          if (typeof data !== 'object' || Array.isArray(data) || !identifier(data.guid)) throw new XiaodingError('校钉用水记录缺少有效编号，暂时无法读取', 502, 'invalid-response');
          if (data.userGuid && data.userGuid !== entry.account.wallet.guid) throw new XiaodingError('返回的用水记录与当前钱包不匹配，已停止读取', 502, 'identity-mismatch');
          records.push({ id: data.guid, kind, statusCode: Number.isInteger(data.status) ? data.status : null, deviceLabel: clean(data.terminalName || data.projectName, 100), startedAt: clean(data.beginTime, 40), endedAt: clean(data.endTime, 40), ...(data.money === undefined ? {} : { amountYuan: xiaodingYuan(data.money), unit: 'CNY' }) });
          sources.push({ kind, state: 'read' });
        } catch (error) {
          if (error.status === 401 || error.reason === 'identity-mismatch') throw error;
          failure = error;
          sources.push({ kind, state: 'unavailable', reason: error instanceof XiaodingError ? error.reason : 'unknown', message: error instanceof XiaodingError ? error.message : '校钉记录暂时无法读取' });
        }
      }
      if (sources.every(source => source.state === 'unavailable')) throw failure;
      const state = failure ? 'partial' : records.length ? 'read' : 'empty';
      return { provider: 'xiaoding', state, records, sources, water: records.length === 1 ? records[0] : null, checkedAt: new Date(now()).toISOString(), deviceAssociation: 'unverified', message: failure ? '部分云端记录未能读取，无法确认全部本人用水状态。' : records.length ? '已读取本人云端用水记录；扫码设备对应关系与阀门状态仍待现场核对。' : '淋浴与饮水服务本次均未返回本人当前用水记录。' };
    },
    async bills(id, page = 1) {
      if (!Number.isInteger(page) || page < 1 || page > 100) throw new XiaodingError('账单页码不正确');
      const entry = accountRequired(id); await loadWallet(entry);
      if (!entry.account.wallet.consumeEnterpriseGuid) throw new XiaodingError('请先在校钉确认钱包所属商户后读取账单', 409, 'merchant-required');
      const body = await request('bills', entry, { page }); current(entry);
      if (!Array.isArray(body.data) || body.data.length > PAGE_SIZE) throw new XiaodingError('校钉账单格式暂不支持', 502, 'invalid-response');
      const items = body.data.map(row => {
        if (!row || !identifier(row.guid) || row.walletGuid && row.walletGuid !== entry.account.wallet.guid || row.serviceEnterpriseGuid && row.serviceEnterpriseGuid !== entry.account.wallet.consumeEnterpriseGuid) throw new XiaodingError('校钉账单归属信息不一致', 502, 'identity-mismatch');
        const code = clean(row.orderStatusCode, 20);
        const labels = { '022001': '待付款', '022002': '待付款', '022004': '待确认', '022006': '已完成', '022007': '订单关闭' };
        const states = { '022001': 'pending', '022002': 'pending', '022004': 'awaiting-confirmation', '022006': 'completed', '022007': 'closed' };
        return { id: row.guid, orderNo: clean(row.orderNo, 80), title: clean(row.productBody || row.bizType, 120), merchantName: clean(row.serviceEnterpriseName || row.sellerEnterpriseName, 80), amountYuan: xiaodingYuan(row.orderCountPrice), unit: 'CNY', timestamp: clean(row.createTime, 40), state: states[code] || 'unknown', stateLabel: labels[code] || clean(row.orderStatus, 60) || '未知', statusCode: code };
      });
      const total = Number.isInteger(body.total) && body.total >= 0 ? body.total : null;
      return { provider: 'xiaoding', items, page, pageSize: PAGE_SIZE, total, hasMore: total === null ? items.length === PAGE_SIZE : page * PAGE_SIZE < total, checkedAt: new Date(now()).toISOString() };
    },
  };
  return api;
}
