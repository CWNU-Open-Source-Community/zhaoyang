import https from 'node:https';
import { hasC0 } from '../shared/control-characters.mjs';
import { LocalConfigurationError, requiredLocalSetting } from './local-config.mjs';

const SCHOOL = 'https://mobile.cwnu.edu.cn';
const FEEITEM_ID = 181;
const ROOM_KEYS = ['campus', 'building', 'room'];
const READS = new Map([
  ['/charge/user/caslogin_userxx', 'GET'],
  ['/charge/feeitem/singleFeeitem', 'GET'],
  ['/charge/feeitem/getThirdData', 'POST'],
]);

export class ElectricityError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = 'ElectricityError';
    this.status = status;
  }
}

/** Fixed-origin transport. Returns the charge service's original JSON envelope. */
export function chargeRequest({ path, method = 'GET', query, form, session, clientAuth }) {
  if (READS.get(path) !== method) throw new ElectricityError('该电费接口尚未接入', 400);
  const token = typeof session?.token === 'string' ? session.token.replace(/^bearer\s+/i, '') : '';
  if (!token || hasC0(token) || /\s/.test(token)) throw new ElectricityError('请先登录朝阳码', 401);
  let authorization;
  try {
    authorization = requiredLocalSetting('ELECTRICITY_CLIENT_AUTH', clientAuth === undefined ? process.env : { ELECTRICITY_CLIENT_AUTH: clientAuth });
    if (!/^Basic [A-Za-z0-9+/]+={0,2}$/.test(authorization)) throw new LocalConfigurationError('ELECTRICITY_CLIENT_AUTH', '必须为完整的Basic认证头');
  } catch (error) {
    if (!(error instanceof LocalConfigurationError)) throw error;
    throw new ElectricityError(error.message, 503);
  }
  const url = new URL(path, SCHOOL);
  for (const [key, value] of Object.entries(query || {})) url.searchParams.set(key, String(value));
  const body = form ? new URLSearchParams(form).toString() : null;
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method,
      headers: {
        Authorization: authorization,
        'synjones-auth': `bearer ${token}`,
        Accept: 'application/json',
        'Accept-Language': 'zh-CN',
        'User-Agent': 'CWNU-Local-Integration/0.1',
        ...(body === null ? {} : {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body),
        }),
      },
    }, res => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new ElectricityError(
          [401, 403].includes(res.statusCode) ? '登录已失效，请重新登录朝阳码' : '电费服务暂时不可用，请稍后重试',
          [401, 403].includes(res.statusCode) ? 401 : 502,
        ));
        return;
      }
      const chunks = [];
      let length = 0;
      res.on('data', chunk => {
        length += chunk.length;
        if (length > 2 * 1024 * 1024) {
          res.destroy();
          reject(new ElectricityError('电费服务返回的数据过大'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('error', () => reject(new ElectricityError('电费服务连接中断，请重试')));
      res.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch { reject(new ElectricityError('电费服务返回的数据格式暂不支持')); }
      });
    });
    req.setTimeout(15000, () => req.destroy(new Error('timeout')));
    req.on('error', () => reject(new ElectricityError('无法连接电费服务，请检查校园网络后重试')));
    if (body !== null) req.write(body);
    req.end();
  });
}

function accepted(value) {
  if ([401, 403].includes(Number(value?.code))) throw new ElectricityError('登录已失效，请重新登录朝阳码', 401);
  if (Number(value?.code) !== 200 || value?.success === false) throw new ElectricityError('电费服务未返回可用数据，请重试');
  return value;
}

function roomSelection(value, complete = true) {
  const selection = {};
  let missing = false;
  for (const key of ROOM_KEYS) {
    const item = value?.[key];
    if (item === undefined || item === null || item === '') { missing = true; continue; }
    if (missing || !['string', 'number'].includes(typeof item) || String(item).length > 200 || hasC0(String(item))) {
      throw new ElectricityError('请选择有效的校区、楼栋和房间', 400);
    }
    selection[key] = String(item);
  }
  if (complete && ROOM_KEYS.some(key => !selection[key])) throw new ElectricityError('请先选择完整的寝室信息', 400);
  return selection;
}

/** Parse current account binding, as the official charge-app does. */
export function parseElectricitySceneInfo(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const selection = {}, names = {};
  const text = value.includes('#') && !value.includes('#$#') ? value.replaceAll('#', '#$#') : value;
  for (const entry of text.split(';').filter(Boolean)) {
    const colon = entry.indexOf(':');
    const key = entry.slice(0, colon);
    if (colon < 1 || !ROOM_KEYS.includes(key) || selection[key] !== undefined) throw new ElectricityError('已绑定寝室的信息格式暂不支持');
    const [id, name] = entry.slice(colon + 1).split('#$#');
    selection[key] = id;
    names[key] = name || id;
  }
  return { selection: roomSelection(selection), roomLabel: ROOM_KEYS.map(key => names[key]).join(' ') };
}

function yuanToFen(value) {
  const text = String(value ?? '').trim();
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const negative = text.startsWith('-');
  const [whole, fraction = ''] = text.replace(/^-/, '').split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(amount) ? (negative ? -amount : amount) : null;
}

