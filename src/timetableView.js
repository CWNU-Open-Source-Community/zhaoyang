const DAY_MS = 86400000;
const chinaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' });
const COLORS = ['red', 'gold', 'mauve'];

export function dateInChina(now = new Date()) {
  const parts = Object.fromEntries(chinaDate.formatToParts(now).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function addDays(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function teachingWeek(semester, today = dateInChina()) {
  const raw = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${semester.startDate}T00:00:00Z`)) / (7 * DAY_MS)) + 1;
  return Math.max(1, Math.min(semester.weekCount, raw));
}

export function weekPosition(semester, today = dateInChina()) {
  return {
    week: teachingWeek(semester, today),
    label: today < semester.startDate ? '开学周' : today > semester.endDate ? '末周' : '本周',
  };
}

export function weekDates(semester, week) {
  return Array.from({ length: 7 }, (_, day) => addDays(semester.startDate, (week - 1) * 7 + day));
}

export function selectWeekDay(dates, pickedDate, today) {
  const picked = dates.indexOf(pickedDate);
  return picked >= 0 ? picked : Math.max(0, dates.indexOf(today));
}

export function formatDate(date) {
  const [, month, day] = date.split('-').map(Number);
  return `${month}月${day}日`;
}

export function timetableSummary(snapshot) {
  const scheduled = new Set(snapshot.sessions.map(session => session.courseId));
  return { courses: snapshot.courses.length, scheduled: scheduled.size, unassigned: snapshot.courses.filter(course => !scheduled.has(course.id)).length, sessions: snapshot.sessions.length };
}

export function importedCourseList(snapshot) {
  const sessionsByCourse = new Map();
  for (const session of snapshot.sessions) {
    if (!sessionsByCourse.has(session.courseId)) sessionsByCourse.set(session.courseId, []);
    sessionsByCourse.get(session.courseId).push(session);
  }
  return snapshot.courses.map((course, index) => ({
    ...course,
    courseId: course.id,
    imported: true,
    color: COLORS[index % COLORS.length],
    sessions: (sessionsByCourse.get(course.id) || []).toSorted((a, b) => a.date.localeCompare(b.date) || a.startUnit - b.startUnit),
  }));
}

// The returned date controls the grid position, including holiday rescheduling.
export function importedWeekCourses(snapshot, week, hidden = []) {
  const dates = weekDates(snapshot.semester, week);
  const courses = new Map(importedCourseList(snapshot).map(course => [course.id, course]));
  const hiddenIds = new Set(hidden);
  return snapshot.sessions.filter(session => courses.get(session.courseId).published && dates.includes(session.date) && !hiddenIds.has(session.courseId)).map(session => {
    const course = courses.get(session.courseId);
    return {
      ...course, ...session, courseId: course.id, name: course.name, color: course.color, imported: true,
      day: dates.indexOf(session.date), start: snapshot.units.findIndex(unit => unit.index === session.startUnit) + 1,
      span: session.endUnit - session.startUnit + 1,
      room: session.room || '地点待定', shortRoom: session.room || '地点待定',
      teacher: (session.teachers.length ? session.teachers : course.teachers).join('、') || '教师待定',
      credits: course.credits, state: course.state, published: course.published,
    };
  }).sort((a, b) => a.day - b.day || a.start - b.start || a.name.localeCompare(b.name, 'zh-CN'));
}

export function arrangeCourseBlocks(courses) {
  const result = [];
  for (let day = 0; day < 7; day += 1) {
    const sorted = courses.filter(course => course.day === day).toSorted((a, b) => a.start - b.start);
    let group = [], groupEnd = 0;
    const finish = () => {
      const ends = [];
      const blocks = group.map(course => {
        let lane = ends.findIndex(end => end <= course.start);
        if (lane < 0) lane = ends.length;
        ends[lane] = course.start + course.span;
        return { ...course, lane };
      });
      result.push(...blocks.map(course => ({ ...course, lanes: ends.length })));
    };
    for (const course of sorted) {
      if (group.length && course.start >= groupEnd) { finish(); group = []; }
      group.push(course);
      groupEnd = Math.max(...group.map(item => item.start + item.span));
    }
    if (group.length) finish();
  }
  return result;
}
