// Three Brothers (Trīs brāļi), Mazā Pils iela 17, 19, 21, Riga — as they looked in the 1990s.
// Procedural low-poly / PS1-style model. No external assets: every texture is generated here.
//
// Units: meters. Origin: centre of the ensemble footprint at street level. +Y up.
// North is -Z. Facades face +Z (south) — GUESS, see NOTES below; rotate the group to fit the street.
// Houses run along X: No. 17 (white, stepped gable) at -X, No. 19 (yellow) middle, No. 21 (green) at +X,
// which is the left-to-right order you see standing in the street facing them.
//
// Usage:
//   import { createThreeBrothers } from './three_brothers.js';
//   scene.add(createThreeBrothers());
//
// NOTES — what is sourced vs guessed (see README.md for the full list):
//  sourced: order and colours (white / pale yellow / green), No.17 c.1490 stepped gable with Gothic
//           niches and stone benches by the door, No.19 1646 Dutch Mannerist with 1746 stone portal,
//           No.21 narrowest, late-17th-c Baroque curved gable, 1955-57 restoration (state seen in 1990s).
//  guessed: all dimensions, storey heights, window counts/positions, gable step counts, street bearing.

import * as THREE from 'three';

// ---------------------------------------------------------------- layout
// Footprints from the project map (OSM, /riga-map/landmarks.json), projected into a street-aligned
// frame: u = along Mazā Pils iela (east-ish), v = toward the street (north-ish). The street runs
// along the NORTH side, so facades face north. Street line is rotated STREET_BEARING ccw from east.
// cx = facade centre along u, front = facade v, footprint = OSM outline (u, v). Heights: see notes.
export const MAP_CENTER_XY = [-240.5, 174.4];      // landmarks.json center_xy_m (x east, y north)
export const STREET_BEARING_DEG = 3.5;             // measured from the OSM street-side edges
export const HOUSES = {
  // No.17, Vecākais brālis. Map height 17.5 is a floors estimate; kept lower (GUESS from photos).
  h17: { width: 7.0, cx: -4.96, front: 7.42, eave: 7.2, apex: 14.6, roofDepth: 13.0,
    footprint: [[-8.46, 7.53], [-13.0, -7.72], [-6.59, -9.52], [-5.78, -6.06], [-1.84, -7.2], [-1.46, 7.3]] },
  // No.19, Vidējais brālis. Apex = map height 17.5.
  h19: { width: 7.0, cx: 2.2, front: 9.9, eave: 10.0, apex: 17.5, roofDepth: 14.0,
    footprint: [[-1.3, 9.9], [-1.84, -7.2], [4.13, -7.77], [5.71, 9.87]] },
  // No.21, Jaunākais brālis. Apex = map height 14.2.
  h21: { width: 4.2, cx: 7.815, front: 9.89, eave: 11.0, apex: 14.2, roofDepth: 12.0,
    footprint: [[5.71, 9.87], [4.13, -7.77], [4.12, -11.27], [4.82, -11.32], [4.81, -9.81], [9.4, -10.09], [9.55, -1.09], [10.36, -1.03], [9.92, 9.91]] },
};
const FACADE_T = 0.5; // facade wall thickness, gives window reveals

// ---------------------------------------------------------------- tiny deterministic RNG + noise
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v) => Math.max(0, Math.min(255, v | 0));

function makeTex(w, h, seed, fn, repeat = true) {
  const data = new Uint8Array(w * h * 4);
  const r = rng(seed);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = fn(x, y, r);
      const i = ((h - 1 - y) * w + x) * 4; // y=0 is top row of the image
      data[i] = clamp(c[0]); data[i + 1] = clamp(c[1]); data[i + 2] = clamp(c[2]); data[i + 3] = 255;
    }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

// 4-level blotchy value noise on a tileable grid
function blotch(w, h, cell, seed) {
  const r = rng(seed), gw = w / cell, gh = h / cell, g = [];
  for (let i = 0; i < gw * gh; i++) g.push(r());
  return (x, y) => {
    const fx = x / cell, fy = y / cell, x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const v = (i, j) => g[((j + gh) % gh) * gw + ((i + gw) % gw)];
    const a = v(x0, y0) * (1 - tx) + v(x0 + 1, y0) * tx;
    const b = v(x0, y0 + 1) * (1 - tx) + v(x0 + 1, y0 + 1) * tx;
    return a * (1 - ty) + b * ty;
  };
}

