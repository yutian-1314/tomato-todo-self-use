import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, FOCUS_SETTINGS_KEY, readSettings, writeSettings } from './settings';

beforeEach(() => localStorage.clear());

describe('settings', () => {
  it('没有存储时返回默认值', () => {
    expect(readSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('读取已保存的设置', () => {
    writeSettings({
      ...DEFAULT_SETTINGS,
      dailyGoalMinutes: 120,
      theme: 'dark',
      timerMode: 'pomodoro',
      focusMinutes: 30,
    });

    expect(readSettings()).toMatchObject({
      dailyGoalMinutes: 120,
      theme: 'dark',
      timerMode: 'pomodoro',
      focusMinutes: 30,
    });
  });

  it('类型不对的值回退到默认，数值越界则夹到范围内', () => {
    localStorage.setItem(
      FOCUS_SETTINGS_KEY,
      JSON.stringify({
        dailyGoalMinutes: 'abc',
        theme: 'blue',
        timerMode: 'x',
        focusMinutes: 9999,
        cyclesBeforeLongBreak: -1,
      })
    );

    expect(readSettings()).toMatchObject({
      dailyGoalMinutes: DEFAULT_SETTINGS.dailyGoalMinutes,
      theme: 'system',
      timerMode: 'stopwatch',
      focusMinutes: 240,
      cyclesBeforeLongBreak: 1,
    });
  });

  it('存储损坏时返回默认值', () => {
    localStorage.setItem(FOCUS_SETTINGS_KEY, '{oops');

    expect(readSettings()).toEqual(DEFAULT_SETTINGS);
  });
});
