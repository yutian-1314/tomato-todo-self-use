import { getSessions, getTasks } from './db';
import { getMonday, WEEKDAY_LABELS } from './heatmapData';
import type { FocusSession, InterruptionReason, Task } from './types';
import { getTodayDateString } from './time';

const INTERRUPTION_LABELS: Record<InterruptionReason, string> = {
  phone: '手机',
  people: '他人',
  thoughts: '思绪',
  other: '其他',
};

const TIME_SLOTS = [
  { key: 'night', label: '凌晨', range: '0–6 点', from: 0, to: 6 },
  { key: 'morning', label: '上午', range: '6–12 点', from: 6, to: 12 },
  { key: 'afternoon', label: '下午', range: '12–18 点', from: 12, to: 18 },
  { key: 'evening', label: '晚上', range: '18–24 点', from: 18, to: 24 },
] as const;

export interface FocusStats {
  /** 连续专注天数；今天还没专注时从昨天往前数 */
  streakDays: number;
  /** 本周（周一至周日）累计秒数 */
  weekSeconds: number;
}

export interface DailyPoint {
  date: string;
  weekday: string;
  minutes: number;
}

export interface TimeSlot {
  key: (typeof TIME_SLOTS)[number]['key'];
  label: string;
  range: string;
  minutes: number;
  /** 占全部带开始时间记录的比重，0–1 */
  ratio: number;
}

export interface PeriodCompletion {
  /** 已完成的任务数 */
  done: number;
  /** 该周期到期任务数，加上之前到期但没做完的 */
  total: number;
  /** 0–1，没有到期任务时为 null */
  rate: number | null;
}

export interface TaskAggregate {
  taskId: string | null;
  title: string;
  /** 完成次数（一条记录算一次） */
  sessions: number;
  seconds: number;
  /** 任务上设的预计番茄数 */
  estimate: number | null;
}

export interface InterruptionCount {
  reason: InterruptionReason;
  label: string;
  count: number;
}

export interface Statistics {
  today: { seconds: number; sessions: number };
  week: { seconds: number; lastWeekSeconds: number; growthPercent: number | null };
  month: { seconds: number; sessions: number };
  /** 全部历史记录的总和 */
  allTime: { seconds: number; sessions: number; days: number };
  streakDays: number;
  last7Days: DailyPoint[];
  timeSlots: TimeSlot[];
  completion: { today: PeriodCompletion; week: PeriodCompletion; month: PeriodCompletion };
  byTask: TaskAggregate[];
  /** 任务占比，按日/周/月/年分别聚合 */
  taskShare: Record<TaskSharePeriod, TaskAggregate[]>;
  interruptions: InterruptionCount[];
}

export type TaskSharePeriod = 'day' | 'week' | 'month' | 'year';

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function toSecondsByDate(sessions: FocusSession[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const session of sessions) {
    map[session.date] = (map[session.date] ?? 0) + session.duration;
  }
  return map;
}

