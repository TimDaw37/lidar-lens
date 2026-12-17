// LiDAR Lens: field mode. A stripped-down screen for taking out when looking for a monument: three views (hillshade,
// Combined VAT, the old OS map), a big What is it? button, a target you are looking for (tap the map or search for it),
// your GPS position, and the distance and direction from you to the target in large text, kept in view together.
// Field / Research is a flip-flop switch, remembered on the device (localStorage) and carried in links (ui=field, tgt=).
// Built as a separate deferred script (assets/field.<hash>.js), so research mode is unchanged.
(function(){
const LZ=window.__lens;if(!LZ||!LZ.map||!LZ.S)return;
const map=LZ.map,S=LZ.S,$=id=>document.getElementById(id),KEY='lidarlens.field.v1',D2R=Math.PI/180;
const load=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'{}')||{}}catch(e){return {}}};
const store=o=>{try{localStorage.setItem(KEY,JSON.stringify(Object.assign(load(),o)))}catch(e){}};
const histIds=[...($('hist')?$('hist').options:[])].map(o=>o.value).filter(Boolean);
const VIEWS={hs:{label:'Hillshade',title:'Hillshade (single sun), the LiDAR over the whole screen',mode:0},
  vat:{label:'VAT',title:'Combined VAT (Kokalj and Somrak), the LiDAR over the whole screen',mode:10},
  old:{label:'Old map',title:'The old Ordnance Survey map (six-inch, 1888–1913) over the aerial photo',old:true}};
VIEWS.air={label:'Aerial',title:'The aerial photo on its own, with no LiDAR over it: good for finding your way',air:true};
if(!histIds.length)delete VIEWS.old;
const PTS=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];

