// Far horizon: the module stays unloaded until the button in View from here is pressed, then a
// synthetic coarse-tile set produces a known visible hill and a known hidden one. Phone width
// keeps the names list on screen (the prototype hid it) and does not scroll sideways.
// Usage (from tests/): node farhorizon.test.mjs <site URL> <dist folder>
import {chromium} from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import os from 'node:os';

const BASE=(process.argv[2]||'').replace(/\/?$/,'/');
const DIST=path.resolve(process.argv[3]||'');
if(!/^https?:/.test(BASE)||!fs.existsSync(DIST)){console.error('usage: node farhorizon.test.mjs <site URL> <dist>');process.exit(2)}
let pass=0,fail=0;const ok=(n,c,i='')=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(i?' '+i:''))};

const LAT=51.38136,LON=-1.88388;
function world(lat,lon,z=10){
  const n=256*(1<<z),s=Math.sin(lat*Math.PI/180);
  const x=(lon+180)/360*n,y=(0.5-Math.log((1+s)/(1-s))/(4*Math.PI))*n;
  return {x,y,tx:Math.floor(x/256),ty:Math.floor(y/256)};
}
function paint(tiles,lat,lon,h,rad=2){
  const w=world(lat,lon),key=w.tx+'/'+w.ty;
  let a=tiles.get(key);if(!a){a=new Int16Array(256*256);tiles.set(key,a)}
  const i0=Math.round(w.x-w.tx*256),j0=Math.round(w.y-w.ty*256);
  for(let dj=-rad;dj<=rad;dj++)for(let di=-rad;di<=rad;di++){
    const i=i0+di,j=j0+dj;if(i<0||j<0||i>255||j>255)continue;a[j*256+i]=h}
}
const tiles=new Map();
// a plain at 100 m under the viewpoint, a 500 m hill 16 km north, and a 40 m hill behind a 300 m wall
paint(tiles,LAT,LON,100,8);
// south: a high hill with nothing in front of it. north: a low hill behind a wall on the same bearing.
const south=LAT-16/111.13,wall=LAT+6/111.13,hidden=LAT+14/111.13;
paint(tiles,south,LON,500,3);
paint(tiles,wall,LON,300,8);
paint(tiles,hidden,LON,40,2);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fh-'));
const ids=[];
for(const [id,a] of tiles){
  const [tx,ty]=id.split('/');
  fs.mkdirSync(path.join(dir,'10',tx),{recursive:true});
  fs.writeFileSync(path.join(dir,'10',tx,ty+'.i16.gz'),zlib.gzipSync(Buffer.from(a.buffer,a.byteOffset,a.byteLength)));
  ids.push(id)}
const names=[
  {i:0,n:'Test Peak',lat:+south.toFixed(5),lon:LON,k:'h',x:0},
  {i:1,n:'Test Hidden',lat:+hidden.toFixed(5),lon:LON,k:'l',x:0}];
fs.writeFileSync(path.join(dir,'names.json'),JSON.stringify(names));
fs.writeFileSync(path.join(dir,'index.json'),JSON.stringify({encoding:'i16gz',quantM:1,outerM:200000,z:10,outerZ:9,tiles:{'10':ids,'9':[]},credit:'synthetic'}));

const mime=f=>f.endsWith('.html')?'text/html; charset=utf-8':f.endsWith('.css')?'text/css':f.endsWith('.json')?'application/json':f.endsWith('.gz')?'application/gzip':f.endsWith('.png')?'image/png':f.endsWith('.svg')?'image/svg+xml':f.endsWith('.webmanifest')?'application/manifest+json':'text/javascript; charset=utf-8';
async function openAt(viewport){
  const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const ctx=await b.newContext({viewport});
  const hits=[];
  await ctx.route(u=>u.href.startsWith(BASE),async r=>{
    const u=new URL(r.request().url());hits.push(u.pathname);
    let f=null;
    if(u.pathname==='/'||u.pathname==='/index.html')f=path.join(DIST,'index.html');
    else if(u.pathname.startsWith('/assets/')&&fs.existsSync(path.join(DIST,u.pathname.slice(1))))f=path.join(DIST,u.pathname.slice(1));
    else if(u.pathname.startsWith('/far/')){const rel=u.pathname.slice(5);const local=path.join(dir,rel);if(fs.existsSync(local))f=local}
    else if(/^\/[\w.-]+\.(webmanifest|png|ico|svg|json)$/.test(u.pathname)&&fs.existsSync(path.join(DIST,u.pathname.slice(1))))f=path.join(DIST,u.pathname.slice(1));
    if(!f)return r.continue();
    return r.fulfill({status:200,headers:{'content-type':mime(f)},body:fs.readFileSync(f)})});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  return {b,p,errs,hits};
}
async function toFar(p){
  await p.goto(BASE+'#c='+LAT+'%2C'+LON+'%2C14',{waitUntil:'load'});
  await p.waitForFunction(()=>window.__viewshed&&document.getElementById('loading').hidden,null,{timeout:60000});
  await p.evaluate(ll=>window.__viewshed.run(ll),[LAT,LON]);
  await p.waitForFunction(()=>window.__viewshed.state()&&!document.getElementById('vfh').hidden,null,{timeout:30000});
}

