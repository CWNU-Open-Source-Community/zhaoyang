import { expect, test } from '@playwright/test';

const notice = {
  id: 'fixture-1', kind: 'academic', sourceId: 'academic', source: '教务处',
  title: '期末考试安排', date: '2026-11-02', url: 'https://jwc.cwnu.edu.cn/fixture/1',
};
const feed = {
  items: [notice],
  sources: [{ id: 'academic', name: '教务处', state: 'ready', url: 'https://jwc.cwnu.edu.cn/' }],
  updatedAt: '2026-11-02T00:00:00Z',
};

// The static build requests these services on startup, even on unrelated tabs.
// Only allow local assets through. Never open a campus session from a test.
test.beforeEach(async ({ context, baseURL }) => {
  await context.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (pathname === '/api/campus/status') return route.fulfill({ json: { state: 'disconnected' } });
    if (pathname === '/api/notices/sources') return route.fulfill({ json: { sources: [] } });
    if (pathname === '/api/notices') return route.fulfill({ json: feed });
    if (origin === baseURL && !pathname.startsWith('/api/')) return route.continue();
    return route.abort();
  });
});

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
});

async function navigate(page, name) {
  const nav = page.getByRole('navigation', { name: '主导航' });
  const tab = nav.getByRole('button', { name, exact: true });
  await expect(nav).toBeInViewport({ ratio: 1 });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
}

test('主导航和随包字体在窄屏与桌面都可用', async ({ page }) => {
  await page.goto('/');
  for (const name of ['朝阳码', '课表', '学习', '公告', '我的']) {
    await navigate(page, name);
    const overflow = await page.getByRole('main').evaluate(el => el.scrollWidth - el.clientWidth);
    expect(overflow, name).toBeLessThanOrEqual(1);
  }
  const fonts = await page.evaluate(async () => (await document.fonts.load('16px "Source Han Serif Campus"', '朝阳')).length);
  expect(fonts).toBeGreaterThan(0);
});

test('示例码标识、刷新、键盘退出和返回未连接账户', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '查看示例' }).click();
  const open = page.getByRole('button', { name: '打开朝阳码' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: '朝阳码' });
  await expect(dialog.getByRole('img', { name: /不能支付或通行/ })).toBeVisible();
  await dialog.getByRole('button', { name: '刷新演示码' }).click();
  await expect(dialog.getByRole('status')).toContainText('已刷新');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  await page.getByRole('button', { name: '返回真实账户' }).click();
  await expect(page.getByRole('button', { name: '连接校园卡' })).toBeEnabled();
  await expect(page.getByText('林同学')).toHaveCount(0);
});