// Lime plaster: soft blotches, a few hairline cracks, fine grain. 64px = 2 m.
function plasterTex(rgb, seed) {
  const n = blotch(64, 64, 16, seed), n2 = blotch(64, 64, 4, seed + 1);
  const crack = new Set();
  const r = rng(seed + 2);
  for (let k = 0; k < 3; k++) {
    let x = (r() * 64) | 0, y = (r() * 64) | 0;
    for (let s = 0; s < 10; s++) { crack.add(((y + 64) % 64) * 64 + ((x + 64) % 64)); x += (r() * 3 - 1) | 0; y += 1; }
  }
  return makeTex(64, 64, seed, (x, y, rr) => {
    let k = 1 + (n(x, y) - 0.5) * 0.12 + (n2(x, y) - 0.5) * 0.06 + (rr() - 0.5) * 0.05;
    if (crack.has(y * 64 + x)) k *= 0.82;
    return [rgb[0] * k, rgb[1] * k, rgb[2] * k];
  });
}

// Red clay pantiles, weathered with darker moss-brown patches (1990s, pre-renovation). 64px = 2 m.
function roofTex() {
  const n = blotch(64, 64, 16, 77);
  return makeTex(64, 64, 70, (x, y, r) => {
    const row = Math.floor(y / 8), ty = y % 8;
    const col = Math.floor((x + (row % 2) * 4) / 8), tx = (x + (row % 2) * 4) % 8;
    const tileVar = ((col * 37 + row * 91) % 7) / 7 - 0.5;
    let k = 0.9 + tileVar * 0.15 + (ty / 8) * 0.18 - Math.abs(tx - 4) * 0.025;
    if (ty === 7) k *= 0.55; // overlap shadow
    if (tx === 0) k *= 0.75;
    const moss = Math.max(0, n(x, y) - 0.55) * 1.6;
    const base = [150, 66, 44];
    const dirt = [78, 64, 44];
    return [0, 1, 2].map((i) => (base[i] * (1 - moss) + dirt[i] * moss) * k + (r() - 0.5) * 8);
  });
}

// Small-paned casement window: painted frame, mullion+transom, dark glass with a sky glint.
function windowTex(frameRGB, panesX, panesY, seed) {
  const W = 32, H = 48;
  return makeTex(W, H, seed, (x, y, r) => {
    const border = x < 2 || x >= W - 2 || y < 2 || y >= H - 2;
    const px = (W - 4) / panesX, py = (H - 4) / panesY;
    const bar = ((x - 2) % px) < 1 || ((y - 2) % py) < 1;
    if (border || bar) return frameRGB.map((c) => c * (0.9 + r() * 0.1));
    const glint = (x - y * 0.6) % 14 < 3 ? 28 : 0;
    const g = 30 + glint + (y / H) * 22 + r() * 6;
    return [g * 0.8, g * 0.9, g * 1.05];
  }, false);
}

// Plank door, dark-stained oak with iron studs.
function doorTex() {
  return makeTex(32, 64, 90, (x, y, r) => {
    const plank = x % 8;
    let k = 0.9 + (r() - 0.5) * 0.18 + Math.sin((y + x * 3) * 0.7) * 0.04;
    if (plank === 0) k = 0.45;
    if ((y === 14 || y === 48) && plank === 4) return [40, 40, 42];
    if (y === 15 || y === 47) k *= 0.7;
    return [92 * k, 58 * k, 36 * k];
  }, false);
}

// Dressed dolomite blocks (portal, benches, plinth).
function stoneTex() {
  const n = blotch(32, 32, 8, 55);
  return makeTex(32, 32, 50, (x, y, r) => {
    const row = Math.floor(y / 8);
    const joint = y % 8 === 0 || (x + (row % 2) * 8) % 16 === 0;
    const k = joint ? 0.68 : 0.92 + (n(x, y) - 0.5) * 0.2 + (r() - 0.5) * 0.08;
    return [176 * k, 168 * k, 150 * k];
  });
}