{const {b,p,errs,hits}=await openAt({width:1280,height:800});
  await toFar(p);
  ok('module not requested before the button',!hits.some(h=>/farhorizon/.test(h)),hits.filter(h=>/far/.test(h)).join(' '));
  ok('Far horizon button is in View from here',await p.evaluate(()=>!!document.getElementById('vfhfar')));
  await p.click('#vfhfar');
  await p.waitForFunction(()=>document.getElementById('fhbox')&&!document.getElementById('fhbox').hidden,null,{timeout:10000});
  await p.waitForFunction(()=>/Test Peak/.test(document.getElementById('fhlist').textContent),null,{timeout:30000});
  const row=await p.evaluate(()=>{const rows=[...document.querySelectorAll('#fhlist tr')].map(r=>r.innerText.replace(/\s+/g,' '));
    return {rows,sum:document.getElementById('fhsum').textContent,w:document.getElementById('fhpano').width,list:document.getElementById('fhlist').getBoundingClientRect().height}});
  const peak=row.rows.find(r=>r.startsWith('Test Peak'))||'';
  const hid=row.rows.find(r=>r.startsWith('Test Hidden'))||'';
  ok('high hill to the south is visible',/visible/.test(peak),peak);
  ok('hill behind the wall is hidden',/hidden/.test(hid),hid);
  ok('panorama was drawn',row.w>100);
  ok('names list is on screen',row.list>40);
  ok('status reports tiles and not a failure',/tiles/.test(row.sum)&&!/Could not/.test(row.sum),row.sum);
  ok('no JS errors',!errs.length,errs.join(' | '));
  await p.screenshot({path:'/tmp/fh-desktop.png'});
  await b.close()}

{const {b,p,errs}=await openAt({width:390,height:844});
  await toFar(p);
  await p.click('#vfhfar');
  await p.waitForFunction(()=>/Test Peak/.test(document.getElementById('fhlist')?document.getElementById('fhlist').textContent:''),null,{timeout:30000});
  const lay=await p.evaluate(()=>{const list=document.getElementById('fhlist').getBoundingClientRect(),pano=document.getElementById('fhpano').getBoundingClientRect(),box=document.getElementById('fhbox').getBoundingClientRect();
    const btns=[...document.querySelectorAll('#fhbox button')].map(b=>b.getBoundingClientRect().height);
    return {listH:list.height,listW:list.width,panoH:pano.height,boxTop:box.top,scroll:document.documentElement.scrollWidth,vw:innerWidth,minBtn:Math.min(...btns)}});
  ok('phone: names list is shown, not dropped',lay.listH>80&&lay.listW>200,JSON.stringify(lay));
  ok('phone: panorama has a usable height',lay.panoH>=150,JSON.stringify(lay));
  ok('phone: panel fills the width and the page does not scroll sideways',lay.scroll<=lay.vw+1,JSON.stringify(lay));
  ok('phone: buttons are at least 40 px',lay.minBtn>=40,JSON.stringify(lay));
  ok('phone: no JS errors',!errs.length,errs.join(' | '));
  await p.screenshot({path:'/tmp/fh-phone.png'});
  await b.close()}

fs.rmSync(dir,{recursive:true,force:true});
console.log(pass+'/'+(pass+fail));process.exit(fail?1:0);
