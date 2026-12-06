// Rīga 1994: procedural modular character.
//
//   import { createCharacter, randomPerson } from './character.js';
//   const man = createCharacter({ build: { sex: 'm', height: 1.82, weight: 0.3, muscle: 0.7, age: 0.3 },
//                                 outfit: { top: { type: 'leather' }, bottom: { type: 'track' }, hair: { type: 'buzz' } } });
//   scene.add(man);                                   // THREE.Group: metres, +Y up, faces -Z, origin on the ground between the feet
//   const anyone = createCharacter(randomPerson(42)); // a seeded 1990s Rīga passer-by
//
// One skinned mesh, one shared material and one shared 512 px atlas (atlas.js) per character: one draw call.
// The body is rings whose sizes come from the build (sex, height, weight, muscle, age, proportions), welded into
// ONE continuous surface: sleeves grow out of armholes in the torso, trouser legs out of the pelvis, the neck out of
// the neckline, and collars, cuffs and hems are creases in that same surface (README, "How it is built").
// Nothing is layered on the same plane (depth rules).
// Everything is generated here: no third-party art. Animation lives in animator.js.
import * as THREE from 'three';
import { makeAtlas, TILE, TS, AW, FACES } from './atlas.js';

export const BONES = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'shadow'];
export const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
const PARENT = { hips: 'root', spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', armL: 'chest', foreL: 'armL', handL: 'foreL', armR: 'chest', foreR: 'armR', handR: 'foreR', thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR', shadow: 'root' };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
function rng(seed) { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- palette (display values, muted tempera: art direction)
export const PALETTE = {
  skin: { pale: [0.93, 0.78, 0.68], ruddy: [0.9, 0.71, 0.62], sallow: [0.88, 0.77, 0.62], tan: [0.8, 0.62, 0.48] },
  hair: { blond: [0.72, 0.6, 0.36], straw: [0.62, 0.48, 0.28], lightBrown: [0.45, 0.33, 0.2], brown: [0.27, 0.19, 0.13], black: [0.11, 0.1, 0.1], red: [0.55, 0.27, 0.14], grey: [0.6, 0.6, 0.58], white: [0.82, 0.82, 0.8], henna: [0.5, 0.16, 0.18], bleached: [0.86, 0.77, 0.5] },
  leather: [[0.13, 0.12, 0.12], [0.3, 0.2, 0.14], [0.34, 0.14, 0.13]],
  puffer: [[0.16, 0.38, 0.4], [0.4, 0.22, 0.42], [0.62, 0.2, 0.18], [0.16, 0.2, 0.36], [0.72, 0.56, 0.22], [0.2, 0.42, 0.3]],
  coat: [[0.38, 0.38, 0.38], [0.62, 0.48, 0.3], [0.15, 0.17, 0.26], [0.33, 0.25, 0.2], [0.36, 0.2, 0.27], [0.24, 0.3, 0.24], [0.15, 0.15, 0.16], [0.7, 0.64, 0.52]],
  fur: [[0.36, 0.26, 0.18], [0.2, 0.17, 0.15], [0.62, 0.56, 0.48], [0.76, 0.73, 0.66], [0.5, 0.36, 0.22]],
  track: [[0.12, 0.16, 0.34], [0.1, 0.33, 0.25], [0.6, 0.14, 0.14], [0.11, 0.11, 0.12], [0.36, 0.16, 0.4]],
  jeans: [[0.45, 0.56, 0.72], [0.34, 0.44, 0.62], [0.2, 0.26, 0.42], [0.17, 0.17, 0.19]],
  slacks: [[0.16, 0.16, 0.18], [0.3, 0.28, 0.26], [0.22, 0.22, 0.3], [0.38, 0.34, 0.28], [0.26, 0.24, 0.22]],
  knit: [[0.62, 0.16, 0.16], [0.16, 0.22, 0.4], [0.8, 0.76, 0.66], [0.2, 0.34, 0.26], [0.5, 0.36, 0.2], [0.34, 0.34, 0.36], [0.74, 0.5, 0.2]],
  skirt: [[0.16, 0.16, 0.18], [0.36, 0.2, 0.22], [0.3, 0.3, 0.34], [0.42, 0.34, 0.24], [0.2, 0.26, 0.36]],
  shoe: [[0.12, 0.11, 0.11], [0.26, 0.17, 0.12], [0.2, 0.2, 0.22]],
  quilt: [[0.3, 0.36, 0.42], [0.28, 0.32, 0.26], [0.2, 0.22, 0.26]],
  scarf: [[0.6, 0.18, 0.18], [0.8, 0.76, 0.66], [0.2, 0.3, 0.44], [0.3, 0.4, 0.3], [0.7, 0.52, 0.24]],
};
const INSIDE = [0.1, 0.1, 0.11], SOCK = [0.14, 0.14, 0.16];

// ---------------------------------------------------------------- the modules
// thick: cloth thickness over the body, metres. hem: where the garment ends, as a share of body height.
export const TOPS = {
  leather: { tile: 'leather', sleeve: 'leatherSleeve', hem: 0.565, thick: 0.016, sleeveThick: 0.013, pal: 'leather', bulk: 0.012 },
  puffer: { tile: 'puffer', sleeve: 'pufferSleeve', hem: 0.5, thick: 0.036, sleeveThick: 0.026, collar: 'stand', pal: 'puffer' },
  coat: { tile: 'coat', sleeve: 'plain', hem: 0.31, thick: 0.02, sleeveThick: 0.014, collar: 'lapel', flare: 0.1, pal: 'coat' },
  longcoat: { tile: 'coat', sleeve: 'plain', hem: 0.2, thick: 0.02, sleeveThick: 0.014, collar: 'lapel', flare: 0.11, pal: 'coat' },
  furcoat: { tile: 'furcoat', sleeve: 'fur', hem: 0.34, thick: 0.032, sleeveThick: 0.024, collar: 'fur', flare: 0.12, pal: 'fur' },
  sheepskin: { tile: 'coat', sleeve: 'plain', hem: 0.42, thick: 0.026, sleeveThick: 0.018, collar: 'fur', flare: 0.06, pal: 'fur' },
  track: { tile: 'track', sleeve: 'stripe', hem: 0.54, thick: 0.01, sleeveThick: 0.01, collar: 'stand', pal: 'track' },
  sweater: { tile: 'sweater', sleeve: 'knit', hem: 0.535, thick: 0.009, sleeveThick: 0.008, pal: 'knit' },
  denim: { tile: 'denim', sleeve: 'jeans', hem: 0.565, thick: 0.014, sleeveThick: 0.011, collar: 'sheepskin', pal: 'jeans' },
  blazer: { tile: 'blazer', sleeve: 'plain', hem: 0.485, thick: 0.012, sleeveThick: 0.009, pal: 'coat' },
  quilt: { tile: 'quilt', sleeve: 'quilt', hem: 0.49, thick: 0.022, sleeveThick: 0.016, collar: 'stand', pal: 'quilt' },
  shirt: { tile: 'shirt', sleeve: 'plain', hem: 0.555, thick: 0.005, sleeveThick: 0.005, pal: 'knit' },
  tee: { tile: 'plain', sleeve: 'plain', hem: 0.55, thick: 0.004, sleeveThick: 0.004, short: true, pal: 'knit' },
};
export const BOTTOMS = {
  jeans: { leg: 'jeans', top: 'jeansTop', thick: 0.006, cut: 0.0205, pal: 'jeans' },
  slacks: { leg: 'slacks', top: 'slacksTop', thick: 0.006, cut: 0.0225, pal: 'slacks' },
  track: { leg: 'stripe', top: 'plain', thick: 0.008, cut: 0.022, pal: 'track' },
  leggings: { leg: 'tights', top: 'plain', thick: 0.002, cut: 0, pal: 'slacks' },
  skirt: { skirt: true, tile: 'skirt', hem: 0.3, flare: 0.16, thick: 0.006, pal: 'skirt' },
  mini: { skirt: true, tile: 'plain', hem: 0.4, flare: 0.1, thick: 0.005, pal: 'skirt' },
  longskirt: { skirt: true, tile: 'plaid', hem: 0.15, flare: 0.18, thick: 0.006, pal: 'skirt' },
};
export const SHOES = {
  shoes: { tile: 'shoe', pal: 'shoe' }, trainers: { tile: 'trainer', col: [0.2, 0.3, 0.5] },
  boots: { tile: 'boot', shaft: 0.16, pal: 'shoe' }, tallboots: { tile: 'boot', shaft: 0.265, pal: 'shoe' },
  valenki: { tile: 'plain', shaft: 0.25, col: [0.42, 0.4, 0.38], fat: 0.008 },
};
export const HAIR = ['none', 'buzz', 'short', 'balding', 'bob', 'long', 'ponytail', 'bun', 'perm'];
export const HATS = ['none', 'beanie', 'ushanka', 'furhat', 'flatcap', 'beret', 'headscarf'];
export const BAGS = ['none', 'plastic', 'check', 'briefcase', 'handbag'];

export const DEFAULT_BUILD = { sex: 'm', height: 1.78, weight: 0, muscle: 0.3, age: 0.3, legs: 0, shoulders: 0, hips: 0, head: 0 };

// ---------------------------------------------------------------- body measurements
function measure(b) {
  const f = b.sex === 'f', H = b.height, wp = Math.max(0, b.weight), wn = Math.min(0, b.weight), mu = b.muscle, old = clamp((b.age - 0.5) * 2, 0, 1);
  const slim = 1 + 0.16 * wn;
  const M = { f, H, wp, mu, old, age: b.age, weight: b.weight };
  M.hh = (0.228 + 0.03 * (H - 1.72)) * (1 + 0.07 * b.head) * (f ? 0.965 : 1);
  M.ankleY = 0.042 * H; M.kneeY = (f ? 0.282 : 0.285) * H * (1 + 0.05 * b.legs); M.hipY = ((f ? 0.528 : 0.522) + 0.024 * b.legs) * H; M.crotchY = M.hipY - 0.058 * H;
  M.waistY = (f ? 0.64 : 0.63) * H + 0.012 * b.legs * H; M.ribY = 0.7 * H; M.chestY = (f ? 0.735 : 0.745) * H; M.shY = 0.815 * H; M.neckY = 0.842 * H; M.chinY = H - M.hh;
  M.shX = ((f ? 0.094 : 0.108) + 0.012 * b.shoulders + 0.008 * mu + 0.004 * wp) * H; M.hipX = ((f ? 0.054 : 0.05) + 0.014 * wp + 0.004 * b.hips) * H;
  M.upper = 0.165 * H; M.fore = 0.145 * H; M.elbowY = M.shY - M.upper; M.wristY = M.elbowY - M.fore;
  const T = f
    ? { trap: [0.036, 0.032, 0.036], sh: [M.shX / H - 0.01, 0.046, 0.05], chest: [0.084, 0.078, 0.054], rib: [0.076, 0.058, 0.05], waist: [0.067, 0.05, 0.046], hip: [0.092, 0.056, 0.064], butt: [0.103, 0.056, 0.078], crotch: [0.07, 0.046, 0.056] }
    : { trap: [0.042, 0.036, 0.042], sh: [M.shX / H - 0.012, 0.05, 0.056], chest: [0.098, 0.068, 0.062], rib: [0.09, 0.064, 0.056], waist: [0.08, 0.058, 0.05], hip: [0.09, 0.06, 0.064], butt: [0.096, 0.058, 0.074], crotch: [0.066, 0.046, 0.054] };
  const add = (k, x, fr, bk) => { T[k][0] += x; T[k][1] += fr; T[k][2] += bk; };
  add('trap', 0.008 * wp + 0.012 * mu, 0.004 * wp, 0.006 * wp + 0.004 * mu); add('sh', 0.008 * wp + 0.01 * mu, 0.006 * wp, 0.006 * mu + 0.008 * wp);
  add('chest', 0.02 * wp + 0.012 * mu, 0.026 * wp + 0.01 * mu - 0.005 * old * (f ? 0 : 1), 0.012 * wp + 0.012 * mu); add('rib', 0.032 * wp + 0.006 * mu, 0.052 * wp + 0.008 * old, 0.016 * wp);
  add('waist', 0.046 * wp, 0.082 * wp + 0.014 * old, 0.024 * wp); add('hip', 0.04 * wp + 0.008 * b.hips, 0.062 * wp, 0.022 * wp);
  add('butt', 0.035 * wp + 0.008 * b.hips, 0.02 * wp, 0.03 * wp - 0.008 * old); add('crotch', 0.022 * wp, 0.01 * wp, 0.012 * wp);
  const Y = { trap: M.neckY + 0.006 * H, sh: M.shY + 0.007 * H, chest: M.chestY, rib: M.ribY - 0.005 * H, waist: M.waistY, hip: M.hipY + 0.035 * H, butt: M.hipY - 0.017 * H, crotch: M.crotchY };
  M.torso = Object.keys(T).map((k) => ({ k, y: Y[k], rx: T[k][0] * H * slim, rf: T[k][1] * H * slim, rb: T[k][2] * H * slim }));
  const up = (1 + 0.38 * mu + 0.3 * wp + 0.6 * wn * 0.2 - 0.08 * old), fo = (1 + 0.26 * mu + 0.2 * wp + 0.1 * wn);
  M.arm = (f ? [0.026, 0.0235, 0.02, 0.021, 0.0145] : [0.03, 0.0275, 0.023, 0.0245, 0.0165]).map((r, i) => r * H * (i < 2 ? up : i < 4 ? fo : 1 + 0.08 * wp));
  const lg = (1 + 0.14 * mu + 0.3 * wp + 0.12 * wn - 0.06 * old);
  M.leg = (f ? [0.059, 0.049, 0.033, 0.035, 0.021] : [0.055, 0.047, 0.034, 0.037, 0.0225]).map((r, i) => r * H * (i < 4 ? lg : 1 + 0.12 * wp));
  M.neck = (f ? 0.028 : 0.033) * H * (1 + 0.22 * mu + 0.3 * wp);
  { const cr = M.torso[7]; cr.rx = Math.max(cr.rx, Math.min(M.hipX + M.leg[0] * 0.8, M.torso[6].rx * 0.97)); cr.rf = Math.max(cr.rf, M.leg[0] * 0.84); cr.rb = Math.max(cr.rb, M.leg[0] * 0.9); }   // the pelvis ends as wide as the thighs that grow from it
  // what a coat or skirt must clear below the seat: the seat itself and both thighs (with room for the 8-sided ring's flats)
  const seat = M.torso[6]; M.env = { rx: Math.max(seat.rx, (M.hipX + M.leg[0]) * 1.08), rf: Math.max(seat.rf, M.leg[0] * 1.36), rb: Math.max(seat.rb, M.leg[0] * 1.36) };
  return M;
}
function torsoAt(M, y, env) {
  const T = M.torso; let a = T[0], b = T[T.length - 1];
  if (env && y < T[6].y) { const t = clamp((T[6].y - y) / (0.03 * M.H), 0, 1); return { rx: lerp(T[6].rx, M.env.rx, t), rf: lerp(T[6].rf, M.env.rf, t), rb: lerp(T[6].rb, M.env.rb, t) }; }   // below the seat a coat or skirt hangs clear of the thighs
  if (y >= a.y) return a; if (y <= b.y) return b;
  for (let i = 0; i < T.length - 1; i++) if (y <= T[i].y && y >= T[i + 1].y) { const t = (T[i].y - y) / (T[i].y - T[i + 1].y); return { rx: lerp(T[i].rx, T[i + 1].rx, t), rf: lerp(T[i].rf, T[i + 1].rf, t), rb: lerp(T[i].rb, T[i + 1].rb, t) }; }
  return b;
}

// ---------------------------------------------------------------- mesh builder: one welded, skinned surface
// Parts are still described as tubes of rings, but a ring may name vertices that already exist (`ids`), so the arms
// grow out of armholes left in the torso, the legs out of the pelvis and the neck out of the neckline: one
// continuous surface with shared, smooth normals, no caps pushed into each other. Texture, colour and tile live
// on the face corners, so a seam or a change of cloth never splits the surface.
const US10 = [0, 1 / 16, 3 / 16, 5 / 16, 7 / 16, 0.5, 9 / 16, 11 / 16, 13 / 16, 15 / 16, 1];   // torso, coats: a vertex on the spine and one on the front centre
const US8 = Array.from({ length: 9 }, (_, k) => k / 8);                        // vertex on the front centre (head: nose ridge)
const US6 = Array.from({ length: 7 }, (_, k) => k / 6);
const USSHOE = [0, 0.125, 0.3, 0.5, 0.7, 0.875, 1];
const ell = (us, cx, y, cz, rx, rf, rb = rf) => us.map((u) => { const a = u * Math.PI * 2, c = Math.cos(a); return [cx + rx * Math.sin(a), y, cz + (c > 0 ? rb : rf) * c]; });
const normW = (w) => { const m = new Map(); for (const [i, x] of w) if (x > 1e-4) m.set(i, (m.get(i) || 0) + x); const a = [...m.entries()].sort((p, q) => q[1] - p[1]).slice(0, 4), s = a.reduce((t, e) => t + e[1], 0) || 1; return a.map((e) => [e[0], e[1] / s]); };
const mixW = (list) => normW(list.flatMap(([w, k]) => w.map(([i, x]) => [i, x * k])));
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const ek = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a);