async function thirdData(session, request, fields) {
  const result = accepted(await request({
    path: '/charge/feeitem/getThirdData', method: 'POST', session,
    form: { ...fields, feeitemid: String(FEEITEM_ID) },
  }));
  if (!result.map || typeof result.map !== 'object' || Array.isArray(result.map)) throw new ElectricityError('电费服务返回的数据格式暂不支持');
  return result.map;
}

/** Fetch the next room-tree level; choosing a room here never binds it. */
export async function loadElectricityOptions(session, { request = chargeRequest, selection = {} } = {}) {
  const selected = roomSelection(selection, false);
  const level = Object.keys(selected).length;
  if (level >= ROOM_KEYS.length) throw new ElectricityError('寝室已选完整，请查询电费', 400);
  const map = await thirdData(session, request, { ...selected, type: 'select', level: String(level) });
  const levels = Array.isArray(map.total) ? map.total.map(item => ({
    code: String(item.code || ''), name: String(item.name || ''), level: Number(item.level),
  })).sort((a, b) => a.level - b.level) : [];
  const options = Array.isArray(map.data) ? map.data.map(item => ({
    value: String(item.value ?? ''), name: String(item.name ?? item.value ?? ''),
  })).filter(item => item.value) : [];
  return { level: level + 1, code: ROOM_KEYS[level], levels, options, message: typeof map.tipinfo === 'string' ? map.tipinfo : null };
}

/**
 * request({ path, method, query?, form?, session }) must return raw JSON.
 * session is the current in-memory main-platform session; no charge login is needed.
 * roomHint, when used, must hold that same session object and a complete selection.
 */
async function readElectricity(session, {
  request = chargeRequest, selection = null, roomHint = null, now = Date.now,
} = {}) {
  accepted(await request({ path: '/charge/user/caslogin_userxx', method: 'GET', session }));
  const detail = accepted(await request({
    path: '/charge/feeitem/singleFeeitem', method: 'GET', session, query: { feeitemid: String(FEEITEM_ID) },
  }));
  const item = detail.feeitem;
  if (!item || Number(item.feeitemid) !== FEEITEM_ID || ![item.impl_interface, item.feeitemImplBean?.code].includes('iECSceneServiceImpl')) {
    throw new ElectricityError('学校电费项目配置已变化，需要更新接入');
  }
  let room = selection ? { selection: roomSelection(selection), roomLabel: '' } : parseElectricitySceneInfo(detail.sceneinfo);
  let roomSource = selection ? 'selected' : 'bound';
  if (!room && roomHint) {
    if (roomHint.session !== session) throw new ElectricityError('寝室选择已失效，请重新选择', 409);
    room = { selection: roomSelection(roomHint.selection), roomLabel: '' };
    roomSource = 'session_hint';
  }
  const base = { feeitemId: FEEITEM_ID, serviceName: String(item.name || '寝室电费') };
  if (!room) return {
    ...base, state: 'needs-room', message: '请先在学校电费服务绑定寝室',
    updatedAt: new Date(now()).toISOString(), balanceFen: null, roomLabel: null,
    subsidyFen: null, unitPriceFen: null,
  };
  const map = await thirdData(session, request, { ...room.selection, type: 'IEC', level: '3' });
  const show = map.showData;
  if (!show || typeof show !== 'object' || Array.isArray(show)) throw new ElectricityError('暂时未查询到该寝室的电费');
  const balanceFen = yuanToFen(show['当前剩余电费']);
  if (balanceFen === null) throw new ElectricityError('学校电费金额格式需要进一步适配');
  const data = map.data && !Array.isArray(map.data) ? map.data : {};
  const label = ROOM_KEYS.map(key => typeof data[key] === 'string' ? data[key] : '').filter(Boolean).join(' ');
  return {
    ...base, state: 'ready', message: null, roomSource, roomLabel: label || room.roomLabel || '已选择寝室',
    balanceFen, subsidyFen: yuanToFen(show['当前剩余补助电费']),
    unitPriceFen: /^\d+(?:\.\d+)?$/.test(String(show['用电单价'] ?? ''))
      && Number.isFinite(Number(show['用电单价']) * 100)
      ? Number((Number(show['用电单价']) * 100).toFixed(8)) : null,
    unitPriceYuan: typeof show['用电单价'] === 'string' ? show['用电单价'] : null,
    meterUpdatedAt: typeof show['更新时间'] === 'string' ? show['更新时间'] : null,
    updatedAt: new Date(now()).toISOString(),
    details: Object.entries(show).filter(([, value]) => ['string', 'number'].includes(typeof value))
      .map(([label, value]) => ({ label, value: String(value) })),
  };
}

export async function loadElectricity(session, options = {}) {
  try { return await readElectricity(session, options); }
  catch (error) {
    const failure = error instanceof ElectricityError ? error : new ElectricityError('电费查询失败，请稍后重试');
    return {
      state: 'error', message: failure.message, status: failure.status,
      updatedAt: new Date((options.now || Date.now)()).toISOString(),
      balanceFen: null, roomLabel: null, subsidyFen: null, unitPriceFen: null,
    };
  }
}
