import { useCallback, useEffect, useRef, useState } from 'react';
import { isNativeApp, nativeRequest } from './nativeBridge.js';

const API = (import.meta.env?.VITE_NOTICES_API || 'http://127.0.0.1:5180/api/notices').replace(/\/$/, '');
const SELECTION_KEY = 'cwnu-notices-college-v1';
const SOURCES_KEY = 'cwnu-notices-sources-v1';
const cacheKey = collegeId => `cwnu-notices-cache-v1:${encodeURIComponent(collegeId || 'academic')}`;
const text = (value, max = 300) => typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\u0000-\u001f]/.test(value);
const fail = () => { throw new Error('公告服务返回的数据无效，请稍后重试。'); };
const dateOrder = (a, b) => (b.date || '').localeCompare(a.date || '');
const stamp = value => {
  if (value === null || value === undefined) return null;
  const time = typeof value === 'number' ? value : typeof value === 'string' ? Date.parse(value) : NaN;
  if (!Number.isFinite(time) || time <= 0) return fail();
  return new Date(time).toISOString();
};

export function officialNoticeUrl(value) {
  try {
    const url = new URL(value);
    return typeof value === 'string' && value.length <= 3000 && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.port && (url.hostname === 'cwnu.edu.cn' || url.hostname.endsWith('.cwnu.edu.cn')) ? url.href : null;
  } catch { return null; }
}

export function validateNoticeSources(input) {
  if (!Array.isArray(input?.sources) || input.sources.length > 100) return fail();
  const ids = new Set();
  return input.sources.map(source => {
    const url = officialNoticeUrl(source.url);
    const homepage = officialNoticeUrl(source.homepage);
    if (!text(source.id, 100) || ids.has(source.id) || !text(source.name, 150) || !['academic', 'college'].includes(source.kind) || typeof source.available !== 'boolean' || source.available && !url || !homepage) return fail();
    ids.add(source.id);
    return { id: source.id, name: source.name, kind: source.kind, url, homepage, available: source.available };
  });
}

export function validateNoticeItem(item) {
  if (!item || typeof item !== 'object') return fail();
  const url = officialNoticeUrl(item.url);
  const validDate = item.date === null || /^\d{4}-\d{2}-\d{2}$/.test(item.date || '') && Number.isFinite(Date.parse(item.date + 'T00:00:00Z')) && new Date(item.date + 'T00:00:00Z').toISOString().slice(0, 10) === item.date;
  if (!text(item.id, 500) || !text(item.title, 1000) || !url || !text(item.sourceId, 100) || !text(item.source, 150) || !['academic', 'college'].includes(item.kind) || !validDate) return fail();
  return { id: item.id, title: item.title.trim(), url, date: item.date, sourceId: item.sourceId, source: item.source, kind: item.kind };
}

export function validateNoticeSnapshot(input, collegeId = '') {
  if (!Array.isArray(input?.items) || input.items.length > 5000 || !Array.isArray(input.sources) || input.sources.length > 10) return fail();
  const itemIds = new Set();
  const items = input.items.map(item => {
    const clean = validateNoticeItem(item);
    if (itemIds.has(clean.id) || clean.kind === 'college' && clean.sourceId !== collegeId) return fail();
    itemIds.add(clean.id);
    return clean;
  });
  const sourceIds = new Set();
  const sources = input.sources.map(source => {
    const url = officialNoticeUrl(source.url);
    if (!text(source.id, 100) || sourceIds.has(source.id) || !text(source.name, 150) || !url || !['ready', 'stale', 'error'].includes(source.state) || source.message != null && (typeof source.message !== 'string' || source.message.length > 500)) return fail();
    sourceIds.add(source.id);
    return { id: source.id, name: source.name, url, state: source.state, updatedAt: stamp(source.updatedAt), message: source.message || '' };
  });
  if (items.some(item => !sourceIds.has(item.sourceId))) return fail();
  return { items: items.sort(dateOrder), sources, updatedAt: stamp(input.updatedAt) };
}

export function mergeNoticeSnapshot(incoming, previous, collegeId = '') {
  const next = validateNoticeSnapshot(incoming, collegeId);
  if (!previous) return next;
  const old = validateNoticeSnapshot(previous, collegeId);
  const items = [];
  const sources = next.sources.map(source => {
    const freshItems = next.items.filter(item => item.sourceId === source.id);
    const oldItems = old.items.filter(item => item.sourceId === source.id);
    const oldSource = old.sources.find(saved => saved.id === source.id);
    if (source.state === 'ready') { items.push(...freshItems); return source; }
    const useOld = oldItems.length && (!freshItems.length || (oldSource?.updatedAt || '') > (source.updatedAt || ''));
    const retained = useOld ? oldItems : freshItems;
    items.push(...retained);
    return { ...source, state: retained.length ? 'stale' : source.state, updatedAt: useOld ? oldSource?.updatedAt || null : source.updatedAt };
  });
  const updates = sources.map(source => source.updatedAt).filter(Boolean).sort();
  return { items: items.sort(dateOrder), sources, updatedAt: updates.at(-1) || (sources.some(source => source.state === 'ready') ? next.updatedAt : old.updatedAt) };
}

export function readNoticeCache(storage, collegeId = '') {
  try {
    const cached = JSON.parse(storage.getItem(cacheKey(collegeId)));
    if (cached?.collegeId === collegeId) return validateNoticeSnapshot(cached.snapshot, collegeId);
  } catch { /* A corrupt entry cannot be used for another college. */ }
  return collegeId ? readNoticeCache(storage, '') : null;
}

