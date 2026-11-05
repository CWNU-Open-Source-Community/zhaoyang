import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createNoticeService } from './notices.mjs';

export async function startNoticesServer({ port = 5180, sources, service } = {}) {
  const reader = service || createNoticeService({ sources: sources || JSON.parse(await readFile(new URL('./notice-sources.json', import.meta.url), 'utf8')) });
  const origins = new Set(['http://127.0.0.1:5178', 'http://localhost:5178']);
  const server = http.createServer(async (req, res) => {
    const send = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' });
      res.end(JSON.stringify(data));
    };
    const expectedHost = `127.0.0.1:${server.address().port}`;
    if (req.headers.host !== expectedHost || req.headers.origin && !origins.has(req.headers.origin)) { send(403, { error: '请求来源不匹配' }); return; }
    if (req.headers.origin) res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    if (req.method !== 'GET') { send(405, { error: '只支持读取公告' }); return; }
    try {
      const url = new URL(req.url, `http://${expectedHost}`);
      if (url.pathname === '/api/notices/sources') { send(200, { sources: reader.sources() }); return; }
      if (url.pathname !== '/api/notices') { send(404, { error: '未找到公告接口' }); return; }
      if ([...url.searchParams.keys()].some(key => !['college', 'refresh'].includes(key)) || url.searchParams.getAll('college').length > 1) { send(400, { error: '公告查询参数不正确' }); return; }
      send(200, await reader.list(url.searchParams.get('college') || '', url.searchParams.get('refresh') === '1'));
    } catch (error) { send(error.status || 500, { error: error.status === 400 ? error.message : '公告读取失败，请稍后重试' }); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startNoticesServer().then(() => console.log('校园公告服务：http://127.0.0.1:5180/api/notices'))
    .catch(() => { console.error('公告服务启动失败，请检查 5180 端口是否被占用。'); process.exitCode = 1; });
}
