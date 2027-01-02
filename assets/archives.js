

// ── 01 · Modèles, paramètres et configuration ──
const temp=[[-24,"#480045"],[-22,"#74006d"],[-20,"#b000a9"],[-18,"#a23d9d"],[-16,"#72005a"],[-14,"#2c3363"],[-12,"#003392"],[-10,"#001bd7"],[-8,"#0000ff"],[-6,"#0046ff"],[-4,"#009fff"],[-2,"#37d4ff"],[0,"#7affff"],[2,"#64ffc3"],[4,"#65ff88"],[6,"#65ff00"],[8,"#b8ff00"],[10,"#e4ff00"],[12,"#ffff00"],[14,"#ffff86"],[16,"#ffe34b"],[18,"#ffc500"],[20,"#ff9900"],[22,"#ff6500"],[24,"#ff4d00"],[26,"#ff2600"],[28,"#ff0000"],[30,"#d50000"],[32,"#a50000"],[34,"#740000"],[36,"#78005e"],[38,"#ab0098"],[40,"#df00d6"],[42,"#ff00f5"],[44,"#ff51ff"],[46,"#ff99ff"],[48,"#ff99ff"]];
const fields={z500:{name:'500 hPa + pression mer',vars:['geopotential_height_500hPa','pressure_msl','temperature_500hPa'],unit:'dam',factor:.1,palette:[[496,"#001040"],[500,"#003366"],[504,"#003399"],[508,"#0000cc"],[512,"#0000ff"],[516,"#0033ff"],[520,"#0099ff"],[524,"#33ccff"],[528,"#66ffff"],[532,"#66ff99"],[536,"#66ff66"],[540,"#66ff00"],[544,"#bffa0e"],[548,"#ffff09"],[552,"#ffff84"],[556,"#fde851"],[560,"#ffcc00"],[564,"#ff9900"],[568,"#ff6900"],[572,"#ff4d33"],[576,"#ff3000"],[580,"#ff0000"],[584,"#cc0000"],[588,"#990000"],[592,"#6c0000"],[596,"#4f0000"],[600,"#000000"],[604,"#000000"]],classStep:4,discrete:true,alt:true},t850:{name:'Température 850 hPa',vars:['temperature_850hPa'],unit:'°C',palette:temp,classStep:2,discrete:true,alt:true},t2:{name:'Température à 2 m',vars:['temperature_2m'],unit:'°C',palette:temp,classStep:2,discrete:true},pressure:{name:'Pression au niveau mer',vars:['pressure_msl'],unit:'hPa',palette:[[970,'#5049aa'],[990,'#5394e0'],[1010,'#b3dfe4'],[1030,'#e9c477'],[1050,'#b9515c']]},rain:{name:'Précipitations · 1 h',vars:['precipitation'],unit:'mm',palette:[[0,"#ffffff"],[0.1,"#9be5fa"],[0.2,"#35c8f2"],[0.5,"#009ef5"],[1,"#00fa9a"],[2,"#30c86d"],[3,"#6bcb2e"],[4,"#83f700"],[5,"#acfa10"],[6,"#a6c837"],[7,"#d4eb24"],[8,"#be9800"],[9,"#ffa000"],[10,"#ff9b72"],[15,"#d2a49d"],[20,"#c96935"],[25,"#b83031"],[30,"#ff0000"],[40,"#bd0000"],[50,"#780000"],[60,"#83005d"],[70,"#a60087"],[100,"#df00d7"],[200,"#f500ff"]],thresholds:true},cloud:{name:'Couverture nuageuse',vars:['cloud_cover'],unit:'%',palette:[[0,'#b0d7e6'],[25,'#d5e0e6'],[50,'#abb8ca'],[75,'#8793ae'],[100,'#4b536d']]},gust:{name:'Rafales à 10 m',vars:['wind_gusts_10m'],unit:'km/h',palette:[[0,"#ffffff"],[5,"#b8e9f8"],[10,"#80d9f4"],[15,"#3bc8fa"],[20,"#00b2f3"],[25,"#009ef2"],[30,"#00f8ab"],[35,"#39cd71"],[40,"#72cc31"],[45,"#a0f42a"],[50,"#bbfa15"],[55,"#e1fa22"],[60,"#f3df00"],[65,"#c19a00"],[70,"#ffb400"],[75,"#ff9f70"],[80,"#d9a8a0"],[85,"#c86940"],[90,"#b62b30"],[100,"#ff1313"],[110,"#d90000"],[120,"#a00000"],[130,"#7e004d"],[140,"#a9008e"],[150,"#c000d5"],[160,"#ed00f2"],[180,"#ff72ff"],[200,"#ffb1ff"],[220,"#ffcfff"],[240,"#fff0ff"]],thresholds:true},snow:{name:'Neige · 1 h',vars:['snowfall'],unit:'cm',palette:[[0,'#dbe6ea'],[.1,'#b6e4f2'],[1,'#7abce7'],[3,'#527bd3'],[6,'#6852b8'],[12,'#963d9d']]},cape:{name:'CAPE',vars:['cape'],unit:'J/kg',palette:[[0,'#e1eee9'],[250,'#a7d7a1'],[500,'#e2d873'],[1000,'#efae58'],[2000,'#df6353'],[3500,'#8c399b']]}};
const $=id=>document.getElementById(id);
const Z={europe:{b:[28,-65,72,48],nx:20,ny:15},france:{b:[40,-7,53,13],nx:20,ny:15},nice:{b:[43.3,6.35,44.55,8.05],nx:21,ny:14}};
const M={era5:{name:'ERA5 · 25 km',from:'1940-01-01',archive:true},era5_land:{name:'ERA5-Land · 0,1°',from:'1950-01-01',archive:true},ecmwf_ifs:{name:'IFS HRES · 9 km',from:'2017-01-01'},gfs_global:{name:'GFS · 13 km',from:'2021-03-23'},meteofrance_arpege_europe:{name:'ARPEGE Europe · 0,1°',from:'2022-11-13'},meteofrance_arome_france:{name:'AROME · 2,5 km',from:'2024-01-02'},meteofrance_arome_france_hd:{name:'AROME HD · 1,3–1,5 km',from:'2022-11-13'}};
let zone='nice',compare=new URLSearchParams(location.search).get('mode')==='compare',result=null,controller=null,serial=0,timer=null,geos=[],cache=new Map();
const archiveYesterday=()=>new Date(Date.now()-86400000).toISOString().slice(0,10);
$('dateA').value='2023-10-20';$('dateB').value='2024-10-17';
function archiveName(model,k){
 return model==='gfs_global'&&['z500','t850'].includes(k)?'GFS · 0,25° (~25 km)':M[model].name;
}
function archiveLimits(){
 for(const side of ['A','B']){
  const model=$('model'+side).value,m=M[model],date=$('date'+side);
  for(const option of $('model'+side).options)option.text=archiveName(option.value,$('field').value);
  date.min=m.from;
  date.max=archiveYesterday();
  const issue=archiveSupport(model,$('field').value);
  $('source'+side).textContent=(m.archive?'Réanalyse':'Prévision historique')+' · depuis le '+m.from+
   (m.archive?' · délai indicatif de 5 jours':'')+(issue?' · '+issue:'');
 }
}
for(let [k,f] of Object.entries(fields)){let o=new Option(f.name.replace(' + pression mer',''),k);$('field').append(o)}$('field').value='rain';

