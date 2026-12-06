// ---------- boot, camera, controls, loop ----------
'use strict';
(function(){
const canvas=document.getElementById('gl'),hint=document.getElementById('hint'),titleC=document.getElementById('title');
let renderer;
try{renderer=new THREE.WebGLRenderer({canvas:canvas,antialias:false,powerPreference:'high-performance'})}
catch(e){const el=document.getElementById('err');el.style.display='flex';el.textContent='This scene needs WebGL, which is not available in this browser.';return}
renderer.setPixelRatio(1);renderer.setClearColor(FOG_COL,1);
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(58,4/3,0.22,900);
const rt=new THREE.WebGLRenderTarget(320,240,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
if(renderer.capabilities.isWebGL2||renderer.extensions.get('WEBGL_depth_texture')){rt.depthTexture=new THREE.DepthTexture(320,240);rt.depthTexture.type=THREE.UnsignedIntType}
const postU={tD:{value:rt.texture},uRes:U.uRes,uDither:{value:1},uGrade:{value:1}};
const postScene=new THREE.Scene(),postCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
const pq=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:postU,depthTest:false,depthWrite:false,
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',fragmentShader:POST_FS}));
pq.frustumCulled=false;postScene.add(pq);

buildTextures();
const world=buildWorld();scene.add(world.group);
const sky=buildSky();scene.add(sky);
const snow=makeSnow(420);scene.add(snow);
const tramA=TatraT3({cars:2,livery:'factory',route:'11',fleet:'2035'}),tramB=TatraT3({cars:2,livery:'factory',route:'7',fleet:'2114'});scene.add(tramA);scene.add(tramB);
tramA.rotation.y=Math.PI;tramA.position.x=1.6;tramB.position.x=-1.6;
const trams=[{g:tramA,dir:-1,z:95,v:8,stop:-3.5,wait:0,done:false},{g:tramB,dir:1,z:-150,v:8,stop:11,wait:0,done:false}];

let RW_=320,RH_=240;
function resize(){
  const ww=Math.max(1,innerWidth),hh=Math.max(1,innerHeight);let h=240,w=Math.round(h*ww/hh/2)*2;
  if(w<h){w=240;h=Math.round(w*hh/ww/2)*2}
  w=Math.min(w,640);h=Math.min(h,640);RW_=w;RH_=h;
  renderer.setSize(w,h,false);rt.setSize(w,h);U.uRes.value.set(w,h);
  camera.aspect=ww/hh;camera.updateProjectionMatrix();
  U.uPScale.value=h/(2*Math.tan(camera.fov*Math.PI/360));
  drawTitle();
}
// title card, drawn small and thresholded so it has the same chunky pixels as the scene
function drawTitle(){
  const w=RW_,h=RH_;titleC.width=w;titleC.height=h;const x=titleC.getContext('2d');
  x.textAlign='center';x.textBaseline='middle';
  const put=(t,font,y,col)=>{x.font=font;x.fillStyle='#1d1f1e';x.fillText(t,w/2+2,y+2);x.fillStyle=col;x.fillText(t,w/2,y)};
  put('RĪGA','bold 62px Georgia, "Times New Roman", serif',h*0.36,'#f1ecd9');
  put('1994','bold 26px Georgia, "Times New Roman", serif',h*0.36+44,'#d9c486');
  const d=x.getImageData(0,0,w,h);for(let i=3;i<d.data.length;i+=4)d.data[i]=d.data[i]>110?255:0;x.putImageData(d,0,0);
}
addEventListener('resize',resize);resize();

// ----- cinematic camera -----
const KF=[
 {p:[-2.6,1.75,38],t:[1.5,3.4,0]},{p:[-2.9,1.75,15],t:[4,4.5,-12]},{p:[-3.6,2.1,-1],t:[30,18,-18]},{p:[9,1.9,-12.5],t:[26,10,-19]},
 {p:[14,2.1,-24.2],t:[42,36,-17]},{p:[25.6,2.0,-25],t:[10,4,-14]},{p:[26,3.4,-10.5],t:[4,3,-22]},{p:[12,5,-9.6],t:[-4,2.5,-40]},
 {p:[0.6,7.5,-34],t:[0,3,-4]},{p:[-3,4.6,24],t:[0,3,-12]}
];
const SEG=8.5;
function cr(a,b,c,d,t){const t2=t*t,t3=t2*t;return 0.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t2+(-a+3*b-3*c+d)*t3)}
function cine(time,outP,outT){
  const n=KF.length,u=(time/SEG)%n,i=Math.floor(u),f=u-i,k=j=>KF[((i+j)%n+n)%n];
  for(let a=0;a<3;a++){outP[a]=cr(k(-1).p[a],k(0).p[a],k(1).p[a],k(2).p[a],f);outT[a]=cr(k(-1).t[a],k(0).t[a],k(1).t[a],k(2).t[a],f)}
}
// ----- walking -----
let mode='cine',yaw=Math.PI,pitch=0;const pos=[-2,1.7,22],keys={};let ps1=false,dbg=null;
const walkable=(x,z)=>(x>-7.05&&x<7.05&&z>-124&&z<124)||(x>4&&x<31.0&&z>-29.5&&z<-6.5);
function setMode(m){mode=m;titleC.style.opacity=m==='cine'?titleC.style.opacity:0;showHint()}
function showHint(){hint.innerHTML=mode==='cine'?'<b>CLICK</b> TO WALK &nbsp;·&nbsp; <b>P</b> PS1 WOBBLE '+(ps1?'ON':'OFF'):'<b>WASD</b> MOVE &nbsp;·&nbsp; <b>MOUSE</b> LOOK &nbsp;·&nbsp; <b>SHIFT</b> RUN &nbsp;·&nbsp; <b>C</b> CAMERA TOUR &nbsp;·&nbsp; <b>P</b> PS1 WOBBLE '+(ps1?'ON':'OFF')}
showHint();setTimeout(()=>{titleC.style.opacity=0},6500);
addEventListener('keydown',e=>{keys[e.code]=true;
  if(e.code==='KeyC')setMode('cine');
  else if(e.code==='KeyP'){ps1=!ps1;U.uJitter.value=ps1?1:0;U.uAffine.value=ps1?1:0;showHint()}
  else if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)){if(mode!=='walk')setMode('walk');e.preventDefault()}});
