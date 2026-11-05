import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { createLifeService, LifeError } from './life-haile.mjs';
import { createHaileAccountService, LIFE_COOKIE } from './life-haile-account.mjs';

const CHALLENGE_COOKIE = 'cwnu_haile_challenge';
const POST_ROUTES = new Set(['/api/life/haile/auth/code', '/api/life/haile/auth/login', '/api/life/haile/auth/logout']);

function cookieValue(header, name) {
  const value = String(header || '').split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1);
  return /^[a-f0-9]{64}$/.test(value || '') ? value : undefined;
}

function cookie(name, value, maxAge) {
  return `${name}=${value || ''}; Path=/api/life; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
}

async function jsonBody(req, keys) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] || '')) throw new LifeError('请使用JSON提交登录信息', 415);
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 1024) throw new LifeError('登录信息过长', 413);
    chunks.push(chunk);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new LifeError('登录信息格式不正确'); }
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key)) || keys.some(key => !Object.hasOwn(value, key))) {
    throw new LifeError('登录信息参数不正确');
  }
  return value;
}

export async function startLifeServer({ port = 5181, service, accountService } = {}) {
  const reader = service || createLifeService();
  const accounts = accountService || createHaileAccountService();
  const origins = new Set(['http://127.0.0.1:5178', 'http://localhost:5178']);
  const server = http.createServer(async (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff', Vary: 'Origin',
      });
      res.end(JSON.stringify(data));
    };
    const expectedHost = `127.0.0.1:${server.address().port}`;
    if (req.headers.host !== expectedHost || req.headers.origin && !origins.has(req.headers.origin)) {
      send(403, { error: '请求来源不匹配' }); return;
    }
    if (req.headers.origin) {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    try {
      if (!req.url || req.url.length > 8192 || !req.url.startsWith('/')) throw new LifeError('设备查询参数不正确');
      const url = new URL(req.url, `http://${expectedHost}`);
      if (url.origin !== `http://${expectedHost}`) throw new LifeError('设备查询地址不正确');
      const sessionId = cookieValue(req.headers.cookie, LIFE_COOKIE);
      const challengeId = cookieValue(req.headers.cookie, CHALLENGE_COOKIE);
      if (req.method === 'OPTIONS' && POST_ROUTES.has(url.pathname) && origins.has(req.headers.origin) &&
          req.headers['access-control-request-method'] === 'POST' &&
          String(req.headers['access-control-request-headers'] || '').toLowerCase().split(',').every(value => !value.trim() || value.trim() === 'content-type')) {
        res.setHeader('Access-Control-Allow-Methods', 'POST');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        send(204, null); return;
      }
      if (req.method === 'POST' && POST_ROUTES.has(url.pathname)) {
        if (!origins.has(req.headers.origin)) { send(403, { error: '登录操作必须由本机应用发起' }); return; }
        if (url.search) throw new LifeError('登录接口不接受查询参数');
        if (url.pathname.endsWith('/code')) {
          const body = await jsonBody(req, ['phone']);
          const sent = await accounts.sendCode(body.phone);
          res.setHeader('Set-Cookie', cookie(CHALLENGE_COOKIE, sent.challengeId, 600));
          send(200, sent.result); return;
        }
        if (url.pathname.endsWith('/login')) {
          const body = await jsonBody(req, ['phone', 'code']);
          const login = await accounts.login({ ...body, challengeId, sessionId });
          res.setHeader('Set-Cookie', [cookie(LIFE_COOKIE, login.sessionId, login.maxAge), cookie(CHALLENGE_COOKIE, '', 0)]);
          send(200, login.result); return;
        }
        await jsonBody(req, []);
        const result = accounts.logout(sessionId, challengeId);
        res.setHeader('Set-Cookie', [cookie(LIFE_COOKIE, '', 0), cookie(CHALLENGE_COOKIE, '', 0)]);
        send(200, result); return;
      }
      if (req.method !== 'GET') { res.setHeader('Allow', 'GET, POST'); send(405, { error: '该接口不支持此请求方法' }); return; }
      if (POST_ROUTES.has(url.pathname)) { send(405, { error: '登录操作需要主动提交' }); return; }
      if (url.pathname === '/api/life/haile/session') {
        if (url.search) throw new LifeError('会话接口不接受查询参数');
        send(200, accounts.session(sessionId)); return;
      }
      if (url.pathname !== '/api/life/haile/resolve') { send(404, { error: '未找到设备接口' }); return; }
      if ([...url.searchParams.keys()].some(key => key !== 'code') || url.searchParams.getAll('code').length !== 1) {
        throw new LifeError('请提交一个设备二维码');
      }
      if (accounts.session(sessionId).account.state === 'connected') {
        send(200, await accounts.resolveDevice(url.searchParams.get('code'), sessionId)); return;
      }
      send(200, await reader.resolveHaile(url.searchParams.get('code')));
    } catch (error) {
      if (error.status === 401) res.setHeader('Set-Cookie', cookie(LIFE_COOKIE, '', 0));
      if (error.retryAfter) res.setHeader('Retry-After', String(error.retryAfter));
      send(error instanceof LifeError ? error.status : 500, {
        error: error instanceof LifeError ? error.message : '设备信息读取失败，请稍后重试',
        ...(error instanceof LifeError && error.retryAfter ? { retryAfter: error.retryAfter } : {}),
      });
    }
  });
  server.requestTimeout = 20_000;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startLifeServer().then(() => console.log('生活设备只读服务：http://127.0.0.1:5181/api/life/haile/resolve'))
    .catch(() => { console.error('生活设备服务启动失败，请检查 5181 端口是否被占用。'); process.exitCode = 1; });
}
