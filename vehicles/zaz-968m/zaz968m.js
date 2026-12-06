// ZAZ-968M "Zaporozhets" (1979-1994), the last air-cooled, rear-engined Zaporozhets,
// as seen on Riga streets in the 1990s. Procedural low-poly / PS1-style model.
// No external assets: geometry and the single 512x256 texture atlas are generated here.
//
// Convention (shared by all vehicles in this project):
//   metres, +Y up, forward = -Z, origin = ground level at the centre of the car's footprint.
//   createZaz968M() returns a THREE.Group: one "body" mesh plus four wheel meshes
//   (wheel_FL, wheel_FR, wheel_RL, wheel_RR) pivoting on their hubs, so a game can spin and steer them.
//   About 1,800 triangles, one material, one texture.
//
// Usage:
//   import { createZaz968M } from './zaz968m.js';
//   const car = createZaz968M({ color: 'dustyBlue' });   // or color: [r,g,b] 0..255 (sRGB)
//   scene.add(car);
//
// Pass 2 (2026-12-05): profile, overhangs, glass and lamps were re-measured from photos of real
// 968Ms on Wikimedia Commons (a straight side view in Moscow, a front view in Lithuania, front and rear
// three-quarter views in Gdynia, rear three-quarters in Tashkent). See README.md for what was measured.
// Factory figures: length 3,765 mm, width 1,490 mm, height 1,400 mm, wheelbase 2,160 mm,
// track 1,228 front / 1,212 rear, 6.15-13 tyres.

import * as THREE from 'three';

// ------------------------------------------------------------------ dimensions
export const ZAZ968M_SPEC = {
  length: 3.765, width: 1.49, height: 1.40, wheelbase: 2.16,
  trackFront: 1.228, trackRear: 1.212, wheelRadius: 0.30, tyreWidth: 0.155,
  frontAxleFromNose: 0.64, // measured from a straight side photo (0.64 m front, 0.965 m rear overhang)
};
const S = ZAZ968M_SPEC;
const L = S.length, HALF = L / 2;
const AX_F = S.frontAxleFromNose, AX_R = AX_F + S.wheelbase; // distances d from the front bumper
const zOf = (d) => d - HALF;                                  // d (from nose) -> z (forward = -Z)
const D_NOSE = 0.06, D_TAIL = L - 0.06;                        // body panel ends; the bumpers stand 6 cm proud

export const COLORS = {           // 1990s ZAZ factory colours, muted to the project's tempera palette (GUESSES)
  dustyBlue: [132, 160, 190],
  cream: [222, 204, 160],
  sage: [146, 178, 136],
  ochre: [214, 162, 70],
  red: [178, 58, 48],
  white: [226, 224, 212],
};

// ------------------------------------------------------------------ side-profile tables (d from nose, metres)
const lerpT = (tab, d) => {
  if (d <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) if (d <= tab[i][0]) {
    const [d0, v0] = tab[i - 1], [d1, v1] = tab[i];
    return v0 + (v1 - v0) * (d - d0) / (d1 - d0);
  }
  return tab[tab.length - 1][1];
};
// half-width at the belt crease (plan view): nearly a box, with tight corners at both ends
const W_BELT = [[0.06, 0.700], [0.10, 0.726], [0.20, 0.742], [0.40, 0.745], [3.40, 0.745], [3.58, 0.738],
  [3.66, 0.722], [3.705, 0.695]];
// the belt crease (with its thin moulding) runs dead level round the whole car, rising 4 cm to the tail
const Y_BELT = [[0.06, 0.745], [1.0, 0.76], [2.5, 0.78], [3.705, 0.79]];
// centre-line top: high, almost flat front lid rounding over the nose; 48-degree windscreen; flat roof;
// steep rear window; long engine lid falling gently and rounding over the tail
const Y_TOP = [[0.06, 0.80], [0.09, 0.855], [0.14, 0.89], [0.22, 0.905], [0.60, 0.925], [0.97, 0.95],
  [1.00, 0.955], [1.38, 1.385], [1.50, 1.40], [2.55, 1.40], [2.69, 1.385], [2.98, 0.985], [3.02, 0.975],
  [3.30, 0.945], [3.50, 0.91], [3.58, 0.885], [3.66, 0.85], [3.705, 0.81]];
const ARCH_CY = 0.30, ARCH_RF = 0.335, ARCH_RR = 0.325;
function bottomY(d) {
  let y = d < AX_F ? 0.33 : d > AX_R ? 0.33 : 0.22; // aprons / sills
  for (const [a, R] of [[AX_F, ARCH_RF], [AX_R, ARCH_RR]]) {
    const t = Math.abs(d - a);
    if (t < R) y = Math.max(y, ARCH_CY + Math.sqrt(R * R - t * t));
  }
  return y;
}
// stations: dense at the wheel arches and at the profile breaks
const STATIONS = [D_NOSE, 0.09, 0.14, 0.22, 0.305, 0.325, 0.42, 0.53, 0.64, 0.75, 0.86, 0.955, 0.975, 1.00, 1.18,
  1.38, 1.50, 1.96, 2.03, 2.30, 2.475, 2.495, 2.58, 2.69, 2.80, 2.91, 2.98, 3.02, 3.105, 3.125, 3.30, 3.45, 3.58,
  3.66, D_TAIL];

