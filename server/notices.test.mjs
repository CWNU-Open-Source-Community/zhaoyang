import test from 'node:test';
import assert from 'node:assert/strict';
import { createNoticeService, noticeDate, parseNotices, schoolUrl } from './notices.mjs';
import { startNoticesServer } from './notices-server.mjs';

const academic = { id: 'academic', name: '教务处', kind: 'academic', url: 'https://jwc.cwnu.edu.cn/index/tzgg.htm' };
const college = { id: 'jsj', name: '计算机学院', kind: 'college', url: 'https://jsj.cwnu.edu.cn/tzgg.htm' };
const row = (id = 1, date = '2026/11/02') => `<li id="line_1"><a href="../info/1137/${id}.htm" title="期中考试安排">期中考试…</a><span>${date}</span></li>`;

test('observed title/date structures preserve the full title, normalize dates and deduplicate', () => {
  const html = `<ul>${row()}${row()}<li id="line_2"><a title="v.Title" href="../info/1137/2.htm"><span>2026-10-20</span><em>学院公告正文标题</em></a></li></ul><a href="tzgg/182.htm">下页</a>`;
  const result = parseNotices(html, academic);
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].title, '期中考试安排');
  assert.equal(result.items[1].title, '学院公告正文标题');
  assert.equal(result.items[0].date, '2026-11-02');
  assert.equal(result.next, 'https://jwc.cwnu.edu.cn/index/tzgg/182.htm');
  assert.equal(noticeDate('2026年10月19日'), '2026-10-19');
  assert.equal(noticeDate('[2026-10-30]'), '2026-10-30');
  assert.equal(noticeDate('2026-02-30'), null);
});

test('college selectors pick the configured rows, titles and dates and follow only .htm pages', () => {
  const source = { ...college, selector: 'li[id^="line_u5_"]', titleSelector: 'p.color', dateSelector: 'a > span' };
  const html = `<ul>${row()}<li id="line_u5_1"><a href="info/1137/2.htm">
    <span>2026-11-03</span><p class="color">选课通知</p><p>详情</p></a></li></ul>
    <a href="other.html">下页</a><a href="list/2.htm?page=2">下页</a>`;
  const { items, next } = parseNotices(html, source);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, '选课通知');
  assert.equal(items[0].date, '2026-11-03');
  assert.equal(next, 'https://jsj.cwnu.edu.cn/list/2.htm?page=2');
});

test('split month/day and year, and dates outside anchors are supported', () => {
  const split = '<li id="line_1"><p class="time"><span>05-07</span>2026</p><a href="info/1137/1.htm">学院通知</a></li>';
  assert.equal(parseNotices(split, { ...college, dateSelector: 'p.time', dateFormat: 'month-day-year' }).items[0].date, '2026-05-07');
  assert.equal(parseNotices('<li id="line_1"><a href="info/1137/1.htm">学院通知</a>[2026-10-30]</li>', college).items[0].date, '2026-10-30');
});

test('an explicitly undated column never treats an event date in its summary as publication time', () => {
  const html = '<li id="line_1"><a href="info/1137/1.htm"><p>讲座公告</p><span>欢迎参加2026-11-01举办的讲座。</span></a></li>';
  const result = parseNotices(html, { ...college, dateFormat: 'none', titleSelector: 'a > p' });
  assert.equal(result.items[0].date, null);
  assert.equal(result.items[0].title, '讲座公告');
});

test('changed structures and partial unparseable rows fail instead of clearing the old list', () => {
  assert.throws(() => parseNotices('<html>登录</html>', academic));
  assert.throws(() => parseNotices(`<ul>${row()}${row(2, '11-02')}</ul>`, academic));
  assert.throws(() => parseNotices('<li id="line_1"><a href="https://evil.example/info/1137/1.htm">公告</a><span>2026-11-02</span></li>', academic));
});

test('source URLs and links reject arbitrary sites, credentials, ports and non-web schemes', () => {
  for (const value of ['file:///etc/passwd', 'https://cwnu.edu.cn.evil.test', 'https://x@jwc.cwnu.edu.cn', 'https://jwc.cwnu.edu.cn:8443', 'http://127.0.0.1', 'javascript:alert(1)']) assert.equal(schoolUrl(value), null);
  assert.equal(schoolUrl('../info/1137/1.htm', academic.url).href, 'https://jwc.cwnu.edu.cn/info/1137/1.htm');
});

test('cache coalesces concurrent requests and preserves source history after a failed refresh', async () => {
  let time = Date.UTC(2026, 10, 2), reads = 0, fail = false;
  const service = createNoticeService({ sources: [academic, college], now: () => time, read: async url => {
    reads++; if (fail) throw new Error('学校网站连接失败');
    await Promise.resolve(); return { html: row(url.includes('gsgg') ? 2 : 1), url };
  } });
  const [first, parallel] = await Promise.all([service.list('jsj'), service.list('jsj')]);
  assert.equal(reads, 3);
  assert.equal(first.items.length, 3);
  assert.deepEqual(first, parallel);
  await service.list('jsj', true); assert.equal(reads, 3);
  time += 31_000; fail = true;
  const stale = await service.list('jsj', true);
  assert.equal(reads, 6);
  assert.deepEqual(stale.items, first.items);
  assert.ok(stale.sources.every(source => source.state === 'stale'));
  assert.equal(stale.updatedAt, first.updatedAt);
  const academicOnly = await service.list();
  assert.ok(academicOnly.items.every(item => item.kind === 'academic'));
  await assert.rejects(service.list('not-a-college'), { status: 400 });
});

test('two recent pages are followed using actual next links', async () => {
  const calls = [];
  const service = createNoticeService({ sources: [academic], read: async url => {
    calls.push(url);
    return { url, html: `${row(url.includes('/182.htm') ? 2 : 1)}<a href="tzgg/182.htm">下一页</a>` };
  } });
  const result = await service.list();
  assert.equal(calls.length, 4);
  assert.equal(result.items.length, 2);
});

test('HTTP API permits the local demo, rejects foreign origins and arbitrary URL input', async t => {
  const server = await startNoticesServer({ port: 0, service: { sources: () => [academic], list: async () => ({ items: [], sources: [] }) } });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api/notices`;
  const good = await fetch(`${base}/sources`, { headers: { Origin: 'http://127.0.0.1:5178' } });
  assert.equal(good.status, 200);
  assert.equal(good.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5178');
  assert.equal((await fetch(base, { headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await fetch(`${base}?url=https://evil.example`)).status, 400);
  assert.equal((await fetch(base, { method: 'POST' })).status, 405);
});
