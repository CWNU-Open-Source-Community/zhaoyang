import { useState } from 'react';
import { CheckCircle2, RefreshCw } from 'lucide-react';

function readChallenge(value) {
  const { challengeId, originalImage, jigsawImage, width, height, pieceWidth, pieceHeight, initialX } = value || {};
  const image = value => typeof value === 'string' && /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(value);
  if (typeof challengeId !== 'string' || !challengeId || !image(originalImage) || !image(jigsawImage) ||
      ![width, height, pieceWidth, pieceHeight].every(value => Number.isFinite(value) && value > 0) || pieceWidth >= width || pieceHeight > height || initialX !== 0) {
    throw new Error('校钉验证图片无法读取，请刷新后重试。');
  }
  return { challengeId, originalImage, jigsawImage, width, height, pieceWidth, pieceHeight, initialX };
}

export default function XiaodingCaptcha({ session, verified, onVerified, onReset }) {
  const [challenge, setChallenge] = useState(null);
  const [position, setPosition] = useState(0);
  const [moved, setMoved] = useState(false);
  const [used, setUsed] = useState(false);
  const [error, setError] = useState('');
  const loading = session.pending === 'auth/captcha';
  const checking = session.pending === 'auth/captcha/check';
  const refresh = async () => {
    onReset(); setChallenge(null); setError(''); setMoved(false); setUsed(false); setPosition(0);
    const result = await session.run('auth/captcha', {});
    if (!result) return;
    try { setChallenge(readChallenge(result)); }
    catch (failure) { setError(failure.message); }
  };
  const verify = async () => {
    if (!challenge || !moved || used) return;
    setUsed(true); setError('');
    const result = await session.run('auth/captcha/check', { challengeId: challenge.challengeId, x: Math.round(position) });
    if (result?.verified === true) onVerified(challenge.challengeId);
    else if (result) setError('拼图验证未通过，请刷新图片后重试。');
  };
  return <div className="xiaoding-captcha">
    <div className="xiaoding-captcha-heading"><strong>安全验证</strong><button type="button" className="text-button" onClick={refresh} disabled={Boolean(session.pending)}><RefreshCw size={14}/>{loading ? '加载中…' : challenge || verified ? '刷新图片' : '加载验证图片'}</button></div>
    {verified ? <p className="xiaoding-captcha-verified" role="status"><CheckCircle2 size={17}/>验证已通过，可以登录</p> : challenge ? <>
      <div className="xiaoding-captcha-images" style={{ aspectRatio: `${challenge.width} / ${challenge.height}` }}>
        <img src={challenge.originalImage} className="xiaoding-captcha-background" alt="安全验证背景，请找到拼图缺口" draggable={false}/>
        <img src={challenge.jigsawImage} className="xiaoding-captcha-piece" alt="待移动的拼图" draggable={false} style={{ width: `${challenge.pieceWidth / challenge.width * 100}%`, height: `${challenge.pieceHeight / challenge.height * 100}%`, left: `${position / challenge.width * 100}%` }}/>
      </div>
      <label className="xiaoding-captcha-slider">拖动滑块，把拼图移入缺口<input type="range" aria-label="移动安全验证拼图" min={0} max={challenge.width - challenge.pieceWidth} step={1} value={position} disabled={Boolean(session.pending) || used} onChange={event => { setPosition(Number(event.target.value)); setMoved(true); }}/></label>
      <button type="button" className="secondary-button" disabled={Boolean(session.pending) || !moved || used} onClick={verify}>{checking ? '正在验证…' : used ? '请刷新图片重新验证' : '验证拼图位置'}</button>
    </> : <p className="life-note">加载校钉验证图片后，手动拖动拼图完成验证。</p>}
    {error ? <p className="life-error" role="alert">{error}</p> : null}
  </div>;
}