// ── 02 · Modes archives et comparaison ──
function setMode(v){
 compare=v;
 $('modeTitle').textContent=v?'Comparer deux situations':'Retrouver une journée';
 $('archiveTag').textContent=v?'Comparaison':'Archives';
 for(const id of ['archives','comparison']){
  if((id==='comparison')===v)$(id).setAttribute('aria-current','page');
  else $(id).removeAttribute('aria-current')
 }
 document.title='Météo Atlas · '+(v?'Comparaison':'Archives');$('displayGroup').hidden=!v;$('labelA').textContent=v?'Situation A':'Date et modèle';$('groupA').classList.toggle('full',!v);$('field').parentElement.classList.toggle('full',!v);$('archives').classList.toggle('active',!v);$('comparison').classList.toggle('active',v);$('groupB').hidden=!v;$('display').disabled=!v;invalidate()}
function invalidate(){resetArchiveZoom();$('archiveDesktopEmpty').hidden=false;serial++;controller?.abort();controller=null;stop();result=null;$('results').hidden=true;archiveLoadButton(false);archiveLimits();$('status').textContent='';$('status').classList.remove('error');$('alternatives').hidden=true;$('alternatives').replaceChildren()}
function modelChoices(){for(let id of ['modelA','modelB']){let el=$(id),old=el.value;el.replaceChildren();for(let [k,m] of Object.entries(M)){if(zone==='europe'&&k.startsWith('meteofrance'))continue;el.append(new Option(m.name,k))}el.value=[...el.options].some(o=>o.value===old)?old:zone==='nice'?'meteofrance_arpege_europe':'era5'}if(zone==='nice'&&$('modelB').value===$('modelA').value)$('modelB').value='era5'}
function switchArchive(v){
 if(v===compare){window.scrollTo(0,0);return}
 const url=new URL(location.href);
 if(v)url.searchParams.set('mode','compare');else url.searchParams.delete('mode');
 history.pushState(null,'',url);setMode(v);window.scrollTo(0,0)
}
window.addEventListener('popstate',()=>setMode(new URLSearchParams(location.search).get('mode')==='compare'));
$('archives').onclick=()=>switchArchive(false);$('comparison').onclick=()=>switchArchive(true);
document.querySelectorAll('[data-zone]').forEach(b=>b.onclick=()=>{zone=b.dataset.zone;document.querySelectorAll('[data-zone]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b))});modelChoices();invalidate()});
for(let id of ['dateA','dateB','modelA','modelB','field'])$(id).onchange=invalidate;$('display').onchange=draw;

// ── 03 · Grilles, requêtes et cache des archives ──
function gridPoints(z){let a=[];for(let j=0;j<z.ny;j++)for(let i=0;i<z.nx;i++)a.push({lat:z.b[2]-(z.b[2]-z.b[0])*j/(z.ny-1),lon:z.b[1]+(z.b[3]-z.b[1])*i/(z.nx-1)});return a}
function dataKey(k){return fields[k].vars[0]}
// Read the actual field, preserving missing values and exact UTC timestamps.
function parseArchiveRow(row,variable,model,times,factor){
 const h=row?.hourly,key=h?.[variable]!==undefined?variable:variable+'_'+model,v=h?.[key];
 if(!Array.isArray(h?.time)||!h.time.length||!Array.isArray(v)||v.length!==h.time.length)throw Error('Série horaire incomplète');
 const unit=row.hourly_units?.[key],expected={
  temperature_2m:'°C',temperature_850hPa:'°C',pressure_msl:'hPa',geopotential_height_500hPa:'m',
  wind_gusts_10m:'km/h',precipitation:'mm',snowfall:'cm',cloud_cover:'%',cape:'J/kg'
 }[variable];
 if(unit&&expected&&unit!==expected&&v.some(Number.isFinite))throw Error('Unité inattendue pour '+variable);
 const by=new Map();
 for(const [i,t] of h.time.entries()){
  const epoch=typeof t==='number'?t:/^\d+$/.test(t)?Number(t):Date.parse(/Z$|[+-]\d\d:\d\d$/.test(t)?t:t+'Z')/1000;
  if(!times.includes(epoch)||by.has(epoch))throw Error('Heure UTC invalide ou dupliquée');
  if(v[i]!==null&&!Number.isFinite(v[i]))throw Error('Valeur d’archive invalide');
  by.set(epoch,v[i]);
 }
 return times.map(t=>{let x=by.get(t);return Number.isFinite(x)?x*factor:null})
}
function archiveUrl(model,date,pts,variable){
 let m=M[model],q=new URLSearchParams({latitude:pts.map(x=>x.lat.toFixed(5)).join(','),longitude:pts.map(x=>x.lon.toFixed(5)).join(','),models:model,hourly:variable,start_date:date,end_date:date,timezone:'GMT',timeformat:'unixtime',elevation:pts.map(()=> 'nan').join(','),cell_selection:'nearest'});
 return (m.archive?'https://archive-api.open-meteo.com/v1/archive':'https://historical-forecast-api.open-meteo.com/v1/forecast')+'?'+q;
}
// Preserve completed batches and pace requests according to their location count.
const archiveBatchCache=new Map(),archiveQuota=[];
const archiveQuotaWindow=65000,archiveQuotaBudget=540;
const archiveQuotaKey='meteo-atlas-archive-quota';
let archiveRetryAt=0;
// Un rechargement dans le même onglet ne réinitialise pas le débit consommé.
try{
 const saved=JSON.parse(sessionStorage.getItem(archiveQuotaKey));
 if(Array.isArray(saved?.rows)){
  const now=Date.now();
  archiveQuota.push(...saved.rows.filter(x=>x&&Number.isInteger(x.count)&&x.count>0&&x.count<=archiveQuotaBudget&&
   Number.isFinite(x.at)&&x.at<=now&&now-x.at<archiveQuotaWindow));
  if(Number.isFinite(saved.retryAt))archiveRetryAt=saved.retryAt;
 }
}catch{}
function archiveRememberQuota(){
 try{sessionStorage.setItem(archiveQuotaKey,JSON.stringify({rows:archiveQuota,retryAt:archiveRetryAt}))}catch{}
}
function archiveSleep(ms,signal){
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(new DOMException('Aborted','AbortError'));return}
  let timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve()},ms);
  function cancel(){clearTimeout(timer);signal.removeEventListener('abort',cancel);reject(new DOMException('Aborted','AbortError'))}
  signal.addEventListener('abort',cancel,{once:true})
 })
}
async function archiveWait(ms,signal,onWait,message){
 let end=Date.now()+ms;
 while(Date.now()<end){let remaining=end-Date.now();onWait?.(message+' · reprise dans '+Math.ceil(remaining/1000)+' s');await archiveSleep(Math.min(1000,remaining),signal)}
}
async function archiveReserve(count,signal,onWait){
 while(true){
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  let now=Date.now();
  if(archiveRetryAt>now){
   if(archiveRetryAt-now>120000)throw Error('Quota Open-Meteo atteint. Réessayez ultérieurement.');
   await archiveWait(archiveRetryAt-now,signal,onWait,'Limite Open-Meteo atteinte');
   continue;
  }
  while(archiveQuota.length&&now-archiveQuota[0].at>=archiveQuotaWindow)archiveQuota.shift();
  if(archiveQuota.reduce((sum,x)=>sum+x.count,0)+count<=archiveQuotaBudget){archiveQuota.push({at:now,count});archiveRememberQuota();return}
  await archiveWait(Math.max(100,archiveQuota[0].at+archiveQuotaWindow-now),signal,onWait,'Quota API : téléchargement en pause')
 }
}
async function archiveBatch(model,date,pts,variable,times,factor,signal,onWait){
 let url=archiveUrl(model,date,pts,variable),cached=archiveBatchCache.get(url);
 if(signal.aborted)throw new DOMException('Aborted','AbortError');
 if(cached&&Date.now()-cached.at<3600000)return cached.rows;
 for(let attempt=0;;attempt++){
  await archiveReserve(pts.length,signal,onWait);
  const request=new AbortController(),cancel=()=>request.abort();
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  signal.addEventListener('abort',cancel,{once:true});
  const timeout=setTimeout(cancel,30000);
  let response,raw;
  try{
   response=await fetch(url,{signal:request.signal});
   try{raw=await response.json()}catch(e){if(response.ok)throw e;raw={}}
  }catch(e){
   if(signal.aborted)throw e;
   if(request.signal.aborted)throw Error('Le fournisseur tarde à répondre');
   throw Error('Téléchargement interrompu ou réponse illisible');
  }finally{clearTimeout(timeout);signal.removeEventListener('abort',cancel)}
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  let reason=String(raw?.reason||'HTTP '+response.status);
  if(!response.ok||raw?.error){
   if(/daily|hourly|monthly|per day|per hour/i.test(reason)&&/limit|quota/i.test(reason))throw Error('Quota horaire ou journalier Open-Meteo atteint. Les données déjà chargées sont conservées dans cette session.');
   if(response.status===429||/minutely|rate limit|too many requests/i.test(reason)){
    const retry=response.headers.get('Retry-After'),delay=retry?(Number.isFinite(Number(retry))?Number(retry)*1000:Date.parse(retry)-Date.now()):0;
    archiveRetryAt=Date.now()+Math.max(archiveQuotaWindow,Number.isFinite(delay)?delay:0);
    archiveRememberQuota();
    if(attempt>=2)throw Error('Quota Open-Meteo toujours atteint après deux relances. Les lots déjà téléchargés sont conservés dans cette session.');
    continue
   }
   throw Error(reason)
  }
  let rows=Array.isArray(raw)?raw:[raw];if(rows.length!==pts.length)throw Error('Réponse incomplète du fournisseur');
  const parsed=rows.map((row,i)=>{
   if(row?.location_id!==undefined&&row.location_id!==i)throw Error('Ordre des points incohérent');
   return parseArchiveRow(row,variable,model,times,factor);
  });
  if(times.every((_,i)=>parsed.some(row=>Number.isFinite(row[i]))))archiveBatchCache.set(url,{at:Date.now(),rows:parsed});
  while(archiveBatchCache.size>100)archiveBatchCache.delete(archiveBatchCache.keys().next().value);
  return parsed
 }
}
// Retain completed grids across reloads, within a bounded local cache.
const archiveStoreKey='meteo-atlas-archives-v46';
function archiveReadStore(){try{const rows=JSON.parse(localStorage.getItem(archiveStoreKey)||'[]');return Array.isArray(rows)?rows.filter(r=>r&&Number.isFinite(r.at)&&r.at<=Date.now()):[]}catch(e){return []}}
function archiveStored(key){try{let hit=archiveReadStore().find(x=>x.key===key&&Date.now()-x.at<86400000);return hit?.data||null}catch(e){return null}}
function archiveSave(key,data){try{let rows=archiveReadStore().filter(x=>x.key!==key&&Date.now()-x.at<86400000);rows.push({key,at:Date.now(),data});localStorage.setItem(archiveStoreKey,JSON.stringify(rows.slice(-8)))}catch(e){}}