// ---------------------------------------------------------------- geometry helpers
// Planar world UVs picked by dominant normal; `scale` = texture repeats per meter.
function worldUV(geo, scale = 0.5) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay > ax && ay > az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax > az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u * scale; uv[i * 2 + 1] = v * scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

// UVs normalised to the geometry's XY bounding box (for one-texture-per-object doors/windows).
function boxUV(geo) {
  geo.computeBoundingBox();
  const b = geo.boundingBox, p = geo.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (p.getX(i) - b.min.x) / (b.max.x - b.min.x || 1);
    uv[i * 2 + 1] = (p.getY(i) - b.min.y) / (b.max.y - b.min.y || 1);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

function mergeGeos(geos) {
  const list = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let count = 0;
  for (const g of list) count += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const arr = new Float32Array(count * size);
    let o = 0;
    for (const g of list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  return out;
}

const rectPath = (P, x, y, w, h) => { P.moveTo(x, y); P.lineTo(x + w, y); P.lineTo(x + w, y + h); P.lineTo(x, y + h); P.closePath(); return P; };
// Gothic pointed arch opening: straight jambs to `spring`, then two arcs meeting at the top.
function pointedPath(P, x, y, w, spring, h) {
  const top = y + h, cx = x + w / 2;
  P.moveTo(x, y); P.lineTo(x + w, y); P.lineTo(x + w, y + spring);
  P.quadraticCurveTo(x + w, y + spring + (h - spring) * 0.6, cx, top);
  P.quadraticCurveTo(x, y + spring + (h - spring) * 0.6, x, y + spring);
  P.closePath();
  return P;
}
// Round-headed (semicircular) opening.
function roundPath(P, x, y, w, h) {
  const r = w / 2;
  P.moveTo(x, y); P.lineTo(x + w, y); P.lineTo(x + w, y + h - r);
  P.absarc(x + r, y + h - r, r, 0, Math.PI, false);
  P.closePath();
  return P;
}

const EXTRUDE = (depth) => ({ depth, bevelEnabled: false, curveSegments: 3 });

// ---------------------------------------------------------------- house builder
class Builder {
  constructor() { this.parts = {}; }
  add(mat, geo) { (this.parts[mat] ||= []).push(geo); }
  box(mat, w, h, d, x, y, z) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); this.add(mat, worldUV(g)); }
  // flat quad facing +Z with 0..1 UVs, from a path builder fn(P)
  flat(mat, pathFn, z) { const s = pathFn(new THREE.Shape()); const g = new THREE.ShapeGeometry(s, 3); boxUV(g); g.translate(0, 0, z); this.add(mat, g); }
  // pyramid finial / obelisk on a small plinth
  obelisk(mat, x, y, z, h) {
    this.box(mat, h * 0.32, h * 0.18, h * 0.32, x, y + h * 0.09, z);
    const g = new THREE.ConeGeometry(h * 0.13, h * 0.82, 4, 1); g.rotateY(Math.PI / 4); g.translate(x, y + h * 0.18 + h * 0.41, z);
    this.add(mat, worldUV(g));
  }
}