class MeshBuilder {
  constructor() { this.P = []; this.W = []; this.F = []; this.sharp = new Set(); }
  pv(pt, w) { this.P.push([pt[0], pt[1], pt[2]]); this.W.push(normW(w)); return this.P.length - 1; }
  crease(row) { for (let k = 0; k < row.length - 1; k++) if (row[k] !== row[k + 1]) this.sharp.add(ek(row[k], row[k + 1])); }
  face(v, a) { const V = [], A = []; for (let i = 0; i < v.length; i++) { if (V.includes(v[i])) continue; V.push(v[i]); A.push(a[i]); } if (V.length >= 3) this.F.push({ v: V, a: A }); }
  // spec: { us, rings: [{ pts | ids, w | wv(k, pt), col, tile, v, sharp, next: {col, tile, v, crease} }], capTop, capBot: true | { col, tile, flat, d },
  //         holes: Set of 'ring:column' faces to leave open, mirror, center: [x, y, z] (faces are turned to look away from it; default the tube's centroid) }
  // Returns the vertex ids of every ring, so that another tube can be welded on.
  tube(spec) {
    const { us, rings } = spec, n = us.length, f0 = this.F.length, P = this.P;
    const rows = rings.map((r) => {
      if (r.ids) return r.ids;
      const cl = dist3(r.pts[0], r.pts[n - 1]) < 1e-6, row = [];
      for (let k = 0; k < n; k++) row.push(cl && k === n - 1 ? row[0] : this.pv(r.pts[k], r.wv ? r.wv(k, r.pts[k]) : r.w));
      return row;
    });
    const U = (k) => (spec.mirror ? 1 - us[k] : us[k]);
    const at = (m, k, tile, col) => { const t = tile ?? m.tile; return { col: col || m.col, tile: TILE[t] ?? t, u: U(k), v: m.v }; };
    for (let i = 0; i < rings.length - 1; i++) {
      const A = rings[i], C = rings[i + 1], a = { ...A, ...(A.next || {}) }, ra = rows[i], rc = rows[i + 1], hard = !!(A.next && A.next.crease);
      let dy = 0; for (let k = 0; k < n; k++) dy = Math.max(dy, dist3(P[ra[k]], P[rc[k]]) < 0.06 ? Math.abs(P[ra[k]][1] - P[rc[k]][1]) : 1);
      const step = hard && dy < 0.004 && !A.next.tile;                      // a cuff, a hem: the cloth ends and what it covers starts 1 mm on
      if (hard) this.crease(ra);
      if (step) this.crease(rc);
      const t = step ? 'plain' : a.tile, c = step ? shade(A.col, 0.45) : null;   // the underside of a hem is in shadow
      for (let k = 0; k < n - 1; k++) {
        if (spec.holes && spec.holes.has(i + ':' + k)) continue;
        this.face([ra[k], rc[k], rc[k + 1], ra[k + 1]], [at(a, k, t, c), at(C, k, t, c), at(C, k + 1, t, c), at(a, k + 1, t, c)]);
      }
    }
    rings.forEach((r, i) => { if (r.sharp) this.crease(rows[i]); });
    const cap = (o, ri, top) => {
      if (!o) return; o = o === true ? {} : o; const r = rings[ri], row = rows[ri], side = { ...r, ...(top ? {} : r.next || {}) }, m = { ...side, ...o }, rim = o.flat ? m : side;
      const c = [0, 0, 0]; for (let k = 0; k < n - 1; k++) for (let j = 0; j < 3; j++) c[j] += P[row[k]][j] / (n - 1);
      const d = o.d || [0, 0, 0], ci = this.pv([c[0] + d[0], c[1] + d[1], c[2] + d[2]], r.wv ? r.wv(-1, c) : r.w), ca = { col: m.col, tile: TILE[m.tile] ?? m.tile, u: 0.5, v: m.v };
      if (o.flat) this.crease(row);
      for (let k = 0; k < n - 1; k++) top ? this.face([ci, row[k], row[k + 1]], [ca, at(rim, k), at(rim, k + 1)]) : this.face([ci, row[k + 1], row[k]], [ca, at(rim, k + 1), at(rim, k)]);
    };
    cap(spec.capTop, 0, true); cap(spec.capBot, rings.length - 1, false);
    // orient: faces look away from the centre
    let C = spec.center;
    if (!C) { C = [0, 0, 0]; let m = 0; for (const row of rows) for (const i of row) { C[0] += P[i][0]; C[1] += P[i][1]; C[2] += P[i][2]; m++; } C = C.map((v) => v / m); }
    let s = 0;
    for (let fi = f0; fi < this.F.length; fi++) { const [nx, ny, nz, cx, cy, cz] = this.faceNormal(this.F[fi]); s += nx * (cx - C[0]) + ny * (cy - C[1]) + nz * (cz - C[2]); }
    if (s < 0) for (let fi = f0; fi < this.F.length; fi++) { this.F[fi].v.reverse(); this.F[fi].a.reverse(); }
    return rows;
  }
  faceNormal(f) {                                                     // area-weighted normal (Newell) and centroid
    const P = this.P, m = f.v.length; let nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < m; i++) { const a = P[f.v[i]], b = P[f.v[(i + 1) % m]]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); cx += a[0] / m; cy += a[1] / m; cz += a[2] / m; }
    return [nx / 2, ny / 2, nz / 2, cx, cy, cz];
  }
  edges() {
    const E = new Map(), nb = this.P.map(() => []);
    this.F.forEach((f, fi) => { const m = f.v.length; for (let i = 0; i < m; i++) { const a = f.v[i], b = f.v[(i + 1) % m], k = ek(a, b); let e = E.get(k); if (!e) { E.set(k, (e = { a, b, f: [], m: -1 })); nb[a].push(b); nb[b].push(a); } e.f.push(fi); } });
    return { E, nb };
  }
  // One round of interpolating subdivision over the whole welded surface: every face becomes quads, every old vertex
  // stays where it is, and each new edge point lies on a curve through its neighbours (four-point rule), so rings
  // become rounder and limbs flow into the trunk. Creases (hems, cuffs, collars, flat caps) stay sharp. Weights,
  // colours and texture coordinates are interpolated. MeshBuilder.detail = 1 skips this (the far level of detail).
  subdivide() {
    const P = this.P, W = this.W, F = this.F, { E, nb } = this.edges();
    const sharp = new Set(this.sharp); for (const [k, e] of E) if (e.f.length !== 2) sharp.add(k);
    const sn = nb.map((l, a) => l.filter((b) => sharp.has(ek(a, b))));
    const cont = (a, b) => {                                          // the vertex that continues the line b -> a beyond a
      if (sharp.has(ek(a, b))) return sn[a].length === 2 ? (sn[a][0] === b ? sn[a][1] : sn[a][0]) : -1;
      if (sn[a].length >= 2 || nb[a].length !== 4) return -1;
      const side = new Set();
      for (const fi of E.get(ek(a, b)).f) { const v = F[fi].v, i = v.indexOf(a), m = v.length; side.add(v[(i + 1) % m]); side.add(v[(i + m - 1) % m]); }
      const rest = nb[a].filter((x) => x !== b && !side.has(x));
      return rest.length === 1 ? rest[0] : -1;
    };
    const ext = (a, b) => {
      const c = cont(a, b), pa = P[a], pb = P[b];
      if (c < 0) return [2 * pa[0] - pb[0], 2 * pa[1] - pb[1], 2 * pa[2] - pb[2]];
      const pc = P[c], s = Math.min(2.5, dist3(pa, pb) / (dist3(pa, pc) || 1e-9));    // uneven ring spacing: judge the bend, not the distance
      return [pa[0] + (pc[0] - pa[0]) * s, pa[1] + (pc[1] - pa[1]) * s, pa[2] + (pc[2] - pa[2]) * s];
    };
    const P2 = P.slice(), W2 = W.slice(), K = 0.9;
    for (const e of E.values()) {
      const pa = P[e.a], pb = P[e.b], p0 = ext(e.a, e.b), p3 = ext(e.b, e.a);
      e.m = P2.length; P2.push([0, 1, 2].map((i) => { const l = (pa[i] + pb[i]) / 2; return l + ((-p0[i] + 9 * pa[i] + 9 * pb[i] - p3[i]) / 16 - l) * K; }));
      W2.push(mixW([[W[e.a], 0.5], [W[e.b], 0.5]]));
    }
    const sharp2 = new Set(); for (const k of this.sharp) { const e = E.get(k); if (e) { sharp2.add(ek(e.a, e.m)); sharp2.add(ek(e.m, e.b)); } }
    const mid = (x, y) => ({ col: [(x.col[0] + y.col[0]) / 2, (x.col[1] + y.col[1]) / 2, (x.col[2] + y.col[2]) / 2], tile: x.tile, u: (x.u + y.u) / 2, v: (x.v + y.v) / 2 });
    const F2 = [];
    for (const f of F) {
      const m = f.v.length, em = f.v.map((a, i) => E.get(ek(a, f.v[(i + 1) % m])).m), pt = [0, 0, 0], ca = { col: [0, 0, 0], tile: f.a[0].tile, u: 0, v: 0 };
      for (let i = 0; i < m; i++) { for (let j = 0; j < 3; j++) { pt[j] += (2 * P2[em[i]][j] - P[f.v[i]][j]) / m; ca.col[j] += f.a[i].col[j] / m; } ca.u += f.a[i].u / m; ca.v += f.a[i].v / m; }
      const ci = P2.length; P2.push(pt); W2.push(mixW(f.v.map((a) => [W[a], 1 / m])));
      const ea = f.a.map((x, i) => mid(x, f.a[(i + 1) % m]));
      for (let i = 0; i < m; i++) F2.push({ v: [f.v[i], em[i], ci, em[(i + m - 1) % m]], a: [f.a[i], ea[i], ca, ea[(i + m - 1) % m]] });
    }
    this.P = P2; this.W = W2; this.F = F2; this.sharp = sharp2;
  }
  geometry() {
    if (MeshBuilder.detail > 1) this.subdivide();
    const P = this.P, F = this.F, { E } = this.edges();
    // smooth normals, shared by every corner at a vertex that is not cut off by a crease
    const start = [], par = []; let nc = 0; for (const f of F) { start.push(nc); for (let i = 0; i < f.v.length; i++) par.push(nc++); }
    const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    for (const [k, e] of E) { if (e.f.length !== 2 || this.sharp.has(k)) continue; for (const v of [e.a, e.b]) { const c0 = start[e.f[0]] + F[e.f[0]].v.indexOf(v), c1 = start[e.f[1]] + F[e.f[1]].v.indexOf(v); par[find(c0)] = find(c1); } }
    const N = new Map(), fn = F.map((f) => this.faceNormal(f));
    F.forEach((f, fi) => { for (let i = 0; i < f.v.length; i++) { const r = find(start[fi] + i); let v = N.get(r); if (!v) N.set(r, (v = [0, 0, 0])); v[0] += fn[fi][0]; v[1] += fn[fi][1]; v[2] += fn[fi][2]; } });
    const pos = [], nor = [], col = [], uv = [], si = [], sw = [], ix = [], seen = new Map();
    const vert = (fi, i) => {
      const f = F[fi], p = f.v[i], a = f.a[i], r = find(start[fi] + i), key = p + '|' + r + '|' + a.tile + '|' + a.u.toFixed(4) + '|' + a.v.toFixed(4) + '|' + a.col[0].toFixed(3) + ',' + a.col[1].toFixed(3) + ',' + a.col[2].toFixed(3);
      let id = seen.get(key); if (id !== undefined) return id;
      id = pos.length / 3; seen.set(key, id);
      const n = N.get(r), l = Math.hypot(n[0], n[1], n[2]) || 1, tx = a.tile % 8, ty = (a.tile / 8) | 0;
      pos.push(P[p][0], P[p][1], P[p][2]); nor.push(n[0] / l, n[1] / l, n[2] / l); col.push(lin(a.col[0]), lin(a.col[1]), lin(a.col[2]));
      uv.push((tx * TS + 0.5 + clamp(a.u, 0, 1) * (TS - 1)) / AW, (ty * TS + 0.5 + clamp(a.v, 0, 1) * (TS - 1)) / AW);
      const w = this.W[p]; for (let k = 0; k < 4; k++) { si.push(w[k] ? w[k][0] : 0); sw.push(w[k] ? w[k][1] : 0); }
      return id;
    };
    F.forEach((f, fi) => {
      const id = f.v.map((_, i) => vert(fi, i));
      if (id.length === 3) ix.push(id[0], id[1], id[2]);
      else if (dist3(P[f.v[0]], P[f.v[2]]) <= dist3(P[f.v[1]], P[f.v[3]])) ix.push(id[0], id[1], id[2], id[0], id[2], id[3]);
      else ix.push(id[0], id[1], id[3], id[1], id[2], id[3]);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    g.setIndex(ix);
    return g;
  }
}

MeshBuilder.detail = 2;
export function setCharacterDetail(d) { MeshBuilder.detail = d; }

// ---------------------------------------------------------------- resolve options
const pick = (R, a) => a[Math.floor(R() * a.length)];
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
function resolve(opts) {
  const R = rng(opts.seed ?? 7);
  const build = { ...DEFAULT_BUILD, ...(opts.build || {}) };
  const o = opts.outfit || {}, f = build.sex === 'f';
  const part = (v, def) => (typeof v === 'string' ? { type: v } : { type: def, ...(v || {}) });
  const top = part(o.top, 'leather'), bottom = part(o.bottom, 'jeans'), shoes = part(o.shoes, 'shoes'), hair = part(o.hair, f ? 'bob' : 'short'), hat = part(o.hat, 'none'), bag = part(o.bag, 'none');
  if (!TOPS[top.type]) top.type = 'leather'; if (!BOTTOMS[bottom.type]) bottom.type = 'jeans'; if (!SHOES[shoes.type]) shoes.type = 'shoes';
  const pal = (p, def) => p.col || def.col || pick(R, PALETTE[def.pal]);
  top.col = pal(top, TOPS[top.type]); bottom.col = pal(bottom, BOTTOMS[bottom.type]); shoes.col = pal(shoes, SHOES[shoes.type]);
  const greys = build.age > 0.62;
  hair.col = hair.col || (greys ? (build.age > 0.8 ? PALETTE.hair.white : PALETTE.hair.grey) : pick(R, [PALETTE.hair.brown, PALETTE.hair.lightBrown, PALETTE.hair.straw, PALETTE.hair.blond, PALETTE.hair.black]));
  hat.col = hat.col || pick(R, hat.type === 'ushanka' || hat.type === 'furhat' ? PALETTE.fur : hat.type === 'headscarf' ? PALETTE.scarf : PALETTE.knit);
  const skin = o.skin ? (PALETTE.skin[o.skin] || o.skin) : PALETTE.skin.pale;
  let face = o.face;
  if (face === undefined) { const c = FACES.map((F, i) => [i, F]).filter(([, F]) => F.sex === build.sex).sort((a, b2) => Math.abs(a[1].age - build.age) - Math.abs(b2[1].age - build.age)); face = c[Math.floor(R() * 2)][0]; }
  return { build, top, bottom, shoes, hair, hat, bag, skin, face, scarf: o.scarf || null, gloves: o.gloves || null, tights: o.tights || [0.2, 0.18, 0.18], collarCol: o.collarCol };
}

// ---------------------------------------------------------------- the build
function buildMesh(S, opts) {
  const M = measure(S.build), H = M.H, mb = new MeshBuilder();
  const top = TOPS[S.top.type], bot = BOTTOMS[S.bottom.type], shoe = SHOES[S.shoes.type];
  const tT = top.thick, tB = bot.thick, skin = S.skin;
  const hemY = top.hem * H + (top.hem > 0.45 ? (M.hipY - 0.522 * H) : 0);       // short jackets follow the hip line, coats the ground
  const long = hemY < M.crotchY - 0.01;
  const skirtHem = bot.skirt ? bot.hem * H : null;
  const Wt = (y, x) => {                                                        // torso skin weights by height
    const d = 0.04 * H;
    if (y >= M.ribY + d) return [[B.chest, 1]];
    if (y >= M.ribY - d) { const t = (y - (M.ribY - d)) / (2 * d); return [[B.spine, 1 - t], [B.chest, t]]; }
    if (y >= M.waistY + d) return [[B.spine, 1]];
    if (y >= M.waistY - d) { const t = (y - (M.waistY - d)) / (2 * d); return [[B.hips, 1 - t], [B.spine, t]]; }
    if (y >= M.hipY - 0.02 * H) return [[B.hips, 1]];
    const t = clamp((M.hipY - y) / (M.hipY - M.kneeY), 0, 1) * 0.8;             // skirts and coat tails follow the thighs
    if (Math.abs(x) < 0.01) return [[B.hips, 1 - t], [B.thighL, t / 2], [B.thighR, t / 2]];
    return [[B.hips, 1 - t], [x < 0 ? B.thighL : B.thighR, t]];
  };
  const tRing = (y, th, extra = 0, env = false) => { const r = torsoAt(M, y, env); return ell(UST, 0, y, 0, r.rx + th + extra, r.rf + th + extra * 0.8, r.rb + th + extra * 0.8); };
  const wv = (y) => (k, pt) => Wt(y, pt[0]);
  const WtP = (y, x) => {                                                       // trousers: the seat and crotch share the thighs' movement
    const t = clamp((M.hipY + 0.01 * H - y) / (0.068 * H), 0, 1) * 0.5;
    if (t <= 0) return Wt(y, x);
    if (Math.abs(x) < 0.01) return [[B.hips, 1 - t * 0.6], [B.thighL, t * 0.3], [B.thighR, t * 0.3]];
    return [[B.hips, 1 - t], [x < 0 ? B.thighL : B.thighR, t]];
  };
  const UST = US10;

  // ---- head and neck: one tube from the crown, round the jaw, down the neck to the neckline
  const hh = M.hh, hz = -0.02 * hh, hy = M.chinY, jaw = M.f ? 0.275 : 0.315 + 0.02 * M.mu, nr = M.neck;
  const HR = [[0.93, 0.21, 0.24, 0.3, 0], [0.78, 0.33, 0.372, 0.44, 0], [0.57, 0.35, 0.415, 0.455, 0.02], [0.38, 0.345 + 0.03 * M.wp, 0.43, 0.4, 0.13], [0.19, jaw + 0.06 * M.wp, 0.4, 0.27 + 0.04 * M.wp, 0.02], [0.03, (M.f ? 0.15 : 0.21) + 0.08 * M.wp, 0.33, 0.25 + 0.05 * M.wp, 0]];
  const headAt = (u, yr, out = 0) => {                                          // a point on the skull (no nose), pushed out by `out` metres
    let i = 0; while (i < HR.length - 2 && yr < HR[i + 1][0]) i++;
    const a = HR[i], b = HR[i + 1], t = clamp((a[0] - yr) / (a[0] - b[0]), -0.6, 1.4), rx = lerp(a[1], b[1], t) * hh, rf = lerp(a[2], b[2], t) * hh, rb = lerp(a[3], b[3], t) * hh;
    const ang = u * Math.PI * 2, c = Math.cos(ang), sn = Math.sin(ang), px = rx * sn, pz = (c > 0 ? rb : rf) * c, l = Math.hypot(px, pz) || 1;
    return [px + px / l * out, hy + yr * hh, hz + pz + pz / l * out];
  };
  // collar or scarf: part of the same surface, it stands up from the shoulders and folds in to the neck
  const Cp = (pts) => pts.map(([dy, dr]) => ({ dy, dr }));
  const collar = { scarf: { col: S.scarf, tile: 'knit', p: Cp([[-0.012, 0.03], [0.008, 0.042], [0.03, 0.036], [0.042, 0.02]]) },
    stand: { col: shade(S.top.col, 1.08), tile: 'knit', p: Cp([[-0.006, 0.02], [0.016, 0.022], [0.034, 0.02]]) },
    lapel: { col: shade(S.top.col, 0.94), tile: 'plain', p: Cp([[-0.006, 0.022], [0.012, 0.024], [0.024, 0.017]]) },
    fur: { col: S.collarCol || pick(rng(S.face + 3), PALETTE.fur), tile: 'fur', p: Cp([[-0.016, 0.034], [0.004, 0.052], [0.026, 0.046], [0.04, 0.026]]) },
    sheepskin: { col: [0.84, 0.78, 0.64], tile: 'fur', p: Cp([[-0.012, 0.028], [0.006, 0.04], [0.026, 0.032]]) } }[S.scarf ? 'scarf' : top.collar];
  const trapY = M.torso[0].y, yJaw = hy - 0.05 * hh;
  const yNeck = Math.min(collar ? M.neckY + collar.p[collar.p.length - 1].dy * H - 0.014 : trapY + 0.004 * H, yJaw - 0.008 * H);   // where the skin of the neck meets cloth
  let neckRow;
  {
    const sk = { col: skin, tile: 'skin' };
    const rings = HR.map(([yr, , , , nose]) => ({ pts: US8.map((u, k) => { const p = headAt(u, yr); if (k === 4) p[2] -= nose * hh; return p; }), w: [[B.head, 1]], col: skin, tile: TILE.face0 + S.face, v: yr }));
    rings[rings.length - 1].next = { tile: 'skin', v: 1 };
    rings.push({ pts: ell(US8, 0, yJaw, 0.045 * hh, nr * 0.98, nr, nr), w: [[B.head, 0.55], [B.neck, 0.45]], ...sk, v: 0.8 });
    if (yJaw - yNeck > 0.022 * H) rings.push({ pts: ell(US8, 0, (yJaw + yNeck) / 2, 0.02 * hh, nr, nr, nr), w: [[B.neck, 1]], ...sk, v: 0.5 });
    rings.push({ pts: ell(US8, 0, yNeck, 0.004, nr * 1.1, nr * 1.06, nr * 1.06), w: [[B.chest, 0.6], [B.neck, 0.4]], ...sk, v: 0.1 });
    const rows = mb.tube({ us: US8, rings, capTop: { d: [0, 0.05 * hh, 0.03 * hh] } });
    neckRow = rows[rows.length - 1];
  }

  const armX = Math.max(M.shX, torsoAt(M, M.chestY).rx + tT - M.arm[0] * 0.25);
  // ---- torso and what hangs from it. It starts at the neckline (welded to the neck), leaves an armhole on each
  //      side for the sleeves, and with trousers ends in the pelvis ring that the legs grow from.
  const iSh = {}, unified = !long && !bot.skirt;
  let torsoRows, pelvisRow = null;
  {
    const rings = [], nIds = [0, 1, 2, 2, 3, 4, 5, 6, 6, 7, 0].map((j) => neckRow[j]), vTop = (y) => clamp((y - hemY) / (trapY - hemY), 0, 1);
    const bulk = (y) => (top.bulk ? top.bulk * clamp((y - M.waistY) / (M.chestY - M.waistY), 0, 1) : 0);      // boxy 1990s shoulders
    if (collar) {
      const n = collar.p.length, dark = shade(collar.col, 0.5), w0 = [[B.chest, 1]], w1 = [[B.chest, 0.6], [B.neck, 0.4]];
      rings.push({ ids: nIds, col: dark, tile: collar.tile, v: 0.9, sharp: true });
      for (let i = n - 1; i >= 0; i--) {
        const q = collar.p[i], ring = { pts: ell(UST, 0, i ? M.neckY + q.dy * H : M.neckY, 0.004, nr + q.dr + 0.012 + M.wp * 0.01, nr + q.dr + 0.004, nr + q.dr), w: i < n / 2 ? w0 : w1, col: collar.col, tile: collar.tile, v: 0.15 + 0.7 * i / (n - 1) };
        if (i === n - 1) { ring.col = dark; ring.next = { col: collar.col, crease: true }; }
        if (i === 0) ring.next = { col: S.top.col, tile: top.tile, v: 1, crease: true };
        rings.push(ring);
      }
    } else rings.push({ ids: nIds, col: S.top.col, tile: top.tile, v: 1, sharp: true });
    const yS = M.torso[1].y, yC = M.torso[2].y, yM = (yS + yC) / 2;
    const ys = M.torso.map((r) => r.y).filter((y, i) => (i > 0 || !collar) && y > hemY + 0.012 * H); ys.push(yM);
    if (long) for (let y = M.torso[6].y - 0.085 * H; y > hemY + 0.04 * H; y -= 0.085 * H) ys.push(y);
    ys.sort((a, b) => b - a);
    for (const y of ys) {
      if (y === yS) iSh.s = rings.length; if (y === yM) iSh.m = rings.length; if (y === yC) iSh.c = rings.length;
      const drop = Math.max(0, M.torso[6].y - y); rings.push({ pts: tRing(y, tT, bulk(y) + (top.flare || 0) * drop, true), wv: wv(y), col: S.top.col, tile: top.tile, v: vTop(y) });
    }
    const drop = Math.max(0, M.torso[6].y - hemY), hem = { pts: tRing(hemY, tT, 0.004 + (top.flare || 0) * drop, true), wv: wv(hemY), col: S.top.col, tile: top.tile, v: 0 };
    rings.push(hem);
    let capBot;
    if (long) capBot = { flat: true, col: INSIDE, tile: 'plain' };
    else if (bot.skirt) {
      const flare = (y) => bot.flare * Math.max(0, hemY - y) * 0.6 + 0.002;
      hem.next = { col: S.bottom.col, tile: bot.tile, v: 1, crease: true };
      const sy = []; for (let y = hemY - 0.07 * H; y > skirtHem + 0.035 * H; y -= 0.08 * H) sy.push(y); sy.push(skirtHem);
      rings.push({ pts: tRing(hemY - 0.001, tB, 0.002, true), wv: wv(hemY), col: S.bottom.col, tile: bot.tile, v: 1 });
      for (const y of sy) rings.push({ pts: tRing(y, tB, flare(y), true), wv: wv(y), col: S.bottom.col, tile: bot.tile, v: clamp((y - skirtHem) / (hemY - skirtHem), 0, 1) });
      capBot = { flat: true, col: INSIDE, tile: 'plain' };
    } else {
      const vP = (y) => clamp((y - M.crotchY) / (M.waistY + 0.02 * H - M.crotchY), 0, 1), wp = (y) => (k, pt) => WtP(y, pt[0]);
      hem.next = { crease: true };
      rings.push({ pts: tRing(hemY - 0.001, tB), wv: wp(hemY), col: S.bottom.col, tile: bot.top, v: vP(hemY) });
      for (const r of M.torso) if (r.y < hemY - 0.012 * H) rings.push({ pts: tRing(r.y, tB), wv: wp(r.y), col: S.bottom.col, tile: bot.top, v: vP(r.y) });
    }
    const holes = new Set([iSh.s + ':2', iSh.m + ':2', iSh.s + ':7', iSh.m + ':7']);                                  // the armholes
    torsoRows = mb.tube({ us: UST, rings, capBot, holes });
    for (const k of [2, 3, 7, 8]) mb.P[torsoRows[iSh.m][k]][2] *= 1.3;
    for (const k of [2, 3, 7, 8]) { const p = mb.P[torsoRows[iSh.s][k]], xs = armX - M.arm[0] * 0.3 + (top.bulk || 0) * 0.5; if (Math.abs(p[0]) < xs) p[0] = Math.sign(p[0]) * lerp(Math.abs(p[0]), xs, 0.7); }   // the shoulder seam sits on the point of the shoulder                                               // round the armhole
    if (unified) {                                                                                                  // the crotch: front and back centre drop between the legs
      pelvisRow = torsoRows[torsoRows.length - 1];
      for (const k of [0, 5]) { const p = mb.P[pelvisRow[k]]; p[1] -= 0.02 * H; p[2] *= 0.5; }
    }
    // a skirt longer than the coat shows below it
    if (long && bot.skirt && skirtHem < hemY - 0.04 * H) {
      const y0 = hemY + 0.03 * H, sk = [];
      for (const y of [y0, (y0 + skirtHem) / 2, skirtHem]) sk.push({ pts: tRing(y, tB, bot.flare * Math.max(0, M.torso[6].y - y) * 0.5, true), wv: wv(y), col: S.bottom.col, tile: bot.tile, v: clamp((y - skirtHem) / (y0 - skirtHem), 0, 1) });
      mb.tube({ us: UST, rings: sk, capBot: { flat: true, col: INSIDE, tile: 'plain' } });
    }
  }
  // ---- arms: each sleeve grows out of its armhole, over the shoulder and down
  const tS = top.sleeveThick, gloveCol = S.gloves;
  // The arms are modelled hanging straight down, then turned out at the shoulder by armRest so that they clear the
  // hips, coat and anything carried: the rest pose is an A-pose (animator.js allows for it via rig.armBind).
  const side = Math.max(torsoAt(M, M.hipY, true).rx + (long ? tT + (top.flare || 0) * 0.05 * H : hemY < M.hipY ? tT : tB), torsoAt(M, M.waistY).rx + tT);
  const armRest = clamp(Math.asin(clamp((side + M.arm[3] + tS + 0.014 - armX) / (M.upper + M.fore), -1, 1)), 0.06, 0.6);
  const turn = (s, p) => { const a = s * armRest, c = Math.cos(a), sn = Math.sin(a), dx = p[0] - s * armX, dy = p[1] - M.shY; return [s * armX + dx * c - dy * sn, M.shY + dx * sn + dy * c, p[2]]; };
  const sstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  for (const s of [-1, 1]) {
    const bA = s < 0 ? B.armL : B.armR, bF = s < 0 ? B.foreL : B.foreR, bH = s < 0 ? B.handL : B.handR, x = s * armX, A = M.arm;
    const y0 = M.shY, yw = M.wristY + 0.012 * H, vS = (y) => clamp((y - yw) / (y0 + A[0] - yw), 0, 1) * 0.86;
    const wE = (y) => { const t = sstep((M.elbowY + 0.3 * M.upper - y) / (0.3 * M.upper + 0.3 * M.fore)); return [[bA, 1 - t], [bF, t]]; };   // the elbow bends over a length, not at a ring
    const ring = (y, r, w, m = {}) => ({ pts: ell(US6, x, y, 0, r, r * 1.04), w: w || wE(y), col: S.top.col, tile: top.sleeve, v: vS(y), ...m });
    const bulk = top.bulk || 0, sk = { col: skin, tile: 'skin' };
    const yA = Math.min(M.torso[2].y - 0.008 * H, y0 - 0.4 * M.upper);                                                // the first ring that is all arm: just under the armpit
    const rings = [ring(yA, lerp(A[1], A[0], 0.4) + tS + bulk * 0.4)];
    if (top.short) { const ye = Math.min(yA - 0.02 * H, y0 - M.upper * 0.62); rings.push(ring(ye, A[1] + tS + 0.004, null, { next: { ...sk, crease: true } })); rings.push(ring(ye - 0.001, A[1], null, sk)); rings.push(ring(M.elbowY, A[2], null, sk), ring(M.elbowY - M.fore * 0.3, A[3], null, sk), ring(yw, A[4], null, { ...sk, next: { tile: 'hand', v: 1 } })); }
    else {
      const hand = gloveCol ? { col: gloveCol, tile: 'plain' } : { ...sk, next: { tile: 'hand', v: 1 } };
      rings.push(ring(M.elbowY, A[2] + tS), ring(M.elbowY - M.fore * 0.3, A[3] + tS),
        ring(yw, A[4] + tS * 0.8 + 0.003, [[bF, 1]], { next: { crease: true } }), ring(yw - 0.001, A[4], [[bF, 0.5], [bH, 0.5]], hand));
    }
    const hm = gloveCol ? { col: gloveCol, tile: 'plain' } : { col: skin, tile: 'hand' }, g = gloveCol ? 1.15 : 1;
    const hr = (y, rx, rz, v) => ({ pts: ell(US6, x, y, -0.004 * H, rx * g, rz * g), w: [[bH, 1]], ...hm, v });
    rings.push(hr(M.wristY - 0.035 * H, 0.0115 * H, 0.024 * H, 0.6), hr(M.wristY - 0.078 * H, 0.01 * H, 0.02 * H, 0.2));
    for (const r of rings) r.pts = r.pts.map((p) => turn(s, p));
    // the shoulder: from the armhole (top = shoulder seam, bottom = armpit) round to the first arm ring
    const tS_ = torsoRows[iSh.s], tM = torsoRows[iSh.m], tC = torsoRows[iSh.c], kb = s > 0 ? 2 : 8, kf = s > 0 ? 3 : 7;
    const loop = s > 0 ? [tM[kb], tS_[kb], tS_[kf], tM[kf], tC[kf], tC[kb]] : [tM[kb], tC[kb], tC[kf], tM[kf], tS_[kf], tS_[kb]];
    for (const [row, wa] of [[tS_, 0.28], [tM, 0.2], [tC, 0.12]]) for (const k of [kb, kf]) mb.W[row[k]] = mixW([[mb.W[row[k]], 1 - wa], [[[bA, 1]], wa]]);
    const q = rings[0].pts, sq = 0.62 + (bulk ? 0.1 : 0);
    const arc = (px, py, wa, v) => { const pts = loop.map((id, k) => { const h = mb.P[id], t = q[k], pz = (px + py) / 2; return [h[0] + (t[0] - h[0]) * px, h[1] + (t[1] - h[1]) * py, h[2] + (t[2] - h[2]) * pz]; }); pts.push(pts[0].slice()); return { pts, w: [[bA, wa], [B.chest, 1 - wa]], col: S.top.col, tile: top.sleeve, v }; };
    rings.unshift({ ids: [...loop, loop[0]], col: S.top.col, tile: top.sleeve, v: 1 }, arc(sq, 0.14, 0.55, 0.96), arc(0.95, 0.52, 0.86, 0.91));
    const a = s * armRest;
    mb.tube({ us: US6, rings, mirror: s < 0, capBot: { d: [0.017 * H * Math.sin(a), -0.017 * H * Math.cos(a), 0] } });
  }
  // ---- legs: with trousers they grow out of the pelvis; under a skirt or a long coat they are their own tubes
  const shaftY = shoe.shaft ? shoe.shaft * H : 0, legCol = bot.skirt ? S.tights : S.bottom.col, legTile = bot.skirt ? 'tights' : bot.leg, cut = bot.skirt ? 0 : bot.cut * H, tL = bot.skirt ? 0.001 : tB;
  for (const s of [-1, 1]) {
    const bT = s < 0 ? B.thighL : B.thighR, bS = s < 0 ? B.shinL : B.shinR, bFt = s < 0 ? B.footL : B.footR, x = s * M.hipX, L = M.leg;
    const yh = M.ankleY + 0.03 * H, vL = (y) => clamp((y - yh) / (M.hipY - yh), 0, 1);
    const rad = (r) => Math.max(r + tL, cut);
    const wK = (y) => { const t = sstep((M.kneeY + 0.075 * H - y) / (0.15 * H)); return [[bT, 1 - t], [bS, t]]; };
    const yP = pelvisRow ? Math.max(mb.P[pelvisRow[2]][1], M.crotchY) : 0, rIn = unified ? (M.hipX - 0.004 * H) / 0.87 : 9;   // trouser legs do not run into each other
    const rOut = unified ? (torsoAt(M, M.torso[6].y).rx * 1.02 + tB - M.hipX) / 0.87 : 9;                                // and their tops stay inside the line of the hips
    const leg = (y, r, ro = r) => { const q = clamp((y - M.kneeY) / (M.crotchY - M.kneeY), 0, 1), o = lerp(1, Math.min(1, rOut / r), q * q); return ell(US6, x, y, 0, r, ro * (unified ? 1 : 1.05)).map((p) => [x + (p[0] - x) * ((p[0] - x) * s < 0 ? Math.min(1, rIn / r) : o), p[1], p[2]]); };
    const pel = torsoAt(M, M.hipY + 0.012 * H), tuck = clamp(Math.min((pel.rx + tB - M.hipX) / 0.9, pel.rf + tB) - 0.022, L[0] * 0.45, 9);   // under a coat the top of the thigh stays inside
    const P = (unified ? [[yP - 0.05 * H, L[0] * 0.84 + tL]] : [[M.hipY + 0.012 * H, Math.min(L[0] * 0.9 + tL, tuck)], [M.crotchY - 0.012 * H, L[0] + tL]])
      .concat([[(M.crotchY + M.kneeY) / 2 - (unified ? 0.012 * H : 0), rad(L[1] * (unified ? 0.9 : 1))], [M.kneeY, rad(L[2])], [M.kneeY - 0.078 * H, rad(L[3])], [yh, rad(L[4])]]).map(([y, r]) => [y, r, wK(y)]);
    const rAt = (y) => { for (let i = 0; i < P.length - 1; i++) if (y <= P[i][0] && y >= P[i + 1][0]) return lerp(P[i][1], P[i + 1][1], (P[i][0] - y) / (P[i][0] - P[i + 1][0])); return P[P.length - 1][1]; };
    const boot = shaftY > yh + 0.02 * H && (bot.skirt || bot.cut === 0 || shoe.fat), fat = (shoe.fat || 0) + 0.007;
    const rings = [];
    if (unified) { const p = pelvisRow, loop = s > 0 ? [p[1], p[2], p[3], p[4], p[5], p[0]] : [p[9], p[0], p[5], p[6], p[7], p[8]]; rings.push({ ids: [...loop, loop[0]], col: legCol, tile: legTile, v: vL(yP) }); }
    P.forEach(([y, r, w], i) => {
      if (boot && y < shaftY) rings.push({ pts: leg(y, r + fat, r + fat), w, col: S.shoes.col, tile: shoe.tile, v: clamp((y - yh) / (shaftY - yh), 0, 1) * 0.9 + 0.1 });
      else rings.push({ pts: leg(y, r), w, col: legCol, tile: legTile, v: vL(y) });
      const nx = P[i + 1];
      if (boot && nx && y > shaftY && nx[0] < shaftY) { const r2 = rAt(shaftY), wS = wK(shaftY); rings.push({ pts: leg(shaftY, r2), w: wS, col: legCol, tile: legTile, v: vL(shaftY), next: { crease: true } }, { pts: leg(shaftY - 0.001, r2 + fat, r2 + fat), w: wS, col: S.shoes.col, tile: shoe.tile, v: 1 }); }
    });
    if (!boot) { rings[rings.length - 1].next = { crease: true }; rings.push({ pts: ell(US6, x, yh - 0.001, 0, L[4] + 0.003, L[4] + 0.003), w: [[bS, 1]], col: SOCK, tile: 'plain', v: 0.5 }); }
    rings.push({ pts: ell(US6, x, M.ankleY, 0, L[4] + (boot ? fat : 0.002), L[4] + (boot ? fat : 0.002)), w: [[bS, 0.5], [bFt, 0.5]], col: boot ? S.shoes.col : SOCK, tile: boot ? shoe.tile : 'plain', v: 0.05 });
    mb.tube({ us: US6, rings, mirror: s < 0, capTop: unified ? null : { d: [0, 0.02 * H, 0] } });
    // shoe: rings along the foot, toes at -Z
    const W = (0.028 + 0.004 * M.wp) * H + (shoe.fat || 0), ha = M.ankleY + 0.026 * H;
    const st = [[0.05, 0.6, 0.62], [0.022, 0.96, 1], [-0.03, 1.02, 0.94], [-0.058, 1.1, 0.56], [-0.098, 1.06, 0.42], [-0.12, 0.62, 0.32]];
    const sr = st.map(([z, wd, h], i) => ({ pts: [[0, 0], [1, 0], [1, 0.8], [0, 1], [-1, 0.8], [-1, 0], [0, 0]].map(([a, b]) => [x + a * wd * W, b * h * ha, z * H]), w: [[bFt, 1]], col: S.shoes.col, tile: shoe.tile, v: i / (st.length - 1) }));
    mb.tube({ us: USSHOE, rings: sr, capTop: true, capBot: true });
  }
  // ---- hair and hats: shells over the skull
  const cosI = (u, fr, sd, bk) => { const d = Math.abs(u - 0.5) * 4; return d <= 1 ? lerp(fr, sd, 0.5 - 0.5 * Math.cos(d * Math.PI)) : lerp(sd, bk, 0.5 - 0.5 * Math.cos((d - 1) * Math.PI)); };
  const wH = [[B.head, 1]];
  // shell({ line: [front, side, back] (hairline heights, share of head height), thick, rows, top, col, tile, jitter })
  const shell = (o) => {
    const R = rng(S.face * 31 + 5), rows = o.rows || 3, rings = [], th = (t) => (Array.isArray(o.thick) ? lerp(o.thick[0], o.thick[1], t) : o.thick);
    const yTop = o.yTop ?? 0.93, line = (u) => cosI(u, ...o.line);
    const jit = US8.map(() => (o.jitter ? (R() - 0.5) * o.jitter : 0)); jit[8] = jit[0];
    rings.push({ pts: US8.map((u) => headAt(u, line(u), 0.0035)), w: wH, col: shade(o.col, 0.8), tile: o.tile, v: 0 });
    for (let j = 0; j <= rows; j++) { const t = j / rows; rings.push({ pts: US8.map((u, k) => headAt(u, lerp(line(u) - (j === 0 ? (o.lip || 0) : 0), yTop, t), th(t) * (1 + jit[k] * (j % 2 ? 1 : -0.6)))), w: wH, col: o.col, tile: o.tile, v: 0.1 + 0.8 * t }); }
    rings.reverse();
    mb.tube({ us: US8, rings, capTop: { d: [0, (0.985 - yTop) * hh + th(1) + (o.dome ?? 0.012) * hh, 0.02 * hh], flat: !!o.flatTop }, center: [0, hy + 0.5 * hh, hz] });
  };
  // curtain: hair that hangs behind the head, a closed slab curved round the nape
  const curtain = (yTopR, yEnd, col, wide = 1, thick = 1) => {
    const loop = (y, R, r, zc) => [-105, -62, -20, 20, 62, 105].map((a) => [R * 1.05 * Math.sin(a * Math.PI / 180), y, zc + R * Math.cos(a * Math.PI / 180)]).concat([[r * 0.8, y, zc + r * 0.25], [-r * 0.8, y, zc + r * 0.25]]);
    const us = Array.from({ length: 9 }, (_, k) => k / 8), y1 = hy + yTopR * hh, n = Math.max(2, Math.round((y1 - yEnd) / (0.055 * H)));
    const rings = [];
    for (let j = 0; j <= n; j++) {
      const t = j / n, y = lerp(y1, yEnd, t), below = clamp((M.neckY + 0.01 * H - y) / (0.06 * H), 0, 1);
      const R = (0.4 + 0.07 * Math.sin(t * Math.PI) * wide + 0.03 * wide) * hh * (j === n ? 0.86 : 1), r = (0.4 - 0.12 * thick - 0.1 * below) * hh;
      const p = loop(y, R, r, hz + 0.05 * hh + below * 0.012 * H); p.push(p[0].slice());
      rings.push({ pts: p, w: below > 0.5 ? [[B.chest, 0.65], [B.head, 0.35]] : [[B.head, 1 - below * 0.5], [B.neck, below * 0.5 + 1e-4]], col: shade(col, j === n ? 0.86 : 1), tile: 'hair', v: 1 - t });
    }
    mb.tube({ us, rings, capTop: true, capBot: { d: [0, -0.014, 0] } });
  };
  const blob = (c, r, col, tile, w = wH) => mb.tube({ us: US6, rings: [-0.6, 0.1, 0.7].map((d, i) => ({ pts: ell(US6, c[0], c[1] + d * r, c[2], r * [0.8, 1, 0.75][i], r * [0.8, 1, 0.75][i]), w, col, tile, v: 0.3 + i * 0.2 })).reverse(), capTop: { d: [0, r * 0.3, 0] }, capBot: { d: [0, -r * 0.3, 0] } });
  const hat = S.hat.type, covers = ['beanie', 'ushanka', 'furhat', 'headscarf'].includes(hat), hc = S.hair.col;
  let hairThick = 0;
  if (!covers) {
    const k = S.hair.type;
    if (k === 'buzz') { hairThick = 0.006; shell({ line: [0.82, 0.6, 0.3], thick: 0.006, col: hc, tile: 'hair' }); }
    else if (k === 'short') { hairThick = 0.014; shell({ line: [0.8, 0.56, 0.24], thick: [0.012, 0.018], col: hc, tile: 'hair' }); }
    else if (k === 'balding') { hairThick = 0.008; shell({ line: [0.985, 0.6, 0.26], thick: [0.012, 0.004], col: hc, tile: 'hair', rows: 2, yTop: 0.96, dome: 0.002 }); }
    else if (k === 'bob') { hairThick = 0.022; shell({ line: [0.7, 0.3, 0.3], thick: [0.02, 0.024], col: hc, tile: 'hair', dome: 0.02, lip: 0.02 }); }
    else if (k === 'long') { hairThick = 0.018; shell({ line: [0.76, 0.34, 0.34], thick: [0.016, 0.02], col: hc, tile: 'hair', dome: 0.015 }); }
    else if (k === 'ponytail') { hairThick = 0.012; shell({ line: [0.8, 0.52, 0.3], thick: [0.01, 0.014], col: hc, tile: 'hair' }); }
    else if (k === 'bun') { hairThick = 0.012; shell({ line: [0.8, 0.5, 0.26], thick: [0.01, 0.014], col: hc, tile: 'hair' }); }
    else if (k === 'perm') { hairThick = 0.04; shell({ line: [0.72, 0.34, 0.22], thick: [0.034, 0.044], col: hc, tile: 'hair', jitter: 0.5, rows: 3, dome: 0.03 }); }
  }
  {
    const k = S.hair.type;
    if (k === 'bob') curtain(0.46, hy - 0.02 * hh, hc, 1.1, 0.8);
    else if (k === 'long') curtain(0.5, M.chestY + 0.02 * H, hc, 1, 1);
    else if (k === 'perm') curtain(0.44, M.neckY + 0.0 * H, hc, 1.7, 0.7);
    else if (k === 'ponytail') mb.tube({ us: US6, rings: [[0.72, 0.5, 0.05], [0.56, 0.62, 0.062], [0.2, 0.66, 0.05], [-0.18, 0.6, 0.026]].map(([yr, zr, r], i) => ({ pts: ell(US6, 0, hy + yr * hh, hz + zr * hh, r * hh * 2.2, r * hh * 2.2), w: wH, col: shade(hc, i === 3 ? 0.85 : 1), tile: 'hair', v: 1 - i / 3 })), capTop: true, capBot: true });
    else if (k === 'bun' && !covers) blob([0, hy + 0.8 * hh, hz + 0.5 * hh], 0.2 * hh, shade(hc, 0.92), 'hair');
  }
  const hatCol = S.hat.col;
  if (hat === 'beanie') { shell({ line: [0.7, 0.52, 0.36], thick: [0.02, 0.012], col: hatCol, tile: 'knit', dome: 0.06, lip: 0.03, rows: 3 }); blob([0, hy + 1.13 * hh, hz + 0.02 * hh], 0.1 * hh, shade(hatCol, 1.15), 'fur'); }
  else if (hat === 'furhat') shell({ line: [0.7, 0.52, 0.38], thick: [0.04, 0.05], col: hatCol, tile: 'fur', dome: -0.12, rows: 3 });
  else if (hat === 'ushanka') {
    const line = (u) => cosI(u, 0.68, 0.5, 0.36), rings = [], row = (dy, out, v, m = {}) => rings.push({ pts: US8.map((u) => { const p = headAt(u, Math.min(line(u) + dy, 0.8), out); p[1] = hy + (line(u) + dy) * hh; return p; }), w: wH, col: hatCol, tile: 'fur', v, ...m });
    row(0, 0.0035, 0); row(-0.02, 0.05, 0.1); row(0.3, 0.054, 0.5, { next: { crease: true } }); row(0.3, 0.036, 0.52); row(0.5, 0.04, 0.9);   // flaps tied up, then the crown
    rings.reverse(); mb.tube({ us: US8, rings, capTop: { flat: true, d: [0, 0.02 * hh, 0], col: shade(hatCol, 0.92) }, center: [0, hy + 0.5 * hh, hz] });
  } else if (hat === 'headscarf') {
    shell({ line: [0.76, 0.06, -0.08], thick: [0.012, 0.014], col: hatCol, tile: 'scarf', dome: 0.01, rows: 3 });
    blob([0, hy - 0.02 * hh, hz - 0.36 * hh], 0.085 * hh, shade(hatCol, 0.9), 'scarf');                             // the knot under the chin
    mb.tube({ us: US6, rings: [[0.2, 0.3, 0.42], [-0.12, 0.4, 0.5], [-0.42, 0.2, 0.47]].map(([yr, r, zr], i) => ({ pts: ell(US6, 0, hy + yr * hh, hz + zr * hh, r * hh, r * hh * 0.3), w: i ? [[B.chest, 0.6], [B.head, 0.4]] : wH, col: hatCol, tile: 'scarf', v: 0.5 - i * 0.2 })), capTop: true, capBot: true });   // the point down the back
  } else if (hat === 'flatcap') {
    const th = hairThick + 0.012;
    shell({ line: [0.78, 0.66, 0.5], thick: [th, th + 0.01], col: hatCol, tile: 'plain', dome: 0.0, rows: 2, yTop: 0.9 });
    const a = headAt(0.5, 0.78, th), wx = 0.26 * hh, len = 0.22 * hh;
    mb.tube({ us: [0, 0.25, 0.5, 0.75, 1], rings: [0, 0.6, 1].map((t) => { const z = a[2] + 0.01 - len * t, w2 = wx * (1 - t * t * 0.55), y = a[1] - 0.012 - t * 0.012, e = 0.011 * (1 - t * 0.6); return { pts: [[0, y - e, z], [w2, y - e * 0.6, z + 0.2 * len * (1 - t)], [0, y + e, z], [-w2, y - e * 0.6, z + 0.2 * len * (1 - t)], [0, y - e, z]], w: wH, col: shade(hatCol, 0.86), tile: 'plain', v: 0.5 }; }), capBot: true, capTop: true });
  } else if (hat === 'beret') {
    const th = hairThick + 0.01, line = (u) => cosI(u, 0.8, 0.7, 0.52), rings = [], row = (dy, out, v, sx = 0) => rings.push({ pts: US8.map((u) => { const p = headAt(u, line(u) + dy, out); p[0] += sx * hh; return p; }), w: wH, col: hatCol, tile: 'fur', v });
    row(0, 0.0035, 0); row(-0.01, th, 0.1); row(0.1, th + 0.035, 0.5, 0.05); row(0.2, th + 0.012, 0.8, 0.07);
    rings.reverse(); mb.tube({ us: US8, rings, capTop: { d: [0.02 * hh, 0.03 * hh, 0] }, center: [0, hy + 0.5 * hh, hz] });
  }
  // ---- something carried
  const carry = [false, false];
  if (S.bag.type !== 'none') {
    const s = S.bag.hand === 'L' ? -1 : 1, bH = s < 0 ? B.handL : B.handR, hp = turn(s, [s * armX, M.wristY - 0.07 * H, 0]), k = S.bag.type, x = hp[0] + s * ({ plastic: 0.02, check: 0.05, briefcase: 0.03, handbag: 0.03 }[k] || 0), y0 = hp[1], w = [[bH, 1]]; carry[s < 0 ? 0 : 1] = k;
    const box = (hx, hz2, h, col, tile, taper = 1, zc = 0) => mb.tube({ us: [0, 0.125, 0.375, 0.625, 0.875, 1], rings: [[0, taper], [0.5, 1], [1, 0.92]].map(([t, q]) => ({ pts: [[0, 1], [1, 1], [1, -1], [-1, -1], [-1, 1], [0, 1]].map(([a, b2]) => [x + s * 0.012 + a * hx * q, y0 - 0.03 - t * h, zc + b2 * hz2 * (0.6 + 0.4 * q)]), w, col, tile, v: 1 - t })), capTop: { flat: taper === 1, d: [0, 0.006, 0] }, capBot: { flat: true, d: [0, -0.012, 0] } });
    const handle = (h, zr) => mb.tube({ us: [0, 0.25, 0.5, 0.75, 1], rings: [-1, -0.5, 0.5, 1].map((t) => { const z = t * zr, y = y0 + 0.012 - Math.abs(t) * h, e = 0.006; return { pts: [[x, y - e, z], [x + e, y, z], [x, y + e, z], [x - e, y, z], [x, y - e, z]].map((p) => [p[0] + s * 0.012, p[1], p[2]]), w, col: [0.12, 0.11, 0.11], tile: 'plain', v: 0.5 }; }), capTop: true, capBot: true });
    if (k === 'plastic') { box(0.04, 0.15, 0.36, S.bag.col || pick(rng(S.face + 9), [[0.7, 0.2, 0.18], [0.2, 0.34, 0.6], [0.2, 0.46, 0.3]]), 'bag', 0.18); }
    else if (k === 'check') { handle(0.05, 0.1); box(0.085, 0.23, 0.36, [1, 1, 1], 'check', 0.8); }
    else if (k === 'briefcase') { handle(0.03, 0.05); box(0.045, 0.21, 0.31, S.bag.col || [0.16, 0.13, 0.12], 'plain'); }
    else if (k === 'handbag') { handle(0.07, 0.07); box(0.05, 0.13, 0.2, S.bag.col || [0.3, 0.14, 0.13], 'leatherSleeve', 0.75); }
  }
  // ---- blob shadow: a dark patch on the street-decal layer, on its own bone so it can follow a fallen body
  if (opts.shadow !== false) {
    const r = 0.3 * (H / 1.76) * (1 + 0.25 * M.wp), y = opts.shadowY ?? 0.03, c = [0.484, 0.484, 0.517];   // = the placeholder figures' patch
    mb.tube({ us: US8, rings: [{ pts: ell(US8, 0, y, 0, r, r * 0.62), w: [[B.shadow, 1]], col: c, tile: 'plain', v: 0.5 }], capTop: { flat: true }, center: [0, -1, 0] });
  }
  // ---- rest pose of the skeleton
  const rest = {
    root: [0, 0, 0], hips: [0, M.hipY, 0], spine: [0, M.waistY, 0], chest: [0, M.ribY, 0], neck: [0, M.neckY, 0], head: [0, M.chinY + 0.28 * hh, 0], shadow: [0, 0, 0],
    armL: [-armX, M.shY, 0], foreL: [-armX, M.elbowY, 0], handL: [-armX, M.wristY, 0], armR: [armX, M.shY, 0], foreR: [armX, M.elbowY, 0], handR: [armX, M.wristY, 0],
    thighL: [-M.hipX, M.hipY, 0], shinL: [-M.hipX, M.kneeY, 0], footL: [-M.hipX, M.ankleY, 0], thighR: [M.hipX, M.hipY, 0], shinR: [M.hipX, M.kneeY, 0], footR: [M.hipX, M.ankleY, 0],
  };
  // how far the arms must hang out to clear the hips, coat and anything carried
  for (const n of ['foreL', 'handL', 'foreR', 'handR']) rest[n] = turn(n.endsWith('L') ? -1 : 1, rest[n]);
  const rig = { H, hipY: M.hipY, ankleY: M.ankleY, thigh: M.hipY - M.kneeY, shin: M.kneeY - M.ankleY, upper: M.upper, fore: M.fore, hipX: M.hipX, armX, shY: M.shY, hh, armRest, armBind: armRest, footLen: 0.17 * H,
    sex: S.build.sex, weight: S.build.weight, muscle: S.build.muscle, age: S.build.age, carry, long, skirt: !!bot.skirt, rest };
  return { geometry: mb.geometry(), rest, rig };
}

// ---------------------------------------------------------------- material (one for every character)
let material = null;
export function characterMaterial() {
  if (material) return material;
  material = new THREE.MeshLambertMaterial({ map: makeAtlas(), vertexColors: true });
  material.name = 'riga-character';
  material.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', 'vec4 chTex = texture2D( map, vMapUv ); float chTint = step( 0.75, chTex.a ); diffuseColor.rgb *= chTex.rgb;')   // alpha = tint mask, not opacity
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= mix( vec3( 1.0 ), vColor.rgb, chTint );');
  };
  material.customProgramCacheKey = () => 'riga-character';
  return material;
}