// half cross-section, from bottom centre round to top centre: [x, y] pairs (x >= 0).
// Near-vertical side up to the crease, then a 16 cm shoulder tucking in to the glass, then tumblehome.
function halfSection(d) {
  const yb = bottomY(d), wb = lerpT(W_BELT, d), yB = lerpT(Y_BELT, d), yT = lerpT(Y_TOP, d);
  const wLow = wb - 0.09, wSide = wb - 0.018;
  const ySide = Math.min(yB - 0.02, Math.max(0.45, yb + 0.04));
  const yG = Math.min(yB + 0.16, yT - 0.006), wG = wb - 0.065;           // window base (or lid edge)
  const ySh = yB + 0.55 * (yG - yB), wSh = wb - 0.022;                    // rounded shoulder
  const h = Math.max(0, yT - 0.03 - yG);                                  // side-glass height
  const wR = wG - 0.035 - 0.15 * h;                                       // tumblehome toward the roof
  const yR = Math.min(yT, Math.max(yG + 0.003, yT - 0.03));
  return [[0, yb], [wLow, yb], [wSide, ySide], [wb, yB], [wSh, ySh], [wG, yG], [wR, yR], [0, yT]];
}
const roofEdgeW = (d) => halfSection(d)[6][0];
const glassBaseY = (d) => halfSection(d)[5][1];

// ------------------------------------------------------------------ tiny hash noise
const hash = (x, y, s = 0) => {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// ------------------------------------------------------------------ texture atlas (512 x 256, row 0 = v 0)
const AW = 512, AH = 256;
const R_SIDE = { x: 0, y: 0, w: 256, h: 100, u0: 0, u1: 3.80, v0: 1.45, v1: 0.0 };     // (d, y)
const R_TOP = { x: 0, y: 100, w: 256, h: 104, u0: 0, u1: 3.80, v0: -0.78, v1: 0.78 };  // (d, x)
const R_FRONT = { x: 256, y: 0, w: 112, h: 120, u0: -0.78, u1: 0.78, v0: 1.45, v1: 0.20 }; // (x, y)
const R_REAR = { x: 368, y: 0, w: 112, h: 120, u0: -0.78, u1: 0.78, v0: 1.45, v1: 0.20 };  // (x, y)
const R_WHEEL = { x: 256, y: 120, w: 64, h: 64, u0: -0.30, u1: 0.30, v0: 0.30, v1: -0.30 }; // (lateral, up)
// lamp / plate decals, unit square (u 0..1 left->right as seen, v 0..1 top->bottom)
const R_HEAD = { x: 0, y: 208, w: 48, h: 48, u0: 0, u1: 1, v0: 0, v1: 1 };
const R_TAIL = { x: 48, y: 208, w: 96, h: 24, u0: 0, u1: 1, v0: 0, v1: 1 };
const R_STRIP = { x: 48, y: 232, w: 96, h: 12, u0: 0, u1: 1, v0: 0, v1: 1 };
const R_PLATE = { x: 144, y: 208, w: 96, h: 24, u0: 0, u1: 1, v0: 0, v1: 1 };
const SW = { body: 0, chrome: 1, black: 2, rubber: 3, tyre: 4, under: 5, glass: 6, mirror: 7, amber: 8, red: 9, lens: 10, plate: 11 };
const swatchPx = (i) => [328 + (i % 8) * 16, 192 + Math.floor(i / 8) * 16]; // centre pixels of 16x16 blocks
const regionUV = (R, a, b) => [
  (R.x + (a - R.u0) / (R.u1 - R.u0) * R.w) / AW,
  (R.y + (b - R.v0) / (R.v1 - R.v0) * R.h) / AH,
];
const swatchUV = (i) => { const [x, y] = swatchPx(i); return [x / AW, y / AH]; };

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const CHROME = [192, 194, 190], BLACK = [52, 54, 54], RUBBER = [44, 46, 46], TYRE = [60, 60, 58];
const UNDER = [50, 50, 48], SEAM = 0.62;
const GLASS = [62, 74, 92], GLASS_SKY = [150, 162, 172];
const AMBER = [226, 140, 52], RED = [168, 36, 34], RED_HI = [204, 70, 60], REVERSE = [226, 222, 208];
const LENS = [214, 212, 196];

function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(px - ax - vx * t, py - ay - vy * t);
}
const sideOf = (px, py, ax, ay, bx, by) => (bx - ax) * (py - ay) - (by - ay) * (px - ax);

// windows in side view (d, y), measured off the side photo:
// one-piece door glass (no quarter-light), slim B-pillar at the back of the door,
// a large rear quarter glass whose back edge leans forward, then a C-pillar that widens toward the belt.
const A0 = [1.00, 0.955], A1 = [1.38, 1.385];   // windscreen side edge (A-pillar line)
const Q0 = [2.745, 0.93], Q1 = [2.63, 1.32];    // back edge of the rear quarter glass
const B_PIL = [1.955, 2.03];                    // B-pillar / door shut
function sideGlass(d, y) {
  if (d < 0.98 || d > 2.80) return 0;
  const yb = glassBaseY(d) + 0.014, yt = lerpT(Y_TOP, d) - 0.085;
  if (y < yb || y > yt) return 0;
  const pa = sideOf(d, y, A0[0], A0[1], A1[0], A1[1]);
  const da = segDist(d, y, A0[0], A0[1], A1[0], A1[1]);
  if (da < 0.05) return 2;                                    // A-pillar (body)
  if (pa > 0) return 1;                                       // windscreen seen edge-on: glass
  if (sideOf(d, y, Q0[0], Q0[1], Q1[0], Q1[1]) < 0) return 0; // C-pillar
  if (d > B_PIL[0] && d < B_PIL[1]) return 2;                 // B-pillar
  return 1;
}

