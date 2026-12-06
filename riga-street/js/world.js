// ---------- the place: an Old Town street, a small square, the spire, trams ----------
'use strict';
const RW=5,FX=7.5,SQ={x0:7.5,x1:31.5,z0:-30,z1:-6},ZMIN=-140,ZMAX=140;
const PALETTE=[[0.90,0.80,0.58],[0.86,0.68,0.60],[0.70,0.78,0.66],[0.68,0.76,0.82],[0.93,0.90,0.80],[0.80,0.60,0.50],[0.80,0.80,0.80],[0.84,0.76,0.74],[0.62,0.70,0.66],[0.88,0.76,0.50],[0.92,0.91,0.86]];
const LAMP_COL=[1.55,0.92,0.40];
let W,HAL,WIRES=[],signQ=[];
function nextSign(){if(!signQ.length){signQ=[0,1,2,3,4,5,6,7,10,11,12,13,14,15];for(let i=signQ.length-1;i>0;i--){const j=ri(0,i);[signQ[i],signQ[j]]=[signQ[j],signQ[i]]}}return signQ.pop()}
const hex3=h=>[parseInt(h.slice(1,3),16)/255,parseInt(h.slice(3,5),16)/255,parseInt(h.slice(5,7),16)/255];

function building(P,N,width,o){
  const R=[N[2],0,-N[0]],nR=V.mul(R,-1);
  const Wp=(u,y,d)=>[P[0]+R[0]*u-N[0]*d,y,P[2]+R[2]*u-N[2]*d];
  const fa=W.g('facade'),pl=W.g('plaster'),roof=W.g(o.roofTex);
  const floors=o.floors,gh=3.9,fh=3.2,tint=o.tint,dep=o.depth||10;
  const cols=Math.max(2,Math.round(width/2.7)),cw=width/cols,H=gh+floors*fh;
  const dark=V.mul(tint,0.8),trim=[Math.min(1.1,tint[0]*1.15),Math.min(1.1,tint[1]*1.15),Math.min(1.1,tint[2]*1.15)];
  {const a=Wp(0.15,0,0),b=Wp(width-0.15,0,dep);OCC.push([Math.min(a[0],b[0]),0,Math.min(a[2],b[2]),Math.max(a[0],b[0]),H-0.2,Math.max(a[2],b[2])])}
  const doorCol=ri(0,cols-1);
  for(let c=0;c<cols;c++){
    let kind;
    if(c===doorCol)kind=o.gate?'gate':'door';
    else if(o.resid)kind=rnd()<0.3?'winLit':'winDark';
    else kind=rnd()<0.5?(rnd()<0.7?'shopLit':'shopLit2'):'shopDark';
    fa.quad(Wp(c*cw,gh,0),Wp((c+1)*cw,gh,0),Wp((c+1)*cw,0,0),Wp(c*cw,0,0),F[kind],o.resid||kind==='door'||kind==='gate'?tint:V.mul(tint,0.9),N,{sub:[1,2]});
    const uc=(c+0.5)*cw;
    if(kind==='shopLit'||kind==='shopLit2'){
      LIGHTS.push({p:Wp(uc,1.5,-1.4),c:kind==='shopLit'?[0.95,0.66,0.34]:[0.5,0.82,0.72],r:6.5});
      if(rnd()<0.8){
        const si=nextSign(),S=SIGNS[si],sw=Math.min(cw*0.96,2.7),sh=sw/4,yc=gh+0.05;
        W.g('signs').quad(Wp(uc-sw/2,yc+sh/2,-0.24),Wp(uc+sw/2,yc+sh/2,-0.24),Wp(uc+sw/2,yc-sh/2,-0.24),Wp(uc-sw/2,yc-sh/2,-0.24),signUV(si),[1,1,1],N);
        if(S[1]===2){const col=hex3(S[3]);LIGHTS.push({p:Wp(uc,yc-0.3,-1.2),c:V.mul(col,0.75),r:5.5});HAL.add(Wp(uc,yc,-0.4),V.mul(col,0.28),3.2,0.08)}
        if(S[2]>=0&&rnd()<0.85){const u0=c*cw+0.06,y1=gh+2.0;
          W.g('icons').quad(Wp(u0,y1,-0.25),Wp(u0,y1,-1.2),Wp(u0,y1-0.95,-1.2),Wp(u0,y1-0.95,-0.25),iconUV(S[2]),[1.7,1.7,1.7],R);
          W.g('flat').quad(Wp(u0,y1+0.07,0),Wp(u0,y1+0.07,-1.25),Wp(u0,y1+0.01,-1.25),Wp(u0,y1+0.01,0),null,[0.08,0.08,0.1],R)}
      }
    }
  }
  const cu=[F.cornice[0],F.cornice[1],F.cornice[2],F.cornice[1]+16/256];
  fa.quad(Wp(0,gh+0.32,-0.14),Wp(width,gh+0.32,-0.14),Wp(width,gh-0.1,-0.14),Wp(0,gh-0.1,-0.14),cu,trim,N,{sub:[cols,1]});
  for(let f=0;f<floors;f++){const y0=gh+f*fh,y1=y0+fh,arch=o.arch&&f===floors-1;
    for(let c=0;c<cols;c++){const lit=rnd()<o.litP;
      const kind=lit?(arch?'archLit':pick(['winLit','winLit','winCurt','winTV','winLit2','winCurt'])):(arch?'archDark':'winDark');
      fa.quad(Wp(c*cw,y1,0),Wp((c+1)*cw,y1,0),Wp((c+1)*cw,y0,0),Wp(c*cw,y0,0),F[kind],tint,N,{sub:[2,2]});
    }}
  fa.quad(Wp(0,H+0.05,-0.18),Wp(width,H+0.05,-0.18),Wp(width,H-0.4,-0.18),Wp(0,H-0.4,-0.18),cu,trim,N,{sub:[cols,1]});
  // flanks (inset a little, by a different amount per building, so neighbours never share a plane)
  const fi=rr(0.03,0.11);
  pl.quad(Wp(fi,H,dep),Wp(fi,H,0),Wp(fi,0,0),Wp(fi,0,dep),[0,0,dep/3,H/3],dark,nR,{sub:[2,floors+1]});
  pl.quad(Wp(width-fi,H,0),Wp(width-fi,H,dep),Wp(width-fi,0,dep),Wp(width-fi,0,0),[0,0,dep/3,H/3],dark,R,{sub:[2,floors+1]});
  const rt=o.roofTint||[1,1,1];
  if(o.roof==='eave'){
    const rh=dep*0.42,n1=V.norm(V.add(V.mul(N,rh),[0,dep/2+0.4,0])),n2=V.norm(V.add(V.mul(N,-rh),[0,dep/2,0]));
    roof.quad(Wp(-0.12,H+rh,dep/2),Wp(width+0.12,H+rh,dep/2),Wp(width+0.12,H-0.05,-0.42),Wp(-0.12,H-0.05,-0.42),[0,0,width/3,2.3],rt,n1,{sub:[cols,2]});
    roof.quad(Wp(width,H+rh,dep/2),Wp(0,H+rh,dep/2),Wp(0,H,dep),Wp(width,H,dep),[0,0,width/3,2.3],rt,n2,{sub:[cols,2]});
    pl.tri(Wp(fi,H,0),Wp(fi,H,dep),Wp(fi,H+rh,dep/2),[0,0],[dep/3,0],[dep/6,-rh/3],dark,nR);
    pl.tri(Wp(width-fi,H,0),Wp(width-fi,H,dep),Wp(width-fi,H+rh,dep/2),[0,0],[dep/3,0],[dep/6,-rh/3],dark,R);
    if(o.dormers){const nd=Math.max(1,Math.floor(cols/2)),k=(rh+0.05)/(dep/2+0.42);
      for(let i=0;i<nd;i++){const u=(i+0.5)*width/nd,d0=1.1,ys=H-0.05+(d0+0.42)*k,yt=ys+1.5,d1=d0+1.5/k,hw=0.8;
        fa.quad(Wp(u-hw,yt,d0),Wp(u+hw,yt,d0),Wp(u+hw,ys-0.1,d0),Wp(u-hw,ys-0.1,d0),rnd()<0.35?F.winLit2:F.winDark,tint,N);
        pl.tri(Wp(u-hw,ys,d0),Wp(u-hw,yt,d0),Wp(u-hw,yt,d1),[0,0.5],[0,0],[0.5,0],dark,nR);
        pl.tri(Wp(u+hw,ys,d0),Wp(u+hw,yt,d0),Wp(u+hw,yt,d1),[0,0.5],[0,0],[0.5,0],dark,R);
        roof.quad(Wp(u-hw-0.1,yt+0.02,d1),Wp(u+hw+0.1,yt+0.02,d1),Wp(u+hw+0.1,yt+0.02,d0-0.15),Wp(u-hw-0.1,yt+0.02,d0-0.15),[0,0,0.6,0.5],rt,[0,1,0]);
      }}
    const nc=ri(1,2);for(let i=0;i<nc;i++){const u=rr(1,width-1),a=Wp(u-0.4,0,dep/2-1.4),b=Wp(u+0.4,0,dep/2-0.6);
      W.g('brick').box(ID,Math.min(a[0],b[0]),H+rh-1.0,Math.min(a[2],b[2]),Math.max(a[0],b[0]),H+rh+1.2,Math.max(a[2],b[2]),[0.8,0.75,0.75],{uv:[0,0,0.3,0.6]})}
  }else{
    const rh=Math.min(7.5,width*0.62),step=o.roof==='step';
    if(step){const ns=4,sh=rh/ns;for(let i=0;i<ns;i++){const x0=width*0.5*i/ns*0.92,x1=width-x0;
      pl.quad(Wp(x0,H+(i+1)*sh,0),Wp(x1,H+(i+1)*sh,0),Wp(x1,H+i*sh,0),Wp(x0,H+i*sh,0),[x0/3,-(i+1)*sh/3,x1/3,-i*sh/3],tint,N,{sub:[2,1]})}
      pl.quad(Wp(width/2-0.35,H+rh+1.0,0),Wp(width/2+0.35,H+rh+1.0,0),Wp(width/2+0.35,H+rh,0),Wp(width/2-0.35,H+rh,0),[0,0,0.25,0.33],tint,N)}
    else pl.tri(Wp(0,H,0),Wp(width,H,0),Wp(width/2,H+rh,0),[0,0],[width/3,0],[width/6,-rh/3],tint,N);
    const ay=H+rh*0.3,aw=0.85;
    fa.quad(Wp(width/2-aw,ay+aw,-0.05),Wp(width/2+aw,ay+aw,-0.05),Wp(width/2+aw,ay-aw,-0.05),Wp(width/2-aw,ay-aw,-0.05),F.attic,tint,N);
    const r2=step?rh*0.8:rh,d0=step?0.25:-0.2;
    roof.quad(Wp(width/2,H+r2,d0),Wp(width/2,H+r2,dep),Wp(0,H,dep),Wp(0,H,d0),[0,0,dep/3,2.3],rt,V.norm(V.add(V.mul(R,-r2),[0,width/2,0])),{sub:[3,2]});
    roof.quad(Wp(width/2,H+r2,dep),Wp(width/2,H+r2,d0),Wp(width,H,d0),Wp(width,H,dep),[0,0,dep/3,2.3],rt,V.norm(V.add(V.mul(R,r2),[0,width/2,0])),{sub:[3,2]});
  }
}
function row(P,N,len,o){
  o=o||{};const R=[N[2],0,-N[0]];let u=0;
  while(u<len-0.01){
    let w=rr(6.5,11);if(len-u-w<6.2)w=len-u;
    const t=V.mul(pick(PALETTE),rr(0.84,1));
    building([P[0]+R[0]*u,0,P[2]+R[2]*u],N,w,{floors:ri(o.minF||3,o.maxF||5),tint:t,roof:pick(['eave','eave','eave','gable','gable','step']),
      roofTex:rnd()<0.55?'rooftile':'rooftin',roofTint:rnd()<0.2?[0.62,0.95,0.8]:[1,1,1],resid:rnd()<0.3,gate:rnd()<0.14,arch:rnd()<0.3,dormers:rnd()<0.6,litP:rr(0.03,0.14),depth:o.depth||10});
    u+=w;
  }
}
function groundStrip(tex,x0,x1,z0,z1,y,tint,cell,swap){
  const g=W.g(tex);cell=cell||2;
  const nx=Math.max(1,Math.round((x1-x0)/cell)),nz=Math.max(1,Math.round((z1-z0)/cell));
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
    const xa=x0+(x1-x0)*i/nx,xb=x0+(x1-x0)*(i+1)/nx,za=z0+(z1-z0)*j/nz,zb=z0+(z1-z0)*(j+1)/nz;
    const uv=swap?[za/2,xa/2,zb/2,xb/2]:[xa/2,za/2,xb/2,zb/2];
    if(swap){const b=g.p.length/3,n=[0,1,0];g.v([xa,y,za],za/2,xa/2,n,tint);g.v([xb,y,za],za/2,xb/2,n,tint);g.v([xb,y,zb],zb/2,xb/2,n,tint);g.v([xa,y,zb],zb/2,xa/2,n,tint);g.i.push(b,b+3,b+2,b,b+2,b+1)}
    else g.quad([xa,y,za],[xb,y,za],[xb,y,zb],[xa,y,zb],uv,tint,[0,1,0]);
  }
}
function lantern(p,haloSize){
  W.g('glow').box(ID,p[0]-0.17,p[1]-0.24,p[2]-0.17,p[0]+0.17,p[1]+0.2,p[2]+0.17,[1,0.84,0.5],{bottom:1});
  W.g('flat').box(ID,p[0]-0.24,p[1]+0.2,p[2]-0.24,p[0]+0.24,p[1]+0.29,p[2]+0.24,[0.06,0.06,0.08]);
  W.g('flat').box(ID,p[0]-0.08,p[1]+0.29,p[2]-0.08,p[0]+0.08,p[1]+0.42,p[2]+0.08,[0.06,0.06,0.08]);
  HAL.add(p,[0.85,0.5,0.2],haloSize||3.0,0.03);
}
function wallLamp(z,side,dyn){   // side -1 = left wall, +1 = right wall
  const xw=side*FX,p=[xw-side*1.15,4.75,z];
  W.g('flat').box(ID,Math.min(xw,p[0]),5.1,z-0.04,Math.max(xw,p[0]),5.17,z+0.04,[0.06,0.06,0.08]);
  W.g('flat').quad([xw,5.1,z],[xw-side*0.7,5.1,z],[xw,4.3,z],[xw,4.3,z],null,[0.06,0.06,0.08],[0,0,1]);
  lantern(p);if(!dyn)LIGHTS.push({p:p,c:LAMP_COL,r:15});return p;
}
function postLamp(x,z){
  W.g('flat').box(ID,x-0.07,0.14,z-0.07,x+0.07,4.1,z+0.07,[0.07,0.07,0.09]);W.g('flat').box(ID,x-0.14,0.14,z-0.14,x+0.14,0.7,z+0.14,[0.07,0.07,0.09]);
  const p=[x,4.35,z];lantern(p);LIGHTS.push({p:p,c:LAMP_COL,r:14});
}
function kiosk(x,z,yaw,si){
  const T=xf(yaw,x,0.14,z),k=W.g('kiosk'),P=(a,b,c)=>T.p([a,b,c]);
  const fu=[0.004,0.01,0.496,0.99],su=[0.504,0.01,0.996,0.99];
  k.quad(P(-1.4,2.5,1),P(1.4,2.5,1),P(1.4,0,1),P(-1.4,0,1),fu,[1,1,1],T.n([0,0,1]));
  k.quad(P(1.4,2.5,1),P(1.4,2.5,-1),P(1.4,0,-1),P(1.4,0,1),su,[1,1,1],T.n([1,0,0]));
  k.quad(P(-1.4,2.5,-1),P(-1.4,2.5,1),P(-1.4,0,1),P(-1.4,0,-1),su,[1,1,1],T.n([-1,0,0]));
  k.quad(P(1.4,2.5,-1),P(-1.4,2.5,-1),P(-1.4,0,-1),P(1.4,0,-1),su,[0.8,0.8,0.8],T.n([0,0,-1]));
  W.g('flat').box(T,-1.6,2.5,-1.2,1.6,2.62,1.6,[0.16,0.2,0.24],{bottom:1});
  W.g('flat').box(T,-1.55,2.62,-1.15,1.55,2.7,1.55,[1.5,1.55,1.75]);   // snow on the roof
  W.g('signs').quad(P(-1.2,3.3,1.5),P(1.2,3.3,1.5),P(1.2,2.7,1.5),P(-1.2,2.7,1.5),signUV(si),[1,1,1],T.n([0,0,1]));
  LIGHTS.push({p:P(0,1.6,2.4),c:[1.0,0.76,0.42],r:7.5});HAL.add(P(0,1.7,1.1),[0.5,0.36,0.16],3.4,0.02);
}
function person(x,z,yaw,coat,hat,y0){
  const T=xf(yaw,x,y0===undefined?0.14:y0,z),f=W.g('flat'),skin=[1.0,0.78,0.62],dk=[0.1,0.1,0.13];
  f.box(T,-0.2,0,-0.1,-0.03,0.5,0.1,dk);f.box(T,0.03,0,-0.1,0.2,0.5,0.1,dk);
  f.box(T,-0.27,0.45,-0.15,0.27,1.42,0.15,coat);
  f.box(T,-0.38,0.75,-0.1,-0.26,1.4,0.1,V.mul(coat,0.85));f.box(T,0.26,0.75,-0.1,0.38,1.4,0.1,V.mul(coat,0.85));   // arms reach 1 cm into the coat: no shared plane
  f.box(T,-0.2,1.36,-0.17,0.2,1.47,0.17,hat);
  f.box(T,-0.12,1.45,-0.12,0.12,1.7,0.12,skin);
  f.box(T,-0.14,1.64,-0.14,0.14,1.78,0.14,hat);
}
function dog(x,z,yaw,col){
  const T=xf(yaw,x,0.14,z),f=W.g('flat');
  f.box(T,-0.13,0.3,-0.4,0.13,0.6,0.4,col,{bottom:1});
  for(const sx of[-0.1,0.1])for(const sz of[-0.33,0.33])f.box(T,sx-0.04,0,sz-0.04,sx+0.04,0.32,sz+0.04,col);
  f.box(T,-0.1,0.5,0.36,0.1,0.78,0.6,col);f.box(T,-0.06,0.52,0.59,0.06,0.64,0.78,V.mul(col,0.8));
  f.box(T,-0.1,0.78,0.38,-0.04,0.88,0.46,V.mul(col,0.6));f.box(T,0.04,0.78,0.38,0.1,0.88,0.46,V.mul(col,0.6));
  f.box(T,-0.03,0.5,-0.62,0.03,0.56,-0.39,col);
}
function crow(x,y,z,yaw){
  const T=xf(yaw,x,y,z),f=W.g('flat'),c=[0.05,0.05,0.07];
  f.box(T,-0.06,0.05,-0.14,0.06,0.17,0.12,c,{bottom:1});f.box(T,-0.04,0.14,0.08,0.04,0.24,0.18,c);f.box(T,-0.015,0.17,0.18,0.015,0.2,0.25,[0.12,0.12,0.12]);f.box(T,-0.04,0.07,-0.26,0.04,0.1,-0.12,c);
}
function car(x,z,yaw,col){
  const T=xf(yaw,x,0,z),f=W.g('flat'),dk=[0.05,0.05,0.06];
  f.box(T,-0.8,0.3,-2.0,0.8,0.86,2.0,col,{bottom:1});
  f.box(T,-0.72,0.86,-1.15,0.72,1.34,0.75,[0.1,0.12,0.2]);
  f.box(T,-0.74,1.32,-1.17,0.74,1.38,0.77,col);
  f.box(T,-0.7,1.38,-1.1,0.7,1.45,0.7,[1.5,1.55,1.75]);
  f.box(T,-0.74,0.86,1.2,0.74,0.9,1.95,[1.4,1.45,1.65]);
  for(const sx of[-1,1])for(const sz of[-1.3,1.3])f.box(T,sx*0.84-0.1,0,sz-0.3,sx*0.84+0.1,0.6,sz+0.3,dk);
  f.box(T,-0.82,0.4,-2.03,0.82,0.5,2.03,[0.5,0.5,0.55]);
  W.g('glow').box(T,-0.7,0.6,-2.02,-0.45,0.74,-1.98,[0.6,0.05,0.04]);W.g('glow').box(T,0.45,0.6,-2.02,0.7,0.74,-1.98,[0.6,0.05,0.04]);
  f.box(T,-0.7,0.58,1.98,-0.45,0.76,2.02,[1.3,1.3,1.1]);f.box(T,0.45,0.58,1.98,0.7,0.76,2.02,[1.3,1.3,1.1]);
}
function bareTree(x,z,s){
  const t=W.g('tree'),h=7*s,w=3.4*s;
  for(const a of[0.3,1.87]){const c=Math.cos(a)*w,d=Math.sin(a)*w;
    t.quad([x-c,0.14+h,z-d],[x+c,0.14+h,z+d],[x+c,0.14,z+d],[x-c,0.14,z-d],[0.01,0.01,0.99,0.99],[1.5,1.5,1.6],[0,1,0])}
}
function xmasTree(x,z){
  const f=W.g('fir'),y0=0.14;
  W.g('flat').box(ID,x-0.25,y0,z-0.25,x+0.25,y0+1.6,z+0.25,[0.2,0.13,0.1]);
  const tiers=6;
  for(let i=0;i<tiers;i++){const yb=y0+1.2+i*1.35,rb=3.1-i*0.5,yt=yb+2.3;
    f.lathe(x,z,[[rb,yb,[1.5,1.6,1.8]],[rb*0.55,yb+0.9,[0.42,0.7,0.48]],[rb*0.22,yt,[0.3,0.5,0.36]]],8,6);
    for(let k=0;k<9;k++){const a=rr(0,6.28),t=rr(0.05,0.7),r=rb*(1-t*0.75)+0.08,y=yb+t*2.2;
      HAL.add([x+Math.cos(a)*r,y,z+Math.sin(a)*r],pick([[1,0.2,0.15],[1,0.75,0.2],[0.25,1,0.35],[0.3,0.5,1],[1,0.3,0.9]]),0.75,0.75)}
  }
  HAL.add([x,y0+1.2+tiers*1.35+1.15,z],[1,0.9,0.45],2.4,0.25);
  LIGHTS.push({p:[x,3.5,z],c:[0.8,0.55,0.3],r:11});
}
function church(cx,cz){
  OCC.push([cx-5.5,0,cz-5.5,cx+5.5,60,cz+5.5],[cx+5.5,0,cz-10.5,cx+46,27,cz+10.5]);
  const b=W.g('brick'),hw=5.5,H=38,tint=[0.9,0.84,0.84],f=W.g('flat'),tin=W.g('rooftin');
  const faces=[[[-1,0,0],[cx-hw,cz-hw],[cx-hw,cz+hw]],[[1,0,0],[cx+hw,cz+hw],[cx+hw,cz-hw]],[[0,0,1],[cx-hw,cz+hw],[cx+hw,cz+hw]],[[0,0,-1],[cx+hw,cz-hw],[cx-hw,cz-hw]]];
  for(const[n,a,c]of faces){
    b.quad([a[0],H,a[1]],[c[0],H,c[1]],[c[0],0,c[1]],[a[0],0,a[1]],[0,0,3.6,12.6],tint,n,{sub:[2,8]});
    const L=(t,y,d)=>[a[0]+(c[0]-a[0])*t+n[0]*d,y,a[1]+(c[1]-a[1])*t+n[2]*d];
    for(const t of[0.3,0.7]){f.quad(L(t-0.07,34,0.08),L(t+0.07,34,0.08),L(t+0.07,27.5,0.08),L(t-0.07,27.5,0.08),null,[0.04,0.04,0.07],n);f.tri(L(t-0.07,34,0.08),L(t+0.07,34,0.08),L(t,35.2,0.08),[0,0],[1,0],[0.5,1],[0.04,0.04,0.07],n)}
    f.quad(L(0.46,15,0.08),L(0.54,15,0.08),L(0.54,9,0.08),L(0.46,9,0.08),null,[0.04,0.04,0.07],n);
    W.g('glow').quad(L(0.37,24.6,0.1),L(0.63,24.6,0.1),L(0.63,21.8,0.1),L(0.37,21.8,0.1),null,[0.85,0.74,0.46],n);
    f.quad(L(0.495,24.3,0.16),L(0.505,24.3,0.16),L(0.505,23.2,0.16),L(0.495,23.2,0.16),null,[0.02,0.02,0.02],n);
    f.quad(L(0.5,23.25,0.16),L(0.58,23.25,0.16),L(0.58,23.12,0.16),L(0.5,23.12,0.16),null,[0.02,0.02,0.02],n);
    f.quad(L(-0.02,H+0.6,0.3),L(1.02,H+0.6,0.3),L(1.02,H-0.3,0.3),L(-0.02,H-0.3,0.3),null,[0.5,0.48,0.46],n);
  }
  tin.quad([cx-hw-0.3,H+0.6,cz-hw-0.3],[cx+hw+0.3,H+0.6,cz-hw-0.3],[cx+hw+0.3,H+0.6,cz+hw+0.3],[cx-hw-0.3,H+0.6,cz+hw+0.3],[0,0,3,3],[0.5,0.8,0.66],[0,1,0]);
  const C=[0.5,0.84,0.7],C2=[0.36,0.62,0.52],D=[0.1,0.12,0.13],G=[0.55,0.5,0.4];
  tin.lathe(cx,cz,[[5.6,38.6,C2],[5.5,39.6,C],[4.9,41.6,C],[3.8,43.8,C],[2.9,45.2,C2],[2.7,45.8,G],
    [2.3,45.8,D],[2.3,49.6,D],[3.0,49.8,G],[3.0,50.5,C2],[2.7,52.2,C],[2.0,54.2,C],[1.7,54.9,G],
    [1.45,54.9,D],[1.45,58.2,D],[2.0,58.4,G],[2.0,59.0,C2],[1.7,60.4,C],[1.15,62.0,C],[0.6,64.0,C2],[0.12,76.0,C]],8,4);
  W.g('glow').lathe(cx,cz,[[0.45,76,[0.9,0.7,0.25]],[0.45,76.8,[0.9,0.7,0.25]]],6,1);
  W.g('icons').quad([cx,79.2,cz-1.3],[cx,79.2,cz+1.3],[cx,76.6,cz+1.3],[cx,76.6,cz-1.3],iconUV(6),[2.4,2.2,1.8],[-1,0,0]);
  // nave
  const x0=cx+hw-0.6,x1=cx+46,zh=10.5,nh=21,rhh=13;
  b.quad([x0,nh,cz+zh],[x1,nh,cz+zh],[x1,0,cz+zh],[x0,0,cz+zh],[0,0,13,7],tint,[0,0,1],{sub:[6,3]});
  b.quad([x1,nh,cz-zh],[x0,nh,cz-zh],[x0,0,cz-zh],[x1,0,cz-zh],[0,0,13,7],tint,[0,0,-1],{sub:[6,3]});
  b.quad([x0,nh,cz-zh],[x0,nh,cz+zh],[x0,0,cz+zh],[x0,0,cz-zh],[0,0,7,7],tint,[-1,0,0],{sub:[3,3]});
  b.tri([x0,nh,cz-zh],[x0,nh,cz+zh],[x0,nh+rhh,cz],[0,0],[7,0],[3.5,-4.3],tint,[-1,0,0]);
  tin.quad([x0,nh+rhh,cz],[x1,nh+rhh,cz],[x1,nh,cz+zh+0.4],[x0,nh,cz+zh+0.4],[0,0,13,5],C2,V.norm([0,zh,rhh]),{sub:[6,2]});
  tin.quad([x1,nh+rhh,cz],[x0,nh+rhh,cz],[x0,nh,cz-zh-0.4],[x1,nh,cz-zh-0.4],[0,0,13,5],C2,V.norm([0,zh,-rhh]),{sub:[6,2]});
  LIGHTS.push({p:[cx-13,5,cz],c:[1.25,0.82,0.46],r:44});LIGHTS.push({p:[cx,5,cz+15],c:[0.9,0.6,0.34],r:36});
}

