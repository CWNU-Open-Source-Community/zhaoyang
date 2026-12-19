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

const titles=['短标题','作业标题字'.repeat(50),'Project_Design_Review_2026_Spring_Assignment_Week_12_Group_08_Final_Report.pdf'];
for(const [width,height] of [[360,640],[390,844]]) test('作业标题、链接和返回焦点 '+width+'×'+height,async ({page,baseURL})=>{
  await page.setViewportSize({width,height});await offline(page,baseURL);
  const tasks=titles.map((title,i)=>({id:String(i),title,statusText:'未交',deadline:null,
    url:'https://mooc1.chaoxing.com/mooc-ans/mooc2/work/task?courseId=1&classId=2&cpi=demo&workId='+i+'&answerId=1&enc=fixture'}));
  const snapshot={schemaVersion:1,source:'chaoxing',accountKey:'demo',collectedAt:'2026-01-01T00:00:00Z',
    courses:[{id:'1',classId:'2',name:'合成课程',complete:true,tasks}]};
  await page.addInitScript(data=>localStorage.setItem('cwnu-learning-v1',JSON.stringify({snapshot:data})),snapshot);
  await page.goto('/');await page.getByRole('navigation').getByRole('button',{name:'学习'}).click();
  for(const [i,title] of titles.entries()){
    const task=page.locator('.learning-task').filter({hasText:title});await task.click();
    const dialog=page.getByRole('dialog',{name:'作业详情'});
    await expect(dialog.getByRole('heading',{name:title,exact:true})).toBeVisible();
    const body=dialog.locator('.sheet-body');expect(await body.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    expect((await body.boundingBox()).height).toBeGreaterThan(120);await expect(dialog.getByText('合成课程')).toBeVisible();
    const link=dialog.getByRole('link',{name:'打开学习通作业'});await page.keyboard.press('Tab');await expect(link).toBeFocused();
    await link.click({trial:true});
    const close=dialog.getByRole('button',{name:'关闭'});await expect(close).toBeInViewport({ratio:1});
    if(i%2) await close.click();else await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);await expect(task).toBeFocused();
  }
});