function sourceError(msg,model,date,k,side){let e=Error(msg);e.archiveUnavailable=true;e.model=model;e.date=date;e.field=k;e.side=side;return e}
function archiveSupport(model,k){
 if(model==='meteofrance_arome_france_hd'&&['z500','t850'].includes(k))return 'AROME HD ne fournit pas les champs de pression 500/850 hPa';
 if(model==='era5_land'&&['z500','t850','pressure','cape','rain','snow','cloud'].includes(k))return 'Ce champ ne relève pas des archives ERA5-Land sur Open-Meteo';
 if(model==='era5'&&['z500','t850','cape'].includes(k))return 'Ce champ ne relève pas des archives ERA5 sur Open-Meteo';
 return '';
}
function validateSource(model,date,k,side){
 const m=M[model];
 if(!m||!fields[k]||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>archiveYesterday())throw Error('Choisis une date passée');
 if(date<m.from)throw sourceError(m.name+' est archivé à partir du '+m.from,model,date,k,side);
 const issue=archiveSupport(model,k);
 if(issue)throw sourceError(issue,model,date,k,side);
}
function archiveGridValid(d,model,date,z,k){
 return d?.model===model&&d.date===date&&d.variable===dataKey(k)&&d.z?.nx===z.nx&&d.z.ny===z.ny&&
  JSON.stringify(d.z.b)===JSON.stringify(z.b)&&Array.isArray(d.series)&&d.series.length===z.nx*z.ny&&
  d.series.every(row=>Array.isArray(row)&&row.length===24&&row.every(x=>x===null||Number.isFinite(x)))&&
  d.series.some(row=>row.some(Number.isFinite));
}
async function retrieve(model,date,z,k,signal,onProgress,side,onWait){
 validateSource(model,date,k,side);
 const m=M[model],f=fields[k],key=[model,date,z.b.join(','),z.nx,z.ny,k].join('|');
 const cached=cache.get(key);
 if(cached&&Date.now()-cached.at<86400000)return cached.data;
 const saved=archiveStored(key);
 if(archiveGridValid(saved,model,date,z,k))return saved;
 const pts=gridPoints(z),series=new Array(pts.length),variable=dataKey(k);
 const times=Array.from({length:24},(_,i)=>Date.parse(date+'T00:00:00Z')/1000+i*3600);
 // Réutiliser les points de la sonde, en conservant l’ordre nord-sud de la grille.
 const sample=[.5,.25,.75].map(y=>Math.floor(z.ny*y)*z.nx+Math.floor(z.nx*(1-y)));
 onProgress(0,pts.length);
 const probe=await archiveBatch(model,date,sample.map(i=>pts[i]),variable,times,f.factor||1,signal,onWait);
 if(!probe.some(a=>a.some(Number.isFinite)))throw sourceError(m.name+' · aucune valeur de '+f.name.replace(' + pression mer','')+' le '+date+' aux points testés.',model,date,k,side);
 sample.forEach((i,j)=>series[i]=probe[j]);
 const remaining=pts.map((_,i)=>i).filter(i=>!series[i]);
 for(let start=0;start<remaining.length;start+=60){
  const indices=remaining.slice(start,start+60);
  const rows=await archiveBatch(model,date,indices.map(i=>pts[i]),variable,times,f.factor||1,signal,onWait);
  indices.forEach((i,j)=>series[i]=rows[j]);
  onProgress(sample.length+start+indices.length,pts.length);
 }
 const d={model,date,z,series,variable};
 if(!archiveGridValid(d,model,date,z,k))throw sourceError(m.name+' · grille invalide',model,date,k,side);
 if(times.every((_,i)=>series.some(row=>Number.isFinite(row[i])))){
  cache.set(key,{at:Date.now(),data:d});archiveSave(key,d);
 }
 while(cache.size>8)cache.delete(cache.keys().next().value);
 return d;
}