function buildWorld(){
  rnd=mulberry(1994);W=new Model(false);HAL=new Halos();WIRES=[];
  // --- ground ---
  const edges=[-RW,-2.41,-2.31,-0.89,-0.79,0.79,0.89,2.31,2.41,RW];
  for(let i=0;i<edges.length-1;i++){const rail=i%2===1;
    groundStrip(rail?'flat':'cobble',edges[i],edges[i+1],ZMIN,ZMAX,0,rail?[0.42,0.45,0.55]:[1,1,1],rail?4:2)}
  groundStrip('slab',-FX,-RW,ZMIN,ZMAX,0.14,[1,1,1]);groundStrip('slab',RW,FX,ZMIN,ZMAX,0.14,[1,1,1]);
  for(const s of[-1,1])for(let z=ZMIN;z<ZMAX;z+=4)W.g('slab').quad([s*RW,0.14,z],[s*RW,0.14,z+4],[s*RW,0,z+4],[s*RW,0,z],[z/2,0,z/2+2,0.07],[0.8,0.8,0.82],[-s,0,0]);
  groundStrip('cobble',SQ.x0,SQ.x1,SQ.z0,SQ.z1,0.14,[1.05,0.98,0.92],2,true);
  // --- facades ---
  row([-FX,0,ZMAX],[1,0,0],ZMAX-ZMIN);
  row([FX,0,ZMIN],[-1,0,0],SQ.z0-ZMIN);
  row([FX,0,SQ.z1],[-1,0,0],ZMAX-SQ.z1);
  row([SQ.x0+0.4,0,SQ.z0+0.3],[0,0,1],SQ.x1-SQ.x0-0.4,{minF:3,maxF:4});
  row([SQ.x1-0.3,0,SQ.z0],[-1,0,0],SQ.z1-SQ.z0,{minF:3,maxF:4});
  row([SQ.x1,0,SQ.z1-0.3],[0,0,-1],SQ.x1-SQ.x0-0.4,{minF:3,maxF:4});
  // --- lamps ---
  let flick=null;
  for(let z=-126;z<=130;z+=22){const d=Math.abs(z-28)<1;const p=wallLamp(z,-1,d);if(d)flick=p}
  for(let z=-115;z<=130;z+=22){if(z>SQ.z0-2&&z<SQ.z1+2)continue;wallLamp(z,1)}
  postLamp(12.5,-27.6);postLamp(12.5,-8.4);postLamp(28.5,-27.2);postLamp(28.5,-8.8);postLamp(6.6,-18);
  // --- overhead wires ---
  for(const x of[-1.6,1.6])for(let z=ZMIN;z<ZMAX;z+=4)WIRES.push(x,5.6,z,x,5.6,z+4);
  for(let z=ZMIN+10;z<ZMAX;z+=20){const inSq=z>SQ.z0&&z<SQ.z1;WIRES.push(-FX,6.5,z,-1.6,5.75,z,-1.6,5.75,z,1.6,5.75,z,1.6,5.75,z,inSq?6.6:FX,inSq?5.9:6.5,z);
    WIRES.push(-1.6,5.75,z,-1.6,5.6,z,1.6,5.75,z,1.6,5.6,z);
    if(inSq)W.g('flat').box(ID,6.5,0.14,z-0.08,6.66,6.1,z+0.08,[0.07,0.07,0.09])}
  // --- square furniture ---
  kiosk(10.3,-26.2,-Math.PI/2,8);kiosk(10.3,-22.4,-Math.PI/2,9);kiosk(22.5,-8.6,Math.PI,1);kiosk(26.2,-8.6,Math.PI,10);
  xmasTree(19.5,-18);
  bareTree(29.3,-12.5,1);bareTree(29.6,-23.5,1.15);bareTree(15.5,-28.2,0.9);bareTree(16.5,-7.8,0.85);
  // benches
  for(const[bx,bz,ya]of[[19.5,-12.6,0],[19.5,-23.4,Math.PI]]){const T=xf(ya,bx,0.14,bz),f=W.g('flat'),wd=[0.34,0.22,0.14];
    f.box(T,-0.9,0.42,-0.22,0.9,0.5,0.22,wd,{bottom:1});f.box(T,-0.9,0.5,-0.24,0.9,0.95,-0.18,wd);f.box(T,-0.85,0,-0.2,-0.75,0.42,0.2,[0.06,0.06,0.07]);f.box(T,0.75,0,-0.2,0.85,0.42,0.2,[0.06,0.06,0.07]);f.box(T,-0.88,0.5,-0.2,0.88,0.55,0.2,[1.5,1.55,1.75])}
  // phone booth
  {const T=xf(-Math.PI/2,8.6,0.14,-7.4),f=W.g('flat');f.box(T,-0.5,0,-0.5,0.5,2.35,0.5,[0.3,0.4,0.56]);
   W.g('glow').quad(T.p([-0.38,2.0,0.52]),T.p([0.38,2.0,0.52]),T.p([0.38,0.5,0.52]),T.p([-0.38,0.5,0.52]),null,[0.55,0.62,0.5],T.n([0,0,1]));
   f.box(T,-0.08,1.0,0.5,0.08,1.4,0.56,[0.05,0.05,0.05]);
   W.g('signs').quad(T.p([-0.5,2.62,0.52]),T.p([0.5,2.62,0.52]),T.p([0.5,2.35,0.52]),T.p([-0.5,2.35,0.52]),signUV(16),[1,1,1],T.n([0,0,1]));
   LIGHTS.push({p:T.p([0,1.5,1.2]),c:[0.4,0.5,0.4],r:4})}
  // tram stops
  for(const[sx,sz,s]of[[5.35,-3.5,1],[-5.35,11,-1]]){W.g('flat').box(ID,sx-0.04,0.14,sz-0.04,sx+0.04,3.0,sz+0.04,[0.1,0.1,0.12]);
    W.g('signs').quad([sx,3.0,sz-s*0.5],[sx,3.0,sz+s*0.5],[sx,2.75,sz+s*0.5],[sx,2.75,sz-s*0.5],signUV(19),[1.4,1.4,1.4],[-s,0,0]);
    W.g('glow').box(ID,sx-0.03,2.2,sz-0.3,sx+0.03,2.7,sz+0.3,[0.9,0.8,0.25])}
  // people
  person(6.0,-2.4,-1.9,[0.34,0.2,0.16],[0.5,0.12,0.1]);person(6.4,-4.4,-1.2,[0.2,0.24,0.34],[0.15,0.15,0.18]);person(5.7,-5.2,-1.6,[0.42,0.36,0.26],[0.3,0.3,0.34]);
  person(8.7,-22.3,Math.PI/2,[0.2,0.3,0.24],[0.6,0.5,0.3]);
  person(16.6,-15.8,2.2,[0.5,0.16,0.16],[0.85,0.85,0.8]);person(17.3,-15.2,2.5,[0.2,0.2,0.3],[0.12,0.12,0.14]);
  person(22.6,-10.6,0,[0.36,0.3,0.4],[0.5,0.3,0.5]);
  person(-6.1,10.2,1.4,[0.26,0.26,0.22],[0.1,0.1,0.1]);person(-6.4,23,0.3,[0.3,0.2,0.3],[0.6,0.6,0.62]);
  dog(15.6,-16.2,2.4,[0.16,0.14,0.13]);dog(-5.9,22.2,0.2,[0.62,0.5,0.36]);
  crow(12.5,4.77,-8.4,1);crow(-6.35,5.17,6,2);crow(3.2,0,-9,0.6);crow(2.6,0,-9.8,2.4);crow(20.3,0.95,-23.6,0.4);crow(4.05,1.45,24.3,1.2);
  // parked cars (snow on the roofs)
  car(4.05,24,0.03,[0.75,0.7,0.52]);car(4.1,30.5,-0.02,[0.55,0.16,0.14]);car(-4.05,-13,Math.PI+0.04,[0.5,0.7,0.62]);car(-4.1,-46,Math.PI,[0.8,0.8,0.82]);car(4.1,-52,0,[0.2,0.3,0.5]);car(-4.05,48,Math.PI,[0.82,0.74,0.3]);
  church(58,-18);
  // chimney smoke-ish haze near the glow: a few far halos to hint at city lights beyond
  for(let i=0;i<0;i++)HAL.add([rr(60,160),rr(2,14),rr(-120,90)],[0.5,0.3,0.12],rr(3,6),0.1);

  const grp=W.toGroup();grp.add(HAL.build());grp.add(makeLines(WIRES,[0.03,0.03,0.05]));
  return{group:grp,flick:flick};
}

