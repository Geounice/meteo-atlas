import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve,dirname } from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const paths=['index.html','archives-v42.html','assets/forecast.css','assets/forecast.js','assets/archives.css','assets/archives.js'];
const files=Object.fromEntries(paths.map(p=>[p,readFileSync(resolve(root,p),'utf8')]));
function validateFrontend(files) {
  function assert(ok,message) { if(!ok) throw new Error(message); }
  function take(js,start,end) {
    const a=js.indexOf(start), b=js.indexOf(end,a+start.length);
    assert(a>=0&&b>a,'Missing test function: '+start);
    return js.slice(a,b);
  }
  for(const [page,mode] of [['index.html','forecast'],['archives-v42.html','archives']]) {
    const html=files[page], css=files['assets/'+mode+'.css'], js=files['assets/'+mode+'.js'];
    assert(html.includes('href="assets/'+mode+'.css?v='),'Missing stylesheet '+page);
    assert(html.includes('src="assets/'+mode+'.js?v='),'Missing script '+page);
    assert(!/<style>|<script>/.test(html),'Unexpected inline code '+page);
    assert(css.length>1000,'Empty CSS '+page);
    new Function(js);
    const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
    assert(new Set(ids).size===ids.length,'Duplicate HTML IDs '+page);
  }
  const f=files['assets/forecast.js'],a=files['assets/archives.js'];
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
  const parse=new Function(take(a,'function parseArchiveRow(','function archiveUrl(')+';return parseArchiveRow')();
  assert(JSON.stringify(parse({hourly:{time:[3600,7200],precipitation:[0,2]}},'precipitation','era5',[0,3600,7200],1))==='[null,0,2]','Archive missing data regression');
  const phases=new Function(take(f,'function memberKeys(','function average(')+';return {pointPhase,pointPhaseCode}')();
  const members={};for(let i=0;i<51;i++){let k=i?'_member'+String(i).padStart(2,'0'):'';members['precipitation'+k]=[2,2,2,2];members['snowfall_water_equivalent'+k]=[2,0,1,null];}
  const split=[0,1,2,3].map(i=>phases.pointPhase(members,i));
  assert(JSON.stringify(split.map(p=>phases.pointPhaseCode(61,p.rain,p.snow,p.unknown)))==='[75,65,100,101]','Rain/snow classification regression');
  assert(split.every(p=>Math.abs(p.rain+p.snow+p.unknown-2)<1e-8),'Precipitation conservation regression');
  const altitude=new Function(take(f,'function localPointAtAltitude(','function syncAltitudeMenu(')+';return {localPointAtAltitude,localPointKey}')();
  const station={id:'auron',elevation:1600,reference:'Village',levels:[1600,1800,2000,2200,2450]};
  const low=altitude.localPointAtAltitude(station),high=altitude.localPointAtAltitude(station,'2200'),native=altitude.localPointAtAltitude(station,'native'),invalid=altitude.localPointAtAltitude(station,'3000');
  assert(low.elevation===1600&&high.elevation===2200&&native.altitudeMode==='native'&&native.elevation===undefined&&invalid.elevation===1600,'Station altitude regression');
  assert(new Set([low,high,native].map(altitude.localPointKey)).size===3,'Altitude cache isolation regression');
  assert(altitude.localPointAtAltitude({id:'nice'}).altitudeMode==='auto','Automatic elevation regression');
  return 'Frontend checks passed: asset links, syntax, HTML IDs, snow mask and hatching, Nice crop, time intervals, archive values.';
}
console.log(validateFrontend(files));
