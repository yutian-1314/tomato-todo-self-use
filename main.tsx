import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initInstallPrompt } from './pwa';
import './theme.css';

initInstallPrompt();

const FRESH_KEY = 'focus_version_checked';

/**
 * 旧 Service Worker 会一直用缓存里的旧首页，手机上就看不到新版本。
 * 发现线上入口脚本换了，就注销 Service Worker、清空缓存并整页刷新一次。
 */
async function reloadIfStale(): Promise<void> {
  if (!navigator.onLine) return;
  try {
    if (sessionStorage.getItem(FRESH_KEY)) return;
    // 带个参数绕开 Service Worker 的预缓存，否则拿到的还是缓存里的旧首页
    const html = await (await fetch(`/?v=${Date.now()}`, { cache: 'no-store' })).text();
    const latest = html.match(/assets\/index-[A-Za-z0-9_-]+\.js/)?.[0];
    const current = document.querySelector<HTMLScriptElement>('script[src*="assets/index-"]')?.src;
    if (!latest || !current || current.includes(latest)) return;

    sessionStorage.setItem(FRESH_KEY, '1');
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
    location.reload();
  } catch {
    // 取不到线上版本就继续用当前这份
  }
}

void reloadIfStale();

/** 浏览器会限频自动检查 Service Worker 更新，回到前台时主动催一次 */
function checkForUpdate(): void {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker
    .getRegistration()
    .then((registration) => registration?.update())
    .catch(() => {
      // 离线或更新失败就继续用当前版本
    });
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') checkForUpdate();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
