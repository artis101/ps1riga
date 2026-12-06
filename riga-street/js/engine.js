// ---------- PS1-style engine bits: RNG, vector helpers, geometry builder, shaders ----------
'use strict';
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
let rnd=mulberry(1994);
const rr=(a,b)=>a+(b-a)*rnd();
const ri=(a,b)=>Math.floor(rr(a,b+1));
const pick=a=>a[Math.floor(rnd()*a.length)];

const V={
  add:(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],
  sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],
  mul:(a,s)=>[a[0]*s,a[1]*s,a[2]*s],
  dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],
  cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
  len:a=>Math.hypot(a[0],a[1],a[2]),
  norm:a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return[a[0]/l,a[1]/l,a[2]/l]},
  lerp:(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
};

// ---------- lighting that gets baked into vertices (Gouraud, like the real hardware) ----------
// Colville rules: one pale, low, cool-warm sun; a high even ambient (no black shadows); crisp cast shadows;
// artificial light is almost absent in daytime (LIGHT_SCALE keeps a trace of it).
const LIGHTS=[];           // {p:[x,y,z], c:[r,g,b], r:radius}
const OCC=[];              // shadow casters: [x0,y0,z0,x1,y1,z1]
const STYLE={
  ambient:[0.60,0.63,0.68],            // cool, even skylight
  sunDir:V.norm([-0.45,0.50,0.74]),    // direction towards the sun (low winter afternoon)
  sunCol:[0.62,0.56,0.44],             // pale straw
  bounce:[0.10,0.09,0.07],             // warm fill from the ground on downward/vertical faces
  lightScale:0.16,                     // how much lamps / shop windows count in daylight
  fog:[0.76,0.77,0.74],fogNear:10,fogFar:170,
  emissive:0.62,halo:0.22,
  jitter:0,affine:0                    // PS1 vertex snapping / affine warp: off project-wide (Artis, 2026-12-05). Keep the low-res, dither and chunky textures.
};
function inShadow(p,n){
  const d=STYLE.sunDir,ox=p[0]+n[0]*0.12+d[0]*0.05,oy=p[1]+n[1]*0.12+d[1]*0.05,oz=p[2]+n[2]*0.12+d[2]*0.05;
  for(let i=0;i<OCC.length;i++){const b=OCC[i];
    let t0=0,t1=1e9,t;
    let a=(b[0]-ox)/d[0],c=(b[3]-ox)/d[0];if(a>c){t=a;a=c;c=t}if(a>t0)t0=a;if(c<t1)t1=c;if(t0>t1)continue;
    a=(b[1]-oy)/d[1];c=(b[4]-oy)/d[1];if(a>c){t=a;a=c;c=t}if(a>t0)t0=a;if(c<t1)t1=c;if(t0>t1)continue;
    a=(b[2]-oz)/d[2];c=(b[5]-oz)/d[2];if(a>c){t=a;a=c;c=t}if(a>t0)t0=a;if(c<t1)t1=c;if(t0>t1)continue;
    return true;}
  return false;
}
function bakeLight(p,n,local){
  const S=STYLE,k=0.80+0.20*n[1],f=Math.max(0,0.6-n[1]*0.6);
  let r=S.ambient[0]*k+S.bounce[0]*f,g=S.ambient[1]*k+S.bounce[1]*f,b=S.ambient[2]*k+S.bounce[2]*f;
  const gd=V.dot(n,S.sunDir);
  if(gd>0){
    let vis=1;
    if(!local&&OCC.length){   // 5 taps in the surface plane: a short penumbra instead of zig-zag edges
      const t1=V.norm(Math.abs(n[1])>0.9?[1,0,0]:V.cross(n,[0,1,0])),t2=V.cross(n,t1);vis=0;
      for(const o of[[0,0],[0.7,0],[-0.7,0],[0,0.7],[0,-0.7]])if(!inShadow([p[0]+t1[0]*o[0]+t2[0]*o[1],p[1]+t1[1]*o[0]+t2[1]*o[1],p[2]+t1[2]*o[0]+t2[2]*o[1]],n))vis+=0.2;
    }
    r+=S.sunCol[0]*gd*vis;g+=S.sunCol[1]*gd*vis;b+=S.sunCol[2]*gd*vis}
  if(!local)for(let i=0;i<LIGHTS.length;i++){
    const L=LIGHTS[i],dx=L.p[0]-p[0],dy=L.p[1]-p[1],dz=L.p[2]-p[2];
    const d2=dx*dx+dy*dy+dz*dz;if(d2>L.r*L.r)continue;
    const d=Math.sqrt(d2)||1e-3;let a=1-d/L.r;a*=a*S.lightScale;
    const nl=Math.max(0.12,(n[0]*dx+n[1]*dy+n[2]*dz)/d);
    r+=L.c[0]*a*nl;g+=L.c[1]*a*nl;b+=L.c[2]*a*nl;
  }
  return[r,g,b];
}

