import { parseLifeCode } from '../shared/lifeDevices.mjs';

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const UPSTREAM_TIMEOUT_MS = 8_000;
const MAX_BODY_BYTES = 64 * 1024;

export class LifeError extends Error {
  constructor(message, status = 400, reason = 'invalid-code') {
    super(message);
    this.name = 'LifeError';
    this.status = status;
    this.reason = reason;
  }
}

function haileDevice(raw) {
  let device;
  try { device = parseLifeCode(raw); }
  catch (error) { throw new LifeError(error.message); }
  if (device.provider !== 'haile') throw new LifeError('请扫描海乐生活洗衣设备上的二维码');
  return device;
}

/** Only the observed public landing route is accepted; no arbitrary redirect fetches. */
export function haileLanding(location, deviceId) {
  if (typeof location !== 'string' || location.length > 2048 || /[\s\\]/.test(location)) {
    throw new LifeError('官方设备入口返回了暂不支持的跳转', 502, 'unsupported-redirect');
  }
  let url;
  try { url = new URL(location); }
  catch { throw new LifeError('官方设备入口返回了暂不支持的跳转', 502, 'unsupported-redirect'); }
  if (url.protocol !== 'https:' || url.hostname !== 'api.sharewash.cn' || url.username || url.password || url.port ||
      url.pathname !== '/mrhi/app.html' || url.hash ||
      [...url.searchParams.keys()].some(key => !['imei', 'deviceId'].includes(key)) ||
      url.searchParams.getAll('deviceId').length !== 1 || url.searchParams.getAll('imei').length !== 1 ||
      !/^\d{15}$/.test(url.searchParams.get('imei'))) {
    throw new LifeError('官方设备入口返回了暂不支持的跳转', 502, 'unsupported-redirect');
  }
  if (url.searchParams.get('deviceId') !== deviceId) {
    throw new LifeError('官方跳转的设备编号与扫码结果不一致，请重新扫码', 502, 'identity-mismatch');
  }
  // Rebuild the URL from the two validated values instead of forwarding remote text.
  const safe = new URL('https://api.sharewash.cn/mrhi/app.html');
  safe.search = new URLSearchParams({ imei: url.searchParams.get('imei'), deviceId });
  return safe;
}

async function discard(response) {
  try { await response.body?.cancel(); } catch { /* No response body is retained. */ }
}

async function boundedHtml(response) {
  if (!/^text\/html\b/i.test(response.headers.get('content-type') || '')) {
    await discard(response);
    throw new LifeError('官方设备页面返回了暂不支持的数据', 502, 'invalid-response');
  }
  if (Number(response.headers.get('content-length')) > MAX_BODY_BYTES) {
    await discard(response);
    throw new LifeError('官方设备页面返回的数据过大', 502, 'invalid-response');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new LifeError('官方设备页面为空', 502, 'invalid-response');
  let length = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new LifeError('官方设备页面返回的数据过大', 502, 'invalid-response');
      }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  const html = Buffer.concat(chunks).toString('utf8');
  if (!/<(?:html|!doctype\s+html)\b/i.test(html)) {
    throw new LifeError('官方设备页面内容暂不支持识别', 502, 'invalid-response');
  }
}

/** Public QR routing metadata only. This never authenticates or operates a machine. */
export async function readHaileDevice(raw, { fetchImpl = fetch } = {}) {
  const device = haileDevice(raw);
  const request = url => fetchImpl(url, {
    method: 'GET', redirect: 'manual', credentials: 'omit',
    // This legacy QR router returns HTTP 500 when Accept is restricted to text/html.
    headers: { Accept: '*/*', 'User-Agent': 'CWNU-Life-ReadOnly/0.1' },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  const first = await request(device.officialUrl);
  if (!REDIRECTS.has(first.status)) {
    await discard(first);
    throw new LifeError('官方设备入口暂未返回可识别的设备跳转', 502, 'upstream-status');
  }
  const location = first.headers.get('location');
  await discard(first);
  const landing = haileLanding(location, device.id);
  const second = await request(landing.href);
  if (second.status !== 200) {
    await discard(second);
    throw new LifeError('官方设备页面暂时无法读取，请稍后重试', 502, 'upstream-status');
  }
  await boundedHtml(second);
  return {
    id: device.id, label: device.label, officialUrl: device.officialUrl,
    platform: 'sharewash', imei: landing.searchParams.get('imei'), landingUrl: landing.href,
  };
}

export function createLifeService({ fetchImpl = fetch, now = Date.now, cacheMs = 300_000, failureCacheMs = 15_000 } = {}) {
  const cache = new Map();
  const pending = new Map();
  async function resolveHaile(raw) {
    const parsed = haileDevice(raw);
    const cached = cache.get(parsed.key);
    if (cached && cached.expires > now()) return structuredClone(cached.result);
    if (pending.has(parsed.key)) return structuredClone(await pending.get(parsed.key));
    if (pending.size >= 8) throw new LifeError('设备识别请求较多，请稍后重试', 503, 'busy');
    const operation = (async () => {
      let result;
      try {
        const device = await readHaileDevice(parsed.raw, { fetchImpl });
        const checkedAt = new Date(now()).toISOString();
        result = {
          provider: 'haile', state: 'resolved', device, checkedAt,
          evidence: { kind: 'public-device-redirect', source: parsed.officialUrl, target: device.landingUrl, verifiedAt: checkedAt },
          account: { state: 'not-connected' }, liveState: 'unknown',
          message: '已核对官方入口和设备编号；海乐账号尚未连接，设备实时状态尚未读取。',
        };
      } catch (error) {
        result = {
          provider: 'haile', state: 'unavailable',
          device: { id: parsed.id, label: parsed.label, officialUrl: parsed.officialUrl },
          checkedAt: new Date(now()).toISOString(),
          evidence: { kind: 'qr-only', source: parsed.officialUrl },
          account: { state: 'not-connected' }, liveState: 'unknown',
          reason: error instanceof LifeError ? error.reason : ['TimeoutError', 'AbortError'].includes(error.name) ? 'timeout' : 'network',
          message: error instanceof LifeError ? error.message : '暂时无法核对海乐官方入口，请检查网络后重试。',
        };
      }
      cache.delete(parsed.key);
      cache.set(parsed.key, { result, expires: now() + (result.state === 'resolved' ? cacheMs : failureCacheMs) });
      if (cache.size > 64) cache.delete(cache.keys().next().value);
      return result;
    })();
    pending.set(parsed.key, operation);
    try { return structuredClone(await operation); }
    finally { pending.delete(parsed.key); }
  }
  return { resolveHaile };
}
