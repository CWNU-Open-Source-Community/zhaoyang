import { expect } from '@playwright/test';
export const academic = {id:'academic',name:'教务处',kind:'academic'};
export const college = {id:'sample',name:'示例学院',kind:'college'};
export const url = 'https://jwc.cwnu.edu.cn/fixture/';
export const catalogue = {sources:[academic,college].map(s => ({...s,url,homepage:url,available:true}))};
export const item = (id,title,s=academic) => ({id,title,date:'2026-11-02',sourceId:s.id,source:s.name,kind:s.kind,url:url+id});
export const feed = (items=[],sources=[academic]) => ({items,sources:sources.map(s=>({id:s.id,name:s.name,url,state:'ready',updatedAt:'2026-11-02T00:00:00Z'})),updatedAt:'2026-11-02T00:00:00Z'});

// Only the local preview and synthetic data are allowed; never call real campus services.
export async function isolate(context,baseURL,getFeed=()=>feed(),getCatalogue=()=>catalogue) {
  await context.route('**/*',async route => {
    const u=new URL(route.request().url());
    if (u.pathname==='/api/notices' || u.pathname==='/api/notices/sources') {
      const data=await (u.pathname.endsWith('/sources')?getCatalogue:getFeed)(u);
      return typeof data==='number'?route.fulfill({status:data}):route.fulfill({json:data});
    }
    if (u.pathname==='/api/campus/status') return route.fulfill({json:{state:'disconnected'}});
    if (u.origin===baseURL && !u.pathname.startsWith('/api/')) return route.continue();
    return route.abort();
  });
}
export async function tab(page,name) {
  const button=page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name,exact:true});
  await button.click(); await expect(button).toHaveAttribute('aria-current','page');
}
