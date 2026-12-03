// Models index: Tim's detailed Wiltshire models, from models.json. Outlines for area models, pins for point models,
// a card listing every model at a spot, a Wiltshire-wide list, and a searchable list that flies to each.
(function(){'use strict';
const LZ=window.__lens;if(!LZ)return;const map=LZ.map,$=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const box=$('models');if(!box)return;
// Per-area config: models:false hides the section; models:{url,countyLabel} sets the file and the area-wide heading.
const MC=LZ.LC.models===false?null:(LZ.LC.models||{});const CL=(MC&&MC.countyLabel)||'Area-wide';
if(!MC){box.hidden=true;return}
{const s=box.querySelector('#mcounty');const sum=s&&s.closest('details').querySelector('summary');if(sum)sum.textContent=CL}
let M=[],layer=L.layerGroup(),on=true;const card=$('mcard');
const open=m=>'<a href="'+esc(m.url)+'" target="_blank" rel="noopener noreferrer">Open</a>';
const row=m=>'<li><b>'+esc(m.title)+'</b>'+(m.approx?' <span class="ap" title="location set by hand">≈</span>':'')+'<br><span class="j">'+esc(m.job)+'</span> · '+open(m)+'</li>';
// While a map tool (What's here? / profile) is on, clicks on outlines and pins go to that tool, not the models card.
function toTool(e){if(!(LZ.tool&&LZ.tool()))return false;map.fire('click',{latlng:e.latlng,layerPoint:e.layerPoint,containerPoint:e.containerPoint,originalEvent:e.originalEvent});return true}
const PT_R=300; // metres: point models closer than this share one pin
function at(ll){ // all site-scope models at this spot (inside a box, or a point within PT_R)
  return M.filter(m=>m.scope!=='county').filter(m=>{const g=m.geometry;
    if(g.latlngBounds)return L.latLngBounds(g.latlngBounds).contains(ll);
    return map.distance(ll,g.latlng)<=PT_R}).sort((a,b)=>area(a)-area(b))}
function area(m){const b=m.geometry.bbox;return b?(b[2]-b[0])*(b[3]-b[1]):0}
function showCard(ll,list){
  if(!list.length){card.hidden=true;return}
  card.innerHTML='<button class="x" aria-label="Close">&times;</button><h3>'+list.length+' model'+(list.length>1?'s':'')+' here</h3><ul>'+list.map(row).join('')+'</ul>';
  card.hidden=false;card.querySelector('.x').onclick=()=>{card.hidden=true}}
function build(){
  layer.clearLayers();
  const site=M.filter(m=>m.scope!=='county');
  site.filter(m=>m.geometry.latlngBounds).sort((a,b)=>area(b)-area(a)).forEach(m=>{
    const r=L.rectangle(m.geometry.latlngBounds,{color:'#ffd23f',weight:2,dashArray:m.approx?'4 6':null,fill:true,fillOpacity:0.03,className:'mbox'});
    r.bindTooltip(esc(m.title)+(m.approx?' (approx. area)':''),{sticky:true});
    r.on('click',e=>{L.DomEvent.stop(e);if(toTool(e))return;showCard(e.latlng,at(e.latlng))});layer.addLayer(r)});
  const pts=site.filter(m=>m.geometry.latlng).map(m=>({ll:L.latLng(m.geometry.latlng),m}));
  const pins=[];
  if(map.getZoom()<13){const cell=56;pts.forEach(p=>{const pt=map.latLngToContainerPoint(p.ll);let g=pins.find(q=>Math.hypot(q.x-pt.x,q.y-pt.y)<cell);
    if(!g){g={x:pt.x,y:pt.y,ll:p.ll,ms:[]};pins.push(g)}g.ms.push(p.m);const n=g.ms.length;g.x=(g.x*(n-1)+pt.x)/n;g.y=(g.y*(n-1)+pt.y)/n;g.ll=map.containerPointToLatLng([g.x,g.y])})}
  else pts.forEach(p=>{const g=pins.find(q=>map.distance(q.ll,p.ll)<=PT_R);if(g)g.ms.push(p.m);else pins.push({ll:p.ll,ms:[p.m]})});
  pins.forEach(p=>{const n=p.ms.length,big=n>1&&map.getZoom()<13;const sz=big?30:22;const mk=L.marker(p.ll,{icon:L.divIcon({className:'mpin'+(big?' mclu':''),html:'<span>'+(n>1?n:'')+'</span>',iconSize:[sz,sz],iconAnchor:[sz/2,sz/2]}),riseOnHover:true});
    mk.bindTooltip(n>6?n+' models here':p.ms.map(m=>esc(m.title)).join('<br>'),{direction:'top',offset:[0,-10]});
    mk.on('click',e=>{L.DomEvent.stop(e);if(toTool(e))return;if(big){map.flyTo(p.ll,Math.min(15,map.getZoom()+2));return}showCard(p.ll,at(p.ll))});layer.addLayer(mk)});
  if(on)layer.addTo(map)}
map.on('zoomend',()=>{if(M.length)build()});
function lists(){
  const cw=M.filter(m=>m.scope==='county');
  $('mcounty').innerHTML=cw.map(row).join('');$('mcounty').closest('details').hidden=!cw.length;
  const q=($('mq').value||'').toLowerCase().trim();
  const all=M.filter(m=>!q||(m.title+' '+m.job+' '+m.description).toLowerCase().includes(q));
  $('mlist').innerHTML=all.map((m,i)=>'<li><a href="#" data-i="'+M.indexOf(m)+'" class="fly">'+esc(m.title)+'</a>'+(m.scope==='county'?' <span class="j">('+esc(CL)+')</span>':'')+'<br><span class="j">'+esc(m.job)+'</span> · '+open(m)+'</li>').join('')||'<li class="j">No match</li>';
  $('mcount').textContent=M.length;
}
$('mlist').addEventListener('click',e=>{const a=e.target.closest('a.fly');if(!a)return;e.preventDefault();const m=M[+a.dataset.i],g=m.geometry;
  if(!on){on=true;$('mshow').checked=true;layer.addTo(map)}
  if(g.latlng){map.flyTo(g.latlng,16);map.once('moveend',()=>showCard(L.latLng(g.latlng),at(L.latLng(g.latlng))))}
  else{map.flyToBounds(g.latlngBounds,{padding:[30,30],maxZoom:15});map.once('moveend',()=>{const c=L.latLngBounds(g.latlngBounds).getCenter();showCard(c,m.scope==='county'?[m]:at(c).filter(x=>x===m||x.geometry.latlng||L.latLngBounds(x.geometry.latlngBounds).contains(c)))})}
  if(matchMedia('(max-width:700px),(max-height:500px) and (pointer:coarse)').matches){const p=$('panel');if(p)p.classList.add('hide')}});
$('mq').addEventListener('input',lists);
$('mshow').addEventListener('change',e=>{on=e.target.checked;on?layer.addTo(map):(map.removeLayer(layer),card.hidden=true)});
// No models file, or an empty one (e.g. a new area): hide the whole section rather than show 'Models (0)'.
fetchT(MC.url||'models.json',null,30000).then(r=>{if(!r.ok)throw 0;return r.json()}).then(d=>{M=d.models||[];if(!M.length){box.hidden=true;return}build();lists()}).catch(()=>{box.hidden=true});
window.__models={get list(){return M},showAt:ll=>showCard(L.latLng(ll),at(L.latLng(ll)))};
})();