function paintSide(d, y, body, px, py) {
  let c = body;
  const yBelt = lerpT(Y_BELT, d);
  // belt crease with its thin bright moulding, slight shade just below
  if (Math.abs(y - yBelt) < 0.006) c = mix(body, CHROME, 0.75);
  else if (y < yBelt && y > yBelt - 0.03) c = scl(body, 0.95);
  else if (y > yBelt && y < yBelt + 0.02) c = scl(body, 1.05);
  // doors (front-hinged): front seam at the cowl, back seam at the B-pillar, bottom seam above the sill
  const DF = 0.985, DR = 1.985;
  const inDoorY = y > 0.26 && y < glassBaseY(d) + 0.005;
  if (inDoorY && (Math.abs(d - DF) < 0.007 || Math.abs(d - DR) < 0.007)) c = scl(body, SEAM);
  if (d > DF && d < DR && Math.abs(y - 0.265) < 0.007) c = scl(body, SEAM);
  // chrome pull handle just above the crease at the back of the door, with the push-button lock
  if (d > 1.80 && d < 1.92 && Math.abs(y - (yBelt + 0.045)) < 0.013) c = CHROME;
  if (Math.abs(d - 1.80) < 0.012 && Math.abs(y - (yBelt + 0.045)) < 0.02) c = scl(CHROME, 0.75);
  // 968M rear-wing intake: a low horizontal recessed panel with ~14 vertical slots, behind the rear arch
  if (d > 2.99 && d < 3.41 && y > 0.61 && y < 0.71) {
    const edge = d < 3.005 || d > 3.395 || y < 0.62 || y > 0.70;
    const t = (d - 3.005) / 0.39 * 14;
    c = edge ? scl(body, 0.7) : (t - Math.floor(t)) < 0.45 ? scl(body, 0.40) : scl(body, 0.90);
  }
  // glass
  const g = sideGlass(d, y);
  if (g === 1) {
    const k = Math.max(0, Math.min(1, (y - 0.9) / 0.45));
    c = mix(GLASS, GLASS_SKY, 0.22 + 0.38 * k);
    if (Math.abs(d - 1.72) < 0.07 && Math.abs(y - 1.13) < 0.06) c = mix(c, scl(GLASS, 0.6), 0.25); // head-rest
    if (Math.abs(d - 2.42) < 0.16 && y < 1.05) c = mix(c, scl(GLASS, 0.6), 0.2);                 // back seat
  }
  // window rubbers (dark) with a thin bright edge, around the glass
  if (g === 0 || g === 2) {
    for (const [dd, yy] of [[0.012, 0], [-0.012, 0], [0, 0.012], [0, -0.012]]) {
      if (sideGlass(d + dd, y + yy) === 1) { c = mix(RUBBER, CHROME, 0.35); break; }
    }
  }
  // drip rail along the roof edge
  const yTop = lerpT(Y_TOP, d);
  if (d > 1.30 && d < 2.75 && Math.abs(y - (yTop - 0.04)) < 0.008) c = scl(body, 0.75);
  // wheel-arch lip shading and Riga winter road grime on the sills
  const yb = bottomY(d);
  if (y < yb + 0.025 && yb > 0.3) c = scl(c, 0.7);
  if (y < 0.40) c = scl(c, 0.80 + 0.20 * Math.max(0, (y - 0.22) / 0.18) - 0.04 * hash(px, py, 7));
  return c;
}

