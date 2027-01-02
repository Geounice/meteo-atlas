
document.addEventListener('DOMContentLoaded',()=>{
const $=id=>document.getElementById(id);


// ── 01 · Configuration des domaines, modèles et palettes ──
const EUROPE_LEGACY=[36,-16,61,29],EUROPE_ATLANTIC=[28,-65,72,48];
const zones={europe:{b:EUROPE_LEGACY.slice(),nx:13,ny:10},france:{b:[40,-7,53,13],nx:13,ny:10},nice:{b:[43.3,6.35,44.55,8.05],nx:15,ny:12}};
const models={arpege:{name:'ARPEGE Europe',id:'meteofrance_arpege_europe',hours:96,detail:'Météo-France · 0,1°'},arome:{name:'AROME 2,5 km',id:'meteofrance_arome_france',hours:48,detail:'Météo-France · grille 0,025°'},hd:{name:'AROME HD',id:'meteofrance_arome_france_hd',hours:48,detail:'Météo-France · grille 0,01°'},ifs:{name:'ECMWF IFS',id:'ecmwf_ifs',hours:240,detail:'ECMWF · grille publique 0,1°'},gfs:{name:'GFS',id:'gfs_global',hours:384,detail:'NOAA · global'}};
const temp=[[-24,"#480045"],[-22,"#74006d"],[-20,"#b000a9"],[-18,"#a23d9d"],[-16,"#72005a"],[-14,"#2c3363"],[-12,"#003392"],[-10,"#001bd7"],[-8,"#0000ff"],[-6,"#0046ff"],[-4,"#009fff"],[-2,"#37d4ff"],[0,"#7affff"],[2,"#64ffc3"],[4,"#65ff88"],[6,"#65ff00"],[8,"#b8ff00"],[10,"#e4ff00"],[12,"#ffff00"],[14,"#ffff86"],[16,"#ffe34b"],[18,"#ffc500"],[20,"#ff9900"],[22,"#ff6500"],[24,"#ff4d00"],[26,"#ff2600"],[28,"#ff0000"],[30,"#d50000"],[32,"#a50000"],[34,"#740000"],[36,"#78005e"],[38,"#ab0098"],[40,"#df00d6"],[42,"#ff00f5"],[44,"#ff51ff"],[46,"#ff99ff"],[48,"#ff99ff"]];
const fields={z500:{name:'500 hPa + pression mer',vars:['geopotential_height_500hPa','pressure_msl','temperature_500hPa'],unit:'dam',factor:.1,palette:[[496,"#001040"],[500,"#003366"],[504,"#003399"],[508,"#0000cc"],[512,"#0000ff"],[516,"#0033ff"],[520,"#0099ff"],[524,"#33ccff"],[528,"#66ffff"],[532,"#66ff99"],[536,"#66ff66"],[540,"#66ff00"],[544,"#bffa0e"],[548,"#ffff09"],[552,"#ffff84"],[556,"#fde851"],[560,"#ffcc00"],[564,"#ff9900"],[568,"#ff6900"],[572,"#ff4d33"],[576,"#ff3000"],[580,"#ff0000"],[584,"#cc0000"],[588,"#990000"],[592,"#6c0000"],[596,"#4f0000"],[600,"#000000"],[604,"#000000"]],classStep:4,discrete:true,alt:true},t850:{name:'Température 850 hPa',vars:['temperature_850hPa'],unit:'°C',palette:temp,classStep:2,discrete:true,alt:true},t2:{name:'Température à 2 m',vars:['temperature_2m'],unit:'°C',palette:temp,classStep:2,discrete:true},pressure:{name:'Pression au niveau mer',vars:['pressure_msl'],unit:'hPa',palette:[[970,'#5049aa'],[990,'#5394e0'],[1010,'#b3dfe4'],[1030,'#e9c477'],[1050,'#b9515c']]},rain:{name:'Précipitations · 1 h',vars:['precipitation'],unit:'mm',palette:[[0,"#ffffff"],[0.1,"#9be5fa"],[0.2,"#35c8f2"],[0.5,"#009ef5"],[1,"#00fa9a"],[2,"#30c86d"],[3,"#6bcb2e"],[4,"#83f700"],[5,"#acfa10"],[6,"#a6c837"],[7,"#d4eb24"],[8,"#be9800"],[9,"#ffa000"],[10,"#ff9b72"],[15,"#d2a49d"],[20,"#c96935"],[25,"#b83031"],[30,"#ff0000"],[40,"#bd0000"],[50,"#780000"],[60,"#83005d"],[70,"#a60087"],[100,"#df00d7"],[200,"#f500ff"]],thresholds:true},cloud:{name:'Couverture nuageuse',vars:['cloud_cover'],unit:'%',palette:[[0,'#b0d7e6'],[25,'#d5e0e6'],[50,'#abb8ca'],[75,'#8793ae'],[100,'#4b536d']]},gust:{name:'Rafales à 10 m',vars:['wind_gusts_10m'],unit:'km/h',palette:[[0,"#ffffff"],[5,"#b8e9f8"],[10,"#80d9f4"],[15,"#3bc8fa"],[20,"#00b2f3"],[25,"#009ef2"],[30,"#00f8ab"],[35,"#39cd71"],[40,"#72cc31"],[45,"#a0f42a"],[50,"#bbfa15"],[55,"#e1fa22"],[60,"#f3df00"],[65,"#c19a00"],[70,"#ffb400"],[75,"#ff9f70"],[80,"#d9a8a0"],[85,"#c86940"],[90,"#b62b30"],[100,"#ff1313"],[110,"#d90000"],[120,"#a00000"],[130,"#7e004d"],[140,"#a9008e"],[150,"#c000d5"],[160,"#ed00f2"],[180,"#ff72ff"],[200,"#ffb1ff"],[220,"#ffcfff"],[240,"#fff0ff"]],thresholds:true},snow:{name:'Neige · 1 h',vars:['snowfall'],unit:'cm',palette:[[0,'#dbe6ea'],[.1,'#b6e4f2'],[1,'#7abce7'],[3,'#527bd3'],[6,'#6852b8'],[12,'#963d9d']]},cape:{name:'CAPE',vars:['cape'],unit:'J/kg',palette:[[0,'#e1eee9'],[250,'#a7d7a1'],[500,'#e2d873'],[1000,'#efae58'],[2000,'#df6353'],[3500,'#8c399b']]}};
const cloudPalette=[[0,'#172a43'],[10,'#3b5068'],[25,'#687c92'],[50,'#abb8c4'],[75,'#d9e0e6'],[90,'#eef2f4'],[100,'#ffffff']];
fields.cloud.palette=cloudPalette;fields.cloud.thresholds=true;
for(let [k,name] of [['lowcloud','Nuages bas'],['midcloud','Nuages moyens'],['highcloud','Nuages élevés']])fields[k]={name,vars:[],unit:'%',palette:cloudPalette,thresholds:true};
fields.liquid={...fields.rain,name:'Pluie liquide',vars:[]};
fields.snowwe={name:'Neige · équivalent en eau',vars:[],unit:'mm',palette:[[0,'#ffffff'],[.1,'#c7e9f8'],[.5,'#9cc8f4'],[1,'#7aa6ef'],[2,'#587ad8'],[5,'#6855bc'],[10,'#963d9d'],[20,'#641a78'],[40,'#42134f']],thresholds:true};
fields.wind={...fields.gust,name:'Vent moyen à 10 m',vars:[]};
fields.surfacepressure={...fields.pressure,name:'Pression de surface',vars:[]};
const t850colors=["#dedede","#b8b8b8","#999999","#878787","#a16ba0","#a900a9","#64006a","#53004c","#2d314f","#003392","#001ecb","#0000ff","#0056ff","#009fff","#32cbff","#75ffff","#6effc4","#64ff85","#66ff00","#b8ff00","#dfff00","#ffff00","#ffff83","#ffe34b","#ffc500","#ff9900","#ff6500","#ff4d00","#ff2600","#ff0000","#d50000","#a50000","#740000","#480000","#000000"];
fields.t850.palette=t850colors.map((c,i)=>[-34+i*2,c]);fields.t850.classStep=2;fields.t850.discrete=true;
const europeRain=[[0,"#ffffff"],[.1,"#a8e7f8"],[.2,"#54cff7"],[.5,"#00acff"],[1,"#0095f8"],[2,"#00f9a2"],[5,"#35ce6b"],[10,"#6dcf32"],[15,"#a7f21b"],[20,"#c1f721"],[25,"#eadb00"],[30,"#bc9800"],[35,"#ffa000"],[40,"#ff9b72"],[45,"#d1a09a"],[50,"#bf603b"],[55,"#b3212b"]];
const regularRain=fields.rain.palette,regionalZ500=fields.z500.palette,europeZ500=[[492,"#35002f"],[496,"#65005c"],[500,"#93008a"],[504,"#ad379f"],[508,"#633466"],[512,"#29345a"],[516,"#003399"],[520,"#0000ff"],[524,"#0066ff"],[528,"#00aaff"],[532,"#4be7ff"],[536,"#66ffff"],[540,"#66ffb3"],[544,"#66ff66"],[548,"#99ff00"],[552,"#e6ff00"],[556,"#ffff80"],[560,"#ffdf51"],[564,"#ffb000"],[568,"#ff8800"],[572,"#ff5500"],[576,"#ff3000"],[580,"#ff1500"],[584,"#dd0000"],[588,"#b00000"],[592,"#800000"],[596,"#560000"],[600,"#2c0000"],[604,"#150000"],[608,"#000000"],[612,"#000000"]];
const originalSnowPalette=fields.snow.palette;
function selectPalettes(){fields.rain.palette=zone==='europe'?europeRain:regularRain;fields.z500.palette=zone==='europe'?europeZ500:regionalZ500;fields.snow.palette=model==='ifs'?[[0,'#ffffff'],[.1,'#c7e9f8'],[.5,'#9cc8f4'],[1,'#7aa6ef'],[2,'#587ad8'],[3,'#6855bc'],[5,'#963d9d'],[10,'#641a78'],[20,'#42134f']]:originalSnowPalette;fields.snow.thresholds=model==='ifs';fields.snow.name=model==='ifs'?'Neige fraîche estimée · 1 h':'Neige · 1 h';fields.rain.name=model==='ifs'?'Précipitations · 1 h + neige':'Précipitations · 1 h'}
// Les champs IFS absents des fichiers publics sont proposés par le secours ponctuel.
const ifsApiFields={lowcloud:'cloud_cover_low',midcloud:'cloud_cover_mid',highcloud:'cloud_cover_high',surfacepressure:'surface_pressure',liquid:'rain'};
const nativeOnly=new Set(['liquid','snowwe','lowcloud','midcloud','highcloud','wind','surfacepressure']);
const nativeModel={arpege:{source:'Météo-France ARPEGE',res:.1,zones:['france','europe']},ifs:{source:'ECMWF IFS',res:.1,zones:['france','europe','nice']},arome:{source:'Météo-France AROME',res:.025,zones:['nice']},hd:{source:'Météo-France AROME HD',res:.01,zones:['nice']}};

// ── 02 · Sources GRIB et état des prévisions ──
async function readJsonResponse(resp){if(!resp.ok)throw Error('GRIB non publié');let buf=await resp.arrayBuffer(),bytes=new Uint8Array(buf);if(bytes[0]===31&&bytes[1]===139){if(typeof DecompressionStream==='undefined')throw Error('Navigateur sans décompression gzip');let stream=new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));return JSON.parse(await new Response(stream).text())}return JSON.parse(new TextDecoder().decode(buf))}
async function fetchNative(url,signal,compressed=false){signal=deadline(signal);if(compressed){let g=await fetch(url+'.gz',{signal,cache:'no-cache'});if(g.ok)return readJsonResponse(g)}let r=await fetch(url,{signal,cache:'no-cache'});return readJsonResponse(r)}
function nativeUrl(m,z,f){return 'https://raw.githubusercontent.com/Geounice/meteo-atlas/native-'+m+'/'+m+'-'+z+'-'+f+'.json'}
let localOnly=location.hash==='#local';
let zone='france',model='gfs',field='z500',dataset=null,timer=null,seq=0,controller=null,cache=new Map();

// ── 03 · Projections et géographie ──
// Spherical Lambert conformal conic, standard parallels 44 and 49 N.
const RAD=Math.PI/180,R=6371;
const lcc=(()=>{let p=44*RAD,q=49*RAD,t=v=>Math.tan(Math.PI/4+v/2),n=Math.log(Math.cos(p)/Math.cos(q))/Math.log(t(q)/t(p)),F=Math.cos(p)*Math.pow(t(p),n)/n,r0=R*F/Math.pow(t(46.5*RAD),n);return {forward(lat,lon){let r=R*F/Math.pow(t(lat*RAD),n),a=n*(lon-3)*RAD;return [r*Math.sin(a),r0-r*Math.cos(a)]},inverse(x,y){let v=r0-y,r=Math.hypot(x,v),a=Math.atan2(x,v);return [(2*Math.atan(Math.pow(R*F/r,1/n))-Math.PI/2)/RAD,3+a/n/RAD]}}})();
let localView=null,communes=null,communePoints=[],communesLoading=false;
function viewFor(which){if(which==='france')return {box:[-660,-630,660,630],forward:lcc.forward,inverse:lcc.inverse};let b=which==='europe'&&zones.europe.b[1]<=-32?EUROPE_ATLANTIC:zones[which].b;return {box:which==='nice'&&localView?localView.slice():[b[1]*RAD,merc(b[0]),b[3]*RAD,merc(b[2])],forward:(lat,lon)=>[lon*RAD,merc(lat)],inverse:(x,y)=>[inv(y),x/RAD]}}
function screenPoint(view,lat,lon,w,h){let [x,y]=view.forward(lat,lon),b=view.box;return [(x-b[0])/(b[2]-b[0])*w,(b[3]-y)/(b[3]-b[1])*h]}
function geoPoint(view,x,y,w,h){let b=view.box;return view.inverse(b[0]+x/w*(b[2]-b[0]),b[3]-y/h*(b[3]-b[1]))}
let view=null,countries=null,departments=null,geoPaths=new Map(),pixelGrid=null;
const cityData={europe:[['Paris',48.86,2.35],['Londres',51.51,-.13],['Madrid',40.42,-3.7],['Rome',41.9,12.5],['Berlin',52.52,13.4],['Oslo',59.91,10.75],['Nice',43.7,7.27],['Reykjavík',64.15,-21.94],['Tórshavn',62.01,-6.77],['Ponta Delgada',37.74,-25.67],['Nuuk',64.18,-51.72],['Lisbonne',38.72,-9.14],['Helsinki',60.17,24.94]],france:[['Paris',48.86,2.35],['Lille',50.63,3.06],['Brest',48.39,-4.49],['Bordeaux',44.84,-.58],['Toulouse',43.6,1.44],['Lyon',45.76,4.84],['Marseille',43.3,5.37],['Nice',43.7,7.27],['Strasbourg',48.58,7.75],['Ajaccio',41.92,8.74]],nice:[['Nice',43.7,7.27],['Cannes',43.55,7.02],['Grasse',43.66,6.92],['Menton',43.78,7.5],['Saint-Martin-Vésubie',44.07,7.25],['Isola',44.19,7.05],['Breil-sur-Roya',43.94,7.51]]};