// ---------- transforms for props ----------
function xf(yaw,ox,oy,oz){const c=Math.cos(yaw||0),s=Math.sin(yaw||0);ox=ox||0;oy=oy||0;oz=oz||0;
  return{p:v=>[ox+v[0]*c+v[2]*s,oy+v[1],oz-v[0]*s+v[2]*c],n:v=>[v[0]*c+v[2]*s,v[1],-v[0]*s+v[2]*c]}}
const ID=xf(0,0,0,0);

// ---------- geometry builder ----------
class Geo{
  constructor(){this.p=[];this.u=[];this.n=[];this.t=[];this.e=[];this.i=[]}
  v(p,u,v,n,t,e){this.p.push(p[0],p[1],p[2]);this.u.push(u,v);this.n.push(n[0],n[1],n[2]);this.t.push(t[0],t[1],t[2]);this.e.push(e===undefined?-1:e);return this.p.length/3-1}
  // a=top-left b=top-right c=bottom-right d=bottom-left, uv=[u0,v0,u1,v1] with v=0 at the top of the image
  quad(a,b,c,d,uv,tint,n,o){
    o=o||{};const su=(o.sub&&o.sub[0])||1,sv=(o.sub&&o.sub[1])||1;tint=tint||[1,1,1];uv=uv||[0,0,1,1];
    if(!n)n=V.norm(V.cross(V.sub(d,a),V.sub(b,a)));
    const base=this.p.length/3;
    for(let j=0;j<=sv;j++)for(let i=0;i<=su;i++){
      const s=i/su,t=j/sv;
      const top=V.lerp(a,b,s),bot=V.lerp(d,c,s),p=V.lerp(top,bot,t);
      this.v(p,uv[0]+(uv[2]-uv[0])*s,uv[1]+(uv[3]-uv[1])*t,n,tint,o.em);
    }
    for(let j=0;j<sv;j++)for(let i=0;i<su;i++){
      const k=base+j*(su+1)+i;this.i.push(k,k+su+1,k+su+2,k,k+su+2,k+1);
    }
  }
  tri(a,b,c,ua,ub,uc,tint,n,em){
    if(!n)n=V.norm(V.cross(V.sub(b,a),V.sub(c,a)));
    const k=this.v(a,ua[0],ua[1],n,tint,em);this.v(b,ub[0],ub[1],n,tint,em);this.v(c,uc[0],uc[1],n,tint,em);this.i.push(k,k+1,k+2);
  }
  // box in local space through transform T
  box(T,x0,y0,z0,x1,y1,z1,tint,o){
    o=o||{};const uv=o.uv||[0,0,1,1],P=(x,y,z)=>T.p([x,y,z]),q=(a,b,c,d,n)=>this.quad(a,b,c,d,uv,tint,T.n(n),{em:o.em});
    q(P(x0,y1,z1),P(x1,y1,z1),P(x1,y0,z1),P(x0,y0,z1),[0,0,1]);
    q(P(x1,y1,z0),P(x0,y1,z0),P(x0,y0,z0),P(x1,y0,z0),[0,0,-1]);
    q(P(x1,y1,z1),P(x1,y1,z0),P(x1,y0,z0),P(x1,y0,z1),[1,0,0]);
    q(P(x0,y1,z0),P(x0,y1,z1),P(x0,y0,z1),P(x0,y0,z0),[-1,0,0]);
    q(P(x0,y1,z0),P(x1,y1,z0),P(x1,y1,z1),P(x0,y1,z1),[0,1,0]);
    if(o.bottom)q(P(x0,y0,z1),P(x1,y0,z1),P(x1,y0,z0),P(x0,y0,z0),[0,-1,0]);
  }
  // octagonal (or n-gonal) lathe; profile = [[radius,y,tint],...]
  lathe(cx,cz,prof,segs,uvScale){
    segs=segs||8;const r0=Math.PI/segs;
    for(let k=0;k<prof.length-1;k++){
      const A=prof[k],B=prof[k+1];
      for(let s=0;s<segs;s++){
        const a0=r0+s/segs*6.2832,a1=r0+(s+1)/segs*6.2832,am=(a0+a1)/2;
        const pt=(P,a)=>[cx+Math.cos(a)*P[0],P[1],cz+Math.sin(a)*P[0]];
        const slope=(A[0]-B[0])/Math.max(0.01,B[1]-A[1]);
        const n=V.norm([Math.cos(am),slope,Math.sin(am)]);
        const u0=s/segs*(uvScale||4),u1=(s+1)/segs*(uvScale||4);
        const g=this,base=g.p.length/3;
        g.v(pt(B,a0),u0,-B[1]/3,n,B[2]||A[2]);g.v(pt(B,a1),u1,-B[1]/3,n,B[2]||A[2]);
        g.v(pt(A,a1),u1,-A[1]/3,n,A[2]);g.v(pt(A,a0),u0,-A[1]/3,n,A[2]);
        g.i.push(base,base+3,base+2,base,base+2,base+1);
      }
    }
  }
  build(local){
    const N=this.p.length/3,light=new Float32Array(N*3);
    for(let i=0;i<N;i++){
      const e=this.e[i];let L;
      if(e>=0)L=[e,e,e];else L=bakeLight([this.p[i*3],this.p[i*3+1],this.p[i*3+2]],[this.n[i*3],this.n[i*3+1],this.n[i*3+2]],local);
      light[i*3]=L[0];light[i*3+1]=L[1];light[i*3+2]=L[2];
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(this.p),3));
    g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(this.u),2));
    g.setAttribute('aLight',new THREE.BufferAttribute(light,3));
    g.setAttribute('aTint',new THREE.BufferAttribute(new Float32Array(this.t),3));
    g.setIndex(this.i.length>65535?new THREE.BufferAttribute(new Uint32Array(this.i),1):new THREE.BufferAttribute(new Uint16Array(this.i),1));
    return g;
  }
}
class Model{
  constructor(local){this.local=!!local;this.geos={}}
  g(name){return this.geos[name]||(this.geos[name]=new Geo())}
  toGroup(){const grp=new THREE.Group();for(const k in this.geos){if(!this.geos[k].i.length)continue;const m=new THREE.Mesh(this.geos[k].build(this.local),MAT(k));m.frustumCulled=false;if(TEX[k].mode===2)m.renderOrder=5;grp.add(m)}return grp}
}