function paintTop(d, x, body, px, py) {
  let c = body;
  const ax = Math.abs(x);
  const wR = roofEdgeW(d);
  // front (luggage) lid: wide, rounded corners; a soft central swage catches the light
  const inLid = d > 0.10 && d < 0.90 && ax < 0.60;
  const lidSeam = Math.abs(d - 0.90) < 0.007 && ax < 0.58 || Math.abs(ax - 0.60) < 0.007 && d > 0.16 && d < 0.88;
  if (inLid && ax < 0.26) c = scl(body, 1.04 - ax * 0.12);
  if (lidSeam) c = scl(body, SEAM);
  if (Math.abs(d - 0.33) < 0.018 && ax < 0.022) c = scl(CHROME, 0.8);                  // small ZAZ badge
  // cowl: a row of heater-intake slots in front of the windscreen
  if (d > 0.925 && d < 0.95 && ax < 0.30) c = (Math.floor((x + 0.30) / 0.02) % 2) ? [44, 46, 46] : scl(body, 0.85);
  // windscreen
  if (d > 1.005 && d < 1.37 && ax < wR - 0.04) {
    const k = (d - 1.005) / 0.365;
    c = mix(GLASS_SKY, GLASS, 0.15 + 0.6 * k);
    if (Math.abs(d - 1.30) < 0.025 && ax < 0.06) c = mix(c, [70, 72, 72], 0.6);                         // mirror
    if (Math.abs(ax - 0.42 + (d - 1.03) * 0.25) < 0.03 && d < 1.2) c = mix(c, GLASS_SKY, 0.4);
  }
  // wipers parked at the base, both sweeping toward the passenger side
  if (d > 1.02 && d < 1.037 && ((x > -0.56 && x < -0.06) || (x > 0.02 && x < 0.50))) c = [40, 42, 42];
  // rubber around the windscreen
  if (d > 0.995 && d < 1.38 && Math.abs(ax - (wR - 0.04)) < 0.008) c = RUBBER;
  // roof gutters
  if (d > 1.36 && d < 2.72 && Math.abs(ax - (wR - 0.012)) < 0.008) c = scl(body, 0.75);
  // engine lid: long, gently falling, with a louvre pair at each rear corner (Gdynia / Tashkent photos)
  if (Math.abs(d - 3.04) < 0.007 && ax < 0.60 || Math.abs(ax - 0.60) < 0.007 && d > 3.04 && d < 3.69) c = scl(body, SEAM);
  for (const [a0, a1] of [[0.20, 0.35], [0.38, 0.53]]) {
    if (d > 3.42 && d < 3.60 && ax > a0 && ax < a1) {
      const t = ((d - 3.42) + (ax - a0) * 0.35) / 0.036;           // ~5 raked slots per field
      c = (t - Math.floor(t)) < 0.5 ? [44, 46, 46] : scl(body, 0.9);
    }
  }
  return c;
}

function paintFront(x, y, body) {
  let c = body;
  const ax = Math.abs(x);
  // the crease moulding wraps across the nose at the bottom edge of the front lid
  if (Math.abs(y - 0.745) < 0.006) c = mix(body, CHROME, 0.8);
  else if (y > 0.745 && y < 0.76) c = scl(body, 1.06);
  // a soft shadow ring round each headlamp bezel and below the trim strip
  if (Math.hypot(ax - 0.585, y - 0.60) < 0.11) c = scl(body, 0.85);
  if (ax < 0.30 && y < 0.575 && y > 0.565) c = scl(body, 0.88);
  // lower apron darkens toward the road
  if (y < 0.36) c = scl(c, 0.82);
  return c;
}

function paintRear(x, y, body) {
  let c = body;
  const ax = Math.abs(x);
  // crease moulding across the tail, at the bottom edge of the engine lid
  if (Math.abs(y - 0.79) < 0.006) c = mix(body, CHROME, 0.8);
  // rear window (seen from behind): big, framed in rubber
  if (y > 0.995 && y < 1.36) {
    const hw = 0.60 - (y - 0.995) * 0.26;
    if (ax < hw) {
      const k = (y - 0.995) / 0.365;
      c = mix(GLASS, GLASS_SKY, 0.15 + 0.4 * k);
      if (ax < 0.25 && Math.abs(y - 1.10) < 0.05) c = mix(c, scl(GLASS, 0.6), 0.2);       // rear seat backs
    } else if (ax < hw + 0.014) c = RUBBER;
  }
  // shadow round the lamp clusters and plate recess
  if (ax > 0.31 && ax < 0.69 && y > 0.60 && y < 0.73) c = scl(body, 0.85);
  // exhaust soot under the left side (GUESS)
  if (x < -0.25 && x > -0.45 && y < 0.40) c = scl(c, 0.75);
  if (y < 0.36) c = scl(c, 0.85);
  return c;
}

// headlamp: chrome-rimmed round lens with fluting and a bright reflector spot
function paintHead(u, v) {
  const a = (u - 0.5) * 2, b = (v - 0.5) * 2, r = Math.hypot(a, b);
  if (r > 0.80) return CHROME;
  let c = LENS;
  if (Math.abs(Math.sin((a * 0.7 + b) * 14)) < 0.22) c = scl(LENS, 0.88);     // lens fluting
  if (r < 0.28) c = mix(c, [240, 238, 226], 0.7);
  if (Math.hypot(a + 0.25, b + 0.3) < 0.14) c = [250, 248, 238];
  if (r > 0.72) c = scl(CHROME, 0.75);
  return c;
}
// tail lamp, laid out for the right-hand cluster, inner (u 0) to outer (u 1):
// red tail/stop, white reverse, red, big amber indicator at the corner, in a chrome frame
function paintTail(u, v) {
  if (u < 0.03 || u > 0.97 || v < 0.1 || v > 0.9) return CHROME;
  let c;
  if (u < 0.30) c = RED;
  else if (u < 0.44) c = v > 0.45 ? REVERSE : RED;
  else if (u < 0.56) c = RED;
  else c = AMBER;
  if (Math.abs(u - 0.30) < 0.012 || Math.abs(u - 0.56) < 0.012) c = scl(CHROME, 0.6);
  if ((Math.floor(u * 40) + Math.floor(v * 10)) % 2 === 0) c = scl(c, 0.9);   // prism grid
  if (v < 0.3 && c !== CHROME) c = mix(c, c === AMBER ? [250, 196, 120] : RED_HI, 0.5);
  return c;
}
// front trim: chrome strip with a black band and the "968M" script badge
function paintStrip(u, v) {
  if (v < 0.22 || v > 0.78) return CHROME;
  if (u > 0.58 && u < 0.86 && v > 0.3 && v < 0.7) {
    const k = Math.floor((u - 0.58) / 0.28 * 8);
    return k % 2 ? [228, 228, 222] : [70, 72, 72];                       // "968M" suggested by blocks
  }
  return [38, 40, 40];
}
// 1990s Latvian single-line plate: white, thin black border, black characters (blocks, GUESS)
function paintPlate(u, v) {
  if (u < 0.02 || u > 0.98 || v < 0.08 || v > 0.92) return [40, 40, 40];
  let c = [230, 228, 218];
  if (v > 0.24 && v < 0.78 && u > 0.08 && u < 0.92) {
    const cell = Math.floor((u - 0.08) / 0.84 * 7), f = ((u - 0.08) / 0.84 * 7) % 1;
    if (cell !== 2 && f > 0.18 && f < 0.82) c = [36, 36, 36];
    if (cell === 2 && v > 0.47 && v < 0.55 && f > 0.3 && f < 0.7) c = [36, 36, 36];   // dash
  }
  return c;
}

