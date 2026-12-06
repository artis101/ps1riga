// Mercedes-Benz W140 / V140 S-Class ("Kabans"), long-wheelbase saloon as seen in Riga in the 1990s.
// Procedural low-poly model in the project's PS1 / Colville style. No external assets, no badges:
// the bonnet star and every manufacturer mark are left off on purpose.
//
// Units: metres. Origin: ground level, centred under the car. +Y up. Forward (the nose) is -Z.
// The car's right-hand side is +X.
//
// Usage:
//   import { createMercedesW140 } from './mercedes_w140.js';
//   const car = createMercedesW140({ paint: 'blueblack' });
//   scene.add(car);
//   car.userData.roll(metres);    // spin the wheels after moving the car
//   car.userData.steer(radians);  // turn the front wheels (+ = left)
//   car.userData.wheels = [{ object, radius, front, key }] for wheel_FL / FR / RL / RR
//
// Sourced dimensions (V140 long wheelbase): length 5.213, width 1.886, height 1.486,
// wheelbase 3.140, track 1.606 front / 1.579 rear, tyres 235/60 R16.
// Overhangs, side silhouette, glass and pillar stations and lamp positions were measured off a
// 600 SEL four-view line drawing and checked against photos (README.md). Section shapes are fitted.

import * as THREE from 'three';

// ------------------------------------------------------------------ dimensions
const LEN = 5.213, WID = 1.886, HGT = 1.486, WB = 3.14;
const FRONT_Z = -LEN / 2;                 // -2.6065
const AXLE_F = -1.73, AXLE_R = AXLE_F + WB; // overhangs 0.877 m front / 1.196 m rear, measured off a V140 side drawing
const TRACK_F = 1.606, TRACK_R = 1.579;
const TYRE_R = 0.344, TYRE_W = 0.235;     // 235/60 R16 = 688 mm diameter
const ARCH_R = 0.41;

// ------------------------------------------------------------------ paints (sRGB)
// Popular W140 colours of the period. Two-tone = the pre-1994 "Sacco plates": lower body in a
// contrasting shade. Facelift cars (1994-98) had them body-coloured.
export const PAINTS = {
  blueblack: { body: '#262b35', lower: '#3c4048' },   // 199 blauschwarz
  black:     { body: '#222326', lower: '#3a3b3e' },   // 040 schwarz
  silver:    { body: '#a8acae', lower: '#8a8e91' },   // 744 brilliantsilber
  smoke:     { body: '#6f7276', lower: '#55585c' },   // 702 rauchsilber
  green:     { body: '#26332f', lower: '#3b4542' },   // 189 smaragdschwarz
  burgundy:  { body: '#4a2228', lower: '#4f3a3d' },   // almandinrot
  white:     { body: '#d9d8d0', lower: '#b8b8b2' },
};
const C = {
  chrome: '#c4c6c2', trim: '#2a2c2e', under: '#1c1d1e', tyre: '#2a2a2a', rub: '#34363a',
  glassLow: '#2b333c', glassHigh: '#8e9ba6', mirrorGlass: '#6e7c88', handle: '#1f2124',
};

// ------------------------------------------------------------------ texture atlas (128 x 64)
const AW = 128, AH = 64;
const R = {
  white: [0, 0, 8, 8], grille: [8, 0, 40, 24], head: [48, 0, 40, 16], tail: [88, 0, 40, 16],
  plate: [0, 24, 40, 10], rim: [40, 24, 32, 32], fog: [72, 24, 8, 8], amber: [80, 24, 8, 8],
  lamp: [88, 24, 8, 8], band: [0, 40, 40, 6],
};
const FONT = { // 3x5
  A: '010101111101101', K: '101101110101101', R: '110101110101101', L: '100100100100111', B: '110101110101110',
  '-': '000000111000000', 0: '111101101101111', 1: '010110010010111', 4: '101101111001001', 9: '111101111001111',
  2: '111001111100111', 3: '111001111001111', 5: '111100111001111', 6: '111100111101111', 7: '111001001001001', 8: '111101111101111',
  G: '111100101101111', S: '111100111001111', T: '111010010010010', M: '101111101101101', O: '111101101101111', C: '111100100100111',
  E: '111100111100111', N: '101111111111101', P: '111101111100100', U: '101101101101111', V: '101101101101010', Z: '111001010100111',
};