// ---------- shared uniforms + shaders ----------
const FOG_COL=new THREE.Color(STYLE.fog[0],STYLE.fog[1],STYLE.fog[2]);
const U={
  uRes:{value:new THREE.Vector2(320,240)},uJitter:{value:STYLE.jitter},uAffine:{value:STYLE.affine},
  uFogColor:{value:FOG_COL},uFogNear:{value:STYLE.fogNear},uFogFar:{value:STYLE.fogFar},uEmis:{value:STYLE.emissive},uHalo:{value:STYLE.halo},uTime:{value:0},
  uDynPos:{value:[new THREE.Vector4(0,-99,0,1),new THREE.Vector4(0,-99,0,1),new THREE.Vector4(0,-99,0,1),new THREE.Vector4(0,-99,0,1)]},
  uDynCol:{value:[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()]},
  uCam:{value:new THREE.Vector3()},uPScale:{value:200}
};
const SNAP=`
vec4 ps1snap(vec4 p){
  if(p.w>0.0){vec2 g=uRes*0.5;vec2 s=floor(p.xy/p.w*g+0.5)/g*p.w;p.xy=mix(p.xy,s,uJitter);}
  return p;
}`;
const VS=`
uniform vec2 uRes;uniform float uJitter;uniform float uAffine;uniform float uFogNear;uniform float uFogFar;uniform float uFogMul;
uniform vec4 uDynPos[4];uniform vec3 uDynCol[4];
attribute vec3 aLight;attribute vec3 aTint;
varying vec3 vLight;varying vec3 vTint;varying vec3 vUvw;varying float vFog;
${SNAP}
void main(){
  vec4 wp=modelMatrix*vec4(position,1.0);
  vec4 mv=viewMatrix*wp;
  vec4 p=ps1snap(projectionMatrix*mv);
  gl_Position=p;
  // affine (non perspective-correct) texturing: cancel the perspective divide
  float w=mix(1.0,max(p.w,0.05),uAffine*smoothstep(0.4,2.2,p.w));
  vUvw=vec3(uv*w,w);
  vec3 l=aLight;
  for(int i=0;i<4;i++){vec3 d=uDynPos[i].xyz-wp.xyz;float a=max(0.0,1.0-length(d)/uDynPos[i].w);l+=uDynCol[i]*a*a;}
  vLight=l;vTint=aTint;
  vFog=clamp((length(mv.xyz)-uFogNear)/(uFogFar-uFogNear),0.0,1.0)*uFogMul;
}`;
const FS=`
precision mediump float;
uniform sampler2D map;uniform float uMode;uniform vec3 uFogColor;uniform float uEmis;uniform float uEmTint;
varying vec3 vLight;varying vec3 vTint;varying vec3 vUvw;varying float vFog;
void main(){
  vec2 uv=vUvw.xy/vUvw.z;
  vec4 t=texture2D(map,uv);
  vec3 c=t.rgb;
  if(uMode<0.5){
    if(t.a>0.75)c*=vTint*vLight;
    else if(t.a>0.25)c*=vLight;
    else{c*=mix(vec3(1.0),vTint,uEmTint)*uEmis;c=mix(c,uFogColor,vFog*0.8);gl_FragColor=vec4(c,1.0);return;}
    c=mix(c,uFogColor,vFog);
  }else if(uMode<1.5){
    if(t.a<0.5)discard;
    c*=vTint*vLight;c=mix(c,uFogColor,vFog);
  }else{
    c*=vTint*(1.0-vFog);
  }
  gl_FragColor=vec4(c,1.0);
}`;
const TEX={};   // name -> {tex,mode}
const _mats={};
function MAT(name){
  if(_mats[name])return _mats[name];
  const T=TEX[name];if(!T)throw new Error('no texture '+name);
  const m=new THREE.ShaderMaterial({vertexShader:VS,fragmentShader:FS,side:THREE.DoubleSide,
    uniforms:{map:{value:T.tex},uMode:{value:T.mode},uEmis:U.uEmis,uEmTint:{value:T.emTint===undefined?0.3:T.emTint},uFogMul:{value:T.noFog?0:1},uRes:U.uRes,uJitter:U.uJitter,uAffine:U.uAffine,uFogColor:U.uFogColor,uFogNear:U.uFogNear,uFogFar:U.uFogFar,uDynPos:T.noFog?{value:[new THREE.Vector4(0,-999,0,1),new THREE.Vector4(0,-999,0,1),new THREE.Vector4(0,-999,0,1),new THREE.Vector4(0,-999,0,1)]}:U.uDynPos,uDynCol:U.uDynCol}});
  if(T.mode===2){m.blending=THREE.AdditiveBlending;m.depthWrite=false;m.transparent=true}
  return _mats[name]=m;
}