const CSS=
'body.field #panel,body.field #toggle,body.field #modes,body.field #where,body.field #prof,body.field #mcard,body.field #vfh,body.field #titlebox h1,body.field #titlebox .sub,body.field #titlebox .xlinks,'+
'body.field #myloc,body.field #gps,body.field #goto button[type=submit],body.field .leaflet-control-layers,body.field #lens .g,body.field #lens .h,body.field #fieldgo{display:none!important}'+
'body.field.fold #lens,body.field.fold #gl{display:none!important}'+
'body.field #lens{display:none!important}'+   // the LiDAR is full screen in field mode; the (invisible) lens disc sits on the target and must not widen the page
'body.field .mbox,body.field .mpin{display:none!important}'+   // Wiltshire's 3D-model boxes and pins would swallow a tap meant to set the target
'body.field #titlebox{width:min(460px,calc(100vw - 20px))!important;box-sizing:border-box;padding:8px;border-radius:12px}'+
'body.field #goto{display:flex!important;flex-wrap:wrap;gap:8px;align-items:stretch;margin:0;width:100%}'+
'body.field #gotoq{flex:1 1 160px;min-width:160px;width:auto!important;font-size:18px!important;min-height:56px!important;height:56px;box-sizing:border-box;padding:0 12px!important;border:2px solid #111!important;border-radius:10px!important;background:#fff;color:#111}'+
'body.field #gores{font-size:17px}body.field #gores>div{min-height:48px;display:flex;align-items:center;padding:4px 6px;border-bottom:1px solid #ddd}'+
'body.field #card{font-size:16px}body.field #card .x{display:flex;align-items:center;justify-content:center;width:56px;height:56px;font-size:34px;top:0;right:0}'+
'#fieldsw{display:inline-flex;border:2px solid #111;border-radius:10px;overflow:hidden;flex:none;background:#fff}'+
'#fieldsw button{margin:0;width:auto;min-width:70px;padding:0 10px;border:0;border-radius:0;background:#fff;color:#111;font:700 15px system-ui,sans-serif;cursor:pointer;min-height:40px}'+
'#fieldsw button[aria-pressed=true]{background:#111;color:#fff}'+
'body.field #fieldsw button{min-height:52px;font-size:16px;min-width:76px}'+
'@media (max-width:700px){#fld{padding:8px 8px calc(8px + env(safe-area-inset-bottom))}#fld .row,#fldgps,#fldcmp{margin-top:6px!important}#fld .row{gap:6px}#fldread{min-height:56px}}'+
'#fldbig{flex-wrap:wrap;row-gap:0}#fld #fldbig.lite{font-size:24px}'+
'#fld #fldbig.tight{font-size:28px;gap:6px}#fld #fldbig.tight #fldarr{width:30px;height:30px}'+
'#fldbig.nodeg #flddir small{display:none}@media (max-width:440px){#fldbig{font-size:34px}#fld #fldclr{min-width:92px;padding:0 10px}}'+
'@media (max-width:390px){#flddir small{display:none}#fldbig{font-size:32px;gap:8px}#fldbig small{font-size:18px}#fldarr{width:34px;height:34px}#fld #fldclr{min-width:84px;padding:0 8px}#fld button{font-size:16px;padding:0 4px;white-space:nowrap}#fld .row button svg,#fld .ico{display:none}#fld #fldviews{gap:5px}#fld #fldviews button{font-size:15px;padding:0 2px;min-height:50px}}'+
'body.field #fieldsw{flex:0 0 auto!important}body.field #goto #fieldsw button{position:static!important;top:auto!important;height:auto!important;min-height:52px!important;border-radius:0!important;padding:0 10px!important;font-size:16px!important}'+
'.ph #fieldsw{margin-left:auto;margin-right:8px}.ph h1{margin-right:12px!important;white-space:nowrap}.ph #fieldsw button{min-width:60px}'+   // a clear gap after "Controls" whatever the font
'#fieldgo{display:none;position:absolute;z-index:1001;right:var(--fgright,10px);top:var(--fgtop,100px)}#fieldgo #fieldsw{box-shadow:0 2px 6px rgba(0,0,0,.4)}#fieldgo #fieldsw button{min-height:48px}'+
'@media (max-width:700px),(max-height:500px) and (pointer:coarse){#fieldgo{display:block}}'+
'#fld{position:absolute;z-index:1500;left:0;right:0;bottom:0;padding:10px 10px calc(10px + env(safe-area-inset-bottom));box-sizing:border-box;background:rgba(17,17,17,.95);color:#fff;font:16px system-ui,sans-serif;border-radius:14px 14px 0 0;box-shadow:0 -2px 12px rgba(0,0,0,.5)}'+
'#fld[hidden]{display:none}'+
'@media (min-width:701px){#fld{left:10px;right:auto;bottom:10px;width:440px;border-radius:14px}}'+
'#fld .row{display:flex;gap:8px;margin-top:8px}#fld button{flex:1;margin:0;width:auto;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:56px;font:700 18px system-ui,sans-serif;border:2px solid #fff;border-radius:10px;background:#fff;color:#111;cursor:pointer;padding:0 6px}'+
'#fldviews button{min-height:50px;font-size:17px;padding:0 4px;white-space:nowrap}'+   // four view buttons in one row, still cold-finger sized
'#fld button.on,#fld button[aria-pressed=true]{background:#f59e0b;border-color:#f59e0b;color:#111}'+
'#fld #fldwi{flex:1.6;background:#facc15;border-color:#facc15;font-size:20px}#fld #fldwi.on{background:#f59e0b;border-color:#f59e0b}'+
'#fldread{display:flex;align-items:center;gap:10px;min-height:64px}#fldread .t{flex:1;min-width:0}'+
'#fldread .t.go{position:relative;align-self:stretch;display:flex;flex-direction:column;justify-content:center;min-height:56px;box-sizing:border-box;padding:2px 14px 2px 8px;margin:0 -10px 0 -8px;border-radius:10px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.28);cursor:pointer;-webkit-tap-highlight-color:transparent}'+   // tap the readout to see the target
'#fldread .t.go::after{content:"\\203A";position:absolute;right:3px;top:50%;transform:translateY(-52%);font:700 26px system-ui,sans-serif;opacity:.7}#fldread .t.go #fldbig:not(.tight){column-gap:8px}#fldread .t.go:active{background:rgba(255,255,255,.14)}#fldread .t.go:focus-visible{outline:3px solid #f59e0b}'+
'#fldbig{display:flex;align-items:center;gap:10px;font-weight:800;font-size:38px;line-height:1.05;font-variant-numeric:tabular-nums;white-space:nowrap}'+
'#fldbig small{font-size:22px;font-weight:700}#fldarr{width:40px;height:40px;flex:none;transition:transform .3s}#fldarr.cmp{transition:none}'+
'#fldsub{font-size:15px;color:#e5e7eb;margin-top:3px;line-height:1.3}#fldsub b{color:#fff}'+
'#fld #fldclr{flex:none;width:auto;min-width:104px;padding:0 12px;background:transparent;color:#fff;border:2px solid #fff;font-size:18px}'+
'#fld #fldclr{white-space:normal;line-height:1.1;font-size:17px}#fld #fldfit.hint{background:transparent;color:#fff;border-color:#60a5fa}'+   // not following: an outline 'back to me' hint, not a lit toggle
'#fld #flddone{display:flex;width:100%;margin-top:8px;min-height:64px;font-size:20px;background:#16a34a;border-color:#16a34a;color:#fff}'+
'#fld [hidden],#fld[hidden]{display:none!important}'+
'body.field #titlebox{z-index:1002}'+   // an open search-results list sits over the big zoom buttons, so every result can be tapped
// loading: in Field the chip would sit under the sheet; lift it just above, centred and larger, where the eye is when tapping
'body.field #loading{position:fixed;left:50%;right:auto;top:auto;bottom:calc(var(--fldh,180px) + 12px);transform:translateX(-50%);z-index:1003;font-size:17px;font-weight:600;padding:10px 18px;gap:10px;border-radius:999px;background:rgba(17,24,39,.92);box-shadow:0 2px 8px rgba(0,0,0,.45);white-space:nowrap;max-width:calc(100vw - 24px)}'+
'body.field #loading .spin{width:18px;height:18px;border-width:3px}'+
'body.field .leaflet-control-zoom{display:block!important;position:fixed!important;right:10px;top:var(--fldtop,90px);margin:0!important;z-index:1000;border:2px solid #111!important;border-radius:10px!important;overflow:hidden;box-shadow:0 2px 6px rgba(0,0,0,.4)}'+
'body.field .leaflet-control-zoom a{width:56px!important;height:56px!important;line-height:54px!important;font-size:30px!important;color:#111!important;background:#fff!important}'+
'#fldcmp{display:flex;align-items:center;gap:10px;margin-top:8px;font-size:15px;line-height:1.3}#fldcmp span{flex:1}#fld #fldcmpb{flex:none;width:auto;padding:0 14px}'+
'#fldgps{margin-top:8px;padding:0 0 0 10px;border:2px solid #f59e0b;border-radius:10px;font-size:16px;font-weight:700;display:flex;gap:6px;align-items:center;min-height:56px}#fldgps[hidden]{display:none}#fldgps span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#fld #fldretry{flex:none;width:auto;padding:0 12px;min-width:80px}#fld #fldgpsx{flex:none;width:56px;min-width:56px;background:transparent;color:#fff;border:0;font-size:24px}'+
'.fldtgt{width:44px!important;height:44px!important;margin:-22px 0 0 -22px!important;border-radius:50%;border:4px solid #dc2626;box-shadow:0 0 0 3px #fff,0 0 8px rgba(0,0,0,.6);box-sizing:border-box;background:transparent}'+
'.fldtgt::before,.fldtgt::after{content:"";position:absolute;background:#dc2626;left:50%;top:50%;transform:translate(-50%,-50%)}.fldtgt::before{width:4px;height:60px}.fldtgt::after{width:60px;height:4px}'+
'.fldme{width:22px!important;height:22px!important;margin:-11px 0 0 -11px!important;border-radius:50%;background:#2563eb;border:4px solid #fff;box-shadow:0 0 6px rgba(0,0,0,.6);box-sizing:border-box}'+
// Wide phones (release 7, Tim pt2121u): an Android phone with a small "display size" is 440-480 CSS px wide, so each CSS px is
// physically smaller than on a 360-412 px phone and fixed px controls look small. Above 440 px text grows up to 1.2x
// (--fs, at 480 px) and button heights up to 1.1x (--hs), so the sheet stays compact; 440 px and under are unchanged.
'@media (min-width:441px) and (max-width:700px){body.field{--fs:clamp(1px,calc(1px + (100vw - 440px) / 200),1.2px);--hs:clamp(1px,calc(1px + (100vw - 440px) / 400),1.1px)}'+
  '#fld button{font-size:calc(18 * var(--fs));min-height:calc(56 * var(--hs))}#fld #fldviews button{font-size:calc(17 * var(--fs));min-height:calc(50 * var(--hs))}'+
  '#fld #fldwi{font-size:calc(20 * var(--fs))}#fld #fldclr{font-size:calc(18 * var(--fs));min-width:calc(104 * var(--fs))}#fld #flddone{font-size:calc(20 * var(--fs));min-height:calc(64 * var(--hs))}'+
  '#fld #fldbig{font-size:calc(38 * var(--fs))}#fld #fldbig.lite{font-size:calc(24 * var(--fs))}#fld #fldbig.tight{font-size:calc(28 * var(--fs))}#fld #fldbig small{font-size:calc(22 * var(--fs))}'+
  '#fld #fldarr{width:calc(40 * var(--fs));height:calc(40 * var(--fs))}#fld #fldbig.tight #fldarr{width:calc(30 * var(--fs));height:calc(30 * var(--fs))}'+
  '#fld #fldsub,#fld #fldcmp{font-size:calc(15 * var(--fs))}#fld #fldgps{font-size:calc(16 * var(--fs));min-height:calc(56 * var(--hs))}#fld #fldread,#fld #fldread .t.go{min-height:calc(56 * var(--hs))}'+
  'body.field #gotoq{font-size:calc(18 * var(--fs))!important;min-height:calc(56 * var(--hs))!important;height:calc(56 * var(--hs))}body.field #gores{font-size:calc(17 * var(--fs))}'+
  'body.field #goto #fieldsw button{font-size:calc(16 * var(--fs))!important;min-height:calc(52 * var(--hs))!important;min-width:calc(76 * var(--fs))}'+
  'body.field .leaflet-control-zoom a{width:calc(56 * var(--hs))!important;height:calc(56 * var(--hs))!important;line-height:calc(54 * var(--hs))!important}}';