function buildAtlas(plateText) {
  const d = new Uint8Array(AW * AH * 4);
  const q5 = (v) => Math.max(0, Math.min(255, Math.round(v / 8.226) * 8.226)) | 0; // 15-bit colour
  const put = (x, y, c) => {
    if (x < 0 || y < 0 || x >= AW || y >= AH) return;
    const i = ((AH - 1 - y) * AW + x) * 4;
    d[i] = q5(c[0]); d[i + 1] = q5(c[1]); d[i + 2] = q5(c[2]); d[i + 3] = 255;
  };
  const region = (r, fn) => { for (let y = 0; y < r[3]; y++) for (let x = 0; x < r[2]; x++) put(r[0] + x, r[1] + y, fn(x, y, r[2], r[3])); };
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

  region(R.white, () => [255, 255, 255]);

  // Radiator grille (pre-facelift): thick chrome surround, dark interior, horizontal slats + one vertical centre bar.
  region(R.grille, (x, y, w, h) => {
    const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
    if (edge === 0) return [120, 122, 120];
    if (edge <= 2) return y < 3 ? [236, 236, 230] : [205, 207, 202];
    if (edge === 3) return [60, 62, 64];
    if (Math.abs(x - (w - 1) / 2) < 1) return [196, 198, 194];          // single vertical centre bar
    return (y - 5) % 3 === 0 ? [168, 170, 166] : [30, 32, 34];          // horizontal chrome slats
  });

  // Headlamp (u = 0 inner edge, u = 1 outer edge): clear lens, two reflectors, fog section, amber indicator at the outer end.
  region(R.head, (x, y, w, h) => {
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) return [52, 54, 56];
    if (x >= w - 8) return x === w - 8 ? [70, 70, 70] : (y % 3 === 0 ? [214, 132, 44] : [238, 156, 58]); // amber indicator, pre-facelift
    if (y === 1 || y === h - 2) return [120, 126, 130];                         // chrome lens frame
    const r1 = Math.hypot(x - 8, y - 8), r2 = Math.hypot(x - 20, y - 8);
    if (r1 < 6 || r2 < 6) { const r = Math.min(r1, r2); return r < 2 ? [250, 250, 240] : [205 + r * 4, 214 + r * 3, 220]; }
    if (x > 26 && y > 4 && y < h - 4) return (x + y) % 3 === 0 ? [196, 198, 186] : [214, 214, 200]; // fog section
    return (x + y) % 4 === 0 ? [158, 170, 178] : [176, 188, 196];
  });

  // Tail lamp (u = 0 inner edge next to the plate, u = 1 outer corner): horizontal ribs, amber-red and red bands (pre-facelift).
  region(R.tail, (x, y, w, h) => {
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) return [40, 30, 30];
    const band = Math.floor((y - 1) / 3);                                       // horizontal ribs, top row = v 1
    let c = band % 2 === 0 ? [150, 58, 30] : [196, 34, 32];                    // amber-red / red bands
    if (band >= 4) c = [212, 40, 36];                                            // brighter tail/brake rows
    return c.map((v) => v * (y % 3 === 0 ? 0.84 : 1));
  });

  // Plate: 1990s Latvian style, black on white (GUESS on layout and text).
  region(R.plate, (x, y, w, h) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? [30, 30, 30] : [236, 236, 228]));
  const txt = String(plateText).toUpperCase().slice(0, 8);
  let px = Math.round((R.plate[2] - (txt.length * 4 - 1)) / 2);
  for (const ch of txt) {
    const g = FONT[ch];
    if (g) for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j * 3 + i] === '1') put(R.plate[0] + px + i, R.plate[1] + 3 + j, [24, 24, 26]);
    px += 4;
  }

  // Wheel: tyre sidewall, 16" eight-hole alloy, plain centre cap (no badge).
  region(R.rim, (x, y, w) => {
    const cx = x - w / 2 + 0.5, cy = y - w / 2 + 0.5, r = Math.hypot(cx, cy) / (w / 2); // 0..1 = tyre edge
    const a = Math.atan2(cy, cx);
    if (r > 0.97) return [26, 26, 26];
    if (r > 0.62) return r > 0.9 ? [44, 44, 44] : [36, 36, 37];
    if (r > 0.58) return [120, 122, 122];
    for (let k = 0; k < 8; k++) {
      const ha = (k / 8) * Math.PI * 2 + Math.PI / 8;
      if (Math.hypot(cx - Math.cos(ha) * 0.38 * w / 2, cy - Math.sin(ha) * 0.38 * w / 2) < 2.0) return [62, 64, 66];
    }
    if (r < 0.16) return [215, 216, 212];
    if (r < 0.19) return [110, 112, 112];
    return [188 - r * 40, 190 - r * 40, 188 - r * 40];
  });

  region(R.fog, (x, y, w, h) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? [44, 44, 46] : (y + x) % 3 ? [222, 218, 190] : [196, 194, 172]));
  region(R.amber, (x, y, w, h) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? [60, 50, 40] : [232, 160, 70 + hash(x, y) * 20]));
  region(R.lamp, (x, y, w, h) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? [60, 40, 40] : [176, 30, 32]));
  // Full-width rear light band under the tail lamps (pre-facelift): champagne ribbed lens, grey
  // ribbed patches near each end, dark centre.
  region(R.band, (x, y, w, h) => {
    if (y === 0 || y === h - 1) return [70, 64, 60];
    const u = Math.min(x, w - 1 - x) / w;                                       // 0 at the ends, 0.5 centre
    if (u > 0.06 && u < 0.17) return (x + y) % 2 ? [128, 120, 116] : [104, 98, 96];
    if (u > 0.47) return [44, 42, 42];
    return y % 2 ? [204, 184, 166] : [180, 162, 148];
  });

  const t = new THREE.DataTexture(d, AW, AH, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}

// UV corners of an atlas region: [u0, u1, vBottom, vTop]
const uvr = (r, inset = 0.25) => [(r[0] + inset) / AW, (r[0] + r[2] - inset) / AW, 1 - (r[1] + r[3] - inset) / AH, 1 - (r[1] + inset) / AH];
const WHITE_UV = [4 / AW, 1 - 4 / AH];

