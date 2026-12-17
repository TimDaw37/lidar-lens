/* LiDAR Lens: live LiDAR visualisation of Terrarium elevation tiles inside a draggable lens.
   WebGL2 (EXT_color_buffer_float) path with a Canvas2D CPU fallback. */
(function(){
'use strict';
const LC=window.LENS_CONFIG;if(!LC)throw new Error('config.js missing (window.LENS_CONFIG)');
// The public Wiltshire worker keeps its own config.js (the county overview at zoom 9, and the long
// "fetched live" note). Fill the keys that file does not have, so a build that copies it still opens
// on Great Ridge, offers the Try links, and searches scheduled-monument names. An explicit tries list,
// a start at zoom 12 or closer, or localSearch:false in config.js is left alone.
if(/^wiltshire$/i.test(LC.areaName||'')){
  if(!LC.tries){LC.tries=[
    {text:'Great Ridge fields',lat:51.1278,lng:-2.1017,z:15},
    {text:'Avebury',lat:51.4286,lng:-1.8543,z:16},
    {text:'Stonehenge',lat:51.1789,lng:-1.8262,z:16},
    {text:'Old Sarum',lat:51.0936,lng:-1.8045,z:16}];
    if(!LC.start||!(LC.start.zoom>=12))LC.start={lat:51.1278,lng:-2.1017,zoom:15}}
  if(LC.localSearch==null)LC.localSearch='nhle_places.json'}
if(typeof LC.linksNote==='string'&&/fetched live|Rest of England/i.test(LC.linksNote))LC.linksNote='Elsewhere:';
// Live mode (LC.live): tiles and records are made on demand from public sources by live-sw.js (a service worker).
// On the first visit the worker isn't in control yet, so register it and reload once it is.
if(LC.live){if(!('serviceWorker' in navigator)){document.addEventListener('DOMContentLoaded',()=>{const m=document.getElementById('msg');if(m){m.textContent='This browser cannot run the live LiDAR (no service workers). Try a current Chrome, Edge, Firefox or Safari.';m.style.display='block'}})}
  else if(!navigator.serviceWorker.controller){navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});navigator.serviceWorker.register('live-sw.js').catch(e=>console.warn('live-sw',e))}
  else navigator.serviceWorker.register('live-sw.js').catch(()=>{})}
const CFG={tiles:LC.tiles.url,minz:LC.tiles.minzoom,maxz:LC.tiles.maxzoom,xo:LC.tiles.crossOrigin||null,bounds:LC.bounds,start:{lat:LC.start.lat,lng:LC.start.lng,z:LC.start.zoom}};
const $=id=>document.getElementById(id);
// Presets (trial on live-test, 15 Nov 2026; brief briefs/2026-11-04-presets-checks-prefetch.md): four named looks in one table (a
// config can replace it with LC.presets). One tap sets mode, sun, exaggeration, radius, colour ramp and contrast. ct is a multiple of
// the view's own default look (MODE_LOOK, release 6), so a preset keeps each view's tuned contrast and gamma; Combined VAT is the default (was Overview until 10 Dec 2026).
const PRESETS=LC.presets||{
  vat:{name:'Combined VAT',short:'VAT',tip:'Hillshade, slope and sky-view blended: the clearest single view of banks, ditches and mounds',mode:10,az:315,el:35,ve:2,rad:10,ct:1,ramp:'grey'},
  overview:{name:'Overview',short:'Over\u00adview',tip:'The general lie of the land',mode:1,az:315,el:35,ve:2,rad:10,ct:1,ramp:'grey'},
  earthworks:{name:'Earthworks',short:'Earth\u00adworks',tip:'Banks, ditches, barrows, enclosures',mode:6,az:315,el:35,ve:2,rad:10,ct:1.2,ramp:'rdbu'},
  lowsun:{name:'Low sun',tip:'Faint banks and lynchets',mode:0,az:315,el:20,ve:3,rad:10,ct:1,ramp:'grey'},
  banks:{name:'Banks and hollows',short:'Banks / hollows',tip:'What is raised (red) and what is sunk (blue)',mode:3,az:315,el:35,ve:2,rad:20,ct:1.2,ramp:'rdbu'},
  hillshade:{name:'Hillshade',short:'Hill\u00adshade',tip:'Single sun from the north-west (315\u00b0), 45\u00b0 up: the traditional view',mode:0,az:315,el:45,ve:1,rad:10,ct:1,ramp:'grey'}};
const PKEYS=['mode','az','el','ve','rad','ramp'];
const P0=PRESETS.vat||PRESETS.overview||PRESETS[Object.keys(PRESETS)[0]];   // opening view: Combined VAT (Tim, 10 Dec 2026, live-test trial); the old Overview hillshade stays a preset and in the mode list
const DEF={va:false,ld0:10,ld1:20,ldh:1.7,mf0:0,mf1:20,mx:2,msh:false,mtl:1.2,mts:0,wat:false,wl:null,mode:P0.mode,az:P0.az,el:P0.el,ve:P0.ve,rad:P0.rad,ramp:P0.ramp,auto:true,ct:1,gm:1,op:1,ls:340,fs:false,sm:false,base:'sat',ana:false,ad:2,ainv:false};
const MODE_RAMP={0:'grey',1:'grey',2:'greyinv',3:'rdbu',4:'grey',5:'grey',6:'rdbu',7:'rdbu',8:'grey',9:'grey',10:'grey',11:'grey',12:'grey',13:'grey',14:'scales'};
const MODE_RANGE={0:[0,1],1:[0.2,1],2:[0,35],3:[-0.5,0.5],4:[0.8,1],5:[0,30],6:[-0.5,0.5],7:[-0.5,0.5],8:[65,90],9:[65,90],10:[0,1],11:[-15,15],12:[2,14],13:[-0.3,0.3],14:[0,1]};
const DIVERGING=m=>m===3||m===6||m===7||m===11||m===13;   // centred on zero, symmetric auto-contrast
const isLRM=m=>m===3||m===6||m===7;          // local relief, red relief, LRM×hillshade
const isHeavy=m=>m===4||m===8||m===9||m===10||m===11||m===12;   // sky-view, the openness modes, openness difference and CVAT share the horizon search
// Openness difference (mode 11): (positive − negative openness)/2, after Yokoyama, Shirasawa and Pike (2002) for openness and Chiba, Kaneta
// and Suzuki (2008) for the difference (the ridge–valley index of red relief image maps). Both come from the one horizon search used by
// modes 8 and 9 (same radius, directions and steps). Degrees; positive = ridges, banks and rims, negative = ditches and hollows.
const isOD=m=>m===11;
// Local dominance (mode 12), after Hesse (2016): an observer ldh metres above each point; LD = mean angle down to every sample on rings
// from ld0 to ld1 metres (1 m apart, or one data pixel when pixels are larger), 24 directions (12 on phones). Degrees; true heights.
const isLD=m=>m===12;
// Per-mode settings: [key, unit, mode]. Saved in share links under the same key; shown only for their mode (#modeparams .mp[data-m]).
const MP=[['ld0',' m',12],['ld1',' m',12],['ldh',' m',12],['mf0',' m',13],['mf1',' m',13],['mx','',13],['mtl','',14],['mts','',14]];
// Multi-scale relief model (mode 13), after Orengo and Petrie (2018). As printed, the sum of differences between successive mean-filtered
// surfaces LP(k^x) - LP((k+1)^x), k = i..n-1, cancels term by term, so MSRM = (LP(i^x) - LP(n^x)) / (n - i): two box filters.
// RVT's msrm (checked 9 Nov 2026) sums the same successive differences and divides by their number, so it agrees; like RVT, fmin is
// raised to the pixel size. i, n from the paper with rr = the mosaic's metres per pixel, so the feature range holds at every zoom.
const isMSRM=m=>m===13;
// Multi-scale topographic position (mode 14), after Lindsay, Cockburn and Russell (2015) and the colour composite of Guyot, Hubert-Moy
// and Lorho (2018). DEV = (z - local mean) / local standard deviation in a square window of radius r (Lindsay's deviation from mean
// elevation), from float64 summed-area tables; DEVmax = the largest |DEV| over the radii of each scale. Scales as in RVT's defaults:
// local 1-5 m (step 1), meso 5-50 m (step 5), broad 50-500 m (step 50); phones use three radii per scale. Brightness per channel is
// 1 - exp(-lightness * |DEVmax|) as in RVT (lightness 1.2); red = broad, green = meso, blue = local. Windows larger than the loaded
// area (120 pixels beyond the view, 64 on phones) are cut at that size, so the broad scale is complete only from about zoom 14 out.
const isMSTP=m=>m===14;
const mstpRGB=()=>isMSTP(S.mode)&&S.ramp==='scales';   // the three-size colour composite (default); any other ramp shows one value
function mstpLegend(){const lim=mstpBroadM!=null&&mstpBroadM<499?' At this zoom the broad size reaches only '+Math.round(mstpBroadM)+' m; zoom out to about 14 for the full 500 m.':'';
  if(mstpRGB())return MODE_LEGEND[14]+lim;
  const w=['the strongest of the three sizes (small 1–5 m, medium 5–50 m, broad 50–500 m)','the small size (1–5 m)','the medium size (5–50 m)','the broad size (50–500 m)'][S.mts|0]||'';
  return 'Along the ramp: how strongly each point stands out from its surroundings at '+w+', from none to most. It does not say whether the ground is raised or sunken'+(S.mts?'':', or which size it stands out at')+'; the three-colour ramp shows the sizes.'+((S.mts|0)===0||(S.mts|0)===3?lim:'')}
const MSTP_SC=[[1,2,3,4,5],[5,10,15,20,25,30,35,40,45,50],[50,100,150,200,250,300,350,400,450,500]],MSTP_PH=[[1,3,5],[5,25,50],[50,250,500]];
function mstpCap(){return phoneLike()?64:120}
// one: 0 = three colours; 1 = strongest, 2 small, 3 medium, 4 broad, as one value (r) for a colour ramp
function mstpField(Hf,W,Hgt,bx,mpp,lt,one){const cap=mstpCap(),sc=(phoneLike()?MSTP_PH:MSTP_SC).map(a=>[...new Set(a.map(r=>Math.min(cap,Math.max(1,Math.round(r/mpp)))))]);
  const m=Math.max(...sc[2]),x0=Math.max(0,bx.x-m),y0=Math.max(0,bx.y-m),x1=Math.min(W,bx.x+bx.w+m),y1=Math.min(Hgt,bx.y+bx.h+m),rw=x1-x0,rh=y1-y0,sw=rw+1;
  let ref=0,nr=0;for(let i=0;i<Hf.length;i+=97)if(Hf[i]>-9000){ref+=Hf[i];nr++}ref=nr?ref/nr:0;
  const S1=new Float64Array(sw*(rh+1)),S2=new Float64Array(sw*(rh+1)),C=new Float64Array(sw*(rh+1));
  for(let y=0;y<rh;y++){let a=0,b=0,c=0;const row=(y+y0)*W+x0,o=(y+1)*sw,u=y*sw;for(let x=0;x<rw;x++){const v=Hf[row+x];if(v>-9000){const d=v-ref;a+=d;b+=d*d;c++}
    S1[o+x+1]=S1[u+x+1]+a;S2[o+x+1]=S2[u+x+1]+b;C[o+x+1]=C[u+x+1]+c}}
  const out=new Float32Array(bx.w*bx.h*4);
  // large areas (full screen) are computed on every second pixel and filled in, so a redraw stays under about half a second
  const st=bx.w*bx.h>(phoneLike()?90000:250000)?2:1;
  for(let j=0;j<bx.h;j+=st)for(let i=0;i<bx.w;i+=st){const X=bx.x+i,Y=bx.y+j,z=Hf[Y*W+X];if(!(z>-9000))continue;const zd=z-ref,lx=X-x0,ly=Y-y0,o=(j*bx.w+i)*4;
    for(let s=0;s<3;s++){let best=0;for(const r of sc[s]){const ax=Math.max(0,lx-r),ay=Math.max(0,ly-r),bx2=Math.min(rw,lx+r+1),by=Math.min(rh,ly+r+1);
        const i00=ay*sw+ax,i01=ay*sw+bx2,i10=by*sw+ax,i11=by*sw+bx2,n=C[i11]-C[i01]-C[i10]+C[i00];if(n<3)continue;
        const mu=(S1[i11]-S1[i01]-S1[i10]+S1[i00])/n,va=(S2[i11]-S2[i01]-S2[i10]+S2[i00])/n-mu*mu,dv=Math.abs((zd-mu)/(Math.sqrt(Math.max(0,va))+1e-6));if(dv>best)best=dv}
      out[o+2-s]=1-Math.exp(-lt*best)}   // s=0 local -> blue, 1 meso -> green, 2 broad -> red
    if(one){const v=one===1?Math.max(out[o],out[o+1],out[o+2]):out[o+4-one];out[o]=v}   // r: the value the ramp shows (g, b then unused)
    out[o+3]=1}
  if(st>1)for(let j=0;j<bx.h;j++)for(let i=0;i<bx.w;i++){if(!(i%2)&&!(j%2))continue;const o=(j*bx.w+i)*4,q=((j&~1)*bx.w+(i&~1))*4;if(out[o+3]||!out[q+3])continue;
    const z=Hf[(bx.y+j)*W+bx.x+i];if(!(z>-9000))continue;out[o]=out[q];out[o+1]=out[q+1];out[o+2]=out[q+2];out[o+3]=1}
  return {out,broadM:Math.max(...sc[2])*mpp}}
let mstpBroadM=null;
function msrmRadii(mpp){const rr=mpp,x=S.mx>=2?2:1,fmin=Math.max(S.mf0,rr),fmax=Math.max(S.mf1,fmin+rr);
  let i=Math.floor(Math.pow((fmin-rr)/(2*rr),1/x)),n=Math.ceil(Math.pow((fmax-rr)/(2*rr),1/x));if(!(i>=0))i=0;if(!(n>i))n=i+1;
  const cap=phoneLike()?64:120;return {i,n,ri:Math.min(cap,Math.pow(i,x)),rn:Math.min(cap,Math.pow(n,x)),capped:Math.pow(n,x)>cap}}
const trueHeights=m=>isCVAT(m)||isLD(m)||m===14;   // modes computed without the vertical exaggeration
function ldDirs(){return phoneLike()?12:24}
const redRel=()=>isOD(S.mode)&&S.ramp==='redrel';   // optional: openness difference drawn with the red relief colour rule (slope as red, mode 6)
// Combined VAT (visualisation for archaeological topography; Kokalj and Somrak 2019): written here from the paper's recipe and RVT's
// published blend settings (Relief Visualization Toolbox, Apache 2.0); no RVT code is copied. VAT = hillshade, then slope (luminosity 50%), positive openness (overlay 50%),
// sky-view factor (multiply 25%); 'general' and 'flat' terrain settings, then CVAT = 50% general over flat. Fixed sun 315°, true heights.
const isCVAT=m=>m===10;
// Per-mode starting look (MODE_LOOK below): each view's own Contrast and Gamma the first time it is opened; see viewSet for
// how a user's own setting is kept per view.
const MODE_LEGEND={10:'Lighter: level or raised, open ground. Darker: steep slopes, ditches and hollows.',
  11:'Lighter: ridges, banks and rims. Darker: ditches, hollows and valleys. Mid grey: level ground or even slopes.',
  13:'Lighter: raised features in the chosen size range (banks, mounds). Darker: sunken ones (ditches, hollows). Mid grey: no relief at that scale.',
  14:'Red: stands out at the broad scale (50–500 m); green: medium (5–50 m); blue: small (1–5 m). Colours add, so white stands out at every scale and black at none.',
  12:'Lighter: points that look down on their surroundings (mounds, banks, rises). Darker: hollows, ditches and ground below higher ground.'};
