import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  // 每个用例都从空数据开始
  await page.evaluate(async () => {
    localStorage.clear();
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    // 安装弹窗每天弹一次，这里直接标记为已关闭
    localStorage.setItem(
      'focus_install_dismissed',
      `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    );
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
});

test('计时后保存，统计页能看到这次记录', async ({ page }) => {
  await page.getByRole('button', { name: '开始' }).click();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: '完成并记录' }).click();

  await expect(page.locator('.focus__notice')).toContainText('已记录');

  await page.getByRole('button', { name: '统计' }).click();
  await expect(page.getByText('完成 1 次').first()).toBeVisible();
});

test('加任务后点它开始计时', async ({ page }) => {
  await page.getByLabel('新任务').fill('写周报');
  await page.getByRole('button', { name: '添加' }).click();

  await page.getByRole('button', { name: '写周报', exact: true }).click();

  await expect(page.getByText('正在专注：写周报')).toBeVisible();
  await expect(page.getByRole('button', { name: '暂停' })).toBeVisible();
});

test('切到统计页能看到数据卡片和图表', async ({ page }) => {
  await page.getByRole('button', { name: '统计' }).click();

  await expect(page.getByText('今日专注')).toBeVisible();
  await expect(page.getByText('本月专注')).toBeVisible();
  await expect(page.getByText('时段分布')).toBeVisible();
  await expect(page.getByText('任务占比')).toBeVisible();
});

test('切页时计时不中断', async ({ page }) => {
  await page.getByRole('button', { name: '开始' }).click();
  await page.getByRole('button', { name: '统计' }).click();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: '专注' }).click();

  await expect(page.locator('.focus__time')).not.toHaveText('00:00:00');
});

test('暂停后可以选择中断原因', async ({ page }) => {
  await page.getByRole('button', { name: '开始' }).click();
  await page.getByRole('button', { name: '暂停' }).click();

  await expect(page.getByText(/因为什么中断/)).toBeVisible();
  await page.getByRole('button', { name: '手机' }).click();
  await expect(page.getByText(/因为什么中断/)).toBeHidden();
});

test('设置页可以切换主题', async ({ page }) => {
  await page.getByRole('button', { name: '设置' }).click();
  await page.getByRole('button', { name: '深色' }).click();

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