// ── 04 · Téléchargement et erreurs de disponibilité ──
function suggestSources(e){
 let box=$('alternatives'),select=$(e.side==='B'?'modelB':'modelA'),candidates=['meteofrance_arpege_europe','meteofrance_arome_france','era5','meteofrance_arome_france_hd'].filter(k=>k!==e.model&&e.date>=M[k].from&&[...select.options].some(o=>o.value===k)&&!archiveSupport(k,e.field));
 let text=document.createElement('p');text.textContent='Conserver la date et essayer une autre source :';box.append(text);
 for(let k of candidates){let b=document.createElement('button');b.type='button';b.textContent='Essayer '+M[k].name;b.onclick=()=>{select.value=k;$('load').click()};box.append(b)}
 if(e.model==='meteofrance_arome_france_hd'&&e.field==='rain'&&e.date<'2024-10-17'){
 let b=document.createElement('button');b.type='button';b.textContent='Tester AROME HD le 17/10/2024';b.onclick=()=>{$(e.side==='B'?'dateB':'dateA').value='2024-10-17';$('load').click()};box.append(b)
 }
 box.hidden=false
}
function stop(){if(timer)clearInterval(timer);timer=null;$('play').setAttribute('aria-pressed','false');$('play').setAttribute('aria-label','Animer')}
function archiveLoadButton(busy){
 $('load').textContent=busy?'Annuler le téléchargement':compare?'Télécharger et comparer':'Télécharger la journée';
}
$('load').onclick=async()=>{
 if(controller){invalidate();$('status').textContent='Téléchargement annulé.';return}
 invalidate();
 const n=serial,k=$('field').value,z=Z[zone];
 controller=new AbortController();
 const signal=controller.signal;
 archiveLoadButton(true);
 try{
  const args=side=>[$('model'+side).value,$('date'+side).value];
  // Une situation B incompatible doit être signalée avant de consommer le quota pour A.
  validateSource(...args('A'),k,'A');
  if(compare)validateSource(...args('B'),k,'B');
  const get=side=>retrieve(...args(side),z,k,signal,(i,total)=>{
   if(n===serial)$('status').textContent=i?'Téléchargement '+side+' · '+i+'/'+total+' points':'Vérification de la disponibilité '+side+'…'
  },side,message=>{if(n===serial)$('status').textContent=message});
  const a=await get('A');
  if(n!==serial)return;
  const b=compare?await get('B'):null;
  if(n!==serial)return;
  result={a,b,k,z};$('results').hidden=false;$('archiveDesktopEmpty').hidden=true;
  $('status').textContent='Données chargées · '+(z.nx*z.ny)+' points par situation';draw();
 }catch(e){
  if(n!==serial||signal.aborted)return;
  $('status').textContent='Impossible de charger · '+e.message;$('status').classList.add('error');
  if(e.archiveUnavailable)suggestSources(e);
 }finally{
  if(n===serial){controller=null;archiveLoadButton(false)}
 }
};