// ------------------------------------------------------------------ geometry builder
class Builder {
  constructor() { this.p = []; this.c = []; this.t = []; this.g = []; }
  tri(a, b, c, ca, cb, cc, ta, tb, tc, grp) {
    const ab = sub(b, a), ac = sub(c, a), n = cross(ab, ac);
    if (len(n) < 1e-7) return;
    this.p.push(...a, ...b, ...c); this.c.push(...ca, ...cb, ...cc); this.t.push(...ta, ...tb, ...tc); this.g.push(grp);
  }
  // Quad a-b-c-d around its edge. Orientation is fixed so the face points away from `inside`.
  quad(a, b, c, d, col, inside, { uv = null, grp = 0 } = {}) {
    const cols = Array.isArray(col[0]) ? col : [col, col, col, col];
    const uvs = uv || [WHITE_UV, WHITE_UV, WHITE_UV, WHITE_UV];
    let P = [a, b, c, d], Cc = cols, T = uvs;
    const n = cross(sub(c, a), sub(d, b));
    const cen = [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4];
    if (dot(n, sub(cen, inside)) < 0) { P = [a, d, c, b]; Cc = [cols[0], cols[3], cols[2], cols[1]]; T = [uvs[0], uvs[3], uvs[2], uvs[1]]; }
    this.tri(P[0], P[1], P[2], Cc[0], Cc[1], Cc[2], T[0], T[1], T[2], grp);
    this.tri(P[0], P[2], P[3], Cc[0], Cc[2], Cc[3], T[0], T[2], T[3], grp);
  }
  triO(a, b, c, col, inside, grp = 0) {
    const n = cross(sub(b, a), sub(c, a));
    const cen = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    if (dot(n, sub(cen, inside)) < 0) [b, c] = [c, b];
    this.tri(a, b, c, col, col, col, WHITE_UV, WHITE_UV, WHITE_UV, grp);
  }
  // Hexahedron: f = front quad [bl, br, tr, tl], k = back quad in the same order.
  box(f, k, col, { frontUV = null, frontCol = null } = {}) {
    const ins = [0, 1, 2].map((i) => (f[0][i] + f[2][i] + k[0][i] + k[2][i]) / 4);
    this.quad(f[0], f[1], f[2], f[3], frontCol || col, ins, { uv: frontUV });
    this.quad(k[0], k[1], k[2], k[3], col, ins);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(f[i], f[j], k[j], k[i], col, ins); }
  }
  mesh(material, creaseDeg = 0) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(this.p), n = new Float32Array(this.p.length);
    const triN = [];
    for (let i = 0; i < this.g.length; i++) {
      const o = i * 9, a = [pos[o], pos[o + 1], pos[o + 2]];
      triN.push(norm(cross(sub([pos[o + 3], pos[o + 4], pos[o + 5]], a), sub([pos[o + 6], pos[o + 7], pos[o + 8]], a))));
    }
    // Smoothing groups: vertices that share a position and a group average the face normals
    // that lie within the crease angle. Group 0 stays flat (crisp PS1 facets).
    const cosC = Math.cos((creaseDeg * Math.PI) / 180), map = new Map();
    const key = (i) => `${Math.round(pos[i * 3] * 1000)},${Math.round(pos[i * 3 + 1] * 1000)},${Math.round(pos[i * 3 + 2] * 1000)}`;
    for (let v = 0; v < pos.length / 3; v++) {
      const g = this.g[(v / 3) | 0]; if (!g) continue;
      const k = g + '|' + key(v); (map.get(k) || map.set(k, []).get(k)).push(v);
    }
    for (let v = 0; v < pos.length / 3; v++) {
      const t = (v / 3) | 0, fn = triN[t], g = this.g[t];
      let s = fn;
      if (g && creaseDeg > 0) {
        s = [0, 0, 0];
        for (const w of map.get(g + '|' + key(v))) { const m = triN[(w / 3) | 0]; if (dot(m, fn) >= cosC) s = add(s, m); }
        s = norm(s);
      }
      n[v * 3] = s[0]; n[v * 3 + 1] = s[1]; n[v * 3 + 2] = s[2];
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.t), 2));
    geo.computeBoundingSphere();
    return new THREE.Mesh(geo, material);
  }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a, b, t) => a + (b - a) * t;
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }; // sRGB hex -> linear

// ------------------------------------------------------------------ body sections
// Half-section at a station, bottom to top: bottom (wb, yb), sill (ws, ys), widest point at the
// rub-strip line (wm, ym), belt crease (wl, yl), shoulder edge (wt, yt), centre top (0, yc).
// Keyed by z and interpolated linearly. Heights follow the measured silhouette; widths are fitted to
// the front and rear drawings (cross-section shape between those points is a GUESS).
const KEYS = [
  // Centre-top heights (yc) follow the measured side silhouette: bonnet 0.82 m at the nose rising
  // to 1.02 m at the cowl, boot deck 1.12 m at the rear-window foot falling to 1.045 m at the tail.
  [-2.53, { yb: .30, wb: .70, ys: .32, ws: .80, ym: .55, wm: .855, yl: .79, wl: .855, yt: .82, wt: .80, yc: .835 }],
  [-2.42, { yb: .24, wb: .78, ys: .27, ws: .88, ym: .54, wm: .918, yl: .84, wl: .905, yt: .865, wt: .83, yc: .87 }],
  [-2.05, { yb: .21, wb: .80, ys: .26, ws: .915, ym: .53, wm: .940, yl: .89, wl: .918, yt: .915, wt: .84, yc: .925 }],
  [-1.55, { yb: .20, wb: .80, ys: .25, ws: .92, ym: .52, wm: .943, yl: .925, wl: .918, yt: .96, wt: .845, yc: .98 }],
  [-1.03, { yb: .20, wb: .80, ys: .25, ws: .92, ym: .52, wm: .943, yl: .955, wl: .918, yt: 1.0, wt: .845, yc: 1.02 }],
  [1.00, { yb: .20, wb: .80, ys: .25, ws: .92, ym: .52, wm: .943, yl: .965, wl: .918, yt: 1.01, wt: .845, yc: 1.03 }],
  [1.60, { yb: .21, wb: .80, ys: .26, ws: .915, ym: .52, wm: .940, yl: .975, wl: .91, yt: 1.04, wt: .84, yc: 1.075 }],
  [1.97, { yb: .23, wb: .79, ys: .27, ws: .90, ym: .53, wm: .935, yl: .99, wl: .90, yt: 1.08, wt: .83, yc: 1.12 }],
  [2.40, { yb: .25, wb: .78, ys: .29, ws: .885, ym: .55, wm: .925, yl: .985, wl: .89, yt: 1.06, wt: .815, yc: 1.09 }],
  [2.55, { yb: .31, wb: .72, ys: .33, ws: .82, ym: .58, wm: .87, yl: .96, wl: .85, yt: 1.03, wt: .78, yc: 1.045 }],
];
function profile(z) {
  if (z <= KEYS[0][0]) return { ...KEYS[0][1] };
  for (let i = 1; i < KEYS.length; i++) {
    const [z1, b] = KEYS[i];
    if (z <= z1) {
      const [z0, a] = KEYS[i - 1], t = (z - z0) / (z1 - z0), o = {};
      for (const k in a) o[k] = lerp(a[k], b[k], t);
      return o;
    }
  }
  return { ...KEYS[KEYS.length - 1][1] };
}
// Half-width of the body side at (z, y), for placing lamps and handles on the skin.
function sideX(z, y) {
  const p = profile(z), pts = [[p.ws, p.ys], [p.wm, p.ym], [p.wl, p.yl], [p.wt, p.yt]];
  if (y <= pts[0][1]) return pts[0][0];
  for (let i = 1; i < pts.length; i++) if (y <= pts[i][1]) return lerp(pts[i - 1][0], pts[i][0], (y - pts[i - 1][1]) / (pts[i][1] - pts[i - 1][1]));
  return pts[3][0];
}
function archStation(az, phi) {
  const z = az - ARCH_R * Math.cos(phi), ya = TYRE_R + ARCH_R * Math.sin(phi), p = profile(z);
  p.ys = ya; p.yb = ya; p.wb = p.ws; p.ym = Math.max(p.ym, ya);
  return { z, p, arch: true };
}

