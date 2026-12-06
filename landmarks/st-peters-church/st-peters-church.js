// St. Peter's Church (Sv. Pētera baznīca), Riga, as it stood in the 1990s.
// Low-poly, PS1-style, all textures generated in code (no external assets).
//
//   import { createStPetersChurch } from './st-peters-church.js';
//   const church = createStPetersChurch();   // THREE.Group
//   scene.add(church);
//
// Conventions: meters, +Y up, north = -Z, east = +X (map frame, already
// rotated: the church's long axis runs 5.5 deg north of east, tower at the
// west end). The origin is the landmark centre from riga-map/landmarks.json,
// so placing it on the Old Town map is just:
//   church.position.fromArray(church.userData.mapPosition); // (63.9, 0, 137.8)
//
// Footprint and heights are fitted to the OSM building parts (walls 16 m,
// aisle roofs to 30 m, nave 40 m, square tower 39 m, octagonal stages 35-61,
// 57-76, 72-90, 85-116 m) plus: spire top 123.25 m with a gilded
// weathercock, viewing gallery at 72 m, nave height 30 m. Details that no
// source gave are marked in ST_PETERS_INFO.GUESSES.

import * as THREE from 'three';

export const ST_PETERS_INFO = {
  name: "St. Peter's Church",
  nameLv: 'Sv. Pētera baznīca',
  height: 123.25,
  viewingGallery: 72,
  mapPosition: [63.9, 0, 137.8], // three.js position on the Old Town map
  axisAngleDeg: 5.5, // long axis, CCW from east (already applied to the geometry)
  // Rough AABBs (x0, z0, x1, z1) in the church's own unrotated frame (long axis = X).
  footprint: [
    [-38.5, -17.35, 22.6, 18.45], // tower, nave and aisles
    [22.6, -17.35, 40.5, 18.45], // polygonal choir + ambulatory (bounds)
    [-9.5, -23.8, 1.2, -17.35], // north porch
    [38.5, -3.45, 46.3, 4.55], // east sacristy
  ],
  GUESSES: [
    'Spire tier shapes: bell roofs and three open lanterns are interpreted from the OSM stage heights; exact profiles are estimates.',
    'Octagonal stage 39-50 m drawn as brick with belfry openings; clock stage 50-57 m in copper with 4 clocks.',
    'Aisle lean-to roofs rising to 27 m and a short clerestory; nave eaves 30 m, ridge 40 m.',
    'Roof and spire colour: dark weathered copper green.',
    'North porch and east sacristy shapes, window sizes and tracery.',
  ],
};

// ---------------------------------------------------------------- dimensions
// Fitted to the OSM building parts in riga-map/landmarks.json (rotated into
// the church's own frame). The model is built symmetric about its long axis,
// which sits AXIS_Z off the map centre; the offset is applied at the end.
const AXIS_Z = 0.55;
const D = {
  west: -38.1, // tower west face
  aisleWest: -38.5, // aisles flank the tower; their west walls
  towerX1: -24.7, // tower east face
  towerHalfZ: 7.45,
  towerTop: 39, // square brick tower (OSM part 0-39 m)
  spireX: -31.0, // axis of the octagonal stages
  naveX1: 25.5, // nave walls end; inner apse centre
  ambX: 22.6, // aisle walls end; ambulatory centre
  naveHalfZ: 7.1,
  aisleHalfZ: 17.9,
  naveEave: 30, // Wikipedia: height 30 m
  naveRidge: 40, // OSM nave part 0-40 m
  aisleEave: 16, // OSM walls 0-16 m
  aisleTop: 27, // aisle lean-to meets the nave wall (guess)
  apseR: 7.1,
  ambR: 17.9,
};
D.towerCX = (D.west + D.towerX1) / 2;

// ---------------------------------------------------------------- textures
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTex(w, h, fn, seed = 1) {
  const data = new Uint8Array(w * h * 4);
  const r = rng(seed);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = fn(x, y, r);
      // row 0 of DataTexture is the bottom; fn works top-down
      const i = ((h - 1 - y) * w + x) * 4;
      data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2];
      data[i + 3] = c.length > 3 ? c[3] : 255;
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapNearestFilter; // crisp up close, no brick moire far away
  t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

