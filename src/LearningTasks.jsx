import { Fragment, useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronRight, Clock3, ExternalLink, FileDown, RefreshCw } from 'lucide-react';
import { learningCourseKey, learningDeadlineGroup, learningDeadlineInfo, learningSummary, learningTasks } from '../shared/learning.mjs';
import { readLearningFile, readLearningText } from './useLearning.js';
import AndroidInstallLink from './AndroidInstallLink.jsx';
import './LearningTasks.css';
import { isNativeApp } from './nativeBridge.js';

const dateTime = value => new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
function useDeadlineNow(enabled) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled) return;
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 60000);
    window.addEventListener('focus', update);
    return () => { clearInterval(timer); window.removeEventListener('focus', update); };
  }, [enabled]);
  return now;
}
function Deadline({ task, now }) {
  const time = learningDeadlineInfo(task, now);
  return <span className={`learning-deadline ${time.expired ? 'learning-expired' : ''}`}><Clock3 size={12}/><span>{time.label}{time.relative ? <small>{time.relative}</small> : null}</span></span>;
}
function AppSyncEntry({ onSync }) {
  if (isNativeApp()) return <div className="learning-app-entry"><button className="primary-button" onClick={onSync}>同步学习通作业<RefreshCw size={16}/></button></div>;
  const android = /Android/i.test(navigator.userAgent);
  return <div className="learning-app-entry">{android ? <><a className="primary-button" href="cwnu://learning/sync">一键同步作业<RefreshCw size={16}/></a><p className="learning-note">登录后自动同步课程作业。</p><AndroidInstallLink className="text-button"/></> : <><p className="paragraph muted">请在 Android 应用中登录并同步</p><AndroidInstallLink className="primary-button"/></>}</div>;
}
function OfficialEntry() { return isNativeApp() ? null : <a className="secondary-button" href="https://i.chaoxing.com/" target="_blank" rel="noopener noreferrer">打开学习通<ExternalLink size={16}/></a>; }

function SyncResult({ learning }) {
  const report = learning.syncResult;
  if (!report) return learning.syncMessage ? <p className="learning-note" role="status">{learning.syncMessage}</p> : null;
  const stale = (learning.snapshot?.courses || []).filter(course => report.stale?.includes(learningCourseKey(course)));
  return <div className="learning-note" role="status">
    <p>本次同步：成功 {report.saved} 门，失败 {report.failures} 门。</p>
    {stale.map(course => {
      const key = learningCourseKey(course);
      const stamp = learning.courseCollectedAt[key];
      return <p key={key}>{course.name} · 使用上次记录{stamp ? ` · ${dateTime(stamp)}` : ''}</p>;
    })}
  </div>;
}

const deadlineHeadings = {
  dated: '已知截止时间 · 从早到晚',
  original: '仅有截止原文 · 无法确定先后，按课程列出',
  unknown: '截止时间未知 · 按课程列出',
};

export default function LearningTasks({ learning, onImport, onTask }) {
  const [status, setStatus] = useState('未交');
  const [sort, setSort] = useState('deadline');
  const snapshot = learning.snapshot;
  const now = useDeadlineNow(Boolean(snapshot?.courses.some(course => course.tasks.some(task => task.deadline))));
  if (!snapshot) return <div className="empty learning-empty"><BookOpen size={30} strokeWidth={1.4}/><p>学习通作业</p><SyncResult learning={learning}/><AppSyncEntry onSync={onImport}/></div>;
  const summary = learningSummary(snapshot);
  const tasks = learningTasks(snapshot, { status, sort });
  return <div className="learning-tasks">
    <div className="learning-source"><strong>学习通作业</strong><button className="text-button" onClick={onImport}>同步作业<RefreshCw size={14}/></button></div>
    <SyncResult learning={learning}/><p className="learning-scope">本机保存 {summary.courses} 门课程 · 最近读取 {dateTime(snapshot.collectedAt)}</p>
    <div className="learning-toolbar"><div className="filter-chips">{[{ name: '未交', count: summary.pending }, { name: '待批阅', count: summary.reviewing }, { name: '其他', count: summary.other }].map(filter => <button className={status === filter.name ? 'selected' : ''} key={filter.name} aria-pressed={status === filter.name} onClick={() => setStatus(filter.name)}>{filter.name}<small>{filter.count}</small></button>)}</div><label className="learning-sort"><select aria-label="作业排序" value={sort} onChange={event => setSort(event.target.value)}><option value="deadline">按截止时间</option><option value="course">按课程</option></select></label></div>
    {tasks.length ? <div className="learning-task-list">{tasks.map((task, index) => {
      const group = learningDeadlineGroup(task);
      const showHeading = sort === 'deadline' && (!index || group !== learningDeadlineGroup(tasks[index - 1]));
      return <Fragment key={task.key}>{showHeading && <h3 className="learning-sort-heading">{deadlineHeadings[group]}</h3>}<button className="learning-task" onClick={() => onTask(task)}><span className="learning-task-copy"><strong>{task.title}</strong><span className="learning-course-name">{task.courseName}</span>{learning.syncResult?.stale?.includes(learningCourseKey({ id: task.courseId, classId: task.classId })) && <small>上次记录</small>}<Deadline task={task} now={now}/></span><span className="learning-task-end"><small className={status === '未交' ? 'learning-pending' : ''}>{task.statusText}</small><ChevronRight size={16}/></span></button></Fragment>;
    })}</div> : <div className="empty learning-no-tasks"><BookOpen size={26} strokeWidth={1.4}/><p>{status === '其他' ? '没有其他状态的作业' : `没有${status}作业`}</p></div>}
    {summary.incomplete ? <p className="learning-note">{summary.incomplete} 门课程未完整读取，请在应用中重新同步。</p> : null}
    <p className="learning-note">当前显示本机记录，最新作业与时间可在应用中同步。</p>
  </div>;
}

