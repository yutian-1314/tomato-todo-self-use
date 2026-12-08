import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addSessions, getSessions, putSessions } from './db';
import { reportError } from './errors';
import { buildSessionRecords, type TimeSegment } from './sessions';
import { formatHMS, useTodayString } from './time';
import type { FocusSession, Interruption, InterruptionReason } from './types';
import { useStoredData, WATCH_SESSIONS } from './useStoredData';

export type TimerMode = 'stopwatch' | 'countdown' | 'pomodoro';
export type TimerPhase = 'focus' | 'shortBreak' | 'longBreak';

export interface TimerConfig {
  mode: TimerMode;
  /** 倒计时时长（分钟） */
  countdownMinutes: number;
  /** 番茄钟专注时长（分钟） */
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  /** 做完几个专注段进入长休息 */
  cyclesBeforeLongBreak: number;
}

/**
 * 进行中的计时状态放在 localStorage：每次操作都要同步写入，
 * 而 IndexedDB 只能异步写，进程被杀时可能来不及落盘。
 */
const ACTIVE_TIMER_KEY = 'focus_active_timer';

interface ActiveTimer {
  mode: TimerMode;
  phase: TimerPhase;
  /** 计时中为当前这一段的开始时间戳，暂停时为 null */
  startedAt: number | null;
  accumulatedMs: number;
  /** 当前专注段开始的时间戳，保存时写进记录的 startedAt */
  phaseStartedAt: number | null;
  /** 已经结束的时间段，用来在跨零点时按天拆分 */
  segments: TimeSegment[];
  /** 当前专注段里的中断记录 */
  interruptions: Interruption[];
  task: string;
  taskId: string;
  completedCycles: number;
}

const TICK_MS = 200;
const SAVE_ERROR = '保存失败：浏览器存储不可用或已满';
/** 墙钟和单调时钟的差值超过这个数，就认为系统时间被改过 */
const CLOCK_JUMP_MS = 2000;

export function getTargetMs(config: TimerConfig, phase: TimerPhase): number | null {
  if (config.mode === 'stopwatch') return null;
  if (config.mode === 'countdown') return Math.max(config.countdownMinutes, 1) * 60_000;
  const minutes =
    phase === 'focus'
      ? config.focusMinutes
      : phase === 'shortBreak'
        ? config.shortBreakMinutes
        : config.longBreakMinutes;
  return Math.max(minutes, 1) * 60_000;
}

function parseSegments(value: unknown): TimeSegment[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item): item is TimeSegment =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as TimeSegment).start === 'number' &&
        typeof (item as TimeSegment).end === 'number'
    )
    .map((item) => ({ start: item.start, end: item.end }));
}

function parseInterruptions(value: unknown): Interruption[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item): item is Interruption =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as Interruption).at === 'number' &&
        typeof (item as Interruption).reason === 'string'
    )
    .map((item) => ({ at: item.at, reason: item.reason }));
}

function readActiveTimer(): ActiveTimer {
  const empty: ActiveTimer = {
    mode: 'stopwatch',
    phase: 'focus',
    startedAt: null,
    accumulatedMs: 0,
    phaseStartedAt: null,
    segments: [],
    interruptions: [],
    task: '',
    taskId: '',
    completedCycles: 0,
  };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = localStorage.getItem(ACTIVE_TIMER_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<ActiveTimer>;
    return {
      mode: parsed.mode === 'countdown' || parsed.mode === 'pomodoro' ? parsed.mode : 'stopwatch',
      phase: parsed.phase === 'shortBreak' || parsed.phase === 'longBreak' ? parsed.phase : 'focus',
      startedAt: typeof parsed.startedAt === 'number' ? parsed.startedAt : null,
      accumulatedMs: typeof parsed.accumulatedMs === 'number' ? parsed.accumulatedMs : 0,
      phaseStartedAt: typeof parsed.phaseStartedAt === 'number' ? parsed.phaseStartedAt : null,
      segments: parseSegments(parsed.segments),
      interruptions: parseInterruptions(parsed.interruptions),
      task: typeof parsed.task === 'string' ? parsed.task : '',
      taskId: typeof parsed.taskId === 'string' ? parsed.taskId : '',
      completedCycles: typeof parsed.completedCycles === 'number' ? parsed.completedCycles : 0,
    };
  } catch {
    return empty;
  }
}

function writeActiveTimer(timer: ActiveTimer): void {
  try {
    const idle =
      timer.startedAt === null &&
      timer.accumulatedMs === 0 &&
      timer.task === '' &&
      timer.phase === 'focus' &&
      timer.completedCycles === 0;
    if (idle) localStorage.removeItem(ACTIVE_TIMER_KEY);
    else localStorage.setItem(ACTIVE_TIMER_KEY, JSON.stringify(timer));
  } catch {
    reportError('计时状态保存失败：进程被杀后可能无法恢复');
  }
}

