import { useCallback, useEffect, useRef, useState } from 'react';

// Never delete the last successful value, or other business caches, to free space.
export function usePreferenceSave(key, value) {
  const lastSaved = useRef(value);
  const [failure, setFailure] = useState('');
  // Explicit actions such as reset must persist the candidate before applying it.
  const save = useCallback(next => {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      lastSaved.current = next;
      setFailure('');
      return '';
    } catch (error) {
      return error?.name === 'QuotaExceededError' ? '本机存储空间不足' : '本机存储不可写';
    }
  }, [key]);
  const retry = useCallback(() => {
    const message = save(value);
    if (message) setFailure(message);
    return !message;
  }, [save, value]);
  useEffect(() => { if (lastSaved.current !== value) retry(); }, [value, retry]);
  return { failure, retry, save };
}