const clamp = (v) => Math.max(0, Math.min(255, v | 0));
const shade = (c, k, n = 0) => [clamp(c[0] * k + n), clamp(c[1] * k + n), clamp(c[2] * k + n)];

function brickTexture() {
  // 8 courses x 4 bricks per 64 px tile; Gothic red brick with dark headers
  const cols = {};
  const r0 = rng(7);
  return makeTex(64, 64, (x, y, r) => {
    const row = y >> 3;
    const off = row & 1 ? 8 : 0;
    const bx = ((x + off) & 63) >> 4;
    if ((y & 7) === 7 || ((x + off) & 15) === 15) {
      return shade([176, 160, 138], 1, (r() - 0.5) * 8); // mortar
    }
    const key = row * 8 + bx;
    if (!cols[key]) {
      const k = 0.78 + r0() * 0.3;
      const burnt = r0() < 0.18;
      cols[key] = burnt ? shade([92, 44, 34], k) : shade([156, 66, 42], k);
    }
    return shade(cols[key], 1, (r() - 0.5) * 7);
  }, 3);
}

function copperTexture(dark = false) {
  const base = dark ? [26, 34, 32] : [64, 88, 78];
  return makeTex(32, 32, (x, y, r) => {
    let k = 0.92 + r() * 0.12;
    if (x % 8 === 0) k *= 0.72; // standing seams
    if (y % 16 === 0) k *= 0.85;
    if (!dark && ((x * 7 + y * 3) % 23 === 0)) k *= 1.15; // streaks
    return shade(base, k);
  }, dark ? 11 : 5);
}

function stoneTexture() {
  // light sandstone dressing of the Baroque portals and cornices
  return makeTex(32, 32, (x, y, r) => {
    const off = (y >> 3) & 1 ? 8 : 0;
    if ((y & 7) === 7 || ((x + off) & 15) === 15) return shade([150, 138, 116], 1, (r() - 0.5) * 10);
    return shade([200, 186, 156], 0.94 + r() * 0.1);
  }, 13);
}

function goldTexture() {
  return makeTex(8, 8, (x, y, r) => shade([214, 168, 58], 0.85 + r() * 0.3), 17);
}

// pointed (Gothic) arch mask: 16 x 32, true inside
function pointed(x, y) {
  const ys = 13;
  if (y >= ys) return true;
  const px = x + 0.5, py = ys - (y + 0.5);
  return Math.hypot(px, py) <= 16 && Math.hypot(px - 16, py) <= 16;
}
function pointedBorder(x, y) {
  return !pointed(x - 1, y) || !pointed(x + 1, y) || !pointed(x, y - 1) || x === 0 || x === 15 || y === 31;
}

function windowTexture() {
  return makeTex(16, 32, (x, y, r) => {
    if (!pointed(x, y)) return [0, 0, 0, 0];
    if (pointedBorder(x, y) || x === 7 || x === 8) return shade([186, 170, 146], 0.95 + r() * 0.1);
    if ((x + y) % 4 === 0 || (x - y + 64) % 4 === 0) return shade([96, 100, 104], 1, (r() - 0.5) * 10);
    const tint = y < 12 ? [58, 66, 92] : [38, 48, 66];
    return shade(tint, 0.85 + r() * 0.3);
  }, 19);
}

function openingTexture() {
  // belfry louvres
  return makeTex(16, 32, (x, y, r) => {
    if (!pointed(x, y)) return [0, 0, 0, 0];
    if (pointedBorder(x, y)) return shade([120, 54, 38], 0.9 + r() * 0.15);
    if (y > 10 && y % 3 === 0) return shade([70, 60, 52], 0.9 + r() * 0.2);
    return [12, 10, 10];
  }, 23);
}

function doorTexture() {
  // round-arched Baroque door, dark oak planks
  return makeTex(16, 32, (x, y, r) => {
    const inside = y >= 8 || Math.hypot(x + 0.5 - 8, 8 - (y + 0.5)) <= 8;
    if (!inside) return [0, 0, 0, 0];
    if (x === 7 || x === 8) return [28, 18, 12];
    let c = [84, 52, 30];
    if (x % 4 === 0) c = [58, 36, 22];
    if (y === 20 || y === 28) c = [44, 40, 38]; // iron straps
    return shade(c, 0.85 + r() * 0.25);
  }, 29);
}

