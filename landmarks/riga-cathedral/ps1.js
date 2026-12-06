// PS1-look helpers for three.js (r170): vertex snapping ("wobble"), affine
// texture mapping, and a low-res, 15-bit-colour, dithered output pass.
// Shared by any model in the project; nothing here is cathedral-specific.

import * as THREE from 'three';

export const PS1 = {
  uSnapRes: { value: new THREE.Vector2(160, 120) }, // half the render res = classic jitter
  uPS1Snap: { value: 1 },
  uPS1Affine: { value: 1 },
};

// Patch a built-in material (Lambert/Phong/Basic/Standard) in place.
export function applyPS1(material) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, PS1);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform vec2 uSnapRes;
uniform float uPS1Snap;
varying float vAffW;
varying vec2 vAffUv;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
if (uPS1Snap > 0.5) {
  vec4 snapped = gl_Position;
  snapped.xyz /= snapped.w;
  snapped.xy = floor(snapped.xy * uSnapRes + 0.5) / uSnapRes;
  snapped.xyz *= snapped.w;
  gl_Position = snapped;
}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
#ifdef USE_MAP
  vAffW = gl_Position.w;
  vAffUv = vMapUv * gl_Position.w;
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uPS1Affine;
varying float vAffW;
varying vec2 vAffUv;`)
      .replace('#include <map_fragment>', `#ifdef USE_MAP
  vec2 ps1Uv = mix(vMapUv, vAffUv / vAffW, uPS1Affine);
  vec4 sampledDiffuseColor = texture2D(map, ps1Uv);
  diffuseColor *= sampledDiffuseColor;
#endif`);
  };
  material.customProgramCacheKey = () => 'ps1';
  material.needsUpdate = true;
  return material;
}

export function applyPS1ToObject(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(applyPS1);
  });
}

// Low-res render target + upscale pass with 5-bit-per-channel ordered dither.
export class PS1Output {
  constructor(renderer, height = 240) {
    this.renderer = renderer;
    this.height = height;
    this.target = new THREE.WebGLRenderTarget(4, 4, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      type: THREE.HalfFloatType, depthBuffer: true,   // linear scene colour
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: this.target.texture }, uRes: { value: new THREE.Vector2() }, uDither: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uDither; varying vec2 vUv;
        float bayer(vec2 p){
          int x = int(mod(p.x, 4.0)), y = int(mod(p.y, 4.0));
          int i = x + y * 4;
          int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
          return float(m[i]) / 16.0 - 0.5;
        }
        void main(){
          vec4 c = texture2D(tDiffuse, vUv);
          c.rgb = mix(c.rgb * 12.92, 1.055 * pow(c.rgb, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c.rgb));
          vec2 px = floor(vUv * uRes);
          c.rgb += uDither * bayer(px) / 32.0;
          c.rgb = floor(c.rgb * 31.0 + 0.5) / 31.0;
          gl_FragColor = vec4(c.rgb, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    }));
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  setSize(w, h) {
    const H = this.height, W = Math.round(H * (w / h));
    this.target.setSize(W, H);
    this.quad.material.uniforms.uRes.value.set(W, H);
    PS1.uSnapRes.value.set(W / 2, H / 2);
  }
  render(scene, camera) {
    const r = this.renderer;
    r.setRenderTarget(this.target);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.scene, this.cam);
  }
}
