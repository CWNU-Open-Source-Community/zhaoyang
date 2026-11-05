import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectPage, allowsPage } from '../../learning/collector.js';

const listUrl = 'https://mooc1.chaoxing.com/mooc2/work/list?courseId=101&classId=201&cpi=301&enc=synthetic';
const context = { courseId: '101', classId: '201', accountKey: '301', name: '合成测试课程' };
function fixture({ total = '4/6', count = 6, paged = false, status = '0', emptyText = '', changeUrl = u => u } = {}) {
  const fields = { courseId: '101', classId: '201', cpi: '301', status };
  const items = Array.from({ length: count }, (_, i) => ({
    getAttribute: () => changeUrl(`https://mooc1.chaoxing.com/mooc-ans/mooc2/work/task?courseId=101&classId=201&cpi=301&workId=${i + 1}&answerId=${i + 10}&enc=synthetic`),
    querySelector: selector => ({ textContent: selector === 'p.status' ? i < 4 ? '待批阅' : '未交' : `合成作业 ${i + 1}` }),
  }));
  return { location: { href: listUrl }, document: { readyState: 'complete',
    querySelector: selector => selector === '.task-list' ? { textContent: emptyText, querySelector: key => ({ value: fields[key.slice(1)] }) } :
      selector === '#page' ? { children: paged ? [{}] : [], textContent: paged ? '1 2' : '' } : null,
    querySelectorAll: selector => selector === '.bottomList > ul > li[data]' ? items : selector === '.work-progress-box > span' && total ? [{ textContent: total }] : [],
  } };
}

test('reads six list records, preserves exact status, omits unavailable deadline', () => {
  const result = inspectPage(context, fixture());
  assert.equal(result.state, 'ready');
  const course = result.data.courses[0];
  assert.equal(course.complete, true);
  assert.equal(course.name, context.name);
  assert.equal(course.tasks.length, 6);
  assert.equal(course.tasks.filter(t => t.statusText === '待批阅').length, 4);
  assert.equal(course.tasks.filter(t => t.statusText === '未交').length, 2);
  assert.ok(course.tasks.every(t => t.deadline === null));
});

test('requires full all-status list and rejects pagination or count mismatch', () => {
  assert.equal(inspectPage(context, fixture({ paged: true })).state, 'error');
  assert.equal(inspectPage(context, fixture({ count: 5 })).state, 'error');
  assert.equal(inspectPage(context, fixture({ status: '1' })).state, 'error');
  assert.equal(inspectPage(context, fixture({ total: '', count: 6 })).state, 'error');
});

test('loading empty DOM cannot replace an old list; explicit empty can', () => {
  assert.equal(inspectPage(context, fixture({ count: 0, total: '' })).state, 'waiting');
  assert.equal(inspectPage(context, fixture({ count: 0, total: '0/0' })).state, 'waiting');
  const result = inspectPage(context, fixture({ count: 0, total: '0/0', emptyText: '暂无作业' }));
  assert.equal(result.state, 'ready');
  assert.equal(result.data.courses[0].tasks.length, 0);
});

test('binds course account and actual task URL, rejects ambiguous opaque link fields', () => {
  assert.equal(inspectPage({ ...context, accountKey: 'other' }, fixture()).state, 'error');
  for (const changeUrl of [u => u.replace('courseId=101', 'courseId=999'), u => u + '#fragment', u => u + '#', u => u + '&enc=duplicate',
    u => u.replace('&answerId=', '&ignored='), u => u.replace('https:', 'http:'), u => u.replace('mooc1.chaoxing.com', 'evil.test')]) {
    assert.equal(inspectPage(context, fixture({ changeUrl })).state, 'error');
  }
});

test('captures only verified pages and carries homepage title into same-course list navigation', () => {
  assert.equal(allowsPage(listUrl), true);
  assert.equal(allowsPage(listUrl.replace('/mooc2/work/list', '/mooc-ans/mooc2/work/task')), false);
  assert.equal(allowsPage('https://mooc1.chaoxing.com.evil.test/mooc2/work/list'), false);
  const env = { location: { href: 'https://mooc2-ans.chaoxing.com/mooc2-ans/mycourse/stu?courseid=101&clazzid=201&cpi=301' },
    document: { readyState: 'complete', title: '合成课程标题', querySelector: () => ({ getAttribute: () => listUrl }) } };
  const result = inspectPage(null, env);
  assert.equal(result.state, 'context');
  assert.equal(result.data.name, '合成课程标题');
  assert.equal(result.data.workListUrl, listUrl);
});

test('automatic directory uses actual verified anchors and binds DOM identifiers', () => {
  const link = 'https://mooc1-1.chaoxing.com/mooc-ans/visit/stucoursemiddle?courseid=101&clazzid=201&cpi=301&vc=1&ismooc2=1&v=2';
  const item = { id: 'course_101_201', getAttribute: key => ({ courseid: '101', clazzid: '201', personid: '301' })[key],
    getClientRects: () => [{}], querySelector: () => ({ getAttribute: () => link }) };
  const env = { location: { href: 'https://mooc1-1.chaoxing.com/visit/interaction' }, document: { readyState: 'complete', querySelector: () => ({ querySelectorAll: () => [item] }) } };
  const result = inspectPage(null, env, {});
  assert.equal(result.state, 'directory');
  assert.equal(result.data.courses[0].url, link);
  item.id = 'course_999_201';
  assert.equal(inspectPage(null, env, {}).state, 'error');
});

test('preview reads only verified time header and preserves text without inventing a year', () => {
  const env = { location: { href: 'https://mooc1.chaoxing.com/mooc-ans/mooc2/work/preview?courseId=101&classId=201&cpi=301&workId=1&enc=synthetic' },
    document: { readyState: 'complete', querySelector: () => ({ textContent: '合成作业 1' }), querySelectorAll: () => [
      { textContent: '作答时间:10-25 15:48至10-29 15:49', querySelectorAll: () => [{ textContent: '10-25 15:48' }, { textContent: '10-29 15:49' }] },
    ] } };
  const result = inspectPage({ ...context, workId: '1', title: '合成作业 1' }, env);
  assert.equal(result.state, 'metadata');
  assert.equal(result.data.deadlineText, '10-29 15:49');
  assert.equal(result.data.timeText, '作答时间:10-25 15:48至10-29 15:49');
  assert.equal(inspectPage({ ...context, workId: 'other', title: '合成作业 1' }, env).state, 'error');
  assert.equal(inspectPage({ ...context, workId: '1', title: '不同作业' }, env).data.deadlineText, null);
});
