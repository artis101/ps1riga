// ---------- every texture is painted here, in code, at PS1-ish resolutions ----------
'use strict';
const TINT='#ffffff',LIT='#808080',EMI='#000000';
function makeTex(name,w,h,mode,draw,opt){
  opt=opt||{};
  const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');
  const m=document.createElement('canvas');m.width=w;m.height=h;const mx=m.getContext('2d');
  mx.fillStyle=mode===1?'#000':'#fff';mx.fillRect(0,0,w,h);
  x.fillStyle='#000';x.fillRect(0,0,w,h);
  const P={x,m:mx,w,h,
    rect(X,Y,W,H,col,mask){x.fillStyle=col;x.fillRect(X,Y,W,H);if(mask){mx.fillStyle=mask;mx.fillRect(X,Y,W,H)}},
    path(fn,col,mask){x.beginPath();fn(x);x.fillStyle=col;x.fill();if(mask){mx.beginPath();fn(mx);mx.fillStyle=mask;mx.fill()}},
    stroke(fn,col,lw,mask){x.beginPath();fn(x);x.strokeStyle=col;x.lineWidth=lw;x.stroke();if(mask){mx.beginPath();fn(mx);mx.strokeStyle=mask;mx.lineWidth=lw;mx.stroke()}},
    noise(X,Y,W,H,amt){const d=x.getImageData(X,Y,W,H);for(let i=0;i<d.data.length;i+=4){const n=(rnd()-0.5)*2*amt;d.data[i]+=n;d.data[i+1]+=n;d.data[i+2]+=n}x.putImageData(d,X,Y)},
    grad(X,Y,W,H,c0,c1,mask){const g=x.createLinearGradient(0,Y,0,Y+H);g.addColorStop(0,c0);g.addColorStop(1,c1);x.fillStyle=g;x.fillRect(X,Y,W,H);if(mask){mx.fillStyle=mask;mx.fillRect(X,Y,W,H)}}
  };
  draw(P);
  const d=x.getImageData(0,0,w,h).data,md=mx.getImageData(0,0,w,h).data,out=new Uint8Array(w*h*4);
  for(let i=0;i<w*h;i++){
    for(let k=0;k<3;k++){const v=d[i*4+k]>>3;out[i*4+k]=(v<<3)|(v>>2)}   // 15-bit colour
    const a=md[i*4];out[i*4+3]=mode===1?(a>127?255:0):(a>200?255:a>60?128:0);
  }
  const t=new THREE.DataTexture(out,w,h,THREE.RGBAFormat);
  t.magFilter=THREE.NearestFilter;t.minFilter=mode===0&&w===h?THREE.NearestMipmapNearestFilter:THREE.NearestFilter;t.generateMipmaps=mode===0&&w===h;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.needsUpdate=true;
  TEX[name]={tex:t,mode:mode,noFog:!!opt.noFog,emTint:opt.emTint};
}
const rgb=(r,g,b)=>`rgb(${r|0},${g|0},${b|0})`;
const gray=(v,dr,dg,db)=>rgb(v+(dr||0),v+(dg||0),v+(db||0));