// ------------------------------------------------------------------ main
export function createMercedesW140(opts = {}) {
  const paint = typeof opts.paint === 'object' ? opts.paint : PAINTS[opts.paint || 'blueblack'] || { body: opts.paint, lower: opts.paint };
  const twoTone = opts.twoTone !== false;           // pre-facelift contrasting lower body (default on)
  const plateText = opts.plate ?? 'AK-1994';

  const atlas = buildAtlas(plateText);
  const mat = new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true });
  mat.name = 'w140';

  const body = lin(paint.body), lower = twoTone ? lin(paint.lower) : body;
  const chrome = lin(C.chrome), trim = lin(C.trim), under = lin(C.under), rub = lin(C.rub);
  const white = [1, 1, 1];
  const glassAt = (y) => { const t = Math.max(0, Math.min(1, (y - 1.0) / 0.45)); const a = lin(C.glassLow), b = lin(C.glassHigh); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; };

  const B = new Builder();

  // ---- body loft
  const st = [];
  const N = (z) => ({ z, p: profile(z) });
  const seam = (z) => { st.push(N(z)); st.push({ ...N(z + 0.016), seamAfter: true }); };
  st.push(N(-2.53), N(-2.42), N(-2.20));
  for (let i = 0; i <= 4; i++) st.push(archStation(AXLE_F, (i / 4) * Math.PI));
  st.push(N(-1.25));
  seam(-0.98);                                        // front door, leading edge
  seam(0.16);                                         // front / rear door shut line
  st.push(N(0.97));                                   // rear door shut line is a decal (it follows the arch)
  for (let i = 0; i <= 4; i++) st.push(archStation(AXLE_R, (i / 4) * Math.PI));
  st.push(N(1.97), N(2.40), N(2.55));

  // ring: index 0 = centre top ... 6 = centre bottom, for the right side (+x); mirrored for the left.
  const ring = (s, side) => {
    const p = s.p, x = (w) => w * side;
    return [[0, p.yc, s.z], [x(p.wt), p.yt, s.z], [x(p.wl), p.yl, s.z], [x(p.wm), p.ym, s.z], [x(p.ws), p.ys, s.z], [x(p.wb), p.yb, s.z], [0, p.yb, s.z]];
  };
  const segCol = [body, body, body, lower, lower, under];
  for (let i = 0; i < st.length - 1; i++) {
    const s0 = st[i], s1 = st[i + 1];
    let bias = 0;
    if (!s0.arch && s1.arch) bias = -0.2; else if (s0.arch && !s1.arch) bias = 0.2;
    const ins = [0, (s0.p.yb + s0.p.yc + s1.p.yb + s1.p.yc) / 4, (s0.z + s1.z) / 2 + bias];
    for (const side of [1, -1]) {
      const a = ring(s0, side), b = ring(s1, side);
      for (let k = 0; k < 6; k++) {
        let col = segCol[k];
        if (s1.seamAfter && k >= 1 && k <= 3) col = trim;  // door shut line
        const grp = s1.seamAfter || bias ? 0 : 1;
        B.quad(a[k], b[k], b[k + 1], a[k + 1], col, ins, { grp });
      }
    }
  }
  // end caps (flat fans)
  for (const [s, dz] of [[st[0], 0.15], [st[st.length - 1], -0.15]]) {
    const r = [...ring(s, 1), ...ring(s, -1).reverse()];
    const cen = [0, (s.p.yb + s.p.yc) / 2, s.z], ins = [0, cen[1], s.z + dz];
    for (let i = 0; i < r.length - 1; i++) B.triO(cen, r[i], r[i + 1], i < 4 || i > 9 ? body : lower, ins);
  }

  // Thin strip laid on the body side along a (z, y) polyline, `off` metres proud of the skin.
  const sideStrip = (pts, wdt, col, off, s) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [z0, y0] = pts[i], [z1, y1] = pts[i + 1], l = Math.hypot(z1 - z0, y1 - y0);
      const nz = -(y1 - y0) / l * wdt / 2, ny = (z1 - z0) / l * wdt / 2;
      const q = (z, y) => [(sideX(z, y) + off) * s, y, z];
      B.quad(q(z0 - nz, y0 - ny), q(z1 - nz, y1 - ny), q(z1 + nz, y1 + ny), q(z0 + nz, y0 + ny), col, [0, y0, (z0 + z1) / 2]);
    }
  };

  // ---- greenhouse loft: ring = belt (glass foot), roof edge, roof inner edge, centre.
  // Belts sit just inside the body shoulder so the glass grows out of the skin with no gap.
  // Stations follow the measured side silhouette: windscreen foot -1.03 m, header -0.41 m, roof 1.486 m
  // over the B-pillar, rear-window header 1.16 m, rear-window foot 1.97 m at 1.12 m high.
  const CAB = [
    { z: -1.03, r: [[.83, .965], [.825, .975], [.77, .985], [0, 1.00]] },     // cowl
    { z: -0.41, r: [[.865, .97], [.665, 1.42], [.605, 1.45], [0, 1.474]] },   // windscreen header
    { z: 0.08, r: [[.875, .97], [.65, 1.44], [.59, 1.465], [0, 1.486]] },     // B-pillar front
    { z: 0.27, r: [[.875, .97], [.65, 1.44], [.59, 1.465], [0, 1.486]] },     // B-pillar rear
    { z: 0.93, r: [[.87, .97], [.645, 1.438], [.585, 1.462], [0, 1.484]] },   // rear door glass end
    { z: 0.98, r: [[.87, .97], [.645, 1.437], [.585, 1.461], [0, 1.483]] },   // division bar end
    { z: 1.16, r: [[.865, .975], [.635, 1.425], [.575, 1.448], [0, 1.47]] },  // rear window header
    { z: 1.55, r: [[.85, 1.0], [.69, 1.30], [.615, 1.32], [0, 1.345]] },      // rear window, mid
    { z: 1.97, r: [[.80, 1.06], [.79, 1.065], [.70, 1.07], [0, 1.10]] },     // rear window foot (buried 2 cm)
  ];
  //           k0 side         k1 roof edge  k2 roof/screens
  const CAB_COL = [
    ['glass', 'body', 'glass'],   // A-pillar span: door glass / pillar / windscreen
    ['glass', 'chrome', 'body'],  // front door glass
    ['trim', 'chrome', 'body'],   // B-pillar (black)
    ['glass', 'chrome', 'body'],  // rear door glass
    ['trim', 'chrome', 'body'],   // division bar
    ['body', 'chrome', 'body'],   // C-pillar ahead of the header (quarter light is a decal)
    ['body', 'body', 'glass'],    // C-pillar / rear window
    ['body', 'body', 'glass'],
  ];
  for (let i = 0; i < CAB.length - 1; i++) {
    const s0 = CAB[i], s1 = CAB[i + 1], ins = [0, 1.0, (s0.z + s1.z) / 2];
    for (const side of [1, -1]) {
      const P = (s, k) => [s.r[k][0] * side, s.r[k][1], s.z];
      for (let k = 0; k < 3; k++) {
        const v = [P(s0, k), P(s1, k), P(s1, k + 1), P(s0, k + 1)];
        const kind = CAB_COL[i][k];
        const col = kind === 'glass' ? v.map((q) => glassAt(q[1])) : kind === 'body' ? body : kind === 'chrome' ? chrome : trim;
        B.quad(v[0], v[1], v[2], v[3], col, ins, { grp: kind === 'body' ? 2 : 0 });
      }
    }
  }
  // x of the side glass / C-pillar surface (belt to roof edge) at (z, y)
  const cabX = (z, y) => {
    let i = 0; while (i < CAB.length - 2 && z > CAB[i + 1].z) i++;
    const a = CAB[i], b = CAB[i + 1], t = (z - a.z) / (b.z - a.z);
    const bx = lerp(a.r[0][0], b.r[0][0], t), by = lerp(a.r[0][1], b.r[0][1], t);
    const ex = lerp(a.r[1][0], b.r[1][0], t), ey = lerp(a.r[1][1], b.r[1][1], t);
    return lerp(bx, ex, (y - by) / (ey - by));
  };
  // chrome waist strip along the foot of the side glass (front door to the quarter light)
  for (const side of [1, -1]) {
    const yA = 0.998, yB = 1.016;
    const xAt = (s, y) => { const [b, r] = [s.r[0], s.r[1]]; const t = (y - b[1]) / (r[1] - b[1]); return lerp(b[0], r[0], t); };
    for (let i = 1; i <= 5; i++) {
      const s0 = CAB[i], s1 = CAB[i + 1];
      const p = (s, y, o) => [(xAt(s, y) + o) * side, y, s.z];
      B.quad(p(s0, yA, .012), p(s1, yA, .012), p(s1, yB, .008), p(s0, yB, .008), chrome, [0, 1.0, (s0.z + s1.z) / 2]);
    }
  }
  // rear quarter light: a triangle of glass laid 10 mm proud of the C-pillar, split at the header station
  for (const side of [1, -1]) {
    const q = (z, y) => [(cabX(z, y) + 0.010) * side, y, z];
    const zA = 0.985, zC = 1.37, yLo = 1.02, yHi = 1.37, zH = 1.16;
    const yS = yHi - (yHi - yLo) * (zH - zA) / (zC - zA);
    const ins = [0, 1.1, 1.2];
    B.quad(q(zA, yLo), q(zH, yLo), q(zH, yS), q(zA, yHi), [glassAt(yLo), glassAt(yLo), glassAt(yS), glassAt(yHi)], ins);
    B.tri(...(() => { // orient outward
      let a = q(zH, yLo), b = q(zC, yLo), c = q(zH, yS);
      const n = cross(sub(b, a), sub(c, a)); if (n[0] * side < 0) [b, c] = [c, b];
      return [a, b, c, glassAt(yLo), glassAt(yLo), glassAt(yS), WHITE_UV, WHITE_UV, WHITE_UV, 0];
    })());
  }

  // ---- front: wide low grille (horizontal slats, centre bar), headlamps with the amber indicator
  // at the outer end wrapping round the corner (pre-facelift 1991-94)
  const g = uvr(R.grille);
  {
    const zf = -2.578, zb = -2.45, wbt = 0.365, wtp = 0.35, y0 = 0.555, y1 = 0.815;
    B.box(
      [[wbt, y0, zf], [-wbt, y0, zf], [-wtp, y1, zf + 0.03], [wtp, y1, zf + 0.03]],
      [[wbt, y0, zb], [-wbt, y0, zb], [-wtp, y1, zb], [wtp, y1, zb]],
      chrome, { frontUV: [[g[0], g[2]], [g[1], g[2]], [g[1], g[3]], [g[0], g[3]]], frontCol: white });
  }
  const h = uvr(R.head), am = uvr(R.amber), tl = uvr(R.tail), bd = uvr(R.band);
  for (const s of [1, -1]) {
    const xi = 0.395 * s, xo = 0.858 * s, y0 = 0.595, y1 = 0.78, zf = -2.55, zb = -2.47;
    B.box([[xi, y0, zf], [xo, y0, zf + 0.012], [xo, y1, zf + 0.012], [xi, y1, zf]],
      [[xi, y0, zb], [xo, y0, zb], [xo, y1, zb], [xi, y1, zb]],
      trim, { frontUV: [[h[0], h[2]], [h[1], h[2]], [h[1], h[3]], [h[0], h[3]]], frontCol: white });
    // indicator wrapping round the front corner, laid 12 mm proud of the skin
    const za = -2.526, zc = -2.42, ya = 0.60, yc = 0.775;
    const q = (z, y) => [(sideX(z, y) + 0.012) * s, y, z];
    B.quad(q(za, ya), q(zc, ya), q(zc, yc), q(za, yc), white, [0, 0.7, -2.3], { uv: [[am[0], am[2]], [am[1], am[2]], [am[1], am[3]], [am[0], am[3]]] });
    // side repeater on the front wing, behind the arch
    const r0 = -1.24, r1 = -1.18;
    const qr = (z, y) => [(sideX(z, y) + 0.008) * s, y, z];
    B.quad(qr(r0, 0.735), qr(r1, 0.735), qr(r1, 0.765), qr(r0, 0.765), white, [0, 0.7, -1.2], { uv: [[am[0], am[2]], [am[1], am[2]], [am[1], am[3]], [am[0], am[3]]] });
  }

  // ---- bumpers: wrap-round loft in plan; profile = (outward offset, height) bottom to top.
  // Front: dark lip, dark slatted intake band, face, chrome capping strip under the lamps.
  // Rear: dark lip, face with a dark rub line low down, top just under the light band.
  const FPROF = [[-0.07, 0.21], [0, 0.235], [0.012, 0.30], [0.016, 0.31], [0.016, 0.50], [0.014, 0.515], [0.014, 0.535], [-0.05, 0.55]];
  const FCOL = (k) => (k <= 1 ? rub : k === 5 ? chrome : lower);
  const RPROF = [[-0.06, 0.30], [0, 0.33], [0.014, 0.38], [0.016, 0.39], [0.016, 0.60], [0.010, 0.625], [-0.04, 0.645]];
  const RCOL = (k) => (k === 0 || k === 2 ? rub : lower);
  const bumper = (half, zSign, PROF, COL) => {
    const path = [...half.slice(1).map(([x, z]) => [-x, z]).reverse(), ...half];
    const nrm = path.map((p, i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
      const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz);
      let nx = tz / l, nz = -tx / l;                    // perpendicular in plan
      if (nx * p[0] + nz * (p[1] - zSign * 1.5) < 0) { nx = -nx; nz = -nz; }
      return [nx, nz];
    });
    const pt = (i, k) => [path[i][0] + nrm[i][0] * PROF[k][0], PROF[k][1], path[i][1] + nrm[i][1] * PROF[k][0]];
    const ym = (PROF[0][1] + PROF[PROF.length - 1][1]) / 2;
    for (let i = 0; i < path.length - 1; i++) {
      const ins = [(path[i][0] + path[i + 1][0]) / 2 - (nrm[i][0] + nrm[i + 1][0]) * 0.15, ym, (path[i][1] + path[i + 1][1]) / 2 - (nrm[i][1] + nrm[i + 1][1]) * 0.15];
      for (let k = 0; k < PROF.length - 1; k++) B.quad(pt(i, k), pt(i + 1, k), pt(i + 1, k + 1), pt(i, k + 1), COL(k), ins);
    }
    for (const i of [0, path.length - 1]) {             // close the ends against the body side
      const cen = [path[i][0] - nrm[i][0] * 0.03, ym, path[i][1] - nrm[i][1] * 0.03];
      const ins = [0, ym, path[i][1] - zSign * 0.4];
      for (let k = 0; k < PROF.length - 1; k++) B.triO(cen, pt(i, k), pt(i, k + 1), lower, ins);
    }
    return { path, nrm };
  };
  bumper([[0, -2.607], [0.40, -2.598], [0.68, -2.57], [0.85, -2.50], [0.925, -2.39], [0.95, -2.27], [0.955, -2.18]], -1, FPROF, FCOL);
  bumper([[0, 2.607], [0.40, 2.598], [0.68, 2.575], [0.85, 2.51], [0.925, 2.40], [0.945, 2.20], [0.95, 1.88]], 1, RPROF, RCOL);

  // plates (front on the bumper face, rear in the boot-lid recess between the lamps)
  const pu = uvr(R.plate);
  {
    const z = -2.607 - 0.035, y0 = 0.31, y1 = 0.42;     // viewed from the front, +x is on the left
    B.box([[0.26, y0, z], [-0.26, y0, z], [-0.26, y1, z], [0.26, y1, z]], [[0.26, y0, z + 0.03], [-0.26, y0, z + 0.03], [-0.26, y1, z + 0.03], [0.26, y1, z + 0.03]],
      trim, { frontUV: [[pu[0], pu[2]], [pu[1], pu[2]], [pu[1], pu[3]], [pu[0], pu[3]]], frontCol: white });
    const zr = 2.55 + 0.03, r0 = 0.765, r1 = 0.875;
    B.box([[-0.26, r0, zr], [0.26, r0, zr], [0.26, r1, zr], [-0.26, r1, zr]], [[-0.26, r0, zr - 0.06], [0.26, r0, zr - 0.06], [0.26, r1, zr - 0.06], [-0.26, r1, zr - 0.06]],
      trim, { frontUV: [[pu[0], pu[2]], [pu[1], pu[2]], [pu[1], pu[3]], [pu[0], pu[3]]], frontCol: white });
  }

  // ---- rear lamps: trapezoid ribbed units whose inner edge follows the diagonal boot-lid shut
  // line, a full-width light band under them, and red wrap-round pieces on the wings.
  {
    const zf = 2.566, zb = 2.49, y0 = 0.725, y1 = 0.905;
    for (const s of [1, -1]) {
      const xib = 0.37 * s, xit = 0.56 * s, xo = 0.848 * s;
      B.box([[xib, y0, zf], [xo, y0, zf - 0.01], [xo, y1, zf - 0.01], [xit, y1, zf]],
        [[xib, y0, zb], [xo, y0, zb], [xo, y1, zb], [xit, y1, zb]],
        trim, { frontUV: [[tl[0], tl[2]], [tl[1], tl[2]], [tl[1], tl[3]], [tl[0], tl[3]]], frontCol: white });
      // boot-lid shut line continuing the lamp's inner edge up to the deck corner
      const d0 = [0.56 * s, 0.905], d1 = [0.70 * s, 1.02], w = 0.007, zl = 2.556;
      B.quad([d0[0] - w * s, d0[1], zl], [d0[0] + w * s, d0[1], zl], [d1[0] + w * s, d1[1], zl], [d1[0] - w * s, d1[1], zl], trim, [0, 0.9, 2.45]);
      const za = 2.52, zc = 2.42, q = (z, y) => [(sideX(z, y) + 0.012) * s, y, z];
      const lu = uvr(R.lamp);
      B.quad(q(zc, y0 + 0.01), q(za, y0 + 0.01), q(za, y1 - 0.01), q(zc, y1 - 0.01), white, [0, 0.8, 2.3], { uv: [[lu[0], lu[2]], [lu[1], lu[2]], [lu[1], lu[3]], [lu[0], lu[3]]] });
    }
    const b0 = 0.655, b1 = 0.718, xb = 0.848;           // light band, u = 0 on the car's left
    B.box([[-xb, b0, zf - 0.004], [xb, b0, zf - 0.004], [xb, b1, zf - 0.004], [-xb, b1, zf - 0.004]],
      [[-xb, b0, zb], [xb, b0, zb], [xb, b1, zb], [-xb, b1, zb]],
      trim, { frontUV: [[bd[0], bd[2]], [bd[1], bd[2]], [bd[1], bd[3]], [bd[0], bd[3]]], frontCol: white });
  }

  // ---- door mirrors at the front corner of the front door glass (body colour, glass facing rearwards)
  for (const s of [1, -1]) {
    const x0 = 0.86 * s, x1 = 1.06 * s, y0 = 1.0, y1 = 1.125, zf = -0.62, zb = -0.52;
    B.box([[x0, y0, zf + 0.02], [x1, y0 + 0.01, zf], [x1, y1, zf], [x0, y1 - 0.01, zf + 0.02]],
      [[x0, y0, zb], [x1, y0 + 0.01, zb], [x1, y1, zb], [x0, y1 - 0.01, zb]], body);
    const g0 = lin(C.mirrorGlass), q = (x, y) => [x, y, zb + 0.012];
    B.quad(q(x0 + 0.02 * s, y0 + 0.02), q(x1 - 0.015 * s, y0 + 0.025), q(x1 - 0.015 * s, y1 - 0.015), q(x0 + 0.02 * s, y1 - 0.025), g0, [s * 0.95, 1.06, -0.6]);
  }

  // ---- door handles, rear-door shut line round the arch, chrome strip on the colour break
  for (const s of [1, -1]) {
    for (const [z0, z1] of [[-0.09, 0.07], [0.96, 1.10]]) {
      const y0 = 0.875, y1 = 0.905, q = (z, y) => [(sideX(z, y) + 0.008) * s, y, z];
      B.quad(q(z0, y0), q(z1, y0), q(z1, y1), q(z0, y1), lin(C.handle), [0, 0.8, (z0 + z1) / 2]);
    }
    sideStrip([[1.33, 0.965], [1.25, 0.925], [1.17, 0.86], [1.09, 0.76], [1.03, 0.64], [0.99, 0.50], [0.977, 0.27]], 0.014, trim, 0.006, s);
    sideStrip([[-1.30, 0.537], [0.97, 0.537]], 0.022, chrome, 0.008, s);
  }

  // exhaust tips under the rear bumper (twin, right side; GUESS)
  for (const dx of [0.42, 0.51]) {
    const r = 0.03, z0 = 2.42, z1 = 2.575, y = 0.235;
    B.box([[dx - r, y - r, z1], [dx + r, y - r, z1], [dx + r, y + r, z1], [dx - r, y + r, z1]],
      [[dx - r, y - r, z0], [dx + r, y - r, z0], [dx + r, y + r, z0], [dx - r, y + r, z0]], chrome, { frontCol: lin('#111214') });
  }

  const group = new THREE.Group();
  group.name = 'MercedesW140';
  const bodyMesh = B.mesh(mat, 38);
  bodyMesh.name = 'body';
  group.add(bodyMesh);

  // ---- wheels: separate meshes pivoting at the hub (rotation.order YXZ: steer about Y, spin about the axle)
  const geoL = buildWheel(-1), geoR = buildWheel(1);
  const wheels = [];
  for (const [key, z, track] of [['FL', AXLE_F, TRACK_F], ['FR', AXLE_F, TRACK_F], ['RL', AXLE_R, TRACK_R], ['RR', AXLE_R, TRACK_R]]) {
    const s = key[1] === 'L' ? -1 : 1;
    const w = new THREE.Mesh(s < 0 ? geoL : geoR, mat);
    w.name = 'wheel_' + key; w.position.set(s * track / 2, TYRE_R, z);
    w.rotation.order = 'YXZ';
    group.add(w);
    wheels.push({ object: w, radius: TYRE_R, front: key[0] === 'F', key });
  }

  // ---- contact shadow: opaque, 1-bit dithered rim (no blending, per the art rules)
  if (opts.shadow !== false) group.add(buildShadow(opts.shadowColor || '#3c3f44'));

  let tris = 0;
  group.traverse((o) => { if (o.isMesh && o.name !== 'shadow') tris += o.geometry.attributes.position.count / 3; });
  group.userData = {
    slug: 'mercedes-w140', model: 'Mercedes-Benz W140 S-Class (V140 long wheelbase), "Kabans"',
    variant: `long-wheelbase saloon, ${twoTone ? 'pre-1994 two-tone lower body' : 'body-coloured lower body'}, paint ${typeof opts.paint === 'string' ? opts.paint : opts.paint ? 'custom' : 'blueblack'}`,
    dims: { length: LEN, width: WID, height: HGT, wheelbase: WB }, trackFront: TRACK_F, trackRear: TRACK_R,
    wheelRadius: TYRE_R, wheels, triangles: tris,
    guesses: [
      'body cross-sections (plan curvature, tumblehome, shoulder) between the measured side silhouette points',
      'exact lamp, grille and band sizes (scaled from a line drawing and photos, +-2 cm)',
      'bumper profiles and the dark intake band; quarter-light corner shape',
      'colours of the rear light band and tail-lamp ribs (from one photo)',
      '8-hole flat alloys; twin exhaust tips on the right',
      'paint shades and two-tone lower colour', '1990s Latvian plate style and number',
    ],
    roll(dist) { for (const w of wheels) w.object.rotation.x -= dist / TYRE_R; },
    steer(angle) { for (const w of wheels) if (w.front) w.object.rotation.y = angle; },
  };
  return group;
}