function pathList(data){let lines=[];if(!data)return lines;for(let f of data.features||[]){let g=f.geometry;if(!g)continue;if(g.type==='Polygon')lines.push(...g.coordinates);else if(g.type==='MultiPolygon')for(let p of g.coordinates)lines.push(...p);else if(g.type==='LineString')lines.push(g.coordinates);else if(g.type==='MultiLineString')lines.push(...g.coordinates)}return lines}
const ringCache=new WeakMap();function indexedRings(data){if(!data)return [];if(ringCache.has(data))return ringCache.get(data);let rings=pathList(data).map(ring=>{let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;for(let p of ring){west=Math.min(west,p[0]);east=Math.max(east,p[0]);south=Math.min(south,p[1]);north=Math.max(north,p[1])}return {ring,west,east,south,north}});ringCache.set(data,rings);return rings}
function projectedLines(data,kind,w,h){let k=zone+'/'+view.box.join(',')+'/'+kind+'/'+w+'/'+h;if(geoPaths.has(k))return geoPaths.get(k);let result=[],b=zone==='europe'&&zones.europe.b[1]<=-32?EUROPE_ATLANTIC:zones[zone].b;if(zone==='nice'){let sw=geoPoint(view,0,h,w,h),ne=geoPoint(view,w,0,w,h);b=[sw[0],sw[1],ne[0],ne[1]]}let margin=zone==='nice'?.02:1;for(let {ring,west,east,south,north} of indexedRings(data)){if(east<b[1]-margin||west>b[3]+margin||north<b[0]-margin||south>b[2]+margin)continue;let line=[];for(let i=0;i<ring.length;i++){let p=ring[i];if(Math.abs(p[0])>100||p[1]<10||p[1]>85){if(line.length>1)result.push(line);line=[];continue}let xy=screenPoint(view,p[1],p[0],w,h);if(line.length&&Math.abs(xy[0]-line.at(-1)[0])<.25&&Math.abs(xy[1]-line.at(-1)[1])<.25&&i!==ring.length-1)continue;line.push(xy)}if(line.length>1)result.push(line)}if(geoPaths.size>18)geoPaths.clear();geoPaths.set(k,result);return result}
function cityLayout(ctx,w,h,scale){let out=[],compact=w/scale<=600;if(!$('showCities').checked&&!(zone==='nice'&&$('showCommunes').checked))return out;let size=compact?10:12;ctx.font='600 '+Math.round(size*scale)+'px sans-serif';let preferred=zone==='france'?['Paris','Lille','Brest','Bordeaux','Toulouse','Lyon','Strasbourg','Nice','Marseille','Ajaccio']:cityData[zone].map(c=>c[0]);let list=zone==='nice'&&$('showCommunes').checked&&communePoints.length?communePoints.map(c=>[c.name,c.lat,c.lon]):cityData[zone].slice().sort((a,b)=>preferred.indexOf(a[0])-preferred.indexOf(b[0]));for(let [name,lat,lon] of list){let [x,y]=screenPoint(view,lat,lon,w,h),tw=ctx.measureText(name).width;if(x<4*scale||x>w-4*scale||y<8*scale||y>h-15*scale)continue;let choices=x>w*.72?[-1,1]:[1,-1];for(let dir of choices){let lx=x+dir*5*scale,left=dir<0?lx-tw:lx,right=dir<0?lx:lx+tw;let rect={x0:Math.min(left,x-3*scale)-3*scale,x1:Math.max(right,x+3*scale)+3*scale,y0:y-(size/2+3)*scale,y1:y+(size/2+3)*scale};if(rect.x0<0||rect.x1>w||(rect.x1>w-59*scale&&(rect.y0<59*scale||zone==='nice'&&rect.y1>h-161*scale))||out.some(o=>intersects(rect,o.rect)))continue;out.push({name,x,y,lx,dir,size,rect});break}}return out}
function intersects(a,b){return a.x0<b.x1&&a.x1>b.x0&&a.y0<b.y1&&a.y1>b.y0}
function drawGeography(){if(localOnly||!view)return;let c=$('geoCanvas'),w=$('weatherCanvas').width,h=$('weatherCanvas').height;if(!w||!h)return;if(c.width!==w)c.width=w;if(c.height!==h)c.height=h;let ctx=c.getContext('2d'),scale=w/Math.max(1,$('map').clientWidth);ctx.clearRect(0,0,w,h);ctx.lineJoin='round';ctx.lineCap='round';function draw(data,kind,color,width){if(!data)return;ctx.beginPath();for(let line of projectedLines(data,kind,w,h)){ctx.moveTo(...line[0]);for(let p of line.slice(1))ctx.lineTo(...p)}ctx.strokeStyle=color;ctx.lineWidth=width*scale;ctx.stroke()}
if(zone!=='europe'&&$('showDepartments').checked)draw(departments,'dep','rgba(20,25,22,.50)',w/scale<=600?.38:.5);
if(zone==='nice'&&$('showCommunes').checked)draw(communes,'communes','rgba(25,34,41,.62)',.65);
draw(countries,'countries','#161b21',w/scale<=600?.65:.85);
for(let {name,x,y,lx,dir,size} of cityLayout(ctx,w,h,scale)){ctx.font='600 '+Math.round(size*scale)+'px sans-serif';ctx.textBaseline='middle';ctx.beginPath();ctx.arc(x,y,1.9*scale,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#263238';ctx.lineWidth=.65*scale;ctx.stroke();ctx.textAlign=dir<0?'right':'left';ctx.strokeStyle='rgba(255,255,255,.92)';ctx.lineWidth=2.3*scale;ctx.strokeText(name,lx,y);ctx.fillStyle='#17282d';ctx.fillText(name,lx,y)}
$('mapcredit').textContent=(countries?'Natural Earth':'Fond national indisponible')+(departments&&zone!=='europe'&&$('showDepartments').checked?' · IGN / France GeoJSON':'')+(zone==='france'?' · Lambert conforme':'')+(zone==='nice'&&communes&&$('showCommunes').checked?' · API Geo / IGN':'');}
function loadGeo(url,kind){fetch(url).then(r=>{if(!r.ok)throw Error(kind);return r.json()}).then(data=>{if(kind==='countries')countries=data;else departments=data;geoPaths.clear();drawGeography()}).catch(()=>{drawGeography()})}
let geographyStarted=false;
function startGeography(){
 if(geographyStarted)return;
 geographyStarted=true;
 loadGeo('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson','countries');
loadGeo('https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/departements-version-simplifiee.geojson','dep');
}
$('showCities').onchange=()=>{if(dataset)render();else drawGeography()};$('showDepartments').onchange=drawGeography;


// ── 04 · Communes, zoom et gestes tactiles ──
function localBounds(){let b=zones.nice.b;return [b[1]*RAD,merc(b[0]),b[3]*RAD,merc(b[2])]}
function clampLocal(box){let base=localBounds(),bw=base[2]-base[0],bh=base[3]-base[1],width=Math.min(bw,Math.max(bw/8,box[2]-box[0])),height=width/bw*bh,x=Math.max(base[0],Math.min(base[2]-width,box[0])),y=Math.max(base[1],Math.min(base[3]-height,box[1]));return [x,y,x+width,y+height]}
function localZoom(box,factor,ax=.5,ay=.5,bx=ax,by=ay){let w=box[2]-box[0],h=box[3]-box[1],x=box[0]+ax*w,y=box[3]-ay*h,nw=w/factor,nh=h/factor;return clampLocal([x-bx*nw,y-(1-by)*nh,x+(1-bx)*nw,y+by*nh])}
let previewBox=null,previewFrame=0,settleTimer=0,overviewKey=null;
function currentLocalBox(){return previewBox||view.box}
function transformBetween(from,to,w,h){let k=(from[2]-from[0])/(to[2]-to[0]);return {k,x:(from[0]-to[0])/(to[2]-to[0])*w,y:(to[3]-from[3])/(to[3]-to[1])*h}}
function viewKey(){return dataset?zone+'/'+model+'/'+field+'/'+dataset.fetched+'/'+$('hour').value:null}
function paintPreview(){previewFrame=0;if(!previewBox||zone!=='nice'||!view)return;let map=$('map'),w=map.clientWidth,h=map.clientHeight,t=transformBetween(view.box,previewBox,w,h),css='translate3d('+t.x+'px,'+t.y+'px,0) scale('+t.k+')';$('weatherCanvas').style.transform=css;$('geoCanvas').style.transform=css;let bg=$('localBackdrop');bg.hidden=!(overviewKey&&overviewKey===viewKey());if(!bg.hidden){let p=transformBetween(localBounds(),previewBox,w,h);bg.style.transform='translate3d('+p.x+'px,'+p.y+'px,0) scale('+p.k+')'}map.classList.add('previewing')}
function previewLocal(box){if(zone!=='nice')return;previewBox=clampLocal(box);$('mapread').hidden=true;updateLocalControls();if(!previewFrame)previewFrame=requestAnimationFrame(paintPreview)}
function resetPreview(){clearTimeout(settleTimer);settleTimer=0;if(previewFrame)cancelAnimationFrame(previewFrame);previewFrame=0;previewBox=null;for(let id of ['weatherCanvas','geoCanvas','localBackdrop'])$(id).style.transform='';$('localBackdrop').hidden=true;$('map').classList.remove('previewing')}
function finishLocal(){if(!previewBox||zone!=='nice')return;let next=previewBox.slice();resetPreview();localView=next;view=viewFor('nice');pixelGrid=null;updateLocalControls();if(dataset)render();else drawGeography()}
function queueSettle(delay=120){clearTimeout(settleTimer);settleTimer=setTimeout(()=>{settleTimer=0;if(!pointers.size)finishLocal()},delay)}
function applyLocal(box){previewLocal(box);queueSettle()}
function captureOverview(){if(zone!=='nice'||!dataset||previewBox)return;let b=localBounds();if(Math.abs(view.box[2]-view.box[0]-(b[2]-b[0]))>1e-10)return;let src=$('weatherCanvas'),dst=$('localBackdrop');dst.width=src.width;dst.height=src.height;let c=dst.getContext('2d');c.drawImage(src,0,0);c.drawImage($('geoCanvas'),0,0);overviewKey=viewKey()}

function updateLocalControls(){let on=zone==='nice';
 $('communeRow').hidden=$('communeGroup').hidden=!on;
 $('departmentRow').hidden=zone==='europe';
$('localtools').hidden=!on;$('map').classList.toggle('localzoom',on);if(!on)return;let b=localBounds(),v=previewBox||localView||b,z=(b[2]-b[0])/(v[2]-v[0]);$('zoomHome').textContent=z.toFixed(z<1.01?0:1)+'×';$('zoomOut').disabled=z<1.001;$('zoomIn').disabled=z>7.999}
let communeRetryAt=0;
function startCommuneLoad(){if(communesLoading||communes||Date.now()<communeRetryAt)return;communesLoading=true;let select=$('communeSelect');select.options[0].textContent='Chargement des communes…';
Promise.allSettled(['06','83','04'].map(async dep=>{let base='https://geo.api.gouv.fr/departements/'+dep+'/communes';let [a,b]=await Promise.all([fetch(base+'?fields=nom,code,population&format=geojson&geometry=contour'),fetch(base+'?fields=nom,code,population&format=geojson&geometry=centre')]);if(!a.ok||!b.ok)throw Error('API Geo '+dep);return {contours:await a.json(),centres:await b.json()}})).then(results=>{
let good=results.filter(x=>x.status==='fulfilled').map(x=>x.value);if(!good.length)throw Error('Communes indisponibles');
communes={type:'FeatureCollection',features:good.flatMap(x=>x.contours.features||[])};
let b=zones.nice.b;communePoints=good.flatMap(x=>x.centres.features||[]).filter(f=>f.geometry?.type==='Point').map(f=>({name:f.properties.nom,code:f.properties.code,pop:f.properties.population||0,lon:f.geometry.coordinates[0],lat:f.geometry.coordinates[1]})).filter(c=>c.lat>=b[0]&&c.lat<=b[2]&&c.lon>=b[1]&&c.lon<=b[3]).sort((a,b)=>b.pop-a.pop);
select.replaceChildren();let empty=document.createElement('option');empty.value='';empty.textContent='Aller à une commune…';select.append(empty);for(let c of [...communePoints].sort((a,b)=>a.name.localeCompare(b.name,'fr'))){let o=document.createElement('option');o.value=c.code;o.textContent=c.name;select.append(o)}
geoPaths.clear();if(zone==='nice'){if(dataset)render();else drawGeography()}
}).catch(()=>{select.options[0].textContent='Communes indisponibles — réessayer';communes=null;communeRetryAt=Date.now()+60000}).finally(()=>{communesLoading=false})}
$('showCommunes').onchange=()=>{if($('showCommunes').checked){communeRetryAt=0;startCommuneLoad()}if(dataset)render();else drawGeography()};
$('communeSelect').onchange=()=>{let c=communePoints.find(c=>c.code===$('communeSelect').value);if(!c)return;$('layersDialog').close();let b=localBounds(),w=(b[2]-b[0])/5,h=(b[3]-b[1])/5,x=c.lon*RAD,y=merc(c.lat);applyLocal([x-w/2,y-h/2,x+w/2,y+h/2])};
$('zoomIn').onclick=()=>applyLocal(localZoom(currentLocalBox(),1.5));$('zoomOut').onclick=()=>applyLocal(localZoom(currentLocalBox(),1/1.5));$('zoomHome').onclick=()=>applyLocal(localBounds());
let pointers=new Map(),gesture=null,suppressClickUntil=0;
function mapFraction(e){let b=$('map').getBoundingClientRect();return [(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height]}
function gestureInfo(){let a=[...pointers.values()];return a.length>1?{x:(a[0][0]+a[1][0])/2,y:(a[0][1]+a[1][1])/2,d:Math.hypot((a[0][0]-a[1][0])*$('map').clientWidth,(a[0][1]-a[1][1])*$('map').clientHeight)}:{x:a[0][0],y:a[0][1],d:0}}
$('map').addEventListener('pointerdown',e=>{if(zone!=='nice'||!view||pointers.size>=2)return;clearTimeout(settleTimer);settleTimer=0;pointers.set(e.pointerId,mapFraction(e));$('map').setPointerCapture(e.pointerId);gesture={start:gestureInfo(),box:currentLocalBox().slice(),moved:!!previewBox||pointers.size>1};});
$('map').addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId)||!gesture)return;pointers.set(e.pointerId,mapFraction(e));let g=gestureInfo(),a=gesture.start;gesture.moved=gesture.moved||Math.abs(g.x-a.x)+Math.abs(g.y-a.y)>.012||Math.abs(g.d-a.d)>3;if(gesture.moved)previewLocal(localZoom(gesture.box,a.d>0&&g.d>0?g.d/a.d:1,a.x,a.y,g.x,g.y))});
function finishPointer(e){if(!pointers.has(e.pointerId))return;let moved=gesture?.moved||!!previewBox;pointers.delete(e.pointerId);if(moved)suppressClickUntil=Date.now()+450;if(pointers.size){gesture={start:gestureInfo(),box:currentLocalBox().slice(),moved};return}gesture=null;if(previewBox)queueSettle(40)}
$('map').addEventListener('pointerup',finishPointer);$('map').addEventListener('pointercancel',finishPointer);$('map').addEventListener('lostpointercapture',finishPointer);
$('map').addEventListener('wheel',e=>{if(zone!=='nice'||!view)return;e.preventDefault();let [x,y]=mapFraction(e),delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?$('map').clientHeight:1),factor=Math.exp(Math.max(-.35,Math.min(.35,-delta*.0025)));previewLocal(localZoom(currentLocalBox(),factor,x,y));queueSettle(150)},{passive:false});

// ── 05 · Interface et commandes de la carte ──
function center(){resetPreview();pointers.clear();gesture=null;view=viewFor(zone);updateLocalControls();if(zone==='nice')startCommuneLoad();let b=view.box;$('map').style.aspectRatio=String((b[2]-b[0])/(b[3]-b[1]));$('forecastMapPanel').style.setProperty('--desktop-map-ratio',String((b[2]-b[0])/(b[3]-b[1])));$('mapread').hidden=true;pixelGrid=null;drawGeography();let z=zones[zone],g=z.b,dx=Math.round((g[3]-g[1])*111.2*Math.cos((g[0]+g[2])*Math.PI/360)/(z.nx-1)),dy=Math.round((g[2]-g[0])*111.2/(z.ny-1));$('gridstep').textContent='Échelle fixe · maille ~'+dx+' × '+dy+' km'}
function choices(){let valid=Object.keys(models).filter(k=>zone==='nice'?['hd','arome','ifs'].includes(k):zone==='europe'?!['arome','hd'].includes(k):true);if(!valid.includes(model))model=zone==='nice'?'hd':'gfs';$('model').innerHTML=valid.map(k=>'<option value="'+k+'">'+models[k].name+'</option>').join('');$('model').value=model;selectPalettes();let fs=Object.keys(fields).filter(k=>{if(nativeOnly.has(k))return (k==='wind'&&model==='gfs')||!!nativeModel[model]&&nativeModel[model].zones.includes(zone);if(model==='hd')return !fields[k].alt&&['t2','rain','gust','snow','cloud','cape','pressure'].includes(k);return true});if(!fs.includes(field))field='t2';$('field').innerHTML=fs.map(k=>'<option value="'+k+'">'+fields[k].name+'</option>').join('');$('field').value=field}
function pickerLabels(){
 const shortNames={
  z500:'500 hPa + sol',t850:'Temp. à 850 hPa',t2:'Température 2 m',pressure:'Pression mer',
  rain:model==='ifs'?'Précip. et neige':'Précipitations',liquid:'Pluie liquide',
  snowwe:'Neige en eau',snow:model==='ifs'?'Neige estimée':'Neige',cloud:'Nébulosité',
  lowcloud:'Nuages bas',midcloud:'Nuages moyens',highcloud:'Nuages élevés',wind:'Vent à 10 m',
  gust:'Rafales',surfacepressure:'Pression au sol'
 };
 $('fieldText').textContent=shortNames[field]||fields[field].name;
 $('modelText').textContent=({arpege:'ARPEGE',arome:'AROME',hd:'AROME HD'})[model]||models[model].name;
}
// Keep both ends of a colour scale visible, even in the narrower desktop sidebar.
function legendTicks(p,f,width){
 const last=p.length-1,lo=p[0][0],hi=p[last][0];
 const labels=p.map(([value],i)=>{
  const fraction=f.thresholds?i/p.length:(value-lo)/(hi-lo);
  const text=(f.thresholds&&i===last?'≥':'')+value.toLocaleString('fr-FR');
  return {i,fraction,text}
 });
 const step=Math.max(1,Math.ceil(last/Math.max(1,Math.floor(width/36))));
 let previous=0;
 return labels.filter(({i,fraction})=>{
  if(i===0||i===last)return true;
  if(i%step!==0||(fraction-previous)*width<31||(labels[last].fraction-fraction)*width<38)return false;
  previous=fraction;return true
 })
}
function legend(){selectPalettes();pickerLabels();$('snowOverlayKey').hidden=!(model==='ifs'&&field==='rain');if(!$('snowOverlayKey').hidden){$('snowLegendSymbol').setAttribute('hidden','');$('snowLegendText').textContent='Type de précipitations : chargement…'}const f=fields[field],p=f.palette,lo=p[0][0],hi=p.at(-1)[0];$('maptitle').textContent=f.name;$('modelnote').textContent=models[model].detail+' · chargement';$('legendtitle').textContent=field==='z500'?'Z500 (dam) · classes 4 dam · pression (blanc) 1 hPa · T500 (gris) 5 °C':f.unit+(field==='pressure'?' · isobares 1 hPa':'');const ticks=$('ticks');
 ticks.replaceChildren(...legendTicks(p,f,ticks.clientWidth||300).map(({i,fraction,text})=>{
  const label=document.createElement('span');
  label.textContent=text;label.style.left=(fraction*100)+'%';
  if(f.thresholds)label.title=i===p.length-1?text:text+' – '+p[i+1][0].toLocaleString('fr-FR');
  return label
 }));
 if(f.thresholds){let n=p.length;$('bar').style.background='linear-gradient(to right,'+p.map((a,i)=>a[1]+' '+i/n*100+'% '+(i+1)/n*100+'%').join(',')+')';return}if(f.classStep){let n=(hi-lo)/f.classStep;$('bar').style.background='linear-gradient(to right,'+Array.from({length:n},(_,i)=>'rgb('+(f.discrete?rgb(p[i][1]):color(lo+(i+.5)*f.classStep,p).slice(0,3)).join(',')+') '+i/n*100+'% '+(i+1)/n*100+'%').join(',')+')';}else $('bar').style.background='linear-gradient(to right,'+p.map(a=>a[1]+' '+((a[0]-lo)/(hi-lo)*100)+'%').join(',')+')';}
function status(message,error=false){
 const el=$('status'),loading=message.startsWith('Chargement de l’échéance');
 const api=message.startsWith('Grille API sous-échantillonnée');
 $('techStatus').textContent=message;
 el.classList.toggle('error',error);
 el.hidden=!error&&(api||message.startsWith('GRIB2 '));
 if(!el.hidden)el.textContent=loading?'Chargement de la carte…':message;
 if(api)$('modelnote').textContent='Secours Open-Meteo · grille non native';
}
function stop(){if(timer)clearInterval(timer);timer=null;$('play').setAttribute('aria-pressed','false');$('play').setAttribute('aria-label','Animer les prévisions')}
function controls(on){for(let id of ['hour','play','prev','next'])$(id).disabled=!on}
function clear(){resetPreview();pointers.clear();gesture=null;overviewKey=null;dataset=null;$('mapstamp').textContent=$('runSource').textContent='';$('offset').textContent='—';$('clockTime').textContent='—';$('clockDay').textContent='Heure de Paris';
 $('mapDays').replaceChildren();$('compactDay').replaceChildren();$('compactDay').disabled=true;$('hour').removeAttribute('aria-valuetext');$('hour').style.setProperty('--progress','0%');
$('mapread').hidden=true;let c=$('weatherCanvas');c.getContext('2d').clearRect(0,0,c.width,c.height);controls(false);for(let id of ['min','max','count','valid','utc'])$(id).textContent='—'}
const merc=lat=>Math.log(Math.tan(Math.PI/4+lat*Math.PI/360));
const inv=y=>(2*Math.atan(Math.exp(y))-Math.PI/2)*180/Math.PI;
function points(z){let a=[];for(let j=0;j<z.ny;j++)for(let i=0;i<z.nx;i++)a.push({lat:z.b[2]-(z.b[2]-z.b[0])*j/(z.ny-1),lon:z.b[1]+(z.b[3]-z.b[1])*i/(z.nx-1)});return a}
function nativeCrop(raw,b){let g=raw.grid,dx=(g.b[3]-g.b[1])/(g.nx-1),dy=(g.b[2]-g.b[0])/(g.ny-1),i0=Math.max(0,Math.floor((b[1]-g.b[1])/dx+1e-8)),i1=Math.min(g.nx-1,Math.ceil((b[3]-g.b[1])/dx-1e-8)),j0=Math.max(0,Math.floor((g.b[2]-b[2])/dy+1e-8)),j1=Math.min(g.ny-1,Math.ceil((g.b[2]-b[0])/dy-1e-8));let fields={};for(let [k,series] of Object.entries(raw.fields))fields[k]=series.map(arr=>{if(!arr)return null;let out=[];for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)out.push(arr[j*g.nx+i]);return out});return {...raw,grid:{b:[g.b[2]-j1*dy,g.b[1]+i0*dx,g.b[2]-j0*dy,g.b[1]+i1*dx],nx:i1-i0+1,ny:j1-j0+1},fields}}
function covers(g,b){return g.b[0]<=b[0]+1e-6&&g.b[1]<=b[1]+1e-6&&g.b[2]>=b[2]-1e-6&&g.b[3]>=b[3]-1e-6}

