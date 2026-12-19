// Compare two production dist/ directories using only a loopback static server.
// Usage: node scripts/measure-reading-font.mjs ../before/dist ./dist [test runs]
import {createServer} from 'node:http';
import {readFile, stat} from 'node:fs/promises';
import {extname, resolve, sep} from 'node:path';
import {chromium} from '@playwright/test';

const [before, after, count='3'] = process.argv.slice(2);
if (!before || !after || !/^[1-9]$/.test(count)) throw Error('Expected two dist directories and 1–9 runs');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml'};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
try {
  for(const [version, root] of [['before',resolve(before)],['after',resolve(after)]]) {
    const server=createServer(async(req,res)=>{
      try {
        const pathname=new URL(req.url,'http://127.0.0.1').pathname;
        if(pathname.startsWith('/api/')){
          res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
          res.end(JSON.stringify({state:'disconnected',items:[],sources:[]}));return;
        }
        const file=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
        if(!file.startsWith(root+sep) || !(await stat(file)).isFile()) throw Error('Not found');
        res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream',
          'Cache-Control':file.endsWith('.woff2')?'public,max-age=31536000':'no-cache'});
        res.end(await readFile(file));
      }catch{res.writeHead(404);res.end();}
    });
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    try {
      for(const width of [360,1280]) for(let trial=1;trial<=Number(count);trial++){
        const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width,height:width===360?740:900}});
        try {
          const page=await ctx.newPage();
          await page.addInitScript(()=>{
            // Poll the actual rendered page (not DOMContentLoaded, which can precede React).
            window.readingSample=new Promise(done=>{
              function check(){
                const title=document.querySelector('main h1');
                if(!title?.getBoundingClientRect().height){requestAnimationFrame(check);return;}
                const bodyMs=performance.now();
                document.fonts.ready.then(()=>done({bodyMs,readyMs:performance.now()}));
              }requestAnimationFrame(check);
            });
          });
          for(const cache of ['cold','warm']){
            await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'domcontentloaded'});
            const result=await page.evaluate(async()=>{
              const timing=await window.readingSample;
              const fonts=performance.getEntriesByType('resource').filter(r=>new URL(r.name).pathname.endsWith('.woff2'));
              return {...timing,bytes:fonts.reduce((n,r)=>n+r.transferSize,0),files:fonts.map(r=>new URL(r.name).pathname)};
            });
            console.log(JSON.stringify({version,width,trial,cache,...result}));
          }
        }finally{await ctx.close();}
      }
    }finally{await new Promise(r=>server.close(r));}
  }
}finally{await browser.close();}
