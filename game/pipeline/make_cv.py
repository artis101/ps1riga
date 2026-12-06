#!/usr/bin/env python3
"""Builds game/js/cv.js: the shared Colville PS1 engine as an ES module for three.js r187.

Sources (canonical, owned by other threads; do not edit cv.js by hand, re-run this script):
  art-direction/colville-ps1.js       engine, shaders, STYLE tokens, post pass
  art-direction/colville-textures.js  painted textures (facade atlas, cobble, signs, ...)
  riga-street/js/world.js             props: person, dog, crow, kiosk, lamps, trees, sky
  vehicles/tatra-t3.js                Tatra T3SU tram
Patches applied for the game:
  * ES module wrapper (import THREE, export the API)
  * sun light is no longer baked per vertex; the shader adds it per pixel with a
    shadow ray-marched through a city height map (crisp building shadows on everything)
  * normal attribute kept on Geo meshes; instancing-aware vertex shader
  * highp fragment shader (world coordinates up to ~600 m), r187 depth texture
"""
import os, re, sys
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
rd = lambda p: open(os.path.join(ROOT, p), encoding='utf-8').read()
ps1, tex, world, tram = rd('art-direction/colville-ps1.js'), rd('art-direction/colville-textures.js'), rd('riga-street/js/world.js'), rd('vehicles/tatra-t3.js')

def sub(src, old, new, count=1):
    if src.count(old) < 1: sys.exit('patch target not found: ' + old[:60])
    return src.replace(old, new, count)

ps1 = sub(ps1, "jitter:0,affine:0", "jitter:0,affine:0,splitSun:true")
ps1 = sub(ps1, "if(gd>0){", "if(gd>0&&!S.splitSun){")
ps1 = sub(ps1, "g.setAttribute('aTint',new THREE.BufferAttribute(new Float32Array(this.t),3));",
          "g.setAttribute('aTint',new THREE.BufferAttribute(new Float32Array(this.t),3));g.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(this.n),3));")
ps1 = sub(ps1, "if(renderer.capabilities.isWebGL2||renderer.extensions.get('WEBGL_depth_texture')){", "{")
ps1 = sub(ps1, "uDynCol:U.uDynCol}});", "uDynCol:U.uDynCol,uHMap:U.uHMap,uLMap:U.uLMap,uHB:U.uHB,uHS:U.uHS,uSunDir:U.uSunDir,uSunCol:U.uSunCol,uLampCol:U.uLampCol,uSoft:U.uSoft,uAO:U.uAO,uSunMul:{value:T.noFog?0:1}}});")

