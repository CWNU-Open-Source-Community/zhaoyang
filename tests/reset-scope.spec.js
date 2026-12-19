import {test,expect} from '@playwright/test';
import {catalogue,feed,isolate,tab} from './notice-fixtures.js';

const timetable = {
  schemaVersion:1, source:'cwnu-jwxt', accountKey:'fixture-only', importedAt:1793577600000,currentWeek:1,
  semester:{id:'test',name:'测试学期',startDate:'2026-11-30',endDate:'2026-12-27',weekCount:4},
  courses:[{id:'lab',name:'测试课程',code:'',published:true,credits:1,teachers:[],state:'ARRANGED'}],
  units:[{index:1,startTime:'08:00',endTime:'08:45'}],
  sessions:[{id:'lab1',courseId:'lab',groupId:'',date:'2026-12-18',week:3,weekday:5,startUnit:1,endUnit:1,startTime:'08:00',endTime:'08:45',room:'测试教室',teachers:[],kind:'LAB'}],
};
const learning = {schemaVersion:1,source:'chaoxing',accountKey:'fixture-only',collectedAt:'2026-11-02T10:00:00Z',courses:[{id:'course',classId:'class',name:'测试作业课程',complete:true,tasks:[]}]};
const campus = {state:'connected',student:{displayName:'合成账户'},capabilities:{qr:false},sessionAvailable:true};

for (const native of [false,true]) {
  test((native?'Android bridge':'web')+' reset confirms its scope and preserves imported data',async({page,context,baseURL})=>{
    const destructive=[];page.on('request',r=>{if(/disconnect|clearTimetable|clearLearning/i.test(r.url()))destructive.push(r.url());});
    await isolate(context,baseURL);await page.route('**/api/campus/status',r=>r.fulfill({json:campus}));
    await page.addInitScript(({native,timetable,learning,campus,catalogue,snapshot})=>{
      if(!localStorage.getItem('seeded')){
        localStorage.setItem('cwnu-campus-demo-v1',JSON.stringify({version:1,saved:['notice'],appearance:{fontScale:1.16,lineSpacing:'spacious'},noticeReminder:false}));
        localStorage.setItem('cwnu-notices-college-v1','sample');
        localStorage.setItem('cwnu-timetable-v1',JSON.stringify({snapshot:timetable,mode:'imported',hidden:[]}));
        localStorage.setItem('cwnu-learning-v1',JSON.stringify({snapshot:learning,courseCollectedAt:{}}));
        localStorage.setItem('seeded','1');
      }
      if(!native)return;
      window.bridgeCalls=[];window.ChaoyangNative={postMessage:raw=>{
        const {method,id}=JSON.parse(raw);window.bridgeCalls.push(method);
        const result=method==='getNoticeSources'?catalogue:method==='getNotices'?snapshot:{campus,learning,timetable};
        queueMicrotask(()=>window.__chaoyangNativeReceive({id,ok:true,result}));
      }};
    },{native,timetable,learning,campus,catalogue,snapshot:feed()});
    await page.goto('/');const label=native?'重置偏好设置':'重置体验数据';
    const open=async()=>{await tab(page,'我的');await page.getByRole('button',{name:'隐私与数据'}).click();await page.getByRole('button',{name:label}).click();return page.getByRole('dialog',{name:label});};
    const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('cwnu-campus-demo-v1')));
    let dialog=await open();await expect(dialog).toContainText('字号、行距和提醒恢复默认');await expect(dialog).toContainText('保留已选择的公告学院');
    for(const action of ['保留当前数据','关闭',native?'系统返回':'Escape']){
      if(action==='系统返回') await page.evaluate(()=>window.__chaoyangHandleBack());else if(action==='Escape')await page.keyboard.press('Escape');else await dialog.getByRole('button',{name:action}).click();
      await expect(dialog).toHaveCount(0);expect((await stored()).saved).toEqual(['notice']);expect((await stored()).appearance.fontScale).toBe(1.16);
      dialog=await open();
    }
    await dialog.getByRole('button',{name:'恢复初始状态'}).click();await expect(page.getByText(native?'偏好设置已重置':'体验数据已重置')).toBeVisible();
    expect(destructive).toEqual([]);if(native)expect(await page.evaluate(()=>window.bridgeCalls.filter(x=>/clear|disconnect|logout/i.test(x)))).toEqual([]);
    await page.reload();await tab(page,'我的');await expect(page.getByText('测试学期 · 本机课表')).toBeVisible();await expect(page.getByText('所选 1 门课程 · 本机作业')).toBeVisible();await expect(page.getByText('合成账户',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'个性化'}).click();await expect(page.getByRole('radio',{name:/标准/})).toBeChecked();await expect(page.getByRole('radio',{name:/紧凑/})).toBeChecked();
    expect((await stored()).saved).toEqual([]);expect((await stored()).noticeReminder).toBe(true);expect(await page.evaluate(()=>localStorage.getItem('cwnu-notices-college-v1'))).toBe('sample');
  });
}
