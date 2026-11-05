import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronLeft, ExternalLink, RefreshCw, ScanLine } from 'lucide-react';
import { CAMPUS_OFFICIAL_URL, campusCodeLifetime, requestCampusCode } from './campusClient.js';
import './demo-code.css';

const hiddenView = { state: 'hidden', code: null, message: '已隐藏，请手动刷新' };

export default function LiveCodeDisplay({ campus, onClose, onSessionCheck }) {
  const [view, setView] = useState({ state: 'loading', code: null, message: '正在获取朝阳码…' });
  const panel = useRef(null);
  const origin = useRef(document.activeElement);
  const controller = useRef(null);
  const expiryTimer = useRef(null);
  const sequence = useRef(0);
  const permitted = campus.state === 'connected' && campus.capabilities.qr;
  const permittedRef = useRef(permitted);
  const accountKey = JSON.stringify([campus.student?.displayName, campus.student?.studentNumberMasked]);
  const previousAccount = useRef(accountKey);
  const reduced = useReducedMotion();

  const cancel = useCallback(() => {
    sequence.current += 1;
    controller.current?.abort();
    controller.current = null;
    clearTimeout(expiryTimer.current);
    expiryTimer.current = null;
  }, []);

  const clear = useCallback((message = hiddenView.message, state = 'hidden') => {
    cancel();
    setView({ state, code: null, message });
  }, [cancel]);

  const refresh = useCallback(async () => {
    cancel();
    if (!permittedRef.current) {
      setView({ state: 'error', code: null, message: '暂时无法出示朝阳码' });
      return;
    }
    if (document.visibilityState === 'hidden' || !document.hasFocus()) {
      setView(hiddenView);
      return;
    }
    const current = sequence.current;
    const active = new AbortController();
    controller.current = active;
    setView({ state: 'loading', code: null, message: '正在获取朝阳码…' });
    try {
      const result = await requestCampusCode(active.signal, onSessionCheck);
      if (active.signal.aborted || current !== sequence.current || !permittedRef.current) return;
      if (document.visibilityState === 'hidden' || !document.hasFocus()) { clear(); return; }
      const lifetime = campusCodeLifetime(result);
      if (lifetime <= 0) throw new Error('二维码已过期，请刷新');
      setView({ state: 'ready', code: { dimension: result.dimension, path: result.path }, message: '请出示朝阳码' });
      // One expiry timer; neither a background fetch nor an automatic replacement.
      expiryTimer.current = setTimeout(() => {
        flushSync(() => clear('二维码已过期，请刷新', 'expired'));
      }, lifetime);
    } catch (error) {
      if (active.signal.aborted || current !== sequence.current) return;
      setView({ state: 'error', code: null, message: error instanceof TypeError || error instanceof SyntaxError ? '暂时无法获取朝阳码，请重试。' : error.message });
    } finally {
      if (current === sequence.current) controller.current = null;
    }
  }, [cancel, clear, onSessionCheck]);

  const requestClose = useCallback(() => {
    flushSync(() => clear());
    onClose();
  }, [clear, onClose]);

  // Invalidation removes the matrix before painting another account or an expired session.
  useLayoutEffect(() => {
    permittedRef.current = permitted;
    const changedAccount = previousAccount.current !== accountKey;
    previousAccount.current = accountKey;
    if (!permitted) clear(campus.state === 'connected' ? '暂时无法出示朝阳码' : '连接已失效，请重新连接', 'error');
    else if (changedAccount) clear('账户已更新，请刷新朝阳码');
  }, [permitted, accountKey, campus.state, clear]);

  useEffect(() => {
    panel.current?.querySelector('button')?.focus({ preventScroll: true });
    const privacyHide = () => { flushSync(() => clear()); };
    const visibility = () => { if (document.visibilityState === 'hidden') privacyHide(); };
    const handleKey = event => {
      if (event.key === 'Escape') { event.preventDefault(); requestClose(); return; }
      if (event.key !== 'Tab') return;
      const nodes = panel.current?.querySelectorAll('button:not(:disabled), a[href]');
      if (!nodes?.length) return;
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('blur', privacyHide);
    window.addEventListener('pagehide', privacyHide);
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('keydown', handleKey);
    refresh();
    return () => {
      cancel();
      window.removeEventListener('blur', privacyHide);
      window.removeEventListener('pagehide', privacyHide);
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('keydown', handleKey);
      origin.current?.focus({ preventScroll: true });
    };
  }, [cancel, clear, refresh, requestClose]);

  return <motion.section ref={panel} className="demo-code-display live-code-display" role="dialog" aria-modal="true" aria-labelledby="live-code-title" aria-describedby="live-code-status"
    initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.99 }} animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }} exit={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.99 }} transition={reduced ? { duration: 0.1 } : { type: 'spring', stiffness: 420, damping: 42 }}>
    <header className="demo-code-header"><div className="demo-code-toolbar"><button className="demo-code-back" onClick={requestClose}><ChevronLeft size={22} strokeWidth={1.8}/><span>返回</span></button><h2 id="live-code-title">朝阳码</h2><span className="demo-code-toolbar-space" aria-hidden="true"/></div>
      <div className="demo-code-identity"><div><strong>{campus.state === 'connected' ? campus.student?.displayName || '校园卡' : '校园卡'}</strong><span>{campus.state === 'connected' && campus.student?.department || '西华师范大学'}</span></div><motion.span className="demo-code-stamp" layoutId={reduced ? undefined : 'chaoyang-stamp'} transition={{ type: 'spring', stiffness: 420, damping: 42 }}>朝</motion.span></div>
    </header>
    <div className="demo-code-content"><p id="live-code-status" className="demo-code-status live-code-status" role={view.state === 'error' ? 'alert' : 'status'}>{view.message}</p>
      <div className="demo-code-paper">{view.code ? <svg className="demo-code-qr" viewBox={`0 0 ${view.code.dimension} ${view.code.dimension}`} role="img" aria-label="朝阳码" shapeRendering="crispEdges"><rect width={view.code.dimension} height={view.code.dimension} fill="#fff"/><path d={view.code.path} fill="#000"/></svg> : <div className="live-code-placeholder" aria-hidden="true">{view.state === 'loading' ? <RefreshCw size={35} strokeWidth={1.3}/> : <ScanLine size={44} strokeWidth={1.2}/>}</div>}</div>
      <button className="demo-code-refresh" disabled={view.state === 'loading'} onClick={refresh}><RefreshCw size={18} strokeWidth={1.6}/><span>{view.state === 'loading' ? '正在获取…' : view.state === 'error' ? '重试' : '刷新朝阳码'}</span></button>
      {view.state === 'error' ? <a className="live-code-official" href={CAMPUS_OFFICIAL_URL} target="_blank" rel="noopener noreferrer">打开官方朝阳码<ExternalLink size={14}/></a> : null}
    </div>
  </motion.section>;
}