// Release 6 (11 Nov 2026): defaults reviewed at four sites (Stonehenge downland, Avebury, Savernake woodland, Boscastle coast),
// measuring mean brightness and the share of the screen clipped to black or white (release6-defaults/ on the box). Views that
// opened too dark or clipped heavily were softened: Contrast below 1 widens the 2–98% stretch, Gamma below 1 lifts the mid-tones
// (above 1 darkens). Combined VAT keeps a touch of Tim's 9 Nov punch (Contrast 1.1) with neutral Gamma.
const MODE_LOOK={0:{ct:0.85,gm:0.85},1:{ct:0.6,gm:1.2},2:{ct:0.85,gm:1},4:{ct:0.85,gm:1},8:{ct:0.85,gm:1},9:{ct:0.85,gm:1},10:{ct:1.1,gm:1},11:{ct:0.85,gm:0.85},12:{ct:0.85,gm:1},13:{ct:0.9,gm:0.85},14:{ct:1,gm:0.8}};const lookOf=m=>MODE_LOOK[m]||{ct:1,gm:1};
const presetLook=p=>{const L=lookOf(p.mode);return {ct:Math.round(L.ct*(p.ct||1)*100)/100,gm:L.gm}};
function presetKey(){for(const k in PRESETS){const p=PRESETS[k],L=presetLook(p);if(PKEYS.every(q=>p[q]===S[q])&&Math.abs(L.ct-S.ct)<1e-6&&Math.abs(L.gm-S.gm)<1e-6&&S.auto&&!manual[S.mode])return k}return null}
const CVAT_R1=10,CVAT_R2=20;   // horizon radii in metres: RVT general 10 px, flat 20 px on a 1 m DTM
function phoneLike(){return matchMedia('(pointer:coarse)').matches||matchMedia('(max-width:700px)').matches}
function horizonN(){const p=phoneLike();if(R&&String(R.kind).indexOf('Canvas')===0)return p?{nd:8,ns:6}:{nd:12,ns:10};return p?{nd:8,ns:6}:{nd:16,ns:14}}
const S=Object.assign({},DEF);
let lensC=null; // lens centre in container px
// ---------- hash ----------
function readHash(){const raw=location.hash.slice(1);const out={};
  const m=raw.match(/^(?:map=)?(\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/);   // also accept #zoom/lat/lng (OSM/Leaflet-hash style links)
  if(m){out.c=m[2]+','+m[3]+','+m[1];return out}
  const h=new URLSearchParams(raw);for(const [k,v] of h){out[k]=v}
  if(!out.c&&out.lat&&(out.lng||out.lon))out.c=out.lat+','+(out.lng||out.lon)+','+(out.z||out.zoom||15);   // #lat=..&lng=..&z=..
  return out}
const H0=readHash();
window.addEventListener('hashchange',()=>location.reload());   // a link pasted into an open tab: apply its view (the app's own saveHash uses replaceState, which doesn't fire this)
['mode','az','el','ve','rad','ct','gm','op','ls'].concat(MP.map(q=>q[0])).forEach(k=>{if(H0[k]!==undefined&&!isNaN(+H0[k]))S[k]=+H0[k]});
if(H0.ct===undefined&&H0.gm===undefined){const L0=lookOf(S.mode);S.ct=L0.ct;S.gm=L0.gm}
if(H0.ramp)S.ramp=H0.ramp; else S.ramp=MODE_RAMP[S.mode];
if(H0.auto!==undefined)S.auto=H0.auto==='1'; if(H0.va!==undefined)S.va=H0.va==='1';if(H0.wat!==undefined)S.wat=H0.wat==='1';if(H0.wl!==undefined&&!isNaN(+H0.wl))S.wl=+H0.wl;if(H0.msh!==undefined)S.msh=H0.msh==='1'; if(H0.fs!==undefined)S.fs=H0.fs==='1'; if(H0.sm!==undefined)S.sm=H0.sm==='1'; if(H0.base)S.base=H0.base;
if(LC.anaglyph){if(H0.an==='1')S.ana=true;if(H0.ad!==undefined&&!isNaN(+H0.ad))S.ad=Math.min(4,Math.max(0.25,+H0.ad));if(H0.ai==='1')S.ainv=true}
const manual={}; // per-mode display range when auto contrast is off
// Each view keeps its own look (release 6, Tim 11 Nov 2026): Contrast, Gamma, colour ramp and auto contrast are remembered per
// visualisation for this visit. A view opens with its own default the first time and with the user's own setting when they come
// back to it, so a tweak made for one view no longer carries over into the next. Sun, vertical exaggeration, radius, opacity and
// lens size stay shared. Share links still set the look of the view they open in.
const viewSet={};
const viewDef=m=>({ct:lookOf(m).ct,gm:lookOf(m).gm,ramp:MODE_RAMP[m],auto:DEF.auto,va:DEF.va});
function keepView(m){viewSet[m]={ct:S.ct,gm:S.gm,ramp:S.ramp,auto:S.auto,va:S.va}}
function loadView(m){Object.assign(S,viewSet[m]||viewDef(m))}
function atViewDef(){const d=viewDef(S.mode);return Math.abs(S.ct-d.ct)<1e-6&&Math.abs(S.gm-d.gm)<1e-6&&S.ramp===d.ramp&&(isCVAT(S.mode)?S.va===d.va:S.auto===d.auto)&&!manual[S.mode]}
if(H0.mlo!==undefined&&H0.mhi!==undefined&&isFinite(+H0.mlo)&&isFinite(+H0.mhi))manual[S.mode]=[+H0.mlo,+H0.mhi];
let start=CFG.start; if(H0.c){const p=H0.c.split(',').map(Number); if(p.length===3&&p.every(isFinite))start={lat:p[0],lng:p[1],z:p[2]}}
// ---------- map ----------
const map=L.map('map',{zoomControl:false,maxZoom:20,minZoom:LC.minZoom||8,zoomSnap:0.25,wheelPxPerZoomLevel:90}).setView([start.lat,start.lng],start.z);
const BASES=(LC.basemaps||[
  {id:'sat',name:'Aerial (Esri World Imagery)',url:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',maxNativeZoom:19,attribution:'Imagery &copy; Esri, Maxar, Earthstar Geographics, GIS User Community'},
  {id:'otm',name:'OpenTopoMap (paths, contours)',url:'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',maxNativeZoom:17,attribution:'Map: &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener noreferrer">OpenTopoMap</a> (CC-BY-SA), data &copy; OpenStreetMap contributors, SRTM'},
  {id:'osm',name:'OpenStreetMap',url:'https://tile.openstreetmap.org/{z}/{x}/{y}.png',maxNativeZoom:19,attribution:'&copy; OpenStreetMap contributors'}]);
const baseLayers={},baseById={};BASES.forEach(b=>{const l=b.wms?L.tileLayer.wms(b.url,{layers:b.wms,format:'image/png',version:'1.3.0',maxZoom:20,attribution:b.attribution}):L.tileLayer(b.url,{maxZoom:20,maxNativeZoom:b.maxNativeZoom||19,attribution:b.attribution,subdomains:b.subdomains||'abc'});baseLayers[b.name]=l;baseById[b.id]=l;l._lensId=b.id});
if(!baseById[S.base])S.base=BASES[0].id;baseById[S.base].addTo(map);
map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener noreferrer" title="A JavaScript library for interactive maps">Leaflet</a>');
let CUR_ATT=LC.lidarAttribution||'LiDAR: EA LiDAR Composite DTM 1 m &copy; Environment Agency (OGL)';map.attributionControl.addAttribution(CUR_ATT);
// Multi-country lens (LC.countryText {england|wales|scotland: {lidarAttribution, noLidarText, minzoom, zoomHint}}): the LiDAR credit, the
// 'no LiDAR' text and the live zoom follow the country under the map centre (LC.countryRegions, as the Layers list does)
const CT=LC.countryText||null;
function ctryPip(lat,lng,P){let ins=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const a=P[i],b=P[j];if(((a[0]>lat)!==(b[0]>lat))&&(lng<(b[1]-a[1])*(lat-a[0])/(b[0]-a[0])+a[1]))ins=!ins}return ins}
function ctryName(){const ll=map.getCenter();for(const r of (LC.countryRegions||[]))if(ctryPip(ll.lat,ll.lng,r.poly))return r.c;return LC.defaultCountry||'england'}
function ctry(){return CT?(CT[ctryName()]||{}):{}}
function liveMz(){const c=ctry();return c.minzoom||(LC.live&&LC.live.minzoom)||13}
function applyCtryText(){if(!CT)return;const c=ctry(),a=c.lidarAttribution||LC.lidarAttribution;if(a&&a!==CUR_ATT){map.attributionControl.removeAttribution(CUR_ATT);map.attributionControl.addAttribution(a);CUR_ATT=a}
  const was=NO_LIDAR;NO_LIDAR=c.noLidarText||LC.noLidarText||NO_LIDAR;if(was!==NO_LIDAR&&$('msg')&&$('msg').textContent===was)msg(NO_LIDAR);document.documentElement.dataset.country=ctryName()}
if(CT){map.on('moveend',applyCtryText);setTimeout(applyCtryText,0)}if(LC.extraAttribution)map.attributionControl.addAttribution(LC.extraAttribution);
let smLayer=null;
const titleCtl=L.control({position:'topleft'});titleCtl.onAdd=()=>{const d=$('titlebox');
  // like disableClickPropagation, except a two-finger touchstart reaches the map, so a pinch on the title box zooms the map (it sits inside the map, whose touch-action:none rules out page zoom)
  L.DomEvent.on(d,'mousedown dblclick contextmenu',L.DomEvent.stopPropagation);d._leaflet_disable_click=true;
  d.addEventListener('touchstart',e=>{if(!e.touches||e.touches.length<2)e.stopPropagation()});
  L.DomEvent.disableScrollPropagation(d);return d};titleCtl.addTo(map);
L.control.zoom({position:'topleft'}).addTo(map);
const layersCtl=LC.tidyUI?null:L.control.layers(baseLayers,{},{position:'topleft'}).addTo(map);   // tidyUI: the background choice lives in the panel only (ui.js)   // ui.js adds the historic OS maps to it
map.on('baselayerchange',e=>{S.base=e.layer._lensId;saveHash()});
window.__outlineP=LC.outline?fetchT(LC.outline,null,30000).then(r=>r.json()):null;if(LC.outline){window.__outlineP.then(g=>L.geoJSON(g,{style:{color:'#fff',weight:1.5,dashArray:'4 4',fill:false},interactive:false}).addTo(map)).catch(()=>{})}else L.rectangle(CFG.bounds,{color:'#fff',weight:1,dashArray:'4 4',fill:false,interactive:false}).addTo(map);
// Links to sibling Lenses (config: links:[{text,href}], linksNote), under the title
if(LC.links&&LC.links.length){const tb=$('titlebox'),sub=tb&&tb.querySelector('.sub'),d=document.createElement('div');d.className='xlinks';
  if(LC.linksNote){const n=document.createElement('span');n.className='xn';n.textContent=LC.linksNote+' ';d.appendChild(n)}
  LC.links.forEach((l,i)=>{if(i)d.appendChild(document.createTextNode(' · '));const a=document.createElement('a');a.href=l.href;a.target='_blank';a.rel='noopener noreferrer';a.textContent=l.text;d.appendChild(a)});
  if(sub)sub.after(d);else if(tb)tb.querySelector('h1').after(d)}
if(LC.tries&&LC.tries.length){const tb=$('titlebox'),host=tb&&(tb.querySelector('.xlinks')||tb.querySelector('.sub')||tb.querySelector('h1')),d=document.createElement('div');d.className='tries';
  d.appendChild(document.createTextNode('Try: '));LC.tries.forEach((t,i)=>{if(i)d.appendChild(document.createTextNode(' · '));const a=document.createElement('a');a.href='#';a.textContent=t.text;a.onclick=e=>{e.preventDefault();map.setView([t.lat,t.lng],t.z||15)};d.appendChild(a)});
  if(host)host.after(d)}
document.title=LC.pageTitle||LC.title;{const h=document.querySelector('#titlebox h1'),a=document.querySelector('#titlebox .sub a');if(h)h.textContent=LC.title;if(a&&LC.link){a.textContent=LC.link.text;a.href=LC.link.href}else if(a)a.parentNode.style.display='none'}
L.control.scale({imperial:false,position:'bottomleft'}).addTo(map);
const whereCtl=L.control({position:'bottomleft'});whereCtl.onAdd=()=>{const d=$('where');L.DomEvent.disableClickPropagation(d);return d};whereCtl.addTo(map);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// LC.smLive {url,minZoom,fields}: scheduled monuments read live per view from an ArcGIS layer (e.g. HES, all of Scotland) instead of a static file
let smAb=null,smHave=null;function smLoad(){if(!S.sm||!smLayer)return;const z=map.getZoom(),mz=LC.smLive.minZoom||11;if(z<mz){smLayer.clearLayers();smHave=null;return}
  const v=map.getBounds();if(smHave&&smHave.contains(v))return;const p=v.pad(0.3);if(smAb)smAb.abort();smAb=new AbortController();const ac=smAb;
  const q=new URLSearchParams({where:'1=1',geometry:[p.getWest(),p.getSouth(),p.getEast(),p.getNorth()].join(','),geometryType:'esriGeometryEnvelope',inSR:'4326',outSR:'4326',
    spatialRel:'esriSpatialRelIntersects',outFields:LC.smLive.fields||'DES_REF,DES_TITLE,LINK',returnGeometry:'true',f:'geojson',maxAllowableOffset:String(Math.max(1e-5,40/Math.pow(2,z)))});
  fetchT(LC.smLive.url+'/query?'+q,{signal:ac.signal},15000).then(r=>r.json()).then(g=>{if(ac.signal.aborted)return;smLayer.clearLayers();
    (g.features||[]).forEach(f=>{const pr=f.properties||{};f.properties={Name:pr.DES_TITLE||'',ListEntry:pr.DES_REF||'',hyperlink:/^https?:\/\//.test(pr.LINK||'')?pr.LINK:''}});smLayer.addData(g);smHave=p}).catch(()=>{})}
function setSM(on){if(LC.smLive){if(!smLayer){smLayer=L.geoJSON(null,{style:{color:'#ef4444',weight:2,fill:false},onEachFeature:(f,l)=>l.bindPopup('<b>'+esc(f.properties.Name)+'</b><br>'+esc(f.properties.ListEntry)+(f.properties.hyperlink?'<br><a href="'+f.properties.hyperlink+'" target="_blank" rel="noopener noreferrer">'+(LC.smLinkLabel||'Record')+'</a>':''))});map.on('moveend',smLoad)}
  if(on){smLayer.addTo(map);smLoad()}else map.removeLayer(smLayer);return}
  if(on&&!smLayer){fetchT(LC.scheduledOverlay||'scheduled_monuments.geojson',null,30000).then(r=>r.json()).then(g=>{smLayer=L.geoJSON(g,{style:{color:'#ef4444',weight:2,fill:false},onEachFeature:(f,l)=>l.bindPopup('<b>'+(f.properties.Name||'')+'</b><br>List entry '+(f.properties.ListEntry||'')+(f.properties.hyperlink?'<br><a href="'+f.properties.hyperlink+'" target="_blank" rel="noopener noreferrer">'+(LC.smLinkLabel||'NHLE entry')+'</a>':''))});if(S.sm)smLayer.addTo(map)})}
  else if(smLayer){on?smLayer.addTo(map):map.removeLayer(smLayer)}}
// optional place-name labels (LC.placeNames: GeoJSON points with properties.n = label, te = type); settlements from z12, other names from z14
if(LC.placeNames){const pnG=L.layerGroup().addTo(map);let pnF=[];
  const pnDraw=()=>{pnG.clearLayers();const z=map.getZoom(),b=map.getBounds().pad(0.2);if(z<12)return;
    for(const f of pnF){const p=f.properties,c=f.geometry.coordinates;if(p.te!=='Settlement'&&z<14)continue;if(!b.contains([c[1],c[0]]))continue;
      L.marker([c[1],c[0]],{interactive:false,keyboard:false,icon:L.divIcon({className:'pn'+(p.te==='Settlement'?' pns':''),html:'<span></span>',iconSize:[6,6]})})
       .bindTooltip(p.n.replace(/&/g,'&amp;').replace(/</g,'&lt;'),{permanent:true,direction:'right',offset:[4,0],className:'pnl'}).addTo(pnG)}};
  fetchT(LC.placeNames,null,30000).then(r=>r.json()).then(g=>{pnF=g.features;window.__placeNames=pnF;pnDraw()}).catch(()=>{});map.on('zoomend moveend',pnDraw)}
// ---------- lens element ----------
const lensEl=$('lens'), cv=$('gl');
function mapSize(){const s=map.getSize();return [s.x,s.y]}
function defaultLensC(){const [w,h]=mapSize();const tb0=$('titlebox');
  // phone held sideways: put the lens beside the title box, centred top to bottom
  if(h<=500&&matchMedia('(pointer:coarse)').matches&&tb0){const r=tb0.getBoundingClientRect().right-map.getContainer().getBoundingClientRect().left;return [Math.min(w-S.ls/2-8,Math.max(w*0.5,r+S.ls/2+8)),h/2]}
  if(w>=700)return [w*0.42,h*0.5];
  // phone: below the title and the layers button, and above the readout / mode strip
  const top=topClear();
  return [w/2,Math.max(S.ls/2+8,Math.min(h-S.ls/2-108,Math.max(top+S.ls/2,h*0.42)))]}
function topClear(){const mapR=map.getContainer().getBoundingClientRect(),stack=document.querySelector('.leaflet-top.leaflet-left');
  if(stack)return stack.getBoundingClientRect().bottom-mapR.top+8;return titleClear()}
function titleClear(){const mapR=map.getContainer().getBoundingClientRect(),tb=$('titlebox');return (tb?tb.getBoundingClientRect().bottom-mapR.top:56)+8}
function sheetOpen(){return matchMedia('(max-width:700px) and (pointer:coarse)').matches&&$('panel')&&!$('panel').classList.contains('hide')}
// Phone sheet: the lens sits between the title and the mode strip. It is narrower than the screen, so it clears the layers button by being centred.
let sheetSaved=null,sheetCap=null;
function sheetBand(){const mh=mapSize()[1],top=titleClear(),bot=mh*0.5-58;return {top,bot,cap:Math.max(150,Math.min(600,Math.floor(bot-top)-4))}}
function syncLs(){const e=$('ls');if(e)e.value=S.ls;const v=$('lsv');if(v)v.textContent=S.ls+' px'}
function placeLens(){const [mw,mh]=mapSize();if(!S.fs){if(sheetOpen()){const b=sheetBand();if(sheetSaved==null)sheetSaved=S.ls;sheetCap=b.cap;if(S.ls>b.cap){S.ls=b.cap;syncLs()}
    const r=S.ls/2,top=b.top+r,bot=b.bot-r;lensC[0]=Math.max(r,Math.min(mw-r,lensC[0]));lensC[1]=bot>=top?Math.max(top,Math.min(bot,lensC[1])):top}
  else{if(sheetSaved!=null){if(sheetCap!=null&&S.ls===sheetCap){S.ls=sheetSaved;syncLs()}sheetSaved=sheetCap=null}
    const r=S.ls/2,cl=(v,m)=>Math.max(Math.min(r,m/2),Math.min(Math.max(m-r,m/2),v));lensC=[cl(lensC[0],mw),cl(lensC[1],mh)];
    if(matchMedia('(max-width:700px) and (pointer:coarse)').matches){const edge=topClear()+r,low=mh-r-108;if(low>edge)lensC[1]=Math.max(edge,Math.min(low,lensC[1]))}}}
  const r=S.ls/2;lensEl.style.width=lensEl.style.height=S.ls+'px';lensEl.style.left=(lensC[0]-r)+'px';lensEl.style.top=(lensC[1]-r)+'px';lensEl.classList.toggle('fs',S.fs);if(window.__placeInfoCard)window.__placeInfoCard();if(LC.live&&window.__lensMos)scheduleMosaic()}
if(matchMedia('(max-width:700px),(max-height:500px) and (pointer:coarse)').matches)$('panel').classList.add('hide');
(function initLens(){const [w,h]=mapSize();
  if(H0.l){const p=H0.l.split(',').map(Number);if(p.length>=2&&p.every(isFinite)){const cp=map.latLngToContainerPoint([p[0],p[1]]);lensC=[cp.x,cp.y]}}
  S.ls=Math.min(S.ls,Math.max(150,Math.min(w,h)-40));if(!lensC||lensC[0]<0||lensC[1]<0||lensC[0]>w||lensC[1]>h)lensC=defaultLensC();placeLens()})();
// config startInLens: on first load (no #c in the link) pan so the start point sits at the lens centre, not the map centre
if(LC.startInLens&&!H0.c&&!H0.l&&lensC){const cp=map.latLngToContainerPoint([start.lat,start.lng]);map.panBy([cp.x-lensC[0],cp.y-lensC[1]],{animate:false})}
let drag=null,justDragged=0;
function startDrag(e,resize){if(S.fs)return false;e.preventDefault();e.stopPropagation();try{e.target.setPointerCapture(e.pointerId)}catch(_){}
  drag={resize,x:e.clientX,y:e.clientY,c:lensC.slice(),id:e.pointerId};lensEl.classList.add('dragging');return true}
function moveDrag(e){if(!drag||e.pointerId!==drag.id)return;const rect=map.getContainer().getBoundingClientRect();
  if(drag.resize){const d=Math.hypot(e.clientX-rect.left-lensC[0],e.clientY-rect.top-lensC[1]);S.ls=Math.round(Math.max(150,Math.min(600,d*2)));$('ls').value=S.ls;$('lsv').textContent=S.ls+' px'}
  else{lensC=[Math.max(0,Math.min(rect.width,drag.c[0]+e.clientX-drag.x)),Math.max(0,Math.min(rect.height,drag.c[1]+e.clientY-drag.y))]}
  bumpShade();placeLens();requestRender(true)}
function endDrag(e){if(drag&&(!e||e.pointerId===drag.id)){const moved=Math.hypot(e?e.clientX-drag.x:0,e?e.clientY-drag.y:0)>2;drag=null;lensEl.classList.remove('dragging');if(moved)justDragged=Date.now();saveHash();requestRender()}}
// rim, grip and resize handle are the only parts of the lens that take pointer events
let sunDrag=null;
function setSunFrom(e){const rect=map.getContainer().getBoundingClientRect();const x=e.clientX-rect.left-lensC[0],y=e.clientY-rect.top-lensC[1];S.az=Math.round((Math.atan2(x,-y)*180/Math.PI+360)%360);bumpShade();syncUI();requestRender()}
lensEl.querySelector('svg.rim circle').addEventListener('pointerdown',e=>{if(matchMedia('(pointer:coarse)').matches){e.preventDefault();e.stopPropagation();try{e.target.setPointerCapture(e.pointerId)}catch(_){}sunDrag=e.pointerId;setSunFrom(e)}else startDrag(e,false)});
lensEl.querySelector('.g').addEventListener('pointerdown',e=>startDrag(e,false));
lensEl.querySelector('.h').addEventListener('pointerdown',e=>startDrag(e,true));
['pointermove'].forEach(t=>document.addEventListener(t,e=>{if(sunDrag!=null&&e.pointerId===sunDrag){setSunFrom(e);return}moveDrag(e)},true));
['pointerup','pointercancel'].forEach(t=>document.addEventListener(t,e=>{if(sunDrag!=null&&e.pointerId===sunDrag){sunDrag=null;bumpShade();saveHash();return}endDrag(e)},true));
function inLens(cx,cy){if(S.fs||!lensC)return false;const r=map.getContainer().getBoundingClientRect();return Math.hypot(cx-r.left-lensC[0],cy-r.top-lensC[1])<=S.ls/2}
// Shift/Alt + drag inside the lens moves it (desktop); capture phase so Leaflet never sees it
const mc=map.getContainer();
mc.addEventListener('pointerdown',e=>{if((e.shiftKey||e.altKey)&&e.isPrimary&&inLens(e.clientX,e.clientY)&&!e.target.closest('.leaflet-control')){startDrag(e,false)}},true);
['mousedown','touchstart'].forEach(t=>mc.addEventListener(t,e=>{if(drag){e.stopPropagation();if(e.cancelable)e.preventDefault()}},{capture:true,passive:false}));
mc.addEventListener('click',e=>{if(Date.now()-justDragged<350){e.stopPropagation();e.preventDefault()}},true);
// ---------- tiles ----------
const tileCache=new Map();
// live mode, first visit: tiles asked for before the service worker controls the page would go to the static host and 404,
// so hold them back; the page reloads as soon as the worker takes over (see above)
const SW_WAIT=!!(LC.live&&('serviceWorker' in navigator)&&!navigator.serviceWorker.controller);
function tileRange(z){const p1=map.project(CFG.bounds[1],z),p0=map.project(CFG.bounds[0],z);
  return {x0:Math.floor(Math.min(p0.x,p1.x)/256),x1:Math.floor(Math.max(p0.x,p1.x)/256),y0:Math.floor(Math.min(p0.y,p1.y)/256),y1:Math.floor(Math.max(p0.y,p1.y)/256)}}
// GEM-15 marker (blue = 2 mod 4) read from the tile itself, so the note and credit also show when the tile comes from a cache and the worker sends no message
// Seabed (LC.seabed, live TEST): blue = 1 mod 4 (EMODnet) or 3 mod 4 (multibeam patch), counted the same way into SB (and SBM: any multibeam)

// Terrarium tiles are fetched as PNG bytes and decoded on the CPU (17 Nov 2026), then the heights
// are uploaded as float32, so a phone or in-app browser that would transcode <img> or shade in
// half precision cannot stair-step the DTM. decodePngRgba handles the 8-bit RGBA tiles the worker
// serves; inflate is a small zlib decoder used when DecompressionStream is absent.
// Minimal 8-bit PNG (non-interlaced, colour types 2 and 6, and 0/4/3) to RGBA, plus zlib inflate.
function inflateZlib(input){
  const u8=input instanceof Uint8Array?input:new Uint8Array(input);
  if(u8.length<6) throw new Error('short zlib');
  const cmf=u8[0], flg=u8[1];
  if((cmf&0x0f)!==8) throw new Error('zlib method');
  if(((cmf<<8)|flg)%31!==0) throw new Error('zlib check');
  if(flg&0x20) throw new Error('zlib dict');
  return inflateRaw(u8.subarray(2, u8.length-4)); // drop adler32
}

function inflateRaw(src){
  let p=0, bit=0, acc=0;
  const bits=n=>{
    while(bit<n){ if(p>=src.length) throw new Error('inflate eof'); acc|=src[p++]<<bit; bit+=8; }
    const v=acc&((1<<n)-1); acc>>=n; bit-=n; return v;
  };
  const out=[];
  const lensOrder=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
  const baseLen=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
  const extraLen=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
  const baseDist=[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
  const extraDist=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
  function build(lengths){
    const max=Math.max.apply(null,lengths), count=new Uint16Array(max+1), first=new Uint16Array(max+1);
    for(let i=0;i<lengths.length;i++) if(lengths[i]) count[lengths[i]]++;
    let code=0; first[0]=0;
    for(let l=1;l<=max;l++){ code=(code+count[l-1])<<1; first[l]=code; }
    const sym=new Int32Array(1<<max).fill(-1);
    const off=first.slice();
    // We'll decode slowly by walking bits (no table packing for clarity)
    const map=new Map();
    const next=first.slice();
    for(let i=0;i<lengths.length;i++){ const l=lengths[i]; if(!l) continue; const c=next[l]++; map.set((l<<16)|c, i); }
    return {max, map, decode(){
      let c=0;
      for(let l=1;l<=max;l++){ c=(c<<1)|bits(1); const s=map.get((l<<16)|c); if(s!==undefined) return s; }
      throw new Error('bad huffman');
    }};
  }
  const fixedLit=(function(){
    const L=new Uint8Array(288);
    for(let i=0;i<144;i++)L[i]=8; for(let i=144;i<256;i++)L[i]=9; for(let i=256;i<280;i++)L[i]=7; for(let i=280;i<288;i++)L[i]=8;
    return L;
  })();
  const fixedDist=new Uint8Array(32).fill(5);
  for(;;){
    const bfinal=bits(1), typ=bits(2);
    if(typ===3) throw new Error('bad block');
    if(typ===0){
      acc=0; bit=0;
      if(p+4>src.length) throw new Error('stored');
      const len=src[p]|(src[p+1]<<8), nlen=src[p+2]|(src[p+3]<<8); p+=4;
      if((len^0xffff)!==nlen) throw new Error('stored nlen');
      for(let i=0;i<len;i++) out.push(src[p++]);
    } else {
      let lit, dist;
      if(typ===1){ lit=build(fixedLit); dist=build(fixedDist); }
      else {
        const hlit=bits(5)+257, hdist=bits(5)+1, hclen=bits(4)+4;
        const cl=new Uint8Array(19);
        for(let i=0;i<hclen;i++) cl[lensOrder[i]]=bits(3);
        const clt=build(cl);
        const lengths=new Uint8Array(hlit+hdist);
        for(let i=0;i<lengths.length;){
          const s=clt.decode();
          if(s<16){ lengths[i++]=s; }
          else if(s===16){ let n=bits(2)+3, v=lengths[i-1]; while(n--) lengths[i++]=v; }
          else if(s===17){ let n=bits(3)+3; while(n--) lengths[i++]=0; }
          else { let n=bits(7)+11; while(n--) lengths[i++]=0; }
        }
        lit=build(lengths.subarray(0,hlit));
        dist=build(lengths.subarray(hlit));
      }
      for(;;){
        const s=lit.decode();
        if(s<256) out.push(s);
        else if(s===256) break;
        else {
          const k=s-257, L=baseLen[k]+(extraLen[k]?bits(extraLen[k]):0);
          const dsym=dist.decode(), D=baseDist[dsym]+(extraDist[dsym]?bits(extraDist[dsym]):0);
          const start=out.length-D;
          if(start<0) throw new Error('bad dist');
          for(let i=0;i<L;i++) out.push(out[start+i]);
        }
      }
    }
    if(bfinal) break;
  }
  return new Uint8Array(out);
}

function decodePngRgba(buf){
  const u8=buf instanceof Uint8Array?buf:new Uint8Array(buf);
  const sig=[137,80,78,71,13,10,26,10];
  for(let i=0;i<8;i++) if(u8[i]!==sig[i]) throw new Error('not png');
  const dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
  let off=8,w=0,h=0,depth=0,ctype=0,inter=0,pal=null,trns=null;
  const parts=[];
  while(off+12<=u8.length){
    const len=dv.getUint32(off), typ=String.fromCharCode(u8[off+4],u8[off+5],u8[off+6],u8[off+7]);
    const data=u8.subarray(off+8,off+8+len);
    if(typ==='IHDR'){ w=dv.getUint32(off+8); h=dv.getUint32(off+12); depth=u8[off+16]; ctype=u8[off+17]; inter=u8[off+20]; }
    else if(typ==='PLTE') pal=data;
    else if(typ==='tRNS') trns=data;
    else if(typ==='IDAT') parts.push(data);
    else if(typ==='IEND') break;
    off+=12+len;
  }
  if(depth!==8) throw new Error('png depth '+depth);
  if(inter) throw new Error('png interlace');
  let clen=0; for(const p of parts) clen+=p.length;
  const comp=new Uint8Array(clen); let o=0; for(const p of parts){ comp.set(p,o); o+=p.length; }
  const raw=inflateZlib(comp);
  const bpp=ctype===6?4:ctype===2?3:ctype===4?2:1; // 0 gray, 3 indexed, 4 grayA, 2 rgb, 6 rgba
  const stride=w*bpp, rgba=new Uint8ClampedArray(w*h*4);
  let rp=0, prev=new Uint8Array(stride), row=new Uint8Array(stride);
  const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c};
  for(let y=0;y<h;y++){
    const filt=raw[rp++];
    for(let x=0;x<stride;x++){
      const v=raw[rp++], a=x>=bpp?row[x-bpp]:0, b=prev[x], c=x>=bpp?prev[x-bpp]:0;
      let r;
      if(filt===0) r=v;
      else if(filt===1) r=(v+a)&255;
      else if(filt===2) r=(v+b)&255;
      else if(filt===3) r=(v+((a+b)>>1))&255;
      else if(filt===4) r=(v+paeth(a,b,c))&255;
      else throw new Error('png filter '+filt);
      row[x]=r;
    }
    for(let x=0;x<w;x++){
      const q=(y*w+x)*4;
      if(ctype===6){ rgba[q]=row[x*4]; rgba[q+1]=row[x*4+1]; rgba[q+2]=row[x*4+2]; rgba[q+3]=row[x*4+3]; }
      else if(ctype===2){ rgba[q]=row[x*3]; rgba[q+1]=row[x*3+1]; rgba[q+2]=row[x*3+2]; rgba[q+3]=255; }
      else if(ctype===0){ rgba[q]=rgba[q+1]=rgba[q+2]=row[x]; rgba[q+3]=trns&&trns.length&&row[x]===trns[0]?0:255; }
      else if(ctype===4){ rgba[q]=rgba[q+1]=rgba[q+2]=row[x*2]; rgba[q+3]=row[x*2+1]; }
      else if(ctype===3){ const i=row[x]*3; rgba[q]=pal[i]; rgba[q+1]=pal[i+1]; rgba[q+2]=pal[i+2]; rgba[q+3]=trns&&x<trns.length? /* wrong */ (trns[row[x]]!==undefined?trns[row[x]]:255):255; if(trns&&row[x]<trns.length) rgba[q+3]=trns[row[x]]; }
      else throw new Error('png ctype '+ctype);
    }
    prev.set(row);
  }
  if(rp!==raw.length) { /* trailing ok */ }
  return {w,h,rgba};
}

function heightsFromRgba(rgba){
  const n=rgba.length>>2, h=new Float32Array(n);
  for(let i=0,o=0;i<n;i++,o+=4) h[i]=rgba[o+3]<128?-9999:rgba[o]*256+rgba[o+1]+rgba[o+2]/256-32768;
  return h;
}

function tileUrl(z,x,y,fine){return CFG.tiles.replace('{z}',z).replace('{x}',x).replace('{y}',y)+(fine?'?fine=1':'')}
function canvasFromRgba(rgba,w,h){const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');
  const data=rgba instanceof Uint8ClampedArray?rgba:new Uint8ClampedArray(rgba);
  g.putImageData(new ImageData(data,w,h),0,0);c.rgba=data;c.h=heightsFromRgba(data);c.tw=w;c.th=h;return c}
async function loadTileCanvas(url){
  const r=await fetchT(url,null,90000);if(!r.ok)throw new Error('tile '+r.status);
  const buf=await r.arrayBuffer();
  try{const d=decodePngRgba(buf);return canvasFromRgba(d.rgba,d.w,d.h)}
  catch(err){
    const blob=new Blob([buf],{type:'image/png'});
    let bmp=null;
    if(typeof createImageBitmap==='function'){
      try{bmp=await createImageBitmap(blob,{colorSpaceConversion:'none',premultiplyAlpha:'none'})}
      catch(e){try{bmp=await createImageBitmap(blob)}catch(e2){bmp=null}}
    }
    if(!bmp)throw err;
    const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;
    const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(bmp,0,0);
    const id=g.getImageData(0,0,c.width,c.height);if(bmp.close)bmp.close();
    c.rgba=id.data;c.h=heightsFromRgba(id.data);c.tw=c.width;c.th=c.height;return c}
}
function finishTile(t,k,img){t.img=img;t.ok=true;t.failed=false;t.cbs.forEach(f=>f());t.cbs=[];pokeLens();if(LC.fallback||LC.seabed)setTimeout(()=>gemScan(k,img),0)}
function failTile(t){t.failed=true;const c=t.cbs;t.cbs=[];c.forEach(f=>f());pokeLens()}

let gemCv=null;function gemScan(k,img){if(typeof FB==='undefined'||!FB)return;const nG=!!LC.fallback&&!FB.get(k),nS=!!LC.seabed&&!SBD.has(k);if(!nG&&!nS)return;try{
  let d=img&&img.rgba;if(!d){if(!gemCv){gemCv=document.createElement('canvas');gemCv.width=gemCv.height=256}
    const g=gemCv.getContext('2d',{willReadFrequently:true});g.clearRect(0,0,256,256);g.drawImage(img,0,0);d=g.getImageData(0,0,256,256).data}
  let c=null,sc=null,mb=false;
  for(let i=0;i<d.length;i+=4)if(d[i+3]>=128){const b=d[i+2]&3;if(!b)continue;const p=i>>2,q=((p>>12)<<4)|((p&255)>>4);if(b===2){if(nG)(c||(c=new Uint16Array(256)))[q]++}else if(nS){(sc||(sc=new Uint16Array(256)))[q]++;if(b===3)mb=true}}   // GEM-15 / seabed pixel counts in 16x16 cells of 16 px
  if(nS){SBD.add(k);if(sc)SB.set(k,sc);if(mb)SBM.add(k)}
  if(nG){if(c)FB.set(k,c);else if(FB.has(k))FB.set(k,new Uint16Array(256))}
  if(c||sc||nG&&FB.has(k)||nS)fbCheck()}catch(e){}}
function getTile(z,x,y,cb){if(SW_WAIT)return null;const k=z+'/'+x+'/'+y;let t=tileCache.get(k);
  if(t){if(t.ok)return t.img; if(!t.failed&&cb)t.cbs.push(cb); return null}
  t={img:null,ok:false,failed:false,cbs:cb?[cb]:[]};tileCache.set(k,t);
  loadTileCanvas(tileUrl(z,x,y)).then(img=>finishTile(t,k,img),()=>failTile(t));return null}
// ---------- mosaic state ----------
let MZ=null; // {zt,x0,y0,nx,ny,w,h,key}
// Extra data px a mode looks beyond the lens (the 96 px margin already covers it unless the radius is large). Capped so a phone does not fetch many more tiles.
function needPx(zt){const c=map.getCenter(),mpp=156543.03392*Math.cos(c.lat*Math.PI/180)/Math.pow(2,zt);if(isMSRM(S.mode))return msrmRadii(mpp).rn+2;if(isMSTP(S.mode))return mstpCap();const r=isOD(S.mode)?S.rad:isLD(S.mode)?Math.max(S.ld0,S.ld1):0;if(!r)return 0;return Math.min(phoneLike()?64:120,Math.max(2,r/mpp))}
function wantMosaic(){const z=map.getZoom();const zt=Math.max(CFG.minz,Math.min(CFG.maxz,Math.round(z)));
  const sc=Math.pow(2,z-zt),tl=map.containerPointToLayerPoint([0,0]).add(map.getPixelOrigin());const [w,h]=mapSize();
  let ax0=tl.x/sc-128,ay0=tl.y/sc-128,ax1=(tl.x+w)/sc+128,ay1=(tl.y+h)/sc+128;const R=tileRange(zt);
  // live mode: every tile costs a fetch from the EA, so only cover the lens (plus a margin), not the whole screen
  if(LC.live&&!S.fs&&lensC){const r=S.ls/2+Math.max(96,needPx(zt)*sc+8);ax0=Math.max(ax0,(tl.x+lensC[0]-r)/sc);ay0=Math.max(ay0,(tl.y+lensC[1]-r)/sc);ax1=Math.min(ax1,(tl.x+lensC[0]+r)/sc);ay1=Math.min(ay1,(tl.y+lensC[1]+r)/sc)}
  const x0=Math.max(R.x0,Math.floor(ax0/256)),x1=Math.min(R.x1,Math.floor(ax1/256)),y0=Math.max(R.y0,Math.floor(ay0/256)),y1=Math.min(R.y1,Math.floor(ay1/256));
  if(x1<x0||y1<y0)return null;
  return {zt,x0,y0,nx:x1-x0+1,ny:y1-y0+1,w:(x1-x0+1)*256,h:(y1-y0+1)*256,key:[zt,x0,y0,x1,y1].join(',')}}
function view(){const z=map.getZoom();const sc=Math.pow(2,z-MZ.zt);const tl=map.containerPointToLayerPoint([0,0]).add(map.getPixelOrigin());
  const lat=map.getCenter().lat;return {sc,tl:[tl.x,tl.y],org:[MZ.x0*256,MZ.y0*256],mpp:156543.03392*Math.cos(lat*Math.PI/180)/Math.pow(2,MZ.zt)}}
// ---------- colour ramps ----------
// Stops are interpolated in Oklab so equal steps in the data look even. rdbu is ColorBrewer RdBu (11), pinned so the middle is neutral grey: relief modes map zero there.
const RAMPS={grey:['#000000','#ffffff'],greyinv:['#ffffff','#000000'],
 viridis:['#440154','#482878','#3e4989','#31688e','#26828e','#1f9e89','#35b779','#6ece58','#b5de2b','#fde725'],
 magma:['#000004','#1b1044','#3b0f70','#641a80','#8c2981','#b5367a','#de4968','#f66e5b','#fe9f6d','#fecf92','#fcfdbf'],
 rdbu:['#053061','#2166ac','#4393c3','#92c5de','#d1e5f0','#f7f7f7','#fddbc7','#f4a582','#d6604d','#b2182b','#67001f'],
 terrain:['#1a4d2e','#4f7942','#a3b86c','#e8d8a0','#b08b5a','#7a5c3e','#ffffff'],
 cividis:['#00224e','#0d2e6b','#2a4068','#48546a','#666970','#847f71','#a3976c','#c2b15e','#e1cc4e','#fee838']};
function s2lin(c){c/=255;return c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4)}
function lin2s(c){c=c<=0.0031308?12.92*c:1.055*Math.pow(Math.max(0,c),1/2.4)-0.055;return Math.round(Math.min(255,Math.max(0,c*255)))}
function rgbToOklab(r,g,b){const R=s2lin(r),G=s2lin(g),B=s2lin(b);
  const l=Math.cbrt(0.4122214708*R+0.5363325363*G+0.0514459929*B),m=Math.cbrt(0.2119034982*R+0.6806995451*G+0.1073969566*B),s=Math.cbrt(0.0883024619*R+0.2817188376*G+0.6299787005*B);
  return [0.2104542553*l+0.7936177850*m-0.0040720468*s,1.9779984951*l-2.4285922050*m+0.4505937099*s,0.0259040371*l+0.7827717662*m-0.8086757660*s]}
function oklabToRgb(L,a,b){const l=L+0.3963377774*a+0.2158037573*b,m=L-0.1055613458*a-0.0638541728*b,s=L-0.0894841775*a-1.2914855480*b,l3=l*l*l,m3=m*m*m,s3=s*s*s;
  return [lin2s(4.0767416621*l3-3.3077115913*m3+0.2309699292*s3),lin2s(-1.2684380046*l3+2.6097574011*m3-0.3413193965*s3),lin2s(-0.0041960863*l3-0.7034186147*m3+1.7076147010*s3)]}
function rampBytes(name){const hex=(RAMPS[name]||RAMPS.grey);const st=hex.map(h=>rgbToOklab(parseInt(h.substr(1,2),16),parseInt(h.substr(3,2),16),parseInt(h.substr(5,2),16)));
  const mid=name==='rdbu'?[parseInt('f7',16),parseInt('f7',16),parseInt('f7',16)]:null;const a=new Uint8Array(256*4);
  for(let i=0;i<256;i++){let R,G,B;if(mid&&(i===127||i===128)){R=mid[0];G=mid[1];B=mid[2]}
    else{const t=i/255*(st.length-1),k=Math.min(st.length-2,Math.floor(t)),f=t-k;const c=oklabToRgb(st[k][0]*(1-f)+st[k+1][0]*f,st[k][1]*(1-f)+st[k+1][1]*f,st[k][2]*(1-f)+st[k+1][2]*f);R=c[0];G=c[1];B=c[2]}
    a[i*4]=R;a[i*4+1]=G;a[i*4+2]=B;a[i*4+3]=255}return a}
// ---------- renderer ----------
let R=null; const forceCPU=/[?&](?:cpu=1|renderer=cpu)\b/i.test(location.search); const forceHitFail=/[?&]hittest=fail/.test(location.search); let heightTest={ok:null,label:'height test not run'};
function msg(t,ms){const m=$('msg');m.textContent=t;m.style.display=t?'block':'none';if(ms)setTimeout(()=>{if(m.textContent===t)m.style.display='none'},ms)}
// ===== WebGL2 =====
function glOK(){try{const t=document.createElement('canvas').getContext('webgl2');return !!(t&&t.getExtension('EXT_color_buffer_float'))}catch(e){return false}}
const GL_VS=`#version 300 es
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.0-1.0,0.0,1.0);}`;
const GL_HEAD=`#version 300 es
precision highp float;precision highp int;out vec4 o;`;
const GL_VAL=GL_HEAD+`uniform sampler2D H;uniform sampler2D B;uniform sampler2D B4;uniform int mode,hnd,hns,msi;uniform float msd;uniform float mpp,ve,az,el,radpx,cr1,cr2,ld0,ld1,ldh;uniform int ldn;
ivec2 SZ;float hh(ivec2 q){return texelFetch(H,clamp(q,ivec2(0),SZ-1),0).r;}
float shade(vec3 n,float a,float e){return max(0.0,dot(n,vec3(sin(a)*cos(e),cos(a)*cos(e),sin(e))));}
// One horizon search (Zaksek, Ostir, Kokalj 2011; Yokoyama, Shirasawa, Pike 2002). hnd/hns are smaller on a phone.
float horizon(ivec2 p,float h0){float acc=0.0;float nd=float(max(hnd,1));float ns=float(max(hns,1));
 for(int k=0;k<16;k++){if(k>=hnd) break;float t=float(k)*6.2831853/nd;vec2 dv=vec2(cos(t),sin(t));
  float mx=-1.5707963;float mn=1.5707963;bool hit=false;
  for(int s=1;s<=14;s++){if(s>hns) break;float dist=max(1.0,radpx*pow(float(s)/ns,1.6));
   ivec2 q=p+ivec2(round(dv*dist));float hq=hh(q);if(hq<-9000.0) continue;
   float ang=atan((hq-h0)*ve,dist*mpp);mx=max(mx,ang);mn=min(mn,ang);hit=true;}
  if(!hit){mx=0.0;mn=0.0;}
  if(mode==4) acc+=sin(max(mx,0.0));
  else if(mode==8) acc+=1.5707963-mx;
  else if(mode==11) acc+=-0.5*(mx+mn);   // ((pi/2 - mx) - (pi/2 + mn))/2: positive minus negative openness, halved
  else acc+=1.5707963+mn;}
 if(mode==4) return 1.0-acc/nd;
 return degrees(acc/nd);}
// CVAT: one search out to the flat radius (cr2 px); samples within cr1 px also give the general-terrain horizon.
// Returns svf (general), positive openness (general, degrees), svf (flat), openness (flat).
vec4 horizon2(ivec2 p,float h0){float nd=float(max(hnd,1));float ns=float(max(hns,1));vec4 acc=vec4(0.0);
 for(int k=0;k<16;k++){if(k>=hnd) break;float t=float(k)*6.2831853/nd;vec2 dv=vec2(cos(t),sin(t));
  float m1=-1.5707963,m2=-1.5707963;bool h1=false,h2=false;
  for(int s=1;s<=14;s++){if(s>hns) break;float dist=max(1.0,cr2*pow(float(s)/ns,1.6));
   ivec2 q=p+ivec2(round(dv*dist));float hq=hh(q);if(hq<-9000.0) continue;
   float ang=atan(hq-h0,dist*mpp);m2=max(m2,ang);h2=true;if(dist<=cr1+0.5){m1=max(m1,ang);h1=true;}}
  if(!h1)m1=0.0;if(!h2)m2=0.0;
  acc+=vec4(sin(max(m1,0.0)),1.5707963-m1,sin(max(m2,0.0)),1.5707963-m2);}
 acc/=nd;return vec4(1.0-acc.x,degrees(acc.y),1.0-acc.z,degrees(acc.w));}
// Local dominance (Hesse 2016): mean angle from an observer ldh m above the point down to each ring sample, ld0..ld1 m, 1 m apart
// (or one data pixel apart when pixels are coarser), ldn directions. True heights.
float ldom(ivec2 p,float h0){float nd=float(max(ldn,1));float st=max(1.0,mpp);float r1=max(ld1,ld0+st);float acc=0.0,cnt=0.0;
 for(int k=0;k<24;k++){if(k>=ldn) break;float t=float(k)*6.2831853/nd;vec2 dv=vec2(cos(t),sin(t));
  for(int s=0;s<64;s++){float rm=ld0+float(s)*st;if(rm>r1+1e-3) break;ivec2 o=ivec2(round(dv*(rm/mpp)));if(o==ivec2(0)) continue;
   float hq=hh(p+o);if(hq<-9000.0) continue;acc+=atan(h0+ldh-hq,length(vec2(o))*mpp);cnt+=1.0;}}
 return cnt>0.0?degrees(acc/cnt):0.0;}
// One VAT (RVT blend: layers rendered bottom up, each 'top' mixed over the result by its opacity)
float vat(float hs,float slp,float op,float svf,float smax,float omin,float omax,float vmin){
 float b=clamp(hs,0.0,1.0);
 b=0.5*(1.0-clamp(slp/smax,0.0,1.0))+0.5*b;
 float a=clamp((op-omin)/(omax-omin),0.0,1.0);float t=b>0.5?1.0-(1.0-2.0*(b-0.5))*(1.0-a):2.0*b*a;b=0.5*t+0.5*b;
 float v=clamp((svf-vmin)/(1.0-vmin),0.0,1.0);return 0.25*(v*b)+0.75*b;}
void main(){SZ=textureSize(H,0);ivec2 p=ivec2(gl_FragCoord.xy);
float a=hh(p+ivec2(-1,-1)),b=hh(p+ivec2(0,-1)),c=hh(p+ivec2(1,-1)),d=hh(p+ivec2(-1,0)),h0=hh(p),f=hh(p+ivec2(1,0)),g=hh(p+ivec2(-1,1)),h=hh(p+ivec2(0,1)),i=hh(p+ivec2(1,1));
if(min(min(min(a,b),min(c,d)),min(min(h0,f),min(min(g,h),i)))<-9000.0){o=vec4(0.0);return;}
float gx=((c+2.0*f+i)-(a+2.0*d+g))/(8.0*mpp);float gs=((g+2.0*h+i)-(a+2.0*b+c))/(8.0*mpp);float gn=-gs;
vec3 n=normalize(vec3(-gx*ve,-gn*ve,1.0));float slope=degrees(atan(length(vec2(gx,gn))*ve));
float A=radians(az),E=radians(el);float hs=shade(n,A,E);
float mh=0.0;for(int k=0;k<8;k++){mh+=shade(n,A+float(k)*0.785398,E);}mh/=8.0;
float r=0.0,G=slope,Bc=hs;
if(mode==0)r=hs;else if(mode==1){r=mh;Bc=mh;}else if(mode==2)r=slope;
else if(mode==3||mode==6||mode==7){float bl=texelFetch(B,p,0).r;r=bl>-9000.0?h0-bl:0.0;Bc=mh;}
else if(mode==4||mode==8||mode==9||mode==11) r=horizon(p,h0);
else if(mode==5){r=mod(degrees(atan(-gx,-gn))+360.0,360.0);Bc=mh;}
else if(mode==13){float ln=texelFetch(B,p,0).r;float li=msi==1?texelFetch(B4,p,0).r:h0;r=(ln>-9000.0&&li>-9000.0)?(li-ln)/msd:0.0;Bc=mh;}
else if(mode==12){r=ldom(p,h0);G=degrees(atan(length(vec2(gx,gn))));}
else if(mode==10){vec3 n1=normalize(vec3(-gx,-gn,1.0));float s1=degrees(atan(length(vec2(gx,gn))));float A1=radians(315.0);vec4 hz=horizon2(p,h0);
 float vg=vat(shade(n1,A1,radians(35.0)),s1,hz.y,hz.x,50.0,68.0,93.0,0.7);float vf=vat(shade(n1,A1,radians(15.0)),s1,hz.w,hz.z,15.0,85.0,93.0,0.9);
 r=0.5*vg+0.5*vf;G=s1;}
o=vec4(r,G,Bc,1.0);}`;

function makeGL(){if(!glOK())return null;const gl=cv.getContext('webgl2',{premultipliedAlpha:false,preserveDrawingBuffer:true,antialias:false,alpha:true});
  if(!gl)return null; if(!gl.getExtension('EXT_color_buffer_float'))return null;
  const VS=GL_VS,HEAD=GL_HEAD,VAL=GL_VAL;
  const DEC=HEAD+`uniform sampler2D T;void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 c=texelFetch(T,p,0);
float h=c.a<0.5?-9999.0:(round(c.r*255.0)*256.0+round(c.g*255.0)+round(c.b*255.0)/256.0-32768.0);o=vec4(h,0.0,0.0,1.0);}`;
  const BLUR=HEAD+`uniform sampler2D H;uniform ivec2 dir;uniform float sig;uniform int rad,box;void main(){ivec2 p=ivec2(gl_FragCoord.xy);ivec2 sz=textureSize(H,0);
float s=0.0,w=0.0;for(int k=-rad;k<=rad;k++){ivec2 q=clamp(p+dir*k,ivec2(0),sz-1);float h=texelFetch(H,q,0).r;if(h>-9000.0){float g=box==1?1.0:exp(-float(k*k)/(2.0*sig*sig));s+=g*h;w+=g;}}
o=vec4(w>0.0?s/w:-9999.0,0.0,0.0,1.0);}`;
  const SAMP=HEAD+`uniform sampler2D V;uniform sampler2D TR;uniform vec2 b0,bs,lc;uniform int mode,fs,n,sfb;uniform float rad;
void main(){vec2 mp=b0+(gl_FragCoord.xy/float(max(n,1)))*bs;if(fs==0&&distance(mp,lc)>rad){o=vec4(0.0);return;}
ivec2 sz=textureSize(V,0);ivec2 ip=ivec2(floor(mp));if(ip.x<0||ip.y<0||ip.x>=sz.x||ip.y>=sz.y){o=vec4(0.0);return;}
vec4 v=texelFetch(V,ip,0);if(v.a<0.5){o=vec4(0.0);return;}if(sfb==1){vec4 tr=texelFetch(TR,ip,0);if(tr.a>0.5&&(int(round(tr.b*255.0))&3)!=0){o=vec4(0.0);return;}}o=vec4(mode==5?v.g:v.r,0.0,0.0,1.0);}`;
  const FIN=HEAD+`uniform sampler2D V;uniform sampler2D RP;uniform vec2 tl,org,lc;uniform float sc,dpr,ch,lr,lo,hi,gm,op;uniform int fs,mode,dvg,rrc,msh,mrgb,won,gfb;uniform float wl;uniform sampler2D HW;uniform sampler2D TR;
vec3 hsv(float h,float s,float v){vec3 k=mod(vec3(5.0,3.0,1.0)+h*6.0,6.0);return v-v*s*clamp(min(k,4.0-k),0.0,1.0);}
void main(){vec2 css=vec2(gl_FragCoord.x,ch-gl_FragCoord.y)/dpr;float ea=1.0;
if(fs==0){float dd=distance(css,lc);if(dd>lr)discard;ea=clamp((lr-dd)/1.5,0.0,1.0);}
vec2 m=(tl+css)/sc-org-0.5;ivec2 sz=textureSize(V,0);if(m.x<-0.5||m.y<-0.5||m.x>float(sz.x)-0.5||m.y>float(sz.y)-0.5)discard;ivec2 i0=ivec2(floor(m));vec2 fr=m-floor(m);
vec4 v00=texelFetch(V,clamp(i0,ivec2(0),sz-1),0),v10=texelFetch(V,clamp(i0+ivec2(1,0),ivec2(0),sz-1),0),v01=texelFetch(V,clamp(i0+ivec2(0,1),ivec2(0),sz-1),0),v11=texelFetch(V,clamp(i0+ivec2(1,1),ivec2(0),sz-1),0);
vec4 v;if(v00.a*v10.a*v01.a*v11.a>0.5){v=mix(mix(v00,v10,fr.x),mix(v01,v11,fr.x),fr.y);if(mode==5){vec4 vn=fr.x<0.5?(fr.y<0.5?v00:v01):(fr.y<0.5?v10:v11);v.r=vn.r;}}
else{v=fr.x<0.5?(fr.y<0.5?v00:v01):(fr.y<0.5?v10:v11);if(v.a<0.5)discard;}
float sv=mode==5?v.g:v.r;float t;if(dvg==1){float posv=max(hi,1e-6);float negv=min(lo,-1e-6);
 t=sv>=0.0?0.5+0.5*clamp(sv/posv,0.0,1.0):0.5-0.5*clamp(sv/negv,0.0,1.0);}else t=clamp((sv-lo)/max(hi-lo,1e-6),0.0,1.0);t=pow(clamp(t,0.0,1.0),gm);vec3 col;
if(mode==14&&mrgb==1){col=pow(clamp(v.rgb,0.0,1.0),vec3(gm));}
else if(mode==5){col=hsv(v.r/360.0,t,0.35+0.65*v.b);}
else if(mode==6||rrc==1){float s=clamp(v.g/40.0,0.0,1.0);col=vec3(t,t*(1.0-0.8*s),t*(1.0-0.95*s));}
else{col=texture(RP,vec2(t*0.996+0.002,0.5)).rgb;if(mode==7)col*=0.3+0.7*v.b;if(msh==1)col=0.7*col+0.3*vec3(v.b);}
bool gf=false;int mk=0;if(gfb==1){vec4 tr=texelFetch(TR,clamp(ivec2(floor(m+0.5)),ivec2(0),sz-1),0);mk=tr.a>0.5?(int(round(tr.b*255.0))&3):0;gf=mk!=0;}   // GEM-15 fallback pixel (blue = 2 mod 4): plain sepia tones, never LiDAR-looking; seabed (1 EMODnet, 3 multibeam): plain blue-grey / grey-teal
if(gf){float l=dot(col,vec3(0.299,0.587,0.114));col=mix(col,l*(mk==2?vec3(1.0,0.83,0.6):mk==1?vec3(0.72,0.86,1.0):vec3(0.66,0.93,0.88)),0.8);}
if(won==1&&!gf){float hw=texelFetch(HW,clamp(ivec2(floor(m+0.5)),ivec2(0),sz-1),0).r;if(hw>-9000.0&&hw<wl){float d=clamp((wl-hw)/3.0,0.0,1.0);col=mix(col,mix(vec3(0.42,0.68,0.92),vec3(0.06,0.27,0.58),d),0.55+0.3*d);}}   // water: cells below the level, deeper = darker
o=vec4(col,op*ea);}`;
  // Red–cyan 3D (Wiltshire trial): a second pass. FIN has already drawn the chosen shading (VAT, hillshade, …) into a screen
  // buffer. This pass shifts that picture sideways by the height above or below the median of the view, and combines the two
  // eyes with the same Dubois (2001) matrices as the 3D-block anaglyph (three.js AnaglyphEffect).
  // Red lens on the LEFT eye, cyan on the RIGHT. Ground above the median is closer to someone looking down, so it
  // comes OUT (crossed disparity): the left eye's picture moves RIGHT and the right eye's moves LEFT. On a mound the
  // cyan fringe is then on the left edge and the red fringe on the right. halfCss is positive above the median.
  // asg is +1, or -1 when Invert depth is ticked. The left eye is read from x - asg*halfCss, so with asg +1 a high
  // point is taken from the left and drawn further right. Horizontal only: no vertical parallax, and the shift is
  // continuous across tiles.
  const ANA=HEAD+`uniform sampler2D COL;uniform sampler2D HW;uniform vec2 tl,org;uniform float sc,dpr,ch,aref,ag,amax,slim,asg;
vec4 atC(ivec2 p){ivec2 sz=textureSize(COL,0);if(p.x<0||p.y<0||p.x>=sz.x||p.y>=sz.y)return vec4(0.0);return texelFetch(COL,p,0);}
vec3 eyeAt(vec2 frag,vec3 fb){vec2 q=frag-0.5;ivec2 i=ivec2(floor(q));vec2 f=q-floor(q);
 vec4 a=atC(i),b=atC(i+ivec2(1,0)),c=atC(i+ivec2(0,1)),d=atC(i+ivec2(1,1));
 float wa=a.a>0.004?(1.0-f.x)*(1.0-f.y):0.0,wb=b.a>0.004?f.x*(1.0-f.y):0.0,wc=c.a>0.004?(1.0-f.x)*f.y:0.0,wd=d.a>0.004?f.x*f.y:0.0,w=wa+wb+wc+wd;
 if(w<0.001)return fb;return (a.rgb*wa+b.rgb*wb+c.rgb*wc+d.rgb*wd)/w;}
float hAt(vec2 m){ivec2 sz=textureSize(HW,0);ivec2 i0=ivec2(floor(m));vec2 f=m-floor(m);
 float s00=texelFetch(HW,clamp(i0,ivec2(0),sz-1),0).r,s10=texelFetch(HW,clamp(i0+ivec2(1,0),ivec2(0),sz-1),0).r;
 float s01=texelFetch(HW,clamp(i0+ivec2(0,1),ivec2(0),sz-1),0).r,s11=texelFetch(HW,clamp(i0+ivec2(1,1),ivec2(0),sz-1),0).r;
 if(min(min(s00,s10),min(s01,s11))<-9000.0)return texelFetch(HW,clamp(ivec2(round(m)),ivec2(0),sz-1),0).r;
 return mix(mix(s00,s10,f.x),mix(s01,s11,f.x),f.y);}
vec3 dub(float m0,float m1,float m2,float m3,float m4,float m5,float m6,float m7,float m8,vec3 c){
 return vec3(m0*c.r+m3*c.g+m6*c.b,m1*c.r+m4*c.g+m7*c.b,m2*c.r+m5*c.g+m8*c.b);}
void main(){vec4 base=texelFetch(COL,ivec2(gl_FragCoord.xy),0);if(base.a<0.004)discard;
 vec2 css=vec2(gl_FragCoord.x,ch-gl_FragCoord.y)/dpr;vec2 m=(tl+css)/sc-org-0.5;float h=hAt(m),halfCss=0.0;
 if(h>-9000.0){float raw=ag*(h-aref);
  float hR=hAt(m+vec2(1.0,0.0)),hL=hAt(m+vec2(-1.0,0.0)),hU=hAt(m+vec2(0.0,1.0)),hD=hAt(m+vec2(0.0,-1.0));
  if(min(min(hR,hL),min(hU,hD))>-9000.0){float rise=0.5*length(vec2(hR-hL,hU-hD));float deriv=abs(ag)*rise/max(sc,1e-6);if(deriv>slim)raw*=slim/deriv;}
  halfCss=amax*tanh(raw/max(amax,1e-3))*0.5;}
 vec3 L=eyeAt(gl_FragCoord.xy+vec2(-asg*halfCss*dpr,0.0),base.rgb);
 vec3 Rgt=eyeAt(gl_FragCoord.xy+vec2(asg*halfCss*dpr,0.0),base.rgb);
 vec3 c=dub(0.4561,-0.0400822,-0.0152161,0.500484,-0.0378246,-0.0205971,0.176381,-0.0157589,-0.00546856,L)
        +dub(-0.0434706,0.378476,-0.0721527,-0.0879388,0.73364,-0.112961,-0.00155529,-0.0184503,1.2264,Rgt);
 o=vec4(clamp(c,0.0,1.0),base.a);}`;
  function sh(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s}
  const vs=sh(gl.VERTEX_SHADER,VS);
  function prog(fs){const p=gl.createProgram();gl.attachShader(p,vs);gl.attachShader(p,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
    const u={};const n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);for(let k=0;k<n;k++){const a=gl.getActiveUniform(p,k);u[a.name]=gl.getUniformLocation(p,a.name)}return {p,u}}
  const P={dec:prog(DEC),blur:prog(BLUR),val:prog(VAL),fin:prog(FIN),samp:prog(SAMP),ana:prog(ANA)};
  gl.bindVertexArray(gl.createVertexArray());
  function tex(w,h,fmt,data){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
    if(fmt==='rgba8')gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,data||null);
    else if(fmt==='r32f')gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,w,h,0,gl.RED,gl.FLOAT,null);
    else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,w,h,0,gl.RGBA,gl.FLOAT,null);
    const f=fmt==='ramp'?gl.LINEAR:gl.NEAREST;gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,f);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,f);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);return t}
  function fbo(t){const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);return f}
  let Hcpu=null,Hmos=null,HmosW=0,HmosH=0,mstpKey=null,T={},rampTex=null,rampName=null,blurKey=null,haveBlur=false,sampTex=null,sampFb=null,sampN=0,scr=null,scrW=0,scrH=0;
  function screenTarget(){const w=cv.width,h=cv.height;if(scr&&scrW===w&&scrH===h)return scr;if(scr){gl.deleteTexture(scr.tex);gl.deleteFramebuffer(scr.fb)}
    const t=tex(w,h,'rgba8');scr={tex:t,fb:fbo(t)};scrW=w;scrH=h;return scr}
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
  function allocate(w,h){for(const k in T){if(T[k].tex)gl.deleteTexture(T[k].tex);if(T[k].fb)gl.deleteFramebuffer(T[k].fb)}
    T={rgb:{tex:tex(w,h,'rgba8')}};T.w=w;T.h=h;['H','B1','B2'].forEach(k=>{const t=tex(w,h,'r32f');T[k]={tex:t,fb:fbo(t)}});const t=tex(w,h,'rgba32f');T.V={tex:t,fb:fbo(t)};blurKey=null}
  function quad(prog,fb,w,h,sc){gl.useProgram(prog.p);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,w,h);
    if(sc){gl.enable(gl.SCISSOR_TEST);gl.scissor(sc[0],sc[1],sc[2],sc[3])}else gl.disable(gl.SCISSOR_TEST);gl.drawArrays(gl.TRIANGLES,0,3)}
  function bindT(unit,t,prog,name){gl.useProgram(prog.p);gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(prog.u[name],unit)}
  return {
    kind:'WebGL2',
    newMosaic(mz){allocate(mz.w,mz.h);Hmos=new Float32Array(mz.w*mz.h);Hmos.fill(-9999);HmosW=mz.w;HmosH=mz.h},
    putTile(img,x,y){const tw=img.tw||img.width||256,th=img.th||img.height||256;
      gl.bindTexture(gl.TEXTURE_2D,T.rgb.tex);
      if(img.rgba){gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);gl.texSubImage2D(gl.TEXTURE_2D,0,x,y,tw,th,gl.RGBA,gl.UNSIGNED_BYTE,img.rgba)}
      else gl.texSubImage2D(gl.TEXTURE_2D,0,x,y,gl.RGBA,gl.UNSIGNED_BYTE,img);
      if(img.h&&Hmos){for(let row=0;row<th;row++){if(y+row<0||y+row>=HmosH)continue;const n=Math.min(tw,Math.max(0,HmosW-x));if(n>0)Hmos.set(img.h.subarray(row*tw,row*tw+n),(y+row)*HmosW+x)}}},
    decode(mz){if(Hmos&&T.H){gl.bindTexture(gl.TEXTURE_2D,T.H.tex);gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,mz.w,mz.h,gl.RED,gl.FLOAT,Hmos);Hcpu=Hmos}
      else{bindT(0,T.rgb.tex,P.dec,'T');quad(P.dec,T.H.fb,mz.w,mz.h);Hcpu=null}
      blurKey=null;mstpKey=null},
    compute(mz,vw,box){if(isMSTP(S.mode)){const k=[box.x,box.y,box.w,box.h,vw.mpp,S.mtl,phoneLike(),mstpRGB(),S.mts].join();if(mstpKey===k)return;
        if(!Hcpu){const a=new Float32Array(mz.w*mz.h*4);gl.bindFramebuffer(gl.FRAMEBUFFER,T.H.fb);gl.readPixels(0,0,mz.w,mz.h,gl.RGBA,gl.FLOAT,a);Hcpu=new Float32Array(mz.w*mz.h);for(let i=0;i<Hcpu.length;i++)Hcpu[i]=a[i*4]}
        const f=mstpField(Hcpu,mz.w,mz.h,box,vw.mpp,S.mtl,mstpRGB()?0:1+(S.mts|0));mstpBroadM=f.broadM;gl.bindFramebuffer(gl.FRAMEBUFFER,T.V.fb);gl.disable(gl.SCISSOR_TEST);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
        gl.bindTexture(gl.TEXTURE_2D,T.V.tex);gl.texSubImage2D(gl.TEXTURE_2D,0,box.x,box.y,box.w,box.h,gl.RGBA,gl.FLOAT,f.out);mstpKey=k;return}
      mstpKey=null;const sig=Math.max(0.6,S.rad/vw.mpp),key=sig.toFixed(3);let mr=null;
      const boxBlur=(src,mid,dst,r)=>{gl.useProgram(P.blur.p);gl.uniform1i(P.blur.u.box,1);gl.uniform1f(P.blur.u.sig,1);gl.uniform1i(P.blur.u.rad,r);
        gl.uniform2i(P.blur.u.dir,1,0);bindT(0,src,P.blur,'H');quad(P.blur,mid.fb,mz.w,mz.h);gl.useProgram(P.blur.p);gl.uniform2i(P.blur.u.dir,0,1);bindT(0,mid.tex,P.blur,'H');quad(P.blur,dst.fb,mz.w,mz.h)};
      if(isMSRM(S.mode)){mr=msrmRadii(vw.mpp);const k2='m'+mr.ri+','+mr.rn;if(blurKey!==k2){if(mr.ri>0&&!T.B3){['B3','B4'].forEach(k=>{const t=tex(T.w,T.h,'r32f');T[k]={tex:t,fb:fbo(t)}})}   // second surface only when MSRM needs it
        boxBlur(T.H.tex,T.B1,T.B2,mr.rn);if(mr.ri>0)boxBlur(T.H.tex,T.B1,T.B4,mr.ri);blurKey=k2}}
      if(isLRM(S.mode)){if(blurKey!==key){const rad=Math.min(200,Math.ceil(sig*3));gl.useProgram(P.blur.p);gl.uniform1i(P.blur.u.box,0);gl.uniform1f(P.blur.u.sig,sig);gl.uniform1i(P.blur.u.rad,rad);
        gl.uniform2i(P.blur.u.dir,1,0);bindT(0,T.H.tex,P.blur,'H');quad(P.blur,T.B1.fb,mz.w,mz.h);
        gl.useProgram(P.blur.p);gl.uniform2i(P.blur.u.dir,0,1);bindT(0,T.B1.tex,P.blur,'H');quad(P.blur,T.B2.fb,mz.w,mz.h);blurKey=key}}
      const p=P.val;gl.useProgram(p.p);bindT(0,T.H.tex,p,'H');bindT(1,T.B2.tex,p,'B');bindT(2,(T.B4||T.B2).tex,p,'B4');gl.uniform1i(p.u.msi,mr&&mr.ri>0?1:0);gl.uniform1f(p.u.msd,mr?Math.max(1,mr.n-mr.i):1);gl.uniform1i(p.u.mode,S.mode);gl.uniform1f(p.u.mpp,vw.mpp);gl.uniform1f(p.u.ve,S.ve);
      gl.uniform1f(p.u.az,S.az);gl.uniform1f(p.u.el,S.el);gl.uniform1f(p.u.radpx,Math.max(2,Math.min(120,S.rad/vw.mpp)));
      gl.uniform1f(p.u.cr1,Math.max(1.5,Math.min(120,CVAT_R1/vw.mpp)));gl.uniform1f(p.u.cr2,Math.max(2,Math.min(120,CVAT_R2/vw.mpp)));
      const hn=horizonN();gl.uniform1i(p.u.hnd,hn.nd);gl.uniform1i(p.u.hns,hn.ns);gl.uniform1f(p.u.ld0,S.ld0);gl.uniform1f(p.u.ld1,S.ld1);gl.uniform1f(p.u.ldh,S.ldh);gl.uniform1i(p.u.ldn,ldDirs());
      gl.bindFramebuffer(gl.FRAMEBUFFER,T.V.fb);gl.disable(gl.SCISSOR_TEST);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
      quad(p,T.V.fb,mz.w,mz.h,[box.x,box.y,box.w,box.h])},
    readBox(box){gl.bindFramebuffer(gl.FRAMEBUFFER,T.V.fb);const a=new Float32Array(box.w*box.h*4);gl.readPixels(box.x,box.y,box.w,box.h,gl.RGBA,gl.FLOAT,a);return a},
    sample(box,n,cx,cy,rad){if(sampN!==n){if(sampTex){gl.deleteTexture(sampTex);gl.deleteFramebuffer(sampFb)}sampTex=tex(n,n,'rgba32f');sampFb=fbo(sampTex);sampN=n}
      const p=P.samp;gl.useProgram(p.p);bindT(0,T.V.tex,p,'V');bindT(1,T.rgb.tex,p,'TR');gl.useProgram(p.p);gl.uniform1i(p.u.sfb,0);gl.uniform2f(p.u.b0,box.x,box.y);gl.uniform2f(p.u.bs,box.w,box.h);gl.uniform2f(p.u.lc,cx,cy);
      gl.uniform1i(p.u.mode,S.mode);gl.uniform1i(p.u.fs,S.fs?1:0);gl.uniform1i(p.u.n,n);gl.uniform1f(p.u.rad,rad);quad(p,sampFb,n,n);
      const a=new Float32Array(n*n*4);gl.bindFramebuffer(gl.FRAMEBUFFER,sampFb);gl.readPixels(0,0,n,n,gl.RGBA,gl.FLOAT,a);return a},
    sampleH(box,n){const p=P.samp;gl.useProgram(p.p);bindT(0,T.H.tex,p,'V');bindT(1,T.rgb.tex,p,'TR');gl.useProgram(p.p);gl.uniform1i(p.u.sfb,LC.fallback||LC.seabed?1:0);gl.uniform2f(p.u.b0,box.x,box.y);gl.uniform2f(p.u.bs,box.w,box.h);gl.uniform2f(p.u.lc,0,0);
      gl.uniform1i(p.u.mode,0);gl.uniform1i(p.u.fs,1);gl.uniform1i(p.u.n,n);gl.uniform1f(p.u.rad,1e9);if(sampN!==n){if(sampTex){gl.deleteTexture(sampTex);gl.deleteFramebuffer(sampFb)}sampTex=tex(n,n,'rgba32f');sampFb=fbo(sampTex);sampN=n}quad(p,sampFb,n,n);
      const a=new Float32Array(n*n*4);gl.bindFramebuffer(gl.FRAMEBUFFER,sampFb);gl.readPixels(0,0,n,n,gl.RGBA,gl.FLOAT,a);const o=[];for(let i=0;i<a.length;i+=4)if(a[i+3]>0.5&&a[i]>-9000)o.push(a[i]);return o},
    draw(vw,lo,hi){if(rampName!==S.ramp){if(rampTex)gl.deleteTexture(rampTex);rampTex=tex(256,1,'rgba8',rampBytes(S.ramp));gl.bindTexture(gl.TEXTURE_2D,rampTex);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);rampName=S.ramp}
      const p=P.fin;gl.useProgram(p.p);bindT(0,T.V.tex,p,'V');bindT(1,rampTex,p,'RP');const dpr=cvDpr;
      gl.uniform2f(p.u.tl,vw.tl[0]-vw.org[0]*vw.sc,vw.tl[1]-vw.org[1]*vw.sc);gl.uniform2f(p.u.org,0,0);   // tl-org*sc in JS (double): world pixels at zoom 17-20 (up to ~2.7e8) lose 2-16 px in a float32 uniform, which made the magnified lens blocky (13 Nov 2026)
      gl.uniform2f(p.u.lc,lensC[0],lensC[1]);gl.uniform1f(p.u.sc,vw.sc);gl.uniform1f(p.u.dpr,dpr);
      gl.uniform1f(p.u.ch,cv.height);gl.uniform1f(p.u.lr,S.ls/2);gl.uniform1f(p.u.lo,lo);gl.uniform1f(p.u.hi,hi);gl.uniform1f(p.u.gm,S.gm);gl.uniform1f(p.u.op,S.op);
      gl.uniform1i(p.u.fs,S.fs?1:0);gl.uniform1i(p.u.mode,S.mode);gl.uniform1i(p.u.dvg,DIVERGING(S.mode)?1:0);gl.uniform1i(p.u.rrc,redRel()?1:0);gl.uniform1i(p.u.msh,isMSRM(S.mode)&&S.msh?1:0);gl.uniform1i(p.u.mrgb,mstpRGB()?1:0);gl.uniform1i(p.u.won,waterOn()?1:0);gl.uniform1f(p.u.wl,S.wl==null?-1e9:S.wl);bindT(2,T.H.tex,p,'HW');bindT(3,T.rgb.tex,p,'TR');gl.useProgram(p.p);gl.uniform1i(p.u.gfb,LC.fallback||LC.seabed?1:0);
      const present=fb=>{gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,cv.width,cv.height);gl.disable(gl.SCISSOR_TEST);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.drawArrays(gl.TRIANGLES,0,3)};
      if(!anaWant()){present(null);return}
      const col=screenTarget();
      gl.bindTexture(gl.TEXTURE_2D,null); // the new target must not stay bound while it is drawn into
      gl.bindFramebuffer(gl.FRAMEBUFFER,col.fb);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){present(null);return}
      present(col.fb);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      const a=P.ana;gl.useProgram(a.p);bindT(0,col.tex,a,'COL');bindT(1,T.H.tex,a,'HW');
      gl.uniform2f(a.u.tl,vw.tl[0]-vw.org[0]*vw.sc,vw.tl[1]-vw.org[1]*vw.sc);gl.uniform2f(a.u.org,0,0);
      gl.uniform1f(a.u.sc,vw.sc);gl.uniform1f(a.u.dpr,dpr);gl.uniform1f(a.u.ch,cv.height);
      gl.uniform1f(a.u.aref,anaRef);gl.uniform1f(a.u.ag,anaGain(vw));gl.uniform1f(a.u.amax,ANA_MAX);gl.uniform1f(a.u.slim,ANA_SLIM);gl.uniform1f(a.u.asg,anaSign());
      present(null)},
    heights(){return Hcpu?{data:Hcpu,w:HmosW,h:HmosH}:null},
    clear(){gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,cv.width,cv.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)}
  }}
