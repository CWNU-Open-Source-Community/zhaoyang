import ClearLocalRecords, { ClearStatus, useClearLocalRecords } from './ClearLocalRecords.jsx';
import Segments from './Segments.jsx';
import { lazy, Suspense, useId, useState, useEffect, useRef, useCallback } from 'react';
import { AnimatePresence, motion, useReducedMotion, useDragControls, useIsPresent } from 'motion/react';
import { ArrowUpRight, Bell, BookOpen, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, CreditCard, ExternalLink, GraduationCap, History, Landmark, Link2, MapPin, Palette, RefreshCw, ScanLine, Search, Settings2, ShieldCheck, Sparkles, UserRound, Wallet, X, Zap, Clock3, Bookmark, Plus, EyeOff, FileDown, SlidersHorizontal, CircleAlert, CheckCircle2, Circle, Copy, LogOut, ChevronUp, RotateCcw, BellRing } from 'lucide-react';
import { COURSES, IMPORT_COURSE, EXAMS, GRADES, DEFAULT_STATE, TIMES, WEEKDAYS } from './data';
import CampusServiceIcon from './CampusServiceIcons.jsx';
import CompactCampusIcon from './CompactCampusIcons.jsx';
import DemoCodeDisplay from './DemoCodeDisplay.jsx';
import LiveCodeDisplay from './LiveCodeDisplay.jsx';
import LiveCampusPage, { CAMPUS_SERVICES, CampusConnectionDetails } from './LiveCampusPage.jsx';
import useCampusConnection from './useCampusConnection.js';
import useCampusModules from './useCampusModules.js';
import { LiveElectricity, LiveTransactions } from './LiveCampusDetails.jsx';
import { campusStateLabel, campusUpdateLabel, formatCampusBalance } from './campusClient.js';
import useTimetable from './useTimetable.js';
import SchedulePage, { AcademicAccount, AllTimetableCourses, TimetableImport } from './Timetable.jsx';
import { formatDate, importedCourseList, teachingWeek, weekPosition } from './timetableView.js';
import useLearning from './useLearning.js';
import LearningTasks, { LearningAccount, LearningImport, LearningTaskDetails } from './LearningTasks.jsx';
import { bookmarkDetails, bookmarkIds } from './noticeBookmarks.js';
import { usePreferenceSave } from './usePreferenceSave.js';
import useNotices from './useNotices.js';
import Notices, { NoticeDetails, NoticeSourcePicker } from './Notices.jsx';
import './appearance.css';
import './life-services.css';
import { isNativeApp, nativeAction, nativeRequest } from './nativeBridge.js';
import './native.css';

const LifeServices = lazy(() => import('./LifeServices.jsx'));