function paintWheel(a, b) {
  const r = Math.hypot(a, b);
  if (r > 0.30) return TYRE;
  if (r > 0.19) return Math.abs(r - 0.25) < 0.006 ? scl(TYRE, 1.22) : TYRE;      // sidewall ring
  if (r > 0.175) return [150, 152, 150];                                         // rim lip
  if (r > 0.135) return Math.abs(r - 0.155) < 0.005 ? [118, 120, 118] : [168, 170, 164]; // pressed disc
  // big domed chrome hubcap (seen on most 968Ms in the photos)
  if (r > 0.12) return scl(CHROME, 0.78);
  return Math.hypot(a + 0.04, b - 0.04) < 0.035 ? [236, 236, 230] : r < 0.03 ? scl(CHROME, 0.85) : CHROME;
}

function makeAtlas(body) {
  const data = new Uint8Array(AW * AH * 4);
  const put = (px, py, c, g = 0.035) => {
    const n = 1 + (hash(px, py, 11) - 0.5) * 2 * g;                                // chalky paint grain
    const i = (py * AW + px) * 4;
    data[i] = Math.max(0, Math.min(255, c[0] * n)); data[i + 1] = Math.max(0, Math.min(255, c[1] * n));
    data[i + 2] = Math.max(0, Math.min(255, c[2] * n)); data[i + 3] = 255;
  };
  const fill = (R, fn, g) => {
    for (let py = 0; py < R.h; py++) for (let px = 0; px < R.w; px++) {
      const a = R.u0 + (px + 0.5) / R.w * (R.u1 - R.u0), b = R.v0 + (py + 0.5) / R.h * (R.v1 - R.v0);
      put(R.x + px, R.y + py, fn(a, b, px, py), g);
    }
  };
  for (let py = 0; py < AH; py++) for (let px = 0; px < AW; px++) put(px, py, body);
  fill(R_SIDE, (d, y, px, py) => paintSide(d, y, body, px, py));
  fill(R_TOP, (d, x, px, py) => paintTop(d, x, body, px, py));
  fill(R_FRONT, (x, y) => paintFront(x, y, body));
  fill(R_REAR, (x, y) => paintRear(x, y, body));
  fill(R_WHEEL, (a, b) => paintWheel(a, b));
  fill(R_HEAD, paintHead, 0.02);
  fill(R_TAIL, paintTail, 0.02);
  fill(R_STRIP, paintStrip, 0.02);
  fill(R_PLATE, paintPlate, 0.02);
  const sw = [body, CHROME, BLACK, RUBBER, TYRE, UNDER, GLASS, mix(GLASS_SKY, CHROME, 0.5), AMBER, RED, LENS, [230, 228, 218]];
  sw.forEach((c, i) => {
    const [cx, cy] = swatchPx(i);
    for (let y = -8; y < 8; y++) for (let x = -8; x < 8; x++) put(cx + x, cy + y, c, 0.02);
  });
  const tex = new THREE.DataTexture(data, AW, AH, THREE.RGBAFormat);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapNearestFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ------------------------------------------------------------------ triangle soup builder
class Soup {
  constructor() { this.tris = []; }
  tri(a, b, c, uv) { this.tris.push({ p: [a, b, c], uv }); }
  quad(a, b, c, d, uv) { this.tri(a, b, c, uv); this.tri(a, c, d, uv); }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// body UVs: pick a projection per triangle from its facing, as PS1 artists did with planar maps
function bodyUV(n) {
  return (p) => {
    const d = p[2] + HALF;
    if (n[1] < -0.6) return swatchUV(SW.under);
    if (Math.abs(n[0]) >= 0.5) return regionUV(R_SIDE, d, p[1]);
    if (n[1] >= 0.8 * Math.abs(n[2])) return regionUV(R_TOP, d, p[0]);
    return n[2] < 0 ? regionUV(R_FRONT, p[0], p[1]) : regionUV(R_REAR, p[0], p[1]);
  };
}

function buildBody(soup) {
  const rings = STATIONS.map((d) => {
    const h = halfSection(d), z = zOf(d);
    const right = h.map(([x, y]) => [x, y, z]);
    const left = h.slice(1, 7).reverse().map(([x, y]) => [-x, y, z]);
    return right.concat(left);
  });
  const N = rings[0].length;
  for (let s = 0; s < rings.length - 1; s++) {
    const A = rings[s], B = rings[s + 1];
    for (let k = 0; k < N; k++) {
      const k2 = (k + 1) % N;
      soup.quad(A[k], A[k2], B[k2], B[k], null);
    }
  }
  const cap = (R, front) => {
    const c = [0, 0, R[0][2]];
    R.forEach((p) => { c[0] += p[0] / N; c[1] += p[1] / N; });
    for (let k = 0; k < N; k++) {
      const k2 = (k + 1) % N;
      if (front) soup.tri(c, R[k2], R[k], null); else soup.tri(c, R[k], R[k2], null);
    }
  };
  cap(rings[0], true);
  cap(rings[rings.length - 1], false);
}

// bumper: a profile swept along a plan-view path (x, d). Chrome bar, rubber insert, black plastic corner pieces.
function buildBumper(soup, rear) {
  const path = [[-0.715, 0.26], [-0.705, 0.12], [-0.64, 0.058], [0.64, 0.058], [0.705, 0.12], [0.715, 0.26]];
  const P = [[0, 0.47], [0.036, 0.467], [0.046, 0.437], [0.058, 0.432], [0.058, 0.398],
    [0.046, 0.393], [0.036, 0.362], [0, 0.358]];
  const pts = path.map(([x, d], i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    let t = [b[0] - a[0], b[1] - a[1]]; const l = Math.hypot(t[0], t[1]); t = [t[0] / l, t[1] / l];
    const out = [t[1], -t[0]];
    return P.map(([o, y]) => {
      const pd = d + out[1] * o;
      return [x + out[0] * o, y, zOf(rear ? L - pd : pd)];
    });
  });
  for (let s = 0; s < pts.length - 1; s++) {
    const end = s <= 1 || s >= pts.length - 3;   // the corner wraps are black plastic on the 968M
    for (let k = 0; k < P.length; k++) {
      const k2 = (k + 1) % P.length;
      const rubber = k >= 2 && k <= 4;
      const sw = end ? SW.black : rubber ? SW.rubber : SW.chrome;
      const a = pts[s][k], b = pts[s][k2], c = pts[s + 1][k2], d = pts[s + 1][k];
      if (rear) soup.quad(a, b, c, d, () => swatchUV(sw)); else soup.quad(a, d, c, b, () => swatchUV(sw));
    }
  }
  for (const [s, flip] of [[0, true], [pts.length - 1, false]]) {
    const R = pts[s];
    for (let k = 1; k < P.length - 1; k++) {
      const f = rear ? !flip : flip;
      if (f) soup.tri(R[0], R[k + 1], R[k], () => swatchUV(SW.black)); else soup.tri(R[0], R[k], R[k + 1], () => swatchUV(SW.black));
    }
  }
}

function box(soup, c, s, sw, faceSw) {
  const [x, y, z] = c, [a, b, d] = s.map((v) => v / 2);
  const v = (i, j, k) => [x + i * a, y + j * b, z + k * d];
  const f = (p, q, r, t, n) => soup.quad(p, q, r, t, () => swatchUV(faceSw && faceSw[n] !== undefined ? faceSw[n] : sw));
  f(v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1), 'px');
  f(v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1), v(-1, -1, -1), 'nx');
  f(v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), 'py');
  f(v(-1, -1, 1), v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), 'ny');
  f(v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1), v(1, -1, -1), 'nz');
  f(v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1), v(-1, -1, 1), 'pz');
}

