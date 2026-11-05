const MAX_SESSIONS = 12000;
const fail = (message) => { throw new Error(message); };
const object = (v) => v && typeof v === 'object' && !Array.isArray(v);
const text = (v, max = 300) => typeof v === 'string' && v.trim().length > 0 && v.length <= max && !/[\u0000-\u001f]/.test(v);
const ident = (v) => text(v, 160);
const integer = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const dayValue = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const clock = (v) => typeof v === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
const names = (v) => Array.isArray(v) && v.length <= 40 && v.every(n => text(n, 160));

/** Whitelist persisted fields; reject a partial/corrupt replacement before touching cached data. */
export function validateTimetable(input) {
  if (!object(input) || input.schemaVersion !== 1 || input.source !== 'cwnu-jwxt') fail('请选择本应用导出的西华师大课表文件。');
  const { semester, courses, sessions, units } = input;
  if (!ident(input.accountKey) || !Number.isSafeInteger(input.importedAt) || input.importedAt <= 0) fail('课表缺少账户或同步时间。');
  if (!object(semester) || !ident(semester.id) || !text(semester.name, 100) || !dayValue(semester.startDate) || !dayValue(semester.endDate) || semester.endDate < semester.startDate || !integer(semester.weekCount, 1, 60)) fail('课表学期信息不完整。');
  if (!integer(input.currentWeek, 1, semester.weekCount)) fail('课表周次无效。');
  if (!Array.isArray(courses) || courses.length > 500 || !Array.isArray(sessions) || sessions.length > MAX_SESSIONS || !Array.isArray(units) || !units.length || units.length > 30) fail('课表内容不完整或超出支持范围。');
  const unitMap = new Map();
  for (const [i, u] of units.entries()) {
    if (!object(u) || u.index !== i + 1 || !clock(u.startTime) || !clock(u.endTime) || u.endTime <= u.startTime || (i && u.startTime < units[i - 1].endTime)) fail('课表作息时间无效。');
    unitMap.set(u.index, u);
  }
  const courseIds = new Set();
  for (const c of courses) {
    if (!object(c) || !ident(c.id) || courseIds.has(c.id) || !text(c.name) || typeof c.code !== 'string' || c.code.length > 100 || !names(c.teachers) || !text(c.state, 60) || typeof c.published !== 'boolean' || !(c.credits === null || (Number.isFinite(c.credits) && c.credits >= 0 && c.credits <= 100))) fail('课程信息无效或重复。');
    courseIds.add(c.id);
  }
  const sessionIds = new Set();
  for (const s of sessions) {
    if (!object(s) || !ident(s.id) || sessionIds.has(s.id) || !courseIds.has(s.courseId) || typeof s.groupId !== 'string' || s.groupId.length > 100 || !dayValue(s.date) || s.date < semester.startDate || s.date > semester.endDate || !integer(s.week, 1, semester.weekCount) || !integer(s.weekday, 1, 7) || !integer(s.startUnit, 1, units.length) || !integer(s.endUnit, s.startUnit, units.length) || !clock(s.startTime) || !clock(s.endTime) || s.startTime !== unitMap.get(s.startUnit)?.startTime || s.endTime !== unitMap.get(s.endUnit)?.endTime || !(s.room === null || text(s.room, 500)) || !names(s.teachers) || !text(s.kind, 100)) fail('排课日期、节次或课程关联无效，原课表未被覆盖。');
    sessionIds.add(s.id);
  }
  return {
    schemaVersion: 1, source: 'cwnu-jwxt', importedAt: input.importedAt, accountKey: input.accountKey,
    semester: { id: semester.id, name: semester.name, startDate: semester.startDate, endDate: semester.endDate, weekCount: semester.weekCount }, currentWeek: input.currentWeek,
    courses: courses.map(c => ({ id: c.id, code: c.code, name: c.name, credits: c.credits, teachers: [...c.teachers], state: c.state, published: c.published })),
    sessions: sessions.map(s => ({ id: s.id, courseId: s.courseId, groupId: s.groupId, date: s.date, week: s.week, weekday: s.weekday, startUnit: s.startUnit, endUnit: s.endUnit, startTime: s.startTime, endTime: s.endTime, room: s.room, teachers: [...s.teachers], kind: s.kind })),
    units: units.map(u => ({ index: u.index, startTime: u.startTime, endTime: u.endTime })),
  };
}

function hhmm(n) {
  if (!Number.isInteger(n) || n < 0 || n > 2359 || n % 100 >= 60) fail('学校返回了无法识别的上课时间。');
  return `${String(Math.floor(n / 100)).padStart(2, '0')}:${String(n % 100).padStart(2, '0')}`;
}
const clean = v => typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim() : '';
const teacherNames = list => [...new Set((list || []).map(t => clean(t.person?.nameZh || t.person?.name || t.teacher?.nameZh || t.teacher?.name || t.personName)).filter(Boolean))];

