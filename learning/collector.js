import { hasC0, replaceC0 } from '../shared/control-characters.mjs';

// Reads the verified directory, work list and read-only preview metadata. Never reads questions or submits.
const HOME_HOST = 'mooc2-ans.chaoxing.com';
const LIST_HOST = 'mooc1.chaoxing.com';
const HOME_PATH = '/mooc2-ans/mycourse/stu';
const LIST_PATH = '/mooc2/work/list';
const TASK_PATH = '/mooc-ans/mooc2/work/task';
const PREVIEW_PATH = '/mooc-ans/mooc2/work/preview';
const clean = value => replaceC0(String(value || ''), ' ').replace(/\s+/g, ' ').trim();
const id = value => typeof value === 'string' && value.length > 0 && value.length <= 160 && !hasC0(value) && !value.includes(' ');

function official(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && (!u.port || u.port === '443') ? u : null;
  } catch { return null; }
}
export function allowsPage(value) {
  const u = official(value);
  return !!u && ((u.hostname === 'i.chaoxing.com' && u.pathname === '/base') ||
    (u.hostname === 'mooc1-1.chaoxing.com' && u.pathname === '/visit/interaction') ||
    (u.hostname === HOME_HOST && u.pathname === HOME_PATH) || (u.hostname === LIST_HOST && (u.pathname === LIST_PATH || u.pathname === PREVIEW_PATH)));
}
function identity(url, home = false) {
  const fields = home ? ['courseid', 'clazzid', 'cpi'] : ['courseId', 'classId', 'cpi'];
  const values = fields.map(key => url.searchParams.get(key));
  if (!values.every(id) || fields.some(key => url.searchParams.getAll(key).length !== 1)) throw new Error('课程身份信息缺失或重复。');
  return { courseId: values[0], classId: values[1], accountKey: values[2] };
}
const same = (a, b) => a.courseId === b.courseId && a.classId === b.classId && a.accountKey === b.accountKey;

