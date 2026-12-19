import {expect,test} from '@playwright/test';

for (const width of [360,1280]) test('冷启动字体、完整字体后备及周课表布局 '+width,async({page,context,baseURL})=>{
  await page.setViewportSize({width,height:width===360?740:900});
  let rare=false, allowFont;
  const fontGate=new Promise(resolve=>{allowFont=resolve;});
  const fontFiles=[];
  await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin!==baseURL)return route.abort();
    if(u.pathname==='/api/campus/status')return route.fulfill({json:{state:'connected',
      student:{displayName:rare?'龘靐':'同学',studentNumberMasked:'20••01',department:'教务'}}});
    if(u.pathname.startsWith('/api/'))return route.fulfill({json:{state:'ready',sources:[],items:[]}});
    if(u.pathname.endsWith('.woff2')){fontFiles.push(u.pathname);await fontGate;}
    return route.continue();
  });
  const card=page.getByRole('region',{name:'已连接的校园卡'}),name=card.locator('h2');
  const checkGeometry=async()=>{
    const person=await name.boundingBox(),button=await card.getByRole('button',{name:'打开朝阳码'}).boundingBox();
    expect(person.y+person.height).toBeLessThanOrEqual(button.y);
    const frame=await card.boundingBox(); expect(person.x).toBeGreaterThanOrEqual(frame.x);
    expect(person.x + person.width).toBeLessThanOrEqual(frame.x + frame.width);
    // The decorative drawing deliberately bleeds into the card's clipped edge.
    // Measure overflow of the scrollable page, not that non-scrollable illustration.
    expect(await page.getByRole('main').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  };
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await expect(name).toHaveText('同学');
  try {await checkGeometry();} finally {allowFont();}
  await page.evaluate(()=>document.fonts.ready);
  expect(fontFiles.some(path=>path.includes('ZhaoyangReading'))).toBeTruthy();
  expect(fontFiles.some(path=>path.includes('SourceHanSerifCN'))).toBeFalsy();
  await checkGeometry();
  rare=true;await page.reload();await expect(name).toHaveText('龘靐');await page.evaluate(()=>document.fonts.ready);
  expect(fontFiles.some(path=>path.includes('SourceHanSerifCN'))).toBeTruthy();
  // Inspect the face actually used for these two glyphs, not just a CSS family list.
  const cdp=await context.newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
  const {root}=await cdp.send('DOM.getDocument');
  const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'.card-person h2'});
  const {fonts}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId});
  expect(fonts.some(f=>f.isCustomFont && f.familyName.includes('Source Han Serif') && f.glyphCount===2)).toBeTruthy();
  await checkGeometry();
  await page.getByRole('navigation').getByRole('button',{name:'课表'}).click();await page.getByRole('button',{name:'查看示例课表'}).click();
  const week=page.locator('.week-grid');await expect(week.locator('.day-header')).toHaveCount(7);
  expect(await week.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
});
