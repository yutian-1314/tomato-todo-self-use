import { expect, test } from '@playwright/test';

test('倒计时结束弹出应用内提示', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await page.evaluate(async () => {
    localStorage.clear();
    const open = indexedDB.open('pomodoro');
    const db = (await new Promise((resolve) => {
      open.onsuccess = () => resolve(open.result);
    })) as IDBDatabase;
    const transaction = db.transaction(['sessions', 'tasks', 'lists'], 'readwrite');
    transaction.objectStore('sessions').clear();
    transaction.objectStore('tasks').clear();
    transaction.objectStore('lists').clear();
    await new Promise((resolve) => {
      transaction.oncomplete = resolve;
    });
  });
  await page.reload();

  const dismiss = page.getByRole('button', { name: '这次先不用' });
  await dismiss.waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
  if (await dismiss.isVisible()) await dismiss.click();

  await page.getByRole('button', { name: '倒计时' }).click();
  await page.getByLabel('时长（分钟）').fill('1');
  await page.getByRole('button', { name: '开始' }).click();

  await page.clock.fastForward(61_000);

  const dialog = page.getByRole('dialog', { name: '倒计时结束' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('本次专注已记录');
  await dialog.getByRole('button', { name: '知道了' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