// glow halos / stars: additive points with a procedural falloff
const HALO_VS=`
uniform vec2 uRes;uniform float uJitter;uniform float uFogNear;uniform float uFogFar;uniform float uTime;uniform float uPScale;uniform float uHalo;
attribute vec3 aCol;attribute float aSize;attribute float aTw;
varying vec3 vCol;varying float vSolid;
${SNAP}
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.0);
  gl_Position=ps1snap(projectionMatrix*mv);
  float d=length(mv.xyz);
  float s=aSize>0.0?aSize*uPScale/d:-aSize;
  gl_PointSize=clamp(s,1.0,90.0);
  vSolid=s<2.5?1.0:0.0;
  float f=aSize>0.0?clamp((d-uFogNear)/(uFogFar-uFogNear),0.0,1.0):0.0;
  float tw=1.0+aTw*sin(uTime*(2.0+aTw*5.0)+position.x*12.9+position.y*7.1+position.z*3.3);
  vCol=aCol*tw*(1.0-f*0.75)*uHalo;
}`;
const HALO_FS=`
precision mediump float;varying vec3 vCol;varying float vSolid;
void main(){
  float r=length(gl_PointCoord-0.5)*2.0;float a=max(0.0,1.0-r);a=a*a*(1.0+2.0*a*a);
  a=mix(a,1.0,vSolid);
  gl_FragColor=vec4(vCol*a,1.0);
}`;
class Halos{
  constructor(){this.p=[];this.c=[];this.s=[];this.t=[]}
  add(p,col,size,tw){this.p.push(p[0],p[1],p[2]);this.c.push(col[0],col[1],col[2]);this.s.push(size);this.t.push(tw||0)}
  build(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(this.p),3));
    g.setAttribute('aCol',new THREE.BufferAttribute(new Float32Array(this.c),3));
    g.setAttribute('aSize',new THREE.BufferAttribute(new Float32Array(this.s),1));
    g.setAttribute('aTw',new THREE.BufferAttribute(new Float32Array(this.t),1));
    const m=new THREE.ShaderMaterial({vertexShader:HALO_VS,fragmentShader:HALO_FS,blending:THREE.AdditiveBlending,depthWrite:false,transparent:true,
      uniforms:{uRes:U.uRes,uJitter:U.uJitter,uFogNear:U.uFogNear,uFogFar:U.uFogFar,uTime:U.uTime,uPScale:U.uPScale,uHalo:U.uHalo}});
    const pts=new THREE.Points(g,m);pts.frustumCulled=false;pts.renderOrder=10;return pts;
  }
}

