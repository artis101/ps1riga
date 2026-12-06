// Riga Central Market (Rīgas Centrāltirgus) — five pavilions, surroundings and market life, 1990s.
// Procedural low-poly / PS1-style model. No external assets: every texture is generated here.
//
// Units: metres. +Y up. North is -Z, east is +X (already rotated to true north).
// Origin: centre of the five-pavilion ensemble at ground level; place the group at
// group.userData.mapPosition in the shared riga-map frame (three.js position = (x, h, -y)).
//
// Usage:
//   import { createCentralMarket } from './central_market.js';
//   const market = createCentralMarket();            // or { surroundings:false, life:false, ... }
//   market.position.fromArray(market.userData.mapPosition);
//   scene.add(market);
//
// Child groups (toggle .visible or drop them): 'pavilions', 'surroundings', 'life', 'backdrop'.
// Materials are stand-ins until the shared visual style lands: pass { materials: { name: material } }
// to swap any of them (names in CENTRAL_MARKET_MATERIALS), or edit PALETTE below.
//
// What is sourced and what is guessed is listed in README.md. Short version: every footprint,
// position and orientation comes from map data (central_market_data.js); the 20.5 m height comes from
// map data and written sources; facade and roof details, colours, signs and all market life are guesses.

import * as THREE from 'three';
import { MARKET_DATA as D } from './central_market_data.js';

// ---------------------------------------------------------------- palette (stand-ins, swappable)
export const PALETTE = {
  plaster: [198, 184, 146], plasterLight: [214, 203, 170], plinth: [112, 106, 96],
  glass: [44, 60, 68], glassLit: [96, 118, 124], mullion: [176, 170, 150],
  roof: [122, 136, 136], roofDark: [96, 108, 110], rust: [128, 92, 66], skylight: [164, 182, 184],
  asphalt: [92, 92, 90], paving: [124, 121, 112], cobble: [120, 114, 104], road: [72, 73, 74],
  water: [58, 84, 94], grass: [106, 120, 78], concrete: [140, 136, 126], gravel: [108, 100, 90],
  brickRed: [150, 92, 70], brickYellow: [186, 160, 110], facade: [172, 166, 150], kiosk: [120, 136, 132],
  tin: [108, 78, 66], wood: [128, 100, 70], sign: [38, 66, 62], signText: [226, 214, 176],
};

// ---------------------------------------------------------------- deterministic helpers
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (x, y, s = 0) => { const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return h - Math.floor(h); };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const DEG = Math.PI / 180;

function makeTex(w, h, fn) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = fn(x, y), i = ((h - 1 - y) * w + x) * 4; // y = 0 is the top row
    for (let k = 0; k < 3; k++) data[i + k] = Math.max(0, Math.min(255, c[k] | 0));
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
  return t;
}