export function clearActiveTimer(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(ACTIVE_TIMER_KEY);
  } catch {
    // 存储不可用时没有数据需要清
  }
}

export interface UseTimerResult {
  mode: TimerMode;
  phase: TimerPhase;
  isRunning: boolean;
  /** 当前段已经过的秒数 */
  elapsedSeconds: number;
  /** 正计时为已累计秒数，倒计时和番茄钟为剩余秒数 */
  displaySeconds: number;
  /** HH:MM:SS */
  formattedTime: string;
  /** 当天已保存的所有会话时长之和（秒） */
  todayTotalSeconds: number;
  /** 本轮已完成的专注段数 */
  completedCycles: number;
  /** 保存失败时的提示 */
  error: string | null;
  /** 当前关联的任务名 */
  task: string;
  /** 当前关联任务的 id */
  taskId: string;
  /** 关联任务，立即写入存储，进程被杀后也能恢复 */
  setTask: (task: { id: string; title: string } | null) => void;
  start: () => void;
  pause: () => void;
  reset: () => void;
  /** 记一条中断原因，随本次专注一起保存 */
  recordInterruption: (reason: InterruptionReason) => void;
  /** 记录当前专注段后直接进入下一段（番茄钟跳过休息、倒计时提前结束） */
  skipPhase: () => Promise<void>;
  /** 保存当前专注段并归零；休息段或时长为 0 时返回 null */
  complete: () => Promise<{ records: FocusSession[]; totalSeconds: number } | null>;
}

