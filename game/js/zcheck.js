// Coplanarity guard: finds surfaces that would z-fight.
//
// checkCoplanar(root, opts) walks every depth-writing mesh under `root`, takes the triangles to world
// space and reports every pair of triangles that
//   * lie in (nearly) the same plane: normals within `maxAngle` degrees, planes closer than `eps` metres,
//   * overlap by more than `minArea` square metres, in a patch wider than `minWidth`,
//   * can both be seen from one side (two back-to-back single-sided faces cannot fight), and
//   * do not look identical there (same material, same UV, same vertex colours: an invisible overlap).
// Engine rule (see game/README.md, "Depth rules"): nothing ships with a finding. Separate the surfaces
// by at least DEPTH_RULES.minGap, or put the flat one on a ground layer (depth.js LAYERS).
//
// Used by game/pipeline/check_coplanar.mjs (headless, whole game + every asset module) and by `?zcheck=1` in the game.
import * as THREE from 'three';

import { DEPTH_RULES } from './depth.js';
export { DEPTH_RULES };

function sideOf(m) { return m.side === THREE.DoubleSide ? 2 : m.side === THREE.BackSide ? 1 : 0; }

// Collect world-space triangles. Returns {n, P (Float64Array 9/tri), N (4/tri: nx,ny,nz,d), info (mesh index, tri index)}
function collect(root, opts) {
  root.updateMatrixWorld(true);
  const meshes = [];
  const skip = opts.skip || (() => false);
  const visit = (o, vis, ord) => {
    if (!o.visible) return;
    if (o.userData && o.userData.zcheckSkip) return;
    if (o.isMesh && o.geometry && o.geometry.attributes.position && !skip(o)) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      meshes.push({ o, mats });
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  let count = 0;
  const per = [];
  for (const M of meshes) {
    const g = M.o.geometry, idx = g.index, nt = (idx ? idx.count : g.attributes.position.count) / 3 | 0;
    const inst = M.o.isInstancedMesh ? M.o.count : 1;
    per.push({ nt, inst }); count += nt * inst;
  }
  const P = new Float64Array(count * 9), N = new Float64Array(count * 4), TM = new Int32Array(count), TI = new Int32Array(count), TS = new Int8Array(count), TMAT = new Int32Array(count);
  const matIds = new Map(), matList = [];
  const matId = (m) => { let k = matIds.get(m); if (k === undefined) { k = matList.length; matIds.set(m, k); matList.push(m); } return k; };
  const v = new THREE.Vector3(), mw = new THREE.Matrix4(), im = new THREE.Matrix4();
  let t = 0;
  meshes.forEach((M, mi) => {
    const g = M.o.geometry, pos = g.attributes.position, idx = g.index, { nt, inst } = per[mi];
    // material per triangle (groups)
    const triMat = new Int32Array(nt), triSide = new Int8Array(nt), triOk = new Uint8Array(nt);
    const setRange = (s, c, m) => {
      if (!m) return;
      const ok = m.visible !== false && m.depthWrite !== false && m.colorWrite !== false && !(m.transparent && m.blending === THREE.AdditiveBlending);
      const id = matId(m), sd = sideOf(m);
      for (let i = Math.max(0, s / 3 | 0); i < Math.min(nt, (s + c) / 3 | 0); i++) { triMat[i] = id; triSide[i] = sd; triOk[i] = ok ? 1 : 0; }
    };
    if (Array.isArray(M.o.material) && g.groups.length) g.groups.forEach((gr) => setRange(gr.start, gr.count, M.o.material[gr.materialIndex]));
    else setRange(0, nt * 3, M.mats[0]);
    for (let ii = 0; ii < inst; ii++) {
      if (M.o.isInstancedMesh) { M.o.getMatrixAt(ii, im); mw.multiplyMatrices(M.o.matrixWorld, im); } else mw.copy(M.o.matrixWorld);
      const flip = mw.determinant() < 0;
      for (let i = 0; i < nt; i++) {
        if (!triOk[i]) continue;
        const o9 = t * 9;
        for (let k = 0; k < 3; k++) {
          const vi = idx ? idx.getX(i * 3 + k) : i * 3 + k;
          v.fromBufferAttribute(pos, vi).applyMatrix4(mw);
          P[o9 + k * 3] = v.x; P[o9 + k * 3 + 1] = v.y; P[o9 + k * 3 + 2] = v.z;
        }
        const ax = P[o9], ay = P[o9 + 1], az = P[o9 + 2];
        const ux = P[o9 + 3] - ax, uy = P[o9 + 4] - ay, uz = P[o9 + 5] - az, wx = P[o9 + 6] - ax, wy = P[o9 + 7] - ay, wz = P[o9 + 8] - az;
        let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        const l = Math.hypot(nx, ny, nz);
        if (!(l > 1e-9)) continue;                     // degenerate
        nx /= l; ny /= l; nz /= l;
        if (flip) { nx = -nx; ny = -ny; nz = -nz; }
        // faces seen: front side = +n (0), back side = -n (1), both (2). Store the normal of the visible face.
        let sd = triSide[i]; if (sd === 1) { nx = -nx; ny = -ny; nz = -nz; sd = 0; }
        N[t * 4] = nx; N[t * 4 + 1] = ny; N[t * 4 + 2] = nz; N[t * 4 + 3] = nx * ax + ny * ay + nz * az;
        TM[t] = mi; TI[t] = i; TS[t] = sd; TMAT[t] = triMat[i];
        t++;
      }
    }
  });
  return { n: t, P, N, TM, TI, TS, TMAT, meshes, matList };
}

// clip convex polygon (flat [x,y,...]) by triangle B (CCW) in 2D; returns flat array
function clipPoly(poly, B) {
  let out = poly;
  for (let e = 0; e < 3 && out.length >= 6; e++) {
    const x0 = B[e * 2], y0 = B[e * 2 + 1], x1 = B[(e + 1) % 3 * 2], y1 = B[(e + 1) % 3 * 2 + 1], ex = x1 - x0, ey = y1 - y0;
    const inp = out; out = [];
    const n = inp.length / 2;
    for (let i = 0; i < n; i++) {
      const px = inp[i * 2], py = inp[i * 2 + 1], qx = inp[(i + 1) % n * 2], qy = inp[(i + 1) % n * 2 + 1];
      const sp = ex * (py - y0) - ey * (px - x0), sq = ex * (qy - y0) - ey * (qx - x0);
      if (sp >= 0) out.push(px, py);
      if ((sp >= 0) !== (sq >= 0)) { const u = sp / (sp - sq); out.push(px + (qx - px) * u, py + (qy - py) * u); }
    }
  }
  return out;
}
function polyArea(p) { let s = 0; const n = p.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; s += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; } return s / 2; }