export function LearningImport({ learning, onImport, onClose }) {
  const input = useRef(null);
  const request = useRef(0);
  const [candidate, setCandidate] = useState(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [pasted, setPasted] = useState('');
  const selectFile = async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    const id = ++request.current;
    setReading(true); setCandidate(null); setError('');
    try { const value = await readLearningFile(file); if (id === request.current) setCandidate(value); }
    catch (failure) { if (id === request.current) setError(failure.message); }
    finally { if (id === request.current) setReading(false); event.target.value = ''; }
  };
  const summary = candidate ? learningSummary(candidate) : null;
  const switchesAccount = candidate && learning.snapshot && candidate.accountKey !== learning.snapshot.accountKey;
  return <div className="learning-import">
    <AppSyncEntry/>
    <details className="learning-developer"><summary>开发选项</summary>
      <p className="learning-note">导入已读取的所选课程作业，用于浏览器联调。</p>
      <input ref={input} className="learning-file" tabIndex={-1} type="file" accept=".json,application/json" aria-label="导入作业文件" onChange={selectFile}/>
      <button className="secondary-button" disabled={reading} onClick={() => input.current?.click()}><FileDown size={17}/>{reading ? '正在读取作业…' : '导入作业文件'}</button>
      <details className="learning-paste"><summary>粘贴导入数据</summary><textarea aria-label="学习通作业导入数据" rows={6} value={pasted} onChange={event => setPasted(event.target.value)} placeholder="粘贴作业导入数据"/><button className="secondary-button" disabled={reading || !pasted.trim()} onClick={() => { request.current += 1; setCandidate(null); setError(''); try { setCandidate(readLearningText(pasted)); setPasted(''); } catch (failure) { setError(failure.message); } }}>读取预览</button></details>
      {error ? <p className="learning-error" role="alert">{error}</p> : null}
      {candidate ? <><div className="import-preview"><div><span>所选课程</span><strong>{summary.courses} 门</strong></div><div><span>作业</span><strong>{summary.tasks} 项</strong></div><div><span>未交 / 待批阅</span><strong>{summary.pending} / {summary.reviewing} 项</strong></div><div><span>其他状态</span><strong>{summary.other} 项</strong></div><div><span>读取时间</span><strong>{dateTime(candidate.collectedAt)}</strong></div></div><div className="learning-preview-courses">{candidate.courses.map(course => <div key={learningCourseKey(course)}><strong>{course.name}</strong><span>{course.tasks.length} 项{course.complete ? '' : ' · 未完整读取'}</span></div>)}</div><p className="learning-note">{switchesAccount ? '将切换学习通账号，并替换本机作业记录。' : '更新所选课程的作业，保留其他已导入课程。'}</p><button className="primary-button" onClick={() => { try { onImport(candidate); onClose(); } catch (failure) { setError(failure.message); } }}>确认导入</button></> : null}
    </details>
  </div>;
}

export function LearningAccount({ learning, onImport, onView, onClear }) {
  const [error, setError] = useState('');
  const snapshot = learning.snapshot;
  return <div className="learning-account">
    <SyncResult learning={learning}/>
    {snapshot ? <><div className="binding-status"><BookOpen size={21}/>作业已导入<small>本机保存</small></div><div className="info-box"><span>已同步 {snapshot.courses.length} 门课程</span><strong>{learningSummary(snapshot).tasks} 项作业</strong></div><p className="footnote">最近读取 {dateTime(snapshot.collectedAt)}</p><button className="primary-button" onClick={onView}>查看作业</button><button className="secondary-button" onClick={onImport}>同步作业</button><button className="text-button learning-clear" onClick={() => { try { onClear(); } catch (failure) { setError(failure.message); } }}>清除本机作业</button></> : <><p className="sheet-intro">登录后自动同步课程作业</p><button className="primary-button" onClick={onImport}>在应用中同步</button></>}
    {error ? <p className="learning-error" role="alert">{error}</p> : null}
    <OfficialEntry/>
    <p className="learning-note">在 Android 应用中登录并同步，作业保存在本机。</p>
  </div>;
}

export function LearningTaskDetails({ task, learning, onOpen }) {
  const now = useDeadlineNow(Boolean(task.deadline));
  const time = learningDeadlineInfo(task, now);
  const collectedAt = learning.courseCollectedAt[learningCourseKey({ id: task.courseId, classId: task.classId })] || learning.snapshot?.collectedAt;
  return <><h3 className="learning-detail-title">{task.title}</h3><div className="detail-grid"><span>课程<strong>{task.courseName}</strong></span><span>状态<strong>{task.statusText}</strong></span><span>时间<strong>{time.label}{time.relative ? <><br/>{time.relative}</> : null}</strong></span><span>读取时间<strong>{dateTime(collectedAt)}</strong></span></div>{task.timeText && task.deadlineText ? <p className="learning-note">{task.timeText}</p> : null}{!task.courseComplete ? <p className="learning-note">此课程未完整读取，请在应用中重新同步。</p> : null}{isNativeApp() ? <button className="primary-button" onClick={onOpen}>打开学习通作业<ExternalLink size={16}/></button> : <a className="primary-button" href={task.url} target="_blank" rel="noopener noreferrer">打开学习通作业<ExternalLink size={16}/></a>}<p className="learning-note">链接过期时，请在应用中重新同步。</p></>;
}