// ===== Canvas2D CPU fallback =====
function makeCPU(){const ctx=cv.getContext('2d');const mc=document.createElement('canvas');const mx=mc.getContext('2d',{willReadFrequently:true});
  let Hh=null,Bb=null,Vv=null,W=0,Hgt=0,blurKey=null,box=null;const oc=document.createElement('canvas'),ox=oc.getContext('2d');
  function blur1(src,dst,w,h,sig,dx){const rad=Math.min(150,Math.ceil(sig*3)),k=new Float32Array(2*rad+1);for(let i=-rad;i<=rad;i++)k[i+rad]=Math.exp(-i*i/(2*sig*sig));
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0,ws=0;for(let i=-rad;i<=rad;i++){const xx=dx?Math.min(w-1,Math.max(0,x+i)):x,yy=dx?y:Math.min(h-1,Math.max(0,y+i));const v=src[yy*w+xx];if(v>-9000){s+=k[i+rad]*v;ws+=k[i+rad]}}dst[y*w+x]=ws?s/ws:-9999}}
  // running-sum box mean along one axis (no-data cells skipped)
  function boxH(src,dst,w,h,r,dx){const L=dx?w:h,M=dx?h:w;for(let b=0;b<M;b++){let s=0,c=0;const at=a=>dx?b*w+a:a*w+b;
      for(let a=0;a<=Math.min(L-1,r);a++){const v=src[at(a)];if(v>-9000){s+=v;c++}}
      for(let a=0;a<L;a++){dst[at(a)]=c?s/c:-9999;const ad=a+r+1,rm=a-r;if(ad<L){const v=src[at(ad)];if(v>-9000){s+=v;c++}}if(rm>=0){const v=src[at(rm)];if(v>-9000){s-=v;c--}}}}}
  return {kind:'Canvas2D (CPU fallback)',
    newMosaic(mz){mc.width=mz.w;mc.height=mz.h;mx.clearRect(0,0,mz.w,mz.h);W=mz.w;Hgt=mz.h},
    putTile(img,x,y){if(img&&img.rgba){const tw=img.tw||256,th=img.th||256,data=img.rgba instanceof Uint8ClampedArray?img.rgba:new Uint8ClampedArray(img.rgba);mx.putImageData(new ImageData(data,tw,th),x,y)}else mx.drawImage(img,x,y)},
    decode(mz){const d=mx.getImageData(0,0,W,Hgt).data;Hh=new Float32Array(W*Hgt);for(let i=0;i<W*Hgt;i++)Hh[i]=d[i*4+3]<128?-9999:d[i*4]*256+d[i*4+1]+d[i*4+2]/256-32768;blurKey=null},
    compute(mz,vw,bx){box=bx;if(isMSTP(S.mode)){const f=mstpField(Hh,W,Hgt,bx,vw.mpp,S.mtl,mstpRGB()?0:1+(S.mts|0));Vv=f.out;mstpBroadM=f.broadM;return}
      const w=bx.w,h=bx.h,mpp=vw.mpp,ve=S.ve,A=S.az*Math.PI/180,E=S.el*Math.PI/180;Vv=new Float32Array(w*h*4);
      const hh=(x,y)=>Hh[Math.min(Hgt-1,Math.max(0,y))*W+Math.min(W-1,Math.max(0,x))];
      let MI=null,MN=null,MR=null;if(isMSRM(S.mode)){MR=msrmRadii(mpp);const m=MR.rn+1,x0=Math.max(0,bx.x-m),y0=Math.max(0,bx.y-m),x1=Math.min(W,bx.x+w+m),y1=Math.min(Hgt,bx.y+h+m),ww=x1-x0,hw=y1-y0;
        const sub=new Float32Array(ww*hw);for(let y=0;y<hw;y++)for(let x=0;x<ww;x++)sub[y*ww+x]=Hh[(y+y0)*W+x+x0];
        const boxf=r=>{const t1=new Float32Array(ww*hw),t2=new Float32Array(ww*hw);boxH(sub,t1,ww,hw,r,true);boxH(t1,t2,ww,hw,r,false);return (x,y)=>t2[(y-y0)*ww+(x-x0)]};
        MN=boxf(MR.rn);MI=MR.ri>0?boxf(MR.ri):null}
      let BL=null;if(isLRM(S.mode)){const sig=Math.max(0.6,S.rad/mpp),m=Math.ceil(sig*3),x0=Math.max(0,bx.x-m),y0=Math.max(0,bx.y-m),x1=Math.min(W,bx.x+w+m),y1=Math.min(Hgt,bx.y+h+m),ww=x1-x0,hw=y1-y0;
        const sub=new Float32Array(ww*hw);for(let y=0;y<hw;y++)for(let x=0;x<ww;x++)sub[y*ww+x]=Hh[(y+y0)*W+x+x0];const t1=new Float32Array(ww*hw),t2=new Float32Array(ww*hw);blur1(sub,t1,ww,hw,sig,true);blur1(t1,t2,ww,hw,sig,false);BL=(x,y)=>t2[(y-y0)*ww+(x-x0)]}
      const sh=(nx,ny,nz,a)=>Math.max(0,nx*Math.sin(a)*Math.cos(E)+ny*Math.cos(a)*Math.cos(E)+nz*Math.sin(E));const radpx=Math.max(2,Math.min(120,S.rad/mpp));const hsamp=horizonN(),ND=hsamp.nd,NS=hsamp.ns;
      for(let j=0;j<h;j++)for(let i=0;i<w;i++){const x=bx.x+i,y=bx.y+j,o=(j*w+i)*4;
        const a=hh(x-1,y-1),b=hh(x,y-1),c=hh(x+1,y-1),d=hh(x-1,y),h0=hh(x,y),f=hh(x+1,y),g=hh(x-1,y+1),hb=hh(x,y+1),ii=hh(x+1,y+1);
        if(Math.min(a,b,c,d,h0,f,g,hb,ii)<-9000)continue;
        const gx=((c+2*f+ii)-(a+2*d+g))/(8*mpp),gn=-((g+2*hb+ii)-(a+2*b+c))/(8*mpp);let nx=-gx*ve,ny=-gn*ve,nz=1;const L=Math.hypot(nx,ny,nz);nx/=L;ny/=L;nz/=L;
        const slope=Math.atan(Math.hypot(gx,gn)*ve)*180/Math.PI,hs=sh(nx,ny,nz,A);let mh=0;for(let k=0;k<8;k++)mh+=sh(nx,ny,nz,A+k*Math.PI/4);mh/=8;
        let r=0,G=slope,B=hs;const m=S.mode;
        if(m===0)r=hs;else if(m===1){r=mh;B=mh}else if(m===2)r=slope;else if(isLRM(m)){const bl=BL(x,y);r=bl>-9000?h0-bl:0;B=mh}
        else if(m===4||m===8||m===9||m===11){let acc=0;for(let k=0;k<ND;k++){const t=k*2*Math.PI/ND,dx=Math.cos(t),dy=Math.sin(t);let mx=-Math.PI/2,mn=Math.PI/2,hit=false;for(let s=1;s<=NS;s++){const dist=Math.max(1,radpx*Math.pow(s/NS,1.6));const hq=hh(Math.round(x+dx*dist),Math.round(y+dy*dist));if(hq<-9000)continue;const ang=Math.atan2((hq-h0)*ve,dist*mpp);if(ang>mx)mx=ang;if(ang<mn)mn=ang;hit=true}if(!hit){mx=0;mn=0}if(m===4)acc+=Math.sin(Math.max(mx,0));else if(m===8)acc+=Math.PI/2-mx;else if(m===11)acc+=-0.5*(mx+mn);else acc+=Math.PI/2+mn}r=m===4?1-acc/ND:acc/ND*180/Math.PI}
        else if(m===5){r=(Math.atan2(-gx,-gn)*180/Math.PI+360)%360;B=mh}
        else if(m===13){const ln=MN(x,y),li=MI?MI(x,y):h0;r=ln>-9000&&li>-9000?(li-ln)/Math.max(1,MR.n-MR.i):0;B=mh}
        else if(m===12){const nd=ldDirs(),st=Math.max(1,mpp),r1=Math.max(S.ld1,S.ld0+st);let acc=0,cnt=0;
          for(let k=0;k<nd;k++){const t=k*2*Math.PI/nd,dx=Math.cos(t),dy=Math.sin(t);for(let s=0;s<64;s++){const rm=S.ld0+s*st;if(rm>r1+1e-3)break;const ox=Math.round(dx*rm/mpp),oy=Math.round(dy*rm/mpp);if(!ox&&!oy)continue;
            const hq=hh(x+ox,y+oy);if(hq<-9000)continue;acc+=Math.atan2(h0+S.ldh-hq,Math.hypot(ox,oy)*mpp);cnt++}}r=cnt?acc/cnt*180/Math.PI:0;G=Math.atan(Math.hypot(gx,gn))*180/Math.PI}
        else if(m===10){const c1=Math.max(1.5,Math.min(120,CVAT_R1/mpp)),c2=Math.max(2,Math.min(120,CVAT_R2/mpp));let a1=0,o1=0,a2=0,o2=0;
          for(let k=0;k<ND;k++){const t=k*2*Math.PI/ND,dx=Math.cos(t),dy=Math.sin(t);let m1=-Math.PI/2,m2=-Math.PI/2,h1=false,h2=false;
            for(let s=1;s<=NS;s++){const dist=Math.max(1,c2*Math.pow(s/NS,1.6));const hq=hh(Math.round(x+dx*dist),Math.round(y+dy*dist));if(hq<-9000)continue;const ang=Math.atan2(hq-h0,dist*mpp);if(ang>m2)m2=ang;h2=true;if(dist<=c1+0.5){if(ang>m1)m1=ang;h1=true}}
            if(!h1)m1=0;if(!h2)m2=0;a1+=Math.sin(Math.max(m1,0));o1+=Math.PI/2-m1;a2+=Math.sin(Math.max(m2,0));o2+=Math.PI/2-m2}
          const D=180/Math.PI,g1=Math.hypot(gx,gn),q=Math.hypot(gx,gn,1),n1x=-gx/q,n1y=-gn/q,n1z=1/q,s1=Math.atan(g1)*D,A1=315*Math.PI/180;
          const shE=(e)=>Math.max(0,n1x*Math.sin(A1)*Math.cos(e)+n1y*Math.cos(A1)*Math.cos(e)+n1z*Math.sin(e));
          const vat=(hs,slp,op,svf,smax,omin,omax,vmin)=>{const cl=v=>Math.min(1,Math.max(0,v));let b=cl(hs);b=0.5*(1-cl(slp/smax))+0.5*b;const a=cl((op-omin)/(omax-omin)),tt=b>0.5?1-(1-2*(b-0.5))*(1-a):2*b*a;b=0.5*tt+0.5*b;const v=cl((svf-vmin)/(1-vmin));return 0.25*v*b+0.75*b};
          r=0.5*vat(shE(35*Math.PI/180),s1,o1/ND*D,1-a1/ND,50,68,93,0.7)+0.5*vat(shE(15*Math.PI/180),s1,o2/ND*D,1-a2/ND,15,85,93,0.9);G=s1}
        Vv[o]=r;Vv[o+1]=G;Vv[o+2]=B;Vv[o+3]=1}},
    readBox(bx){return Vv},
    sampleH(bx,n){const o=[];if(!Hh)return o;for(let j=0;j<n;j++)for(let i=0;i<n;i++){const v=Hh[Math.min(Hgt-1,bx.y+Math.floor((j+0.5)*bx.h/n))*W+Math.min(W-1,bx.x+Math.floor((i+0.5)*bx.w/n))];if(v>-9000)o.push(v)}return o},
    draw(vw,lo,hi){ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cv.width,cv.height);if(!Vv)return;const w=box.w,h=box.h;oc.width=w;oc.height=h;const im=ox.createImageData(w,h),q=im.data,rb=rampBytes(S.ramp),rrc=redRel(),won=waterOn();
      for(let k=0;k<w*h;k++){if(!Vv[k*4+3])continue;const m=S.mode,sv=m===5?Vv[k*4+1]:Vv[k*4];let t;if(DIVERGING(m)){const pos=Math.max(hi,1e-6),neg=Math.min(lo,-1e-6);t=sv>=0?0.5+0.5*Math.min(1,Math.max(0,sv/pos)):0.5-0.5*Math.min(1,Math.max(0,sv/neg))}else t=Math.min(1,Math.max(0,(sv-lo)/Math.max(hi-lo,1e-6)));t=Math.pow(Math.min(1,Math.max(0,t)),S.gm);let R,G,B;
        if(m===14&&mstpRGB()){R=Math.pow(Vv[k*4],S.gm)*255;G=Math.pow(Vv[k*4+1],S.gm)*255;B=Math.pow(Vv[k*4+2],S.gm)*255}
        else if(m===5){const hh=Vv[k*4]/360,v=0.35+0.65*Vv[k*4+2],kk=n=>{const x=(n+hh*6)%6;return v-v*t*Math.max(0,Math.min(1,Math.min(x,4-x)))};R=kk(5)*255;G=kk(3)*255;B=kk(1)*255}
        else if(m===6||rrc){const s=Math.min(1,Vv[k*4+1]/40);R=t*255;G=t*(1-0.8*s)*255;B=t*(1-0.95*s)*255}
        else{const ix=Math.round(t*255)*4,f=m===7?0.3+0.7*Vv[k*4+2]:1;R=rb[ix]*f;G=rb[ix+1]*f;B=rb[ix+2]*f;if(m===13&&S.msh){const g=Vv[k*4+2]*255*0.3;R=0.7*R+g;G=0.7*G+g;B=0.7*B+g}}
        if(won){const hw=Hh[(box.y+((k/w)|0))*W+box.x+k%w];if(hw>-9000&&hw<S.wl){const d=Math.min(1,(S.wl-hw)/3),a=0.55+0.3*d;R=R*(1-a)+(107-92*d)*a;G=G*(1-a)+(173-104*d)*a;B=B*(1-a)+(235-87*d)*a}}
        q[k*4]=R;q[k*4+1]=G;q[k*4+2]=B;q[k*4+3]=255}
      if(anaWant()&&Hh){const src=new Uint8ClampedArray(q);const at=(x,y)=>x<0||y<0||x>=W||y>=Hgt?-9999:Hh[y*W+x];
        const samp=(x,y)=>{const x0=Math.floor(x),y0=Math.floor(y),fx=x-x0,fy=y-y0;const px=(ix,iy)=>{if(ix<0||iy<0||ix>=w||iy>=h)return null;const o=(iy*w+ix)*4;if(src[o+3]<8)return null;return [src[o],src[o+1],src[o+2]]};
          let r=0,g=0,b=0,ww=0;const acc=(p,wt)=>{if(p&&wt>0){r+=p[0]*wt;g+=p[1]*wt;b+=p[2]*wt;ww+=wt}};acc(px(x0,y0),(1-fx)*(1-fy));acc(px(x0+1,y0),fx*(1-fy));acc(px(x0,y0+1),(1-fx)*fy);acc(px(x0+1,y0+1),fx*fy);return ww>0.001?[r/ww,g/ww,b/ww]:null};
        for(let j=0;j<h;j++)for(let i=0;i<w;i++){const o=(j*w+i)*4;if(src[o+3]<8)continue;const mx=box.x+i,my=box.y+j,h0=at(mx,my);if(!(h0>-9000))continue;
          const hL=at(mx-1,my),hR=at(mx+1,my),hU=at(mx,my-1),hD=at(mx,my+1),ok=hL>-9000&&hR>-9000&&hU>-9000&&hD>-9000;
          const half=anaHalfMosaic(h0,ok?(hR-hL)*0.5:null,ok?(hD-hU)*0.5:null,vw),sgn=anaSign();const base=[src[o],src[o+1],src[o+2]];
          const c=anaDubois(samp(i-sgn*half,j)||base,samp(i+sgn*half,j)||base);q[o]=c[0];q[o+1]=c[1];q[o+2]=c[2]}}
      ox.putImageData(im,0,0);ctx.save();ctx.scale(cvDpr,cvDpr);if(!S.fs){ctx.beginPath();ctx.arc(lensC[0],lensC[1],S.ls/2,0,Math.PI*2);ctx.clip()}
      ctx.globalAlpha=S.op;ctx.imageSmoothingEnabled=vw.sc<1;ctx.translate(-vw.tl[0],-vw.tl[1]);ctx.scale(vw.sc,vw.sc);ctx.drawImage(oc,vw.org[0]+box.x,vw.org[1]+box.y);ctx.restore()},
    heights(){return Hh?{data:Hh,w:W,h:Hgt}:null},
    clear(){ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cv.width,cv.height)}}}

