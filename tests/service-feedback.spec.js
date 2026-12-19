import { expect, test } from '@playwright/test';

// Reject off-site requests: all service snapshots in this regression are synthetic.
async function offline(page, baseURL, api = () => ({state:'disconnected', sources:[], items:[]})) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json:api(url.pathname, route.request()) });
    return route.continue();
  });
}

test('服务前置条件、能力不支持和失败均有恢复操作',async({page,baseURL})=>{
  await page.setViewportSize({width:360,height:640});let connected=false,fail=false,queries=0,writes=0;
  await offline(page,baseURL,(path,req)=>{
    if(req.method()!=='GET')writes++;
    if(path==='/api/campus/status')return {state:connected?'connected':'disconnected'};
    if(path==='/api/campus/services'){queries++;return fail?{state:'error',message:'服务目录暂时不可用'}:{state:'ready',items:[{id:'wallet',title:'充值',state:'ready',href:'/api/campus/service/wallet'}]};}
    return {state:'ready',sources:[],items:[]};
  });
  await page.goto('/');
  const service=name=>page.locator('.campus-services').getByRole('button',{name,exact:true});const dialog=page.getByRole('dialog');
  await service('充值').click();await expect(dialog.getByRole('status')).toContainText('先连接校园卡');
  await page.clock.install();await page.clock.fastForward(4000);
  await expect(dialog.getByRole('button',{name:'前往连接校园卡'})).toBeVisible();
  await page.keyboard.press('Tab');await page.keyboard.press('Enter');
  await expect(dialog.getByRole('button',{name:'连接校园卡',exact:true})).toBeEnabled();expect(writes).toBe(0);
  connected=true;await page.reload();await service('扫一扫').click();await expect(dialog.getByRole('status')).toContainText('请在微信朝阳码中使用');
  await expect(dialog.locator('.lucide-circle-check, .lucide-circle-check-big')).toHaveCount(0);
  await dialog.getByRole('button',{name:'返回校园服务'}).click();fail=true;await page.reload();await service('充值').click();
  await expect(dialog.getByRole('alert')).toContainText('服务目录暂时不可用');
  const calls=queries;fail=false;await dialog.getByRole('button',{name:'重新读取服务入口'}).click();
  await expect.poll(()=>queries).toBe(calls+1);expect(writes).toBe(0);
  await page.getByRole('navigation').getByRole('button',{name:'我的'}).click();await page.getByRole('button',{name:'提醒设置'}).click();
  await dialog.getByRole('button',{name:'完成'}).click();await expect(page.locator('.toast[role=status]')).toContainText('已保存');
  await expect(page.locator('.toast .lucide-circle-check, .toast .lucide-circle-check-big')).toHaveCount(1);
});
test('按键重读失败保留说明和焦点，恢复后回到原服务的新链接', async ({page, baseURL}, info) => {
  const viewport = info.project.name === 'phone' ? {width:360,height:640} : {width:1280,height:900};
  await page.setViewportSize(viewport);
  let requests = 0, handoffs = 0;
  const mutations = [];
  const offsiteNavigations = [];
  let releaseFailure;
  const holdFailure = new Promise(resolve => { releaseFailure = resolve; });
  let releaseCancelled;
  const holdCancelled = new Promise(resolve => { releaseCancelled = resolve; });
  await page.context().route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== baseURL) {
      if (request.isNavigationRequest()) offsiteNavigations.push(url.origin);
      return route.abort();
    }
    if (request.method() !== 'GET') mutations.push(request.method());
    if (url.pathname === '/api/campus/status') return route.fulfill({json:{state:'connected'}});
    if (url.pathname === '/api/campus/services') {
      const attempt = ++requests;
      if (attempt === 2) await holdFailure;
      if (attempt === 4) await holdCancelled;
      return route.fulfill({json: attempt < 3
        ? {state:'error',message: attempt === 1 ? '合成目录：初次读取失败' : '合成目录：仍不可用'}
        : {state:'ready',items:[{id:'wallet',title:'校园卡充值（已恢复）',state:'ready',href:'/api/campus/service/wallet'}]}});
    }
    if (url.pathname === '/api/campus/service/wallet') {
      handoffs++;
      return route.fulfill({contentType:'text/plain; charset=utf-8',body:'合成入口：未办理业务'});
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({json:{state:'ready',sources:[],items:[]}});
    return route.continue();
  });

  await page.goto('/');
  const error = page.locator('.campus-services-error');
  await expect(error.getByRole('button',{name:'重试'})).toHaveAccessibleDescription('合成目录：初次读取失败');
  const grid = page.locator('.campus-services');
  const dialog = page.getByRole('dialog',{name:'充值'});
  await grid.getByRole('button',{name:'充值',exact:true}).focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveAccessibleDescription('合成目录：初次读取失败');
  const retry = dialog.getByRole('button',{name:'重新读取服务入口'});
  await page.keyboard.press('Tab');
  await expect(retry).toBeFocused();
  await page.keyboard.press('Enter');
  try {
    await expect.poll(() => requests).toBe(2);
    await expect(retry).toBeDisabled();
    await expect(retry).toBeFocused();
    await expect(dialog).toHaveAccessibleDescription('正在重新读取服务入口…');
    await page.keyboard.press('Enter');
    expect(requests).toBe(2);
  } finally {
    releaseFailure();
  }
  await expect(dialog.getByRole('alert')).toHaveText('合成目录：仍不可用');
  await expect(retry).toHaveAccessibleDescription('合成目录：仍不可用');
  await expect(retry).toBeEnabled();
  await expect(retry).toBeFocused();
  await page.keyboard.press('Enter');

  const restored = grid.getByRole('link',{name:'校园卡充值（已恢复）'});
  await expect(dialog).toBeHidden();
  await expect(restored).toBeFocused();
  await expect(restored).toHaveAttribute('href','/api/campus/service/wallet');
  expect(requests).toBe(3);
  expect(handoffs).toBe(0);
  expect(page.url()).toBe(baseURL + '/');
  expect(page.context().pages()).toHaveLength(1);

  await page.keyboard.press('Tab');
  await expect(grid.getByRole('button',{name:'扫一扫'})).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(restored).toBeFocused();
  const [popup] = await Promise.all([page.waitForEvent('popup'),page.keyboard.press('Enter')]);
  await expect(popup.locator('body')).toHaveText('合成入口：未办理业务');
  expect(handoffs).toBe(1);
  await popup.close();

  const otherService = grid.getByRole('button',{name:'实训室预约'});
  await otherService.focus();
  await page.keyboard.press('Enter');
  const otherDialog = page.getByRole('dialog',{name:'实训室预约'});
  await expect(otherDialog).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  try {
    await expect.poll(() => requests).toBe(4);
    await page.keyboard.press('Escape');
    await expect(otherDialog).toBeHidden();
    await expect(otherService).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button',{name:/洗衣/})).toBeFocused();
  } finally {
    releaseCancelled();
  }
  await expect(grid.getByRole('button',{name:'扫一扫'})).toBeEnabled();
  await expect(page.getByRole('button',{name:/洗衣/})).toBeFocused();
  expect(handoffs).toBe(1);
  expect(mutations).toEqual([]);
  expect(offsiteNavigations).toEqual([]);
});

