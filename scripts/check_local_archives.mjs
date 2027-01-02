// Exécuter depuis la racine. Aucune connexion réseau.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const local=readFileSync('assets/forecast.js','utf8');
const archive=readFileSync('assets/archives.js','utf8');
function extract(s,a,b){
  const first=s.indexOf(a),last=s.indexOf(b,first+1);
  assert(first>=0&&last>first,'Bloc absent '+a);
  return s.slice(first,last)
}
const {buildPointForecast,dayChart}=new Function(
  extract(local,'const POINT_MODEL=','async function loadLocalWeather(')+
  extract(local,'const dayMetrics=','function openDay(')+
  'return {buildPointForecast,dayChart}')();
const point={id:'06088',lat:43.7,lon:7.27};
function ensemble(start){
  const time=Array.from({length:72},(_,i)=>Date.parse(start)/1000+3600*i);
  const hourly={time};
  for(let m=0;m<51;m++){
    const suffix=m?'_member'+String(m).padStart(2,'0'):'';
    hourly['temperature_2m'+suffix]=time.map((_,i)=>i);
    hourly['precipitation'+suffix]=time.map(()=>m<17?3:0);
    hourly['snowfall_water_equivalent'+suffix]=time.map(()=>m<17?1.5:0);
  }
  return {hourly}
}
for(const [date,hours] of [['2027-01-02',24],['2027-03-28',23],['2027-10-31',25]]){
  test('Ensemble, journée de '+hours+' heures à Paris',()=>{
    const now=Date.parse(date+'T01:30Z');
    const raw=ensemble(new Date(Date.parse(date)-86400000).toISOString());
    const {hourly:h,daily:d,current}=buildPointForecast(raw,point,now);
    assert.equal(d.time[0],date);
    assert.equal(h.time.filter(t=>t.startsWith(date)).length,hours);
    assert.equal(current.temperature_2m,25);
    assert.equal(d.precipitation_probability_day[0],33);
    assert.equal(h.precipitation.slice(0,hours).reduce((a,b)=>a+b),hours);
    assert.equal(h.rain_amount[0],.5);
    assert.equal(h.snow_water_amount[0],.5);
    assert.equal(h.unknown_precipitation[0],0);
    assert.equal(h.time[current.index],current.time);
    if(hours===25){
      assert.equal(current.index,3);
      assert.equal(h.time[2],h.time[3]);
      assert.notEqual(h.labels[2],h.labels[3]);
    }
    const svg=dayChart(Array(hours).fill(5),'temperature_2m',-1,null,null,h.time.slice(0,hours));
    const six=6+289*h.time.indexOf(date+'T06:00')/(hours-1);
    assert(Math.abs(Number(svg.match(/<text x="([\d.]+)" [^>]+>06 h</)[1])-six)<1e-6);
  })
}
test('Ensemble, une échéance absente reste absente sans décaler le cumul suivant',()=>{
  const raw=ensemble('2027-01-01T00:00Z');
  for(const a of Object.values(raw.hourly))a.splice(27,1);
  const {hourly:h,daily:d}=buildPointForecast(raw,point,Date.parse('2027-01-02T00:30Z'));
  assert.equal(h.precipitation[3],null);
  assert.equal(h.precipitation[4],1);
  assert.equal(h.temperature_2m[4],null);
  assert.equal(d.precipitation_probability_day[0],null);
  assert.equal(d.temperature_2m_max[0],null);
  assert.equal(d.weather_code[0],null);
})
test('Ensemble, refus de la veille ou de dates dupliquées et total conservé sans phase',()=>{
  const raw=ensemble('2027-01-01T00:00Z'),now=Date.parse('2027-01-02T00:30Z');
  for(const k of Object.keys(raw.hourly))if(k.startsWith('snowfall'))delete raw.hourly[k];
  const {hourly:h}=buildPointForecast(raw,point,now);
  assert.equal(h.precipitation[0],1);
  assert.equal(h.unknown_precipitation[0],1);
  assert.equal(h.weather_code[0],101);
  assert.throws(()=>buildPointForecast(raw,point,now+4*86400000));
  raw.hourly.time[3]=raw.hourly.time[2];
  assert.throws(()=>buildPointForecast(raw,point,now));
})
function archives(fetch){
  return new Function('fetch',
    extract(archive,'const temp=','const $=')+
    extract(archive,'const Z=','let zone=')+
    extract(archive,'function gridPoints(','// Retain completed grids')+
    'return {archiveBatch,archiveQuota,parseArchiveRow,archiveUrl}')(fetch)
}
test('Archives, conversion m/dam, horodatage UTC, absences et validation',()=>{
  const {parseArchiveRow:parse}=archives();
  const read=row=>parse(row,'geopotential_height_500hPa','gfs_global',[0,3600,7200],.1);
  const hourly={time:[3600,7200],geopotential_height_500hPa:[0,5500]};
  assert.deepEqual(read({hourly}),[null,0,550]);
  assert.throws(()=>read({hourly:{...hourly,time:[3600,3600]}}));
  assert.throws(()=>read({hourly:{...hourly,time:[3600]}}));
  assert.throws(()=>read({hourly,hourly_units:{geopotential_height_500hPa:'°C'}}));
})
test('Archives, ne pas garder un téléchargement interrompu ou un JSON invalide en cache',async()=>{
  let n=0;
  const {archiveBatch}=archives(async()=>{
    n++;
    return n===1?new Response('{"hourly":'):Response.json({hourly:{time:[0],precipitation:[0]}})
  });
  const query=()=>archiveBatch('era5','2024-10-17',[{lat:43.7,lon:7.2}],'precipitation',[0],1,new AbortController().signal);
  await assert.rejects(query());
  assert.deepEqual(await query(),[[0]]);
  assert.deepEqual(await query(),[[0]]);
  assert.equal(n,2);
})
for(const code of [404,429,503]){
  test('Archives, HTTP '+code+' sans boucle de tentatives',async()=>{
    let n=0;
    const {archiveBatch}=archives(async()=>{
      n++;
      return new Response('Erreur',{status:code,headers:{'Retry-After':'600'}})
    });
    await assert.rejects(archiveBatch('era5','2024-10-17',[{lat:43.7,lon:7.2}],'precipitation',[0],1,new AbortController().signal),code===429?/Quota/:new RegExp('HTTP '+code));
    assert.equal(n,1);
  })
}
test('Archives, annulation de la pause après un HTTP 429',async()=>{
  const c=new AbortController();
  const {archiveBatch}=archives(async()=>new Response('Erreur',{status:429}));
  await assert.rejects(archiveBatch('era5','2024-10-17',[{lat:43.7,lon:7.2}],'precipitation',[0],1,c.signal,()=>c.abort()),{name:'AbortError'});
})
test('Ensemble, séries de mauvais niveau de confiance ou d’unité erronée',()=>{
  const raw=ensemble('2027-01-01T00:00Z'),now=Date.parse('2027-01-02T00:30Z');
  raw.hourly_units={};
  for(const key of Object.keys(raw.hourly)){
    if(key.startsWith('snowfall'))raw.hourly_units[key]='cm';
  }
  const {hourly:h}=buildPointForecast(raw,point,now);
  assert.equal(h.unknown_precipitation[0],1);
  assert.equal(h.precipitation[0],1);
  for(const key of Object.keys(raw.hourly)){
    if(key.startsWith('temperature'))raw.hourly_units[key]='°F';
  }
  assert.throws(()=>buildPointForecast(raw,point,now),/Ensemble incomplet/);
})
test('Ensemble, ancien format civil ambigu explicitement rejeté',()=>{
  const raw=ensemble('2027-10-31T00:00Z');
  raw.hourly.time=raw.hourly.time.map(t=>new Date(t*1000).toISOString().slice(0,16));
  for (const a of Object.values(raw.hourly))a.splice(3,0,a[2]);
  assert.throws(()=>buildPointForecast(raw,point,Date.parse('2027-10-31T01:30Z')),/ambiguës/);
})
test('Ensemble, la neige supérieure au total ne devient pas 100 % neige',()=>{
  const raw=ensemble('2027-01-01T00:00Z');
  for(const [key,values] of Object.entries(raw.hourly)){
    if(key.startsWith('precipitation'))values.fill(.03);
    if(key.startsWith('snowfall'))values.fill(.07);
  }
  const {hourly:h}=buildPointForecast(raw,point,Date.parse('2027-01-02T00:30Z'));
  assert.equal(h.unknown_precipitation[0],h.precipitation[0]);
  assert.equal(h.snow_water_amount[0],0);
  assert.equal(h.weather_code[0],101);
})
test('Ensemble, vent et nuages instantanés, rafales sur l’heure qui commence',()=>{
  const raw=ensemble('2027-01-01T00:00Z');
  for(const [name,values] of Object.entries(raw.hourly)){
    if(name.startsWith('precipitation'))values.fill(0);
    if(name.startsWith('temperature_2m')){
      for(const field of ['wind_gusts_10m','wind_speed_10m','weather_code']){
        raw.hourly[name.replace('temperature_2m',field)]=values.map(v=>field==='weather_code'?v%4:v);
      }
    }
  }
  const {hourly:h}=buildPointForecast(raw,point,Date.parse('2027-01-02T00:30Z'));
  assert.equal(h.wind_speed_10m[0],23);
  assert.equal(h.wind_gusts_10m[0],24);
  assert.equal(h.weather_code[0],3);
})
test('Archives, une annulation n’annule pas le délai demandé par le fournisseur',async()=>{
  let n=0;
  const {archiveBatch}=archives(async()=>{
    n++;
    return new Response('Erreur',{status:429,headers:{'Retry-After':'600'}})
  });
  const query=()=>archiveBatch('era5','2024-10-17',[{lat:43.7,lon:7.2}],'precipitation',[0],1,new AbortController().signal);
  await assert.rejects(query(),/Quota/);
  await assert.rejects(query(),/Quota/);
  assert.equal(n,1);
})
test('Archives, ne pas intervertir deux points ou figer une heure vide dans le cache',async()=>{
  let n=0;
  const {archiveBatch}=archives(async()=>{
    n++;
    return Response.json([0,1].map(i=>({location_id:n===1?1-i:i,hourly:{time:[0],precipitation:[n===2?null:i]}})));
  });
  const query=()=>archiveBatch('era5','2024-10-17',[{lat:43.7,lon:7.2},{lat:44,lon:7.2}],'precipitation',[0],1,new AbortController().signal);
  await assert.rejects(query(),/Ordre/);
  assert.deepEqual(await query(),[[null],[null]]);
  assert.deepEqual(await query(),[[0],[1]]);
  assert.equal(n,3);
})
