import { getLists, getSessions, getTasks, putList, putSessions, putTasks } from './db';
import { normalizeSettings, readSettings, writeSettings, type Settings } from './settings';
import {
  isFocusSession,
  isTaskList,
  normalizeTask,
  type FocusSession,
  type Task,
  type TaskList,
} from './types';

export interface ExportFile {
  version: 1;
  exportedAt: string;
  sessions: FocusSession[];
  tasks: Task[];
  lists: TaskList[];
  settings: Settings;
}

export interface ImportSummary {
  sessions: number;
  tasks: number;
  lists: number;
}

/** 超过这么多天没导出就在设置页提醒一次 */
export const BACKUP_REMINDER_DAYS = 30;
const LAST_EXPORT_KEY = 'focus_last_export_at';

export function markExported(now: Date = new Date()): void {
  try {
    localStorage.setItem(LAST_EXPORT_KEY, now.toISOString());
  } catch {
    // 存不进去只是少一次提醒
  }
}

/** 距离上次导出多少天；从来没导出过返回 null */
export function daysSinceBackup(now: Date = new Date()): number | null {
  try {
    const raw = localStorage.getItem(LAST_EXPORT_KEY);
    if (!raw) return null;
    const last = new Date(raw).getTime();
    if (!Number.isFinite(last)) return null;
    return Math.max(0, Math.floor((now.getTime() - last) / 86_400_000));
  } catch {
    return null;
  }
}

export async function buildExport(): Promise<ExportFile> {
  const [sessions, tasks, lists] = await Promise.all([getSessions(), getTasks(), getLists()]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    sessions,
    tasks,
    lists,
    settings: readSettings(),
  };
}

export function downloadExport(data: ExportFile): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `pomodoro-${data.exportedAt.slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  markExported();
}

/** 按 id 合并导入，不会删掉本地已有的数据 */
export async function importData(raw: unknown): Promise<ImportSummary> {
  const file = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<ExportFile>;

  const sessions = Array.isArray(file.sessions) ? file.sessions.filter(isFocusSession) : [];
  const tasks = Array.isArray(file.tasks)
    ? file.tasks.map(normalizeTask).filter((task): task is Task => task !== null)
    : [];
  const lists = Array.isArray(file.lists) ? file.lists.filter(isTaskList) : [];

  if (sessions.length > 0) await putSessions(sessions);
  if (tasks.length > 0) await putTasks(tasks);
  for (const list of lists) await putList(list);
  if (file.settings !== undefined) writeSettings(normalizeSettings(file.settings));

  return { sessions: sessions.length, tasks: tasks.length, lists: lists.length };
}
