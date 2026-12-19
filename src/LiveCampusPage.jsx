import { useId } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, ChevronRight, ExternalLink, Landmark, LogOut, RefreshCw, ScanLine, Wallet, Zap } from 'lucide-react';
import CampusServiceIcon from './CampusServiceIcons.jsx';
import { CAMPUS_LOGIN_URL, campusStateLabel, campusUpdateLabel, formatCampusBalance } from './campusClient.js';
import './live-campus.css';
import { isNativeApp } from './nativeBridge.js';

export const CAMPUS_SERVICES = [{title:'充值',art:'wallet'},{title:'扫一扫',art:'scan'},{title:'账单',art:'bill'},{title:'挂失补卡',art:'shield'},{title:'图书馆',art:'library'},{title:'电费充值',art:'electricity'},{title:'缴费报名',art:'registration'},{title:'实训室预约',art:'lab'}];

// Keep the existing physical card and object icons; connection state replaces
// example identity and amounts, with one deliberate example-mode entry.
export default function LiveCampusPage({ campus, pending, onAction, onCodeOpen, onDemo, onService, onServiceIssue, onBalance, onBills, onElectricity, electricity, services, onRetryServices, onLife, illustration }) {
  const native = isNativeApp();
  const reduced = useReducedMotion();
  const serviceErrorId = useId();
  const connected = campus.state === 'connected';
  const student = connected ? campus.student : null;
  const balance = connected ? formatCampusBalance(campus.card?.balanceFen) : null;
  const [yuan, cents] = balance?.split('.') || [];
  const feeBalance = electricity.state === 'ready' ? formatCampusBalance(electricity.balanceFen) : null;
  const [feeYuan, feeCents] = feeBalance?.split('.') || [];
  const feeService = services.items.find(item => item.id === 'electricity');
  const FeeControl = electricity.state === 'needs-room' && feeService?.href ? 'a' : 'button';
  const feeProps = FeeControl === 'a' ? { href: feeService.href, target: '_blank', rel: 'noopener noreferrer' } : { onClick: onElectricity };
  const feePending = electricity.state === 'idle' || electricity.state === 'loading';
  return <div className="page card-page live-campus-page">
    <header className="page-header"><h1>朝阳码</h1>{!native ? <button className="text-button live-example-entry" onClick={onDemo}>查看示例</button> : null}</header>
    <section className="student-card" aria-label={connected ? '已连接的校园卡' : '连接校园卡'}>
      <div className="card-school"><Landmark size={22} strokeWidth={1.4}/><span>西华师范大学</span><motion.span className="card-stamp" layoutId={reduced ? undefined : 'chaoyang-stamp'} transition={{ type: 'spring', stiffness: 420, damping: 42 }}>朝</motion.span></div>
      {illustration}
      <div className="card-person"><h2>{student?.displayName || '校园卡'}</h2>
        {connected ? <>{student?.department ? <p>{student.department}</p> : null}{student?.studentNumberMasked ? <span>{student.studentNumberMasked}</span> : null}</> : <p>{pending === 'status' ? '正在读取连接状态' : campusStateLabel(campus)}</p>}
      </div>
      {connected ? <button className="code-button" onClick={onCodeOpen}><ScanLine size={21}/><span>打开朝阳码</span><ArrowUpRight size={19}/></button> : <button className="code-button" disabled={Boolean(pending)} onClick={() => onAction('connect')}>
        {pending ? <RefreshCw size={20}/> : <ScanLine size={21}/>}<span>{pending === 'connect' ? '正在连接…' : pending === 'disconnect' ? '正在断开…' : pending === 'status' ? '正在读取…' : '连接校园卡'}</span><ArrowUpRight size={19}/>
      </button>}
    </section>

    {campus.message ? <p className={`campus-connection-message ${campus.state === 'error' ? 'is-error' : ''}`} role={campus.state === 'error' ? 'alert' : 'status'}>{campus.message}</p> : null}
    {!connected ? native ? null : <div className="campus-login-entry"><a href={CAMPUS_LOGIN_URL} target="_blank" rel="noopener noreferrer">学校登录<ExternalLink size={14}/></a><span>自动登录交接尚在适配</span></div> : <>
      <div className="account-heading"><h2>校园账户</h2><button className="text-button" onClick={onBills}>消费记录<ChevronRight size={14}/></button></div>
      <div className="account-summary live-campus-accounts">
        <button className="balance-block" onClick={onBalance}><span className="balance-label"><Wallet size={16}/>校园卡余额</span><strong>{balance !== null ? <><small>¥</small>{yuan}<span>.{cents}</span></> : '—'}</strong><span className="balance-foot">{campus.card?.statusText || (balance === null ? '暂未返回余额' : '查看明细')}<ChevronRight size={13}/></span></button>
        <FeeControl className="electricity-block" {...feeProps}><span className="balance-label"><Zap size={16}/>寝室电费</span><strong className={feeBalance === null ? 'campus-fee-word' : ''}>{feeBalance !== null ? <><small>¥</small>{feeYuan}<span>.{feeCents}</span></> : native ? '查看电费' : feePending ? '读取中…' : electricity.state === 'needs-room' ? '选择寝室' : electricity.state === 'error' ? '读取失败' : '—'}</strong><span className="balance-foot campus-fee-foot"><span>{electricity.state === 'ready' ? electricity.roomLabel || '查看详情' : electricity.state === 'error' ? electricity.message || '请重试' : electricity.state === 'needs-room' ? '前往官方电费服务' : ''}</span><ChevronRight size={13}/></span></FeeControl>
      </div>
      <div className="refresh-row"><span className="status-dot"/><span>{campusUpdateLabel(campus.updatedAt)}{campus.updatedAt ? ' 更新' : ''}</span><button disabled={Boolean(pending)} onClick={() => onAction('refresh')} aria-label="刷新真实校园卡"><RefreshCw size={13}/>刷新</button></div>
    </>}

    <div className="section-head"><h2>校园服务</h2>{connected && (services.state === 'idle' || services.state === 'loading') ? <span className="campus-services-loading" role="status">正在读取…</span> : null}</div>
    <div className="campus-services">{CAMPUS_SERVICES.map(({title,art}) => {
      const service = connected ? services.items.find(item => item.id === art) : null;
      const content = <><span><CampusServiceIcon name={art}/></span><strong>{service?.title || title}</strong></>;
      const needsConnection = () => onServiceIssue({ title, kind: 'connect', message: '请先连接校园卡，再选择此服务。' });
      if (native) return <button key={art} onClick={() => art === 'scan' ? onService(art) : !connected ? needsConnection() : art === 'bill' ? onBills() : onService(art)}>{content}</button>;
      if (!connected) return <button key={art} data-campus-service={art} onClick={needsConnection}>{content}</button>;
      if (art === 'bill') return <button key={art} onClick={onBills}>{content}</button>;
      if (service?.href) return <a key={art} data-campus-service={art} href={service.href} target="_blank" rel="noopener noreferrer">{content}</a>;
      return <button key={art} data-campus-service={art} aria-disabled={services.state === 'loading' || undefined} onClick={() => {
        if (services.state === 'loading') return;
        onServiceIssue({
          id: art, title, kind: art === 'scan' ? 'unsupported' : 'retry',
          message: art === 'scan' ? '网页版不支持校园扫码，请在微信朝阳码中使用。' : service?.message || services.message || '该服务暂时不可用，请重新读取服务入口。',
        });
      }}>{content}</button>;
    })}</div>
    {connected && services.state === 'error' ? <div className="campus-services-error"><span id={serviceErrorId} role="alert">{services.message || '服务入口读取失败'}</span><button aria-describedby={serviceErrorId} onClick={onRetryServices}>重试</button></div> : null}
    <section className="life-campus-section" aria-label="生活服务"><div className="section-head"><h2>生活服务</h2></div><div className="life-campus-entry"><button onClick={() => onLife('haile')}><CampusServiceIcon name="laundry"/><span><strong>洗衣</strong><small>海乐生活</small></span></button><button onClick={() => onLife('xiaoding')}><CampusServiceIcon name="water"/><span><strong>热水</strong><small>校钉</small></span></button></div></section>
    {connected ? <button className="campus-disconnect" disabled={Boolean(pending)} onClick={() => onAction('disconnect')}><LogOut size={14}/>断开校园卡连接</button> : null}
  </div>;
}