function countStreak(secondsByDate: Record<string, number>, today: Date): number {
  const cursor = new Date(today);
  if (!secondsByDate[getTodayDateString(cursor)]) cursor.setDate(cursor.getDate() - 1);

  let streakDays = 0;
  while (secondsByDate[getTodayDateString(cursor)]) {
    streakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streakDays;
}

function sumFrom(secondsByDate: Record<string, number>, start: Date, days: number): number {
  let total = 0;
  for (let offset = 0; offset < days; offset += 1) {
    const day = new Date(start);
    day.setDate(start.getDate() + offset);
    total += secondsByDate[getTodayDateString(day)] ?? 0;
  }
  return total;
}

/** 周期内到期的任务，加上之前到期但没做完的 */
function completionFor(tasks: Task[], from: string, to: string): PeriodCompletion {
  const inRange = tasks.filter(
    (task) => task.dueDate !== null && task.dueDate >= from && task.dueDate <= to
  );
  const overdue = tasks.filter(
    (task) => task.dueDate !== null && task.dueDate < from && !task.done
  );
  const all = [...inRange, ...overdue];
  const done = all.filter((task) => task.done).length;

  return { done, total: all.length, rate: all.length > 0 ? done / all.length : null };
}

function aggregateByTask(sessions: FocusSession[], tasks: Task[]): TaskAggregate[] {
  const titles = new Map(tasks.map((task) => [task.id, task.title]));
  // 同名任务归成一个，预计番茄数取最新创建的那个任务
  const estimates = new Map<string, number | null>();
  for (const task of [...tasks].sort((a, b) => a.createdAt - b.createdAt)) {
    estimates.set(task.title.trim(), task.estimate);
  }
  const groups = new Map<string, TaskAggregate>();

  for (const session of sessions) {
    const raw =
      session.task ?? titles.get(session.taskId ?? '') ?? (session.taskId ? '已删除的任务' : '');
    const title = raw.trim();
    if (!title) continue;

    const existing = groups.get(title);
    if (existing) {
      existing.sessions += 1;
      existing.seconds += session.duration;
      continue;
    }
    groups.set(title, {
      taskId: session.taskId ?? null,
      title,
      sessions: 1,
      seconds: session.duration,
      estimate: estimates.get(title) ?? null,
    });
  }

  return [...groups.values()].sort((a, b) => b.seconds - a.seconds);
}

export function computeFocusStats(sessions: FocusSession[], date: Date = new Date()): FocusStats {
  const secondsByDate = toSecondsByDate(sessions);
  const today = startOfDay(date);

  return {
    streakDays: countStreak(secondsByDate, today),
    weekSeconds: sumFrom(secondsByDate, getMonday(today), 7),
  };
}

export async function getFocusStats(date: Date = new Date()): Promise<FocusStats> {
  return computeFocusStats(await getSessions(), date);
}

function countInterruptions(sessions: FocusSession[]): InterruptionCount[] {
  const counts = new Map<InterruptionReason, number>();

  for (const session of sessions) {
    for (const item of session.interruptions ?? []) {
      counts.set(item.reason, (counts.get(item.reason) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .map(([reason, count]) => ({ reason, label: INTERRUPTION_LABELS[reason], count }))
    .sort((a, b) => b.count - a.count);
}

export function computeStatistics(
  sessions: FocusSession[],
  tasks: Task[],
  date: Date = new Date()
): Statistics {
  const secondsByDate = toSecondsByDate(sessions);
  const today = startOfDay(date);
  const todayKey = getTodayDateString(today);
  const monday = getMonday(today);
  const lastMonday = new Date(monday);
  lastMonday.setDate(monday.getDate() - 7);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const weekEnd = new Date(monday);
  weekEnd.setDate(monday.getDate() + 6);

  const weekSeconds = sumFrom(secondsByDate, monday, 7);
  const lastWeekSeconds = sumFrom(secondsByDate, lastMonday, 7);
  const monthSeconds = sumFrom(secondsByDate, monthStart, today.getDate());
  const monthSessionCount = sessions.filter(
    (session) => session.date >= getTodayDateString(monthStart) && session.date <= todayKey
  ).length;

  const last7Days: DailyPoint[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = new Date(today);
    day.setDate(today.getDate() - offset);
    const key = getTodayDateString(day);
    last7Days.push({
      date: key,
      weekday: WEEKDAY_LABELS[(day.getDay() + 6) % 7],
      minutes: Math.ceil((secondsByDate[key] ?? 0) / 60),
    });
  }

  const slotSeconds = { night: 0, morning: 0, afternoon: 0, evening: 0 };
  for (const session of sessions) {
    if (session.startedAt === undefined) continue;
    const hour = new Date(session.startedAt).getHours();
    const slot = TIME_SLOTS.find((item) => hour >= item.from && hour < item.to);
    if (slot) slotSeconds[slot.key] += session.duration;
  }
  const timedTotal =
    slotSeconds.night + slotSeconds.morning + slotSeconds.afternoon + slotSeconds.evening;

  const inRange =
    (from: string, to: string) =>
    (session: FocusSession): boolean =>
      session.date >= from && session.date <= to;
  const yearKey = `${today.getFullYear()}`;

  return {
    today: {
      seconds: secondsByDate[todayKey] ?? 0,
      sessions: sessions.filter((session) => session.date === todayKey).length,
    },
    week: {
      seconds: weekSeconds,
      lastWeekSeconds,
      growthPercent:
        lastWeekSeconds > 0
          ? Math.round(((weekSeconds - lastWeekSeconds) / lastWeekSeconds) * 100)
          : null,
    },
    month: { seconds: monthSeconds, sessions: monthSessionCount },
    allTime: {
      seconds: sessions.reduce((sum, session) => sum + session.duration, 0),
      sessions: sessions.length,
      days: new Set(sessions.map((session) => session.date)).size,
    },
    streakDays: countStreak(secondsByDate, today),
    last7Days,
    timeSlots: TIME_SLOTS.map((slot) => ({
      key: slot.key,
      label: slot.label,
      range: slot.range,
      minutes: Math.ceil(slotSeconds[slot.key] / 60),
      ratio: timedTotal > 0 ? slotSeconds[slot.key] / timedTotal : 0,
    })),
    completion: {
      today: completionFor(tasks, todayKey, todayKey),
      week: completionFor(tasks, getTodayDateString(monday), getTodayDateString(weekEnd)),
      month: completionFor(tasks, getTodayDateString(monthStart), getTodayDateString(monthEnd)),
    },
    byTask: aggregateByTask(sessions, tasks),
    taskShare: {
      day: aggregateByTask(sessions.filter(inRange(todayKey, todayKey)), tasks),
      week: aggregateByTask(
        sessions.filter(inRange(getTodayDateString(monday), getTodayDateString(weekEnd))),
        tasks
      ),
      month: aggregateByTask(
        sessions.filter(inRange(getTodayDateString(monthStart), getTodayDateString(monthEnd))),
        tasks
      ),
      year: aggregateByTask(
        sessions.filter(inRange(`${yearKey}-01-01`, `${yearKey}-12-31`)),
        tasks
      ),
    },
    interruptions: countInterruptions(sessions),
  };
}

export async function getStatistics(date: Date = new Date()): Promise<Statistics> {
  const [sessions, tasks] = await Promise.all([getSessions(), getTasks()]);
  return computeStatistics(sessions, tasks, date);
}

export function formatDuration(seconds: number): string {
  const totalMinutes = Math.floor(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} 分钟`;
  return minutes === 0 ? `${hours} 小时` : `${hours} 小时 ${minutes} 分`;
}

export function formatGrowth(percent: number | null): string {
  if (percent === null) return '—';
  return `${percent > 0 ? '+' : ''}${percent}%`;
}
