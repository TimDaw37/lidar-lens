// Wiltshire red–cyan 3D: the live anaglyph on the map, against the live tiles.
// Usage (from tests/): node anaglyph.test.mjs <site URL> <dist folder>
// Red lens on the left eye, cyan on the right. A raised mound comes forward: cyan fringe on its left
// edge, red fringe on its right edge. Invert depth swaps that.
import {openSite} from './open.mjs';
import fs from 'node:fs';
const BASE=(process.argv[2]||'').replace(/\/?$/,'/');if(!/^https?:/.test(BASE)){console.error('give the site URL');process.exit(2)}
const DIST=process.argv[3];if(!DIST){console.error('give the dist folder');process.exit(2)}
let pass=0,fail=0;const ok=(n,c,i='')=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(i?' '+i:''))};
const SILB='#c=51.41560%2C-1.85740%2C17&l=51.41560%2C-1.85740&mode=10';
// How far the red image sits to the right of the cyan image, in pixels, from the horizontal strip
// through the middle of the lens. Positive means red is to the right (mounds come forward with the
// red lens on the left eye). vert is the same measurement down the middle; it should stay near 0.
async function centres(p){return p.evaluate(()=>{try{
  const cv=document.getElementById('gl'),gl=cv.getContext('webgl2',{preserveDrawingBuffer:true}),c2=gl?null:cv.getContext('2d');
  if(!gl&&!c2)return {err:'no context'};
  const lr=document.getElementById('lens').getBoundingClientRect(),cr=cv.getBoundingClientRect();
  const s=cv.width/cr.width,x0=Math.max(0,Math.floor((lr.left-cr.left)*s)),y0=Math.max(0,Math.floor((lr.top-cr.top)*s));
  const w=Math.max(1,Math.min(cv.width-x0,Math.floor(lr.width*s))),h=Math.max(1,Math.min(cv.height-y0,Math.floor(lr.height*s)));
  let pix;
  if(gl){pix=new Uint8Array(w*h*4);gl.readPixels(x0,cv.height-y0-h,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pix)}
  else pix=c2.getImageData(x0,y0,w,h).data;
  const lag=(horiz)=>{const n=horiz?w:h,m=horiz?h:w,mid=Math.floor(m/2),a0=Math.max(0,mid-8),a1=Math.min(m-1,mid+8);
    const A=new Float64Array(n),B=new Float64Array(n);let c=0;
    for(let a=a0;a<=a1;a++)for(let i=0;i<n;i++){const o=horiz?((a*w+i)*4):((i*w+a)*4);if(pix[o+3]<200)continue;A[i]+=pix[o];B[i]+=pix[o+1];c++}
    if(c<50)return null;let ma=0,mb=0;for(let i=0;i<n;i++){ma+=A[i];mb+=B[i]}ma/=n;mb/=n;
    let best=-1e99,at=0;const lim=Math.min(48,Math.floor(n/5));
    for(let L=-lim;L<=lim;L++){let s=0,k=0;for(let i=0;i<n;i++){const j=i+L;if(j<0||j>=n)continue;s+=(A[i]-ma)*(B[j]-mb);k++}if(k>n*0.6&&s>best){best=s;at=L}}
    return -at};
  const cx=w/2,cy=h/2,rad=Math.min(w,h)*0.42,radIn=rad*0.28;let n=0,fr=0,rd=0,lR=0,lC=0,rR=0,rC=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const d2=(x-cx)*(x-cx)+(y-cy)*(y-cy);if(d2>rad*rad)continue;const o=(y*w+x)*4;if(pix[o+3]<200)continue;n++;rd+=Math.abs(pix[o]-pix[o+1])+Math.abs(pix[o]-pix[o+2]);if(Math.abs(pix[o]-pix[o+1])>18)fr++;
    if(d2<radIn*radIn)continue;const red=pix[o]>pix[o+1]+25&&pix[o]>pix[o+2]+10,cyn=pix[o+1]>pix[o]+25&&pix[o+2]>pix[o]+10;
    if(x<cx){if(red)lR++;else if(cyn)lC++}else if(red)rR++;else if(cyn)rC++}
  const dx=lag(true),dy=lag(false);
  if(dx==null)return {err:'empty',n};
  return {dx,dy:dy==null?0:dy,fringe:n?fr/n:0,split:n?rd/n:0,n,lR,lC,rR,rC,ref:window.__lens.anaglyph()};
}catch(e){return {err:String(e&&e.stack||e)}}})}
const {b,p,errs,open}=await openSite(BASE,DIST,{width:1280,height:800});
p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await open(SILB);
const intro=await p.evaluate(()=>({
  title:document.title,
  links:[...document.querySelectorAll('#titlebox .xlinks a')].map(a=>a.textContent),
  ana:!!document.getElementById('ana'),
  hint:document.getElementById('anahint')&&document.getElementById('anahint').textContent,
  setHidden:document.getElementById('anaset').hidden,
  on:window.__lens.anaglyph(),
  kind:window.__lens.renderer(),
  mode:document.getElementById('mode').value}));