function clockTexture() {
  return makeTex(32, 32, (x, y, r) => {
    const dx = x + 0.5 - 16, dy = y + 0.5 - 16;
    const d = Math.hypot(dx, dy);
    if (d > 15.5) return [0, 0, 0, 0];
    const gold = [222, 176, 64];
    if (d > 13.5) return gold;
    const a = Math.atan2(dy, dx);
    const tick = Math.abs(((a / (Math.PI / 6)) % 1 + 1) % 1 - 0.5) > 0.38;
    if (d > 10.5 && tick) return gold;
    // hands at ~10:10
    const onHand = (ang, len) => {
      const hx = Math.cos(ang), hy = Math.sin(ang);
      const t = dx * hx + dy * hy;
      return t > -1 && t < len && Math.abs(dx * hy - dy * hx) < 1.0;
    };
    if (onHand(-Math.PI / 2 - Math.PI / 3, 8) || onHand(-Math.PI / 2 + Math.PI / 3, 11)) return gold;
    return shade([28, 38, 58], 0.9 + r() * 0.15);
  }, 31);
}

// ---------------------------------------------------------------- builder
const TILE = { brick: 2.0, copper: 1.6, copperDark: 1.6, stone: 1.2, gold: 0.5 };

class Builder {
  constructor() { this.parts = {}; }
  _p(mat) { return (this.parts[mat] ||= { pos: [], uv: [] }); }