// a flat lamp/plate block on the nose (facing -Z, fz = -1) or the tail (facing +Z, fz = +1).
// face = outward plane z; the block runs `depth` back into the body so its hidden end is buried.
// The decal region R maps u left->right *as seen from outside*; flipU mirrors it (for left/right pairs).
function panel(soup, cx, cy, face, w, h, depth, fz, R, flipU = false, sideSw = SW.chrome) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, zb = face - fz * depth;
  // as seen from outside, "left" is -x on the tail, +x on the nose
  const uvf = (p) => {
    let u = fz > 0 ? (p[0] - x0) / w : (x1 - p[0]) / w;
    if (flipU) u = 1 - u;
    return regionUV(R, u, (y1 - p[1]) / h);
  };
  const A = [x0, y0, face], B = [x1, y0, face], C = [x1, y1, face], D = [x0, y1, face];
  if (fz > 0) soup.quad(A, B, C, D, uvf); else soup.quad(B, A, D, C, uvf);
  const sw = () => swatchUV(sideSw);
  const Ab = [x0, y0, zb], Bb = [x1, y0, zb], Cb = [x1, y1, zb], Db = [x0, y1, zb];
  const q = (a, b, c, d) => (fz > 0 ? soup.quad(a, b, c, d, sw) : soup.quad(d, c, b, a, sw));
  q(D, C, Cb, Db); q(Ab, Bb, B, A); q(B, Bb, Cb, C); q(Ab, A, D, Db);
}

