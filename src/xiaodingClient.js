export async function requestXiaoding(path, { body, signal } = {}) {
  const response = await fetch(`/api/xiaoding/${path}`, {
    method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
    headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  let value;
  try { value = await response.json(); }
  catch { throw new Error('本机校钉服务暂时无法连接，请稍后重试。'); }
  if (!response.ok) {
    const error = new Error(typeof value?.error === 'string' ? value.error : '校钉服务暂时不可用，请稍后重试。');
    error.retryAfter = Number.isFinite(value?.retryAfter) ? value.retryAfter : 0;
    error.sessionExpired = response.status === 401;
    throw error;
  }
  if (!value || value.provider !== 'xiaoding') throw new Error('校钉服务返回的信息有误，请重试。');
  return value;
}

export function readXiaodingAccount(value) {
  const account = value?.account;
  if (!account || !['connected', 'not-connected'].includes(account.state)) throw new Error('校钉账户状态无法读取，请重试。');
  return {
    state: account.state,
    phoneMasked: typeof account.phoneMasked === 'string' ? account.phoneMasked : null,
    displayName: typeof account.displayName === 'string' ? account.displayName : null,
    connectedAt: typeof account.connectedAt === 'string' ? account.connectedAt : null,
    expiresAt: typeof account.expiresAt === 'string' ? account.expiresAt : null,
  };
}

export function xiaodingMoneyText(value) {
  return typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value) && value.length < 40 ? value : null;
}

export function readXiaodingWaterState(value) {
  const kinds = ['shower', 'drinking'];
  const invalid = () => { throw new Error('校钉用水记录格式暂时无法读取，请重试。'); };
  if (!value || value.deviceAssociation !== 'unverified' || !Array.isArray(value.records) || !Array.isArray(value.sources) || value.sources.length !== 2) invalid();
  for (const kind of kinds) {
    const sources = value.sources.filter(source => source?.kind === kind);
    const records = value.records.filter(record => record?.kind === kind);
    if (sources.length !== 1 || !['read', 'empty', 'unavailable'].includes(sources[0].state) || records.length !== (sources[0].state === 'read' ? 1 : 0)) invalid();
  }
  if (value.records.some(record => !record || !kinds.includes(record.kind) || typeof record.id !== 'string')) invalid();
  const failures = value.sources.filter(source => source.state === 'unavailable').length;
  const expected = failures ? 'partial' : value.records.length ? 'read' : 'empty';
  if (failures === 2 || value.state !== expected) invalid();
  return value;
}
