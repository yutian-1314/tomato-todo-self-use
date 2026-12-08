import { describe, expect, it } from 'vitest';
import { buildSessionRecords, splitSegmentByDay } from './sessions';

const at = (year: number, month: number, day: number, hour: number, minute: number): number =>
  new Date(year, month - 1, day, hour, minute, 0, 0).getTime();

describe('splitSegmentByDay', () => {
  it('不跨零点时只有一段', () => {
    const pieces = splitSegmentByDay({
      start: at(2026, 12, 8, 10, 0),
      end: at(2026, 12, 8, 10, 30),
    });

    expect(pieces).toEqual([
      { date: '2026-12-08', duration: 1800, startedAt: at(2026, 12, 8, 10, 0) },
    ]);
  });

  it('跨零点时按天切开', () => {
    const pieces = splitSegmentByDay({
      start: at(2026, 12, 8, 23, 50),
      end: at(2026, 12, 9, 0, 20),
    });

    expect(pieces).toEqual([
      { date: '2026-12-08', duration: 600, startedAt: at(2026, 12, 8, 23, 50) },
      { date: '2026-12-09', duration: 1200, startedAt: at(2026, 12, 9, 0, 0) },
    ]);
  });

  it('不足 1 秒时没有记录', () => {
    const pieces = splitSegmentByDay({
      start: at(2026, 12, 8, 10, 0),
      end: at(2026, 12, 8, 10, 0) + 500,
    });

    expect(pieces).toEqual([]);
  });

  it('跨多天时每天一条', () => {
    const pieces = splitSegmentByDay({
      start: at(2026, 12, 8, 23, 0),
      end: at(2026, 12, 10, 1, 0),
    });

    expect(pieces.map((piece) => piece.date)).toEqual(['2026-12-08', '2026-12-09', '2026-12-10']);
    expect(pieces.map((piece) => piece.duration)).toEqual([3600, 86400, 3600]);
  });

  it('各段之和等于实际经过的整秒数', () => {
    const start = at(2026, 12, 8, 23, 59) + 500;
    const end = at(2026, 12, 9, 0, 1) + 200;

    const pieces = splitSegmentByDay({ start, end });

    expect(pieces.reduce((sum, piece) => sum + piece.duration, 0)).toBe(
      Math.floor((end - start) / 1000)
    );
  });
});

describe('buildSessionRecords', () => {
  it('同一天的多段合并成一条', () => {
    const records = buildSessionRecords([
      { start: at(2026, 12, 8, 10, 0), end: at(2026, 12, 8, 10, 10) },
      { start: at(2026, 12, 8, 11, 0), end: at(2026, 12, 8, 11, 5) },
    ]);

    expect(records).toEqual([
      { date: '2026-12-08', duration: 900, startedAt: at(2026, 12, 8, 10, 0) },
    ]);
  });

  it('跨零点拆成多条并带上任务', () => {
    const records = buildSessionRecords(
      [{ start: at(2026, 12, 8, 23, 50), end: at(2026, 12, 9, 0, 20) }],
      { id: 't1', title: '写周报' }
    );

    expect(records).toEqual([
      {
        date: '2026-12-08',
        duration: 600,
        startedAt: at(2026, 12, 8, 23, 50),
        task: '写周报',
        taskId: 't1',
      },
      {
        date: '2026-12-09',
        duration: 1200,
        startedAt: at(2026, 12, 9, 0, 0),
        task: '写周报',
        taskId: 't1',
      },
    ]);
  });

  it('没有时间段时返回空', () => {
    expect(buildSessionRecords([])).toEqual([]);
  });

  it('中断只挂在最早那条记录上', () => {
    const records = buildSessionRecords(
      [{ start: at(2026, 12, 8, 23, 50), end: at(2026, 12, 9, 0, 20) }],
      undefined,
      [{ at: at(2026, 12, 8, 23, 55), reason: 'phone' }]
    );

    expect(records[0].interruptions).toEqual([{ at: at(2026, 12, 8, 23, 55), reason: 'phone' }]);
    expect(records[1].interruptions).toBeUndefined();
  });
});
