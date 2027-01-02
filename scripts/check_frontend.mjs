import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve,dirname } from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const paths=['index.html','archives-v42.html','assets/atlas.css','assets/forecast.css','assets/forecast.js','assets/stations.js','assets/archives.css','assets/archives.js'];
const files=Object.fromEntries(paths.map(p=>[p,readFileSync(resolve(root,p),'utf8')]));
async function validateFrontend(files) {
  function assert(ok,message) { if(!ok) throw new Error(message); }
  function take(js,start,end) {
    const a=js.indexOf(start), b=js.indexOf(end,a+start.length);
    assert(a>=0&&b>a,'Missing test function: '+start);
    return js.slice(a,b);
  }
  for(const [page,mode] of [['index.html','forecast'],['archives-v42.html','archives']]) {
    const html=files[page], css=files['assets/'+mode+'.css'], js=files['assets/'+mode+'.js'];
    assert(html.includes('href="assets/atlas.css?v=')&&files['assets/atlas.css'].includes('safe-area-inset-bottom'),'Missing shared shell '+page);
    for(const id of ['mapsTab','localTab','archives','comparison'])assert(html.includes('id="'+id+'"'),'Missing mode '+id+' on '+page);
    assert(html.includes('href="assets/'+mode+'.css?v='),'Missing stylesheet '+page);
    assert(html.includes('src="assets/'+mode+'.js?v='),'Missing script '+page);
    assert(!/<style>|<script>/.test(html),'Unexpected inline code '+page);
    assert(css.length>1000,'Empty CSS '+page);
    new Function(js);
    const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
    assert(new Set(ids).size===ids.length,'Duplicate HTML IDs '+page);
  }
  const f=files['assets/forecast.js'],a=files['assets/archives.js'];
  const webcams=new Function(files['assets/stations.js']+';return stationWebcams()')();
  const html=files['index.html'],urls=new Set();
  assert(html.includes('id="webcamJump"')&&html.includes('id="webcamSelect"')&&
    html.indexOf('id="webcamPanel"')>html.indexOf('id="localDaily"')&&html.includes('id="localDaily"'),'Local webcam panel misplaced');
  for(const [id,photos,videos] of [['colmiane',0,4],['auron',4,0],['isola2000',5,1],['lafoux',0,4],['praloup',0,3]]){
    const station=webcams.get(id);
    assert(station&&f.includes("id:'"+id+"'")&&station.source.startsWith('https://'),'Unknown webcam station '+id);
    assert(station.views.filter(v=>v.video).length===videos&&station.views.length===photos+videos,'Camera coverage changed for '+id);
    for(const view of station.views){
      const url=new URL(view.url);
      assert(url.protocol==='https:'&&!urls.has(url.href)&&view.name,'Invalid or repeated webcam in '+id);
      assert(view.video?['g0.ipcamlive.com','camstreamer.com','app.webcam-hd.com','www.skaping.com'].includes(url.host):url.host==='www.trinum.com'&&url.pathname.endsWith('.jpg'),'Unexpected webcam source '+id);
      urls.add(url.href);
    }
  }
  const ski=new Function(files['assets/stations.js']+';return {skiResorts,parseSnow,skiDay,skiWeatherURL}')();
  assert(html.includes('src="assets/stations.js?v=')&&html.indexOf('id="skiPanel"')>html.indexOf('id="webcamPanel"'),'Station reports missing');
  for(const [id,resort] of Object.entries(ski.skiResorts)){
    assert(webcams.has(id)&&/^https:\/\//.test(resort.map)&&/^https:\/\//.test(resort.bulletin)&&/\/\d{6}$/.test(resort.forecast),'Bad mountain source '+id);
  }
  assert(html.includes('id="bulletinFile"')&&html.includes('id="bulletinPanel"')&&
    html.indexOf('id="skiOverview"')>html.indexOf('id="webcamPanel"')&&html.indexOf('id="skiOverview"')<html.indexOf('id="skiPanel"'),'Station preview or bulletin missing');
  const clock=Date.parse('2026-12-22T21:00Z');
  const sample={releveLe:'2026-12-22T09:00Z',pistesOuvertes:0,pistesTotal:18,basCm:0,hautCm:null,
    pistesParNiveau:{vertes:{ouvertes:0,total:5},bleues:{ouvertes:0,total:5},rouges:{ouvertes:0,total:6},noires:{ouvertes:0,total:2}}};
  const getSnow=(patch={},at=clock)=>ski.parseSnow({stations:[{id:'auron',neige:null},{id:'la-colmiane',neige:{...sample,...patch}}]},'la-colmiane',at);
  const closed=getSnow();
  assert(closed.runs[0]===0&&closed.lower===0&&closed.upper===null&&closed.lifts===null&&closed.colors.length===4,'Unknown snow data confused with zero');
  assert(!getSnow({pistesOuvertes:undefined}).runs&&!getSnow({pistesOuvertes:19}).runs&&!getSnow({pistesOuvertes:2}).colors.length,'Invalid ski counts or colors');
  assert(!getSnow({},clock+36*3600000)&&!getSnow({releveLe:'bad'})&&!getSnow({releveLe:'2026-12-24T05:00Z'}),'Expired or future report');
  const url=new URL(ski.skiWeatherURL({lat:44.2,lon:6.9,elevation:2200}));
  assert(url.searchParams.get('models')==='meteofrance_arome_france'&&url.searchParams.get('elevation')==='2200'&&url.searchParams.get('timezone')==='Europe/Paris','AROME point mismatch');
  const parisDay='2026-12-23';
  const wxDay={daily:{time:[parisDay],snowfall_sum:[null],precipitation_sum:[null]},hourly:{time:[parisDay+'T09:00',parisDay+'T13:00'],weather_code:[71,null],temperature_2m:[-1,null]}};
  const skiBrief=ski.skiDay(wxDay,parisDay,()=> 'Neige');
  assert(skiBrief.periods.length===1&&skiBrief.voice.includes('moins 1 degré')&&!skiBrief.summary,'Missing AROME values became forecasts');
  assert(!ski.skiDay(wxDay,'2026-12-22',String),'Wrong Paris day in voice forecast');
  const groupDays=new Function(take(f,'const hourFormatter=','function buildDayPicker(')+';return groupForecastDays')();
  for(const [date,length] of [['2026-03-29',23],['2026-10-25',25],['2026-12-17',24]]){
    const times=Array.from({length:30},(_,i)=>Date.parse(date+'T00:00Z')/1000+3600*(i-3));
    const slots=groupDays(times,times.map((_,i)=>i)).get(date);
    assert(slots.length===length&&slots[0].minute===0&&slots.at(-1).minute===1380,'Day picker lost a Paris hour on '+date);
  }
  const ticks=new Function(take(f,'function legendTicks(','function legend(')+';return legendTicks')();
  for(const width of [248,289,330,600]){
    const labels=ticks(Array.from({length:24},(_,i)=>[i]),{thresholds:true},width);
    assert(labels[0].text==='0'&&labels.at(-1).text==='≥23','Missing endpoints');
    assert(labels.every((q,i)=>!i||(q.fraction-labels[i-1].fraction)*width>=30),'Overlapping legend labels');
  }
  const hatch=new Function(take(f,'function snowMaskValue(','function renderMap(')+';return {snowMaskValue,snowHatchDistance,hatchAlpha}')();
  assert(hatch.snowMaskValue(1,.4)&&!hatch.snowMaskValue(0,.4)&&!hatch.snowMaskValue(1,null),'Snow mask regression');
  assert([0,5,50,100].every(v=>hatch.snowHatchDistance(v,-v)<1e-8),'Hatch continuity regression');
  assert(Math.abs(hatch.snowHatchDistance(7.5*Math.SQRT2,0))<1e-8,'Hatch spacing regression');
  const crop=new Function(take(f,'function nativeCrop(','function covers(')+';return nativeCrop')();
  const g={b:[40,-7,53,13],nx:201,ny:131};
  const data=Array.from({length:201*131},(_,i)=>i);
  const c=crop({grid:g,fields:{x:[data]}},[43.3,6.35,44.55,8.05]);
  assert(c.grid.nx===19&&c.grid.ny===14&&c.fields.x[0].length===266,'IFS Nice crop regression');
  const hourly=new Function(take(f,'function hourlyFrames(','async function loadCatalog(')+';return hourlyFrames')();
  const frames=hourly([{time:10800,run:0,h:3,hours:3}],true);
  assert(frames.length===3&&frames.every(x=>x.divisor===3&&x.hours===1)&&frames[2].time===10800,'Accumulation interval regression');
  // Exercise the real catalog and binary decoder with a partial IFS publication.
  const run=Math.floor((Date.now()/1000-21600)/86400)*86400;
  const grid={b:[40,1,40.1,1.1],nx:2,ny:2};
  const catalog=(run,fields)=>({version:1,model:'ifs',run,zones:{france:{grid,fields}}});
  const leadPath=(stamp,k,h)=>stamp+'/france/'+k+'/'+String(h).padStart(3,'0')+'.bin.gz';
  const entry=(k,steps,stamp=run)=>({keys:[k],leads:steps.map(([h,hours])=>({h,hours,path:leadPath(stamp,k,h)}))});
  const main=catalog(run,{rain:entry('rain',[[3,3],[9,3],[15,3],[144,3],[150,6],[156,3]]),snowwe:entry('snowwe',[[3,3],[9,6]])});
  const phase=catalog(run,{ptype:entry('ptype',[[3],[12]])});
  const manifests={'runs-ifs-long':main,'phase-ifs-long':phase};
  let requests=0;
  async function fakeFetch(url){
    if(url.endsWith('/manifest.json')){
      const m=manifests[url.split('/').at(-2)];return {ok:!!m,json:async()=>m};
    }
    requests++;
    const raw=new ArrayBuffer(16),view=new DataView(raw);
    const first=url.includes('ptype/')?500:url.includes('snowwe/')?150:300;
    [first,-first,-2147483648,0].forEach((q,i)=>view.setInt32(i*4,q,true));
    return {ok:true,arrayBuffer:async()=>raw};
  }
  const maps=new Function('fetch','zones','nativeModel',take(f,'function nativeCrop(','function cancelFrame(')+';return {loadCatalog,fetchLead,composeRunTimeline}')(fakeFetch,{france:grid},{ifs:{res:.1}});
  const signal=new AbortController().signal,loadRain=()=>maps.loadCatalog('ifs','france','rain',signal);
  const map=await loadRain();
  assert(map.frames.length===360&&map.frames.every((r,i)=>r.h===i+1),'IFS slider skipped hours');
  assert([10,11,12,72,78,156].every(h=>map.frames[h-1].missing)&&map.frames[12].path===leadPath(run,'rain',15),'Wrong or overlapping IFS interval');
  assert(map.frames[143].divisor===3&&map.frames[144].divisor===6&&map.frames[149].path===leadPath(run,'rain',150),'IFS 3 h to 6 h transition');
  const gap=await maps.fetchLead(map,11,signal);
  assert(gap[0].every(v=>v===null)&&requests===0&&!map.frames[11].phaseLead,'Missing lead fetched or replaced');
  const [total,we,ptype]=await maps.fetchLead(map,2,signal);
  assert(JSON.stringify(total)==='[1,0,null,null]'&&we[0]===.5&&ptype[0]===5&&ptype[2]===null,'Missing cells, dry values or phase codes changed');
  assert(!map.frames[8].snowLead&&!map.frames[8].phaseLead,'Mismatched snow duration or precipitation type');
  phase.run=run-43200;
  assert(!(await loadRain()).frames[2].phaseLead,'Stale phase run');
  phase.run=run;phase.zones.france.grid={...grid,nx:3};
  assert(!(await loadRain()).frames[2].phaseLead,'Mismatched phase grid');
  manifests['runs-ifs-short']=catalog(run+21600,{rain:entry('rain',[[3,3],[90,3]],run+21600)});
  const combined=await loadRain();
  assert(combined.frames[89].h===90&&combined.frames[90].extension&&combined.frames[90].h===97&&combined.frames.length===354,'Short to long run handoff');
  assert(maps.composeRunTimeline([main],'gfs','france','rain').rows.length===6,'Unexpected non-IFS padding');
  const parse=new Function(take(a,'function parseArchiveRow(','function archiveUrl(')+';return parseArchiveRow')();
  assert(JSON.stringify(parse({hourly:{time:[3600,7200],precipitation:[0,2]}},'precipitation','era5',[0,3600,7200],1))==='[null,0,2]','Archive missing data regression');
  const phases=new Function(take(f,'const POINT_MODEL=','async function loadLocalWeather(')+take(f,'const dayMetrics=','function openDay(')+';return {pointPhase,pointPhaseCode,phaseReadout,buildPointForecast,dayChart}')();
  const members={};for(let i=0;i<51;i++){let k=i?'_member'+String(i).padStart(2,'0'):'';members['precipitation'+k]=[2,2,2,2];members['snowfall_water_equivalent'+k]=[2,0,1,null];}
  const split=[0,1,2,3].map(i=>phases.pointPhase(members,i));
  assert(JSON.stringify(split.map(p=>phases.pointPhaseCode(61,p.rain,p.snow,p.unknown)))==='[75,65,100,101]','Rain/snow classification regression');
  assert(split.every(p=>Math.abs(p.rain+p.snow+p.unknown-2)<1e-8),'Precipitation conservation regression');
  assert(phases.phaseReadout(0,0,2)==='Type inconnu 2 mm'&&phases.phaseReadout(null,null,null)==='Type non disponible','Missing phase displayed as dry');
  const local={time:Array.from({length:25},(_,i)=>new Date((run+3600*i)*1000).toISOString().slice(0,16))};
  for(let i=0;i<51;i++){
    const k=i?'_member'+String(i).padStart(2,'0'):'';
    local['temperature_2m'+k]=Array(25).fill(1);
    local['precipitation'+k]=Array(25).fill(0);
    local['precipitation'+k][2]=null;local['precipitation'+k][3]=2;
  }
  local.weather_code=Array(25).fill(61);
  const point=phases.buildPointForecast({hourly:local},{lat:44,lon:7});
  assert(JSON.stringify(point.hourly.precipitation.slice(0,3))==='[0,null,2]'&&point.hourly.precipitation_probability[1]===null,'Missing local amount or risk');
  assert(point.hourly.weather_code[1]===null&&point.hourly.weather_code[2]===101&&point.daily.weather_code[0]===null&&point.daily.precipitation_probability_day[0]===null,'Incomplete local day or missing phase');
  assert(phases.dayChart([0,null,2],'precipitation').includes('>—</text>'),'Missing chart marker');
  const altitude=new Function(take(f,'function localPointAtAltitude(','function syncAltitudeMenu(')+';return {localPointAtAltitude,localPointKey}')();
  const station={id:'auron',elevation:1600,reference:'Village',levels:[1600,1800,2000,2200,2450]};
  const low=altitude.localPointAtAltitude(station),high=altitude.localPointAtAltitude(station,'2200'),native=altitude.localPointAtAltitude(station,'native'),invalid=altitude.localPointAtAltitude(station,'3000');
  assert(low.elevation===1600&&high.elevation===2200&&native.altitudeMode==='native'&&native.elevation===undefined&&invalid.elevation===1600,'Station altitude regression');
  assert(new Set([low,high,native].map(altitude.localPointKey)).size===3,'Altitude cache isolation regression');
  assert(altitude.localPointAtAltitude({id:'nice'}).altitudeMode==='auto','Automatic elevation regression');
  return 'Frontend checks passed: assets, syntax, HTML IDs, Paris day picker, legend, snow mask, Nice crop, IFS intervals, phase, local totals, altitude, webcams, ski reports, daily AROME summary and archives.';
}
console.log(await validateFrontend(files));

// Validate the published inputs and the interpolation actually used by the viewer.
async function validateTerrain() {
  function check(ok,msg) {if(!ok) throw Error(msg);}
  const read=p=>readFileSync(resolve(root,p));
  const html=read('pistes.html').toString();
  const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
  check(new Set(ids).size===ids.length,'Duplicate IDs on terrain page');
  check(files['assets/stations.js'].includes('pistes.html?station=')&&html.includes('assets/pistes.js?v='),'Missing ski links');
  const legends=html.slice(html.indexOf('id="summary"'),html.indexOf('id="connection"'));
  check(legends.includes('id="grades"')&&legends.includes('id="states"')&&
    !legends.includes(' hidden')&&['novice','easy','intermediate','advanced','lift'].every(level=>legends.includes('data-grade="'+level+'"')),
    'Difficulty and opening filters should be visible together');
  const {domain,projector,distance}=await import('data:text/javascript;base64,'+read('assets/domain.js').toString('base64'));
  const cams=new Function(files['assets/stations.js']+';return stationWebcams()')();
  for (const [id,station] of cams) {
    const base='assets/ski/'+id;
    const data=JSON.parse(read(base+'.json'));
    const img=read(base+'.webp');
    check(img.toString('ascii',8,12)==='WEBP'&&img.readUInt32LE(4)+8===img.length,'Incomplete terrain texture '+id);
    const bytes=read(base+'.bin');
    const area=domain(data,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
    const {t,halfWidth,routes,cameras,height}=area;
    check(data.name===id && html.includes('value="'+id+'"'),'Incorrect station '+id);
    check(cameras.length===station.views.length,'Incorrect camera count '+id);
    check(routes.some(r=>r.lift)&&routes.some(r=>!r.lift),'Missing trails or lifts '+id);
    check(routes.every(r=>r.length>0&&r.high>=r.low&&r.points.length>=2),'Invalid route '+id);
    const coords=[...cameras,...routes.flatMap(r=>r.points)];
    check(coords.every(([x,y,z])=>Math.abs(x)<halfWidth&&Math.abs(y)<halfWidth&&z>500&&z<3300),'Coordinates outside terrain '+id);
    check(height(-halfWidth,halfWidth)===t.z[0]&&height(halfWidth,-halfWidth)===t.z.at(-1),'DEM orientation '+id);
    const mid=Math.floor(t.z.length/2);
    check(height(t.step/2,-t.step/2)===(t.z[mid]+t.z[mid+t.n+1])/2,'DEM diagonal '+id);
    const line=area.contour(Math.round(height(0,0)));
    check(line.length&&line.flat().every(([x,y,z])=>Math.abs(height(x,y)-z)<.001)&&!area.contour(null).length,'Wrong snow contour '+id);
  }
  const project=projector({cx:0,cy:0,cz:0,width:400,height:500,eye:1000,angle:0,tilt:Math.PI/4,scale:2});
  const [x,y]=project([15,10,10]);
  check(x===230&&Math.abs(y-250+20*Math.SQRT2)<1e-6&&distance(3,5,[0,0],[6,0])===5,'Camera or hit test');
  console.log('Terrain checks passed: station links, relief, textures, ski trails, lifts, camera positions, snowline and projection.');
}
await validateTerrain();

async function validateOpenings(){
  const {decodeReport}=await import('data:text/javascript;base64,'+readFileSync(resolve(root,'assets/openings.js')).toString('base64'));
  const check=(ok,message)=>{if (!ok) throw Error(message)};
  const now=Date.parse('2026-12-23T09:00:00Z'), until=now+5*3600000;
  const ids=new Set(['10','20','30']);
  const plan={station:'auron',forecastDate:'2026-12-23',byId:{
    10:{state:'scheduled',until},20:{state:'planned_closed',until},30:{state:'opened',until},40:{state:'scheduled',until}
  }};
  const decode=(r,id=r.station,t=now)=>decodeReport(r,id,ids,t);
  let result=decode(plan);
  check(result.values.size===2&&result.values.get('10').dotted&&result.values.get('20').state==='planned_closed','Wrong forecast statuses');
  check(!decode(plan,'colmiane').values.size&&!decode(plan,'auron',until).values.size,'Wrong station or expired');
  check(!decode({...plan,forecastDate:'2026-12-22'}).values.size,'Old forecast');
  const partial={...plan,station:'colmiane',byId:{10:{state:'scheduled',section:'haut',until}}};
  check(decode(partial).values.get('10').state==='partial','Upper part not distinguished');
  const live={station:'isola2000',bulletinAt:new Date(now).toISOString(),byId:{10:{state:'closed',until},20:{state:'on_hold',until:now}}};
  check(decode(live).values.size===1&&decode(live).values.get('10').state==='closed','Invalid detailed report');
  check(!decode(live,live.station,now+900000).values.size&&!decode(live,live.station,now-1).values.size,'Old or future Isola data');
  const combo={...live,forecast:{...plan,station:'isola2000'}};
  check(decode(combo).values.size===1&&decode(combo).values.get('10').state==='closed'&&decode(combo,live.station,now+900000).values.get('10').dotted,'Observation and plan mixed');
  const latest={...live,station:'praloup',source:'LiftRadar'};
  check(decode(latest,'praloup',now+3600000).values.size&&!decode(latest,'praloup',now+7200000).values.size,'LiftRadar expiry');
  check(!decode(latest).link&&decode({...latest,station:'lafoux',link:{state:'opened',until}}).link.state==='opened','Incorrect liaison');
  check(!decode({...live,station:'lafoux',source:'LiftRadar'},'lafoux',now+900000).values.size,'Incorrect freshness threshold');
  console.log('Ski opening checks passed: dates, forecasts, closures, partial runs, link and expiry.');
}
await validateOpenings();
