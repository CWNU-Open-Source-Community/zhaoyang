import { useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, EyeOff, FileDown, RefreshCw } from 'lucide-react';
import { activeCourses, COURSES, IMPORT_COURSE, TIMES, WEEKDAYS, weekDate } from './data';
import { arrangeCourseBlocks, dateInChina, formatDate, importedCourseList, importedWeekCourses, teachingWeek, timetableSummary, selectWeekDay, weekDates } from './timetableView.js';
import { readTimetableFile } from './useTimetable.js';
import './timetable.css';
import { isNativeApp } from './nativeBridge.js';

function IconButton({ icon: Icon, label, onClick, disabled }) {
  return <button className="icon-button" aria-label={label} title={label} onClick={onClick} disabled={disabled}><Icon size={20} strokeWidth={1.75}/></button>;
}

function Empty({ title, children }) {
  return <div className="empty timetable-empty"><CalendarDays size={30} strokeWidth={1.4}/><p>{title}</p>{children}</div>;
}

export function TimetableImport({ timetable, onImport, onExample, onShowImported, onClose }) {
  const input = useRef(null);
  const request = useRef(0);
  const [candidate, setCandidate] = useState(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const selectFile = async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    const id = ++request.current;
    setReading(true); setError(''); setCandidate(null);
    try { const snapshot = await readTimetableFile(file); if (id === request.current) setCandidate(snapshot); }
    catch (failure) { if (id === request.current) setError(failure.message || '课表文件格式有误，请重新导出后再试。'); }
    finally { if (id === request.current) setReading(false); event.target.value = ''; }
  };
  const summary = candidate ? timetableSummary(candidate) : null;
  return <div className="timetable-import">
    <p className="paragraph muted">选择已导出的课表文件。确认后保存在本机，更新时重新导入。</p>
    <input ref={input} className="timetable-file" type="file" tabIndex={-1} accept=".json,application/json" aria-label="导入课表文件" onChange={selectFile}/>
    <button className="secondary-button" disabled={reading} onClick={() => input.current?.click()}><FileDown size={17}/>{reading ? '正在读取课表…' : '导入课表文件'}</button>
    {error ? <p className="timetable-error" role="alert">{error}</p> : null}
    {candidate ? <><div className="import-preview"><div><span>学期</span><strong>{candidate.semester.name}</strong></div><div><span>课程</span><strong>{summary.courses} 门</strong></div><div><span>已有安排</span><strong>{summary.scheduled} 门 · {summary.sessions} 次</strong></div><div><span>待安排</span><strong>{summary.unassigned} 门</strong></div></div><button className="primary-button" onClick={() => { try { onImport(candidate); onClose(); } catch (failure) { setError(failure.message); } }}>确认导入</button></> : null}
    {timetable.snapshot && timetable.mode !== 'imported' ? <button className="secondary-button" onClick={onShowImported}>查看已导入课表</button> : null}
    <a className="setting-row timetable-portal" href="https://webvpn.cwnu.edu.cn/https/513935263772404239354537256e6837646bb81f707253b998243222fed1896e02" target="_blank" rel="noreferrer"><span className="row-copy"><strong>打开学校门户</strong><small>在学校门户中查看教务课表</small></span><ExternalLink size={17}/></a>
    <button className="text-button timetable-example" onClick={onExample}>查看示例课表<ChevronRight size={14}/></button>
  </div>;
}

