import { describe, expect, it } from 'vitest';
import {
  aggregateDailyMinutes,
  buildHeatmapData,
  buildMonthData,
  buildWeekData,
  formatDayLabel,
  formatHeatmapTooltip,
  formatMonthTitle,
  formatWeekRange,
  getHeatmapLevel,
  getMonthLabels,
  groupIntoWeeks,
  parseLocalDate,
  type HeatmapDay,
} from './heatmapData';
import type { FocusSession } from './types';
import { getTodayDateString } from './time';

const session = (date: string, duration: number): FocusSession => ({
  id: `${date}-${duration}`,
  date,
  duration,
});

const range = (start: Date, count: number): HeatmapDay[] =>
  Array.from({ length: count }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    return { date: getTodayDateString(date), minutes: 0 };
  });

describe('aggregateDailyMinutes', () => {
  it('合并同一天的记录，秒转分钟向上取整', () => {
    const sessions = [
      session('2026-12-01', 600),
      session('2026-12-01', 300),
      session('2026-12-02', 29),
    ];

    expect(aggregateDailyMinutes(sessions)).toEqual({ '2026-12-01': 15, '2026-12-02': 1 });
  });

  it('没有记录时返回空对象', () => {
    expect(aggregateDailyMinutes([])).toEqual({});
  });
});

describe('buildHeatmapData', () => {
  const end = new Date(2026, 11, 8);

  it('生成 365 天、缺失日期补 0、最后一天是结束日期', () => {
    const data = buildHeatmapData([session('2026-12-08', 3600)], 365, end);

    expect(data).toHaveLength(365);
    expect(data[0].date).toBe(getTodayDateString(new Date(2026, 11, 8 - 364)));
    expect(data[364]).toEqual({ date: '2026-12-08', minutes: 60 });
    expect(data.slice(0, 364).every((day) => day.minutes === 0)).toBe(true);
  });

  it('days=30 只取最近 30 天', () => {
    const data = buildHeatmapData([], 30, end);

    expect(data).toHaveLength(30);
    expect(data[29].date).toBe('2026-12-08');
  });
});

describe('getHeatmapLevel', () => {
  it.each([
    [0, 0],
    [1, 1],
    [30, 1],
    [31, 2],
    [60, 2],
    [61, 3],
    [120, 3],
    [121, 4],
  ])('%i 分钟属于 %i 级', (minutes, level) => {
    expect(getHeatmapLevel(minutes)).toBe(level);
  });
});

describe('groupIntoWeeks', () => {
  it('周一起始时首列填满，末列不足的格子补 null', () => {
    const days = range(new Date(2026, 11, 7), 10);
    expect(parseLocalDate(days[0].date).getDay()).toBe(1);

    const weeks = groupIntoWeeks(days);

    expect(weeks).toHaveLength(2);
    expect(weeks[0].every((cell) => cell !== null)).toBe(true);
    expect(weeks[1][0]?.date).toBe('2026-12-14');
    expect(weeks[1].slice(3)).toEqual([null, null, null, null]);
  });

  it('从周三开始时首列前面补 null', () => {
    const weeks = groupIntoWeeks(range(new Date(2026, 11, 9), 5));

    expect(weeks).toHaveLength(1);
    expect(weeks[0].slice(0, 2)).toEqual([null, null]);
    expect(weeks[0][2]?.date).toBe('2026-12-09');
    expect(weeks[0][6]?.date).toBe('2026-12-13');
  });

  it('空数组返回空', () => {
    expect(groupIntoWeeks([])).toEqual([]);
  });
});

describe('getMonthLabels', () => {
  it('在包含 1 号的那一列标月份', () => {
    const days = range(new Date(2026, 10, 30), 42);

    expect(getMonthLabels(groupIntoWeeks(days))).toEqual([
      { index: 0, label: '12月' },
      { index: 4, label: '1月' },
    ]);
  });
});

describe('文案', () => {
  it('formatHeatmapTooltip 按「日期：X月X日，专注：XX分钟」输出', () => {
    expect(formatHeatmapTooltip({ date: '2026-12-08', minutes: 45 })).toBe(
      '日期：12月8日，专注：45分钟'
    );
  });

  it('formatMonthTitle 输出年月', () => {
    expect(formatMonthTitle('2026-12-08')).toBe('2026年12月');
  });

  it('formatWeekRange 输出本周一到周日', () => {
    expect(formatWeekRange('2026-12-08')).toBe('12月7日 – 12月13日');
  });

  it('formatDayLabel 输出日期和星期', () => {
    expect(formatDayLabel('2026-12-08')).toBe('12月8日 周二');
  });
});

describe('buildWeekData / buildMonthData', () => {
  it('返回本周一至今天', () => {
    const data = buildWeekData([session('2026-12-08', 600)], new Date(2026, 11, 8));

    expect(data.map((day) => day.date)).toEqual(['2026-12-07', '2026-12-08']);
    expect(data[1].minutes).toBe(10);
  });

  it('今天是周日时返回整周 7 天', () => {
    const data = buildWeekData([], new Date(2026, 11, 13));

    expect(data).toHaveLength(7);
    expect(data[0].date).toBe('2026-12-07');
    expect(data[6].date).toBe('2026-12-13');
  });

  it('返回当月 1 日至今天', () => {
    const data = buildMonthData([], new Date(2026, 11, 8));

    expect(data).toHaveLength(8);
    expect(data[0].date).toBe('2026-12-01');
    expect(data[7].date).toBe('2026-12-08');
  });

  it('今天是月末时返回整月', () => {
    const data = buildMonthData([], new Date(2026, 11, 31));

    expect(data).toHaveLength(31);
    expect(data[30].date).toBe('2026-12-31');
  });
});