// ── 06 · Catalogues, échéances et récupération des données ──
const RUN_ROOT='https://raw.githubusercontent.com/Geounice/meteo-atlas/';
let frameController=null,frameSerial=0,mapRetryAt=0;
function deadline(signal,ms=20000){
 return AbortSignal.any&&AbortSignal.timeout?AbortSignal.any([signal,AbortSignal.timeout(ms)]):signal;
}
const indexCache=new Map();
async function backupIndex(branch,signal,force){
 const cached=indexCache.get(branch);
 if(!force&&cached&&Date.now()<cached.until)return cached.meta;
 let meta=null;
 try{
  meta=await fetchNative(RUN_ROOT+branch+'/publication.json',deadline(signal,1800));
 }catch(e){if(signal.aborted)throw e}
 indexCache.set(branch,{meta,until:Date.now()+(meta?300000:60000)});
 return meta;
}
// Un changement de paramètre peut réutiliser le même catalogue. Une échéance
// disparue force son renouvellement, sauf pendant le délai imposé par un 429.
const recentManifests=new Map(),manifestRetry=new Map();
async function readManifest(base,signal,reload,phase=false){
 const now=Date.now(),cached=recentManifests.get(base);
 if(now<manifestRetry.get(base))return null;
 if(!reload&&cached&&now<cached.until)return cached.data;
 recentManifests.delete(base);
 const path='manifest.json'+(reload?'?refresh='+Math.floor(now/60000):'');
 const response=await fetch(base+path,{signal:deadline(signal,phase?4500:20000),cache:reload?'reload':'no-cache'});
 if(signal.aborted)return null;
 if(response.status===429){
  const retry=response.headers?.get('Retry-After'),at=Date.now();
  const until=/^\d+$/.test(retry)?at+Number(retry)*1000:Date.parse(retry);
  manifestRetry.set(base,Number.isFinite(until)&&until>at?until:at+60000);
 }
 if(!response.ok)return null;
 const data=await response.json();
 if(!phase&&!signal.aborted&&data?.version===1&&data.zones)
  recentManifests.set(base,{data,until:Date.now()+30000});
 return data;
}
function matchesGrid(g,b,res){
 if(!g||!Number.isInteger(g.nx)||!Number.isInteger(g.ny)||g.nx<2||g.ny<2||
    !Array.isArray(g.b)||g.b.length!==4||!g.b.every(Number.isFinite)||!covers(g,b))return false;
 return Math.abs((g.b[3]-g.b[1])/(g.nx-1)-res)<1e-6&&Math.abs((g.b[2]-g.b[0])/(g.ny-1)-res)<1e-6;
}
function sameGrid(a,b){
 return Array.isArray(a?.b)&&Array.isArray(b?.b)&&a.nx===b.nx&&a.ny===b.ny&&
  a.b.length===4&&b.b.length===4&&a.b.every((v,i)=>Number.isFinite(v)&&v===b.b[i]);
}
function fieldKeys(f){return f==='z500'?['z500','pressure','t500']:f==='wind'?['wind','u10','v10']:[f]}
function validEntry(c,z,f){
 const entry=c.zones?.[z]?.fields?.[f],seen=new Set();
 if(!Array.isArray(entry?.leads)||!entry.leads.length||JSON.stringify(entry.keys)!==JSON.stringify(fieldKeys(f)))return false;
 let last=-1;
 const end=c.model==='ifs'?([6,18].includes(new Date(c.run*1000).getUTCHours())?90:360):
  ({hd:51,arome:51,arpege:102,gfs:384})[c.model];
 return entry.leads.every(l=>{
  if(!Number.isInteger(l?.h)||l.h<0||l.h>end||seen.has(l.h)||l.path!==c.run+'/'+z+'/'+f+'/'+String(l.h).padStart(3,'0')+'.bin.gz')return false;
  seen.add(l.h);
  if(['rain','snowwe','liquid'].includes(f)&&c.model!=='ifs'){
   if(!Number.isInteger(l.hours)||l.hours<=0||l.hours>l.h||l.h-l.hours<last)return false;
   last=l.h;
  }
  return true;
 });
}
function freshRun(run,limit){
 const age=Date.now()/1000-run;
 return Number.isInteger(run)&&run%3600===0&&age>=0&&age<=limit*3600;
}
function composeRunTimeline(catalogs,model,zone,field){
 let valid=catalogs.filter(c=>c&&c.zones?.[zone]?.fields?.[field]?.leads?.length).sort((a,b)=>b.run-a.run);
 if(!valid.length)return null;
 // Keep missing IFS intervals on the slider, without spreading a longer
 // accumulation across a gap or substituting a lead from a different run.
 function leads(c){
  let published=c.zones[zone].fields[field].leads;
  if(model!=='ifs'||!['rain','snowwe'].includes(field))return published;
  let out=[],end=[6,18].includes(new Date(c.run*1000).getUTCHours())?90:360;
  for(let prev=0;prev<end;){
   let hours=prev<144?3:6,h=prev+hours,lead=published.find(l=>l.h===h&&l.hours===hours&&l.path);
   out.push(lead||{h,hours,missing:true});prev=h;
  }
  return out;
 }
 let first=valid[0],grid=first.zones[zone].grid,entry=first.zones[zone].fields[field],keys=entry.keys;
 let rows=leads(first).map(l=>({...l,run:first.run,base:first.base,time:first.run+l.h*3600,extension:false}));
 let end=Math.max(...rows.map(r=>r.time));
 if(model==='ifs'&&[6,18].includes(new Date(first.run*1000).getUTCHours())){
  let long=valid.find(c=>[0,12].includes(new Date(c.run*1000).getUTCHours())&&sameGrid(c.zones[zone].grid,grid)&&JSON.stringify(c.zones[zone].fields[field].keys)===JSON.stringify(keys));
  if(long)for(let l of leads(long)){let time=long.run+l.h*3600;if(time>end)rows.push({...l,run:long.run,base:long.base,time,extension:true})}
 }
 rows.sort((a,b)=>a.time-b.time);return {grid,keys,rows,primaryRun:first.run};
}
function hourlyFrames(rows,accumulated=false,maximum=false){
 let out=[];
 for(let i=0;i<rows.length;i++){
  let b=rows[i],a=rows[i-1];
  // Ne jamais interpoler entre deux cycles ni répartir un cumul sur un trou.
  if(a){
   const until=accumulated?b.time-((b.hours||1)-1)*3600:b.time;
   if(accumulated||maximum||a.run!==b.run||b.time-a.time>6*3600)
    for(let time=a.time+3600;time<until;time+=3600)out.push({time,run:b.run,h:(time-b.run)/3600,missing:true,extension:b.extension});
  }
  if(accumulated){let start=b.time-(b.hours||1)*3600,floor=a?Math.max(start,a.time):start;
   for(let t=floor+3600;t<=b.time;t+=3600)out.push({...b,phaseLead:t===b.time?b.phaseLead:undefined,time:t,h:(t-b.run)/3600,distributed:!b.missing&&(b.hours||1)>1,hours:1,divisor:b.hours||1});
  }else{if(!maximum&&a&&a.run===b.run&&b.time-a.time<=6*3600)for(let t=a.time+3600;t<b.time;t+=3600)out.push({...a,time:t,h:(t-a.run)/3600,interp:true,left:a,right:b,weight:(t-a.time)/(b.time-a.time)});out.push(b)}
 }
 return out;
}
async function loadCatalog(m,z,f,signal,reload=false){
 let sourceZone=m==='ifs'&&z==='nice'?'france':z,sourceField=m==='ifs'&&f==='snow'?'snowwe':f;
 let channels=m==='ifs'?['short','long']:['auto'];
 const phasePromise=m==='ifs'&&f==='rain'?Promise.all(channels.map(async channel=>{
  const base=RUN_ROOT+'phase-ifs-'+channel+'/';
  try{const x=await readManifest(base,signal,reload,true);return x?{...x,base}:null}catch{return null}
 })):Promise.resolve([]);
 let manifests=await Promise.all(channels.map(async channel=>{
  let base=RUN_ROOT+'runs-'+m+'-'+channel+'/';
  try{const x=await readManifest(base,signal,reload);if(x?.version!==1||x.model!==m||!freshRun(x.run,48)||!validEntry(x,sourceZone,sourceField))return null;
   if(m==='ifs'&&!(channel==='short'?[6,18]:[0,12]).includes(new Date(x.run*1000).getUTCHours()))return null;
   if(!matchesGrid(x.zones[sourceZone].grid,zones[z].b,m==='gfs'?.25:nativeModel[m].res))return null;
   return {...x,base}}catch(e){if(signal.aborted)throw e;return null}
 }));
 let phaseManifests=await phasePromise;if(signal.aborted)throw signal.reason||new DOMException('Aborted','AbortError');
 let t=composeRunTimeline(manifests,m,sourceZone,sourceField);if(!t)return null;
 // Snowfall and total precipitation must refer to the exact same run, grid and interval.
 if(m==='ifs'&&f==='rain')for(let row of t.rows){
  if(row.missing)continue;
  let manifest=manifests.find(c=>c&&c.run===row.run&&c.base===row.base),entry=manifest?.zones?.[sourceZone]?.fields?.snowwe;
  if(validEntry(manifest,sourceZone,'snowwe')){let snow=entry.leads?.find(l=>l.h===row.h&&l.hours===row.hours&&l.path);if(snow)row.snowLead={...snow,base:row.base}}
  let phase=phaseManifests.find(c=>c?.version===1&&c.model==='ifs'&&c.run===row.run&&sameGrid(c.zones?.[sourceZone]?.grid,t.grid)&&validEntry(c,sourceZone,'ptype'));
  let pe=phase?.zones?.[sourceZone]?.fields?.ptype,pl=pe?.keys?.length===1&&pe.keys[0]==='ptype'?pe.leads?.find(l=>l.h===row.h&&l.path):null;
  if(pl)row.phaseLead={...pl,base:phase.base};
 }
 t.rows=hourlyFrames(t.rows,['rain','liquid','snowwe'].includes(sourceField),m==='ifs'&&f==='gust');if(!t.rows.length)return null;
 let g=t.grid,res=m==='gfs'?.25:nativeModel[m].res;
 if(!t.rows.some(r=>!r.missing&&r.time>=Date.now()/1000-3600))return null;
 let displayGrid=sourceZone!==z?nativeCrop({grid:g,fields:{}},zones[z].b).grid:g;
 return {reload,z:displayGrid,sourceGrid:g,times:t.rows.map(l=>l.time),indices:t.rows.map((_,i)=>i),frames:t.rows,frameKeys:t.keys,primaryRun:t.primaryRun,run:t.primaryRun,native:true,lazy:true,fetched:Date.now(),source:m==='gfs'?'NOAA GFS':nativeModel[m].source,resolution:res,parameterLabel:m==='ifs'&&f==='cape'?'CAPE la plus instable (MUCAPE)':null,loadedIndex:-1,loadedFields:null,frameCache:new Map()};
}
function decodeLead(buf,g,count){
 let n=g.nx*g.ny;if(buf.byteLength!==4*n*count)throw Error('Taille de grille incohérente');
 let d=new DataView(buf),out=[];for(let k=0;k<count;k++){let a=new Array(n),q=0;for(let i=0;i<n;i++){let x=d.getInt32((k*n+i)*4,true);q=i%g.nx===0?x:(q+x)|0;a[i]=q===-2147483648?null:q/100}out.push(a)}return out;
}
async function fetchRawLead(d,row,signal){
 if(row.memory)return row.memory;
 let key=row.base+row.path;d.rawFrameCache??=new Map();if(d.rawFrameCache.has(key))return d.rawFrameCache.get(key);
 let r=await fetch(key,{signal:deadline(signal),cache:d.reload?'reload':'force-cache'});
 if(!r.ok)throw Object.assign(Error('Échéance GRIB indisponible (HTTP '+r.status+')'),{status:r.status});
 let buf=await r.arrayBuffer(),a=new Uint8Array(buf);
 if(a[0]===31&&a[1]===139){let stream=new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));buf=await new Response(stream).arrayBuffer()}
 let src=d.sourceGrid||d.z,decoded=decodeLead(buf,src,d.frameKeys.length);
 if(src!==d.z){let cropped=nativeCrop({grid:src,fields:Object.fromEntries(decoded.map((a,i)=>[i,[a]]))},d.z.b);decoded=decoded.map((_,i)=>cropped.fields[i][0])}d.rawFrameCache.set(key,decoded);while(d.rawFrameCache.size>3)d.rawFrameCache.delete(d.rawFrameCache.keys().next().value);return decoded;
}
async function fetchLead(d,index,signal){
 let row=d.frames[index];
 if(row.missing)return d.frameKeys.map(()=>new Array(d.z.nx*d.z.ny).fill(null));
 if(row.interp){let [a,b]=await Promise.all([fetchRawLead(d,row.left,signal),fetchRawLead(d,row.right,signal)]);let v=a.map((arr,k)=>arr.map((x,i)=>Number.isFinite(x)&&Number.isFinite(b[k][i])?x+(b[k][i]-x)*row.weight:null));if(d.frameKeys[0]==='wind'&&v.length===3)v[0]=v[1].map((u,i)=>Number.isFinite(u)&&Number.isFinite(v[2][i])?Math.hypot(u,v[2][i])*3.6:null);return v}
 let optional=lead=>lead?fetchRawLead(d,lead,deadline(signal,4500)).catch(e=>{if(signal.aborted)throw e;return null}):Promise.resolve(null);
 let [a,snow,phase]=await Promise.all([fetchRawLead(d,row,signal),optional(row.snowLead),optional(row.phaseLead)]);
 if(snow)a=[...a,snow[0]];else if(phase)a=[...a,new Array(d.z.nx*d.z.ny).fill(null)];
 if(row.divisor>1)a=a.map(v=>v.map(x=>Number.isFinite(x)?x/row.divisor:null));
 if(phase)a=[...a,phase[0].map(v=>[0,1,3,5,6,7,8,12].includes(v)?v:null)];return a;
}
function cancelFrame(){frameSerial++;if(frameController)frameController.abort();frameController=null;}
function render(){
 if(localOnly)return;
 let d=dataset;if(!d||!view)return;
 if(!d.lazy){$('mapread').hidden=true;renderMap();return}
 let idx=d.indices[Number($('hour').value)],row=d.frames[idx];if(!row)return;
 if(d.loadedIndex===idx){if(d.pending!==undefined){cancelFrame();delete d.pending}renderMap();return}
 if(d.pending===idx)return;
 cancelFrame();$('mapread').hidden=true;let serial=frameSerial;d.pending=idx;frameController=new AbortController();
 let use=a=>{if(dataset!==d||serial!==frameSerial)return;delete d.pending;d.retrying=false;d.loadedIndex=idx;d.loadedFields=a;d.run=row.run;d.accumulationHours=row.hours||null;d.isExtension=row.extension;d.fallback=row.fallback;d.gustHours=row.gust_hours;d.temporalEstimate=row.interp?'interpolation horaire':row.distributed?'cumul réparti sur '+row.divisor+' h':'';renderMap()};
 let cached=d.frameCache.get(idx);if(cached){use(cached);return}
 status('Chargement de l’échéance · '+new Date(row.time*1000).toLocaleString('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}));
 fetchLead(d,idx,frameController.signal).then(a=>{if(dataset!==d||serial!==frameSerial)return;d.frameCache.set(idx,a);while(d.frameCache.size>2)d.frameCache.delete(d.frameCache.keys().next().value);use(a)}).catch(e=>{if(dataset!==d||serial!==frameSerial||e.name==='AbortError')return;delete d.pending;stop();if(e.status===404&&!d.retrying){
   rememberValidity();load(true,true);return;
  }
  if(d.loadedIndex>=0){$('hour').value=d.loadedIndex;rememberValidity();renderMap()}
  status('Échéance non chargée : '+e.message+'. Réessaie.',true)});
}
async function load(force=false,retrying=false){
 stop();if(zone==='europe')zones.europe.b=EUROPE_LEGACY.slice();
 if(controller)controller.abort();controller=new AbortController();
 const signal=controller.signal,n=++seq,z=zones[zone],m=models[model],f=fields[field],key=zone+'/'+model+'/'+field;
 cancelFrame();clear();legend();status('Chargement des prévisions…');
 try{
  const catalog=await loadCatalog(model,zone,field,signal,force);
  if(n!==seq)return;
  const nativeField=model==='ifs'&&field==='snow'?'snowwe':field,sourceZone=model==='ifs'&&zone==='nice'?'france':zone;
  const cfg=nativeModel[model],vars=fieldKeys(nativeField),gfs=model==='gfs';
  const canTry=gfs?['z500','t850','t2','pressure','cloud','gust','rain','wind'].includes(field):
   cfg.zones.includes(zone)&&(field!=='snow'||model==='ifs');
  const end=catalog?.times.at(-1),now=Date.now()/1000;
  let backup=null;
  // Les index légers permettent de comparer les heures absolues avant de télécharger
  // une grille de secours pouvant peser plusieurs dizaines de Mo.
  const shortHorizon=gfs?96:model==='ifs'?48:24;
  const compare=canTry&&(!catalog||end<catalog.run+shortHorizon*3600||now-catalog.run>6*3600);
  if(compare){
   const branch=gfs?'weather-data':'native-'+model,res=gfs?.25:cfg.res;
   const cached=cache.get(key);
   if(!force&&cached?.native&&Date.now()-cached.fetched<15*60000&&freshRun(cached.run,36)&&cached.times.at(-1)>=now-3600)backup=cached;
   else try{
    let needed=true;
    if(catalog){
     const meta=await backupIndex(branch,signal,force);
     if(n!==seq)return;
     const times=meta?.zones?.[gfs&&zone==='europe'?'atlantic':sourceZone]?.[nativeField];
     const indexed=meta?.model===model&&freshRun(meta.run,36)&&Array.isArray(times)&&times.length&&
      times.every((t,i)=>Number.isInteger(t)&&t%3600===0&&t>=meta.run&&t<=meta.run+shortHorizon*3600&&(!i||t>times[i-1]));
     needed=indexed
       ?meta.run>catalog.run||times.at(-1)>end
       :end<catalog.run+shortHorizon*3600||end<=now;
    }
    if(needed){
     const url=gfs?RUN_ROOT+'weather-data/gfs-'+zone+'.json':nativeUrl(model,sourceZone,nativeField);
     let raw;
     try{raw=await fetchNative(gfs&&zone==='europe'?RUN_ROOT+'weather-data/gfs-atlantic-'+field+'.json':url,signal,zone==='europe')}
     catch(e){
      if(signal.aborted)throw e;
      if(gfs&&zone==='europe')raw=await fetchNative(url,signal);
      else if(model==='hd'&&zone==='nice'&&field==='t2')raw=await fetchNative(RUN_ROOT+'weather-arome/hd-nice.json',signal);
      else throw e;
     }
     if(model==='hd'&&zone==='nice'&&field==='t2'&&
        (!freshRun(raw.run,36)||raw.times?.at(-1)<now-3600||!matchesGrid(raw.grid,z.b,res))){
      raw=await fetchNative(RUN_ROOT+'weather-arome/hd-nice.json',signal);
     }
     if(gfs&&zone==='france'&&!covers(raw.grid,z.b)){
      raw=await fetchNative(RUN_ROOT+'weather-data/gfs-europe.json',signal);
      if(matchesGrid(raw.grid,z.b,res))raw=nativeCrop(raw,z.b);
     }
     if(!freshRun(raw.run,36)||!matchesGrid(raw.grid,z.b,res))throw Error('Cycle ou grille de secours invalide');
     if(sourceZone!==zone)raw=nativeCrop(raw,z.b);
     const {grid,times,run}=raw;
     const duration=raw.accumulation_hours??(gfs&&field==='rain'?6:null);
     const acc=['rain','liquid','snowwe'].includes(nativeField);
     if(acc&&(!Number.isInteger(duration)||duration<1||duration>6))throw Error('Durée de cumul inconnue');
     if(!Array.isArray(times)||times.some((t,i)=>!Number.isInteger(t)||t%3600||t<run||t>run+shortHorizon*3600||(i&&t<=times[i-1])))throw Error('Échéances invalides');
     const leads=[];
     times.forEach((time,i)=>{
      const memory=vars.map(k=>raw.fields[k]?.[i]);
      if(memory.some(a=>!Array.isArray(a)||a.length!==grid.nx*grid.ny||!a.some(Number.isFinite)))return;
      if(acc&&time-duration*3600<(leads.at(-1)?.time??run))return;
      leads.push({memory,run,time,gust_hours:raw.gust_hours?.[i],h:(time-run)/3600,hours:duration,fallback:true});
     });
     if(!leads.length||leads.at(-1).time<now-3600)throw Error('Champ absent ou expiré');
     const frames=hourlyFrames(leads,acc,model==='ifs'&&field==='gust');
     backup={run,primaryRun:run,z:grid,native:true,lazy:true,source:gfs?'NOAA GFS':cfg.source,resolution:res,
      parameterLabel:raw.parameter_label,frames,frameKeys:vars,times:frames.map(r=>r.time),indices:frames.map((_,i)=>i),fetched:Date.now()};
     if(n!==seq)return;
     cache.set(key,backup);if(cache.size>3)cache.delete(cache.keys().next().value);
    }
   }catch(e){if(signal.aborted)throw e}
  }
  if(n!==seq)return;
  if(backup||catalog){
   // Les séries sont préparées séparément. Chaque interpolation reste dans son cycle.
   let first=catalog,second=backup;
   if(!catalog||(backup&&backup.run>catalog.run&&backup.times[0]<=now+3600))[first,second]=[backup,catalog];
   let frames=first.frames;
   if(second&&sameGrid(second.z,first.z)&&second.times.at(-1)>first.times.at(-1)){
    const last=first.times.at(-1),extension=second.frames.filter(r=>r.time>last);
    frames=frames.slice();
    for(let time=last+3600;time<extension[0].time;time+=3600)frames.push({missing:true,time,run:second.run});
    frames.push(...extension);
   }
   dataset={...first,retrying,sourceGrid:catalog?.sourceGrid||first.z,frames,times:frames.map(r=>r.time),
    indices:frames.map((_,i)=>i),frameCache:new Map(),loadedIndex:-1};
   init();return
  }
  const c=cache.get(key);
  if(!force&&c&&!c.native&&Date.now()-c.fetched<15*60000){dataset=c;init();return}

if(model==='ifs'&&['snow','snowwe'].includes(field))throw Error('Champ neige ECMWF à 0,1° non publié pour le run actuel.');
const ifsVariable=model==='ifs'&&ifsApiFields[field];
if(nativeOnly.has(field)&&!ifsVariable)throw Error('Champ natif pas encore publié');
const apiVars=ifsVariable?[ifsVariable]:model==='ifs'&&field==='rain'?['precipitation','snowfall_water_equivalent']:f.vars;
const pts=points(z),out=[];
const units={geopotential_height_500hPa:'m',temperature_500hPa:'°C',temperature_850hPa:'°C',temperature_2m:'°C',
 pressure_msl:'hPa',surface_pressure:'hPa',precipitation:'mm',rain:'mm',snowfall_water_equivalent:'mm',snowfall:'cm',
 wind_gusts_10m:'km/h',cloud_cover:'%',cloud_cover_low:'%',cloud_cover_mid:'%',cloud_cover_high:'%',cape:'J/kg'};
for(let start=0;start<pts.length;start+=45){
 if(Date.now()<mapRetryAt)throw Error('Quota Open-Meteo atteint');
 const p=pts.slice(start,start+45),q=new URLSearchParams({
  latitude:p.map(x=>x.lat.toFixed(5)).join(','),longitude:p.map(x=>x.lon.toFixed(5)).join(','),
  models:m.id,hourly:apiVars.join(','),forecast_hours:String(m.hours),timezone:'GMT',timeformat:'unixtime',
  elevation:p.map(()=> 'nan').join(','),cell_selection:'nearest'
 });
 const resp=await fetch('https://api.open-meteo.com/v1/forecast?'+q,{signal:deadline(signal)});
 if(resp.status===429){
  const retry=resp.headers.get('Retry-After');
  mapRetryAt=Math.max(Date.now()+60000,(/^\d+$/.test(retry)?Date.now()+Number(retry)*1000:Date.parse(retry))||0);
  throw Error('Quota Open-Meteo atteint');
 }
 if(!resp.ok)throw Error('HTTP '+resp.status);
 const json=await resp.json();
 if(json.error)throw Error(json.reason||'Réponse API invalide');
 const rows=Array.isArray(json)?json:[json];
 if(rows.length!==p.length)throw Error('Nombre de points inattendu');
 out.push(...rows);
 if(n!==seq)return;
 status('Chargement · '+out.length+' / '+pts.length+' points');
}
const times=out[0]?.hourly?.time;
const currentHour=Math.floor(Date.now()/3600000)*3600;
const validHours=a=>Array.isArray(a)&&a.length>0&&Math.abs(a[0]-currentHour)<=3600&&
 a.every((t,i)=>Number.isInteger(t)&&t%3600===0&&(!i||t===a[i-1]+3600));
if(!validHours(times)||times.at(-1)<Date.now()/1000-3600)
 throw Error('Heures de prévision invalides');
const rows=out.map(x=>apiVars.map(k=>{
 const h=x.hourly||{},v=h[k],unit=x.hourly_units?.[k];
 if(!Array.isArray(v)||!validHours(h.time)||h.time.length!==v.length||(unit&&units[k]!==unit))return times.map(()=>null);
 if(h.time.length===times.length&&h.time.every((t,i)=>times[i]===t))return v;
 const by=new Map(h.time.map((t,i)=>[t,v[i]]));
 return times.map(t=>by.get(t)??null);
}));
const indices=times.map((_,i)=>i).filter(i=>rows.some(r=>Number.isFinite(r[0][i])));
if(!indices.length||times[indices.at(-1)]<Date.now()/1000-3600)throw Error('Paramètre indisponible pour ce modèle ou cette zone');
if(n!==seq)return;
dataset={z:{...z},pts,times,rows,indices,fetched:Date.now()};
cache.set(key,dataset);if(cache.size>7)cache.delete(cache.keys().next().value);
init()
 }catch(e){
  if(n!==seq||e.name==='AbortError')return;
  status('Données indisponibles : '+e.message+'. Essaie un autre modèle ou réactualise.',true)
 }
}
// Build day groups from actual timestamps. A Paris day can have 23 or 25 hours.
const hourFormatter=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const dayFormatter=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'short',weekday:'short'});
const dateKey=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'});
function groupForecastDays(times,indices){
 const days=new Map();
 indices.forEach((index,pos)=>{
  const t=times[index]*1000,key=dateKey.format(t);
  if(!days.has(key))days.set(key,[]);
  days.get(key).push({pos,minute:hourFormatter.format(t).split(':').reduce((h,m)=>Number(h)*60+Number(m))});
 });
 return days
}
function buildDayPicker(){
 const d=dataset,container=$('mapDays'),picker=$('compactDay');
 container.replaceChildren();picker.replaceChildren();
 for(const [key,slots] of groupForecastDays(d.times,d.indices)){
  const day=new Date(key+'T12:00Z'),button=document.createElement('button');
  button.type='button';button.dataset.day=key;
  button.setAttribute('aria-label',day.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Paris'}));
  const name=document.createElement('small'),number=document.createElement('strong');
  name.textContent=day.toLocaleDateString('fr-FR',{weekday:'short',timeZone:'Europe/Paris'}).replace('.','');
  number.textContent=String(day.getUTCDate());
  button.append(name,number);
  button.onclick=()=>{
   if(dataset!==d||button.classList.contains('active'))return;
   const value=d.times[d.indices[Number($('hour').value)]];
   const [h,m]=hourFormatter.format(value*1000).split(':').map(Number),minute=h*60+m;
   const nearest=slots.reduce((a,b)=>Math.abs(a.minute-minute)<=Math.abs(b.minute-minute)?a:b);
   stop();$('hour').value=nearest.pos;rememberValidity();render()
  };
  container.append(button);
  picker.append(new Option(button.getAttribute('aria-label'),key))
 }
 picker.disabled=false;
 picker.onchange=()=>container.children[picker.selectedIndex]?.click()
}
function updateClock(d){
 const slider=$('hour'),container=$('mapDays'),key=dateKey.format(d);
 const t=hourFormatter.format(d),day=dayFormatter.format(d).replaceAll('.','');
 $('clockTime').textContent=t;$('clockTime').dateTime=d.toISOString();
 $('compactDay').value=key;
 $('clockDay').textContent=day[0].toUpperCase()+day.slice(1);
 const lead=Math.round((d.getTime()/1000-dataset.run)/3600);
 if(dataset.native){
  const run=new Date(dataset.run*1000).toISOString();
  $('mapstamp').textContent='H+'+lead+' · '+run.slice(8,10)+'/'+run.slice(5,7)+' à '+run.slice(11,13)+' UTC';
 }else $('mapstamp').textContent='Secours Open-Meteo · cycle inconnu';
 const age=Math.floor((Date.now()/1000-dataset.run)/3600);
 $('runSource').textContent=dataset.native?
  [dataset.source,age>=12?'cycle ancien ('+age+' h)':'il y a '+age+' h',dataset.fallback?'secours natif':dataset.isExtension?'cycle long':'',dataset.temporalEstimate].filter(Boolean).join(' · '):
  'Grille sous-échantillonnée · heure de Paris';
 slider.setAttribute('aria-valuetext',day+' à '+t+', heure de Paris, '+d.toISOString().slice(11,16)+' UTC');
 slider.style.setProperty('--progress',Number(slider.value)/Math.max(Number(slider.max),1)*100+'%');
 let active=container.querySelector('[data-day="'+key+'"]');
 if(!active)return;
 if(!active.classList.contains('active'))for(let button of container.children){
  button.classList.toggle('active',button===active);
  button.setAttribute('aria-pressed',String(button===active))
 }
 const a=active.getBoundingClientRect(),b=container.getBoundingClientRect();
 if(a.left<b.left-1||a.right>b.right+1)container.scrollLeft+=(a.left+a.right-b.left-b.right)/2
}
let selectedValidity=null;
function closestForecastIndex(times,indices,target){let best=0,dist=Infinity;for(let i=0;i<indices.length;i++){let t=times[indices[i]],d=Math.abs(t-target);if(Number.isFinite(t)&&(d<dist||(d===dist&&t>times[indices[best]]))){best=i;dist=d}}return best}
function rememberValidity(){if(dataset)selectedValidity=dataset.times[dataset.indices[Number($('hour').value)]]??null}
function init(){if(zone==='europe')zones.europe.b=dataset.z.b.slice();legend();center();buildDayPicker();$('prev').title=dataset.native?'Échéance précédente':'− 1 h';$('next').title=dataset.native?'Échéance suivante':'+ 1 h';$('hour').max=dataset.indices.length-1;$('hour').value=closestForecastIndex(dataset.times,dataset.indices,selectedValidity??Date.now()/1000);if(selectedValidity===null&&dataset.frames?.[Number($('hour').value)]?.missing){
 const valid=dataset.indices.filter(i=>!dataset.frames[i].missing);
 if(valid.length)$('hour').value=valid[closestForecastIndex(dataset.times,valid,Date.now()/1000)];
}
controls(true);render()}

// ── 07 · Interpolation et rendu météorologique ──
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
function color(v,p){if(!Number.isFinite(v))return [0,0,0,0];let i=1;while(i<p.length-1&&v>p[i][0])i++;let t=Math.max(0,Math.min(1,(v-p[i-1][0])/(p[i][0]-p[i-1][0]))),a=rgb(p[i-1][1]),b=rgb(p[i][1]);return [...a.map((x,k)=>Math.round(x+(b[k]-x)*t)),255]}
function sample(vals,x,y,z){if(x<0||y<0||x>z.nx-1||y>z.ny-1)return null;let i=Math.min(z.nx-2,Math.floor(x)),j=Math.min(z.ny-2,Math.floor(y)),dx=x-i,dy=y-j,k=j*z.nx+i,a=vals[k],b=vals[k+1],c=vals[k+z.nx],d=vals[k+z.nx+1];if(Number.isFinite(a)&&Number.isFinite(b)&&Number.isFinite(c)&&Number.isFinite(d))return (a*(1-dx)+b*dx)*(1-dy)+(c*(1-dx)+d*dx)*dy;let vs=[a,b,c,d],ws=[(1-dx)*(1-dy),dx*(1-dy),(1-dx)*dy,dx*dy],sum=0,weight=0;for(let t=0;t<4;t++)if(Number.isFinite(vs[t])){sum+=vs[t]*ws[t];weight+=ws[t]}return weight>.999?sum/weight:null}
function classIndex(v,lo,step,n){return Math.max(0,Math.min(n-1,Math.floor((v-lo)/step)))}
function cubic(a,b,c,d,t){return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))}
function sampleCubic(vals,x,y,z){if(x<0||y<0||x>z.nx-1||y>z.ny-1)return null;let i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;let at=(a,b)=>vals[Math.max(0,Math.min(z.ny-1,b))*z.nx+Math.max(0,Math.min(z.nx-1,a))];let rows=[];for(let m=-1;m<=2;m++){let a=at(i-1,j+m),b=at(i,j+m),c=at(i+1,j+m),d=at(i+2,j+m);if(![a,b,c,d].every(Number.isFinite))return sample(vals,x,y,z);rows.push(cubic(a,b,c,d,u))}let local=[at(i,j),at(i+1,j),at(i,j+1),at(i+1,j+1)];return Math.max(Math.min(...local),Math.min(Math.max(...local),cubic(...rows,v)))}
function refineContourGrid(vals,z,useCubic=true){let factor=Math.min(4,Math.max(1,Math.floor(Math.sqrt(180000/(z.nx*z.ny)))));if(factor===1)return {vals,z};let nx=(z.nx-1)*factor+1,ny=(z.ny-1)*factor+1,out=new Array(nx*ny),fn=useCubic?sampleCubic:sample;for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)out[y*nx+x]=fn(vals,x/factor,y/factor,z);return {vals:out,z:{...z,nx,ny}}}
function preparePixels(w,h,z){let key=[zone,w,h,...view.box,...z.b,z.nx,z.ny].join('/');if(pixelGrid?.key===key)return pixelGrid;let gx=new Float32Array(w*h),gy=new Float32Array(w*h),b=z.b,fx=(z.nx-1)/(b[3]-b[1]),fy=(z.ny-1)/(b[2]-b[0]);if(zone!=='france'){let row=new Float32Array(w);for(let x=0;x<w;x++)row[x]=(geoPoint(view,x+.5,.5,w,h)[1]-b[1])*fx;for(let y=0;y<h;y++){gx.set(row,y*w);let lat=geoPoint(view,.5,y+.5,w,h)[0];gy.fill((b[2]-lat)*fy,y*w,(y+1)*w)}}else for(let y=0;y<h;y++)for(let x=0;x<w;x++){let [lat,lon]=geoPoint(view,x+.5,y+.5,w,h),i=y*w+x;gx[i]=(lon-b[1])*fx;gy[i]=(b[2]-lat)*fy}return pixelGrid={key,gx,gy}}
function values(variable=0){let idx=dataset.indices[Number($('hour').value)],f=fields[field];if(dataset.lazy){let a=dataset.loadedFields?.[variable],factor=variable===0?(f.factor||1):1;return a?(factor===1?a:a.map(v=>Number.isFinite(v)?v*factor:null)):new Array(dataset.z.nx*dataset.z.ny).fill(null)}return dataset.rows.map(r=>Number.isFinite(r[variable]?.[idx])?r[variable][idx]*(variable===0?(f.factor||1):1):null)}
function contours(ctx,vals,z,w,h,interval=4,kind='pressure',scale=1,occupied=[],labels=[]){let fine=refineContourGrid(vals,z);vals=fine.vals;z=fine.z;let drawn=0;
let finite=vals.filter(Number.isFinite);if(!finite.length)return;
let lo=Math.ceil(finite.reduce((a,b)=>Math.min(a,b),Infinity)/interval)*interval,hi=finite.reduce((a,b)=>Math.max(a,b),-Infinity);
let pos=(x,y)=>screenPoint(view,z.b[2]-(z.b[2]-z.b[0])*y/(z.ny-1),z.b[1]+(z.b[3]-z.b[1])*x/(z.nx-1),w,h);
const key=p=>p.map(v=>v.toFixed(5)).join(',');
ctx.save();ctx.lineJoin='round';ctx.lineCap='round';ctx.font=(kind==='pressure'?'600 ':'500 ')+Math.round((kind==='pressure'?11:12)*scale)+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
for(let level=lo;level<=hi;level+=interval){
let segments=[],adj=new Map();
function add(a,b){if(key(a)===key(b))return;let k=segments.length;segments.push([a,b]);for(let p of [a,b]){let q=key(p);if(!adj.has(q))adj.set(q,[]);adj.get(q).push(k)}}
for(let j=0;j<z.ny-1;j++)for(let i=0;i<z.nx-1;i++){
let k=j*z.nx+i,a=vals[k],b=vals[k+1],c=vals[k+z.nx+1],d=vals[k+z.nx];if(!Number.isFinite(a)||!Number.isFinite(b)||!Number.isFinite(c)||!Number.isFinite(d)||Math.min(a,b,c,d)>=level||Math.max(a,b,c,d)<level)continue;let corners=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]],v=[a,b,c,d];
let hits=[];for(let e=0;e<4;e++){let k=(e+1)%4;if((v[e]<level)!==(v[k]<level)){let t=(level-v[e])/(v[k]-v[e]);hits.push([corners[e][0]+t*(corners[k][0]-corners[e][0]),corners[e][1]+t*(corners[k][1]-corners[e][1])])}}
if(hits.length===4 && ((v[0]+v[1]+v[2]+v[3])/4<level)!==(v[0]<level)){add(hits[0],hits[3]);add(hits[1],hits[2])}
else for(let k=0;k+1<hits.length;k+=2)add(hits[k],hits[k+1]);
}
let used=new Set(),paths=[];
function walk(first,start){let p=start,arr=[p],id=first;while(id!==undefined&&!used.has(id)){used.add(id);let seg=segments[id];p=key(seg[0])===key(p)?seg[1]:seg[0];arr.push(p);id=(adj.get(key(p))||[]).find(x=>!used.has(x))}return arr.map(p=>pos(...p))}
for(let i=0;i<segments.length;i++){if(used.has(i))continue;let seg=segments[i];let p=seg.find(x=>adj.get(key(x)).length===1);if(p)paths.push(walk(i,p))}
for(let i=0;i<segments.length;i++)if(!used.has(i))paths.push(walk(i,segments[i][0]));
ctx.strokeStyle=kind==='pressure'?'rgba(255,255,255,.97)':kind==='thermal'?'#17232b':'#70777e';ctx.lineWidth=(w/scale<=600?(kind==='pressure'?(level%5===0?1.35:.65):1.5):(kind==='pressure'?(level%5===0?2.1:.95):2.15))*scale;ctx.setLineDash([]);ctx.beginPath();
for(let path of paths){if(path.length<2)continue;drawn++;ctx.moveTo(...path[0]);for(let k=1;k<path.length-1;k++){let p=path[k],q=path[k+1],prev=path[k-1],u=Math.hypot(p[0]-prev[0],p[1]-prev[1]),v=Math.hypot(q[0]-p[0],q[1]-p[1]),r=Math.min(1.05*scale,u*.43,v*.43);if(r>0){ctx.lineTo(p[0]+(prev[0]-p[0])*r/u,p[1]+(prev[1]-p[1])*r/u);ctx.quadraticCurveTo(p[0],p[1],p[0]+(q[0]-p[0])*r/v,p[1]+(q[1]-p[1])*r/v)}else ctx.lineTo(...p)}ctx.lineTo(...path.at(-1))}ctx.stroke();ctx.setLineDash([]);
let candidates=paths.filter(a=>a.length>4).sort((a,b)=>b.length-a.length);if(candidates.length)labels.push({level,kind,paths:candidates});
}
ctx.restore();return drawn;
}
function drawContourLabels(ctx,labels,w,h,scale){let compact=w/scale<=600,occupied=cityLayout(ctx,w,h,scale).map(c=>c.rect),count=0,limit=compact?Math.max(9,Math.min(18,Math.round(w/scale/23))):80;ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';let priority=a=>a.kind!=='pressure'?0:a.level%5===0?1:2;labels.sort((a,b)=>priority(a)-priority(b)||a.level-b.level);for(let {level,kind,paths} of labels){if(count>=limit)break;let major=kind!=='pressure'||level%5===0;if(compact&&!major&&level%2!==0)continue;let size=compact?(major?11:9):(major?15:13);ctx.font='700 '+Math.round(size*scale)+'px sans-serif';let txt=String(level),tw=ctx.measureText(txt).width,label=null,rect=null;for(let path of paths){for(let f of [.5,.35,.65,.2,.8,.1,.9,.42,.58]){let p=path[Math.floor((path.length-1)*f)],rx=tw/2+(compact?5:6)*scale,ry=(size/2+(compact?4:5))*scale;let q={x0:p[0]-rx,x1:p[0]+rx,y0:p[1]-ry,y1:p[1]+ry};if(q.x0<0||q.x1>w||q.y0<0||q.y1>h-12*scale)continue;if(!compact&&q.x0<220*scale&&q.y0<55*scale)continue;if(occupied.some(o=>intersects(q,o)))continue;label=p;rect=q;break}if(label)break}if(!label)continue;occupied.push(rect);count++;ctx.strokeStyle='#1b222a';ctx.lineWidth=(compact?1.65:2.6)*scale;ctx.strokeText(txt,...label);ctx.fillStyle='#fff';ctx.fillText(txt,...label)}ctx.restore();return count}
function thresholdIndex(v,p){let i=0;while(i<p.length-1&&v>=p[i+1][0])i++;return i}

// Static streamlines derived from the actual eastward/northward 10 m wind vectors.
function drawWindLines(ctx,z,w,h,scale,u,v){
 if(!u.some(Number.isFinite)||!v.some(Number.isFinite))return 0;
 let n=0,compact=w/scale<=600,spacing=(compact?29:39)*scale,step=2.3*scale,maxSteps=compact?5:7;
 function dir(x,y){
  let [lat,lon]=geoPoint(view,x,y,w,h),b=z.b,gx=(lon-b[1])/(b[3]-b[1])*(z.nx-1),gy=(b[2]-lat)/(b[2]-b[0])*(z.ny-1),a=sample(u,gx,gy,z),c=sample(v,gx,gy,z);
  if(!Number.isFinite(a)||!Number.isFinite(c)||Math.hypot(a,c)<.8)return null;
  let p=screenPoint(view,lat,lon,w,h),q=screenPoint(view,lat+c*.001,lon+a*.001/Math.max(.15,Math.cos(lat*RAD)),w,h),dx=q[0]-p[0],dy=q[1]-p[1],d=Math.hypot(dx,dy);return d?[dx/d,dy/d]:null
 }
 function walk(x,y,sign){let pts=[];for(let i=0;i<maxSteps;i++){let d=dir(x,y);if(!d)break;let m=dir(x+d[0]*step*sign/2,y+d[1]*step*sign/2)||d;x+=m[0]*step*sign;y+=m[1]*step*sign;if(x<4*scale||x>w-4*scale||y<4*scale||y>h-4*scale)break;pts.push([x,y])}return pts}
 ctx.save();ctx.lineJoin='round';ctx.lineCap='round';for(let y=spacing/2;y<h-spacing/2;y+=spacing)for(let x=spacing/2;x<w-spacing/2;x+=spacing){
 let points=[...walk(x,y,-1).reverse(),[x,y],...walk(x,y,1)];if(points.length<5)continue;let p=points.at(-1),q=points.at(-2),a=Math.atan2(p[1]-q[1],p[0]-q[0]),r=3.1*scale;
 ctx.beginPath();ctx.moveTo(...points[0]);for(let t of points.slice(1))ctx.lineTo(...t);ctx.moveTo(p[0]-r*Math.cos(a-.58),p[1]-r*Math.sin(a-.58));ctx.lineTo(...p);ctx.lineTo(p[0]-r*Math.cos(a+.58),p[1]-r*Math.sin(a+.58));ctx.strokeStyle='rgba(15,27,40,.76)';ctx.lineWidth=2.05*scale;ctx.stroke();ctx.strokeStyle='rgba(255,255,255,.92)';ctx.lineWidth=.85*scale;ctx.stroke();n++
 }ctx.restore();return n
}

// ── 08 · Précipitations neigeuses et composition de la carte ──
function snowMaskValue(p,s){return Number.isFinite(p)&&Number.isFinite(s)&&p>=.1&&s>=.05&&s/p>=.2}
// Continuous parallel diagonal lines at 45 degrees, clipped by the actual snow mask.
function snowHatchDistance(x,y){
 const spacing=7.5,normal=(x+y)*Math.SQRT1_2;
 return Math.abs(normal-Math.round(normal/spacing)*spacing)
}
function hatchAlpha(distance,radius,scale){return Math.max(0,Math.min(1,(radius-distance)*scale+.5))}

function renderMap(){if(localOnly||!dataset||!view)return;let z=dataset.z,f=fields[field],vals=values(),canvas=$('weatherCanvas'),w=Math.min(1700,Math.max(700,Math.round($('map').clientWidth*Math.min(2,window.devicePixelRatio||1)))),vb=view.box,h=Math.max(300,Math.round(w*(vb[3]-vb[1])/(vb[2]-vb[0])));canvas.width=w;canvas.height=h;let ctx=canvas.getContext('2d'),img=ctx.createImageData(w,h),p=f.palette,lut=Array.from({length:2049},(_,i)=>color(p[0][0]+(p.at(-1)[0]-p[0][0])*i/2048,p)),thresholdColors=f.thresholds?p.map(a=>[...rgb(a[1]),255]):null,bins=f.classStep?Array.from({length:(p.at(-1)[0]-p[0][0])/f.classStep},(_,i)=>f.discrete?[...rgb(p[i][1]),255]:color(p[0][0]+(i+.5)*f.classStep,p)):null;
let refined=['z500','pressure'].includes(field)?refineContourGrid(vals,z):{vals,z},grid=preparePixels(w,h,refined.z);
 let showSnow=model==='ifs'&&field==='rain',snow=showSnow?values(1):null,phase=showSnow&&dataset.native?values(2):null,phaseAvailable=!!phase&&phase.some(Number.isFinite),snowAvailable=!!snow&&snow.some(Number.isFinite),snowScale=1,hatchScale=w/Math.max(1,$('map').clientWidth);
 // Draw continuous diagonal hatching only inside coincident precipitation and snowfall.

for(let i=0;i<w*h;i++){let v=sample(refined.vals,grid.gx[i],grid.gy[i],refined.z),c=Number.isFinite(v)?(thresholdColors?thresholdColors[thresholdIndex(v,p)]:bins?bins[classIndex(v,p[0][0],f.classStep,bins.length)]:lut[Math.max(0,Math.min(2048,Math.round((v-p[0][0])/(p.at(-1)[0]-p[0][0])*2048)))]):null,k=i*4;img.data[k]=c?c[0]:221;img.data[k+1]=c?c[1]:230;img.data[k+2]=c?c[2]:235;img.data[k+3]=255;
 if((snowAvailable||phaseAvailable)&&c&&v>=.1){let hatch=snowHatchDistance((i%w+.5)/hatchScale,(Math.floor(i/w)+.5)/hatchScale);
  if(hatch<1.4){let gx=grid.gx[i],gy=grid.gy[i],px=Math.round(gx),py=Math.round(gy),type=phaseAvailable&&px>=0&&px<z.nx&&py>=0&&py<z.ny?phase[py*z.nx+px]:null,q=snowAvailable?sample(snow,gx,gy,z):null;if(Number.isFinite(type)?[5,6,7].includes(type):snowMaskValue(v,q===null?null:q*snowScale)){let edge=.26*hatchAlpha(hatch,.82,hatchScale),white=.94*hatchAlpha(hatch,.43,hatchScale);img.data[k]=(img.data[k]*(1-edge)+32*edge)*(1-white)+255*white;img.data[k+1]=(img.data[k+1]*(1-edge)+57*edge)*(1-white)+255*white;img.data[k+2]=(img.data[k+2]*(1-edge)+76*edge)*(1-white)+255*white}}
 }
}
ctx.putImageData(img,0,0);let scale=w/Math.max(1,$('map').clientWidth),occupied=[],labels=[];if(field==='z500'){let t=values(2),interval=zone==='europe'?5:1;contours(ctx,values(1),z,w,h,interval,'pressure',scale,occupied,labels);if(zone!=='europe'&&t.some(Number.isFinite))contours(ctx,t,z,w,h,5,'temperature',scale,occupied,labels);$('legendtitle').textContent='Z500 (dam) · classes 4 dam · isobares blanches '+interval+' hPa'+(zone==='europe'?'':t.some(Number.isFinite)?' · isothermes grises 5 °C':' · T500 indisponible pour ce run')}else if(field==='pressure')contours(ctx,vals,z,w,h,zone==='europe'?5:1,'pressure',scale,occupied,labels);else if(field==='t850'){contours(ctx,vals,z,w,h,4,'thermal',scale,occupied,labels);$('legendtitle').textContent='°C · classes 2 °C · isothermes 4 °C'}drawContourLabels(ctx,labels,w,h,scale);if(field==='wind'){let n=drawWindLines(ctx,z,w,h,scale,values(1),values(2));$('legendtitle').textContent='km/h · vent moyen à 10 m'+(n?' · lignes de courant':' · direction indisponible')}drawGeography();captureOverview();
if(dataset.native){let dx=((z.b[3]-z.b[1])*111.2*Math.cos((z.b[0]+z.b[2])*Math.PI/360)/(z.nx-1)).toFixed(dataset.resolution<.05?1:0),dy=((z.b[2]-z.b[0])*111.2/(z.ny-1)).toFixed(dataset.resolution<.05?1:0);$('gridstep').textContent='GRIB natif · '+dx+' × '+dy+' km';$('modelnote').textContent=dataset.source+' · grille '+String(dataset.resolution).replace('.',',')+'° · GRIB2';if(dataset.accumulationHours){$('maptitle').textContent=fields[field].name.replace(' · 1 h','')+' · cumul '+dataset.accumulationHours+' h';$('legendtitle').textContent=fields[field].unit+' / '+dataset.accumulationHours+' h'}if(dataset.parameterLabel)$('maptitle').textContent=dataset.parameterLabel;if(dataset.fallback)$('modelnote').textContent+=' · secours natif';if(dataset.isExtension)$('modelnote').textContent+=' · cycle long';if(dataset.temporalEstimate)$('modelnote').textContent+=' · '+dataset.temporalEstimate}if(model==='ifs'&&field==='snow'){$('legendtitle').textContent='cm estimés / '+(dataset.accumulationHours||1)+' h · ratio neige/eau 10:1';$('maptitle').textContent='Neige fraîche estimée · '+(dataset.accumulationHours||1)+' h'}
if(showSnow){
 $('maptitle').textContent='Précipitations + neige · '+(dataset.accumulationHours||1)+' h';
 $('legendtitle').textContent='mm / '+(dataset.accumulationHours||1)+' h';
 let key=$('snowOverlayKey');key.hidden=false;
 if(phaseAvailable||snowAvailable){$('snowLegendSymbol').removeAttribute('hidden');$('snowLegendText').textContent=phaseAvailable?'Traits blancs · phase neigeuse en fin de période':'Traits blancs · part de neige estimée (phase absente)';key.title=phaseAvailable?'Neige, neige humide ou pluie-neige : type IFS en fin de période.':'Part neigeuse estimée ≥ 20 % du total.'}else{$('snowLegendSymbol').setAttribute('hidden','');$('snowLegendText').textContent='Type neigeux indisponible pour cette échéance';key.title=''}
}
if(field==='gust'&&model==='ifs'&&dataset.native)$('legendtitle').textContent='km/h · maximum '+(dataset.gustHours?'sur '+dataset.gustHours+' h':'(durée non publiée)');
if(field==='liquid'&&!dataset.native)$('legendtitle').textContent='mm / 1 h · pluie hors averses';
if(field==='pressure')$('legendtitle').textContent='hPa · isobares '+(zone==='europe'?5:1)+' hPa';
if(zone==='europe'&&z.b[1]>-60&&z.b[1]<=-32)$('legendtitle').textContent+=' · gris : hors domaine ARPEGE';
let idx=dataset.indices[Number($('hour').value)],d=new Date(dataset.times[idx]*1000),fmt=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});$('valid').textContent=fmt.format(d);updateClock(d);$('utc').textContent=d.toISOString().slice(11,16)+' UTC';$('offset').textContent=dataset.native?'Run '+new Date(dataset.run*1000).toISOString().slice(0,16).replace('T',' ')+'Z · H+'+Math.round((dataset.times[idx]-dataset.run)/3600):'Validité · heure de Paris · +'+Math.round((dataset.times[idx]-dataset.times[dataset.indices[0]])/3600)+' h / début série';let nums=vals.filter(Number.isFinite);$('min').textContent=nums.length?nums.reduce((a,b)=>Math.min(a,b),Infinity).toFixed(1)+' '+f.unit:'—';$('max').textContent=nums.length?nums.reduce((a,b)=>Math.max(a,b),-Infinity).toFixed(1)+' '+f.unit:'—';$('count').textContent=nums.length+' / '+vals.length;
if(!nums.length){
 status(field==='gust'?'Rafales indisponibles pour cette échéance':'Données indisponibles pour cette échéance');
 return;
}
status((dataset.native?'GRIB2 '+dataset.source+' · ':'Grille API sous-échantillonnée (non native) · ')+new Date(dataset.fetched).toLocaleTimeString('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'})+' · '+nums.length+' points valides'+(zone==='europe'?(z.b[1]<=-60?' · Atlantique Nord':z.b[1]<=-32?' · domaine ARPEGE':' · ancienne emprise / secours'):'') )}

