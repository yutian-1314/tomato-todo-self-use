export type InterruptionReason = 'phone' | 'people' | 'thoughts' | 'other';

export interface Interruption {
  at: number;
  reason: InterruptionReason;
}

export interface FocusSession {
  /** 主键，按时间生成，字典序即时间序 */
  id: string;
  /** 'YYYY-MM-DD' */
  date: string;
  /** 本次专注时长（秒） */
  duration: number;
  /** 本次专注开始的时间戳（毫秒）；早期记录没有该字段 */
  startedAt?: number;
  /** 关联任务的名称快照，任务被删后仍能显示 */
  task?: string;
  /** 关联任务的 id */
  taskId?: string;
  /** 本次专注里的中断记录 */
  interruptions?: Interruption[];
}

export type Priority = 'low' | 'medium' | 'high';
export type RepeatRule = 'none' | 'daily' | 'weekly';

export interface TaskList {
  id: string;
  name: string;
  order: number;
}

export interface Task {
  id: string;
  /** 所属清单 */
  listId: string;
  /** 父任务 id，只有子任务才有 */
  parentId: string | null;
  title: string;
  done: boolean;
  priority: Priority;
  /** 截止日期 'YYYY-MM-DD'，null 表示不限期 */
  dueDate: string | null;
  repeat: RepeatRule;
  /** 预计要花几个番茄，null 表示没设 */
  estimate: number | null;
  createdAt: number;
  completedAt: number | null;
  order: number;
}

/** 没有指定清单时任务落在默认清单里 */
export const DEFAULT_LIST_ID = 'default';

export function isFocusSession(value: unknown): value is FocusSession {
  if (typeof value !== 'object' || value === null) return false;
  const { date, duration, startedAt, task, taskId, interruptions } = value as Partial<FocusSession>;
  if (typeof date !== 'string' || typeof duration !== 'number') return false;
  if (startedAt !== undefined && typeof startedAt !== 'number') return false;
  if (task !== undefined && typeof task !== 'string') return false;
  if (taskId !== undefined && typeof taskId !== 'string') return false;
  return interruptions === undefined || Array.isArray(interruptions);
}

/** 旧版任务只有 { id, title, done, date }，读取时统一补齐成新结构 */
export function normalizeTask(value: unknown): Task | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || typeof raw.title !== 'string') return null;

  const priority = raw.priority;
  const repeat = raw.repeat;

  return {
    id: raw.id,
    listId: typeof raw.listId === 'string' ? raw.listId : DEFAULT_LIST_ID,
    parentId: typeof raw.parentId === 'string' ? raw.parentId : null,
    title: raw.title,
    done: raw.done === true,
    priority: priority === 'low' || priority === 'high' ? priority : 'medium',
    dueDate:
      typeof raw.dueDate === 'string'
        ? raw.dueDate
        : typeof raw.date === 'string'
          ? raw.date
          : null,
    repeat: repeat === 'daily' || repeat === 'weekly' ? repeat : 'none',
    estimate: typeof raw.estimate === 'number' ? raw.estimate : null,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
    completedAt: typeof raw.completedAt === 'number' ? raw.completedAt : null,
    order: typeof raw.order === 'number' ? raw.order : 0,
  };
}

export function isTaskList(value: unknown): value is TaskList {
  if (typeof value !== 'object' || value === null) return false;
  const { id, name, order } = value as Partial<TaskList>;
  return typeof id === 'string' && typeof name === 'string' && typeof order === 'number';
}
