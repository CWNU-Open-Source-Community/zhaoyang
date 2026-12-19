import { useCallback, useState } from 'react';
import { validateTimetable } from '../shared/timetable.mjs';
import { clearNativeRecords, isNativeApp, nativeAction } from './nativeBridge.js';
import useNativeState from './useNativeState.js';

export const TIMETABLE_STORAGE_KEY = 'cwnu-timetable-v1';
export const MAX_TIMETABLE_FILE_BYTES = 2 * 1024 * 1024;
const NATIVE_HIDDEN_KEY = 'zhaoyang-timetable-hidden-v1';

function readNativeHidden() {
  try {
    const saved = JSON.parse(localStorage.getItem(NATIVE_HIDDEN_KEY));
    if (typeof saved?.scope === 'string' && saved.scope.length <= 500 && Array.isArray(saved.ids) && saved.ids.length <= 500 && saved.ids.every(id => typeof id === 'string' && id.length <= 160)) return saved;
  } catch { /* Discard invalid preferences without touching native course records. */ }
  return { scope: '', ids: [] };
}

function readCache() {
  try {
    const raw = localStorage.getItem(TIMETABLE_STORAGE_KEY);
    if (!raw || new TextEncoder().encode(raw).length > MAX_TIMETABLE_FILE_BYTES) return { snapshot: null, hidden: [], mode: 'empty' };
    const stored = JSON.parse(raw);
    const snapshot = validateTimetable(stored.snapshot);
    return { snapshot, hidden: Array.isArray(stored.hidden) ? stored.hidden.filter(id => snapshot.courses.some(course => course.id === id)) : [], mode: stored.mode === 'demo' ? 'demo' : 'imported' };
  } catch { return { snapshot: null, hidden: [], mode: 'empty' }; }
}

export async function readTimetableFile(file) {
  if (file.size > MAX_TIMETABLE_FILE_BYTES) throw new Error('课表文件不能超过 2 MB。');
  let payload;
  try { payload = JSON.parse(await file.text()); }
  catch { throw new Error('无法读取课表，请选择有效的 JSON 课表文件。'); }
  return validateTimetable(payload);
}

export function prepareTimetableImport(snapshot, cached) {
  const validated = validateTimetable(snapshot);
  const sameScope = cached.snapshot?.accountKey === validated.accountKey && cached.snapshot?.semester.id === validated.semester.id;
  if (sameScope && validated.importedAt < cached.snapshot.importedAt) throw new Error('该课表文件早于本机已保存的版本，请重新导出后导入。');
  return { snapshot: validated, mode: 'imported', hidden: sameScope ? cached.hidden.filter(id => validated.courses.some(course => course.id === id)) : [] };
}

export default function useTimetable() {
  const native = isNativeApp();
  const nativeState = useNativeState();
  // NativeSnapshot exports the already validated Room view; file limits apply
  // only to browser imports, not to an accepted native timetable.
  const nativeSnapshot = nativeState.timetable || null;
  const [data, setData] = useState(() => native ? { snapshot: null, hidden: [], mode: 'empty' } : readCache());
  const [nativeHidden, setNativeHidden] = useState(() => native ? readNativeHidden() : { scope: '', ids: [] });
  const save = useCallback(next => {
    try {
      if (next.snapshot) localStorage.setItem(TIMETABLE_STORAGE_KEY, JSON.stringify(next));
      else localStorage.removeItem(TIMETABLE_STORAGE_KEY);
    } catch { throw new Error('本机存储空间不足，课表未保存。请释放空间后重试。'); }
    setData(next);
  }, []);
  const importSnapshot = snapshot => save(prepareTimetableImport(snapshot, data));
  const setMode = mode => save({ ...data, mode: mode === 'imported' && !data.snapshot ? 'empty' : mode });
  const setHidden = hidden => save({ ...data, hidden });
  const clear = () => save({ snapshot: null, hidden: [], mode: 'empty' });
  if (native) {
    const scope = nativeSnapshot ? JSON.stringify([nativeSnapshot.accountKey, nativeSnapshot.semester.id]) : '';
    return {
      syncMessage: nativeState.timetableMessage, syncLoading: nativeState.timetableLoading,
      clearScope: nativeState.timetableClearScope, snapshot: nativeSnapshot, mode: nativeSnapshot ? 'imported' : 'empty', hidden: nativeHidden.scope === scope ? nativeHidden.ids : [],
      importSnapshot: () => nativeAction('openTimetableImport'), setMode: () => {},
      setHidden: ids => {
        const next = { scope, ids };
        try { localStorage.setItem(NATIVE_HIDDEN_KEY, JSON.stringify(next)); }
        catch { throw new Error('隐藏课程的设置未能保存，请释放存储空间后重试。'); }
        setNativeHidden(next);
      },
      clear: () => {
        // Only remove the preference that existed at confirmation; a later
        // import/edit must not be wiped by a retry of post-commit cleanup.
        const before = localStorage.getItem(NATIVE_HIDDEN_KEY);
        return clearNativeRecords('clearTimetable', () => {
          if (localStorage.getItem(NATIVE_HIDDEN_KEY) === before) {
            localStorage.removeItem(NATIVE_HIDDEN_KEY);
            setNativeHidden({ scope: '', ids: [] });
          }
        });
      },
    };
  }
  return { ...data, importSnapshot, setMode, setHidden, clear };
}
