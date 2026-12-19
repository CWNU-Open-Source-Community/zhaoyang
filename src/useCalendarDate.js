import { useEffect, useState } from 'react';

// A calendar is based on the user's local date, not a fixed UTC day.
// Recheck when returning to a sleeping tab as well as at local midnight.
export default function useCalendarDate() {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    let timer;
    function update() {
      clearTimeout(timer);
      const now = new Date();
      setToday(now);
      const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(update, Math.max(1, nextDay - now));
    }
    update();
    document.addEventListener('visibilitychange', update);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', update); };
  }, []);
  return today;
}
