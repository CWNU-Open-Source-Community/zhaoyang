import { useCallback, useEffect, useRef, useState } from 'react';
import { readXiaodingAccount, requestXiaoding } from './xiaodingClient.js';

export default function useXiaodingAccount(enabled) {
  const [account, setAccount] = useState({ state: 'loading' });
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  const [retryAt, setRetryAt] = useState(0);
  const [revision, setRevision] = useState(0);
  const mounted = useRef(true);
  const active = useRef(null);
  const initial = useRef(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; active.current?.abort(); }; }, []);
  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    initial.current = abort;
    setAccount({ state: 'loading' });
    requestXiaoding('session', { signal: abort.signal }).then(value => {
      if (!abort.signal.aborted) { setAccount(readXiaodingAccount(value)); setError(''); }
    }).catch(failure => {
      if (!abort.signal.aborted) { setAccount({ state: 'error' }); setError(failure instanceof TypeError ? '本机校钉服务暂时无法连接，请稍后重试。' : failure.message); }
    });
    return () => abort.abort();
  }, [enabled]);
  const run = useCallback(async (path, body) => {
    if (active.current) return null;
    initial.current?.abort();
    const abort = new AbortController();
    active.current = abort;
    setPending(path); setError('');
    try {
      const result = await requestXiaoding(path, { body, signal: abort.signal });
      if (!mounted.current) return null;
      if (['session', 'auth/login', 'auth/logout'].includes(path)) {
        setAccount(readXiaodingAccount(result)); setRevision(value => value + 1);
      }
      if (path === 'auth/code' && result.sent === true) setRetryAt(Date.now() + (Number.isFinite(result.retryAfter) ? Math.max(1, result.retryAfter) : 60) * 1000);
      return result;
    } catch (failure) {
      if (!abort.signal.aborted && mounted.current) {
        setError(failure instanceof TypeError ? '本机校钉服务暂时无法连接，请稍后重试。' : failure.message);
        if (failure.retryAfter > 0) setRetryAt(Date.now() + failure.retryAfter * 1000);
        if (failure.sessionExpired) { setAccount({ state: 'not-connected' }); setRevision(value => value + 1); }
      }
      return null;
    } finally {
      active.current = null;
      if (mounted.current) setPending(null);
    }
  }, []);
  const expire = useCallback(() => { setAccount({ state: 'not-connected' }); setError('校钉登录已失效，请重新登录。'); setRevision(value => value + 1); }, []);
  return { account, pending, error, retryAt, revision, run, expire };
}
