// North is +Y. Rows run from north to south, and each cell is split NW to SE.
const SKY = [181, 214, 242];
const NEAR = .24;

export function createSurface(canvas, terrain, image) {
  const options = {alpha:false, antialias:true, depth:true, stencil:false};
  let gl;
  try {
    gl = canvas.getContext('webgl2', options) || canvas.getContext('webgl', options);
  } catch { /* WebGL may be disabled in the browser. */ }
  if (!gl) return softwareSurface(canvas, terrain, image);
  const {n,step,z} = terrain;
  const span = (n-1)*step;
  let program, vertices, indices, last, texture, software;
  let camera, rotation, lens, position;
  // Strips of rows let all grid sizes use 16-bit indices, even in WebGL 1.
  const strip = Math.min(n-1, Math.floor(65535/n)-1);
  function shader(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program,s);
    gl.deleteShader(s);
  }
  function setup() {
    program = gl.createProgram();
    shader(gl.VERTEX_SHADER, `
      attribute vec3 world;
      uniform vec3 camera;
      uniform vec4 rotation, lens;
      uniform float span;
      varying vec2 uv;
      varying float range;
      void main() {
        vec3 v = world - camera;
        float u = rotation.x*v.x - rotation.y*v.y;
        float f = rotation.y*v.x + rotation.x*v.y;
        float h = rotation.z*f + rotation.w*v.z;
        float d = rotation.w*f - rotation.z*v.z;
        float w = 1.0 + d*lens.z;
        gl_Position = vec4(u*lens.x, h*lens.y, w - 2.0*${NEAR}, w);
        uv = vec2(0.5 + world.x/span, 0.5 - world.y/span);
        range = d*lens.w;
      }`);
    shader(gl.FRAGMENT_SHADER, `
      precision highp float;
      uniform sampler2D relief;
      uniform vec3 sky;
      varying vec2 uv;
      varying float range;
      void main() {
        gl_FragColor = vec4(mix(texture2D(relief,uv).rgb, sky, smoothstep(0.35,1.35,range)),1.0);
      }`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    position = gl.getAttribLocation(program,'world');
    camera = gl.getUniformLocation(program,'camera');
    rotation = gl.getUniformLocation(program,'rotation');
    lens = gl.getUniformLocation(program,'lens');
    gl.uniform1f(gl.getUniformLocation(program,'span'),span);
    const sky = SKY.map(c=>c/255);
    gl.uniform3f(gl.getUniformLocation(program,'sky'), ...sky);
    gl.uniform1i(gl.getUniformLocation(program,'relief'),0);
    gl.clearColor(...sky,1);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    const xyz = new Float32Array(n*n*3);
    for (let i=0;i<n*n;i++) {
      xyz[3*i] = (i%n)*step - span/2;
      xyz[3*i+1] = span/2 - Math.floor(i/n)*step;
      xyz[3*i+2] = z[i];
    }
    const ids = new Uint16Array(strip*(n-1)*6);
    let j=0;
    for (let y=0;y<strip;y++) for (let x=0;x<n-1;x++) {
      const a=y*n+x, b=a+1, c=a+n, d=c+1;
      ids[j++]=a; ids[j++]=c; ids[j++]=d;
      ids[j++]=a; ids[j++]=d; ids[j++]=b;
    }
    vertices = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bufferData(gl.ARRAY_BUFFER, xyz, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(position);
    indices = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ids, gl.STATIC_DRAW);
    texture=gl.createTexture();
    const tex=gl.TEXTURE_2D;
    gl.bindTexture(tex,texture);
    gl.texParameteri(tex,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(tex,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(tex,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texImage2D(tex,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    const pow2 = v => (v & (v-1)) === 0;
    if (gl.texStorage2D || (pow2(image.naturalWidth) && pow2(image.naturalHeight))) {
      gl.generateMipmap(tex);
      gl.texParameteri(tex,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    } else gl.texParameteri(tex,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(tex,aniso.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }
  function draw(view) {
    if (software) return software.draw(view);
    last=view;
    if (!canvas.width || !canvas.height) return;
    const {width,height,cx,cy,cz,angle,tilt,scale,eye}=view;
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(camera,cx,cy,cz);
    gl.uniform4f(rotation,Math.cos(angle),Math.sin(angle),Math.cos(tilt),Math.sin(tilt));
    gl.uniform4f(lens,2*scale/width,2*scale/height,1/eye,scale/Math.max(width,height));
    for (let row=0; row<n-1; row+=strip) {
      gl.vertexAttribPointer(position,3,gl.FLOAT,false,0,row*n*12);
      gl.drawElements(gl.TRIANGLES,6*(n-1)*Math.min(strip,n-1-row),gl.UNSIGNED_SHORT,0);
    }
  }
  function release() {
    canvas.removeEventListener('webglcontextlost',fallback);
    if (vertices) gl.deleteBuffer(vertices);
    if (indices) gl.deleteBuffer(indices);
    if (texture) gl.deleteTexture(texture);
    if (program) gl.deleteProgram(program);
  }
  function fallback() {
    // Un canevas WebGL initialisé ne peut plus fournir de contexte 2D.
    // Conserver sa taille, le cadrage et la couche interactive au-dessus.
    release();
    const next=canvas.cloneNode(false);
    canvas.replaceWith(next);
    software=softwareSurface(next,terrain,image);
    if (last) software.draw(last);
  }
  function destroy() {
    if (software) software.destroy();
    else release();
    last=null;
  }
  canvas.addEventListener('webglcontextlost',fallback);
  try {
    setup();
    if (gl.getError()!==gl.NO_ERROR) throw Error("Initialisation WebGL incomplète");
  } catch {
    // Un pilote peut fournir WebGL puis refuser le shader ou la texture.
    fallback();
  }
  return {draw, destroy};
}

// Software rasterizer for devices without WebGL. q=1/w is both the depth
// buffer value and the perspective correction for the texture coordinates.
function softwareSurface(canvas,{n,step,z},image) {
  const ctx=canvas.getContext('2d',{alpha:false});
  const raster=document.createElement('canvas'), tex=document.createElement('canvas');
  const output=raster.getContext('2d',{alpha:false});
  const source=tex.getContext('2d',{willReadFrequently:true});
  const span=(n-1)*step, temp=n*n*10;
  // [camera u, camera h, w, s, t, screen x, screen y, q, sq, tq].
  let p=new Float64Array(temp+20);
  let frame,pixels,depth,photo,W,H,sx,sy,fogScale;
  function project(i) {
    const q=1/p[i+2];
    p[i+5]=W*.5+p[i]*sx*q;
    p[i+6]=H*.5-p[i+1]*sy*q;
    p[i+7]=q; p[i+8]=p[i+3]*q; p[i+9]=p[i+4]*q;
  }
  function triangle(a,b,c) {
    const x0=p[a+5], y0=p[a+6], x1=p[b+5], y1=p[b+6], x2=p[c+5], y2=p[c+6];
    const left=Math.max(0,Math.ceil(Math.min(x0,x1,x2)-.5));
    const right=Math.min(W-1,Math.floor(Math.max(x0,x1,x2)-.5));
    if (left>right) return;
    const top=Math.max(0,Math.ceil(Math.min(y0,y1,y2)-.5));
    const bottom=Math.min(H-1,Math.floor(Math.max(y0,y1,y2)-.5));
    if (top>bottom) return;
    const area=(x1-x0)*(y2-y0)-(y1-y0)*(x2-x0);
    if (Math.abs(area)<1e-10) return;
    const bx=(y2-y0)/area, by=(x0-x2)/area;
    const cx=(y0-y1)/area, cy=(x1-x0)/area;
    const q0=p[a+7],qb=p[b+7]-q0,qc=p[c+7]-q0;
    const u0=p[a+8],ub=p[b+8]-u0,uc=p[c+8]-u0;
    const v0=p[a+9],vb=p[b+9]-v0,vc=p[c+9]-v0;
    const texWidth=tex.width;
    for (let y=top;y<=bottom;y++) {
      let B=bx*(left+.5-x0)+by*(y+.5-y0);
      let C=cx*(left+.5-x0)+cy*(y+.5-y0);
      let j=y*W+left;
      for (let x=left;x<=right;x++,j++,B+=bx,C+=cx) {
        if (B< -1e-7 || C< -1e-7 || B+C>1.0000001) continue;
        const q=q0+qb*B+qc*C;
        if (q<=depth[j]) continue;
        depth[j]=q;
        const w=1/q;
        const u=Math.round((u0+ub*B+uc*C)*w);
        const v=Math.round((v0+vb*B+vc*C)*w);
        const k=(v*texWidth+u)*4, dest=4*j;
        const t=Math.max(0,Math.min(1,(w-1)*fogScale-.35));
        const fog=t*t*(3-2*t);
        pixels[dest]=photo[k]*(1-fog)+SKY[0]*fog;
        pixels[dest+1]=photo[k+1]*(1-fog)+SKY[1]*fog;
        pixels[dest+2]=photo[k+2]*(1-fog)+SKY[2]*fog;
      }
    }
  }
  function edge(a,b,i) {
    const t=(NEAR-p[a+2])/(p[b+2]-p[a+2]);
    for (let j=0;j<5;j++) p[i+j]=p[a+j]+(p[b+j]-p[a+j])*t;
    project(i);
  }
  function face(a,b,c) {
    const A=p[a+2]>=NEAR, B=p[b+2]>=NEAR, C=p[c+2]>=NEAR;
    if (A && B && C) return triangle(a,b,c);
    if (!A && !B && !C) return;
    // Rotate so a is the isolated vertex on one side of the near plane.
    if (A===B) { const i=c; c=b; b=a; a=i; }
    else if (A===C) { const i=b; b=c; c=a; a=i; }
    edge(a,b,temp); edge(a,c,temp+10);
    if (p[a+2]>=NEAR) triangle(a,temp,temp+10);
    else { triangle(temp,b,c); triangle(temp,c,temp+10); }
  }
  function draw({width,height,cx,cy,cz,angle,tilt,scale,eye,drag}) {
    if (!p || width<=0 || height<=0) return;
    const ratio=Math.min(canvas.width/width,canvas.height/height,Math.sqrt((drag?125000:580000)/(width*height)));
    W=Math.max(1,Math.round(width*ratio)); H=Math.max(1,Math.round(height*ratio));
    if (!frame || W!==raster.width || H!==raster.height) {
      raster.width=W; raster.height=H;
      frame=output.createImageData(W,H); pixels=frame.data;
      depth=new Float32Array(W*H);
    }
    depth.fill(0);
    for (let i=0;i<pixels.length;i+=4) {
      pixels[i]=SKY[0]; pixels[i+1]=SKY[1]; pixels[i+2]=SKY[2]; pixels[i+3]=255;
    }
    sx=scale*W/width; sy=scale*H/height;
    fogScale=eye*scale/Math.max(width,height);
    const target=Math.min(image.naturalWidth || image.width,2048,2**Math.ceil(Math.log2(Math.max(128,span*sx))));
    if (!photo || target!==tex.width) {
      tex.width=tex.height=target;
      source.imageSmoothingQuality='high';
      source.drawImage(image,0,0,target,target);
      photo=source.getImageData(0,0,target,target).data;
    }
    const ca=Math.cos(angle),sa=Math.sin(angle),ct=Math.cos(tilt),st=Math.sin(tilt);
    const stride=Math.max(1,Math.min(Math.floor((n-1)/40),Math.round((drag?5:2)/(step*sx))));
    const unit=(target-1)/(n-1);
    let prevY=0;
    for (let row=0;;row=Math.min(n-1,row+stride)) {
      const y=span*.5-row*step-cy;
      let prevX=0;
      for (let col=0;;col=Math.min(n-1,col+stride)) {
        const j=row*n+col, i=j*10;
        const x=col*step-span*.5-cx, Z=z[j]-cz, f=sa*x+ca*y;
        p[i]=ca*x-sa*y; p[i+1]=ct*f+st*Z;
        p[i+2]=1+(st*f-ct*Z)/eye;
        p[i+3]=col*unit; p[i+4]=row*unit;
        if (p[i+2]>=NEAR) project(i);
        if (row && col) {
          const a=(prevY*n+prevX)*10;
          face(a,(row*n+prevX)*10,i);
          face(a,i,(prevY*n+col)*10);
        }
        prevX=col;
        if (col===n-1) break;
      }
      prevY=row;
      if (row===n-1) break;
    }
    output.putImageData(frame,0,0);
    ctx.drawImage(raster,0,0,canvas.width,canvas.height);
  }
  function destroy() {
    frame=pixels=depth=photo=p=null;
    raster.width=tex.width=0;
  }
  return {draw, destroy};
}