  // triangle; if ref (a point inside the solid) is given, wind it to face away
  tri(mat, a, b, c, ref, uvs) {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len < 1e-9) return;
    if (ref) {
      const m = [(a[0] + b[0] + c[0]) / 3 - ref[0], (a[1] + b[1] + c[1]) / 3 - ref[1], (a[2] + b[2] + c[2]) / 3 - ref[2]];
      if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) {
        [b, c] = [c, b];
        if (uvs) uvs = [uvs[0], uvs[2], uvs[1]];
        n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2];
      }
    }
    const p = this._p(mat);
    p.pos.push(...a, ...b, ...c);
    if (uvs) { p.uv.push(...uvs[0], ...uvs[1], ...uvs[2]); return; }
    // planar world-space projection on the dominant axis
    const s = 1 / (TILE[mat] || 1);
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    for (const v of [a, b, c]) {
      if (ay >= ax && ay >= az) p.uv.push(v[0] * s, v[2] * s);
      else if (ax >= az) p.uv.push(v[2] * s, v[1] * s);
      else p.uv.push(v[0] * s, v[1] * s);
    }
  }

  quad(mat, a, b, c, d, ref, uvs) {
    this.tri(mat, a, b, c, ref, uvs && [uvs[0], uvs[1], uvs[2]]);
    this.tri(mat, a, c, d, ref, uvs && [uvs[0], uvs[2], uvs[3]]);
  }

  // oriented box: (ox,oz) bottom centre, ux = unit dir of local x in XZ
  obox(mat, ox, y0, oz, ux, uz, sx, sy, sz, { bottom = false, top = true } = {}) {
    const hx = sx / 2, hz = sz / 2;
    const c = (lx, ly, lz) => [ox + ux * lx - uz * lz, y0 + ly, oz + uz * lx + ux * lz];
    const v = [
      c(-hx, 0, -hz), c(hx, 0, -hz), c(hx, 0, hz), c(-hx, 0, hz),
      c(-hx, sy, -hz), c(hx, sy, -hz), c(hx, sy, hz), c(-hx, sy, hz),
    ];
    const ref = c(0, sy / 2, 0);
    this.quad(mat, v[0], v[1], v[5], v[4], ref);
    this.quad(mat, v[1], v[2], v[6], v[5], ref);
    this.quad(mat, v[2], v[3], v[7], v[6], ref);
    this.quad(mat, v[3], v[0], v[4], v[7], ref);
    if (top) this.quad(mat, v[4], v[5], v[6], v[7], ref);
    if (bottom) this.quad(mat, v[0], v[1], v[2], v[3], ref);
  }

  box(mat, x0, y0, z0, x1, y1, z1, opts) {
    this.obox(mat, (x0 + x1) / 2, y0, (z0 + z1) / 2, 1, 0, x1 - x0, y1 - y0, z1 - z0, opts);
  }

  // surface of revolution with n flat sides; profile [[r, y], ...] bottom->top
  lathe(mat, cx, cz, profile, n = 8, rot = Math.PI / 8, { capBottom = false, capTop = true } = {}) {
    const ring = (r, y) => {
      const out = [];
      for (let i = 0; i < n; i++) {
        const a = rot + (i / n) * Math.PI * 2;
        out.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]);
      }
      return out;
    };
    const rings = profile.map(([r, y]) => ring(r, y));
    for (let k = 0; k < profile.length - 1; k++) {
      // a point on the axis at mid height: every side face points away from it
      const rr = [cx, (profile[k][1] + profile[k + 1][1]) / 2, cz];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const a = rings[k][i], b = rings[k][j], c = rings[k + 1][j], d = rings[k + 1][i];
        this.quad(mat, a, b, c, d, rr);
      }
    }
    const cap = (k, up) => {
      const [r, y] = profile[k];
      if (r < 1e-6) return;
      const ctr = [cx, y, cz];
      const ref = [cx, y + (up ? -1 : 1), cz];
      for (let i = 0; i < n; i++) this.tri(mat, ctr, rings[k][i], rings[k][(i + 1) % n], ref);
    };
    if (capBottom) cap(0, false);
    if (capTop) cap(profile.length - 1, true);
  }

  // flat textured panel on a wall (window, door, clock); explicit 0..1 UVs
  // centre c, outward normal (nx, nz) in XZ, width w, height h (bottom at c[1])
  panel(mat, cx, y0, cz, nx, nz, w, h, out = 0.06) {
    const rx = -nz, rz = nx; // right-hand vector when looking at the wall
    const x = cx + nx * out, z = cz + nz * out;
    const a = [x - rx * w / 2, y0, z - rz * w / 2];
    const b = [x + rx * w / 2, y0, z + rz * w / 2];
    const c = [b[0], y0 + h, b[2]];
    const d = [a[0], y0 + h, a[2]];
    const ref = [x - nx, y0 + h / 2, z - nz];
    this.quad(mat, a, b, c, d, ref, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }

  toGroup(materials) {
    const g = new THREE.Group();
    for (const [mat, p] of Object.entries(this.parts)) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
      geo.computeVertexNormals(); // non-indexed => flat normals
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, materials[mat]);
      m.name = mat;
      g.add(m);
    }
    return g;
  }
}

// ---------------------------------------------------------------- parts
function buildTower(B) {
  const { west: x0, towerX1: x1, towerHalfZ: hz, towerTop: top, towerCX: cx } = D;
  B.box('brick', x0, 0, -hz, x1, top, hz);
  for (const [px, pz] of [[x0, -hz], [x0, hz]]) {
    B.box('brick', px - 0.6, 0, pz - 0.5, px + 0.5, top - 0.6, pz + 0.5); // corner pilasters
  }
  for (const y of [16, 27]) B.box('brick', x0 - 0.3, y, -hz - 0.3, x1, y + 0.45, hz + 0.3);
  B.box('stone', x0 - 0.5, top - 0.7, -hz - 0.56, x1 + 0.5, top + 0.05, hz + 0.56);   // 5 cm above the brick tower's own top face

  // west face (fully visible) and north/south faces above the aisle roofs
  B.panel('window', x0, 12, 0, -1, 0, 3.2, 8.0); // great west window over the portal (ends below the pair above it, which it used to overlap)
  B.panel('window', x0, 20.2, -2.4, -1, 0, 1.9, 6);
  B.panel('window', x0, 20.2, 2.4, -1, 0, 1.9, 6);
  for (const s of [-1, 1]) {
    for (const o of [-2.6, 2.6]) {
      B.panel('window', x0, 29.5, o, -1, 0, 1.9, 7.5);
      B.panel('window', cx + o, 29.5, s * hz, 0, s, 1.9, 7.5);
    }
  }
  // Baroque sandstone portals (1692): tower centre and both aisle ends
  portal(B, x0, 0, 1.0);
  portal(B, D.aisleWest, -12.6, 0.72);
  portal(B, D.aisleWest, 12.6, 0.72);
}