ok('page is the Wiltshire lens',/Wiltshire/.test(intro.title),intro.title);
ok('link to the main lens says Great Britain',intro.links.includes('LiDAR Lens Great Britain')&&!intro.links.some(t=>/LiDAR Lens England/.test(t)),intro.links.join(' | '));
ok('red–cyan control is on the Wiltshire lens',intro.ana&&intro.hint==='Red lens on left eye.'&&intro.setHidden&&intro.on.enabled&&!intro.on.on&&!intro.on.invert);
ok('opens in Combined VAT on WebGL',intro.mode==='10'&&/WebGL2/.test(intro.kind),intro.kind+' mode '+intro.mode);
const off=await centres(p);
ok('plain VAT has no red/cyan split',off.split<8,'mean channel split '+((off.split)||0).toFixed(1));
await p.check('#ana');await p.waitForTimeout(400);
const mid=await centres(p);
const ui=await p.evaluate(()=>({hidden:document.getElementById('anaset').hidden,hint:document.getElementById('anahint').textContent,name:document.getElementById('adv').textContent,on:window.__lens.anaglyph()}));
ok('turning it on shows the depth slider and the lens reminder',!ui.hidden&&ui.hint==='Red lens on left eye.'&&ui.name==='Medium'&&ui.on.on&&ui.on.ref>50,JSON.stringify(ui.on));
const fmt=o=>o&&o.lC!=null?('left cyan/red '+o.lC+'/'+o.lR+' right red/cyan '+o.rR+'/'+o.rC+' dy '+((o.dy||0).toFixed(2))+' fringe '+(100*(o.fringe||0)).toFixed(1)+'%'):JSON.stringify(o);
const forward=o=>!!o&&o.lC>o.lR*1.15&&o.rR>o.rC*1.15;
const reversed=o=>!!o&&o.lR>o.lC*1.15&&o.rC>o.rR*1.15;
ok('Silbury pops forward: cyan fringe on the left, red on the right',forward(mid),fmt(mid));
ok('the shift is horizontal',!!mid&&Math.abs(mid.dy)<3,fmt(mid));
ok('red/cyan fringes appear',!!mid&&mid.fringe>0.01&&mid.split>off.split+4,fmt(mid));
await p.check('#ainv');await p.waitForTimeout(400);
const inv=await centres(p);
ok('Invert depth is off by default and swaps the fringes when ticked',reversed(inv)&&inv.ref&&inv.ref.invert===true,fmt(inv));
await p.uncheck('#ainv');await p.waitForTimeout(400);
ok('unticking Invert depth restores cyan on the left',forward(await centres(p)));
const setDepth=async v=>{await p.evaluate(v=>{const e=document.getElementById('ad');e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}))},v);await p.waitForTimeout(500)};
await setDepth(0.5);const low=await centres(p);
await setDepth(4);const strong=await centres(p);
ok('3D depth keeps the mound coming forward',forward(strong)&&!!low&&low.split>8&&strong.split+1>=low.split,'low '+fmt(low)+' strong '+fmt(strong));
ok('strong reads as Strong',await p.evaluate(()=>document.getElementById('adv').textContent)==='Strong');
await setDepth(2);
await p.evaluate(()=>{const e=document.getElementById('ls');e.value='560';e.dispatchEvent(new Event('input',{bubbles:true}))});
await p.waitForTimeout(500);
fs.mkdirSync('/opt/cursor/artifacts',{recursive:true});
await p.screenshot({path:'/opt/cursor/artifacts/wiltshire-anaglyph-silbury.png'});
const lens=await p.evaluate(()=>{const r=document.getElementById('lens').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}});
await p.screenshot({path:'/opt/cursor/artifacts/wiltshire-anaglyph-silbury-lens.png',clip:lens});
await p.evaluate(()=>window.__lens.saveHashSoon());await p.waitForTimeout(500);
const url=p.url();
ok('share link keeps red–cyan on and the depth',/an=1/.test(url)&&/ad=2/.test(url)&&!/(^|&)ai=/.test(url.split('#')[1]||''),url.split('#')[1]||'');
await open(url.slice(url.indexOf('#')));
ok('share link round trip',await p.evaluate(()=>{const a=window.__lens.anaglyph();return a.on&&a.depth===2&&!a.invert&&document.getElementById('anahint').textContent==='Red lens on left eye.'}));
await p.evaluate(()=>{const e=document.getElementById('mode');e.value='0';e.dispatchEvent(new Event('change',{bubbles:true}))});await p.waitForTimeout(1500);
const hs=await centres(p);
ok('hillshade keeps the red–cyan picture',!!hs&&hs.split>15&&hs.fringe>0.05&&Math.abs(hs.dy)<2,fmt(hs));
await p.uncheck('#ana');await p.waitForTimeout(300);
const back=await centres(p);
ok('turning it off restores the plain picture',back&&back.split<8&&await p.evaluate(()=>document.getElementById('anaset').hidden),'split '+((back&&back.split)||0).toFixed(1));
ok('no JS errors',!errs.length,errs.join(' | ').slice(0,400));
await b.close();
{const cpu=await openSite(BASE,DIST,{width:1100,height:760});
  cpu.p.on('console',m=>{if(m.type()==='error')cpu.errs.push(m.text())});
  await cpu.open('?renderer=cpu'+SILB);
  const kind=await cpu.p.evaluate(()=>window.__lens.renderer());
  await cpu.p.check('#ana');await cpu.p.waitForTimeout(800);
  const c=await centres(cpu.p);
  ok('CPU fallback draws the anaglyph with the same sign',/Canvas/.test(kind)&&forward(c),'kind '+kind+' '+fmt(c));
  ok('CPU fallback has no JS errors',!cpu.errs.length,cpu.errs.join(' | ').slice(0,400));
  await cpu.b.close()}
console.log(pass+'/'+(pass+fail));process.exit(fail?1:0);
