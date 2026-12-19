import { useRef, useState } from 'react';

// A sheet can be dismissed while Android is still processing the request.
// Keep one operation per module for the lifetime of App.
export function useClearLocalRecords(clear) {
  const lock = useRef(false);
  const [state, setState] = useState({});
  const { pending, unknown, repair, error } = state;
  async function confirm(onChecked, onDone) {
    if (lock.current) return;
    lock.current = true;
    setState({ pending: true, unknown, repair });
    try {
      if (unknown) {
        await unknown();
        setState({});
        onChecked();
      } else {
        const cleanup = repair ? await repair() : await clear();
        setState({ repair: cleanup });
        if (!cleanup) onDone();
      }
    } catch (failure) {
      setState({ unknown: failure.reconcile || unknown, repair, error: failure.message || '清除未完成，请重试。' });
    } finally {
      lock.current = false;
    }
  }
  const message = pending ? (repair || unknown ? '正在刷新…' : '正在清除，请稍候…') : error;
  return { ...state, message, confirm };
}

const repairMessage = '本机数据已清除，刷新状态或清理隐藏偏好尚未完成。';

export function ClearStatus({ operation, label, onOpen }) {
  const { pending, unknown, repair, message } = operation;
  if (!message && !repair) return null;
  return <>
    <p className="paragraph" role={pending ? 'status' : 'alert'}>{label && label + ' · '}{message || repairMessage}</p>
    {onOpen && (pending || unknown || repair) && <button className="secondary-button" onClick={onOpen}>查看清除状态</button>}
  </>;
}

export default function ClearLocalRecords({ operation, description, onCancel, onDone }) {
  const { pending, error, unknown, repair, message, confirm } = operation;
  return <>
    <p className="paragraph">{repair ? repairMessage : description}</p>
    <p className="footnote">只影响本机，不会更改学校账户上的记录。</p>
    {message && <p role={pending ? 'status' : 'alert'}>{message}</p>}
    <button className="secondary-button" onClick={onCancel} disabled={pending}>{(repair || unknown) ? '返回' : '取消'}</button>
    <button className="primary-button" onClick={() => confirm(onCancel, onDone)} disabled={pending}>{unknown ? '仅刷新并查看记录' : repair ? '仅重试刷新与偏好清理' : error ? '重试清除' : '确认清除'}</button>
  </>;
}