export function writeNoticeCache(storage, collegeId, snapshot) {
  storage.setItem(cacheKey(collegeId), JSON.stringify({ collegeId, snapshot }));
  if (collegeId) {
    const sources = snapshot.sources.filter(source => source.id !== collegeId);
    const updates = sources.map(source => source.updatedAt).filter(Boolean).sort();
    const academic = { items: snapshot.items.filter(item => item.kind === 'academic'), sources, updatedAt: updates.at(-1) || null };
    storage.setItem(cacheKey(''), JSON.stringify({ collegeId: '', snapshot: academic }));
  }
}

async function requestJson(url, signal) {
  const response = await fetch(url, { signal, credentials: 'omit', cache: 'no-store', headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error('公告暂时无法更新，请稍后重试。');
  return response.json();
}

export async function requestNotices(collegeId, refresh, signal) {
  if (isNativeApp()) return validateNoticeSnapshot(await nativeRequest('getNotices', { collegeId, refresh }, signal), collegeId);
  const url = new URL(API, globalThis.location?.href || 'http://127.0.0.1:5178/');
  if (collegeId) url.searchParams.set('college', collegeId);
  if (refresh) url.searchParams.set('refresh', '1');
  return validateNoticeSnapshot(await requestJson(url.href, signal), collegeId);
}

function readSelection() { try { const value = localStorage.getItem(SELECTION_KEY); return value && text(value, 100) ? value : ''; } catch { return ''; } }
function readSources() { try { return validateNoticeSources(JSON.parse(localStorage.getItem(SOURCES_KEY))); } catch { return []; } }

export default function useNotices() {
  const [collegeId, setCollegeId] = useState(readSelection);
  // A tab change unmounts Notices but should not discard the user's search.
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('all');
  const [filter, setFilter] = useState('全部');
  const [catalogue, setCatalogue] = useState(readSources);
  const [sourcesPending, setSourcesPending] = useState(false);
  const [sourcesError, setSourcesError] = useState('');
  const [data, setData] = useState(() => ({ collegeId, snapshot: readNoticeCache(localStorage, collegeId) }));
  const [requestState, setRequestState] = useState({ collegeId, pending: false, error: '' });
  const current = useRef(data);
  const active = useRef(null);
  const sequence = useRef(0);
  const sourceRequest = useRef(null);

  const loadSources = useCallback(async () => {
    sourceRequest.current?.abort();
    const controller = new AbortController(); sourceRequest.current = controller;
    setSourcesPending(true); setSourcesError('');
    try {
      const sources = validateNoticeSources(await (isNativeApp() ? nativeRequest('getNoticeSources', {}, controller.signal) : requestJson(API + '/sources', controller.signal)));
      if (controller.signal.aborted) return;
      setCatalogue(sources);
      try { localStorage.setItem(SOURCES_KEY, JSON.stringify({ sources })); } catch { /* The live catalogue remains available. */ }
    } catch { if (!controller.signal.aborted) setSourcesError('学院列表暂时无法更新，请稍后重试。'); }
    finally { if (!controller.signal.aborted) setSourcesPending(false); }
  }, []);

  const refresh = useCallback(async (force = true) => {
    active.current?.abort();
    const controller = new AbortController(); active.current = controller;
    const id = ++sequence.current;
    setRequestState({ collegeId, pending: true, error: '' });
    try {
      const incoming = await requestNotices(collegeId, force, controller.signal);
      if (controller.signal.aborted || id !== sequence.current) return;
      const previous = current.current.collegeId === collegeId ? current.current.snapshot : null;
      const snapshot = mergeNoticeSnapshot(incoming, previous, collegeId);
      const next = { collegeId, snapshot };
      current.current = next; setData(next);
      let error = '';
      try { writeNoticeCache(localStorage, collegeId, snapshot); } catch { error = '公告已更新，但本机缓存未能保存。'; }
      setRequestState({ collegeId, pending: false, error });
    } catch {
      if (controller.signal.aborted || id !== sequence.current) return;
      const saved = current.current.collegeId === collegeId && current.current.snapshot;
      setRequestState({ collegeId, pending: false, error: saved ? '公告暂时无法更新，显示上次保存的内容。' : '公告暂时无法读取，请稍后重试。' });
    }
  }, [collegeId]);

  useEffect(() => { loadSources(); return () => sourceRequest.current?.abort(); }, [loadSources]);
  useEffect(() => {
    const next = { collegeId, snapshot: readNoticeCache(localStorage, collegeId) };
    current.current = next; setData(next); refresh(false);
    return () => { sequence.current += 1; active.current?.abort(); };
  }, [collegeId, refresh]);

  const selectCollege = (id, filterAfterSelection = false) => {
    if (id && !catalogue.some(source => source.id === id && source.kind === 'college' && source.available)) throw new Error('该学院暂不可用，请选择其他学院。');
    try { localStorage.setItem(SELECTION_KEY, id); } catch { throw new Error('学院选择未能保存在本机，请释放存储空间后重试。'); }
    if (id && filterAfterSelection) setSource('college');
    else if (!id && source === 'college') setSource('academic');
    setCollegeId(id);
  };
  return { view: { query, setQuery, source, setSource, filter, setFilter }, collegeId, catalogue, sourcesPending, sourcesError, loadSources, selectCollege, snapshot: data.collegeId === collegeId ? data.snapshot : null, pending: requestState.collegeId === collegeId && requestState.pending, error: requestState.collegeId === collegeId ? requestState.error : '', refresh };
}
