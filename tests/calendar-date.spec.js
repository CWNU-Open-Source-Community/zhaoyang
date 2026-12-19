import { expect, test } from '@playwright/test';

async function openCalendar(page, baseURL) {
  await page.context().route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    return origin === baseURL && !pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await page.goto('/');
  await page.getByRole('navigation', { name: '主导航' }).getByRole('button', { name: '我的' }).click();
  const launcher = page.getByRole('button', { name: /^校历/ });
  await launcher.click();
  const dialog = page.getByRole('dialog', { name: '校历' });
  return { dialog, launcher, month: dialog.getByRole('tabpanel', { name: '月历' }) };
}

async function checkToday(month, date, markedDays) {
  await expect(month.locator('.calendar-current')).toContainText(date);
  await expect(month.locator('.today-date')).toHaveText(markedDays);
  await expect(month.locator('[aria-current="date"]')).toHaveText(markedDays);
}

test('校历按本地日期标记今天，跨年翻月保持星期排列，未导入课表时仅展示示例学期', async ({ page, baseURL }) => {
  // 上海已过午夜，UTC 仍是 17 日。
  await page.clock.setFixedTime(new Date('2026-12-18T00:30:00+08:00'));
  const { dialog, launcher, month } = await openCalendar(page, baseURL);
  const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
  async function checkMonth(title, firstWeekday, days, today = []) {
    await expect(month.locator('.month-heading')).toHaveText(title);
    await expect(month.locator('.month-grid > span')).toHaveText([
      ...weekdays, ...Array(weekdays.indexOf(firstWeekday)).fill(''),
      ...Array.from({ length: days }, (_, i) => String(i + 1)),
    ]);
    await checkToday(month, /今天.*2026年12月18日/, today);
    await expect(month).not.toContainText(/第\s*\d+\s*(?:教学)?周/);
  }

  const next = month.getByRole('button', { name: '下个月' });
  const previous = month.getByRole('button', { name: '上个月' });
  await checkMonth('2026年12月', '二', 31, ['18']);
  await next.click();
  await checkMonth('2027年1月', '五', 31);
  await previous.click();
  await checkMonth('2026年12月', '二', 31, ['18']);
  await previous.click();
  await checkMonth('2026年11月', '日', 30);

  await dialog.getByRole('tab', { name: '学期' }).click();
  const semester = dialog.getByRole('tabpanel', { name: '学期' });
  await expect(semester.getByText('秋季学期（示例）')).toBeVisible();
  await expect(semester.locator('.semester-list > div').filter({ hasText: '教学周' })).toContainText('示例');
  await expect(dialog).toContainText('以官方校历为准');
  await expect(dialog.getByRole('link', { name: '查看官方校历' })).toHaveAttribute('href', 'https://jwc.cwnu.edu.cn/info/1159/73034.htm');
  await page.keyboard.press('Escape');
  await expect(launcher).toHaveText('校历');
});

test('校历保持打开跨过本地午夜时，更新今天并保留浏览月份', async ({ page, baseURL }) => {
  await page.clock.install({ time: new Date('2026-12-31T23:59:30+08:00') });
  const { month } = await openCalendar(page, baseURL);
  const heading = month.locator('.month-heading');
  await expect(heading).toHaveText('2026年12月');
  await checkToday(month, /今天.*2026年12月31日/, ['31']);

  await page.clock.fastForward(60_000);
  await checkToday(month, /今天.*2027年1月1日/, []);
  await expect(heading).toHaveText('2026年12月');
  await month.getByRole('button', { name: '下个月' }).click();
  await expect(heading).toHaveText('2027年1月');
  await checkToday(month, /今天.*2027年1月1日/, ['1']);
});