// ---------------------------------------------------------------- createCharacter
export function createCharacter(opts = {}) {
  const group = new THREE.Group(); group.name = 'character';
  const bones = BONES.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
  BONES.forEach((n, i) => { if (PARENT[n]) bones[B[PARENT[n]]].add(bones[i]); });
  const skeleton = new THREE.Skeleton(bones);
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), characterMaterial());
  mesh.name = 'character-skin'; mesh.add(bones[0]); group.add(mesh);
  const lod = { near: null, far: null, isFar: false };
  group.userData.setLOD = (far) => { if (far === lod.isFar || !lod.near) return; lod.isFar = far; mesh.geometry = far ? lod.far : lod.near; };
  function rebuild(o) {
    // two levels of detail from the same rings: the refined mesh up close, the plain one far away (same skeleton)
    const S = resolve(o), built = buildMesh(S, o), want = MeshBuilder.detail;
    let far = built;
    if (want > 1) { MeshBuilder.detail = 1; try { far = buildMesh(S, o); } finally { MeshBuilder.detail = want; } }
    if (lod.near) lod.near.dispose(); if (lod.far && lod.far !== lod.near) lod.far.dispose();
    lod.near = built.geometry; lod.far = far.geometry; lod.isFar = false;
    mesh.geometry = built.geometry;
    BONES.forEach((n, i) => { const p = built.rest[n], q = PARENT[n] ? built.rest[PARENT[n]] : [0, 0, 0]; bones[i].position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); bones[i].quaternion.identity(); bones[i].scale.set(1, 1, 1); });
    mesh.updateMatrixWorld(true);
    if (!mesh.skeleton || mesh.skeleton !== skeleton) mesh.bind(skeleton); else { skeleton.calculateInverses(); }
    const H = S.build.height;
    mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H * 0.5, 0), H * 1.25);                 // roomy: poses reach well outside the rest pose
    mesh.geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-H, -0.1, -H * 1.2), new THREE.Vector3(H, H * 1.3, H * 1.2));
    if (lod.far !== lod.near) { lod.far.boundingSphere = mesh.geometry.boundingSphere.clone(); lod.far.boundingBox = mesh.geometry.boundingBox.clone(); }
    mesh.boundingSphere = mesh.geometry.boundingSphere.clone(); mesh.boundingBox = mesh.geometry.boundingBox.clone();
    Object.assign(group.userData, { spec: S, options: o, rig: { ...built.rig, bones, restLocal: bones.map((b) => b.position.clone()) }, triangles: mesh.geometry.index.count / 3, height: H });
    return group;
  }
  // SkinnedMesh would recompute its bounds from the rest pose: keep ours
  mesh.computeBoundingSphere = function () { if (!this.boundingSphere) this.boundingSphere = this.geometry.boundingSphere.clone(); };
  mesh.computeBoundingBox = function () { if (!this.boundingBox) this.boundingBox = this.geometry.boundingBox.clone(); };
  Object.assign(group.userData, { mesh, skeleton, rebuild, slug: 'character' });
  // setOutfit / setBuild: swap modules on a live character (the animator keeps working: same bones)
  group.userData.setOutfit = (outfit) => rebuild({ ...group.userData.options, outfit: { ...(group.userData.options.outfit || {}), ...outfit } });
  group.userData.setBuild = (build) => rebuild({ ...group.userData.options, build: { ...(group.userData.options.build || {}), ...build } });
  group.userData.dispose = () => { lod.near && lod.near.dispose(); lod.far && lod.far.dispose(); };
  return rebuild(opts);
}

