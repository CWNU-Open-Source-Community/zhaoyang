import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, ScanLine, Square } from 'lucide-react';
import { useIsPresent } from 'motion/react';

let decoder;
function loadDecoder() {
  decoder ||= import('jsqr').then(module => module.default);
  return decoder;
}

function readFrame(source, width, height, decode, maxSize = 1600) {
  const ratio = Math.min(1, maxSize / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  return decode(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'attemptBoth' })?.data;
}

async function readPhoto(file) {
  if ('createImageBitmap' in window) return createImageBitmap(file);
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function LifeScanner({ onRecognized }) {
  const isPresent = useIsPresent();
  const [camera, setCamera] = useState('idle');
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [error, setError] = useState('');
  const [manual, setManual] = useState('');
  const video = useRef(null);
  const fileInput = useRef(null);
  const stream = useRef(null);
  const frame = useRef(null);
  const generation = useRef(0);
  const onResult = useRef(onRecognized);
  onResult.current = onRecognized;

  const stop = useCallback(() => {
    generation.current += 1;
    cancelAnimationFrame(frame.current);
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);
  const stopCamera = useCallback(() => { stop(); setCamera('idle'); setReadingPhoto(false); }, [stop]);
  useEffect(() => { if (!isPresent) stopCamera(); }, [isPresent, stopCamera]);

  useEffect(() => {
    const onHidden = () => { if (document.hidden) stopCamera(); };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', stopCamera);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', stopCamera);
    };
  }, [stop, stopCamera]);

  useEffect(() => {
    if (camera !== 'active') return;
    const session = generation.current;
    let lastRead = 0;
    const start = async () => {
      try {
        const element = video.current;
        element.srcObject = stream.current;
        const [decode] = await Promise.all([loadDecoder(), element.play()]);
        if (generation.current !== session) return;
        const scan = time => {
          if (generation.current !== session) return;
          if (time - lastRead > 300 && element.readyState >= 2 && element.videoWidth) {
            lastRead = time;
            let value;
            try { value = readFrame(element, element.videoWidth, element.videoHeight, decode, 960); }
            catch { stopCamera(); setError('相机画面无法识别，请重新扫码或从相册识别。'); return; }
            if (value) {
              stopCamera();
              try { onResult.current(value); } catch (failure) { setError(failure.message); }
              return;
            }
          }
          frame.current = requestAnimationFrame(scan);
        };
        frame.current = requestAnimationFrame(scan);
      } catch {
        if (generation.current !== session) return;
        stopCamera();
        setError('相机画面无法读取，请重试或从相册识别。');
      }
    };
    start();
    return () => cancelAnimationFrame(frame.current);
  }, [camera, stopCamera]);

  const startCamera = async () => {
    stop(); setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('当前浏览器无法使用相机，可从相册选择设备码。');
      return;
    }
    const session = generation.current;
    setCamera('requesting');
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (generation.current !== session) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media;
      setCamera('active');
    } catch (failure) {
      if (generation.current !== session) return;
      setCamera('idle');
      setError(failure.name === 'NotAllowedError' ? '相机权限未开启，可在浏览器设置中允许，或从相册识别。' : '相机暂时无法使用，请重试或从相册识别。');
    }
  };

  const choosePhoto = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    stopCamera(); setError('');
    if (file.size > 20 * 1024 * 1024) { setError('图片大于 20 MB，请裁剪设备二维码后再试。'); return; }
    const session = generation.current;
    setReadingPhoto(true);
    let photo;
    try {
      const [decode, source] = await Promise.all([loadDecoder(), readPhoto(file)]);
      photo = source;
      if (generation.current !== session) return;
      const value = readFrame(photo, photo.width, photo.height, decode);
      if (!value) throw new Error('未找到清晰的二维码，请裁剪二维码区域或重新拍摄。');
      onResult.current(value);
    } catch (failure) {
      if (generation.current === session) setError(/[\u4e00-\u9fff]/.test(failure.message) ? failure.message : '图片无法读取，请选择另一张图片。');
    } finally {
      photo?.close?.();
      if (generation.current === session) setReadingPhoto(false);
    }
  };

  return <div className="life-scanner">
    <div className={`life-viewfinder ${camera === 'active' ? 'is-active' : ''}`}>
      <video ref={video} muted playsInline aria-label="设备二维码相机画面" hidden={camera !== 'active'}/>
      {camera !== 'active' ? <div className="life-scan-placeholder"><ScanLine size={60} strokeWidth={1}/><strong>{camera === 'requesting' ? '等待相机权限' : '对准机器上的二维码'}</strong><span>海乐生活 · 校钉</span></div> : <span className="life-scan-reticle" aria-hidden="true"/>}
    </div>
    {camera === 'idle' ? <button className="primary-button" onClick={startCamera} disabled={readingPhoto}><Camera size={18}/>打开相机扫码</button> : <button className="secondary-button" onClick={stopCamera}><Square size={15}/>{camera === 'requesting' ? '取消打开相机' : '停止扫码'}</button>}
    <button className="secondary-button life-photo-button" disabled={readingPhoto || camera === 'requesting'} onClick={() => fileInput.current?.click()}><ImagePlus size={18}/>{readingPhoto ? '正在识别图片…' : '从相册识别'}</button>
    <input ref={fileInput} type="file" accept="image/*" hidden onChange={choosePhoto} aria-label="选择设备二维码图片"/>
    <p className="life-note">照片仅在本机识别，不会上传。</p>
    {error ? <p className="life-error" role="alert">{error}</p> : null}
    <details className="life-manual" onToggle={event => { if (event.currentTarget.open) stopCamera(); }}><summary>无法扫码？粘贴二维码内容</summary><form onSubmit={event => {
      event.preventDefault(); setError('');
      try { onResult.current(manual); } catch (failure) { setError(failure.message); }
    }}><label className="field-label">二维码内容<textarea value={manual} onChange={event => setManual(event.target.value)} rows={3} maxLength={2048} placeholder="粘贴从设备二维码中复制的内容" autoCapitalize="off" spellCheck={false}/></label><button className="secondary-button" disabled={!manual.trim()}>识别设备</button></form></details>
  </div>;
}