const ATTRS = ['uv', 'color', 'aTint'];
function attrAt(T, t, p, name, out) {
  const M = T.meshes[T.TM[t]], g = M.o.geometry, a = g.attributes[name];
  if (!a) return 0;
  const i = T.TI[t], idx = g.index, o9 = t * 9, P = T.P;
  // barycentric of p in the world triangle
  const ax = P[o9], ay = P[o9 + 1], az = P[o9 + 2], ux = P[o9 + 3] - ax, uy = P[o9 + 4] - ay, uz = P[o9 + 5] - az, wx = P[o9 + 6] - ax, wy = P[o9 + 7] - ay, wz = P[o9 + 8] - az;
  const px = p[0] - ax, py = p[1] - ay, pz = p[2] - az;
  const d00 = ux * ux + uy * uy + uz * uz, d01 = ux * wx + uy * wy + uz * wz, d11 = wx * wx + wy * wy + wz * wz, d20 = px * ux + py * uy + pz * uz, d21 = px * wx + py * wy + pz * wz;
  const den = d00 * d11 - d01 * d01 || 1, b1 = (d11 * d20 - d01 * d21) / den, b2 = (d00 * d21 - d01 * d20) / den, b0 = 1 - b1 - b2;
  const v = [idx ? idx.getX(i * 3) : i * 3, idx ? idx.getX(i * 3 + 1) : i * 3 + 1, idx ? idx.getX(i * 3 + 2) : i * 3 + 2];
  const sz = Math.min(a.itemSize, 4);
  for (let c = 0; c < sz; c++) out[c] = a.getComponent(v[0], c) * b0 + a.getComponent(v[1], c) * b1 + a.getComponent(v[2], c) * b2;
  return sz;
}
function sameLook(T, a, b, p) {
  const ma = T.matList[T.TMAT[a]], mb = T.matList[T.TMAT[b]];
  if (ma !== mb) {
    const mapA = ma.map || (ma.uniforms && ma.uniforms.map && ma.uniforms.map.value), mapB = mb.map || (mb.uniforms && mb.uniforms.map && mb.uniforms.map.value);
    if (ma.type !== mb.type || mapA !== mapB) return false;
    if (ma.color && mb.color && !ma.color.equals(mb.color)) return false;
    if (ma.isShaderMaterial && ma.fragmentShader !== mb.fragmentShader) return false;
  }
  const A = [0, 0, 0, 0], B = [0, 0, 0, 0];
  for (const name of ATTRS) {
    const na = attrAt(T, a, p, name, A), nb = attrAt(T, b, p, name, B);
    if (na !== nb) return false;
    const tol = name === 'uv' ? 0.004 : 0.02;
    for (let c = 0; c < na; c++) {
      let d = Math.abs(A[c] - B[c]);
      if (name === 'uv') { const map = ma.map || (ma.uniforms && ma.uniforms.map && ma.uniforms.map.value); if (map && map.wrapS === THREE.RepeatWrapping) d = Math.abs(d - Math.round(d)); else if (!map) d = 0; }
      if (d > tol) return false;
    }
  }
  return true;
}