// snow: points wrapped in a box around the camera
function makeSnow(count){
  const p=new Float32Array(count*3),a=new Float32Array(count*2);
  for(let i=0;i<count;i++){p[i*3]=rr(0,30);p[i*3+1]=rr(0,30);p[i*3+2]=rr(0,30);a[i*2]=rr(0,6.28);a[i*2+1]=rr(0,1)}
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('aR',new THREE.BufferAttribute(a,2));
  const m=new THREE.ShaderMaterial({uniforms:{uTime:U.uTime,uCam:U.uCam,uRes:U.uRes,uJitter:U.uJitter},depthWrite:false,
    vertexShader:`uniform float uTime;uniform vec3 uCam;uniform vec2 uRes;uniform float uJitter;attribute vec2 aR;varying float vA;
    ${SNAP}
    void main(){vec3 p=position;p.y-=uTime*(1.1+aR.y*1.3);p.x+=sin(uTime*0.6+aR.x)*0.5;p.z+=cos(uTime*0.45+aR.x*1.7)*0.5;
      p=mod(p-uCam+15.0,30.0)-15.0+uCam;
      vec4 mv=viewMatrix*vec4(p,1.0);gl_Position=ps1snap(projectionMatrix*mv);
      float d=length(mv.xyz);gl_PointSize=d<7.0?2.0:1.0;vA=1.0-smoothstep(9.0,15.0,d)*0.6;}`,
    fragmentShader:`precision mediump float;varying float vA;void main(){gl_FragColor=vec4(mix(vec3(0.80,0.81,0.80),vec3(0.97,0.97,0.95),vA),1.0);}`});
  const pts=new THREE.Points(g,m);pts.frustumCulled=false;pts.renderOrder=8;return pts;
}

// thin lines (tram wires)
function makeLines(arr,col){
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(arr),3));
  const m=new THREE.ShaderMaterial({uniforms:{uRes:U.uRes,uJitter:U.uJitter,uFogNear:U.uFogNear,uFogFar:U.uFogFar,uFogColor:U.uFogColor,uC:{value:new THREE.Color(col[0],col[1],col[2])}},
    vertexShader:`uniform vec2 uRes;uniform float uJitter;uniform float uFogNear;uniform float uFogFar;varying float vFog;
    ${SNAP}
    void main(){vec4 mv=modelViewMatrix*vec4(position,1.0);gl_Position=ps1snap(projectionMatrix*mv);vFog=clamp((length(mv.xyz)-uFogNear)/(uFogFar-uFogNear),0.0,1.0);}`,
    fragmentShader:`precision mediump float;uniform vec3 uC;uniform vec3 uFogColor;varying float vFog;void main(){gl_FragColor=vec4(mix(uC,uFogColor,vFog),1.0);}`});
  const l=new THREE.LineSegments(g,m);l.frustumCulled=false;return l;
}