VS = r'''const VS=`
uniform vec2 uRes;uniform float uJitter;uniform float uAffine;uniform float uFogNear;uniform float uFogFar;uniform float uFogMul;
uniform vec4 uDynPos[4];uniform vec3 uDynCol[4];
attribute vec3 aLight;attribute vec3 aTint;
varying vec3 vLight;varying vec3 vTint;varying vec3 vUvw;varying float vFog;varying vec3 vW;varying vec3 vN;
${SNAP}
void main(){
  mat4 mm=modelMatrix;
  #ifdef USE_INSTANCING
  mm=mm*instanceMatrix;
  #endif
  vec4 wp=mm*vec4(position,1.0);
  vec4 mv=viewMatrix*wp;
  vec4 p=ps1snap(projectionMatrix*mv);
  gl_Position=p;
  float w=mix(1.0,max(p.w,0.05),uAffine*smoothstep(0.4,2.2,p.w));
  vUvw=vec3(uv*w,w);
  vec3 l=aLight;
  for(int i=0;i<4;i++){vec3 d=uDynPos[i].xyz-wp.xyz;float a=max(0.0,1.0-length(d)/uDynPos[i].w);l+=uDynCol[i]*a*a;}
  vLight=l;vTint=aTint;vW=wp.xyz;vN=mat3(mm)*normal;
  vFog=clamp((length(mv.xyz)-uFogNear)/(uFogFar-uFogNear),0.0,1.0)*uFogMul;
}`;'''
SHADOW = r'''const CV_SHADOW_GLSL=`
uniform sampler2D uHMap;uniform sampler2D uLMap;uniform vec4 uHB;uniform vec2 uHS;uniform vec3 uSunDir;uniform vec3 uSunCol;uniform vec3 uLampCol;uniform float uSoft;uniform float uAO;
float cvLod=0.0;   // 0 near .. 1 at the end of the haze; set by each shader before the calls below (level of detail by distance)
// sun visibility: march towards the sun through the city height map (1 = lit, 0 = in a building's shadow).
// The height map is read with linear filtering and the result is the narrowest miss along the ray, so shadow
// edges are smooth lines with a penumbra that widens with distance from the caster.
float cvShadow(vec3 p,vec3 n){
  if(cvLod>0.82)return 0.6;                    // deep in the haze: no march at all
  vec3 o=p+n*0.95+uSunDir*0.3;
  float t=0.0,dt=0.4,res=1.0;
  int steps=int(mix(52.0,16.0,cvLod));float grow=mix(1.065,1.2,cvLod);
  for(int i=0;i<52;i++){
    if(i>=steps)break;
    vec3 q=o+uSunDir*t;
    if(q.y>uHS.y)break;
    vec2 u=(q.xz-uHB.xy)*uHB.zw;
    if(u.x<0.0||u.y<0.0||u.x>1.0||u.y>1.0)break;
    float d=q.y-texture2D(uHMap,u).r*uHS.x;
    if(d<-0.4)return 0.0;
    res=min(res,(d+0.4)*uSoft/(t+1.5));
    t+=dt;dt*=grow;
  }
  return clamp(res,0.0,1.0);
}
// street lamps: one map of warm pools over the whole city (drawn once from the lamp positions), fading with height
vec3 cvLamp(vec3 p,vec3 n){
  vec2 u=(p.xz-uHB.xy)*uHB.zw;
  float l=texture2D(uLMap,u).r;
  float hf=1.0-smoothstep(2.5,10.0,p.y);
  float nf=n.y>0.5?1.0:(n.y<-0.3?0.2:0.62);
  return uLampCol*(l*l*hf*nf);
}
// ambient occlusion from the same height map: the ground darkens softly towards walls, walls darken towards their foot
float cvAO(vec3 p,vec3 n){
  if(cvLod>0.55)return 1.0-uAO*0.3;            // far away: a flat average instead of twelve samples
  if(n.y>0.5){
    float o=0.0;
    for(int i=0;i<6;i++){
      float a=float(i)*1.0472+p.x*0.0;vec2 d=vec2(cos(a),sin(a));
      vec2 u1=(p.xz+d*1.3-uHB.xy)*uHB.zw,u2=(p.xz+d*3.2-uHB.xy)*uHB.zw;
      o+=clamp((texture2D(uHMap,u1).r*uHS.x-p.y)*0.5,0.0,1.0)*0.62+clamp((texture2D(uHMap,u2).r*uHS.x-p.y)*0.22,0.0,1.0)*0.38;
    }
    return 1.0-uAO*min(1.0,o/3.4);
  }
  if(n.y>-0.3)return 1.0-uAO*0.75*exp(-max(p.y,0.0)/1.4);
  return 1.0-uAO*0.6;
}`;'''
FS = r'''const FS=`
uniform sampler2D map;uniform float uMode;uniform vec3 uFogColor;uniform float uEmis;uniform float uEmTint;uniform float uSunMul;
varying vec3 vLight;varying vec3 vTint;varying vec3 vUvw;varying float vFog;varying vec3 vW;varying vec3 vN;
${CV_SHADOW_GLSL}
vec3 sceneLight(){
  if(uSunMul<0.5)return vLight;
  cvLod=vFog;
  vec3 n=normalize(vN);
  float d=dot(n,uSunDir);
  vec3 l=vLight*cvAO(vW,n)+cvLamp(vW,n);
  if(d>0.0)l+=uSunCol*d*cvShadow(vW,n);
  return l;
}
void main(){
  vec2 uv=vUvw.xy/vUvw.z;
  vec4 t=texture2D(map,uv);
  vec3 c=t.rgb;
  if(uMode<0.5){
    // alpha is the material mask (1 tinted and lit, 0.5 lit, 0 self-lit); read as weights so filtered edges and far mips stay right
    float e=clamp(1.0-t.a*2.2,0.0,1.0),tw=clamp(t.a*4.0-2.5,0.0,1.0);
    vec3 lit=c*mix(vec3(1.0),vTint,tw)*sceneLight();
    lit=mix(lit,uFogColor,vFog);
    vec3 em=c*mix(vec3(1.0),vTint,uEmTint)*uEmis;em=mix(em,uFogColor,vFog*0.8);
    c=mix(lit,em,e);
  }else if(uMode<1.5){
    if(t.a<0.42)discard;
    c*=vTint*sceneLight();c=mix(c,uFogColor,vFog);
  }else{
    c*=vTint*(1.0-vFog);
  }
  gl_FragColor=vec4(c,1.0);
}`;'''
ps1, n1 = re.subn(r"const VS=`.*?`;", lambda m: VS, ps1, count=1, flags=re.S)
ps1, n2 = re.subn(r"const FS=`.*?`;", lambda m: SHADOW + '\n' + FS, ps1, count=1, flags=re.S)
assert n1 == 1 and n2 == 1
# shared uniforms for the shadow (set by the game once the height map exists)
ps1 = sub(ps1, "const SNAP=`", """{const z=new THREE.DataTexture(new Uint8Array(1),1,1,THREE.RedFormat);z.needsUpdate=true;
 Object.assign(U,{uHMap:{value:z},uLMap:{value:z},uHB:{value:new THREE.Vector4(0,0,1,1)},uHS:{value:new THREE.Vector2(0.5*255,0)},
  uSunDir:{value:new THREE.Vector3(STYLE.sunDir[0],STYLE.sunDir[1],STYLE.sunDir[2])},uSunCol:{value:new THREE.Vector3(STYLE.sunCol[0],STYLE.sunCol[1],STYLE.sunCol[2])}});}
const SNAP=`""")