// ── 09 · Prévisions locales par commune ──
// Independent point forecasts, so selecting a commune never downloads a new map.
const localFavorites=[
{id:'06126',name:'Saint-Martin-du-Var',lat:43.82250,lon:7.19120},
{id:'06088',name:'Nice',lat:43.70094,lon:7.26839},
{id:'colmiane',name:'La Colmiane',lat:44.07099,lon:7.22286,elevation:1500,reference:'Station',levels:[1500,1600,1800,1900]},
{id:'auron',name:'Auron',lat:44.2258982,lon:6.9303741,elevation:1600,reference:'Village',levels:[1600,1800,2000,2200,2450]},
{id:'isola2000',name:'Isola 2000',lat:44.18950,lon:7.14900,elevation:1912,reference:'Poste Météo-France',levels:[1800,1912,2000,2200,2400,2600]},
{id:'lafoux',name:'La Foux d’Allos',lat:44.290137,lon:6.569085,elevation:1800,reference:'Station',levels:[1800,2000,2200,2400,2600]},
{id:'praloup',name:'Pra Loup',lat:44.370151,lon:6.602503,elevation:1600,reference:'Station',levels:[1500,1600,1800,2000,2200,2500]}
];
let localPlaces=new Map(localFavorites.map(p=>[p.id,p])),localPlaceId='06126',localListReady=false,localListLoading=false,localRequest=null,localData=null,localHourlyMode='weather',localForecastCache=new Map();
try{localPlaceId=localStorage.getItem('meteoAtlas.localPlace')||'06126'}catch(e){}
const linkedStation=new URLSearchParams(location.search).get('station');
if (localPlaces.get(linkedStation)?.levels) localPlaceId=linkedStation;
const localAltitudeChoices=new Map();
let localRetryAt=0;
function localPointAtAltitude(p,choice){
 const value=String(choice??p.elevation??'auto');
 if(value==='native'&&p.levels)return {...p,elevation:undefined,altitudeMode:'native',altitudeLabel:'Maille native ECMWF'};
 if(p.levels&&p.levels.includes(Number(value)))return {...p,elevation:Number(value),altitudeMode:'fixed',altitudeLabel:Number(value)===p.elevation?p.reference:'Niveau choisi'};
 return {...p,altitudeMode:Number.isFinite(p.elevation)?'fixed':'auto',altitudeLabel:p.reference||'Relief local estimé'};
}
function localPointKey(p){return p.id+'/'+p.altitudeMode+'/'+(p.elevation??'auto')}
function syncAltitudeMenu(p){
 let el=$('localElevationSelect'),group=$('localElevationGroup');
 group.hidden=!p.levels;
 if(!p.levels)return localPointAtAltitude(p);
 let selected=localAltitudeChoices.get(p.id)??String(p.elevation);
 el.replaceChildren();
 for(let level of p.levels){let o=document.createElement('option');o.value=String(level);o.textContent=level+' m'+(level===p.elevation?' · '+p.reference:'');el.append(o)}
 let native=document.createElement('option');native.value='native';native.textContent='Maille ECMWF · sans correction';el.append(native);
 el.value=selected;if(!el.value)el.value=String(p.elevation);
 $('elevationText').textContent=el.value==='native'?'Maille native':Number(el.value).toLocaleString('fr-FR')+' m';
 return localPointAtAltitude(p,el.value)
}
function localMenu(){
 let select=$('localPlace');select.replaceChildren();
 let add=(group,p)=>{let o=document.createElement('option');o.value=p.id;o.textContent=p.name;group.append(o)};
 let fav=document.createElement('optgroup');fav.label='Favoris';for(let p of localFavorites)add(fav,p);select.append(fav);
 let rest=document.createElement('optgroup');rest.label='Autres communes du 06';
 for(let p of [...localPlaces.values()].filter(p=>!localFavorites.some(f=>f.id===p.id)).sort((a,b)=>a.name.localeCompare(b.name,'fr')))add(rest,p);
 if(rest.children.length)select.append(rest);
 select.value=localPlaces.has(localPlaceId)?localPlaceId:'06126';
}
async function loadLocalPlaces(){
 if(localListReady||localListLoading)return;localListLoading=true;let status=$('localListStatus');status.hidden=false;status.textContent='Chargement des communes…';
 try{
 let resp=await fetch('https://geo.api.gouv.fr/departements/06/communes?fields=nom,code,centre&format=json');if(!resp.ok)throw Error('API Geo');
 let data=await resp.json();if(!Array.isArray(data))throw Error('Liste invalide');
 const missingSelection=!localPlaces.has(localPlaceId);
 for(let p of data){let c=p.centre?.coordinates;if(!localPlaces.has(p.code)&&c?.length===2&&c.every(Number.isFinite))localPlaces.set(p.code,{id:p.code,name:p.nom,lat:c[1],lon:c[0]})}
 if(localPlaces.size<150)throw Error('Liste incomplète');
 localListReady=true;status.hidden=true;localMenu();if(missingSelection&&(zone==='nice'||localOnly)&&localPlaces.has(localPlaceId))loadLocalWeather();
 }catch(e){status.textContent='Liste des communes indisponible · actualiser pour réessayer';}finally{localListLoading=false}
}
const wxText=c=>c===100?'Pluie et neige':c===101?'Précipitations (type indéterminé)':c===0?'Temps clair':c===1?'Peu nuageux':c===2?'Partiellement nuageux':c===3?'Couvert':[45,48].includes(c)?'Brouillard':[51,53,55,56,57].includes(c)?'Bruine':[61,63,65,66,67].includes(c)?'Pluie':[71,73,75,77,85,86].includes(c)?'Neige':[80,81,82].includes(c)?'Averses':[95,96,99].includes(c)?'Orages':'Conditions indisponibles';
function wxIcon(c,day=true){
 const sun='<circle cx="12" cy="12" r="4.3" fill="#ffd45c"/><g stroke="#ffd45c" stroke-width="1.6" stroke-linecap="round"><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/></g>';
 const moon='<path fill="var(--wxmoon)" d="M17.9 15.9A8 8 0 0 1 8.1 6a8.6 8.6 0 1 0 9.8 9.9z"/><path fill="var(--wxmoon)" d="m17 2 1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/>';
 const cloud='<path fill="var(--wxcloud)" d="M6 17a4 4 0 0 1-.7-8A5.5 5.5 0 0 1 16 8.5a4.3 4.3 0 1 1 2.4 8.5z"/>';
 let b='';
 if(c===0)b=day?sun:moon;
 else if(c===1||c===2)b='<g transform="translate(-2 -3) scale(.8)">'+(day?sun:moon)+'</g><g transform="translate(2 3) scale(.9)">'+cloud+'</g>';
 else if(c===3)b=cloud;
 else if([45,48].includes(c))b=cloud+'<path d="M4 20h15M7 23h10" stroke="#b7c8e5" stroke-width="1.5" stroke-linecap="round"/>';
 else if(c===100)b=cloud+'<path d="m7 19-1 3" stroke="#59cbea" stroke-width="1.7" stroke-linecap="round"/><g fill="#eaf7ff"><circle cx="12" cy="22" r="1.2"/><circle cx="17" cy="20" r="1.2"/></g>';
 else if(c===101)b=cloud+'<path d="M7 21h10" stroke="#9baabc" stroke-width="1.5" stroke-dasharray="2 2"/>';
 else if([71,73,75,77,85,86].includes(c))b=cloud+'<g fill="#eaf7ff"><circle cx="7" cy="20" r="1.2"/><circle cx="12" cy="22" r="1.2"/><circle cx="17" cy="20" r="1.2"/></g>';
 else if([95,96,99].includes(c))b=cloud+'<path fill="#ffd45c" d="m12 16-4 5h4l-1 3 6-6h-4l1-2z"/>';
 else if(Number.isFinite(c))b=cloud+'<path d="m7 19-1 3m6-3-1 3m6-3-1 3" stroke="#59cbea" stroke-width="1.7" stroke-linecap="round"/>';
 else b='<path d="M7 12h10" stroke="#8c9bbb" stroke-width="2"/>';
 return '<svg viewBox="0 0 24 24" class="wx-icon" aria-hidden="true">'+b+'</svg>'
}
const localRound=x=>Number.isFinite(x)?Math.round(x)+'°':'—';
const localPercent=x=>Number.isFinite(x)?Math.round(x)+' %':'—';
function localRange(min,max,lo,hi){
 let span=Math.max(1,hi-lo),start=Math.max(0,Math.min(1,(min-lo)/span)),end=Math.max(start,Math.min(1,(max-lo)/span));return {start:start*100,width:Math.max(1,(end-start)*100)}
}
function tempColor(t){let stops=[[-15,[169,157,255]],[-5,[113,181,255]],[0,[86,216,253]],[7,[109,235,213]],[14,[209,239,130]],[20,[254,211,95]],[30,[255,163,85]],[40,[255,110,103]]];let i=0;while(i<stops.length-2&&t>stops[i+1][0])i++;let [a,x]=stops[i],[b,y]=stops[i+1],f=Math.max(0,Math.min(1,(t-a)/(b-a)));return 'rgb('+x.map((v,k)=>Math.round(v+(y[k]-v)*f)).join(',')+')'}
function showLocalHourly(){
 let panel=$('localHourlyPanel'),el=$('localHourly'),h=localData?.hourly;if(!h?.time?.length){panel.hidden=true;return}
 let start=localData.current.index;
 el.replaceChildren();let mode=localHourlyMode;
 for(let i=start;i<Math.min(h.time.length,start+24);i++){
 let cell=document.createElement('div');cell.className='hourly-cell';let hour=i===start?'Maint.':h.labels[i].replace(':00',' h'),day=h.is_day?.[i]!==0;
 let graphic=mode==='weather'?wxIcon(h.weather_code?.[i],day):mode==='rain'?wxIcon(h.weather_code?.[i],day):'<svg viewBox="0 0 24 24" class="wx-icon"><path d="M3 8h13a3 3 0 1 0-3-3M3 12h17M3 16h10a3 3 0 1 1-3 3" fill="none" stroke="var(--wxcloud)" stroke-width="1.6" stroke-linecap="round"/></svg>';
 let value=mode==='weather'?localRound(h.temperature_2m?.[i]):mode==='rain'?localPercent(h.precipitation_probability?.[i]):Number.isFinite(h.wind_speed_10m?.[i])?Math.round(h.wind_speed_10m[i])+' km/h':'—';
 cell.innerHTML='<small>'+hour+'</small>'+graphic+'<strong>'+value+'</strong>';el.append(cell)
 }
 panel.hidden=false
}
function showLocalWeather(data,p){
 // Keep the requested station panel in view when opened during a slow forecast request as the rows appear.
 const focusedPanel=document.activeElement?.closest('#bulletinPanel,#skiPanel,#skiOverview,#webcamPanel')||$('webcamPanel');
 const keepPanel=!localData&&!focusedPanel.hidden&&focusedPanel.contains(document.activeElement)
  &&focusedPanel.getBoundingClientRect().top<innerHeight&&focusedPanel.getBoundingClientRect().bottom>0;
 localData=data;let cur=data.current||{},d=data.daily,el=$('localDaily');el.replaceChildren();$('localPlaceName').textContent=p.name;$('localNow').innerHTML='<span class="current-temp">'+localRound(cur.temperature_2m)+'</span><span class="conditions">'+wxIcon(cur.weather_code,cur.is_day!==0)+wxText(cur.weather_code)+'</span>';
 $('localExtremes').textContent='Max. '+localRound(d.temperature_2m_max?.[0])+'    Min. '+localRound(d.temperature_2m_min?.[0]);
 const elevation=Number.isFinite(data.elevation)?Math.round(data.elevation):null;
 $('localAltitude').textContent='Ensemble ECMWF · '+(elevation===null?'':elevation.toLocaleString('fr-FR')+' m · ')+(p.altitudeLabel||'Relief local estimé');
 let valid=[...(d.temperature_2m_min||[]),...(d.temperature_2m_max||[])].filter(Number.isFinite),lo=valid.length?Math.min(...valid):0,hi=valid.length?Math.max(...valid):1;
 $('localDailyTitle').textContent='Prévisions à '+d.time.length+' jour'+(d.time.length>1?'s':'');
 for(let i=0;i<Math.min(10,d.time.length);i++){
 let min=d.temperature_2m_min[i],max=d.temperature_2m_max[i],prob=d.precipitation_probability_day?.[i]??d.precipitation_probability_max?.[i],dailyExact=Number.isFinite(d.precipitation_probability_day?.[i]),code=d.weather_code?.[i],today=i===0,day=today?'Auj.':new Intl.DateTimeFormat('fr-FR',{weekday:'short',timeZone:'Europe/Paris'}).format(new Date(d.time[i]+'T12:00:00Z'));day=day.charAt(0).toUpperCase()+day.slice(1);
 let row=document.createElement('button');row.type='button';row.className='daily-row';row.onclick=()=>openDay(i);row.setAttribute('aria-label',day+' : '+wxText(code)+', '+localRound(min)+' à '+localRound(max)+(Number.isFinite(prob)?(dailyExact?', risque de précipitations sur la journée ':', maximum horaire de probabilité ')+localPercent(prob):''));
 row.innerHTML='<span class="daily-day"></span><span class="daily-symbol">'+wxIcon(code,!today||cur.is_day!==0)+(Number.isFinite(prob)&&prob>=20?'<small>'+localPercent(prob)+(dailyExact?'':' max')+'</small>':'')+'</span><span class="daily-min">'+localRound(min)+'</span><span class="daily-track"></span><span class="daily-max">'+localRound(max)+'</span>';
 row.querySelector('.daily-day').textContent=day;
 if(Number.isFinite(min)&&Number.isFinite(max)){let range=localRange(min,max,lo,hi),fill=document.createElement('i');fill.style.left=range.start+'%';fill.style.width=range.width+'%';fill.style.background='linear-gradient(90deg,'+tempColor(min)+','+tempColor(max)+')';row.querySelector('.daily-track').append(fill);if(today&&Number.isFinite(cur.temperature_2m)){let dot=document.createElement('b');dot.style.left=Math.max(range.start,Math.min(range.start+range.width,(cur.temperature_2m-lo)/Math.max(1,hi-lo)*100))+'%';row.querySelector('.daily-track').append(dot)}}
 el.append(row)
 }
 $('localWxStatus').textContent='';$('localWxStatus').hidden=true;showLocalHourly();
 if(keepPanel)focusedPanel.scrollIntoView({block:focusedPanel.id==='webcamPanel'?'center':'start',behavior:'instant'})
}