export function useTimer(
  config: TimerConfig,
  onPhaseEnd?: (ended: TimerPhase, next: TimerPhase | null) => void
): UseTimerResult {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [phase, setPhase] = useState<TimerPhase>('focus');
  const [completedCycles, setCompletedCycles] = useState(0);
  const [task, setTaskState] = useState('');
  const [error, setError] = useState<string | null>(null);
  const sessions = useStoredData(getSessions, [], WATCH_SESSIONS);
  const today = useTodayString();

  // 真实计时状态放在 ref 里，避免 interval 和事件回调读到过期的闭包值
  const startedAtRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef(0);
  const phaseStartedAtRef = useRef<number | null>(null);
  const segmentsRef = useRef<TimeSegment[]>([]);
  const interruptionsRef = useRef<Interruption[]>([]);
  const lastRecordsRef = useRef<FocusSession[] | null>(null);
  const taskRef = useRef('');
  const taskIdRef = useRef('');
  const phaseRef = useRef<TimerPhase>('focus');
  const cyclesRef = useRef(0);
  const advancingRef = useRef(false);
  const lastWallRef = useRef(Date.now());
  const lastMonoRef = useRef(performance.now());
  const isHiddenRef = useRef(
    typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );
  const configRef = useRef(config);
  configRef.current = config;
  const onPhaseEndRef = useRef(onPhaseEnd);
  onPhaseEndRef.current = onPhaseEnd;

  const getElapsedMs = useCallback((): number => {
    const startedAt = startedAtRef.current;
    return accumulatedMsRef.current + (startedAt === null ? 0 : Date.now() - startedAt);
  }, []);

  const persist = useCallback((): void => {
    writeActiveTimer({
      mode: configRef.current.mode,
      phase: phaseRef.current,
      startedAt: startedAtRef.current,
      accumulatedMs: accumulatedMsRef.current,
      phaseStartedAt: phaseStartedAtRef.current,
      segments: segmentsRef.current,
      interruptions: interruptionsRef.current,
      task: taskRef.current,
      taskId: taskIdRef.current,
      completedCycles: cyclesRef.current,
    });
  }, []);

  const stopSegment = useCallback((): void => {
    startedAtRef.current = null;
    accumulatedMsRef.current = 0;
    phaseStartedAtRef.current = null;
    segmentsRef.current = [];
    interruptionsRef.current = [];
    setElapsedMs(0);
    setIsRunning(false);
  }, []);

  const setTask = useCallback(
    (next: { id: string; title: string } | null): void => {
      taskRef.current = next?.title ?? '';
      taskIdRef.current = next?.id ?? '';
      setTaskState(taskRef.current);
      persist();
    },
    [persist]
  );

  const recordInterruption = useCallback(
    (reason: InterruptionReason): void => {
      const item = { at: Date.now(), reason };
      const inProgress = startedAtRef.current !== null || segmentsRef.current.length > 0;

      if (inProgress) {
        interruptionsRef.current = [...interruptionsRef.current, item];
        persist();
        return;
      }

      // 计时已经结束：把原因补到刚保存的那次专注上
      const last = lastRecordsRef.current;
      if (!last || last.length === 0) return;
      const [first, ...rest] = last;
      const updated: FocusSession = {
        ...first,
        interruptions: [...(first.interruptions ?? []), item],
      };
      lastRecordsRef.current = [updated, ...rest];
      void putSessions([updated]).catch(() => {
        reportError(SAVE_ERROR);
      });
    },
    [persist]
  );

  const start = useCallback((): void => {
    if (startedAtRef.current !== null) return;
    const now = Date.now();
    // 只有全新的一段才记开始时间，暂停后继续不覆盖
    if (accumulatedMsRef.current === 0) phaseStartedAtRef.current = now;
    startedAtRef.current = now;
    lastRecordsRef.current = null;
    lastWallRef.current = now;
    lastMonoRef.current = performance.now();
    setIsRunning(true);
    persist();
  }, [persist]);

  const pause = useCallback((): void => {
    if (startedAtRef.current === null) return;
    const now = Date.now();
    segmentsRef.current = [...segmentsRef.current, { start: startedAtRef.current, end: now }];
    accumulatedMsRef.current = getElapsedMs();
    startedAtRef.current = null;
    setElapsedMs(accumulatedMsRef.current);
    setIsRunning(false);
    persist();
  }, [getElapsedMs, persist]);

  const reset = useCallback((): void => {
    phaseRef.current = 'focus';
    cyclesRef.current = 0;
    setPhase('focus');
    setCompletedCycles(0);
    setError(null);
    stopSegment();
    persist();
  }, [persist, stopSegment]);

  /** 把当前专注段按天拆成记录写入存储，跨零点时各自归属当天 */
  const record = useCallback(async (): Promise<FocusSession[] | null> => {
    const segments = [...segmentsRef.current];
    if (startedAtRef.current !== null) {
      segments.push({ start: startedAtRef.current, end: Date.now() });
    }
    if (segments.length === 0) return null;

    const task = taskRef.current ? { id: taskIdRef.current, title: taskRef.current } : undefined;
    const records = buildSessionRecords(segments, task, interruptionsRef.current);
    if (records.length === 0) return null;

    try {
      const saved = await addSessions(records);
      lastRecordsRef.current = saved;
      setError(null);
      return saved;
    } catch {
      // 写入失败时不清零，用户可以重试，这次计时不会丢
      setError(SAVE_ERROR);
      return null;
    }
  }, []);

  const complete = useCallback(async (): Promise<{
    records: FocusSession[];
    totalSeconds: number;
  } | null> => {
    if (phaseRef.current !== 'focus') return null;
    const totalSeconds = Math.floor(getElapsedMs() / 1000);
    if (totalSeconds <= 0) return null;

    const records = await record();
    if (!records) return null;

    stopSegment();
    persist();
    return { records, totalSeconds };
  }, [getElapsedMs, persist, record, stopSegment]);

  /** 倒计时或番茄钟的当前段走完：记录专注段，然后进入下一段 */
  const advancePhase = useCallback(async (): Promise<void> => {
    const cfg = configRef.current;
    const currentPhase = phaseRef.current;

    if (currentPhase === 'focus') {
      await record();
    }

    if (cfg.mode === 'countdown') {
      stopSegment();
      persist();
      onPhaseEndRef.current?.(currentPhase, null);
      return;
    }

    let nextPhase: TimerPhase = 'focus';
    let cycles = cyclesRef.current;
    if (currentPhase === 'focus') {
      cycles += 1;
      nextPhase =
        cycles % Math.max(cfg.cyclesBeforeLongBreak, 1) === 0 ? 'longBreak' : 'shortBreak';
    }

    const now = Date.now();
    phaseRef.current = nextPhase;
    cyclesRef.current = cycles;
    accumulatedMsRef.current = 0;
    startedAtRef.current = now;
    phaseStartedAtRef.current = nextPhase === 'focus' ? now : null;
    segmentsRef.current = [];
    setPhase(nextPhase);
    setCompletedCycles(cycles);
    setElapsedMs(0);
    setIsRunning(true);
    persist();
    onPhaseEndRef.current?.(currentPhase, nextPhase);
  }, [persist, record, stopSegment]);

  const skipPhase = useCallback(async (): Promise<void> => {
    if (advancingRef.current) return;
    advancingRef.current = true;
    try {
      await advancePhase();
    } finally {
      advancingRef.current = false;
    }
  }, [advancePhase]);

  useEffect(() => {
    // 挂载后再读存储：初始化时直接读会让客户端水合结果与服务端 HTML 不一致
    const active = readActiveTimer();
    taskRef.current = active.task;
    taskIdRef.current = active.taskId;
    setTaskState(active.task);
    phaseRef.current = active.phase;
    cyclesRef.current = active.completedCycles;
    setPhase(active.phase);
    setCompletedCycles(active.completedCycles);
    lastWallRef.current = Date.now();
    lastMonoRef.current = performance.now();
    if (active.startedAt === null && active.accumulatedMs === 0) return;

    startedAtRef.current = active.startedAt;
    accumulatedMsRef.current = active.accumulatedMs;
    phaseStartedAtRef.current = active.phaseStartedAt;
    interruptionsRef.current = active.interruptions;
    // 旧版本没有时间段记录，按累计时长补一段，避免保存时丢时间
    segmentsRef.current =
      active.segments.length > 0
        ? active.segments
        : active.accumulatedMs > 0
          ? [
              {
                start: active.phaseStartedAt ?? Date.now() - active.accumulatedMs,
                end: Date.now(),
              },
            ]
          : [];
    setElapsedMs(
      active.accumulatedMs + (active.startedAt === null ? 0 : Date.now() - active.startedAt)
    );
    setIsRunning(active.startedAt !== null);
  }, []);

  const previousModeRef = useRef(config.mode);
  useEffect(() => {
    if (previousModeRef.current === config.mode) return;
    previousModeRef.current = config.mode;
    reset();
  }, [config.mode, reset]);

  useEffect(() => {
    // 页面在后台时墙钟和单调时钟的差值不可信（可能刚睡醒），回到前台后重新对齐
    const handleVisibility = (): void => {
      isHiddenRef.current = document.visibilityState === 'hidden';
      if (isHiddenRef.current) return;
      lastWallRef.current = Date.now();
      lastMonoRef.current = performance.now();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    if (!isRunning) return;
    // 定时器只负责刷新界面，时长始终由时间戳差值算出，后台标签页节流也不会漂移
    const id = window.setInterval(() => {
      const wallNow = Date.now();
      const monoNow = performance.now();
      const drift = wallNow - lastWallRef.current - (monoNow - lastMonoRef.current);
      lastWallRef.current = wallNow;
      lastMonoRef.current = monoNow;

      // 页面一直可见时墙钟和单调时钟应该同步，差太多说明系统时间被改过
      if (
        !isHiddenRef.current &&
        Math.abs(drift) > CLOCK_JUMP_MS &&
        startedAtRef.current !== null
      ) {
        startedAtRef.current += drift;
        if (phaseStartedAtRef.current !== null) phaseStartedAtRef.current += drift;
      }

      const elapsed = getElapsedMs();
      const target = getTargetMs(configRef.current, phaseRef.current);
      if (target !== null && elapsed >= target) {
        // 阶段切换要写存储，期间的 tick 不能重复触发
        if (advancingRef.current) return;
        advancingRef.current = true;
        void advancePhase().finally(() => {
          advancingRef.current = false;
        });
        return;
      }
      setElapsedMs(elapsed);
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [isRunning, getElapsedMs, advancePhase]);

  useEffect(() => {
    if (!isRunning) return;
    const wakeLock = navigator.wakeLock;
    // 不支持屏幕常亮的浏览器直接跳过，计时本身不依赖它
    if (!wakeLock) return;

    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = (): void => {
      wakeLock
        .request('screen')
        .then((next) => {
          if (cancelled) {
            void next.release();
            return;
          }
          sentinel = next;
          next.addEventListener('release', () => {
            sentinel = null;
          });
        })
        .catch(() => {
          // 页面不可见或系统拒绝时拿不到，回到前台再试
        });
    };

    const handleVisibility = (): void => {
      if (document.visibilityState === 'visible' && !sentinel) acquire();
    };

    acquire();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      void sentinel?.release();
    };
  }, [isRunning]);

  const targetMs = getTargetMs(config, phase);
  const displaySeconds =
    targetMs === null
      ? Math.floor(elapsedMs / 1000)
      : Math.max(0, Math.ceil((targetMs - elapsedMs) / 1000));

  const todayTotalSeconds = useMemo(
    () => sessions.filter((s) => s.date === today).reduce((sum, s) => sum + s.duration, 0),
    [sessions, today]
  );

  return {
    mode: config.mode,
    phase,
    isRunning,
    elapsedSeconds: Math.floor(elapsedMs / 1000),
    displaySeconds,
    formattedTime: formatHMS(displaySeconds),
    todayTotalSeconds,
    completedCycles,
    error,
    task,
    taskId: taskIdRef.current,
    setTask,
    start,
    pause,
    reset,
    recordInterruption,
    skipPhase,
    complete,
  };
}
