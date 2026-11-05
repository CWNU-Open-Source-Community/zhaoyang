import { useEffect, useState } from 'react';
import { CheckCircle2, LogIn, LogOut, RefreshCw } from 'lucide-react';

export default function LifeAccount({ session, onDone }) {
  const { account, pending, error, retryAt, run } = session;
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [validation, setValidation] = useState('');
  const [sentPhone, setSentPhone] = useState('');
  const [now, setNow] = useState(Date.now());
  const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000));
  useEffect(() => {
    setNow(Date.now());
    if (retryAt <= Date.now()) return;
    const timer = setInterval(() => { const current = Date.now(); setNow(current); if (current >= retryAt) clearInterval(timer); }, 1000);
    return () => clearInterval(timer);
  }, [retryAt]);
  const validPhone = () => {
    if (!/^1[2-9]\d{9}$/.test(phone)) { setValidation('请输入 11 位中国大陆手机号。'); return false; }
    setValidation(''); return true;
  };
  const sendCode = async () => { if (validPhone() && await run('code', { phone })) setSentPhone(phone); };
  const login = async event => {
    event.preventDefault();
    if (!validPhone()) return;
    if (!/^\d{6}$/.test(code)) { setValidation('请输入 6 位短信验证码。'); return; }
    if (await run('login', { phone, code })) { setPhone(''); setCode(''); onDone(); }
  };
  if (account.state === 'connected') return <div className="life-account">
    <div className="life-account-connected"><CheckCircle2 size={24}/><h3>海乐生活已登录</h3>{account.phoneMasked ? <span>{account.phoneMasked}</span> : null}</div>
    <p className="life-note">现在可以查询设备的账户内信息。</p>
    <button className="primary-button" onClick={onDone}>返回设备</button>
    <button className="secondary-button" disabled={Boolean(pending)} onClick={() => run('logout', {})}><LogOut size={17}/>{pending === 'logout' ? '正在退出…' : '退出海乐生活'}</button>
    {error ? <p className="life-error" role="alert">{error}</p> : null}
  </div>;
  return <div className="life-account">
    <div className="life-account-intro"><span><LogIn size={27} strokeWidth={1.4}/></span><h3>登录海乐生活</h3><p>使用海乐生活的手机号与短信验证码。</p></div>
    {account.state === 'loading' ? <p className="life-note" role="status">正在读取账户状态…</p> : <form onSubmit={login}>
      <label className="field-label">手机号<input type="tel" inputMode="tel" autoComplete="tel-national" maxLength={11} value={phone} onChange={event => { setPhone(event.target.value.replace(/\D/g, '')); setValidation(''); }} placeholder="请输入手机号" disabled={Boolean(pending)}/></label>
      <label className="field-label">短信验证码<span className="life-sms-field"><input aria-label="短信验证码" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={event => { setCode(event.target.value.replace(/\D/g, '')); setValidation(''); }} placeholder="请输入验证码" disabled={Boolean(pending)}/><button type="button" disabled={Boolean(pending) || remaining > 0 || !phone} onClick={sendCode}>{pending === 'code' ? '正在发送…' : remaining > 0 ? `${remaining} 秒后重发` : '获取验证码'}</button></span></label>
      {remaining > 0 && sentPhone === phone ? <p className="life-note life-sms-status" role="status">验证码已发送，请查看手机短信。</p> : null}
      <button className="primary-button" disabled={Boolean(pending) || !phone || !code}>{pending === 'login' ? '正在登录…' : '登录海乐生活'}</button>
    </form>}
    {validation || error ? <p className="life-error" role="alert">{validation || error}</p> : null}
    {account.state === 'error' ? <button className="text-button life-retry" disabled={Boolean(pending)} onClick={() => run('session')}><RefreshCw size={14}/>重新读取账户状态</button> : null}
    <p className="life-note">点击「获取验证码」才会发送短信。手机号与验证码不保存在浏览器；退出后会清除本机登录会话。</p>
  </div>;
}
