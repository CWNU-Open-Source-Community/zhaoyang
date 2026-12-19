import { useMemo, useState } from 'react';
import { Bookmark, Check, ChevronRight, ExternalLink, RefreshCw, Search, X } from 'lucide-react';
import './Notices.css';
import { bookmarkDetails } from './noticeBookmarks.js';

function IconButton({ icon: Icon, label, onClick, disabled, className = '' }) {
  return <button className={`icon-button ${className}`} aria-label={label} title={label} onClick={onClick} disabled={disabled}><Icon size={20} strokeWidth={1.75}/></button>;
}

const updateLabel = value => value ? new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '尚未更新';
const EMPTY_ITEMS = [];

export default function Notices({ state, patch, open, notices }) {
  const { query, setQuery, source, setSource, filter, setFilter } = notices.view;
  const hasResult = notices.snapshot !== null;
  const items = notices.snapshot?.items || EMPTY_ITEMS;
  const selectedCollege = notices.catalogue.find(item => item.id === notices.collegeId && item.kind === 'college');
  const collegeName = selectedCollege?.name || notices.snapshot?.sources.find(item => item.id === notices.collegeId)?.name;
  const search = query.trim().toLocaleLowerCase();
  const bookmarks = useMemo(() => bookmarkDetails(state.saved, state.savedNotices, items), [state.saved, state.savedNotices, items]);
  const missingCount = state.saved.length - bookmarks.length;
  const list = (filter === '收藏' ? bookmarks : items).filter(item => (source === 'all' || source === item.kind) && (filter !== '未读' || !state.read.includes(item.id)) && (source !== 'college' || item.sourceId === notices.collegeId) && `${item.title} ${item.source}`.toLocaleLowerCase().includes(search));
  const savedCount = state.saved.length;
  const resetFilters = () => { setQuery(''); setSource('all'); setFilter('全部'); };
  const chooseCollege = (filterAfterSelection = false) => {
    notices.loadSources();
    open('noticeSources', { filterAfterSelection });
  };
  return <div className="page notices-page">
    <header className="page-header notice-page-header">
      <div><h1>公告</h1><div className="notice-update" aria-live="polite"><span>{notices.snapshot?.updatedAt ? `上次更新 ${updateLabel(notices.snapshot.updatedAt)}` : '尚未更新'}</span>{notices.pending ? <span>正在更新…</span> : null}</div></div>
      <div className="header-actions">
        <button className="notice-college-choice" aria-label="选择公告学院" aria-describedby="notice-subscribed-college" onClick={() => chooseCollege()}><span id="notice-subscribed-college">{notices.collegeId ? collegeName || '已选择学院' : '选择我的学院'}</span><ChevronRight size={15}/></button>
        {hasResult && !notices.error ? <IconButton icon={RefreshCw} label="刷新公告" className={notices.pending ? 'notice-refreshing' : ''} disabled={notices.pending} onClick={() => notices.refresh()}/> : null}
      </div>
    </header>
    <div className="search-field"><Search size={18}/><input aria-label="搜索公告" placeholder="搜索校园公告" value={query} onChange={event => setQuery(event.target.value)}/>{query ? <IconButton icon={X} label="清除搜索" onClick={() => setQuery('')}/> : null}</div>
    <div className="source-filters notice-source-filters" role="group" aria-label="公告来源筛选">{[{ id: 'all', name: '全部' }, { id: 'academic', name: '教务处' }, { id: 'college', name: '学院' }].map(option => <button className={source === option.id ? 'selected' : ''} key={option.id} aria-label={option.id === 'all' ? '全部来源' : option.name} aria-pressed={source === option.id} onClick={() => { if (option.id === 'college' && !notices.collegeId) chooseCollege(true); else setSource(option.id); }}>{option.name}</button>)}</div>
    {notices.error ? <p className="notice-load-message" role="status">{notices.error}<button onClick={() => notices.refresh()} disabled={notices.pending}>重试</button></p> : null}
    {notices.snapshot?.sources.filter(item => item.state !== 'ready').map(item => <p className="notice-source-message" role="status" key={item.id}>{item.name}{item.state === 'stale' ? '暂时无法更新，显示已保存公告。' : '暂时无法读取。'}</p>)}
    <div className="notice-toolbar"><div className="filter-chips" role="group" aria-label="公告阅读状态筛选">{['全部', '未读', '收藏'].map(label => <button key={label} aria-label={label === '全部' ? '全部状态' : undefined} className={filter === label ? 'selected' : ''} aria-pressed={filter === label} onClick={() => setFilter(label)}>{label}{label === '收藏' && savedCount ? <small>{savedCount}</small> : null}</button>)}</div>{hasResult ? <span>{list.length} 条</span> : null}</div>
    {filter === '收藏' && missingCount > 0 ? <p className="notice-load-message" role="status">
      有 {missingCount} 条旧收藏缺少可用详情，暂时无法打开。
      <button onClick={() => patch({ saved: bookmarks.map(item => item.id), savedNotices: bookmarks })}>清理缺失的收藏</button>
    </p> : null}
    <div className="notice-list">{list.length ? list.map(item => <button className="notice-row" key={item.id} onClick={() => { if (!state.read.includes(item.id)) patch({ read: [...state.read, item.id] }); open('notice', item); }}><div className="notice-meta"><span>{item.source}</span>{item.date ? <time dateTime={item.date}>{Number(item.date.slice(5, 7))}月{Number(item.date.slice(8))}日</time> : <span className="notice-date-missing">日期未提供</span>}</div><div className="notice-heading"><h2>{!state.read.includes(item.id) ? <span className="unread-dot"/> : null}{item.title}</h2>{state.saved.includes(item.id) ? <Bookmark size={15} fill="currentColor"/> : <ChevronRight size={16}/>}</div></button>) : !hasResult ? (notices.error ? null : <p className="empty" role="status">正在读取公告…</p>) : <div className="empty"><Search size={30} strokeWidth={1.4}/><p>{query ? '没有找到相关公告' : filter === '收藏' ? (savedCount ? '当前筛选没有可显示的收藏' : '还没有收藏的公告') : filter === '未读' ? '没有未读公告' : '暂无可显示的公告'}</p>{query || filter !== '全部' || source !== 'all' ? <button className="text-button" onClick={resetFilters}>查看全部公告</button> : null}</div>}</div>
  </div>;
}