// ── 10 · Prévisions locales d’ensemble ──
// Local forecast: one ensemble response, one model, common precipitation members.
const POINT_MODEL='ecmwf_ifs025_ensemble',POINT_SOURCE='ECMWF IFS ensemble mondial · 0,25° (~25 km) via Open-Meteo';
const POINT_VARS=['temperature_2m','apparent_temperature','weather_code','precipitation','wind_speed_10m','wind_gusts_10m','relative_humidity_2m','visibility','pressure_msl','uv_index','is_day','cloud_cover'];
const POINT_PHASE_VARS=['snowfall_water_equivalent','snowfall'];
function memberSeries(h,k){return memberKeys(h,k).map(n=>h[n])}
function memberKeys(h,k){return Object.keys(h).filter(n=>(n===k||n.startsWith(k+'_member')&&/^\d+$/.test(n.slice((k+'_member').length)))&&Array.isArray(h[n]))}
// Partition the same members and interval as the total; missing phase stays unknown.
function pointPhase(h,end,keys=memberKeys(h,'precipitation')){
 let rain=0,snow=0,unknown=0,n=0;
 for(let k of keys){
  let p=h[k][end];if(!Number.isFinite(p)||p<0)continue;
  n++;if(p===0)continue;
  let suffix=k.slice('precipitation'.length),we=h['snowfall_water_equivalent'+suffix]?.[end],cm=h['snowfall'+suffix]?.[end];
  const sw=Number.isFinite(we)?we:Number.isFinite(cm)?cm/.7:null;
  // Sans erreur de codage fournie, une neige supérieure au total ne permet
  // pas de conclure à 100 % de neige. Conserver le total de ce membre.
  if(sw===null||sw<0||sw>p){unknown+=p;continue}
  snow+=sw;rain+=p-sw;
 }
 return n>=41?{rain:rain/n,snow:snow/n,unknown:unknown/n}:{rain:null,snow:null,unknown:null}
}
function pointPhaseCode(code,rain,snow,unknown){
 if(![rain,snow,unknown].every(Number.isFinite))return null;
 let total=rain+snow+unknown;
 if(unknown>0&&unknown>=total*.5)return 101;
 if(total<.1)return code;
 if(snow>=.05&&snow>=.15*(rain+snow)){
  if(rain>=.05&&rain>=.15*(rain+snow))return 100;
  return snow>=2?75:snow>=.5?73:71
 }
 if(rain>=.05){if([95,96,99].includes(code))return code;return rain>=2?65:rain>=.5?63:61}
 return unknown>0?101:code
}
function completeSum(a){return a.length&&a.every(Number.isFinite)?a.reduce((x,y)=>x+y,0):null}
function average(a){return a.length?a.reduce((s,x)=>s+x,0)/a.length:null}
function modeCode(a){if(!a.length)return null;let counts=new Map();for(let x of a)counts.set(x,(counts.get(x)||0)+1);return [...counts].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0][0]}
function pointDaylight(t,p){
 let d=new Date(t.slice(0,10)+'T12:00Z'),n=Math.floor((d-Date.UTC(d.getUTCFullYear(),0,1))/86400000)+1,dec=23.44*Math.PI/180*Math.sin(2*Math.PI*(284+n)/365),lat=p.lat*Math.PI/180;
 let half=Math.acos(Math.max(-1,Math.min(1,-Math.tan(lat)*Math.tan(dec))))*12/Math.PI;
 let zoneHour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',hour:'2-digit',hourCycle:'h23'}).format(d)),solarNoon=12+(zoneHour-12)-p.lon/15;
 let hour=Number(t.slice(11,13))+Number(t.slice(14,16))/60;
 return hour>=solarNoon-half&&hour<solarNoon+half?1:0
}
// Les heures Unix conservent les deux 02 h de l’automne. Reconstituer la grille
// avant de lire les cumuls empêche un trou de déplacer l’heure suivante.
const pointClock=new Intl.DateTimeFormat('sv-SE',{
 timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
function pointAxis(source,now){
 const hour=Math.floor(now/3600000)*3600;
 const paris=seconds=>pointClock.format(seconds*1000).replace(' ','T');
 const numeric=typeof source[0]==='number';
 const index=new Map(),times=[],labels=[],starts=[],ends=[];
 let previous=-Infinity;
 for(let [i,t] of source.entries()){
  // Les anciennes séries ISO sans décalage sont déjà en heure de Paris.
  if(!numeric)t=Date.parse(t+'Z')/1000;
  if(!Number.isInteger(t)||t%3600||t<=previous)throw Error('Échéances invalides ou ambiguës');
  previous=t;index.set(t,i);
 }
 const today=numeric?paris(hour).slice(0,10):source[0].slice(0,10);
 const utcDay=Date.parse(today+'T00:00Z')/1000;
 const limit=new Date((utcDay+10*86400)*1000).toISOString().slice(0,10);
 let current=-1;
 for(let t=utcDay-2*3600;t<utcDay+10*86400;t+=3600){
  const stamp=numeric?paris(t):new Date(t*1000).toISOString().slice(0,16);
  if(stamp.slice(0,10)<today||stamp.slice(0,10)>=limit)continue;
  if(t===hour)current=times.length;
  const label=stamp.slice(11,16);
  if(stamp===times.at(-1)){
   labels[labels.length-1]+=' UTC+2';
   labels.push(label+' UTC+1');
  }else labels.push(label);
  times.push(stamp);
  starts.push(index.get(t)??-1);
  ends.push(index.get(t+3600)??-1);
 }
 if(numeric&&(current<0||starts[current]<0))throw Error('Heure courante absente');
 return {times,labels,starts,ends,current};
}
function buildPointForecast(raw,p,now=Date.now()){
 if(!Array.isArray(raw?.hourly?.time)||!raw.hourly.time.length)throw Error('Série horaire absente');
 const units={temperature_2m:'°C',apparent_temperature:'°C',precipitation:'mm',wind_speed_10m:'km/h',
  wind_gusts_10m:'km/h',relative_humidity_2m:'%',visibility:'m',pressure_msl:'hPa',cloud_cover:'%',
  snowfall_water_equivalent:'mm',snowfall:'cm'};
 const h={time:raw.hourly.time};
 for(const [key,values] of Object.entries(raw.hourly)){
  const name=key.replace(/_member\d+$/,''),unit=raw.hourly_units?.[key];
  if(unit&&units[name]&&units[name]!==unit)continue;
  if(Array.isArray(values)&&values.length===h.time.length)h[key]=values;
 }
 let groups=Object.fromEntries(POINT_VARS.map(k=>[k,memberSeries(h,k)])),prec=groups.precipitation;
 if(prec.length<41||groups.temperature_2m.length<41)throw Error('Ensemble incomplet');
 const {times,labels,starts,ends,current:at}=pointAxis(h.time,now);
 const dates=[...new Set(times.map(t=>t.slice(0,10)))],precKeys=memberKeys(h,'precipitation');
 const hourly={time:times,labels,precipitation_probability:[],rain_amount:[],snow_water_amount:[],unknown_precipitation:[]},counts=[],sources=[];
 for(let k of POINT_VARS)hourly[k]=[];
 // Amounts provided by API refer to the preceding hour; display at the
 // beginning of that interval, together with the probability of that interval.
 for(const [slot,t] of times.entries()){
  const j=starts[slot],end=ends[slot];
  let v=prec.map(a=>a[end]).filter(x=>Number.isFinite(x)&&x>=0),valid=v.length>=41;
  hourly.precipitation.push(valid?average(v):null);
  let phase=pointPhase(h,end,precKeys);hourly.rain_amount.push(phase.rain);hourly.snow_water_amount.push(phase.snow);hourly.unknown_precipitation.push(phase.unknown);
  hourly.precipitation_probability.push(valid?Math.round(v.filter(x=>x>.1).length/v.length*100):null);
  counts.push(valid?v.length:null);sources.push(valid?POINT_SOURCE:null);
  for(let k of POINT_VARS){
   if(k==='precipitation')continue;
   const vals=groups[k].map(a=>{
    if(k==='wind_gusts_10m')return a[end]; // maximum de l’heure terminée
    if(k==='weather_code'){
     if(a[end]>=51)return a[end]; // précipitations de l’heure terminée
     return a[j]<=48?a[j]:null; // nébulosité ou brouillard instantané
    }
    return a[j];
   }).filter(Number.isFinite);
   let val=k==='weather_code'||k==='is_day'?modeCode(vals):vals.length>=41?average(vals):null;
   if(k==='is_day'&&val===null)val=pointDaylight(t,p);
   hourly[k].push(val);
  }
  let i=hourly.weather_code.length-1;
  if(hourly.weather_code[i]===null&&Number.isFinite(hourly.cloud_cover[i])){let c=hourly.cloud_cover[i];hourly.weather_code[i]=c<15?0:c<40?1:c<80?2:3}
  hourly.weather_code[i]=pointPhaseCode(hourly.weather_code[i],phase.rain,phase.snow,phase.unknown);
 }
 let daily={time:dates,temperature_2m_min:[],temperature_2m_max:[],weather_code:[],precipitation_probability_day:[],precipitation_probability_max:[]};
 let daySources=[];
 for(let date of dates){let ix=times.map((t,i)=>t.startsWith(date)?i:-1).filter(i=>i>=0),temps=ix.map(i=>hourly.temperature_2m[i]).filter(Number.isFinite),codes=ix.map(i=>hourly.weather_code[i]).filter(Number.isFinite),probs=ix.map(i=>hourly.precipitation_probability[i]).filter(Number.isFinite);
  daily.temperature_2m_min.push(temps.length===ix.length?Math.min(...temps):null);daily.temperature_2m_max.push(temps.length===ix.length?Math.max(...temps):null);
  let dailyCode=codes.length===ix.length?Math.max(...codes):null,sumPhase=k=>completeSum(ix.map(i=>hourly[k][i]));
  daily.weather_code.push(pointPhaseCode(dailyCode,sumPhase('rain_amount'),sumPhase('snow_water_amount'),sumPhase('unknown_precipitation')));
  let complete=ix.length>=23&&ix.length<=25?prec.filter(a=>ix.every(i=>Number.isFinite(a[ends[i]])&&a[ends[i]]>=0)):[];
  let risk=complete.length>=41?Math.round(complete.filter(a=>ix.some(i=>a[ends[i]]>.1)).length/complete.length*100):null;
  daily.precipitation_probability_day.push(risk);daily.precipitation_probability_max.push(probs.length?Math.max(...probs):null);daySources.push(Number.isFinite(risk)?POINT_SOURCE:null);
 }
 // Count contiguous days that actually contain usable forecasts, not just timestamps.
 let available=0;
 for(let i=0;i<dates.length;i++){
  let ix=times.map((t,j)=>t.startsWith(dates[i])?j:-1).filter(j=>j>=0),valid=ix.filter(j=>Number.isFinite(hourly.temperature_2m[j])&&Number.isFinite(hourly.precipitation_probability[j]));
  if(!valid.length||(i>0&&valid.length!==ix.length)||ix.length<23)break;
  available++;
 }
 if(!available)throw Error('Température ou précipitations indisponibles');
 for(let k of Object.keys(daily))daily[k]=daily[k].slice(0,available);
 daySources.length=available;
 let stop=times.findIndex(t=>!daily.time.includes(t.slice(0,10)));if(stop>=0){for(let k of Object.keys(hourly))hourly[k]=hourly[k].slice(0,stop);counts.length=stop;sources.length=stop;}

 const i=at>=0&&at<hourly.time.length?at:0;
 const current={index:i,epoch:h.time[starts[i]],time:hourly.time[i],temperature_2m:hourly.temperature_2m[i],weather_code:hourly.weather_code[i],is_day:hourly.is_day[i]};
 return {hourly,daily,current,elevation:raw.elevation,pointSource:POINT_SOURCE,riskMeta:{counts,hourSources:sources,daySources}};
}
async function loadLocalWeather(force=false){
 if(!localOnly&&zone!=='nice')return;
 const base=localPlaces.get(localPlaceId)||localFavorites[0],p=syncAltitudeMenu(base),cacheKey=localPointKey(p);
 if(!force&&localRequest?.key===cacheKey&&!localRequest.signal.aborted)return;
 localRequest?.abort();
 const cache=localForecastCache.get(cacheKey),status=$('localWxStatus');
 $('localPlaceName').textContent=p.name;
 syncWebcams(p);syncSki(p,force);
 function usable(){
  return cache&&cache.data.current.epoch===Math.floor(Date.now()/3600000)*3600;
 }
 function present(data){
  showLocalWeather(data,p);
  const days=data.daily.time.length;
  if(days<10){
   status.hidden=false;
   status.textContent=(days===1?'Un seul jour disponible':days+' jours disponibles')+' dans l’ensemble ECMWF.';
  }
  if($('dayDialog').open){
   if(data.daily.time[dayIndex]){$('dayTabs').replaceChildren();renderDay()}
   else $('dayDialog').close();
  }
 }
 if(!force&&usable()&&Date.now()-cache.at<15*60000){localRequest=null;present(cache.data);return}
 // Un cache d’une autre heure ne doit jamais être légendé « Maint. ».
 if(usable())present(cache.data);
 else{
  if($('dayDialog').open)$('dayDialog').close();
  localData=null;$('localNow').textContent='—';$('localExtremes').textContent='';$('localAltitude').textContent='';
  $('localDaily').replaceChildren();$('localDailyTitle').textContent='Prévisions journalières';$('localHourlyPanel').hidden=true;
 }
 status.hidden=false;status.textContent='Chargement des prévisions ECMWF…';
 const request=new AbortController(),signal=request.signal;
 request.key=cacheKey;localRequest=request;
 let expired=false;
 const timeout=setTimeout(()=>{expired=true;request.abort()},25000);
 try{
  if(Date.now()<localRetryAt)throw Error('Quota Open-Meteo atteint');
  // Réduire les variables uniquement si le fournisseur refuse la liste.
  // Une panne, une réponse périmée ou un quota ne justifie pas de relance.
  let data;
  for(const vars of [[...POINT_VARS,...POINT_PHASE_VARS], [...POINT_VARS,'snowfall'],
       ['temperature_2m','precipitation','cloud_cover','wind_speed_10m','pressure_msl']]){
   const q=new URLSearchParams({latitude:String(p.lat),longitude:String(p.lon),models:POINT_MODEL,hourly:vars.join(','),
    forecast_days:'11',past_days:'1',timezone:'GMT',timeformat:'unixtime'});
   if(p.altitudeMode==='native')q.set('elevation','nan');else if(Number.isFinite(p.elevation))q.set('elevation',String(p.elevation));
   const resp=await fetch('https://ensemble-api.open-meteo.com/v1/ensemble?'+q,{signal,cache:'no-store'});
   if(signal.aborted||request!==localRequest)return;
   if(resp.status===429){
    const retry=resp.headers.get('Retry-After');
    localRetryAt=Math.max(Date.now()+60000,(/^\d+$/.test(retry)?Date.now()+1000*Number(retry):Date.parse(retry))||0);
   }
   if(resp.status===400)continue;
   if(!resp.ok)throw Error('HTTP '+resp.status);
   const raw=await resp.json();
   if(signal.aborted||request!==localRequest)return;
   if(!Number.isFinite(raw?.hourly?.time?.[0]))throw Error('Horodatage UTC absent');
   if(Number.isFinite(p.elevation)&&p.elevation!==raw.elevation)throw Error('Altitude incompatible');
   data=buildPointForecast(raw,p);
   break;
  }
  if(!data)throw Error('Ensemble indisponible');
  if(signal.aborted||request!==localRequest||(!localOnly&&zone!=='nice'))return;
  localForecastCache.set(cacheKey,{data,at:Date.now()});
  while(localForecastCache.size>12)localForecastCache.delete(localForecastCache.keys().next().value);
  present(data);
 }catch(e){
  if(request!==localRequest||signal.aborted&&!expired)return;
  if(usable())present(cache.data);
  status.hidden=false;
  status.textContent=(usable()?'Prévisions en cache depuis '+Math.round((Date.now()-cache.at)/60000)+' min · ':'')+
   (Date.now()<localRetryAt?'Quota Open-Meteo atteint · réessayer ultérieurement':'Ensemble ECMWF indisponible · actualiser pour réessayer');
 }finally{
  clearTimeout(timeout);
  if(localRequest===request)localRequest=null;
 }
}

// ── 11 · Graphiques et détail journalier ──
const dayMetrics={temperature_2m:{name:'Conditions météo',unit:'°C',step:5},apparent_temperature:{name:'Conditions météo',unit:'°C',step:5},uv_index:{name:'Indice UV',unit:'',step:2,zero:true},wind_speed_10m:{name:'Vent',unit:'km/h',step:10,zero:true},precipitation:{name:'Précipitations',unit:'mm',step:1,zero:true,bars:true},relative_humidity_2m:{name:'Humidité',unit:'%',step:20,zero:true,max:100},visibility:{name:'Visibilité',unit:'km',step:5,zero:true,factor:.001},pressure_msl:{name:'Pression',unit:'hPa',step:5},precipitation_probability:{name:'Risque de précipitations',unit:'%',step:20,zero:true,max:100}};
let dayIndex=0,dayApparent=false,daySelectedHour=12,dayHourCount=24,scrub=false;
function daySeries(h,key,ix){let f=dayMetrics[key].factor||1;return ix.map(i=>Number.isFinite(h[key]?.[i])?h[key][i]*f:null)}
function dayNumber(v,unit,decimal=0){return Number.isFinite(v)?v.toLocaleString('fr-FR',{maximumFractionDigits:decimal})+(unit?' '+unit:''):'—'}
function phaseReadout(rain,snow,unknown){
 if(![rain,snow,unknown].every(Number.isFinite))return 'Type non disponible';
 let parts=[];
 if(!unknown||rain>0)parts.push('Pluie '+dayNumber(rain,'mm',2));
 if(!unknown||snow>0)parts.push('Neige '+dayNumber(snow,'mm équiv. eau',2));
 if(unknown>0)parts.push('Type inconnu '+dayNumber(unknown,'mm',2));
 return parts.join(' · ');
}
function dayChart(vals,key,highlight=-1,secondary=null,phase=null,times=null){
 let m=dayMetrics[key],valid=[...vals,...(secondary||[])].filter(Number.isFinite);
 if(!valid.length)return '<p class="day-empty">Données indisponibles pour ce paramètre.</p>';
 let max=Math.max(...valid),min=Math.min(...valid),step=m.step;
 if(m.max===undefined)step=Math.max(step,Math.ceil((max-(m.zero?0:min))/5/step)*step);
 let lo=m.zero?0:Math.floor(min/step)*step,hi=m.max??Math.max(lo+step,Math.ceil(max/step)*step);
 if(hi===lo)hi=lo+step;
 let w=340,h=220,L=6,R=45,T=12,B=32,pw=w-L-R,ph=h-T-B,dx=pw/Math.max(1,vals.length-1),x=i=>L+i*dx,y=v=>T+(hi-v)/(hi-lo)*ph;
 let svg='<svg class="day-svg" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+m.name+' heure par heure"><defs><linearGradient id="wxArea-'+key+'" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#57c5d5" stop-opacity=".42"/><stop offset="1" stop-color="#57c5d5" stop-opacity=".04"/></linearGradient></defs>';
 for(let v=lo;v<=hi+1e-8;v+=step){let yy=y(v);svg+='<path d="M'+L+' '+yy+'H'+(w-R)+'" stroke="var(--line)" stroke-width="1"/><text x="'+(w-R+7)+'" y="'+(yy+4)+'" fill="var(--muted)" font-size="10">'+Math.round(v)+(m.unit==='%'?' %':m.unit==='°C'?'°':'')+'</text>'}
 for(let hour of [0,6,12,18]){let i=times?times.findIndex(t=>Number(t.slice(11,13))===hour):hour;if(i<0||i>=vals.length)continue;let xx=x(i);svg+='<path d="M'+xx+' '+T+'V'+(h-B)+'" stroke="var(--line)" stroke-dasharray="3 3"/><text x="'+xx+'" y="'+(h-10)+'" fill="var(--muted)" font-size="10">'+String(hour).padStart(2,'0')+' h</text>'}
 const line=(values,color,area)=>{let result='',segment=[];const flush=()=>{if(!segment.length)return;let d=segment.map((p,j)=>(j?'L':'M')+p[0]+' '+p[1]).join(' ');if(area)result+='<path d="'+d+' L'+segment.at(-1)[0]+' '+(h-B)+' L'+segment[0][0]+' '+(h-B)+' Z" fill="url(#wxArea-'+key+')"/>';result+='<path d="'+d+'" stroke="'+color+'" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>';if(segment.length===1)result+='<circle cx="'+segment[0][0]+'" cy="'+segment[0][1]+'" r="2" fill="'+color+'"/>';segment=[]};values.forEach((v,i)=>{if(Number.isFinite(v))segment.push([x(i),y(v)]);else flush()});flush();return result};
 if(m.bars){
  for(let i=0;i<vals.length;i++){
   let v=vals[i],xx=x(i),bw=Math.max(2,dx*.65);
   if(!Number.isFinite(v)){svg+='<text x="'+xx+'" y="'+(y(0)-4)+'" text-anchor="middle" fill="var(--muted)" font-size="10">—</text>';continue}
   if(v<=0)continue;
   let rain=phase?.rain[i],snow=phase?.snow[i],unknown=phase?.unknown[i],base=0;
   let parts=[rain,snow,unknown].every(Number.isFinite)?[['#59cbfa',rain],['#ffffff',snow],['#b396cf',unknown]]:[['#b396cf',v]];
   for(let [fill,amount] of parts){let next=Math.min(v,base+Math.max(0,amount));if(next>base){svg+='<rect x="'+(xx-bw/2)+'" y="'+y(next)+'" width="'+bw+'" height="'+(y(base)-y(next))+'" fill="'+fill+'"'+(fill==='#ffffff'?' stroke="#8a98ab" stroke-width=".7"':'')+'/>';base=next}}
  }
  if(secondary)svg+=line(secondary,'#969ca8',false)
 }
 else{svg+=line(vals,'#8ee7ff',key!=='precipitation_probability');if(secondary)svg+=line(secondary,'#a4a8b3',false)}
 if(Number.isFinite(vals[highlight])){let xx=x(highlight),yy=y(vals[highlight]);svg+='<path d="M'+xx+' '+T+'V'+(h-B)+'" stroke="var(--muted)" stroke-dasharray="3 3"/><circle cx="'+xx+'" cy="'+yy+'" r="4" fill="'+(m.bars&&phase?.snow[highlight]>phase?.rain[highlight]?'#ffffff':m.bars&&phase?.unknown[highlight]>0?'#b396cf':'#8ee7ff')+'" stroke="var(--panel)" stroke-width="2"/>'}
 if(m.bars&&highlight>=0){let xx=Math.max(44,Math.min(w-R-38,x(highlight)));svg+='<rect x="'+(xx-38)+'" y="12" width="76" height="22" rx="5" fill="var(--panel)" stroke="var(--line)"/><text x="'+xx+'" y="27" text-anchor="middle" fill="var(--text)" font-size="12">'+dayNumber(vals[highlight],'mm',2)+'</text>'}
 return svg+'</svg>'
}
function openDay(i){if(!localData?.daily?.time?.[i])return;$('dayTabs').replaceChildren();dayIndex=i;dayApparent=false;$('dayMetric').value='temperature_2m';daySelectedHour=localData.hourly.time.filter(t=>t.startsWith(localData.daily.time[i])).findIndex(t=>t.endsWith('T12:00'));scrub=false;renderDay();if(!$('dayDialog').open)$('dayDialog').showModal();$('dayTabs').querySelector('.active')?.scrollIntoView({block:'nearest',inline:'center'})}
function renderDay(){
 let d=localData?.daily,h=localData?.hourly;if(!d?.time?.[dayIndex]||!h?.time)return;
 let date=d.time[dayIndex],ix=h.time.map((t,i)=>t.startsWith(date)?i:-1).filter(i=>i>=0),times=ix.map(i=>h.time[i]);
 let key=$('dayMetric').value;if(key==='temperature_2m'&&dayApparent)key='apparent_temperature';let m=dayMetrics[key],vals=daySeries(h,key,ix),finite=vals.filter(Number.isFinite),max=finite.length?Math.max(...finite):null,min=finite.length?Math.min(...finite):null,prob=daySeries(h,'precipitation_probability',ix),risk=prob.filter(Number.isFinite);
 dayHourCount=ix.length;daySelectedHour=Math.max(0,Math.min(Math.max(0,ix.length-1),daySelectedHour));let chosen=daySelectedHour;
 $('dayTitle').textContent=m.name;$('dayDate').textContent=new Intl.DateTimeFormat('fr-FR',{dateStyle:'full',timeZone:'Europe/Paris'}).format(new Date(date+'T12:00Z'));
 let tabs=$('dayTabs');if(tabs.childElementCount!==d.time.length){tabs.replaceChildren();d.time.forEach((t,i)=>{let b=document.createElement('button');b.type='button';let date=new Date(t+'T12:00Z');b.innerHTML='<small>'+new Intl.DateTimeFormat('fr-FR',{weekday:'short',timeZone:'Europe/Paris'}).format(date)+'</small><strong>'+t.slice(8)+'</strong>';b.onclick=()=>{
  const selected=h.time.filter(stamp=>stamp.startsWith(d.time[dayIndex]))[daySelectedHour]?.slice(11);
  const next=h.time.filter(stamp=>stamp.startsWith(t)).findIndex(stamp=>stamp.slice(11)===selected);
  if(next>=0)daySelectedHour=next;
  dayIndex=i;renderDay()
 };tabs.append(b)})}
 [...tabs.children].forEach((b,i)=>{b.classList.toggle('active',i===dayIndex);b.setAttribute('aria-pressed',String(i===dayIndex))});
 let summary=finite.length<ix.length&&key!=='precipitation'?'Série incomplète':key==='precipitation'?(finite.length===ix.length&&finite.length?dayNumber(finite.reduce((a,b)=>a+b,0),'mm',1):'Cumul incomplet'):key==='temperature_2m'||key==='apparent_temperature'?dayNumber(max,'°')+' / '+dayNumber(min,'°'):dayNumber(max,m.unit,1);
 $('daySummary').textContent=key==='precipitation'&&scrub?dayNumber(vals[chosen],'mm',2)+' · '+(h.labels[ix[chosen]]||'—'):summary;$('daySymbols').innerHTML=key==='temperature_2m'||key==='apparent_temperature'?ix.filter((_,i)=>i%2===0).map(i=>wxIcon(h.weather_code?.[i],h.is_day?.[i]!==0)).join(''):'';
 let gust=key==='wind_speed_10m'?ix.map(i=>Number.isFinite(h.wind_gusts_10m?.[i])?h.wind_gusts_10m[i]:null):null;
 if(gust&&!gust.some(Number.isFinite))gust=null;
 let phase=key==='precipitation'?{rain:ix.map(i=>h.rain_amount?.[i]??null),snow:ix.map(i=>h.snow_water_amount?.[i]??null),unknown:ix.map(i=>h.unknown_precipitation?.[i]??null)}:null;
 $('dayPhaseLegend').hidden=!phase;
 $('dayGraph').innerHTML=dayChart(vals,key,scrub?chosen:-1,gust,phase,times);$('dayFeel').hidden=!['temperature_2m','apparent_temperature'].includes(key);$('dayActual').classList.toggle('active',!dayApparent);$('dayApparent').classList.toggle('active',dayApparent);
 $('daySource').textContent='Source : '+localData.pointSource+(gust?' · ligne grise des rafales maximales de l’heure qui commence, en moyenne sur les membres':key==='precipitation'?' · quantité moyenne sur l’heure qui commence · neige en mm équivalent eau, estimée à partir des cm si nécessaire':' · '+(key==='temperature_2m'||key==='apparent_temperature'?'moyenne des membres':'prévision ensemble'));
 $('dayRead').textContent=!scrub&&key==='precipitation'?'Total de la journée · glisser pour lire une heure':(h.labels[ix[chosen]]||'—')+' · '+dayNumber(vals[chosen],m.unit, key==='precipitation'?2:key==='visibility'||key==='uv_index'?1:0)+(gust?' · rafales '+dayNumber(gust[chosen],'km/h'):'');
 if(phase){
  let amount=a=>scrub?a[chosen]:completeSum(a);
  $('dayRead').textContent+=' · '+phaseReadout(amount(phase.rain),amount(phase.snow),amount(phase.unknown));
  if(finite.length<ix.length)$('daySource').textContent+=' · Un tiret indique une heure indisponible.';
 }
 let dailyRisk=d.precipitation_probability_day?.[dayIndex];$('dayRiskText').textContent=Number.isFinite(dailyRisk)?'Risque sur la journée : '+dayNumber(dailyRisk,'%')+(risk.length?' · maximum horaire : '+dayNumber(Math.max(...risk),'%'):''):risk.length?'Maximum horaire : '+dayNumber(Math.max(...risk),'%')+' · risque journalier indisponible':'Probabilité indisponible';$('dayRisk').innerHTML=dayChart(prob,'precipitation_probability',scrub?chosen:-1,null,null,times);
 let hour=h.labels[ix[chosen]]||'—';
 let countMembers=localData.riskMeta?.counts?.[ix[chosen]],hourSource=localData.riskMeta?.hourSources?.[ix[chosen]],daySource=localData.riskMeta?.daySources?.[dayIndex];$('dayRiskRead').textContent=Number.isFinite(prob[chosen])?hour+' · '+dayNumber(prob[chosen],'%')+(Number.isFinite(countMembers)?' · '+countMembers+' scénarios':''):hour+' · risque indisponible';$('dayRiskSource').textContent=(hourSource?'Source horaire : '+hourSource+(Number.isFinite(countMembers)?' · seuil > 0,1 mm pendant l’heure qui commence. Pas horaire éventuellement interpolé.':' · calcul fourni par le service, sans détail des membres.'):'Aucune probabilité disponible à cette heure.')+(daySource?' Risque journalier : '+daySource+'.':' Aucun risque journalier calculé à partir des membres.');
 for(let id of ['dayGraph','dayRisk']){let el=$(id);el.setAttribute('aria-valuemax',String(Math.max(0,dayHourCount-1)));el.setAttribute('aria-valuenow',String(chosen));el.setAttribute('aria-valuetext',id==='dayGraph'?$('dayRead').textContent:$('dayRiskRead').textContent)}

}
$('dayClose').onclick=()=>$('dayDialog').close();$('dayMetric').onchange=renderDay;$('dayActual').onclick=()=>{dayApparent=false;renderDay()};$('dayApparent').onclick=()=>{dayApparent=true;renderDay()};function selectDayHour(index){let next=Math.max(0,Math.min(Math.max(0,dayHourCount-1),index));if(next!==daySelectedHour){daySelectedHour=next;renderDay()}}
function graphHour(clientX,left,width,count){if(width<=0||count<2)return 0;let x=(clientX-left)/width*340;return Math.max(0,Math.min(count-1,Math.round((x-6)/289*(count-1))))}
for(let id of ['dayGraph','dayRisk']){
 let el=$(id),active=null,startX=0,startY=0,dragging=false;
 function update(e){let svg=el.querySelector('svg');if(!svg)return;let r=svg.getBoundingClientRect();selectDayHour(graphHour(e.clientX,r.left,r.width,dayHourCount))}
 el.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0||!el.querySelector('svg'))return;active=e.pointerId;scrub=true;startX=e.clientX;startY=e.clientY;dragging=false;el.setPointerCapture(e.pointerId);update(e);renderDay()});
 el.addEventListener('pointermove',e=>{if(active!==e.pointerId)return;let dx=Math.abs(e.clientX-startX),dy=Math.abs(e.clientY-startY);if(!dragging&&dy>10&&dy>dx)return;if(dx>4)dragging=true;if(dragging)update(e)});
 el.addEventListener('pointerup',e=>{if(active!==e.pointerId)return;active=null;dragging=false;scrub=false;renderDay()});
 for(let type of ['pointercancel','lostpointercapture'])el.addEventListener(type,()=>{active=null;dragging=false;if(scrub){scrub=false;renderDay()}});
 el.addEventListener('keydown',e=>{let i=daySelectedHour;if(e.key==='ArrowRight'||e.key==='ArrowUp')i++;else if(e.key==='ArrowLeft'||e.key==='ArrowDown')i--;else if(e.key==='Home')i=0;else if(e.key==='End')i=dayHourCount-1;else return;e.preventDefault();scrub=true;if(i===daySelectedHour)renderDay();else selectDayHour(i)});
 el.addEventListener('blur',()=>{if(scrub&&active===null){scrub=false;renderDay()}});
}


