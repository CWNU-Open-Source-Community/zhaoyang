import https from 'node:https';
import { createHash } from 'node:crypto';
import { hasC0 } from '../shared/control-characters.mjs';
import { loadElectricity } from './electricity.mjs';
import { loadCampusCode } from './campus-code.mjs';
import { CampusQrError } from './campus-qr.mjs';

const SCHOOL = 'https://mobile.cwnu.edu.cn';
const LOCAL = 'http://127.0.0.1:5178';
const READ_PATHS = new Map([
  ['/berserker-base/user', []], ['/berserker-app/ykt/tsm/queryCard', []], ['/berserker-app/frontInfo', []],
  ['/berserker-search/search/personal/turnover', ['size', 'current']],
  ['/berserker-app/app/getAllApps', ['platType', 'userType']],
  ['/berserker-app/ykt/tsm/codebarPayinfo', []],
  ['/berserker-app/ykt/tsm/offlienPar', ['payacc', 'paytype', 'voucher']],
  ['/berserker-app/ykt/tsm/batchGetBarCodeGet', ['account', 'payacc', 'paytype']],
]);

export class CampusError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}

// Fixed-origin, read-only calls. No redirects, generic proxy, payment routes or request logging.
export function schoolRead(path, session, params = {}) {
  if (!READ_PATHS.has(path)) throw new CampusError('该接口尚未接入', 400);
  const url = new URL(path, SCHOOL);
  for (const [key, value] of Object.entries(params)) {
    if (!READ_PATHS.get(path).includes(key)) throw new CampusError('请求参数不正确', 400);
    url.searchParams.set(key, String(value));
  }
  url.searchParams.set('synAccessSource', session.source);
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: {
      'synjones-auth': `bearer ${session.token}`, synAccessSource: session.source,
      Accept: 'application/json', 'Accept-Language': 'zh-CN', 'User-Agent': 'CWNU-Local-Integration/0.1',
    } }, res => {
      if (res.statusCode === 401 || res.statusCode === 403) {
        res.resume(); reject(new CampusError('登录已失效，请重新登录朝阳码', 401)); return;
      }
      if (res.statusCode !== 200) { res.resume(); reject(new CampusError('学校服务暂时不可用，请稍后重试')); return; }
      const chunks = []; let length = 0;
      res.on('data', chunk => {
        length += chunk.length;
        if (length > 2 * 1024 * 1024) { res.destroy(); reject(new CampusError('学校返回的数据过大')); return; }
        chunks.push(chunk);
      });
      res.on('error', () => reject(new CampusError('学校连接中断，请重试')));
      res.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (Number(body.code) === 401 || Number(body.code) === 403) throw new CampusError('登录已失效，请重新登录朝阳码', 401);
          if (Number(body.code) !== 200 || body.success === false) throw new CampusError('学校未返回可用数据，请重试');
          resolve(body.data);
        } catch (error) { reject(error instanceof CampusError ? error : new CampusError('学校返回的数据格式暂不支持')); }
      });
    });
    const deadline = setTimeout(() => req.destroy(new Error('timeout')), 15000);
    req.once('close', () => clearTimeout(deadline));
    req.on('error', () => reject(new CampusError('无法连接学校服务，请检查校园网络后重试')));
  });
}

export function normalizeTransactions(data, page, pageSize, now = Date.now) {
  if (!Array.isArray(data?.records)) throw new CampusError('学校账单格式需要进一步适配');
  const items = data.records.map(record => {
    const amount = fen(record.tranamt);
    if (amount === null || record.typeFrom === null || record.typeFrom === undefined || String(record.typeFrom).trim() === '') throw new CampusError('学校账单金额格式需要进一步适配');
    const title = String(record.resume || '校园卡交易');
    const occurredAt = String(record.jndatetimeStr || '');
    return { id: createHash('sha256').update(JSON.stringify([record.id ?? '', title, occurredAt, amount, record.typeFrom])).digest('hex').slice(0, 20), title,
      amountFen: String(record.typeFrom) === '1' ? Math.abs(amount) : -Math.abs(amount), occurredAt };
  });
  const total = typeof data.total === 'number' && data.total >= 0 ? data.total : null;
  return { state: 'ready', message: null, updatedAt: new Date(now()).toISOString(), items, page, pageSize,
    hasMore: total !== null ? page * pageSize < total : items.length === pageSize };
}

const SERVICE_DEFS = [
  { id: 'wallet', title: '充值', code: 'card-recharge' },
  { id: 'scan', title: '扫一扫', code: 'scan' },
  { id: 'bill', title: '账单', code: 'bill' },
  { id: 'shield', title: '挂失补卡', code: 'card-lost' },
  { id: 'library', title: '图书馆预约', code: 'Library' },
  { id: 'electricity', title: '电费充值', code: 'elec' },
  { id: 'registration', title: '缴费服务', code: 'pay' },
  { id: 'lab', title: '实训室预约', code: 'Laboratory' },
];

