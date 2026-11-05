import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, RefreshCw, Zap } from 'lucide-react';
import { campusUpdateLabel, formatCampusBalance } from './campusClient.js';

function ModuleStatus({ state, message, onRetry, label }) {
  if (state === 'idle' || state === 'loading') return <div className="campus-module-state" role="status"><RefreshCw size={25} strokeWidth={1.5}/><p>正在读取{label}</p></div>;
  return <div className="campus-module-state" role="alert"><p>{message || `${label}暂时无法读取`}</p><button className="secondary-button" onClick={onRetry}>重试</button></div>;
}

function transactionTime(value) {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime())
    ? date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    : value || '时间未提供';
}

export function LiveTransactions({ connected, transactions, onLoad }) {
  const opened = useRef(false);
  useEffect(() => {
    if (!connected) { opened.current = false; return; }
    if (!opened.current || transactions.state === 'idle') { opened.current = true; onLoad(1); }
  }, [connected, transactions.state, onLoad]);
  if (!connected) return <p className="paragraph muted">请先连接校园卡。</p>;
  const pending = transactions.state === 'idle' || transactions.state === 'loading';
  return <div className="live-transactions">
    {transactions.state === 'ready' ? <>
      {transactions.items.length ? <div className="live-transaction-list">{transactions.items.map((item, index) => <div className="transaction" key={`${item.id}-${index}`}><span><strong>{item.title}</strong><small>{transactionTime(item.occurredAt)}</small></span><b className={item.amountFen > 0 ? 'positive' : ''}>{item.amountFen === null ? '—' : `${item.amountFen > 0 ? '+' : item.amountFen < 0 ? '−' : ''}¥${formatCampusBalance(Math.abs(item.amountFen))}`}</b></div>)}</div> : <div className="campus-module-state"><p>这一页没有消费记录</p></div>}
      {transactions.updatedAt ? <p className="campus-module-updated">{campusUpdateLabel(transactions.updatedAt)} 更新</p> : null}
    </> : <ModuleStatus state={transactions.state} message={transactions.message} label="账单" onRetry={() => onLoad(transactions.page)}/>}
    <div className="campus-bill-pagination"><button disabled={pending || transactions.page <= 1} onClick={() => onLoad(transactions.page - 1)}><ChevronLeft size={17}/>上一页</button><span aria-live="polite">第 {transactions.page} 页</span><button disabled={pending || transactions.state !== 'ready' || !transactions.hasMore} onClick={() => onLoad(transactions.page + 1)}>下一页<ChevronRight size={17}/></button></div>
  </div>;
}

export function LiveElectricity({ connected, electricity, services, onRetry, onRetryServices }) {
  if (!connected) return <p className="paragraph muted">请先连接校园卡。</p>;
  const entry = services.items.find(item => item.id === 'electricity');
  if (electricity.state === 'idle' || electricity.state === 'loading' || electricity.state === 'error') {
    return <ModuleStatus state={electricity.state} message={electricity.message} label="电费" onRetry={onRetry}/>;
  }
  if (electricity.state === 'needs-room') return <div className="live-electricity-room"><div className="handoff-symbol"><Zap size={31} strokeWidth={1.5}/></div><p className="sheet-intro">选择寝室</p>{electricity.message ? <p className="paragraph muted">{electricity.message}</p> : null}{entry?.href ? <a className="primary-button" href={entry.href} target="_blank" rel="noopener noreferrer">前往选择寝室<ExternalLink size={16}/></a> : <><p className="paragraph muted">{services.state === 'error' ? services.message : services.state === 'loading' || services.state === 'idle' ? '正在读取电费入口' : entry?.message || '暂时无法打开电费服务，请重试。'}</p><button className="secondary-button" disabled={services.state === 'loading'} onClick={onRetryServices}>{services.state === 'loading' ? '正在读取入口…' : '重新读取入口'}</button></>}</div>;
  return <>
    <div className="sheet-balance"><small>{electricity.roomLabel || '寝室电费余额'}</small><strong>{electricity.balanceFen === null ? '—' : `¥${formatCampusBalance(electricity.balanceFen)}`}</strong></div>
    <div className="detail-grid">{electricity.subsidyFen !== null ? <span>剩余补助电费<strong>¥{formatCampusBalance(electricity.subsidyFen)}</strong></span> : null}{electricity.unitPriceFen !== null ? <span>用电单价<strong>¥{(electricity.unitPriceFen / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 6, useGrouping: false })} / 度</strong></span> : null}</div>
    {electricity.updatedAt ? <p className="campus-module-updated">{campusUpdateLabel(electricity.updatedAt)} 更新</p> : null}
    <button className="secondary-button" onClick={onRetry}><RefreshCw size={16}/>刷新电费</button>
    {entry?.href ? <a className="primary-button" href={entry.href} target="_blank" rel="noopener noreferrer">电费充值<ExternalLink size={16}/></a> : null}
  </>;
}
