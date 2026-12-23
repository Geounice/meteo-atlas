import {clamp,projector,distance} from './domain.js?v=63';

const TAU=Math.PI*2;
const white='#fbfdff', ink='#123250';
const cameraShape=new Path2D('M-8 -3 Q-8 -5 -6 -5 H0 Q2 -5 2 -3 V3 Q2 5 0 5 H-6 Q-8 5 -8 3 Z M4 -2 L8 -5 V5 L4 2 Z');

export function paint(ctx,area,view,state) {
  const {width:w,height:h}=view, project=projector(view);
  const {selected,accepted,hasReports,stateOf,embed,scaleRatio,activeCam,location,lines,blocked}=state;
  const markers=[],labels=[];
  ctx.clearRect(0,0,w,h);
  ctx.lineJoin=ctx.lineCap='round';
  function stroke(color,width) {
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  }
  function dot(x,y,r,color,border=0,edge=white) {
    ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fillStyle=color;ctx.fill();
    if (border) stroke(edge,border);
  }
  function visible(p,margin=0) {
    return p && p[0]>=margin && p[0]<=w-margin && p[1]>=margin && p[1]<=h-margin;
  }
  function reserve(x,y,width,height) {
    const rect={left:x-width/2,top:y-height/2,right:x+width/2,bottom:y+height/2};
    if (rect.left<4||rect.right>w-4||rect.top<4||rect.bottom>h-4||
      blocked.some(b=>rect.right>b.left&&rect.left<b.right&&rect.bottom>b.top&&rect.top<b.bottom)) return false;
    blocked.push(rect);return true;
  }
  if (lines.length) {
    ctx.beginPath();
    for (const [a,b] of lines) {
      const p=project(a), q=project(b);
      if (p && q) {ctx.moveTo(...p);ctx.lineTo(...q);}
    }
    stroke('#ffffffaa',4);stroke('#9332bb',2.2);
  }
  const visibleRoutes=[];
  for (const r of area.routes) {
    if (!accepted(r)) continue;
    const points=r.points.map(project);
    if (!points.some(p=>visible(p,-18))) continue;
    const path=new Path2D();
    let prev=null;
    for (const p of points) {
      if (p) {
        if (prev) path.lineTo(...p);
        else path.moveTo(...p);
      }
      prev=p;
    }
    visibleRoutes.push({r,path,points,status:stateOf(r)});
  }
  visibleRoutes.sort((a,b)=>Number(a.r.lift)-Number(b.r.lift)||b.r.length-a.r.length);
  const priority=s=>s.state==='unknown'?0:['opened','scheduled'].includes(s.state)?1:2;
  visibleRoutes.sort((a,b)=>priority(a.status)-priority(b.status));
  const line=clamp(2.5+Math.log2(scaleRatio)*.78+(w>700?.85:0),1.85,5.5);
  function trail({r,path,points,status},focus) {
    const color=r.color;
    const muted=hasReports&&status.state==='unknown';
    const old=ctx.globalAlpha;
    if (muted&&!focus) ctx.globalAlpha*=.78;
    const size=focus ? 5.2 : muted ? line*.7 : r.lift ? line*.77 : line;
    ctx.strokeStyle=white;
    ctx.lineWidth=size+(focus?4:1.75);
    ctx.stroke(path);
    ctx.lineWidth=size;
    ctx.strokeStyle=color;
    if (r.lift) ctx.setLineDash([5,size+2.5]);
    else if (muted&&!focus) ctx.setLineDash([1,size+2]);
    ctx.stroke(path);ctx.setLineDash([]);
    if (r.lift||focus) for (const p of [points[0],points.at(-1)]) {
      if (visible(p)) dot(...p,focus?5:line+1,color,focus?2.3:1.2);
    }
    ctx.globalAlpha=old;
  }
  if (selected) ctx.globalAlpha=.42;
  for (const route of visibleRoutes) if (route.r!==selected) trail(route,false);
  ctx.globalAlpha=1;
  const focus=visibleRoutes.find(t=>t.r===selected);
  if (focus) trail(focus,true);
  // Un symbole reste attaché à son tracé même quand plusieurs pistes se croisent.
  // Placer les fermetures d'abord et réserver de l'espace entre les repères.
  const symbols=[],marked=new Set();
  function markRoute({r,points,status}) {
    const chosen=r===selected, important=priority(status)===2;
    if (!chosen&&(!hasReports||selected)) return;
    const key=[r.kind,r.name||r.id,status.state].join('/');
    if (!chosen&&scaleRatio<2&&marked.has(key)) return;
    if (!chosen&&!important&&r.length*view.scale<(scaleRatio<1.6?36:20)) return;
    const radius=chosen?10:important?8.5:scaleRatio<1.6?7:8;
    const spacing=important||chosen?radius*2+3:scaleRatio<1.6?34:25;
    for (const f of [.5,.32,.68,.18,.82,.08,.92]) {
      const p=points[Math.round((points.length-1)*f)];
      if (!visible(p,radius+2)||!reserve(...p,spacing,spacing)) continue;
      const [x,y]=p;
      marked.add(key);
      symbols.push({x,y,r});
      const color=status.color;
      dot(x,y,radius+.8,color,1.3);
      if (status.dotted) dot(x,y,radius-1,white);
      const ink=status.dotted?color:white;
      const d=radius*.48;
      if (status.mark==='✓'||status.mark==='×') {
        ctx.beginPath();
        if (status.mark==='✓') {
          ctx.moveTo(x-d,y);ctx.lineTo(x-d*.25,y+d*.78);ctx.lineTo(x+d,y-d*.86);
        } else {
          ctx.moveTo(x-d*.8,y-d*.8);ctx.lineTo(x+d*.8,y+d*.8);
          ctx.moveTo(x+d*.8,y-d*.8);ctx.lineTo(x-d*.8,y+d*.8);
        }
        stroke(ink,Math.max(1.7,radius*.25));
      } else {
        ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=ink;
        ctx.font='bold '+Math.round(radius*1.6)+'px sans-serif';ctx.fillText(status.mark,x,y+.5);
      }
      break;
    }
  }
  if (focus) markRoute(focus);
  else for (const item of [...visibleRoutes].sort((a,b)=>priority(b.status)-priority(a.status)||b.r.length-a.r.length)) markRoute(item);
  if (location) {
    const p=project(location.pos);
    if (visible(p)) {
      const radius=clamp(location.accuracy*view.scale,14,100);
      dot(...p,radius,'#197aff30',1,'#197aff66');
      dot(...p,7,'#0678ff',3);reserve(...p,22,22);
    }
  }
  const cams=(activeCam==null&&scaleRatio<1.6?[]:area.cameras).map((pos,i)=>({i,p:project(pos)})).sort((a,b)=>Number(b.i===activeCam)-Number(a.i===activeCam));
  for (const {p,i} of cams) {
    if (!visible(p,9)) continue;
    const [x,y]=p;
    const group=markers.find(m=>Math.hypot(m.x-x,m.y-y)<31);
    if (group) {group.count++;continue;}
    const size=i===activeCam?16:13;
    if (!reserve(x,y,size*2+2,size*2+2)) continue;
    markers.push({x,y,i,size,count:1});
  }
  for (const {x,y,i,size,count} of markers) {
    ctx.save();ctx.translate(x,y);
    ctx.shadowColor='#122e4b66';ctx.shadowBlur=6;ctx.shadowOffsetY=2;
    dot(0,0,size,i===activeCam?'#066ad8':ink,1.8);
    ctx.shadowBlur=ctx.shadowOffsetY=0;
    ctx.fillStyle=white;ctx.fill(cameraShape);
    if (count>1) {
      dot(10,-10,7,'#036adc',1);
      ctx.fillStyle=white;ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.fillText(count,10,-6.5);
    }
    ctx.restore();
  }
  ctx.textAlign='center';ctx.textBaseline='middle';
  const used=new Set();
  function label(name,[x,y],font,color,background,route) {
    if (used.has(name)) return;
    ctx.font=font+' -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const width=Math.ceil(ctx.measureText(name).width)+12;
    if (!reserve(x,y,width+5,25)) return;
    used.add(name);
    if (background) {
      ctx.fillStyle=background;ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x-width/2,y-10,width,20,7);
      else ctx.rect(x-width/2,y-10,width,20);
      ctx.fill();
    } else {
      ctx.strokeStyle='#ffffffed';ctx.lineWidth=3.5;ctx.strokeText(name,x,y);
    }
    ctx.fillStyle=color;ctx.fillText(name,x,y+.5);
    if (route) labels.push({r:route,x,y,width});
  }
  function routeLabel({r,points,status}) {
    const color=r.color;
    if (!r.named||used.has(r.name)) return;
    for (const f of [.48,.3,.68,.85,.16]) {
      const p=points[Math.floor((points.length-1)*f)];
      if (visible(p,12)) label(r.name,[p[0],p[1]-10],'bold 12px',r===selected?white:color,r===selected?color:'#ffffffeb',r);
    }
  }
  if (focus) routeLabel(focus);
  for (const {pos,name,kind,ele} of area.places) {
    const p=project(pos);
    if (!visible(p,16)) continue;
    const [x,y]=p;
    if (kind==='village') {
      for (const [a,b] of [[0,-30],[0,30],[-35,30],[32,-30]]) label(name,[x+a,y+b],'bold 14px',ink);
    }
    else if (ele && (!embed||scaleRatio>1.3) && (scaleRatio>1.3||ele>1800||area.t.step<30)) {
      const title='△ '+name+' · '+ele+' m';
      label(title,p,'600 11px',ink);
      if (area.t.step<30) label(title,[x,y-32],'600 11px',ink);
    }
  }
  if (scaleRatio>1.55||w>700) for (const t of visibleRoutes) {
    if (t.r!==selected&&t.r.length*view.scale>80) routeLabel(t);
  }
  return (x,y)=>{
    let nearest,range=13;
    for (const m of symbols) {
      const d=Math.hypot(m.x-x,m.y-y);
      if (d<range) {nearest=m.r;range=d;}
    }
    if (nearest) return {route:nearest};
    const cam=markers.find(p=>Math.hypot(p.x-x,p.y-y)<=19);
    if (cam) return {camera:cam.i};
    const label=labels.find(p=>Math.abs(p.x-x)<p.width/2&&Math.abs(p.y-y)<=12);
    if (label) return {route:label.r};
    let best=13, route=null;
    for (const {r,points} of visibleRoutes) for (let i=1;i<points.length;i++) {
      if (!points[i-1]||!points[i]) continue;
      const d=distance(x,y,points[i-1],points[i]);
      if (d<best) {best=d;route=r;}
    }
    return {route};
  };
}
