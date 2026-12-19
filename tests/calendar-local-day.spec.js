import { expect, test } from '@playwright/test';

test('calendar opens on the local date and navigates across years without a false today', async ({ page, context, baseURL }) => {
  await context.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    return origin === baseURL && !pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  // UTC Dec 17 is already Dec 18 in the configured Asia/Shanghai browser.
  await page.clock.setFixedTime(new Date('2026-12-17T16:01:00Z'));
  await page.goto('/');
  await page.getByRole('navigation', { name: '主导航' }).getByRole('button', { name: '我的' }).click();
  await page.getByRole('button', { name: /^校历/ }).click();
  const dialog = page.getByRole('dialog', { name: '校历' });
  await expect(dialog.getByText('2026年12月', { exact: true })).toBeVisible();
  await expect(dialog.locator('[aria-current="date"]')).toHaveText('18');
  await expect(dialog.getByText('今天 · 2026年12月18日')).toBeVisible();
  await expect(dialog).not.toContainText('第9教学周');
  await dialog.getByRole('button', { name: '下个月' }).click();
  await expect(dialog.getByText('2027年1月', { exact: true })).toBeVisible();
  await expect(dialog.locator('[aria-current="date"]')).toHaveCount(0);
  // Seven weekday headings then four empty days: 2027-01-01 is a Friday.
  await expect(dialog.locator('.month-grid > span').nth(11)).toHaveText('1');
  await dialog.getByRole('button', { name: '上个月' }).click();
  await expect(dialog.locator('[aria-current="date"]')).toHaveText('18');
});