// Start-up check (17 Nov 2026): 65 unique 1/64 m heights around 158.3125 m are uploaded to an
// R32F texture, passed through a highp texelFetch shader, and read back. The same heights are then
// run through the real VAL hillshade (Low sun) and Combined VAT shaders into an RGBA32F
// framebuffer (the same path as a normal frame) and the result is checked for contour-like
// banding. A half-float or mediump path collapses 1/64 m or terraces a smooth plane; we then fall
// back to Canvas2D. A temporary canvas is used so a failed test never attaches WebGL2 to the lens
// canvas (which would block the 2D fallback).
function runValPipelineTest(gl, sh, texp){
  const N=64, origin=158.3125, dx=0.08, dy=0.04, src=new Float32Array(N*N);
  for(let y=0;y<N;y++) for(let x=0;x<N;x++) src[y*N+x]=origin+(x-N/2)*dx+(y-N/2)*dy;
  const vs=sh(gl.VERTEX_SHADER,GL_VS), fs=sh(gl.FRAGMENT_SHADER,GL_VAL);
  const prog=gl.createProgram();gl.attachShader(prog,vs);gl.attachShader(prog,fs);gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  const H=gl.createTexture();texp(H);gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,N,N,0,gl.RED,gl.FLOAT,src);
  const B=gl.createTexture();texp(B);gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,N,N,0,gl.RED,gl.FLOAT,src);
  const VT=gl.createTexture();texp(VT);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,N,N,0,gl.RGBA,gl.FLOAT,null);
  const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,VT,0);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) return {ok:false,label:'height test failed: VAT/hillshade framebuffer incomplete'};
  const loc=n=>gl.getUniformLocation(prog,n);
  function runMode(mode,ve,el,margin,limit,tag){
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,H);gl.uniform1i(loc('H'),0);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,B);gl.uniform1i(loc('B'),1);
    gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,B);gl.uniform1i(loc('B4'),2);
    gl.uniform1i(loc('mode'),mode);gl.uniform1i(loc('hnd'),8);gl.uniform1i(loc('hns'),6);gl.uniform1i(loc('msi'),0);
    gl.uniform1f(loc('msd'),1);gl.uniform1f(loc('mpp'),1);gl.uniform1f(loc('ve'),ve);gl.uniform1f(loc('az'),315);gl.uniform1f(loc('el'),el);
    gl.uniform1f(loc('radpx'),10);gl.uniform1f(loc('cr1'),CVAT_R1);gl.uniform1f(loc('cr2'),CVAT_R2);
    gl.uniform1f(loc('ld0'),10);gl.uniform1f(loc('ld1'),20);gl.uniform1f(loc('ldh'),1.7);gl.uniform1i(loc('ldn'),8);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,N,N);gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.drawArrays(gl.TRIANGLES,0,3);
    const a=new Float32Array(N*N*4);gl.readPixels(0,0,N,N,gl.RGBA,gl.FLOAT,a);
    let lo=Infinity,hi=-Infinity,n=0,bad=0;
    for(let y=margin;y<N-margin;y++) for(let x=margin;x<N-margin;x++){
      const i=(y*N+x)*4,v=a[i],al=a[i+3];
      if(!(al>0.5)||!isFinite(v)){bad++;continue}
      if(v<lo)lo=v;if(v>hi)hi=v;n++;
    }
    if(n<16) return {ok:false,label:'height test failed: '+tag+' pipeline produced no values'};
    if(bad>0) return {ok:false,label:'height test failed: '+tag+' pipeline dropped '+(bad)+' cells'};
    const range=hi-lo;
    if(range>limit) return {ok:false,label:'height test failed: '+tag+' banding '+range.toFixed(3)+' on a smooth plane at 158.3 m (GPU path is stepping heights or slopes)'};
    return {ok:true,range,tag};
  }
  const hs=runMode(0,3,20,3,0.03,'Low sun'); if(!hs.ok) return hs;
  const vat=runMode(10,1,35,22,0.06,'Combined VAT'); if(!vat.ok) return vat;
  return {ok:true,hs,vat};
}
function runHeightSelfTest(){
  const origin=158.3125, step=1/64, vals=[]; for(let i=-32;i<=32;i++) vals.push(origin+i*step);
  const w=vals.length,h=1,src=new Float32Array(vals);
  const c=document.createElement('canvas');c.width=Math.max(w,64);c.height=64;
  let gl; try{gl=c.getContext('webgl2',{premultipliedAlpha:false,antialias:false,alpha:true})}catch(e){return {ok:false,label:'height test failed: no WebGL2'}}
  if(!gl) return {ok:false,label:'height test failed: no WebGL2'};
  if(!gl.getExtension('EXT_color_buffer_float')) return {ok:false,label:'height test failed: no float colour buffers'};
  function sh(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s}
  const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,GL_VS));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,`#version 300 es\nprecision highp float;precision highp int;uniform sampler2D H;out vec4 o;\nvoid main(){float h=texelFetch(H,ivec2(gl_FragCoord.xy),0).r;o=vec4(h,0.0,0.0,1.0);}`));gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  function texp(tex){gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)}
  const tex=gl.createTexture();texp(tex);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,w,h,0,gl.RED,gl.FLOAT,src);
  const fboTex=gl.createTexture();texp(fboTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,w,h,0,gl.RGBA,gl.FLOAT,null);
  const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,fboTex,0);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) return {ok:false,label:'height test failed: float framebuffer incomplete'};
  gl.bindVertexArray(gl.createVertexArray());gl.useProgram(p);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.uniform1i(gl.getUniformLocation(p,'H'),0);gl.viewport(0,0,w,h);gl.drawArrays(gl.TRIANGLES,0,3);
  const a=new Float32Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.FLOAT,a);
  const tol=0.5/64; let worst=0,lost=0,got=[];
  for(let i=0;i<w;i++){const d=Math.abs(a[i*4]-vals[i]);if(d>worst)worst=d;if(d>tol)lost++;got.push(a[i*4])}
  const uniq=new Set(got.map(v=>Math.round(v*64)/64)).size, ok=lost===0&&uniq===vals.length;
  if(!ok){
    const u=[...new Set(got.map(v=>+v.toFixed(6)))].sort((x,y)=>x-y); const diffs=[]; for(let i=1;i<u.length;i++) diffs.push(u[i]-u[i-1]);
    const est=diffs.length?diffs.sort((x,y)=>x-y)[Math.floor(diffs.length/2)]:worst;
    return {ok:false,label:'height test failed: ~'+est.toFixed(3)+' m steps at 158.3125 (expected 1/64 m)',worst}
  }
  const pipe=runValPipelineTest(gl,sh,texp);
  if(!pipe.ok) return Object.assign({worst},pipe);
  return {ok:true,label:'height test passed: 1/64 m and Low sun + VAT pipeline at 158.3125',worst,pipe};
}