function portal(B, x, z, s) {
  const d = 0.7 * s;
  for (const sz of [-1, 1]) {
    B.box('stone', x - d, 0, z + sz * 2.4 * s - 0.4 * s, x, 8 * s, z + sz * 2.4 * s + 0.4 * s);
    B.box('stone', x - d * 0.7, 0, z + sz * 3.2 * s - 0.35 * s, x, 7.6 * s, z + sz * 3.2 * s + 0.35 * s);
  }
  B.box('stone', x - d - 0.2 * s, 8 * s, z - 3.7 * s, x, 8.9 * s, z + 3.7 * s);
  const xe = x - d - 0.1 * s, yb = 8.9 * s, yt = 11.2 * s;
  const ref = [x - d / 2, yb + 0.5 * s, z];
  const L = [xe, yb, z - 3.7 * s], R = [xe, yb, z + 3.7 * s], T = [xe, yt, z];
  const Lb = [x, yb, z - 3.7 * s], Rb = [x, yb, z + 3.7 * s], Tb = [x, yt, z];
  B.tri('stone', L, R, T, ref);
  B.quad('stone', L, T, Tb, Lb, ref);
  B.quad('stone', T, R, Rb, Tb, ref);
  B.box('stone', x - 0.25 * s, 0, z - 1.9 * s, x, 7.2 * s, z + 1.9 * s);
  B.panel('door', x - 0.25 * s, 0, z, -1, 0, 3.0 * s, 6.6 * s, 0.03);
}

function buildBody(B) {
  const { aisleWest: xw, towerX1: xt, naveX1: xn, ambX: xa, naveHalfZ: nz, aisleHalfZ: az,
    naveEave: ne, naveRidge: nr, aisleEave: ae, aisleTop: at } = D;
  const bx = [-23.5, -15.35, -7.2, 0.95, 9.1, 17.25]; // buttress lines (from OSM wall notches)

  for (const s of [-1, 1]) {
    const S = (z) => s * z;
    // aisle outer wall, from the west front (beside the tower) to the choir
    B.box('brick', xw, 0, s > 0 ? az - 0.8 : -az, xa, ae, s > 0 ? az : -az + 0.8);
    // aisle west wall with sloping top
    B.quad('brick', [xw, 0, S(D.towerHalfZ)], [xw, 0, S(az)], [xw, ae, S(az)], [xw, at - 0.2, S(D.towerHalfZ + 0.3)], [xw + 1, 8, S(12)]);
    // nave clerestory wall
    B.box('brick', xt, at - 1, s > 0 ? nz - 0.8 : -nz, xn, ne, s > 0 ? nz : -nz + 0.8, { top: false });
    // aisle lean-to roof (outer edge to the ambulatory start, inner to the apse start)
    B.quad('copper', [xw - 0.3, ae - 0.3, S(az + 0.4)], [xa, ae - 0.3, S(az + 0.4)], [xn, at, S(nz)], [xw - 0.3, at, S(nz)], [0, 0, 0]);
    // nave roof slope
    B.quad('copper', [xt, ne - 0.3, S(nz + 0.5)], [xn, ne - 0.3, S(nz + 0.5)], [xn, nr, 0], [xt, nr, 0], [0, 0, 0]);

    for (const x of bx) {
      B.box('brick', x - 0.75, 0, s > 0 ? az : -az - 1.8, x + 0.75, 12, s > 0 ? az + 1.8 : -az);
      B.box('brick', x - 0.65, 12, s > 0 ? az : -az - 1.0, x + 0.65, 14.8, s > 0 ? az + 1.0 : -az);
    }
    const edges = [xw + 1, ...bx, xa];
    for (let i = 0; i < edges.length - 1; i++) {
      const mx = (edges[i] + edges[i + 1]) / 2;
      if (s < 0 && mx > -9.5 && mx < 1.2) continue; // north porch
      B.panel('window', mx, 3.2, S(az), 0, s, 3.6, 11.0);
      if (mx > xt) B.panel('window', mx, at + 0.35, S(nz), 0, s, 2.6, 2.4);
    }
  }

  // north porch / annex (OSM: x -9.5..1.2, out to the street), gabled
  const pz0 = -D.aisleHalfZ, pz1 = -24.35, px0 = -9.5, px1 = 1.2, pe = 12, pr = 17;
  B.box('brick', px0, 0, pz1, px1, pe, pz0);
  const pm = (px0 + px1) / 2, pref = [pm, pe - 1, (pz0 + pz1) / 2];
  B.quad('copper', [px0 - 0.3, pe - 0.2, pz1 - 0.3], [px0 - 0.3, pe - 0.2, pz0], [pm, pr, pz0], [pm, pr, pz1 - 0.3], pref);
  B.quad('copper', [px1 + 0.3, pe - 0.2, pz1 - 0.3], [px1 + 0.3, pe - 0.2, pz0], [pm, pr, pz0], [pm, pr, pz1 - 0.3], pref);
  B.tri('brick', [px0, pe, pz1], [px1, pe, pz1], [pm, pr - 0.3, pz1], pref);
  B.panel('door', pm, 0, pz1, 0, -1, 2.8, 5.6);
  B.panel('window', pm, 7.2, pz1, 0, -1, 1.8, 4.2);

  // low sacristy at the east end (OSM 0-16 m part beyond the ambulatory)
  B.box('brick', 38.5, 0, -4.0, 46.3, 7, 4.0);
  B.quad('copper', [46.6, 6.8, -4.3], [46.6, 6.8, 4.3], [42.4, 10, 4.3], [42.4, 10, -4.3], [42, 0, 0]);
}

