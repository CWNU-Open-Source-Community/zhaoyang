import test from 'node:test';
import assert from 'node:assert/strict';
import { learningCourseKey, learningDeadlineInfo, learningSummary, learningTasks, mergeLearningImport, validateLearning } from './learning.mjs';
import { MAX_LEARNING_FILE_BYTES, readLearningFile, readLearningText } from '../src/useLearning.js';

// All IDs, names and signed-link values below are fictional test data.
function fixture() {
  const accountKey = 'fictional-cpi';
  const makeTask = (courseId, classId, id, statusText, deadline = null) => ({ id, title: '同名测试作业', statusText, deadline, url: 'https://mooc1.chaoxing.com/mooc-ans/mooc2/work/task?' + new URLSearchParams({ courseId, classId, cpi: accountKey, workId: id, answerId: 'fictional-answer', enc: 'fictional-signed-value' }) });
  return { schemaVersion: 1, source: 'chaoxing', accountKey, collectedAt: '2026-11-02T10:00:00Z', courses: [
    { id: 'course-a', classId: 'class-a', name: 'A测试课程', complete: true, tasks: [makeTask('course-a', 'class-a', 'work-1', '未交'), makeTask('course-a', 'class-a', 'work-2', '待批阅', '2026-11-04T08:00:00+08:00'), makeTask('course-a', 'class-a', 'work-3', '状态待核对')] },
    { id: 'course-b', classId: 'class-b', name: 'B测试课程', complete: false, tasks: [makeTask('course-b', 'class-b', 'work-1', '未交', '2026-11-03T08:00:00+08:00')] },
  ] };
}

test('learning import retains same-title work IDs, unknown statuses, null deadlines and only permitted fields', () => {
  const raw = fixture();
  raw.cookie = 'never-save-cookie'; raw.password = 'never-save-password';
  raw.courses[0].tasks[0].token = 'never-save-token';
  const snapshot = validateLearning(raw);
  assert.equal(snapshot.courses[0].tasks.length, 3);
  assert.equal(snapshot.courses[0].tasks[0].deadline, null);
  assert.equal(snapshot.courses[0].tasks[1].deadline, '2026-11-04T00:00:00.000Z');
  assert.deepEqual(learningSummary(snapshot), { courses: 2, tasks: 4, pending: 2, reviewing: 1, other: 1, incomplete: 1 });
  assert.equal(learningTasks(snapshot, { status: '其他' })[0].statusText, '状态待核对');
  assert.equal(learningTasks(snapshot).length, 2, 'unknown status does not count as pending');
  assert.equal(new Set([...learningTasks(snapshot), ...learningTasks(snapshot, { status: '待批阅' })].map(task => task.key)).size, 3);
  assert.ok(!JSON.stringify(snapshot).includes('never-save'));
});

test('official task links require the exact host/path and matching course, class, account and work IDs', () => {
  const raw = fixture();
  const valid = raw.courses[0].tasks[0].url;
  for (const mutate of [
    url => { url.hostname = 'mooc1.chaoxing.com.evil.example'; },
    url => { url.protocol = 'http:'; },
    url => { url.pathname = '/mooc-ans/mooc2/work/other'; },
    url => { url.username = 'user'; url.password = 'secret'; },
    url => { url.port = '8443'; },
    url => { url.hash = 'fragment'; },
    ...['courseId', 'classId', 'cpi', 'workId'].map(key => url => { url.searchParams.set(key, 'different'); }),
    url => { url.searchParams.append('workId', 'work-1'); },
    url => { url.searchParams.delete('enc'); },
    url => { url.searchParams.set('answerId', ''); },
  ]) {
    const input = fixture(); const url = new URL(valid); mutate(url); input.courses[0].tasks[0].url = url.href;
    assert.throws(() => validateLearning(input));
  }
  assert.equal(validateLearning(raw).courses[0].tasks[0].url, valid);
});

test('ambiguous or impossible dates and duplicate work IDs are rejected', () => {
  for (const value of ['2026-11-02T10:00:00', '2026-02-30T10:00:00Z', '2026-11-02', 'not-a-date']) {
    const input = fixture(); input.collectedAt = value; assert.throws(() => validateLearning(input));
    const deadline = fixture(); deadline.courses[0].tasks[0].deadline = value; assert.throws(() => validateLearning(deadline));
  }
  const duplicate = fixture(); duplicate.courses[0].tasks.push({ ...duplicate.courses[0].tasks[0] });
  assert.throws(() => validateLearning(duplicate), /编号重复/);
});

