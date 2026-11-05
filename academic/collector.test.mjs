import test from 'node:test';
import assert from 'node:assert/strict';
import { allowsPage, cancel, download, poll, start, WEBVPN_ACADEMIC } from './collector.js';

test('collector accepts only exact school timetable locations', () => {
  assert.equal(allowsPage('https://jwxt.cwnu.edu.cn/student/for-std/course-table'), true);
  assert.equal(allowsPage('https://webvpn.cwnu.edu.cn' + WEBVPN_ACADEMIC + '/for-std/course-table/'), true);
  for (const url of ['http://jwxt.cwnu.edu.cn/student/for-std/course-table', 'https://jwxt.cwnu.edu.cn.evil.example/student/for-std/course-table', 'https://jwxt.cwnu.edu.cn/student/home', 'https://jwxt.cwnu.edu.cn:8443/student/for-std/course-table', 'https://u:p@jwxt.cwnu.edu.cn/student/for-std/course-table', 'https://webvpn.cwnu.edu.cn/https/other/student/for-std/course-table']) assert.equal(allowsPage(url), false, url);
});

function schoolFixture() {
  const semester = { id: 42, nameZh: '测试"春季"学期', startDate: '2026-09-07', endDate: '2027-01-24' };
  return {
    semester,
    courses: {
      currentWeek: 9, timeTableLayoutId: 61, lessonIds: [701, 702], lessonId2Flag: { 701: 'publish', 702: 'publish' },
      lessons: [701, 702].map(id => ({ id, semester, course: { nameZh: id === 701 ? '测试排课' : '测试待安排', credits: 2.5 } })),
    },
    layout: { result: { courseUnitList: [{ indexNo: 1, startTime: 800, endTime: 845 }, { indexNo: 2, startTime: 850, endTime: 935 }] } },
    datum: { result: {
      lessonList: [{ id: 701, courseName: '测试排课', code: 'TEST701', scheduleState: 'FULLY_SCHEDULED', teacherAssignmentList: [{ person: { nameZh: '测试教师' } }] }, { id: 702, courseName: '测试待安排', code: 'TEST702', scheduleState: 'NOT_SCHEDULED' }],
      scheduleList: [{ lessonId: 701, scheduleGroupId: 801, date: '2026-09-14', weekIndex: 2, weekday: 1, startTime: 800, endTime: 935, room: { nameZh: '测试楼101' }, personName: '测试教师', lessonType: 'TEACHING' }],
    } },
  };
}

function mockPage(t) {
  cancel();
  const fixture = schoolFixture();
  const select = { value: String(fixture.semester.id) };
  const requests = [];
  const semesters = [{ ...fixture.semester, id: 41, nameZh: '未选中的学期' }, fixture.semester];
  const escapedJson = JSON.stringify(JSON.stringify(semesters)).slice(1, -1);
  const globals = {
    location: { href: 'https://jwxt.cwnu.edu.cn/student/for-std/course-table' },
    document: {
      scripts: [
        { src: '/unrelated.js', textContent: 'var schedules = []; var bizTypeId = 111; data["stdPersonId"] = 222;' },
        { src: '', textContent: 'var bizTypeId = 333; data["stdPersonId"] = 444;' },
        { src: '', textContent: `var schedules = [];\nvar bizTypeId = 37;\ndata['stdPersonId'] = 991;\nvar semesters = JSON.parse('${escapedJson}');` },
      ],
      querySelector: selector => selector === '#allSemesters' ? select : null,
    },
    window: { jQuery: { ajax: options => requests.push(options) } },
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => { if (original) Object.defineProperty(globalThis, key, original); else delete globalThis[key]; });
  }
  t.after(cancel);
  return { fixture, select, requests };
}

async function completeCourseRequest(page) {
  page.requests[0].success(page.fixture.courses);
  await Promise.resolve();
  assert.equal(page.requests.length, 3);
}

