import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = file=>readFileSync(new URL('../assets/'+file,import.meta.url));
const {decodeReport}=await import('data:text/javascript;base64,'+read('openings.js').toString('base64'));
const {parseSnow,skiDay}=new Function(read('stations.js')+';return {parseSnow,skiDay}')();
const now=Date.parse('2027-01-02T12:17:00+01:00');
const decode=(station,data,time=now)=>decodeReport({station,...data},station,new Set(['10','20']),time);
const until=Date.parse('2027-01-02T17:00:00+01:00');
const plan={forecastDate:'2027-01-02',byId:{10:{state:'scheduled',until}}};
const live={bulletinAt:'2027-01-02T04:31:00+01:00',byId:{20:{state:'opened',until}}};
for (const [station,forecastDate,caption] of [['auron','2026-12-30',/30 déc/],['colmiane','2026-12-31',/31 déc/]]) {
  const prior=decode(station,{...plan,forecastDate});
  assert.equal(prior.values.size,0);
  assert.match(prior.caption,caption);
  assert.equal(decode(station,plan).values.get('10').state,'scheduled');
  assert.equal(decode(station,plan,until).values.size,0);
}
for (const station of ['lafoux','isola2000']) {
  const prior=decode(station,live);
  assert.equal(prior.values.size,0);
  assert.match(prior.caption,/04:31/);
}
const forecast={station:'isola2000',...plan};
assert.equal(decode('isola2000',{...live,forecast}).values.get('10').state,'scheduled');
const fresh={...live,bulletinAt:new Date(now).toISOString(),forecast};
const iso=decode('isola2000',fresh);
assert.deepEqual([...iso.values.keys()],['20']);
assert.equal(iso.expiry,now+900000);
// Le dernier relevé employait seulement des identifiants désormais absents.
assert.equal(decode('isola2000',{...fresh,byId:{99:live.byId[20]}}).values.get('10').state,'scheduled');
assert.equal(decode('praloup',{byId:{},neige:{pistesOuvertes:20}}).values.size,0);
const pra={...live,bulletinAt:'2027-01-02T14:30:00+01:00',source:'LiftRadar'};
assert.equal(decode('praloup',pra,Date.parse('2027-01-02T15:30:00+01:00')).values.size,0);
assert.equal(decode('praloup',{...fresh,source:'LiftRadar',link:live.byId[20]}).link,null);
assert.equal(decode('praloup',{...fresh,source:'DigiSnow',link:live.byId[20]}).link.state,'opened');
const old=now-48*3600000;
const snow=at=>parseSnow({stations:[{id:'auron',neige:{releveLe:new Date(at).toISOString(),basCm:0}}]},'auron',now);
assert.equal(snow(old),null);
assert.equal(snow(old+1).lower,0);
assert.equal(snow(now+60000),null);
assert.equal(parseSnow({stations:{}},'auron',now),null);
const day='2027-01-02';
const wx={daily:{time:[day],precipitation_sum:[1.5],snowfall_sum:[0.6]},
  hourly:{time:[day+'T09:00',day+'T13:00'],temperature_2m:[0,null],weather_code:[71,null]}};
const brief=skiDay(wx,day,()=> 'Neige');
assert.match(brief.voice,/centimètres/);
assert.match(brief.voice,/millimètres/);
assert.equal(brief.periods.length,1);
assert.equal(skiDay({...wx,hourly_units:{temperature_2m:'°F'}},day,String),null);
assert.doesNotMatch(skiDay({...wx,daily_units:{precipitation_sum:'inch'}},day,String).voice,/millimètres/);
assert.equal(skiDay(wx,'2027-01-03',String),null);
console.log('Stations · dates et échéances, prévisions séparées des relevés, liaison, bilan et synthèse AROME.');