// 3x5 bitmap font for the enamel signs (only the letters used)
const FONT = { A: '010101111101101', C: '011100100100011', E: '111100110100111', G: '011100101101011', I: '111010010010111',
  J: '001001001101010', K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101',
  O: '010101101101010', P: '110101110100100', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', Z: '111001010100111' };
export const SIGNS = ['GAĻA', 'PIENS', 'GASTRONOMIJA', 'SAKNES', 'ZIVIS', 'CENTRĀLTIRGUS']; // GUESS: wording of signs

// ---------------------------------------------------------------- textures
function buildTextures(P) {
  const T = {};
  const grime = (c, x, y, s, amt = 0.14) => mul(c, 1 - amt * hash(x, y, s) - amt * 0.6 * hash(x >> 2, y >> 3, s + 5));
  // pavilion side bay: 5.25 m wide x 8 m tall. pilasters, tall multi-pane window, plinth, cornice
  T.pavWall = makeTex(64, 64, (x, y) => {
    let c = P.plaster;
    if (x < 6 || x >= 58) c = P.plasterLight;
    if (x === 6 || x === 57) c = mul(P.plaster, 0.8);
    if (y < 4) c = P.plasterLight; if (y === 4) c = mul(P.plaster, 0.75);
    if (x >= 13 && x < 51 && y >= 11 && y < 47) {
      const wx = x - 13, wy = y - 11;
      c = (wx % 6 === 0 || wy % 6 === 0 || wx === 37 || wy === 35) ? P.mullion : (hash(wx / 6 | 0, wy / 6 | 0, 3) > 0.8 ? P.glassLit : P.glass);
      if (wx === 0 || wy === 0) c = mul(P.plaster, 0.7);
    }
    if (y >= 47 && y < 49 && x >= 12 && x < 52) c = P.plasterLight;
    if (y >= 56) c = P.plinth;
    c = grime(c, x, y, 1);
    if (y > 48 && y < 56) c = mul(c, 1 - 0.2 * hash(x >> 1, 0, 2) * (y - 48) / 8); // streaks above the plinth
    return c;
  });
  T.pavPlain = makeTex(32, 32, (x, y) => grime(y % 8 === 7 ? mul(P.plaster, 0.88) : P.plaster, x, y, 4, 0.12));
  T.trim = makeTex(16, 16, (x, y) => grime(y % 8 === 0 ? mul(P.plasterLight, 0.85) : P.plasterLight, x, y, 6, 0.08));
  T.door = makeTex(32, 32, (x, y) => { // 3.4 m wide entrance bay: double door, transom light
    let c = P.plaster;
    if (x >= 5 && x < 27 && y >= 3) {
      c = [74, 58, 44];
      if (y < 11) c = (x % 5 === 0 || y === 3 || y === 10) ? P.mullion : P.glassLit;
      else if (x === 15 || x === 16) c = [40, 32, 26];
      else if (y >= 14 && y < 23 && ((x >= 7 && x < 14) || (x >= 18 && x < 25))) c = P.glass;
      if (x === 5 || x === 26) c = mul(P.plaster, 0.7);
    }
    if (y >= 29) c = mix(c, P.plinth, 0.6);
    return grime(c, x, y, 7, 0.1);
  });
  // gable glazing: 3 m tile, 4x4 panes with a heavier bar every tile
  T.glass = makeTex(32, 32, (x, y) => {
    if (x === 0 || y === 0) return P.mullion;
    if (x % 8 === 0 || y % 8 === 0) return mul(P.mullion, 0.72);
    const k = hash(x >> 3, y >> 3, 9);
    return mul(k > 0.82 ? P.glassLit : k < 0.12 ? mul(P.glass, 0.7) : P.glass, 1 - 0.1 * hash(x, y, 2));
  });
  // roofing: 2 m tile of standing-seam sheet metal with rust blooms
  T.roof = makeTex(32, 32, (x, y) => {
    let c = x % 8 === 0 ? P.roofDark : P.roof;
    if (y === 15 && (x >> 3) % 2 === 0 || y === 31 && (x >> 3) % 2 === 1) c = P.roofDark;
    const r = hash(x >> 2, y >> 2, 11); if (r > 0.86) c = mix(c, P.rust, (r - 0.86) * 5);
    return grime(c, x, y, 12, 0.1);
  });
  T.skylight = makeTex(16, 16, (x, y) => (x % 8 === 0 || y % 8 === 0) ? P.roofDark : mul(P.skylight, 0.88 + 0.16 * hash(x >> 3, y >> 3, 13)));
  T.roofFlat = makeTex(16, 16, (x, y) => grime(mul(P.roofDark, 0.8), x, y, 14, 0.2));
  const flat = (col, seed, amt, n = 32) => makeTex(n, n, (x, y) => grime(col, x, y, seed, amt));
  T.asphalt = makeTex(32, 32, (x, y) => mul(P.asphalt, 0.9 + 0.2 * hash(x, y, 15) - (hash(x >> 3, y >> 3, 16) > 0.85 ? 0.12 : 0)));
  T.paving = makeTex(32, 32, (x, y) => (x % 16 === 0 || y % 16 === 0) ? mul(P.paving, 0.78) : mul(P.paving, 0.9 + 0.16 * hash(x >> 4, y >> 4, 17) + 0.06 * hash(x, y, 18)));
  T.cobble = makeTex(32, 32, (x, y) => {
    const row = y >> 3, cx = (x + (row & 1) * 4) & 7, cy = y & 7;
    return mul(P.cobble, (cx === 0 || cy === 0) ? 0.6 : 0.82 + 0.3 * hash((x + (row & 1) * 4) >> 3, row, 19));
  });
  T.road = flat(P.road, 20, 0.16);
  T.water = makeTex(32, 32, (x, y) => mul(P.water, 0.9 + 0.2 * hash(x >> 2, y, 21) + ((y + (x >> 3)) % 8 === 0 ? 0.12 : 0)));
  T.grass = flat(P.grass, 22, 0.25);
  T.concrete = makeTex(32, 32, (x, y) => { // dressed stone / concrete blocks
    const row = y >> 3, bx = (x + (row & 1) * 8) & 15;
    return grime((bx === 0 || (y & 7) === 0) ? mul(P.concrete, 0.72) : P.concrete, x, y, 23, 0.18);
  });
  T.gravel = flat(P.gravel, 24, 0.3);
  T.track = makeTex(16, 16, (x, y) => (x === 3 || x === 12) ? [70, 66, 64] : (y % 4 === 0 && x > 0 && x < 15) ? [86, 70, 56] : mul(P.gravel, 0.85 + 0.25 * hash(x, y, 25)));
  T.tramTrack = makeTex(16, 16, (x, y) => (x === 3 || x === 12) ? [60, 60, 62] : mul(P.cobble, ((x & 3) === 0 || (y & 3) === 0) ? 0.62 : 0.85 + 0.2 * hash(x >> 2, y >> 2, 26)));
  const brick = (col, seed) => makeTex(32, 32, (x, y) => { // warehouse bay 4 m x 3.4 m: arched window, shutter
    const row = y >> 1, bx = (x + (row & 1) * 2) & 3;
    let c = mul(col, (bx === 0 || (y & 1) === 0 && hash(x, y, seed) > 0.6) ? 0.84 : 0.94 + 0.12 * hash(x >> 2, row, seed));
    const wx = x - 10, wy = y - 8;
    if (wx >= 0 && wx < 12 && wy >= 0 && wy < 16 && !(wy < 2 && (wx < 2 || wx > 9))) {
      c = (wx === 0 || wx === 11 || wy === 0) ? mul(col, 0.6) : (wx === 5 || wx === 6 || wy === 8) ? [84, 78, 68] : (hash(x >> 2, y >> 2, seed + 1) > 0.5 ? P.glass : mul(P.glass, 0.7));
    }
    if (y >= 30) c = mul(col, 0.7); // floor band
    return grime(c, x, y, seed + 2, 0.12);
  });
  T.brickRed = brick(P.brickRed, 30); T.brickYellow = brick(P.brickYellow, 40);
  T.facade = makeTex(32, 32, (x, y) => { // plain plastered block, 3.5 m x 3.3 m bay
    let c = P.facade;
    if (x >= 9 && x < 23 && y >= 7 && y < 23) c = (x === 9 || x === 22 || y === 7 || x === 15 || y === 14) ? [206, 200, 186] : (hash(x >> 3, y >> 3, 50) > 0.6 ? P.glassLit : P.glass);
    if (y >= 30) c = mul(c, 0.82);
    return grime(c, x, y, 51, 0.16);
  });
  T.kiosk = makeTex(32, 32, (x, y) => { // 3 m panel kiosk: serving hatch, sheet-metal cladding
    let c = x % 8 === 0 ? mul(P.kiosk, 0.78) : P.kiosk;
    if (x >= 6 && x < 26 && y >= 8 && y < 19) c = (x === 6 || x === 25 || y === 8 || y === 18 || x === 16) ? [200, 196, 180] : (hash(x >> 2, y >> 2, 52) > 0.55 ? [150, 130, 84] : P.glass);
    if (y >= 19 && y < 21 && x >= 5 && x < 27) c = [190, 186, 170];
    if (y < 4) c = [150, 60, 50];
    return grime(c, x, y, 53, 0.18);
  });
  T.tin = makeTex(16, 16, (x, y) => grime(x % 4 === 0 ? mul(P.tin, 0.75) : P.tin, x, y, 54, 0.2));
  const stripes = (col) => makeTex(16, 16, (x, y) => mul((x >> 2) % 2 ? col : [222, 214, 196], 0.86 + 0.14 * hash(x, y, 55)));
  T.awning0 = stripes([52, 92, 132]); T.awning1 = stripes([158, 62, 52]); T.awning2 = stripes([70, 116, 76]);
  T.sign = makeTex(64, 64, (x, y) => {
    const k = y >> 3, ry = y & 7, s = SIGNS[k];
    if (!s) return P.sign;
    const x0 = (64 - s.length * 4) >> 1, ci = Math.floor((x - x0) / 4), gx = (x - x0) - ci * 4;
    let on = false;
    if (ci >= 0 && ci < s.length && gx < 3) {
      const ch = s[ci], base = ch === 'Ļ' ? 'L' : ch === 'Ā' ? 'A' : ch, g = FONT[base];
      if (ry >= 2 && ry < 7 && g) on = g[(ry - 2) * 3 + gx] === '1';
      if (ch === 'Ā' && ry === 0) on = true;
      if (ch === 'Ļ' && ry === 7 && gx === 1) on = true;
    }
    return on ? P.signText : mul(P.sign, 0.9 + 0.15 * hash(x, y, 56));
  });
  return T;
}

export const CENTRAL_MARKET_MATERIALS = ['pavWall', 'pavPlain', 'trim', 'door', 'glass', 'roof', 'skylight', 'roofFlat', 'asphalt',
  'paving', 'cobble', 'road', 'water', 'grass', 'concrete', 'gravel', 'track', 'tramTrack', 'brickRed', 'brickYellow', 'facade',
  'kiosk', 'tin', 'awning0', 'awning1', 'awning2', 'sign', 'vc'];

function buildMaterials(overrides = {}) {
  const T = buildTextures(PALETTE), M = {};
  const two = new Set(['pavPlain', 'tin', 'awning0', 'awning1', 'awning2', 'roof']);
  const ground = new Set(['asphalt', 'paving', 'cobble', 'road', 'water', 'grass', 'roofFlat', 'gravel']);
  for (const n of CENTRAL_MARKET_MATERIALS) {
    if (overrides[n]) { M[n] = overrides[n]; continue; }
    M[n] = n === 'vc' ? new THREE.MeshLambertMaterial({ vertexColors: true })
      : new THREE.MeshLambertMaterial({ map: T[n], side: two.has(n) ? THREE.DoubleSide : THREE.FrontSide });
    M[n].name = 'centralMarket/' + n;
    // big ground polygons swim badly under PS1 affine mapping; viewers may honour this hint
    if (ground.has(n)) {
      M[n].userData.affine = false;
      if (M[n].map) { M[n].map.generateMipmaps = true; M[n].map.minFilter = THREE.NearestMipmapNearestFilter; M[n].map.needsUpdate = true; }
    }
  }
  return M;
}

// ---------------------------------------------------------------- geometry builder (merges per material)
class Builder {
  constructor() { this.bins = {}; this.m = new THREE.Matrix4(); this.stack = []; this.col = [1, 1, 1]; this.v = new THREE.Vector3(); }
  at(x, y, z, rotY, fn) {
    this.stack.push(this.m.clone());
    this.m.multiply(new THREE.Matrix4().makeRotationY(rotY).setPosition(x, y, z));
    fn(); this.m = this.stack.pop();
  }
  color(c) { this.col = [c[0] / 255, c[1] / 255, c[2] / 255]; return this; }
  tri(mat, a, b, c, ua = [0, 0], ub = [1, 0], uc = [1, 1]) {
    const bin = this.bins[mat] || (this.bins[mat] = { p: [], u: [], c: [] });
    for (const [p, u] of [[a, ua], [b, ub], [c, uc]]) {
      this.v.set(p[0], p[1], p[2]).applyMatrix4(this.m);
      bin.p.push(this.v.x, this.v.y, this.v.z); bin.u.push(u[0], u[1]); bin.c.push(this.col[0], this.col[1], this.col[2]);
    }
  }
  // a = bottom-left, b = bottom-right, c = top-right, d = top-left (seen from the front)
  quad(mat, a, b, c, d, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    this.tri(mat, a, b, c, [u0, v0], [u1, v0], [u1, v1]); this.tri(mat, a, c, d, [u0, v0], [u1, v1], [u0, v1]);
  }
  // vertical wall from (x0,z0) to (x1,z1); front faces the right-hand side of the direction of travel
  wall(mat, x0, z0, x1, z1, y0, y1, { mu = 4, mv = 4, fit = false, vfit = false, seg = 0, y0b = y0, y1b = y1 } = {}) {
    const len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.05) return;
    const ur = fit ? Math.max(1, Math.round(len / mu)) : len / mu;
    const vr = vfit ? Math.max(1, Math.round((y1 - y0) / mv)) : (y1 - y0) / mv, vb = vfit ? 0 : y0 / mv;
    const n = seg || Math.max(1, Math.ceil(ur / 2));
    for (let i = 0; i < n; i++) {
      const s = i / n, t = (i + 1) / n, L = (a, b, k) => a + (b - a) * k;
      this.quad(mat, [L(x0, x1, s), L(y0, y0b, s), L(z0, z1, s)], [L(x0, x1, t), L(y0, y0b, t), L(z0, z1, t)],
        [L(x0, x1, t), L(y1, y1b, t), L(z0, z1, t)], [L(x0, x1, s), L(y1, y1b, s), L(z0, z1, s)], ur * s, vb, ur * t, vb + vr);
    }
  }
  // axis-aligned box; (cx, cz) centre, y0 base. sides get mat, top gets top (or mat)
  box(mat, cx, y0, cz, sx, sy, sz, { top = mat, mu = 4, mv = 4, fit = false, vfit = false, noTop = false, bottom = false } = {}) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, z0 = cz - sz / 2, z1 = cz + sz / 2, y1 = y0 + sy, o = { mu, mv, fit, vfit };
    this.wall(mat, x0, z1, x1, z1, y0, y1, o); this.wall(mat, x1, z1, x1, z0, y0, y1, o);
    this.wall(mat, x1, z0, x0, z0, y0, y1, o); this.wall(mat, x0, z0, x0, z1, y0, y1, o);
    if (!noTop) this.quad(top, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 0, sx / mu, sz / mu);
    if (bottom) this.quad(top, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, 0, sx / mu, sz / mu);
  }
  // flat polygon cap at height y from a flat [east, north, ...] ring (+ optional holes), facing up
  cap(mat, ring, y, { holes = [], m = 4 } = {}) {
    const V = (r) => { const o = []; for (let i = 0; i < r.length; i += 2) o.push(new THREE.Vector2(r[i], r[i + 1])); return o; };
    const c = V(ring), hs = holes.map(V), all = c.concat(...hs);
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(c, hs)) {
      let a = all[i], b = all[j], d = all[k];
      if ((b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x) < 0) [b, d] = [d, b]; // ccw in (east, north) = up-facing
      this.tri(mat, [a.x, y, -a.y], [b.x, y, -b.y], [d.x, y, -d.y], [a.x / m, a.y / m], [b.x / m, b.y / m], [d.x / m, d.y / m]);
    }
  }
  // extruded prism from a ccw [east, north, ...] ring
  prism(mat, ring, y0, y1, { top = mat, mu = 4, mv = 4, fit = false, vfit = false, noTop = false } = {}) {
    const n = ring.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.wall(mat, ring[i * 2], -ring[i * 2 + 1], ring[j * 2], -ring[j * 2 + 1], y0, y1, { mu, mv, fit, vfit });
    }
    if (!noTop) this.cap(top, ring, y1);
  }
  build(M, name) {
    const g = new THREE.Group(); g.name = name; let tris = 0;
    for (const [mat, bin] of Object.entries(this.bins)) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(bin.p, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(bin.u, 2));
      if (mat === 'vc') geo.setAttribute('color', new THREE.Float32BufferAttribute(bin.c, 3));
      geo.computeVertexNormals(); // non-indexed, so faces stay flat
      const mesh = new THREE.Mesh(geo, M[mat]); mesh.name = name + '/' + mat; g.add(mesh); tris += bin.p.length / 9;
    }
    g.userData.triangles = tris;
    return g;
  }
}

