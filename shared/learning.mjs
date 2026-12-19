const fail = message => { throw new Error(message); };
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const text = (value, max = 300) => typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\u0000-\u001f]/.test(value);
const isoPattern = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const deadlineDate = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
export const learningCourseKey = course => JSON.stringify([course.id, course.classId]);

function optionalText(value, max) {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' && value.length <= max && !value.trim()) return null;
  if (!text(value, max)) fail('作业时间原文无效或过长，请重新读取。');
  return value.trim();
}

function timestamp(value) {
  if (typeof value !== 'string' || !isoPattern.test(value) || !Number.isFinite(Date.parse(value))) fail('作业时间必须是含时区的 ISO 日期。');
  const day = value.slice(0, 10);
  if (new Date(day + 'T00:00:00Z').toISOString().slice(0, 10) !== day) fail('作业日期无效。');
  return new Date(value).toISOString();
}

function taskUrl(value, course, task, accountKey) {
  let url;
  try { url = new URL(value); } catch { fail('作业链接无效，请重新读取学习通作业。'); }
  if (typeof value !== 'string' || value.length > 8000 || url.protocol !== 'https:' || url.hostname !== 'mooc1.chaoxing.com' || url.username || url.password || url.port || url.pathname !== '/mooc-ans/mooc2/work/task' || url.hash) fail('请选择学习通官方作业链接。');
  for (const [key, expected] of Object.entries({ courseId: course.id, classId: course.classId, cpi: accountKey, workId: task.id })) {
    if (url.searchParams.getAll(key).length !== 1 || url.searchParams.get(key) !== expected) fail('作业链接与课程或账号不一致，请重新读取后导入。');
  }
  for (const key of ['answerId', 'enc']) if (url.searchParams.getAll(key).length !== 1 || !url.searchParams.get(key)?.trim()) fail('作业链接信息不完整，请重新读取后导入。');
  return url.href;
}

export function validateLearning(input) {
  if (!object(input) || input.schemaVersion !== 1 || input.source !== 'chaoxing' || !text(input.accountKey, 160) || !Array.isArray(input.courses) || !input.courses.length || input.courses.length > 200) fail('请选择有效的学习通所选课程作业文件。');
  const collectedAt = timestamp(input.collectedAt);
  const seenCourses = new Set();
  let taskCount = 0;
  const courses = input.courses.map(course => {
    if (!object(course) || !text(course.id, 160) || !text(course.classId, 160) || !text(course.name) || typeof course.complete !== 'boolean' || !Array.isArray(course.tasks)) fail('学习通课程信息不完整。');
    const key = learningCourseKey(course);
    if (seenCourses.has(key)) fail('作业文件包含重复课程。');
    seenCourses.add(key);
    taskCount += course.tasks.length;
    if (taskCount > 10000) fail('作业数量超出支持范围。');
    const seenTasks = new Set();
    const tasks = course.tasks.map(task => {
      if (!object(task) || !text(task.id, 160) || !text(task.title, 1000) || !text(task.statusText, 100) || seenTasks.has(task.id)) fail('作业信息无效或作业编号重复。');
      seenTasks.add(task.id);
      return { id: task.id, title: task.title.trim(), statusText: task.statusText.trim(), deadline: task.deadline === null ? null : timestamp(task.deadline), deadlineText: optionalText(task.deadlineText, 80), timeText: optionalText(task.timeText, 160), url: taskUrl(task.url, course, task, input.accountKey) };
    });
    return { id: course.id, classId: course.classId, name: course.name.trim(), complete: course.complete, tasks };
  });
  return { schemaVersion: 1, source: 'chaoxing', accountKey: input.accountKey, collectedAt, courses };
}

export function learningTaskStatus(statusText) {
  if (statusText === '未交') return '未交';
  if (statusText === '待批阅') return '待批阅';
  return '其他';
}

