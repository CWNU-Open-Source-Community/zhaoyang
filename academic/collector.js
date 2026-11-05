import { normalizeTimetable } from '../shared/timetable.mjs';

export const WEBVPN_ACADEMIC = '/https/513935263772404239354537256e68376b74a107323f47a0837f7923ef8ac463/student';
export function allowsPage(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && (!u.port || u.port === '443') && (
      (u.hostname === 'jwxt.cwnu.edu.cn' && /^\/student\/for-std\/course-table\/?$/.test(u.pathname)) ||
      (u.hostname === 'webvpn.cwnu.edu.cn' && (u.pathname === WEBVPN_ACADEMIC + '/for-std/course-table' || u.pathname === WEBVPN_ACADEMIC + '/for-std/course-table/'))
    );
  } catch { return false; }
}

let result = { state: 'idle' };
let runId = 0;
const response = () => JSON.stringify(result);
export function poll() { return response(); }

function pageConfiguration() {
  if (!allowsPage(location.href)) throw new Error('请先进入学校的学生课表页面。');
  const scripts = Array.from(document.scripts).filter(s => !s.src).map(s => s.textContent || '').filter(s => s.includes('var schedules = []'));
  const source = scripts.join('\n');
  const biz = source.match(/\bvar\s+bizTypeId\s*=\s*(\d+)\s*;/);
  const person = source.match(/data\[['"]stdPersonId['"]\]\s*=\s*(\d+)\s*;/);
  const semesterId = document.querySelector('#allSemesters')?.value;
  if (!biz || !person || !/^\d+$/.test(semesterId || '')) throw new Error('课表页尚未准备完成，请稍后点击重新读取。');
  // JSON embedded by the official page; decode a JSON string, never execute source text.
  const literal = source.match(/var\s+semesters\s*=\s*JSON\.parse\(\s*'((?:\\.|[^'\\])*)'\s*\)/);
  if (!literal || literal[1].includes('"') && /(?<!\\)"/.test(literal[1])) throw new Error('学校学期配置格式已变化，请更新适配。');
  const semesters = JSON.parse(JSON.parse('"' + literal[1] + '"'));
  const semester = semesters.find(s => String(s.id) === semesterId);
  if (!semester) throw new Error('无法读取所选学期。');
  return { bizTypeId: Number(biz[1]), personId: Number(person[1]), semesterId, semester };
}

function request(path, data, method = 'GET') {
  return new Promise((resolve, reject) => {
    // The school's jQuery/XHR includes its own WebVPN rewriting and current same-origin session.
    if (typeof window.jQuery?.ajax !== 'function') { reject(new Error('学校课表加载组件尚未就绪。')); return; }
    window.jQuery.ajax({ url: '/student/' + path, type: method, dataType: 'json', timeout: 15000,
      ...(method === 'POST' ? { contentType: 'application/json', data: JSON.stringify(data) } : { data }),
      success(value) { resolve(value); },
      error(_xhr, status) { reject(new Error(status === 'timeout' ? '读取学校课表超时，请检查网络后重试。' : '未能读取学校课表，请确认登录仍有效后重试。')); },
    });
  });
}

export function start() {
  if (result.state === 'loading') return response();
  const id = ++runId;
  result = { state: 'loading' };
  (async () => {
    try {
      const config = pageConfiguration();
      const courses = await request('for-std/course-table/get-data', { bizTypeId: config.bizTypeId, semesterId: config.semesterId });
      if (!Array.isArray(courses.lessonIds) || !Number.isInteger(courses.timeTableLayoutId)) throw new Error('学校未返回课程清单，请重新登录后重试。');
      const [layout, datum] = await Promise.all([
        request('ws/schedule-table/timetable-layout', { timeTableLayoutId: courses.timeTableLayoutId }, 'POST'),
        courses.lessonIds.length ? request('ws/schedule-table/datum', { lessonIds: courses.lessonIds, studentId: null, stdPersonId: config.personId, weekIndex: null }, 'POST') : Promise.resolve({ result: { lessonList: [], scheduleList: [], scheduleGroupList: [] } }),
      ]);
      if (id !== runId) return;
      if (!allowsPage(location.href) || document.querySelector('#allSemesters')?.value !== config.semesterId) throw new Error('读取期间切换了学期，请重新读取。');
      result = { state: 'ready', data: normalizeTimetable({ courses, datum, layout, accountKey: String(config.personId), semester: config.semester }) };
    } catch (error) {
      if (id === runId) result = { state: 'error', message: error instanceof Error ? error.message : '课表读取失败，请重试。' };
    }
  })();
  return response();
}

export function cancel() { runId++; result = { state: 'idle' }; return response(); }
export function download() {
  if (result.state !== 'ready') throw new Error('请先读取课表。');
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([JSON.stringify(result.data)], { type: 'application/json' }));
  a.href = url; a.download = 'cwnu-timetable-' + result.data.semester.id + '.json';
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
