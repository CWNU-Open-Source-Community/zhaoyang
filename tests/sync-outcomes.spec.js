import { expect, test } from '@playwright/test';

test('mixed, failed, cancelled and successful native syncs are distinct from cached learning and timetable data', async ({ page, context, baseURL }) => {
  await context.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    return origin === baseURL && !pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await page.addInitScript(() => {
    const courses = Array.from({ length: 3 }, (_, i) => ({
      id: String(i), classId: 'class', name: '合成课程' + i, complete: true,
      tasks: [{ id: 't', title: '合成作业' + i, statusText: '未交' }],
    }));
    const key = id => JSON.stringify([id, 'class']);
    window.snapshot = {
      learning: { collectedAt: '2026-12-18T08:00:00Z', courses },
      learningCourseCollectedAt: { [key('0')]: '2026-12-18T08:00:00Z', [key('1')]: '2026-12-18T08:00:00Z', [key('2')]: '2026-12-10T06:00:00Z' },
      learningSyncResult: { saved: 2, failures: 1, stale: [key('2')] },
      timetable: { importedAt: 1796000000000, semester: { name: '原有测试课表', startDate: '2026-12-01', endDate: '2026-12-28', weekCount: 4 }, courses: [], sessions: [], units: [] },
      timetableMessage: '学校课表数据校验失败，未更改本机课表。请重新进入学生课表后导入。',
    };
    window.methods = [];
    window.ChaoyangNative = { postMessage(raw) {
      const { id, method } = JSON.parse(raw);
      window.methods.push(method);
      window.__chaoyangNativeReceive({ id, ok: true, result: method === 'getState' ? window.snapshot : {} });
    } };
  });
  const nav = page.getByRole('navigation', { name: '主导航' });
  await page.goto('/');
  await nav.getByRole('button', { name: '学习' }).click();
  await expect(page.getByText('本次同步：成功 2 门，失败 1 门。')).toBeVisible();
  const old = page.getByText(/合成课程2 · 使用上次记录/);
  await expect(old).toBeVisible();
  const stamp = (await old.innerText()).split(' · ').at(-1);
  await page.getByRole('button', { name: /合成作业2/ }).click();
  await expect(page.getByRole('dialog')).toContainText(stamp);
  await page.keyboard.press('Escape');
  const update = async patch => page.evaluate(data => {
    Object.assign(window.snapshot, data);
    window.__chaoyangNativeReceive({ event: 'state', data: { ...window.snapshot } });
  }, patch);
  await update({ learningSyncResult: { saved: 0, failures: 3, stale: ['0','1','2'].map(id => JSON.stringify([id, 'class'])) } });
  await expect(page.getByText('本次同步：成功 0 门，失败 3 门。')).toBeVisible();
  await expect(page.getByText(/使用上次记录/)).toHaveCount(3);
  await update({ learningSyncResult: null, learningMessage: '同步已取消，本机原有课程保留。' });
  await expect(page.getByText('同步已取消，本机原有课程保留。')).toBeVisible();
  await update({ learningSyncResult: { saved: 3, failures: 0, stale: [] } });
  await expect(page.getByText('本次同步：成功 3 门，失败 0 门。')).toBeVisible();
  await expect(page.getByText(/使用上次记录|同步已取消/)).toHaveCount(0);
  await nav.getByRole('button', { name: '课表' }).click();
  await expect(page.getByText('原有测试课表')).toBeVisible();
  await expect(page.getByText(/学校课表数据校验失败/)).toBeVisible();
  await page.getByRole('button', { name: '重新同步课表' }).click();
  expect(await page.evaluate(() => window.methods.filter(m => m === 'openTimetableImport').length)).toBe(1);
  await update({ timetableMessage: '课表未能保存，原有完整课表保留。' });
  await expect(page.getByText(/课表未能保存/)).toBeVisible();
  await update({ timetableMessage: '课表保存在本机，可离线查看。' });
  await expect(page.getByText(/校验失败|未能保存/)).toHaveCount(0);
});
