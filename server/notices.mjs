import http from 'node:http';
import https from 'node:https';
import { createHash } from 'node:crypto';
import { load } from 'cheerio';

const MAX_BYTES = 2 * 1024 * 1024;
const clean = value => String(value || '').replace(/\s+/g, ' ').trim();

export function schoolUrl(value, base) {
  try {
    const url = new URL(value, base);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port ||
      !(url.hostname === 'cwnu.edu.cn' || url.hostname.endsWith('.cwnu.edu.cn'))) return null;
    url.hash = '';
    return url;
  } catch { return null; }
}

// Uses Node's direct transport; school sites reject some overseas proxy routes.
// Only the fixed source catalogue calls this function. No arbitrary URL API is exposed.
export function readPublicPage(address, redirects = 0) {
  const url = schoolUrl(address);
  if (!url) return Promise.reject(new Error('公告来源地址不受支持'));
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http;
    const request = transport.get(url, { agent: false, headers: {
      'User-Agent': 'CWNU-Campus-Notice-Reader/0.1', Accept: 'text/html', 'Accept-Encoding': 'identity',
    } }, response => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        response.resume();
        const target = schoolUrl(response.headers.location, url);
        if (!target || target.hostname !== url.hostname || redirects >= 3) {
          reject(new Error('公告栏目跳转地址发生变化')); return;
        }
        resolve(readPublicPage(target.href, redirects + 1)); return;
      }
      if (response.statusCode !== 200) { response.resume(); reject(new Error('学校网站暂时无法访问')); return; }
      const chunks = []; let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > MAX_BYTES) { response.destroy(); reject(new Error('公告列表超过读取大小限制')); return; }
        chunks.push(chunk);
      });
      response.once('error', () => reject(new Error('学校连接中断，请稍后刷新')));
      response.once('end', () => {
        const bytes = Buffer.concat(chunks);
        const charset = /charset\s*=\s*["']?([\w-]+)/i.exec(response.headers['content-type'] || '')?.[1]
          || /charset\s*=\s*["']?([\w-]+)/i.exec(bytes.subarray(0, 4096).toString('ascii'))?.[1] || 'utf-8';
        try { resolve({ html: new TextDecoder(charset).decode(bytes), url: url.href }); }
        catch { reject(new Error('学校网页编码暂不支持')); }
      });
    });
    const timeout = setTimeout(() => request.destroy(new Error('学校网站连接超时')), 12000);
    request.once('close', () => clearTimeout(timeout));
    request.once('error', () => reject(new Error('学校网站连接失败，请稍后刷新')));
  });
}

export function noticeDate(text) {
  const match = clean(text).match(/\b(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})(?:日|\b)/);
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(+y, +m - 1, +d));
  if (date.getUTCFullYear() !== +y || date.getUTCMonth() !== +m - 1 || date.getUTCDate() !== +d) return null;
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