try{heightTest=forceHitFail?{ok:false,label:'height test failed (forced, hittest=fail)'}:runHeightSelfTest()}catch(e){heightTest={ok:false,label:'height test failed: '+(e&&e.message||e)}}
try{if(!forceCPU&&heightTest.ok)R=makeGL()}catch(e){console.error(e);R=null}
if(!R){try{R=makeCPU();if(!cv.getContext('2d'))throw new Error('no 2d')}catch(e){R=null}
  if(R)msg(forceCPU?'Using the basic (CPU) renderer (?renderer=cpu).':heightTest.ok===false?'This browser failed the height precision test: using the basic (CPU) renderer so Low sun stays smooth. All modes still work.':'This browser has no WebGL2 float support: using the basic (slower) renderer. All modes still work.',6000);

  else{const nop=()=>{};R={kind:'none',newMosaic:nop,putTile:nop,decode:nop,compute:nop,readBox:()=>null,sample:()=>null,draw:nop,clear:nop};
    msg('This browser cannot draw the LiDAR (no WebGL or canvas). The background map, Go to and records still work; try an up-to-date Chrome, Firefox, Safari or Samsung Internet.',0)}}
window.__lens={layersCtl,bases:{BASES,baseById,set:id=>{if(!baseById[id]||id===S.base)return;map.removeLayer(baseById[S.base]);S.base=id;baseById[id].addTo(map);map.fire('baselayerchange',{layer:baseById[id]})}},country:()=>CT?ctryName():(LC.layerCountry||'england'),renderer:()=>R.kind,heightTest:()=>heightTest,stretch:()=>lastStretch,S,map,CFG,LC,msg,lensState:()=>({c:lensC.slice(),ls:S.ls,fs:S.fs})};
// ---------- red–cyan 3D (config anaglyph:true; Wiltshire trial) ----------
// Parallax is true height, in CSS pixels, about the median height of the view, so the ground sits at the screen.
// ag = (eye gap / viewing distance) * exaggeration * screen scale / metres per pixel. 0.105 is 63 mm eyes at 600 mm.
// The tanh cap (ANA_MAX CSS px of total disparity) keeps Silbury fusable. ANA_SLIM stops a cliff from folding the picture
// (each eye's shift may change by at most half of that per screen pixel). ad 2 is "Medium" (30×).
let anaRef=null,anaSuspend=false,anaN=0,anaErr='';
const ANA_MAX=28,ANA_SLIM=1.5,ANA_K=0.105;
const ANA_DL=[0.4561,-0.0400822,-0.0152161,0.500484,-0.0378246,-0.0205971,0.176381,-0.0157589,-0.00546856];
const ANA_DR=[-0.0434706,0.378476,-0.0721527,-0.0879388,0.73364,-0.112961,-0.00155529,-0.0184503,1.2264];
function anaExag(){return Math.max(0.25,Math.min(4,S.ad))*15}
function anaGain(vw){return ANA_K*anaExag()*vw.sc/Math.max(vw.mpp,1e-3)}
function anaWant(){return !!(LC.anaglyph&&S.ana&&!anaSuspend&&anaRef!=null&&isFinite(anaRef))}
function anaSign(){return S.ainv?-1:1}
function anaDepthName(v){v=+v;return v<0.5?'Very low':v<1.25?'Low':v<2.75?'Medium':'Strong'}
function anaHalfMosaic(h,hx,hy,vw){let raw=anaGain(vw)*(h-anaRef);
  if(hx!=null){const deriv=Math.abs(anaGain(vw))*Math.hypot(hx,hy)/Math.max(vw.sc,1e-6);if(deriv>ANA_SLIM)raw*=ANA_SLIM/deriv}
  return ANA_MAX*Math.tanh(raw/ANA_MAX)*0.5/Math.max(vw.sc,1e-6)}