test('课表文件出错时不导入，示例周视图可隐藏和恢复课程', async ({ page }) => {
  await page.goto('/');
  await navigate(page, '课表');
  await page.getByRole('button', { name: '导入课表文件' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('导入课表文件').setInputFiles({
    name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{'),
  });
  await expect(dialog.getByRole('alert')).toContainText('JSON');
  await expect(dialog.getByRole('button', { name: '确认导入' })).toHaveCount(0);
  await dialog.getByRole('button', { name: '查看示例课表' }).click();
  const course = page.getByRole('button', { name: /^离散数学，周一/ });
  await course.click();
  await dialog.getByRole('button', { name: '在课表中隐藏' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(course).toHaveCount(0);
  await page.getByRole('button', { name: '已隐藏的课程' }).click();
  await dialog.getByRole('button', { name: '恢复全部' }).click();
  await expect(course).toBeVisible();
});

test('导入课表预览需确认，重开后可查看已导入的课程', async ({ page }) => {
  const snapshot = {
    schemaVersion: 1, source: 'cwnu-jwxt', accountKey: 'fixture-only', importedAt: 1793577600000, currentWeek: 1,
    semester: { id: 'test', name: '测试学期', startDate: '2026-11-30', endDate: '2026-12-27', weekCount: 4 },
    courses: [{ id: 'lab', name: '实验课', code: '', published: true, credits: 1, teachers: [], state: 'ARRANGED' }],
    units: [{ index: 1, startTime: '08:00', endTime: '08:45' }],
    sessions: [{
      id: 'lab-1', courseId: 'lab', groupId: '', date: '2026-12-18', week: 3, weekday: 5,
      startUnit: 1, endUnit: 1, startTime: '08:00', endTime: '08:45', room: '实验室', teachers: [], kind: 'LAB',
    }],
  };
  await page.clock.setFixedTime(new Date('2026-12-18T01:00:00Z'));
  await page.goto('/');
  await navigate(page, '课表');
  const upload = async () => {
    await page.getByRole('button', { name: '导入课表文件' }).click();
    await page.getByLabel('导入课表文件').setInputFiles({
      name: 'term.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(snapshot)),
    });
    await expect(page.getByRole('dialog')).toContainText('测试学期');
  };
  await upload();
  await page.getByRole('button', { name: '关闭' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('还没有课表')).toBeVisible();
  await upload();
  await page.getByRole('button', { name: '确认导入' }).click();
  const course = page.getByRole('button', { name: /^实验课，周五/ });
  await expect(course).toBeVisible();
  await page.reload();
  await navigate(page, '课表');
  await course.click();
  await expect(page.getByRole('dialog', { name: '实验课' })).toContainText('实验室');
});

test('公告搜索、收藏和刷新失败后保留上次内容', async ({ page }) => {
  await page.goto('/');
  await navigate(page, '公告');
  const row = page.getByRole('button', { name: /期末考试安排/ });
  await expect(row).toBeVisible();
  await page.getByRole('textbox', { name: '搜索公告' }).fill('找不到的标题');
  await expect(row).toHaveCount(0);
  await page.getByRole('button', { name: '清除搜索' }).click();
  await row.click();
  const dialog = page.getByRole('dialog', { name: '公告详情' });
  await expect(dialog.getByRole('link', { name: '查看原文' })).toHaveAttribute('href', notice.url);
  await dialog.getByRole('button', { name: '收藏公告' }).click();
  await expect(dialog.getByRole('button', { name: '取消收藏' })).toBeVisible();
  await dialog.getByRole('button', { name: '关闭' }).click();
  await page.route('**/api/notices', route => route.fulfill({ status: 503 }));
  await page.reload();
  await navigate(page, '公告');
  await expect(page.getByText(/显示上次保存的内容/)).toBeVisible();
  await page.getByRole('button', { name: /^收藏/ }).click();
  await expect(row).toBeVisible();
});

test('个性化设置重新打开后仍生效，可恢复默认值', async ({ page }) => {
  await page.goto('/');
  await navigate(page, '我的');
  await page.getByRole('button', { name: '个性化' }).click();
  const dialog = page.getByRole('dialog', { name: '个性化' });
  await dialog.getByText('更大', { exact: true }).click();
  await dialog.getByText('舒展', { exact: true }).click();
  await dialog.getByRole('button', { name: '完成' }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await navigate(page, '我的');
  await page.getByRole('button', { name: '个性化' }).click();
  await expect(dialog.getByRole('radio', { name: /更大/ })).toBeChecked();
  await expect(dialog.getByRole('radio', { name: '舒展' })).toBeChecked();
  await dialog.getByRole('button', { name: '恢复默认' }).click();
  await expect(dialog.getByRole('radio', { name: /标准/ })).toBeChecked();
  await expect(dialog.getByRole('radio', { name: '紧凑' })).toBeChecked();
});

test('通过模拟 Android 消息桥启动课表和学习同步，保留当前页面', async ({ page }) => {
  await page.addInitScript(feed => {
    window.calls = [];
    window.ChaoyangNative = {
      postMessage(raw) {
        const { id, method } = JSON.parse(raw);
        window.calls.push(method);
        const result = method === 'getNotices' ? feed : method === 'getNoticeSources' ? { sources: [] } : {};
        window.__chaoyangNativeReceive({ id, ok: true, result });
      },
    };
  }, feed);
  await page.goto('/');
  await navigate(page, '课表');
  await page.getByRole('button', { name: '登录并同步课表' }).click();
  await expect.poll(() => page.evaluate(() => window.calls)).toContain('openTimetableImport');
  await navigate(page, '学习');
  await page.getByText('同步学习通作业', { exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.calls)).toContain('openLearningSync');
  await expect(page.getByRole('heading', { name: '学习', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: /下载 Android/ })).toHaveCount(0);
});