// Wheel around a local X axis, outer (rim) face towards `side` (+1 right, -1 left). 10 sides.
function buildWheel(side) {
  const B = new Builder(), n = 10, hw = TYRE_W / 2 * side, rimU = uvr(R.rim, 0), tyre = lin(C.tyre), W = [1, 1, 1];
  const cu = (rimU[0] + rimU[1]) / 2, cv = (rimU[2] + rimU[3]) / 2, ru = (rimU[1] - rimU[0]) / 2, rv = (rimU[3] - rimU[2]) / 2;
  const ang = (i) => (i / n) * Math.PI * 2 + Math.PI / n;
  const P = (i, x) => [x, Math.sin(ang(i)) * TYRE_R, Math.cos(ang(i)) * TYRE_R];
  const k = 0.97 / Math.cos(Math.PI / n);           // stretch so the texture circle reaches the corners
  const uv = (a) => [cu + Math.cos(a) * ru * k, cv + Math.sin(a) * rv * k];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    B.quad(P(i, -hw), P(j, -hw), P(j, hw), P(i, hw), tyre, [0, 0, 0]);   // tread (flat, chunky)
    // outer face: rim texture as a fan. Winding i -> j around +X must face +X.
    let a = P(i, hw), b = P(j, hw), ta = uv(ang(i)), tb = uv(ang(j));
    if (cross(sub(a, [hw, 0, 0]), sub(b, [hw, 0, 0]))[0] * side < 0) { [a, b] = [b, a]; [ta, tb] = [tb, ta]; }
    B.tri([hw, 0, 0], a, b, W, W, W, [cu, cv], ta, tb, 0);
    B.triO([-hw, 0, 0], P(i, -hw), P(j, -hw), tyre, [0, 0, 0]);
  }
  return B.mesh(null).geometry;
}

function buildShadow(hex) {
  const n = 64, d = new Uint8Array(n * n * 4);
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1;
    const e = Math.max(Math.abs(u) ** 4 + Math.abs(v) ** 4, 0) ** 0.25;   // rounded rectangle
    const a = Math.max(0, Math.min(1, (1 - e) / 0.16));
    const i = (y * n + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = 255;
    d[i + 3] = a * 16 > bayer[(y % 4) * 4 + (x % 4)] + 0.5 ? 255 : 0;
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(WID + 0.3, LEN + 0.4),
    new THREE.MeshBasicMaterial({ color: hex, map: t, alphaTest: 0.5, fog: true }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.name = 'shadow';
  return m;
}

export default createMercedesW140;