// ---------------------------------------------------------------- 1990s Rīga people (every choice here is a period guess, see README)
const P = PALETTE;
export const PRESETS = {
  player: { build: { sex: 'm', height: 1.8, weight: 0, muscle: 0.45, age: 0.28 }, outfit: { top: { type: 'leather', col: P.leather[0] }, bottom: { type: 'jeans', col: P.jeans[0] }, shoes: { type: 'shoes', col: P.shoe[0] }, hair: { type: 'short', col: P.hair.brown }, face: 1 } },
  bratok: { build: { sex: 'm', height: 1.86, weight: 0.35, muscle: 1, age: 0.3, shoulders: 0.6 }, outfit: { top: { type: 'leather', col: P.leather[0] }, bottom: { type: 'track', col: P.track[0] }, shoes: 'trainers', hair: { type: 'buzz', col: P.hair.brown }, face: 3 } },
  businessman: { build: { sex: 'm', height: 1.76, weight: 0.55, muscle: 0.3, age: 0.5 }, outfit: { top: { type: 'blazer', col: [0.56, 0.1, 0.16] }, bottom: { type: 'slacks', col: P.slacks[0] }, hair: { type: 'balding', col: P.hair.brown }, face: 2, bag: { type: 'briefcase', hand: 'R' } } },
  pensionerF: { build: { sex: 'f', height: 1.56, weight: 0.5, muscle: 0, age: 0.92 }, outfit: { top: { type: 'coat', col: P.coat[4] }, bottom: { type: 'longskirt', col: P.skirt[3] }, shoes: 'valenki', hat: { type: 'headscarf', col: P.scarf[1] }, hair: 'bun', face: 14, bag: { type: 'check', hand: 'L' } } },
  pensionerM: { build: { sex: 'm', height: 1.68, weight: 0.1, muscle: 0, age: 0.9 }, outfit: { top: { type: 'longcoat', col: P.coat[0] }, bottom: { type: 'slacks', col: P.slacks[4] }, shoes: 'boots', hat: { type: 'ushanka', col: P.fur[1] }, hair: 'balding', face: 6, scarf: P.scarf[0] } },
  youngWoman: { build: { sex: 'f', height: 1.7, weight: -0.5, muscle: 0.1, age: 0.2, legs: 0.5 }, outfit: { top: { type: 'puffer', col: P.puffer[1] }, bottom: { type: 'mini', col: P.skirt[0] }, shoes: { type: 'tallboots', col: P.shoe[0] }, hair: { type: 'perm', col: P.hair.bleached }, face: 10, bag: { type: 'handbag', hand: 'R' } } },
  student: { build: { sex: 'm', height: 1.83, weight: -0.7, muscle: 0, age: 0.15, legs: 0.4 }, outfit: { top: { type: 'denim', col: P.jeans[0] }, bottom: { type: 'jeans', col: P.jeans[1] }, shoes: 'trainers', hat: { type: 'beanie', col: P.knit[0] }, hair: 'long', face: 0 } },
  furLady: { build: { sex: 'f', height: 1.66, weight: 0.3, muscle: 0, age: 0.5, hips: 0.5 }, outfit: { top: { type: 'furcoat', col: P.fur[0] }, bottom: { type: 'skirt', col: P.skirt[0] }, shoes: { type: 'tallboots', col: P.shoe[1] }, hat: { type: 'furhat', col: P.fur[2] }, hair: 'bob', face: 15, collarCol: P.fur[2], bag: { type: 'handbag', hand: 'L' } } },
  worker: { build: { sex: 'm', height: 1.72, weight: 0.2, muscle: 0.6, age: 0.55 }, outfit: { top: { type: 'quilt', col: P.quilt[0] }, bottom: { type: 'slacks', col: P.slacks[1] }, shoes: 'boots', hat: { type: 'flatcap', col: [0.3, 0.3, 0.3] }, hair: { type: 'short', col: P.hair.grey }, face: 5, gloves: [0.36, 0.3, 0.22] } },
  tracksuit: { build: { sex: 'm', height: 1.75, weight: -0.2, muscle: 0.5, age: 0.2 }, outfit: { top: { type: 'track', col: P.track[1] }, bottom: { type: 'track', col: P.track[1] }, shoes: 'trainers', hair: { type: 'buzz', col: P.hair.straw }, face: 0 } },
  shopper: { build: { sex: 'f', height: 1.63, weight: 0.75, muscle: 0, age: 0.6, hips: 0.6 }, outfit: { top: { type: 'puffer', col: P.puffer[0] }, bottom: { type: 'slacks', col: P.slacks[0] }, shoes: 'boots', hat: { type: 'beret', col: P.knit[0] }, hair: { type: 'perm', col: P.hair.henna }, face: 12, bag: { type: 'plastic', hand: 'R' } } },
  teacher: { build: { sex: 'f', height: 1.68, weight: -0.1, muscle: 0, age: 0.42 }, outfit: { top: { type: 'longcoat', col: P.coat[1] }, bottom: { type: 'skirt', col: P.skirt[2] }, shoes: { type: 'boots', col: P.shoe[1] }, hair: { type: 'ponytail', col: P.hair.lightBrown }, face: 11, scarf: P.scarf[2] } },
  sweaterMan: { build: { sex: 'm', height: 1.79, weight: 0.15, muscle: 0.2, age: 0.4 }, outfit: { top: { type: 'sweater', col: P.knit[1] }, bottom: { type: 'jeans', col: P.jeans[2] }, shoes: 'shoes', hair: { type: 'short', col: P.hair.blond }, face: 7 } },
  girlJeans: { build: { sex: 'f', height: 1.74, weight: -0.3, muscle: 0.3, age: 0.22 }, outfit: { top: { type: 'leather', col: P.leather[1] }, bottom: { type: 'jeans', col: P.jeans[0] }, shoes: 'trainers', hair: { type: 'long', col: P.hair.blond }, face: 8, scarf: P.scarf[1] } },
  sheepskinMan: { build: { sex: 'm', height: 1.74, weight: 0.8, muscle: 0.2, age: 0.6 }, outfit: { top: { type: 'sheepskin', col: P.fur[4] }, bottom: { type: 'slacks', col: P.slacks[2] }, shoes: 'boots', hat: { type: 'furhat', col: P.fur[1] }, hair: 'balding', face: 4, collarCol: [0.84, 0.78, 0.64] } },
  summer: { build: { sex: 'm', height: 1.77, weight: 0, muscle: 0.7, age: 0.25 }, outfit: { top: { type: 'tee', col: [0.82, 0.8, 0.74] }, bottom: { type: 'jeans', col: P.jeans[0] }, shoes: 'trainers', hair: { type: 'short', col: P.hair.black }, face: 3, skin: 'tan' } },
};

