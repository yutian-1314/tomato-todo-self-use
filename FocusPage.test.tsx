import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addSession, clearLists, clearSessions, clearTasks, getSessions } from './db';
import FocusPage from './FocusPage';
import { DEFAULT_SETTINGS } from './settings';
import { addTask } from './tasks';

vi.mock('./pwa', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./pwa')>();
  return { ...actual, showNotification: vi.fn() };
});

const { showNotification } = await import('./pwa');

const today = '2026-12-08';
const settings = { ...DEFAULT_SETTINGS, dailyGoalMinutes: 60 };

beforeEach(async () => {
  localStorage.clear();
  await clearSessions();
  await clearTasks();
  await clearLists();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'performance'] });
  vi.setSystemTime(new Date(2026, 11, 8, 10, 0, 0));
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('FocusPage', () => {
  it('显示当前日期、今日已专注分钟数和目标', async () => {
    await addSession({ date: today, duration: 1800 });

    render(<FocusPage settings={settings} onChange={() => {}} active />);

    expect(await screen.findByText('12月8日 周二')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('30')).toBeTruthy());
    expect(screen.getByText('目标 60 分钟')).toBeTruthy();
  });

  it('不设目标时不显示进度条', () => {
    render(
      <FocusPage settings={{ ...settings, dailyGoalMinutes: 0 }} onChange={() => {}} active />
    );

    expect(screen.queryByText(/目标/)).toBeNull();
  });

  it('点击任务后开始计时并显示任务名', async () => {
    await addTask({ title: '写周报', dueDate: today });
    render(<FocusPage settings={settings} onChange={() => {}} active />);

    fireEvent.click(await screen.findByRole('button', { name: '写周报' }));

    expect(await screen.findByText('正在专注：写周报')).toBeTruthy();
    expect(screen.getByRole('button', { name: '暂停' })).toBeTruthy();
  });

  it('完成并记录时带上任务名和 id', async () => {
    await addTask({ title: '写周报', dueDate: today });
    render(<FocusPage settings={settings} onChange={() => {}} active />);

    fireEvent.click(await screen.findByRole('button', { name: '写周报' }));
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    fireEvent.click(screen.getByRole('button', { name: '完成并记录' }));

    await waitFor(async () => {
      const sessions = await getSessions();
      expect(sessions).toHaveLength(1);
      expect(sessions[0]).toMatchObject({ task: '写周报', duration: 3, date: today });
      expect(sessions[0].taskId).toBeTruthy();
    });
  });

  it('暂停后可以选择中断原因并随记录保存', async () => {
    render(<FocusPage settings={settings} onChange={() => {}} active />);

    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    fireEvent.click(screen.getByRole('button', { name: '暂停' }));

    expect(screen.getByText(/因为什么中断/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '手机' }));
    expect(screen.queryByText(/因为什么中断/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '完成并记录' }));

    await waitFor(async () => {
      const [session] = await getSessions();
      expect(session.interruptions?.[0].reason).toBe('phone');
    });
  });

  it('可以跳过中断原因', () => {
    render(<FocusPage settings={settings} onChange={() => {}} active />);

    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    fireEvent.click(screen.getByRole('button', { name: '暂停' }));
    fireEvent.click(screen.getByRole('button', { name: '跳过' }));

    expect(screen.queryByText(/因为什么中断/)).toBeNull();
  });

  it('完成并记录后可以补记中断原因，也可以跳过', async () => {
    render(<FocusPage settings={settings} onChange={() => {}} active />);

    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    fireEvent.click(screen.getByRole('button', { name: '完成并记录' }));

    expect(await screen.findByText(/因为什么中断/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '手机' }));

    await waitFor(async () => {
      const [session] = await getSessions();
      expect(session.interruptions?.[0].reason).toBe('phone');
    });
  });

  it('倒计时模式可以直接改时长', () => {
    const onChange = vi.fn();
    render(
      <FocusPage settings={{ ...settings, timerMode: 'countdown' }} onChange={onChange} active />
    );

    fireEvent.change(screen.getByLabelText('时长（分钟）'), { target: { value: '45' } });

    expect(onChange).toHaveBeenCalledWith({ countdownMinutes: 45 });
  });

  it('番茄钟模式可以直接改各段时长', () => {
    const onChange = vi.fn();
    render(
      <FocusPage settings={{ ...settings, timerMode: 'pomodoro' }} onChange={onChange} active />
    );

    fireEvent.change(screen.getByLabelText('专注（分钟）'), { target: { value: '30' } });

    expect(onChange).toHaveBeenCalledWith({ focusMinutes: 30 });
    expect(screen.getByLabelText('循环（个）')).toBeTruthy();
  });

  it('计时进行中不能改时长', () => {
    render(
      <FocusPage settings={{ ...settings, timerMode: 'countdown' }} onChange={() => {}} active />
    );

    fireEvent.click(screen.getByRole('button', { name: '开始' }));

    expect((screen.getByLabelText('时长（分钟）') as HTMLInputElement).disabled).toBe(true);
  });

  it('切换计时模式会通知外部更新设置', () => {
    const onChange = vi.fn();
    render(<FocusPage settings={settings} onChange={onChange} active />);

    fireEvent.click(screen.getByRole('button', { name: '番茄钟' }));

    expect(onChange).toHaveBeenCalledWith({ timerMode: 'pomodoro' });
  });

  it('不在前台时阶段结束会发通知', async () => {
    const pomodoro = {
      ...settings,
      notificationsEnabled: true,
      timerMode: 'pomodoro' as const,
      focusMinutes: 1,
    };
    render(<FocusPage settings={pomodoro} onChange={() => {}} active={false} />);

    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(showNotification).toHaveBeenCalledWith('专注结束', '该休息一下了');
    expect(await screen.findByRole('dialog', { name: '专注结束' })).toBeTruthy();
  });

  it('在前台时不发系统通知，但会弹出应用内提示', async () => {
    const pomodoro = {
      ...settings,
      notificationsEnabled: true,
      timerMode: 'pomodoro' as const,
      focusMinutes: 1,
    };
    render(<FocusPage settings={pomodoro} onChange={() => {}} active />);

    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(showNotification).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog', { name: '专注结束' });
    expect(screen.getByText('该休息一下了')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: '知道了' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('没有开启系统通知时也会弹出结束提示', async () => {
    const pomodoro = {
      ...settings,
      notificationsEnabled: false,
      timerMode: 'pomodoro' as const,
      focusMinutes: 1,
    };
    render(<FocusPage settings={pomodoro} onChange={() => {}} active />);

    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(await screen.findByRole('dialog', { name: '专注结束' })).toBeTruthy();
    expect(showNotification).not.toHaveBeenCalled();
  });

  it('倒计时结束弹出已记录的提示', async () => {
    const countdown = {
      ...settings,
      timerMode: 'countdown' as const,
      countdownMinutes: 1,
    };
    render(<FocusPage settings={countdown} onChange={() => {}} active />);

    fireEvent.click(screen.getByRole('button', { name: '开始' }));
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(await screen.findByRole('dialog', { name: '倒计时结束' })).toBeTruthy();
    expect(screen.getByText('本次专注已记录')).toBeTruthy();
  });
});
