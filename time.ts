import { useEffect, useState } from 'react';

const DAY_CHECK_MS = 60_000;

const pad2 = (n: number): string => String(n).padStart(2, '0');

export function formatHMS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

export function getTodayDateString(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** 跨零点或标签页重新可见时更新，避免页面开着过夜后日期停留在昨天 */
export function useTodayString(): string {
  const [today, setToday] = useState(getTodayDateString);

  useEffect(() => {
    const sync = (): void => setToday(getTodayDateString());
    const id = window.setInterval(sync, DAY_CHECK_MS);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  return today;
}
