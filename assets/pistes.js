import {domain,clamp,projector} from './domain.js?v=63';
import {createSurface} from './surface.js?v=64';
import {paint} from './trails.js?v=63';
import {showAltitude} from './altitudes.js?v=64';

import {styles,watchOpenings} from './openings.js?v=64';

const embed=window.self!==window.top&&new URLSearchParams(location.search).get('embed')==='1';
document.documentElement.classList.toggle('embed',embed);
const $=id=>document.getElementById(id);
const map=$('map'), ctx=map.getContext('2d');
const rad=Math.PI/180, pointers=new Map(), cams=stationWebcams();
const view={width:0,height:0,cx:0,cy:0,cz:0,angle:0,tilt:0,eye:1e6,scale:1,drag:false};
let id,area,surface,base=1,frame=0,hit,selected,activeCam,locationFix,lines=[],filter='',query='';
let panel='',cleanup,dragEnd,noticeEnd,refreshTimer,loadId=0,request,positionId=0;
let report={values:new Map(),caption:'Lecture du bulletin…'},stopReport;
let statusFilter='',refreshList;
const stateOf=r=>report.values.get(r.id)||{...styles.unknown,state:'unknown'};
function badge(style) {
  const b=node('b',style.mark,'status-dot');
  b.style.setProperty('--state',style.color);
  if (style.dotted) b.classList.add('planned');
  b.setAttribute('aria-hidden','true');
  return b;
}
function stateLine(r) {
  const value=stateOf(r);
  const el=node('span',value.label,'line-status');
  el.prepend(badge(value));
  return el;
}
let stationFeed;
function showReport(next) {
  report=next;
  const keys=new Set([...report.values.values()].map(v=>v.state));
  const legend=$('states');
  if (report.values.size<area.routes.length&&keys.size) keys.add('unknown');
  if (!keys.has(statusFilter)) statusFilter='';
  legend.replaceChildren();
  if (!keys.size&&report.caption!=='Lecture du bulletin…') {
    const unknown=node('span','État des pistes non communiqué','missing');
    unknown.prepend(badge(styles.unknown));legend.append(unknown);
  }
  if (keys.size) {
    for (const [k,v] of Object.entries(styles)) {
      if (!keys.has(k)) continue;
      const label=node('button',k==='scheduled'?'Prévu ouvert':k==='planned_closed'?'Prévu fermé':k==='partial'?'Partiel':k==='unknown'?'Inconnu':v.label);
      label.dataset.state=k;
      label.setAttribute('aria-label','Filtrer · '+v.label);
      label.onclick=()=>{
        statusFilter=statusFilter===k?'':k;
        redraw();
      };
      label.prepend(badge(v));legend.append(label);
    }
  }
  $('sourceStatus').textContent=report.caption==='Détail par piste indisponible'?'Consulter la station ↗':report.caption+' · Station ↗';
  $('sourceStatus').href=id==='isola2000'&&report.forecast?'https://isola2000.com/bulletin-pistes/':skiResorts[id].bulletin;
  const link=report.link?'Liaison · '+report.link.label+' · '+report.caption+' ↗':'';
  $('connection').hidden=!link;
  $('connection').textContent=link;
  $('connection').href=skiResorts[id].bulletin;
  if (embed&&skiResorts[id].alpes04) parent.postMessage({kind:'station-report',id,neige:report.neige,link},location.origin);
  if (!embed) drawTotals();
  if (selected) {
    const line=stateLine(selected);
    line.append(' · '+report.caption);
    $('body').querySelector('.line-status')?.replaceWith(line);
  }
  refreshList?.();redraw();
}
for (const button of $('grades').children) {
  button.onclick=()=>{
    filter=filter===button.dataset.grade?'':button.dataset.grade;
    redraw();
  };
}
$('finder').onclick=()=>$('routes').click();
const date=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const number=n=>Math.round(n).toLocaleString('fr-FR');
function node(tag,text,className) {
  const el=document.createElement(tag);
  if (text) el.textContent=text;
  if (className) el.className=className;
  return el;
}
function link(text,href,className) {
  const el=node('a',text,className);
  el.href=href;el.target='_blank';el.rel='noopener noreferrer';
  return el;
}
function notice(text) {
  clearTimeout(noticeEnd);
  $('notice').textContent=text;$('notice').hidden=false;
  noticeEnd=setTimeout(()=>$('notice').hidden=true,4200);
}
function lens() {
  const {tilt,width,height,scale}=view;
  view.eye=tilt ? 2.15*Math.max(width,height)/scale : 1e10;
}
function draw() {
  frame=0;
  if (!area||!surface||!view.width||!view.height) return;
  for (const [id,key,choice] of [['grades','grade',filter],['states','state',statusFilter]]) {
    for (const button of $(id).children) {
      if (!button.dataset[key]) continue;
      const pressed=String(button.dataset[key]===choice);
      if (button.getAttribute('aria-pressed')!==pressed) button.setAttribute('aria-pressed',pressed);
    }
  }
  const empty=!area.routes.some(accepted);
  $('clearFilter').hidden=!!panel||!(query||empty);
  $('clearFilter').textContent=empty?'Aucun tracé · Tout afficher ×':'Effacer les filtres ×';
  lens();
  surface.draw(view);
  const blocked=[...document.querySelectorAll('header > *,.group,.dock,.credit,#clearFilter')].map(e=>e.getBoundingClientRect());
  hit=paint(ctx,area,view,{selected,accepted,hasReports:report.values.size>0,stateOf,embed,activeCam,scaleRatio:view.scale/base,blocked,location:locationFix,lines});
  $('compass').firstElementChild.style.transform='rotate('+(-view.angle)+'rad)';
  $('mode').textContent=view.tilt?'2D':'3D';
  if (panel==='orient') {
    for (const [k,v] of [['angle',(Math.round(view.angle/rad)%360+360)%360],['tilt',Math.round(view.tilt/rad)]]) {
      $(k).value=v;$(k+'Value').textContent=v+'°';
    }
  }
}
function redraw(moving=false) {
  if (moving) {
    view.drag=true;clearTimeout(dragEnd);
    dragEnd=setTimeout(()=>{view.drag=false;redraw();},110);
  }
  if (!frame) frame=requestAnimationFrame(draw);
}

