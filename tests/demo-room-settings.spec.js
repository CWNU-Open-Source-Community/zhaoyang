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

test('寝室草稿的关闭、放弃和保存',async({page,baseURL})=>{
  await page.setViewportSize({width:360,height:740});await offline(page,baseURL);await page.goto('/');
  const demo=()=>page.getByRole('button',{name:'查看示例'}).click();
  const card=page.getByRole('button',{name:/寝室电费/}),dialog=page.getByRole('dialog',{name:'寝室电费'});
  await demo();
  for(const method of ['close','scrim','escape','drag','save']){
    await card.click();await expect(dialog.getByLabel('选择寝室')).toHaveValue('华凤 5舍 306');
    await expect(dialog.getByLabel('提醒阈值')).toHaveValue('20');await expect(dialog.getByRole('switch')).toBeChecked();
    await dialog.getByLabel('选择寝室').selectOption('华凤 5舍 308');await dialog.getByLabel('提醒阈值').selectOption('30');
    await dialog.getByRole('switch').click();await expect(dialog.getByText('¥18.20')).toBeVisible();
    if(method==='close')await dialog.getByRole('button',{name:'关闭'}).click();
    if(method==='scrim')await page.locator('.scrim').click({position:{x:10,y:10}});
    if(method==='escape')await page.keyboard.press('Escape');
    if(method==='drag'){
      const b=await dialog.locator('.sheet-handle').boundingBox();await page.mouse.move(b.x+b.width/2,b.y+10);
      await page.mouse.down();await page.mouse.move(b.x+b.width/2,b.y+160,{steps:15});await page.mouse.up();
    }
    if(method==='save')await dialog.getByRole('button',{name:'保存设置'}).click();
    await expect(dialog).toHaveCount(0);await expect(card).toContainText(method==='save'?'18.20':'34.80');
    await page.reload();await demo();await expect(card).toContainText(method==='save'?'18.20':'34.80');
  }
  await card.click();await expect(dialog.getByLabel('选择寝室')).toHaveValue('华凤 5舍 308');await expect(dialog.getByLabel('提醒阈值')).toHaveValue('30');
  await expect(dialog.getByRole('switch')).not.toBeChecked();await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
  await page.getByRole('navigation').getByRole('button',{name:'我的'}).click();await page.getByRole('button',{name:'提醒设置'}).click();
  await expect(page.getByRole('dialog').getByText('低于 ¥30.00')).toBeVisible();await expect(page.getByRole('switch',{name:'寝室电费提醒'})).not.toBeChecked();
});