function anaDubois(L,R){const u=c=>[c[0]/255,c[1]/255,c[2]/255];
  const mul=(m,c)=>[m[0]*c[0]+m[3]*c[1]+m[6]*c[2],m[1]*c[0]+m[4]*c[1]+m[7]*c[2],m[2]*c[0]+m[5]*c[1]+m[8]*c[2]];
  const a=mul(ANA_DL,u(L)),b=mul(ANA_DR,u(R));return [0,1,2].map(i=>Math.max(0,Math.min(255,Math.round((a[i]+b[i])*255))))}
function updateAnaRef(box){if(!LC.anaglyph||!S.ana||!R||typeof R.heights!=='function')return;
  if((drag||viewBusy||shadeBusy)&&anaRef!=null)return;
  const H=R.heights();if(!H||!H.data){anaRef=null;anaN=0;anaErr='no heights';return}
  const step=Math.max(1,Math.round(Math.sqrt(Math.max(1,box.w*box.h)/2400))),hs=[];
  for(let j=0;j<box.h;j+=step){const y=box.y+j;if(y<0||y>=H.h)continue;const row=y*H.w;
    for(let i=0;i<box.w;i+=step){const x=box.x+i;if(x<0||x>=H.w)continue;const v=H.data[row+x];if(v>-9000)hs.push(v)}}
  anaN=hs.length;anaErr='';if(hs.length<16){anaRef=null;return}
  hs.sort((a,b)=>a-b);anaRef=hs[(hs.length-1)>>1]}
function redrawPlain(){if(!LC.anaglyph||!S.ana||!mosaicReady||!MZ||lastLo==null)return false;anaSuspend=true;try{R.draw(view(),lastLo,lastHi)}finally{anaSuspend=false}return true}
// ---------- render loop ----------
let cvDpr=1,mosaicReady=false,pending=false,lastStretch=null;
function resizeCanvas(){cvDpr=Math.min(2,window.devicePixelRatio||1);const [w,h]=mapSize();cv.style.width=w+'px';cv.style.height=h+'px';cv.width=Math.round(w*cvDpr);cv.height=Math.round(h*cvDpr)}
function tileInLens(zt,x,y){if(S.fs||!lensC)return true;const sc=Math.pow(2,map.getZoom()-zt),tl=map.containerPointToLayerPoint([0,0]).add(map.getPixelOrigin()),r=S.ls/2+48;
  const x0=(x*256-tl.x)*sc,x1=((x+1)*256-tl.x)*sc,y0=(y*256-tl.y)*sc,y1=((y+1)*256-tl.y)*sc;
  const nx=Math.max(x0,Math.min(lensC[0],x1)),ny=Math.max(y0,Math.min(lensC[1],y1));return Math.hypot(nx-lensC[0],ny-lensC[1])<=r}
let lensWait=null;
function tileSettled(z,x,y){const t=tileCache.get(z+'/'+x+'/'+y);return !!(t&&(t.ok||t.failed))}
function pokeLens(){const w=lensWait;if(!w)return;for(const [z,x,y] of w.tiles)if(!tileSettled(z,x,y))return;lensWait=null;w.rest.forEach(([x,y])=>getTile(w.zt,x,y,scheduleMosaic))}
// live worker: {refine:'z/x/y'} a finer tile is ready (swap it in once loaded, no blank in between); {drop:'z/x/y'} the tile
// was given up because the lens moved away (forget it, so it is asked for again if the lens comes back)
let lastFocus='';
// GEM-15 fallback (LC.fallback {label, attribution, about}): tiles the live worker filled from a coarse non-LiDAR model where no open
// LiDAR exists. The lens tones those pixels sepia (FIN shader) and, while any lens tile holds them, a note says so and the credit shows.
var FB=new Map(),fbOn=false,fbA=0,SB=new Map(),SBM=new Set(),SBD=new Set(),sbOn='';   // var: placeLens may run before this line. tile key -> GEM-15 pixel counts in 16x16 cells (gemScan), or null = told by the worker, not read yet
if(LC.fallback){const st=document.createElement('style');st.textContent='#fbnote{position:absolute;z-index:1001;left:50%;bottom:58px;transform:translateX(-50%);background:rgba(58,34,4,.88);color:#ffe0b0;border:1px solid #f0a030;padding:4px 10px;border-radius:6px;font:12px/1.35 system-ui,sans-serif;max-width:min(92vw,560px);text-align:center;pointer-events:none}#fbnote[hidden]{display:none}#fbnote .fs{display:none}@media (max-width:700px),(max-height:500px){#fbnote{bottom:150px;font-size:11.5px;padding:3px 8px}#fbnote .fl{display:none}#fbnote .fs{display:inline}}html[data-fb="1"] #lens:not(.fs){box-shadow:0 0 0 2px #f0a030,0 0 0 4px rgba(0,0,0,.45),0 4px 14px rgba(0,0,0,.5)}';document.head.appendChild(st)}
if(LC.seabed){const st=document.createElement('style');st.textContent='#sbnote{position:absolute;z-index:1001;left:50%;bottom:58px;transform:translateX(-50%);background:rgba(16,38,58,.88);color:#d6ecff;border:1px solid #6fa8d0;padding:4px 10px;border-radius:6px;font:12px/1.35 system-ui,sans-serif;max-width:min(92vw,560px);text-align:center;pointer-events:none}#sbnote[hidden]{display:none}#sbnote .fs{display:none}html[data-fb="1"] #sbnote{bottom:96px}@media (max-width:700px),(max-height:500px){#sbnote{bottom:150px;font-size:11.5px;padding:3px 8px}html[data-fb="1"] #sbnote{bottom:186px}#sbnote .fl{display:none}#sbnote .fs{display:inline}}html[data-sb="1"]:not([data-fb="1"]) #lens:not(.fs){box-shadow:0 0 0 2px #6fa8d0,0 0 0 4px rgba(0,0,0,.45),0 4px 14px rgba(0,0,0,.5)}';document.head.appendChild(st)}
function fbIn(zt,x,y,c){if(S.fs||!lensC)return true;if(!c)return tileInLens(zt,x,y);   // GEM-15 inside the lens circle (not in the tiles fetched around it), and more than a sliver at the rim
  const sc=Math.pow(2,map.getZoom()-zt),tl=map.containerPointToLayerPoint([0,0]).add(map.getPixelOrigin()),r=S.ls/2,cs=16*sc;   // (t2183u: Lerwick)
  for(let q=0;q<256;q++)if(c[q]){const x0=(x*256+(q&15)*16-tl.x)*sc,y0=(y*256+(q>>4)*16-tl.y)*sc;
    if(Math.hypot(x0+cs/2-lensC[0],y0+cs/2-lensC[1])<=r&&(fbA+=c[q]*sc*sc)>=Math.max(300,r*r*0.016))return true}   // cell centre in the lens; about 0.5% of the lens area
  return false}
// Ireland (LC.ireland, 16 Nov 2026, Tim t2301u): the 1 m Irish LiDAR covers patches, with GEM-15 round them, so a sliver of GEM-15 at the edge of the
// view must not raise the note. There it shows only when the view centre (lens centre, or the screen centre full screen) is GEM-15, or GEM-15 fills
// at least half the view. A centre tile the page has not read yet is judged from the Irish LiDAR pack index (LC.ireland.lidarIndex, as the worker uses).
// Elsewhere (Scotland, the Isle of Man, the Channel Islands) the note keeps the rule above: any GEM-15 past a sliver in the lens.
var IEX=null,IEXp=null;function ieIdx(){if(IEX||IEXp||!LC.ireland||!LC.ireland.lidarIndex)return IEX;IEXp=fetch(LC.ireland.lidarIndex).then(r=>r.ok?r.json():null).then(j=>{IEX=j;fbOn=null;fbCheck()}).catch(()=>{IEXp=null});return null}
function ieHas(z,x,y){const I=ieIdx();if(!I)return null;if(z<I.minz||z>I.maxz)return false;const o=I.p[z]&&I.p[z][(x>>3)+'_'+(y>>3)];if(!o)return false;const sl=(y&7)*8+(x&7);return !!((parseInt(o[sl>>2],16)>>(sl&3))&1)}
function fbIE(){const w=MZ;if(!w)return false;const fs=S.fs||!lensC,sz=map.getSize(),cx=fs?sz.x/2:lensC[0],cy=fs?sz.y/2:lensC[1],r=S.ls/2;
  const sc=Math.pow(2,map.getZoom()-w.zt),tl=map.containerPointToLayerPoint([0,0]).add(map.getPixelOrigin()),area=fs?sz.x*sz.y:Math.PI*r*r;
  const px=(tl.x+cx)/sc,py=(tl.y+cy)/sc,tx=Math.floor(px/256),ty=Math.floor(py/256),ck=w.zt+'/'+tx+'/'+ty,cc=FB.get(ck);   // centre in zoom-zt tile pixels
  if(cc){if(cc[((Math.floor(py)&255)>>4)*16+((Math.floor(px)&255)>>4)]>=128)return true}
  else if(FB.has(ck)&&ieHas(w.zt,tx,ty)===false)return true;   // the worker says GEM-15 is in the centre tile, not read yet: the index says if LiDAR covers it
  let g=0;for(let j=0;j<w.ny;j++)for(let i=0;i<w.nx;i++){const x=w.x0+i,y=w.y0+j,c=FB.get(w.zt+'/'+x+'/'+y);if(!c)continue;
    for(let q=0;q<256;q++)if(c[q]){const ex=((x*256+(q&15)*16+8)*sc)-tl.x,ey=((y*256+(q>>4)*16+8)*sc)-tl.y;   // cell centre, container px
      if(fs?(ex>=0&&ey>=0&&ex<=sz.x&&ey<=sz.y):Math.hypot(ex-cx,ey-cy)<=r)g+=c[q]*sc*sc}}
  return g>=area*0.5}
function fbCheck(){if(LC.seabed)sbCheck();if(!LC.fallback||!FB)return;const w=MZ;let on=false;fbA=0;
  if(LC.ireland&&ctryName()==='ireland')on=fbIE();
  else if(w&&lensC)for(let j=0;j<w.ny&&!on;j++)for(let i=0;i<w.nx&&!on;i++){const x=w.x0+i,y=w.y0+j,k=w.zt+'/'+x+'/'+y;if(FB.has(k)&&fbIn(w.zt,x,y,FB.get(k)))on=true}
  if(on===fbOn)return;fbOn=on;let el=$('fbnote');
  if(!el){el=document.createElement('div');el.id='fbnote';el.setAttribute('role','status');el.innerHTML='<span class="fl">'+LC.fallback.label+'</span><span class="fs">'+(LC.fallback.short||LC.fallback.label)+'</span>';document.body.appendChild(el)}
  el.hidden=!on;document.documentElement.dataset.fb=on?'1':'';
  if(LC.fallback.attribution){if(on)map.attributionControl.addAttribution(LC.fallback.attribution);else map.attributionControl.removeAttribution(LC.fallback.attribution)}}
// seabed note (LC.seabed {label, short, mbLabel, mbShort, attribution}): shown while seabed pixels are in the lens; the multibeam line only when a patch is
function sbCheck(){const w=MZ;let on=false,mb=false;fbA=0;
  if(w&&lensC)for(let j=0;j<w.ny;j++)for(let i=0;i<w.nx;i++){const x=w.x0+i,y=w.y0+j,k=w.zt+'/'+x+'/'+y;if(SB.has(k)){if(fbIn(w.zt,x,y,SB.get(k))){on=true;if(SBM.has(k))mb=true}}}
  const st=on?(mb?'m':'e'):'';if(st===sbOn)return;sbOn=st;const B=LC.seabed;let el=$('sbnote');
  if(!el){el=document.createElement('div');el.id='sbnote';el.setAttribute('role','status');document.body.appendChild(el)}
  el.innerHTML='<span class="fl">'+B.label+(mb&&B.mbLabel?' '+B.mbLabel:'')+'</span><span class="fs">'+(B.short||B.label)+(mb&&B.mbShort?' '+B.mbShort:'')+'</span>';
  el.hidden=!on;document.documentElement.dataset.sb=on?'1':'';
  if(B.attribution){if(on)map.attributionControl.addAttribution(B.attribution);else map.attributionControl.removeAttribution(B.attribution)}
  if(B.mbAttribution){if(mb)map.attributionControl.addAttribution(B.mbAttribution);else map.attributionControl.removeAttribution(B.mbAttribution)}}
if(LC.live&&navigator.serviceWorker)navigator.serviceWorker.addEventListener('message',e=>{const d=e.data||{};if(d.fb&&LC.fallback){if(!FB.has(d.fb)){FB.set(d.fb,null);const t=tileCache.get(d.fb);if(t&&t.ok)gemScan(d.fb,t.img)}fbCheck()}
  if(d.drop){const t=tileCache.get(d.drop);if(t&&!t.ok){tileCache.delete(d.drop);scheduleMosaic()}}
  if(d.refine){const t=tileCache.get(d.refine);if(!t)return;const [z,x,y]=d.refine.split('/');
    loadTileCanvas(tileUrl(z,x,y,true)).then(img=>{t.img=img;t.ok=true;t.failed=false;scheduleMosaic()},()=>{})}});
