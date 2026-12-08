import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import ErrorBanner from './ErrorBanner';
import { reportError } from './errors';

afterEach(cleanup);

describe('ErrorBanner', () => {
  it('收到错误时显示提示', () => {
    render(<ErrorBanner />);

    act(() => {
      reportError('任务保存失败');
    });

    expect(screen.getByRole('alert').textContent).toContain('任务保存失败');
  });

  it('可以手动关闭', () => {
    render(<ErrorBanner />);
    act(() => {
      reportError('任务保存失败');
    });

    act(() => {
      screen.getByRole('button', { name: '关闭提示' }).click();
    });

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('没有错误时不渲染', () => {
    render(<ErrorBanner />);

    expect(screen.queryByRole('alert')).toBeNull();
  });
});
