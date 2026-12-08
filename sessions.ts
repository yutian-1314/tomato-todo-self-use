import { getTodayDateString } from './time';
import type { FocusSession, Interruption } from './types';

export interface TimeSegment {
  start: number;
  end: number;
}

export interface DayPiece {
  date: string;
  /** 落在这一天的秒数 */
  duration: number;
  /** 这一段开始的时间戳 */
  startedAt: number;
}

/** 把一段时间按自然日切开，跨零点时各自归属当天；各段之和等于实际经过的整秒数 */
export function splitSegmentByDay(segment: TimeSegment): DayPiece[] {
  let remaining = Math.floor((segment.end - segment.start) / 1000);
  const pieces: DayPiece[] = [];
  let cursor = segment.start;

  while (remaining > 0) {
    const nextMidnight = new Date(cursor);
    nextMidnight.setHours(24, 0, 0, 0);
    const untilMidnight = Math.ceil((nextMidnight.getTime() - cursor) / 1000);
    const take = Math.min(Math.max(untilMidnight, 1), remaining);

    pieces.push({ date: getTodayDateString(new Date(cursor)), duration: take, startedAt: cursor });
    cursor += take * 1000;
    remaining -= take;
  }

  return pieces;
}

/**
 * 把一次专注的若干时间段合并成按天归属的记录：
 * 同一天的多段（暂停后继续）合并成一条，跨零点则拆成多条。
 */
export function buildSessionRecords(
  segments: TimeSegment[],
  task?: { id: string; title: string },
  interruptions?: Interruption[]
): Omit<FocusSession, 'id'>[] {
  const byDate = new Map<string, DayPiece>();

  for (const segment of segments) {
    for (const piece of splitSegmentByDay(segment)) {
      const existing = byDate.get(piece.date);
      if (existing) {
        existing.duration += piece.duration;
        existing.startedAt = Math.min(existing.startedAt, piece.startedAt);
      } else {
        byDate.set(piece.date, { ...piece });
      }
    }
  }

  const records: Omit<FocusSession, 'id'>[] = [...byDate.entries()]
    .sort(([, a], [, b]) => a.startedAt - b.startedAt)
    .map(([date, piece]) => ({
      date,
      duration: piece.duration,
      startedAt: piece.startedAt,
      ...(task ? { task: task.title, taskId: task.id } : {}),
    }));

  // 中断只挂在最早那条上，跨零点拆分时不会重复计数
  if (records.length > 0 && interruptions && interruptions.length > 0) {
    records[0] = { ...records[0], interruptions };
  }

  return records;
}