// Inverse de la projection. Le point touché reste sous le doigt pendant un zoom.
function ground(x,y) {
  lens();
  const {cx,cy,cz,angle,tilt,eye,scale,width,height}=view;
  const ca=Math.cos(angle),sa=Math.sin(angle),ct=Math.cos(tilt),st=Math.sin(tilt);
  const U=(x-width/2)/scale,H=(height/2-y)/scale;
  function ray(d) {
    const w=1+d/eye,u=U*w,h=H*w,f=ct*h+st*d;
    return [cx+ca*u+sa*f,cy-sa*u+ca*f,cz+st*h-ct*d];
  }
  let a=-Math.min(.75*eye,area.halfWidth*2),b=area.halfWidth*2;
  for (let i=0;i<20;i++) {
    const mid=(a+b)/2,[X,Y,Z]=ray(mid);
    if (Z>area.height(X,Y)) a=mid; else b=mid;
  }
  return ray((a+b)/2);
}
function anchor([x,y,z],px=view.width/2,py=view.height/2) {
  lens();
  const {width,height,angle,tilt,scale,eye}=view;
  const h=(height/2-py)/scale, f=h/(Math.cos(tilt)-h*Math.sin(tilt)/eye);
  const u=(px-width/2)/scale*(1+Math.sin(tilt)*f/eye);
  const limit=area.halfWidth*.73;
  view.cx=clamp(x-Math.cos(angle)*u-Math.sin(angle)*f,-limit,limit);
  view.cy=clamp(y+Math.sin(angle)*u-Math.cos(angle)*f,-limit,limit);
  view.cz=clamp(z,area.height(view.cx,view.cy)-1600,area.height(view.cx,view.cy)+1600);
}
function zoom(k,x=view.width/2,y=view.height/2) {
  if (!area) return;
  const pos=ground(x,y);
  view.scale=clamp(view.scale*k,base*.76,base*22);
  anchor(pos,x,y);redraw(true);
}
function freeRect() {
  const {width:w,height:h}=view, lower=$('lower').getBoundingClientRect();
  const side=!embed&&(w>=800||w>h);
  const left=side&&(panel||h<500)?Math.min(lower.right+12,w*.48):16;
  const right=w-(side?76:16);
  const top=$(side?'station':'tools').getBoundingClientRect().bottom+12;
  const bottom=side?h-26:lower.top-(embed?4:12);
  return {x:(left+right)/2,y:(top+bottom)/2,w:Math.max(right-left,110),h:Math.max(bottom-top,100)};
}
function fit(route) {
  if (!area||!view.width||!view.height) return;
  const points=route?route.points:area.routes.flatMap(r=>r.points);
  const box=freeRect();
  const range=values=>[Math.min(...values),Math.max(...values)];
  const mid=arr=>(arr[0]+arr[1])/2;
  const pos=[0,1,2].map(i=>mid(range(points.map(p=>p[i]))));
  view.scale=.001;
  anchor(pos,view.width/2,view.height/2);
  for (let i=0;i<4;i++) {
    lens();
    const screen=points.map(projector(view)).filter(Boolean);
    const xs=range(screen.map(p=>p[0])),ys=range(screen.map(p=>p[1]));
    const k=Math.min(box.w/Math.max(.001,xs[1]-xs[0]),box.h/Math.max(.001,ys[1]-ys[0]))*(route?.83:1);
    const factor=Math.min(k,(route?base*15:2)/view.scale);
    // Garder le centre de la boîte entre les panneaux du téléphone.
    const center=projector(view)(pos);
    view.scale*=factor;
    anchor(pos,box.x+(center[0]-mid(xs))*factor,box.y+(center[1]-mid(ys))*factor);
  }
  if (!route) base=view.scale;
  redraw();
}
function reset() {
  if (!area) return;
  close();
  statusFilter=filter=query='';
  view.angle=area.t.bearing*rad;view.tilt=(view.height>view.width?55:46)*rad;
  fit();
}
function resize() {
  const {width,height}=map.getBoundingClientRect();
  if (!width||!height) return;
  if (width===view.width&&height===view.height) return;
  const ratio=Math.min(window.devicePixelRatio||1,2);
  for (const canvas of [map,$('relief')]) {
    canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
  }
  ctx.setTransform(ratio,0,0,ratio,0,0);
  view.width=width;view.height=height;
  if (area) {fit();if (selected) fit(selected);}
}
new ResizeObserver(resize).observe($('viewer'));
resize();