function buildMosaic(){const want=wantMosaic();if(!want){MZ=null;mosaicReady=false;R.clear();lensWait=null;fbCheck();return}
  const all=[];for(let j=0;j<want.ny;j++)for(let i=0;i<want.nx;i++)all.push([want.x0+i,want.y0+j,i*256,j*256]);
  const lens=[],rest=[];if(!LC.live&&!S.fs)all.forEach(t=>(tileInLens(want.zt,t[0],t[1])?lens:rest).push(t));else lens.push(...all);
  const defer=lens.length&&rest.length,use=defer?lens:all;
  let missing=0;const imgs=use.map(([x,y])=>{const im=getTile(want.zt,x,y,scheduleMosaic);if(!im){const t=tileCache.get(want.zt+'/'+x+'/'+y);if(!t||!t.failed)missing++}return im});
  if(defer)rest.forEach(([x,y])=>{const t=tileCache.get(want.zt+'/'+x+'/'+y);if(!t||(!t.ok&&!t.failed))missing++});
  if(LC.live&&!S.fs&&lensC&&want.key!==lastFocus){lastFocus=want.key;const sw=navigator.serviceWorker&&navigator.serviceWorker.controller;   // tell the live worker where the lens is: it fetches nearest first, drops what the lens left
    if(sw){const c=map.containerPointToLatLng(lensC),mpp=156543.03392*Math.cos(c.lat*Math.PI/180)/Math.pow(2,map.getZoom());sw.postMessage({focus:[c.lat,c.lng,(S.ls/2+Math.max(96,needPx(want.zt)*Math.pow(2,map.getZoom()-want.zt)+8))*mpp]})}}
  MZ=want;R.newMosaic(want);use.forEach(([x,y,px,py],k)=>{if(imgs[k])R.putTile(imgs[k],px,py)});
  if(defer)rest.forEach(([x,y,px,py])=>{const t=tileCache.get(want.zt+'/'+x+'/'+y);if(t&&t.ok)R.putTile(t.img,px,py)});
  R.decode(want);mosaicReady=true;
  if(defer){lensWait={key:want.key,zt:want.zt,tiles:lens.map(([x,y])=>[want.zt,x,y]),rest};pokeLens()}else lensWait=null;
  if(LC.live&&!SW_WAIT&&map.getZoom()>=liveMz()-0.25){const failed=all.filter(([x,y])=>{const t=tileCache.get(want.zt+'/'+x+'/'+y);return t&&t.failed}).length;   // (nearly) every tile empty: say why, not a blank lens
    if(failed&&failed>=all.length*0.75)msg(NO_LIDAR);else if($('msg').textContent===NO_LIDAR)msg('',1)}
  fbCheck();
  {const ld=document.getElementById('loading');if(SW_WAIT)missing=all.length;if(ld){ld.hidden=!missing;if(missing)document.getElementById('loadt').textContent='Loading LiDAR… ('+missing+' tiles)'}}requestRender(true)}
// tiles arrive in bursts: coalesce rebuilds (each one re-decodes the whole mosaic)
let mosT=null,mosFirst=0;function scheduleMosaic(){clearTimeout(mosT);const now=performance.now();if(!mosFirst)mosFirst=now;
  mosT=setTimeout(()=>{mosFirst=0;buildMosaic()},now-mosFirst>600?0:150)}
window.__lensMos=true;   // from here on, moving or resizing the lens may rebuild the (live, lens-only) mosaic
function lensBox(vw){if(S.fs)return {x:0,y:0,w:MZ.w,h:MZ.h};const r=S.ls/2,m=3;
  const x0=Math.floor((vw.tl[0]+lensC[0]-r)/vw.sc-vw.org[0])-m,y0=Math.floor((vw.tl[1]+lensC[1]-r)/vw.sc-vw.org[1])-m,x1=Math.ceil((vw.tl[0]+lensC[0]+r)/vw.sc-vw.org[0])+m,y1=Math.ceil((vw.tl[1]+lensC[1]+r)/vw.sc-vw.org[1])+m;
  const X0=Math.max(0,x0),Y0=Math.max(0,y0),X1=Math.min(MZ.w,x1),Y1=Math.min(MZ.h,y1);return {x:X0,y:Y0,w:Math.max(1,X1-X0),h:Math.max(1,Y1-Y0)}}
function fmtN(v){const a=Math.abs(v);return (a>=100?v.toFixed(1):a>=1?v.toFixed(2):v.toFixed(3))}
// 2nd/98th percentile via a 512-bin histogram. No sort, and the step is ceil so a ~300 px lens is not scanned pixel by pixel.
function histPct(n,visit){if(n<21)return null;let lo=Infinity,hi=-Infinity;visit(v=>{if(v<lo)lo=v;if(v>hi)hi=v});if(!(hi>lo))return [lo,lo+1e-3];
  const bins=new Uint32Array(512),sc=511/(hi-lo);visit(v=>{bins[Math.min(511,((v-lo)*sc)|0)]++});
  const at=target=>{let c=0;for(let i=0;i<512;i++){const next=c+bins[i];if(next>target){const f=bins[i]?(target-c)/bins[i]:0;return lo+(i+f)*(hi-lo)/511}c=next}return hi};
  return [at(0.02*(n-1)),at(0.98*(n-1))]}
let shadeBusy=false,shadeT=null;
function bumpShade(){shadeBusy=true;clearTimeout(shadeT);shadeT=setTimeout(()=>{shadeBusy=false;requestRender()},150)}
function stretch(vw,box){const base=MODE_RANGE[S.mode]||[0,1];let lo,hi;
  if(!S.auto&&!isCVAT(S.mode)){const m=manual[S.mode]||base;lo=m[0];hi=m[1];if(!(hi>lo))hi=lo+1e-3;lastStretch=[lo,hi];return lastStretch}
  if(isCVAT(S.mode)&&!S.va){const hw=0.5/Math.max(S.ct,0.05);lastStretch=[0.5-hw,0.5+hw];return lastStretch}   // Combined VAT: the published fixed 0–1 scale unless its own auto-contrast option (S.va) is on; Contrast narrows it about the middle
  if(shadeBusy&&lastStretch)return lastStretch; // lens drag and sun turn: keep the last range, no readback
  const nSamp=phoneLike()?40:56;const cx=(vw.tl[0]+lensC[0])/vw.sc-vw.org[0],cy=(vw.tl[1]+lensC[1])/vw.sc-vw.org[1],rad=S.ls/2/vw.sc;
  let pr=null;
  if(R.sample){const a=R.sample(box,nSamp,cx,cy,rad);if(a){let n=0;for(let i=3;i<a.length;i+=4)if(a[i]>0.5)n++;pr=histPct(n,fn=>{for(let i=0;i<a.length;i+=4)if(a[i+3]>0.5)fn(a[i])})}}
  else if(R.readBox){const a=R.readBox(box);if(a){const ch=S.mode===5?1:0,step=Math.max(1,Math.ceil(Math.sqrt(box.w*box.h/40000)));const ix=[];
    for(let j=0;j<box.h;j+=step)for(let i=0;i<box.w;i+=step){const k=(j*box.w+i)*4;if(a[k+3]<0.5)continue;if(!S.fs&&Math.hypot(box.x+i+0.5-cx,box.y+j+0.5-cy)>rad)continue;ix.push(k+ch)}
    pr=histPct(ix.length,fn=>{for(const k of ix)fn(a[k])})}}
  if(pr&&isMSRM(S.mode)&&R.sample){const a=R.sample(box,nSamp,cx,cy,rad);let n=0,s1=0,s2=0;for(let i=0;i<a.length;i+=4)if(a[i+3]>0.5){n++;s1+=a[i];s2+=a[i]*a[i]}
    if(n>20){const mu=s1/n,sd=Math.sqrt(Math.max(0,s2/n-mu*mu));pr=[-2.5*sd,2.5*sd]}}   // MSRM: standard-deviation stretch (as in the paper), +/-2.5 sd, centred on zero
  else if(pr&&isMSRM(S.mode)&&R.readBox){const a=R.readBox(box);let n=0,s1=0,s2=0;for(let i=0;i<a.length;i+=4)if(a[i+3]>0.5){n++;s1+=a[i];s2+=a[i]*a[i]}if(n>20){const mu=s1/n,sd=Math.sqrt(Math.max(0,s2/n-mu*mu));pr=[-2.5*sd,2.5*sd]}}
  if(pr){lo=pr[0];hi=pr[1];if(DIVERGING(S.mode)){const m=Math.max(Math.abs(lo),Math.abs(hi),1e-3);lo=-m;hi=m}if(!(hi>lo))hi=lo+1e-3}
  else{lo=base[0];hi=base[1]}
  const c=(lo+hi)/2,hw=(hi-lo)/2/Math.max(S.ct,0.05);lastStretch=[c-hw,c+hw];return lastStretch}
let viewBusy=false,busyT=null,computedMode=null,lastLo=null,lastHi=null,drawOnly=false,waterH=null;
// Water level (10 Nov 2026): full screen only. Every LiDAR cell lower than the level is shaded blue (a level, not a flood model:
// hollows cut off from the rest fill too). The slider spans the heights in view; the readout gives m OD and the share of the view under.
const waterOn=()=>S.fs&&S.wat&&S.wl!=null;
function waterStats(box){if(!S.fs||!S.wat||!R.sampleH)return;if(!drawOnly||!waterH){const h=R.sampleH(box,phoneLike()?40:56);if(h.length>20){h.sort((a,b)=>a-b);waterH=h}}
  if(!waterH)return;const lo=Math.floor(waterH[0]*2)/2,hi=Math.ceil(waterH[waterH.length-1]*2)/2,e=$('wl');
  if(S.wl==null||!isFinite(S.wl)){S.wl=+(lo+0.2*(hi-lo)).toFixed(1);drawOnly=false;requestRender()}
  if(e){e.min=String(Math.min(lo,S.wl));e.max=String(Math.max(hi,S.wl));e.value=String(S.wl);e.disabled=false}
  let n=0;while(n<waterH.length&&waterH[n]<S.wl)n++;const pc=100*n/waterH.length;
  $('wlv').textContent=S.wl.toFixed(1)+' m OD';$('wlread').textContent=(pc<0.5&&n?'under 1':Math.round(pc))+'% of the view under water; ground here '+waterH[0].toFixed(1)+'–'+waterH[waterH.length-1].toFixed(1)+' m OD'}
function render(){pending=false;if(R.kind==='none')return;if(!mosaicReady||!MZ){R.clear();return}const vw=view();const box=lensBox(vw);
  const defer=((isHeavy(S.mode)||isMSTP(S.mode))&&(viewBusy||drag)||drawOnly)&&computedMode===S.mode&&lastLo!=null;
  if(!defer){R.compute(MZ,vw,box);if(isMSTP(S.mode)){const lg=$('modelegend');if(lg)lg.textContent=mstpLegend()}const sh=stretch(vw,box);lastLo=sh[0];lastHi=sh[1];computedMode=S.mode}
  if(lastLo==null)return;updateAnaRef(box);R.draw(vw,lastLo,lastHi);waterStats(box);drawOnly=false;
  $('about').dataset.range=lastLo.toFixed(3)+' … '+lastHi.toFixed(3);
  const rr=$('rangeread');if(rr)rr.textContent=isCVAT(S.mode)&&!S.va?('Fixed scale, as published: '+fmtN(lastLo)+' … '+fmtN(lastHi)):S.auto||isCVAT(S.mode)?('On screen, 2–98%: '+fmtN(lastLo)+' … '+fmtN(lastHi)):(DIVERGING(S.mode)?'Manual range. Colours still meet at zero.':'Manual range for this view.')}
function requestRender(){if(!pending){pending=true;requestAnimationFrame(render)}}
map.on('movestart',()=>{viewBusy=true});
map.on('move',requestRender);map.on('moveend',()=>{scheduleMosaic();saveHash();liveHint();clearTimeout(busyT);busyT=setTimeout(()=>{viewBusy=false;requestRender()},220)});
// live mode: below the worker's first zoom the lens is empty, so say why
map.whenReady(()=>setTimeout(()=>liveHint(),300));
let NO_LIDAR=LC.noLidarText||(CT?'No open LiDAR covers this spot yet.':'Little or no LiDAR here: the Environment Agency survey covers England only, and stops at the coast.');
map.on('baselayerchange',()=>liveHint());
function liveHint(){if(!LC.live)return;const mz=liveMz(),zh=CT&&ctry().zoomHint!=null?ctry().zoomHint:LC.live.zoomHint;if(map.getZoom()<mz-0.25)msg('Zoom in to see live LiDAR in the lens (zoom '+mz+'+).'+(zh!=null?zh:S.base==='eahs'?' The background is the EA LiDAR hillshade.':' Zoomed out, choose the EA LiDAR hillshade background on the layers button.'));else if($('msg').textContent.startsWith('Zoom in to see live'))msg('',1)}
map.on('zoomstart',()=>{cv.style.visibility='hidden'});map.on('zoomend',()=>{cv.style.visibility='visible';scheduleMosaic()});
map.on('resize',()=>{resizeCanvas();placeLens();scheduleMosaic()});
// ---------- controls ----------
const ctl=[['mode','',v=>+v],['el','°',v=>+v],['ve','x',v=>+v],['rad',' m',v=>+v],['ct','x',v=>+v],['gm','',v=>+v],['op','',v=>+v],['ls',' px',v=>+v]].concat(MP.map(([k,u])=>[k,u,v=>+v]));
function paintPresets(){const k=presetKey();document.querySelectorAll('[data-preset]').forEach(b=>{const on=b.dataset.preset===k;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
  document.querySelectorAll('#modes [data-m]').forEach(b=>{const on=String(S.mode)===String(b.dataset.m);b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)})}
function applyPreset(k){const p=PRESETS[k];if(!p)return;flip=null;if(p.mode!==S.mode){keepView(S.mode);S.mode=p.mode;loadView(S.mode)}
  PKEYS.forEach(q=>{if(p[q]!==undefined)S[q]=p[q]});Object.assign(S,presetLook(p));S.auto=true;delete manual[S.mode];bumpShade();syncUI();if(window.__lens&&typeof window.__lens.paintModes==='function')window.__lens.paintModes();requestRender();saveHashSoon()}
function syncUI(){paintPresets();ctl.forEach(([k,u])=>{const e=$(k);if(e)e.value=S[k];const o=$(k+'v');if(o)o.textContent=(k==='op'?Math.round(S[k]*100)+'%':S[k]+u)});
  const sv=(id,p,v)=>{const e=$(id);if(e)e[p]=v};sv('ramp','value',S.ramp);sv('auto','checked',isCVAT(S.mode)?S.va:S.auto);sv('fs','checked',S.fs);sv('wat','checked',S.wat);if($('waterbox'))$('waterbox').hidden=!S.fs;sv('msh','checked',S.msh);sv('sm','checked',S.sm);sv('azv','textContent',Math.round(S.az)+'°');drawDial();
  $('sunbox').style.display=(S.mode===0||S.mode===1||S.mode===5||S.mode===7)?'':'none';$('radbox').style.display=(isLRM(S.mode)||isHeavy(S.mode))&&!isCVAT(S.mode)?'':'none';if($('ve'))$('ve').disabled=trueHeights(S.mode);document.querySelectorAll('#modeparams .mp').forEach(b=>{b.hidden=+b.dataset.m!==S.mode});
  $('ramp').disabled=S.mode===5||S.mode===6;{const ro=document.querySelector('#ramp option[value="redrel"]');if(ro){ro.hidden=ro.disabled=!isOD(S.mode)}}{const so=document.querySelector('#ramp option[value="scales"]');if(so){so.hidden=so.disabled=!isMSTP(S.mode)}}if($('mts'))$('mts').disabled=mstpRGB();if($('ct'))$('ct').disabled=!S.auto&&!isCVAT(S.mode);const man=$('manrange');if(man)man.hidden=!!S.auto||isCVAT(S.mode);
  {const vr=$('viewreset');if(vr)vr.disabled=atViewDef()}
  if($('ana')){$('ana').checked=!!S.ana;const box=$('anaset');if(box)box.hidden=!S.ana;const ad=$('ad');if(ad&&document.activeElement!==ad)ad.value=S.ad;const av=$('adv');if(av)av.textContent=anaDepthName(S.ad);if($('ainv'))$('ainv').checked=!!S.ainv}
  const lg=$('modelegend');if(lg){const t=MODE_LEGEND[S.mode];lg.textContent=isMSTP(S.mode)?mstpLegend():(t||'');lg.hidden=!t}
  if(!S.auto&&!isCVAT(S.mode)&&$('rlo')&&document.activeElement!==$('rlo')&&document.activeElement!==$('rhi')){const b=manual[S.mode]||MODE_RANGE[S.mode]||[0,1];$('rlo').value=b[0];$('rhi').value=b[1]}}
ctl.forEach(([k,u,f])=>{const e=$(k);const on=()=>{const pm=S.mode;S[k]=f(e.value);if(k==='mode'&&S.mode!==pm){keepView(pm);loadView(S.mode)}if(k==='ls')placeLens();if(MP.some(q=>q[0]===k))scheduleMosaic();syncUI();requestRender();saveHashSoon()};e.addEventListener('input',on);e.addEventListener('change',on)});
$('ramp').onchange=e=>{S.ramp=e.target.value;paintPresets();if(isMSTP(S.mode))syncUI();requestRender();saveHashSoon()};
if($('msh'))$('msh').onchange=e=>{S.msh=e.target.checked;requestRender();saveHashSoon()};
$('auto').onchange=e=>{if(isCVAT(S.mode)){S.va=e.target.checked;syncUI();requestRender();saveHashSoon();return}S.auto=e.target.checked;if(!S.auto){const b=lastStretch||MODE_RANGE[S.mode]||[0,1];manual[S.mode]=[b[0],b[1]]}syncUI();requestRender();saveHashSoon()};
function readManual(){const lo=parseFloat($('rlo').value),hi=parseFloat($('rhi').value);if(!isFinite(lo)||!isFinite(hi)||!(hi>lo))return;manual[S.mode]=[lo,hi];requestRender();saveHashSoon()}
if($('rlo')){$('rlo').addEventListener('change',readManual);$('rhi').addEventListener('change',readManual)}
$('fs').onchange=e=>{S.fs=e.target.checked;$('waterbox').hidden=!S.fs;placeLens();requestRender();saveHashSoon()};
$('wat').onchange=e=>{S.wat=e.target.checked;$('wl').disabled=!S.wat;if(!S.wat){$('wlv').textContent='';$('wlread').textContent=''}waterH=null;requestRender();saveHashSoon()};
$('wl').oninput=e=>{S.wl=+e.target.value;drawOnly=true;requestRender();saveHashSoon()};
$('sm').onchange=e=>{S.sm=e.target.checked;setSM(S.sm);saveHashSoon()};
if(LC.anaglyph&&$('presets')){const box=document.createElement('div');box.id='anabox';box.style.margin='6px 0 2px';
  box.innerHTML='<label style="margin:0" title="Live red–cyan stereo from the LiDAR heights, on top of the current view. Red lens on the left eye, cyan on the right: banks and mounds come out of the screen, ditches sink in."><input type="checkbox" id="ana"> Red–cyan 3D (glasses needed)</label><div id="anaset" hidden><label for="ad">3D depth <span class="v" id="adv"></span></label><div style="display:flex;align-items:center;gap:8px"><input type="range" id="ad" min="0.25" max="4" step="0.25" title="How strongly the heights come out of the screen: very low, low, medium or strong." style="flex:1;min-width:0;width:auto"><label for="ainv" style="display:flex;align-items:center;gap:4px;margin:0;flex:none;white-space:nowrap;font-size:12px" title="Swap the depth. Leave this off with the red lens on the left eye. Tick it for cyan-left glasses, or if you want hollows to come forward."><input type="checkbox" id="ainv"> Invert depth</label></div><small id="anahint" style="display:block;color:#374151;margin:2px 0 4px">Red lens on left eye.</small></div>';
  $('presets').after(box);
  $('ana').onchange=e=>{S.ana=e.target.checked;if(!S.ana)anaRef=null;drawOnly=true;syncUI();requestRender();saveHashSoon()};
  $('ad').addEventListener('input',e=>{S.ad=+e.target.value;drawOnly=true;syncUI();requestRender();saveHashSoon()});
  $('ainv').onchange=e=>{S.ainv=e.target.checked;drawOnly=true;syncUI();requestRender();saveHashSoon()};
  const hp=document.createElement('p');hp.id='anahelp';hp.innerHTML='<b>Red–cyan 3D</b>, under Visualisation, turns the LiDAR into a live stereo picture of the ground. <b>Red lens on left eye.</b> Raised ground comes out of the screen and ditches sink back. 3D depth sets how strong that is. Invert depth swaps it.';
  const help=$('help');if(help)help.appendChild(hp);
  const ab=document.createElement('div');ab.id='anaabout';ab.style.marginTop='6px';ab.innerHTML='<b>Red–cyan 3D.</b> The sideways shift is the height above or below the median height in the view (so the ground sits at the screen), capped so a hill stays comfortable to look at. Red lens on the left eye, cyan on the right: higher ground comes forward. Colour mixing uses the same Dubois (2001) matrices as the red–cyan tick in the 3D view. The shift is horizontal only.';
  if($('about'))$('about').appendChild(ab)}
function resetDefaults(){clearTimeout(hT);flip=null;const keep={base:S.base,sm:S.sm};Object.assign(S,DEF,keep);S.ramp=P0.ramp||MODE_RAMP[S.mode];Object.assign(S,presetLook(P0));for(const k of Object.keys(manual))delete manual[k];for(const k of Object.keys(viewSet))delete viewSet[k];
  const [w,h]=mapSize();S.ls=Math.min(DEF.ls,Math.max(150,Math.min(w,h)-40));lensC=defaultLensC();placeLens();syncUI();requestRender();
  try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}suppressHash=true;setTimeout(()=>{suppressHash=false},400);msg('Settings reset to defaults',1800)}