const STORAGE_KEY = 'cwnu-campus-demo-v1';
const DEFAULT_APPEARANCE = { fontScale: 1, lineSpacing: 'compact' };
const DEMO_ROOM_FEES = { '华凤 5舍 306': 34.8, '华凤 5舍 308': 18.2, '华凤 8舍 402': 52.6 };
const NAV = [{ id: 'card', label: '朝阳码' },{ id: 'schedule', label: '课表' },{ id: 'study', label: '学习' },{ id: 'notices', label: '公告' },{ id: 'profile', label: '我的' }];
const nowTime = () => new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
function loadState() {
  try {
    const state = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (state?.version === 1) {
      const saved = bookmarkIds(state.saved);
      return { ...DEFAULT_STATE, ...state, saved, savedNotices: bookmarkDetails(saved, state.savedNotices) };
    }
  } catch { /* Fall back to the initial preferences. */ }
  return DEFAULT_STATE;
}
function IconButton({ icon: Icon, art, label, onClick, className = '', ...props }) { return <button className={`icon-button ${art ? 'compact-icon-button' : ''} ${className}`} aria-label={label} title={label} onClick={onClick} {...props}>{art ? <CompactCampusIcon name={art}/> : <Icon size={20} strokeWidth={1.75}/>}</button>; }
function SectionHead({ title, action, onClick }) { return <div className="section-head"><h2>{title}</h2>{action ? <button className="text-button" onClick={onClick}>{action}<ChevronRight size={15}/></button> : null}</div>; }
function Row({ icon: Icon, art, title, subtitle, value, onClick, children }) { return <button className="setting-row" onClick={onClick}>{art ? <span className="row-icon compact-row-icon"><CompactCampusIcon name={art}/></span> : Icon ? <span className="row-icon"><Icon size={20} strokeWidth={1.7}/></span> : null}<span className="row-copy"><strong>{title}</strong>{subtitle ? <small>{subtitle}</small> : null}</span>{children || <><span className="row-value">{value}</span><ChevronRight size={17}/></>}</button>; }
function Toggle({ checked, onChange, label }) { return <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`toggle ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}><span/></button>; }
function ToggleRow({ title, subtitle, checked, onChange }) { return <div className="toggle-row"><span><strong>{title}</strong>{subtitle ? <small>{subtitle}</small> : null}</span><Toggle checked={checked} onChange={onChange} label={title}/></div>; }
function Empty({ icon: Icon = CheckCircle2, title, action, onClick }) { return <div className="empty"><Icon size={30} strokeWidth={1.4}/><p>{title}</p>{action ? <button className="text-button" onClick={onClick}>{action}</button> : null}</div>; }
function CampusDrawing() { return <svg className="campus-drawing" viewBox="0 0 240 150" fill="none" aria-hidden="true"><g stroke="currentColor" strokeWidth="1"><path d="M10 134h220M24 128h192M38 124V79h164v45M34 79h172l-12-8H47l-13 8ZM50 70V48h140v22M44 48h152l-12-8H58l-14 8ZM72 39V22h96v17M64 22h112L159 9H81L64 22Z"/><path d="M102 124V94c0-22 36-22 36 0v30M111 124V94c0-10 18-10 18 0v30M47 86h10v15H47zM69 86h10v15H69zM161 86h10v15h-10zM183 86h10v15h-10zM59 55h8v10h-8zM80 55h8v10h-8zM101 55h8v10h-8zM122 55h8v10h-8zM143 55h8v10h-8zM164 55h8v10h-8zM83 28h8v8h-8zM104 28h8v8h-8zM125 28h8v8h-8zM146 28h8v8h-8zM47 111h32M161 111h32M95 128v-4h50v4M89 132v-4h62v4"/><path d="M8 124v-15m0 8L1 110m7 1 7-8M222 124v-26m0 15-8-9m8 2 9-10"/></g></svg>; }

function Sheet({ title, children, onClose, describedBy, restoreFocus }) {
  const panel = useRef(null); const origin = useRef(document.activeElement); const reduced = useReducedMotion(); const drag = useDragControls(); const showing = useIsPresent();
  useEffect(() => {
    const dialog = panel.current;
    dialog?.querySelector('button')?.focus({ preventScroll: true });
    const handler = event => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } if (event.key === 'Tab') { const nodes = Array.from(panel.current?.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), summary, [tabindex="0"]') || []).filter(node => node.getClientRects().length > 0 && !node.closest('[inert]')); if (!nodes.length) return; const first = nodes[0], last = nodes[nodes.length - 1]; if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); } } };
    document.addEventListener('keydown', handler);
    return () => {
      document.removeEventListener('keydown', handler);
      if (!restoreFocus?.(dialog)) origin.current?.focus({ preventScroll: true });
    };
  }, [onClose, restoreFocus]);
  useEffect(() => { panel.current?.querySelector('button')?.focus({ preventScroll: true }); }, [title]);
  return <motion.div className="modal-layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0.1 : 0.18 }}><div className="scrim" onClick={onClose}/><motion.section ref={panel} className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" aria-describedby={describedBy} inert={showing ? undefined : true} initial={reduced ? { opacity: 0 } : { y: '100%' }} animate={reduced ? { opacity: 1 } : { y: 0 }} exit={reduced ? { opacity: 0 } : { y: '100%' }} transition={{ type: 'spring', stiffness: 390, damping: 38 }} drag="y" dragListener={false} dragControls={drag} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, info) => { if (info.offset.y > 110 || info.velocity.y > 650) onClose(); }}><div className="sheet-handle" onPointerDown={event => drag.start(event)}><span/></div><header className="sheet-heading"><h2 id="sheet-title">{title}</h2><IconButton icon={X} label="关闭" onClick={onClose}/></header><div className="sheet-body">{children}</div></motion.section></motion.div>;
}

function DemoRoomSettings({ initial, failure, onSave }) {
  const [room, setRoom] = useState(initial.room);
  const [threshold, setThreshold] = useState(initial.threshold);
  const [lowBalance, setLowBalance] = useState(initial.lowBalance);
  return <>
    <div className="sheet-balance"><small>{room} · 示例余额</small><strong>¥{DEMO_ROOM_FEES[room].toFixed(2)}</strong></div>
    <label className="field-label">选择寝室<select value={room} onChange={event => setRoom(event.target.value)}>
      {Object.keys(DEMO_ROOM_FEES).map(name => <option key={name}>{name}</option>)}
    </select></label>
    <ToggleRow title="低余额提醒" checked={lowBalance} onChange={setLowBalance}/>
    <label className="field-label">提醒阈值<select value={threshold} onChange={event => setThreshold(Number(event.target.value))}>
      {[10, 20, 30].map(limit => <option key={limit} value={limit}>低于 ¥{limit.toFixed(2)}</option>)}
    </select></label>
    {failure ? <p role="alert" className="preference-save-warning">{failure}，寝室与提醒设置尚未保存。</p> : null}
    <button className="primary-button" onClick={() => onSave({room, threshold, lowBalance})}>{failure ? '重试保存' : '保存设置'}</button>
  </>;
}

function DemoCardPage({ state, patch, open, onReturn }) {
  const [feeYuan, feeCents] = DEMO_ROOM_FEES[state.room].toFixed(2).split('.');
  const reduced = useReducedMotion();
  return <div className="page card-page"><header className="page-header"><h1>朝阳码</h1><button className="text-button live-example-entry" onClick={onReturn}>返回真实账户</button></header>
    <section className="student-card" aria-label="示例学生校园卡"><div className="card-school"><Landmark size={22} strokeWidth={1.4}/><span>西华师范大学</span><motion.span className="card-stamp" layoutId={reduced ? undefined : 'chaoyang-stamp'} transition={{ type: 'spring', stiffness: 420, damping: 42 }}>朝</motion.span></div><CampusDrawing/><div className="card-person"><h2>林同学</h2><p>计算机科学与技术</p><span>2024 0812 036</span></div><button className="code-button" onClick={() => open('demoCode')}><ScanLine size={21}/><span>打开朝阳码</span><ArrowUpRight size={19}/></button></section>
    <div className="account-heading"><h2>校园账户</h2><button className="text-button" onClick={() => open('transactions')}>消费记录<ChevronRight size={14}/></button></div>
    <div className="account-summary"><button className="balance-block" onClick={() => open('balance')}><span className="balance-label"><Wallet size={16}/>校园卡余额</span><strong><small>¥</small>128<span>.60</span></strong><span className="balance-foot">查看明细<ChevronRight size={13}/></span></button><button className="electricity-block" onClick={() => open('room')}><span className="balance-label"><Zap size={16}/>寝室电费</span><strong><small>¥</small>{feeYuan}<span>.{feeCents}</span></strong><span className="balance-foot">{state.room.replace('华凤 ', '')}<ChevronDown size={12}/></span></button></div>
    <div className="refresh-row"><span className="status-dot"/><span>{state.refresh} 更新</span><button onClick={() => { patch({ refresh: nowTime() }); }} aria-label="刷新校园账户"><RefreshCw size={13}/>刷新</button></div>
    <SectionHead title="校园服务"/><div className="campus-services">{CAMPUS_SERVICES.map(({title,art}) => <button key={title} onClick={() => title === '账单' ? open('transactions') : open('service',title)}><span><CampusServiceIcon name={art}/></span><strong>{title}</strong></button>)}</div>
  </div>;
}

function StudyPage({ state, patch, open, studySection, setStudySection, learning }) {
  const [term,setTerm] = useState('2025–2026 春');
  const grades = GRADES[term]; const average = (grades.reduce((sum,g) => sum+g.score*g.credits,0)/grades.reduce((sum,g) => sum+g.credits,0)).toFixed(1);
  return <div className="page study-page"><header className="page-header"><h1>学习</h1><IconButton icon={studySection === '待办' ? RefreshCw : BellRing} label={studySection === '待办' ? '同步学习通作业' : '示例提醒设置'} onClick={() => open(studySection === '待办' ? 'learningImport' : 'reminders')}/></header><Segments label="学习内容" options={['待办','考试','成绩','学分']} selected={studySection} onChange={setStudySection}>
    {studySection === '待办' ? <LearningTasks learning={learning} onImport={() => open('learningImport')} onTask={task => open('learningTask', task)}/> : null}
    {studySection === '考试' ? <><div className="section-head exams-title"><h2>示例考试安排</h2><span className="muted">{EXAMS.length} 场</span></div>{EXAMS.map(exam => <button className="exam-row" key={exam.id} onClick={() => open('exam',exam)}><span className="exam-date"><strong>{exam.day}</strong><small>{exam.month}</small></span><span className="exam-copy"><span className="exam-type">{exam.type}</span><strong>{exam.title}</strong><small>{exam.time} · {exam.room}</small></span><ChevronRight size={17}/></button>)}<p className="footnote">示例考试安排</p></> : null}
    {studySection === '成绩' ? <><p className="footnote study-example-label">示例成绩</p><label className="term-select"><select value={term} onChange={e => setTerm(e.target.value)} aria-label="成绩学期">{Object.keys(GRADES).map(t => <option key={t}>{t}</option>)}</select></label><div className="grade-overview"><div><strong>{average}</strong><span>加权平均分</span></div><div><strong>{grades.reduce((sum,g) => sum+g.credits,0)}<small> / 学分</small></strong><span>本学期已获</span></div></div><div className="grades-head"><span>课程</span><span>学分 / 成绩</span></div>{grades.map(grade => <button className="grade-row" key={grade.name} onClick={() => open('grade',{ ...grade, term })}><strong>{grade.name}</strong><span>{grade.credits}<b>{grade.score}</b><ChevronRight size={14}/></span></button>)}</> : null}
    {studySection === '学分' ? <><p className="footnote study-example-label">示例学分</p><div className="credit-hero"><div className="credit-ring"><svg viewBox="0 0 150 150" aria-hidden="true"><circle cx="75" cy="75" r="63"/><circle cx="75" cy="75" r="63" strokeDasharray="396" strokeDashoffset="205"/></svg><div><strong>82</strong><span>/ 170 学分</span></div></div><h2>已走过，近一半</h2><p>计算机科学与技术 · 2024级</p></div>{[{name:'专业必修',got:38,total:72},{name:'公共必修',got:30,total:50},{name:'专业选修',got:8,total:28},{name:'通识选修',got:6,total:20}].map(c => <button className="credit-row" key={c.name} onClick={() => open('credit',c)}><div><strong>{c.name}</strong><span>{c.got}<small> / {c.total}</small><ChevronRight size={14}/></span></div><div className="progress"><span style={{width:`${c.got/c.total*100}%`}}/></div></button>)}</> : null}
  </Segments></div>;
}

function ProfilePage({ state, open, campus, timetable, learning, children }) {
  const real = campus.state === 'connected';
  const student = real ? campus.student : null;
  return <div className="page profile-page">
    <header className="page-header"><h1>我的</h1><IconButton art="settings" label="设置" onClick={() => open('settings')}/></header>
    <div className="profile-identity"><div className="avatar"><CompactCampusIcon name="profile" size={50} active/></div><div><h2>{real ? student?.displayName || '校园卡用户' : '同学'}</h2>{real ? <>{student?.department ? <p>{student.department}</p> : null}{student?.campusName ? <span>{student.campusName}</span> : null}</> : <><p>西华师范大学</p><span>{timetable.snapshot ? '教务课表已导入' : '校园日常，从这里开始'}</span></>}</div></div>
    <SectionHead title="我的账户"/>
    {children}
    <div className="service-list">{[{name:'教务',art:'academic'},{name:'朝阳码',art:'card'},{name:'学习通',art:'study'}].map(({name,art}) => name === '朝阳码' ? <Row key={name} art={art} title={name} subtitle={real ? `真实账户 · ${campusUpdateLabel(campus.updatedAt)}` : undefined} value={campusStateLabel(campus)} onClick={() => open('campusConnection')}/> : name === '教务' ? <Row key={name} art={art} title={name} subtitle={timetable.snapshot ? `${timetable.snapshot.semester.name} · 本机课表` : undefined} value={timetable.snapshot ? '已导入' : '导入课表'} onClick={() => open('academicAccount')}/> : <Row key={name} art={art} title={name} subtitle={learning.snapshot ? `所选 ${learning.snapshot.courses.length} 门课程 · 本机作业` : undefined} value={learning.snapshot ? '已导入' : '同步作业'} onClick={() => open('learningAccount')}/>)}</div>
    <SectionHead title="校园资料"/>
    <div className="resources-list"><Row art="calendar" title="校历" onClick={() => open('calendar')}/><Row art="wiki" title="SCSWiki" value="校园生活指南" onClick={() => open('wiki')}/></div>
    <div className="profile-settings"><Row art="appearance" title="个性化" onClick={() => open('appearance')}/><Row art="reminders" title="提醒设置" onClick={() => open('reminders')}/><Row art="privacy" title="隐私与数据" onClick={() => open('privacy')}/><Row art="about" title={isNativeApp() ? '关于朝阳' : '关于此原型'} onClick={() => open('about')}/></div>
    <div className="profile-wordmark">朝阳<span>西华师大校园</span></div>
  </div>;
}

function PreferenceSaveWarning({ failure, retry }) {
  // The exiting sheet stays mounted for its animation. Only announce the alert
  // on the active surface, so keyboard and assistive users get one retry.
  const present = useIsPresent();
  if (!present) return null;
  return <div role="alert" className="preference-save-warning">
    <span>{failure}。本次更改仅在当前页面生效，重新打开后会丢失。</span>
    <button className="text-button" onClick={retry}>重试保存</button>
  </div>;
}

function AppearanceContent({ appearance, onChange, onDone }) {
  return <div className="appearance-content">
    <section className="appearance-preview" aria-label="阅读效果预览">
      <div className="appearance-preview-top"><span>预览</span><BookOpen size={17} strokeWidth={1.5}/></div>
      <h3>二叉树的遍历与应用</h3>
      <p>完成习题与代码练习，检查运行结果后提交。</p>
      <div className="appearance-preview-footer"><Clock3 size={13}/><span>数据结构 · 今天 23:59</span></div>
    </section>
    <div className="appearance-font"><span>字体</span><strong>思源宋体</strong></div>
    <fieldset className="appearance-group"><legend>字号</legend><div className="appearance-options">
      {[{ label: '标准', scale: 1, sample: 17 }, { label: '稍大', scale: 1.08, sample: 20 }, { label: '更大', scale: 1.16, sample: 23 }].map(option => <label className="appearance-choice" key={option.scale}>
        <input type="radio" name="reading-size" value={option.scale} checked={appearance.fontScale === option.scale} onChange={() => onChange({ ...appearance, fontScale: option.scale })}/>
        <span><strong style={{ fontSize: option.sample }}>字</strong><small>{option.label}</small></span>
      </label>)}
    </div></fieldset>
    <fieldset className="appearance-group"><legend>行距</legend><div className="appearance-options appearance-lines">
      {[{ label: '紧凑', value: 'compact', gap: 5 }, { label: '舒展', value: 'spacious', gap: 9 }].map(option => <label className="appearance-choice" key={option.value}>
        <input type="radio" name="reading-spacing" value={option.value} checked={appearance.lineSpacing === option.value} onChange={() => onChange({ ...appearance, lineSpacing: option.value })}/>
        <span><svg viewBox="0 0 24 26" fill="none" aria-hidden="true"><path d={`M3 ${13-option.gap}h18M3 13h18M3 ${13+option.gap}h18`} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg><small>{option.label}</small></span>
      </label>)}
    </div></fieldset>
    <div className="appearance-actions"><button className="text-button" onClick={() => onChange({ ...DEFAULT_APPEARANCE })}><RotateCcw size={14}/>恢复默认</button><button className="primary-button" onClick={onDone}>完成</button></div>
  </div>;
}

function CalendarContent() {
  const [today, setToday] = useState(() => new Date());
  const [firstDay, setFirstDay] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [view, setView] = useState('月历');

  useEffect(() => {
    const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const timer = setTimeout(() => setToday(new Date()), midnight.getTime() - Date.now());
    return () => clearTimeout(timer);
  }, [today]);

  const year = firstDay.getFullYear();
  const month = firstDay.getMonth();
  const days = new Date(year, month + 1, 0).getDate();
  const offset = (firstDay.getDay() + 6) % 7;
  const currentDay = year === today.getFullYear() && month === today.getMonth() ? today.getDate() : null;
  const moveMonth = delta => setFirstDay(new Date(year, month + delta, 1));

  return <>
    <Segments label="校历内容" options={['月历','学期']} selected={view} onChange={setView}>
      {view === '月历' ? <>
        <div className="month-heading">
          <IconButton icon={ChevronLeft} label="上个月" onClick={() => moveMonth(-1)}/>
          <strong aria-live="polite">{year}年{month + 1}月</strong>
          <IconButton icon={ChevronRight} label="下个月" onClick={() => moveMonth(1)}/>
        </div>
        <div className="month-grid">
          {WEEKDAYS.map(day => <span className="month-week" key={day}>{day}</span>)}
          {Array.from({ length: offset }, (_, i) => <span key={`blank${i}`}/>)}
          {Array.from({ length: days }, (_, i) => {
            const day = i + 1;
            const isToday = day === currentDay;
            return <span key={day} className={isToday ? 'today-date' : undefined} aria-current={isToday ? 'date' : undefined}>{day}</span>;
          })}
        </div>
        <div className="calendar-current"><span className="status-dot"/><span>今天 · {today.getFullYear()}年{today.getMonth() + 1}月{today.getDate()}日</span></div>
      </> : <div className="semester-list">
        <div><strong>秋季学期（示例）</strong><span>2026年9月–2027年1月</span></div>
        <div><strong>教学周</strong><span>第1–16周（示例）</span></div>
        <div><strong>复习与考试</strong><span>第17–20周（示例）</span></div>
      </div>}
    </Segments>
    <p className="footnote">学期安排仅为示例，实际安排以官方校历为准。</p>
    <a className="secondary-button" href="https://jwc.cwnu.edu.cn/info/1159/73034.htm" target="_blank" rel="noreferrer">查看官方校历<ExternalLink size={16}/></a>
  </>;
}

export default function App() {
  const native = isNativeApp();
  const resetLabel = native ? '重置偏好设置' : '重置体验数据';
  const timetable = useTimetable();
  const learning = useLearning();
  const timetableClear = useClearLocalRecords(timetable.clear);
  const learningClear = useClearLocalRecords(learning.clear);
  const notices = useNotices();
  const [state, setState] = useState(loadState); const [tab, setTab] = useState('card'); const [sheet, setSheet] = useState(null); const [toast, setToast] = useState(null); const [week,setWeek] = useState(() => timetable.mode === 'imported' && timetable.snapshot ? teachingWeek(timetable.snapshot.semester) : 9); const [view,setView] = useState('周'); const [pickedDate,setPickedDate] = useState(null); const [studySection,setStudySection] = useState('待办'); const scroll = useRef(null);
  useEffect(() => {
    const live = notices.snapshot?.items;
    if (!live?.length) return;
    setState(current => {
      if (!current.saved.length) return current;
      const details = bookmarkDetails(current.saved, current.savedNotices, live);
      return JSON.stringify(details) === JSON.stringify(current.savedNotices || []) ? current : { ...current, savedNotices: details };
    });
  }, [notices.snapshot]);
  const toggleBookmark = item => setState(current => {
    const saved = current.saved.includes(item.id) ? current.saved.filter(id => id !== item.id) : [...current.saved, item.id];
    return { ...current, saved, savedNotices: bookmarkDetails(saved, current.savedNotices, [item]) };
  });
  const appearance = { ...DEFAULT_APPEARANCE, ...state.appearance };
  const [campusMode, setCampusMode] = useState('live');
  const { snapshot: campus, pending: campusPending, run: campusAction } = useCampusConnection();
  const checkCampusSession = useCallback(() => campusAction('status'), [campusAction]);
  const campusModules = useCampusModules(campus, checkCampusSession);
  const serviceHelpMessageId = useId();
  const campusServiceRetry = useRef(null);
  const campusServiceReturn = useRef(null);
  const restoreCampusServiceFocus = useCallback(dialog => {
    const id = campusServiceReturn.current;
    campusServiceReturn.current = null;
    if (!id) return false;
    // Let deliberate navigation during the exit animation keep its focus.
    const active = document.activeElement;
    if (active && active !== document.body && !dialog?.contains(active)) return true;
    // A successful reread can replace the old button with a new link.
    const target = scroll.current?.querySelector(`[data-campus-service="${CSS.escape(id)}"]`);
    target?.focus();
    return document.activeElement === target;
  }, []);
  const runCampusAction = action => {
    if (!native && action === 'refresh' && campus.state === 'connected') campusModules.loadElectricity();
    return campusAction(action);
  };
  const patch = useCallback(updates => setState(current => ({ ...current, ...updates })), []);
  const notify = (message, kind = 'success') => setToast({ message, kind });
  const callNative = (method, params) => nativeAction(method, params).catch(error => notify(error.message, 'error'));
  const open = (type, item) => {
    campusServiceRetry.current = null;
    campusServiceReturn.current = null;
    if (native) {
      const method = { import: 'openTimetableImport', learningImport: 'openLearningSync', campusCode: 'openCampusCode', campusTransactions: 'openCampusTransactions', campusElectricity: 'openCampusElectricity', life: item === 'haile' ? 'openHaile' : 'openLife' }[type];
      if (method) { callNative(method); return; }
    }
    setSheet({ type: type === 'binding' && item === '朝阳码' ? 'campusConnection' : type === 'binding' && item === '教务' ? 'academicAccount' : type === 'binding' && item === '学习通' ? 'learningAccount' : type, item });
  }; const close = useCallback(() => { campusServiceRetry.current = null; setSheet(null); }, []);
  const navigate = next => { close(); setTab(next); scroll.current?.scrollTo({ top: 0 }); };
  const retryCampusService = async id => {
    if (campusServiceRetry.current || campusServiceReturn.current) return;
    const attempt = {};
    campusServiceRetry.current = attempt;
    setSheet(current => current?.type === 'campusServiceHelp' && current.item.id === id ? { ...current, item: { ...current.item, retrying: true } } : current);
    const result = await campusModules.loadServices();
    if (campusServiceRetry.current !== attempt) return; // Dismissed or replaced while loading.
    campusServiceRetry.current = null;
    // A directory can be ready (including from the local bridge cache) while
    // the specific service is absent or unavailable. Never treat that as recovery.
    const service = result?.state === 'ready' && result.items.find(item => item.id === id);
    if (service?.state === 'ready' && service.href) {
      campusServiceReturn.current = id;
      close();
      return;
    }
    const message = service?.message || result?.message || (result?.state === 'ready'
      ? '服务目录中仍没有可用的入口，请稍后重试。' : '未能确认服务入口，请重试。');
    setSheet(current => current?.type === 'campusServiceHelp' && current.item.id === id
      ? { ...current, item: { ...current.item, retrying: false, message } } : current);
  };
  const realTimetable = timetable.mode === 'imported' && timetable.snapshot;
  const weekMarker = realTimetable ? weekPosition(realTimetable.semester) : { week: 9, label: '本周' };
  const chooseTimetable = mode => {
    try { timetable.setMode(mode); setWeek(mode === 'imported' && timetable.snapshot ? teachingWeek(timetable.snapshot.semester) : 9); setView('周'); close(); navigate('schedule'); }
    catch (error) { notify(error.message, 'error'); }
  };
  const importTimetable = snapshot => { timetable.importSnapshot(snapshot); setWeek(teachingWeek(snapshot.semester)); setView('周'); navigate('schedule'); notify('课表已导入'); };
  const changeHidden = hidden => { if (realTimetable) timetable.setHidden(hidden); else patch({ hidden }); };
  const hiddenCourseIds = realTimetable ? timetable.hidden : state.hidden;
  useEffect(() => {
    if (native && timetable.snapshot) setWeek(teachingWeek(timetable.snapshot.semester));
  }, [native, timetable.snapshot?.importedAt]);
  useEffect(() => {
    if (!native) return;
    window.__chaoyangHandleBack = () => { if (!sheet) return false; close(); return true; };
    return () => { delete window.__chaoyangHandleBack; };
  }, [native, sheet, close]);
  useEffect(() => {
    if (!native) return;
    const openExternal = event => {
      const anchor = event.target.closest?.('a[href]');
      if (!anchor) return;
      const url = new URL(anchor.href, location.href);
      if (!['https:', 'http:'].includes(url.protocol) || url.origin === location.origin) return;
      event.preventDefault();
      nativeRequest('openExternal', { url: url.href }).catch(error => notify(error.message, 'error'));
    };
    document.addEventListener('click', openExternal);
    return () => document.removeEventListener('click', openExternal);
  }, [native]);
  const preferenceSave = usePreferenceSave(STORAGE_KEY, state);
  const saveWarning = preferenceSave.failure && sheet?.type !== 'reset' && sheet?.type !== 'room' ? <PreferenceSaveWarning {...preferenceSave}/> : null;
  const commitPreferences = next => {
    const failure = preferenceSave.save(next);
    if (failure) {
      setSheet({ ...sheet, failure });
      return false;
    }
    setState(next);
    return true;
  };
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(null), 2400); return () => clearTimeout(id); }, [toast]);
  let title = '', body = null;
  if (sheet?.type === 'life') { title = '洗衣 / 热水'; body = <Suspense fallback={<p className="life-note" role="status">正在打开生活服务…</p>}><LifeServices initialProvider={sheet.item} onMessage={notify}/></Suspense>; }
  if (sheet?.type === 'campusConnection') { title = '朝阳码账户'; body = <CampusConnectionDetails campus={campus} pending={campusPending} onAction={runCampusAction} onViewCard={() => { close(); setCampusMode('live'); navigate('card'); }}/>; }
  if (sheet?.type === 'campusBalance') { title = '校园卡余额'; body = <><div className="sheet-balance"><small>{campus.state === 'connected' ? '真实校园卡' : '未连接'}</small><strong>{campus.state === 'connected' && formatCampusBalance(campus.card?.balanceFen) !== null ? `¥${formatCampusBalance(campus.card.balanceFen)}` : '—'}</strong></div>{campus.state === 'connected' && campus.card?.statusText ? <p className="paragraph muted">{campus.card.statusText}</p> : null}<p className="footnote">{campusUpdateLabel(campus.updatedAt)}{campus.updatedAt ? ' 更新' : ''}</p><button className="secondary-button" onClick={() => open('campusTransactions')}>消费记录</button></>; }
  if (sheet?.type === 'campusTransactions') { title = '消费记录'; body = <LiveTransactions connected={campus.state === 'connected'} transactions={campusModules.transactions} onLoad={campusModules.loadTransactions}/>; }
  if (sheet?.type === 'campusElectricity') { title = '寝室电费'; body = <LiveElectricity connected={campus.state === 'connected'} electricity={campusModules.electricity} services={campusModules.services} onRetry={campusModules.loadElectricity} onRetryServices={campusModules.loadServices}/>; }
  if (sheet?.type === 'campusServiceHelp') {
    const { id } = sheet.item;
    const { kind, message, retrying } = sheet.item.kind === 'retry' && campus.state !== 'connected'
      ? { kind: 'connect', message: campus.message || '校园卡连接已变更，请先重新连接。' } : sheet.item;
    title = sheet.item.title;
    body = <><p id={serviceHelpMessageId} className="paragraph" role={kind === 'retry' && !retrying ? 'alert' : 'status'}>{retrying ? '正在重新读取服务入口…' : message}</p>
      {kind === 'connect' ? <button className="primary-button" onClick={() => open('campusConnection')}>前往连接校园卡</button>
        : kind === 'retry' ? <button className="primary-button campus-service-retry" aria-disabled={retrying || undefined} aria-describedby={serviceHelpMessageId} onClick={() => retryCampusService(id)}>重新读取服务入口</button>
        : <button className="secondary-button" onClick={close}>返回校园服务</button>}
    </>;
  }
  if (sheet?.type === 'service') { title = sheet.item; body = <><div className="handoff-symbol"><ArrowUpRight size={32} strokeWidth={1.5}/></div><p className="sheet-intro">在朝阳码中办理</p><p className="muted paragraph">前往微信「西华师范大学朝阳码」，选择{sheet.item}。此原型尚未连接小程序。</p><button className="primary-button" onClick={close}>完成预览</button></>; }
  if (sheet?.type === 'transactions' || sheet?.type === 'balance') { title = '校园卡明细'; body = <><div className="sheet-balance"><small>当前余额</small><strong>¥128.60</strong></div><div className="list-date">今天 · 11月2日</div>{[['一食堂','早餐 · 08:12','−6.50'],['校园超市','日用 · 08:35','−12.80']].map(([name,date,amount]) => <div className="transaction" key={name}><span><strong>{name}</strong><small>{date}</small></span><b>{amount}</b></div>)}<div className="list-date">昨天 · 11月1日</div><div className="transaction"><span><strong>校园卡充值</strong><small>示例入账 · 18:20</small></span><b className="positive">+100.00</b></div><p className="footnote">示例账单，无真实资金变动。</p></>; }
  if (sheet?.type === 'room') {
    title = '寝室电费';
    body = <DemoRoomSettings initial={state} failure={sheet.failure} onSave={values => {
      if (!commitPreferences({ ...state, ...values })) return;
      close(); notify('寝室与提醒设置已保存');
    }}/>;
  }
  if (sheet?.type === 'campus') { title = '华凤校区'; body = <><p className="sheet-intro">西华师范大学</p><div className="info-box"><MapPin size={20}/><span>四川省南充市顺庆区师大路1号</span></div><a className="primary-button" href="https://www.cwnu.edu.cn/" target="_blank" rel="noreferrer">学校官网<ExternalLink size={17}/></a></>; }
  if (sheet?.type === 'learningImport') { title = '同步学习通作业'; body = <LearningImport learning={learning} onImport={snapshot => { learning.importSnapshot(snapshot); setStudySection('待办'); navigate('study'); notify('所选课程作业已导入'); }} onClose={close}/>; }
  if (sheet?.type === 'learningTask') { title = '作业详情'; body = <LearningTaskDetails task={sheet.item} learning={learning} onOpen={() => callNative('openLearningTask', { accountId: learning.nativeAccountId, courseId: sheet.item.courseId, classId: sheet.item.classId, taskId: sheet.item.id })}/>; }
  if (sheet?.type === 'course') {
    const course = sheet.item;
    const courseId = course.courseId || course.id;
    const isHidden = hiddenCourseIds.includes(courseId);
    title = course.name;
    body = <>{course.imported ? <><div className="detail-grid"><span>时间<strong>{course.date ? <>{formatDate(course.date)} · 第{course.week}周<br/>{course.startTime}–{course.endTime}<br/>第{course.startUnit}–{course.endUnit}节</> : course.sessions.length ? `${course.sessions.length} 次安排` : '待安排'}</strong></span>{course.date ? <span>教室<strong>{course.room}</strong></span> : null}<span>教师<strong>{course.teacher || course.teachers.join('、') || '待安排'}</strong></span><span>学分<strong>{course.credits ?? '未提供'}</strong></span></div>{!course.date && course.sessions.length ? <div className="course-session-list">{course.sessions.map(session => <div key={session.id}><strong>{formatDate(session.date)} · {session.startTime}–{session.endTime}</strong><span>第{session.week}周 · 第{session.startUnit}–{session.endUnit}节 · {session.room || '地点待定'}</span></div>)}</div> : null}</> : <div className="detail-grid"><span>时间<strong>周{WEEKDAYS[course.day]} {TIMES[course.start-1]}<br/>第{course.start}–{course.start+course.span-1}节</strong></span><span>教室<strong>{course.room}</strong></span><span>教师<strong>{course.teacher}</strong></span><span>周次<strong>{course.weeks}</strong></span></div>}<button className="secondary-button" onClick={() => { try { changeHidden(isHidden ? hiddenCourseIds.filter(id => id !== courseId) : [...hiddenCourseIds,courseId]); close(); notify(isHidden ? '课程已恢复' : '课程已隐藏，可在右上角恢复'); } catch (error) { notify(error.message, 'error'); } }}><EyeOff size={17}/>{isHidden ? '恢复到课表' : '在课表中隐藏'}</button></>;
  }
  if (sheet?.type === 'weeks') { title = '选择教学周'; body = <div className="week-options">{Array.from({length:realTimetable ? realTimetable.semester.weekCount : 20},(_,i) => <button className={week === i+1 ? 'selected' : ''} key={i} onClick={() => { setWeek(i+1); close(); }}>{i+1 === weekMarker.week ? `${i+1} · ${weekMarker.label}` : i+1}</button>)}</div>; }
  if (sheet?.type === 'hidden') { title = '已隐藏的课程'; const hidden = (realTimetable ? importedCourseList(realTimetable) : [...COURSES, ...(state.imported ? [IMPORT_COURSE] : [])]).filter(course => hiddenCourseIds.includes(course.courseId || course.id)); body = <>{hidden.length ? <>{hidden.map(course => <Row key={course.id} title={course.name} subtitle={course.imported ? course.sessions.length ? `${course.sessions.length} 次安排` : '时间待安排' : `周${WEEKDAYS[course.day]} 第${course.start}–${course.start+course.span-1}节`} value="恢复" onClick={() => { try { changeHidden(hiddenCourseIds.filter(id => id !== (course.courseId || course.id))); } catch (error) { notify(error.message, 'error'); } }}/>)}<button className="primary-button" onClick={() => { try { changeHidden([]); close(); notify('所有课程已恢复'); } catch (error) { notify(error.message, 'error'); } }}>恢复全部</button></> : <Empty icon={EyeOff} title="没有隐藏的课程"/>}</>; }
  if (sheet?.type === 'allCourses' && realTimetable) { title = '全部课程'; body = <AllTimetableCourses snapshot={realTimetable} hidden={timetable.hidden} open={open}/>; }
  if (sheet?.type === 'import') { title = '导入课表'; body = <TimetableImport timetable={timetable} onImport={importTimetable} onExample={() => chooseTimetable('demo')} onShowImported={() => chooseTimetable('imported')} onClose={close}/>; }
  if (sheet?.type === 'academicAccount' || sheet?.type === 'learningAccount') {
    const school = sheet.type === 'academicAccount';
    const onClear = () => open(school ? 'clearTimetable' : 'clearLearning');
    title = school ? '教务课表' : '学习通作业';
    body = <>
      <ClearStatus operation={school ? timetableClear : learningClear} onOpen={(school ? timetable : learning).snapshot ? undefined : onClear}/>
      {school
        ? <AcademicAccount timetable={timetable} onImport={() => open('import')} onView={() => chooseTimetable('imported')} onClear={onClear}/>
        : <LearningAccount learning={learning} onImport={() => open('learningImport')} onView={() => { close(); setStudySection('待办'); navigate('study'); }} onClear={onClear}/>}
    </>;
  }
  if (sheet?.type === 'clearLearning' || sheet?.type === 'clearTimetable') {
    const type = sheet.type;
    const school = type === 'clearTimetable';
    title = school ? '清除本机课表？' : '清除本机作业？';
    const scope = school ? timetable.clearScope : learning.clearScope;
    const description = school
      ? `将删除本机全部教务账户、全部学期的课表和隐藏偏好${scope ? `（${scope.accounts} 个账户，${scope.terms} 份学期课表）` : ''}，不清除学习通作业。`
      : `将删除本机全部学习通账户的全部课程及作业${scope ? `（${scope.accounts} 个账户，${scope.courses} 门课程）` : ''}，不清除教务课表。`;
    const returnToAccount = () => setSheet(current => current?.type === type ? { type: school ? 'academicAccount' : 'learningAccount' } : current);
    body = <ClearLocalRecords operation={school ? timetableClear : learningClear} description={description} onCancel={returnToAccount} onDone={() => {
      if (school) setWeek(9);
      setSheet(current => current?.type === type ? null : current);
      notify(school ? '本机课表已清除' : '本机作业已清除');
    }}/>;
  }
  if (sheet?.type === 'exam') { title = sheet.item.title; body = <><p className="detail-meta">{sheet.item.type}</p><div className="detail-grid"><span>日期<strong>{sheet.item.date}</strong></span><span>时间<strong>{sheet.item.time}</strong></span><span>地点<strong>{sheet.item.room}</strong></span><span>座位<strong>{sheet.item.seat}</strong></span></div><ToggleRow title="考前提醒" subtitle="提前一天及考前一小时" checked={state.reminders.includes(sheet.item.id)} onChange={checked => patch({ reminders: checked ? [...state.reminders,sheet.item.id] : state.reminders.filter(id => id !== sheet.item.id) })}/><p className="footnote">提醒仅保存于此原型，不发送系统通知。</p></>; }
  if (sheet?.type === 'grade') { title = sheet.item.name; body = <><div className="sheet-balance"><small>{sheet.item.term}</small><strong>{sheet.item.score}<span> 分</span></strong></div><div className="detail-grid"><span>学分<strong>{sheet.item.credits}</strong></span><span>考核方式<strong>考试</strong></span><span>课程类别<strong>必修课</strong></span><span>状态<strong>已通过</strong></span></div></>; }
  if (sheet?.type === 'credit') { title = sheet.item.name; body = <><div className="sheet-balance"><small>已获学分 / 毕业要求</small><strong>{sheet.item.got}<span> / {sheet.item.total}</span></strong></div><div className="progress"><span style={{width:`${sheet.item.got/sheet.item.total*100}%`}}/></div><p className="paragraph muted">还需修读 {sheet.item.total - sheet.item.got} 学分。</p><button className="secondary-button" onClick={() => { close(); setStudySection('成绩'); }}>查看已修课程</button></>; }
  if (sheet?.type === 'notice') { title = '公告详情'; body = <NoticeDetails notice={sheet.item} saved={state.saved.includes(sheet.item.id)} onToggleSaved={() => toggleBookmark(sheet.item)}/>; }
  if (sheet?.type === 'noticeSources' || sheet?.type === 'subscriptions') { title = '公告来源'; body = <NoticeSourcePicker notices={notices} filterAfterSelection={sheet.item?.filterAfterSelection} onDone={close}/>; }
  if (sheet?.type === 'calendar') { title = '校历'; body = <CalendarContent/>; }
  if (sheet?.type === 'wiki') { title = '校园生活指南'; body = <><p className="sheet-intro">SCSWiki</p><p className="muted paragraph">从校园生活经验，到学习与办事信息。</p><a className="primary-button" href="https://scswiki.com/" target="_blank" rel="noreferrer">打开 SCSWiki<ExternalLink size={16}/></a><h3 className="inline-heading">官方信息</h3><a className="setting-row" href="https://www.cwnu.edu.cn/" target="_blank" rel="noreferrer"><span className="row-icon"><Landmark size={20}/></span><span className="row-copy"><strong>学校官网</strong></span><ExternalLink size={16}/></a><a className="setting-row" href="https://nic.cwnu.edu.cn/info/1003/1472.htm" target="_blank" rel="noreferrer"><span className="row-icon"><Link2 size={20}/></span><span className="row-copy"><strong>校园门户使用说明</strong></span><ExternalLink size={16}/></a></>; }
  if (sheet?.type === 'reminders') { title = '提醒设置'; body = <><ToggleRow title="示例考试提醒" subtitle="按示例考试中设定的提醒保存" checked={state.taskReminder} onChange={value => patch({ taskReminder: value })}/><ToggleRow title="公告提醒" checked={state.noticeReminder} onChange={value => patch({ noticeReminder: value })}/><ToggleRow title="寝室电费提醒" subtitle={`低于 ¥${Number(state.threshold).toFixed(2)}`} checked={state.lowBalance} onChange={value => patch({ lowBalance: value })}/><p className="footnote">设置仅保存在此浏览器，不发送系统通知。</p><button className="primary-button" onClick={() => { if (!preferenceSave.retry()) return; close(); notify('提醒设置已保存'); }}>完成</button></>; }
  if (sheet?.type === 'privacy') { title = '隐私与数据'; body = <><div className="privacy-points"><div><strong>设置保存在本机</strong><p>收藏、提醒和个性化设置保存在{native ? '此应用' : '此浏览器'}。</p></div><div><strong>教务课表</strong><p>课程和排课日期保存在本机，可在「我的 → 教务」更新或清除。</p></div><div><strong>学习通作业</strong><p>所选课程的作业记录保存在本机，可在「我的 → 学习通」更新或清除。考试、成绩和学分仍为示例。</p></div><div><strong>校园卡连接</strong><p>{native ? '在学校页面完成登录，会话由此应用保管。断开连接可清除校园卡会话。' : '登录在学校页面完成；会话由本机服务保存，真实身份与余额不写入浏览器存储。'}</p></div><div><strong>外部网站</strong><p>{native ? '校园卡、学习通及公告原文在应用内打开。' : '学校登录、朝阳码及资料链接将在新窗口中打开。'}</p></div></div><button className="secondary-button" onClick={() => open('reset')}><RotateCcw size={17}/>{resetLabel}</button></>; }
  if (sheet?.type === 'appearance') { title = '个性化'; body = <AppearanceContent appearance={appearance} onChange={value => patch({ appearance: value })} onDone={close}/>; }
  if (sheet?.type === 'settings') { title = '设置'; body = <><Row art="appearance" title="个性化" onClick={() => open('appearance')}/><Row art="reminders" title="提醒设置" onClick={() => open('reminders')}/><Row art="privacy" title="隐私与数据" onClick={() => open('privacy')}/><Row art="about" title={native ? '关于朝阳' : '关于此原型'} onClick={() => open('about')}/><button className="secondary-button" onClick={() => open('reset')}><RotateCcw size={17}/>{resetLabel}</button></>; }
  if (sheet?.type === 'reset') {
    title = resetLabel;
    body = <>
      <p className="paragraph">字号、行距和提醒恢复默认，清除公告收藏，已读标记、示例课表与示例任务设置恢复初始状态。</p>
      <p className="paragraph">保留已选择的公告学院、导入的教务课表和作业；不会断开校园卡或其他账户。</p>
      {sheet.failure ? <p role="alert" className="preference-save-warning">{sheet.failure}，未重置。原有数据已保留。</p> : null}
      <button className="danger-button" onClick={() => {
        if (!commitPreferences({ ...DEFAULT_STATE })) return;
        setWeek(weekMarker.week); setView('周'); close(); notify(native ? '偏好设置已重置' : '体验数据已重置');
      }}>{sheet.failure ? '重试保存' : '恢复初始状态'}</button>
      <button className="secondary-button" onClick={close}>保留当前数据</button>
    </>;
  }
  if (sheet?.type === 'about') { title = native ? '关于朝阳' : '关于此原型'; body = <><div className="about-wordmark">朝阳</div><span className="about-version">{native ? '西华师大校园 0.7' : '校园交互原型 1.0'}</span><p className="paragraph">为西华师范大学学生设计的校园日常入口。</p><p className="footnote">{native ? '校园卡、教务课表和学习通作业在登录后同步。公告来自学校公开网站。考试、成绩和学分为示例。' : '校园卡连接后展示真实账户数据；课表支持导入本人数据；示例课表、成绩和考试为虚构数据。公开公告可通过原文核对。学习通支持导入所选课程的真实作业。'}</p></>; }
  const showLive = () => { setCampusMode('live'); scroll.current?.scrollTo({ top: 0 }); };
  const showDemo = () => { setCampusMode('demo'); scroll.current?.scrollTo({ top: 0 }); };
  const cardPage = campusMode === 'demo' ? <DemoCardPage state={state} patch={patch} open={open} onReturn={showLive}/> : <LiveCampusPage campus={campus} pending={campusPending} onAction={runCampusAction} onCodeOpen={() => open('campusCode')} onDemo={showDemo} onService={id => callNative('openCampusService', { id })} onServiceIssue={issue => open('campusServiceHelp', issue)} onBalance={() => open('campusBalance')} onBills={() => open('campusTransactions')} onElectricity={() => open('campusElectricity')} electricity={campusModules.electricity} services={campusModules.services} onRetryServices={campusModules.loadServices} onLife={provider => open('life', provider)} illustration={<CampusDrawing/>}/>;
  const page = tab === 'card' ? cardPage : tab === 'schedule' ? <SchedulePage state={state} open={open} week={week} setWeek={setWeek} view={view} setView={setView} pickedDate={pickedDate} setPickedDate={setPickedDate} timetable={timetable} onImport={() => open('import')} onExample={() => chooseTimetable('demo')}/> : tab === 'study' ? <StudyPage state={state} patch={patch} open={open} studySection={studySection} setStudySection={setStudySection} learning={learning}/> : tab === 'notices' ? <Notices state={state} patch={patch} open={open} notices={notices}/> : <ProfilePage state={state} open={open} campus={campus} timetable={timetable} learning={learning}>
    {!sheet && <>
      <ClearStatus operation={timetableClear} label="课表"/>
      <ClearStatus operation={learningClear} label="作业"/>
    </>}
  </ProfilePage>;
  const marker = tab === 'card' && campusMode === 'live' ? `真实校园卡 · ${campusStateLabel(campus)}` : tab === 'schedule' ? realTimetable ? '教务课表 · 已导入本机' : timetable.mode === 'demo' ? '课表示例' : '教务课表 · 待导入' : tab === 'study' ? studySection === '待办' ? learning.snapshot ? '学习通作业 · 已导入所选课程' : '学习通作业 · 待导入' : `学习 · 示例${studySection}` : tab === 'notices' ? '学校公开公告' : tab === 'profile' ? `校园卡 ${campusStateLabel(campus)} · 教务${timetable.snapshot ? '已导入' : '未导入'} · 作业${learning.snapshot ? '已导入' : '未导入'}` : '交互原型 · 示例数据';
  return <div className={`demo-stage${native ? ' native-app' : ''}`}><div className="phone" style={{ '--font-scale': appearance.fontScale, '--line-scale': appearance.lineSpacing === 'spacious' ? 1.16 : 1 }}><div className="app-underlay" inert={sheet ? true : undefined}>{!native ? <div className="prototype-marker"><span/>{marker}</div> : null}<main className="app-scroll" ref={scroll}>{!sheet ? saveWarning : null}{page}</main><nav className="bottom-nav" aria-label="主导航">{NAV.map(({ id, label }) => <button key={id} className={tab === id ? 'active' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => navigate(id)}><span><CompactCampusIcon name={id} active={tab === id}/></span><small>{label}</small></button>)}</nav></div><AnimatePresence>{sheet?.type === 'demoCode' ? <DemoCodeDisplay key="demoCode" onClose={close}/> : sheet?.type === 'campusCode' ? <LiveCodeDisplay key="campusCode" campus={campus} onClose={close} onSessionCheck={checkCampusSession}/> : sheet ? <Sheet key="sheet" title={title} onClose={close} describedBy={sheet.type === 'campusServiceHelp' ? serviceHelpMessageId : undefined} restoreFocus={restoreCampusServiceFocus}>{saveWarning}{body}</Sheet> : null}</AnimatePresence><AnimatePresence>{toast ? <motion.div className="toast" role="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{toast.kind === 'error' ? <CircleAlert size={16}/> : <CheckCircle2 size={16}/>} {toast.message}</motion.div> : null}</AnimatePresence></div></div>;
}