// A seeded passer-by for a December street. Returns options for createCharacter().
export function randomPerson(seed = 1, o = {}) {
  const R = typeof seed === 'function' ? seed : rng(seed * 2654435761), r = (a, b) => a + (b - a) * R(), ch = (p) => R() < p;
  const f = o.sex ? o.sex === 'f' : ch(0.52), age = o.age ?? clamp(0.12 + Math.pow(R(), 0.8) * 0.85, 0, 1), old = age > 0.66, young = age < 0.32;
  const build = { sex: f ? 'f' : 'm', height: (f ? 1.65 : 1.775) + (R() + R() + R() - 1.5) * 0.085 - (old ? 0.04 : 0), weight: clamp((R() + R() - 1) * 1.1 + (age - 0.3) * 0.5, -1, 1), muscle: f ? r(0, 0.3) : clamp(r(-0.2, 1) * (old ? 0.3 : 1), 0, 1), age, legs: r(-0.6, 0.6), shoulders: r(-0.5, 0.6), hips: r(-0.5, 0.6), head: r(-0.5, 0.5) };
  const out = {}, pk = (a) => a[Math.floor(R() * a.length)];
  out.skin = pk(['pale', 'pale', 'ruddy', 'ruddy', 'sallow']);
  if (f) {
    const t = old ? pk(['coat', 'coat', 'longcoat', 'puffer', 'furcoat']) : young ? pk(['puffer', 'puffer', 'leather', 'coat', 'furcoat', 'denim', 'sheepskin']) : pk(['coat', 'longcoat', 'furcoat', 'puffer', 'sheepskin', 'leather']);
    out.top = { type: t };
    out.bottom = { type: old ? pk(['longskirt', 'skirt', 'slacks']) : young ? pk(['mini', 'jeans', 'jeans', 'skirt', 'leggings']) : pk(['skirt', 'skirt', 'slacks', 'jeans', 'longskirt']) };
    out.shoes = { type: BOTTOMS[out.bottom.type].skirt ? pk(old ? ['valenki', 'boots', 'boots'] : ['tallboots', 'tallboots', 'boots']) : pk(['boots', 'boots', 'trainers']) };
    out.hair = { type: old ? pk(['bun', 'perm', 'bob']) : pk(['bob', 'long', 'perm', 'ponytail', 'long', 'perm']) };
    if (!old && ch(0.3)) out.hair.col = pk([P.hair.bleached, P.hair.henna, P.hair.red, P.hair.black]); if (old && ch(0.3)) out.hair.col = P.hair.henna;
    out.hat = { type: old ? pk(['headscarf', 'headscarf', 'beret', 'furhat', 'beanie']) : ch(0.55) ? pk(['beret', 'furhat', 'beanie', 'beanie', 'none']) : 'none' };
    if (ch(0.6)) out.bag = { type: old ? pk(['check', 'plastic', 'plastic', 'handbag']) : pk(['handbag', 'handbag', 'plastic']), hand: ch(0.5) ? 'L' : 'R' };
  } else {
    const hard = !old && build.muscle > 0.6;
    const t = old ? pk(['longcoat', 'coat', 'quilt', 'sheepskin', 'puffer']) : hard ? pk(['leather', 'leather', 'track', 'puffer']) : young ? pk(['denim', 'puffer', 'leather', 'track', 'puffer', 'quilt']) : pk(['leather', 'coat', 'longcoat', 'puffer', 'sheepskin', 'quilt', 'blazer']);
    out.top = { type: t }; if (t === 'blazer') out.top.col = ch(0.6) ? [0.56, 0.1, 0.16] : pk(P.coat);
    out.bottom = { type: hard || t === 'track' ? pk(['track', 'track', 'jeans']) : old ? 'slacks' : pk(['jeans', 'jeans', 'slacks', 'slacks', 'track']) };
    if (t === 'track' && ch(0.7)) { out.top.col = pk(P.track); out.bottom = { type: 'track', col: out.top.col }; }
    out.shoes = { type: out.bottom.type === 'track' ? 'trainers' : old ? 'boots' : pk(['shoes', 'shoes', 'boots', 'trainers']) };
    out.hair = { type: old ? pk(['balding', 'short', 'balding']) : hard ? pk(['buzz', 'buzz', 'short']) : pk(['short', 'short', 'buzz', 'balding', 'long']) };
    out.hat = { type: old ? pk(['ushanka', 'flatcap', 'furhat', 'beanie', 'none']) : ch(0.5) ? pk(['beanie', 'beanie', 'ushanka', 'flatcap', 'furhat']) : 'none' };
    if (ch(0.3)) out.bag = { type: t === 'blazer' || t === 'longcoat' || t === 'coat' ? pk(['briefcase', 'briefcase', 'plastic']) : pk(['plastic', 'plastic', 'check']), hand: ch(0.5) ? 'L' : 'R' };
  }
  if (ch(0.3) && !['furcoat', 'sheepskin'].includes(out.top.type)) out.scarf = pk(P.scarf);
  if (ch(0.3)) out.gloves = pk([[0.14, 0.13, 0.13], [0.3, 0.2, 0.14], [0.5, 0.2, 0.2], [0.3, 0.32, 0.36]]);
  return { build, outfit: out, seed: Math.floor(R() * 1e9) };
}

// A row of the presets, 1.1 m apart. Also what the coplanarity guard walks (it calls every create*() with no arguments).
export function createCharacterLineup(names = Object.keys(PRESETS)) {
  const g = new THREE.Group(); g.name = 'character-lineup';
  names.forEach((n, i) => { const c = createCharacter(PRESETS[n]); c.name = n; c.position.x = (i - (names.length - 1) / 2) * 1.1; g.add(c); });
  for (let i = 0; i < 8; i++) { const c = createCharacter(randomPerson(100 + i)); c.position.set((i - 3.5) * 1.1, 0, 2.2); c.visible = !globalThis.__noRand; g.add(c); }
  return g;
}