export function normalizeServiceCatalog(data) {
  if (!Array.isArray(data)) throw new CampusError('学校服务目录格式需要进一步适配');
  return data.map(app => ({ id: String(app.bh ?? ''), name: String(app.appName ?? ''),
    appCode: String(app.appCode || ''), website: typeof app.website === 'string' ? app.website : '',
    flagIsSelfApp: String(app.flagIsSelfApp), nodeId: app.nodeId == null ? null : String(app.nodeId),
    requiresNode: app.supportSchedule === '1' || Boolean(app.combinedComponentList?.length),
  })).filter(app => app.id && app.name);
}

function empty(state = 'disconnected', message = null) {
  return { state, message, updatedAt: null, student: null, card: null, electricity: null, transactions: null,
    capabilities: { qr: false, transactions: false, electricity: false }, sessionAvailable: false };
}

function fen(value) {
  if (value === null || value === undefined || value === '') return null;
  const amount = Number(value);
  return Number.isSafeInteger(amount) ? amount : null;
}

export function normalizeCard(user, data, config) {
  if (!data || String(data.retcode) !== '0' || !Array.isArray(data.card) || !data.card.length) {
    throw new CampusError('未查询到可用校园卡');
  }
  const card = data.card.find(item => user?.cardAccount != null && String(item.account) === String(user.cardAccount))
    ?? (data.card.length === 1 ? data.card[0] : null);
  if (!card) throw new CampusError('账户有多张卡，需先适配校园卡选择');
  let ecardConfig;
  try { ecardConfig = typeof config?.getEcardConfig === 'string' ? JSON.parse(config.getEcardConfig) : config?.getEcardConfig; }
  catch { throw new CampusError('校园卡金额配置暂不支持'); }
  const type = String(ecardConfig?.type);
  const physical = fen(card.db_balance), pending = fen(card.unsettle_amount), electronic = fen(card.elec_accamt);
  const sum = values => values.every(v => v !== null) && Number.isSafeInteger(values.reduce((a, b) => a + b, 0)) ? values.reduce((a, b) => a + b, 0) : null;
  const balanceFen = type === '0' ? sum([physical, pending, electronic]) : type === '1' ? electronic : type === '2' ? sum([physical, pending]) : null;
  if (balanceFen === null) throw new CampusError('学校金额字段需要进一步适配');
  const sno = String(user?.sno || card.sno || '');
  return {
    student: {
      displayName: String(user?.name || card.name || '校园卡用户'),
      department: String(user?.departmentName || user?.professionName || ''),
      studentNumberMasked: sno.length > 6 ? `${sno.slice(0, 4)}${'*'.repeat(Math.min(sno.length - 6, 8))}${sno.slice(-2)}` : (sno ? '已验证' : ''),
      campusName: '',
    },
    card: { balanceFen, statusText: Number(card.lostflag) === 1 ? '已挂失' : Number(card.freezeflag) === 1 ? '已冻结' : '已连接' },
  };
}

