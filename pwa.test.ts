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

  it('Android WebView 里视为已安装', () => {
    const original = navigator.userAgent;
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36',
    });
    try {
      expect(isStandalone()).toBe(true);
    } finally {
      Object.defineProperty(navigator, 'userAgent', { configurable: true, value: original });
    }
  });

  it('jsdom 里没有 Notification，权限状态为 unsupported', () => {
    expect(getNotificationPermission()).toBe('unsupported');
  });
});
