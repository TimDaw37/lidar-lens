// Time limits (3 Dec 2026): with the LiDAR relay and the shared tile cache both hanging (never answering), the service worker must give
// up on them and draw the lens from the Environment Agency directly; the live worker before this change waited for ever.
// Usage (from tests/): node time-limits.test.mjs <site URL> [dist folder]   (with a dist folder its index.html, assets/ and live-sw.js are used)
import {chromium} from 'playwright';import fs from 'node:fs';import path from 'node:path';
const BASE=(process.argv[2]||'').replace(/\/?$/,'/');if(!/^https?:/.test(BASE)){console.error('give the site URL');process.exit(2)}
const DIST=process.argv[3]?path.resolve(process.argv[3]):null,HOST=new URL(BASE).hostname;let pass=0,fail=0;const ok=(n,c,i='')=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(i?' '+i:''))};
const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],proxy:process.env.HTTPS_PROXY?{server:process.env.HTTPS_PROXY}:undefined});
const ctx=await b.newContext({viewport:{width:1000,height:700},serviceWorkers:'allow'});const seen={relay:0,tc:0,ea:0};
await ctx.route(()=>true,async r=>{const u=new URL(r.request().url());
  if(/relay/.test(u.hostname)){seen.relay++;return}                                   // never answered
  if(u.hostname===HOST&&u.pathname.startsWith('/tc/')){seen.tc++;return}              // never answered
  if(u.hostname==='environment.data.gov.uk')seen.ea++;
  if(DIST&&u.hostname===HOST){let f=null;if(u.pathname==='/'||u.pathname==='/index.html')f='index.html';else if(u.pathname==='/live-sw.js')f='live-sw.js';
    else if(u.pathname.startsWith('/assets/')&&fs.existsSync(DIST+u.pathname))f=u.pathname.slice(1);
    if(f)return r.fulfill({status:200,headers:{'content-type':f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript','cache-control':'no-store'},body:fs.readFileSync(path.join(DIST,f))})}
  return r.continue()});
const p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto(BASE+'#c=51.3580%2C-1.9560%2C15&l=51.3580%2C-1.9560',{waitUntil:'load'});await p.waitForTimeout(3000);await p.reload({waitUntil:'load'});
const blocks=()=>p.evaluate(async()=>{let n=0;for(const k of await caches.keys())if(/blocks/.test(k))n+=(await (await caches.open(k)).keys()).length;return n});
const t0=Date.now();let n=0;while(Date.now()-t0<75000&&!(n=await blocks()))await p.waitForTimeout(2500);
ok('relay and shared cache hanging: LiDAR blocks still arrive from the EA directly',n>0,JSON.stringify({s:Math.round((Date.now()-t0)/1000),blocks:n,...seen}));
ok('no JS errors',!errs.length,errs.slice(0,2).join(' | '));
await b.close();console.log(pass+' passed, '+fail+' failed');process.exit(fail?1:0);