export function CampusConnectionDetails({ campus, pending, onAction, onViewCard }) {
  const connected = campus.state === 'connected';
  return <div className="campus-connection-details">
    <div className="campus-connection-heading"><strong>{campusStateLabel(campus)}</strong>{connected && campus.student?.displayName ? <span>{campus.student.displayName}</span> : null}</div>
    {campus.message ? <p className="paragraph muted" role={campus.state === 'error' ? 'alert' : 'status'}>{campus.message}</p> : null}
    {connected ? <><div className="info-box"><span>上次同步</span><strong>{campusUpdateLabel(campus.updatedAt)}</strong></div><button className="primary-button" onClick={onViewCard}>查看校园卡</button><button className="secondary-button" disabled={Boolean(pending)} onClick={() => onAction('refresh')}><RefreshCw size={16}/>{pending === 'refresh' ? '正在同步…' : '同步校园卡'}</button><button className="text-button campus-details-disconnect" disabled={Boolean(pending)} onClick={() => onAction('disconnect')}>断开连接</button></> : <><button className="primary-button" disabled={Boolean(pending)} onClick={() => onAction('connect')}>{pending ? '正在连接…' : isNativeApp() ? '学校登录' : '连接校园卡'}</button>{!isNativeApp() ? <a className="secondary-button" href={CAMPUS_LOGIN_URL} target="_blank" rel="noopener noreferrer">学校登录<ExternalLink size={16}/></a> : null}</>}
  </div>;
}