# --- depth rules (game/README.md "Depth rules") ---------------------------------------------------
# The post pass owns the frame: the sky is drawn first as a background with its own camera, then depth is
# cleared and the world is drawn. Nothing in the sky (dome, stars, moon) can cover or cut the world, whatever
# its material flags say. The depth buffer is 32-bit float when the renderer runs reversed-Z.
POST = r"""function colvillePost(renderer){
  const rev=renderer.capabilities.reversedDepthBuffer===true;
  let rt=null;
  const u={tD:{value:null},uRes:U.uRes,uDither:{value:0},uGrade:{value:1},uPx:{value:1},
    uGB:{value:new THREE.Vector3()},uGW:{value:new THREE.Vector3()},uGS:{value:new THREE.Vector3()},uGL:{value:new THREE.Vector3()},uGSat:{value:0.6}},sc=new THREE.Scene(),cam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:u,depthTest:false,depthWrite:false,vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',fragmentShader:POST_FS}));
  q.frustumCulled=false;sc.add(q);renderer.setClearColor(FOG_COL,1);
  const skyCam=new THREE.PerspectiveCamera();
  let key='';
  return{uniforms:u,reversedDepth:rev,
    // setSize(w, h, opt): w x h is the frame that is drawn. opt.ps1 = the 240-line PS1 frame (nearest upscale, 15-bit dither);
    // otherwise the frame is anti-aliased (opt.samples, default 4). opt.dab = frame pixels per CSS pixel (keeps the stipple one size).
    setSize(w,h,opt){
      opt=opt||{};const ps1=!!opt.ps1,samples=ps1?0:(opt.samples===undefined?4:opt.samples),k=w+'x'+h+'|'+ps1+'|'+samples;
      renderer.setSize(w,h,false);U.uRes.value.set(w,h);U.uPScale.value=200*h/240;U.uPx.value=Math.max(1,h/240);
      u.uDither.value=ps1?1:0;u.uPx.value=Math.max(1,opt.dab||1);
      u.uGB.value.fromArray(STYLE.gradeBlack);u.uGW.value.fromArray(STYLE.gradeWhite);u.uGS.value.fromArray(STYLE.gradeShadow);u.uGL.value.fromArray(STYLE.gradeLight);u.uGSat.value=STYLE.gradeSat;
      if(k===key)return;key=k;
      if(rt){rt.depthTexture&&rt.depthTexture.dispose();rt.dispose()}
      const f=ps1?THREE.NearestFilter:THREE.LinearFilter;
      rt=new THREE.WebGLRenderTarget(w,h,{minFilter:f,magFilter:f,samples:samples});
      rt.depthTexture=new THREE.DepthTexture(w,h);rt.depthTexture.type=rev?THREE.FloatType:THREE.UnsignedIntType;
      u.tD.value=rt.texture},
    // render(scene, camera, sky?): sky is a separate THREE.Scene centred on the origin (see buildSky)
    render(scene,camera,sky){
      renderer.setRenderTarget(rt);
      if(sky){
        skyCam.fov=camera.fov;skyCam.aspect=camera.aspect;skyCam.near=1;skyCam.far=2000;skyCam.updateProjectionMatrix();
        skyCam.position.set(0,0,0);skyCam.quaternion.copy(camera.quaternion);skyCam.updateMatrixWorld();
        renderer.autoClear=true;renderer.render(sky,skyCam);
        renderer.autoClear=false;renderer.clearDepth();renderer.render(scene,camera);renderer.autoClear=true;
      }else renderer.render(scene,camera);
      renderer.setRenderTarget(null);renderer.render(sc,cam)}};
}
"""
ps1, n3 = re.subn(r"function colvillePost\(renderer\)\{.*?\n\}\n", lambda m: POST, ps1, count=1, flags=re.S)
assert n3 == 1, 'colvillePost not found'

