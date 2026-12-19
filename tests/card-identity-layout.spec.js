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

for(const width of [360,390]) test('校园卡身份不会挡住按钮 '+width+'px',async ({page,baseURL})=>{
  await page.setViewportSize({width,height:740}); let department;
  await offline(page,baseURL,path=>path==='/api/campus/status'?{state:'connected',
    student:{displayName:'测试同学',studentNumberMasked:'20••0001',department}}:{state:'ready',items:[],sources:[]});
  for(department of [null,'理学院','School of Computer Science and Informatics',
    'School of Computer Science and Information Technology, Centre for Applied Artificial Intelligence','A'.repeat(160)]){
    await page.goto('/'); const card=page.getByRole('region',{name:'已连接的校园卡'}); await expect(card.getByText('20••0001')).toBeVisible();
    if(department) await expect(card.getByText(department,{exact:true})).toBeVisible();
    await page.evaluate(()=>document.fonts.ready);
    const v=await card.evaluate(el=>{const btn=el.querySelector('.code-button'), b=btn.getBoundingClientRect();return {
      height:el.clientHeight,overflow:el.closest('main').scrollWidth-el.closest('main').clientWidth,gap:b.top-el.querySelector('.card-person').getBoundingClientRect().bottom,
      hits:[2,6,b.height/2,b.height-3].every(y=>btn.contains(document.elementFromPoint(b.left+50,b.top+y)))};});
    expect(v.overflow).toBeLessThanOrEqual(1);expect(v.gap).toBeGreaterThanOrEqual(0);expect(v.hits).toBeTruthy();
    if(!department||department==='理学院') expect(v.height).toBe(218);
    await expect(card.locator('.campus-drawing')).toBeVisible();
  }
});
