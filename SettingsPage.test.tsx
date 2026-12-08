import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import SettingsPage from './SettingsPage';
import { DEFAULT_SETTINGS } from './settings';

beforeEach(() => localStorage.clear());

afterEach(cleanup);

describe('SettingsPage', () => {
  it('渲染目标、计时、外观、通知、安装、数据分区', () => {
    render(<SettingsPage settings={DEFAULT_SETTINGS} onChange={() => {}} />);

    expect(screen.getByText('每日目标')).toBeTruthy();
    expect(screen.getByText('计时')).toBeTruthy();
    expect(screen.getByText('外观')).toBeTruthy();
    expect(screen.getByText('通知')).toBeTruthy();
    expect(screen.getByText('安装')).toBeTruthy();
    expect(screen.getByText('数据')).toBeTruthy();
  });

  it('浏览器不支持通知时给出说明并禁用开关', () => {
    render(<SettingsPage settings={DEFAULT_SETTINGS} onChange={() => {}} />);

    expect(screen.getByText('当前浏览器不支持通知。')).toBeTruthy();
    const switches = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect(switches).toHaveLength(2);
    expect(switches.every((item) => item.disabled)).toBe(true);
  });

  it('没有安装入口时提示用浏览器菜单安装', () => {
    render(<SettingsPage settings={DEFAULT_SETTINGS} onChange={() => {}} />);

    expect(screen.getByText(/添加到主屏幕/)).toBeTruthy();
  });
});