const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function accepted(r) {
  return (!statusFilter||stateOf(r).state===statusFilter)&&(!filter||r.kind===filter)&&norm(r.name+' '+r.label).includes(norm(query));
}
function close() {
  cleanup?.();cleanup=refreshList=null;panel='';selected=null;activeCam=null;lines=[];
  $('sheet').hidden=true;$('summary').hidden=false;
  $('body').replaceChildren();$('notice').hidden=true;
  for (const btn of document.querySelectorAll('nav button,#orient')) btn.setAttribute('aria-pressed','false');
  redraw();
}
function open(key,title) {
  close();panel=key;
  $('sheetTitle').textContent=title;
  $('sheet').hidden=false;$('summary').hidden=true;
  $(key)?.setAttribute('aria-pressed','true');
  $('body').scrollTop=0;
  return $('body');
}
$('close').onclick=close;
$('clearFilter').onclick=()=>{statusFilter=filter=query='';$('clearFilter').hidden=true;redraw();};
function toggle(key,callback) {
  $(key).onclick=()=>{if (panel===key) close();else if (area) callback();};
}
function detail(r) {
  const box=open('detail',r.name);
  selected=r;
  const line=node('p',r.lift?r.label:'Piste · '+r.label);
  line.prepend(node('i','',r.kind));
  if (r.section) line.append(' · '+r.section);
  const status=stateLine(r);status.append(' · '+report.caption);
  box.append(line,status);
  const stats=node('div','','stats');
  for (const [key,value] of [['Longueur',number(r.length)+' m'],['Dénivelé',number(r.high-r.low)+' m'],['Altitude',number(r.low)+'–'+number(r.high)+' m']]) {
    const col=node('span',key);col.append(node('strong',value));stats.append(col);
  }
  box.append(stats,node('p','Mesures estimées sur le tracé sélectionné.','muted'),
    link('Vérifier l’ouverture auprès de la station ↗',skiResorts[id].bulletin,'primary'));
  fit(r);
}
toggle('routes',()=>{
  const box=open('routes','Pistes et remontées');
  const controls=node('div','','filters'),input=node('input'),select=node('select'),list=node('div');
  input.type='search';input.placeholder='Rechercher';input.setAttribute('aria-label','Rechercher un tracé');
  select.setAttribute('aria-label','Filtrer les tracés');
  for (const [key,label] of [['','Toutes'],['novice','Vertes'],['easy','Bleues'],['intermediate','Rouges'],['advanced','Noires'],['lift','Remontées']]) select.add(new Option(label,key));
  controls.append(input,select);
  const byStatus=node('select');
  byStatus.id='stateFilter';byStatus.setAttribute('aria-label','État de la piste ou de la remontée');
  byStatus.add(new Option('Tous les états',''));
  box.append(controls,byStatus,list);
  refreshList=()=>{
    const scroll=box.scrollTop;
    byStatus.options.length=1;
    const available=new Set(area.routes.map(r=>stateOf(r).state));
    for (const [key,v] of Object.entries(styles)) if (available.has(key)) byStatus.add(new Option(v.label,key));
    byStatus.value=available.has(statusFilter)?statusFilter:'';
    update();box.scrollTop=scroll;
  };
  function update() {
    filter=select.value;query=input.value.trim();statusFilter=byStatus.value;
    list.replaceChildren();box.scrollTop=0;
    for (const r of area.routes.filter(accepted)) {
      const row=node('button','','track'),name=node('span',r.name);
      if (r.section) name.append(node('b',r.section));
      name.append(stateLine(r));
      row.append(node('i','',r.kind),name,node('small',r.label+' · '+number(r.length)+' m'));
      row.onclick=()=>detail(r);list.append(row);
    }
    if (!list.childElementCount) list.append(node('p','Aucun tracé correspondant.'));
    redraw();
  }
  input.value=query;select.value=filter;input.oninput=select.onchange=update;
  byStatus.onchange=update;refreshList();
});
toggle('help',()=>{
  const box=open('help','Le plan des pistes');
  box.append($('info').content.cloneNode(true));
  $('official').href=skiResorts[id].map;$('opening').href=skiResorts[id].bulletin;
  $('geojson').href='assets/ski/'+id+'.json';
  $('radar').href='https://skiradar.fr/stations/'+skiResorts[id].slug;
  $('lightCredits').hidden=id!=='praloup';
});
toggle('orient',()=>{
  const box=open('orient','Angle de vue');
  for (const [key,name,max] of [['angle','Rotation',359],['tilt','Inclinaison',62]]) {
    const label=node('label',name,'angle'),input=node('input'),value=node('span');
    input.type='range';input.min=0;input.max=max;input.id=key;value.id=key+'Value';
    input.oninput=()=>{const p=ground(view.width/2,view.height/2);view[key]=Number(input.value)*rad;anchor(p);redraw(true);};
    label.append(input,value);box.append(label);
  }
});
toggle('weather',()=>{
  const box=open('weather','Météo en altitude');
  const inner=node('div');box.append(inner);
  cleanup=showAltitude(inner,id,h=>{lines=area.contour(h);inner.classList.toggle('contour',!!lines.length);redraw();});
});
function camera(index=0) {
  const box=open('cams','Webcams');
  let pending=null,photoURL;
  const {views,source}=cams.get(id);
  const select=node('select','','camera'),media=node('div','','media');
  select.setAttribute('aria-label','Choisir une webcam');
  views.forEach((v,i)=>select.add(new Option(v.name,i)));
  select.value=index;
  const stamp=node('span');
  function stop() {
    pending?.abort();pending=null;
    if (photoURL) URL.revokeObjectURL(photoURL);
    photoURL=null;
  }
  async function photo(item) {
    pending?.abort();
    const ctrl=pending=new AbortController();
    const timer=setTimeout(()=>ctrl.abort(),8500);
    let src;
    try {
      const r=await fetch(item.url,{cache:'no-cache',credentials:'omit',signal:ctrl.signal});
      if (!r.ok) throw Error();
      const modified=Date.parse(r.headers.get('Last-Modified'));
      const img=new Image();
      img.src=src=URL.createObjectURL(await r.blob());img.alt=item.name;
      await img.decode();
      if (pending!==ctrl) return;
      const full=link('',item.url);full.append(img);media.replaceChildren(full);
      stamp.textContent=Number.isFinite(modified)?'Image du '+date.format(modified)+' · ':'Photo non datée · ';
      if (photoURL) URL.revokeObjectURL(photoURL);
      photoURL=src;src=null;
    } catch {
      if (ctrl!==pending) return;
      if (photoURL) stamp.textContent='Actualisation impossible · ';
      else {
        const img=new Image(),full=link('',item.url);
        img.alt=item.name;
        img.onload=()=>{
          if (ctrl!==pending) return;
          full.append(img);media.replaceChildren(full);stamp.textContent='Photo non datée · ';
        };
        img.onerror=()=>{if (ctrl===pending) media.replaceChildren(link('Photo indisponible · ouvrir la source ↗',item.url,'problem'));};
        img.src=item.url;
      }
    } finally {clearTimeout(timer);if(src) URL.revokeObjectURL(src);}
  }
  function show() {
    stop();activeCam=Number(select.value);
    const item=views[activeCam],loading=node('span','Chargement de la webcam…');
    media.replaceChildren(loading);
    stamp.textContent='Secteur indicatif · ';
    if (item.video) {
      const iframe=node('iframe');iframe.title=item.name;iframe.allowFullscreen=true;
      iframe.onload=()=>loading.remove();
      iframe.allow='autoplay; fullscreen; picture-in-picture';iframe.src=item.url;media.append(iframe);
    } else photo(item);
    const box=freeRect();anchor(area.cameras[activeCam],box.x,box.y);redraw();
  }
  const note=node('p','','muted');note.append(stamp,link('Site des webcams ↗',source));
  box.append(select,media,note);select.onchange=show;show();
  const timer=setInterval(()=>{if (!views[activeCam].video&&!document.hidden) photo(views[activeCam]);},60000);
  cleanup=()=>{clearInterval(timer);stop();};
}
toggle('cams',()=>camera());