// Common body: side/back walls, back gable, roof. Front face of the facade is at local z = 0.
function body(B, wallMat, h, roofFrom) {
  const { width: W, eave, apex } = h;
  const D = h.roofDepth, z0 = -D; // pitched roof covers facade..roofDepth; the rest of the plot is flat-topped
  // walls: the real OSM footprint, converted to house-local coords and kept behind the facade
  const s0 = new THREE.Shape();
  h.footprint.forEach(([u, v], i) => {
    const xl = h.cx - u, zl = Math.min(v - h.front, -FACADE_T - 0.02); // house is turned 180° onto the street
    i ? s0.lineTo(xl, -zl) : s0.moveTo(xl, -zl);
  });
  const bg = new THREE.ExtrudeGeometry(s0, EXTRUDE(eave)); bg.rotateX(-Math.PI / 2);
  B.add(wallMat, worldUV(bg));
  // back gable triangle
  const s = new THREE.Shape(); s.moveTo(-W / 2, eave); s.lineTo(W / 2, eave); s.lineTo(0, apex); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, EXTRUDE(0.4)); g.translate(0, 0, z0); B.add(wallMat, worldUV(g));
  // roof: two sloped slabs with UVs running down the slope (v) and along the ridge (u)
  const ov = 0.25, zA = roofFrom, zB = z0 - ov;
  for (const side of [-1, 1]) {
    const ex = side * (W / 2 + ov), ey = eave - ov * (apex - eave) / (W / 2);
    const slope = Math.hypot(ex, apex - ey);
    const P = [[0, apex + 0.05, zA], [0, apex + 0.05, zB], [ex, ey, zB], [ex, ey, zA]];
    const pos = [], uv = [];
    const quad = side > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (const i of quad) {
      pos.push(...P[i]);
      const v = i < 2 ? slope : 0, u = P[i][2];
      uv.push(u * 0.5, v * 0.5);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    rg.computeVertexNormals();
    B.add('roof', rg);
    // fascia / underside so the roof reads as a slab from below
    const under = rg.clone(); under.translate(0, -0.12, 0);
    const idx = under.attributes.position; // flip winding
    for (let i = 0; i < idx.count; i += 3) { const t = [idx.getX(i + 1), idx.getY(i + 1), idx.getZ(i + 1)]; idx.setXYZ(i + 1, idx.getX(i + 2), idx.getY(i + 2), idx.getZ(i + 2)); idx.setXYZ(i + 2, ...t); }
    under.computeVertexNormals(); B.add('timber', worldUV(under));
  }
  // ridge cap
  B.box('roof', 0.22, 0.14, zA - zB, 0, apex + 0.08, (zA + zB) / 2);
}

// facade = outline shape with openings punched through, extruded FACADE_T, front at z=0
function facade(B, mat, outlineFn, holes) {
  const s = outlineFn(new THREE.Shape());
  for (const h of holes) s.holes.push(h(new THREE.Path()));
  const g = new THREE.ExtrudeGeometry(s, EXTRUDE(FACADE_T));
  g.translate(0, 0, -FACADE_T);
  B.add(mat, worldUV(g));
}

// window: glass set back in the reveal, optional painted surround + sill
function windowAt(B, glassMat, x, y, w, h, { trim = null, sill = null, path = 'rect' } = {}) {
  const fn = path === 'round' ? (P) => roundPath(P, x, y, w, h) : (P) => rectPath(P, x, y, w, h);
  B.flat(glassMat, fn, -FACADE_T * 0.55);
  if (trim) { // thin raised frame ring
    const t = 0.14, s = new THREE.Shape();
    rectPath(s, x - t, y - t, w + 2 * t, h + 2 * t); s.holes.push(fn(new THREE.Path()));
    const g = new THREE.ExtrudeGeometry(s, EXTRUDE(0.05)); B.add(trim, worldUV(g));
  }
  if (sill) B.box(sill, w + 0.3, 0.1, 0.16, x + w / 2, y - 0.06, 0.06);   // top 1 cm below the reveal, not in its plane
  return fn;
}

