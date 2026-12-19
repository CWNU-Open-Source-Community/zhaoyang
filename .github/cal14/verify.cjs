// Device WebView only. Read the rendered DOM and dispatch touch events; never
// invoke business handlers, stub the bridge, substitute HTML, or set JS time.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {setTimeout: sleep} = require('node:timers/promises');
const port = process.env.CAL14_PORT;
const dir = process.env.CAL14_EVIDENCE;
const entry = process.env.CAL14_ENTRY;
async function until(fn, description, timeout=20000) {
  const end=Date.now()+timeout;
  while(Date.now()<end) { const v=await fn(); if(v) return v; await sleep(180); }
  throw new Error('Timed out: '+description);
}
async function run() {
  const target = await until(async()=>{
    try {
      const a=await (await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1500)})).json();
      return a.find(t=>t.type==='page' && t.url===entry);
    } catch {return null;}
  },'local appassets calendar shell');
  const wsUrl=new URL(target.webSocketDebuggerUrl);
  assert.equal(wsUrl.protocol,'ws:');
  assert.match(wsUrl.pathname,/^\/devtools\/page\/[\w.-]+$/);
  const ws=new WebSocket('ws://127.0.0.1:'+port+wsUrl.pathname);
  await new Promise((ok,bad)=>{ws.onopen=ok;ws.onerror=bad;});
  let id=0;const wait=new Map();
  ws.onmessage=e=>{const x=JSON.parse(e.data);const p=wait.get(x.id);if(!p)return;wait.delete(x.id);x.error?p[1](Error(x.error.message)):p[0](x.result);};
  async function cdp(method,params={}) {
    const n=++id; const p=new Promise((ok,bad)=>wait.set(n,[ok,bad]));
    ws.send(JSON.stringify({id:n,method,params})); return p;
  }
  async function read(expression) {
    const r=await cdp('Runtime.evaluate',{expression,returnByValue:true});
    assert.ok(!r.exceptionDetails,r.exceptionDetails?.text);return r.result.value;
  }
  async function tap(selector,label) {
    const expression=`(()=>{const el=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>(e.getAttribute('aria-label')||e.innerText).trim().startsWith(${JSON.stringify(label)}));if(!el)return null;el.scrollIntoView({block:'nearest',inline:'nearest'}); const r=el.getBoundingClientRect(), x=r.left+r.width/2,y=r.top+r.height/2;return r.width && r.height && el.contains(document.elementFromPoint(x,y)) ? {x,y}:null;})()`;
    const pt=await until(()=>read(expression),'touchable '+label);
    await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pt]});
    await sleep(65);await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }
  const shots=[];
  async function capture(tag) {
    const dest=path.join(dir,tag+'.png');
    const png=execFileSync('adb',['exec-out','screencap','-p'],{maxBuffer:24*1024*1024,timeout:15000});
    assert.ok(png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
    fs.writeFileSync(dest,png);
  }
  async function grid(tag,heading,day) {
    const actual=await until(async()=>{
      const s=await read(`(()=>{const d=document.querySelector('[role=dialog]'),g=d?.querySelector('.month-grid');if(!g)return null;const nums=[...g.children];const fri=nums[4],cell=nums.find(e=>e.textContent===${JSON.stringify(String(day||1))});const css=e=>getComputedStyle(e).backgroundColor;return {heading:d.querySelector('.month-heading strong')?.innerText, accessible:[...g.querySelectorAll('[aria-current=date]')].map(e=>e.innerText),visual:[...g.querySelectorAll('.today-date')].map(e=>e.innerText),markerDistinct:!dayPlaceholder || (cell && css(cell)!==css(nums.find(e=>e.textContent==='2'))),weekday:fri?.innerText,fridayAligned:!!cell && Math.abs((fri.getBoundingClientRect().left+fri.getBoundingClientRect().right)-(cell.getBoundingClientRect().left+cell.getBoundingClientRect().right))<3, summary:d.querySelector('.calendar-current')?.innerText?.trim(),falseWeek:/第\\s*9\\s*(?:教学)?周/.test(d.innerText)};})()`.replace('dayPlaceholder',day?'true':'false'));
      return s?.heading===heading?s:null;
    },'calendar '+heading);
    assert.deepEqual(actual.accessible,day?[String(day)]:[]);
    assert.deepEqual(actual.visual,day?[String(day)]:[]);
    assert.equal(actual.markerDistinct,true);assert.equal(actual.fridayAligned,true);
    assert.ok(actual.weekday.includes('五'));assert.equal(actual.summary,'今天 · 2026年12月18日');assert.equal(actual.falseWeek,false);
    shots.push({tag,...actual});await capture(tag);
  }
  try {
    assert.deepEqual(await read("(()=>{const d=new Date();return [location.href,d.getFullYear(),d.getMonth()+1,d.getDate(),d.getDay(),d.getTimezoneOffset()]})()"),[entry,2026,12,18,5,-480]);
    await tap('nav button','我的');
    await tap('button.setting-row','校历');
    await grid('01-december','2026年12月',18);
    await tap('[role=dialog] button','下个月');
    await grid('02-january','2027年1月',null);
    await tap('[role=dialog] button','上个月');
    await grid('03-december-return','2026年12月',18);
    await tap('[role=dialog] button','学期');
    await until(()=>read("document.querySelector('[role=dialog] .semester-list')?.innerText.includes('示例')"),'example term');
    const term=await read("document.querySelector('[role=dialog] .semester-list').innerText");
    assert.doesNotMatch(term,/第\s*9\s*(?:教学)?周|本周|当前周/);await capture('04-example-term');
    fs.writeFileSync(path.join(dir,'calendar-ui.json'),JSON.stringify({app:entry,shots,term},null,2));
  } finally {ws.close();}
}
run().catch(e=>{console.error(e);process.exit(1);});