function buildTram(){
  rnd=mulberry(11);
  const M=new Model(true),tr=M.g('tram'),fl=M.g('flat'),hw=1.2,y0=0.45,y1=3.15,hl=7;
  const su=[0.002,0.01,0.748,0.99],fu=[0.752,0.01,0.998,0.99];
  tr.quad([hw,y1,hl],[hw,y1,-hl],[hw,y0,-hl],[hw,y0,hl],su,[1,1,1],[1,0,0],{sub:[7,1]});
  tr.quad([-hw,y1,-hl],[-hw,y1,hl],[-hw,y0,hl],[-hw,y0,-hl],su,[1,1,1],[-1,0,0],{sub:[7,1]});
  tr.quad([-hw,y1,hl],[hw,y1,hl],[hw,y0,hl],[-hw,y0,hl],fu,[1,1,1],[0,0,1]);
  tr.quad([hw,y1,-hl],[-hw,y1,-hl],[-hw,y0,-hl],[hw,y0,-hl],fu,[0.8,0.6,0.6],[0,0,-1]);
  fl.quad([-hw,y1,-hl],[hw,y1,-hl],[hw,y1,hl],[-hw,y1,hl],null,[0.8,0.8,0.78],[0,1,0],{sub:[1,4]});
  fl.box(ID,-0.85,y1,-5.6,0.85,y1+0.16,5.6,[1.3,1.35,1.5]);
  fl.box(ID,-1.0,0.08,3.0,1.0,0.5,5.6,[0.05,0.05,0.06]);fl.box(ID,-1.0,0.08,-5.6,1.0,0.5,-3.0,[0.05,0.05,0.06]);
  fl.box(ID,-0.3,y1+0.16,-2.0,0.3,y1+0.4,-1.2,[0.1,0.1,0.12]);
  fl.quad([0,3.52,-1.6],[0,5.63,-6.2],[0,5.55,-6.2],[0,3.44,-1.6],null,[0.05,0.05,0.06],[1,0,0]);
  fl.quad([-0.04,3.48,-1.6],[-0.04,5.6,-6.2],[0.04,5.6,-6.2],[0.04,3.48,-1.6],null,[0.05,0.05,0.06],[0,1,0]);
  const g=M.toGroup(),h=new Halos();
  h.add([-0.76,1.02,hl+0.06],[1,0.92,0.62],2.3,0);h.add([0.76,1.02,hl+0.06],[1,0.92,0.62],2.3,0);
  h.add([-0.8,1.0,-hl-0.06],[0.7,0.05,0.03],1.0,0);h.add([0.8,1.0,-hl-0.06],[0.7,0.05,0.03],1.0,0);
  g.add(h.build());return g;
}

