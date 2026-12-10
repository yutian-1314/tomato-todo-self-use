import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  it('任务占比饼图显示每个任务的时长和百分比', async () => {
    await addSession({ date: today, duration: 3600, task: '写周报', taskId: 't1' });
    await addSession({ date: today, duration: 1800, task: '背单词', taskId: 't2' });

    const { container } = render(<Statistics />);

    await waitFor(() => expect(container.textContent).toContain('任务占比'));
    const items = [...container.querySelectorAll('.pie-legend__item')];
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain('写周报');
    expect(items[0].textContent).toContain('67%');
    expect(items[1].textContent).toContain('背单词');
    expect(items[1].textContent).toContain('33%');
  });

  it('任务超过 5 个时剩下的合并成「其他」', async () => {
    for (let index = 1; index <= 6; index += 1) {
      await addSession({
        date: today,
        duration: 600 * index,
        task: `任务${index}`,
        taskId: `t${index}`,
      });
    }

    const { container } = render(<Statistics />);

    await waitFor(() => expect(container.querySelectorAll('.pie-legend__item')).toHaveLength(6));
    const names = [...container.querySelectorAll('.pie-legend__name')].map((el) => el.textContent);
    expect(names[5]).toBe('其他');
  });

  it('同名任务在占比里归并成一条', async () => {
    await addSession({ date: today, duration: 600, task: '写周报', taskId: 't1' });
    await addSession({ date: today, duration: 600, task: '写周报', taskId: 't2' });

    const { container } = render(<Statistics />);

    await waitFor(() => expect(container.querySelectorAll('.pie-legend__item')).toHaveLength(1));
    expect(container.querySelector('.pie-legend__item')?.textContent).toContain('20 分钟');
  });

  it('任务占比支持日/周/月/年切换', async () => {
    await addSession({ date: today, duration: 600, task: '今天', taskId: 't1' });
    await addSession({
      date: `${today.slice(0, 4)}-01-01`,
      duration: 3600,
      task: '年初',
      taskId: 't2',
    });

    const { container } = render(<Statistics />);

    await waitFor(() =>
      expect(container.querySelector('.pie-legend__name')?.textContent).toBe('今天')
    );

    fireEvent.click(screen.getByRole('button', { name: /^年$/ }));

    await waitFor(() =>
      expect(
        [...container.querySelectorAll('.pie-legend__name')].map((el) => el.textContent)
      ).toContain('年初')
    );

    fireEvent.click(screen.getByRole('button', { name: /^日$/ }));

    await waitFor(() =>
      expect(
        [...container.querySelectorAll('.pie-legend__name')].map((el) => el.textContent)
      ).not.toContain('年初')
    );
    expect(container.querySelector('.pie-legend__name')?.textContent).toBe('今天');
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
