import { describe, expect, it } from 'vitest';
import { canInstall, getNotificationPermission, isIos, isStandalone } from './pwa';

describe('pwa', () => {
  it('jsdom 里没有触发安装事件，canInstall 为 false', () => {
    expect(canInstall()).toBe(false);
  });

  it('jsdom 里不是独立窗口，也不是 iOS', () => {
    expect(isStandalone()).toBe(false);
    expect(isIos()).toBe(false);
  });

  it('jsdom 里没有 Notification，权限状态为 unsupported', () => {
    expect(getNotificationPermission()).toBe('unsupported');
  });
});
