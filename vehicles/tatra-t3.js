// ---------- ČKD Tatra T3SU, as run in Rīga from 1974 (243 cars delivered 1974-87), in coupled pairs ----------
// Reusable vehicle module. Needs colville-ps1.js (engine.js) and colville-textures.js (textures.js) loaded first.
//   const set = TatraT3({cars:2, livery:'factory', route:'11', fleet:'2035'});   // THREE.Group
// Units are metres, +Y up, the set is centred on the origin and drives towards +Z; rail top is y = 0.
// Checked facts: body 14.0 m long (15.2 m over couplers), 2.5 m wide, roof 3.05 m above the rail, 1524 mm gauge,
// single-ended with three four-leaf folding doors on the right side only, trolley pole on the leading car of a pair.
// Not verified from period photos: the 1994 livery ('factory' = ivory over red, the ČKD delivery scheme; 'riga' = the
// later white over blue), fleet number style and the route board.
'use strict';
const TATRA_LIVERY={
  factory:{top:[232,222,196],low:[166,50,42],trim:[214,206,184],door:[166,50,42]},
  riga:{top:[236,236,230],low:[38,84,158],trim:[236,236,230],door:[38,84,158]}
};
function tatraTexture(name,o){
  if(TEX[name])return;
  const L=TATRA_LIVERY[o.livery]||TATRA_LIVERY.factory,c=a=>rgb(a[0],a[1],a[2]),save=rnd;rnd=mulberry(303);
  makeTex(name,256,256,0,P=>{
    const glass=(x,y,w,h,people)=>{P.grad(x,y,w,h,'#27303a','#4a555c',LIT);P.x.globalAlpha=0.35;P.rect(x,y,w,2,'#aab4b8');P.x.globalAlpha=1;
      if(people&&rnd()<0.55){const hx=x+ri(3,Math.max(3,w-4));P.path(k=>k.arc(hx,y+h-9,2.6,0,6.3),'#15181c');P.rect(hx-3,y+h-7,7,7,'#1c2026')}
      P.rect(x,y+6,w,1,c(L.trim),LIT)};
    const side=(Y,doors)=>{
      P.rect(0,Y,192,64,c(L.top),LIT);P.rect(0,Y,192,6,rgb(L.top[0]*0.86,L.top[1]*0.86,L.top[2]*0.86),LIT);
      P.rect(0,Y+33,192,22,c(L.low),LIT);P.rect(0,Y+31,192,2,c(L.trim),LIT);P.rect(0,Y+55,192,9,rgb(52,50,50),LIT);
      const spans=doors?[[181,9],[108,50],[36,46]]:[[4,184]];   // door side is painted with the front of the car on the right
      for(const[x0,len]of spans){const n=Math.max(1,Math.round(len/17)),w=len/n;for(let i=0;i<n;i++)glass(Math.round(x0+i*w),Y+10,Math.round(w)-2,19,true)}
      if(doors)for(const dx of[161,85,13]){P.rect(dx,Y+7,19,49,rgb(40,38,38),LIT);
        for(let k=0;k<4;k++){const X=dx+1+k*4.5;P.rect(X,Y+8,4,24,c(L.top),LIT);P.rect(X,Y+32,4,23,c(L.door),LIT);P.grad(X+0.5,Y+10,3,18,'#27303a','#48525a',LIT)}}
      for(let i=0;i<26;i++){P.x.globalAlpha=0.16;P.rect(ri(0,188),Y+ri(40,56),ri(2,10),ri(1,3),'#2a2420');P.x.globalAlpha=1}
      P.x.fillStyle=c(L.top);P.x.font='bold 7px Arial';P.x.textAlign='center';P.x.textBaseline='middle';P.x.fillText(o.fleet||'2035',doors?134:150,Y+47);
    };
    side(0,true);side(64,false);
    // front: one wide curved windscreen, two round headlamps close together, low in the middle
    P.rect(192,0,64,64,c(L.top),LIT);P.rect(192,33,64,22,c(L.low),LIT);P.rect(192,31,64,2,c(L.trim),LIT);P.rect(192,55,64,9,rgb(52,50,50),LIT);
    P.path(k=>{k.moveTo(197,29);k.lineTo(197,13);k.quadraticCurveTo(224,6,251,13);k.lineTo(251,29);k.closePath()},'#2c3640',LIT);
    P.path(k=>{k.moveTo(203,29);k.lineTo(216,11);k.lineTo(224,10);k.lineTo(211,29)},'#46535c');
    P.path(k=>k.arc(237,24,2.6,0,6.3),'#15181c');P.rect(233,26,8,3,'#15181c');
    P.path(k=>k.arc(218,44,4,0,6.3),rgb(60,58,56),LIT);P.path(k=>k.arc(230,44,4,0,6.3),rgb(60,58,56),LIT);
    P.path(k=>k.arc(218,44,3,0,6.3),'#fff6d0',EMI);P.path(k=>k.arc(230,44,3,0,6.3),'#fff6d0',EMI);
    P.rect(198,50,8,3,'#e8a030',LIT);P.rect(242,50,8,3,'#e8a030',LIT);P.rect(212,57,24,4,rgb(30,30,30),LIT);
    // rear: three small windows, tail lamps
    P.rect(192,64,64,64,c(L.top),LIT);P.rect(192,97,64,22,c(L.low),LIT);P.rect(192,95,64,2,c(L.trim),LIT);P.rect(192,119,64,9,rgb(52,50,50),LIT);
    for(const x of[198,215,234])glass(x,75,x===215?17:16,17,false);
    P.rect(198,104,5,4,'#b02018',EMI);P.rect(245,104,5,4,'#b02018',EMI);P.rect(214,121,20,4,rgb(30,30,30),LIT);
    // route plate
    P.rect(0,128,64,32,'#f2ead0',LIT);P.rect(0,128,64,2,'#222',LIT);P.rect(0,158,64,2,'#222',LIT);
    P.x.fillStyle='#181818';P.x.font='bold 24px Arial';P.x.fillText(o.route||'11',32,145);
    P.noise(0,0,256,128,5);
  });
  rnd=save;
}
function tatraCar(M,tex,zc,lead,o){
  const g=M.g(tex),fl=M.g('flat'),y0=0.36,ys=2.72,yt=3.05,ch=0.3,hl=7,hwE=0.86;
  const S=[{z:-7,hw:hwE},{z:-5.9,hw:1.25},{z:5.5,hw:1.25},{z:6.5,hw:1.08},{z:7,hw:hwE}];
  const ur=z=>0.002+(hl-z)/14*0.746,ul=z=>0.002+(z+hl)/14*0.746,vv=(y,row)=>row*0.25+0.003+(yt-y)/(yt-y0)*0.244;
  const roofT=[0.74,0.72,0.66];
  const q=(pts,uvs,n)=>{const b=g.p.length/3;for(let i=0;i<4;i++)g.v([pts[i][0],pts[i][1],pts[i][2]+zc],uvs[i][0],uvs[i][1],n,[1,1,1]);g.i.push(b,b+3,b+2,b,b+2,b+1)};
  for(let k=0;k<S.length-1;k++){const A=S[k],B=S[k+1],sl=(A.hw-B.hw)/(B.z-A.z),nr=V.norm([1,0,sl]),nl=V.norm([-1,0,sl]);
    const nseg=Math.max(1,Math.round((B.z-A.z)/2.9));
    for(let s=0;s<nseg;s++){const za=A.z+(B.z-A.z)*s/nseg,zb=A.z+(B.z-A.z)*(s+1)/nseg,ha=A.hw+(B.hw-A.hw)*s/nseg,hb=A.hw+(B.hw-A.hw)*(s+1)/nseg;
      // +x face: the car's left (driving towards +z), no doors
      q([[hb,ys,zb],[ha,ys,za],[ha,y0,za],[hb,y0,zb]],[[ur(zb),vv(ys,1)],[ur(za),vv(ys,1)],[ur(za),vv(y0,1)],[ur(zb),vv(y0,1)]],nr);
      q([[hb-ch,yt,zb],[ha-ch,yt,za],[ha,ys,za],[hb,ys,zb]],[[ur(zb),vv(yt,1)],[ur(za),vv(yt,1)],[ur(za),vv(ys,1)],[ur(zb),vv(ys,1)]],V.norm([0.7,0.7,0]));
      // -x face: the car's right, with the three doors
      q([[-ha,ys,za],[-hb,ys,zb],[-hb,y0,zb],[-ha,y0,za]],[[ul(za),vv(ys,0)],[ul(zb),vv(ys,0)],[ul(zb),vv(y0,0)],[ul(za),vv(y0,0)]],nl);
      q([[-ha+ch,yt,za],[-hb+ch,yt,zb],[-hb,ys,zb],[-ha,ys,za]],[[ul(za),vv(yt,0)],[ul(zb),vv(yt,0)],[ul(zb),vv(ys,0)],[ul(za),vv(ys,0)]],V.norm([-0.7,0.7,0]));
      fl.quad([-ha+ch,yt,za+zc],[ha-ch,yt,za+zc],[hb-ch,yt,zb+zc],[-hb+ch,yt,zb+zc],null,roofT,[0,1,0]);
    }}
  // end caps: lower rectangle + upper trapezoid, front and rear
  const cap=(z,row,sgn)=>{const u0=0.752,u1=0.998,um=(u0+u1)/2,uh=(u1-u0)/2,t=(hwE-ch)/hwE,n=[0,0,sgn],x=sgn;
    q([[-x*hwE,ys,z],[x*hwE,ys,z],[x*hwE,y0,z],[-x*hwE,y0,z]],[[u0,vv(ys,row)],[u1,vv(ys,row)],[u1,vv(y0,row)],[u0,vv(y0,row)]],n);
    q([[-x*(hwE-ch),yt,z],[x*(hwE-ch),yt,z],[x*hwE,ys,z],[-x*hwE,ys,z]],[[um-uh*t,vv(yt,row)],[um+uh*t,vv(yt,row)],[u1,vv(ys,row)],[u0,vv(ys,row)]],n)};
  cap(hl,0,1);cap(-hl,1,-1);
  // roof gear, bogies, coupler
  fl.box(ID,-0.5,yt,zc-4.6,0.5,yt+0.14,zc+3.4,[0.5,0.5,0.48]);
  fl.box(ID,-0.45,yt,zc+5.6,0.45,yt+0.3,zc+6.15,[0.12,0.12,0.12]);
  g.quad([-0.42,yt+0.28,zc+6.16],[0.42,yt+0.28,zc+6.16],[0.42,yt+0.03,zc+6.16],[-0.42,yt+0.03,zc+6.16],[0.004,0.504,0.246,0.622],[1.15,1.15,1.15],[0,0,1]);
  for(const bz of[-3.2,3.2]){fl.box(ID,-0.95,0.06,zc+bz-1.25,0.95,0.42,zc+bz+1.25,[0.07,0.07,0.08],{bottom:1});
    for(const wz of[-0.95,0.95])for(const sx of[-1,1])fl.box(ID,sx*0.76-0.06,0,zc+bz+wz-0.33,sx*0.76+0.06,0.66,zc+bz+wz+0.33,[0.05,0.05,0.05])}
  // couplers and bumpers start 2 cm inside the body, so their hidden end faces are not in the plane of the end caps
  fl.box(ID,-0.08,0.5,zc-hl-0.59,0.08,0.66,zc-hl+0.04,[0.06,0.06,0.07]);fl.box(ID,-0.08,0.5,zc+hl-0.04,0.08,0.66,zc+hl+0.59,[0.06,0.06,0.07]);   // 0.59 m: the couplers of two cars meet without overlapping
  fl.box(ID,-hwE-0.02,0.42,zc+hl-0.02,hwE+0.02,0.62,zc+hl+0.1,[0.1,0.1,0.1]);fl.box(ID,-hwE-0.02,0.42,zc-hl-0.1,hwE+0.02,0.62,zc-hl+0.02,[0.1,0.1,0.1]);
  if(lead&&o.pole!==false){   // trolley pole trails back from a base ahead of the car's middle, up to the wire at 5.6 m
    const zb=zc+1.6,zt=zc-4.4,wh=o.wire||5.6,dk=[0.05,0.05,0.06];
    fl.box(ID,-0.22,yt+0.14,zb-0.3,0.22,yt+0.34,zb+0.3,dk);
    fl.quad([0,yt+0.4,zb],[0,wh+0.03,zt],[0,wh-0.05,zt],[0,yt+0.32,zb],null,dk,[1,0,0]);
    fl.quad([-0.04,yt+0.36,zb],[-0.04,wh,zt],[0.04,wh,zt],[0.04,yt+0.36,zb],null,dk,[0,1,0]);
  }
}
function TatraT3(o){
  o=o||{};const cars=o.cars||2,liv=o.livery||'factory',tex='tatra_'+liv+'_'+(o.route||'11')+'_'+(o.fleet||'2035');
  tatraTexture(tex,{livery:liv,route:o.route,fleet:o.fleet});
  const M=new Model(true),pitch=15.2,z0=(cars-1)*pitch/2;
  for(let i=0;i<cars;i++)tatraCar(M,tex,z0-i*pitch,i===0,o);
  if(cars>1)M.g('flat').box(ID,-0.02,3.1,z0-pitch+7,0.02,3.14,z0-7,[0.05,0.05,0.06]);   // power cable to the second car
  const grp=M.toGroup(),h=new Halos(),zf=z0+7.06,zr=z0-(cars-1)*pitch-7.06;
  h.add([-0.19,1.2,zf],[1,0.94,0.7],1.5,0);h.add([0.19,1.2,zf],[1,0.94,0.7],1.5,0);
  h.add([-0.68,1.02,zr],[0.7,0.06,0.04],0.9,0);h.add([0.68,1.02,zr],[0.7,0.06,0.04],0.9,0);
  grp.add(h.build());grp.userData={length:cars*pitch-1.2,front:zf};
  return grp;
}
