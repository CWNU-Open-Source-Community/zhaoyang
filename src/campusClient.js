export const CAMPUS_LOGIN_URL = '/api/campus/login';
export const CAMPUS_OFFICIAL_URL = 'https://mobile.cwnu.edu.cn/plat/shouyeUser';

export const EMPTY_CAMPUS = {
  state: 'disconnected', message: null, updatedAt: null,
  student: null, card: null, electricity: null, transactions: null,
  capabilities: { qr: false, transactions: false, electricity: false },
  sessionAvailable: false,
};

const text = value => typeof value === 'string' ? value : null;
const integer = value => Number.isSafeInteger(value) ? value : null;
const SERVICE_IDS = new Set(['wallet', 'scan', 'bill', 'shield', 'library', 'electricity', 'registration', 'lab']);

// Keep the API snapshot separate from browser-persisted demonstration settings.
export function readCampusSnapshot(value) {
  if (!value || !['disconnected', 'connected', 'error'].includes(value.state)) {
    throw new Error('本机服务返回的数据格式有误，请重试。');
  }
  return {
    state: value.state,
    message: text(value.message),
    updatedAt: text(value.updatedAt),
    student: value.student ? {
      displayName: text(value.student.displayName),
      department: text(value.student.department),
      studentNumberMasked: text(value.student.studentNumberMasked),
      campusName: text(value.student.campusName),
    } : null,
    card: value.card ? {
      balanceFen: Number.isSafeInteger(value.card.balanceFen) ? value.card.balanceFen : null,
      statusText: text(value.card.statusText),
    } : null,
    electricity: null,
    transactions: null,
    capabilities: { qr: value.capabilities?.qr === true, transactions: false, electricity: false },
    sessionAvailable: value.sessionAvailable === true,
  };
}

export async function requestCampus(action, signal) {
  if (!['status', 'connect', 'refresh', 'disconnect'].includes(action)) throw new Error('未知校园卡操作');
  const post = action !== 'status';
  const response = await fetch(`/api/campus/${action}`, {
    method: post ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
    headers: post ? { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CWNU-Local': '1' } : { Accept: 'application/json' },
    ...(post ? { body: '{}' } : {}),
  });
  // HTTP 400/401/502 also carry a useful, sanitized connection snapshot.
  return readCampusSnapshot(await response.json());
}

async function readModule(path, signal, onSessionCheck) {
  const response = await fetch(path, {
    method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
    headers: { Accept: 'application/json' },
  });
  if (response.status === 401 && !signal?.aborted) await onSessionCheck?.();
  const value = await response.json();
  if (!value || typeof value !== 'object') throw new Error('返回的数据格式有误，请重试。');
  if (!response.ok && value.state !== 'error') throw new Error(text(value.message) || '暂时无法读取，请重试。');
  return value;
}

export async function requestElectricity(signal, onSessionCheck) {
  const value = await readModule('/api/campus/electricity', signal, onSessionCheck);
  if (!['ready', 'needs-room', 'error'].includes(value.state)) throw new Error('电费数据格式有误，请重试。');
  return {
    state: value.state, message: text(value.message), updatedAt: text(value.updatedAt),
    balanceFen: integer(value.balanceFen), roomLabel: text(value.roomLabel),
    subsidyFen: integer(value.subsidyFen), unitPriceFen: typeof value.unitPriceFen === 'number' && Number.isFinite(value.unitPriceFen) ? value.unitPriceFen : null,
  };
}

export async function requestTransactions(page = 1, pageSize = 10, signal, onSessionCheck) {
  const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  const value = await readModule(`/api/campus/transactions?${query}`, signal, onSessionCheck);
  if (!['ready', 'error'].includes(value.state)) throw new Error('账单数据格式有误，请重试。');
  return {
    state: value.state, message: text(value.message), updatedAt: text(value.updatedAt),
    page: integer(value.page) || page, pageSize: integer(value.pageSize) || pageSize, hasMore: value.hasMore === true,
    items: Array.isArray(value.items) ? value.items.map(item => ({
      id: String(item.id), title: text(item.title) || '校园卡交易',
      amountFen: integer(item.amountFen), occurredAt: text(item.occurredAt),
    })) : [],
  };
}

export async function requestServices(signal, onSessionCheck) {
  const value = await readModule('/api/campus/services', signal, onSessionCheck);
  if (!['ready', 'error'].includes(value.state)) throw new Error('服务入口格式有误，请重试。');
  return {
    state: value.state, message: text(value.message),
    items: Array.isArray(value.items) ? value.items.filter(item => SERVICE_IDS.has(item.id)).map(item => {
      const ready = item.state === 'ready' && item.href === `/api/campus/service/${item.id}`;
      return { id: item.id, title: text(item.title), href: ready ? item.href : null,
        state: ready ? 'ready' : 'unavailable', message: text(item.message) || (!ready && item.state === 'ready' ? '服务入口有误，请重试。' : null) };
    }) : [],
  };
}

export async function requestCampusCode(signal, onSessionCheck) {
  const response = await fetch('/api/campus/code', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CWNU-Local': '1' },
    body: '{}',
  });
  if (response.status === 401 && !signal?.aborted) await onSessionCheck?.();
  const value = await response.json();
  if (!response.ok || value.state !== 'ready') throw new Error(text(value.message) || '暂时无法获取朝阳码，请重试。');
  if (!Number.isSafeInteger(value.dimension) || value.dimension <= 0 || typeof value.path !== 'string' || !value.path
    || !Number.isFinite(value.validForMs) || value.validForMs <= 0
    || !Number.isFinite(Date.parse(value.generatedAt)) || !Number.isFinite(Date.parse(value.expiresAt))) {
    throw new Error('朝阳码数据有误，请重试。');
  }
  return { dimension: value.dimension, path: value.path, validForMs: value.validForMs,
    generatedAt: value.generatedAt, expiresAt: value.expiresAt };
}

export function campusCodeLifetime(code, now = Date.now()) {
  return Math.min(code.validForMs, Date.parse(code.expiresAt) - now,
    Date.parse(code.generatedAt) + code.validForMs - now);
}

export function campusStateLabel(snapshot) {
  return snapshot.state === 'connected' ? '已连接' : snapshot.state === 'error' ? '连接失败' : '未连接';
}

export function campusUpdateLabel(iso) {
  const date = new Date(iso);
  return iso && Number.isFinite(date.getTime())
    ? date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    : '尚未同步';
}

export function formatCampusBalance(fen) {
  return Number.isSafeInteger(fen) ? (fen / 100).toFixed(2) : null;
}
