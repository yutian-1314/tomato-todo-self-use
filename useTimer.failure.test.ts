import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTimer, type TimerConfig } from './useTimer';

vi.mock('./db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./db')>();
  return {
    ...actual,
    addSessions: vi.fn(async () => {
      throw new Error('QuotaExceededError');
    }),
  };
});

const config: TimerConfig = {
  mode: 'stopwatch',
  countdownMinutes: 1,
  focusMinutes: 1,
  shortBreakMinutes: 1,
  longBreakMinutes: 2,
  cyclesBeforeLongBreak: 2,
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'performance'] });
  vi.setSystemTime(new Date(2026, 11, 8, 10, 0, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('写入失败', () => {
  it('保留本次计时并给出提示', async () => {
    const { result } = renderHook(() => useTimer(config));

    act(() => result.current.start());
    act(() => {
      vi.advanceTimersByTime(3000);
    });

    let session = null;
    await act(async () => {
      session = await result.current.complete();
    });

    expect(session).toBeNull();
    expect(result.current.error).toBeTruthy();
    expect(result.current.isRunning).toBe(true);
    expect(result.current.displaySeconds).toBe(3);
  });
});
