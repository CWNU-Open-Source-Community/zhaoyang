import { createXiaodingService, XiaodingError } from './xiaoding-service.mjs';

const COOKIE = 'cwnu_xiaoding_session';
const PREFIX = '/api/xiaoding';
const sessionCookie = (id, maxAge = 8 * 60 * 60) => `${COOKIE}=${id || ''}; Path=${PREFIX}; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
const readCookie = header => String(header || '').split(';').map(value => value.trim()).find(value => value.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);

async function bodyJson(req, fields) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] || '')) throw new XiaodingError('请使用JSON提交校钉信息', 415);
  let length = 0; const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 2048) throw new XiaodingError('校钉请求信息过长', 413);
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new XiaodingError('校钉请求信息格式不正确'); }
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !fields.includes(key))) throw new XiaodingError('校钉请求参数不正确');
  return body;
}

export function createXiaodingHandler({ service = createXiaodingService(), port = 5178 } = {}) {
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const origins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
  return async (req, res, next) => {
    if (req.url !== PREFIX && !req.url?.startsWith(PREFIX + '/')) { next?.(); return; }
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' });
      res.end(JSON.stringify(data));
    };
    if (!hosts.has(req.headers.host) || req.headers.origin && !origins.has(req.headers.origin)) { send(403, { error: '校钉请求来源不匹配' }); return; }
    let id = readCookie(req.headers.cookie);
    if (!/^[a-f0-9]{64}$/.test(id || '')) id = undefined;
    try {
      if (req.url.length > 4096) throw new XiaodingError('校钉请求地址过长');
      const url = new URL(req.url, `http://${req.headers.host}`);
      if (url.host !== req.headers.host || url.hash) throw new XiaodingError('校钉请求地址不正确');
      const route = url.pathname.slice(PREFIX.length);
      if (req.method === 'GET') {
        if (route === '/bills') {
          if ([...url.searchParams.keys()].some(key => key !== 'page') || url.searchParams.getAll('page').length > 1 || url.searchParams.has('page') && !/^[1-9]\d{0,2}$/.test(url.searchParams.get('page'))) throw new XiaodingError('校钉账单查询参数不正确');
          send(200, await service.bills(id, Number(url.searchParams.get('page') || 1))); return;
        }
        if (url.search) throw new XiaodingError('该校钉接口不接受查询参数');
        if (route === '/session') { send(200, service.session(id)); return; }
        if (route === '/wallet') { send(200, await service.wallet(id)); return; }
        if (route === '/water/state') { send(200, await service.waterState(id)); return; }
        if (route.startsWith('/auth/')) { send(405, { error: '登录操作需要主动提交' }); return; }
        send(404, { error: '未找到校钉接口' }); return;
      }
      if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); send(405, { error: '校钉接口不支持此请求方法' }); return; }
      if (!origins.has(req.headers.origin)) { send(403, { error: '校钉登录操作必须由本机应用发起' }); return; }
      if (url.search) throw new XiaodingError('校钉登录接口不接受查询参数');
      if (route === '/auth/code') {
        const body = await bodyJson(req, ['phone']);
        const sent = await service.sendCode(id, body.phone);
        res.setHeader('Set-Cookie', sessionCookie(sent.id)); send(200, sent.result); return;
      }
      if (route === '/auth/captcha') {
        await bodyJson(req, []);
        const challenge = await service.captcha(id);
        res.setHeader('Set-Cookie', sessionCookie(challenge.id)); send(200, challenge.result); return;
      }
      if (route === '/auth/captcha/check') {
        const body = await bodyJson(req, ['challengeId', 'x']);
        send(200, await service.checkCaptcha(id, body.challengeId, body.x)); return;
      }
      if (route === '/auth/login') {
        const body = await bodyJson(req, ['phone', 'mode', 'password', 'code', 'challengeId']);
        if (body.mode === 'password' && Object.hasOwn(body, 'code') || body.mode === 'sms' && Object.hasOwn(body, 'password')) throw new XiaodingError('校钉登录参数不正确');
        const login = await service.login(id, body);
        res.setHeader('Set-Cookie', sessionCookie(login.id, login.maxAge)); send(200, login.result); return;
      }
      if (route === '/auth/logout') {
        await bodyJson(req, []);
        const result = service.logout(id);
        res.setHeader('Set-Cookie', sessionCookie('', 0)); send(200, result); return;
      }
      send(404, { error: '未找到校钉接口' });
    } catch (error) {
      if (error instanceof XiaodingError && error.status === 401) res.setHeader('Set-Cookie', sessionCookie('', 0));
      if (error instanceof XiaodingError && error.retryAfter) res.setHeader('Retry-After', String(error.retryAfter));
      send(error instanceof XiaodingError ? error.status : 500, { error: error instanceof XiaodingError ? error.message : '校钉服务处理失败，请稍后重试', ...(error instanceof XiaodingError && error.retryAfter ? { retryAfter: error.retryAfter } : {}) });
    }
  };
}

export default function xiaodingBridge() {
  // Vite reloads its config when this bridge changes; retain only in-memory sessions and SMS cooldowns.
  const key = Symbol.for('cwnu.xiaoding.dev-contexts');
  const state = globalThis[key] ??= { contexts: new Map(), cooldowns: new Map() };
  const handler = createXiaodingHandler({ service: createXiaodingService(state) });
  return { name: 'xiaoding-account-bridge', configureServer(server) { server.middlewares.use(handler); }, configurePreviewServer(server) { server.middlewares.use(handler); } };
}