async function settledResult() {
  await new Promise(resolve => setImmediate(resolve));
  const result = JSON.parse(poll());
  assert.notEqual(result.state, 'loading', 'all mocked requests have completed');
  return result;
}

test('collector decodes escaped semester JSON and uses the selected page IDs in all three requests', async t => {
  const page = mockPage(t);
  assert.deepEqual(JSON.parse(start()), { state: 'loading' });
  assert.equal(page.requests.length, 1);
  const coursesRequest = page.requests[0];
  assert.equal(coursesRequest.url, '/student/for-std/course-table/get-data');
  assert.equal(coursesRequest.type, 'GET');
  assert.equal(coursesRequest.dataType, 'json');
  assert.deepEqual(coursesRequest.data, { bizTypeId: 37, semesterId: '42' });

  await completeCourseRequest(page);
  const layoutRequest = page.requests.find(request => request.url.endsWith('/timetable-layout'));
  const datumRequest = page.requests.find(request => request.url.endsWith('/datum'));
  for (const request of [layoutRequest, datumRequest]) {
    assert.equal(request.type, 'POST');
    assert.equal(request.contentType, 'application/json');
    assert.equal(request.dataType, 'json');
  }
  assert.equal(layoutRequest.url, '/student/ws/schedule-table/timetable-layout');
  assert.deepEqual(JSON.parse(layoutRequest.data), { timeTableLayoutId: 61 });
  assert.equal(datumRequest.url, '/student/ws/schedule-table/datum');
  assert.deepEqual(JSON.parse(datumRequest.data), { lessonIds: [701, 702], studentId: null, stdPersonId: 991, weekIndex: null });
  layoutRequest.success(page.fixture.layout);
  datumRequest.success(page.fixture.datum);

  const result = await settledResult();
  assert.equal(result.state, 'ready');
  assert.equal(result.data.accountKey, '991');
  assert.equal(result.data.semester.id, '42');
  assert.equal(result.data.semester.name, page.fixture.semester.nameZh);
  assert.equal(result.data.semester.weekCount, 20);
  assert.equal(result.data.courses.length, 2);
  assert.equal(result.data.courses[1].state, 'NOT_SCHEDULED');
  assert.deepEqual(result.data.units, [{ index: 1, startTime: '08:00', endTime: '08:45' }, { index: 2, startTime: '08:50', endTime: '09:35' }]);
  assert.deepEqual(result.data.sessions.map(session => [session.courseId, session.date, session.startUnit, session.endUnit, session.room]), [['701', '2026-09-14', 1, 2, '测试楼101']]);
});

test('collector rejects the result when the selected semester changes while requests are pending', async t => {
  const page = mockPage(t);
  start();
  await completeCourseRequest(page);
  page.select.value = '41';
  page.requests.find(request => request.url.endsWith('/timetable-layout')).success(page.fixture.layout);
  page.requests.find(request => request.url.endsWith('/datum')).success(page.fixture.datum);
  const result = await settledResult();
  assert.equal(result.state, 'error');
  assert.match(result.message, /切换了学期/);
  assert.equal('data' in result, false);
  assert.throws(download, /请先读取课表/);
});

test('failed requests never expose a ready result or retain a previous successful payload', async t => {
  const page = mockPage(t);
  start();
  await completeCourseRequest(page);
  page.requests[1].success(page.fixture.layout);
  page.requests[2].success(page.fixture.datum);
  assert.equal((await settledResult()).state, 'ready');

  page.requests.length = 0;
  assert.deepEqual(JSON.parse(start()), { state: 'loading' });
  assert.equal('data' in JSON.parse(poll()), false);
  await completeCourseRequest(page);
  page.requests.find(request => request.url.endsWith('/timetable-layout')).success(page.fixture.layout);
  page.requests.find(request => request.url.endsWith('/datum')).error(null, 'timeout');
  const result = await settledResult();
  assert.equal(result.state, 'error');
  assert.match(result.message, /超时/);
  assert.equal('data' in result, false);
  assert.throws(download, /请先读取课表/);
});
