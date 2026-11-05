import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, arrangeCourseBlocks, dateInChina, importedCourseList, importedWeekCourses, teachingWeek, timetableSummary, weekDates } from './timetableView.js';
import { MAX_TIMETABLE_FILE_BYTES, prepareTimetableImport, readTimetableFile } from './useTimetable.js';

// Deliberately fictional data, including a rescheduled date and a night class.
const units = Array.from({ length: 12 }, (_, index) => ({ index: index + 1, startTime: `${String(index + 8).padStart(2, '0')}:00`, endTime: `${String(index + 8).padStart(2, '0')}:45` }));
const makeCourse = (id, name = '测试课程') => ({ id, code: '', name, credits: 2, teachers: ['测试教师'], state: 'ARRANGED', published: true });
const makeSession = (id, courseId, date, startUnit, endUnit = startUnit) => ({ id, courseId, groupId: '', date, week: 1, weekday: 1, startUnit, endUnit, startTime: units[startUnit - 1].startTime, endTime: units[endUnit - 1].endTime, room: '测试教室', teachers: [], kind: 'TEACHING' });
const snapshot = {
  schemaVersion: 1, source: 'cwnu-jwxt', importedAt: 1793577600000, accountKey: 'fictional-account',
  semester: { id: 'fictional-term', name: '测试学期', startDate: '2026-09-07', endDate: '2027-01-24', weekCount: 20 }, currentWeek: 1,
  courses: [makeCourse('alpha'), makeCourse('beta'), makeCourse('unassigned', '未排课测试')],
  sessions: [makeSession('a-one', 'alpha', '2026-09-07', 1), makeSession('b-night', 'beta', '2026-09-08', 11, 12), makeSession('a-moved', 'alpha', '2026-09-14', 3)], units,
};

test('current teaching week uses the China calendar day and semester start, rather than captured week', () => {
  assert.equal(dateInChina(new Date('2026-11-01T15:59:59Z')), '2026-11-01');
  assert.equal(dateInChina(new Date('2026-11-01T16:00:00Z')), '2026-11-02');
  assert.equal(teachingWeek(snapshot.semester, '2026-11-01'), 8);
  assert.equal(teachingWeek(snapshot.semester, '2026-11-02'), 9);
  assert.equal(teachingWeek(snapshot.semester, '2026-08-01'), 1);
  assert.equal(teachingWeek(snapshot.semester, '2027-03-01'), 20);
  assert.deepEqual(weekDates(snapshot.semester, 2), ['2026-09-14', '2026-09-15', '2026-09-16', '2026-09-17', '2026-09-18', '2026-09-19', '2026-09-20']);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('weekly grid uses dates for rescheduling and renders the final two of twelve periods', () => {
  const first = importedWeekCourses(snapshot, 1);
  assert.deepEqual(first.map(course => course.id), ['a-one', 'b-night']);
  assert.deepEqual([first[1].day, first[1].start, first[1].span, first[1].startTime, first[1].endTime], [1, 11, 2, '18:00', '19:45']);
  const second = importedWeekCourses(snapshot, 2);
  assert.deepEqual(second.map(course => course.id), ['a-moved']);
  assert.equal(second[0].week, 1, 'source teaching-week metadata is retained');
});

test('hidden preferences use course IDs across occurrences and keep same-name courses independent', () => {
  assert.deepEqual(importedWeekCourses(snapshot, 1, ['alpha']).map(course => course.courseId), ['beta']);
  assert.deepEqual(importedWeekCourses(snapshot, 2, ['alpha']), []);
  assert.equal(importedWeekCourses(snapshot, 1, ['a-one']).length, 2, 'session IDs are not course visibility keys');
});

test('unpublished courses stay in all courses but have no weekly or daily grid entries', () => {
  const unpublished = { ...snapshot, courses: snapshot.courses.map(course => course.id === 'alpha' ? { ...course, published: false } : course) };
  assert.deepEqual(importedWeekCourses(unpublished, 1).map(course => course.courseId), ['beta']);
  assert.deepEqual(importedWeekCourses(unpublished, 2), []);
  const allCourses = importedCourseList(unpublished);
  assert.equal(allCourses.length, 3);
  assert.equal(allCourses.find(course => course.id === 'alpha').published, false);
  assert.equal(allCourses.find(course => course.id === 'alpha').sessions.length, 2);
});

test('an older file cannot replace a newer cached snapshot of the same account and semester', () => {
  const cached = { snapshot, hidden: ['alpha'], mode: 'demo' };
  const older = { ...snapshot, importedAt: snapshot.importedAt - 1 };
  assert.throws(() => prepareTimetableImport(older, cached), /早于本机已保存/);
  assert.equal(cached.snapshot, snapshot);
  assert.deepEqual(cached.hidden, ['alpha']);
  assert.deepEqual(prepareTimetableImport(snapshot, cached).hidden, ['alpha']);
  assert.equal(prepareTimetableImport({ ...snapshot, importedAt: snapshot.importedAt + 1 }, cached).snapshot.importedAt, snapshot.importedAt + 1);
  assert.deepEqual(prepareTimetableImport({ ...older, accountKey: 'other-fictional-account' }, cached).hidden, []);
  assert.deepEqual(prepareTimetableImport({ ...older, semester: { ...older.semester, id: 'other-fictional-term' } }, cached).hidden, []);
});

test('all-course list and preview retain courses with no dates', () => {
  assert.deepEqual(timetableSummary(snapshot), { courses: 3, scheduled: 2, unassigned: 1, sessions: 3 });
  const list = importedCourseList(snapshot);
  assert.equal(list.length, 3);
  assert.deepEqual(list[0].sessions.map(session => session.id), ['a-one', 'a-moved']);
  assert.equal(list.find(course => course.id === 'unassigned').sessions.length, 0);
});

test('overlapping sessions get separate lanes and adjacent sessions use the full column', () => {
  const blocks = arrangeCourseBlocks([{ id: 'a', day: 0, start: 1, span: 2 }, { id: 'b', day: 0, start: 2, span: 2 }, { id: 'c', day: 0, start: 4, span: 2 }]);
  assert.deepEqual(blocks.map(course => [course.id, course.lane, course.lanes]), [['a', 0, 2], ['b', 1, 2], ['c', 0, 1]]);
});

test('file import validates the complete snapshot and rejects oversized or malformed files', async () => {
  const value = await readTimetableFile(new File([JSON.stringify(snapshot)], 'fictional.json', { type: 'application/json' }));
  assert.equal(value.courses.length, 3);
  assert.equal(value.units.length, 12);
  await assert.rejects(readTimetableFile({ size: MAX_TIMETABLE_FILE_BYTES + 1, text: () => { throw new Error('must not read'); } }), /2 MB/);
  await assert.rejects(readTimetableFile(new File(['{'], 'broken.json')), /JSON/);
  await assert.rejects(readTimetableFile(new File([JSON.stringify({ ...snapshot, sessions: [{ ...snapshot.sessions[0], courseId: 'missing' }] })], 'invalid.json')), /课程关联/);
});