// ---------------------------------------------------------------- one pavilion
// Local frame: X along the length, Z across, origin at the centre of the footprint.
// SOURCED: length, width, height 20.5 m, arched hangar roof, glazed gable ends.
// GUESS: every proportion below (aisle width, wall heights, bay rhythm, lantern, portal, pylons).
export const PAVILION = { aisleH: 7.6, spring: 8.6, baseH: 9.4, lanternHalf: 3.0, lanternRise: 1.3, bay: 5.25, arcSegs: 12 };

function pavilion(b, { len, wid, aisle, H, sign }) {
  const hl = len / 2, hw = wid / 2, nw = hw - aisle, K = PAVILION;
  const Hr = H - K.lanternRise, rise = Hr - K.spring, N = K.arcSegs;
  const prof = []; // arch profile from +Z eave over the top to -Z eave
  for (let i = 0; i <= N; i++) { const t = Math.PI * i / N; prof.push([nw * Math.cos(t), K.spring + rise * Math.sin(t)]); }
  // roof skin, split along the length so PS1 texture warp stays bounded
  const nx = Math.round(len / 9);
  let arc = 0;
  for (let i = 0; i < N; i++) {
    const [z0, y0] = prof[i], [z1, y1] = prof[i + 1], d = Math.hypot(z1 - z0, y1 - y0);
    const glazed = i === 3 || i === N - 4, mat = glazed ? 'skylight' : 'roof';
    for (let k = 0; k < nx; k++) {
      const xa = -hl + len * k / nx, xb = -hl + len * (k + 1) / nx;
      if (glazed && (k === 0 || k === nx - 1)) { b.quad('roof', [xa, y0, z0], [xb, y0, z0], [xb, y1, z1], [xa, y1, z1], xa / 2, arc / 2, xb / 2, (arc + d) / 2); continue; }
      b.quad(mat, [xa, y0, z0], [xb, y0, z0], [xb, y1, z1], [xa, y1, z1], xa / 2, arc / 2, xb / 2, (arc + d) / 2);
    }
    arc += d;
  }
  // ridge lantern with glazed sides
  const lx = hl - 7, lh = K.lanternHalf, ly = Hr - 0.6;
  b.box('skylight', 0, ly, 0, lx * 2, H - ly, lh * 2, { top: 'roof', mu: 2, mv: 2, fit: true });
  // side aisles (or plain nave walls when there is no aisle)
  const bays = Math.round(len / K.bay);
  for (const s of [1, -1]) {
    const o = { mu: K.bay, mv: 8, fit: true, vfit: true, seg: bays };
    if (aisle > 0) {
      if (s > 0) b.wall('pavWall', -hl, hw, hl, hw, 0, K.aisleH, o); else b.wall('pavWall', hl, -hw, -hl, -hw, 0, K.aisleH, o);
      for (let k = 0; k < nx; k++) { // lean-to roof up to the springing
        const xa = -hl + len * k / nx, xb = -hl + len * (k + 1) / nx;
        const A = [xa, K.aisleH, s * hw], B = [xb, K.aisleH, s * hw], C = [xb, K.spring, s * nw], E = [xa, K.spring, s * nw];
        if (s > 0) b.quad('roof', A, B, C, E, xa / 2, 0, xb / 2, aisle / 2); else b.quad('roof', B, A, E, C, xa / 2, 0, xb / 2, aisle / 2);
      }
    } else if (s > 0) b.wall('pavWall', -hl, hw, hl, hw, 0, K.spring, o); else b.wall('pavWall', hl, -hw, -hl, -hw, 0, K.spring, o);
  }
  // both gable ends: build the +X end, then the same thing turned half a turn
  for (const turn of [0, Math.PI]) b.at(0, 0, 0, turn, () => gableEnd(b, { hl, hw, nw, Hr, rise, sign }));
}