/** Convert only the three observed official responses, not page summary strings. */
export function normalizeTimetable({ courses: source, datum, layout, accountKey, semester: selectedSemester, now = Date.now() }) {
  const data = datum?.result;
  const rawUnits = layout?.result?.courseUnitList;
  if (!object(source) || !Array.isArray(source.lessonIds) || !Array.isArray(source.lessons) || !Array.isArray(data?.lessonList) || !Array.isArray(data?.scheduleList) || !Array.isArray(rawUnits)) fail('学校没有返回完整课表，请重新登录后重试。');
  const sourceIds = source.lessonIds.map(String);
  const details = new Map(source.lessons.map(l => [String(l.id), l]));
  if (new Set(sourceIds).size !== sourceIds.length || details.size !== sourceIds.length || data.lessonList.length !== sourceIds.length || data.lessonList.some(l => !sourceIds.includes(String(l.id))) || new Set(data.lessonList.map(l => String(l.id))).size !== sourceIds.length) fail('学校课程清单不一致，请重试同步。');
  const rawSemester = selectedSemester || source.lessons[0]?.semester;
  if (!rawSemester) fail('未取得所选学期信息。');
  const semester = { id: String(rawSemester.id), name: clean(rawSemester.nameZh || rawSemester.name), startDate: rawSemester.startDate, endDate: rawSemester.endDate, weekCount: Math.ceil((Date.parse(rawSemester.endDate + 'T00:00:00Z') - Date.parse(rawSemester.startDate + 'T00:00:00Z') + 86400000) / 604800000) };
  if (source.lessons.some(l => l.semester && String(l.semester.id) !== semester.id)) fail('学校返回的课程学期不一致。');
  const units = rawUnits.map(u => ({ index: u.indexNo, startTime: hhmm(u.startTime), endTime: hhmm(u.endTime) })).sort((a, b) => a.index - b.index);
  const courses = data.lessonList.map(l => {
    const d = details.get(String(l.id));
    return { id: String(l.id), code: clean(l.code || d.code), name: clean(l.courseName || d.course?.nameZh), credits: Number.isFinite(d.course?.credits) ? d.course.credits : null, teachers: teacherNames(l.teacherAssignmentList || d.teacherAssignmentList), state: clean(l.scheduleState) || 'UNKNOWN', published: source.lessonId2Flag?.[l.id] === 'publish' };
  });
  const unique = new Map();
  for (const s of data.scheduleList) {
    const startTime = hhmm(s.startTime), endTime = hhmm(s.endTime);
    const startUnit = units.find(u => u.startTime === startTime)?.index;
    const endUnit = units.find(u => u.endTime === endTime)?.index;
    if (!startUnit || !endUnit) fail('学校排课时间与当前作息表不一致，请核对后重试。');
    const room = clean(s.room?.nameZh || s.room?.name || s.customPlace) || null;
    // Merge co-teachers for the same session/location.
    const key = JSON.stringify([String(s.lessonId), String(s.scheduleGroupId ?? ''), s.date, startTime, endTime, room]);
    if (!unique.has(key)) unique.set(key, { id: '', courseId: String(s.lessonId), groupId: String(s.scheduleGroupId ?? ''), date: s.date, week: s.weekIndex, weekday: s.weekday, startUnit, endUnit, startTime, endTime, room, teachers: [], kind: clean(s.lessonType) || 'UNKNOWN' });
    const teacher = clean(s.personName);
    if (teacher && !unique.get(key).teachers.includes(teacher)) unique.get(key).teachers.push(teacher);
  }
  const sessions = [...unique.values()].sort((a, b) => a.date.localeCompare(b.date) || a.startUnit - b.startUnit || a.courseId.localeCompare(b.courseId) || a.groupId.localeCompare(b.groupId) || (a.room || '').localeCompare(b.room || ''));
  // An unrelated insertion must not turn every later session into a reported change.
  const occurrences = new Map();
  sessions.forEach(s => {
    const key = `${s.courseId}:${s.groupId}:${s.date}:${s.startUnit}-${s.endUnit}`;
    const occurrence = occurrences.get(key) || 0;
    s.id = `${key}:${occurrence}`;
    occurrences.set(key, occurrence + 1);
  });
  return validateTimetable({ schemaVersion: 1, source: 'cwnu-jwxt', importedAt: now, accountKey: String(accountKey), semester, currentWeek: Math.max(1, Math.min(semester.weekCount, Number(source.currentWeek) || 1)), courses, sessions, units });
}