test('目录就绪不等于服务恢复：明确不可用、缺项、无效链接都应保留原因和键盘重试', async ({page,baseURL}, info) => {
  await page.setViewportSize(info.project.name === 'phone' ? {width:360,height:640} : {width:1280,height:900});
  let requests = 0, writes = 0, transfers = 0;
  const unavailable = {id:'wallet',title:'充值',href:null,state:'unavailable',message:'学校服务目录暂未提供此入口'};
  const other = {id:'lab',title:'实训室预约',href:'/api/campus/service/lab',state:'ready'};
  await offline(page,baseURL,(path, req)=>{
    if (req.method() !== 'GET') writes++;
    if (path.startsWith('/api/campus/service/')) transfers++;
    if (path === '/api/campus/status') return {state:'connected'};
    if (path === '/api/campus/services') {
      requests++;
      if (requests === 1) return {state:'error',message:'合成目录失败'};
      if (requests === 2) return {state:'ready',items:[other,unavailable]};
      if (requests === 3) return {state:'ready',items:[other]};
      return {state:'ready',items:[{...unavailable,state:'ready',message:null,href:'/api/campus/service/lab'}]};
    }
    return {state:'ready',sources:[],items:[]};
  });
  await page.goto('/');
  await expect(page.locator('.campus-services-error')).toBeVisible();
  const service = page.locator('.campus-services').getByRole('button',{name:'充值',exact:true});
  const dialog = page.getByRole('dialog',{name:'充值'});
  const retry = dialog.getByRole('button',{name:'重新读取服务入口'});
  await service.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Tab');
  for (const reason of ['学校服务目录暂未提供此入口', '服务目录中仍没有可用的入口，请稍后重试。', '服务入口有误，请重试。']) {
    await expect(retry).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('alert')).toHaveText(reason);
    await expect(retry).toHaveAccessibleDescription(reason);
    await expect(retry).toBeFocused();
    await expect(retry).toBeEnabled();
    await expect(dialog.locator('.lucide-circle-check, .lucide-circle-check-big')).toHaveCount(0);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(service).toBeFocused();
  expect(requests).toBe(4);
  expect(writes).toBe(0);
  expect(transfers).toBe(0);
});

test('重试时会话失效仍保留本地连接入口，不自动登录或办理', async ({page,baseURL}) => {
  let sessions = 0, requests = 0, writes = 0, transfers = 0;
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== baseURL) return route.abort();
    if (req.method() !== 'GET') writes++;
    if (url.pathname.startsWith('/api/campus/service/')) transfers++;
    if (url.pathname === '/api/campus/status') return route.fulfill({json:{state:++sessions === 1 ? 'connected' : 'disconnected'}});
    if (url.pathname === '/api/campus/services') return route.fulfill({status:++requests === 1 ? 200 : 401,json:{state:'error',message:'请重新连接'}});
    if (url.pathname.startsWith('/api/')) return route.fulfill({json:{state:'ready',items:[],sources:[]}});
    return route.continue();
  });
  await page.goto('/');
  await expect(page.locator('.campus-services-error')).toBeVisible();
  await page.locator('.campus-services').getByRole('button',{name:'充值',exact:true}).click();
  const dialog = page.getByRole('dialog',{name:'充值'});
  await dialog.getByRole('button',{name:'重新读取服务入口'}).click();
  await expect(dialog.getByRole('status')).toContainText('重新连接');
  await expect(dialog.getByRole('button',{name:'前往连接校园卡'})).toBeEnabled();
  expect(requests).toBe(2);
  expect(writes).toBe(0);
  expect(transfers).toBe(0);
});