function gableEnd(b, { hl, hw, nw, Hr, rise, sign }) {
  const K = PAVILION, x = hl;
  const ho = nw + 0.7, hi = nw - 1.7, Ro = rise + 1.0, Ri = rise - 1.4, sill = K.baseH + 0.9;
  const yOut = (z) => K.spring + Ro * Math.sqrt(Math.max(0, 1 - (z / ho) ** 2));
  const yIn = (z) => Math.abs(z) >= hi ? 0 : K.spring + Ri * Math.sqrt(1 - (z / hi) ** 2);
  // facing +X: the viewer's left is +Z. vq draws a quad whose top edge may slope
  const vq = (mat, zl, zr, yb, ytl, ytr, m, dx = 0) => {
    if (ytl - yb < 0.02 && ytr - yb < 0.02) return;
    b.quad(mat, [x + dx, yb, zl], [x + dx, yb, zr], [x + dx, Math.max(ytr, yb), zr], [x + dx, Math.max(ytl, yb), zl], -zl / m, yb / m, -zr / m, Math.max(ytl, ytr) / m);
  };
  // base storey across the full width, pavilion bays; the portal covers the middle
  b.wall('pavWall', x, hw, x, -hw, 0, K.baseH, { mu: K.bay, mv: K.baseH, fit: true, vfit: true });
  // gable field in columns: masonry rim and piers, glazing in five bays
  const piers = [[-10.3, -9.2], [-4.6, -3.5], [3.5, 4.6], [9.2, 10.3]].map(([a, c]) => [a * hi / 13.3, c * hi / 13.3]);
  const cuts = [-ho, ho, -hi, hi, ...piers.flat()];
  for (let z = -hi + 1.6; z < hi - 0.5; z += 1.6) if (cuts.every((c) => Math.abs(c - z) > 0.5)) cuts.push(z);
  const zs = cuts.sort((p, q) => q - p); // from +Z (left) to -Z
  for (let i = 0; i < zs.length - 1; i++) {
    const zl = zs[i], zr = zs[i + 1];
    const mid = (zl + zr) / 2, solid = Math.abs(mid) > hi || piers.some(([a, c]) => mid > a && mid < c);
    const ol = Math.max(yOut(zl), K.baseH), or = Math.max(yOut(zr), K.baseH);
    const il = Math.min(Math.max(yIn(zl), sill), ol), ir = Math.min(Math.max(yIn(zr), sill), or);
    if (solid || (il <= sill + 0.05 && ir <= sill + 0.05)) { vq('pavPlain', zl, zr, K.baseH, ol, or, 4); continue; }
    vq('pavPlain', zl, zr, K.baseH, sill, sill, 4);
    vq('glass', zl, zr, sill, il, ir, 3);
    b.quad('pavPlain', [x, il, zl], [x, ir, zr], [x, or, zr], [x, ol, zl], -zl / 4, il / 4, -zr / 4, ol / 4);
  }
  // cornice, stepped crest, corner pylons
  b.box('trim', x + 0.15, K.baseH - 0.45, 0, 0.9, 0.55, hw * 2 + 0.6, { mu: 2, mv: 2 });
  b.box('trim', x - 0.1, yOut(0) - 0.3, 0, 1.0, 1.5, 6.0, { mu: 2, mv: 2 });
  b.box('trim', x - 0.1, yOut(0) + 1.2, 0, 0.8, 0.8, 3.2, { mu: 2, mv: 2 });
  for (const s of [1, -1]) {
    b.box('pavPlain', x - 0.5, 0, s * (hw - 1.5), 2.6, K.baseH + 1.6, 3.4);
    b.box('trim', x - 0.5, K.baseH + 1.6, s * (hw - 1.5), 2.0, 0.9, 2.6, { mu: 2, mv: 2 });
  }
  // entrance portal: three doors, canopy, enamel sign
  const pw = 10.2, ph = 6.2, pd = 1.6;
  b.box('pavPlain', x + pd / 2 - 0.05, 0, 0, pd + 0.1, ph, pw);   // back face 10 cm inside the hall, never in the gable wall's plane
  b.wall('door', x + pd + 0.02, pw / 2, x + pd + 0.02, -pw / 2, 0, 4.2, { mu: pw / 3, mv: 4.2, fit: true, vfit: true, seg: 3 });
  b.box('roofFlat', x + pd + 0.9, 4.3, 0, 2.6, 0.25, pw + 1.2, { bottom: true });
  const k = SIGNS.indexOf(sign), sw = 8.4, sh = sw / 8;
  if (k >= 0) b.quad('sign', [x + pd + 0.05, 4.75, sw / 2], [x + pd + 0.05, 4.75, -sw / 2], [x + pd + 0.05, 4.75 + sh, -sw / 2], [x + pd + 0.05, 4.75 + sh, sw / 2], 0, 1 - (k + 1) / 8, 1, 1 - k / 8);
}

