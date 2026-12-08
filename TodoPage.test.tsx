import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearLists, clearTasks } from './db';
import { addTask } from './tasks';
import { getTodayDateString } from './time';
import TodoPage from './TodoPage';

const today = getTodayDateString();

beforeEach(async () => {
  await clearTasks();
  await clearLists();
});

afterEach(cleanup);

describe('TodoPage', () => {
  it('添加任务并显示优先级、截止日期', async () => {
    render(<TodoPage />);

    fireEvent.change(screen.getByLabelText('新任务'), { target: { value: '写周报' } });
    fireEvent.change(screen.getByLabelText('优先级'), { target: { value: 'high' } });
    fireEvent.change(screen.getByLabelText('截止日期'), { target: { value: today } });
    fireEvent.click(screen.getByRole('button', { name: '添加' }));

    expect(await screen.findByText('写周报')).toBeTruthy();
    expect(screen.getByText('高')).toBeTruthy();
  });

  it('新建清单后可以按清单筛选', async () => {
    await addTask({ title: '默认清单的任务' });
    render(<TodoPage />);
    expect(await screen.findByText('默认清单的任务')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('新清单名称'), { target: { value: '工作' } });
    fireEvent.click(screen.getByRole('button', { name: '新建' }));

    const chip = await screen.findByRole('button', { name: '工作' });
    fireEvent.click(chip);

    await waitFor(() => expect(screen.queryByText('默认清单的任务')).toBeNull());
  });

  it('用方向键调整任务顺序', async () => {
    await addTask({ title: 'A' });
    await addTask({ title: 'B' });
    render(<TodoPage />);

    fireEvent.keyDown(await screen.findByRole('button', { name: '拖动排序：A' }), {
      key: 'ArrowDown',
    });

    await waitFor(() => {
      const titles = [...document.querySelectorAll('.todo__row .todo__title')].map(
        (el) => el.textContent
      );
      expect(titles).toEqual(['B', 'A']);
    });
  });

  it('展开任务后可以添加子任务', async () => {
    await addTask({ title: '写周报' });
    render(<TodoPage />);

    fireEvent.click(await screen.findByRole('button', { name: '子任务 0/0' }));

    fireEvent.change(screen.getByLabelText('给「写周报」添加子任务'), {
      target: { value: '收集数据' },
    });
    fireEvent.click(screen.getByRole('button', { name: '添加子任务' }));

    expect(await screen.findByText('收集数据')).toBeTruthy();
    expect(screen.getByRole('button', { name: '子任务 0/1' })).toBeTruthy();
  });
});