if(!$('fieldcss')){const st=document.createElement('style');st.id='fieldcss';st.textContent=CSS;document.head.appendChild(st)}

// ---- the Field / Research switch: in the panel header on a desktop, floating under the search bar on a phone,
// and in the search bar while in field mode ----
const sw=document.createElement('div');sw.id='fieldsw';sw.setAttribute('role','group');sw.setAttribute('aria-label','Field or Lab mode');
sw.innerHTML='<button type="button" data-ui="field" title="Field mode: a simple screen for finding a monument outdoors, with your GPS position and a target">Field</button><button type="button" data-ui="research" title="Lab: the full research view, with all the visualisations and tools">Lab</button>';
const go=document.createElement('div');go.id='fieldgo';document.body.appendChild(go);
const ph=document.querySelector('#panel .ph');
const R=e=>e&&e.getBoundingClientRect(),hit=(a,b,m)=>a&&b&&a.width&&b.width&&a.left<b.right+m&&b.left<a.right+m&&a.top<b.bottom+m&&b.top<a.bottom+m;
function placeSwitch(){const f=on;if(f){const g=$('goto');if(g&&sw.parentNode!==g)g.appendChild(sw)}
  else if(matchMedia('(max-width:700px),(max-height:500px) and (pointer:coarse)').matches||!ph){
    // floating under the search bar; kept at least 8 px clear of the Controls button, and moved into the panel header
    // when an open side panel (a phone on its side) would sit under it
    const pn=$('panel'),open=pn&&!pn.classList.contains('hide')&&ph&&R(ph).width>=250;
    if(sw.parentNode!==go)go.appendChild(sw);
    const tb=$('titlebox');go.style.setProperty('--fgtop',Math.round((tb?R(tb).bottom:0)+10)+'px');go.style.setProperty('--fgright','10px');
    if(open&&hit(R(sw),R(pn),0)){ph.insertBefore(sw,$('helpbtn'))}
    else{const t=R($('toggle'));if(hit(R(sw),t,8)){const sr=R(sw);
      if(t.height>120||t.bottom+8+sr.height>innerHeight)go.style.setProperty('--fgright',Math.round(innerWidth-t.left+8)+'px');   // a tall side button: sit to its left
      else go.style.setProperty('--fgtop',Math.round(Math.max(t.bottom,tb?R(tb).bottom:0)+10)+'px')}}}
  else if(sw.parentNode!==ph)ph.insertBefore(sw,$('helpbtn'));
  sw.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.ui==='field')===f)))}
sw.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;setField(b.dataset.ui==='field',true)});
{const pn=$('panel');if(pn&&window.MutationObserver)new MutationObserver(()=>requestAnimationFrame(placeSwitch)).observe(pn,{attributes:true,attributeFilter:['class']})}

// ---- the bottom sheet ----
const fld=document.createElement('div');fld.id='fld';fld.hidden=true;fld.setAttribute('role','region');fld.setAttribute('aria-label','Field mode');
fld.innerHTML='<div id="fldread"><div class="t" aria-live="polite"><div id="fldbig"></div><div id="fldsub"></div></div><button id="fldclr" type="button" title="Clear the target and leave the map as it is" hidden>Clear target</button></div>'+
  '<button id="flddone" type="button" title="Clear the target and leave the map as it is, to look at the LiDAR" hidden>&#x2713; Done: clear target</button>'+
  '<div id="fldcmp" hidden><span>Turn the arrow with your phone, so it points the way to go.</span><button id="fldcmpb" type="button">Use compass</button></div><div id="fldgps" hidden><span id="fldgpst"></span><button id="fldretry" type="button">Retry</button><button id="fldgpsx" type="button" title="Hide this note" aria-label="Hide this note">&times;</button></div>'+
  '<div class="row" id="fldviews" role="group" aria-label="View">'+Object.entries(VIEWS).map(([k,v])=>'<button type="button" data-v="'+k+'" title="'+v.title+'">'+v.label+'</button>').join('')+'</div>'+
  '<div class="row"><button id="fldtgt" type="button" title="Set the target: tap this, then tap the map (or search for a place above)"><span class="ico">&#x25CE;</span> Target</button>'+
  '<button id="fldfit" type="button" title="Back to me: where you are (with the target too when it is near), and keep following"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="vertical-align:-4px"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M12 1v5M12 18v5M1 12h5M18 12h5" stroke="currentColor" stroke-width="2.5"/></svg> <span id="fldfitt">Recentre</span></button>'+
  '<button id="fldwi" type="button" title="What is it? '+(window.LENS_CONFIG&&LENS_CONFIG.showGuess===false?'Nearby records and ground measurements':'Records and a best guess')+' for the target (or where you are)">What is it?</button></div>';   // the public sites set showGuess:false, so no guess is shown or promised
document.body.appendChild(fld);
L.DomEvent.disableClickPropagation(fld);L.DomEvent.disableScrollPropagation(fld);

