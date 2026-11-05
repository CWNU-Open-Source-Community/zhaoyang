import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTimetable, validateTimetable } from './timetable.mjs';

export function fixture() {
  const semester = { id: 1, nameZh: '测试学期', startDate: '2026-09-07', endDate: '2027-01-24' };
  return { accountKey: 'synthetic-account', now: 1793630000000,
    courses: { currentWeek: 9, lessonIds: [10, 11], lessonId2Flag: { 10: 'publish', 11: 'publish' }, lessons: [10, 11].map(id => ({ id, nameZh: '教学班名称不可作课名', hasSchedule: false, semester, course: { nameZh: id === 10 ? '测试实验课' : '未排课', credits: 2 } })) },
    datum: { result: { lessonList: [{ id: 10, courseName: '测试实验课', code: 'C10', scheduleState: 'FULLY_SCHEDULED', teacherAssignmentList: [{ person: { nameZh: '测试教师' } }] }, { id: 11, courseName: '未排课', code: 'C11', scheduleState: 'NOT_SCHEDULED' }], scheduleList: [
      { lessonId: 10, scheduleGroupId: 20, date: '2026-09-07', weekIndex: 1, weekday: 1, startTime: 945, endTime: 1115, personName: '测试教师', room: { nameZh: '测试楼101' }, lessonType: 'EXPERIMENT' },
      { lessonId: 10, scheduleGroupId: 20, date: '2026-09-21', weekIndex: 3, weekday: 1, startTime: 945, endTime: 1115, personName: '测试教师', room: { nameZh: '测试楼202' }, lessonType: 'EXPERIMENT' },
    ] } }, layout: { result: { courseUnitList: [{ indexNo: 1, startTime: 945, endTime: 1025 }, { indexNo: 2, startTime: 1035, endTime: 1115 }] } },
  };
}

test('normalization retains skipped weeks, changed location and unscheduled courses', () => {
  const result = normalizeTimetable(fixture());
  assert.deepEqual(result.sessions.map(s => [s.week, s.room]), [[1, '测试楼101'], [3, '测试楼202']]);
  assert.equal(result.courses.length, 2);
  assert.equal(result.courses[0].name, '测试实验课');
  assert.equal(result.courses[1].state, 'NOT_SCHEDULED');
  assert.equal(result.sessions[0].startTime, '09:45');
  assert.equal(result.semester.weekCount, 20);
});
test('co-teachers merge without duplicating session and source credentials are excluded', () => {
  const raw = fixture();
  raw.datum.result.scheduleList.push({ ...raw.datum.result.scheduleList[0], personName: '另一位教师' });
  const result = normalizeTimetable(raw);
  assert.equal(result.sessions.length, 2);
  assert.deepEqual(result.sessions[0].teachers, ['测试教师', '另一位教师']);
  const sanitized = validateTimetable({ ...result, cookie: 'never-persist', courses: result.courses.map(c => ({ ...c, token: 'never-persist' })) });
  assert.ok(!JSON.stringify(sanitized).includes('never-persist'));
});
test('session identities survive unrelated insertions and room changes', () => {
  const raw = fixture();
  const before = normalizeTimetable(raw);
  raw.datum.result.scheduleList.push({ ...raw.datum.result.scheduleList[0], date: '2026-09-14', weekIndex: 2 });
  raw.datum.result.scheduleList[1].room.nameZh = '新教室';
  const after = normalizeTimetable(raw);
  for (const session of before.sessions) assert.equal(after.sessions.find(s => s.date === session.date).id, session.id);
});
test('partial school data and unmapped unit times fail instead of replacing old cache', () => {
  const raw = fixture(); raw.datum.result.lessonList.pop();
  assert.throws(() => normalizeTimetable(raw), /课程清单不一致/);
  const mismatch = fixture(); mismatch.datum.result.scheduleList[0].startTime = 947;
  assert.throws(() => normalizeTimetable(mismatch), /作息表不一致/);
});
test('reject invalid dates, missing course references and duplicate IDs', () => {
  for (const mutate of [
    r => { r.sessions[0].date = '2026-09-31'; },
    r => { r.sessions[0].courseId = 'missing'; },
    r => { r.sessions[1].id = r.sessions[0].id; },
    r => { r.units[0].endTime = '25:00'; },
  ]) { const result = normalizeTimetable(fixture()); mutate(result); assert.throws(() => validateTimetable(result)); }
});
test('empty term remains a valid deliberate import and date reschedules retain source week metadata', () => {
  const raw = fixture(); raw.datum.result.scheduleList[0].date = '2026-09-08';
  assert.equal(normalizeTimetable(raw).sessions[0].weekday, 1);
  raw.semester = raw.courses.lessons[0].semester;
  raw.courses.lessonIds = []; raw.courses.lessons = []; raw.datum.result.lessonList = []; raw.datum.result.scheduleList = [];
  assert.equal(normalizeTimetable(raw).courses.length, 0);
});
