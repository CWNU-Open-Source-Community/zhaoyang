import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ReceiptText, RefreshCw } from 'lucide-react';
import { requestXiaoding, xiaodingMoneyText } from './xiaodingClient.js';

function readBills(value, page) {
  if (!Array.isArray(value.items) || value.page !== page || typeof value.hasMore !== 'boolean' || value.items.some(item => !item || typeof item.id !== 'string' || item.unit !== 'CNY' || xiaodingMoneyText(item.amountYuan) === null)) {
    throw new Error('校钉账单数据暂时无法读取，请重试。');
  }
  return value;
}

export default function XiaodingBills({ session, onAccount }) {
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState({ state: 'loading' });
  const connected = session.account.state === 'connected';
  useEffect(() => {
    if (!connected) return;
    const abort = new AbortController();
    setResult({ state: 'loading' });
    requestXiaoding(`bills?page=${page}`, { signal: abort.signal }).then(value => {
      if (!abort.signal.aborted) setResult({ state: 'ready', ...readBills(value, page) });
    }).catch(failure => {
      if (abort.signal.aborted) return;
      if (failure.sessionExpired) session.expire();
      else setResult({ state: 'error', message: failure instanceof TypeError ? '校钉账单读取失败，请检查连接后重试。' : failure.message });
    });
    return () => abort.abort();
  }, [page, retry, connected, session.revision, session.expire]);
  if (!connected) return <div className="xiaoding-bills-state"><ReceiptText size={30} strokeWidth={1.3}/><p>登录校钉后查看本人账单。</p><button className="secondary-button" onClick={onAccount}>登录校钉</button></div>;
  if (result.state === 'loading') return <div className="xiaoding-bills-state" role="status"><ReceiptText size={30} strokeWidth={1.3}/><p>正在同步校钉账单…</p></div>;
  if (result.state === 'error') return <><p className="life-error" role="alert">{result.message}</p><button className="secondary-button" onClick={() => setRetry(value => value + 1)}><RefreshCw size={16}/>重新读取账单</button></>;
  return <div className="xiaoding-bills">
    <div className="xiaoding-bills-heading"><h3>校钉账单</h3><button className="text-button" onClick={() => setRetry(value => value + 1)}><RefreshCw size={14}/>刷新</button></div>
    <p className="life-note xiaoding-bills-note">金额为平台返回的订单总价。</p>
    {result.items.length ? result.items.map(item => <details className="xiaoding-bill" key={item.id}><summary><span><strong>{item.title || '校钉订单'}</strong><small>{item.timestamp || '时间未返回'}</small></span><span className="xiaoding-bill-amount"><strong>¥{item.amountYuan}</strong><small data-state={item.state}>{item.stateLabel || '状态未返回'}</small></span><ChevronRight size={15}/></summary><dl className="life-device-data">{item.orderNo ? <div><dt>订单号</dt><dd>{item.orderNo}</dd></div> : null}{item.merchantName ? <div><dt>商户</dt><dd>{item.merchantName}</dd></div> : null}<div><dt>订单总价</dt><dd>¥{item.amountYuan}</dd></div><div><dt>订单状态</dt><dd>{item.stateLabel || '状态未返回'}</dd></div></dl></details>) : <div className="xiaoding-bills-state"><ReceiptText size={30} strokeWidth={1.3}/><p>本页暂无校钉账单。</p></div>}
    <div className="xiaoding-bills-pagination"><button disabled={page <= 1} onClick={() => setPage(value => value - 1)}><ChevronLeft size={15}/>上一页</button><span>第 {page} 页{typeof result.total === 'number' ? ` · 共 ${result.total} 笔` : ''}</span><button disabled={!result.hasMore || page >= 100} onClick={() => setPage(value => value + 1)}>下一页<ChevronRight size={15}/></button></div>
  </div>;
}