function buildChoir(B) {
  const { naveX1: cn, ambX: ca, apseR: r, ambR: R, naveEave: ne, naveRidge: nr, aisleEave: ae, aisleTop: at } = D;
  const seg = 5; // half of a decagon
  const pt = (cx, rad, i, y) => {
    const a = -Math.PI / 2 + (i / seg) * Math.PI;
    return [cx + Math.cos(a) * rad, y, Math.sin(a) * rad];
  };
  for (let i = 0; i < seg; i++) {
    const ax = [(cn + ca) / 2, 7, 0];
    B.quad('brick', pt(ca, R, i, 0), pt(ca, R, i + 1, 0), pt(ca, R, i + 1, ae), pt(ca, R, i, ae), [ca, 7, 0]);
    B.quad('copper', pt(ca, R + 0.4, i, ae - 0.3), pt(ca, R + 0.4, i + 1, ae - 0.3), pt(cn, r, i + 1, at), pt(cn, r, i, at), [ax[0], 0, 0]);
    B.quad('brick', pt(cn, r, i, at - 1), pt(cn, r, i + 1, at - 1), pt(cn, r, i + 1, ne), pt(cn, r, i, ne), [cn, 25, 0]);
    B.tri('copper', pt(cn, r + 0.5, i, ne - 0.3), pt(cn, r + 0.5, i + 1, ne - 0.3), [cn, nr, 0], [cn, 0, 0]);

    const a = -Math.PI / 2 + ((i + 0.5) / seg) * Math.PI;
    const nx = Math.cos(a), nz = Math.sin(a);
    const k = Math.cos(Math.PI / (2 * seg));
    B.panel('window', ca + nx * R * k, 3.2, nz * R * k, nx, nz, 3.6, 11.0);
    B.panel('window', cn + nx * r * k, at + 0.35, nz * r * k, nx, nz, 1.8, 2.4);
    if (i > 0) {
      const b = -Math.PI / 2 + (i / seg) * Math.PI;
      const ux = Math.cos(b), uz = Math.sin(b);
      B.obox('brick', ca + ux * (R + 0.6), 0, uz * (R + 0.6), ux, uz, 2.6, 12, 1.5);
      B.obox('brick', ca + ux * (R + 0.3), 12, uz * (R + 0.3), ux, uz, 1.8, 2.8, 1.3);
    }
  }
}

