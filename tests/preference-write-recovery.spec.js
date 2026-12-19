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
  const reminder = page.getByRole('dialog', {name:'提醒设置'});
  await expect(reminder.getByRole('alert')).toBeInViewport();
  await page.evaluate(()=>{window.blockSave=false;});
  await reminder.getByRole('button', {name:'重试保存'}).click();
  await expect(reminder.getByRole('alert')).toHaveCount(0);
  await reminder.getByRole('button', {name:'完成'}).click();
  await expect(page.getByText('提醒设置已保存')).toBeVisible();
});

test('reset waits for a successful write and can be retried after freeing local storage', async ({ page, context, baseURL }) => {
  await isolate(context, baseURL);
  await page.goto('/');
  // A shorter valid v1 record must grow when replaced by the full defaults.
  const previous = { version: 1, appearance: { fontScale: 1.16, lineSpacing: 'spacious' }, saved: ['old'], threshold: 30 };
  await page.evaluate(({ key, previous }) => {
    localStorage.setItem(key, JSON.stringify(previous));
    localStorage.setItem('unrelated-cache', 'retained');
  }, { key, previous });
  await page.reload();
  await tab(page, '我的');
  const openReset = async () => {
    await page.getByRole('button', { name: '隐私与数据' }).click();
    await page.getByRole('button', { name: '重置体验数据' }).click();
  };
  await openReset();
  const refused = await page.evaluate(() => {
    let low = 0, high = 8 * 1024 * 1024;
    while (low + 1 < high) {
      const size = Math.floor((low + high) / 2);
      try {
        localStorage.setItem('quota-padding', 'x'.repeat(size));
        low = size;
      } catch (error) {
        if (error.name !== 'QuotaExceededError') throw error;
        high = size;
      }
    }
    try { localStorage.setItem('quota-check', 'x'); } catch (error) { return error.name; }
  });
  expect(refused).toBe('QuotaExceededError');

  const dialog = page.getByRole('dialog', { name: '重置体验数据' });
  const confirm = dialog.getByRole('button', { name: '恢复初始状态' });
  const retry = dialog.getByRole('button', { name: '重试保存' });
  const success = page.getByText('体验数据已重置');
  const stored = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
  const cache = () => page.evaluate(() => localStorage.getItem('unrelated-cache'));
  await confirm.click();
  await expect(dialog.getByRole('alert')).toContainText('存储空间不足');
  await expect(dialog.getByRole('alert')).toBeInViewport({ ratio: 1 });
  await expect(retry).toBeInViewport({ ratio: 1 });
  await expect(success).toHaveCount(0);
  expect(await stored()).toEqual(previous);
  expect(await cache()).toBe('retained');

  await dialog.getByRole('button', { name: '保留当前数据' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: '个性化' }).click();
  await expect(page.getByRole('radio', { name: /更大/ })).toBeChecked();
  await page.keyboard.press('Escape');
  await openReset();
  await confirm.click();
  await expect(retry).toBeVisible();
  await page.evaluate(() => localStorage.removeItem('quota-padding'));
  await retry.click();
  await expect(success).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.reload();
  await tab(page, '我的');
  await page.getByRole('button', { name: '个性化' }).click();
  await expect(page.getByRole('radio', { name: /标准/ })).toBeChecked();
  expect(await stored()).toMatchObject({ saved: [], threshold: 20 });
  expect(await cache()).toBe('retained');
  expect(await page.pageErrors()).toEqual([]);
});

test('a blocked room save keeps the draft editable and retries its latest values', async ({ page, context, baseURL }) => {
  await prepare(page, context, baseURL);
  await page.getByRole('button', { name: '查看示例' }).click();
  const card = page.getByRole('button', { name: /寝室电费/ });
  await card.click();
  const dialog = page.getByRole('dialog', { name: '寝室电费' });
  await dialog.getByLabel('选择寝室').selectOption('华凤 5舍 308');
  await dialog.getByLabel('提醒阈值').selectOption('30');
  await page.evaluate(() => { window.blockSave = true; });
  await dialog.getByRole('button', { name: '保存设置' }).click();
  await expect(dialog.getByRole('alert')).toContainText('存储空间不足');
  await expect(dialog.getByRole('button', { name: '重试保存' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('寝室与提醒设置已保存')).toHaveCount(0);
  await expect(dialog.getByLabel('选择寝室')).toHaveValue('华凤 5舍 308');
  expect(await page.evaluate(k => JSON.parse(localStorage.getItem(k)).room, key)).toBeUndefined();
  await dialog.getByLabel('提醒阈值').selectOption('10');
  await page.evaluate(() => { window.blockSave = false; });
  await dialog.getByRole('button', { name: '重试保存' }).click();
  await expect(page.getByText('寝室与提醒设置已保存')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: '查看示例' }).click();
  await expect(card).toContainText('18.20');
  await card.click();
  await expect(dialog.getByLabel('提醒阈值')).toHaveValue('10');
  expect(await page.pageErrors()).toEqual([]);
});