// round headlamp: chrome bezel ring standing proud of the nose, domed fluted lens inside
function headlamp(soup, cx, cy, face) {
  const n = 12, rO = 0.095, rL = 0.080, zIn = face + 0.03, zRim = face - 0.028, zLens = face - 0.02, zDome = face - 0.038;
  const ring = (r, z) => Array.from({ length: n }, (_, i) => {
    const t = i / n * Math.PI * 2; return [cx + Math.cos(t) * r, cy + Math.sin(t) * r, z];
  });
  const huv = (p) => regionUV(R_HEAD, 0.5 + (p[0] - cx) / (2 * rO), 0.5 - (p[1] - cy) / (2 * rO));
  const chrome = () => swatchUV(SW.chrome);
  const Ob = ring(rO, zIn), Of = ring(rO, zRim), Lr = ring(rL, zRim), Ll = ring(rL, zLens);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    // rings run counter-clockwise seen from +Z, so faces looking forward (-Z) wind j -> i
    soup.quad(Ob[j], Ob[i], Of[i], Of[j], chrome);          // bezel barrel
    soup.quad(Of[j], Of[i], Lr[i], Lr[j], huv);             // bezel face
    soup.quad(Lr[j], Lr[i], Ll[i], Ll[j], chrome);          // inner lip, steps back to the lens
    soup.tri(Ll[j], Ll[i], [cx, cy, zDome], huv);           // domed lens
  }
}

// wheel around its own hub, axle along X. side = -1 (left) or +1 (right): outer face points that way
function buildWheel(soup, side) {
  const n = 12, r = S.wheelRadius, w = S.tyreWidth / 2, ri = r * 0.93;
  const ring = (x, rad) => Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2; return [x, Math.sin(t) * rad, Math.cos(t) * rad];
  });
  const xo = side * w, xi = -side * w;
  const O = ring(xo, ri), O2 = ring(xo * 0.75, r), I2 = ring(xi * 0.75, r), I = ring(xi, ri);
  const tyre = () => swatchUV(SW.tyre);
  const q = side > 0 ? (a, b, c, d, f) => soup.quad(a, b, c, d, f) : (a, b, c, d, f) => soup.quad(a, d, c, b, f);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    q(O2[i], O2[j], I2[j], I2[i], tyre);
    q(O[i], O[j], O2[j], O2[i], tyre);
    q(I2[i], I2[j], I[j], I[i], tyre);
  }
  const wuv = (p) => regionUV(R_WHEEL, p[2] * side * -1, p[1]);
  // outer face is the disc out to the hubcap edge; the hubcap is a shallow dome standing 4 cm proud
  const rH = 0.135, H = ring(xo, rH), Hd = ring(xo + side * 0.022, rH * 0.62), tip = [xo + side * 0.04, 0, 0];
  const ci = [xi, 0, 0];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    q(O[j], O[i], H[i], H[j], wuv);                      // disc annulus (flat)
    q(H[j], H[i], Hd[i], Hd[j], wuv);                    // hubcap shoulder
    if (side > 0) soup.tri(Hd[j], Hd[i], tip, wuv); else soup.tri(Hd[i], Hd[j], tip, wuv);
    if (side > 0) soup.tri(ci, I[i], I[j], tyre); else soup.tri(ci, I[j], I[i], tyre);
  }
}