$('home').onclick=reset;$('plus').onclick=()=>zoom(1.45);$('minus').onclick=()=>zoom(1/1.45);
function orbit(angle,tilt) {
  if (!area) return;
  const box=freeRect(),p=ground(box.x,box.y);
  view.tilt=tilt;view.angle=angle;anchor(p,box.x,box.y);
  if (!selected&&view.scale/base<1.09) fit();
  else if (selected) fit(selected);
  redraw();
}
$('mode').onclick=()=>orbit(view.tilt?0:area?.t.bearing*rad,view.tilt?0:(view.height>view.width?55:46)*rad);
$('compass').onclick=()=>orbit(0,view.tilt);
function clearGPS() {
  ++positionId;locationFix=null;
  $('gps').classList.remove('located');$('gps').setAttribute('aria-label','Afficher ma position');redraw();
}
$('gps').onclick=()=>{
  if (!area) return;
  if (locationFix) {clearGPS();notice('Position masquée');return;}
  if (!navigator.geolocation) {notice('Localisation indisponible');return;}
  const token=++positionId;
  notice('Recherche de ta position…');
  navigator.geolocation.getCurrentPosition(({coords})=>{
    if (token!==positionId) return;
    const pos=area.locate([coords.longitude,coords.latitude]);
    if (Math.max(Math.abs(pos[0]),Math.abs(pos[1]))>area.halfWidth*.65) {notice('Ta position est en dehors du domaine affiché.');return;}
    close();locationFix={pos,accuracy:coords.accuracy};
    $('gps').classList.add('located');$('gps').setAttribute('aria-label','Masquer ma position');
    view.scale=base*3;anchor(pos);redraw();
    notice('Position ponctuelle · précision ± '+number(coords.accuracy)+' m');
    setTimeout(()=>{if (token===positionId) clearGPS();},90000);
  },e=>{if(token===positionId) notice(e.code===1?'Accès à la position refusé.':'Position indisponible. Réessaie à l’extérieur.');},
  {enableHighAccuracy:true,maximumAge:10000,timeout:14000});
};