test('yearless deadline text remains original text and old snapshots retain their tasks', () => {
  const old = validateLearning(fixture());
  assert.equal(old.courses[0].tasks.length, 3);
  assert.equal(old.courses[0].tasks[0].deadlineText, null);
  assert.equal(old.courses[0].tasks[0].timeText, null);
  const input = fixture();
  input.courses[0].tasks[0].deadlineText = '10-29 15:49';
  input.courses[0].tasks[0].timeText = '作答时间：10-25 15:48 至 10-29 15:49';
  const task = validateLearning(input).courses[0].tasks[0];
  assert.equal(task.deadline, null);
  assert.deepEqual(learningDeadlineInfo(task, Date.parse('2050-01-01T00:00:00Z')), { label: '10-29 15:49 截止', relative: null, expired: false });
  assert.equal(learningDeadlineInfo({ ...task, deadlineText: null }).label, task.timeText);
  assert.equal(learningDeadlineInfo(old.courses[0].tasks[0]).label, '时间未读取');
  for (const [key, value] of [['deadlineText', 'x'.repeat(81)], ['timeText', 'x'.repeat(161)], ['timeText', 'text\u0000'], ['deadlineText', 12]]) {
    const invalid = fixture(); invalid.courses[0].tasks[0][key] = value;
    assert.throws(() => validateLearning(invalid), /时间原文/);
  }
});

test('only an explicit ISO deadline produces remaining time or expired status', () => {
  const task = { deadline: '2026-11-03T02:00:00Z', deadlineText: '仅原文' };
  assert.equal(learningDeadlineInfo(task, Date.parse('2026-11-02T00:00:00Z')).relative, '剩余 1 天 2 小时');
  assert.equal(learningDeadlineInfo(task, Date.parse('2026-11-03T00:30:00Z')).relative, '剩余 1 小时 30 分钟');
  assert.equal(learningDeadlineInfo(task, Date.parse('2026-11-03T01:59:00Z')).relative, '剩余 1 分钟');
  const expired = learningDeadlineInfo(task, Date.parse(task.deadline));
  assert.equal(expired.relative, '已截止');
  assert.equal(expired.expired, true);
  assert.match(expired.label, /11月3日.*10:00.*截止/);
});

test('deadline sorting puts known dates first while course sorting preserves separate same-name work', () => {
  const snapshot = validateLearning(fixture());
  assert.deepEqual(learningTasks(snapshot, { sort: 'deadline' }).map(task => task.courseId), ['course-b', 'course-a']);
  assert.deepEqual(learningTasks(snapshot, { sort: 'course' }).map(task => task.courseId), ['course-a', 'course-b']);
  assert.equal(learningTasks(snapshot, { status: '待批阅' })[0].id, 'work-2');
});

test('selected-course updates preserve other courses, reject older course records and replace accounts', () => {
  const initial = fixture();
  let cache = mergeLearningImport({ snapshot: null, courseCollectedAt: {} }, initial);
  cache = mergeLearningImport(cache, { ...initial, collectedAt: '2026-11-02T12:00:00Z', courses: [{ ...initial.courses[1], complete: true }] });
  cache = mergeLearningImport(cache, { ...initial, collectedAt: '2026-11-02T11:00:00Z', courses: [{ ...initial.courses[0], tasks: [] }] });
  assert.equal(cache.snapshot.courses.length, 2);
  assert.equal(cache.snapshot.courses.find(course => course.id === 'course-a').tasks.length, 0);
  assert.equal(cache.snapshot.courses.find(course => course.id === 'course-b').tasks.length, 1);
  assert.equal(cache.courseCollectedAt[learningCourseKey(initial.courses[0])], '2026-11-02T11:00:00.000Z');
  assert.throws(() => mergeLearningImport(cache, { ...initial, courses: [initial.courses[0]] }), /早于本机记录/);
  assert.throws(() => mergeLearningImport(cache, { ...initial, collectedAt: '2026-11-02T13:00:00Z', courses: [{ ...initial.courses[0], complete: false, tasks: [] }] }), /未完整读取，未覆盖本机记录/);
  assert.equal(mergeLearningImport(cache, { ...initial, collectedAt: '2026-11-02T11:00:00Z', courses: [initial.courses[0]] }).snapshot.courses.length, 2);
  const other = fixture(); other.accountKey = 'different-fictional-cpi'; other.courses = [other.courses[0]];
  for (const task of other.courses[0].tasks) { const url = new URL(task.url); url.searchParams.set('cpi', other.accountKey); task.url = url.href; }
  const switched = mergeLearningImport(cache, other);
  assert.equal(switched.snapshot.accountKey, other.accountKey);
  assert.equal(switched.snapshot.courses.length, 1);
});

test('file and pasted-data imports use the same validation and 2 MB limit', async () => {
  const json = JSON.stringify(fixture());
  assert.deepEqual(await readLearningFile(new File([json], 'fictional-learning.json')), readLearningText(json));
  assert.throws(() => readLearningText('{'), /JSON/);
  assert.throws(() => readLearningText('x'.repeat(MAX_LEARNING_FILE_BYTES + 1)), /2 MB/);
  await assert.rejects(readLearningFile({ size: MAX_LEARNING_FILE_BYTES + 1, text: () => { throw new Error('must not read'); } }), /2 MB/);
});
