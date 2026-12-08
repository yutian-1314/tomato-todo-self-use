import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Onboarding from './Onboarding';

beforeEach(() => localStorage.clear());

afterEach(cleanup);

describe('Onboarding', () => {
  it('第一次打开时显示引导', async () => {
    render(<Onboarding />);

    expect(await screen.findByText('三步开始')).toBeTruthy();
    expect(screen.getByText('选一种计时方式：正计时、倒计时或番茄钟。')).toBeTruthy();
  });

  it('点「知道了」后关闭并记住', async () => {
    render(<Onboarding />);

    fireEvent.click(await screen.findByRole('button', { name: '知道了' }));

    await waitFor(() => expect(screen.queryByText('三步开始')).toBeNull());
    expect(localStorage.getItem('focus_onboarded')).toBe('1');
  });

  it('已经看过引导时不再显示', async () => {
    localStorage.setItem('focus_onboarded', '1');
    render(<Onboarding />);

    await waitFor(() => expect(screen.queryByText('三步开始')).toBeNull());
  });
});
