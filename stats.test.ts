import { describe, expect, it } from 'vitest';
import { computeFocusStats, computeStatistics, formatDuration, formatGrowth } from './stats';
import type { FocusSession, Task } from './types';

const session = (date: string, duration: number, startedAt?: number): FocusSession => ({
  id: `${date}-${duration}-${startedAt ?? 0}`,
  date,
  duration,
  ...(startedAt === undefined ? {} : { startedAt }),
});

const task = (overrides: Partial<Task> = {}): Task => ({
  id: 't1',
  listId: 'default',
  parentId: null,
  title: '写周报',
  done: false,
  priority: 'medium',
  dueDate: null,
  repeat: 'none',
  estimate: null,
  createdAt: 0,
  completedAt: null,
  order: 0,
  ...overrides,
});

const today = new Date(2026, 11, 8);

describe('computeFocusStats', () => {
  it('今天有记录时从今天往前数连续天数', () => {
    const sessions = [
      session('2026-12-08', 60),
      session('2026-12-07', 60),
      session('2026-12-06', 60),
      session('2026-12-04', 60),
    ];

    expect(computeFocusStats(sessions, today).streakDays).toBe(3);
  });

  it('今天还没专注时从昨天往前数', () => {
    const sessions = [session('2026-12-07', 60), session('2026-12-06', 60)];

    expect(computeFocusStats(sessions, today).streakDays).toBe(2);
  });

  it('昨天也没有记录时为 0', () => {
    expect(computeFocusStats([session('2026-12-01', 60)], today).streakDays).toBe(0);
  });

  it('本周合计只统计周一至周日', () => {
    const sessions = [
      session('2026-12-06', 3600),
      session('2026-12-07', 1800),
      session('2026-12-08', 900),
      session('2026-12-13', 600),
    ];

    expect(computeFocusStats(sessions, today).weekSeconds).toBe(1800 + 900 + 600);
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0 分钟'],
    [90, '1 分钟'],
    [3600, '1 小时'],
    [5400, '1 小时 30 分'],
  ])('%i 秒显示为 %s', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});

describe('formatGrowth', () => {
  it.each([
    [15, '+15%'],
    [0, '0%'],
    [-10, '-10%'],
    [null, '—'],
  ])('%s 显示为 %s', (percent, expected) => {
    expect(formatGrowth(percent)).toBe(expected);
  });
});

describe('computeStatistics', () => {
  it('统计今日时长与完成次数', () => {
    const sessions = [
      session('2026-12-08', 3600),
      session('2026-12-08', 1800),
      session('2026-12-07', 600),
    ];

    expect(computeStatistics(sessions, [], today).today).toEqual({
      seconds: 5400,
      sessions: 2,
    });
  });

  it('统计全部历史记录', () => {
    const sessions = [
      session('2026-11-30', 3600),
      session('2026-12-08', 1800),
      session('2026-12-08', 600),
    ];

    expect(computeStatistics(sessions, [], today).allTime).toEqual({
      seconds: 6000,
      sessions: 3,
      days: 2,
    });
  });

  it('没有记录时历史总专注为零', () => {
    expect(computeStatistics([], [], today).allTime).toEqual({
      seconds: 0,
      sessions: 0,
      days: 0,
    });
  });

  it('计算本周与上周的环比', () => {
    const sessions = [
      session('2026-12-08', 3600),
      session('2026-12-01', 1800),
      session('2026-11-30', 3600),
    ];

    const { week } = computeStatistics(sessions, [], today);

    expect(week.seconds).toBe(3600);
    expect(week.lastWeekSeconds).toBe(5400);
    expect(week.growthPercent).toBe(-33);
  });

  it('上周没有记录时环比为空', () => {
    const { week } = computeStatistics([session('2026-12-08', 3600)], [], today);

    expect(week.growthPercent).toBeNull();
  });

  it('本月只统计当月', () => {
    const sessions = [
      session('2026-12-01', 600),
      session('2026-12-08', 900),
      session('2026-11-30', 3600),
    ];

    expect(computeStatistics(sessions, [], today).month).toEqual({ seconds: 1500, sessions: 2 });
  });

  it('最近 7 天按滚动窗口排列，今天在最后', () => {
    const { last7Days } = computeStatistics([session('2026-12-08', 600)], [], today);

    expect(last7Days).toHaveLength(7);
    expect(last7Days[0]).toEqual({ date: '2026-12-02', weekday: '周三', minutes: 0 });
    expect(last7Days[6]).toEqual({ date: '2026-12-08', weekday: '周二', minutes: 10 });
  });

  it('时段分布按开始时间归类，忽略没有时间戳的旧记录', () => {
    const sessions = [
      session('2026-12-08', 3600, new Date(2026, 11, 8, 9).getTime()),
      session('2026-12-08', 1800, new Date(2026, 11, 8, 14).getTime()),
      session('2026-12-08', 900, new Date(2026, 11, 8, 21).getTime()),
      session('2026-12-08', 600),
      session('2026-12-08', 600, new Date(2026, 11, 8, 3).getTime()),
    ];

    const { timeSlots } = computeStatistics(sessions, [], today);

    expect(timeSlots.map((slot) => slot.label)).toEqual(['凌晨', '上午', '下午', '晚上']);
    expect(timeSlots.map((slot) => slot.minutes)).toEqual([10, 60, 30, 15]);
    expect(timeSlots.map((slot) => Math.round(slot.ratio * 100))).toEqual([9, 52, 26, 13]);
  });

  it('没有带时间戳的记录时占比为 0', () => {
    const { timeSlots } = computeStatistics([session('2026-12-08', 3600)], [], today);

    expect(timeSlots.every((slot) => slot.ratio === 0)).toBe(true);
  });
});

describe('完成率', () => {
  it('今日完成率按今天到期的任务算', () => {
    const tasks = [
      task({ id: '1', dueDate: '2026-12-08', done: true }),
      task({ id: '2', dueDate: '2026-12-08', done: false }),
      task({ id: '3', dueDate: '2026-12-09', done: false }),
    ];

    const { completion } = computeStatistics([], tasks, today);

    expect(completion.today).toEqual({ done: 1, total: 2, rate: 0.5 });
    expect(completion.week.total).toBe(3);
  });

  it('之前到期没做完的任务计入分母', () => {
    const tasks = [
      task({ id: '1', dueDate: '2026-12-08', done: true }),
      task({ id: '2', dueDate: '2026-12-01', done: false }),
      task({ id: '3', dueDate: '2026-12-01', done: true }),
    ];

    const { completion } = computeStatistics([], tasks, today);

    expect(completion.today).toEqual({ done: 1, total: 2, rate: 0.5 });
  });

  it('没有到期任务时完成率为空', () => {
    const { completion } = computeStatistics([], [task({ dueDate: null })], today);

    expect(completion.today).toEqual({ done: 0, total: 0, rate: null });
  });
});

describe('按任务聚合', () => {
  it('同名任务归并成一条，不同 id 也算同一个', () => {
    const sessions: FocusSession[] = [
      { ...session('2026-12-08', 1800), task: '写周报', taskId: 't1' },
      { ...session('2026-12-08', 600), task: '写周报', taskId: 't2' },
      { ...session('2026-12-08', 3600), task: '背单词', taskId: 't3' },
      session('2026-12-08', 900),
    ];

    const { byTask } = computeStatistics(sessions, [task({ id: 't1', title: '写周报' })], today);

    expect(byTask).toEqual([
      { taskId: 't3', title: '背单词', sessions: 1, seconds: 3600, estimate: null },
      { taskId: 't1', title: '写周报', sessions: 2, seconds: 2400, estimate: null },
    ]);
  });

  it('任务名两侧的空格不影响归并', () => {
    const sessions: FocusSession[] = [
      { ...session('2026-12-08', 600), task: '写周报', taskId: 't1' },
      { ...session('2026-12-08', 600), task: ' 写周报 ', taskId: 't2' },
    ];

    const { byTask } = computeStatistics(sessions, [], today);

    expect(byTask).toHaveLength(1);
    expect(byTask[0]).toMatchObject({ title: '写周报', sessions: 2, seconds: 1200 });
  });

  it('按任务聚合带出预计番茄数', () => {
    const sessions: FocusSession[] = [
      { ...session('2026-12-08', 1800), task: '写周报', taskId: 't1' },
    ];

    const { byTask } = computeStatistics(sessions, [task({ id: 't1', estimate: 4 })], today);

    expect(byTask[0]).toMatchObject({ title: '写周报', sessions: 1, estimate: 4 });
  });

  it('没有关联任务的记录不计入', () => {
    const { byTask } = computeStatistics([session('2026-12-08', 900)], [], today);

    expect(byTask).toEqual([]);
  });
});

describe('任务占比周期', () => {
  it('按日/周/月/年分别聚合', () => {
    const sessions: FocusSession[] = [
      { ...session('2026-12-08', 600), task: '今天', taskId: 't1' },
      { ...session('2026-12-07', 900), task: '本周', taskId: 't2' },
      { ...session('2026-12-01', 1200), task: '本月', taskId: 't3' },
      { ...session('2026-11-30', 1800), task: '本年', taskId: 't4' },
      { ...session('2025-12-31', 2400), task: '去年', taskId: 't5' },
    ];

    const { taskShare } = computeStatistics(sessions, [], today);

    expect(taskShare.day.map((item) => item.title)).toEqual(['今天']);
    expect(taskShare.week.map((item) => item.title)).toEqual(['本周', '今天']);
    expect(taskShare.month.map((item) => item.title)).toEqual(['本月', '本周', '今天']);
    expect(taskShare.year.map((item) => item.title)).toEqual(['本年', '本月', '本周', '今天']);
  });

  it('周期内没有关联任务的记录时为空', () => {
    const sessions: FocusSession[] = [
      { ...session('2026-11-30', 1800), task: '上月', taskId: 't1' },
    ];

    const { taskShare } = computeStatistics(sessions, [], today);

    expect(taskShare.day).toEqual([]);
    expect(taskShare.month).toEqual([]);
    expect(taskShare.year.map((item) => item.title)).toEqual(['上月']);
  });
});

describe('打断原因', () => {
  it('按原因统计次数并按次数排序', () => {
    const sessions: FocusSession[] = [
      {
        ...session('2026-12-08', 600),
        interruptions: [
          { at: 1, reason: 'phone' },
          { at: 2, reason: 'phone' },
          { at: 3, reason: 'thoughts' },
        ],
      },
      { ...session('2026-12-09', 600), interruptions: [{ at: 4, reason: 'people' }] },
    ];

    const { interruptions } = computeStatistics(sessions, [], today);

    expect(interruptions).toEqual([
      { reason: 'phone', label: '手机', count: 2 },
      { reason: 'thoughts', label: '思绪', count: 1 },
      { reason: 'people', label: '他人', count: 1 },
    ]);
  });

  it('没有中断记录时为空', () => {
    expect(computeStatistics([session('2026-12-08', 600)], [], today).interruptions).toEqual([]);
  });
});
