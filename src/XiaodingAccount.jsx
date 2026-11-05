import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronRight, LogIn, LogOut, ReceiptText, RefreshCw, Wallet } from 'lucide-react';
import { requestXiaoding, xiaodingMoneyText as moneyText } from './xiaodingClient.js';
import XiaodingCaptcha from './XiaodingCaptcha.jsx';
import XiaodingWaterState from './XiaodingWaterState.jsx';

function XiaodingWallet({ session, onBills }) {
  const [wallet, setWallet] = useState({ state: 'loading' });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setWallet({ state: 'loading' });
    requestXiaoding('wallet', { signal: abort.signal }).then(value => {
      if (abort.signal.aborted) return;
      if (value.unit !== 'CNY' || moneyText(value.balanceYuan) === null) throw new Error('校钉未返回可核对的人民币余额，请重试。');
      setWallet({ state: 'ready', ...value });
    }).catch(failure => {
      if (abort.signal.aborted) return;
      if (failure.sessionExpired) session.expire();
      else setWallet({ state: 'error', message: failure instanceof TypeError ? '校钉余额读取失败，请检查连接后重试。' : failure.message });
    });
    return () => abort.abort();
  }, [session.revision, session.expire, retry]);
  const balance = wallet.state === 'ready' ? moneyText(wallet.balanceYuan) : null;
  const available = wallet.state === 'ready' && wallet.scope === 'merchant' ? moneyText(wallet.availableYuan) : null;
  return <>
    <div className="xiaoding-wallet"><span><Wallet size={17}/>{wallet.scope === 'merchant' ? '项目账户余额' : '账户余额'}</span><strong>{balance !== null ? <><small>¥</small>{balance}</> : wallet.state === 'loading' ? '读取中…' : '—'}</strong>{wallet.merchantName ? <p>{wallet.merchantName}</p> : null}{available !== null ? <div className="xiaoding-wallet-available"><span>当前项目可用</span><strong>¥{available}</strong></div> : <p className="life-note">{wallet.state === 'loading' ? '正在同步校钉账户余额。' : wallet.state === 'error' ? '余额尚未同步。' : '当前可用金额待核对项目后同步。'}</p>}</div>
    {wallet.state === 'error' ? <p className="life-error" role="alert">{wallet.message}</p> : null}
    <button className="text-button life-retry" onClick={() => setRetry(value => value + 1)} disabled={wallet.state === 'loading'}><RefreshCw size={14}/>刷新余额</button>
    <button className="life-account-entry" onClick={onBills}><span><ReceiptText size={18}/></span><strong>校钉账单</strong><ChevronRight size={16}/></button>
  </>;
}