// ---- state ----
let on=false,view='hs',target=null,me=null,acc=null,gpsState='off',watch=null,follow=true,picking=false,tgtMk=null,meMk=null,accMk=null,prog=0;
{const s=load();if(s.view&&VIEWS[s.view])view=s.view;if(s.target&&isFinite(s.target.lat)&&isFinite(s.target.lng))target=s.target}
const H0=LZ.H0||{};
// a target in a link (tgt=lat,lng) is taken only the first time that link is opened: reloads, old tabs and home-screen icons that still
// carry an older tgt= never bring back an old target. Every target set here is marked as seen.
const tkey=t=>(+t.lat).toFixed(6)+','+(+t.lng).toFixed(6);
function markUsed(t){if(!t)return;const k=tkey(t),u=(load().tgtUsed||[]).filter(x=>x!==k);u.push(k);store({tgtUsed:u.slice(-40)})}
let linkT=false;
{const first=!Array.isArray(load().tgtUsed);if(first)store({tgtUsed:target?[tkey(target)]:[]});   // first run of this version: the saved target wins over any old link
  if(H0.tgt){const m=String(H0.tgt).match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);if(m){const t={lat:+m[1],lng:+m[2],label:''},k=tkey(t);
    const s1=load(),again=s1.linkK===k&&Date.now()-(+s1.linkAt||0)<20000;   // the first visit reloads once for the offline worker: still the same fresh link
    if(again){linkT=true;target=t;store({target,linkK:null})}
    else if(first&&target)markUsed(t);else if(!(s1.tgtUsed||[]).includes(k)){linkT=!target||tkey(target)!==k;target=t;store(Object.assign({target},'serviceWorker' in navigator&&!navigator.serviceWorker.controller?{linkK:k,linkAt:Date.now()}:{linkK:null}));markUsed(t)}}}}

// ---- maths ----
function distBear(a,b){const R=6371008.8,p1=a.lat*D2R,p2=b.lat*D2R,dp=p2-p1,dl=(b.lng-a.lng)*D2R;
  const h=Math.sin(dp/2)**2+Math.cos(p1)*Math.cos(p2)*Math.sin(dl/2)**2,d=2*R*Math.asin(Math.min(1,Math.sqrt(h)));
  const y=Math.sin(dl)*Math.cos(p2),x=Math.cos(p1)*Math.sin(p2)-Math.sin(p1)*Math.cos(p2)*Math.cos(dl);return {d,b:(Math.atan2(y,x)/D2R+360)%360}}
const fmtD=d=>d<1000?Math.round(d)+' m':d<10000?(d/1000).toFixed(2)+' km':Math.round(d/1000)+' km';
const gr=ll=>{try{if(LZ.gridAt)return LZ.gridAt(ll,10);const o=LZ.osgb;if(!o)return '';const en=o.ll2en(ll.lat,ll.lng);return o.gridRef(en[0],en[1],10)}catch(e){return ''}};
const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