export function NoticeSourcePicker({ notices, filterAfterSelection, onDone }) {
  const [query, setQuery] = useState('');
  const [failedSelection, setFailedSelection] = useState(null);
  const colleges = notices.catalogue.filter(source => source.kind === 'college' && source.name.includes(query.trim()));
  const select = id => { try { notices.selectCollege(id, filterAfterSelection); onDone(); } catch (failure) { setFailedSelection({ id, message: failure.message }); } };
  return <div className="notice-source-picker">
    <p className="paragraph muted">教务处公告默认显示，可再选择一个学院。</p>
    <div className="search-field"><Search size={18}/><input aria-label="搜索学院" placeholder="搜索学院" value={query} onChange={event => setQuery(event.target.value)}/></div>
    {failedSelection ? <p className="notice-load-message" role="alert">{failedSelection.message}<button onClick={() => select(failedSelection.id)}>重试保存</button></p> : null}
    {notices.sourcesError ? <p className="notice-load-message" role="alert">{notices.sourcesError}<button disabled={notices.sourcesPending} onClick={notices.loadSources}>重试读取学院</button></p> : null}
    <div role="radiogroup" aria-label="公告学院"><button className="setting-row notice-source-option" role="radio" aria-checked={!notices.collegeId} onClick={() => select('')}><span className="row-copy"><strong>仅教务处</strong></span>{!notices.collegeId ? <Check size={18}/> : null}</button>{colleges.map(source => <button className="setting-row notice-source-option" key={source.id} role="radio" aria-checked={notices.collegeId === source.id} disabled={!source.available} onClick={() => select(source.id)}><span className="row-copy"><strong>{source.name}</strong>{!source.available ? <small>暂不可用</small> : null}</span>{notices.collegeId === source.id ? <Check size={18}/> : null}</button>)}</div>
    {!colleges.length ? <p className="notice-picker-empty">{notices.sourcesPending ? '正在读取学院…' : query ? '没有找到该学院' : '学院列表暂不可用'}</p> : null}
  </div>;
}

export function NoticeDetails({ notice, saved, onToggleSaved }) {
  return <><h3 className="notice-detail-title">{notice.title}</h3><div className="notice-detail-meta"><span>{notice.source}</span>{notice.date ? <time dateTime={notice.date}>{notice.date}</time> : <span>日期未提供</span>}</div><div className="notice-detail-actions"><button className="secondary-button" aria-label={saved ? '取消收藏' : '收藏公告'} onClick={onToggleSaved}><Bookmark size={20} fill={saved ? 'currentColor' : 'none'}/></button><a className="primary-button" href={notice.url} target="_blank" rel="noopener noreferrer">查看原文<ExternalLink size={17}/></a></div></>;
}
