import { useEffect } from 'react';
import { getTasks } from './db';
import { getNotificationPermission, showNotification } from './pwa';
import type { Task } from './types';
import { useTodayString } from './time';

/** 提醒过的那天记在这里，每天只提醒一次 */
const REMINDED_KEY = 'focus_due_reminder_date';
const CHECK_MS = 60_000;

/** 今天到期或已经逾期、但还没做完的任务 */
export function getDueTasks(tasks: Task[], today: string): Task[] {
  return tasks.filter(
    (task) => task.parentId === null && !task.done && task.dueDate !== null && task.dueDate <= today
  );
}

async function remind(today: string): Promise<void> {
  if (getNotificationPermission() !== 'granted') return;
  try {
    if (localStorage.getItem(REMINDED_KEY) === today) return;
  } catch {
    return;
  }

  const due = getDueTasks(await getTasks(), today);
  if (due.length === 0) return;

  try {
    localStorage.setItem(REMINDED_KEY, today);
  } catch {
    // 存不进去就每次都提醒，总比不提醒好
  }

  const names = due
    .slice(0, 3)
    .map((task) => task.title)
    .join('、');
  const suffix = due.length > 3 ? ` 等 ${due.length} 项` : '';
  await showNotification(`今天有 ${due.length} 个任务到期`, `${names}${suffix}`);
}

/** 打开页面、切回前台和每分钟各检查一次，每天最多提醒一次 */
export function useDueReminders(enabled: boolean): void {
  const today = useTodayString();

  useEffect(() => {
    if (!enabled) return;

    const check = (): void => {
      void remind(today);
    };
    const handleVisibility = (): void => {
      if (document.visibilityState === 'visible') check();
    };

    check();
    const id = window.setInterval(check, CHECK_MS);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled, today]);
}
