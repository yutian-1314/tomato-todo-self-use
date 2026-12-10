import { beforeEach, describe, expect, it } from 'vitest';
import { clearLists, clearTasks } from './db';
import {
  addList,
  addTask,
  nextDueDate,
  readLists,
  readTasks,
  readActiveTasks,
  removeList,
  removeTask,
  toggleTask,
} from './tasks';
import { DEFAULT_LIST_ID } from './types';

beforeEach(async () => {
  await clearTasks();
  await clearLists();
});

describe('任务', () => {
  it('新增任务带默认值', async () => {
    await addTask({ title: '写周报', dueDate: '2026-12-08' });

    const [task] = await readTasks();
    expect(task).toMatchObject({
      title: '写周报',
      done: false,
      priority: 'medium',
      repeat: 'none',
      dueDate: '2026-12-08',
      parentId: null,
      listId: DEFAULT_LIST_ID,
    });
  });

  it('子任务挂在父任务下', async () => {
    await addTask({ title: '写周报' });
    const [parent] = await readTasks();

    await addTask({ title: '收集数据', parentId: parent.id, listId: parent.listId });

    const tasks = await readTasks();
    expect(tasks.find((task) => task.title === '收集数据')?.parentId).toBe(parent.id);
  });

  it('删除任务会连同子任务一起删', async () => {
    await addTask({ title: '写周报' });
    const [parent] = await readTasks();
    await addTask({ title: '收集数据', parentId: parent.id });

    await removeTask(parent);

    expect(await readTasks()).toEqual([]);
  });

  it('重复任务完成后生成下一次', async () => {
    await addTask({ title: '背单词', dueDate: '2026-12-08', repeat: 'daily' });
    const [task] = await readTasks();

    await toggleTask(task);

    const tasks = await readTasks();
    expect(tasks).toHaveLength(2);
    expect(tasks.find((item) => !item.done)?.dueDate).toBe('2026-12-09');
    expect(tasks.find((item) => item.done)?.completedAt).toBeTruthy();
  });

  it('取消勾选不会生成新任务', async () => {
    await addTask({ title: '写周报' });
    const [task] = await readTasks();
    await toggleTask(task);

    await toggleTask({ ...task, done: true });

    expect(await readTasks()).toHaveLength(1);
  });

  it('长久任务：未完成的一直显示，已完成的只在到期当天显示', async () => {
    await addTask({ title: '不限期的' });
    await addTask({ title: '未来的', dueDate: '2026-12-20' });
    await addTask({ title: '昨天到期的', dueDate: '2026-12-07' });
    await addTask({ title: '今天完成的', dueDate: '2026-12-08' });
    await addTask({ title: '前天完成的', dueDate: '2026-12-06' });
    const tasks = await readTasks();
    await toggleTask(tasks.find((task) => task.title === '今天完成的')!);
    await toggleTask(tasks.find((task) => task.title === '前天完成的')!);

    const active = await readActiveTasks('2026-12-08');

    expect(active.map((task) => task.title).sort()).toEqual([
      '不限期的',
      '今天完成的',
      '昨天到期的',
      '未来的',
    ]);
  });
});

describe('清单', () => {
  it('新建清单并把任务放进去', async () => {
    await addList('工作');
    const [list] = await readLists();

    await addTask({ title: '写周报', listId: list.id });

    expect((await readTasks())[0].listId).toBe(list.id);
  });

  it('删除清单时任务移回默认清单', async () => {
    await addList('工作');
    const [list] = await readLists();
    await addTask({ title: '写周报', listId: list.id });

    await removeList(list);

    expect(await readLists()).toEqual([]);
    expect((await readTasks())[0].listId).toBe(DEFAULT_LIST_ID);
  });
});

describe('nextDueDate', () => {
  it('每天加一天，每周加七天', () => {
    expect(nextDueDate('2026-12-08', 'daily')).toBe('2026-12-09');
    expect(nextDueDate('2026-12-08', 'weekly')).toBe('2026-12-15');
  });
});
