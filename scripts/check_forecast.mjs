// Exerce les fonctions du client avec une horloge fixe, sans serveur ni API.
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
const js=readFileSync('assets/forecast.js','utf8');
const section=(a,b)=>js.slice(js.indexOf(a),js.indexOf(b,js.indexOf(a)+1));
const at=s=>Date.parse('2027-01-'+s+':00Z')/1000;
const clock=at('02T11:18'), short=at('01T18:00'),long=at('01T12:00');
const DateFixed=class extends Date{static now(){return clock*1000}};
const nice={b:[43.3,6.35,44.55,8.05],nx:69,ny:51};
const france={b:[40,-7,53,13],nx:201,ny:131};
const signal=new AbortController().signal;
const seq=(n,step=1,start=0)=>Array.from({length:(n-start)/step+1},(_,i)=>start+i*step);
function manifest(model,run,field,steps,grid=france,zone='france'){
 const leads=steps.map(h=>({h,path:run+'/'+zone+'/'+field+'/'+String(h).padStart(3,'0')+'.bin.gz',
  ...(['rain','snowwe'].includes(field)?{hours:h<=144?3:6}:{})}));
 return {version:1,run,model,zones:{[zone]:{grid,fields:{[field]:{keys:[field],leads}}}}};
}
function lab(responses={},model='arome',zone='nice',field='t2'){
 const hits=[],notes=[],loaded=[];
 const fetch=async url=>{
  hits.push(url);
  const target=url.split('meteo-atlas/').pop(), v=responses[target]??(url.startsWith('https://api.open-meteo.com/')?responses.api:null);
  if(typeof v==='function')return v(url);
  if(!v||typeof v==='number')return new Response('',{status:v||404});
  return new Response(v instanceof Uint8Array?v:JSON.stringify(v));
 };
 const build=new Function('fetch','Date','model','zone','field','loaded','notes',
  'const location={hash:""};'+section('const EUROPE_LEGACY','// ── 03 ·').replace(/let zone='france'.*?dataset=null/,'let dataset=null')+
  section('function points(','function render(){')+
  section('async function load(force=', '// Build day groups')+
  `function init(){loaded.push(dataset)}
   function stop(){} function clear(){dataset=null} function legend(){} function status(s){notes.push(s)}
   const $=()=>({value:0});
   return {load,loadCatalog,hourlyFrames,composeRunTimeline,fetchLead,decodeLead};`);
 return {...build(fetch,DateFixed,model,zone,field,loaded,notes),hits,notes,loaded};
}
const run=at('02T06:00'),backup=at('02T03:00');
function arome({runTime=backup,grid=nice,last=6,series=seq(24,3)}={}){
 const fields={t2:series.map(h=>Array(grid.nx*grid.ny).fill(h))};
 return {'runs-arome-auto/manifest.json':manifest('arome',run,'t2',seq(last),nice,'nice'),
  'native-arome/arome-nice-t2.json':{run:runTime,grid,times:series.map(h=>runTime+3600*h),fields}};
}
test('Nice AROME 06 H+6 puis secours 03 H+24 sans perdre les 15 h',async()=>{
 const x=lab(arome());
 await x.load(); const [d]=x.loaded;
 assert.equal(d.times.at(-1),at('03T03:00'));
 assert.equal(d.frames.length,22);
 assert.equal(d.frames[6].run,run);
 assert.ok(d.frames[7].fallback);
 assert.equal(d.frames[7].run,backup);
 assert.equal((await x.fetchLead(d,7,signal))[0][0],10);
 assert.equal((await x.fetchLead(d,21,signal))[0][0],24);
});
test('Secours périmé, grille incorrecte, cycle futur, fin antérieure',async()=>{
 for(const patch of [{runTime:backup-48*3600,series:[60]},{grid:{...nice,nx:68}},{runTime:run+86400},{series:[0,3,6]}]){
  const x=lab(arome(patch));await x.load();assert.equal(x.loaded[0]?.times.at(-1),at('02T12:00'));
 }
});
test('Cycle complet récent, aucun téléchargement du secours',async()=>{
 const x=lab(arome({last:51}));await x.load();assert.equal(x.loaded[0].frames.length,52);assert.equal(x.hits.length,1);
});
test('Rafales IFS, H+90, heures manquantes explicites, H+144, H+150, H+360',async()=>{
 const x=lab({'runs-ifs-short/manifest.json':manifest('ifs',short,'gust',seq(90,3)),
  'runs-ifs-long/manifest.json':manifest('ifs',long,'gust',[...seq(144,3),...seq(360,6,150)])});
 const d=await x.loadCatalog('ifs','france','gust',signal);
 assert.equal(d.frames[90].time,at('05T12:00'));
 assert.equal(d.frames[91].time,at('05T13:00'));
 assert.equal(d.frames[92].time,at('05T14:00'));
 assert.ok(d.frames.slice(91,93).every(r=>r.missing&&!r.interp&&!r.path));
 assert.equal(d.frames[93].h,99);
 assert.ok(d.frames.every((r,i)=>r.time===short+i*3600&&(!r.interp||r.left.run===r.right.run)));
 assert.ok([144,150,360].every(h=>d.frames[h-6].h===h&&!d.frames[h-6].interp));
 assert.equal(d.frames.at(-1).h,360);
 assert.ok((await x.fetchLead(d,91,signal))[0].every(v=>v===null));
});
test('Phase de 06 UTC refusée puis rattrapée à 18 UTC, seulement en fin d’intervalle',async()=>{
 const sources={'runs-ifs-short/manifest.json':manifest('ifs',short,'rain',seq(90,3,3)),
  'phase-ifs-short/manifest.json':manifest('ifs',short-43200,'ptype',[3])};
 const x=lab(sources);const get=()=>x.loadCatalog('ifs','france','rain',signal);
 let d=await get();assert.ok(!d.frames[2].phaseLead);
 const data=new Int32Array(france.nx*france.ny);data[0]=300;
 sources['runs-ifs-short/'+d.frames[2].path]=gzipSync(data);
 assert.equal((await x.fetchLead(d,2,signal))[0][0],1);
 sources['phase-ifs-short/manifest.json']=manifest('ifs',short,'ptype',[3]);
 d=await get();assert.ok(d.frames[2].phaseLead&&!d.frames[1].phaseLead&&!d.frames[0].phaseLead);
 sources['phase-ifs-short/'+d.frames[2].phaseLead.path]=503;
 assert.equal((await x.fetchLead(d,2,signal))[0][0],1);
});
test('Conservation des cumuls aux pas 3 h puis 6 h',()=>{
 const rows=lab().hourlyFrames([{time:144*3600,hours:3,run:0},{time:150*3600,hours:6,run:0}],true);
 assert.equal(rows.length,9);assert.equal(rows.reduce((v,r)=>v+12/r.divisor,0),24);
});
test('Flux interrompu, 404, 429, 503, gzip tronqué et taille invalide',async()=>{
 const sources=arome({last:51}),x=lab(sources);
 const d=await x.loadCatalog('arome','nice','t2',signal);
 for(const body of [404,429,503,()=>new Response(new ReadableStream({start(c){c.error(Error('interrompu'))}})),gzipSync('coupe').slice(0,8),new Uint8Array(8)]){
  sources['runs-arome-auto/'+d.frames[0].path]=body;
  await assert.rejects(x.fetchLead(d,0,signal));
  assert.equal(d.rawFrameCache.size,0);
 }
});
test('Manifeste incohérent, autre cycle ou champ, doublon',async()=>{
 for(const corrupt of [e=>e.keys=['pressure'],e=>e.leads[0].path='123/nice/t2/000.bin.gz',e=>e.leads.push({...e.leads[0]})]){
  const s=arome();corrupt(s['runs-arome-auto/manifest.json'].zones.nice.fields.t2);
  assert.equal(!!await lab(s).loadCatalog('arome','nice','t2',signal),false);
 }
});
test('Index facultatif absent, un seul essai pour les sélections successives',async()=>{
 const x=lab(arome());
 await x.load();await x.load();
 assert.equal(x.hits.filter(u=>u.endsWith('publication.json')).length,1);
 assert.equal(x.loaded.at(-1).times.at(-1),at('03T03:00'));
});
test('Secours natif plus récent, puis ancien catalogue plus long',async()=>{
 const s=arome({last:51,runTime:at('02T09:00')});
 s['runs-arome-auto/manifest.json']=manifest('arome',at('02T00:00'),'t2',seq(51),nice,'nice');
 s['native-arome/publication.json']={model:'arome',run:at('02T09:00'),zones:{nice:{t2:[at('03T09:00')]}}};
 const x=lab(s);await x.load();
 const d=x.loaded[0];assert.equal(d.frames[0].run,at('02T09:00'));
 assert.equal(d.frames.at(-1).run,at('02T00:00'));
 assert.equal(d.frames.at(-1).h,51);
 assert.ok(d.frames.every((r,i)=>!i||d.frames[i-1].time+3600===r.time));
});
test('Chevauchement de cumuls et cycle de plus de 48 heures rejetés',async()=>{
 const m=manifest('arome',run,'rain',[3,5],nice,'nice');
 const x=lab({'runs-arome-auto/manifest.json':m});
 assert.equal(await x.loadCatalog('arome','nice','rain',signal),null);
 const y=lab({'runs-arome-auto/manifest.json':manifest('arome',run-48*3600,'t2',seq(51),nice,'nice')});
 assert.equal(await y.loadCatalog('arome','nice','t2',signal),null);
});
test('Une emprise de phase illisible ne bloque pas le total IFS',async()=>{
 const x=lab({'runs-ifs-short/manifest.json':manifest('ifs',short,'rain',seq(90,3,3)),
  'phase-ifs-short/manifest.json':manifest('ifs',short,'ptype',[3],{...france,b:{}})});
 const d=await x.loadCatalog('ifs','france','rain',signal);
 assert.ok(d.frames[2].path&&!d.frames[2].phaseLead);
});
test('Un index vide ou mal daté laisse le secours AROME accessible',async()=>{
 for(const dates of [[],[backup+1],[backup+3600,backup]]){
  const s=arome();
  s['native-arome/publication.json']={model:'arome',run:backup,zones:{nice:{t2:dates}}};
  const x=lab(s);await x.load();
  assert.equal(x.loaded[0]?.times.at(-1),at('03T03:00'));
 }
});
test('Grille de secours Open-Meteo, début aberrant et heure répétée à un point',async()=>{
 const t=at('02T11:00');
 const setup=(first,other=first)=>lab({api:url=>{
  const count=new URL(url).searchParams.get('latitude').split(',').length;
  return Response.json(Array.from({length:count},(_,i)=>({hourly:{time:i?other:first,temperature_2m:[1,29]}})));
 }});
 for(const start of [t+86400,t+60]){
  const x=setup([start,start+3600]);await x.load();assert.equal(x.loaded.length,0);
 }
 const good=setup([t,t+3600],[t,t]);await good.load();
 assert.deepEqual(good.loaded[0].rows[0][0],[1,29]);
 assert.deepEqual(good.loaded[0].rows[1][0],[null,null]);
});
test('Deux sélections rapprochées réutilisent le manifeste et respectent un 429 par canal',async()=>{
 const sources={'runs-ifs-short/manifest.json':manifest('ifs',short,'gust',seq(90,3)),
  'runs-ifs-long/manifest.json':()=>new Response('',{status:429,headers:{'Retry-After':'120'}})};
 const x=lab(sources);
 for(let i=0;i<2;i++){
  const d=await x.loadCatalog('ifs','france','gust',signal);
  assert.equal(d.run,short);
 }
 assert.equal(x.hits.filter(u=>u.includes('runs-ifs-long')).length,1);
 assert.equal(x.hits.filter(u=>u.includes('runs-ifs-short')).length,1);
 await x.loadCatalog('ifs','france','gust',signal,true);
 assert.equal(x.hits.filter(u=>u.includes('runs-ifs-long')).length,1);
 assert.equal(x.hits.filter(u=>u.includes('runs-ifs-short')).length,2);
});
