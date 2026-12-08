import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addSession, clearSessions, getSessions } from './db';
import type { FocusSession } from './types';
import { useTimer, type TimerConfig } from './useTimer';

const ACTIVE_TIMER_KEY = 'focus_active_timer';
const start = new Date(2026, 11, 8, 10, 0, 0);

type CompleteResult = { records: FocusSession[]; totalSeconds: number } | null;

const baseConfig: TimerConfig = {
  mode: 'stopwatch',
  countdownMinutes: 1,
  focusMinutes: 1,
  shortBreakMinutes: 1,
  longBreakMinutes: 2,
  cyclesBeforeLongBreak: 2,
};

const advance = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

/** 阶段切换要写 IndexedDB，setInterval 被假掉后 waitFor 轮询不到，用真实的 setTimeout 冲刷 */
const flush = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
};

beforeEach(async () => {
  localStorage.clear();
  await clearSessions();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'performance'] });
  vi.setSystemTime(start);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('正计时', () => {
  it('开始后累计、暂停后停止、重置归零', () => {
    const { result } = renderHook(() => useTimer(baseConfig));

    act(() => result.current.start());
    advance(5000);
    expect(result.current.isRunning).toBe(true);
    expect(result.current.displaySeconds).toBe(5);
    expect(result.current.formattedTime).toBe('00:00:05');

    act(() => result.current.pause());
    advance(10_000);
    expect(result.current.isRunning).toBe(false);
    expect(result.current.displaySeconds).toBe(5);

    act(() => result.current.start());
    advance(65_000);
    expect(result.current.formattedTime).toBe('00:01:10');

    act(() => result.current.reset());
    expect(result.current.displaySeconds).toBe(0);
  });

  it('时长由时间戳差值算出，定时器被节流也不会少算', () => {
    const { result } = renderHook(() => useTimer(baseConfig));

    act(() => result.current.start());

    // 后台标签页：页面不可见，时间过去了 10 秒，但定时器一次都没触发
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    vi.setSystemTime(new Date(start.getTime() + 10_000));
    advance(200);

    expect(result.current.displaySeconds).toBe(10);

    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });

  it('完成时写入 IndexedDB 并累加今日时长', async () => {
    const { result } = renderHook(() => useTimer(baseConfig));

    act(() => result.current.start());
    advance(3000);

    let outcome: CompleteResult = null;
    await act(async () => {
      outcome = await result.current.complete();
    });

    const [session] = await getSessions();
    expect(session).toMatchObject({ date: '2026-12-08', duration: 3, startedAt: start.getTime() });
    expect(outcome).not.toBeNull();
    expect(await getSessions()).toHaveLength(1);
    expect(result.current.displaySeconds).toBe(0);
    await flush();
    expect(result.current.todayTotalSeconds).toBe(3);
  });

  it('不足 1 秒时不保存', async () => {
    const { result } = renderHook(() => useTimer(baseConfig));

    act(() => result.current.start());
    advance(500);

    let outcome: CompleteResult = null;
    await act(async () => {
      outcome = await result.current.complete();
    });

    expect(outcome).toBeNull();
    expect(await getSessions()).toEqual([]);
  });

  it('暂停后继续不会覆盖本次专注的开始时间', async () => {
    const { result } = renderHook(() => useTimer(baseConfig));

    act(() => result.current.start());
    advance(2000);
    act(() => result.current.pause());
    advance(5000);
    act(() => result.current.start());
    advance(2000);

    let outcome: CompleteResult = null;
    await act(async () => {
      outcome = await result.current.complete();
    });

    const [session] = await getSessions();
    expect(session).toMatchObject({ duration: 4, startedAt: start.getTime() });
    expect(outcome).not.toBeNull();
  });

  it('保存时记录关联的任务名', async () => {
    const { result } = renderHook(() => useTimer(baseConfig));

    act(() => result.current.setTask({ id: 't1', title: '写周报' }));
    act(() => result.current.start());
    advance(2000);

    let outcome: CompleteResult = null;
    await act(async () => {
      outcome = await result.current.complete();
    });

    const [session] = await getSessions();
    expect(session).toMatchObject({ duration: 2, task: '写周报', taskId: 't1' });
    expect(outcome).not.toBeNull();
  });

  it('跨零点的专注按天拆成两条记录', async () => {
    vi.setSystemTime(new Date(2026, 11, 8, 23, 59, 30));
    const { result } = renderHook(() => useTimer(baseConfig));

    act(() => result.current.start());
    advance(60_000);

    let outcome: CompleteResult = null;
    await act(async () => {
      outcome = await result.current.complete();
    });

    const sessions = await getSessions();
    expect(outcome).not.toBeNull();
    expect(sessions).toHaveLength(2);
    expect(sessions.find((item) => item.date === '2026-12-08')?.duration).toBe(30);
    expect(sessions.find((item) => item.date === '2026-12-09')?.duration).toBe(30);
  });

  it('保存时带上中断原因', async () => {
    const { result } = renderHook(() => useTimer(baseConfig));

    act(() => result.current.start());
    advance(2000);
    act(() => result.current.pause());
    act(() => result.current.recordInterruption('phone'));
    act(() => result.current.start());
    advance(1000);

    await act(async () => {
      await result.current.complete();
    });

    const [session] = await getSessions();
    expect(session.interruptions).toHaveLength(1);
    expect(session.interruptions?.[0].reason).toBe('phone');
  });

  it('系统时间被往后拨时已计时长保持连续', () => {
    const { result } = renderHook(() => useTimer(baseConfig));

    act(() => result.current.start());
    advance(5000);
    expect(result.current.displaySeconds).toBe(5);

    vi.setSystemTime(new Date(start.getTime() + 5000 + 3_600_000));
    advance(200);

    expect(result.current.displaySeconds).toBe(5);
  });

  it('系统时间被往前拨时已计时长保持连续', () => {
    const { result } = renderHook(() => useTimer(baseConfig));

    act(() => result.current.start());
    advance(5000);

    vi.setSystemTime(new Date(start.getTime() + 5000 - 3_600_000));
    advance(200);

    expect(result.current.displaySeconds).toBe(5);
  });

  it('写入新记录后同步今日累计', async () => {
    const { result } = renderHook(() => useTimer(baseConfig));
    expect(result.current.todayTotalSeconds).toBe(0);

    await act(async () => {
      await addSession({ date: '2026-12-08', duration: 120 });
    });

    await flush();
    expect(result.current.todayTotalSeconds).toBe(120);
  });
});