// ---------------------------------------------------------------- surroundings from map data
function surroundings(b) {
  const R = 290;
  // water sheet under everything, land with the canal and river cut out, quay walls
  b.quad('water', [-R, -1.6, R], [R, -1.6, R], [R, -1.6, -R], [-R, -1.6, -R], 0, 0, R / 4, R / 4);
  for (const l of D.land) {
    for (const ring of [l.o, ...l.h]) {
      const n = ring.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, x0 = ring[i * 2], y0 = ring[i * 2 + 1], x1 = ring[j * 2], y1 = ring[j * 2 + 1];
        if ((Math.abs(x0) > R - 1 && Math.abs(x1) > R - 1) || (Math.abs(y0) > R - 1 && Math.abs(y1) > R - 1)) continue; // edge of the tile
        b.wall('concrete', x0, -y0, x1, -y1, -1.6, 0, { mu: 4, mv: 2 });
      }
    }
  }
  const TILE = { road: 6, cobble: 1.6, grass: 5, paving: 6, asphalt: 6 };
  // each ground material on its own height, 1 cm apart, so overlapping map polygons never share a plane
  const GY = { grass: 0, cobble: 0.01, paving: 0.02, asphalt: 0.03, road: 0.04 };
  for (const [k, polys] of Object.entries(D.ground)) for (const g of polys) b.cap(k, g.o, GY[k] || 0, { holes: g.h, m: TILE[k] });
  const strip = (mat, line, w, y, mu, ext = 0.4) => {
    for (let i = 0; i + 3 < line.length; i += 2) {
      let x0 = line[i], z0 = -line[i + 1], x1 = line[i + 2], z1 = -line[i + 3];
      const len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.3) continue;
      const dx = (x1 - x0) / len, dz = (z1 - z0) / len, e = ext, px = -dz * w / 2, pz = dx * w / 2;
      x0 -= dx * e; z0 -= dz * e; x1 += dx * e; z1 += dz * e;
      const ys = y + ((i >> 1) % 2) * 0.004;   // neighbouring segments overlap at the joint: keep them 4 mm apart
      b.quad(mat, [x0 + px, ys, z0 + pz], [x1 + px, ys, z1 + pz], [x1 - px, ys, z1 - pz], [x0 - px, ys, z0 - pz], 0, 0, (len + 2 * e) / mu, 1);
    }
  };
  D.tram.forEach((t, i) => strip('tramTrack', t, 1.7, 0.05 + (i % 7) * 0.008, 1.7, 0));   // above every ground layer; crossing tracks 8 mm apart
  // railway embankment (GUESS: 5.5 m high, uniform) with tracks on top
  for (const e of D.embankment) b.prism('concrete', e, 0, 5.5, { top: 'gravel', mu: 4, mv: 2 });
  D.rails.forEach((r, i) => strip('track', r, 2.4, 5.56 + (i % 8) * 0.008, 2.4));   // parallel and crossing tracks 8 mm apart
  // context buildings
  D.context.forEach((c, i) => {
    const h = c.h + (i % 11) * 0.006, small = c.h < 5.6;   // overlapping map footprints of equal height: roofs 6 mm apart
    const mat = c.k === 'w' ? (hash(i, 1, 3) > 0.45 ? 'brickRed' : 'brickYellow') : small ? 'kiosk' : 'facade';
    const o = mat === 'kiosk' ? { mu: 3, mv: h, fit: true, vfit: true } : { mu: mat === 'facade' ? 3.5 : 4, mv: mat === 'facade' ? 3.3 : 3.4, fit: true, vfit: true };
    if (c.k === 's') { // open shelter: roof on posts
      const ring = c.p || rectRing(c.r);
      b.prism('tin', ring, h - 0.3, h, { mu: 2, mv: 2 });
      for (let k = 0; k < ring.length; k += 2) b.color([70, 72, 74]).box('vc', ring[k] * 0.96 + (c.r ? c.r[0] : ring[0]) * 0.04, 0, -(ring[k + 1] * 0.96 + (c.r ? c.r[1] : ring[1]) * 0.04), 0.2, h - 0.3, 0.2, { noTop: true });
      return;
    }
    if (!c.r) { b.prism(mat, c.p, 0, h, { ...o, top: 'roofFlat' }); return; }
    const [cx, cy, len, wid, ang] = c.r;
    b.at(cx, 0, -cy, ang * DEG, () => {
      if (c.f !== 'g') { b.box(mat, 0, 0, 0, len, h, wid, { ...o, top: 'roofFlat' }); return; }
      const rise = Math.min(wid * 0.3, 4.2), he = Math.max(2.4, h - rise), hl = len / 2, hw = wid / 2, ov = 0.4;
      b.box(mat, 0, 0, 0, len, he, wid, { ...o, noTop: true, mv: mat === 'kiosk' ? he : o.mv });
      for (const s of [1, -1]) { // gable triangles and roof planes
        b.tri('pavPlain', [s * hl, he, s * hw], [s * hl, he, -s * hw], [s * hl, he + rise, 0], [0, 0], [wid / 4, 0], [wid / 8, rise / 4]);
        const n = Math.ceil(len / 9), Lr = len + 2 * ov; // split long roofs so affine warp stays small
        for (let q = 0; q < n; q++) {
          const xa = -hl - ov + Lr * q / n, xb = -hl - ov + Lr * (q + 1) / n;
          const A = [xa, he - 0.15, s * (hw + ov)], B = [xb, he - 0.15, s * (hw + ov)], C = [xb, he + rise, 0], E = [xa, he + rise, 0];
          if (s > 0) b.quad('tin', A, B, C, E, xa / 2, 0, xb / 2, 2); else b.quad('tin', B, A, E, C, xa / 2, 0, xb / 2, 2);
        }
      }
    });
  });
  // covered open-air rows: tin roofs on posts
  for (const s of D.sheds) {
    b.prism('tin', s.p, s.h - 0.35, s.h, { mu: 2, mv: 2 });
    for (let k = 0; k < s.p.length; k += 2) b.color([70, 72, 74]).box('vc', s.p[k], 0, -s.p[k + 1], 0.25, s.h - 0.35, 0.25, { noTop: true });
  }
}
function rectRing([cx, cy, len, wid, ang]) {
  const c = Math.cos(ang * DEG), s = Math.sin(ang * DEG), o = [];
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) o.push(cx + u * len / 2 * c - v * wid / 2 * s, cy + u * len / 2 * s + v * wid / 2 * c);
  return o;
}

