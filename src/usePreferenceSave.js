import { useCallback, useEffect, useRef, useState } from 'react';

// Never delete the last successful value, or other business caches, to free space.
export function usePreferenceSave(key, value) {
  const lastSaved = useRef(value);
  const [failure, setFailure] = useState('');
  const retry = useCallback(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      lastSaved.current = value;
      setFailure('');
      return true;
    } catch (error) {
      setFailure(error?.name === 'QuotaExceededError' ? '本机存储空间不足' : '本机存储不可写');
      return false;
    }
  }, [key, value]);
  useEffect(() => { if (lastSaved.current !== value) retry(); }, [value, retry]);
  return { failure, retry };
}
