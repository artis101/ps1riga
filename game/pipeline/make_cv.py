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
ps1 = sub(ps1, "uDynCol:U.uDynCol}});", "uDynCol:U.uDynCol,uHMap:U.uHMap,uHB:U.uHB,uHS:U.uHS,uSunDir:U.uSunDir,uSunCol:U.uSunCol,uSunMul:{value:T.noFog?0:1}}});")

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
uniform sampler2D uHMap;uniform vec4 uHB;uniform vec2 uHS;uniform vec3 uSunDir;uniform vec3 uSunCol;
// sun visibility: march towards the sun through the city height map (1 = lit, 0 = in a building's shadow)
float cvShadow(vec3 p,vec3 n){
  vec3 o=p+n*0.45+uSunDir*0.25;
  float t=0.0,dt=0.3;
  for(int i=0;i<72;i++){
    vec3 q=o+uSunDir*t;
    if(q.y>uHS.y)return 1.0;
    vec2 u=(q.xz-uHB.xy)*uHB.zw;
    if(u.x<0.0||u.y<0.0||u.x>1.0||u.y>1.0)return 1.0;
    if(texture2D(uHMap,u).r*uHS.x>q.y)return 0.0;
    t+=dt;dt*=1.045;
  }
  return 1.0;
}`;'''
FS = r'''const FS=`
uniform sampler2D map;uniform float uMode;uniform vec3 uFogColor;uniform float uEmis;uniform float uEmTint;uniform float uSunMul;
varying vec3 vLight;varying vec3 vTint;varying vec3 vUvw;varying float vFog;varying vec3 vW;varying vec3 vN;
${CV_SHADOW_GLSL}
vec3 sunLight(){
  if(uSunMul<0.5)return vec3(0.0);
  vec3 n=normalize(vN);float d=dot(n,uSunDir);
  if(d<=0.0)return vec3(0.0);
  return uSunCol*d*cvShadow(vW,n);
}
void main(){
  vec2 uv=vUvw.xy/vUvw.z;
  vec4 t=texture2D(map,uv);
  vec3 c=t.rgb;
  if(uMode<0.5){
    if(t.a>0.75)c*=vTint*(vLight+sunLight());
    else if(t.a>0.25)c*=vLight+sunLight();
    else{c*=mix(vec3(1.0),vTint,uEmTint)*uEmis;c=mix(c,uFogColor,vFog*0.8);gl_FragColor=vec4(c,1.0);return;}
    c=mix(c,uFogColor,vFog);
  }else if(uMode<1.5){
    if(t.a<0.5)discard;
    c*=vTint*(vLight+sunLight());c=mix(c,uFogColor,vFog);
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
 Object.assign(U,{uHMap:{value:z},uHB:{value:new THREE.Vector4(0,0,1,1)},uHS:{value:new THREE.Vector2(0.5*255,0)},
  uSunDir:{value:new THREE.Vector3(STYLE.sunDir[0],STYLE.sunDir[1],STYLE.sunDir[2])},uSunCol:{value:new THREE.Vector3(STYLE.sunCol[0],STYLE.sunCol[1],STYLE.sunCol[2])}});}
const SNAP=`""")

# --- depth rules (game/README.md "Depth rules") ---------------------------------------------------
# The post pass owns the frame: the sky is drawn first as a background with its own camera, then depth is
# cleared and the world is drawn. Nothing in the sky (dome, stars, moon) can cover or cut the world, whatever
# its material flags say. The depth buffer is 32-bit float when the renderer runs reversed-Z.
POST = r"""function colvillePost(renderer){
  const rev=renderer.capabilities.reversedDepthBuffer===true;
  const rt=new THREE.WebGLRenderTarget(320,240,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
  rt.depthTexture=new THREE.DepthTexture(320,240);rt.depthTexture.type=rev?THREE.FloatType:THREE.UnsignedIntType;
  const u={tD:{value:rt.texture},uRes:U.uRes,uDither:{value:1},uGrade:{value:1}},sc=new THREE.Scene(),cam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:u,depthTest:false,depthWrite:false,vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',fragmentShader:POST_FS}));
  q.frustumCulled=false;sc.add(q);renderer.setClearColor(FOG_COL,1);
  const skyCam=new THREE.PerspectiveCamera();
  return{uniforms:u,reversedDepth:rev,setSize(w,h){renderer.setSize(w,h,false);rt.setSize(w,h);U.uRes.value.set(w,h)},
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
tex = tex.replace("'use strict';", "")
tram = tram.replace("'use strict';", "")
exports = """
function cvTarget(model,halos){W=model;HAL=halos;}
function setSeed(s){rnd=mulberry(s);}
function rand(){return rnd();}
export {STYLE,U,V,xf,ID,Geo,Model,TEX,MAT,Halos,makeSnow,makeLines,colvillePost,colvilleBake,colvilleMaterial,bakeLight,LIGHTS,OCC,FOG_COL,CV_SHADOW_GLSL,
  makeTex,buildTextures,rgb,gray,paintPlaster,SIGNS,signUV,F,iconUV,TINT,LIT,EMI,
  mulberry,setSeed,rand,rr,ri,pick,
  cvTarget,lantern,postLamp,kiosk,person,dog,crow,bareTree,xmasTree,buildSky,PALETTE,LAMP_COL,
  TatraT3,TATRA_LIVERY};
"""
out = header + ps1 + "\n" + tex + "\n" + world + "\n" + tram + "\n" + exports
dst = os.path.join(ROOT, 'game', 'js', 'cv.js')
open(dst, 'w', encoding='utf-8').write(out)
print('wrote', dst, len(out), 'bytes')