addEventListener('keyup',e=>{keys[e.code]=false});
let drag=false,locked=false;
canvas.addEventListener('click',()=>{if(mode!=='walk')setMode('walk');try{const p=canvas.requestPointerLock&&canvas.requestPointerLock();if(p&&p.catch)p.catch(()=>{})}catch(e){}});
document.addEventListener('pointerlockchange',()=>{locked=document.pointerLockElement===canvas});
canvas.addEventListener('mousedown',()=>{drag=true});addEventListener('mouseup',()=>{drag=false});
addEventListener('mousemove',e=>{if(mode!=='walk'||!(locked||drag))return;const s=locked?0.0024:-0.005;yaw-=e.movementX*s;pitch=Math.max(-1.3,Math.min(1.3,pitch-e.movementY*s))});
// touch: left half moves, right half looks
const touches={};let tMove=[0,0];
canvas.addEventListener('touchstart',e=>{if(mode!=='walk')setMode('walk');for(const t of e.changedTouches)touches[t.identifier]={x0:t.clientX,y0:t.clientY,x:t.clientX,y:t.clientY,left:t.clientX<innerWidth/2};e.preventDefault()},{passive:false});
canvas.addEventListener('touchmove',e=>{for(const t of e.changedTouches){const o=touches[t.identifier];if(!o)continue;
  if(o.left){tMove=[Math.max(-1,Math.min(1,(t.clientX-o.x0)/50)),Math.max(-1,Math.min(1,(t.clientY-o.y0)/50))]}
  else{yaw-=(t.clientX-o.x)*0.006;pitch=Math.max(-1.3,Math.min(1.3,pitch-(t.clientY-o.y)*0.006))}o.x=t.clientX;o.y=t.clientY}e.preventDefault()},{passive:false});
