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

function samples(elements){
  const rgba=value=>{const [r,g,b,a=1]=value.match(/[\d.]+/g).map(Number);return [r,g,b,a];};
  const over=(fg,bg)=>fg.slice(0,3).map((x,i)=>fg[3]*x+(1-fg[3])*bg[i]);
  function lum(rgb){const [r,g,b]=rgb.map(v=>(v=v/255)<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;}
  return elements.map(el=>{
    const path=[];for(let n=el;n;n=n.parentElement)path.unshift(n);
    const bg=path.reduce((color,n)=>over(rgba(getComputedStyle(n).backgroundColor),color),[255,255,255]);
    const a=lum(bg),b=lum(over(rgba(getComputedStyle(el).color),bg));const range=document.createRange();range.selectNodeContents(el);
    const rect=range.getBoundingClientRect(),parent=el.parentElement.getBoundingClientRect();
    return {text:el.textContent,contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),inside:rect.left>=parent.left-1&&rect.right<=parent.right+1};
  });
}
for(const width of [360,390])for(const contrast of ['no-preference','more'])test('账户和五个导航文字 '+width+' '+contrast,async({page,baseURL})=>{
  await page.setViewportSize({width,height:844});await page.emulateMedia({contrast});await offline(page,baseURL);await page.goto('/');
  await page.getByRole('navigation').getByRole('button',{name:'我的'}).click();await page.evaluate(()=>document.fonts.ready);
  const values=await page.locator('.bottom-nav small, .prototype-marker, .service-list .row-value, .service-list .row-copy strong').evaluateAll(samples);
  expect(values).toHaveLength(12);
  for(const v of values){expect(v.contrast,v.text).toBeGreaterThanOrEqual(4.5);expect(v.inside,v.text).toBeTruthy();}
  await expect(page.locator('.prototype-marker')).toHaveCSS('font-size','11px');
  await expect(page.locator('.bottom-nav [aria-current="page"]')).toHaveText('我的');
  expect(await page.locator('.bottom-nav small').evaluateAll(els=>els.map(el=>el.offsetHeight))).toEqual([16,16,16,16,16]);
});