// ---- view: hillshade / VAT over the whole screen, or the old map with the LiDAR put away ----
function selVal(id,v,ev){const e=$(id);if(!e)return;if(String(e.value)!==String(v)){e.value=String(v);e.dispatchEvent(new Event(ev||'change',{bubbles:true}))}}
function setChk(id,v){const e=$(id);if(e&&e.checked!==v){e.checked=v;e.dispatchEvent(new Event('change',{bubbles:true}))}}
function applyView(){const v=VIEWS[view]||VIEWS.hs;document.body.classList.toggle('fold',!!(v.old||v.air));
  if(v.old){selVal('hist',histIds[0])}
  else if(v.air){selVal('hist','')}   // Aerial: the LiDAR put away (body.fold) and no old map, so the aerial base shows; full screen and the visualisation are kept for coming back   // Old map: the LiDAR is put away (body.fold) and the old map shown; full screen and the visualisation are kept for coming back
  else{selVal('hist','');setChk('fs',true);selVal('mode',v.mode);selVal('mode',v.mode,'input')}
  fld.querySelectorAll('#fldviews button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===view)));LZ.requestRender&&LZ.requestRender()}
function setView(k){if(!VIEWS[k])return;view=k;store({view});applyView();LZ.saveHashSoon&&LZ.saveHashSoon()}

// ---- research state kept while in field mode, put back on the way out ----
// Red–cyan 3D is a Lab setting: Field keeps it off (Tim, 17 Dec 2026: "best to hide it in the field"), and it comes back in Lab as it was
const ANA=()=>!!(LZ.LC&&LZ.LC.anaglyph&&$('ana'));
function anaOff(){if(ANA()&&S.ana)setChk('ana',false)}
function snap(){return {mode:S.mode,fs:!!S.fs,hist:$('hist')?$('hist').value:'',base:S.base,ana:ANA()?!!S.ana:undefined}}
// a page that opens straight into Field (a ?ui=field link, or Field remembered on the device): the Lab state saved last time is
// kept, but a link that asks for red–cyan 3D (an=1) is remembered so Lab can show it
function snapOpen(){const r=load().research;if(!r)return {mode:S.mode===VIEWS.hs.mode||S.mode===10?0:S.mode,fs:false,hist:'',ana:ANA()?!!S.ana:undefined};
  return ANA()&&S.ana?Object.assign({},r,{ana:true}):r}
function restore(r){r=r||{mode:0,fs:false,hist:''};selVal('hist',r.hist||'');setChk('fs',!!r.fs);selVal('mode',r.mode);selVal('mode',r.mode,'input');if(ANA()&&r.ana!==undefined)setChk('ana',!!r.ana)}

// ---- markers, in a pane above the LiDAR canvas (which sits over the map's own panes), as View from here does ----
const PANE='fieldPane';let pane=null,svgR=null;
function ensurePane(){if(pane)return;pane=map.createPane(PANE);const mapPane=map.getPane('mapPane'),clip=document.createElement('div');clip.id='fldclip';document.body.appendChild(clip);clip.appendChild(pane);
  Object.assign(clip.style,{zIndex:'480',pointerEvents:'none',position:'fixed',margin:'0',overflow:'hidden'});   // clipped to the map, so markers never widen the page
  Object.assign(pane.style,{pointerEvents:'none',position:'absolute',left:'0',top:'0',margin:'0',width:'0',height:'0',overflow:'visible'});
  const sync=()=>{const r=map.getContainer().getBoundingClientRect();Object.assign(clip.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});pane.style.transform=mapPane.style.transform||'none';pane.style.transformOrigin=mapPane.style.transformOrigin||'0 0'};
  sync();map.on('move zoom resize moveend zoomend zoomanim viewreset',sync);map.on('move zoom',()=>requestAnimationFrame(sync));svgR=L.svg({pane:PANE,padding:0.5})}
function drawMarks(){ensurePane();if(!on){[tgtMk,meMk,accMk].forEach(m=>m&&map.hasLayer(m)&&map.removeLayer(m));return}
  if(target){if(!tgtMk)tgtMk=L.marker([target.lat,target.lng],{icon:L.divIcon({className:'fldtgt',iconSize:[44,44]}),interactive:false,keyboard:false,pane:PANE});tgtMk.setLatLng([target.lat,target.lng]);if(!map.hasLayer(tgtMk))tgtMk.addTo(map)}
  else if(tgtMk&&map.hasLayer(tgtMk))map.removeLayer(tgtMk);
  if(me){if(!accMk)accMk=L.circle(me,{radius:acc||10,color:'#2563eb',weight:2,fillOpacity:.12,interactive:false,pane:PANE,renderer:svgR});accMk.setLatLng(me);accMk.setRadius(acc||10);if(!map.hasLayer(accMk))accMk.addTo(map);
    if(!meMk)meMk=L.marker(me,{icon:L.divIcon({className:'fldme',iconSize:[22,22]}),interactive:false,keyboard:false,pane:PANE});meMk.setLatLng(me);if(!map.hasLayer(meMk))meMk.addTo(map)}}

// ---- readout ----
const ARROW='<svg id="fldarr" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3 L33 35 L20 27 L7 35 Z" fill="#facc15" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>';
const NEAR=25;   // metres: within this (or the GPS accuracy, up to 50 m) you are on target and Done is offered big and green
// ---- compass: the arrow turns with the phone (the map stays north-up); without one it points from north on the map ----
let heading=null,compass='off',curB=null,cmpT=null,cmpRaf=0,cmpL=null;
function scrAngle(){return (screen.orientation&&typeof screen.orientation.angle==='number')?screen.orientation.angle:(+window.orientation||0)}
function turnArrow(){const a=$('fldarr');if(!a||curB==null)return;const rot=heading!=null?curB-heading:curB;a.style.transform='rotate('+rot.toFixed(1)+'deg)';a.dataset.rot=(((rot%360)+360)%360).toFixed(1);a.classList.toggle('cmp',heading!=null)}
function onOri(e){let h=null;if(e.webkitCompassHeading!=null&&isFinite(e.webkitCompassHeading))h=e.webkitCompassHeading+scrAngle();   // iOS
  else if(e.alpha!=null&&(e.type==='deviceorientationabsolute'||e.absolute===true))h=360-e.alpha+scrAngle();   // Android, absolute
  if(h==null)return;h=((h%360)+360)%360;const was=heading;heading=h;if(compass!=='ok'){compass='ok';clearTimeout(cmpT)}
  if(was==null)readout();else if(!cmpRaf)cmpRaf=requestAnimationFrame(()=>{cmpRaf=0;turnArrow()})}
function cmpListen(){if(cmpL)return;cmpL=1;window.addEventListener('deviceorientationabsolute',onOri);window.addEventListener('deviceorientation',onOri);   // onOri keeps only absolute readings
  compass='wait';clearTimeout(cmpT);cmpT=setTimeout(()=>{if(compass==='wait'){compass=needAsk?'needperm':'none';needAsk=false;readout()}},3000)}
function cmpStop(){if(cmpL){window.removeEventListener('deviceorientationabsolute',onOri);window.removeEventListener('deviceorientation',onOri);cmpL=null}clearTimeout(cmpT);heading=null;if(compass!=='denied'&&compass!=='needperm')compass='off'}
// Listen first (Android sends readings straight away). If nothing comes and the browser has requestPermission (iOS), offer a button:
// iOS only shows its permission prompt from a tap.
let needAsk=false;
function cmpStart(){if(compass==='denied')return;if(typeof DeviceOrientationEvent==='undefined'){compass='none';return}
  needAsk=typeof DeviceOrientationEvent.requestPermission==='function';cmpListen()}
function cmpAsk(){if(compass!=='needperm')return;DeviceOrientationEvent.requestPermission().then(r=>{if(r==='granted'){cmpStop();needAsk=false;cmpListen()}else{compass='denied'}readout()},()=>{compass='denied';readout()})}
// keep the readout on one line: if distance, arrow and direction would wrap, drop the degrees (always on narrow phones, via CSS)
function fitDeg(big){big.classList.remove('nodeg','tight');const k=[...big.children].filter(e=>e.offsetWidth),wraps=()=>k.length>1&&k[k.length-1].offsetTop>k[0].offsetTop+4;
  if(wraps())big.classList.add('nodeg');if(wraps())big.classList.add('tight')}   // still two lines (e.g. "589 km N" at 360 px): a size smaller
let followSaved=null;
function readout(){const big=$('fldbig'),sub=$('fldsub');let near=false;
  if(target&&me){const d=distBear(me,target).d;near=d<=Math.max(NEAR,Math.min(50,acc||0))}
  $('fldread').hidden=!target&&!picking;   // no target: the sheet collapses to the buttons, so the map is uncluttered
  $('fldclr').hidden=!target||near;$('flddone').hidden=!near;$('fldcmp').hidden=!(compass==='needperm'&&target&&me&&gpsState==='ok'&&matchMedia('(pointer:coarse)').matches);   // a phone or tablet, with a fix
  const noteOn=(gpsState==='denied'||gpsState==='unavail'||gpsState==='insecure'||gpsState==='timeout')&&gpsHid!==gpsState;   // said by the note line instead
  const gpsTxt=noteOn?'':gpsState==='ok'?'GPS ±'+Math.round(acc)+' m':gpsState==='wait'?'Finding your position…':gpsState==='denied'?'Location blocked':gpsState==='off'?'':'No GPS fix';
  if(target&&me){const r=distBear(me,target);const pt=PTS[Math.round(r.b/22.5)%16];
    big.innerHTML='<span id="flddist">'+fmtD(r.d)+'</span>'+ARROW+'<span id="flddir">'+pt+' <small>'+String(Math.round(r.b)%360).padStart(3,'0')+'°</small></span>';curB=r.b;turnArrow();fitDeg(big);
    sub.innerHTML='to the target'+(target.label?' <b>'+esc(target.label)+'</b>':'')+' · '+gpsTxt+(near?' · <b>you are there</b>':'')+' · '+(heading!=null?'arrow follows your phone':'arrow: north-up map'+(compass==='none'||compass==='denied'?' (no compass)':''));big.dataset.d=r.d.toFixed(1);big.dataset.b=r.b.toFixed(1)}
  big.classList.toggle('lite',!(target&&me));   // no distance to show: a smaller heading keeps the sheet compact
  if(target&&me){}else if(target){big.innerHTML='<span>Target set</span>';delete big.dataset.d;
    sub.innerHTML=(target.label?'<b>'+esc(target.label)+'</b> · ':'')+esc(gr(target))+(gpsTxt?' · '+gpsTxt:'')}
  else{big.innerHTML='<span>'+(picking?'Tap the map':'No target')+'</span>';delete big.dataset.d;
    sub.innerHTML=picking?'Tap where the monument is to set the target.':'Tap <b>&#x25CE; Target</b> then the map, or search above.'+(gpsTxt?' · '+gpsTxt:'')}
  const g=$('fldgps'),gt=$('fldgpst');
  if((gpsState==='denied'||gpsState==='unavail'||gpsState==='insecure'||gpsState==='timeout')&&gpsHid!==gpsState){g.hidden=false;   // one short line; the full advice is its tooltip
    gt.textContent=gpsState==='denied'?'Location blocked':gpsState==='insecure'?'No location on this page':gpsState==='timeout'?'No GPS fix yet':'Location unavailable';
    g.title=gpsState==='denied'?'Location is blocked, so your position can’t be shown. Allow location for this site in your browser’s site settings, then tap Retry. The map and target still work.':
      gpsState==='insecure'?'Location needs a secure (https) page or a device that supports it. The map and target still work.':
      gpsState==='timeout'?'No GPS fix yet. Try in the open with a clear view of the sky, then tap Retry.':'Your position isn’t available on this device just now. Tap Retry to try again.';
    $('fldretry').hidden=gpsState==='insecure'}else g.hidden=true;
  $('fldtgt').classList.toggle('on',picking);$('fldtgt').innerHTML=picking?'Tap map…':'<span class="ico">&#x25CE;</span> Target';$('fldfit').classList.remove('on');$('fldfit').classList.toggle('hint',!follow&&!!(me||target));$('fldfitt').textContent=!follow&&me?'Back to me':'Recentre';
  if(followSaved!==follow){followSaved=follow;store({follow})}
  {const t=fld.querySelector('#fldread .t'),go=!!target&&!picking;t.classList.toggle('go',go);if(go){t.tabIndex=0;t.title='Tap to show the target on the map (Back to me brings you back)'}else{t.removeAttribute('tabindex');t.removeAttribute('title')}
    if(!t._ro&&window.ResizeObserver){let lw=0;t._ro=new ResizeObserver(()=>{const w=t.clientWidth;if(w&&w!==lw){lw=w;fitDeg($('fldbig'))}});t._ro.observe(t)}}   // refit when the sheet settles or rotates
  sheetH()}
function sheetH(){const d=document.documentElement.style;d.setProperty('--fldh',(on?fld.offsetHeight:0)+'px');const tb=$('titlebox');if(tb)d.setProperty('--fldtop',Math.round(tb.getBoundingClientRect().bottom+10)+'px')}

// ---- framing: you and the target together where sensible, following you until you move the map ----
function pad(){const mr=map.getContainer().getBoundingClientRect(),tb=$('titlebox'),gf=$('goto'),fr=fld.getBoundingClientRect(),desk=fr.left>5;
  const tbb=tb?(gf&&gf.offsetHeight?Math.min(tb.getBoundingClientRect().bottom,gf.getBoundingClientRect().bottom+8):tb.getBoundingClientRect().bottom):10;   // an open list of search results does not count
  const top=tbb-mr.top+24,bot=desk?24:mr.bottom-fr.top+24;let left=desk?fr.right-mr.left+24:28;
  const zc=document.querySelector('.leaflet-control-zoom'),zr=zc&&getComputedStyle(zc).display!=='none'?zc.getBoundingClientRect():null,right=zr&&zr.width?mr.right-zr.left+34:28;   // keep points clear of the zoom buttons
  if(!desk){const m=Math.max(left,right);return {tl:[m,top],br:[m,bot]}}   // phone: the same margin both sides, so the centre is the middle of the screen
  return {tl:[left,top],br:[right,bot]}}
function vcentre(){const p=pad(),s=map.getSize();return L.point((p.tl[0]+s.x-p.br[0])/2,(p.tl[1]+s.y-p.br[1])/2)}
function inView(ll){const p=pad(),pt=map.latLngToContainerPoint(ll),s=map.getSize();return pt.x>=p.tl[0]&&pt.y>=p.tl[1]&&pt.x<=s.x-p.br[0]&&pt.y<=s.y-p.br[1]}
// centre a point in the part of the map you can see (below the search bar, above or beside the sheet), not the middle of the screen
function lensToTarget(){if(!on||!LZ.setLensC)return;let pt;if(target)pt=map.latLngToContainerPoint([target.lat,target.lng]);
  else{const p=pad(),s=map.getSize();pt=L.point((p.tl[0]+s.x-p.br[0])/2,(p.tl[1]+s.y-p.br[1])/2)}LZ.setLensC(pt.x,pt.y);LZ.saveHashSoon&&LZ.saveHashSoon()}
map.on('moveend zoomend resize',()=>{if(on)lensToTarget()});
function centreIn(ll,z){const p=pad(),s=map.getSize(),cx=(p.tl[0]+s.x-p.br[0])/2,cy=(p.tl[1]+s.y-p.br[1])/2,pt=map.project(ll,z);
  map.setView(map.unproject(pt.add([s.x/2-cx,s.y/2-cy]),z),z,{animate:false})}
// frame(true): open, Recentre, a new target (may change zoom). frame(false): a GPS update while following. frame('keep'): the
// layout changed (sheet height, rotation, URL bar): put the same thing back in the middle at the same zoom.
// Far apart (both would need zoom < 12): you, in the middle of the visible map. Near: both, their midpoint in the middle.
let anchor=null;   // what Go to target put in the middle; kept there through layout changes and the zoom buttons until the map is moved by hand
const prg=f=>{prog++;try{f()}finally{setTimeout(()=>prog--,50)}};
function mid(a,b){const z=map.getZoom();return map.unproject(map.project(a,z).add(map.project(b,z)).divideBy(2),z)}
function frame(force){if(!on)return;const pts=[me,target&&L.latLng(target.lat,target.lng)].filter(Boolean);if(!pts.length)return;const p=pad(),hard=force===true;
  prg(()=>{if(pts.length===2){const b=L.latLngBounds(pts),z=map.getBoundsZoom(b,false,L.point(p.tl[0]+p.br[0],p.tl[1]+p.br[1]));
      if(z<12)centreIn(me,hard?15:map.getZoom());   // too far apart to see both: you, in the middle; the readout points the way
      else if(hard||!inView(pts[0])||!inView(pts[1])||(force===false&&Math.min(18,z)>map.getZoom()+1))map.fitBounds(b,{paddingTopLeft:p.tl,paddingBottomRight:p.br,maxZoom:18,animate:false});
      else centreIn(mid(pts[0],pts[1]),map.getZoom())}
    else centreIn(pts[0],hard?Math.max(map.getZoom(),16):map.getZoom())});
  lensToTarget()}
function recentre(){if(!on)return;if(follow)frame('keep');else if(anchor){prg(()=>centreIn(anchor,map.getZoom()));lensToTarget()}}
let rcT=null;const recentreSoon=()=>{clearTimeout(rcT);rcT=setTimeout(recentre,120)};
map.on('resize',()=>{if(on)recentreSoon()});
if(window.visualViewport)visualViewport.addEventListener('resize',()=>{if(on){map.invalidateSize();recentreSoon()}});
map.on('zoomstart',()=>{if(on&&!prog)anchor=null});   // a pinch or wheel zoom moves the map by hand
// the + and − buttons zoom about the middle of the visible map (Leaflet's own zoom about the middle of the screen, under the sheet)
{const zc=document.querySelector('.leaflet-control-zoom');if(zc)zc.addEventListener('click',e=>{if(!on)return;const a=e.target.closest&&e.target.closest('a');if(!a)return;
  const d=a.classList.contains('leaflet-control-zoom-in')?1:a.classList.contains('leaflet-control-zoom-out')?-1:0;if(!d)return;e.preventDefault();e.stopPropagation();
  const z=Math.max(map.getMinZoom(),Math.min(map.getMaxZoom(),map.getZoom()+d));if(z!==map.getZoom())prg(()=>map.setZoomAround(vcentre(),z,{animate:false}))},true)}
let fldH0=0;if(window.ResizeObserver)new ResizeObserver(()=>{if(!on)return;sheetH();const h=fld.offsetHeight;if(Math.abs(h-fldH0)>2){fldH0=h;recentre()}}).observe(fld);   // the sheet changed height (fonts, a GPS note): keep the same thing in the middle
map.on('dragstart',()=>{if(!on)return;anchor=null;if(follow){follow=false;readout()}});
let lvT=null;map.on('moveend',()=>{if(!on)return;clearTimeout(lvT);lvT=setTimeout(()=>{const c=map.getCenter();store({lastView:[+c.lat.toFixed(6),+c.lng.toFixed(6),map.getZoom()]})},400)});

// ---- GPS ----
function gpsStart(){if(!on)return;if(watch!=null)return;if(!navigator.geolocation||!window.isSecureContext){gpsState='insecure';readout();return}
  gpsState=me?'ok':'wait';readout();
  watch=navigator.geolocation.watchPosition(p=>{const first=!me;me=L.latLng(p.coords.latitude,p.coords.longitude);acc=p.coords.accuracy;gpsState='ok';drawMarks();readout();if(follow)frame(first)},
    e=>{gpsState=e.code===1?'denied':e.code===3?(me?'ok':'timeout'):'unavail';if(e.code===1){gpsStop()}readout()},{enableHighAccuracy:true,maximumAge:5000,timeout:20000})}
function gpsStop(){if(watch!=null){try{navigator.geolocation.clearWatch(watch)}catch(e){}watch=null}}
let gpsHid=null;   // the note hidden with its ✕, until the GPS state changes
$('fldretry').onclick=()=>{gpsHid=null;gpsStop();gpsState='wait';readout();gpsStart()};
$('fldgpsx').onclick=()=>{gpsHid=gpsState;readout()};

// ---- target ----
// a new target replaces the old one and is shown: both of you when they fit at zoom 12 or closer, otherwise the target itself.
// Following pauses (GPS fixes don't pull the map away); Back to me starts it again.
function setTarget(ll,label){target={lat:+(+ll.lat).toFixed(6),lng:+(+ll.lng).toFixed(6),label:label||''};store({target,linkK:null});markUsed(target);picking=false;follow=false;anchor=null;drawMarks();readout();showTarget();LZ.saveHashSoon&&LZ.saveHashSoon()}
function showTarget(){if(!on||!target)return;const t=L.latLng(target.lat,target.lng),p=pad();
  prg(()=>{if(me){const b=L.latLngBounds([me,t]),z=map.getBoundsZoom(b,false,L.point(p.tl[0]+p.br[0],p.tl[1]+p.br[1]));
      if(z>=12){map.fitBounds(b,{paddingTopLeft:p.tl,paddingBottomRight:p.br,maxZoom:18,animate:false});anchor=map.containerPointToLatLng(vcentre());return}}
    anchor=t;centreIn(t,Math.max(map.getZoom(),13))});
  lensToTarget()}
$('fldtgt').onclick=()=>{picking=!picking;if(picking&&LZ.tool&&LZ.tool())LZ.setTool(null);readout()};
function clearTarget(){target=null;follow=false;anchor=null;picking=false;store({target:null,linkK:null});drawMarks();readout();LZ.saveHashSoon&&LZ.saveHashSoon()}   // nothing moves: anchor cleared, not following, so the shorter sheet only uncovers more map
$('fldcmpb').onclick=cmpAsk;$('fldclr').onclick=clearTarget;$('flddone').onclick=clearTarget;
// a plain tap on the map: with no target it sets one; with a target it says how to move it (so a stray tap never moves it).
// Held back a moment so a double-tap zoom is not taken as a tap. ◎ Target then a tap always sets it.
let tapT=null;
map.on('click',e=>{if(!on)return;if(picking){setTarget(e.latlng,'');return}if(LZ.tool&&LZ.tool())return;const ll=e.latlng;clearTimeout(tapT);
  tapT=setTimeout(()=>{if(!on||picking)return;if(!target)setTarget(ll,'');else if(LZ.msg)LZ.msg('To move the target, tap \u25CE Target first, then the map',2800)},320)});
map.on('dblclick zoomstart',()=>clearTimeout(tapT));
document.addEventListener('lensgoto',e=>{if(!e.detail)return;if(on)return setTarget(L.latLng(e.detail.lat,e.detail.lng),e.detail.label||'');   // in Lab, a search result becomes the Field target too
  target={lat:+(+e.detail.lat).toFixed(6),lng:+(+e.detail.lng).toFixed(6),label:e.detail.label||''};store({target,linkK:null});markUsed(target)});
$('fldfit').onclick=()=>{follow=true;anchor=null;frame(true);readout()};
// tap the distance/bearing readout: show the target, however far away, in the part of the map you can see. Following stops,
// so GPS updates don't pull the map back; Recentre (⌖) brings you back and starts following again.
function goTarget(){if(!on||!target)return;follow=false;anchor=L.latLng(target.lat,target.lng);prg(()=>centreIn(anchor,Math.max(map.getZoom(),16)));lensToTarget();readout()}
{const t=fld.querySelector('#fldread .t');t.addEventListener('click',()=>{if(t.classList.contains('go'))goTarget()});
  t.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&t.classList.contains('go')){e.preventDefault();goTarget()}})}
