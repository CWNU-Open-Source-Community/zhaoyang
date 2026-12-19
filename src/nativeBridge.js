// The interface exists only in the packaged, trusted Android assets WebView.
export const isNativeApp = () => typeof globalThis.window?.ChaoyangNative?.postMessage === 'function';

const listeners = new Set();
const pending = new Map();
let sequence = 0;
let state = {};
let reading = null;
let installed = false;

function publish(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  state = value;
  listeners.forEach(listener => listener());
}

function receive(input) {
  let message;
  try { message = typeof input === 'string' ? JSON.parse(input) : input; } catch { return; }
  if (!message || typeof message !== 'object') return;
  if (message.event === 'state') { publish(message.data); return; }
  const job = pending.get(String(message.id));
  if (!job) return;
  pending.delete(String(message.id));
  clearTimeout(job.timer);
  job.cleanup();
  if (message.ok === true) job.resolve(message.result);
  else job.reject(Object.assign(new Error(typeof message.error === 'string' ? message.error : message.error?.message || '操作未完成，请重试。'), { hostRejected: true }));
}

function install() {
  if (installed || !isNativeApp()) return;
  installed = true;
  window.__chaoyangNativeReceive = receive;
  window.addEventListener('chaoyang-native-message', event => receive(event.detail));
}

export function nativeRequest(method, params = {}, signal) {
  if (!isNativeApp()) return Promise.reject(new Error('请在朝阳 Android 应用中打开。'));
  if (signal?.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  install();
  return new Promise((resolve, reject) => {
    const id = String(++sequence);
    const cleanup = () => signal?.removeEventListener('abort', abort);
    const abort = () => { const job = pending.get(id); if (!job) return; clearTimeout(job.timer); pending.delete(id); cleanup(); reject(new DOMException('Aborted', 'AbortError')); };
    const timer = setTimeout(() => { pending.delete(id); cleanup(); reject(new Error('操作等待超时，请重试。')); }, 30000);
    pending.set(id, { resolve, reject, timer, cleanup });
    signal?.addEventListener('abort', abort, { once: true });
    try { window.ChaoyangNative.postMessage(JSON.stringify({ id, method, params })); }
    catch (error) { clearTimeout(timer); pending.delete(id); cleanup(); reject(error); }
  });
}

export function refreshNativeState() {
  if (!reading) reading = nativeRequest('getState').then(value => { publish(value); return value; }).finally(() => { reading = null; });
  return reading;
}

export function subscribeNativeState(listener) {
  install();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getNativeState = () => state;

export async function nativeAction(method, params = {}) {
  const result = await nativeRequest(method, params);
  await refreshNativeState();
  return result;
}

export async function clearNativeRecords(method, afterCommit) {
  async function reconcile() {
    const snapshot = await refreshNativeState();
    const key = method === 'clearTimetable' ? 'timetable' : 'learning';
    if (snapshot?.[key + 'Loading']) throw new Error('本机仍在处理，请稍后再刷新核对。');
    if (snapshot?.[key] === undefined) throw new Error('未能读取本机记录，请稍后再刷新核对。');
  }
  const unknown = () => Object.assign(new Error('未收到本机清除结果。仅刷新并核对记录，不会再次发送清除。'), { reconcile });
  let result;
  try { result = await nativeRequest(method); }
  catch (error) { if (error.hostRejected) throw error; throw unknown(); }
  if (result?.cleared !== true) throw unknown();
  // From here the database delete is committed. Never surface a later
  // refresh/preference failure as a reason to issue a second delete.
  let needsCleanup = Boolean(afterCommit);
  async function finish() {
    if (needsCleanup) { afterCommit(); needsCleanup = false; }
    await refreshNativeState();
  }
  try { await finish(); return null; }
  catch { return finish; }
}
