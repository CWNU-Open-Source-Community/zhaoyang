import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context, baseURL }) => {
  await context.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin === baseURL && !pathname.startsWith('/api/')) return route.continue();
    return route.abort();
  });
});

async function account(page) {
  await page.goto('/');
  await page.getByRole('navigation', { name: '主导航' }).getByRole('button', { name: '我的' }).click();
  await page.getByRole('button', { name: /^学习通/ }).click();
  return page.getByRole('dialog', { name: '学习通作业' });
}

test('Android account browsing never starts a sync; an explicit sync leaves existing records on cancellation', async ({ page }) => {
  await page.addInitScript(() => {
    const learning = { collectedAt: '2026-08-31T01:00:00Z', courses: [{ id: 'a', classId: 'b', name: '合成课程', complete: true, tasks: [{ id: '1', title: '已有作业', statusText: '未交' }] }] };
    window.syncCalls = 0;
    window.ChaoyangNative = { postMessage(raw) {
      const { id, method } = JSON.parse(raw);
      if (method === 'openLearningSync') {
        window.syncCalls++;
        window.__chaoyangNativeReceive({ id, ok: false, error: '已取消' });
      } else {
        window.__chaoyangNativeReceive({ id, ok: true, result: method === 'getState' ? { learning } : {} });
      }
    } };
  });
  const sheet = await account(page);
  await expect(sheet.getByText('1 项作业')).toBeVisible();
  await expect(sheet.getByText('打开学习通', { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => window.syncCalls)).toBe(0);
  await sheet.getByRole('button', { name: '同步作业', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.syncCalls)).toBe(1);
  await expect(sheet.getByText('1 项作业')).toBeVisible();
  await sheet.getByRole('button', { name: '查看作业' }).click();
  await expect(page.getByText('已有作业')).toBeVisible();
});

test('Web account browsing keeps the official destination', async ({ page }) => {
  const sheet = await account(page);
  await expect(sheet.getByRole('link', { name: '打开学习通' })).toHaveAttribute('href', 'https://i.chaoxing.com/');
});