export function createCampusBridge({ read = schoolRead, electricity = loadElectricity, now = Date.now } = {}) {
  let session = null;
  let snapshot = empty();
  let generation = 0;
  let refreshPromise = null;
  let platformConfig = null;
  let catalogue = null;

  const status = () => ({ ...snapshot, sessionAvailable: Boolean(session) });
  const invalidate = () => { generation++; session = null; snapshot = empty(); refreshPromise = null; platformConfig = null; catalogue = null; };

  async function verifySession(activeSession) {
    try { await read('/berserker-base/user', activeSession); }
    catch (error) {
      if (error.status === 401 && activeSession === session) {
        invalidate();
        snapshot = empty('error', '登录已失效，请重新登录朝阳码');
      }
      throw error;
    }
    if (activeSession !== session) throw new CampusError('连接已变更，请重新打开', 409);
  }

  async function moduleRead(operation) {
    if (!session || snapshot.state !== 'connected') throw new CampusError('请先连接校园卡', 401);
    const current = generation, activeSession = session;
    let result;
    try { result = await operation(activeSession); }
    catch (error) {
      // Charge has its own session: confirm whether the main session also expired.
      if (error.status === 401 && current === generation) await verifySession(activeSession);
      throw error;
    }
    if (result?.state === 'error' && result.status === 401 && current === generation) await verifySession(activeSession);
    if (current !== generation) throw new CampusError('连接已变更，请重新打开', 409);
    return result;
  }

  async function serviceList(activeSession) {
    if (!catalogue) {
      const data = await read('/berserker-app/app/getAllApps', activeSession, { platType: platformConfig?.platType || 'h5', userType: 'user' });
      const parsed = normalizeServiceCatalog(data);
      if (activeSession !== session) throw new CampusError('连接已变更，请重新打开', 409);
      catalogue = parsed;
    }
    return SERVICE_DEFS.map(def => {
      const app = catalogue.find(item => item.appCode === def.code);
      const available = def.id !== 'scan' && (def.id === 'bill' || Boolean(app));
      return { id: def.id, title: def.title, appId: app?.id, officialName: app?.name ?? null,
        href: available && def.id !== 'bill' ? `/api/campus/service/${def.id}` : null,
        state: available ? 'ready' : 'unavailable', message: def.id === 'scan' ? '网页版不支持校园扫码，请在微信朝阳码中使用' : available ? null : '学校服务目录暂未提供此入口' };
    });
  }

  async function refresh() {
    if (!session) throw new CampusError('本机尚未接收登录会话', 401);
    if (refreshPromise) return refreshPromise;
    const current = generation, activeSession = session;
    const operation = (async () => {
      try {
        const [user, card, config] = await Promise.all([
          read('/berserker-base/user', activeSession), read('/berserker-app/ykt/tsm/queryCard', activeSession), read('/berserker-app/frontInfo', activeSession),
        ]);
        const normalized = normalizeCard(user, card, config);
        if (current !== generation) throw new CampusError('连接已取消，请重新连接', 409);
        platformConfig = config;
        snapshot = { ...empty('connected'), ...normalized, updatedAt: new Date(now()).toISOString(), sessionAvailable: true,
          capabilities: { qr: true, transactions: true, electricity: true } };
        return status();
      } catch (error) {
        const failure = error instanceof CampusError ? error : new CampusError('校园卡连接失败，请重试');
        if (current === generation) {
          if (failure.status === 401) { session = null; generation++; }
          snapshot = empty('error', failure.message);
        }
        throw failure;
      }
    })();
    refreshPromise = operation;
    try { return await operation; } finally { if (refreshPromise === operation) refreshPromise = null; }
  }

  function send(res, code, data) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    res.end(JSON.stringify(data));
  }
  function redirect(res, location) {
    res.writeHead(303, { Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    res.end();
  }
  function serviceError(res, failure) {
    const expired = failure.status === 401;
    res.writeHead(failure.status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'" });
    res.end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${expired ? '请重新登录' : '服务暂不可用'} · 朝阳</title><style>body{margin:0;background:#f4efe7;color:#34272d;font:18px/1.7 serif;min-height:100vh;display:grid;place-items:center}main{max-width:380px;padding:32px}h1{font-size:28px}p{color:#82757a}a{display:block;padding:12px 20px;margin-top:14px;border-radius:12px;text-align:center;color:#963e4c;text-decoration:none}a.primary{background:#963e4c;color:#fff7ec}</style><main><h1>${expired ? '登录已失效' : '暂时无法打开服务'}</h1><p>${expired ? '请在学校页面重新登录，再返回朝阳。当前网页 Demo 仍需要交接新的登录会话。' : '请返回朝阳，稍后重试。'}</p>${expired ? '<a class="primary" href="/api/campus/login">学校登录</a>' : ''}<a href="/">返回朝阳</a></main></html>`);
  }
  async function sessionBody(req) {
    let body = '';
    for await (const chunk of req) {
      body += chunk.toString('utf8');
      if (Buffer.byteLength(body) > 12_000) throw new CampusError('登录数据格式不正确', 400);
    }
    let value;
    try { value = JSON.parse(body); } catch { throw new CampusError('登录数据格式不正确', 400); }
    const token = typeof value?.token === 'string' ? value.token.replace(/^bearer\s+/i, '') : '';
    if (!token || token.length > 8192 || hasC0(token) || /\s/.test(token) || value?.source !== 'h5') throw new CampusError('登录数据格式不正确', 400);
    return { token, source: 'h5' };
  }

  async function middleware(req, res, next) {
    if (!req.url?.startsWith('/api/campus/')) return next();
    let url;
    try { url = new URL(req.url, LOCAL); }
    catch { send(res, 400, { error: '请求地址不正确' }); return; }
    if (req.headers.host !== '127.0.0.1:5178' || !['127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
      send(res, 403, { error: '仅允许本机访问' }); return;
    }
    if ((req.headers.origin && req.headers.origin !== LOCAL)
      || (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site']))) {
      send(res, 403, { error: '请求来源不匹配' }); return;
    }
    if (req.method === 'POST' && (req.headers['x-cwnu-local'] !== '1' || !req.headers['content-type']?.startsWith('application/json'))) {
      send(res, 403, { error: '请求来源不匹配' }); return;
    }
    try {
      if (req.method === 'GET' && url.pathname === '/api/campus/status') { send(res, 200, status()); return; }
      if (req.method === 'GET' && url.pathname === '/api/campus/login') {
        const login = new URL('/berserker-auth/cas/login/wisedu', SCHOOL);
        login.searchParams.set('targetUrl', `${SCHOOL}/plat/?name=loginTransit`);
        redirect(res, login.href); return;
      }
      // Development-only handoff from the user's authenticated official H5.
      // There is deliberately no token field in the UI and no credential persistence.
      if (req.method === 'POST' && url.pathname === '/api/campus/session') {
        const incoming = await sessionBody(req);
        generation++; refreshPromise = null;
        session = incoming; snapshot = empty(); platformConfig = null; catalogue = null;
        send(res, 200, await refresh()); return;
      }
      if (req.method === 'POST' && ['/api/campus/connect', '/api/campus/refresh'].includes(url.pathname)) { send(res, 200, await refresh()); return; }
      if (req.method === 'POST' && url.pathname === '/api/campus/disconnect') { invalidate(); send(res, 200, status()); return; }
      if (req.method === 'GET' && url.pathname === '/api/campus/transactions') {
        const page = Number(url.searchParams.get('page') || 1), pageSize = Number(url.searchParams.get('pageSize') || 10);
        if (!Number.isInteger(page) || page < 1 || page > 1000 || ![10, 20].includes(pageSize)) throw new CampusError('账单页码不正确', 400);
        const result = await moduleRead(async active => normalizeTransactions(await read('/berserker-search/search/personal/turnover', active, { size: pageSize, current: page }), page, pageSize, now));
        send(res, 200, result); return;
      }
      if (req.method === 'POST' && url.pathname === '/api/campus/code') {
        const result = await moduleRead(active => loadCampusCode(active, { read, config: platformConfig, now }));
        send(res, 200, result); return;
      }
      if (req.method === 'GET' && url.pathname === '/api/campus/electricity') {
        const result = await moduleRead(active => electricity(active, { now }));
        send(res, result.state === 'error' ? result.status || 502 : 200, result); return;
      }
      if (req.method === 'GET' && url.pathname === '/api/campus/services') {
        const items = await moduleRead(serviceList);
        send(res, 200, { state: 'ready', message: null,
          items: items.map(({ id, title, officialName, href, state, message }) => ({ id, title, officialName, href, state, message })) }); return;
      }
      if (req.method === 'GET' && url.pathname.startsWith('/api/campus/service/')) {
        const id = url.pathname.slice('/api/campus/service/'.length);
        if (!SERVICE_DEFS.some(entry => entry.id === id && !['scan', 'bill'].includes(id))) throw new CampusError('学校服务目录暂未提供此入口', 404);
        const list = await moduleRead(async active => { await verifySession(active); return serviceList(active); });
        const item = list.find(entry => entry.id === id);
        if (!item?.appId || item.state !== 'ready') throw new CampusError('学校服务目录暂未提供此入口', 404);
        const app = catalogue.find(entry => entry.id === item.appId);
        const target = app.flagIsSelfApp === '0' ? new URL(app.website, SCHOOL) : new URL('/berserker-base/redirect', SCHOOL);
        // These selected built-in services are hosted on the campus platform.
        // External apps receive the platform's own SSO redirect, never a direct credential-bearing link.
        if (target.origin !== SCHOOL || target.username || target.password || !app.website) throw new CampusError('服务地址发生变化，需要核对后再打开');
        if (app.flagIsSelfApp !== '0') target.searchParams.set('type', 'app');
        target.searchParams.set('appId', item.appId);
        if (app.requiresNode && app.nodeId) target.searchParams.set('nodeId', app.nodeId);
        target.searchParams.set('loginFrom', session.source);
        target.searchParams.set('synjones-auth', session.token); target.searchParams.set('synAccessSource', session.source);
        redirect(res, target.href); return;
      }
      send(res, 404, { error: '该功能尚未接入' });
    } catch (error) {
      const failure = error instanceof CampusError ? error : new CampusError(error instanceof CampusQrError ? error.message : '校园卡连接失败，请重试');
      if (req.method === 'POST' && url.pathname === '/api/campus/code') { send(res, failure.status, { state: 'error', message: failure.message }); return; }
      if (req.method === 'GET' && url.pathname.startsWith('/api/campus/service/')) { serviceError(res, failure); return; }
      if (req.method === 'GET' && url.pathname !== '/api/campus/status') { send(res, failure.status, { state: 'error', message: failure.message }); return; }
      send(res, failure.status, { ...status(), state: 'error', message: failure.message });
    }
  }
  return { middleware, status, refresh, dispose: invalidate };
}

export default function campusBridgePlugin() {
  return { name: 'cwnu-local-campus-bridge', apply: 'serve', configureServer(server) {
    const bridge = createCampusBridge();
    server.middlewares.use(bridge.middleware);
    server.httpServer?.once('close', bridge.dispose);
  } };
}