// ── Webcams des stations ──
// The provider controls capture times. Never label the time of a fetch as the image time.
function initWebcams(){
 const stations=stationWebcams(),selected=new Map();
 const panel=$('webcamPanel'),jump=$('webcamJump'),menu=$('webcamSelect'),media=$('webcamMedia');
 const message=$('webcamMessage'),stamp=$('webcamTime'),info=$('webcamInfo');
 const dateFormat=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
 let station=null,view=null,request=null,retry=0,imageUrl=null;
 let inView=!('IntersectionObserver' in window);
 function stopMedia(){
  clearTimeout(retry);
  request?.abort();request=null;
  media.replaceChildren();media.classList.remove('panorama');
  media.removeAttribute('tabindex');
  if(imageUrl)URL.revokeObjectURL(imageUrl);
  imageUrl=null;
  message.textContent='';stamp.textContent='';info.textContent='';
  stamp.classList.remove('stale')
 }
 function visible(){return view&&inView&&!document.hidden}
 async function refreshPhoto(){
  const controller=new AbortController();
  request=controller;
  const timeout=setTimeout(()=>controller.abort(),18000);
  let src;
  try{
   const response=await fetch(view.url,{signal:controller.signal,cache:'no-cache',credentials:'omit'});
   if(!response.ok)throw Error('Webcam HTTP '+response.status);
   const modified=Date.parse(response.headers.get('Last-Modified')||'');
   const image=new Image();
   src=URL.createObjectURL(await response.blob());
   image.src=src;
   await image.decode();
   if(request!==controller)return;
   const panoramic=image.naturalWidth/image.naturalHeight>2;
   image.alt=station.name+' · '+view.name;
   media.classList.toggle('panorama',panoramic);
   if(panoramic)media.tabIndex=0;
   else media.removeAttribute('tabindex');
   const scroll=media.scrollLeft;
   media.replaceChildren(image);
   if(panoramic)media.scrollLeft=imageUrl?scroll:(media.scrollWidth-media.clientWidth)/2;
   if(imageUrl)URL.revokeObjectURL(imageUrl);
   imageUrl=src;src=null;
   message.textContent='';
   const dated=Number.isFinite(modified),old=dated&&Date.now()-modified>60*60*1000;
   stamp.classList.toggle('stale',old);
   stamp.textContent=dated?(old?'Dernière image · ':'Image du ')+dateFormat.format(modified):'Heure non communiquée';
   info.textContent=panoramic?'Balayez le panorama':'Actualisation auto.'
  }catch(error){
   if(request!==controller)return;
   if(imageUrl){info.textContent='Actualisation impossible';stamp.classList.add('stale')}
   else{
    message.textContent='Webcam indisponible. Essayez une autre vue ou ouvrez le site de la station.';
    stamp.textContent='Nouvel essai automatique'
   }
  }finally{
   clearTimeout(timeout);
   if(src)URL.revokeObjectURL(src);
   if(request===controller){
    request=null;
    if(visible())retry=setTimeout(refreshPhoto,60000)
   }
  }
 }
 function render(){
  stopMedia();
  if(!visible())return;
  message.textContent='Chargement de la webcam…';
  if(!view.video){refreshPhoto();return}
  const frame=document.createElement('iframe');
  frame.title='Webcam '+station.name+' · '+view.name;
  frame.allow='autoplay; fullscreen; picture-in-picture';
  frame.allowFullscreen=true;
  frame.referrerPolicy='strict-origin-when-cross-origin';
  frame.onload=()=>{if(frame.parentNode===media)message.textContent=''};
  frame.src=view.url;
  media.append(frame);
  stamp.textContent=view.panorama?'Panorama de la station':'Vidéo de la station';
  info.textContent='Selon les horaires de diffusion'
 }
 function choose(index){
  const count=station.views.length;
  index=(index+count)%count;
  selected.set(station.id,index);
  view=station.views[index];menu.selectedIndex=index;
  $('webcamCount').textContent=(index+1)+' / '+count;
  $('webcamOpen').href=view.url;
  $('webcamOpen').setAttribute('aria-label','Agrandir la webcam '+view.name+' dans un nouvel onglet');
  render()
 }
 jump.onclick=()=>{
  panel.focus({preventScroll:true});
  panel.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
 };
 $('webcamPrev').onclick=()=>choose(menu.selectedIndex-1);
 $('webcamNext').onclick=()=>choose(menu.selectedIndex+1);
 $('webcamReload').onclick=render;
 menu.onchange=()=>choose(menu.selectedIndex);
 if(!inView){
  const observer=new IntersectionObserver(entries=>{
   const shown=entries[entries.length-1].isIntersecting;
   if(inView!==shown){inView=shown;render()}
  });
  observer.observe(media)
 }
 document.addEventListener('visibilitychange',render);
 window.addEventListener('pagehide',stopMedia);
 window.addEventListener('pageshow',event=>{if(event.persisted)render()});
 return point=>{
  const cameras=stations.get(point?.id);
  if(station?.id===(cameras?point.id:undefined))return;
  station=null;view=null;stopMedia();menu.replaceChildren();
  panel.hidden=jump.hidden=!cameras;
  if(!cameras)return;
  station={id:point.id,name:point.name,...cameras};
  $('webcamTitle').textContent='Webcams · '+point.name;
  $('webcamSource').href=station.source;
  for(const cam of station.views)menu.add(new Option(cam.name,cam.name));
  choose(selected.get(point.id)??0)
 }
}
const syncWebcams=initWebcams();
const syncSki=typeof initStationPanel==='function'?initStationPanel({$,dateKey,hourFormatter,wxText,wxIcon}):()=>{};

