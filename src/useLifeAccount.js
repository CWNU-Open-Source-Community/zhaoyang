import { useCallback, useEffect, useRef, useState } from 'react';

async function requestAccount(path, body, signal) {
  const response = await fetch(`/api/life/haile/${path}`, {
    method: body ? 'POST' : 'GET', credentials: 'include', cache: 'no-store', redirect: 'error', signal,
    headers: body ? { Accept: 'application/json', 'Content-Type': 'application/json' } : { Accept: 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let value;
  try { value = await response.json(); }
  catch { throw new Error('本机生活服务暂时无法连接，请稍后重试。'); }
  if (!response.ok) {
    const failure = new Error(typeof value.error === 'string' ? value.error : '海乐服务暂时无法连接，请稍后重试。');
    failure.retryAfter = Number.isFinite(value.retryAfter) ? value.retryAfter : 0;
    failure.sessionExpired = response.status === 401;
    throw failure;
  }
  if (value.provider !== 'haile') throw new Error('海乐服务返回的信息有误，请重试。');
  return value;
}

function readAccount(value) {
  const account = value?.account;
  if (!account || !['connected', 'not-connected'].includes(account.state)) throw new Error('海乐账户状态无法读取，请重试。');
  return {
    state: account.state,
    phoneMasked: typeof account.phoneMasked === 'string' ? account.phoneMasked : null,
    connectedAt: typeof account.connectedAt === 'string' ? account.connectedAt : null,
    expiresAt: typeof account.expiresAt === 'string' ? account.expiresAt : null,
  };
}

export default function useLifeAccount() {
  const [account, setAccount] = useState({ state: 'loading' });
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  const [retryAt, setRetryAt] = useState(0);
  const [revision, setRevision] = useState(0);
  const mounted = useRef(true);
  const action = useRef(null);
  const initialRequest = useRef(null);
  useEffect(() => {
    mounted.current = true;
    const abort = new AbortController();
    initialRequest.current = abort;
    requestAccount('session', null, abort.signal).then(value => {
      if (!abort.signal.aborted) setAccount(readAccount(value));
    }).catch(failure => {
      if (!abort.signal.aborted) { setAccount({ state: 'error' }); setError(failure.message); }
    });
    return () => { mounted.current = false; abort.abort(); action.current?.abort(); };
  }, []);
  const run = useCallback(async (type, body) => {
    if (action.current) return false;
    initialRequest.current?.abort();
    const abort = new AbortController();
    action.current = abort;
    setPending(type); setError('');
    try {
      const value = await requestAccount(type === 'session' ? 'session' : `auth/${type}`, body, abort.signal);
      if (!mounted.current) return false;
      if (type === 'code') {
        if (value.sent !== true) throw new Error('短信尚未发送，请重试。');
        setRetryAt(Date.now() + (Number.isFinite(value.retryAfter) ? Math.max(1, value.retryAfter) : 60) * 1000);
      } else { setAccount(readAccount(value)); setRevision(value => value + 1); }
      return true;
    } catch (failure) {
      if (!abort.signal.aborted && mounted.current) {
        setError(failure instanceof TypeError ? '本机生活服务暂时无法连接，请稍后重试。' : failure.message);
        if (failure.retryAfter > 0) setRetryAt(Date.now() + failure.retryAfter * 1000);
        if (failure.sessionExpired) { setAccount({ state: 'not-connected' }); setRevision(value => value + 1); }
      }
      return false;
    } finally {
      action.current = null;
      if (mounted.current) setPending(null);
    }
  }, []);
  return { account, pending, error, retryAt, revision, run };
}
