import { useCallback, useEffect, useState } from 'react';
import { reportError } from './errors';
import type { TimerMode } from './useTimer';

export const FOCUS_SETTINGS_KEY = 'focus_settings';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface Settings {
  /** 每日专注目标（分钟），0 表示不设目标 */
  dailyGoalMinutes: number;
  theme: ThemePreference;
  /** 计时结束时发通知 */
  notificationsEnabled: boolean;
  /** 任务到期当天提醒一次 */
  dueRemindersEnabled: boolean;
  timerMode: TimerMode;
  /** 倒计时时长（分钟） */
  countdownMinutes: number;
  /** 番茄钟专注时长（分钟） */
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  /** 做完几个专注段进入长休息 */
  cyclesBeforeLongBreak: number;
}

export const DEFAULT_SETTINGS: Settings = {
  dailyGoalMinutes: 60,
  theme: 'system',
  notificationsEnabled: false,
  dueRemindersEnabled: false,
  timerMode: 'stopwatch',
  countdownMinutes: 25,
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  cyclesBeforeLongBreak: 4,
};

function bounded(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(Math.max(Math.round(value), min), max);
}

export function normalizeSettings(value: unknown): Settings {
  const parsed = (typeof value === 'object' && value !== null ? value : {}) as Partial<Settings>;
  const theme = parsed.theme;
  const mode = parsed.timerMode;

  return {
    dailyGoalMinutes: bounded(parsed.dailyGoalMinutes, DEFAULT_SETTINGS.dailyGoalMinutes, 0, 1440),
    theme: theme === 'light' || theme === 'dark' || theme === 'system' ? theme : 'system',
    notificationsEnabled: parsed.notificationsEnabled === true,
    dueRemindersEnabled: parsed.dueRemindersEnabled === true,
    timerMode: mode === 'countdown' || mode === 'pomodoro' ? mode : 'stopwatch',
    countdownMinutes: bounded(parsed.countdownMinutes, DEFAULT_SETTINGS.countdownMinutes, 1, 240),
    focusMinutes: bounded(parsed.focusMinutes, DEFAULT_SETTINGS.focusMinutes, 1, 240),
    shortBreakMinutes: bounded(
      parsed.shortBreakMinutes,
      DEFAULT_SETTINGS.shortBreakMinutes,
      1,
      120
    ),
    longBreakMinutes: bounded(parsed.longBreakMinutes, DEFAULT_SETTINGS.longBreakMinutes, 1, 240),
    cyclesBeforeLongBreak: bounded(
      parsed.cyclesBeforeLongBreak,
      DEFAULT_SETTINGS.cyclesBeforeLongBreak,
      1,
      12
    ),
  };
}

export function readSettings(): Settings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(FOCUS_SETTINGS_KEY);
    return raw ? normalizeSettings(JSON.parse(raw)) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function writeSettings(settings: Settings): void {
  try {
    localStorage.setItem(FOCUS_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    reportError('设置保存失败：浏览器存储不可用或已满');
  }
}

/** 读取和更新设置；挂载后才读 LocalStorage，服务端和首次渲染保持一致 */
export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  useEffect(() => {
    setSettings(readSettings());

    const handleStorage = (event: StorageEvent): void => {
      if (event.key === FOCUS_SETTINGS_KEY) setSettings(readSettings());
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const update = useCallback((patch: Partial<Settings>): void => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      writeSettings(next);
      return next;
    });
  }, []);

  return [settings, update];
}
