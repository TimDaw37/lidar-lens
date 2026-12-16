// Wiltshire catch-up: a build of configs/wiltshire.js against the live tiles.
// Usage (from tests/): node wiltshire-catchup.test.mjs <site URL> <dist folder>
// Checks the six presets, Combined VAT as the opening view, a usable search box on a short phone
// viewport (the in-app browser fix), and that Field mode lifts the loading chip above the sheet.
import {openSite} from './open.mjs';
const BASE=(process.argv[2]||'').replace(/\/?$/,'/');if(!/^https?:/.test(BASE)){console.error('give the site URL');process.exit(2)}
const DIST=process.argv[3];if(!DIST){console.error('give the dist folder');process.exit(2)}
let pass=0,fail=0;const ok=(n,c,i='')=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(i?' '+i:''))};
const SH='#c=51.1789%2C-1.8262%2C16&l=51.1789%2C-1.8262';
{const {b,p,errs,open}=await openSite(BASE,DIST,{width:1280,height:800});
  await open(SH);
  const presets=await p.evaluate(()=>{const b=[...document.querySelectorAll('#presets button')];
    return {names:b.map(x=>x.textContent),on:b.filter(x=>x.classList.contains('on')).map(x=>x.textContent),mode:document.getElementById('mode').value,
      about:document.getElementById('about').textContent,title:document.title}});
  ok('six preset buttons',presets.names.join('|')==='Combined VAT|Overview|Earthworks|Low sun|Banks and hollows|Hillshade',presets.names.join('|'));
  ok('opens on Combined VAT',presets.mode==='10'&&presets.on.join('|')==='Combined VAT',presets.mode+' on='+presets.on.join('|'));
  ok('page title is the Wiltshire lens',/Wiltshire/.test(presets.title)&&!/live TEST/.test(presets.title),presets.title);
  ok('about names the renderer',/Renderer:/.test(presets.about));
  ok('lens has a height at Stonehenge',await p.evaluate(()=>{const s=window.__lens.lensState();return s&&document.getElementById('loading').hidden}));
  await p.click('#presets button[data-preset=overview]');await p.waitForTimeout(400);
  ok('Overview preset switches off Combined VAT',await p.evaluate(()=>document.getElementById('mode').value==='1'&&document.querySelector('#presets button[data-preset=overview]').classList.contains('on')));
  ok('no JS errors',!errs.length,errs[0]||'');
  await b.close()}
{const {b,p,errs,open}=await openSite(BASE,DIST,{width:390,height:420},{isMobile:true,hasTouch:true,deviceScaleFactor:2});
  await open(SH);
  const w=await p.evaluate(()=>{const q=document.getElementById('gotoq').getBoundingClientRect();return {w:q.width,vw:innerWidth}});
  ok('short phone viewport: search box stays wide',w.w>200&&w.w>w.vw*0.45,Math.round(w.w)+' of '+w.vw);
  ok('no JS errors on the short viewport',!errs.length,errs[0]||'');
  await b.close()}
{const {b,p,errs,open}=await openSite(BASE,DIST,{width:390,height:844},{isMobile:true,hasTouch:true,deviceScaleFactor:2});
  await open(SH+'&ui=field');
  await p.waitForFunction(()=>document.body.classList.contains('field'),null,{timeout:15000}).catch(()=>{});
  const chip=await p.evaluate(()=>{const css=document.getElementById('fieldcss')?document.getElementById('fieldcss').textContent:'';
    const e=document.getElementById('loading'),cs=getComputedStyle(e);
    const rule=css.includes('body.field #loading')&&css.includes('--fldh')&&css.includes('font-size:17px');
    return {field:document.body.classList.contains('field'),rule,position:cs.position,font:parseFloat(cs.fontSize),bottom:parseFloat(cs.bottom)};});
  ok('field mode is on',chip.field);
  ok('loading chip is lifted above the Field sheet',chip.rule&&chip.position==='fixed'&&chip.font>=16&&chip.bottom>100,JSON.stringify(chip));
  ok('no JS errors in field mode',!errs.length,errs[0]||'');
  await b.close()}
console.log(pass+'/'+(pass+fail));process.exit(fail?1:0);
