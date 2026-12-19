import { useRef, useState } from 'react';

export default function ClearLocalRecords({ description, onCancel, onConfirm, onDone }) {
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [unknown, setUnknown] = useState(null);
  const [repair, setRepair] = useState(null);
  async function confirm() {
    if (lock.current) return;
    lock.current = true; setPending(true); setError('');
    try {
      if (unknown) { await unknown(); onCancel(); }
      else if (repair) { await repair(); onDone(); }
      else {
        const cleanup = await onConfirm();
        if (cleanup) setRepair(() => cleanup); else onDone();
      }
    }
    catch (failure) { if (failure.reconcile) setUnknown(() => failure.reconcile); setError(failure.message || '清除未完成，请重试。'); }
    finally { lock.current = false; setPending(false); }
  }
  return <>
    <p className="paragraph">{repair ? '本机数据已清除，刷新状态或清理隐藏偏好尚未完成。' : description}</p>
    <p className="footnote">只影响本机，不会更改学校账户上的记录。</p>
    {pending && <p role="status">{(repair || unknown) ? '正在刷新…' : '正在清除，请稍候…'}</p>}
    {error && <p role="alert">{error}</p>}
    <button className="secondary-button" onClick={onCancel} disabled={pending}>{(repair || unknown) ? '返回' : '取消'}</button>
    <button className="primary-button" onClick={confirm} disabled={pending}>{unknown ? '仅刷新并查看记录' : repair ? '仅重试刷新与偏好清理' : error ? '重试清除' : '确认清除'}</button>
  </>;
}
