import {test,expect} from '@playwright/test';
import {academic,catalogue,college,feed,isolate,item,tab} from './notice-fixtures.js';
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

test('changing the subscription preserves saved results, search and valid source filters', async ({page, context, baseURL}) => {
  const a = item('a', '图书馆教务示例'), b = item('b', '图书馆学院示例', college);
  await isolate(context, baseURL, ({searchParams}) => searchParams.has('college') ? feed([a,b], [academic,college]) : feed([a]));
  await page.goto('/');
  await tab(page, '公告');
  const button = name => page.getByRole('button', {name, exact:true});
  const search = page.getByRole('textbox', {name:'搜索公告'});
  const saved = page.getByRole('button', {name:/^收藏/});
  await button('选择公告学院').click();
  await page.getByRole('radio', {name:college.name}).click();
  await expect(page.getByText(b.title)).toBeVisible();
  await expect(page.getByText(a.title)).toBeVisible();
  const detail = page.getByRole('dialog', {name:'公告详情'});
  for (const notice of [a,b]) {
    await page.getByText(notice.title).click();
    await detail.getByRole('button', {name:'收藏公告'}).click();
    await detail.getByRole('button', {name:'关闭'}).click();
    await expect(detail).toHaveCount(0);
  }
  await saved.click();
  await search.fill('图书馆');
  await button('学院').click();
  await expect(page.getByText(b.title)).toBeVisible();
  await expect(page.getByText(a.title)).toHaveCount(0);
  await button('选择公告学院').click();
  await page.getByRole('radio', {name:'仅教务处'}).click();
  await tab(page, '课表');
  await tab(page, '公告');
  await expect(search).toHaveValue('图书馆');
  await expect(saved).toHaveAttribute('aria-pressed', 'true');
  await expect(button('教务处')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(a.title)).toBeVisible();
  await expect(page.getByText(b.title)).toHaveCount(0);
  await button('清除搜索').click();
  await tab(page, '课表');
  await tab(page, '公告');
  await expect(search).toHaveValue('');
  await expect(saved).toHaveAttribute('aria-pressed', 'true');
});

test('replacing a college hides its old notices while the next feed is pending', async ({page, context, baseURL}) => {
  const other = {...catalogue.sources.find(s => s.id === college.id), id:'other', name:'第二学院'};
  const first = item('first', '原学院通知', college), second = item('second', '新学院通知', other);
  const pending = Promise.withResolvers();
  await isolate(context, baseURL, ({searchParams}) => {
    const id = searchParams.get('college');
    if (id === other.id) return pending.promise;
    return id ? feed([first], [academic,college]) : feed();
  }, () => ({sources:[...catalogue.sources, other]}));
  await page.goto('/');
  await tab(page, '公告');
  const button = name => page.getByRole('button', {name, exact:true});
  await button('学院').click();
  await page.getByRole('radio', {name:college.name}).click();
  await expect(page.getByText(first.title)).toBeVisible();
  await button('选择公告学院').click();
  try {
    const loading = page.waitForRequest(request => new URL(request.url()).searchParams.get('college') === other.id);
    await page.getByRole('radio', {name:other.name}).click();
    await loading;
    await expect(page.getByText(first.title)).toHaveCount(0);
    await expect(button('学院')).toHaveAttribute('aria-pressed', 'true');
  } finally {
    pending.resolve(feed([second], [academic,other]));
  }
  await expect(page.getByText(second.title)).toBeVisible();
  await expect(page.getByText(first.title)).toHaveCount(0);
});

test('retrying a failed selection applies the original filter intent once it is saved', async ({page, context, baseURL}) => {
  const a = item('a','教务公告'), b = item('b','学院公告',college);
  await isolate(context,baseURL,({searchParams}) => searchParams.has('college') ? feed([a,b],[academic,college]) : feed([a]));
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    window.denySelection = true;
    Storage.prototype.setItem = function(key,value) {
      if (key === 'cwnu-notices-college-v1' && window.denySelection) throw new DOMException('full','QuotaExceededError');
      return set.call(this,key,value);
    };
  });
  await page.goto('/');
  await tab(page, '公告');
  const button = name => page.getByRole('button', {name, exact:true});
  const picker = page.getByRole('dialog', {name:'公告来源'});
  async function retry(name) {
    await picker.getByRole('radio', {name}).click();
    await expect(picker.getByRole('alert')).toContainText('未能保存');
    await page.evaluate(() => { window.denySelection = false; });
    await picker.getByRole('button', {name:'重试保存'}).click();
    await expect(picker).toHaveCount(0);
  }
  await button('学院').click();
  await retry(college.name);
  await expect(button('学院')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText(b.title,{exact:true})).toBeVisible();
  await page.evaluate(() => { window.denySelection = true; });
  await button('选择公告学院').click();
  await retry('仅教务处');
  await expect(button('教务处')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText(a.title,{exact:true})).toBeVisible();
});
