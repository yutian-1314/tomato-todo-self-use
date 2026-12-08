import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addSession, clearSessions } from './db';
import Heatmap from './Heatmap';
import { getTodayDateString } from './time';

const today = getTodayDateString();
const todayDayOfMonth = new Date().getDate();
const weekdayIndex = (new Date().getDay() + 6) % 7;

const filledCells = (container: HTMLElement): NodeListOf<Element> =>
  container.querySelectorAll('.heatmap__grid .heatmap__cell:not(.heatmap__cell--empty)');

const switchView = (label: string): void => {
  fireEvent.click(screen.getByRole('button', { name: label }));
};

beforeEach(async () => {
  await clearSessions();
});

afterEach(cleanup);

describe('Heatmap', () => {
  it('默认显示月视图，只渲染当月已过去的日期', async () => {
    const { container } = render(<Heatmap />);

    await waitFor(() => expect(filledCells(container)).toHaveLength(todayDayOfMonth));
  });

  it('切换到周视图，渲染本周一至今天', async () => {
    const { container } = render(<Heatmap />);
    await waitFor(() => expect(filledCells(container).length).toBeGreaterThan(0));

    switchView('周');

    await waitFor(() => expect(filledCells(container)).toHaveLength(weekdayIndex + 1));
  });

  it('切换到年视图，渲染 365 天', async () => {
    const { container } = render(<Heatmap />);
    await waitFor(() => expect(filledCells(container).length).toBeGreaterThan(0));

    switchView('年');

    await waitFor(() => expect(filledCells(container)).toHaveLength(365));
  });

  it('defaultView 指定初始视图，days 只影响年视图', async () => {
    const { container } = render(<Heatmap defaultView="year" days={30} />);

    await waitFor(() => expect(filledCells(container)).toHaveLength(30));
  });

  it('日历视图格子里显示日期数字，年视图不显示', async () => {
    const { container } = render(<Heatmap />);
    await waitFor(() => expect(filledCells(container).length).toBeGreaterThan(0));

    const monthCells = filledCells(container);
    expect(monthCells[monthCells.length - 1].textContent).toBe(String(todayDayOfMonth));

    switchView('年');
    await waitFor(() => expect(filledCells(container)).toHaveLength(365));
    expect(filledCells(container)[0].textContent).toBe('');
  });

  it('按专注分钟数套用颜色等级', async () => {
    await addSession({ date: today, duration: 60 * 90 });

    const { container } = render(<Heatmap />);
    await waitFor(() => expect(filledCells(container).length).toBeGreaterThan(0));

    const cells = filledCells(container);
    expect(cells[cells.length - 1].className).toContain('heatmap__cell--level-3');
  });

  it('格子带 role 和 aria-label，读屏可以读出内容', async () => {
    const { container } = render(<Heatmap />);
    await waitFor(() => expect(filledCells(container).length).toBeGreaterThan(0));

    const cell = filledCells(container)[0];
    expect(cell.getAttribute('role')).toBe('img');
    expect(cell.getAttribute('aria-label')).toMatch(/^日期：\d+月\d+日，专注：\d+分钟$/);
  });

  it('悬停显示 Tooltip，移开消失', async () => {
    const { container } = render(<Heatmap />);
    await waitFor(() => expect(filledCells(container).length).toBeGreaterThan(0));
    const cell = filledCells(container)[0];

    fireEvent.mouseEnter(cell);
    expect(screen.getByRole('tooltip').textContent).toMatch(/专注：\d+分钟$/);

    fireEvent.mouseLeave(cell);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('点击（触屏）也能显示 Tooltip', async () => {
    const { container } = render(<Heatmap />);
    await waitFor(() => expect(filledCells(container).length).toBeGreaterThan(0));

    fireEvent.click(filledCells(container)[0]);

    expect(screen.getByRole('tooltip')).toBeTruthy();
  });

  it('写入新记录后自动刷新', async () => {
    const { container } = render(<Heatmap />);
    await waitFor(() => expect(filledCells(container).length).toBeGreaterThan(0));
    expect(container.querySelector('.heatmap__grid .heatmap__cell--level-4')).toBeNull();

    await act(async () => {
      await addSession({ date: today, duration: 60 * 200 });
    });

    await waitFor(() =>
      expect(container.querySelector('.heatmap__grid .heatmap__cell--level-4')).not.toBeNull()
    );
  });
});