export function parseNotices(html, source, address = source.url) {
  const $ = load(html);
  const items = new Map();
  const rows = $(source.selector || 'li[id^="line_"]');
  let candidates = 0, invalid = 0;
  rows.each((_, row) => {
    const block = $(row);
    const anchors = block.find('a[href]').filter((_, a) => /\/info\/\d+\/\d+\.htm(?:$|[?#])/i.test(schoolUrl($(a).attr('href'), address)?.href || ''));
    if (!anchors.length) return;
    // Some cards link the title and the thumbnail to the same article.
    const anchor = anchors.filter('[title]').first().length ? anchors.filter('[title]').first() : anchors.first();
    const url = schoolUrl(anchor.attr('href'), address);
    candidates++;
    if (!url || url.hostname !== new URL(source.url).hostname) { invalid++; return; }
    let date = null;
    const dateNodes = source.dateSelector ? block.find(source.dateSelector) : block.find('time, .date, .time, .time-fr, [class*="date"], [class*="Date"], span');
    if (source.dateFormat !== 'none') dateNodes.each((_, node) => {
      if (date) return;
      const value = clean($(node).text());
      if (source.dateFormat === 'month-day-year') {
        const parts = value.match(/^(\d{1,2})-(\d{1,2})\s*(20\d{2})$/);
        if (parts) date = noticeDate(`${parts[3]}-${parts[1]}-${parts[2]}`);
      } else date = noticeDate(value);
    });
    if (!date && source.dateFormat !== 'none') { const copy = block.clone(); copy.find('a,script,style').remove(); date = noticeDate(copy.text()); }
    const titleNode = source.titleSelector ? block.find(source.titleSelector).first() : anchor;
    const textCopy = titleNode.clone(); textCopy.find('script,style,span.date,span.time,span.time-fr').remove();
    textCopy.find('span').each((_, node) => { if (noticeDate($(node).text())) $(node).remove(); });
    const attributeTitle = clean(anchor.attr('title'));
    const title = clean(attributeTitle && !/^(?:v\.|\$|\{|<%)/i.test(attributeTitle) ? attributeTitle : textCopy.text());
    if ((!date && source.dateFormat !== 'none') || title.length < 2 || title.length > 500) { invalid++; return; }
    items.set(url.href, { id: `notice-${createHash('sha256').update(url.href).digest('hex').slice(0, 20)}`,
      title, url: url.href, date, sourceId: source.id, source: source.name, kind: source.kind });
  });
  if (!candidates || invalid || !items.size) throw new Error('公告栏目格式发生变化，稍后重试或查看原文');
  let next = null;
  $('a[href]').each((_, node) => {
    if (next || !/^(?:下一页|下页|下一頁|next)$/i.test(clean($(node).text()))) return;
    const target = schoolUrl($(node).attr('href'), address);
    if (target && target.hostname === new URL(source.url).hostname && target.pathname.endsWith('.htm') && !/\/info\//.test(target.pathname) && target.href !== address) next = target.href;
  });
  return { items: [...items.values()], next };
}

export function createNoticeService({ sources, read = readPublicPage, now = Date.now } = {}) {
  const cache = new Map();
  const inflight = new Map();
  const ttl = 10 * 60 * 1000;
  const retryDelay = 30 * 1000;
  const catalogue = sources.map(source => ({ ...source, available: Boolean(schoolUrl(source.url)) }));
  const academic = catalogue.find(source => source.kind === 'academic');
  if (!academic?.available) throw new Error('Missing academic notice source');

  async function readFeed(source, address, force) {
    const key = address;
    const previous = cache.get(key);
    const age = previous ? now() - previous.attemptedAt : Infinity;
    if (previous && age < (force || previous.error ? retryDelay : ttl)) return previous;
    if (inflight.has(key)) return inflight.get(key);
    const operation = (async () => {
      try {
        let url = address;
        const items = new Map();
        // Read two recent pages; the original column remains available for the archive.
        for (let page = 0; url && page < 2; page++) {
          const result = await read(url);
          const parsed = parseNotices(result.html, source, result.url || url);
          parsed.items.forEach(item => items.set(item.id, item));
          url = parsed.next;
        }
        const entry = { items: [...items.values()], updatedAt: new Date(now()).toISOString(), attemptedAt: now(), error: null };
        cache.set(key, entry); return entry;
      } catch (error) {
        const entry = { items: previous?.items || [], updatedAt: previous?.updatedAt || null, attemptedAt: now(), error: error.message };
        cache.set(key, entry); return entry;
      }
    })();
    inflight.set(key, operation);
    try { return await operation; } finally { inflight.delete(key); }
  }

  async function sourceFeed(source, force) {
    const urls = source.kind === 'academic' ? [source.url, 'https://jwc.cwnu.edu.cn/index/gsgg.htm'] : [source.url];
    const results = await Promise.all(urls.map(url => readFeed(source, url, force)));
    const entries = new Map(results.flatMap(result => result.items).map(item => [item.id, item]));
    const failed = results.some(result => result.error);
    const dates = results.map(result => result.updatedAt).filter(Boolean).sort();
    return { items: [...entries.values()], status: { id: source.id, name: source.name, url: source.url,
      state: failed ? entries.size ? 'stale' : 'error' : 'ready', updatedAt: dates[0] || null,
      message: failed ? results.find(result => result.error).error : null } };
  }

  return {
    sources: () => catalogue.map(({ id, name, kind, url, homepage, available }) => ({ id, name, kind, url, homepage, available })),
    async list(collegeId = '', force = false) {
      const selected = [academic];
      if (collegeId) {
        const college = catalogue.find(source => source.id === collegeId && source.kind === 'college' && source.available);
        if (!college) throw Object.assign(new Error('请选择已支持的学院'), { status: 400 });
        selected.push(college);
      }
      const results = await Promise.all(selected.map(source => sourceFeed(source, force)));
      const items = [...new Map(results.flatMap(result => result.items).map(item => [item.id, item])).values()]
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      const statuses = results.map(result => result.status);
      const dates = statuses.map(status => status.updatedAt).filter(Boolean).sort();
      return { items, sources: statuses, updatedAt: dates[0] || null };
    },
  };
}