const tEnd=e=>{for(const t of e.changedTouches){if(touches[t.identifier]&&touches[t.identifier].left)tMove=[0,0];delete touches[t.identifier]}};
canvas.addEventListener('touchend',tEnd);canvas.addEventListener('touchcancel',tEnd);

window.DBG={cam(px,py,pz,tx,ty,tz){dbg={p:[px,py,pz],t:[tx,ty,tz]}},tram(i,z){trams[i].z=z;trams[i].wait=1e9},time:null};

const P=[0,0,0],T=[0,0,0];let last=performance.now(),time=0,bob=0;
function tick(now){
  requestAnimationFrame(tick);
  let dt=Math.min(0.05,(now-last)/1000);last=now;time+=dt;if(window.DBG.time!==null)time=window.DBG.time;
  U.uTime.value=time;
  // trams: run the street, brake into the stop, wait, pull away
  for(const tr of trams){
    const dist=(tr.stop-tr.z)*tr.dir;
    if(tr.wait>0){tr.wait-=dt;tr.v=0;if(tr.wait<=0)tr.done=true}
    else if(!tr.done&&dist>0&&dist<18){tr.v=Math.max(0.5,8*Math.sqrt(dist/18));if(dist<0.25){tr.wait=6}}
    else tr.v=Math.min(8,tr.v+2.2*dt);
    tr.z+=tr.dir*tr.v*dt;
    if(tr.z*tr.dir>165){tr.z=-165*tr.dir;tr.done=false}
    tr.g.position.z=tr.z;
  }
  for(let i=0;i<2;i++){const tr=trams[i];U.uDynPos.value[i].set(tr.g.position.x,1.0,tr.z+tr.dir*18.5,11);U.uDynCol.value[i].set(0.10,0.095,0.07)}
  if(world.flick){const f=(Math.sin(time*31)+Math.sin(time*17.3)>0.4)?1:0.25;U.uDynPos.value[2].set(world.flick[0],world.flick[1],world.flick[2],15);U.uDynCol.value[2].set(0.25*f,0.15*f,0.065*f)}
  if(dbg){camera.position.set(dbg.p[0],dbg.p[1],dbg.p[2]);camera.lookAt(dbg.t[0],dbg.t[1],dbg.t[2])}
  else if(mode==='cine'){cine(time,P,T);camera.position.set(P[0],P[1],P[2]);camera.lookAt(T[0],T[1],T[2])}
  else{
    let f=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0)-tMove[1],s=(keys.KeyD?1:0)-(keys.KeyA?1:0)+tMove[0];
    if(keys.ArrowLeft)yaw+=dt*1.8;if(keys.ArrowRight)yaw-=dt*1.8;
    const sp=(keys.ShiftLeft||keys.ShiftRight?8.5:3.6)*dt,fx=-Math.sin(yaw),fz=-Math.cos(yaw),rx=Math.cos(yaw),rz=-Math.sin(yaw);
    const dx=(fx*f+rx*s)*sp,dz=(fz*f+rz*s)*sp;
    if(walkable(pos[0]+dx,pos[2]))pos[0]+=dx;if(walkable(pos[0],pos[2]+dz))pos[2]+=dz;
    if(f||s)bob+=dt*(keys.ShiftLeft?13:8.5);
    const gy=Math.abs(pos[0])>RW?0.14:0;
    pos[1]+=(1.68+gy-pos[1])*Math.min(1,dt*10);
    camera.position.set(pos[0],pos[1]+Math.sin(bob)*0.035,pos[2]);
    camera.rotation.set(0,0,0);camera.rotation.order='YXZ';camera.rotation.y=yaw;camera.rotation.x=pitch;
  }
  sky.position.copy(camera.position);U.uCam.value.copy(camera.position);
  renderer.setRenderTarget(rt);renderer.render(scene,camera);
  renderer.setRenderTarget(null);renderer.render(postScene,postCam);
}
requestAnimationFrame(tick);
})();
