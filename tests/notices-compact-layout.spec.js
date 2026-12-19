import {test,expect} from '@playwright/test';
import {academic,catalogue,college,feed,isolate,item,tab} from './notice-fixtures.js';
test('360×640 two complete rows, distinct filter groups',async({page,context,baseURL})=>{
  await page.setViewportSize({width:360,height:640});
  const titles=['关于本学期期末考试相关工作安排的通知','图书馆延长开放时间的通知','第三条','第四条','第五条'];
  await isolate(context,baseURL,()=>feed(titles.map((t,i)=>item('n'+i,t)))); await page.goto('/'); await tab(page,'公告');await page.evaluate(()=>document.fonts.ready);
  const rows=page.locator('.notice-row');await expect(rows).toHaveCount(5);
  const nav=await page.getByRole('navigation',{name:'主导航'}).boundingBox();
  for(let i=0;i<2;i++){await expect(rows.nth(i)).toContainText(titles[i]);await expect(rows.nth(i)).toContainText('教务处');await expect(rows.nth(i).locator('time')).toHaveAttribute('datetime','2026-11-02');const box=await rows.nth(i).boundingBox();expect(box.y+box.height).toBeLessThanOrEqual(nav.y);}
  const sources=page.getByRole('group',{name:'公告来源筛选'}),states=page.getByRole('group',{name:'公告阅读状态筛选'});
  await states.getByRole('button',{name:'未读'}).click();await expect(sources.getByRole('button',{name:'全部来源'})).toHaveAttribute('aria-pressed','true');await expect(states.getByRole('button',{name:'全部状态'})).toHaveAttribute('aria-pressed','false');
  await expect(page.getByRole('button',{name:'选择公告学院'})).toHaveCount(1);
});
test('large type and a long college name fit at 390×844',async({page,context,baseURL})=>{
  await page.setViewportSize({width:390,height:844});const name='测试计算机与人工智能工程联合示范学院';
  await isolate(context,baseURL,()=>feed([],[academic,college]),()=>({sources:catalogue.sources.map(s=>s.kind==='college'?{...s,name}:s)}));
  await page.goto('/');await tab(page,'我的');await page.getByRole('button',{name:'个性化'}).click();await page.getByText('更大',{exact:true}).click();await page.getByRole('button',{name:'完成'}).click();
  await tab(page,'公告');await page.getByRole('button',{name:'选择公告学院'}).click();await page.getByRole('radio',{name}).click();await expect(page.getByRole('dialog',{name:'公告来源'})).toHaveCount(0);const label=page.getByRole('button',{name:'选择公告学院'}).getByText(name,{exact:true});await expect(label).toBeVisible();
  expect(await label.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1)).toBe(true);
  await page.getByRole('textbox',{name:'搜索公告'}).fill('示例');await page.getByRole('button',{name:'清除搜索'}).click();await page.getByRole('button',{name:'刷新公告'}).click();await page.getByRole('button',{name:'教务处',exact:true}).click();expect(await page.getByRole('main').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
});
