import {test,expect} from '@playwright/test';
import {feed,isolate,item,tab} from './notice-fixtures.js';

test('cold 503 has only one retry; real empty and filtered results remain distinct',async({page,context,baseURL})=>{
  let release,calls=0;
  await isolate(context,baseURL,({searchParams})=>{
    if (!searchParams.has('refresh')) return 503;
    calls++; return new Promise(resolve=>{release=()=>resolve(feed());});
  });
  await page.goto('/'); await tab(page,'公告');
  await expect(page.getByText('公告暂时无法读取',{exact:false})).toBeVisible();
  await expect(page.getByText('0 条')).toHaveCount(0); await expect(page.getByText('暂无可显示的公告')).toHaveCount(0);
  const retry=page.getByRole('button',{name:/重试|重新读取|刷新公告/});
  await expect(retry).toHaveCount(1); await retry.click();
  await expect(page.getByText('正在读取公告…')).toBeVisible(); await expect(retry).toHaveCount(0);
  await expect.poll(()=>calls).toBe(1); release();
  await expect(page.getByText('暂无可显示的公告')).toBeVisible(); await expect(page.getByText('0 条')).toBeVisible();
  await page.getByRole('button',{name:'收藏',exact:true}).click(); await expect(page.getByText('还没有收藏的公告')).toBeVisible();
  await page.getByRole('textbox',{name:'搜索公告'}).fill('不存在'); await expect(page.getByText('没有找到相关公告')).toBeVisible();
  expect(calls).toBe(1);
});

test('503 with a cached snapshot keeps its timestamp and details',async({page,context,baseURL})=>{
  let result=feed([item('cached','示例缓存公告')]); await isolate(context,baseURL,()=>result);
  await page.goto('/'); await tab(page,'公告'); await expect(page.getByText('示例缓存公告')).toBeVisible();
  result=503; await page.reload(); await tab(page,'公告');
  await expect(page.getByText(/显示上次保存的内容/)).toBeVisible(); await expect(page.getByText(/上次更新/)).toBeVisible();
  await page.getByRole('button',{name:/示例缓存公告/}).click(); await expect(page.getByRole('dialog',{name:'公告详情'})).toContainText('示例缓存公告');
});
