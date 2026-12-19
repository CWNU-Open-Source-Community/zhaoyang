import {test,expect} from '@playwright/test';
import {feed,isolate,item,tab} from './notice-fixtures.js';
const key='cwnu-campus-demo-v1';
async function prepare(page,context,baseURL){
  await isolate(context,baseURL,()=>feed([item('a','配额测试公告')]));
  await page.addInitScript(k=>{
    if (!localStorage.getItem(k))localStorage.setItem(k,JSON.stringify({version:1,appearance:{fontScale:1},saved:[]}));
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,v){if(key===k&&window.blockSave)throw new DOMException('full','QuotaExceededError');return set.call(this,key,v);};
  },key);await page.goto('/');
}
test('blocked writes retain old data; appearance and bookmarks remain usable and retry together',async({page,context,baseURL})=>{
  await prepare(page,context,baseURL); await tab(page,'我的'); await page.evaluate(()=>{window.blockSave=true;});
  await page.getByRole('button',{name:'个性化'}).click(); const dialog=page.getByRole('dialog',{name:'个性化'});
  await dialog.getByText('更大',{exact:true}).click(); await expect(dialog.getByRole('alert')).toContainText('存储空间不足');
  await dialog.getByRole('button',{name:'完成'}).click(); await tab(page,'公告'); await page.getByRole('button',{name:/配额测试公告/}).click();
  const detail=page.getByRole('dialog',{name:'公告详情'}); await detail.getByRole('button',{name:'收藏公告'}).click();
  await expect(detail.getByRole('alert')).toContainText('重新打开后会丢失'); await expect(detail.getByRole('button',{name:'取消收藏'})).toBeVisible();
  const stored=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key); expect((await stored()).saved).toEqual([]);expect((await stored()).appearance.fontScale).toBe(1);
  await page.evaluate(()=>{window.blockSave=false;}); await detail.getByRole('button',{name:'重试保存'}).click(); await expect(detail.getByRole('alert')).toHaveCount(0);
  await page.reload(); await tab(page,'公告'); await page.getByRole('button',{name:/^收藏/}).click(); await expect(page.getByRole('button',{name:/配额测试公告/})).toBeVisible();
  expect((await stored()).appearance.fontScale).toBeGreaterThan(1); expect(await page.pageErrors()).toEqual([]);
});
test('normal success feedback is retained and never issued on failed save',async({page,context,baseURL})=>{
  await prepare(page,context,baseURL); const edit=async()=>{await tab(page,'我的');await page.getByRole('button',{name:'提醒设置'}).click();await page.getByRole('switch',{name:'公告提醒'}).click();await page.getByRole('dialog',{name:'提醒设置'}).getByRole('button',{name:'完成'}).click();};
  await edit();await expect(page.getByText('提醒设置已保存')).toBeVisible();
  await page.reload();await page.evaluate(()=>{window.blockSave=true;});await edit();
  await expect(page.getByText('提醒设置已保存')).toHaveCount(0);await expect(page.getByRole('alert')).toContainText('存储空间不足');
});
