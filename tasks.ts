import {
  clearLists as clearListStore,
  clearTasks as clearTaskStore,
  createId,
  deleteList,
  deleteTasks,
  getLists,
  getTasks,
  putList,
  putTask,
  putTasks,
} from './db';
import { reportError } from './errors';
import { parseLocalDate } from './heatmapData';
import { getTodayDateString } from './time';
import { DEFAULT_LIST_ID, type Priority, type RepeatRule, type Task, type TaskList } from './types';

export type { Priority, RepeatRule, Task, TaskList };

export interface NewTaskInput {
  title: string;
  listId?: string;
  parentId?: string | null;
  priority?: Priority;
  dueDate?: string | null;
  repeat?: RepeatRule;
  /** 预计要花几个番茄 */
  estimate?: number | null;
}

const STORAGE_ERROR = '保存失败：浏览器存储不可用或已满';

/** 写入失败时提示用户，不再静默吞掉 */
async function guard(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch {
    reportError(STORAGE_ERROR);
  }
}

export function nextDueDate(date: string, repeat: RepeatRule): string {
  const parsed = parseLocalDate(date);
  parsed.setDate(parsed.getDate() + (repeat === 'weekly' ? 7 : 1));
  return getTodayDateString(parsed);
}

export async function readLists(): Promise<TaskList[]> {
  const lists = await getLists();
  return lists.sort((a, b) => a.order - b.order);
}

export async function addList(name: string): Promise<void> {
  return guard(async () => {
    const lists = await getLists();
    await putList({ id: createId(), name, order: lists.length });
  });
}

/** 删除清单，清单里的任务移回默认清单 */
export async function removeList(list: TaskList): Promise<void> {
  return guard(async () => {
    const moved = (await getTasks())
      .filter((task) => task.listId === list.id)
      .map((task) => ({ ...task, listId: DEFAULT_LIST_ID }));
    if (moved.length > 0) await putTasks(moved);
    await deleteList(list.id);
  });
}

export async function readTasks(): Promise<Task[]> {
  const tasks = await getTasks();
  return tasks.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

export async function addTask(input: NewTaskInput): Promise<void> {
  return guard(async () => {
    const parentId = input.parentId ?? null;
    const siblings = (await getTasks()).filter((task) => task.parentId === parentId);
    await putTask({
      id: createId(),
      listId: input.listId ?? DEFAULT_LIST_ID,
      parentId,
      title: input.title,
      done: false,
      priority: input.priority ?? 'medium',
      dueDate: input.dueDate ?? null,
      repeat: input.repeat ?? 'none',
      estimate: input.estimate ?? null,
      createdAt: Date.now(),
      completedAt: null,
      order: siblings.length,
    });
  });
}

export async function updateTask(task: Task): Promise<void> {
  return guard(() => putTask(task));
}

/** 按给定顺序重排同级任务 */
export async function reorderTasks(orderedIds: string[]): Promise<void> {
  return guard(async () => {
    const byId = new Map((await getTasks()).map((task) => [task.id, task]));
    const updated = orderedIds
      .map((id, index) => {
        const task = byId.get(id);
        return task ? { ...task, order: index } : null;
      })
      .filter((task): task is Task => task !== null);

    if (updated.length > 0) await putTasks(updated);
  });
}

/** 删除任务，连同它的子任务 */
export async function removeTask(task: Task): Promise<void> {
  return guard(async () => {
    const tasks = await getTasks();
    await deleteTasks([task.id, ...tasks.filter((t) => t.parentId === task.id).map((t) => t.id)]);
  });
}

/** 勾选完成；重复任务完成后自动生成下一次 */
export async function toggleTask(task: Task): Promise<void> {
  return guard(async () => {
    if (task.done) {
      await putTask({ ...task, done: false, completedAt: null });
      return;
    }

    await putTask({ ...task, done: true, completedAt: Date.now() });
    if (task.repeat === 'none') return;

    await putTask({
      ...task,
      id: createId(),
      done: false,
      completedAt: null,
      createdAt: Date.now(),
      dueDate: nextDueDate(task.dueDate ?? getTodayDateString(), task.repeat),
    });
  });
}

/** 专注页的今日任务：今天的任务，加上之前没做完的（含昨天） */
export async function readTodayTasks(today: string): Promise<Task[]> {
  const tasks = await getTasks();
  return tasks
    .filter(
      (task) =>
        task.parentId === null &&
        (task.dueDate === today || (!task.done && task.dueDate !== null && task.dueDate < today))
    )
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '') || a.createdAt - b.createdAt);
}

export async function clearTasks(): Promise<void> {
  return guard(() => clearTaskStore());
}

export async function clearLists(): Promise<void> {
  return guard(() => clearListStore());
}
