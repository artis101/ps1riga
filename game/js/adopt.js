// Brings the landmark and vehicle modules (plain three.js r187 Lambert / Basic / Phong materials)
// into the shared Colville PS1 frame:
//   * output in display values, like the Colville shaders (the post pass grades display values)
//   * the same distance haze as the Colville materials (STYLE fog)
//   * the same sun, with the same ray-marched building shadows (cvShadow on the city height map)
//   * no vertex snapping (Blackheads' optional snap is chained but neutralised by the caller)
import * as THREE from 'three';
import { U, STYLE, CV_SHADOW_GLSL } from './cv.js';
import { LAYERS } from './depth.js';

const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

// Lights for the Lambert modules. Chosen so a white Lambert surface ends up close to the
// Colville bake: ambient on shaded sides, ambient + sun on lit sides, both in display values.
export function addSceneLights(scene) {
  const A = STYLE.ambient, S = STYLE.sunCol;
  const amb = new THREE.AmbientLight(new THREE.Color(lin(A[0]), lin(A[1]), lin(A[2])), Math.PI);
  const full = [0, 1, 2].map((i) => lin(Math.min(1.25, A[i] + S[i])) - lin(A[i]));
  const sun = new THREE.DirectionalLight(new THREE.Color(full[0], full[1], full[2]), Math.PI);
  sun.position.set(STYLE.sunDir[0] * 100, STYLE.sunDir[1] * 100, STYLE.sunDir[2] * 100);
  scene.add(amb, sun, sun.target);
  return { amb, sun };
}

const VERT_HEAD = 'varying vec3 vCvW;\nvarying float vCvD;\nvarying vec3 vCvN;\n';
const VERT_BODY = `#include <project_vertex>
{
  mat4 cvM = modelMatrix;
  #ifdef USE_INSTANCING
  cvM = cvM * instanceMatrix;
  #endif
  vCvW = (cvM * vec4(transformed, 1.0)).xyz;
  vCvD = length(mvPosition.xyz);
  #ifdef CV_NORMAL
  vCvN = mat3(cvM) * objectNormal;
  #else
  vCvN = vec3(0.0, 1.0, 0.0);
  #endif
}`;
const FRAG_HEAD = 'varying vec3 vCvW;\nvarying float vCvD;\nvarying vec3 vCvN;\nuniform vec3 uFogColor;\nuniform float uFogNear;\nuniform float uFogFar;\nfloat cvSh = 1.0;\nfloat cvOcc = 1.0;\nvec3 cvLp = vec3(0.0);\nvec3 cvAlbedo = vec3(0.0);\n' + CV_SHADOW_GLSL + '\n';

const patched = new WeakSet();