// ---------------------------------------------------------------- No. 17 — the White brother, c.1490
function house17(M) {
  const H = HOUSES.h17, B = new Builder(), W = H.width, hw = W / 2;
  const steps = 5, sx = 0.62, sy = (H.apex - H.eave - 0.5) / steps; // GUESS: 5 steps a side
  const stepTop = (x) => { const i = Math.min(steps - 1, Math.floor((hw - Math.abs(x)) / sx)); return H.eave + (i + 1) * sy; };

  const outline = (P) => {
    P.moveTo(-hw, 0); P.lineTo(hw, 0);
    let x = hw, y = H.eave; P.lineTo(x, y);
    for (let i = 0; i < steps; i++) { y += sy; P.lineTo(x, y); x -= sx; P.lineTo(x, y); }
    P.lineTo(x, H.apex); P.lineTo(-x, H.apex); // crowning block
    x = -x; y = H.eave + steps * sy; P.lineTo(x, y);
    for (let i = 0; i < steps; i++) { x -= sx; P.lineTo(x, y); y -= sy; P.lineTo(x, y); }
    P.closePath(); return P;
  };

  const holes = [];
  // ground floor: low pointed-arch Gothic doorway (left of centre) + one large hall window (right) — GUESS layout
  const door = (P) => pointedPath(P, -2.3, 0, 1.5, 1.9, 2.7);
  holes.push(door);
  holes.push((P) => rectPath(P, 0.6, 1.3, 1.6, 1.9));
  // mezzanine (antresols): three small windows
  for (const x of [-2.6, -0.4, 1.8]) holes.push((P) => rectPath(P, x, 4.7, 0.8, 1.0));
  // gable: tall pointed blind niches (one per step column), centre ones with tiny attic openings
  const niches = [];
  for (let k = -2; k <= 2; k++) {
    const cx = k * 1.24, w = 0.62, top = stepTop(cx) - 0.45, bot = H.eave + 0.5;
    niches.push((P) => pointedPath(P, cx - w / 2, bot, w, top - bot - 0.45, top - bot));
  }
  holes.push(...niches);
  facade(B, 'plaster17', outline, holes);

  // niche backs (shallow, slightly shaded) and little loft windows inside 3 of them
  for (const n of niches) B.flat('plaster17dark', n, -0.22);
  for (const k of [-1, 0, 1]) { const cx = k * 1.24, y = H.eave + 1.6 + (k === 0 ? 2.2 : 0.8); B.flat('glass17', (P) => rectPath(P, cx - 0.22, y, 0.44, 0.6), -0.21); }

  B.flat('door', door, -FACADE_T * 0.6);
  B.flat('glass17', (P) => rectPath(P, 0.6, 1.3, 1.6, 1.9), -FACADE_T * 0.55);
  for (const x of [-2.6, -0.4, 1.8]) B.flat('glass17', (P) => rectPath(P, x, 4.7, 0.8, 1.0), -FACADE_T * 0.55);
  // stone door jambs + medieval stone benches either side of the door (sourced)
  B.box('stone', 0.21, 1.9, 0.12, -2.395, 0.95, 0.04); B.box('stone', 0.21, 1.9, 0.12, -0.705, 0.95, 0.04);   // jambs stand 1 cm into the opening
  B.box('stone', 0.75, 0.45, 0.5, -3.05, 0.225, 0.25);
  B.box('stone', 0.75, 0.45, 0.5, 0.05, 0.225, 0.25);
  B.box('stone', W - 0.04, 0.35, 0.08, 0, 0.175, 0.03); // plinth, ends 2 cm short of the side walls

  body(B, 'plaster17', H, -FACADE_T - 0.05);
  return B;
}

