import { expect, test } from '@playwright/test';

// Reject off-site requests: all service snapshots in this regression are synthetic.
async function offline(page, baseURL, api = () => ({state:'disconnected', sources:[], items:[]})) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json:api(url.pathname, route.request()) });
    return route.continue();
  });
}

test('360px 隐私说明可调整字号和行距、刷新保留、恢复默认',async ({page,baseURL})=>{
  await page.setViewportSize({width:360,height:640}); await offline(page,baseURL);
  const btn=name=>page.getByRole('button',{name,exact:true});
  const profile=()=>page.getByRole('navigation').getByRole('button',{name:'我的'}).click();
  const measure=async()=>{
    await btn('隐私与数据').click();
    const result=await page.locator('.privacy-points p').first().evaluate(el=>{
      const css=getComputedStyle(el); return [parseFloat(css.fontSize),parseFloat(css.lineHeight)];
    });
    const body=page.locator('.sheet-body');
    expect(await body.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await btn('重置体验数据').scrollIntoViewIfNeeded(); await expect(btn('重置体验数据')).toBeInViewport();
    await btn('关闭').click(); await expect(page.getByRole('dialog')).toHaveCount(0); return result;
  };
  const choose=async(text)=>{
    await btn('个性化').click(); await page.getByRole('dialog').getByText(text,{exact:true}).click();
    await btn('完成').click(); await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await page.goto('/'); await profile();
  const navSize=()=>page.locator('.bottom-nav small').first().evaluate(el=>getComputedStyle(el).fontSize);
  const initialNav=await navSize(), standard=await measure();
  await choose('稍大'); const medium=await measure(); await choose('更大'); const large=await measure();
  await choose('舒展'); const loose=await measure();
  expect(standard[0]).toBeLessThan(medium[0]); expect(medium[0]).toBeLessThan(large[0]);
  expect(loose[0]).toEqual(large[0]); expect(loose[1]).toBeGreaterThan(large[1]);
  await page.reload(); await profile(); expect(await measure()).toEqual(loose); expect(await navSize()).toEqual(initialNav);
  await page.getByRole('navigation').getByRole('button',{name:'课表'}).click(); await btn('查看示例课表').click();
  const week=page.locator('.week-grid'); await expect(week.locator('.day-header')).toHaveCount(7);
  expect(await week.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  await profile(); await choose('恢复默认'); expect(await measure()).toEqual(standard);
});
