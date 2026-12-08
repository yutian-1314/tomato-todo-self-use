import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addSession,
  clearLists,
  clearSessions,
  clearTasks,
  getLists,
  getSessions,
  getTasks,
  putList,
  putTask,
  subscribe,
} from './db';
import type { Task, TaskList } from './types';

const task = (id: string, title: string): Task => ({
  id,
  title,
  done: false,
  listId: 'default',
  parentId: null,
  priority: 'medium',
  dueDate: '2026-12-08',
  repeat: 'none',
  estimate: null,
  createdAt: 0,
  completedAt: null,
  order: 0,
});

beforeEach(async () => {
  localStorage.clear();
  await clearSessions();
  await clearTasks();
  await clearLists();
});

describe('IndexedDB 存储', () => {
  it('写入和读取专注记录', async () => {
    const record = await addSession({ date: '2026-12-08', duration: 600 });

    const sessions = await getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ id: record.id, date: '2026-12-08', duration: 600 });
  });

  it('任务的增删改查', async () => {
    await putTask(task('1', '写周报'));
    await putTask(task('2', '整理纪要'));

    expect((await getTasks()).map((item) => item.title)).toEqual(['写周报', '整理纪要']);

    await putTask({ ...task('1', '写周报'), done: true });
    expect((await getTasks())[0].done).toBe(true);
  });

  it('清单的读写', async () => {
    const list: TaskList = { id: 'l1', name: '工作', order: 0 };
    await putList(list);

    expect(await getLists()).toEqual([list]);
  });

  it('读取时把旧结构任务补齐成新结构', async () => {
    // 模拟旧版本写进去的记录
    await putTask({ id: '1', title: '写周报', done: false, date: '2026-12-08' } as unknown as Task);

    const [normalized] = await getTasks();
    expect(normalized).toMatchObject({
      id: '1',
      title: '写周报',
      listId: 'default',
      parentId: null,
      priority: 'medium',
      repeat: 'none',
      dueDate: '2026-12-08',
    });
  });

  it('写入后通知订阅者', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);

    await addSession({ date: '2026-12-08', duration: 60 });
    expect(listener).toHaveBeenCalledWith('sessions');

    unsubscribe();
    await addSession({ date: '2026-12-08', duration: 60 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('写入任务只通知任务订阅者', async () => {
    const listener = vi.fn();
    subscribe(listener);

    await putTask(task('1', '写周报'));

    expect(listener).toHaveBeenCalledWith('tasks');
  });
});

describe('从 localStorage 迁移', () => {
  it('把旧数据搬进 IndexedDB 并删除旧键', async () => {
    localStorage.setItem('focus_sessions', JSON.stringify([{ date: '2026-12-08', duration: 600 }]));
    localStorage.setItem(
      'focus_tasks',
      JSON.stringify([{ id: '1', title: '写周报', done: false, date: '2026-12-08' }])
    );

    // 重新加载模块，让迁移逻辑再跑一次
    vi.resetModules();
    const db = await import('./db');

    const sessions = await db.getSessions();
    const tasks = await db.getTasks();

    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ date: '2026-12-08', duration: 600 });
    expect(sessions[0].id).toBeTruthy();
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ title: '写周报', dueDate: '2026-12-08', listId: 'default' });
    expect(localStorage.getItem('focus_sessions')).toBeNull();
    expect(localStorage.getItem('focus_tasks')).toBeNull();
  });
});