export default function XiaodingAccount({ session, onDone, onBills }) {
  const { account, pending, error, retryAt, run } = session;
  const [mode, setMode] = useState('sms');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [captchaVersion, setCaptchaVersion] = useState(0);
  const [validation, setValidation] = useState('');
  const [sentPhone, setSentPhone] = useState('');
  const [now, setNow] = useState(Date.now());
  const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000));
  useEffect(() => {
    setNow(Date.now());
    if (retryAt <= Date.now()) return;
    const timer = setInterval(() => { const value = Date.now(); setNow(value); if (value >= retryAt) clearInterval(timer); }, 1000);
    return () => clearInterval(timer);
  }, [retryAt]);
  const validPhone = () => {
    if (!/^1\d{10}$/.test(phone)) { setValidation('请输入 11 位手机号。'); return false; }
    setValidation(''); return true;
  };
  const sendCode = async () => {
    if (!validPhone()) return;
    const result = await run('auth/code', { phone });
    if (result?.sent === true) setSentPhone(phone);
  };
  const login = async event => {
    event.preventDefault();
    if (!validPhone()) return;
    if (mode === 'sms' && !/^\d{5,8}$/.test(code)) { setValidation('请输入短信中的 5–8 位验证码。'); return; }
    if (mode === 'password' && !/^(?![0-9]+$)(?![a-zA-Z]+$)[0-9A-Za-z]{6,16}$/.test(password)) { setValidation('请输入 6–16 位数字与字母组成的校钉密码。'); return; }
    if (!challengeId) { setValidation('请先手动完成下方拼图验证。'); return; }
    const result = await run('auth/login', { phone, mode, ...(mode === 'sms' ? { code } : { password }), challengeId });
    setChallengeId(''); setCaptchaVersion(value => value + 1);
    if (result?.account?.state === 'connected') { setPhone(''); setCode(''); setPassword(''); }
  };
  if (account.state === 'connected') return <div className="life-account xiaoding-account">
    <div className="xiaoding-account-identity"><CheckCircle2 size={21}/><span><strong>{account.displayName || '校钉已登录'}</strong>{account.phoneMasked ? <small>{account.phoneMasked}</small> : null}</span></div>
    <XiaodingWallet session={session} onBills={onBills}/>
    <XiaodingWaterState session={session}/>
    <button className="primary-button" onClick={onDone}>返回设备</button>
    <button className="text-button xiaoding-logout" disabled={Boolean(pending)} onClick={() => run('auth/logout', {})}><LogOut size={15}/>{pending === 'auth/logout' ? '正在退出…' : '退出校钉账户'}</button>
    {error ? <p className="life-error" role="alert">{error}</p> : null}
  </div>;
  return <div className="life-account xiaoding-account">
    <div className="life-account-intro"><span><LogIn size={27} strokeWidth={1.4}/></span><h3>登录校钉</h3><p>使用校钉账户登录，查看余额和用水账单。</p></div>
    {account.state === 'loading' ? <p className="life-note" role="status">正在读取校钉账户状态…</p> : <form onSubmit={login}>
      <div className="segments" role="group" aria-label="校钉登录方式">{[{ id: 'sms', label: '验证码登录' }, { id: 'password', label: '密码登录' }].map(item => <button key={item.id} type="button" aria-pressed={mode === item.id} className={mode === item.id ? 'selected' : ''} disabled={Boolean(pending)} onClick={() => { setMode(item.id); setValidation(''); setPassword(''); setCode(''); }}>{item.label}</button>)}</div>
      <label className="field-label">手机号<input type="tel" inputMode="tel" autoComplete="username" maxLength={11} value={phone} onChange={event => { setPhone(event.target.value.replace(/\D/g, '')); setValidation(''); }} placeholder="请输入校钉手机号" disabled={Boolean(pending)}/></label>
      {mode === 'password' ? <label className="field-label">校钉密码<input type="password" autoComplete="current-password" maxLength={16} value={password} onChange={event => { setPassword(event.target.value); setValidation(''); }} placeholder="6–16 位数字与字母" disabled={Boolean(pending)}/></label> : <><label className="field-label">短信验证码<span className="life-sms-field"><input aria-label="校钉短信验证码" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={event => { setCode(event.target.value.replace(/\D/g, '')); setValidation(''); }} placeholder="请输入验证码" disabled={Boolean(pending)}/><button type="button" disabled={Boolean(pending) || remaining > 0 || !phone} onClick={sendCode}>{pending === 'auth/code' ? '正在发送…' : remaining > 0 ? `${remaining} 秒后重发` : '获取验证码'}</button></span></label>{remaining > 0 && sentPhone === phone ? <p className="life-note life-sms-status" role="status">验证码已发送，请查看手机短信。</p> : null}</>}
      <XiaodingCaptcha key={captchaVersion} session={session} verified={Boolean(challengeId)} onVerified={id => { setChallengeId(id); setValidation(''); }} onReset={() => setChallengeId('')}/>
      <button className="primary-button" disabled={Boolean(pending) || !phone || (mode === 'sms' ? !code : !password) || !challengeId}>{pending === 'auth/login' ? '正在登录…' : '登录校钉'}</button>
    </form>}
    {validation || error ? <p className="life-error" role="alert">{validation || error}</p> : null}
    {account.state === 'error' ? <button className="text-button life-retry" disabled={Boolean(pending)} onClick={() => run('session')}><RefreshCw size={14}/>重新读取账户状态</button> : null}
    <p className="life-note">手机号、密码和验证码不保存在浏览器。拼图由你手动完成；点击「获取验证码」才会发送短信。</p>
  </div>;
}