function gesture() {
  const [a,b]=pointers.values();
  if (!b) return a;
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,len:Math.hypot(b.x-a.x,b.y-a.y),angle:Math.atan2(b.y-a.y,b.x-a.x)};
}
let start=null,lastTap;
map.oncontextmenu=e=>e.preventDefault();
map.onpointerdown=e=>{
  if (!area||pointers.size>=2) return;
  map.setPointerCapture(e.pointerId);
  const p={x:e.clientX,y:e.clientY};
  pointers.set(e.pointerId,p);
  start=pointers.size===1?{...p,rotate:e.button===2||e.shiftKey}:null;
};
map.onpointermove=e=>{
  if (!pointers.has(e.pointerId)) return;
  if (embed&&e.pointerType==='touch'&&pointers.size===1&&start&&Math.abs(e.clientY-start.y)>Math.abs(e.clientX-start.x)&&Math.abs(e.clientY-start.y)>5) {start=null;return;}
  if (start&&!start.rotate&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<5) return;
  const prev=gesture();
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  const now=gesture();
  if (start?.rotate) {
    start.moved=true;
    const p=ground(view.width/2,view.height/2);
    view.angle-=(now.x-prev.x)*.009;
    view.tilt=clamp(view.tilt+(now.y-prev.y)*.006,0,62*rad);
    anchor(p);
  } else {
    start=null;
    const p=ground(prev.x,prev.y);
    if (prev.len>5&&now.len>5) {
      view.scale=clamp(view.scale*now.len/prev.len,base*.76,base*22);
      view.angle-=now.angle-prev.angle;
    }
    anchor(p,now.x,now.y);
  }
  redraw(true);
};
map.onpointercancel=map.onlostpointercapture=e=>{if (pointers.delete(e.pointerId)) start=null;};
map.onpointerup=e=>{
  if (!pointers.delete(e.pointerId)||!start||start.rotate||!hit) return;
  start=null;
  const x=e.clientX,y=e.clientY;
  const result=hit(x,y);
  if (result.camera!==undefined) camera(result.camera);
  else if (result.route) detail(result.route);
  else if (panel) close();
  else if (lastTap&&performance.now()-lastTap.time<330&&Math.hypot(x-lastTap.x,y-lastTap.y)<25) {
    zoom(1.8,x,y);lastTap=null;
  } else lastTap={x,y,time:performance.now()};
};
map.addEventListener('wheel',e=>{
  if (embed&&!e.ctrlKey) return;
  e.preventDefault();
  zoom(Math.exp(clamp(-e.deltaY*(e.deltaMode?.06:.002),-.6,.6)),e.clientX,e.clientY);
},{passive:false});
map.onkeydown=e=>{
  if (!area) return;
  const d={ArrowLeft:[-65,0],ArrowRight:[65,0],ArrowUp:[0,-65],ArrowDown:[0,65]}[e.key];
  if (d) {anchor(ground(view.width/2+d[0],view.height/2+d[1]));redraw();}
  else if (e.key==='+'||e.key==='=') zoom(1.5);
  else if (e.key==='-') zoom(1/1.5);
  else if (e.key==='Home') reset();
  else return;
  e.preventDefault();
};
document.addEventListener('keydown',e=>{if (e.key==='Escape') close();});
async function fetchReport() {
  const token=loadId;
  let feed;
  try {
    const response=await fetch(skiFeed,{cache:'no-cache',signal:AbortSignal.timeout(12000)});
    if (response.ok) feed=await response.json();
  } catch { /* Le lien officiel reste affiché. */ }
  if (token!==loadId) return;
  if (feed) stationFeed=feed;
  drawTotals();
  clearTimeout(refreshTimer);refreshTimer=setTimeout(fetchReport,600000);
}
function drawTotals() {
  const record=chooseSnow(stationFeed,skiResorts[id],report.neige);
  const info=[];
  if (record?.runs) info.push(record.runs.join('/')+' pistes');
  if (record?.lifts) info.push(record.lifts.join('/')+' remontées');
  $('numbers').textContent=info.length?'Bilan · '+info.join(' · '):'Ouvertures · bulletin officiel';
  $('stamp').textContent=info.length?date.format(record.time):'';
}
async function loadStation(key) {
  close();stopReport?.();clearGPS();pointers.clear();start=null;lastTap=null;
  const token=++loadId;
  id=key;report={values:new Map(),caption:'Lecture du bulletin…'};
  $('station').value=key;
  document.querySelector('header a').href='index.html?station='+key+'&v=64#local';
  const name=$('station').selectedOptions[0].text;
  $('name').textContent=name;document.title=name+' · Plan des pistes | Météo Atlas';
  try {if (!embed) localStorage.setItem('meteoAtlas.localPlace',key);} catch { /* navigation privée */ }
  $('loading').hidden=false;$('loading').textContent='Chargement du relief de '+name+'…';
  $('report').href=$('sourceStatus').href=skiResorts[id].bulletin;
  $('sourceStatus').textContent=report.caption;
  $('states').replaceChildren();$('connection').hidden=true;
  $('numbers').textContent='Ouvertures · bulletin officiel';$('stamp').textContent='';
  clearTimeout(refreshTimer);if(!embed) fetchReport();
  request?.abort();request=new AbortController();
  const controller=request;
  const timer=setTimeout(()=>controller.abort(),30000);
  const baseURL='assets/ski/'+id;
  async function get(ext,type) {
    const r=await fetch(baseURL+'.'+ext+'?v=63',{signal:controller.signal});
    if (!r.ok) throw Error(ext+' HTTP '+r.status);
    return r[type]();
  }
  async function texture() {
    const image=new Image();
    const url=URL.createObjectURL(await get('webp','blob'));
    try {image.src=url;await image.decode();return image;}
    finally {URL.revokeObjectURL(url);}
  }
  surface?.destroy();area=surface=hit=null;
  try {
    const [data,buffer,image]=await Promise.all([get('json','json'),get('bin','arrayBuffer'),texture()]);
    if (token!==loadId) return;
    if (data.name!==key) throw Error('Relief d’une autre station');
    const next=domain(data,buffer);
    surface=createSurface($('relief'),next.t,image);area=next;
    showReport({values:new Map(),caption:'Lecture du bulletin…'});
    stopReport=watchOpenings(key,new Set(area.routes.map(r=>r.id)),showReport);
    reset();
    cancelAnimationFrame(frame);draw();
    $('loading').hidden=true;
  } catch (e) {
    if (token!==loadId) return;
    area=null;
    console.error(e);
    const retry=node('button','Réessayer','primary');retry.onclick=()=>loadStation(key);
    $('loading').replaceChildren(node('span','Relief indisponible pour le moment.'),retry,link('Voir le plan officiel ↗',skiResorts[key].map));
  } finally {clearTimeout(timer);}
}
$('station').onchange=()=>{
  const key=$('station').value;
  history.replaceState(null,'','?station='+key+'&v=64');
  loadStation(key);
};
document.addEventListener('visibilitychange',()=>{
  if (document.hidden) clearGPS();else {if(!embed)fetchReport();redraw();}
});
if (embed) window.addEventListener('message',event=>{
  if (event.origin===location.origin&&event.source===parent&&event.data==='refresh-openings')
    window.dispatchEvent(new Event('refresh-openings'));
});
const entry=new URLSearchParams(location.search).get('station');
loadStation(cams.has(entry)?entry:'auron');
