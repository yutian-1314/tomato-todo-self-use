import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearTasks } from './db';
import { addTask } from './tasks';
import TaskList from './TaskList';
import { getTodayDateString } from './time';

const today = getTodayDateString();
const yesterday = getTodayDateString(new Date(Date.now() - 86_400_000));

beforeEach(async () => {
  await clearTasks();
});

afterEach(cleanup);

describe('TaskList', () => {
  it('添加任务', async () => {
    render(<TaskList activeTaskId="" onStartTask={() => {}} />);

    fireEvent.change(screen.getByLabelText('新任务'), { target: { value: '写周报' } });
    fireEvent.click(screen.getByRole('button', { name: '添加' }));

    expect(await screen.findByRole('button', { name: '写周报' })).toBeTruthy();
  });

  it('点击任务标题时通知页面开始计时', async () => {
    const onStartTask = vi.fn();
    await addTask({ title: '写周报', dueDate: today });
    render(<TaskList activeTaskId="" onStartTask={onStartTask} />);

    fireEvent.click(await screen.findByRole('button', { name: '写周报' }));

    expect(onStartTask).toHaveBeenCalledWith(expect.objectContaining({ title: '写周报' }));
  });

  it('勾选任务会写入存储', async () => {
    await addTask({ title: '写周报', dueDate: today });
    render(<TaskList activeTaskId="" onStartTask={() => {}} />);

    fireEvent.click(await screen.findByRole('checkbox'));

    await waitFor(() =>
      expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(true)
    );
  });

  it('删除任务', async () => {
    await addTask({ title: '写周报', dueDate: today });
    render(<TaskList activeTaskId="" onStartTask={() => {}} />);

    fireEvent.click(await screen.findByRole('button', { name: '删除「写周报」' }));

    expect(await screen.findByText('还没有任务，点一条任务就能开始计时')).toBeTruthy();
  });

  it('显示昨天没做完的任务并标记逾期', async () => {
    await addTask({ title: '昨天的任务', dueDate: yesterday });
    render(<TaskList activeTaskId="" onStartTask={() => {}} />);

    expect(await screen.findByRole('button', { name: '昨天的任务' })).toBeTruthy();
    expect(screen.getByText('逾期')).toBeTruthy();
  });
});
