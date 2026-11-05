import { useCallback, useEffect, useRef, useState } from 'react';
import { EMPTY_CAMPUS, requestCampus } from './campusClient.js';
import { isNativeApp, nativeAction, refreshNativeState } from './nativeBridge.js';
import useNativeState from './useNativeState.js';

export default function useCampusConnection() {
  const native = isNativeApp();
  const nativeState = useNativeState();
  const [snapshot, setSnapshot] = useState(EMPTY_CAMPUS);
  const [pending, setPending] = useState('status');
  const requestId = useRef(0);
  const controller = useRef(null);
  const pendingRef = useRef('status');

  const run = useCallback(async action => {
    const id = ++requestId.current;
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    pendingRef.current = action;
    setPending(action);
    try {
      const value = native
        ? await (action === 'status' ? refreshNativeState() : nativeAction(({ connect: 'openCampusLogin', refresh: 'refreshCampus', disconnect: 'disconnectCampus' })[action])).then(() => null)
        : await requestCampus(action, current.signal);
      if (id === requestId.current) setSnapshot(value);
    } catch (error) {
      if (current.signal.aborted || id !== requestId.current) return;
      setSnapshot({ ...EMPTY_CAMPUS, state: 'error', message: native ? error.message : error instanceof SyntaxError || error instanceof TypeError ? '无法连接本机服务，请确认服务已启动后重试。' : error.message });
    } finally {
      if (id === requestId.current) { pendingRef.current = null; setPending(null); }
    }
  }, [native]);

  useEffect(() => {
    run('status');
    const onReturn = () => { if (document.visibilityState !== 'hidden' && !pendingRef.current) run('status'); };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      requestId.current += 1; controller.current?.abort();
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [run]);

  const visibleSnapshot = native ? snapshot?.state === 'error' ? snapshot : nativeState.campus || EMPTY_CAMPUS : snapshot;
  return { snapshot: visibleSnapshot, pending: pending || (native && nativeState.campusPending ? 'refresh' : null), run };
}