// ---------------------------------------------------------------- market life (all GUESS / invented)
const PRODUCE = [[160, 52, 44], [98, 128, 62], [140, 112, 76], [200, 124, 48], [206, 186, 70], [190, 110, 130], [226, 220, 204], [150, 160, 168], [92, 54, 96], [182, 70, 50]];
const COATS = [[84, 84, 88], [112, 96, 78], [56, 64, 86], [86, 98, 76], [116, 62, 60], [146, 138, 122], [60, 58, 56], [130, 110, 60], [70, 100, 120]];
const SCARVES = [[168, 56, 50], [220, 214, 200], [60, 90, 140], [196, 160, 60], [90, 70, 60], [200, 120, 140]];
const SKIN = [214, 176, 148];

let personSeq = 0;
function person(b, r, x, z, rot, seller = false) {
  b.at(x, 0, z, rot, () => {
    // heights in 8 mm steps with a per-person phase, so two figures the random placement overlaps never share a plane
    const h = 0.92 + Math.round(r() * 0.14 / 0.04) * 0.04 + (personSeq++ % 7) * 0.0057, coat = COATS[(r() * COATS.length) | 0], long = seller || r() < 0.55, side = { noTop: true };
    if (long) {
      b.color(coat).box('vc', 0, 0.36 * h, 0, 0.46, 1.04 * h, 0.27);
      b.color([52, 48, 46]).wall('vc', -0.15, 0.09, 0.15, 0.09, 0, 0.36 * h); b.wall('vc', 0.15, -0.09, -0.15, -0.09, 0, 0.36 * h);
    }
    else {
      b.color(coat).box('vc', 0, 0.8 * h, 0, 0.48, 0.6 * h, 0.28);
      b.color(mul(COATS[(r() * 4) | 0], 0.6)).box('vc', 0, 0, 0, 0.32, 0.8 * h, 0.2, side);
    }
    const hat = r(), top = seller || hat < 0.45 ? SCARVES[(r() * SCARVES.length) | 0] : hat < 0.75 ? [58, 52, 48] : [120, 100, 80];
    const y0 = 1.42 * h, y1 = y0 + 0.25, e = 0.11;
    b.color(SKIN).wall('vc', -e, e, e, e, y0, y1);                       // face
    b.color(top).wall('vc', e, e, e, -e, y0, y1); b.wall('vc', e, -e, -e, -e, y0, y1); b.wall('vc', -e, -e, -e, e, y0, y1);
    b.quad('vc', [-e, y1, e], [e, y1, e], [e, y1, -e], [-e, y1, -e]);    // headscarf, cap or hair
    if (!seller && r() < 0.6) b.color(r() < 0.5 ? [222, 222, 214] : [60, 80, 130]).wall('vc', 0.36, 0.17, 0.36, -0.13, 0.3 * h, 0.3 * h + 0.34); b.wall('vc', 0.26, 0.17, 0.36, 0.17, 0.3 * h, 0.3 * h + 0.34); // shopping bag
  });
}