function buildSpire(B) {
  const cx = D.spireX, cz = 0;
  const R8 = (apothem) => apothem / Math.cos(Math.PI / 8);
  const lath = (mat, prof, opts) => B.lathe(mat, cx, cz, prof.map(([a, y]) => [R8(a), y]), 8, Math.PI / 8, opts);
  const faces = (a, fn) => {
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      fn(cx + Math.cos(ang) * a, cz + Math.sin(ang) * a, Math.cos(ang), Math.sin(ang), k);
    }
  };
  // octagonal brick belfry stage on the square tower (OSM part 35-61 m)
  lath('brick', [[6.6, 38.6], [6.6, 49.4]]);
  B.lathe('stone', cx, cz, [[R8(6.95), 49.4], [R8(6.95), 50.0]], 8, Math.PI / 8, { capBottom: true });
  faces(6.6, (x, z, nx, nz) => B.panel('opening', x, 41.2, z, nx, nz, 2.2, 6.8));
  // copper clock stage
  lath('copper', [[6.3, 50.0], [6.3, 56.6]]);
  lath('copper', [[6.7, 56.6], [6.7, 57.2]], { capBottom: true });
  faces(6.3, (x, z, nx, nz, k) => { if (k % 2 === 0) B.panel('clock', x, 51.4, z, nx, nz, 4.0, 4.0); });
  // Baroque bell roof into the closed stage under the gallery (OSM 57-76 m)
  lath('copper', [[6.6, 57.2], [6.2, 58.4], [5.4, 59.8], [4.9, 60.8], [4.8, 61.2]]);
  lath('copper', [[4.8, 61.2], [4.8, 71.3]]);
  faces(4.8, (x, z, nx, nz) => B.panel('opening', x, 64.5, z, nx, nz, 1.4, 4.0));
  // viewing gallery at 72 m
  lath('copper', [[5.4, 71.3], [5.4, 71.7]], { capBottom: true });
  lantern(B, cx, cz, 71.7, 76.4, 4.2, 2.6, 5.25, true);
  lath('copper', [[4.6, 76.4], [4.6, 77.0], [4.2, 78.0], [3.6, 79.2], [3.4, 79.6]], { capBottom: true });
  lantern(B, cx, cz, 79.6, 85.4, 3.3, 1.5, 0, false);
  lath('copper', [[3.55, 85.4], [3.55, 86.0], [3.0, 87.0], [2.4, 88.0], [2.2, 88.4]], { capBottom: true });
  lantern(B, cx, cz, 88.4, 93.0, 2.15, 0.9, 0, false);
  lath('copper', [[2.4, 93.0], [2.4, 93.6], [1.9, 94.8], [1.2, 98.0], [0.07, 119.4]], { capBottom: true });
  B.lathe('gold', cx, cz, [[0.01, 119.1], [0.45, 119.4], [0.55, 119.75], [0.45, 120.1], [0.01, 120.4]], 6, 0);
  B.box('gold', cx - 0.05, 120.3, cz - 0.05, cx + 0.05, 121.2, cz + 0.05);
  rooster(B, cx, 121.15, cz);
}

// open octagonal lantern: dark core, 8 corner columns, entablature
function lantern(B, cx, cz, y0, y1, r, core, rail, withRail) {
  const R8 = (a) => a / Math.cos(Math.PI / 8);
  B.lathe('copperDark', cx, cz, [[R8(core), y0], [R8(core), y1]], 8, Math.PI / 8);
  const top = y1 - 0.6;
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + (i / 8) * Math.PI * 2;
    const ux = Math.cos(a), uz = Math.sin(a);
    const cr = R8(r) - 0.2;
    B.obox('copper', cx + ux * cr, y0, cz + uz * cr, ux, uz, 0.45, top - y0, 0.45);
  }
  B.lathe('copper', cx, cz, [[R8(r + 0.15), top], [R8(r + 0.15), y1]], 8, Math.PI / 8, { capBottom: true, capTop: false });
  if (withRail) {
    for (let i = 0; i < 8; i++) {
      const a0 = Math.PI / 8 + (i / 8) * Math.PI * 2, a1 = a0 + Math.PI / 4;
      const p0 = [cx + Math.cos(a0) * R8(rail), cz + Math.sin(a0) * R8(rail)];
      const p1 = [cx + Math.cos(a1) * R8(rail), cz + Math.sin(a1) * R8(rail)];
      const mx = (p0[0] + p1[0]) / 2, mz = (p0[1] + p1[1]) / 2;
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const ux = (p1[0] - p0[0]) / len, uz = (p1[1] - p0[1]) / len;
      B.obox('copperDark', mx, y0 + 1.0, mz, ux, uz, len, 0.12, 0.12);
      B.obox('copperDark', p0[0], y0, p0[1], ux, uz, 0.14, 1.1, 0.14);
    }
  }
}

