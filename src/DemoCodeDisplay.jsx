import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronLeft, RefreshCw } from 'lucide-react';
import { createDemoCode } from './demoCode.js';
import './demo-code.css';

export default function DemoCodeDisplay({ onClose }) {
  const [revision, setRevision] = useState(1);
  const code = useMemo(() => createDemoCode(revision), [revision]);
  const panel = useRef(null);
  const origin = useRef(document.activeElement);
  const reduced = useReducedMotion();

  useEffect(() => {
    panel.current?.querySelector('button')?.focus({ preventScroll: true });
    const handleKey = event => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
      if (event.key !== 'Tab') return;
      const controls = panel.current?.querySelectorAll('button:not(:disabled)');
      if (!controls?.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
      origin.current?.focus({ preventScroll: true });
    };
  }, [onClose]);

  return <motion.section
    ref={panel}
    className="demo-code-display"
    role="dialog"
    aria-modal="true"
    aria-labelledby="demo-code-title"
    aria-describedby="demo-code-status"
    initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.99 }}
    animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
    exit={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.99 }}
    transition={reduced ? { duration: 0.1 } : { type: 'spring', stiffness: 420, damping: 42 }}
  >
    <header className="demo-code-header">
      <div className="demo-code-toolbar">
        <button className="demo-code-back" onClick={onClose}><ChevronLeft size={22} strokeWidth={1.8}/><span>返回</span></button>
        <h2 id="demo-code-title">朝阳码</h2>
        <span className="demo-code-toolbar-space" aria-hidden="true"/>
      </div>
      <div className="demo-code-identity">
        <div><strong>林同学</strong><span>西华师范大学</span></div>
        <motion.span className="demo-code-stamp" layoutId={reduced ? undefined : 'chaoyang-stamp'} transition={{ type: 'spring', stiffness: 420, damping: 42 }}>朝</motion.span>
      </div>
    </header>

    <div className="demo-code-content">
      <p className="demo-code-status" id="demo-code-status">演示码<span>仅供展示，不能支付或通行</span></p>
      <div className="demo-code-paper">
        <svg className="demo-code-qr" viewBox={`0 0 ${code.dimension} ${code.dimension}`} role="img" aria-label="演示二维码，仅供展示，不能支付或通行" shapeRendering="crispEdges">
          <rect width={code.dimension} height={code.dimension} fill="#fff"/>
          <path d={code.path} fill="#000"/>
        </svg>
      </div>
      <button className="demo-code-refresh" onClick={() => setRevision(value => value + 1)}><RefreshCw size={18} strokeWidth={1.6}/><span>刷新演示码</span></button>
      <span className="demo-code-announcement" role="status" aria-live="polite">{revision > 1 ? `演示码已刷新，第${revision}版` : ''}</span>
    </div>
  </motion.section>;
}
