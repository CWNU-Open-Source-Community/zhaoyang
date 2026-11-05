import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeNoticeSnapshot, officialNoticeUrl, readNoticeCache, requestNotices, validateNoticeSnapshot, validateNoticeSources, writeNoticeCache } from './useNotices.js';

const source = (id, state = 'ready', updatedAt = '2026-11-02T01:00:00Z') => ({ id, name: id === 'jwc' ? '测试教务处' : `测试学院${id}`, url: `https://${id === 'jwc' ? 'jwc' : 'college'}.cwnu.edu.cn/notices.htm`, state, updatedAt, message: state === 'error' ? '测试读取失败' : '' });
const item = (id, sourceId, kind = 'college', date = '2026-11-02') => ({ id, sourceId, source: sourceId === 'jwc' ? '测试教务处' : `测试学院${sourceId}`, kind, title: `测试公告 ${id}`, url: `https://jwc.cwnu.edu.cn/info/1000/${id}.htm`, date });
const snapshot = () => ({ items: [item('academic-one', 'jwc', 'academic'), item('college-one', 'college-a')], sources: [source('jwc'), source('college-a')], updatedAt: '2026-11-02T01:00:00Z' });
function memoryStorage() { const values = new Map(); return { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) }; }

test('notice links accept school HTTP/HTTPS pages and reject outside or privileged URLs', () => {
  assert.equal(officialNoticeUrl('https://jwc.cwnu.edu.cn/info/1.htm'), 'https://jwc.cwnu.edu.cn/info/1.htm');
  assert.equal(officialNoticeUrl('http://college.cwnu.edu.cn/a.htm'), 'http://college.cwnu.edu.cn/a.htm');
  for (const url of ['javascript:alert(1)', 'https://cwnu.edu.cn.evil.example/a', 'https://u:p@jwc.cwnu.edu.cn/a', 'https://jwc.cwnu.edu.cn:8443/a', 'file:///a', 'https://elsewhere.example/a']) assert.equal(officialNoticeUrl(url), null, url);
});

test('source catalogue supports disabled colleges without inventing their notice URL', () => {
  const sources = validateNoticeSources({ sources: [{ id: 'jwc', name: '测试教务处', kind: 'academic', url: 'https://jwc.cwnu.edu.cn/notices.htm', homepage: 'https://jwc.cwnu.edu.cn/', available: true }, { id: 'unavailable', name: '测试不可用学院', kind: 'college', url: '', homepage: 'https://college.cwnu.edu.cn/', available: false }] });
  assert.equal(sources[1].available, false);
  assert.equal(sources[1].url, null);
  assert.throws(() => validateNoticeSources({ sources: [{ ...sources[0], url: 'https://outside.example/' }] }));
});

test('snapshot validation rejects mismatched colleges, duplicate IDs, invalid dates and unsafe original links', () => {
  assert.equal(validateNoticeSnapshot(snapshot(), 'college-a').items.length, 2);
  assert.throws(() => validateNoticeSnapshot(snapshot(), 'college-b'));
  assert.throws(() => validateNoticeSnapshot(snapshot(), ''));
  for (const mutate of [
    data => { data.items[0].url = 'javascript:alert(1)'; },
    data => { data.items[0].date = '2026-02-30'; },
    data => { data.items[1].id = data.items[0].id; },
    data => { data.items[0].sourceId = 'not-in-response'; },
  ]) { const data = snapshot(); mutate(data); assert.throws(() => validateNoticeSnapshot(data, 'college-a')); }
});

test('notices without a publication date retain null and sort after dated notices', () => {
  const input = snapshot(); input.items.unshift(item('no-publication-date', 'college-a', 'college', null));
  const result = validateNoticeSnapshot(input, 'college-a');
  assert.equal(result.items.at(-1).id, 'no-publication-date');
  assert.equal(result.items.at(-1).date, null);
  const merged = mergeNoticeSnapshot({ ...input, sources: [source('jwc', 'error', null), source('college-a')] }, snapshot(), 'college-a');
  assert.equal(merged.items.at(-1).date, null);
});

test('one failing source preserves its cached notices while the ready source replaces its records', () => {
  const previous = snapshot();
  const next = { items: [item('academic-new', 'jwc', 'academic')], sources: [source('jwc', 'ready', '2026-11-02T02:00:00Z'), source('college-a', 'error', null)], updatedAt: '2026-11-02T02:00:00Z' };
  const merged = mergeNoticeSnapshot(next, previous, 'college-a');
  assert.deepEqual(merged.items.map(entry => entry.id).sort(), ['academic-new', 'college-one']);
  assert.equal(merged.sources.find(entry => entry.id === 'college-a').state, 'stale');
  assert.equal(merged.sources.find(entry => entry.id === 'college-a').updatedAt, '2026-11-02T01:00:00.000Z');
  assert.equal(previous.items[0].id, 'academic-one');
  const emptyReady = mergeNoticeSnapshot({ ...next, sources: [source('jwc'), source('college-a')] }, previous, 'college-a');
  assert.deepEqual(emptyReady.items.map(entry => entry.id), ['academic-new'], 'a successful empty response removes old records');
});

test('college caches remain isolated and a new college may reuse only cached academic notices', () => {
  const storage = memoryStorage();
  writeNoticeCache(storage, 'college-a', validateNoticeSnapshot(snapshot(), 'college-a'));
  assert.equal(readNoticeCache(storage, 'college-a').items.length, 2);
  assert.deepEqual(readNoticeCache(storage, 'college-b').items.map(entry => entry.id), ['academic-one']);
  const other = { items: [item('college-b-one', 'college-b')], sources: [source('college-b')], updatedAt: '2026-11-02T03:00:00Z' };
  writeNoticeCache(storage, 'college-b', validateNoticeSnapshot(other, 'college-b'));
  assert.equal(readNoticeCache(storage, 'college-a').items.find(entry => entry.kind === 'college').sourceId, 'college-a');
  assert.equal(readNoticeCache(storage, 'college-b').items.find(entry => entry.kind === 'college').sourceId, 'college-b');
});

test('notice requests encode selected college and refresh without sending login credentials', async t => {
  let request;
  t.mock.method(globalThis, 'fetch', async (url, options) => { request = { url: new URL(url), options }; return new Response(JSON.stringify(snapshot()), { status: 200, headers: { 'Content-Type': 'application/json' } }); });
  const result = await requestNotices('college-a', true, new AbortController().signal);
  assert.equal(request.url.origin, 'http://127.0.0.1:5180');
  assert.equal(request.url.pathname, '/api/notices');
  assert.equal(request.url.searchParams.get('college'), 'college-a');
  assert.equal(request.url.searchParams.get('refresh'), '1');
  assert.equal(request.options.credentials, 'omit');
  assert.deepEqual(request.options.headers, { Accept: 'application/json' });
  assert.equal(result.items.length, 2);
  await assert.rejects(requestNotices('college-b', false, new AbortController().signal), /数据无效/);
});

test('HTTP and network failures reject instead of becoming an empty successful list', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 503 }));
  await assert.rejects(requestNotices('', false, new AbortController().signal), /暂时无法更新/);
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('fictional offline'); });
  await assert.rejects(requestNotices('', false, new AbortController().signal), /fictional offline/);
});