export function checkCoplanar(root, opts = {}) {
  const eps = opts.eps ?? DEPTH_RULES.minGap, minArea = opts.minArea ?? DEPTH_RULES.minArea;
  const minWidth = opts.minWidth ?? DEPTH_RULES.minWidth;
  const cosMax = Math.cos((opts.maxAngle ?? DEPTH_RULES.maxAngle) * Math.PI / 180);
  const groundY = opts.groundY ?? 0.5;   // single-sided faces that look down from below this height are never seen
  const T = collect(root, opts), { n, P, N, TS } = T;
  // bounding boxes + hierarchical grid (each triangle lives at the level whose cell is just bigger than it)
  const BB = new Float64Array(n * 6), LV = new Int8Array(n);
  const BASE = opts.cell ?? 0.125, LEVELS = 18;
  const grids = []; for (let i = 0; i < LEVELS; i++) grids.push(new Map());
  const key = (i, j, k) => i * 73856093 ^ j * 19349663 ^ k * 83492791;   // collisions only add candidates
  for (let t = 0; t < n; t++) {
    const o = t * 9; let x0 = 1e30, y0 = 1e30, z0 = 1e30, x1 = -1e30, y1 = -1e30, z1 = -1e30;
    for (let k = 0; k < 3; k++) { const x = P[o + k * 3], y = P[o + k * 3 + 1], z = P[o + k * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    x0 -= eps; y0 -= eps; z0 -= eps; x1 += eps; y1 += eps; z1 += eps;
    BB.set([x0, y0, z0, x1, y1, z1], t * 6);
    const size = Math.max(x1 - x0, y1 - y0, z1 - z0);
    let L = 0; while (L < LEVELS - 1 && BASE * (1 << L) < size) L++;
    LV[t] = L;
    const c = BASE * (1 << L);
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) for (let j = Math.floor(y0 / c); j <= Math.floor(y1 / c); j++) for (let k = Math.floor(z0 / c); k <= Math.floor(z1 / c); k++) {
      const h = key(i, j, k); let a = grids[L].get(h); if (!a) grids[L].set(h, a = []); a.push(t);
    }
  }
  const findings = [], seen = new Set();
  const groups = new Map();
  let pairsTested = 0;
  const label = (t) => { const M = T.meshes[T.TM[t]], m = T.matList[T.TMAT[t]]; let o = M.o, path = []; while (o && o !== root && path.length < 4) { if (o.name) path.unshift(o.name); o = o.parent; }
    let tex = ''; if (m.uniforms && m.uniforms.map) { const CVT = opts.texNames; if (CVT) tex = CVT(m) || ''; }
    return (path.join('/') || M.o.type) + ' [' + (m.name || tex || m.type) + ']'; };
  const test = (a, b) => {
    pairsTested++;
    const a6 = a * 6, b6 = b * 6;
    if (BB[a6] > BB[b6 + 3] || BB[b6] > BB[a6 + 3] || BB[a6 + 1] > BB[b6 + 4] || BB[b6 + 1] > BB[a6 + 4] || BB[a6 + 2] > BB[b6 + 5] || BB[b6 + 2] > BB[a6 + 5]) return;
    const nx = N[b * 4], ny = N[b * 4 + 1], nz = N[b * 4 + 2], dot = nx * N[a * 4] + ny * N[a * 4 + 1] + nz * N[a * 4 + 2];
    if (Math.abs(dot) < cosMax) return;
    // From which side(s) of the plane can both be seen? None: no fight (two back-to-back single-sided faces).
    // Only from underneath, below ground level: nobody is ever there.
    let seen = false;
    for (let sgn = 1; sgn >= -1; sgn -= 2) {
      if (!(TS[b] === 2 || sgn === 1) || !(TS[a] === 2 || sgn * dot > 0)) continue;
      if (sgn * ny < -0.9 && Math.max(P[a * 9 + 1], P[b * 9 + 1]) < groundY) continue;
      seen = true;
    }
    if (!seen) return;
    // quick plane distance: all of A's vertices against B's plane
    const d = N[b * 4 + 3], oa = a * 9, ob = b * 9;
    const da0 = nx * P[oa] + ny * P[oa + 1] + nz * P[oa + 2] - d, da1 = nx * P[oa + 3] + ny * P[oa + 4] + nz * P[oa + 5] - d, da2 = nx * P[oa + 6] + ny * P[oa + 7] + nz * P[oa + 8] - d;
    if ((da0 > eps && da1 > eps && da2 > eps) || (da0 < -eps && da1 < -eps && da2 < -eps)) return;
    // 2D basis in B's plane
    let ux, uy, uz; if (Math.abs(nx) < 0.7) { ux = 0; uy = -nz; uz = ny; } else { ux = -nz; uy = 0; uz = nx; }
    const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    const ox = P[ob], oy = P[ob + 1], oz = P[ob + 2];
    const pr = (o) => { const x = P[o] - ox, y = P[o + 1] - oy, z = P[o + 2] - oz; return [x * ux + y * uy + z * uz, x * vx + y * vy + z * vz]; };
    let B2 = [...pr(ob), ...pr(ob + 3), ...pr(ob + 6)], A2 = [...pr(oa), ...pr(oa + 3), ...pr(oa + 6)];
    if (polyArea(B2) < 0) B2 = [B2[0], B2[1], B2[4], B2[5], B2[2], B2[3]];
    const ov = clipPoly(A2, B2);
    if (ov.length < 6) return;
    const ar = Math.abs(polyArea(ov));
    if (ar < minArea) return;
    { // slivers: an overlap thinner than minWidth cannot be seen, however long it is
      let x0 = 1e30, y0 = 1e30, x1 = -1e30, y1 = -1e30; for (let i = 0; i < ov.length; i += 2) { if (ov[i] < x0) x0 = ov[i]; if (ov[i] > x1) x1 = ov[i]; if (ov[i + 1] < y0) y0 = ov[i + 1]; if (ov[i + 1] > y1) y1 = ov[i + 1]; }
      if (ar / Math.hypot(x1 - x0, y1 - y0) < minWidth) return;
    }
    // centroid of the overlap, on B's plane, and the gap to A's plane there
    let cx = 0, cy = 0; const m = ov.length / 2; for (let i = 0; i < m; i++) { cx += ov[i * 2]; cy += ov[i * 2 + 1]; } cx /= m; cy /= m;
    const p = [ox + ux * cx + vx * cy, oy + uy * cx + vy * cy, oz + uz * cx + vz * cy];
    const gap = Math.abs((N[a * 4] * p[0] + N[a * 4 + 1] * p[1] + N[a * 4 + 2] * p[2] - N[a * 4 + 3]) / dot);
    if (gap >= eps) return;
    if (sameLook(T, a, b, p)) return;
    let la = label(a), lb = label(b); if (la > lb) [la, lb] = [lb, la];
    const k = la + '  x  ' + lb;
    let G = groups.get(k); if (!G) groups.set(k, G = { pair: k, count: 0, area: 0, minGap: 1e9, at: p.map((x) => +x.toFixed(2)), normal: [nx, ny, nz].map((x) => +x.toFixed(2)) });
    G.count++; G.area += ar; if (gap < G.minGap) G.minGap = gap;
    if (opts.detail && (G.samples || (G.samples = [])).length < opts.detail) { const r3 = (o) => [0, 3, 6].map((k) => [P[o + k], P[o + k + 1], P[o + k + 2]].map((x) => +x.toFixed(3)).join(',')).join(' | '); G.samples.push({ area: +ar.toFixed(4), a: r3(oa), b: r3(ob) }); }
  };
  for (let t = 0; t < n; t++) {
    const b6 = t * 6;
    for (let L = LV[t]; L < LEVELS; L++) {
      const g = grids[L]; if (!g.size) continue;
      const c = BASE * (1 << L);
      seen.clear();
      for (let i = Math.floor(BB[b6] / c); i <= Math.floor(BB[b6 + 3] / c); i++) for (let j = Math.floor(BB[b6 + 1] / c); j <= Math.floor(BB[b6 + 4] / c); j++) for (let k = Math.floor(BB[b6 + 2] / c); k <= Math.floor(BB[b6 + 5] / c); k++) {
        const arr = g.get(key(i, j, k)); if (!arr) continue;
        for (const o of arr) { if (o === t || (L === LV[t] && o < t)) continue; if (seen.has(o)) continue; seen.add(o); test(t, o); }
      }
    }
  }
  const list = [...groups.values()].sort((a, b) => b.area - a.area);
  list.forEach((G) => { G.area = +G.area.toFixed(4); G.minGap = +G.minGap.toFixed(4); });
  return { triangles: n, pairsTested, findings: list, total: list.reduce((s, G) => s + G.count, 0), area: +list.reduce((s, G) => s + G.area, 0).toFixed(3) };
}
