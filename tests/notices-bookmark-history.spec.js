import {test,expect} from '@playwright/test';
import {feed,isolate,item,tab} from './notice-fixtures.js';
test('favorites outlive the feed; a returning item updates once and is removable',async({page,context,baseURL})=>{
  const a=item('a','收藏公告 A'),b=item('b','最新公告 B');let result=feed([a]);await isolate(context,baseURL,()=>result);await page.goto('/');await tab(page,'公告');
  const row=title=>page.locator('.notice-row').filter({hasText:title});const detail=page.getByRole('dialog',{name:'公告详情'});
  await row(a.title).click();await detail.getByRole('button',{name:'收藏公告'}).click();await detail.getByRole('button',{name:'关闭'}).click();
  result=feed([b]);await page.getByRole('button',{name:'刷新公告'}).click();await expect(row(b.title)).toBeVisible();await expect(row(a.title)).toHaveCount(0);
  await page.reload();await tab(page,'公告');await page.getByRole('button',{name:/^收藏/}).click();
  await row(a.title).click();await expect(detail.getByRole('link',{name:'查看原文'})).toHaveAttribute('href',a.url);await detail.getByRole('button',{name:'关闭'}).click();
  result=feed([{...a,title:'公告 A 已更新'},b]);await page.getByRole('button',{name:'刷新公告'}).click();
  await expect(page.locator('.notice-row')).toHaveCount(1);await row('公告 A 已更新').click();await detail.getByRole('button',{name:'取消收藏'}).click();await detail.getByRole('button',{name:'关闭'}).click();await expect(page.getByText('还没有收藏的公告')).toBeVisible();
});
test('legacy IDs backfill when possible; damaged or unsafe links stay removable',async({page,context,baseURL})=>{
  const a=item('a','可恢复条目'),bad={...item('off','不可信地址'),url:'https://example.invalid/file'};let result=feed([a]);
  await isolate(context,baseURL,()=>result);await page.addInitScript(bad=>{if(!localStorage.getItem('seeded')){localStorage.setItem('cwnu-campus-demo-v1',JSON.stringify({version:1,saved:['a','off','lost','off'],savedNotices:[bad,null]}));localStorage.setItem('seeded','1');}},bad);
  await page.goto('/');await tab(page,'公告');await page.getByRole('button',{name:/^收藏/}).click();await expect(page.getByText(a.title)).toBeVisible();await expect(page.getByText(/2 条旧收藏/)).toBeVisible();
  result=feed([]);await page.getByRole('button',{name:'刷新公告'}).click();await page.reload();await tab(page,'公告');await page.getByRole('button',{name:/^收藏/}).click();await expect(page.getByText(a.title)).toBeVisible();
  await expect(page.getByText(bad.title)).toHaveCount(0);await page.getByRole('button',{name:'清理缺失的收藏'}).click();expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('cwnu-campus-demo-v1')).saved)).toEqual(['a']);
});
