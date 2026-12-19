import {test,expect} from '@playwright/test';
import {academic,college,feed,isolate,item,tab} from './notice-fixtures.js';
test('a college filter takes effect on successful selection only',async({page,context,baseURL})=>{
  const a=item('a','图书馆教务示例'),b=item('b','图书馆学院示例',college);
  await isolate(context,baseURL,({searchParams})=>searchParams.has('college')?feed([a,b],[academic,college]):feed([a]));
  await page.goto('/'); await tab(page,'公告'); const picker=page.getByRole('dialog',{name:'公告来源'});
  const button=name=>page.getByRole('button',{name,exact:true});
  const search=page.getByRole('textbox',{name:'搜索公告'}); await search.fill('图书馆'); await button('未读').click();
  await button('学院').click(); await picker.getByRole('button',{name:'关闭'}).click(); await expect(button('学院')).toHaveAttribute('aria-pressed','false');
  await button('学院').click(); await picker.getByRole('radio',{name:'示例学院'}).click(); await expect(button('学院')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText(b.title)).toBeVisible(); await expect(page.getByText(a.title)).toHaveCount(0);
  await button('选择公告学院').click(); await picker.getByRole('radio',{name:'仅教务处'}).click(); await expect(button('教务处')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText(a.title)).toBeVisible(); await expect(page.getByText(b.title)).toHaveCount(0);
  await expect(search).toHaveValue('图书馆'); await expect(button('未读')).toHaveAttribute('aria-pressed','true');
});
