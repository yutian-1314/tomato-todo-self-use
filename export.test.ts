import { beforeEach, describe, expect, it } from 'vitest';
import {
  addSession,
  clearLists,
  clearSessions,
  clearTasks,
  getLists,
  getSessions,
  getTasks,
} from './db';
import {
  BACKUP_REMINDER_DAYS,
  buildExport,
  daysSinceBackup,
  importData,
  markExported,
} from './export';
import { addList, addTask } from './tasks';

beforeEach(async () => {
  localStorage.clear();
  await clearSessions();
  await clearTasks();
  await clearLists();
});

describe('导出与导入', () => {
  it('导出包含专注记录、任务、清单和设置', async () => {
    await addSession({ date: '2026-12-08', duration: 600 });
    await addTask({ title: '写周报' });
    await addList('工作');

    const data = await buildExport();

    expect(data.version).toBe(1);
    expect(data.sessions).toHaveLength(1);
    expect(data.tasks).toHaveLength(1);
    expect(data.lists).toHaveLength(1);
    expect(data.settings.dailyGoalMinutes).toBe(60);
  });

  it('导入按 id 合并，不删除已有数据', async () => {
    await addSession({ date: '2026-12-08', duration: 600 });
    const existing = (await getSessions())[0];

    const summary = await importData({
      version: 1,
      sessions: [
        { id: existing.id, date: '2026-12-08', duration: 900 },
        { id: 'new-1', date: '2026-12-09', duration: 300 },
      ],
      tasks: [{ id: 't1', title: '写周报' }],
      lists: [{ id: 'l1', name: '工作', order: 0 }],
      settings: { dailyGoalMinutes: 120 },
    });

    expect(summary).toEqual({ sessions: 2, tasks: 1, lists: 1 });
    expect(await getSessions()).toHaveLength(2);
    expect((await getSessions()).find((item) => item.id === existing.id)?.duration).toBe(900);
    expect(await getTasks()).toHaveLength(1);
    expect(await getLists()).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('focus_settings') ?? '{}').dailyGoalMinutes).toBe(120);
  });

  it('忽略格式不对的条目', async () => {
    const summary = await importData({
      sessions: [{ date: 1 }, 'x', { date: '2026-12-08', duration: 60, id: 'ok' }],
      tasks: [{ title: '缺 id' }, { id: 't1', title: '写周报' }],
      lists: [{ id: 'l1' }],
    });

    expect(summary).toEqual({ sessions: 1, tasks: 1, lists: 0 });
    expect(await getSessions()).toHaveLength(1);
  });

  it('传入空对象时不改动数据', async () => {
    await addSession({ date: '2026-12-08', duration: 600 });

    const summary = await importData({});

    expect(summary).toEqual({ sessions: 0, tasks: 0, lists: 0 });
    expect(await getSessions()).toHaveLength(1);
  });
});

describe('备份提醒', () => {
  const now = new Date(2026, 11, 8, 12, 0, 0);

  it('从来没导出过时返回 null', () => {
    expect(daysSinceBackup(now)).toBeNull();
  });

  it('刚导出过是 0 天', () => {
    markExported(new Date(2026, 11, 8, 9, 0, 0));

    expect(daysSinceBackup(now)).toBe(0);
  });

  it('超过提醒阈值', () => {
    markExported(new Date(2026, 10, 1));

    expect(daysSinceBackup(now)).toBeGreaterThanOrEqual(BACKUP_REMINDER_DAYS);
  });
});