function rooster(B, cx, y0, cz) {
  // side silhouette in the XY plane (looking along Z), ~2.1 m tall, 0.12 thick
  const pts = [
    [-0.9, 0.0], [0.7, 0.0], [0.5, 0.3], [0.75, 0.55], [0.55, 1.05], [0.75, 1.4],
    [0.6, 1.75], [0.95, 1.55], [0.7, 1.95], [0.45, 2.1], [0.2, 1.9], [0.25, 1.4],
    [-0.1, 0.9], [-0.55, 1.25], [-1.05, 2.0], [-1.2, 1.4], [-1.0, 0.8],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const tris = THREE.ShapeUtils.triangulateShape(pts, []);
  const t = 0.06;
  const P = (p, zz) => [cx + p.x, y0 + p.y, cz + zz];
  for (const [a, b, c] of tris) {
    B.tri('gold', P(pts[a], t), P(pts[b], t), P(pts[c], t), [cx, y0 + 1, cz - 10]);
    B.tri('gold', P(pts[a], -t), P(pts[b], -t), P(pts[c], -t), [cx, y0 + 1, cz + 10]);
  }
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
    // outward test against the polygon centroid is unreliable for a
    // concave outline, so use the edge normal directly
    const nx = q.y - p.y, ny = -(q.x - p.x);
    const sign = ShapeArea(pts) > 0 ? 1 : -1;
    const ref = [cx + mx - nx * sign * 0.1, y0 + my - ny * sign * 0.1, cz];
    B.quad('gold', P(p, -t), P(q, -t), P(q, t), P(p, t), ref);
  }
}
function ShapeArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

// ---------------------------------------------------------------- public
let shared = null;
function sharedMaterials() {
  if (shared) return shared;
  const lam = (map, extra = {}) => new THREE.MeshLambertMaterial({ map, flatShading: true, ...extra });
  const cut = { alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  shared = {
    brick: lam(brickTexture()),
    copper: lam(copperTexture(false)),
    copperDark: lam(copperTexture(true)),
    stone: lam(stoneTexture()),
    gold: lam(goldTexture(), { emissive: 0x2a1c00 }),
    window: lam(windowTexture(), cut),
    opening: lam(openingTexture(), cut),
    door: lam(doorTexture(), cut),
    clock: lam(clockTexture(), cut),
  };
  return shared;
}

/**
 * Build St. Peter's Church. Returns a THREE.Group (one mesh per material,
 * ~2.5k triangles). Materials and textures are shared between calls.
 */
export function createStPetersChurch() {
  const B = new Builder();
  buildTower(B);
  buildBody(B);
  buildChoir(B);
  buildSpire(B);
  for (const p of Object.values(B.parts)) for (let i = 2; i < p.pos.length; i += 3) p.pos[i] += AXIS_Z;
  const g = B.toGroup(sharedMaterials());
  // pre-rotate so the group's axes match the map (north = -Z)
  const rot = THREE.MathUtils.degToRad(ST_PETERS_INFO.axisAngleDeg);
  for (const m of g.children) { m.geometry.rotateY(rot); m.geometry.computeBoundingSphere(); }
  g.name = 'StPetersChurch';
  g.userData = { ...ST_PETERS_INFO, mapPosition: [...ST_PETERS_INFO.mapPosition] };
  return g;
}

export default createStPetersChurch;