describe('倒计时', () => {
  it('显示剩余时间，走完自动记录并停止', async () => {
    const { result } = renderHook(() => useTimer({ ...baseConfig, mode: 'countdown' }));

    act(() => result.current.start());
    advance(1000);
    expect(result.current.displaySeconds).toBe(59);

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });

    await flush();

    const sessions = await getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].duration).toBe(60);
    expect(result.current.isRunning).toBe(false);
  });
});

describe('番茄钟', () => {
  it('专注段结束后自动记录并进入休息，循环到长休息', async () => {
    const { result } = renderHook(() => useTimer({ ...baseConfig, mode: 'pomodoro' }));

    act(() => result.current.start());
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });

    await flush();
    expect(result.current.phase).toBe('shortBreak');
    expect(result.current.completedCycles).toBe(1);
    expect(result.current.isRunning).toBe(true);
    expect(await getSessions()).toHaveLength(1);

    // 短休息结束回到专注
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await flush();
    expect(result.current.phase).toBe('focus');

    // 第二个专注段结束后进入长休息
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await flush();
    expect(result.current.phase).toBe('longBreak');
    expect(result.current.completedCycles).toBe(2);
    expect(await getSessions()).toHaveLength(2);
  });

  it('跳过当前阶段会记录专注段并进入下一段', async () => {
    const { result } = renderHook(() => useTimer({ ...baseConfig, mode: 'pomodoro' }));

    act(() => result.current.start());
    advance(30_000);

    await act(async () => {
      await result.current.skipPhase();
    });
    await flush();

    expect(result.current.phase).toBe('shortBreak');
    expect(result.current.completedCycles).toBe(1);
    expect(await getSessions()).toHaveLength(1);
  });

  it('休息段不能手动记录', async () => {
    const { result } = renderHook(() => useTimer({ ...baseConfig, mode: 'pomodoro' }));

    act(() => result.current.start());
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await flush();
    expect(result.current.phase).toBe('shortBreak');

    let outcome: CompleteResult = null;
    await act(async () => {
      outcome = await result.current.complete();
    });

    expect(outcome).toBeNull();
    expect(await getSessions()).toHaveLength(1);
  });
});

describe('持久化与恢复', () => {
  it('刷新页面后恢复进行中的计时', () => {
    localStorage.setItem(
      ACTIVE_TIMER_KEY,
      JSON.stringify({
        mode: 'stopwatch',
        phase: 'focus',
        startedAt: start.getTime() - 5000,
        accumulatedMs: 0,
        phaseStartedAt: start.getTime() - 5000,
        task: '',
        completedCycles: 0,
      })
    );

    const { result } = renderHook(() => useTimer(baseConfig));

    expect(result.current.isRunning).toBe(true);
    expect(result.current.displaySeconds).toBe(5);

    advance(1000);
    expect(result.current.displaySeconds).toBe(6);
  });

  it('进程被杀后恢复任务标签和开始时间', async () => {
    localStorage.setItem(
      ACTIVE_TIMER_KEY,
      JSON.stringify({
        mode: 'stopwatch',
        phase: 'focus',
        startedAt: start.getTime() - 5000,
        accumulatedMs: 0,
        phaseStartedAt: start.getTime() - 5000,
        task: '写周报',
        taskId: 't1',
        completedCycles: 0,
      })
    );

    const { result } = renderHook(() => useTimer(baseConfig));

    expect(result.current.task).toBe('写周报');
    expect(result.current.isRunning).toBe(true);

    await act(async () => {
      await result.current.complete();
    });

    const [session] = await getSessions();
    expect(session).toMatchObject({ task: '写周报', startedAt: start.getTime() - 5000 });
  });

  it('切换模式会重置当前计时', () => {
    const { result, rerender } = renderHook((config: TimerConfig) => useTimer(config), {
      initialProps: baseConfig,
    });

    act(() => result.current.start());
    advance(5000);
    expect(result.current.displaySeconds).toBe(5);

    rerender({ ...baseConfig, mode: 'countdown' });

    expect(result.current.isRunning).toBe(false);
    expect(result.current.elapsedSeconds).toBe(0);
  });

  it('重置后清除进行中的计时状态', () => {
    const { result } = renderHook(() => useTimer(baseConfig));

    act(() => result.current.start());
    expect(localStorage.getItem(ACTIVE_TIMER_KEY)).not.toBeNull();

    act(() => result.current.reset());
    expect(localStorage.getItem(ACTIVE_TIMER_KEY)).toBeNull();
  });
});
