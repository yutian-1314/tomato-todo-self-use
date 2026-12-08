import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearTasks } from './db';
import { getDueTasks, useDueReminders } from './dueReminders';
import { addTask } from './tasks';
import type { Task } from './types';

vi.mock('./pwa', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./pwa')>();
  return {
    ...actual,
    getNotificationPermission: () => 'granted',
    showNotification: vi.fn(),
  };
});

const { showNotification } = await import('./pwa');

const task = (overrides: Partial<Task>): Task => ({
  id: 't1',
  listId: 'default',
  parentId: null,
  title: '写周报',
  done: false,
  priority: 'medium',
  dueDate: null,
  repeat: 'none',
  estimate: null,
  createdAt: 0,
  completedAt: null,
  order: 0,
  ...overrides,
});

beforeEach(async () => {
  localStorage.clear();
  await clearTasks();
  vi.mocked(showNotification).mockClear();
});

afterEach(cleanup);

describe('getDueTasks', () => {
  it('只返回今天到期和逾期未完成的顶层任务', () => {
    const tasks = [
      task({ id: '1', dueDate: '2026-12-08' }),
      task({ id: '2', dueDate: '2026-12-07' }),
      task({ id: '3', dueDate: '2026-12-09' }),
      task({ id: '4', dueDate: '2026-12-08', done: true }),
      task({ id: '5', dueDate: '2026-12-08', parentId: '1' }),
      task({ id: '6', dueDate: null }),
    ];

    expect(getDueTasks(tasks, '2026-12-08').map((item) => item.id)).toEqual(['1', '2']);
  });
});

describe('useDueReminders', () => {
  it('有到期任务时发一次通知', async () => {
    await addTask({ title: '写周报', dueDate: new Date().toISOString().slice(0, 10) });

    render(<Harness enabled />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(showNotification).toHaveBeenCalledTimes(1);
    expect(vi.mocked(showNotification).mock.calls[0][0]).toContain('1 个任务到期');
  });

  it('同一天只提醒一次', async () => {
    await addTask({ title: '写周报', dueDate: new Date().toISOString().slice(0, 10) });

    const { unmount } = render(<Harness enabled />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    unmount();

    render(<Harness enabled />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(showNotification).toHaveBeenCalledTimes(1);
  });

  it('没有到期任务时不提醒', async () => {
    render(<Harness enabled />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(showNotification).not.toHaveBeenCalled();
  });

  it('关闭开关时不提醒', async () => {
    await addTask({ title: '写周报', dueDate: new Date().toISOString().slice(0, 10) });

    render(<Harness enabled={false} />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(showNotification).not.toHaveBeenCalled();
  });
});

function Harness({ enabled }: { enabled: boolean }) {
  useDueReminders(enabled);
  return null;
}
