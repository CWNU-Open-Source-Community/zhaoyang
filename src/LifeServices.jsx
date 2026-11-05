import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bluetooth, Check, CheckCircle2, ChevronRight, Download, LogIn, Pencil, Plus, RefreshCw, ScanLine, Smartphone, Trash2 } from 'lucide-react';
import { lifeDeviceIntent, parseLifeCode } from '../shared/lifeDevices.mjs';
import CampusServiceIcon from './CampusServiceIcons.jsx';
import LifeScanner from './LifeScanner.jsx';
import LifeAccount from './LifeAccount.jsx';
import useLifeAccount from './useLifeAccount.js';
import useXiaodingAccount from './useXiaodingAccount.js';
import XiaodingAccount from './XiaodingAccount.jsx';
import XiaodingBills from './XiaodingBills.jsx';
import './life-services.css';

const STORAGE_KEY = 'cwnu-life-devices-v1';
const PROVIDERS = { haile: { name: '海乐生活', service: '洗衣', art: 'laundry' }, xiaoding: { name: '校钉', service: '热水', art: 'water' } };
const accountLabel = account => account.state === 'connected' ? '已登录' : account.state === 'loading' ? '读取中…' : account.state === 'error' ? '状态未读取' : '未连接';

function readSavedDevices() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (value?.version !== 1 || !Array.isArray(value.devices)) return [];
    const devices = [];
    const seen = new Set();
    for (const item of value.devices.slice(0, 100)) {
      try {
        const parsed = parseLifeCode(item.raw);
        if (seen.has(parsed.key)) continue;
        devices.push({ ...parsed, alias: typeof item.alias === 'string' ? item.alias.trim().slice(0, 40) : '', savedAt: typeof item.savedAt === 'string' ? item.savedAt : null });
        seen.add(parsed.key);
      } catch { /* Old or unsupported device entries are omitted. */ }
    }
    return devices;
  } catch { return []; }
}

