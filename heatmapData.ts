import type { FocusSession } from './types';
import { getTodayDateString } from './time';

export interface HeatmapDay {
  /** 'YYYY-MM-DD' */
  date: string;
  /** 当天累计专注分钟数 */
  minutes: number;
}

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4;

export interface MonthLabel {
  /** 所在的周列下标 */
  index: number;
  label: string;
}

/** 一个月标签至少间隔的列数，避免相邻标签重叠 */
const MIN_LABEL_GAP = 3;

export const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export function parseLocalDate(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** 'YYYY-MM-DD' → '12月8日 周二' */
export function formatDayLabel(date: string): string {
  const parsed = parseLocalDate(date);
  return `${parsed.getMonth() + 1}月${parsed.getDate()}日 ${WEEKDAY_LABELS[(parsed.getDay() + 6) % 7]}`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function getMonday(date: Date): Date {
  const monday = startOfDay(date);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

/** 按日期聚合总专注时长（分钟），key 为 'YYYY-MM-DD' */
export function aggregateDailyMinutes(sessions: FocusSession[]): Record<string, number> {
  const secondsByDate: Record<string, number> = {};
  for (const session of sessions) {
    secondsByDate[session.date] = (secondsByDate[session.date] ?? 0) + session.duration;
  }

  const minutesByDate: Record<string, number> = {};
  for (const [date, seconds] of Object.entries(secondsByDate)) {
    // 向上取整：有记录的一天至少显示 1 分钟，不会被四舍五入成"0 分钟"
    minutesByDate[date] = Math.ceil(seconds / 60);
  }
  return minutesByDate;
}

function buildRangeData(sessions: FocusSession[], start: Date, end: Date): HeatmapDay[] {
  const minutesByDate = aggregateDailyMinutes(sessions);
  const cursor = startOfDay(start);
  const last = startOfDay(end);

  const result: HeatmapDay[] = [];
  while (cursor <= last) {
    const key = getTodayDateString(cursor);
    result.push({ date: key, minutes: minutesByDate[key] ?? 0 });
    cursor.setDate(cursor.getDate() + 1);
  }
  return result;
}

/** 最近 days 天（含今天）的数据，缺失日期补 0 */
export function buildHeatmapData(
  sessions: FocusSession[],
  days = 365,
  endDate: Date = new Date()
): HeatmapDay[] {
  const end = startOfDay(endDate);
  const start = new Date(end);
  start.setDate(end.getDate() - (days - 1));
  return buildRangeData(sessions, start, end);
}

/** 本周一至周日，未来日期不返回 */
export function buildWeekData(sessions: FocusSession[], date: Date = new Date()): HeatmapDay[] {
  const today = startOfDay(date);
  const monday = getMonday(today);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return buildRangeData(sessions, monday, sunday < today ? sunday : today);
}

/** 当月 1 日至月底，未来日期不返回 */
export function buildMonthData(sessions: FocusSession[], date: Date = new Date()): HeatmapDay[] {
  const today = startOfDay(date);
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  const last = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  return buildRangeData(sessions, first, last < today ? last : today);
}

/** 0 分钟为 0 级，1-30 为 1 级，31-60 为 2 级，61-120 为 3 级，>120 为 4 级 */
export function getHeatmapLevel(minutes: number): HeatmapLevel {
  if (minutes <= 0) return 0;
  if (minutes <= 30) return 1;
  if (minutes <= 60) return 2;
  if (minutes <= 120) return 3;
  return 4;
}

/** 以周一为一周起点切分，首尾不足一周的格子用 null 占位 */
export function groupIntoWeeks(days: HeatmapDay[]): (HeatmapDay | null)[][] {
  if (days.length === 0) return [];

  const weeks: (HeatmapDay | null)[][] = [];
  let week: (HeatmapDay | null)[] = new Array(7).fill(null);

  for (const day of days) {
    const weekday = (parseLocalDate(day.date).getDay() + 6) % 7;
    if (weekday === 0 && week.some((cell) => cell !== null)) {
      weeks.push(week);
      week = new Array(7).fill(null);
    }
    week[weekday] = day;
  }
  weeks.push(week);
  return weeks;
}

/** 找出每个月份起始所在的周列，用于年视图顶部的月份标签 */
export function getMonthLabels(weeks: (HeatmapDay | null)[][]): MonthLabel[] {
  const labels: MonthLabel[] = [];
  let lastIndex = -MIN_LABEL_GAP;
  let lastMonth = -1;

  weeks.forEach((week, index) => {
    const days = week.filter((cell): cell is HeatmapDay => cell !== null);
    if (days.length === 0) return;

    const boundary =
      days.find((day) => parseLocalDate(day.date).getDate() === 1) ??
      (index === 0 ? days[0] : undefined);
    if (!boundary) return;

    const month = parseLocalDate(boundary.date).getMonth();
    if (month === lastMonth || index - lastIndex < MIN_LABEL_GAP) return;

    labels.push({ index, label: `${month + 1}月` });
    lastIndex = index;
    lastMonth = month;
  });

  return labels;
}

export function formatHeatmapTooltip(day: HeatmapDay): string {
  const date = parseLocalDate(day.date);
  return `日期：${date.getMonth() + 1}月${date.getDate()}日，专注：${day.minutes}分钟`;
}

export function formatMonthTitle(date: string): string {
  const parsed = parseLocalDate(date);
  return `${parsed.getFullYear()}年${parsed.getMonth() + 1}月`;
}

export function formatWeekRange(date: string): string {
  const monday = getMonday(parseLocalDate(date));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return `${monday.getMonth() + 1}月${monday.getDate()}日 – ${sunday.getMonth() + 1}月${sunday.getDate()}日`;
}