function buildSky(){
  const grp=new THREE.Group(),sg=new THREE.SphereGeometry(420,48,24),pos=sg.attributes.position,N=pos.count;
  const L=new Float32Array(N*3),T=new Float32Array(N*3).fill(1);
  const gd=V.norm([STYLE.sunDir[0],0,STYLE.sunDir[2]]);
  const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
  for(let i=0;i<N;i++){
    const d=V.norm([pos.getX(i),pos.getY(i),pos.getZ(i)]),h=Math.max(0,d[1]),hl=Math.hypot(d[0],d[2])||1;
    const az=(d[0]*gd[0]+d[2]*gd[2])/hl,g=Math.pow(Math.max(0,az*0.5+0.5),2.2);
    const sd=V.norm([STYLE.sunDir[0],0,STYLE.sunDir[2]]),sa=Math.pow(Math.max(0,((d[0]*sd[0]+d[2]*sd[2])/hl)*0.5+0.5),3);
    let c=mix([0.86,0.85,0.80],[0.40,0.54,0.68],Math.pow(h,0.6));
    const gl=sa*Math.exp(-h*3.2);c=[c[0]+0.16*gl,c[1]+0.13*gl,c[2]+0.05*gl];
    const band=0.5+0.5*Math.sin(h*40+Math.sin(az*2.3)*1.6+d[0]*2.0);
    const bs=Math.exp(-Math.pow((h-0.2)*6,2))*0.10*band;c=[c[0]+bs*0.5,c[1]+bs*0.5,c[2]+bs*0.45];
    if(d[1]<0)c=[FOG_COL.r,FOG_COL.g,FOG_COL.b];
    L[i*3]=c[0];L[i*3+1]=c[1];L[i*3+2]=c[2];
  }
  sg.setAttribute('aLight',new THREE.BufferAttribute(L,3));sg.setAttribute('aTint',new THREE.BufferAttribute(T,3));
  const dome=new THREE.Mesh(sg,MAT('sky'));dome.frustumCulled=false;dome.renderOrder=-10;grp.add(dome);
  rnd=mulberry(5);const st=new Halos();
  for(let i=0;i<0;i++){const a=rr(0,6.283),y=rr(0.12,1),r=Math.sqrt(1-y*y),b=rr(0.25,0.9)*Math.min(1,y*2.2);
    st.add([Math.cos(a)*r*400,y*400,Math.sin(a)*r*400],[b,b,b*1.15],rnd()<0.12?-2:-1,0.35)}
  const sp=st.build();sp.renderOrder=-9;sp.material.depthTest=false;grp.add(sp);
  const M=new Model(true),dir=V.norm([-0.55,0.5,-0.62]),rt=V.norm(V.cross([0,1,0],dir)),up=V.cross(dir,rt),c=V.mul(dir,390),s=17;
  const pt=(a,b)=>V.add(c,V.add(V.mul(rt,a*s),V.mul(up,b*s)));
  M.g('moon').quad(pt(1,1),pt(-1,1),pt(-1,-1),pt(1,-1),[0,0,1,1],[0.22,0.22,0.2],dir);
  const mg=M.toGroup();mg.children.forEach(m=>{m.renderOrder=-8;m.material.depthTest=false});grp.add(mg);
  return grp;
}