$('reset').onclick=resetDefaults;window.__lens.reset=resetDefaults;
function resetView(){delete viewSet[S.mode];delete manual[S.mode];loadView(S.mode);syncUI();requestRender();saveHashSoon()}
if($('viewreset'))$('viewreset').onclick=resetView;window.__lens.resetView=resetView;window.__lens.viewState=()=>({mode:S.mode,ct:S.ct,gm:S.gm,ramp:S.ramp,auto:S.auto,va:S.va,atDefault:atViewDef(),kept:Object.keys(viewSet).map(Number)});
$('toggle').onclick=()=>{$('panel').classList.toggle('hide');placeLens();requestRender()};
// sun dial
const dial=$('dial'),dx=dial.getContext('2d')||new Proxy({},{get:()=>()=>{},set:()=>true});
function drawDial(){const w=dial.width,c=w/2,r=c-14;dx.clearRect(0,0,w,w);dx.lineWidth=3;dx.strokeStyle='#888';dx.beginPath();dx.arc(c,c,r,0,7);dx.stroke();
  dx.fillStyle='#333';dx.font='bold 20px system-ui';dx.textAlign='center';dx.textBaseline='middle';[['N',0],['E',90],['S',180],['W',270]].forEach(([t,a])=>{const q=a*Math.PI/180;dx.fillText(t,c+Math.sin(q)*(r-20),c-Math.cos(q)*(r-20))});
  const q=S.az*Math.PI/180;dx.strokeStyle='#f59e0b';dx.lineWidth=6;dx.beginPath();dx.moveTo(c,c);dx.lineTo(c+Math.sin(q)*r,c-Math.cos(q)*r);dx.stroke();
  dx.fillStyle='#f59e0b';dx.beginPath();dx.arc(c+Math.sin(q)*r,c-Math.cos(q)*r,11,0,7);dx.fill()}
let dd=false;const dialSet=e=>{const b=dial.getBoundingClientRect();S.az=Math.round((Math.atan2(e.clientX-b.left-b.width/2,-(e.clientY-b.top-b.height/2))*180/Math.PI+360)%360);bumpShade();syncUI();requestRender();saveHashSoon()};
dial.addEventListener('pointerdown',e=>{dd=true;dial.setPointerCapture(e.pointerId);dialSet(e)});dial.addEventListener('pointermove',e=>{if(dd)dialSet(e)});dial.addEventListener('pointerup',()=>dd=false);
// preset buttons (desktop panel); ui.js builds the phone strip from the same table
{const host=$('presets');if(host)for(const k in PRESETS){const p=PRESETS[k],b=document.createElement('button');b.type='button';b.dataset.preset=k;b.textContent=p.name;b.title=p.tip||p.name;b.onclick=()=>applyPreset(k);host.appendChild(b)}}
// 'Light from the other side' (What's here? card): turn the sun 180 degrees, and back on a second tap.
// A view without a sun (relief, slope, sky-view, VAT...) switches to hillshade first, and back again on the second tap.
const usesSun=m=>m===0||m===1||m===5||m===7;let flip=null;
function flipSun(){if(flip){S.az=(S.az+180)%360;if(flip.mode!=null&&flip.mode!==S.mode){keepView(S.mode);S.mode=flip.mode;loadView(S.mode)}flip=null}
  else{flip={mode:null};if(!usesSun(S.mode)){flip={mode:S.mode};keepView(S.mode);S.mode=0;loadView(0)}S.az=(S.az+180)%360}
  bumpShade();syncUI();requestRender();saveHashSoon();return !!flip}
window.__lens.flipState=()=>({on:!!flip,usesSun:usesSun(S.mode)});
// ---------- share hash ----------
function hashStr(){const c=map.getCenter(),ll=map.containerPointToLatLng(lensC);const p=new URLSearchParams();
  p.set('c',c.lat.toFixed(5)+','+c.lng.toFixed(5)+','+map.getZoom());p.set('l',ll.lat.toFixed(5)+','+ll.lng.toFixed(5));
  ['mode','az','el','ve','rad','ct','gm','op','ls'].forEach(k=>p.set(k,S[k]));MP.forEach(([k,,m])=>{if(S.mode===m)p.set(k,S[k])});if(S.mode===13&&S.msh)p.set('msh',1);if(S.wat&&S.wl!=null){p.set('wat',1);p.set('wl',S.wl.toFixed(1))}p.set('ramp',S.ramp);p.set('auto',S.auto?1:0);if(S.va)p.set('va',1);if(!S.auto&&manual[S.mode]){p.set('mlo',fmtN(manual[S.mode][0]));p.set('mhi',fmtN(manual[S.mode][1]))}p.set('fs',S.fs?1:0);p.set('sm',S.sm?1:0);p.set('base',S.base);if(LC.anaglyph&&S.ana){p.set('an','1');p.set('ad',String(S.ad));if(S.ainv)p.set('ai','1')}{const pk=presetKey();if(pk)p.set('p',pk)}if(window.__lensHashExtra)window.__lensHashExtra(p);return p.toString()}
let suppressHash=false;function saveHash(){if(suppressHash)return;try{history.replaceState(null,'','#'+hashStr())}catch(e){}}
let hT=null;function saveHashSoon(){clearTimeout(hT);hT=setTimeout(saveHash,300)}
$('share').onclick=()=>{saveHash();const u=location.href;(navigator.clipboard?navigator.clipboard.writeText(u):Promise.reject()).then(()=>msg(LC.private===true?'Link copied (the site still needs the password)':'Link copied',2500),()=>{prompt('Copy this link:',u)})};
// ---------- elevation profile ----------
const ptile=new Map(),pgem=new Map(),psea=new Map();   // psea: seabed depths per tile (EMODnet / multibeam; only the seabed readout uses them)   // pgem: GEM-15 fallback heights per tile (only an estimate readout uses them)
function tileData(z,x,y){const k=z+'/'+x+'/'+y;if(ptile.has(k))return ptile.get(k);
  const pr=(async()=>{
    const cached=tileCache.get(k);let rgba=cached&&cached.ok&&cached.img&&cached.img.rgba;
    if(!rgba){const c=await loadTileCanvas(tileUrl(z,x,y));rgba=c.rgba}
    if(!rgba)return null;
    const dd=new Uint8ClampedArray(rgba);   // copy so GEM-15 / seabed masking does not mutate the mosaic tile
    if(LC.fallback){let gh=null;for(let i=0;i<dd.length;i+=4)if((dd[i+2]&3)===2&&dd[i+3]>=128){if(!gh)gh=new Float32Array(65536).fill(NaN);gh[i>>2]=dd[i]*256+dd[i+1]+dd[i+2]/256-32768;dd[i+3]=0}if(gh)pgem.set(k,gh)}
    if(LC.seabed){let sh=null,sm=null;for(let i=0;i<dd.length;i+=4){const b=dd[i+2]&3;if((b===1||b===3)&&dd[i+3]>=128){if(!sh){sh=new Float32Array(65536).fill(NaN);sm=new Uint8Array(65536)}sh[i>>2]=dd[i]*256+dd[i+1]+(dd[i+2]&252)/256-32768;sm[i>>2]=b;dd[i+3]=0}}if(sh)psea.set(k,{h:sh,m:sm})}
    return dd})().catch(()=>null);
  ptile.set(k,pr);return pr}
async function heightAt(ll){const z=CFG.maxz,p=map.project(ll,z),x=Math.floor(p.x/256),y=Math.floor(p.y/256),d=await tileData(z,x,y);if(!d)return null;
  const i=Math.min(255,Math.floor(p.x-x*256)),j=Math.min(255,Math.floor(p.y-y*256)),o=(j*256+i)*4;if(d[o+3]<128)return null;return d[o]*256+d[o+1]+d[o+2]/256-32768}
// GEM-15 estimate (EGM96, metres out): only where the tile holds GEM-15 at that spot; null elsewhere, including wherever LiDAR has a height
async function gemHeightAt(ll){if(!LC.fallback)return null;const z=CFG.maxz,p=map.project(ll,z),x=Math.floor(p.x/256),y=Math.floor(p.y/256);await tileData(z,x,y);const gh=pgem.get(z+'/'+x+'/'+y);if(!gh)return null;
  const ix=Math.min(255,Math.floor(p.x-x*256)),iy=Math.min(255,Math.floor(p.y-y*256)),at=(i,j)=>gh[Math.max(0,Math.min(255,j))*256+Math.max(0,Math.min(255,i))],v=at(ix,iy);if(v!==v)return null;
  // error class from the local GEM-15 slope (about 15 m baseline) and from masked GEM-15 cells within about 30 m (cliffs, snow, water)
  const mpp=156543.03392*Math.cos(ll.lat*Math.PI/180)/Math.pow(2,z),d=Math.max(1,Math.round(7.5/mpp)),r=Math.max(2,Math.round(30/mpp));let gap=false;
  for(let k=0;k<16&&!gap;k++){const a=k*Math.PI/8;for(const f of [0.5,1]){const w=at(ix+Math.round(Math.cos(a)*r*f),iy+Math.round(Math.sin(a)*r*f));if(w!==w){gap=true;break}}}
  const dx=(at(ix+d,iy)-at(ix-d,iy))/(2*d*mpp),dy=(at(ix,iy+d)-at(ix,iy-d))/(2*d*mpp),sl=dx===dx&&dy===dy?Math.atan(Math.hypot(dx,dy))*180/Math.PI:90;
  return {h:v,slope:sl,gap,e:gap||sl>=35?'10+':sl>=20?'4':'2',warn:gap||sl>=35}}
// seabed estimate (metres relative to mean sea level, EMODnet 115 m or a multibeam patch): only where the tile holds seabed at that spot
async function seaDepthAt(ll){if(!LC.seabed)return null;const z=CFG.maxz,p=map.project(ll,z),x=Math.floor(p.x/256),y=Math.floor(p.y/256);await tileData(z,x,y);const t=psea.get(z+'/'+x+'/'+y);if(!t)return null;
  const q=Math.min(255,Math.floor(p.y-y*256))*256+Math.min(255,Math.floor(p.x-x*256)),v=t.h[q];if(v!==v)return null;return {h:v,mb:t.m[q]===3}}
let tool=null,profPts=[],profLine=null,profMk=[];const toolHooks={};
function setTool(t){if(t===tool)t=null;const prev=tool;tool=t;
  if(prev==='profile'&&t!=='profile'){clearProfile(true)}
  if(toolHooks[prev]&&toolHooks[prev].off)toolHooks[prev].off();
  if(toolHooks[t]&&toolHooks[t].on)toolHooks[t].on();
  document.body.classList.toggle('tool-on',!!t);updateToolButtons();
  if(t==='profile')msg('Profile ON: click a start point, then an end point (anywhere, including inside the lens). Esc or the button turns it off.',4000);
  else if(prev==='profile'&&!t)msg('Elevation profile off',1200)}
function updateToolButtons(){const pb=$('profile'),on=tool==='profile';pb.classList.toggle('on',on);pb.setAttribute('aria-pressed',on);
  pb.textContent=on?(profPts.length===1?'Elevation profile ON: click end point':'Elevation profile ON: click start point'):'Elevation profile (off)';
  const wb=$('whatis');if(wb){const w=tool==='whatis';wb.classList.toggle('on',w);wb.setAttribute('aria-pressed',w);{const n=LC.toolName||'What is it?';wb.textContent=w?n+' ON: click a spot':n+' (off)'}}}
function clearProfile(hideChart){profPts=[];profMk.forEach(m=>map.removeLayer(m));profMk=[];if(profLine){map.removeLayer(profLine);profLine=null}if(hideChart)$('prof').style.display='none'}
$('profile').onclick=()=>setTool('profile');
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&tool){if(tool==='profile'&&profPts.length===1){/* cancel the half-drawn line and switch off */}setTool(null)}});
map.on('click',async e=>{if(window.__lensEatClick&&Date.now()<window.__lensEatClick)return;if(tool==='whatis'){toolHooks.whatis.click(e.latlng);return}if(tool!=='profile')return;
  if(profPts.length!==1){clearProfile(false);profPts=[e.latlng];profMk=[L.circleMarker(e.latlng,{radius:5,color:'#f59e0b',weight:3,interactive:false}).addTo(map)];updateToolButtons();return}
  profPts.push(e.latlng);const [a,b]=profPts;profMk.push(L.circleMarker(b,{radius:5,color:'#f59e0b',weight:3,interactive:false}).addTo(map));
  profLine=L.polyline([a,b],{color:'#f59e0b',weight:3,interactive:false}).addTo(map);updateToolButtons();const dist=map.distance(a,b),n=Math.max(2,Math.min(800,Math.round(dist/0.75)));
  const hs=await Promise.all(Array.from({length:n+1},(_,k)=>heightAt(L.latLng(a.lat+(b.lat-a.lat)*k/n,a.lng+(b.lng-a.lng)*k/n))));if(profPts.length===2&&profPts[1]===b)drawProfile(hs,dist)});
function drawProfile(hs,dist){const box=$('prof');box.style.display='block';const c=$('profc'),dpr=Math.min(2,devicePixelRatio||1);c.width=c.clientWidth*dpr;c.height=c.clientHeight*dpr;
  const g=c.getContext('2d');g.scale(dpr,dpr);const W=c.clientWidth,H=c.clientHeight,m={l:54,r:14,t:24,b:30};const v=hs.filter(x=>x!==null);
  g.clearRect(0,0,W,H);g.font='13px system-ui';g.fillStyle='#333';if(!v.length){g.fillText('No elevation data along this line',m.l,H/2);return}
  let lo=Math.min(...v),hi=Math.max(...v);if(hi-lo<1){const c0=(hi+lo)/2;lo=c0-0.5;hi=c0+0.5}const X=k=>m.l+(W-m.l-m.r)*k/(hs.length-1),Y=h=>m.t+(H-m.t-m.b)*(1-(h-lo)/(hi-lo));
  g.strokeStyle='#ddd';g.beginPath();for(let k=0;k<=4;k++){const yy=m.t+(H-m.t-m.b)*k/4;g.moveTo(m.l,yy);g.lineTo(W-m.r,yy);g.fillText((hi-(hi-lo)*k/4).toFixed(1),4,yy+4)}g.stroke();
  g.fillStyle='rgba(245,158,11,.25)';g.strokeStyle='#b45309';g.lineWidth=2.5;g.beginPath();let st=false;hs.forEach((h,k)=>{if(h===null)return;st?g.lineTo(X(k),Y(h)):(g.moveTo(X(k),Y(h)),st=true)});g.lineTo(X(hs.length-1),H-m.b);g.lineTo(X(0),H-m.b);g.closePath();g.fill();g.beginPath();st=false;hs.forEach((h,k)=>{if(h===null)return;st?g.lineTo(X(k),Y(h)):(g.moveTo(X(k),Y(h)),st=true)});g.stroke();
  g.strokeStyle='#eee';g.lineWidth=1;g.beginPath();for(let k=1;k<4;k++){const xx=m.l+(W-m.l-m.r)*k/4;g.moveTo(xx,m.t);g.lineTo(xx,H-m.b)}g.stroke();for(let k=1;k<4;k++){g.fillStyle='#555';g.textAlign='center';g.fillText((dist*k/4).toFixed(0)+' m',m.l+(W-m.l-m.r)*k/4,H-10)}g.textAlign='left';
  g.fillStyle='#333';g.fillText('0 m',m.l,H-10);g.textAlign='right';g.fillText(dist.toFixed(0)+' m',W-m.r,H-10);g.textAlign='left';
  g.fillText('Elevation (m OD), relief '+(Math.max(...v)-Math.min(...v)).toFixed(2)+' m over '+dist.toFixed(0)+' m (not exaggerated to scale)',m.l,12)}
document.querySelector('#prof .x').onclick=()=>{clearProfile(true);if(tool==='profile')setTool(null)};
// ---------- go ----------
$('about').innerHTML=(LC.elevationNote||'Elevation: Environment Agency LiDAR Composite DTM 1 m (OGL), ')+(LC.dataNote||'')+' Terrarium-encoded lossless WebP tiles. Beyond z17 the lens magnifies the z17 data. Heights quantised to 1/64 m. Renderer: <b>'+R.kind+'</b>'+(heightTest&&heightTest.label? ' ('+heightTest.label+')':'')+'. To compare, add <code>?renderer=cpu</code> to the URL to force the basic (Canvas2D) renderer. Hillshade uses Horn gradients; multi-direction = 8 suns 45° apart; LRM = DTM minus a Gaussian blur (σ = radius; Hesse 2010); sky-view factor and positive and negative openness share one horizon search (Zakšek, Oštir and Kokalj 2011; Yokoyama, Shirasawa and Pike 2002; the same method as the Relief Visualization Toolbox, Apache 2.0). The search uses 16 directions and 14 steps, or 8 and 6 on a phone, and runs again when panning stops. Combined VAT visualisation after Kokalj, Ž. &amp; Somrak, M. (2019) Why Not a Single Image? Combining Visualizations to Facilitate Fieldwork and On-Screen Mapping. Remote Sensing 11(7), 747. doi:<a href="https://doi.org/10.3390/rs11070747" target="_blank" rel="noopener noreferrer">10.3390/rs11070747</a>. Relief Visualization Toolbox (RVT), Apache 2.0. Here: general- and flat-terrain settings (horizon radii 10 m and 20 m, sun 315°), computed in the browser from the same DTM tiles, without vertical exaggeration. Openness difference = (positive − negative openness) / 2 from the same horizon search and radius: openness after Yokoyama, R., Shirasawa, M. &amp; Pike, R.J. (2002) Visualizing topography by openness. Photogrammetric Engineering &amp; Remote Sensing 68(3), 257–265; difference after Chiba, T., Kaneta, S. &amp; Suzuki, Y. (2008) Red relief image map: new visualization method for three dimensional data. ISPRS Archives 37(B2), 1071–1076. Centred on zero (ridges light, hollows dark); it can also use the red relief colours (slope in red). Multi-scale topographic position after Lindsay, J.B., Cockburn, J.M.H. &amp; Russell, H.A.J. (2015) An integral image approach to performing multi-scale topographic position analysis. Geomorphology 245, 51–61. doi:10.1016/j.geomorph.2015.05.025, with the colour composite of Guyot, A., Hubert-Moy, L. &amp; Lorho, T. (2018) Detecting Neolithic burial mounds from LiDAR-derived elevation data using a multi-scale approach and machine learning techniques. Remote Sensing 10, 225. doi:10.3390/rs10020225: deviation from mean elevation at local (1–5 m), meso (5–50 m) and broad (50–500 m) scales as blue, green and red (the default; any other colour ramp shows one size, or the strongest, on that ramp); brightness 1−exp(−lightness·|DEVmax|) as in the Relief Visualization Toolbox. Water level: in full screen, every LiDAR cell lower than the level chosen is shaded blue (a simple level, not a flood model), with the level in m OD and the share of the view under water; also as a sheet in the 3D view. Soft shading in the 3D view: sky-view factor after Zakšek, K., Oštir, K. &amp; Kokalj, Ž. (2011) Sky-view factor as a relief visualization technique. Remote Sensing 3, 398–415. doi:10.3390/rs3020398, within 10 m, as a gentle darkening. Red–cyan 3D in the 3D view: three.js AnaglyphEffect, using the least-squares colour matrices of Dubois, E. (2001) A projection method to generate anaglyph stereo images, Proc. IEEE ICASSP 3, 1661–1664. Multi-scale relief model after Orengo, H.A. &amp; Petrie, C.A. (2018) Multi-scale relief model (MSRM): a new algorithm for the visualization of subtle topographic change of variable size in digital elevation models. Earth Surface Processes and Landforms 43, 1361–1369. doi:10.1002/esp.4317: the difference of two mean (box) filtered surfaces for the chosen feature sizes (default 0–20 m, scaling 2), standard-deviation stretch (±2.5 σ), optionally at 70% over the multi-direction hillshade. Local dominance after Hesse, R. (2016) Visualisierung hochauflösender Digitaler Geländemodelle mit LiVT. In 3D-Anwendungen in der Archäologie, Berlin Studies of the Ancient World 34, 109–128. doi:10.18452/5368: the mean angle down from an observer 1.7 m above each point to the ground 10–20 m around it (24 directions, 12 on a phone; settings below the menu), true heights; default settings as in the Relief Visualization Toolbox. Red relief = LRM lightness with slope as red. Colour ramps are spaced evenly in Oklab; the relief ramp is blue–grey–red with grey on zero. Auto contrast reads a small downsampled copy of the on-screen values and uses the 2nd–98th percentile (relief stays centred on zero). Untick it to type a range.<br><br><b>What is it?</b> On click only (no candidate lists): measures the shape around the spot from the z17 tiles (multi-scale local relief, footprint at ~20% height, height above a plane fitted just outside, length/width, plateau fraction for domed vs flat, 90th-percentile slope for edge sharpness, radial rim test for hollows, cross-axis step for lynchets) and adds OS OpenMap / OSM context. Records within 100 m: '+(LC.herLong||'local HER (information only)').replace(/&/g,'&amp;')+', NHLE scheduled monuments and listed buildings, HE Aerial Investigation &amp; Mapping, OSM historic features (community map). Grid refs use OSTN15 (correction grid) on top of a Helmert transform. Place search: Nominatim (submit only, max 1 request/s) and postcodes.io.';
// config creditsFull: the full credit text lives in About / data; a .credlink in the short attribution opens it
if(LC.fallback&&LC.fallback.about){const c=document.createElement('div');c.id='fbabout';c.style.marginTop='6px';c.innerHTML=LC.fallback.about;$('about').appendChild(c)}
if(LC.seabed&&LC.seabed.about){const c=document.createElement('div');c.id='sbabout';c.style.marginTop='6px';c.innerHTML=LC.seabed.about;$('about').appendChild(c)}
if(LC.creditsFull){const c=document.createElement('div');c.className='credits';c.style.marginTop='6px';c.innerHTML='<b>Credits.</b> '+LC.creditsFull;$('about').appendChild(c)}
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a.credlink');if(!a)return;e.preventDefault();$('panel').classList.remove('hide');const d=$('about').closest('details');if(d)d.open=true;placeLens();requestRender();setTimeout(()=>$('about').scrollIntoView({block:'nearest',behavior:'smooth'}),50)});
Object.assign(window.__lens,{PRESETS,presetKey,applyPreset,paintPresets,flipSun,H0,saveHashSoon,RAMPS,syncUI,placeLens,requestRender,redrawPlain,anaglyph:()=>({enabled:!!LC.anaglyph,on:!!S.ana,depth:S.ad,name:anaDepthName(S.ad),invert:!!S.ainv,ref:anaRef,n:anaN,err:anaErr}),resetLens:()=>{lensC=defaultLensC();placeLens();requestRender()},setLensC:(x,y)=>{if(!isFinite(x)||!isFinite(y))return;lensC=[x,y];placeLens();requestRender()},tileData,heightAt,gemHeightAt,seaDepthAt,setTool,tool:()=>tool,toolHooks,profPts:()=>profPts.length,profShown:()=>$('prof').style.display==='block'&&!!profLine,updateToolButtons});
resizeCanvas();syncUI();if(S.sm)setSM(true);buildMosaic();
})();