export function AcademicAccount({ timetable, onImport, onView, onClear }) {
  const [error, setError] = useState('');
  const snapshot = timetable.snapshot;
  return <>
    {timetable.syncMessage && <p className="footnote" role="status">{timetable.syncMessage}</p>}
    {snapshot ? <><div className="binding-status"><CalendarDays size={21}/>课表已导入<small>本机保存</small></div><div className="info-box"><span>{snapshot.semester.name}</span><strong>{timetableSummary(snapshot).courses} 门课程</strong></div><p className="footnote">{new Date(snapshot.importedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })} 导入</p><button className="primary-button" onClick={onView}>查看课表</button><button className="secondary-button" onClick={onImport}><RefreshCw size={16}/>更新课表</button><button className="text-button timetable-clear" onClick={() => { try { onClear(); } catch (failure) { setError(failure.message); } }}>清除本机课表</button></> : <><p className="sheet-intro">导入教务课表</p><p className="paragraph muted">{isNativeApp() ? '登录学校教务后同步本人课表。' : '导入后可查看每周课程和全部选课。'}</p><button className="primary-button" onClick={onImport}>{isNativeApp() ? '登录并同步课表' : '导入课表文件'}</button></>}
    {error ? <p className="timetable-error" role="alert">{error}</p> : null}
  </>;
}

export function AllTimetableCourses({ snapshot, hidden, open }) {
  const courses = importedCourseList(snapshot);
  return <div className="all-timetable-courses">{courses.map(course => <button className="setting-row" key={course.id} onClick={() => open('course', course)}><span className="row-copy"><strong>{course.name}</strong><small>{course.credits === null ? '' : `${course.credits} 学分 · `}{course.sessions.length ? `${course.sessions.length} 次安排` : '上课时间待安排'}{course.published ? '' : ' · 未发布'}</small></span>{hidden.includes(course.id) ? <EyeOff size={16}/> : <ChevronRight size={17}/>}</button>)}</div>;
}