// final pass: the Colville grade (matte, desaturated, tempera-like) + stipple, then 15-bit colour with ordered dither
const POST_FS=`
precision mediump float;uniform sampler2D tD;uniform vec2 uRes;uniform float uDither;uniform float uGrade;varying vec2 vUv;
float b2(vec2 a){a=floor(a);return fract(a.x/2.0+a.y*a.y*0.75);}
float b4(vec2 a){return b2(0.5*a)*0.25+b2(a);}
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
  vec3 c=min(texture2D(tD,vUv).rgb,vec3(1.0));
  vec2 px=floor(vUv*uRes);
  // grade: pull saturation down, tilt shadows cool-olive and lights to cream, lift blacks so nothing is ever pure black
  float l=dot(c,vec3(0.299,0.587,0.114));
  vec3 g=mix(vec3(l),c,0.62);
  g=mix(vec3(0.115,0.125,0.12),vec3(0.965,0.945,0.875),g);
  g*=mix(vec3(0.93,0.99,1.04),vec3(1.03,1.0,0.94),smoothstep(0.2,0.8,l));
  g=g*g*(3.0-2.0*g)*0.35+g*0.65;
  // stipple: tiny dabs of lighter/darker paint, stronger in the mid-tones (static, like brushwork, not film grain)
  float st=(hash(px)-0.5)*0.06*(1.0-abs(l*2.0-1.0)*0.6);
  g+=st;
  c=mix(c,g,uGrade);
  float b=mix(0.5,b4(px),uDither);
  float lv=mix(255.0,31.0,uDither);
  c=floor(clamp(c,0.0,1.0)*lv+b)/lv;
  gl_FragColor=vec4(c,1.0);
}`;

// ---------- adopting the style in other scenes (plain three.js r128 meshes) ----------
// colvilleBake(geometry, tint?, matrixWorld?)  -> adds aLight/aTint from position+normal using the shared sun, ambient and shadow casters
// colvilleMaterial(texture|null, mode?)        -> the PS1 material (mode 0 opaque, 1 cutout, 2 additive)
// colvillePost(renderer)                       -> {setSize(w,h), render(scene,camera)}: low-res target + grade + stipple + 15-bit dither
function colvilleBake(geom,tint,mw){
  const pos=geom.attributes.position,nor=geom.attributes.normal,N=pos.count,L=new Float32Array(N*3),T=new Float32Array(N*3);
  const v=new THREE.Vector3(),n=new THREE.Vector3(),nm=mw?new THREE.Matrix3().getNormalMatrix(mw):null;tint=tint||[1,1,1];
  for(let i=0;i<N;i++){
    v.fromBufferAttribute(pos,i);if(mw)v.applyMatrix4(mw);
    if(nor){n.fromBufferAttribute(nor,i);if(nm)n.applyMatrix3(nm).normalize()}else n.set(0,1,0);
    const c=bakeLight([v.x,v.y,v.z],[n.x,n.y,n.z],false);L[i*3]=c[0];L[i*3+1]=c[1];L[i*3+2]=c[2];T[i*3]=tint[0];T[i*3+1]=tint[1];T[i*3+2]=tint[2];
  }
  geom.setAttribute('aLight',new THREE.BufferAttribute(L,3));geom.setAttribute('aTint',new THREE.BufferAttribute(T,3));
  if(!geom.attributes.uv)geom.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(N*2),2));
  return geom;
}
let _cvn=0;
function colvilleMaterial(tex,mode){
  if(!tex){const d=new Uint8Array([255,255,255,255]);tex=new THREE.DataTexture(d,1,1,THREE.RGBAFormat);tex.needsUpdate=true}
  tex.magFilter=THREE.NearestFilter;tex.minFilter=THREE.NearestMipmapNearestFilter;tex.generateMipmaps=true;
  const name='_ext'+(_cvn++);TEX[name]={tex:tex,mode:mode||0};return MAT(name);
}
function colvillePost(renderer){
  const rt=new THREE.WebGLRenderTarget(320,240,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
  if(renderer.capabilities.isWebGL2||renderer.extensions.get('WEBGL_depth_texture')){rt.depthTexture=new THREE.DepthTexture(320,240);rt.depthTexture.type=THREE.UnsignedIntType}
  const u={tD:{value:rt.texture},uRes:U.uRes,uDither:{value:1},uGrade:{value:1}},sc=new THREE.Scene(),cam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:u,depthTest:false,depthWrite:false,vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',fragmentShader:POST_FS}));
  q.frustumCulled=false;sc.add(q);renderer.setClearColor(FOG_COL,1);
  return{uniforms:u,setSize(w,h){renderer.setSize(w,h,false);rt.setSize(w,h);U.uRes.value.set(w,h)},
    render(scene,camera){renderer.setRenderTarget(rt);renderer.render(scene,camera);renderer.setRenderTarget(null);renderer.render(sc,cam)}};
}