// ---------------------------------------------------------------- No. 19 — the Yellow brother, 1646, portal 1746
function house19(M) {
  const H = HOUSES.h19, B = new Builder(), hw = H.width / 2;
  const t1 = 2.15, t1y = 13.0, t2 = 1.15, t2y = 15.6; // gable tiers — GUESS
  const outline = (P) => {
    P.moveTo(-hw, 0); P.lineTo(hw, 0); P.lineTo(hw, H.eave);
    P.lineTo(hw, H.eave + 0.3);
    P.bezierCurveTo(hw - 0.1, H.eave + 1.7, t1 + 0.05, t1y - 1.4, t1, t1y - 0.3); // Mannerist volute
    P.lineTo(t1, t1y);
    P.bezierCurveTo(t1 - 0.1, t1y + 1.2, t2 + 0.1, t2y - 1.3, t2, t2y - 0.3);
    P.lineTo(t2, t2y);
    P.lineTo(0, H.apex); // crowning pediment
    P.lineTo(-t2, t2y); P.lineTo(-t2, t2y - 0.3);
    P.bezierCurveTo(-t2 - 0.1, t2y - 1.3, -t1 + 0.1, t1y + 1.2, -t1, t1y);
    P.lineTo(-t1, t1y - 0.3);
    P.bezierCurveTo(-t1 - 0.05, t1y - 1.4, -hw + 0.1, H.eave + 1.7, -hw, H.eave + 0.3);
    P.closePath(); return P;
  };
  const wins = [];
  const ax = [-2.3, 0, 2.3], ww = 0.95;
  for (const x of [-2.3, 2.3]) wins.push([x - ww / 2, 1.3, ww, 1.8]);      // ground (door in centre axis)
  for (const x of ax) wins.push([x - ww / 2, 4.6, ww, 1.75]);               // 1st floor
  for (const x of ax) wins.push([x - ww / 2, 7.6, ww, 1.6]);                // 2nd floor
  for (const x of [-1.15, 0, 1.15]) wins.push([x - 0.37, 10.7, 0.74, 1.4]);    // gable tier 1
  wins.push([-0.35, 13.6, 0.7, 1.2]);                                      // gable tier 2
  const door = (P) => roundPath(P, -0.65, 0, 1.3, 2.7);
  facade(B, 'plaster19', outline, [...wins.map((w) => (P) => rectPath(P, ...w)), door]);
  for (const w of wins) windowAt(B, 'glass19', ...w, { trim: 'trim', sill: 'trim' });
  B.flat('door', door, -FACADE_T * 0.6);

  // 1746 classical stone portal: pilasters, entablature, triangular pediment (+ inscription panel)
  B.box('stone', 0.28, 2.9, 0.2, -0.88, 1.45, 0.1); B.box('stone', 0.28, 2.9, 0.2, 0.88, 1.45, 0.1);
  B.box('stone', 2.2, 0.36, 0.28, 0, 3.08, 0.12);
  const ped = new THREE.Shape(); ped.moveTo(-1.15, 3.26); ped.lineTo(1.15, 3.26); ped.lineTo(0, 3.85); ped.closePath();
  const pg = new THREE.ExtrudeGeometry(ped, EXTRUDE(0.26)); B.add('stone', worldUV(pg));
  B.box('stone', 1.9, 0.3, 0.25, 0, 0.15, 0.25); // door step

  // string courses / cornices, gable ledges, obelisk pinnacles
  for (const y of [3.95, 7.25]) B.box('trim', H.width, 0.16, 0.12, 0, y, 0.06);
  B.box('trim', H.width + 0.2, 0.26, 0.24, 0, H.eave + 0.13, 0.1);
  B.box('trim', 2 * t1 + 0.3, 0.2, 0.2, 0, t1y + 0.1, 0.08);
  B.box('trim', 2 * t2 + 0.3, 0.18, 0.18, 0, t2y + 0.09, 0.07);
  for (const s of [-1, 1]) { B.obelisk('trim', s * (hw - 0.15), H.eave + 0.26, 0.05, 1.0); B.obelisk('trim', s * t1, t1y + 0.2, 0.05, 0.8); B.obelisk('trim', s * t2, t2y + 0.18, 0.05, 0.6); }
  B.obelisk('trim', 0, H.apex - 0.05, -0.1, 0.7);
  B.box('stone', H.width - 0.04, 0.45, 0.08, 0, 0.225, 0.03);

  body(B, 'plaster19', H, -FACADE_T - 0.05);
  return B;
}

