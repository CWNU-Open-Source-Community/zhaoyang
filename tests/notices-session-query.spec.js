import {test,expect} from '@playwright/test';
import {academic,college,feed,isolate,item,tab} from './notice-fixtures.js';
test('session-only filters survive navigation, clear and apply to new data',async({page,context,baseURL})=>{
  let edition=1; await isolate(context,baseURL,({searchParams})=>{
    const has=searchParams.has('college'),items=[item('a','图书馆教务示例')];
    if(has)items.push(item('c','图书馆学院'+edition,college),item('d','课表调整',college));
    return feed(items,has?[academic,college]:[academic]);
  });
  await page.goto('/'); await tab(page,'公告'); const button=name=>page.getByRole('button',{name,exact:true});
  await button('选择公告学院').click(); await page.getByRole('radio',{name:'示例学院'}).click();
  await button('学院').click(); await button('未读').click(); const search=page.getByRole('textbox',{name:'搜索公告'}); await search.fill('图书馆');
  await tab(page,'课表'); await tab(page,'公告'); await expect(search).toHaveValue('图书馆'); await expect(button('学院')).toHaveAttribute('aria-pressed','true'); await expect(button('未读')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText('1 条')).toBeVisible();
  edition=2; await button('刷新公告').click(); await expect(page.getByText('图书馆学院2')).toBeVisible();
  await button('选择公告学院').click(); await page.getByRole('radio',{name:'仅教务处'}).click(); await expect(button('学院')).toHaveAttribute('aria-pressed','false');
  await expect(button('教务处')).toHaveAttribute('aria-pressed','true');
  await expect(search).toHaveValue('图书馆'); await expect(page.getByText('图书馆教务示例')).toBeVisible();
  await button('收藏').click(); await tab(page,'学习'); await tab(page,'公告'); await expect(button('收藏')).toHaveAttribute('aria-pressed','true');
  await button('查看全部公告').click(); await tab(page,'课表'); await tab(page,'公告'); await expect(search).toHaveValue('');
  await search.fill('本次查询'); await page.reload(); await tab(page,'公告'); await expect(search).toHaveValue('');
});