function paintPlaster(P,X,Y,W,H){
  P.rect(X,Y,W,H,rgb(208,203,194),TINT);
  for(let i=0;i<10;i++){P.x.globalAlpha=0.07;P.rect(X+ri(0,W-12),Y+ri(0,H-10),ri(6,22),ri(5,18),rnd()<0.5?'#6a6258':'#fffaf0')}
  for(let i=0;i<5;i++){P.x.globalAlpha=0.10;P.rect(X+ri(0,W-2),Y+ri(0,H-20),ri(1,2),ri(10,30),'#4a4038')}
  P.x.globalAlpha=1;P.noise(X,Y,W,H,9);
}
const SIGNS=[
 // text, style, icon index (or -1)
 ['MAIZE',0,0],['ZIEDI',2,-1,'#ff5fa8'],['KAFEJNĪCA',2,-1,'#5fe8ff'],['GRĀMATAS',1,2],
 ['APTIEKA',4,1],['VALŪTAS MAIŅA',2,-1,'#b4ff3a'],['PIENS',3,-1],['FRIZĒTAVA',0,5],
 ['KIOSKS',0,-1],['PRESE',4,-1],['TABAKA',1,-1],['VIDEO NOMA',2,-1,'#ffb03a'],
 ['APAVI',1,7],['PULKSTEŅI',3,3],['ALUS BĀRS',2,4,'#ffd23a'],['SPĒĻU ZĀLE',2,-1,'#ff4fe0'],
 ['TELEFONS',3,-1],['11 MEŽAPARKS',5,-1],['7 ĶENGARAGS',5,-1],['TRAMVAJS',3,-1]
];
const signUV=i=>{const c=i%2,r=(i/2)|0;return[c*0.5+0.004,r/16+0.003,c*0.5+0.496,(r+1)/16-0.003]};
const FT=(i,j)=>[i*0.25+0.5/256,j*0.25+0.5/256,(i+1)*0.25-0.5/256,(j+1)*0.25-0.5/256];
const F={winDark:FT(0,0),winLit:FT(1,0),winTV:FT(2,0),winCurt:FT(3,0),archDark:FT(0,1),archLit:FT(1,1),wall:FT(2,1),cornice:FT(3,1),
  door:FT(0,2),shopLit:FT(1,2),shopDark:FT(2,2),gate:FT(3,2),attic:FT(0,3),base:FT(1,3),shopLit2:FT(2,3),winLit2:FT(3,3)};
const iconUV=i=>{const c=i%4,r=(i/4)|0;return[c*0.25+0.004,r*0.5+0.008,(c+1)*0.25-0.004,(r+1)*0.5-0.008]};

