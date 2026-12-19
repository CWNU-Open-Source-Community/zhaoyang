import { expect, test } from '@playwright/test';

test('learning and calendar tabs wrap, activate their labelled panels and restore modal focus', async ({ page, context, baseURL }) => {
  await context.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    return origin === baseURL && !pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await page.goto('/');
  async function exercise(name, options) {
    const tabs = page.getByRole('tablist', { name, exact: true });
    const first = tabs.getByRole('tab', { name: options[0] });
    const last = tabs.getByRole('tab', { name: options.at(-1) });
    await first.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(last).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(first).toBeFocused();
    for (const option of options.slice(1)) {
      await page.keyboard.press('ArrowRight');
      const selected = tabs.getByRole('tab', { selected: true });
      await expect(selected).toBeFocused();
      await expect(selected).toHaveText(option);
      const panel = page.getByRole('tabpanel', { name: option });
      await expect(panel).toHaveId(await selected.getAttribute('aria-controls'));
      await expect(panel).toHaveAttribute('aria-labelledby', await selected.getAttribute('id'));
      await expect(tabs.locator('[tabindex="0"]')).toHaveCount(1);
      await page.keyboard.press('Tab');
      await expect(panel).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(selected).toBeFocused();
    }
    await page.keyboard.press('Home'); await expect(first).toBeFocused();
    await page.keyboard.press('End'); await expect(last).toBeFocused();
    await first.click(); await expect(first).toHaveAttribute('aria-selected','true');
  }
  const nav = page.getByRole('navigation', { name: '主导航' });
  await nav.getByRole('button', { name: '学习' }).click();
  await exercise('学习内容', ['待办','考试','成绩','学分']);
  await nav.getByRole('button', { name: '我的' }).click();
  const launcher = page.getByRole('button', { name: /^校历/ });
  await launcher.click();
  await exercise('校历内容', ['月历','学期']);
  await page.keyboard.press('Escape');
  await expect(launcher).toBeFocused();
});
