import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context, page, baseURL }) => {
  await context.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    return origin === baseURL && !pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await page.addInitScript(() => {
    const t = { semester: { name: '测试学期', id: 't', startDate: '2026-12-01', endDate: '2027-01-04', weekCount: 5 }, courses: [], sessions: [], units: [], importedAt: 1796000000000 };
    const l = { collectedAt: '2026-12-01T00:00:00Z', courses: [{ id: 'c', classId: 'x', name: '测试', complete: true, tasks: [] }] };
    // These markers model committed synthetic database state across reloads.
    const loading = {};
    const state = () => ({ ...loading, timetable: localStorage.getItem('deleted-Timetable') ? null : t, learning: localStorage.getItem('deleted-Learning') ? null : l,
      timetableClearScope: { accounts: 2, terms: 3 }, learningClearScope: { accounts: 2, courses: 4 } });
    if (!localStorage.getItem('fixture-initialized')) {
      localStorage.setItem('zhaoyang-timetable-hidden-v1', JSON.stringify({ scope: '', ids: ['test'] }));
      localStorage.setItem('fixture-initialized', '1');
    }
    window.clearCalls = [];
    const replies = {};
    window.finish = (outcome, method = window.clearCalls.at(-1)) => replies[method](outcome);
    window.ChaoyangNative = { postMessage(raw) {
      const { id, method } = JSON.parse(raw);
      if (method === 'getState' && window.failRefresh) {
        window.failRefresh = false; window.__chaoyangNativeReceive({ id, ok: false, error: '模拟刷新失败' }); return;
      }
      if (!['clearLearning', 'clearTimetable'].includes(method)) {
        window.__chaoyangNativeReceive({ id, ok: true, result: method === 'getState' ? state() : {} }); return;
      }
      window.clearCalls.push(method);
      const key = method === 'clearTimetable' ? 'timetableLoading' : 'learningLoading';
      loading[key] = true;
      window.__chaoyangNativeReceive({ event: 'state', data: state() });
      replies[method] = outcome => {
        loading[key] = false;
        const success = outcome === 'committed';
        if (success) localStorage.setItem('deleted-' + method.slice(5), 'yes');
        window.__chaoyangNativeReceive({ event: 'state', data: state() });
        window.__chaoyangNativeReceive({ id, ok: outcome !== 'failed', result: success ? { cleared: true } : { accepted: true }, error: '模拟数据库失败，请重试' });
      };
    } };
  });
});

for (const school of [true, false]) test((school ? 'Timetable' : 'Learning') + ' clearing requires confirmation and a durable receipt', async ({ page }) => {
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
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await open();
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
    await page.evaluate(value => { window.failRefresh = value === 'committed'; window.finish(value); }, outcome);
    if (outcome !== 'committed') await expect(dialog.getByRole('alert')).toBeVisible();
  }
  await expect(dialog.getByText(/本机数据已清除/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: '重试清除', exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: '返回' }).click();
  await page.getByRole('button', { name: '查看清除状态' }).click();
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

for (const school of [true, false]) test((school ? 'Timetable' : 'Learning') + ' keeps a pending clear and late failure across sheet dismissal', async ({ page }) => {
  const module = school ? '课表' : '作业';
  const method = school ? 'clearTimetable' : 'clearLearning';
  const account = page.getByRole('button', { name: school ? /^教务/ : /^学习通/ });
  const dialog = page.getByRole('dialog');
  const clear = dialog.getByRole('button', { name: '清除本机' + module, exact: true });
  const confirm = dialog.getByRole('button', { name: '确认清除' });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button', { name: '我的' }).click();
  await account.click();
  await clear.click();
  await confirm.click();
  for (const dismiss of ['back', 'Escape', 'close']) {
    if (dismiss === 'back') expect(await page.evaluate(() => window.__chaoyangHandleBack())).toBe(true);
    else if (dismiss === 'Escape') await page.keyboard.press('Escape');
    else await dialog.getByRole('button', { name: '关闭' }).click();
    await expect(dialog).toHaveCount(0);
    await account.click();
    await clear.click();
    await expect(confirm).toBeDisabled();
    await expect(dialog.getByRole('status')).toContainText('正在清除');
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.evaluate(() => window.finish('failed'));
  await expect(page.getByRole('alert')).toContainText('模拟数据库失败');
  await account.click();
  await expect(dialog.getByRole('alert')).toContainText('模拟数据库失败');
  await clear.click();
  await expect(dialog.getByRole('alert')).toContainText('模拟数据库失败');
  expect(await page.evaluate(() => window.clearCalls)).toEqual([method]);
  await dialog.getByRole('button', { name: '重试清除' }).click();
  expect(await page.evaluate(() => window.clearCalls)).toEqual([method, method]);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: school ? /^学习通/ : /^教务/ }).click();
  await page.evaluate(() => window.finish('committed'));
  await expect(page.getByText('本机' + module + '已清除', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: school ? '清除本机作业' : '清除本机课表' })).toBeVisible();
});

test('a timed-out clear only rechecks its own module until the host is idle', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button', { name: '我的' }).click();
  const dialog = page.getByRole('dialog');
  const open = async school => {
    await page.getByRole('button', { name: school ? /^教务/ : /^学习通/ }).click();
    await dialog.getByRole('button', { name: school ? '清除本机课表' : '清除本机作业', exact: true }).click();
  };
  await open(true);
  await dialog.getByRole('button', { name: '确认清除' }).click();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await open(false);
  await dialog.getByRole('button', { name: '确认清除' }).click();
  await page.evaluate(() => window.finish('failed'));
  await expect(dialog.getByRole('alert')).toContainText('模拟数据库失败');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.clock.fastForward(30_001);
  await expect(page.getByRole('alert').filter({ hasText: '未收到本机清除结果' })).toHaveCount(1);
  await open(true);
  const check = dialog.getByRole('button', { name: '仅刷新并查看记录' });
  await check.click();
  await expect(dialog.getByRole('alert')).toContainText('仍在处理');
  await page.evaluate(() => window.finish('failed', 'clearTimetable'));
  await check.click();
  await dialog.getByRole('button', { name: '清除本机课表', exact: true }).click();
  await expect(dialog.getByRole('button', { name: '确认清除' })).toBeEnabled();
  expect(await page.evaluate(() => window.clearCalls)).toEqual(['clearTimetable', 'clearLearning']);
});