header = "// GENERATED by game/pipeline/make_cv.py from art-direction/, riga-street/js/world.js and vehicles/tatra-t3.js. Do not edit; re-run the script.\nimport * as THREE from 'three';\n"
world = world.replace("'use strict';", "")
world = sub(world, "let c=mix([0.86,0.85,0.80],[0.40,0.54,0.68],Math.pow(h,0.6));", "let c=mix(STYLE.skyHorizon,STYLE.skyZenith,Math.pow(h,0.55));")
world = sub(world, "c=[c[0]+0.16*gl,c[1]+0.13*gl,c[2]+0.05*gl];", "c=[c[0]+STYLE.skyGlow[0]*gl,c[1]+STYLE.skyGlow[1]*gl,c[2]+STYLE.skyGlow[2]*gl];")
world = sub(world, "new THREE.SphereGeometry(420,48,24)", "new THREE.SphereGeometry(420,96,64)")
world = sub(world, "[rb*0.22,yt,[0.3,0.5,0.36]]],8,6);", "[rb*0.22,yt,[0.3,0.5,0.36]]],16,6);")
# rounder animals for the full-resolution frame (the riga-street prototype keeps its box ones)
DOG = r"""function dog(x,z,yaw,col){
  const T=xf(yaw,x,0.14,z),f=W.g('flat'),dk=V.mul(col,0.72);
  f.ball(T,[0,0.47,-0.02],[0.15,0.16,0.4],col,12,7);f.ball(T,[0,0.5,0.24],[0.16,0.18,0.2],col,12,6);
  f.ball(T,[0,0.56,0.36],[0.1,0.12,0.16],col,10,5);                       // neck
  f.ball(T,[0,0.7,0.5],[0.105,0.11,0.13],col,12,7);f.ball(T,[0,0.66,0.66],[0.06,0.055,0.11],dk,10,5);
  f.ball(T,[0,0.67,0.765],[0.028,0.024,0.022],[0.08,0.07,0.07],8,4);     // nose
  for(const sx of[-1,1]){f.ball(T,[sx*0.085,0.78,0.44],[0.035,0.07,0.05],dk,8,5);
    for(const sz of[-0.3,0.3]){f.ball(T,[sx*0.1,0.3,sz],[0.05,0.2,0.065],col,8,5);f.ball(T,[sx*0.1,0.1,sz+0.01],[0.036,0.11,0.04],dk,8,4);f.ball(T,[sx*0.1,0.025,sz+0.035],[0.042,0.028,0.06],dk,8,3)}}
  f.ball(T,[0,0.56,-0.5],[0.03,0.12,0.06],col,8,5);                        // tail
}"""
CROW = r"""function crow(x,y,z,yaw){
  const T=xf(yaw,x,y,z),f=W.g('flat'),c=[0.06,0.06,0.08],c2=[0.09,0.09,0.12];
  f.ball(T,[0,0.13,0],[0.062,0.065,0.13],c,10,6);f.ball(T,[0,0.21,0.1],[0.042,0.045,0.05],c2,10,6);
  f.ball(T,[0,0.2,0.165],[0.014,0.016,0.045],[0.14,0.13,0.12],6,4);       // beak
  f.ball(T,[0,0.12,-0.17],[0.04,0.014,0.1],c,8,4);                         // tail
  for(const sx of[-1,1]){f.ball(T,[sx*0.055,0.14,-0.03],[0.02,0.05,0.115],c2,8,5);f.ball(T,[sx*0.022,0.035,0.0],[0.007,0.04,0.007],[0.12,0.11,0.1],5,3)}
}"""
world, nd = re.subn(r"function dog\(x,z,yaw,col\)\{.*?\n\}", lambda m: DOG, world, count=1, flags=re.S)
world, nc = re.subn(r"function crow\(x,y,z,yaw\)\{.*?\n\}", lambda m: CROW, world, count=1, flags=re.S)
assert nd == 1 and nc == 1
tex = tex.replace("'use strict';", "")
tram = tram.replace("'use strict';", "")
exports = """
function cvTarget(model,halos){W=model;HAL=halos;}
function setSeed(s){rnd=mulberry(s);}
function rand(){return rnd();}
export {STYLE,MOODS,setMood,blot,blotT,rrect,U,V,xf,ID,Geo,Model,TEX,MAT,Halos,makeSnow,makeLines,colvillePost,colvilleBake,colvilleMaterial,bakeLight,LIGHTS,OCC,FOG_COL,CV_SHADOW_GLSL,
  makeTex,buildTextures,rgb,gray,paintPlaster,SIGNS,signUV,F,iconUV,TINT,LIT,EMI,
  mulberry,setSeed,rand,rr,ri,pick,
  cvTarget,lantern,postLamp,kiosk,person,dog,crow,bareTree,xmasTree,buildSky,PALETTE,LAMP_COL,
  TatraT3,TATRA_LIVERY};
"""
out = header + ps1 + "\n" + tex + "\n" + world + "\n" + tram + "\n" + exports
dst = os.path.join(ROOT, 'game', 'js', 'cv.js')
open(dst, 'w', encoding='utf-8').write(out)
print('wrote', dst, len(out), 'bytes')
