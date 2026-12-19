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

for(const android of [false,true]) test('网页安装入口提供说明，不交付伪 APK '+(android?'Android':'桌面'),async({browser,baseURL})=>{
  const ctx=await browser.newContext({baseURL,userAgent:android?'Mozilla/5.0 (Linux; Android 14)':'Mozilla/5.0 (X11; Linux x86_64)'});
  try{
    const page=await ctx.newPage();await offline(page,baseURL);await page.goto('/');
    await page.getByRole('navigation').getByRole('button',{name:'学习'}).click();
    const guide=page.getByRole('link',{name:'Android 安装与获取说明'});
    const target='https://github.com/CWNU-Open-Source-Community/zhaoyang/blob/main/README.md#构建-android';
    await expect(guide).toHaveAttribute('href',target);await expect(guide).not.toHaveAttribute('download',/.*/);
    if(android)await expect(page.getByRole('link',{name:'一键同步作业'})).toHaveAttribute('href','cwnu://learning/sync');
    await page.getByRole('navigation').getByRole('button',{name:'朝阳码'}).click();
    await page.getByRole('button',{name:/热水/}).click();await page.getByRole('button',{name:'在 Android 用水'}).click();
    await page.getByText('还没有安装？').click();await expect(guide).toHaveAttribute('href',target);await expect(guide).not.toHaveAttribute('download',/.*/);
  }finally{await ctx.close();}
});