// ── 12 · Initialisation et événements ──
function refreshLocalClock(){
 if(document.hidden||!localData||$('localForecast').hidden||localRequest)return;
 if(localData.current.epoch!==Math.floor(Date.now()/3600000)*3600)loadLocalWeather();
}
document.addEventListener('visibilitychange',refreshLocalClock);
window.addEventListener('pageshow',refreshLocalClock);
setInterval(refreshLocalClock,60000);
function syncLocalWeather(force=false){
 $('localForecast').hidden=!localOnly&&zone!=='nice';
 if($('localForecast').hidden){syncWebcams(null);syncSki(null);localRequest?.abort();return}
 loadLocalPlaces();loadLocalWeather(force)
}
localMenu();$('localElevationSelect').onchange=()=>{localAltitudeChoices.set(localPlaceId,$('localElevationSelect').value);loadLocalWeather()};$('localPlace').onchange=()=>{localPlaceId=$('localPlace').value;
 const address=new URL(location.href);
 if (address.searchParams.has('station')) {
  if (localPlaces.get(localPlaceId)?.levels) address.searchParams.set('station',localPlaceId);
  else address.searchParams.delete('station');
  history.replaceState(null,'',address);
 }
 try{localStorage.setItem('meteoAtlas.localPlace',localPlaceId)}catch(e){}loadLocalWeather()};