let wiKey=null;   // the spot the open What is it? card is for: a second tap there while it is still looking does nothing
$('fldwi').onclick=()=>{picking=false;const ll=target?L.latLng(target.lat,target.lng):me;
  {const c=$('card'),k=ll?ll.lat.toFixed(5)+','+ll.lng.toFixed(5):null;if(k&&k===wiKey&&c&&c.style.display==='block'&&/Looking at the LiDAR/.test(c.textContent))return;wiKey=k}
  if(ll&&LZ.whatIs){if(LZ.tool&&LZ.tool())LZ.setTool(null);LZ.whatIs(ll)}else if(LZ.setTool){LZ.setTool(LZ.tool&&LZ.tool()==='whatis'?null:'whatis')}readout()};
fld.querySelector('#fldviews').addEventListener('click',e=>{const b=e.target.closest('button');if(b)setView(b.dataset.v)});

// ---- switching ----
// Home screen: in field mode the page offers the field app (field.webmanifest: LiDAR Field, start_url ./?ui=field, field icon) and keeps
// ?ui=field in the address, so Add to Home screen opens field mode on Android (manifest) and iOS (current URL, apple-touch-icon).
// Lab mode puts the main manifest, icon and address back.
const MAN0=(document.querySelector('link[rel=manifest]')||{}).getAttribute?document.querySelector('link[rel=manifest]').getAttribute('href'):null,
  ATI0=document.querySelector('link[rel=apple-touch-icon]')?document.querySelector('link[rel=apple-touch-icon]').getAttribute('href'):null;