// ── 05 · Couleurs, interpolation et projections ──
const rgb=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
function col(v,p,step){if(!Number.isFinite(v))return [218,225,230];let i=0;while(i<p.length-1&&v>=p[i+1][0])i++;let a=p[i],b=p[Math.min(i+1,p.length-1)];if(step||a===b)return rgb(a[1]);let t=Math.max(0,Math.min(1,(v-a[0])/(b[0]-a[0])));let x=rgb(a[1]),y=rgb(b[1]);return x.map((n,j)=>Math.round(n+(y[j]-n)*t))}
function sample(vals,x,y,z){let i=Math.max(0,Math.min(z.nx-2,Math.floor(x))),j=Math.max(0,Math.min(z.ny-2,Math.floor(y))),a=x-i,b=y-j;let q=[vals[j*z.nx+i],vals[j*z.nx+i+1],vals[(j+1)*z.nx+i],vals[(j+1)*z.nx+i+1]];if(q.some(v=>!Number.isFinite(v)))return null;return q[0]*(1-a)*(1-b)+q[1]*a*(1-b)+q[2]*(1-a)*b+q[3]*a*b}
const merc=x=>Math.log(Math.tan(Math.PI/4+x*Math.PI/360)),inv=x=>(2*Math.atan(Math.exp(x))-Math.PI/2)*180/Math.PI;