function stall(b, r, [x, y, ang, inShed], people) {
  b.at(x, 0, -y, ang * DEG, () => { // local: counter along X, customers on +Z, seller on -Z
    b.color(mul([128, 100, 70], 0.8 + r() * 0.3)).box('vc', 0, 0, 0, 2.7, 0.88, 0.95, { noTop: true });
    for (let k = 0; k < 3; k++) { // tilted display trays
      const c = PRODUCE[(r() * PRODUCE.length) | 0], x0 = -1.3 + k * 0.88, x1 = x0 + 0.82;
      b.color(c).quad('vc', [x0, 0.9, 0.45], [x1, 0.9, 0.45], [x1, 1.14, -0.4], [x0, 1.14, -0.4]);
    }
    if (!inShed) {
      const aw = 'awning' + ((r() * 3) | 0);
      b.quad(aw, [-1.55, 2.0, 1.25], [1.55, 2.0, 1.25], [1.55, 2.45, -1.0], [-1.55, 2.45, -1.0], 0, 0, 3, 1);
      b.quad(aw, [-1.55, 1.8, 1.25], [1.55, 1.8, 1.25], [1.55, 2.0, 1.25], [-1.55, 2.0, 1.25], 0, 0, 3, 0.2);
      b.color([78, 76, 72]);
      for (const s of [-1, 1]) b.wall('vc', s * 1.5 + 0.05, 1.2, s * 1.5 - 0.05, 1.2, 0, 2.0);
    } else r();
    if (r() < 0.3) b.color([150, 122, 84]).box('vc', 1.2 - r() * 2.4, 0, -1.5, 0.6, 0.4 + ((r() * 3) | 0) * 0.3, 0.45); // spare crates
    if (people) {
      if (r() < 0.6) person(b, r, (r() - 0.5) * 1.2, -0.95, 0, true);
      const n = r() < 0.5 ? 0 : r() < 0.85 ? 1 : 2;
      for (let k = 0; k < n; k++) person(b, r, (r() - 0.5) * 2.4, 1.1 + r() * 1.6, Math.PI + (r() - 0.5) * 1.5);
    }
  });
}

let carSeq = 0;
function car(b, r, x, z, rot) {
  b.at(x, (carSeq++ % 16) * 0.004, z, rot, () => {   // cars that the random placement overlaps never share a roof plane
    const kind = r(), col = [[196, 60, 44], [222, 214, 190], [70, 96, 130], [206, 176, 64], [92, 120, 92], [150, 152, 150], [120, 44, 40], [226, 226, 222]][(r() * 8) | 0];
    const dark = [42, 50, 56], tyre = [34, 34, 36];
    if (kind < 0.62) { // boxy three-box saloon
      b.color(col).box('vc', 0, 0.3, 0, 4.1, 0.55, 1.6);
      b.color(dark).box('vc', -0.15, 0.85, 0, 2.0, 0.5, 1.42, { noTop: true });
      b.color(mul(col, 0.92)).box('vc', -0.15, 1.35, 0, 1.9, 0.05, 1.44);
      for (const [wx, wz] of [[1.3, 0.72], [1.3, -0.72], [-1.3, 0.72], [-1.3, -0.72]]) b.color(tyre).box('vc', wx, 0, wz, 0.6, 0.6, 0.22);
    } else if (kind < 0.86) { // forward-control minibus
      b.color(col).box('vc', 0, 0.35, 0, 4.9, 0.85, 1.95);
      b.color(dark).box('vc', 0, 1.2, 0, 4.8, 0.55, 1.9, { noTop: true });
      b.color([226, 222, 210]).box('vc', 0, 1.75, 0, 4.9, 0.2, 1.95);
      for (const [wx, wz] of [[1.6, 0.9], [1.6, -0.9], [-1.5, 0.9], [-1.5, -0.9]]) b.color(tyre).box('vc', wx, 0, wz, 0.66, 0.66, 0.22);
    } else { // delivery lorry with tarpaulin body
      b.color([86, 110, 140]).box('vc', 2.3, 0.6, 0, 1.9, 1.7, 2.3);
      b.color(dark).box('vc', 2.75, 1.5, 0, 1.05, 0.6, 2.2, { noTop: true });
      b.color([112, 118, 96]).box('vc', -1.1, 0.9, 0, 4.6, 2.2, 2.4);
      for (const [wx, wz] of [[2.3, 1.07], [2.3, -1.07], [-2.0, 1.07], [-2.0, -1.07]]) b.color(tyre).box('vc', wx, 0, wz, 0.95, 0.95, 0.3);
    }
  });
}

function tram(b, x, z, rot) { // GUESS: two-tone four-axle tram, livery colours invented
  b.at(x, 0, z, rot, () => {
    b.color([150, 52, 44]).box('vc', 0, 0.35, 0, 14, 1.0, 2.5);
    b.color([44, 52, 58]).box('vc', 0, 1.35, 0, 13.8, 0.9, 2.44, { noTop: true });
    b.color([224, 214, 186]).box('vc', 0, 2.25, 0, 14, 0.75, 2.5);
    b.color([60, 60, 62]).box('vc', -3.5, 0, 0, 2.2, 0.35, 2.0);
    b.color([60, 60, 62]).box('vc', 3.5, 0, 0, 2.2, 0.35, 2.0);
    b.color([50, 50, 52]).box('vc', 2.5, 3.0, 0, 1.6, 0.7, 0.12, { noTop: true });
  });
}

