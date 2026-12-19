import { useCallback, useState } from 'react';
import { learningCourseKey, mergeLearningImport, validateLearning } from '../shared/learning.mjs';
import { clearNativeRecords, isNativeApp, nativeAction } from './nativeBridge.js';
import useNativeState from './useNativeState.js';

export const LEARNING_STORAGE_KEY = 'cwnu-learning-v1';
export const MAX_LEARNING_FILE_BYTES = 2 * 1024 * 1024;
const empty = () => ({ snapshot: null, courseCollectedAt: {} });

function readCache() {
  try {
    const raw = localStorage.getItem(LEARNING_STORAGE_KEY);
    if (!raw) return empty();
    const stored = JSON.parse(raw);
    const snapshot = validateLearning(stored.snapshot);
    const courseCollectedAt = Object.fromEntries(snapshot.courses.map(course => {
      const key = learningCourseKey(course);
      const stamp = stored.courseCollectedAt?.[key];
      return [key, typeof stamp === 'string' && Number.isFinite(Date.parse(stamp)) ? new Date(stamp).toISOString() : snapshot.collectedAt];
    }));
    return { snapshot, courseCollectedAt };
  } catch { return empty(); }
}

export async function readLearningFile(file) {
  if (file.size > MAX_LEARNING_FILE_BYTES) throw new Error('作业文件不能超过 2 MB。');
  return readLearningText(await file.text());
}

export function readLearningText(value) {
  if (new TextEncoder().encode(value).length > MAX_LEARNING_FILE_BYTES) throw new Error('作业数据不能超过 2 MB。');
  let input;
  try { input = JSON.parse(value); } catch { throw new Error('无法读取作业，请使用有效的 JSON 作业数据。'); }
  return validateLearning(input);
}

export default function useLearning() {
  const native = isNativeApp();
  const nativeState = useNativeState();
  const [data, setData] = useState(() => native ? empty() : readCache());
  const save = useCallback(next => {
    try {
      if (next.snapshot) localStorage.setItem(LEARNING_STORAGE_KEY, JSON.stringify(next));
      else localStorage.removeItem(LEARNING_STORAGE_KEY);
    } catch { throw new Error('本机存储空间不足，作业未保存。请释放空间后重试。'); }
    setData(next);
  }, []);
  // Native returns the validated Room view without credential-bearing task URLs.
  if (native) return {
    syncResult: nativeState.learningSyncResult, syncMessage: nativeState.learningMessage,
    clearScope: nativeState.learningClearScope, snapshot: nativeState.learning || null, courseCollectedAt: nativeState.learningCourseCollectedAt || {},
    nativeAccountId: nativeState.learningAccountId || nativeState.learning?.nativeAccountId,
    importSnapshot: () => nativeAction('openLearningSync'), clear: () => clearNativeRecords('clearLearning'),
  };
  return { ...data, importSnapshot: input => save(mergeLearningImport(data, input)), clear: () => save(empty()) };
}