// ---------------------------------------------------------------- No. 21 — the Green brother, late 17th c.
function house21(M) {
  const H = HOUSES.h21, B = new Builder(), hw = H.width / 2;
  const nw = 1.05, ny = 13.3; // gable neck — GUESS
  const outline = (P) => {
    P.moveTo(-hw, 0); P.lineTo(hw, 0); P.lineTo(hw, H.eave);
    P.bezierCurveTo(hw, H.eave + 1.1, nw, H.eave + 0.6, nw, ny); // Baroque convex-concave sweep
    P.quadraticCurveTo(nw, H.apex + 0.1, 0, H.apex);               // segmental crown
    P.quadraticCurveTo(-nw, H.apex + 0.1, -nw, ny);
    P.bezierCurveTo(-nw, H.eave + 0.6, -hw, H.eave + 1.1, -hw, H.eave);
    P.closePath(); return P;
  };
  const ww = 0.85, ax = [-0.95, 0.95];
  const wins = [[-0.95 - ww / 2, 1.2, ww, 1.7]];                       // ground: window left, door right — GUESS
  for (const y of [4.1, 6.8, 9.3]) for (const x of ax) wins.push([x - ww / 2, y, ww, y === 9.3 ? 1.3 : 1.55]);
  wins.push([-0.35, 11.7, 0.7, 1.15]);                                   // gable window
  const door = (P) => rectPath(P, 0.4, 0, 1.1, 2.5);
  facade(B, 'plaster21', outline, [...wins.map((w) => (P) => rectPath(P, ...w)), door]);
  for (const w of wins) windowAt(B, 'glass21', ...w, { trim: 'trim', sill: 'trim' });
  B.flat('door', door, -FACADE_T * 0.6);
  B.box('trim', 1.5, 0.22, 0.18, 0.95, 2.65, 0.09); // door hood
  B.box('trim', H.width, 0.14, 0.1, 0, 3.55, 0.05);
  B.box('trim', H.width + 0.2, 0.24, 0.22, 0, H.eave + 0.12, 0.1);
  B.box('stone', H.width - 0.04, 0.4, 0.08, 0, 0.2, 0.03);
  body(B, 'plaster21', H, -FACADE_T - 0.05);
  return B;
}

// ---------------------------------------------------------------- materials (shared, cached)
let _mats = null;
export function getMaterials() {
  if (_mats) return _mats;
  const L = (map, extra = {}) => new THREE.MeshLambertMaterial({ map, ...extra });
  const white = [226, 222, 208], yellow = [228, 200, 132], green = [150, 178, 140];
  _mats = {
    plaster17: L(plasterTex(white, 11)),
    plaster17dark: L(plasterTex(white.map((c) => c * 0.8), 12)),
    plaster19: L(plasterTex(yellow, 13)),
    plaster21: L(plasterTex(green, 14)),
    trim: L(plasterTex([236, 232, 220], 15)),
    stone: L(stoneTex()),
    roof: L(roofTex()),
    timber: L(plasterTex([70, 50, 36], 16)),
    door: L(doorTex()),
    glass17: L(windowTex([88, 66, 46], 2, 3, 21)),   // older house: dark timber frames, small panes
    glass19: L(windowTex([232, 230, 222], 2, 3, 22)),
    glass21: L(windowTex([232, 230, 222], 2, 3, 23)),
  };
  return _mats;
}

// ---------------------------------------------------------------- public entry
export function createThreeBrothers() {
  const M = getMaterials();
  const root = new THREE.Group();
  root.name = 'ThreeBrothers';
  const site = new THREE.Group(); // street-aligned frame, rotated onto the map
  site.rotation.y = THREE.MathUtils.degToRad(STREET_BEARING_DEG);
  root.add(site);
  for (const [key, fn] of [['h17', house17], ['h19', house19], ['h21', house21]]) {
    const H = HOUSES[key], B = fn(M);
    const g = new THREE.Group();
    g.name = { h17: 'MazaPils17_White', h19: 'MazaPils19_Yellow', h21: 'MazaPils21_Green' }[key];
    for (const [mat, geos] of Object.entries(B.parts)) {
      const mesh = new THREE.Mesh(mergeGeos(geos), M[mat]);
      mesh.name = `${g.name}_${mat}`;
      g.add(mesh);
    }
    // house-local +Z is the facade normal; turn it to face north (-Z) onto the street
    g.rotation.y = Math.PI;
    g.position.set(H.cx, 0, -H.front);
    site.add(g);
  }
  root.userData = {
    units: 'm', facadeFaces: 'north (Mazā Pils iela)',
    mapCenterXY: MAP_CENTER_XY,
    // drop-in for the map thread: group.position.set(x, 0, -y) with no extra rotation
    mapPosition: [MAP_CENTER_XY[0], 0, -MAP_CENTER_XY[1]],
  };
  return root;
}

export default createThreeBrothers;