function life(b, { density = 1, people = true, seed = 1994 } = {}) {
  const r = rng(seed);
  D.stalls.forEach((s, i) => { if (hash(i, 7, seed) < density) stall(b, rng(seed + i * 31), s, people); });
  // traffic on the bigger streets, parked cars on the smaller ones
  for (const road of D.roads) {
    if (road.w < 7) continue;
    for (let i = 0; i + 3 < road.l.length; i += 2) {
      const x0 = road.l[i], z0 = -road.l[i + 1], x1 = road.l[i + 2], z1 = -road.l[i + 3], len = Math.hypot(x1 - x0, z1 - z0);
      for (let d = 10 + r() * 14; d < len - 6; d += 16 + r() * 30) {
        if (r() > 0.55 * density) continue;
        const side = r() < 0.5 ? 1 : -1, off = side * road.w * (road.w >= 9 ? 0.22 : 0.36), dx = (x1 - x0) / len, dz = (z1 - z0) / len;
        car(b, r, x0 + dx * d - dz * off, z0 + dz * d + dx * off, Math.atan2(-dz, dx) + (side > 0 ? 0 : Math.PI));
      }
    }
  }
  // one tram on the line nearest the market, and walkers scattered over the squares
  let best = null;
  for (const t of D.tram) for (let i = 0; i + 3 < t.length; i += 2) {
    const mx = (t[i] + t[i + 2]) / 2, my = (t[i + 1] + t[i + 3]) / 2, len = Math.hypot(t[i + 2] - t[i], t[i + 3] - t[i + 1]), d = Math.hypot(mx, my) - len;
    if (len > 16 && (!best || d < best.d)) best = { d, mx, my, a: Math.atan2(t[i + 3] - t[i + 1], t[i + 2] - t[i]) };
  }
  if (best) tram(b, best.mx, -best.my, best.a);
  if (people) for (const s of D.squares) {
    const n = Math.round(s.p.length * 0.4 * density);
    for (let k = 0; k < n; k++) {
      const i = ((r() * s.p.length / 2) | 0) * 2, j = ((r() * s.p.length / 2) | 0) * 2, t = 0.2 + r() * 0.6;
      person(b, r, s.p[i] + (s.p[j] - s.p[i]) * t, -(s.p[i + 1] + (s.p[j + 1] - s.p[i + 1]) * t), r() * 6.28);
    }
  }
}

// ---------------------------------------------------------------- distant backdrop (crude stand-in)
// The Academy of Sciences tower is the skyline behind the market. Real position and 107 m height
// from map data; the massing is a GUESS and should be replaced by a proper landmark module.
export const ACADEMY_LOCAL_XY = [391.6, -111.0];
function backdrop(b) {
  b.at(ACADEMY_LOCAL_XY[0], 0, -ACADEMY_LOCAL_XY[1], 20 * DEG, () => {
    const o = { mu: 3.5, mv: 3.3, fit: true, vfit: true, top: 'roofFlat' };
    b.box('facade', 0, 0, 0, 78, 22, 34, o);
    b.box('facade', 0, 22, 0, 40, 18, 28, o);
    b.box('facade', 0, 40, 0, 24, 26, 22, o);
    b.box('facade', 0, 66, 0, 15, 14, 15, o);
    b.box('facade', 0, 80, 0, 8, 9, 8, o);
    for (const s of [1, -1]) { // spire
      b.tri('roofFlat', [-2.5, 89, s * 2.5], [2.5, 89, s * 2.5], [0, 107, 0]);
      b.tri('roofFlat', [s * 2.5, 89, 2.5], [s * 2.5, 89, -2.5], [0, 107, 0]);
    }
  });
}

// ---------------------------------------------------------------- assembly
export const CENTRAL_MARKET_INFO = {
  name: 'Rīgas Centrāltirgus', built: '1924–1930', originMapXY: D.origin_map_xy, originLonLat: D.origin_lonlat,
  pavilions: D.pavilions.map((p) => ({ key: p.key, name: p.name, centreLocalXY: p.c, length: p.len, width: p.wid, bearingDegCcwFromEast: p.ang })),
};
const SIGN_FOR = { meat: 'GAĻA', dairy: 'PIENS', gastronomy: 'GASTRONOMIJA', vegetable: 'SAKNES', fish: 'ZIVIS' };
export const PAVILION_HEIGHT = 20.5; // SOURCED for the four smaller halls; GUESS for the meat hall (map data says 18 m)

export function createCentralMarket(opts = {}) {
  const o = { surroundings: true, life: true, backdrop: true, density: 1, people: true, seed: 1994, materials: {}, ...opts };
  const M = buildMaterials(o.materials);
  const root = new THREE.Group(); root.name = 'central-market';

  const b = new Builder();
  for (const p of D.pavilions) {
    const meat = p.key === 'meat';
    b.at(p.c[0], 0, -p.c[1], p.ang * DEG, () => pavilion(b, { len: p.len, wid: p.wid, aisle: meat ? 0 : 4.0, H: PAVILION_HEIGHT, sign: SIGN_FOR[p.key] }));
  }
  const low = { mu: PAVILION.bay, mv: 8, fit: true, vfit: true, top: 'roofFlat' };
  for (const a of D.meat_annexes) b.prism('pavWall', a, 0, 8.0, low);   // GUESS: annex height
  for (const l of D.links) b.prism('pavWall', l.p, 0, 7.0, low);        // GUESS: link height
  root.add(b.build(M, 'pavilions'));

  if (o.surroundings) { const s = new Builder(); surroundings(s); root.add(s.build(M, 'surroundings')); }
  if (o.life) { const l = new Builder(); life(l, o); root.add(l.build(M, 'life')); }
  if (o.backdrop) { const k = new Builder(); backdrop(k); root.add(k.build(M, 'backdrop')); }

  root.userData = {
    mapPosition: [D.origin_map_xy[0], 0, -D.origin_map_xy[1]],
    info: CENTRAL_MARKET_INFO, materials: M,
    triangles: root.children.reduce((n, c) => n + c.userData.triangles, 0),
  };
  return root;
}