function LifeDeviceDetails({ device, saved, session, waterSession, onSave, onRename, onRemove, onNative, onAccount }) {
  const [lookup, setLookup] = useState({ state: 'loading' });
  const [retry, setRetry] = useState(0);
  const [renaming, setRenaming] = useState(false);
  const [alias, setAlias] = useState(saved?.alias || '');
  const nameInput = useRef(null);
  const provider = PROVIDERS[device.provider];
  const currentAccount = device.provider === 'haile' ? session.account : waterSession.account;
  useEffect(() => { if (renaming) nameInput.current?.focus(); }, [renaming]);
  useEffect(() => {
    if (device.provider !== 'haile') return;
    const abort = new AbortController();
    setLookup({ state: 'loading' });
    const resolve = async () => {
      try {
        const response = await fetch(`/api/life/haile/resolve?code=${encodeURIComponent(device.raw)}`, { signal: abort.signal, credentials: 'include', cache: 'no-store', redirect: 'error', headers: { Accept: 'application/json' } });
        let result;
        try { result = await response.json(); } catch { throw new Error('本机生活服务暂时无法连接，请稍后重试。'); }
        if (response.status === 401) { session.run('session'); throw new Error('海乐登录已失效，请重新登录。'); }
        if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : '暂时无法核对官方设备信息，请重试。');
        if (result.provider !== 'haile' || !['resolved', 'unavailable'].includes(result.state) || result.device?.id !== device.id) throw new Error('暂时无法核对官方设备信息，请重试。');
        if (result.state === 'resolved' && !['public-device-redirect', 'authenticated-device-info'].includes(result.evidence?.kind)) throw new Error('未能核对官方设备入口，请重试。');
        setLookup(result);
      } catch (failure) { if (!abort.signal.aborted) setLookup({ state: 'unavailable', message: failure.message === 'Failed to fetch' ? '本机服务尚未连接，暂时无法核对官方设备信息。' : failure.message }); }
    };
    resolve();
    return () => abort.abort();
  }, [device.raw, device.id, device.provider, retry, session.revision, session.run]);
  const resolved = device.provider === 'haile' && lookup.state === 'resolved';
  const connected = device.provider === 'haile' && session.account.state === 'connected';
  const realDevice = connected && lookup.account?.state === 'connected' ? lookup.device : null;
  const liveLabel = realDevice ? realDevice.deviceStateLabel || ({ idle: '空闲', busy: '使用中', fault: '设备故障' })[lookup.liveState] || '尚未读取' : '尚未读取';
  return <div className="life-device-details">
    <div className="life-device-heading"><CampusServiceIcon name={provider.art}/><div><span>{provider.name}</span><h3>{saved?.alias || realDevice?.name || device.label}</h3></div></div>
    <div className={`life-verification ${resolved ? 'is-verified' : ''}`} role="status">{resolved ? <CheckCircle2 size={16}/> : <ScanLine size={16}/>}<span>{resolved ? lookup.evidence.kind === 'authenticated-device-info' ? '已读取海乐设备信息' : '已核对官方入口' : device.provider === 'haile' && lookup.state === 'loading' ? '正在核对设备信息…' : '已识别设备码'}</span></div>
    <dl className="life-device-data"><div><dt>设备编号</dt><dd>{device.id}</dd></div>{device.mac ? <div><dt>蓝牙地址</dt><dd>{device.mac}</dd></div> : null}{realDevice?.shopName ? <div><dt>所在门店</dt><dd>{realDevice.shopName}</dd></div> : null}{resolved && lookup.device.platform ? <div><dt>服务平台</dt><dd>{lookup.device.platform}</dd></div> : null}{resolved && lookup.device.imei ? <div><dt>IMEI</dt><dd>{lookup.device.imei}</dd></div> : null}<div><dt>账户</dt><dd>{currentAccount.state === 'connected' ? currentAccount.phoneMasked || '已登录' : accountLabel(currentAccount)}</dd></div><div><dt>{device.provider === 'haile' ? '设备实时状态' : '蓝牙用水状态'}</dt><dd>{device.provider === 'haile' ? liveLabel : '待 Android 同步'}</dd></div>{realDevice?.deviceErrorMsg ? <div><dt>设备提示</dt><dd>{realDevice.deviceErrorMsg}</dd></div> : null}</dl>
    {device.provider === 'haile' ? <><p className="life-note">{lookup.state === 'loading' ? '正在查询海乐公开设备入口。' : lookup.message || '设备状态与账户服务需登录海乐生活后读取。'}</p>{lookup.checkedAt ? <p className="life-checked">核对时间 {new Date(lookup.checkedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p> : null}{lookup.state === 'unavailable' ? <button className="text-button life-retry" onClick={() => setRetry(value => value + 1)}><RefreshCw size={14}/>重新核对</button> : null}</> : <p className="life-note">在 Android 设备旁连接蓝牙，开水、停水和结算状态以设备与平台确认记录为准。</p>}
    <button className="primary-button" onClick={device.provider === 'haile' ? onAccount : onNative}>{device.provider === 'haile' ? <LogIn size={18}/> : <Bluetooth size={18}/>}{device.provider === 'haile' ? connected ? '海乐生活账户' : '登录海乐生活' : '在 Android 用水'}</button>
    {device.provider === 'xiaoding' ? <button className="secondary-button" onClick={onAccount}><LogIn size={17}/>{currentAccount.state === 'connected' ? '校钉账户与余额' : '登录校钉，查看余额'}</button> : null}
    {connected ? <button className="text-button life-retry" disabled={lookup.state === 'loading'} onClick={() => setRetry(value => value + 1)}><RefreshCw size={14}/>刷新设备信息</button> : null}
    {!saved ? <button className="secondary-button" onClick={() => onSave(device)}><Plus size={17}/>保存为常用设备</button> : <>
      {renaming ? <form className="life-rename" onSubmit={event => { event.preventDefault(); if (onRename(device.key, alias)) setRenaming(false); }}><label className="field-label">设备名称<input ref={nameInput} maxLength={40} value={alias} placeholder={device.label} onChange={event => setAlias(event.target.value)}/></label><div><button className="secondary-button" type="button" onClick={() => setRenaming(false)}>取消</button><button className="primary-button"><Check size={16}/>保存名称</button></div></form> : <div className="life-device-actions"><button onClick={() => { setAlias(saved.alias || ''); setRenaming(true); }}><Pencil size={15}/>改名</button><button onClick={() => onRemove(device.key)}><Trash2 size={15}/>移除设备</button></div>}
    </>}
  </div>;
}

function NativeHandoff({ device }) {
  const [requested, setRequested] = useState(false);
  const href = device ? lifeDeviceIntent(device) : 'cwnu://life/device';
  return <div className="life-native">
    <span className="life-native-symbol"><Smartphone size={35} strokeWidth={1.25}/></span>
    <h3>连接校钉设备</h3>
    <p className="paragraph muted">在朝阳 Android 应用内登录校钉，连接附近的用水设备。开水、停水和结算在 Android 中完成。</p>
    {device ? <div className="life-handoff-device"><CampusServiceIcon name="water"/><span><strong>{device.alias || device.label}</strong><small>{device.id}</small></span></div> : null}
    <a className="primary-button" href={href} onClick={() => setRequested(true)}><Smartphone size={18}/>打开朝阳 Android 应用</a>
    {requested ? <p className="life-note life-handoff-status" role="status">已请求打开应用；若没有响应，请先安装 Android 版本。Android 内需单独登录校钉。</p> : null}
    <details className="life-install-help"><summary>还没有安装？</summary><p className="life-note">在 Android 手机下载并安装朝阳，再回到这里打开设备。当前网页也可以识别、保存设备。</p><a className="secondary-button" href="/downloads/cwnu-campus.apk" download><Download size={16}/>下载 Android 安装包</a></details>
  </div>;
}

export default function LifeServices({ initialProvider = 'haile', onMessage }) {
  const [provider, setProvider] = useState(initialProvider);
  const session = useLifeAccount();
  const waterSession = useXiaodingAccount(provider === 'xiaoding');
  const [savedDevices, setSavedDevices] = useState(readSavedDevices);
  const [view, setView] = useState('home');
  const [device, setDevice] = useState(null);
  const [storageError, setStorageError] = useState('');
  const viewRoot = useRef(null);
  useEffect(() => { viewRoot.current?.focus({ preventScroll: true }); }, [view]);
  const persist = devices => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, devices: devices.map(({ raw, alias, savedAt }) => ({ raw, alias, savedAt })) }));
      setSavedDevices(devices); setStorageError(''); return true;
    } catch { setStorageError('浏览器未允许保存设备，请检查存储设置后重试。'); return false; }
  };
  const recognized = raw => { const parsed = parseLifeCode(raw); setDevice(parsed); setProvider(parsed.provider); setView('device'); };
  const info = PROVIDERS[provider];
  const currentAccount = provider === 'haile' ? session.account : waterSession.account;
  const devices = savedDevices.filter(item => item.provider === provider);
  const saved = device && savedDevices.find(item => item.key === device.key);
  const title = view === 'scan' ? '扫描设备' : view === 'device' ? '设备详情' : view === 'account' ? `${info.name}账户` : view === 'bills' ? '校钉账单' : view === 'native' ? info.name : null;
  return <div className="life-services" ref={viewRoot} tabIndex={-1} aria-label={title || '我的生活设备'}>
    {view !== 'home' ? <button className="life-back" onClick={() => { setStorageError(''); setView(view === 'bills' ? 'account' : ['native', 'account'].includes(view) && device ? 'device' : 'home'); }}><ArrowLeft size={16}/>{view === 'bills' ? '校钉账户' : ['native', 'account'].includes(view) && device ? '设备详情' : '我的设备'}<span>{title}</span></button> : null}
    {view === 'home' ? <>
      <div className="life-provider-tabs" role="group" aria-label="生活服务">{Object.entries(PROVIDERS).map(([id, item]) => <button key={id} aria-pressed={provider === id} className={provider === id ? 'selected' : ''} onClick={() => { setProvider(id); setDevice(null); }}><CampusServiceIcon name={item.art}/><span>{item.service}</span></button>)}</div>
      <div className="life-home-intro"><h3>{devices.length ? '常用设备' : '把设备留在手边'}</h3><p>{devices.length ? info.name : `扫描${provider === 'haile' ? '洗衣机' : '用水设备'}上的二维码，保存后下次直接找。`}</p></div>
      {devices.length ? <div className="life-saved-list">{devices.map(item => <button key={item.key} className="life-saved-device" onClick={() => { setDevice(item); setView('device'); }}><CampusServiceIcon name={info.art}/><span><strong>{item.alias || item.label}</strong><small>{item.id}</small></span><ChevronRight size={17}/></button>)}</div> : null}
      <button className="primary-button" onClick={() => { setDevice(null); setView('scan'); }}><ScanLine size={18}/>{devices.length ? '扫描新设备' : '扫一扫，添加设备'}</button>
      <button className="life-account-entry" onClick={() => { setDevice(null); setView('account'); }}><span><LogIn size={18}/></span><strong>{info.name}账户</strong><small>{accountLabel(currentAccount)}</small><ChevronRight size={16}/></button>
      {provider === 'xiaoding' ? <button className="life-account-entry" onClick={() => { setDevice(null); setView('native'); }}><span><Bluetooth size={18}/></span><strong>在 Android 用水</strong><ChevronRight size={16}/></button> : null}
      <p className="life-note life-local-note">常用设备只保存在此浏览器。</p>
    </> : view === 'scan' ? <LifeScanner onRecognized={recognized}/> : view === 'account' ? provider === 'haile' ? <LifeAccount session={session} onDone={() => setView(device ? 'device' : 'home')}/> : <XiaodingAccount session={waterSession} onDone={() => setView(device ? 'device' : 'home')} onBills={() => setView('bills')}/> : view === 'bills' ? <XiaodingBills session={waterSession} onAccount={() => setView('account')}/> : view === 'device' && device ? <LifeDeviceDetails key={device.key} device={device} saved={saved} session={session} waterSession={waterSession} onNative={() => setView('native')} onAccount={() => setView('account')} onSave={item => {
      if (savedDevices.length >= 100) { setStorageError('常用设备已达 100 台，请先移除不再使用的设备。'); return; }
      if (persist([...savedDevices, { ...item, alias: '', savedAt: new Date().toISOString() }])) onMessage('设备已保存到本机');
    }} onRename={(key, alias) => {
      const success = persist(savedDevices.map(item => item.key === key ? { ...item, alias: alias.trim() } : item));
      if (success) onMessage('设备名称已保存');
      return success;
    }} onRemove={key => { if (persist(savedDevices.filter(item => item.key !== key))) { setDevice(null); setView('home'); onMessage('已移除常用设备'); } }}/> : <NativeHandoff device={device ? { ...device, alias: saved?.alias } : null}/>}
    {storageError ? <p className="life-error" role="alert">{storageError}</p> : null}
  </div>;
}