function homeScreen(f){const m=document.querySelector('link[rel=manifest]'),a=document.querySelector('link[rel=apple-touch-icon]');
  if(m&&MAN0)m.setAttribute('href',f?'field.webmanifest':MAN0);if(a&&ATI0)a.setAttribute('href',f?'field-apple-touch-icon.png':ATI0);
  let t=document.querySelector('meta[name=apple-mobile-web-app-title]');if(!t){if(!f)return;t=document.createElement('meta');t.name='apple-mobile-web-app-title';t.dataset.orig='';document.head.appendChild(t)}if(t.dataset.orig==null)t.dataset.orig=t.content||'';
  if(f)t.content='LiDAR Field';else if(t.dataset.orig)t.content=t.dataset.orig;else t.remove();
  try{const u=new URL(location.href);if(f)u.searchParams.set('ui','field');else u.searchParams.delete('ui');if(u.href!==location.href)history.replaceState(history.state,'',u.pathname+u.search+u.hash)}catch(e){}}
function setField(f,user){f=!!f;if(f===on){if(user)store({on:f});return}
  if(f){if(user)store({research:snap()});else store({research:snapOpen()})}
  on=f;if(user)store({on:f});
  document.body.classList.toggle('field',on);fld.hidden=!on;picking=false;
  if(LZ.tool&&LZ.tool()&&LZ.tool()!=='whatis')LZ.setTool(null);
  if(on){anaOff();const p=$('panel');if(p)p.classList.add('hide');applyView();
    // from Lab: the map stays where you were looking (a Lab search is already the target). Opening the page: a new tgt= link shows
    // that target; otherwise where you left off, following you only if you were following then.
    const s0=load(),how=user?'stay':linkT?'link':s0.follow===false?'resume':'follow';linkT=false;follow=how==='follow';anchor=null;
    if(how==='resume'&&!H0.c&&Array.isArray(s0.lastView)&&s0.lastView.every(isFinite))map.setView([s0.lastView[0],s0.lastView[1]],s0.lastView[2],{animate:false});
    drawMarks();placeSwitch();cmpStart();readout();gpsStart();setTimeout(()=>{map.invalidateSize();if(how==='follow')frame(true);else if(how==='link')showTarget();else lensToTarget()},60)}
  else{gpsStop();cmpStop();document.body.classList.remove('fold');drawMarks();restore(load().research);placeSwitch();sheetH();
    if(!matchMedia('(max-width:700px),(max-height:500px) and (pointer:coarse)').matches){const p=$('panel');if(p)p.classList.remove('hide')}
    setTimeout(()=>{map.invalidateSize();LZ.resetLens&&LZ.resetLens()},60)}
  homeScreen(on);LZ.saveHashSoon&&LZ.saveHashSoon();document.dispatchEvent(new CustomEvent('fieldmode',{detail:{on}}))}
