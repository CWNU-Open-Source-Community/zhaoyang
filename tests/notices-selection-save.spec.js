import {test,expect} from '@playwright/test';
import {academic,catalogue,college,feed,isolate,item,tab} from './notice-fixtures.js';
test('retry saves the exact college; a directory retry never writes selections',async({page,context,baseURL})=>{
  let loads=0,fail=false;
  await isolate(context,baseURL,({searchParams})=>searchParams.has('college')?feed([item('n','学院测试通知',college)],[academic,college]):feed(),()=>{loads++;return fail?503:catalogue;});
  await page.addInitScript(()=>{
    window.attempts=[]; window.blocked=true; const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){if(k==='cwnu-notices-college-v1'){window.attempts.push(v);if(window.blocked)throw new DOMException('full','QuotaExceededError');}return set.call(this,k,v);};
  });
  await page.goto('/'); await tab(page,'公告'); const picker=page.getByRole('dialog',{name:'公告来源'});
  const open=()=>page.getByRole('button',{name:'选择公告学院'}).click();
  await open(); await picker.getByRole('radio',{name:'示例学院'}).click();
  await expect(picker.getByRole('alert')).toContainText('未能保存'); await expect(picker.getByRole('radio',{name:'仅教务处'})).toHaveAttribute('aria-checked','true');
  const before=loads; await page.evaluate(()=>{window.blocked=false;}); await picker.getByRole('button',{name:'重试保存'}).click();
  await expect(picker).toHaveCount(0); await expect(page.getByText('学院测试通知')).toBeVisible(); expect(loads).toBe(before);
  await page.evaluate(()=>{window.blocked=true;}); await open(); await picker.getByRole('radio',{name:'仅教务处'}).click();
  await picker.getByRole('button',{name:'重试保存'}).click(); await expect(picker.getByRole('radio',{name:'示例学院'})).toHaveAttribute('aria-checked','true');
  await picker.getByRole('button',{name:'关闭'}).click(); await expect(picker).toHaveCount(0);
  fail=true; await open(); const retry=picker.getByRole('button',{name:'重试读取学院'}); await expect(retry).toBeVisible();
  fail=false; await retry.click(); await expect(retry).toHaveCount(0);
  expect(await page.evaluate(()=>window.attempts)).toEqual(['sample','sample','','']);
});
