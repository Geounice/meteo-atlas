// Plan tangent local en mètres, X vers l’est, Y vers le nord, Z sans exagération.
const levels = {
  novice:['Verte','#008547'], easy:['Bleue','#0065eb'],
  intermediate:['Rouge','#ed233d'], advanced:['Noire','#171924']
};
const types = {
  mixed_lift:'Télémix',magic_carpet:'Tapis',chair_lift:'Télésiège',gondola:'Télécabine',cable_car:'Téléphérique',
  drag_lift:'Téléski',rope_tow:'Fil neige',platter:'Téléski'
};
export const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
export function domain(data,buffer) {
  const t=data.terrain, {step,n,dx,dy}=t, half=(n-1)/2;
  if (buffer.byteLength!==n*n*2) throw Error('Grille de relief incomplète');
  const z=t.z=new Uint16Array(buffer);
  function height(x,y) {
    const u=clamp(half+x/step,0,n-1), v=clamp(half-y/step,0,n-1);
    const i=Math.min(n-2,Math.floor(u)), j=Math.min(n-2,Math.floor(v)), k=j*n+i;
    const a=u-i,b=v-j;
    // Les triangles partagent la diagonale NO-SE, comme dans la scène WebGL.
    return a>b ? (1-a)*z[k]+(a-b)*z[k+1]+b*z[k+n+1] :
      (1-b)*z[k]+(b-a)*z[k+n]+a*z[k+n+1];
  }
  function locate([lon,lat]) {
    const x=(lon-t.lon)*dx, y=(lat-t.lat)*dy;
    return [x,y,height(x,y)];
  }
  const places=data.places.map(([lon,lat,name,kind,ele])=>({pos:locate([lon,lat]),name,kind,ele}));
  const cameras=data.cameras.map(locate);
  const routes=data.features.map(({id,geometry,properties:p})=>{
    const lift=p.kind==='lift', points=[];
    let length=0,low=Infinity,high=-Infinity;
    function add(x,y) {
      const h=height(x,y), prev=points.at(-1);
      if (prev) length+=Math.hypot(x-prev[0],y-prev[1],h-prev[2]);
      points.push([x,y,h]);
      low=Math.min(h,low);high=Math.max(h,high);
    }
    for (const [x,y] of geometry.coordinates.map(locate)) {
      if (!points.length) {add(x,y);continue;}
      const [a,b]=points.at(-1);
      const count=Math.ceil(Math.hypot(x-a,y-b)/15);
      for (let k=1;k<=count;k++) add(a+(x-a)*k/count,b+(y-b)*k/count);
    }
    const [label,color]=lift ? [types[p.type]||'Remontée','#303852'] : levels[p.difficulty]||['Niveau inconnu','#697c91'];
    return {id:String(id),points,low,high,length,color,label,lift,kind:lift?'lift':p.difficulty,
      name:p.name||(lift?'Remontée sans nom':'Piste sans nom'),named:!!p.name};
  });
  const grouped=new Map();
  for (const r of routes) {
    const key=r.kind+' '+r.name;
    if (!grouped.has(key)) grouped.set(key,[]);
    grouped.get(key).push(r);
  }
  for (const list of grouped.values()) list.sort((a,b)=>b.high-a.high).forEach((r,i)=>{
    r.section=list.length>1 ? 'Tronçon '+(i+1)+'/'+list.length : '';
  });
  routes.sort((a,b)=>Number(b.named)-Number(a.named)||a.name.localeCompare(b.name,'fr')||b.high-a.high);
  // Courbe de niveau à la cote prévue. Intersections sur les mêmes triangles.
  function contour(h) {
    const lines=[];
    if (!Number.isFinite(h)) return lines;
    function face(a,b,c) {
      const hits=[];
      function cross(i,j) {
        if ((z[i]<h)===(z[j]<h)) return;
        const f=(h-z[i])/(z[j]-z[i]);
        hits.push([((i%n)*(1-f)+(j%n)*f-half)*step,
          (half-Math.floor(i/n)*(1-f)-Math.floor(j/n)*f)*step,h]);
      }
      cross(a,b);cross(b,c);cross(c,a);
      if (hits.length===2) lines.push(hits);
    }
    for (let row=0;row<n-1;row++) for (let col=0;col<n-1;col++) {
      const i=row*n+col, j=i+n+1;
      if ((z[i]<h)===(z[j]<h)&&(z[i+1]<h)===(z[j]<h)&&(z[i+n]<h)===(z[j]<h)) continue;
      face(i,i+1,j);face(i,i+n,j);
    }
    return lines;
  }
  return {t,locate,height,routes,places,cameras,contour,halfWidth:half*step};
}

// Les coordonnées d’affichage sont en pixels CSS, y compris sur écran Retina.
export function projector({angle,tilt,cx,cy,cz,eye,width,height,scale}) {
  const ca=Math.cos(angle),sa=Math.sin(angle),ct=Math.cos(tilt),st=Math.sin(tilt);
  return ([X,Y,Z])=>{
    const x=X-cx,y=Y-cy,z=Z-cz, f=sa*x+ca*y;
    const w=1+(st*f-ct*z)/eye;
    return w<.24 ? null : [width/2+scale*(ca*x-sa*y)/w,height/2-scale*(ct*f+st*z)/w];
  };
}

export function distance(x,y,[a,b],[c,d]) {
  const u=c-a,v=d-b,t=clamp(((x-a)*u+(y-b)*v)/(u*u+v*v||1),0,1);
  return Math.hypot(x-a-t*u,y-b-t*v);
}