export default function SchedulePage({ state, open, week, setWeek, view, setView, pickedDate, setPickedDate, timetable, onImport, onExample }) {
  const imported = timetable.mode === 'imported' && timetable.snapshot;
  const demo = timetable.mode === 'demo';
  const today = dateInChina();
  const currentWeek = imported ? teachingWeek(imported.semester, today) : 9;
  const maxWeek = imported ? imported.semester.weekCount : 20;
  const dates = imported ? weekDates(imported.semester, week) : WEEKDAYS.map((_, index) => { const date = weekDate(week, index); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; });
  const scope = imported ? JSON.stringify([imported.accountKey, imported.semester.id]) : 'demo';
  const day = selectWeekDay(dates, pickedDate?.scope === scope ? pickedDate.date : null, today);
  const dateLabels = dates.map(date => WEEKDAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]);
  const hidden = imported ? timetable.hidden : state.hidden;
  const courses = imported ? importedWeekCourses(imported, week, hidden) : demo ? activeCourses(week, hidden, state.imported) : [];
  const blocks = arrangeCourseBlocks(courses);
  const units = imported ? imported.units : TIMES.map((startTime, index) => ({ index: index + 1, startTime }));
  const dayCourses = courses.filter(course => course.day === day).sort((a, b) => a.start - b.start);
  const hiddenCount = imported ? imported.courses.filter(course => hidden.includes(course.id)).length : [...COURSES, ...(state.imported ? [IMPORT_COURSE] : [])].filter(course => hidden.includes(course.id)).length;
  const currentLabel = imported && today < imported.semester.startDate ? '开学周' : imported && today > imported.semester.endDate ? '末周' : '本周';
  return <div className="page schedule-page"><header className="page-header"><h1>课表</h1><div className="header-actions"><IconButton icon={EyeOff} label="已隐藏的课程" onClick={() => open('hidden')}/><IconButton icon={FileDown} label="导入课表" onClick={onImport}/></div></header>
    {timetable.syncMessage && <p className="footnote" role="status">{timetable.syncMessage} <button className="text-button" disabled={timetable.syncLoading} onClick={onImport}>重新同步课表</button></p>}
    {!imported && !demo ? <Empty title="还没有课表"><button className="primary-button" onClick={onImport}>{isNativeApp() ? '登录并同步课表' : '导入课表文件'}</button>{!isNativeApp() ? <button className="text-button" onClick={onExample}>查看示例课表<ChevronRight size={14}/></button> : null}</Empty> : <>
      <div className="schedule-controls"><div className="week-picker"><IconButton icon={ChevronLeft} label="上一周" disabled={week <= 1} onClick={() => setWeek(week - 1)}/><button onClick={() => open('weeks')} className="week-title">第 {week} 周<ChevronDown size={14}/></button><IconButton icon={ChevronRight} label="下一周" disabled={week >= maxWeek} onClick={() => setWeek(week + 1)}/></div><button className={`current-week ${week === currentWeek ? 'is-current' : ''}`} onClick={() => setWeek(currentWeek)}>{week === currentWeek ? currentLabel : `回到${currentLabel}`}</button></div>
      <div className="schedule-subhead"><span>{Number(dates[0].slice(0, 4))}年{Number(dates[0].slice(5, 7))}月</span><div className="segments view-segments" role="tablist">{['周', '日'].map(option => <button role="tab" aria-selected={view === option} className={view === option ? 'selected' : ''} key={option} onClick={() => setView(option)}>{option}</button>)}</div></div>
      <div className="week-grid"><div className="period-corner">节</div>{dateLabels.map((label, index) => <button className={`day-header ${dates[index] === today ? 'today' : ''} ${view === '日' && day === index ? 'picked' : ''}`} key={label} onClick={() => { setPickedDate({ scope, date: dates[index] }); setView('日'); }} aria-label={`查看${formatDate(dates[index])}课程`}><span>{label}</span><strong>{Number(dates[index].slice(8))}</strong></button>)}</div>
      {view === '周' ? <div className="timetable" style={{ '--unit-count': units.length }}><div className="timetable-lines" aria-hidden="true">{units.map(unit => <div key={unit.index}><strong>{unit.index}</strong><span>{unit.startTime}</span></div>)}</div><div className="timetable-courses">{blocks.map(course => <button key={course.id} onClick={() => open('course', course)} className={`course-block ${course.color}`} style={{ gridColumn: course.day + 1, gridRow: `${course.start} / span ${course.span}`, '--course-lane': course.lane, '--course-lanes': course.lanes }} aria-label={`${course.name}，周${dateLabels[course.day]}，第${course.startUnit || course.start}至${course.endUnit || course.start + course.span - 1}节，${course.room}`}><strong>{course.name}</strong><span>{course.shortRoom}</span></button>)}</div></div> : <div className="day-courses"><div className="day-label">{formatDate(dates[day])} · 周{dateLabels[day]}</div>{dayCourses.length ? dayCourses.map(course => <button className={`day-course ${course.color}`} key={course.id} onClick={() => open('course', course)}><div><strong>{course.startTime || units[course.start - 1]?.startTime}</strong><small>第{course.startUnit || course.start}–{course.endUnit || course.start + course.span - 1}节</small></div><span><strong>{course.name}</strong><small>{course.room}</small></span><ChevronRight size={17}/></button>) : <Empty title="这一天没有课程"><button className="text-button" onClick={() => setView('周')}>查看整周</button></Empty>}</div>}
      <div className="schedule-footer"><span>{imported ? imported.semester.name : '2026–2027 秋季学期'}</span><span>{imported ? '已导入 · 本机课表' : '示例课表'}</span></div>
      {hiddenCount ? <button className="hidden-hint" onClick={() => open('hidden')}><EyeOff size={14}/>{hiddenCount} 门课程已隐藏<ChevronRight size={14}/></button> : null}
      {imported ? <button className="setting-row all-courses-entry" onClick={() => open('allCourses')}><span className="row-copy"><strong>全部课程</strong><small>{timetableSummary(imported).courses} 门{timetableSummary(imported).unassigned ? ` · ${timetableSummary(imported).unassigned} 门待安排` : ''}</small></span><ChevronRight size={17}/></button> : null}
    </>}
  </div>;
}