export function learningDeadlineInfo(task, now = Date.now()) {
  if (task.deadline) {
    const left = Date.parse(task.deadline) - now;
    const minutes = Math.max(1, Math.ceil(left / 60000));
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor(minutes % 1440 / 60);
    const relative = left <= 0 ? '已截止' : days ? `剩余 ${days} 天${hours ? ` ${hours} 小时` : ''}` : hours ? `剩余 ${hours} 小时${minutes % 60 ? ` ${minutes % 60} 分钟` : ''}` : `剩余 ${minutes} 分钟`;
    return { label: `${deadlineDate.format(new Date(task.deadline))} 截止`, relative, expired: left <= 0 };
  }
  if (task.deadlineText) return { label: /截止$/.test(task.deadlineText) ? task.deadlineText : `${task.deadlineText} 截止`, relative: null, expired: false };
  return { label: task.timeText || '时间未读取', relative: null, expired: false };
}

export function learningSummary(snapshot) {
  const summary = { courses: snapshot.courses.length, tasks: 0, pending: 0, reviewing: 0, other: 0, incomplete: 0 };
  for (const course of snapshot.courses) {
    if (!course.complete) summary.incomplete += 1;
    for (const task of course.tasks) {
      summary.tasks += 1;
      const status = learningTaskStatus(task.statusText);
      summary[status === '未交' ? 'pending' : status === '待批阅' ? 'reviewing' : 'other'] += 1;
    }
  }
  return summary;
}

// Only an explicit timestamp can be placed on an absolute timeline. The native
// source deliberately keeps month/day/time without guessing a year.
export function learningDeadlineGroup(task) {
  if (task.deadline) return 'dated';
  return task.deadlineText ? 'original' : 'unknown';
}

const deadlineGroups = ['dated', 'original', 'unknown'];

export function learningTasks(snapshot, { status = '未交', sort = 'deadline' } = {}) {
  const tasks = snapshot.courses.flatMap(course => course.tasks.map(task => ({ ...task, key: JSON.stringify([course.id, course.classId, task.id]), courseId: course.id, classId: course.classId, courseName: course.name, courseComplete: course.complete })));
  return tasks.filter(task => learningTaskStatus(task.statusText) === status).sort((a, b) => {
    if (sort === 'deadline') {
      const group = deadlineGroups.indexOf(learningDeadlineGroup(a)) - deadlineGroups.indexOf(learningDeadlineGroup(b));
      if (group) return group;
      if (a.deadline && b.deadline) {
        const diff = Date.parse(a.deadline) - Date.parse(b.deadline);
        if (diff) return diff;
      }
    }
    return a.courseName.localeCompare(b.courseName, 'zh-CN') || a.title.localeCompare(b.title, 'zh-CN') || a.id.localeCompare(b.id);
  });
}

export function mergeLearningImport(cached, input) {
  const incoming = validateLearning(input);
  if (!cached.snapshot || cached.snapshot.accountKey !== incoming.accountKey) return { snapshot: incoming, courseCollectedAt: Object.fromEntries(incoming.courses.map(course => [learningCourseKey(course), incoming.collectedAt])) };
  const incomingKeys = new Set(incoming.courses.map(learningCourseKey));
  const courseCollectedAt = { ...cached.courseCollectedAt };
  for (const course of incoming.courses) {
    const key = learningCourseKey(course);
    const existing = cached.snapshot.courses.find(saved => learningCourseKey(saved) === key);
    if (existing && !course.complete) fail(`${course.name}的作业未完整读取，未覆盖本机记录，请重新读取后导入。`);
    const previous = courseCollectedAt[key] || cached.snapshot.collectedAt;
    if (existing && incoming.collectedAt < previous) fail(`${course.name}的作业文件早于本机记录，请重新读取后导入。`);
    courseCollectedAt[key] = incoming.collectedAt;
  }
  return { snapshot: validateLearning({ ...incoming, collectedAt: incoming.collectedAt > cached.snapshot.collectedAt ? incoming.collectedAt : cached.snapshot.collectedAt, courses: [...cached.snapshot.courses.filter(course => !incomingKeys.has(learningCourseKey(course))), ...incoming.courses] }), courseCollectedAt };
}
