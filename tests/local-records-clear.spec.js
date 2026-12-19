import { expect, test } from '@playwright/test';

for (const school of [true, false]) test((school ? 'Timetable' : 'Learning') + ' clearing requires confirmation and a durable receipt', async ({ context, page, baseURL }) => {
  await context.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    return origin === baseURL && !pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await page.addInitScript(() => {
    const t = { semester: { name: '测试学期', id: 't', startDate: '2026-12-01', endDate: '2027-01-04', weekCount: 5 }, courses: [], sessions: [], units: [], importedAt: 1796000000000 };
    const l = { collectedAt: '2026-12-01T00:00:00Z', courses: [{ id: 'c', classId: 'x', name: '测试', complete: true, tasks: [] }] };
    // These markers model committed synthetic database state across reloads.
    const state = () => ({ timetable: localStorage.getItem('deleted-Timetable') ? null : t, learning: localStorage.getItem('deleted-Learning') ? null : l,
      timetableClearScope: { accounts: 2, terms: 3 }, learningClearScope: { accounts: 2, courses: 4 } });
    if (!localStorage.getItem('fixture-initialized')) {
      localStorage.setItem('zhaoyang-timetable-hidden-v1', JSON.stringify({ scope: '', ids: ['test'] }));
      localStorage.setItem('fixture-initialized', '1');
    }
    window.clearCalls = [];
    window.ChaoyangNative = { postMessage(raw) {
      const { id, method } = JSON.parse(raw);
      if (method === 'getState' && window.failRefresh) {
        window.failRefresh = false; window.__chaoyangNativeReceive({ id, ok: false, error: '模拟刷新失败' }); return;
      }
      if (!['clearLearning', 'clearTimetable'].includes(method)) {
        window.__chaoyangNativeReceive({ id, ok: true, result: method === 'getState' ? state() : {} }); return;
      }
      window.clearCalls.push(method);
      window.finish = outcome => {
        const success = outcome === 'committed';
        if (success) {
          localStorage.setItem('deleted-' + method.slice(5), 'yes');
          window.failRefresh = true;
        }
        window.__chaoyangNativeReceive({ id, ok: outcome !== 'failed', result: success ? { cleared: true } : { accepted: true }, error: '模拟数据库失败，请重试' });
      };
    } };
  });
  const module = school ? '课表' : '作业';
  const method = school ? 'clearTimetable' : 'clearLearning';
  const open = async () => {
    await page.getByRole('navigation', { name: '主导航' }).getByRole('button', { name: '我的' }).click();
    await page.getByRole('button', { name: school ? /^教务/ : /^学习通/ }).click();
    await page.getByRole('button', { name: '清除本机' + module, exact: true }).click();
  };
  await page.goto('/'); await open();
  const dialog = page.getByRole('dialog', { name: '清除本机' + module + '？' });
  await expect(dialog).toContainText(school ? '2 个账户，3 份学期课表' : '2 个账户，4 门课程');
  await dialog.getByRole('button', { name: '取消' }).click();
  await page.getByRole('button', { name: '清除本机' + module, exact: true }).click();
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.clearCalls)).toEqual([]);
  await open();
  const successText = page.getByText('本机' + module + '已清除', { exact: true });
  // An older host's acceptance-only reply is not a commit receipt; the only
  // retry in this dialog reads state. A fresh deletion requires confirmation.
  await dialog.getByRole('button', { name: '确认清除' }).click();
  await page.evaluate(() => window.finish('accepted'));
  await dialog.getByRole('button', { name: '仅刷新并查看记录' }).click();
  await expect(page.getByRole('button', { name: '清除本机' + module, exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.clearCalls)).toEqual([method]);
  await page.getByRole('button', { name: '清除本机' + module, exact: true }).click();
  for (const [index, outcome] of ['failed', 'committed'].entries()) {
    await dialog.getByRole('button', { name: index ? '重试清除' : '确认清除' }).click();
    await expect(dialog.getByRole('button', { name: '确认清除' })).toBeDisabled();
    expect(await page.evaluate(() => window.clearCalls)).toEqual(Array(index + 2).fill(method));
    await expect(successText).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('zhaoyang-timetable-hidden-v1'))).not.toBeNull();
    await page.evaluate(value => window.finish(value), outcome);
    if (outcome !== 'committed') await expect(dialog.getByRole('alert')).toBeVisible();
  }
  await expect(dialog.getByText(/本机数据已清除/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: '重试清除', exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: '仅重试刷新与偏好清理' }).click();
  expect(await page.evaluate(() => window.clearCalls)).toEqual(Array(3).fill(method));
  await expect(successText).toBeVisible();
  await page.reload();
  await page.getByRole('navigation', { name: '主导航' }).getByRole('button', { name: '我的' }).click();
  await expect(page.getByRole('button', { name: school ? /^教务/ : /^学习通/ })).not.toContainText('已导入');
  await expect(page.getByRole('button', { name: !school ? /^教务/ : /^学习通/ })).toContainText('已导入');
  const hidden = await page.evaluate(() => localStorage.getItem('zhaoyang-timetable-hidden-v1'));
  expect(Boolean(hidden)).toBe(!school);
});
