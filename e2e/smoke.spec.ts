import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  // 每个用例都从空数据开始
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
  // 安装弹窗每次打开都会弹，先关掉
  const dismiss = page.getByRole('button', { name: '这次先不用' });
  await dismiss.waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
  if (await dismiss.isVisible()) await dismiss.click();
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

test('任务长久保留，同名任务归并，占比按日周年切换', async ({ page }) => {
  // 不限期的长久任务也会出现在专注页
  await page.getByLabel('新任务').fill('长期任务：学英语');
  await page.getByRole('button', { name: '添加' }).click();
  await expect(page.getByRole('button', { name: '长期任务：学英语', exact: true })).toBeVisible();

  const today = new Date();
  const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  await page.evaluate(
    async ({ todayKey, year }) => {
      const open = indexedDB.open('pomodoro');
      const db = (await new Promise((resolve) => {
        open.onsuccess = () => resolve(open.result);
      })) as IDBDatabase;
      const transaction = db.transaction('sessions', 'readwrite');
      const store = transaction.objectStore('sessions');
      [
        { id: 'a1', date: todayKey, duration: 600, task: '写周报', taskId: 't1' },
        { id: 'a2', date: todayKey, duration: 600, task: '写周报', taskId: 't2' },
        { id: 'a3', date: todayKey, duration: 3600, task: '背单词', taskId: 't3' },
        { id: 'a4', date: `${year}-01-01`, duration: 1200, task: '写周报', taskId: 't4' },
      ].forEach((record) => store.add(record));
      await new Promise((resolve) => {
        transaction.oncomplete = resolve;
      });
    },
    { todayKey: key, year: today.getFullYear() }
  );

  await page.getByRole('button', { name: '统计' }).click();
  await expect(page.getByText('任务占比')).toBeVisible();

  // 两条不同 id 的「写周报」归并成一条
  const legends = page.locator('.pie-legend__item');
  await expect(legends).toHaveCount(2);
  await expect(legends.first()).toContainText('背单词');
  await expect(legends.nth(1)).toContainText('写周报');
  await expect(legends.nth(1)).toContainText('20 分钟');

  const periodGroup = page.getByRole('group', { name: '占比周期' });
  await periodGroup.getByRole('button', { name: '年', exact: true }).click();
  await expect(legends.nth(1)).toContainText('40 分钟');

  await periodGroup.getByRole('button', { name: '日', exact: true }).click();
  await expect(legends.nth(1)).toContainText('20 分钟');
});
