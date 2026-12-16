/* Far horizon. Fetched only when View from here's Far horizon button is pressed.
   The build rewrites the worker path below to the hashed file next to this script. */
(function(){
'use strict';
const SCRIPT=document.currentScript&&document.currentScript.src||location.href;
const BASE=new URL('../far/',SCRIPT).href;
const WORKER='vendor/farhorizon-worker.js';
const PICKS=[{n:'Tan Hill',lat:51.38136,lon:-1.88388},{n:'Milk Hill',lat:51.37718,lon:-1.85156}];
const KEY=new Set(['Pen y Fan','Corn Du','Sugar Loaf','Hay Bluff','Waun Fach','The Blorenge','Skirrid','Cleeve Hill',
  'Salisbury Cathedral spire','Mendip TV mast (Pen Hill)','Rowridge TV mast (Isle of Wight)','Hannington TV mast',
  "King Alfred's Tower",'Lansdowne Monument (Cherhill)','Cley Hill','Win Green','Butser Hill','Old Winchester Hill',
  'Glastonbury Tor','Westbury White Horse (the figure)','Stonehenge (top of the stones)','Walbury Hill','May Hill',
  'Old Sarum','Broadway Tower','Wellington Monument (Blackdown Hills)','Wenvoe TV mast','Uffington White Horse (the figure)']);
const $=id=>document.getElementById(id);
let worker=null,names=null,seq=0,last=null,namesP=null;
const pending=new Map();
function ensure(){
  if(worker)return;
  worker=new Worker(new URL(WORKER,SCRIPT));
  worker.onmessage=e=>{const p=pending.get(e.data.id);if(p){pending.delete(e.data.id);p(e.data)}};
  worker.onerror=e=>{pending.forEach(p=>p({ok:false,error:e.message||'worker'}));pending.clear()}}
function loadNames(){return namesP||(namesP=fetch(BASE+'names.json').then(r=>{if(!r.ok)throw new Error('names '+r.status);return r.json()}).then(n=>{names=n;return n}))}
function verdict(c){return c>10?'visible':c<-10?'hidden':'borderline'}
const CSS="#fhbox{position:fixed;z-index:1200;left:8px;right:8px;bottom:8px;top:auto;max-height:min(680px,78vh);display:flex;flex-direction:column;background:rgba(255,255,255,.98);border-radius:8px;box-shadow:0 2px 14px rgba(0,0,0,.45);font:13px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111;box-sizing:border-box}"+
"#fhbox[hidden]{display:none}#fhbox *{box-sizing:border-box}#fhbox h3{margin:0;font-size:15px}#fhbox .top{display:flex;gap:8px;align-items:flex-start;padding:8px 10px 0}#fhbox .top .grow{flex:1;min-width:0}"+
"#fhbox .x{border:0;background:none;font-size:26px;line-height:1;cursor:pointer;padding:0 4px}#fhbox .ctl{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:4px 10px}#fhbox label{display:flex;gap:4px;align-items:center}"+
"#fhbox input,#fhbox select,#fhbox button{font:inherit}#fhbox button{padding:4px 9px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;cursor:pointer}#fhbox button.on{background:#f59e0b;border-color:#b45309;font-weight:600}"+
"#fhbox .body{display:flex;min-height:0;flex:1;gap:8px;padding:0 10px}#fhpano{flex:1;width:100%;height:100%;min-height:260px;border:1px solid #d1d5db;border-radius:4px;background:#dbeafe;touch-action:none}"+
"#fhlist{width:min(340px,34vw);overflow:auto;border:1px solid #e5e7eb;border-radius:4px}#fhlist table{border-collapse:collapse;width:100%;font-size:12px}#fhlist td,#fhlist th{padding:2px 4px;border-bottom:1px solid #eee;text-align:left;vertical-align:top}"+
"#fhlist td.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}#fhlist .vis{color:#166534;font-weight:600}#fhlist .hid{color:#991b1b}#fhlist .bor{color:#92400e}"+
"#fhread{min-height:1.3em;padding:2px 10px;font-size:12px;font-variant-numeric:tabular-nums}#fhnote{margin:0;padding:0 10px 8px;color:#555;font-size:11px}"+
"@media (max-width:700px){#fhbox{left:0;right:0;top:0;bottom:0;max-height:none;border-radius:0}#fhbox .body{flex-direction:column;padding:0 8px;min-height:0}"+
"#fhpano{height:34vh;min-height:168px;flex:none}#fhlist{width:auto;flex:1;min-height:0}#fhbox button{min-height:40px}#fhbox .ctl{gap:6px}}";

function mount(){
  if($('fhbox'))return;
  const st=document.createElement('style');st.id='fhcss';st.textContent=CSS;document.head.appendChild(st);
  const d=document.createElement('div');d.id='fhbox';d.hidden=true;d.setAttribute('role','dialog');d.setAttribute('aria-label','Far horizon');
  d.innerHTML='<div class="top"><div class="grow"><h3 id="fhh">Far horizon</h3><div id="fhsum"></div></div><button type="button" class="x" id="fhx" aria-label="Close">&times;</button></div>'+
    '<div class="ctl"><label>Eye <input id="fheye" type="number" step="0.1" min="0" max="50" value="1.5" style="width:58px"> m</label>'+
    '<label>Refraction <select id="fhk"><option value="0.13" selected>normal (k 0.13)</option><option value="0">none (k 0)</option><option value="0.25">strong (k 0.25)</option></select></label>'+
    '<label>Range <select id="fhr"><option value="150">150 km</option><option value="200" selected>200 km</option></select></label>'+
    '<button type="button" id="fhgo">Update</button><button type="button" id="fhtan">Tan Hill</button><button type="button" id="fhmilk">Milk Hill</button><button type="button" id="fhhere">This spot</button></div>'+
    '<div class="body"><canvas id="fhpano" role="img" aria-label="360 degree skyline in four strips, north to east, east to south, south to west, west to north"></canvas><div id="fhlist"></div></div>'+
    '<div id="fhread">Move over the panorama to read a bearing.</div>'+
    '<p id="fhnote">Heights: OS Terrain 50 bare earth, &copy; Crown copyright, Open Government Licence, over Great Britain; sea at 0 m. About 95 m within 60 km and about 190 m beyond, rounded to the nearest metre. Trees and buildings are not in the bare-ground data. Named hills from OpenStreetMap (ODbL). Line of sight only: haze usually hides far hills.</p>';
  document.body.appendChild(d);
  $('fhx').onclick=close;
  $('fhgo').onclick=()=>run(here.lat,here.lon);
  $('fhtan').onclick=()=>goPick(PICKS[0]);
  $('fhmilk').onclick=()=>goPick(PICKS[1]);
  $('fhhere').onclick=()=>{if(spot)goPick({n:'This spot',lat:spot.lat,lon:spot.lon})};
  $('fhpano').addEventListener('pointermove',onMove);
  window.addEventListener('resize',()=>{if(last)draw(last)});
}
let here={lat:51.38136,lon:-1.88388},spot=null;
function goPick(p){here={lat:p.lat,lon:p.lon};run(p.lat,p.lon)}
function close(){const b=$('fhbox');if(b)b.hidden=true;seq++}
function run(lat,lon){
  mount();ensure();
  const id=++seq;here={lat,lon};
  const box=$('fhbox');box.hidden=false;
  $('fhsum').textContent='Working out the skyline…';
  const eye=+$('fheye').value||1.5,k=+$('fhk').value,rmax=+$('fhr').value*1000;
  const t0=performance.now();
  loadNames().then(list=>new Promise(res=>{pending.set(id,res);worker.postMessage({id,lat,lon,eye,k,rmax,rays:3600,step:45,names:list,base:BASE})}))
    .then(d=>{
      if(id!==seq)return;
      if(!d.ok){$('fhsum').textContent='Could not work out the skyline. '+(d.error||'');return}
      last=Object.assign(d.res,{wall_ms:performance.now()-t0});
      show(last);
    }).catch(e=>{if(id===seq)$('fhsum').textContent='Could not load Far horizon. '+(e&&e.message||'')});
}
function show(R){
  const far=R.targets.filter(t=>t.d>=10),vis=far.filter(t=>t.clear>10).length;
  $('fhh').textContent='Far horizon from '+R.lat.toFixed(5)+', '+R.lon.toFixed(5);
  $('fhsum').textContent='Ground '+R.zg.toFixed(1)+' m · eye '+R.eye+' m · k '+R.k+' · to '+(R.rmax/1000)+' km · '+
    vis+' of '+far.length+' named hills and landmarks beyond 10 km visible. '+
    R.tiles.fetched+' tiles, '+(R.tiles.bytes/1e6).toFixed(2)+' MB, '+Math.round(R.wall_ms)+' ms.';
  $('fhtan').classList.toggle('on',Math.abs(R.lat-PICKS[0].lat)<1e-5&&Math.abs(R.lon-PICKS[0].lon)<1e-5);
  $('fhmilk').classList.toggle('on',Math.abs(R.lat-PICKS[1].lat)<1e-5&&Math.abs(R.lon-PICKS[1].lon)<1e-5);
  draw(R);table(R);
}
function shortName(n,narrow){const s=n.replace(/ \(.*\)$/,'');return narrow&&s.length>18?s.slice(0,16)+'…':s}
function draw(R){
  const c=$('fhpano');if(!c)return;const narrow=window.innerWidth<700;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  const W=c.clientWidth||300,H=c.clientHeight||(narrow?180:320);
  c.width=Math.max(1,W*dpr);c.height=Math.max(1,H*dpr);
  const g=c.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);
  g.clearRect(0,0,W,H);g.fillStyle='#fff';g.fillRect(0,0,W,H);
  const rows=4,gap=narrow?16:26,rh=(H-gap*(rows-1))/rows;
  const titles=['North to east','East to south','South to west','West to north'];
  const dirs=['N','NE','E','SE','S','SW','W','NW'];
  const n=R.rays,per=n/rows;
  const lab=pickLabels(R,narrow);
  R._strips=[];
  for(let q=0;q<rows;q++){
    const y0=q*(rh+gap),top=y0+16,bot=y0+rh-12,b0=q*90;
    const X=b=>(b-b0)/90*W;
    let lo=Infinity,hi=-Infinity;
    for(let i=Math.floor(q*per);i<(q+1)*per;i++){const a=R.sky[i];if(a<lo)lo=a;if(a>hi)hi=a}
    lab.filter(t=>t.b>=b0&&t.b<b0+90).forEach(t=>{if(t.ang>hi)hi=t.ang});
    lo-=0.04;hi+=narrow?0.08:0.14;if(!(hi>lo)){lo-=0.2;hi+=0.2}
    const Y=a=>bot-(a-lo)/(hi-lo)*(bot-top);
    const sky=g.createLinearGradient(0,top,0,bot);sky.addColorStop(0,'#bfdbfe');sky.addColorStop(1,'#eff6ff');
    g.fillStyle=sky;g.fillRect(0,top,W,bot-top);
    for(let i=Math.floor(q*per);i<(q+1)*per;i++){
      const x0=X(i/n*360),x1=X((i+1)/n*360)+0.5,f=Math.min(1,R.skyd[i]/R.rmax);
      g.fillStyle='hsl(140,22%,'+(64-36*f).toFixed(0)+'%)';
      g.fillRect(x0,Y(R.sky[i]),Math.max(0.5,x1-x0),bot-Y(R.sky[i])+0.5)}
    g.strokeStyle='#1f2937';g.lineWidth=1;g.beginPath();
    for(let i=Math.floor(q*per);i<(q+1)*per;i++){const x=X((i+0.5)/n*360),y=Y(R.sky[i]);i===Math.floor(q*per)?g.moveTo(x,y):g.lineTo(x,y)}
    g.stroke();g.strokeStyle='#9ca3af';g.strokeRect(0.5,top+0.5,W-1,bot-top);
    g.font=(narrow?'9':'11')+'px system-ui,sans-serif';g.textAlign='center';g.fillStyle='#111';
    const tick=narrow?30:10;
    for(let d=b0;d<=b0+90;d+=tick){const x=Math.max(10,Math.min(W-10,X(d)));g.fillText(d%90===0?dirs[(d/45)%8]+' '+(d%360)+'°':d+'°',x,bot+11)}
    g.textAlign='left';g.font='bold '+(narrow?'10':'11')+'px system-ui,sans-serif';g.fillStyle='#374151';g.fillText(titles[q],4,y0+12);
    const L=lab.filter(t=>t.b>=b0&&t.b<b0+90);
    placeLabels(g,L,X,Y,top,bot,W,narrow);
    R._strips.push({top,bot,b0,lo,hi});
  }
}
function pickLabels(R,narrow){
  const T=R.targets.filter(t=>t.d>=10);
  const chosen=[],seen=new Set();
  const key=T.filter(t=>KEY.has(t.n));
  const hills=T.filter(t=>t.k==='h'&&!KEY.has(t.n)&&t.clear>-30).sort((a,b)=>b.top-a.top);
  const cap=narrow?28:48;
  for(const t of key.concat(hills)){
    if(seen.has(t.n)||chosen.length>=cap)continue;
    const gap=KEY.has(t.n)?0.6:2.2;
    if(chosen.some(c=>Math.abs(((c.b-t.b+540)%360)-180)<gap))continue;
    seen.add(t.n);chosen.push(t)}
  return chosen}
function placeLabels(g,L,X,Y,top,bot,W,narrow){
  g.font=(narrow?'10':'11')+'px system-ui,sans-serif';
  const used=[];
  const order=L.slice().sort((a,b)=>(KEY.has(b.n)-KEY.has(a.n))||b.clear-a.clear);
  let drawn=0;const cap=narrow?5:10;
  for(const t of order){
    if(drawn>=cap&&!KEY.has(t.n))continue;
    let text=shortName(t.n,narrow)+' '+Math.round(t.d)+' km';
    let tw=g.measureText(text).width;
    if(tw>W*0.46){text=shortName(t.n,true);tw=g.measureText(text).width}
    const x=X(t.b),y=Y(t.ang),v=verdict(t.clear);
    const col=v==='visible'?'#15803d':v==='hidden'?'#b91c1c':'#b45309';
    g.strokeStyle=col;g.fillStyle=col;g.lineWidth=1.6;
    if(v==='visible'){g.beginPath();g.arc(x,y,3.2,0,7);g.fill()}
    else if(v==='hidden'){g.beginPath();g.moveTo(x-3.2,y-3.2);g.lineTo(x+3.2,y+3.2);g.moveTo(x+3.2,y-3.2);g.lineTo(x-3.2,y+3.2);g.stroke()}
    else{g.beginPath();g.arc(x,y,3.2,0,7);g.stroke()}
    const shifts=KEY.has(t.n)?[0,-tw*0.55,tw*0.55]:[0];
    let ly=null,lx=0;
    outer:for(const sh of shifts){
      const cx=Math.max(2,Math.min(W-tw-2,x-tw/2+sh));
      for(let yy=y-8;yy>top+10;yy-=12){
        if(!used.some(u=>Math.abs(u.y-yy)<11&&cx<u.x1&&cx+tw>u.x0)){ly=yy;lx=cx;break outer}}}
    if(ly==null)continue;
    used.push({y:ly,x0:lx-1,x1:lx+tw+1});drawn++;
    g.strokeStyle='rgba(0,0,0,.35)';g.lineWidth=.7;g.beginPath();g.moveTo(x,y-(v==='hidden'?4:5));g.lineTo(Math.max(lx,Math.min(lx+tw,x)),ly+2);g.stroke();
    g.lineWidth=3;g.strokeStyle='rgba(255,255,255,.9)';g.strokeText(text,lx,ly);g.fillStyle=col;g.fillText(text,lx,ly)}
}
function table(R){
  const rows=R.targets.filter(t=>t.d>=10&&(KEY.has(t.n)||t.k==='l'));
  const extra=R.targets.filter(t=>t.d>=10&&t.clear>10&&!rows.includes(t)).sort((a,b)=>b.top-a.top).slice(0,24);
  const seen=new Set();
  const all=rows.concat(extra).sort((a,b)=>a.b-b.b).filter(t=>seen.has(t.n)?false:(seen.add(t.n),true));
  const esc=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
  $('fhlist').innerHTML='<table><tr><th>Name</th><th>km</th><th></th><th>Result</th></tr>'+all.map(t=>{
    const v=verdict(t.clear),cls=v==='visible'?'vis':v==='hidden'?'hid':'bor';
    const txt=v==='visible'?'visible, '+Math.round(t.clear)+' m clear':v==='hidden'?'hidden by '+Math.round(-t.clear)+' m':'borderline '+(t.clear>=0?'+':'')+Math.round(t.clear)+' m';
    return '<tr><td>'+esc(t.n)+'</td><td class="num">'+t.d.toFixed(0)+'</td><td class="num">'+t.b.toFixed(0)+'°</td><td class="'+cls+'">'+txt+'</td></tr>'}).join('')+'</table>';
}
function onMove(e){
  if(!last)return;const r=e.target.getBoundingClientRect();
  const y=e.clientY-r.top,strips=last._strips||[];
  let q=strips.findIndex(s=>y>=s.top-8&&y<=s.bot+14);
  if(q<0)q=Math.min(3,Math.max(0,Math.floor(y/Math.max(1,r.height)*4)));
  const b=((e.clientX-r.left)/r.width)*90+(strips[q]?strips[q].b0:q*90);
  const i=Math.min(last.rays-1,Math.max(0,Math.floor(b/360*last.rays)));
  const dirs=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  $('fhread').textContent='Bearing '+b.toFixed(1)+'° ('+dirs[Math.round(b/22.5)%16]+'): skyline '+last.sky[i].toFixed(2)+'°, ground '+(last.skyd[i]/1000).toFixed(1)+' km away, '+last.skyh[i].toFixed(0)+' m.';
}
window.__farHorizon={
  open(ll){spot={lat:+ll.lat,lon:+(ll.lng!=null?ll.lng:ll.lon)};mount();$('fhbox').hidden=false;goPick({n:'This spot',lat:spot.lat,lon:spot.lon})},
  close,picks:PICKS
};
})();