document.querySelectorAll('[data-local-hour]').forEach(b=>b.onclick=()=>{localHourlyMode=b.dataset.localHour;document.querySelectorAll('[data-local-hour]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b))});showLocalHourly()});
function step(n){if(!dataset)return;let el=$('hour'),i=Number(el.value);el.value=Math.max(0,Math.min(Number(el.max),i+n));rememberValidity();render()}
document.querySelectorAll('[data-zone]').forEach(b=>b.onclick=()=>{zone=b.dataset.zone;localView=null;model=model==='ifs'?'ifs':zone==='nice'?'hd':'gfs';if(zone==='nice'&&model==='ifs')field='rain';document.querySelectorAll('[data-zone]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b))});choices();center();load();syncLocalWeather()});$('model').onchange=()=>{model=$('model').value;if(model==='ifs'&&zone==='nice')field='rain';choices();load()};$('field').onchange=()=>{field=$('field').value;load()};$('refresh').onclick=()=>{if(!localOnly){load(true)}syncLocalWeather(true)};$('infoOpen').onclick=()=>{$('infoDialog').showModal()};$('infoClose').onclick=()=>{$('infoDialog').close()};let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(!localOnly){legend();center();if(dataset)render()}},160)});$('hour').oninput=()=>{stop();rememberValidity();render()};$('prev').onclick=()=>{stop();step(-1)};$('next').onclick=()=>{stop();step(1)};$('play').onclick=()=>{if(timer){stop();return}$('play').setAttribute('aria-pressed','true');$('play').setAttribute('aria-label','Mettre en pause');timer=setInterval(()=>{if(dataset?.lazy&&dataset.pending!==undefined)return;let el=$('hour');if(Number(el.value)>=Number(el.max)){el.value=0;rememberValidity();render()}else step(1)},700)};
$('map').addEventListener('click',e=>{if(previewBox||Date.now()<suppressClickUntil||!dataset||!view||(dataset.lazy&&dataset.loadedIndex!==Number($('hour').value)))return;let box=$('map').getBoundingClientRect(),[lat,lon]=geoPoint(view,e.clientX-box.left,e.clientY-box.top,box.width,box.height),z=dataset.z,b=z.b,x=(lon-b[1])/(b[3]-b[1])*(z.nx-1),y=(b[2]-lat)/(b[2]-b[0])*(z.ny-1),fn=['z500','pressure'].includes(field)?sampleCubic:sample,v=fn(values(),x,y,z);if(!Number.isFinite(v)){$('mapread').hidden=true;return}let f=fields[field],p=field==='z500'?fn(values(1),x,y,z):null,t=field==='z500'?fn(values(2),x,y,z):null;$('mapread').textContent=v.toFixed(1)+' '+f.unit+(Number.isFinite(p)?' · '+p.toFixed(1)+' hPa':'')+(Number.isFinite(t)?' · '+t.toFixed(1)+' °C':'')+'\n'+lat.toFixed(2)+'°, '+lon.toFixed(2)+'° · valeur interpolée';$('mapread').hidden=false});
document.addEventListener('keydown',e=>{if(localOnly||!matchMedia('(min-width:1050px) and (hover:hover) and (pointer:fine)').matches||e.ctrlKey||e.metaKey||e.altKey||e.repeat||document.querySelector('dialog[open]')||e.target.closest?.('input,select,textarea,button,a,[contenteditable="true"]')||$('hour').disabled)return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();stop();step(e.key==='ArrowLeft'?-1:1)}else if(e.code==='Space'){e.preventDefault();$('play').click()}});
$('layersOpen').onclick=()=>{stop();$('layersDialog').showModal()};
$('layersClose').onclick=()=>$('layersDialog').close();
for(const dialog of document.querySelectorAll('dialog')){
 dialog.addEventListener('click',e=>{
  if(e.target!==dialog)return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()
 })
}
// Local weather shares the map's station menu, including individual altitude choices.
function presentView(){
 stop();localOnly=location.hash==='#local';
 document.body.classList.toggle('local-view',localOnly);
 for(const id of ['mapsTab','localTab']){
  const active=(id==='localTab')===localOnly;
  $(id).classList.toggle('active',active);
  if(active)$(id).setAttribute('aria-current','page');else $(id).removeAttribute('aria-current')
 }
 if(!localOnly){
  startGeography();choices();center();
  if(dataset&&Date.now()-dataset.fetched<15*60000){legend();render()}else load()
 }
 syncLocalWeather();window.scrollTo(0,0)
}
$('mapsTab').onclick=()=>{if(localOnly)location.hash='maps';else window.scrollTo(0,0)};
$('localTab').onclick=()=>{if(!localOnly)location.hash='local';else window.scrollTo(0,0)};
function refreshVisibleMap(){
 if(document.hidden||localOnly){stop();return}
 if(dataset&&Date.now()-dataset.fetched>=15*60000)load(true);
}
document.addEventListener('visibilitychange',refreshVisibleMap);
window.addEventListener('pageshow',e=>{if(e.persisted)refreshVisibleMap()});
setInterval(refreshVisibleMap,15*60000);
window.addEventListener('hashchange',presentView);
presentView()
});