// ── 06 · Géographie et navigation locale ──
let archiveView=null,communeShapes=[],communePoints=[],communeLoading=false,communeReady=false;
const RAD=Math.PI/180;
function archiveBounds(){let b=Z.nice.b;return [b[1]*RAD,merc(b[0]),b[3]*RAD,merc(b[2])]}
function clampArchiveBox(box,b){let w=Math.min(b[2]-b[0],box[2]-box[0]),h=Math.min(b[3]-b[1],box[3]-box[1]),x=Math.max(b[0],Math.min(b[2]-w,box[0])),y=Math.max(b[1],Math.min(b[3]-h,box[1]));return [x,y,x+w,y+h]}
function archiveZoom(box,base,factor,ax=.5,ay=.5,bx=ax,by=ay){let w0=box[2]-box[0],h0=box[3]-box[1],bw=base[2]-base[0],bh=base[3]-base[1],w=Math.min(bw,Math.max(bw/8,w0/factor)),h=w*bh/bw,x=box[0]+ax*w0-bx*w,y=box[3]-ay*h0-(1-by)*h;return clampArchiveBox([x,y,x+w,y+h],base)}
function localArchive(){return zone==='nice'&&!compare}
function updateArchiveZoom(){let on=localArchive();$('archiveLocalTools').hidden=!on;$('boxA').classList.toggle('archive-zoomable',on);if(!on)return;let b=archiveBounds(),v=archiveView||b,f=(b[2]-b[0])/(v[2]-v[0]);$('archiveZoomHome').textContent=f.toFixed(f<1.01?0:1)+'×';$('archiveZoomIn').disabled=f>7.999;$('archiveZoomOut').disabled=f<1.001;loadArchiveCommunes()}
function resetArchiveZoom(){archiveView=null;$('archiveCommune').value=''}
let archiveDrawPending=false;
function queueArchiveDraw(){if(archiveDrawPending)return;archiveDrawPending=true;requestAnimationFrame(()=>{archiveDrawPending=false;if(result)draw()})}
function setArchiveView(b){archiveView=b;queueArchiveDraw()}
async function loadArchiveCommunes(){
 if(communeReady||communeLoading||!localArchive())return;
 communeLoading=true;let el=$('archiveCommune'),status=$('archiveGeoStatus');status.textContent='Chargement des communes…';
 let rows=await Promise.allSettled(['06','83','04'].map(async dep=>{let base='https://geo.api.gouv.fr/departements/'+dep+'/communes?fields=nom,code,population&format=geojson&geometry=';let [a,b]=await Promise.all([fetch(base+'contour'),fetch(base+'centre')]);if(!a.ok||!b.ok)throw Error('API Geo '+dep);return {contours:await a.json(),centres:await b.json()}}));
 let good=rows.filter(x=>x.status==='fulfilled').map(x=>x.value),b=Z.nice.b;
 communeLoading=false;if(!good.length){status.textContent='Communes indisponibles · réessayer en cochant Communes';communeReady=true;return}
 communeShapes=good.flatMap(x=>x.contours.features||[]);
 communePoints=good.flatMap(x=>x.centres.features||[]).filter(f=>f.geometry?.type==='Point').map(f=>({name:f.properties.nom,code:f.properties.code,pop:f.properties.population||0,lon:f.geometry.coordinates[0],lat:f.geometry.coordinates[1]})).filter(c=>c.lat>=b[0]&&c.lat<=b[2]&&c.lon>=b[1]&&c.lon<=b[3]);
 el.replaceChildren(new Option('Aller à une commune…',''));for(let c of [...communePoints].sort((a,b)=>a.name.localeCompare(b.name,'fr')))el.append(new Option(c.name,c.code));
 communeReady=true;status.textContent=good.length<3?'Limites communales partielles ('+good.length+'/3 départements)':'';if(result&&localArchive())queueArchiveDraw()
}
$('archiveShowCommunes').onchange=()=>{if(!communePoints.length&&$('archiveShowCommunes').checked)communeReady=false;loadArchiveCommunes();queueArchiveDraw()};
$('archiveCommune').onchange=()=>{let c=communePoints.find(x=>x.code===$('archiveCommune').value);if(!c)return;stop();let b=archiveBounds(),w=(b[2]-b[0])/5,h=(b[3]-b[1])/5,x=c.lon*RAD,y=merc(c.lat);setArchiveView(clampArchiveBox([x-w/2,y-h/2,x+w/2,y+h/2],b))};
$('archiveZoomIn').onclick=()=>{stop();setArchiveView(archiveZoom(archiveView||archiveBounds(),archiveBounds(),1.5))};
$('archiveZoomOut').onclick=()=>{stop();setArchiveView(archiveZoom(archiveView||archiveBounds(),archiveBounds(),1/1.5))};
$('archiveZoomHome').onclick=()=>{stop();resetArchiveZoom();queueArchiveDraw()};
let archivePointers=new Map(),archiveGesture=null;
function archiveFinger(e){let r=$('boxA').getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]}
function archiveGestureInfo(){let a=[...archivePointers.values()],r=$('boxA').getBoundingClientRect();return a.length>1?{x:(a[0][0]+a[1][0])/2,y:(a[0][1]+a[1][1])/2,d:Math.hypot((a[0][0]-a[1][0])*r.width,(a[0][1]-a[1][1])*r.height)}:{x:a[0][0],y:a[0][1],d:0}}
$('boxA').addEventListener('pointerdown',e=>{if(!localArchive()||!result||archivePointers.size>=2||e.button!==0)return;stop();archivePointers.set(e.pointerId,archiveFinger(e));$('boxA').setPointerCapture(e.pointerId);archiveGesture={start:archiveGestureInfo(),box:(archiveView||archiveBounds()).slice()}});
$('boxA').addEventListener('pointermove',e=>{if(!archivePointers.has(e.pointerId)||!archiveGesture)return;archivePointers.set(e.pointerId,archiveFinger(e));let g=archiveGestureInfo(),a=archiveGesture.start;setArchiveView(archiveZoom(archiveGesture.box,archiveBounds(),a.d>0&&g.d>0?g.d/a.d:1,a.x,a.y,g.x,g.y))});
for(let type of ['pointerup','pointercancel','lostpointercapture'])$('boxA').addEventListener(type,e=>{if(!archivePointers.delete(e.pointerId))return;archiveGesture=archivePointers.size?{start:archiveGestureInfo(),box:(archiveView||archiveBounds()).slice()}:null});
$('boxA').addEventListener('wheel',e=>{if(!localArchive()||!result)return;e.preventDefault();stop();let [x,y]=archiveFinger(e);setArchiveView(archiveZoom(archiveView||archiveBounds(),archiveBounds(),Math.exp(-e.deltaY*.002),x,y))},{passive:false});