function buildTextures(){
  rnd=mulberry(77);
  makeTex('flat',8,8,0,P=>{P.rect(0,0,8,8,'#fff',TINT);P.noise(0,0,8,8,10)});
  makeTex('glow',8,8,0,P=>{P.rect(0,0,8,8,'#fff',EMI)},{emTint:1});
  makeTex('sky',8,8,0,P=>{P.rect(0,0,8,8,'#fff',LIT)},{noFog:true});

  makeTex('cobble',64,64,0,P=>{
    P.rect(0,0,64,64,rgb(104,100,94),TINT);
    for(let r=0;r<8;r++){const off=(r%2)*4+ri(-1,1);
      for(let c=-1;c<9;c++){
        const v=ri(138,176),wm=rnd()<0.1;const col=wm?rgb(v+12,v+14,v+20):rgb(v+ri(-2,8),v+ri(-3,4),v+ri(-8,2));
        const X=c*8+off,Y=r*8;
        P.rect(X+1,Y+1,6,6,col);P.rect(X+2,Y,4,8,col);P.rect(X,Y+2,8,4,col);
        P.x.globalAlpha=0.22;P.rect(X+2,Y+1,3,1,'#fff');P.rect(X+1,Y+2,1,2,'#fff');P.x.globalAlpha=0.16;P.rect(X+2,Y+6,4,1,'#000');P.rect(X+6,Y+3,1,3,'#000');P.x.globalAlpha=1;
        if(rnd()<0.14){P.x.globalAlpha=0.75;P.rect(X+ri(1,3),Y+ri(1,4),ri(2,4),ri(1,3),'#d4d8ea');P.x.globalAlpha=1}   // snow in the joints
      }}
    P.noise(0,0,64,64,7);
  });
  makeTex('slab',64,64,0,P=>{
    P.rect(0,0,64,64,rgb(140,136,130),TINT);
    for(let j=0;j<2;j++)for(let i=0;i<2;i++){const v=ri(166,186);P.rect(i*32+1,j*32+1,30,30,rgb(v,v-2,v-3));P.x.globalAlpha=0.25;P.rect(i*32+1,j*32+1,30,1,'#fff');P.rect(i*32+1,j*32+30,30,1,'#000');P.x.globalAlpha=1}
    for(let i=0;i<7;i++){P.x.globalAlpha=0.6;P.rect(ri(0,56),ri(0,60),ri(3,9),ri(2,4),'#d0d4e6');P.x.globalAlpha=1}
    P.stroke(c=>{c.moveTo(6,3);c.lineTo(14,12);c.lineTo(11,22);c.lineTo(20,30)},'rgba(30,26,30,0.6)',1);
    P.noise(0,0,64,64,8);
  });
  makeTex('plaster',64,64,0,P=>paintPlaster(P,0,0,64,64));
  makeTex('rooftile',64,64,0,P=>{
    P.rect(0,0,64,64,rgb(92,38,30),TINT);
    for(let r=0;r<8;r++)for(let c=-1;c<9;c++){const X=c*8+(r%2)*4,Y=r*8;const v=ri(-14,14);
      P.rect(X,Y,7,7,rgb(150+v,64+v*0.6,46+v*0.4));P.rect(X+1,Y+6,5,2,rgb(126+v,50+v*0.5,38));P.x.globalAlpha=0.3;P.rect(X,Y,7,1,'#ffd0a0');P.x.globalAlpha=1}
    for(let i=0;i<26;i++){P.x.globalAlpha=0.88;P.rect(ri(-4,60),ri(0,7)*8+ri(0,2),ri(5,16),ri(2,4),'#dfe3f4');P.x.globalAlpha=1}
    P.noise(0,0,64,64,6);
  });
  makeTex('rooftin',64,64,0,P=>{
    P.rect(0,0,64,64,rgb(150,156,158),TINT);
    for(let i=0;i<8;i++){P.x.globalAlpha=0.16;P.rect(ri(0,56),ri(0,56),ri(4,14),ri(4,16),rnd()<0.5?'#7a4a30':'#404a50');P.x.globalAlpha=1}
    for(let c=0;c<4;c++){P.rect(c*16,0,1,64,rgb(70,74,78));P.rect(c*16+1,0,1,64,rgb(205,210,214))}
    P.rect(0,31,64,1,rgb(96,100,104));
    for(let i=0;i<16;i++){P.x.globalAlpha=0.85;P.rect(ri(0,60),ri(0,60),ri(3,9),ri(3,10),'#e2e6f6');P.x.globalAlpha=1}
    P.noise(0,0,64,64,7);
  });
  makeTex('brick',64,64,0,P=>{
    P.rect(0,0,64,64,rgb(96,84,78),TINT);
    for(let r=0;r<16;r++)for(let c=-1;c<9;c++){const v=ri(-16,16);P.rect(c*8+(r%2)*4,r*4,7,3,rgb(142+v,66+v*0.6,48+v*0.4))}
    for(let i=0;i<8;i++){P.x.globalAlpha=0.18;P.rect(ri(0,50),ri(0,50),ri(6,16),ri(6,18),'#1a1418');P.x.globalAlpha=1}
    P.noise(0,0,64,64,8);
  });
  makeTex('fir',32,32,0,P=>{
    P.rect(0,0,32,32,rgb(150,170,150),TINT);
    for(let i=0;i<140;i++){const v=ri(60,200);P.rect(ri(0,31),ri(0,31),1,ri(1,3),rgb(v*0.7,v,v*0.75))}
    for(let i=0;i<10;i++)P.rect(ri(0,29),ri(0,30),ri(2,4),1,'#f4f6ff');
  });

  // ---- facade atlas: 4x4 tiles of 64px ----
  makeTex('facade',256,256,0,P=>{
    const win=(tx,ty,kind,arch)=>{
      paintPlaster(P,tx,ty,64,64);
      const shape=(c,x0,y0,x1,y1)=>{if(arch){const r=(x1-x0)/2;c.moveTo(x0,y1);c.lineTo(x0,y0+r);c.arc(x0+r,y0+r,r,Math.PI,0);c.lineTo(x1,y1);c.closePath()}else c.rect(x0,y0,x1-x0,y1-y0)};
      P.path(c=>shape(c,tx+15,ty+8,tx+49,ty+56),rgb(240,236,226),TINT);
      P.rect(tx+13,ty+55,38,3,rgb(246,242,232),TINT);P.x.globalAlpha=0.4;P.rect(tx+13,ty+58,38,2,'#000');P.x.globalAlpha=1;
      P.path(c=>shape(c,tx+18,ty+11,tx+46,ty+54),rgb(214,206,188),LIT);
      const gx=tx+20,gy=ty+13,gw=24,gh=39;
      const gl=(col,mask)=>{const g=P.x.createLinearGradient(0,gy,0,gy+gh);g.addColorStop(0,col[0]);g.addColorStop(1,col[1]);P.path(c=>shape(c,gx,gy,gx+gw,gy+gh),g,mask)};
      if(kind==='dark'){gl(['#10162c','#222d50'],LIT);P.path(c=>{c.moveTo(gx+2,gy+gh);c.lineTo(gx+12,gy+14);c.lineTo(gx+17,gy+14);c.lineTo(gx+7,gy+gh)},'#34446f');P.rect(gx,gy+gh-10,gw,10,'rgba(200,190,170,0.16)')}
      else if(kind==='warm'){gl(['#ffe296','#f2a64c'],EMI);P.path(c=>{c.moveTo(gx,gy);c.lineTo(gx+7,gy);c.quadraticCurveTo(gx+7,gy+22,gx,gy+gh)},'#c9742e');P.path(c=>{c.moveTo(gx+gw,gy);c.lineTo(gx+gw-7,gy);c.quadraticCurveTo(gx+gw-7,gy+22,gx+gw,gy+gh)},'#c9742e');
        P.rect(gx+9,gy+gh-9,6,9,'#5a3418');P.path(c=>{c.arc(gx+12,gy+gh-11,5,0,6.3)},'#3d5a24')}
      else if(kind==='warm2'){gl(['#ffcf7a','#e89440'],EMI);P.rect(gx,gy,gw,8,'#b8642a');P.rect(gx+12,gy+8,2,6,'#3a2414');P.path(c=>{c.moveTo(gx+7,gy+19);c.lineTo(gx+19,gy+19);c.lineTo(gx+16,gy+13);c.lineTo(gx+10,gy+13)},'#fff4c8');P.rect(gx+3,gy+27,7,12,'#4a2c1a')}
      else if(kind==='tv'){gl(['#141c3a','#5f8fe8'],EMI);P.rect(gx,gy,gw,13,'#1a2444');P.rect(gx+5,gy+gh-13,12,9,'#a8d0ff');P.rect(gx+5,gy+gh-4,12,4,'#1c2030')}
      else if(kind==='curt'){gl(['#d98a44','#a85a2c'],EMI);for(let i=0;i<6;i++)P.rect(gx+2+i*4,gy,1,gh,'#8a4420')}
      P.rect(tx+31,ty+(arch?14:13),2,arch?38:39,rgb(214,206,188),LIT);P.rect(tx+20,ty+27,24,2,rgb(214,206,188),LIT);
    };
    win(0,0,'dark');win(64,0,'warm');win(128,0,'tv');win(192,0,'curt');
    win(0,64,'dark',1);win(64,64,'warm',1);
    paintPlaster(P,128,64,64,64);
    // cornice
    P.rect(192,64,64,64,rgb(214,208,198),TINT);for(let i=0;i<8;i++){P.rect(192,64+i*8,64,2,rgb(248,244,236),TINT);P.rect(192,64+i*8+6,64,2,rgb(130,124,118),TINT)}P.noise(192,64,64,64,6);
    // door
    {const tx=0,ty=128;paintPlaster(P,tx,ty,64,64);P.rect(tx+16,ty+6,32,58,rgb(236,232,222),TINT);P.rect(tx+19,ty+9,26,55,rgb(40,62,50),LIT);
     P.rect(tx+21,ty+11,22,11,'#e8a850',EMI);P.rect(tx+31,ty+11,2,11,rgb(40,62,50),LIT);
     for(let k=0;k<2;k++){P.rect(tx+21+k*12,ty+26,10,14,rgb(30,48,38));P.rect(tx+21+k*12,ty+43,10,17,rgb(30,48,38))}
     P.rect(tx+31,ty+24,2,40,rgb(22,34,28));P.rect(tx+29,ty+44,2,3,'#c8a850');P.rect(tx+12,ty+61,40,3,rgb(120,116,112),TINT)}
    const shop=(tx,ty,kind)=>{
      paintPlaster(P,tx,ty,64,64);P.rect(tx,ty+55,64,9,rgb(138,134,130),TINT);P.noise(tx,ty+55,64,9,10);
      P.rect(tx+3,ty+9,58,47,rgb(54,38,30),LIT);
      if(kind==='dark'){P.grad(tx+6,ty+12,52,41,'#0e1428','#1e2948',LIT);P.path(c=>{c.moveTo(tx+10,ty+53);c.lineTo(tx+30,ty+12);c.lineTo(tx+40,ty+12);c.lineTo(tx+20,ty+53)},'#2c3b66');P.rect(tx+18,ty+26,28,9,'#c8c0a8');P.rect(tx+20,ty+29,24,3,'#5a2020')}
      else{
        if(kind==='warm')P.grad(tx+6,ty+12,52,41,'#ffe9a8','#f0a850',EMI);else P.grad(tx+6,ty+12,52,41,'#e8fff0','#9fd8c8',EMI);
        P.rect(tx+6,ty+30,52,2,kind==='warm'?'#8a5a2c':'#4a7a70');
        for(let i=0;i<9;i++){const X=tx+8+i*5.5,hh=ri(4,9);P.rect(X,ty+30-hh,4,hh,pick(['#7a2a20','#2a4a7a','#3a6a34','#e8e0c8','#5a3418','#b83a2a']))}
        for(let i=0;i<7;i++){const X=tx+8+i*7,hh=ri(6,14);P.rect(X,ty+53-hh,5,hh,pick(['#6a3a1c','#2a3a5a','#8a2a2a','#f4ecd0','#3a5a2c']))}
        P.rect(tx+6,ty+12,52,5,kind==='warm'?'#a8401c':'#2a6a5a');
      }
      P.rect(tx+31,ty+9,2,47,rgb(54,38,30),LIT);
    };
    shop(64,128,'warm');shop(128,128,'dark');shop(128,192,'cool');
    // gate
    {const tx=192,ty=128;paintPlaster(P,tx,ty,64,64);const sh=(c,x0,y0,x1,y1)=>{const r=(x1-x0)/2;c.moveTo(x0,y1);c.lineTo(x0,y0+r);c.arc(x0+r,y0+r,r,Math.PI,0);c.lineTo(x1,y1);c.closePath()};
     P.path(c=>sh(c,tx+8,ty+6,tx+56,ty+64),rgb(236,232,222),TINT);const g=P.x.createLinearGradient(0,ty+10,0,ty+64);g.addColorStop(0,'#08060c');g.addColorStop(1,'#1c1820');P.path(c=>sh(c,tx+12,ty+10,tx+52,ty+64),g,LIT);
     P.rect(tx+29,ty+40,6,8,'#e8a040',EMI);P.rect(tx+26,ty+52,12,12,'#3a2c20')}
    // attic
    {const tx=0,ty=192;paintPlaster(P,tx,ty,64,64);P.path(c=>c.arc(tx+32,ty+32,17,0,6.3),rgb(240,236,226),TINT);P.path(c=>c.arc(tx+32,ty+32,13,0,6.3),'#141a30',LIT);P.rect(tx+31,ty+19,2,26,rgb(214,206,188),LIT);P.rect(tx+19,ty+31,26,2,rgb(214,206,188),LIT)}
    // rusticated base
    {const tx=64,ty=192;P.rect(tx,ty,64,64,rgb(150,146,140),TINT);for(let r=0;r<4;r++)for(let c=-1;c<3;c++){const X=tx+c*32+(r%2)*16,Y=ty+r*16;const x0=Math.max(tx,X+1),x1=Math.min(tx+64,X+31);if(x1>x0){P.rect(x0,Y+1,x1-x0,14,rgb(176,172,164));P.rect(x0,Y+13,x1-x0,2,rgb(110,106,102))}}P.noise(tx,ty,64,64,9)}
    win(192,192,'warm2');
  });

  // ---- signs: 2 x 16 slots of 128x32 ----
  makeTex('signs',256,512,0,P=>{
    P.rect(0,0,256,512,'#000',LIT);
    SIGNS.forEach((s,i)=>{
      const X=(i%2)*128,Y=((i/2)|0)*32,x=P.x,st=s[1];
      const txt=(col,ctx,font)=>{ctx.textAlign='center';ctx.textBaseline='middle';let fs=22;do{ctx.font=`bold ${fs}px ${font||'Arial, Helvetica, sans-serif'}`;fs--}while(ctx.measureText(s[0]).width>114&&fs>8);ctx.fillStyle=col;ctx.fillText(s[0],X+64,Y+17)};
      if(st===0){P.rect(X,Y,128,32,'#fbe9a8',EMI);P.rect(X,Y,128,2,'#8a2a1c',EMI);P.rect(X,Y+30,128,2,'#8a2a1c',EMI);txt('#8a1c14',x,'Georgia, "Times New Roman", serif')}
      else if(st===1){P.rect(X,Y,128,32,'#1e3c2e',LIT);x.strokeStyle='#d8c890';x.lineWidth=1;x.strokeRect(X+2.5,Y+2.5,123,27);txt('#ecdca0',x,'Georgia, "Times New Roman", serif')}
      else if(st===2){P.rect(X,Y,128,32,'#140c1c',LIT);x.save();x.shadowColor=s[3];x.shadowBlur=5;txt(s[3],x);x.restore();txt('#ffffff',x);x.globalAlpha=0.55;txt(s[3],x);x.globalAlpha=1;
        P.m.save();txt('#000',P.m);P.m.restore()}
      else if(st===3){P.rect(X,Y,128,32,'#1c3a8a',LIT);x.strokeStyle='#e8ecf4';x.lineWidth=1;x.strokeRect(X+1.5,Y+1.5,125,29);txt('#f4f6fa',x)}
      else if(st===4){P.rect(X,Y,128,32,'#eef6ee',EMI);P.rect(X,Y,128,2,'#1c7a3a',EMI);P.rect(X,Y+30,128,2,'#1c7a3a',EMI);txt('#156a30',x)}
      else if(st===5){P.rect(X,Y,128,32,'#0c0c0c',LIT);txt('#ffc83a',x,'"Courier New", monospace');P.m.save();txt('#000',P.m,'"Courier New", monospace');P.m.restore()}
    });
  });

  // ---- hanging guild-style signs + the golden rooster ----
  makeTex('icons',128,64,1,P=>{
    const board=(i)=>{const X=(i%4)*32,Y=((i/4)|0)*32;P.path(c=>{c.moveTo(X+3,Y+3);c.lineTo(X+29,Y+3);c.lineTo(X+29,Y+20);c.quadraticCurveTo(X+16,Y+33,X+3,Y+20);c.closePath()},'#20141a','#fff');
      P.stroke(c=>{c.moveTo(X+4.5,Y+4.5);c.lineTo(X+27.5,Y+4.5);c.lineTo(X+27.5,Y+19.5);c.quadraticCurveTo(X+16,Y+30.5,X+4.5,Y+19.5);c.closePath()},'#c8a040',1);return[X,Y]};
    const G='#f0c040';let X,Y;
    [X,Y]=board(0);P.stroke(c=>{c.arc(X+12,Y+13,4.5,0.6,5.6);c.moveTo(X+24,Y+11);c.arc(X+20,Y+13,4.5,3.75,8.8);c.moveTo(X+9,Y+18);c.lineTo(X+22,Y+8);c.moveTo(X+23,Y+18);c.lineTo(X+10,Y+8)},G,2);
    [X,Y]=board(1);P.rect(X+13,Y+7,6,16,'#3cd070');P.rect(X+8,Y+12,16,6,'#3cd070');
    [X,Y]=board(2);P.rect(X+8,Y+8,16,13,G);P.rect(X+15,Y+8,2,13,'#20141a');P.rect(X+10,Y+11,4,1,'#20141a');P.rect(X+18,Y+11,4,1,'#20141a');P.rect(X+10,Y+14,4,1,'#20141a');P.rect(X+18,Y+14,4,1,'#20141a');
    [X,Y]=board(3);P.path(c=>c.arc(X+16,Y+14,7.5,0,6.3),'#f4f0e0');P.rect(X+15.5,Y+9,1.5,6,'#20141a');P.rect(X+16,Y+14,5,1.5,'#20141a');
    [X,Y]=board(4);P.rect(X+10,Y+9,9,13,G);P.rect(X+10,Y+8,9,3,'#fff8e0');P.stroke(c=>c.arc(X+20,Y+15,4,-1.4,1.4),G,2);
    [X,Y]=board(5);P.stroke(c=>{c.moveTo(X+10,Y+8);c.lineTo(X+21,Y+20);c.moveTo(X+22,Y+8);c.lineTo(X+11,Y+20)},'#e8e8f0',1.6);P.stroke(c=>{c.arc(X+9.5,Y+21.5,2.2,0,6.3);c.moveTo(X+24.7,Y+21.5);c.arc(X+22.5,Y+21.5,2.2,0,6.3)},G,1.5);
    // 6: rooster (no board)
    X=64;Y=32;P.path(c=>{c.moveTo(X+4,Y+10);c.quadraticCurveTo(X+2,Y+3,X+9,Y+2);c.quadraticCurveTo(X+7,Y+8,X+12,Y+13);c.lineTo(X+19,Y+13);c.lineTo(X+21,Y+6);c.lineTo(X+19,Y+3);c.lineTo(X+22,Y+4);c.lineTo(X+23,Y+1);c.lineTo(X+25,Y+4);c.lineTo(X+28,Y+7);c.lineTo(X+25,Y+8);c.lineTo(X+24,Y+16);c.quadraticCurveTo(X+18,Y+23,X+10,Y+20);c.closePath()},'#ffd24a','#fff');
    P.rect(X+15,Y+20,2,10,'#ffd24a','#fff');P.rect(X+10,Y+29,12,2,'#ffd24a','#fff');
    [X,Y]=board(7);P.path(c=>{c.moveTo(X+11,Y+7);c.lineTo(X+16,Y+7);c.lineTo(X+16,Y+15);c.lineTo(X+23,Y+18);c.lineTo(X+23,Y+21);c.lineTo(X+11,Y+21);c.closePath()},G);
  });

  // ---- tram: side (0..192) + front (192..256) ----
  makeTex('tram',256,64,0,P=>{
    const cream=rgb(232,226,204),blue=rgb(38,84,158);
    P.rect(0,0,192,64,cream,LIT);P.rect(0,34,192,22,blue,LIT);P.rect(0,32,192,2,rgb(200,40,36),LIT);P.rect(0,56,192,8,rgb(40,40,46),LIT);P.rect(0,0,192,5,rgb(196,192,180),LIT);
    for(let i=0;i<11;i++){const X=6+i*17;P.grad(X,9,14,19,'#f4f6c8','#d8e0a0',EMI);
      if(rnd()<0.6){const hx=X+ri(3,9);P.path(c=>c.arc(hx,21,3,0,6.3),'#2a2420');P.rect(hx-4,24,8,4,'#3a3430')}
      if(rnd()<0.3){const hx=X+ri(3,9);P.path(c=>c.arc(hx,19,2.6,0,6.3),'#4a3428');P.rect(hx-3,22,7,6,'#5a2a24')}
      P.rect(X,9,14,2,'#fffff0')}
    for(const dx of[23,91,159]){P.rect(dx-1,7,18,50,rgb(28,60,120),LIT);P.rect(dx+1,9,6,30,'#c8d098',EMI);P.rect(dx+9,9,6,30,'#c8d098',EMI);P.rect(dx+7.5,7,1,50,'#101828')}
    for(let i=0;i<30;i++){P.x.globalAlpha=0.18;P.rect(ri(0,188),ri(36,56),ri(2,10),ri(1,4),'#1a1a20');P.x.globalAlpha=1}
    P.rect(100,40,36,10,'#e8e0c0',LIT);P.x.fillStyle='#1c3a8a';P.x.font='bold 9px Arial';P.x.textBaseline='middle';P.x.textAlign='center';P.x.fillText('RĪGA',118,45.5);
    // front
    P.rect(192,0,64,64,cream,LIT);P.rect(192,34,64,22,blue,LIT);P.rect(192,32,64,2,rgb(200,40,36),LIT);P.rect(192,56,64,8,rgb(40,40,46),LIT);
    P.grad(197,10,54,21,'#2a3048','#586890',LIT);P.rect(223,10,2,21,cream,LIT);P.rect(197,24,54,7,'#c8d098',EMI);P.path(c=>c.arc(236,25,3,0,6.3),'#2a2420');P.rect(232,28,8,3,'#2a2420');
    P.rect(206,1,36,8,'#101010',LIT);P.x.fillStyle='#ffc83a';P.x.font='bold 8px Arial';P.x.fillText('11',224,5.5);P.m.fillStyle='#000';P.m.font='bold 8px Arial';P.m.textAlign='center';P.m.textBaseline='middle';P.m.fillText('11',224,5.5);
    P.path(c=>{c.arc(204,45,4.5,0,6.3)},'#fffbe0',EMI);P.path(c=>{c.arc(244,45,4.5,0,6.3)},'#fffbe0',EMI);
    P.rect(214,40,20,9,rgb(28,60,120),LIT);
    P.noise(0,0,256,64,5);
  });

  // ---- kiosk: front (0..64) + side (64..128) ----
  makeTex('kiosk',128,64,0,P=>{
    P.rect(0,0,128,64,rgb(64,92,110),LIT);
    for(let i=0;i<16;i++)P.rect(64+i*4,0,1,64,rgb(44,66,82),LIT);
    P.rect(0,40,64,24,rgb(54,80,98),LIT);for(let i=0;i<16;i++)P.rect(i*4,42,1,22,rgb(40,60,76));
    P.grad(4,6,56,32,'#fff2c0','#ffc870',EMI);
    for(let r=0;r<3;r++){P.rect(4,15+r*8,56,1,'#7a5a30');for(let i=0;i<11;i++){P.rect(6+i*5,9+r*8+ri(0,1),4,6-ri(0,1),pick(['#c82a2a','#2a5ac8','#f4f0e0','#e8c020','#2a8a4a','#e86a20','#8a2a8a','#1a1a1a']))}}
    P.rect(24,30,16,8,'#ffe9a0');P.path(c=>c.arc(32,29,3,0,6.3),'#3a2a24');P.rect(28,32,8,6,'#4a3a5a');
    P.rect(4,38,56,3,rgb(200,196,186),LIT);
    P.rect(74,10,22,30,'#e8e0c8',LIT);P.rect(76,12,18,10,'#c82a2a');P.rect(76,25,18,2,'#333');P.rect(76,29,14,2,'#333');P.rect(76,33,16,2,'#333');
    P.rect(102,14,18,24,'#d8d0a0',LIT);P.rect(104,16,14,12,'#2a5ac8');P.rect(104,31,10,2,'#333');
    P.noise(0,0,128,64,6);
  });

  // ---- bare winter tree (cutout) ----
  makeTex('tree',64,64,1,P=>{
    const br=(x,y,a,l,w)=>{if(l<3)return;const x2=x+Math.cos(a)*l,y2=y+Math.sin(a)*l;P.stroke(c=>{c.moveTo(x,y);c.lineTo(x2,y2)},w>2?'#2a2024':'#34282c',Math.max(1.2,w),'#fff');
      br(x2,y2,a-rr(0.25,0.6),l*rr(0.62,0.78),w*0.68);br(x2,y2,a+rr(0.25,0.6),l*rr(0.62,0.78),w*0.68);if(rnd()<0.4)br(x2,y2,a+rr(-0.15,0.15),l*0.6,w*0.6)};
    br(32,64,-Math.PI/2,17,4.5);
    for(let i=0;i<40;i++){const X=ri(6,58),Y=ri(4,40);const d=P.m.getImageData(X,Y+1,1,1).data;if(d[0]>127)P.rect(X-1,Y,3,1,'#e4e8f6','#fff')}
  });

  // ---- moon (additive) ----
  makeTex('moon',32,32,2,P=>{
    P.rect(0,0,32,32,'#000');P.path(c=>c.arc(16,16,11,0,6.3),'#f4ecc8');P.path(c=>c.arc(21,13,10.5,0,6.3),'#000');
  },{noFog:true});
}