function toGeometry(soup, smoothDeg = 33, uvFromNormal = null) {
  const cosT = Math.cos(smoothDeg * Math.PI / 180);
  const tris = [];
  for (const t of soup.tris) {
    const n = cross(sub(t.p[1], t.p[0]), sub(t.p[2], t.p[0]));
    const area = Math.hypot(n[0], n[1], n[2]);
    if (area < 1e-7) continue;
    tris.push({ ...t, n: norm(n), area });
  }
  const key = (p) => p.map((v) => Math.round(v * 2000)).join(',');
  const byPos = new Map();
  tris.forEach((t, ti) => t.p.forEach((p) => {
    const k = key(p); if (!byPos.has(k)) byPos.set(k, []); byPos.get(k).push(ti);
  }));
  const pos = [], nor = [], uv = [];
  for (const t of tris) {
    const uvf = t.uv || uvFromNormal(t.n);
    t.p.forEach((p) => {
      let acc = [0, 0, 0];
      for (const oi of byPos.get(key(p))) {
        const o = tris[oi];
        if (dot(o.n, t.n) >= cosT) { acc[0] += o.n[0] * o.area; acc[1] += o.n[1] * o.area; acc[2] += o.n[2] * o.area; }
      }
      acc = norm(acc);
      pos.push(...p); nor.push(...acc); uv.push(...uvf(p));
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------ public API
export const GUESSES = [
  'heights are photo-measured to about +/-3 cm (one straight side photo, scaled to the factory 1,400 mm height)',
  'plan-view rounding of nose and tail, and the cross-section tumblehome (front photos only)',
  'rear-wing intake slot count (~14) and the louvre pairs on the engine lid (slot count, exact size)',
  'tail-lamp segment order (red, white reverse, red, amber) read from two small photos',
  'front trim strip badge drawn as blocks rather than the real "968M" script',
  'one black mirror on the driver door (photos show black or chrome, on either door)',
  'chrome bumper bar with black corner pieces (many cars in photos have all-black bumpers)',
  'big domed chrome hubcaps on light-grey discs',
  '1990s Latvian single-line plates front (on the bumper) and rear, with blocks for characters',
  'paint presets and sill grime',
];
const texCache = new Map();
export function createZaz968M(opts = {}) {
  let body = opts.color ?? 'dustyBlue';
  if (typeof body === 'string') body = COLORS[body] ?? COLORS.dustyBlue;
  const tkey = body.join(',');
  if (!texCache.has(tkey)) texCache.set(tkey, makeAtlas(body));
  const material = new THREE.MeshLambertMaterial({ map: texCache.get(tkey) });

  const group = new THREE.Group();
  group.name = 'ZAZ-968M';

  const soup = new Soup();
  buildBody(soup);
  const bodyTris = soup.tris.length;
  buildBumper(soup, false);
  buildBumper(soup, true);

  // ---- lamps and plates (real geometry standing proud of the flat nose and tail panels)
  const zN = zOf(D_NOSE), zT = zOf(D_TAIL);
  for (const sx of [-1, 1]) {
    headlamp(soup, sx * 0.585, 0.60, zN);                                                  // headlamps at the corners
    box(soup, [sx * 0.405, 0.60, zN + 0.003], [0.13, 0.05, 0.05], SW.chrome, { nz: SW.amber }); // amber indicators inboard
  }
  panel(soup, 0, 0.60, zN - 0.018, 0.54, 0.045, 0.05, -1, R_STRIP);                     // chrome trim + 968M badge
  for (const sx of [-1, 1]) {
    // tail lamps: right cluster drawn as is, left cluster mirrored so the amber sits at the outer corner
    panel(soup, sx * 0.50, 0.665, zT + 0.022, 0.36, 0.11, 0.06, 1, R_TAIL, sx < 0);
    // round amber side repeater on each front wing
    const ws = lerpT(W_BELT, 0.27);
    box(soup, [sx * (ws - 0.012), 0.60, zOf(0.27)], [0.05, 0.035, 0.05], SW.chrome, sx > 0 ? { px: SW.amber } : { nx: SW.amber });
  }
  panel(soup, 0, 0.555, zT + 0.02, 0.52, 0.11, 0.05, 1, R_PLATE, false, SW.black);       // rear plate
  box(soup, [0, 0.632, zT + 0.02], [0.16, 0.03, 0.05], SW.chrome, { ny: SW.lens });    // plate lamp hood
  panel(soup, 0, 0.415, zOf(0) - 0.018, 0.52, 0.11, 0.03, -1, R_PLATE, false, SW.black); // front plate on the bumper

  // driver's door mirror, left side only, at the front top corner of the door
  const md = zOf(1.10);
  box(soup, [-0.71, 0.945, md], [0.08, 0.018, 0.018], SW.black);
  box(soup, [-0.765, 0.975, md + 0.005], [0.075, 0.06, 0.03], SW.black, { pz: SW.mirror });
  // inner wheel-house walls, so the arches don't show daylight through to the far side
  for (const [a, R] of [[AX_F, ARCH_RF], [AX_R, ARCH_RR]]) for (const sx of [-1, 1]) {
    const x = sx * 0.52, z0 = zOf(a - R), z1 = zOf(a + R), y0 = 0.30, y1 = ARCH_CY + R + 0.03;
    const q = [[x, y1, z0], [x, y1, z1], [x, y0, z1], [x, y0, z0]];
    if (sx > 0) soup.quad(q[0], q[1], q[2], q[3], () => swatchUV(SW.under));
    else soup.quad(q[0], q[3], q[2], q[1], () => swatchUV(SW.under));
  }
  const bodyMesh = new THREE.Mesh(toGeometry(soup, 33, bodyUV), material);
  bodyMesh.name = 'body';
  group.add(bodyMesh);

  const wheels = [
    ['wheel_FL', -S.trackFront / 2, AX_F, -1], ['wheel_FR', S.trackFront / 2, AX_F, 1],
    ['wheel_RL', -S.trackRear / 2, AX_R, -1], ['wheel_RR', S.trackRear / 2, AX_R, 1],
  ];
  const wheelGeo = {};
  for (const side of [-1, 1]) { const ws = new Soup(); buildWheel(ws, side); wheelGeo[side] = toGeometry(ws, 40); }
  const wheelList = [];
  for (const [name, x, d, side] of wheels) {
    const m = new THREE.Mesh(wheelGeo[side], material);
    m.name = name; m.position.set(x, S.wheelRadius, zOf(d));
    m.rotation.order = 'YXZ';
    group.add(m);
    wheelList.push({ object: m, radius: S.wheelRadius, front: d === AX_F });
  }

  let tris = 0;
  group.traverse((o) => { if (o.isMesh) tris += o.geometry.attributes.position.count / 3; });
  group.userData = {
    slug: 'zaz-968m', model: 'ZAZ-968M Zaporozhets', years: '1979-1994', variant: '968M two-door saloon',
    dims: { length: S.length, width: S.width, height: S.height, wheelbase: S.wheelbase },
    wheels: wheelList,
    guesses: GUESSES,
    spec: { ...S }, triangles: tris,
    wheelRadius: S.wheelRadius,
    axles: { frontZ: zOf(AX_F), rearZ: zOf(AX_R) },
    bodyTriangles: bodyTris,
  };
  return group;
}