function patchMaterial(m) {
  if (!m || patched.has(m) || m.isShaderMaterial) return;
  patched.add(m);
  const lit = m.isMeshLambertMaterial || m.isMeshPhongMaterial;
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
  m.fog = false;
  if (lit) m.defines = Object.assign({}, m.defines, { CV_NORMAL: '' });
  m.onBeforeCompile = (sh, r) => {
    if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev(sh, r);
    Object.assign(sh.uniforms, {
      uFogColor: U.uFogColor, uFogNear: U.uFogNear, uFogFar: U.uFogFar,
      uHMap: U.uHMap, uLMap: U.uLMap, uHB: U.uHB, uHS: U.uHS, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uLampCol: U.uLampCol, uSoft: U.uSoft, uAO: U.uAO,
    });
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <project_vertex>', VERT_BODY);
    let fs = sh.fragmentShader;
    if (m.isMeshLambertMaterial) fs = fs.replace('#include <lights_lambert_pars_fragment>',
      THREE.ShaderChunk.lights_lambert_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;', 'vec3 irradiance = dotNL * directLight.color * cvSh;'));
    if (m.isMeshPhongMaterial) fs = fs.replace('#include <lights_phong_pars_fragment>',
      THREE.ShaderChunk.lights_phong_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;', 'vec3 irradiance = dotNL * directLight.color * cvSh;'));
    fs = fs.replace(/void main\(\s*\)\s*\{/, `void main() {
  #ifdef CV_NORMAL
  { cvLod = clamp((vCvD - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0); vec3 cvN = normalize(vCvN); if (dot(cvN, uSunDir) > 0.0) cvSh = cvShadow(vCvW, cvN); cvLp = cvLamp(vCvW, cvN); cvOcc = cvAO(vCvW, cvN); }
  #endif
`);
    // street-lamp pools: albedo times the lamp map, added in display values like the Colville materials do
    fs = fs.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  cvAlbedo = diffuseColor.rgb;');
    fs = fs.replace('#include <colorspace_fragment>',
      'gl_FragColor.rgb = sRGBTransferOETF(vec4(max(gl_FragColor.rgb, vec3(0.0)), 1.0)).rgb * cvOcc;\n  gl_FragColor.rgb += sRGBTransferOETF(vec4(cvAlbedo, 1.0)).rgb * cvLp;');
    fs = fs.replace('#include <fog_fragment>',
      'gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogColor, clamp((vCvD - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0));');
    sh.fragmentShader = FRAG_HEAD + fs;
  };
  m.customProgramCacheKey = () => 'cv|' + m.type + '|' + prevKey;
  m.needsUpdate = true;
}

// Detail pass for the modules' own small textures (cars, landmarks, the character atlas). They were painted as
// chunky texels for nearest filtering at 240 lines. At full resolution each texel is enlarged 4x with soft edges
// (a smoothstep across the texel border, so flat areas stay flat and edges become clean painted lines), then the
// texture is filtered with mipmaps and anisotropy. STYLE.texScale 1 leaves them as they were.
const smoothed = new WeakSet();
export function smoothTexture(tex) {
  if (!tex || smoothed.has(tex) || !(STYLE.texScale > 1)) return;
  smoothed.add(tex);
  if (tex.magFilter !== THREE.NearestFilter || tex.isCompressedTexture || tex.isRenderTargetTexture) return;
  const img = tex.image; if (!img || !img.width || !img.height) return;
  const w = img.width, h = img.height;
  let src, canvas = null;
  if (img.data) { if (img.data.length !== w * h * 4 || img.data.BYTES_PER_ELEMENT !== 1) return; src = img.data; }
  else {
    try { canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; const g = canvas.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); src = g.getImageData(0, 0, w, h).data; }
    catch (e) { return; }
  }
  const K = Math.max(w, h) <= 512 ? 4 : Math.max(w, h) <= 1024 ? 2 : 1;
  if (K > 1) {
    const W = w * K, H = h * K, out = new Uint8ClampedArray(W * H * 4);
    const rx = tex.wrapS === THREE.RepeatWrapping, ry = tex.wrapT === THREE.RepeatWrapping;
    const ix = new Int32Array(W * 2), tx = new Float32Array(W), iy = new Int32Array(H * 2), ty = new Float32Array(H);
    const edge = (t) => { const e = Math.min(1, Math.max(0, (t - 0.22) / 0.56)); return e * e * (3 - 2 * e); };
    const axis = (N, n, rep, I, T) => { for (let X = 0; X < N; X++) { const f = (X + 0.5) / K - 0.5, i = Math.floor(f); T[X] = edge(f - i); const a = i, b = i + 1; I[X * 2] = rep ? (a + n) % n : Math.min(n - 1, Math.max(0, a)); I[X * 2 + 1] = rep ? b % n : Math.min(n - 1, Math.max(0, b)); } };
    axis(W, w, rx, ix, tx); axis(H, h, ry, iy, ty);
    for (let Y = 0; Y < H; Y++) {
      const r0 = iy[Y * 2] * w, r1 = iy[Y * 2 + 1] * w, v = ty[Y];
      for (let X = 0; X < W; X++) {
        const a = (r0 + ix[X * 2]) * 4, b = (r0 + ix[X * 2 + 1]) * 4, c = (r1 + ix[X * 2]) * 4, d = (r1 + ix[X * 2 + 1]) * 4, u = tx[X], o = (Y * W + X) * 4;
        for (let k = 0; k < 4; k++) { const p = src[a + k] + (src[b + k] - src[a + k]) * u, q = src[c + k] + (src[d + k] - src[c + k]) * u; out[o + k] = p + (q - p) * v; }
      }
    }
    if (img.data) tex.image = { data: img.data instanceof Uint8Array ? new Uint8Array(out.buffer) : out, width: W, height: H };
    else { canvas.width = W; canvas.height = H; canvas.getContext('2d').putImageData(new ImageData(out, W, H), 0, 0); tex.image = canvas; }
  }
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = STYLE.anisotropy || 8;
  tex.needsUpdate = true;
}

// Patch every material under root.
// Also applies the ground part of the depth rules (groundRules), so a module cannot bring z-fighting with it.
export function adoptPS1(root) {
  root.traverse((o) => {
    if (!o.material) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { patchMaterial(m); if (m) { smoothTexture(m.map); smoothTexture(m.emissiveMap); smoothTexture(m.alphaMap); } });
  });
  groundRules(root);
  return root;
}

// Depth rules for anything a module puts flat on the ground (depth.js LAYERS). The module's own y = 0 is the
// cobbles; streets, track beds and footways lie 2 to 5 cm above that, so:
//   * blob shadows (meshes named *shadow*) move up to LAYERS.shadow, above every street layer. Left where the
//     modules put them (0.6 to 2 cm) they vanish under the asphalt or flicker in its plane.
//   * a module's own floor at y = 0 (paving, thresholds, steps' treads at ground level) moves to LAYERS.paving.
// Works in the root's own frame, so it can run before or after the root is placed in the world.
const _mi = new THREE.Matrix4(), _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const grounded = new WeakSet();
export function groundRules(root) {
  root.updateMatrixWorld(true);
  _mi.copy(root.matrixWorld).invert();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const pos = o.geometry.attributes.position;
    _m.multiplyMatrices(_mi, o.matrixWorld);                     // mesh -> root frame
    if (/shadow/i.test(o.name)) {
      let y = -Infinity; for (let i = 0; i < pos.count; i++) y = Math.max(y, _v.fromBufferAttribute(pos, i).applyMatrix4(_m).y);
      if (Math.abs(y - LAYERS.shadow) > 1e-4 && y < 0.3) {
        const sy = o.parent ? _v.setFromMatrixScale(_m.multiplyMatrices(_mi, o.parent.matrixWorld)).y || 1 : 1;
        o.position.y += (LAYERS.shadow - y) / sy; o.updateMatrixWorld(true);
      }
      return;
    }
    if (grounded.has(o.geometry) || o.isInstancedMesh) return;
    grounded.add(o.geometry);
    // floors: up-facing horizontal triangles within 4 mm of y = 0
    const idx = o.geometry.index, nt = (idx ? idx.count : pos.count) / 3;
    const e = _m.elements, level = Math.abs(e[1]) < 1e-6 && Math.abs(e[9]) < 1e-6 && Math.abs(e[5]) > 1e-6;   // mesh y stays y in the root frame
    if (!level) return;
    let lift = null;
    for (let t = 0; t < nt; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      _a.fromBufferAttribute(pos, i0).applyMatrix4(_m); if (Math.abs(_a.y) > 0.004) continue;
      _b.fromBufferAttribute(pos, i1).applyMatrix4(_m); if (Math.abs(_b.y) > 0.004) continue;
      _c.fromBufferAttribute(pos, i2).applyMatrix4(_m); if (Math.abs(_c.y) > 0.004) continue;
      const ny = (_b.z - _a.z) * (_c.x - _a.x) - (_b.x - _a.x) * (_c.z - _a.z);   // y of (b-a) x (c-a)
      const side = Array.isArray(o.material) ? THREE.DoubleSide : o.material.side;
      if (!(ny > 1e-9 || (side === THREE.DoubleSide && Math.abs(ny) > 1e-9))) continue;   // faces down: under the model, never seen
      (lift || (lift = new Set())).add(i0).add(i1).add(i2);
    }
    if (lift) { for (const i of lift) pos.setY(i, pos.getY(i) + LAYERS.paving / e[5]); pos.needsUpdate = true; o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); }
  });
  return root;
}

// The Mercedes W124 module works in display values with linear output (its own viewer).
// Convert its atlas and vertex colours so it reads like every other Lambert module here.
const fixedW124 = new WeakSet();
export function fixDisplaySpaceModule(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (m && m.map && !fixedW124.has(m.map)) { fixedW124.add(m.map); m.map.colorSpace = THREE.SRGBColorSpace; m.map.needsUpdate = true; }
    const c = o.geometry.attributes.color;
    if (c && !fixedW124.has(o.geometry)) {
      fixedW124.add(o.geometry);
      for (let i = 0; i < c.array.length; i++) c.array[i] = lin(c.array[i]);
      c.needsUpdate = true;
    }
  });
}
