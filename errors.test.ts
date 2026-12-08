import { describe, expect, it, vi } from 'vitest';
import { reportError, subscribeErrors } from './errors';

describe('errors', () => {
  it('订阅者能收到错误信息', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeErrors(listener);

    reportError('保存失败');

    expect(listener).toHaveBeenCalledWith('保存失败');
    unsubscribe();
  });

  it('取消订阅后不再收到', () => {
    const listener = vi.fn();
    subscribeErrors(listener)();

    reportError('保存失败');

    expect(listener).not.toHaveBeenCalled();
  });
});