window.addEventListener('resize',()=>{placeSwitch();if(on){sheetH();recentreSoon()}});

// ---- links: ui=field (and tgt=lat,lng) while in field mode ----
{const prev=window.__lensHashExtra;window.__lensHashExtra=function(p){if(prev)prev(p);if(on){p.set('ui','field');if(target)p.set('tgt',target.lat.toFixed(6)+','+target.lng.toFixed(6))}}}

window.__field={on:()=>on,set:f=>setField(f,true),goTarget:()=>goTarget(),state:()=>({on,view,target,me:me&&{lat:me.lat,lng:me.lng},acc,gpsState,follow,picking,compass,heading}),setTarget:(lat,lng,label)=>setTarget(L.latLng(lat,lng),label),clearTarget:()=>clearTarget(),setView,frame:()=>frame(true),distBear,pad,vcentre:()=>vcentre(),anchor:()=>anchor};
// ?ui=field (the home-screen shortcut and the field app's start_url; a query survives where a #hash may be dropped) or #ui=field
const QUI=(()=>{try{return new URLSearchParams(location.search).get('ui')}catch(e){return null}})(),UI=H0.ui||QUI;
const want=UI==='field'?true:(UI==='research'||UI==='lab')?false:!!load().on;
placeSwitch();if(want)setField(true,false);
})();