// ── 07 · Rendu des cartes et comparaison ──
function raster(canvas,vals,z,p,step){let box=localArchive()&&archiveView?archiveView:[z.b[1]*RAD,merc(z.b[0]),z.b[3]*RAD,merc(z.b[2])],west=box[0]/RAD,east=box[2]/RAD,w=720,top=box[3],bottom=box[1],h=Math.max(240,Math.round(w*(top-bottom)/(box[2]-box[0])));canvas.width=w;canvas.height=h;let ctx=canvas.getContext('2d'),im=ctx.createImageData(w,h);
 for(let y=0;y<h;y++){let lat=inv(top-(top-bottom)*y/(h-1)),gy=(z.b[2]-lat)/(z.b[2]-z.b[0])*(z.ny-1);for(let x=0;x<w;x++){let lon=west+(east-west)*x/(w-1),gx=(lon-z.b[1])/(z.b[3]-z.b[1])*(z.nx-1),v=sample(vals,gx,gy,z),c=col(v,p,step),k=(y*w+x)*4;im.data[k]=c[0];im.data[k+1]=c[1];im.data[k+2]=c[2];im.data[k+3]=255}}
 ctx.putImageData(im,0,0);
 const project=([lon,lat])=>[(lon-west)/(east-west)*w,(top-merc(Math.max(-85,Math.min(85,lat))))/(top-bottom)*h];
 ctx.strokeStyle='#253849b5';ctx.lineWidth=1.15;ctx.beginPath();
 function ring(r){if(!r?.length)return;let prev=null;for(let q of r){let pt=project(q);if(!prev||Math.abs(q[0]-prev[0])>180)ctx.moveTo(...pt);else ctx.lineTo(...pt);prev=q}}
 for(let geo of geos){for(let f of geo.features||[]){let g=f.geometry;if(g?.type==='Polygon')g.coordinates.forEach(ring);if(g?.type==='MultiPolygon')g.coordinates.forEach(p=>p.forEach(ring))}}ctx.stroke();
 if(localArchive()&&$('archiveShowCommunes').checked){ctx.strokeStyle='#263743a8';ctx.lineWidth=.85;ctx.beginPath();for(let f of communeShapes){let g=f.geometry;if(g?.type==='Polygon')g.coordinates.forEach(ring);if(g?.type==='MultiPolygon')g.coordinates.forEach(p=>p.forEach(ring))}ctx.stroke()}
 if(zone==='nice'){ctx.font='12px sans-serif';ctx.fillStyle='#18202a';ctx.strokeStyle='#ffffff';ctx.lineWidth=3;let fixed=[['Nice',43.70,7.27],['Saint-Martin-du-Var',43.82,7.19],['Auron',44.2259,6.93],['Isola 2000',44.19,7.15],['La Colmiane',44.07,7.22],['Cannes',43.55,7.02]],selected=communePoints.find(c=>c.code===$('archiveCommune').value),names=localArchive()&&$('archiveShowCommunes').checked?[...(selected?[[selected.name,selected.lat,selected.lon]]:[]),...fixed,...[...communePoints].sort((a,b)=>b.pop-a.pop).map(c=>[c.name,c.lat,c.lon])]:fixed,occupied=[];
 for(let [name,lat,lon] of names){let [x,y]=project([lon,lat]),width=ctx.measureText(name).width+8,rect=[x,y-12,x+width,y+4];if(x<1||y<14||x+width>w||y>h-3||occupied.some(q=>rect[0]<q[2]&&rect[2]>q[0]&&rect[1]<q[3]&&rect[3]>q[1]))continue;occupied.push(rect);ctx.strokeText(name,x+4,y);ctx.fillText(name,x+4,y);ctx.beginPath();ctx.arc(x,y,2,0,7);ctx.fill()}}
}
function draw(){if(!result)return;updateArchiveZoom();let bounds=result.z.b;let aspect=(bounds[3]-bounds[1])*RAD/(merc(bounds[2])-merc(bounds[0]));$('results').style.setProperty('--archive-map-ratio',String(Math.min(3,aspect)));let {a,b,k,z}=result,f=fields[k],i=Number($('hour').value),v=a.series.map(s=>s[i]),u=b?.series.map(s=>s[i]),mode=b?$('display').value:'single',p=f.palette,step=f.thresholds||f.discrete;
 $('title').textContent=f.name.replace(' + pression mer','');$('hourText').textContent=String(i).padStart(2,'0')+':00 UTC';$('maps').classList.toggle('dual',mode==='side');$('boxB').hidden=mode!=='side';$('swipeControl').hidden=mode!=='swipe';$('swipeCanvas').hidden=mode!=='swipe';$('swipeLine').hidden=mode!=='swipe';
 $('stampA').textContent='A · '+a.date+' · '+archiveName(a.model,k);$('stampB').textContent=b?'B · '+b.date+' · '+archiveName(b.model,k):'';
 if(mode==='diff'){v=v.map((x,j)=>Number.isFinite(x)&&Number.isFinite(u[j])?u[j]-x:null);let finite=v.filter(Number.isFinite),lim=Math.max(.1,...finite.map(Math.abs));p=[[-lim,'#2764a4'],[-lim/2,'#83b5df'],[0,'#f3f3f3'],[lim/2,'#eaa38c'],[lim,'#bd3038']];step=false;$('stampA').textContent='B − A · '+f.unit}
 raster($('canvasA'),v,z,p,step);
 if(mode==='side')raster($('canvasB'),u,z,p,step);
 if(mode==='swipe'){raster($('swipeCanvas'),u,z,p,step);$('stampA').textContent='A '+a.date+' / B '+b.date;swipe()}
 const colors=step?p.map((q,j)=>q[1]+' '+100*j/p.length+'% '+100*(j+1)/p.length+'%'):p.map(q=>q[1]);
 $('legend').style.background='linear-gradient(to right,'+colors.join(',')+')';let vals=[p[0][0],p[Math.floor(p.length/2)][0],p.at(-1)[0]];$('ticks').replaceChildren(...vals.map(v=>{let e=document.createElement('span');e.textContent=Number(v.toFixed(2))+' '+f.unit;return e}));
 const description=(side,d)=>side+' · '+d.date+' · '+archiveName(d.model,k)+' ('+(M[d.model].archive?'réanalyse':'prévision historique')+')';
 const coverage=(side,vals)=>side+' · '+vals.filter(Number.isFinite).length+'/'+vals.length+' points disponibles';
 $('details').textContent=description('A',a)+(b?' / '+description('B',b):'')+'. '+
  coverage(mode==='diff'?'B − A':'A',v)+(u&&mode!=='diff'?' / '+coverage('B',u):'')+'. '+
  (['rain','snow','gust'].includes(k)?(k==='gust'?'Maximum':'Cumul')+' de l’heure terminée à '+$('hourText').textContent+'. ':'')+
  'Échantillonnage '+z.nx+' × '+z.ny+' · maille d’affichage '+((z.b[2]-z.b[0])*111.2/(z.ny-1)).toFixed(1)+' km N–S · gris pour les données absentes.'+
  (mode==='diff'?' Écart aux mêmes coordonnées et à la même heure UTC.':'')+
  (localArchive()?' Zoom graphique sans changement de résolution météo.':'');
}