export function inspectPage(context = null, env = globalThis, auto = null) {
  const { document, location } = env;
  if (!allowsPage(location.href)) return { state: 'error', message: '请进入学习通课程或作业列表。' };
  if (document.readyState === 'loading') return { state: 'waiting' };
  const current = new URL(location.href);
  try {
    if (current.hostname === 'i.chaoxing.com') {
      for (const frame of document.querySelectorAll('iframe[src]')) {
        const u = official(new URL(frame.getAttribute('src'), current.href).href);
        if (u?.hostname === 'mooc1-1.chaoxing.com' && u.pathname === '/visit/interaction') return { state: 'navigate', url: u.href };
      }
      if (auto && !auto.portalClicked) {
        const menu = document.querySelector('#first2165564');
        if (menu) { auto.portalClicked = true; menu.click(); }
      }
      return { state: 'waiting' };
    }
    if (current.hostname === 'mooc1-1.chaoxing.com') {
      if (!auto) return { state: 'waiting' };
      const list = document.querySelector('#courseList');
      if (!list) return { state: 'waiting' };
      const courses = [];
      const seen = new Set();
      for (const item of list.querySelectorAll('li[courseid][clazzid][personid]')) {
        if (item.getClientRects && !item.getClientRects().length) continue;
        const own = { courseId: item.getAttribute('courseid'), classId: item.getAttribute('clazzid'), accountKey: item.getAttribute('personid') };
        if (!Object.values(own).every(id) || item.id !== `course_${own.courseId}_${own.classId}`) throw new Error('课程目录身份字段无效。');
        const anchor = item.querySelector('.course-info > h3.inlineBlock > a.color1[href][target="_blank"]');
        const u = anchor && official(anchor.getAttribute('href'));
        if (!u || u.hostname !== 'mooc1-1.chaoxing.com' || u.pathname !== '/mooc-ans/visit/stucoursemiddle' || !same(own, identity(u, true))) throw new Error('课程目录链接与课程不匹配。');
        const key = `${own.courseId}/${own.classId}`;
        if (seen.has(key)) throw new Error('课程目录包含重复课程。');
        seen.add(key);
        courses.push({ ...own, url: u.href });
      }
      if (!courses.length) return { state: 'waiting' };
      if (courses.length > 500 || courses.some(c => c.accountKey !== courses[0].accountKey)) throw new Error('课程目录账户不一致。');
      return { state: 'directory', data: { accountKey: courses[0].accountKey, courses } };
    }
    if (current.hostname === HOME_HOST) {
      const course = { ...identity(current, true), name: clean(document.title).slice(0, 300) };
      const frame = document.querySelector('#frame_content-zy');
      const raw = frame?.getAttribute('src');
      const u = raw ? official(new URL(raw, current.href).href) : null;
      if (u && u.hostname === LIST_HOST && u.pathname === LIST_PATH) {
        if (!same(course, identity(u))) throw new Error('课程主页与作业列表不匹配。');
        course.workListUrl = u.href;
      }
      if (auto && !course.workListUrl && !auto.workClicked) {
        const tab = document.querySelector('#nav_20054');
        if (tab) { auto.workClicked = true; tab.click(); }
      }
      return { state: 'context', data: course };
    }
    const own = identity(current);
    if (context && !same(own, context)) throw new Error('当前课程与导入中的课程不匹配。');
    if (current.pathname === PREVIEW_PATH) {
      const workId = current.searchParams.get('workId');
      if (!context?.workId || workId !== context.workId || current.searchParams.getAll('workId').length !== 1) throw new Error('作业预览身份不匹配。');
      const title = clean(document.querySelector('h2.mark_title')?.textContent);
      if (!title || title !== context.title) return { state: 'metadata', data: { deadlineText: null, timeText: null } };
      for (const p of document.querySelectorAll('.detailsHead .infoHead > p')) {
        if (!/^作答时间\s*[:：]/.test(clean(p.textContent))) continue;
        const ems = p.querySelectorAll('em');
        const deadlineText = clean(ems[1]?.textContent);
        const timeText = clean(p.textContent);
        if (ems.length === 2 && deadlineText && deadlineText.length <= 80 && timeText.length <= 160) return { state: 'metadata', data: { deadlineText, timeText } };
      }
      return { state: 'metadata', data: { deadlineText: null, timeText: null } };
    }
    const list = document.querySelector('.task-list');
    if (!list) return { state: 'waiting' };
    for (const [key, expected] of [['courseId', own.courseId], ['classId', own.classId], ['cpi', own.accountKey]]) {
      if (list.querySelector('#' + key)?.value !== expected) throw new Error('作业页身份字段与地址不匹配。');
    }
    if (list.querySelector('#status')?.value !== '0') throw new Error('请切换到“全部”作业后重新读取。');
    const page = document.querySelector('#page');
    if (page && (page.children.length > 0 || clean(page.textContent))) throw new Error('当前列表包含分页，不能确认本课程已全部读取。');
    const items = Array.from(document.querySelectorAll('.bottomList > ul > li[data]'));
    const counts = Array.from(document.querySelectorAll('.work-progress-box > span')).map(el => clean(el.textContent)).map(t => t.match(/^(\d+)\s*\/\s*(\d+)$/)).filter(Boolean);
    const emptyText = clean(list.textContent).includes('暂无作业');
    if (!counts.length && !items.length && !emptyText) return { state: 'waiting' };
    if (!counts.length && items.length) throw new Error('未取得作业总数，无法确认完整列表。');
    const total = counts.length ? Number(counts[0][2]) : 0;
    if (counts.some(c => Number(c[2]) !== total) || total > 1000 || items.length !== total) throw new Error('作业总数与当前列表不一致，未完成导入。');
    if (!total && !emptyText) return { state: 'waiting' };
    const seen = new Set();
    const tasks = items.map(item => {
      const url = official(item.getAttribute('data'));
      if (!url || url.href.includes('#') || url.hostname !== LIST_HOST || url.pathname !== TASK_PATH || !same(own, identity(url)) ||
          ['answerId', 'enc'].some(key => url.searchParams.getAll(key).length !== 1 || !url.searchParams.get(key)?.trim())) throw new Error('作业链接与当前课程不匹配。');
      const workId = url.searchParams.get('workId');
      if (!id(workId) || url.searchParams.getAll('workId').length !== 1 || seen.has(workId)) throw new Error('作业标识缺失或重复。');
      seen.add(workId);
      const title = clean(item.querySelector('.right-content > p.overHidden2')?.textContent);
      const statusText = clean(item.querySelector('p.status')?.textContent);
      if (!title || title.length > 500 || !statusText || statusText.length > 100) throw new Error('作业标题或状态不完整。');
      return { id: workId, title, statusText, deadline: null, url: url.href };
    });
    return { state: 'ready', data: { schemaVersion: 1, source: 'chaoxing', accountKey: own.accountKey, collectedAt: new Date().toISOString(),
      courses: [{ id: own.courseId, classId: own.classId, name: context?.name || `课程 ${own.courseId}`, complete: true, tasks }] } };
  } catch (error) { return { state: 'error', message: error instanceof Error ? error.message : '读取失败。' }; }
}

let context = null;
let cancelled = false;
let auto = null;
export function start(value = null) { context = value && 'sync' in value ? value.course || null : value; auto = value?.sync ? {} : null; cancelled = false; return poll(); }
export function poll() { return JSON.stringify(cancelled ? { state: 'idle' } : inspectPage(context, globalThis, auto)); }
export function cancel() { cancelled = true; context = null; return JSON.stringify({ state: 'idle' }); }
