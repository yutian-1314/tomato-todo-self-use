import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addSession, clearSessions, clearTasks } from './db';
import Statistics from './Statistics';
import { getTodayDateString } from './time';

const today = getTodayDateString();

const cardValues = (container: HTMLElement): string[] =>
  [...container.querySelectorAll('.statistics__cards .stat__value')].map(
    (el) => el.textContent ?? ''
  );

beforeEach(async () => {
  await clearSessions();
  await clearTasks();
});

afterEach(cleanup);

describe('Statistics', () => {
  it('渲染今日、本周、本月、连续打卡和完成率卡片', async () => {
    await addSession({ date: today, duration: 3600 });
    await addSession({ date: today, duration: 1800 });

    const { container } = render(<Statistics />);

    await waitFor(() =>
      expect(cardValues(container)).toEqual([
        '1 小时 30 分',
        '1 小时 30 分',
        '1 小时 30 分',
        '1 天',
        '—',
        '—',
      ])
    );
    expect(container.textContent).toContain('完成 2 次');
    expect(container.textContent).toContain('今日已打卡');
  });

  it('显示历史总专注', async () => {
    await addSession({ date: today, duration: 3600 });
    await addSession({ date: today, duration: 1800 });

    const { container } = render(<Statistics />);

    await waitFor(() =>
      expect(container.querySelector('.stat--hero .stat__value')?.textContent).toBe('1 小时 30 分')
    );
    expect(container.querySelector('.stat--hero .stat__hint')?.textContent).toContain(
      '共 2 次专注'
    );
  });

  it('本周环比显示为百分比', async () => {
    const monday = new Date();
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const lastWeek = new Date(monday);
    lastWeek.setDate(monday.getDate() - 7);

    await addSession({ date: today, duration: 7200 });
    await addSession({ date: getTodayDateString(lastWeek), duration: 3600 });

    const { container } = render(<Statistics />);

    await waitFor(() => expect(container.textContent).toContain('+100%'));
  });

  it('时段分布按占比渲染进度条', async () => {
    const morning = new Date();
    morning.setHours(9, 0, 0, 0);
    await addSession({ date: today, duration: 3600, startedAt: morning.getTime() });

    const { container } = render(<Statistics />);

    await waitFor(() => expect(container.querySelectorAll('.slot__fill')).toHaveLength(4));
    const fills = [...container.querySelectorAll<HTMLElement>('.slot__fill')];
    expect(fills[0].style.width).toBe('0%');
    expect(fills[1].style.width).toBe('100%');
  });

  it('按任务聚合显示次数和时长', async () => {
    await addSession({ date: today, duration: 3600, task: '写周报', taskId: 't1' });

    const { container } = render(<Statistics />);

    await waitFor(() => expect(container.textContent).toContain('写周报'));
    expect(container.textContent).toContain('1 次 · 1 小时');
  });

  it('写入新记录后自动刷新', async () => {
    const { container } = render(<Statistics />);
    await waitFor(() => expect(cardValues(container)[3]).toBe('0 天'));

    await act(async () => {
      await addSession({ date: today, duration: 600 });
    });

    await waitFor(() => expect(cardValues(container)[3]).toBe('1 天'));
  });
});