// ── 08 · Interaction et initialisation ──
function swipe(){let v=Number($('swipe').value);$('swipeCanvas').style.clipPath='inset(0 0 0 '+v+'%)';$('swipeLine').style.left=v+'%'}
$('swipe').oninput=swipe;$('hour').oninput=()=>{stop();draw()};$('prev').onclick=()=>{stop();$('hour').value=Math.max(0,Number($('hour').value)-1);draw()};$('next').onclick=()=>{stop();$('hour').value=Math.min(23,Number($('hour').value)+1);draw()};$('play').onclick=()=>{if(timer){stop();return}$('play').setAttribute('aria-pressed','true');$('play').setAttribute('aria-label','Mettre en pause');timer=setInterval(()=>{$('hour').value=(Number($('hour').value)+1)%24;draw()},700)};
Promise.allSettled(['https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson','https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/departements-version-simplifiee.geojson'].map(async url=>{let r=await fetch(url);if(!r.ok)throw Error('Géographie');return r.json()})).then(rows=>{geos=rows.filter(x=>x.status==='fulfilled').map(x=>x.value);if(result)draw()});
document.addEventListener('keydown',e=>{if(!matchMedia('(min-width:1050px) and (hover:hover) and (pointer:fine)').matches||!result||e.ctrlKey||e.metaKey||e.altKey||e.repeat||e.target.closest?.('input,select,textarea,button,a,[contenteditable="true"]'))return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();$(e.key==='ArrowLeft'?'prev':'next').click()}else if(e.code==='Space'){e.preventDefault();$('play').click()}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else archiveLimits()});
modelChoices();setMode(compare);
