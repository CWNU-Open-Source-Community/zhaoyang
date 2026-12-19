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

for(const [width,height] of [[844,390],[667,375],[1280,600],[360,640],[390,844],[1280,900]]) {
  test('主导航和页面末项可达 '+width+'×'+height, async ({page,baseURL})=>{
    await page.setViewportSize({width,height}); await offline(page,baseURL); await page.goto('/');
    const nav=page.getByRole('navigation',{name:'主导航'}); await expect(nav.getByRole('button')).toHaveCount(5);
    for(const name of ['朝阳码','课表','学习','公告','我的']){
      const btn=nav.getByRole('button',{name,exact:true}); await expect(btn).toBeInViewport({ratio:1});
      await btn.click(); await expect(btn).toHaveAttribute('aria-current','page');
      if(name==='朝阳码'||name==='我的'){
        const last=page.locator('main button').last(); await last.scrollIntoViewIfNeeded(); await expect(last).toBeInViewport({ratio:1});
        const b=await last.boundingBox(); expect(b.y+b.height).toBeLessThanOrEqual((await nav.boundingBox()).y+1);
      }
    }
    expect(await page.evaluate(()=>document.documentElement.scrollHeight-innerHeight)).toBeLessThanOrEqual(1);
    const frame=await page.locator('.phone').boundingBox();
    if(width<=520) expect(frame.width).toEqual(width);
    if(height===900){ expect(frame.width).toBeLessThan(width);expect(frame.y).toBeGreaterThan(0);expect(Math.abs((width-frame.width)/2-frame.x)).toBeLessThan(1); }
  });
}
