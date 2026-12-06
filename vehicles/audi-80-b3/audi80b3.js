// Audi 80 B3 (Typ 89) four-door saloon, 1986-1991: the round, flush-glass "aero" 80 that was
// everywhere on Riga streets in the 1990s as a used import from Germany.
// Procedural low-poly / PS1-style model. No external assets: every texture is painted here in code.
// No manufacturer logos or badges anywhere (grille is plain, no rings, no lettering).
//
// Convention (shared by every vehicle in /vehicles/): ES module, THREE.Group, metres, +Y up,
// forward along -Z, origin at ground level under the centre of the car (half way along its length).
//
// Usage:
//   import { createAudi80B3 } from './audi80b3.js';
//   const car = createAudi80B3({ paint: 'tornado' });   // or paint: [r,g,b] 0..255
//   scene.add(car);
//   car.userData.setWheelSpin(angleRad);   // rolling
//   car.userData.setSteer(angleRad);       // front wheels, + = left
//
// Children: 'body' (one mesh, one material, one draw call), 'wheel_FL' 'wheel_FR' 'wheel_RL' 'wheel_RR',
// and 'shadow' (a dithered contact shadow 1.5 cm above y=0; remove it if your ground isn't flat).
//
// Pass 2 (2026-12-05): every profile below was measured off a scaled side/front/rear/top line drawing
// of the 1987 saloon (getoutlines.com, CC) and checked against period photos on Wikimedia Commons.
// Overall dimensions are the published factory figures (auto-data.net). Details in README.md.

import * as THREE from 'three';

export const SPEC = {
  length: 4.393, width: 1.695, height: 1.397, wheelbase: 2.546,
  trackFront: 1.411, trackRear: 1.430, tyreRadius: 0.300, tyreWidth: 0.175,
};
const ZF = -1.320;                    // front axle: overhangs 0.877 front / 0.970 rear, as measured on the drawing
const ZR = ZF + SPEC.wheelbase;       // rear axle, 1.226
const ZBF = -2.13, ZBR = 2.15;        // body shell ends (nose panel, tail panel); bumpers reach +-length/2
const AR = 0.37, AY = 0.31;           // wheel-arch radius and centre height

// Muted period colours (Colville palette: chalky, never saturated). Names describe, not trademarks.
export const PAINTS = {
  tornado: [150, 52, 44],    // muted red
  alpine: [214, 211, 198],   // off-white
  silver: [160, 163, 160],   // flat silver-grey
  navy: [52, 64, 92],        // dark blue
  emerald: [52, 88, 70],     // dark green metallic, very 1990
  beige: [176, 158, 120],    // champagne / sand
};

// ---------------------------------------------------------------- profiles (z -> value), from the drawing
function tab(t, z) {
  if (z <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (z <= t[i][0]) {
    const [z0, a] = t[i - 1], [z1, b] = t[i], k = (z - z0) / (z1 - z0);
    return a + (b - a) * k;
  }
  return t[t.length - 1][1];
}
// plan half-width of the shell (the bumpers sit 1.5-3 cm outside it). Note how the nose tapers.
const W = [[-2.13, 0.60], [-2.10, 0.69], [-2.05, 0.728], [-1.98, 0.752], [-1.90, 0.768], [-1.80, 0.782], [-1.65, 0.797],
  [-1.45, 0.808], [-1.10, 0.821], [-0.75, 0.833], [-0.30, 0.845], [0.30, 0.847], [0.97, 0.845], [1.36, 0.837], [1.53, 0.825],
  [1.71, 0.812], [1.89, 0.797], [1.97, 0.782], [2.03, 0.757], [2.08, 0.72], [2.12, 0.655], [2.15, 0.56]];
const YB = [[-2.13, 0.33], [-1.95, 0.26], [-1.70, 0.22], [1.60, 0.22], [1.90, 0.27], [2.15, 0.33]];
// deck edge height: bonnet edge, belt line, boot-lid edge (the centre line is 3 cm higher)
const YT = [[-2.13, 0.715], [-2.10, 0.745], [-2.05, 0.768], [-1.98, 0.79], [-1.84, 0.822], [-1.58, 0.865], [-1.31, 0.902],
  [-1.05, 0.927], [-0.97, 0.933], [-0.60, 0.932], [0.30, 0.936], [0.95, 0.944], [1.40, 0.955], [1.667, 0.992],
  [1.78, 0.972], [1.91, 0.958], [2.05, 0.948], [2.10, 0.93], [2.13, 0.885], [2.15, 0.83]];
export const halfWidth = (z) => tab(W, z);
export const beltY = (z) => tab(YT, z);
const archY = (z) => {
  for (const za of [ZF, ZR]) { const d = z - za; if (Math.abs(d) <= AR + 1e-6) return AY + Math.sqrt(Math.max(0, AR * AR - d * d)); }
  return -1;
};
// body half-ring at station z: bottom centre -> sill -> side (full width) -> shoulder crease -> deck edge -> crown
function halfRing(z) {
  const w = tab(W, z), yb = tab(YB, z), yt = tab(YT, z), a = archY(z);
  const b0 = Math.max(yb, a), y3 = Math.max(yt - 0.21, b0 + 0.05);
  const b2 = Math.max(b0, Math.min(Math.max(yb + 0.10, a), y3 - 0.03));
  return [[0, b0], [w - 0.05, b0], [w - 0.01, b2], [w, y3], [w - 0.022, yt - 0.075], [w - 0.068, yt], [0, yt + 0.03]];
}
// greenhouse: [z, centreY, edgeY, edgeHalfW]; one-element entries = windscreen / rear-screen base on the deck
const GH = [[-0.97], [-0.40, 1.330, 1.300, 0.565], [-0.20, 1.368, 1.335, 0.545], [0.20, 1.397, 1.352, 0.535],
  [0.62, 1.397, 1.352, 0.535], [0.935, 1.366, 1.330, 0.545], [1.28, 1.235, 1.205, 0.585], [1.667]];
const DECK = 5;                       // index of the deck-edge point in halfRing()
function ghRing(z, g) {
  const h = halfRing(z), p4 = h[DECK], yt = p4[1];
  if (g.length === 1) {
    const gx = 0.70;
    return [p4, [gx, yt + 0.03 * (1 - gx / p4[0])], [0, yt + 0.03]];
  }
  return [p4, [g[3], g[2]], [0, g[1]]];
}
// top edge of the side glass band, for the texture painter
const GH_EDGE = GH.map((g) => [g[0], ghRing(g[0], g)[1][1]]);
export const glassTopY = (z) => tab(GH_EDGE, z);
// side glass layout (drawing): door-glass front edge, rear vent bar and C-pillar edge all lean back
const frontEdge = (y) => -0.60 + (y - 0.965) / 0.34 * 0.14;
const ventBar = (y) => 0.935 - (y - 0.965) / 0.345 * 0.07;
const cEdge = (y) => 1.38 - (y - 0.965) / 0.345 * 0.41;
// bumper plan outlines [z, half-width], wing end first, nose last
const BUMP_F = [[-1.70, 0.815], [-1.81, 0.80], [-1.91, 0.784], [-1.985, 0.768], [-2.055, 0.74], [-2.126, 0.69], [-2.161, 0.63], [-2.19, 0.50], [-2.199, 0.30]];
const BUMP_R = [[1.60, 0.838], [1.75, 0.828], [1.89, 0.814], [1.99, 0.795], [2.06, 0.757], [2.10, 0.71], [2.135, 0.635], [2.165, 0.52], [2.19, 0.33]];

// ---------------------------------------------------------------- texture atlas (256 x 512)
const TW = 256, TH = 512;
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// region: pixel rect + projection from model position to s,t in 0..1 (t = 0 at the top of the rect)
const sideST = (p) => [(p[2] + 2.2) / 4.4, (1.04 - p[1]) / 0.86];
const R = {
  side:   { px: 0,   py: 0,   pw: 256, ph: 96, st: sideST },     // left (driver) side
  sideR:  { px: 0,   py: 96,  pw: 256, ph: 96, st: sideST },     // right side: fuel flap
  sglass: { px: 0,   py: 192, pw: 256, ph: 48, st: (p) => [(p[2] + 2.2) / 4.4, (1.42 - p[1]) / 0.54] },
  front:  { px: 0,   py: 240, pw: 128, ph: 64, st: (p) => [(p[0] + 0.9) / 1.8, (1.0 - p[1]) / 0.8] },
  rear:   { px: 128, py: 240, pw: 128, ph: 64, st: (p) => [(0.9 - p[0]) / 1.8, (1.0 - p[1]) / 0.8] },
  top:    { px: 128, py: 304, pw: 64,  ph: 104, st: (p) => [(p[0] + 0.9) / 1.8, (p[2] + 2.2) / 4.4] },
  wscreen:{ px: 0,   py: 304, pw: 64,  ph: 32, st: (p) => [(p[0] + 0.72) / 1.44, (-0.40 - p[2]) / 0.57] },
  rglass: { px: 64,  py: 304, pw: 64,  ph: 32, st: (p) => [(0.72 - p[0]) / 1.44, (p[2] - 0.935) / 0.732] },
  dark:   { px: 0,   py: 336, pw: 16,  ph: 16, st: () => [0.5, 0.5] },
  plastic:{ px: 16,  py: 336, pw: 16,  ph: 16, st: () => [0.5, 0.5] },
  tread:  { px: 32,  py: 336, pw: 32,  ph: 8,  st: null },
  mirror: { px: 64,  py: 336, pw: 16,  ph: 16, st: () => [0.5, 0.5] },
  hub:    { px: 192, py: 304, pw: 64,  ph: 64, st: null },
  bumpF:  { px: 0,   py: 416, pw: 256, ph: 24, st: null },
  bumpR:  { px: 0,   py: 440, pw: 256, ph: 24, st: null },
};
function regionUV(r, s, t) {
  s = Math.min(0.995, Math.max(0.005, s)); t = Math.min(0.995, Math.max(0.005, t));
  return [(r.px + s * r.pw) / TW, 1 - (r.py + t * r.ph) / TH];
}
// bumper plan path from the -x wing round the nose/tail to the +x wing, and its length (painter works in metres)
function bumperPath(tab) {
  const pts = tab.map(([z, x]) => [-x, z]);
  pts.push([0, Math.sign(tab[0][0]) * SPEC.length / 2]);
  for (let i = tab.length - 1; i >= 0; i--) pts.push([tab[i][1], tab[i][0]]);
  return pts;
}
const pathLen = (p) => p.reduce((L, q, i) => (i ? L + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
const BUMP_LEN = { F: pathLen(bumperPath(BUMP_F)), R: pathLen(bumperPath(BUMP_R)) };

function paintAtlas(paint) {
  const img = new Float32Array(TW * TH * 3), rnd = rng(8089);
  const set = (x, y, c) => { if (x < 0 || y < 0 || x >= TW || y >= TH) return; const i = (y * TW + x) * 3; img[i] = c[0]; img[i + 1] = c[1]; img[i + 2] = c[2]; };
  const fill = (r, fn) => { for (let y = 0; y < r.ph; y++) for (let x = 0; x < r.pw; x++) { const c = fn((x + 0.5) / r.pw, (y + 0.5) / r.ph, x, y); if (c) set(r.px + x, r.py + y, c); } };
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const sc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const P = paint, PD = sc(paint, 0.6);               // paint, shut-line shadow
  const BLK = [36, 38, 38], TRIM = [56, 58, 58], CHROME = [176, 178, 174], BUMP = [62, 64, 63];
  const RED = [158, 34, 32], RED2 = [128, 28, 30], AMBER = [204, 120, 44], CLEAR = [200, 202, 196];
  const LENS = [192, 198, 196], REFL = [150, 160, 162];
  const glass = (t) => mix([118, 134, 140], [44, 52, 58], Math.min(1, t * 1.15));   // sky reflection fading down
  const dab = (c, a = 5) => { const n = (rnd() - 0.5) * a; return [c[0] + n, c[1] + n, c[2] + n]; };
  const rib = (y, step) => (Math.floor(y / step) % 2 ? 0.9 : 1);           // fine horizontal lens ribs

  // ---- body sides: s = (z+2.2)/4.4, t = (1.04-y)/0.86
  const sidePainter = (right) => (s, t) => {
    const z = s * 4.4 - 2.2, y = 1.04 - t * 0.86, belt = beltY(z), px = 4.4 / R.side.pw, py = 0.86 / R.side.ph;
    const near = (a, b, k = 0.8) => Math.abs(a - b) < px * k;
    const nearY = (a, b, k = 0.8) => Math.abs(a - b) < py * k;
    if (y < 0.235) return BLK;                                           // sill underside
    // corner lamps wrapping round onto the flanks: amber indicator (front), amber + red tail lamp (rear)
    if (z < -1.955 && y > 0.595 && y < 0.738) return y < 0.603 || y > 0.73 || z > -1.965 ? TRIM : sc(AMBER, 0.95);
    if (z > 1.895 && y > 0.668 && y < 0.858) {
      if (y < 0.677 || y > 0.849 || z < 1.905) return TRIM;
      return sc(AMBER, rib(y, 0.016));
    }
    // arch lips
    for (const za of [ZF, ZR]) { const d = Math.hypot(z - za, y - AY); if (d > AR - 0.005 && d < AR + 0.028 && y > 0.24) return sc(P, d < AR + 0.008 ? 0.62 : 0.82); }
    const inDLO = z > -0.97 && z < 1.40;
    if (inDLO && y > belt - 0.012) return BLK;                           // window-line seal
    // dark protection strip at bumper height, door to door (on the drawing and in every photo)
    if (y > 0.50 && y < 0.572 && z > -1.70 && z < 1.60) return y > 0.563 ? [84, 86, 84] : y < 0.507 ? [40, 42, 42] : BUMP;
    // shut lines: front door, B-post, rear door (rear edge drops onto the arch)
    if (y < belt && ((near(z, -0.87) && y > 0.24) || (near(z, 0.19) && y > 0.24) || (near(z, 1.07) && y > 0.66))) return PD;
    // flush pull handles near the rear edge of each door
    if (y > 0.833 && y < 0.866 && ((z > -0.04 && z < 0.11) || (z > 0.82 && z < 0.975))) return y > 0.857 ? sc(P, 1.15) : [52, 54, 54];
    if (right && z > 1.50 && z < 1.67 && y > 0.69 && y < 0.83 && (near(z, 1.50) || near(z, 1.67) || nearY(y, 0.69) || nearY(y, 0.83))) return PD; // fuel flap
    // the B3's one feature line: a soft crease from headlamp top to tail-lamp top
    if (z > -2.0 && z < 2.0) { if (nearY(y, 0.808, 0.6)) return sc(P, 1.12); if (y < 0.808 && y > 0.808 - py * 2) return sc(P, 0.9); }
    if (nearY(y, 0.30, 0.6) && z > -0.87 && z < 1.07 && !(Math.abs(z - ZR) < AR + 0.03)) return sc(P, 0.86);  // door bottoms
    const k = 1 - Math.max(0, 0.50 - y) * 0.4 + (y > 0.81 && y < belt - 0.03 ? 0.03 : 0);
    return dab(sc(P, k));
  };
  fill(R.side, sidePainter(false));
  fill(R.sideR, sidePainter(true));

  // ---- side glass band: s = (z+2.2)/4.4, t = (1.42-y)/0.54
  fill(R.sglass, (s, t) => {
    const z = s * 4.4 - 2.2, y = 1.42 - t * 0.54, belt = beltY(z), top = glassTopY(z);
    if (y < belt + 0.03) return BLK;
    if (z > cEdge(y) + 0.03) return y > top - 0.02 ? sc(P, 0.9) : dab(P); // C-pillar, body colour
    if (z < frontEdge(y) - 0.03) {                                         // A-pillar (body colour), mirror sail (black)
      return y < 1.07 && z > -0.80 ? BLK : y > top - 0.02 ? sc(P, 0.9) : dab(P);
    }
    const inGlass = y > belt + 0.04 && y < top - 0.035 && z > frontEdge(y) && z < cEdge(y)
      && !(z > 0.185 && z < 0.305) && Math.abs(z - ventBar(y)) > 0.018;
    if (!inGlass) return BLK;                                            // black frames, B-post, vent bar
    const gt = (top - 0.035 - y) / 0.36;
    let c = glass(gt);
    for (const [hz, hy] of [[-0.12, 1.13], [0.66, 1.12]]) {              // headrests behind the glass
      if (Math.abs(z - hz) < 0.085 && Math.abs(y - hy) < 0.065) c = mix(c, [30, 32, 34], 0.55);
    }
    if (y < belt + 0.12 && z < 0.9) c = mix(c, [30, 32, 34], 0.25);
    return c;
  });

  // ---- front: s = (x+0.9)/1.8, t = (1.0-y)/0.8. Lamps, grille, bonnet lip; below 0.55 sits behind the bumper.
  fill(R.front, (s, t) => {
    const x = s * 1.8 - 0.9, y = 1.0 - t * 0.8, ax = Math.abs(x), px = 1.8 / R.front.pw;
    if (y < 0.55) return BLK;
    // headlamps: one wide rectangular lens per side, indicator at the outer end wrapping the corner
    if (y > 0.592 && y < 0.740 && ax > 0.405 && ax < 0.90) {
      if (y < 0.601 || y > 0.731 || ax < 0.414) return TRIM;
      if (ax > 0.748) return ax < 0.748 + px ? TRIM : sc(AMBER, rib(y, 0.018));
      const cx = 0.585, d = Math.hypot((ax - cx) / 0.15, (y - 0.666) / 0.055);
      const flute = Math.floor(ax / 0.028) % 2 ? 0.94 : 1;
      return sc(d < 1 ? mix([222, 226, 220], REFL, d * d) : LENS, flute);
    }
    // grille: plain dark slats in a thin bright surround, rounded corners, no badge
    if (y > 0.576 && y < 0.748 && ax < 0.385) {
      const cr = Math.hypot(Math.max(0, ax - 0.335), Math.max(0, Math.abs(y - 0.662) - 0.036));
      if (cr > 0.05) return dab(P);
      if (y < 0.586 || y > 0.738 || ax > 0.375 || cr > 0.04) return CHROME;
      return Math.floor((y - 0.586) / 0.019) % 2 ? [22, 24, 24] : [74, 76, 74];
    }
    if (y > 0.744 && y < 0.744 + 0.012 && ax > 0.385) return PD;          // bonnet leading edge
    if (y < 0.592 && ax > 0.40) return dab(sc(P, 0.9));
    return dab(P);
  });

  // ---- rear: s = (0.9-x)/1.8 (seen from behind), t = (1.0-y)/0.8
  fill(R.rear, (s, t) => {
    const x = 0.9 - s * 1.8, y = 1.0 - t * 0.8, ax = Math.abs(x), px = 1.8 / R.rear.pw, py = 0.8 / R.rear.ph;
    if (y < 0.585) return BLK;
    // lamp band: amber outboard (wrapping the corner), red, then a small clear reversing lamp by the plate
    if (y > 0.668 && y < 0.858 && ax > 0.296) {
      const corner = Math.hypot(Math.max(0, ax - 0.80), Math.max(0, Math.abs(y - 0.763) - 0.06));
      if (corner > 0.035) return dab(P);
      if (y < 0.678 || y > 0.848 || ax < 0.306 || corner > 0.025) return TRIM;
      for (const e of [0.366, 0.459, 0.558, 0.629, 0.736]) if (Math.abs(ax - e) < px * 0.55) return [40, 26, 24];
      const r = rib(y, 0.016);
      if (ax > 0.629) return sc(AMBER, r);
      if (ax > 0.366) return sc(ax > 0.459 ? RED : RED2, r);
      return sc(CLEAR, r);
    }
    // number plate on the tail panel between the lamps, in a black recess (generic dash characters)
    if (ax < 0.27 && y > 0.68 && y < 0.848) {
      if (ax > 0.262 || y < 0.688 || y > 0.840) return TRIM;
      if (ax > 0.255 || y < 0.705 || y > 0.823) return BLK;
      const u = (x + 0.255) / 0.51, row = y > 0.73 && y < 0.80;
      if (ax > 0.248 || y < 0.711 || y > 0.817) return [30, 30, 30];
      if (row && u > 0.08 && u < 0.94 && Math.floor(u * 18) % 2 === 0 && !(u > 0.30 && u < 0.36)) return [36, 36, 36];
      return [226, 224, 214];
    }
    // boot-lid shut lines: the lid takes the plate panel down to 0.615 m
    if ((Math.abs(ax - 0.43) < px * 0.6 && y > 0.615 && (y > 0.858 || y < 0.668)) || (Math.abs(y - 0.615) < py * 0.6 && ax < 0.43)) return PD;
    return dab(P);
  });

  // ---- top: s = (x+0.9)/1.8, t = (z+2.2)/4.4
  fill(R.top, (s, t) => {
    const x = s * 1.8 - 0.9, z = t * 4.4 - 2.2, ax = Math.abs(x), px = 1.8 / R.top.pw, pz = 4.4 / R.top.ph;
    if (z > -1.035 && z < -0.96) return z < -1.02 ? PD : BLK;            // scuttle panel + wiper base
    if (Math.abs(z - 1.70) < pz * 0.8 && ax < 0.74) return PD;          // boot lid line
    if (z > 1.70 && Math.abs(ax - 0.745) < px * 0.8) return PD;
    if (z < -1.03 && Math.abs(ax - 0.77) < px * 0.8) return PD;          // clamshell bonnet edges
    if (z > -0.40 && z < 0.935 && ax > 0.50 && ax < 0.56) return sc(P, 0.84); // roof drip rails
    if (z > -1.10 && z < -1.06 && Math.abs(ax - 0.20) < 0.02) return BLK; // washer jets
    return dab(sc(P, 1.04));
  });

  // ---- windscreen: plain glass with black ceramic border and parked wipers
  fill(R.wscreen, (s, t) => {
    if (s < 0.04 || s > 0.96 || t < 0.06 || t > 0.95) return BLK;
    if (t > 0.86 && ((s > 0.12 && s < 0.52) || (s > 0.53 && s < 0.90)) && t < 0.89) return [24, 24, 24];
    const c = glass(t * 0.9 + 0.08);
    if (t > 0.35 && t < 0.62 && Math.abs(s - 0.28) < 0.09) return mix(c, [28, 30, 32], 0.3);   // driver head silhouette (LHD)
    if (t > 0.35 && t < 0.62 && Math.abs(s - 0.72) < 0.09) return mix(c, [28, 30, 32], 0.15);
    if (t < 0.18) return mix(c, [28, 30, 32], 0.4);                     // mirror / headliner shade
    return c;
  });

  // ---- rear screen: body-colour C-pillar margins, border, demister lines
  fill(R.rglass, (s, t) => {
    const marg = 0.03 + t * 0.04;
    if (s < marg || s > 1 - marg) return dab(P);
    if (s < marg + 0.035 || s > 1 - marg - 0.035 || t < 0.07 || t > 0.93) return BLK;
    const c = glass(0.2 + t * 0.6);
    if (t > 0.2 && t < 0.85 && Math.floor(t * 64) % 4 === 0) return mix(c, [80, 60, 50], 0.4);
    if (t > 0.78 && Math.abs(s - 0.5) > 0.22) return mix(c, [30, 32, 34], 0.35);   // parcel shelf
    return c;
  });

  fill(R.dark, () => [24, 25, 25]);
  fill(R.plastic, () => [46, 48, 48]);
  fill(R.mirror, (s, t) => (s < 0.15 || s > 0.85 || t < 0.15 || t > 0.85 ? [46, 48, 48] : [120, 132, 138]));
  fill(R.tread, (s, t) => (Math.floor(s * 32) % 3 === 0 || t < 0.12 || t > 0.88 ? [30, 30, 30] : [44, 44, 43]));

  // ---- bumpers: big dark grey wrap-round mouldings. s along the bumper (x ~ (s-0.5)*length), t down.
  fill(R.bumpF, (s, t) => {                  // 0.546 m top, 0.22 m bottom: plate, three slots below it
    const x = (s - 0.5) * BUMP_LEN.F, ax = Math.abs(x), y = 0.546 - t * 0.326;
    if (ax < 0.26 && y > 0.414 && y < 0.522) {
      if (ax > 0.252 || y < 0.421 || y > 0.515) return [30, 30, 30];
      const u = (x + 0.252) / 0.504, row = y > 0.44 && y < 0.495;
      if (row && u > 0.08 && u < 0.94 && Math.floor(u * 18) % 2 === 0 && !(u > 0.30 && u < 0.36)) return [36, 36, 36];
      return [226, 224, 214];
    }
    if (y > 0.33 && y < 0.39 && (ax < 0.35 || (ax > 0.40 && ax < 0.655))) {
      const rnd2 = ax < 0.35 ? Math.max(0, ax - 0.32) : Math.max(0, Math.abs(ax - 0.5275) - 0.10);
      if (rnd2 < 0.03) return Math.floor(y / 0.015) % 2 ? [20, 21, 21] : [34, 36, 36];
    }
    if (y > 0.40 && y < 0.408) return [48, 50, 50];                       // moulded crease
    return dab(y > 0.53 ? [72, 74, 72] : BUMP, 3);
  });
  fill(R.bumpR, (s, t) => {                  // 0.59 m top, 0.27 m bottom: plain, a rubbing band
    const y = 0.59 - t * 0.32;
    if (y > 0.43 && y < 0.47) return y > 0.462 ? [80, 82, 80] : [70, 72, 70];
    if (y > 0.575) return [74, 76, 74];
    return dab(BUMP, 3);
  });

  // ---- wheel face: 14" steel wheel with a plain plastic trim (no badge), tyre sidewall around it
  fill(R.hub, (s, t) => {
    const dx = s * 2 - 1, dy = t * 2 - 1, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    if (r > 0.60) return r > 0.96 ? [26, 26, 26] : sc([40, 40, 39], r > 0.66 && r < 0.70 ? 1.25 : 1);
    if (r > 0.56) return [96, 98, 96];                                   // rim edge
    if (r > 0.50) return [58, 60, 60];                                   // well shadow
    if (r < 0.08) return [120, 122, 120];
    const vent = r > 0.24 && r < 0.44 && Math.abs(((a / (Math.PI / 6)) % 1 + 1) % 1 - 0.5) < 0.22;
    return vent ? [34, 34, 34] : sc([168, 170, 166], 1 - r * 0.25);
  });

  // pack: 15-bit colour like the hardware, image row 0 = top
  const data = new Uint8Array(TW * TH * 4);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    const si = (y * TW + x) * 3, di = ((TH - 1 - y) * TW + x) * 4;
    for (let c = 0; c < 3; c++) data[di + c] = Math.max(0, Math.min(255, Math.round(img[si + c] / 8) * 8));
    data[di + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, TW, TH);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; // atlas: no mip bleed
  tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------- mesher with per-region smoothing
class Mesher {
  constructor() { this.P = []; this.F = []; }
  v(p) { this.P.push(p); return this.P.length - 1; }
  // reg: region name or null to classify; inside: point the face must look away from (optional); uvs: explicit
  tri(a, b, c, reg, inside, uvs) {
    if (inside) {
      const n = faceN(this.P[a], this.P[b], this.P[c]), m = cen(this.P[a], this.P[b], this.P[c]);
      if (dot(n, sub(m, inside)) < 0) { [b, c] = [c, b]; if (uvs) uvs = [uvs[0], uvs[2], uvs[1]]; }
    }
    this.F.push({ v: [a, b, c], reg, uvs });
  }
  quad(a, b, c, d, reg, inside, uvs) {
    this.tri(a, b, c, reg, inside, uvs && [uvs[0], uvs[1], uvs[2]]);
    this.tri(a, c, d, reg, inside, uvs && [uvs[0], uvs[2], uvs[3]]);
  }
  geometry(classify, smoothDeg = 50) {
    const P = this.P, F = this.F, cosT = Math.cos(smoothDeg * Math.PI / 180);
    for (const f of F) { f.n = faceN(P[f.v[0]], P[f.v[1]], P[f.v[2]]); f.a = area(P[f.v[0]], P[f.v[1]], P[f.v[2]]); if (!f.reg) f.reg = classify(f.n, cen(P[f.v[0]], P[f.v[1]], P[f.v[2]])); }
    const byV = P.map(() => []);
    F.forEach((f, i) => f.v.forEach((v) => byV[v].push(i)));
    const pos = [], nor = [], uv = [];
    for (const f of F) {
      f.v.forEach((vi, k) => {
        let n = [0, 0, 0];
        for (const j of byV[vi]) { const g = F[j]; if (g.reg === f.reg && dot(g.n, f.n) > cosT) n = add(n, mul(g.n, g.a)); }
        n = norm(n);
        const p = P[vi];
        pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]);
        const t = f.uvs ? f.uvs[k] : regionUV(R[f.reg], ...R[f.reg].st(p));
        uv.push(t[0], t[1]);
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    return geo;
  }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const faceN = (a, b, c) => norm(cross(sub(b, a), sub(c, a)));
const area = (a, b, c) => Math.hypot(...cross(sub(b, a), sub(c, a))) / 2;
const cen = (a, b, c) => [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];

// ---------------------------------------------------------------- body
const STATIONS = (() => {
  const s = [ZBF, -2.10, -2.05, -1.98, -1.90, -1.80, 1.78, 1.89, 1.97, 2.03, 2.08, 2.12, ZBR, ...GH.map((g) => g[0])];
  for (const za of [ZF, ZR]) for (const d of [-0.37, -0.26, -0.13, 0, 0.13, 0.26, 0.37]) s.push(za + d);
  s.sort((a, b) => a - b);
  return s.filter((z, i) => i === 0 || z - s[i - 1] > 0.01);
})();

function classifyBody(n, c) {
  const z = c[2], y = c[1];
  if (n[1] < -0.5) return 'dark';
  const inWell = y < 0.70 && Math.abs(z) < 1.95 && (Math.abs(z - ZF) < AR + 0.03 || Math.abs(z - ZR) < AR + 0.03) && Math.abs(n[0]) < 0.6;
  if (inWell) return 'dark';
  if (Math.abs(n[0]) > 0.6) return n[0] > 0 ? 'sideR' : 'side';
  if (n[2] < -0.5) return 'front';
  if (n[2] > 0.5) return 'rear';
  return 'top';
}
function classifyGlass(n, c) {
  if (Math.abs(n[0]) > 0.55) return 'sglass';
  if (n[1] > 0.97) return 'top';                           // flat slivers where the loft meets the deck
  if (c[2] < GH[1][0] - 0.01) return 'wscreen';           // ahead of the roof's front edge
  if (c[2] > GH[5][0] + 0.01) return 'rglass';            // behind the roof's rear edge (the screen is quite flat)
  return 'top';
}

function buildBody() {
  const m = new Mesher();
  // shell loft: ring = half-ring (+x) then its mirror back down (-x)
  const rings = STATIONS.map((z) => {
    const h = halfRing(z);
    const ring = h.map(([x, y]) => [x, y, z]);
    for (let k = h.length - 2; k >= 1; k--) ring.push([-h[k][0], h[k][1], z]);
    return ring.map((p) => m.v(p));
  });
  const N = rings[0].length;
  for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < N; k++) {
    const a = rings[i][k], b = rings[i][(k + 1) % N], c = rings[i + 1][(k + 1) % N], d = rings[i + 1][k];
    m.quad(a, b, c, d, null);
  }
  // end caps (fans)
  const cap = (ring, front) => {
    const ps = ring.map((v) => m.P[v]), c = m.v([0, ps.reduce((s, p) => s + p[1], 0) / ps.length, ps[0][2]]);
    for (let k = 0; k < N; k++) front ? m.tri(c, ring[(k + 1) % N], ring[k], null) : m.tri(c, ring[k], ring[(k + 1) % N], null);
  };
  cap(rings[0], true); cap(rings[rings.length - 1], false);
  const shell = m.geometry(classifyBody, 50);

  // greenhouse loft: belt (shared with shell deck edge) -> roof edge -> roof centre -> mirror
  const g = new Mesher();
  const gr = GH.map((s) => {
    const h = ghRing(s[0], s), ring = h.map(([x, y]) => [x, y, s[0]]);
    for (let k = h.length - 2; k >= 0; k--) ring.push([-h[k][0], h[k][1], s[0]]);
    return ring.map((p) => g.v(p));
  });
  for (let i = 0; i + 1 < gr.length; i++) for (let k = 0; k + 1 < gr[i].length; k++) {
    g.quad(gr[i][k], gr[i][k + 1], gr[i + 1][k + 1], gr[i + 1][k], null);
  }
  const glass = g.geometry(classifyGlass, 35);

  // bumpers and mirrors
  const b = new Mesher();
  const bumper = (front) => {
    const y0 = front ? 0.22 : 0.27, y1 = front ? 0.546 : 0.59, depth = 0.10;
    const path = bumperPath(front ? BUMP_F : BUMP_R);
    let L = 0; const acc = [0];
    for (let i = 1; i < path.length; i++) { L += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); acc.push(L); }
    const reg = front ? R.bumpF : R.bumpR;
    const cols = path.map(([x, z], i) => {
      const p0 = path[Math.max(0, i - 1)], p1 = path[Math.min(path.length - 1, i + 1)];
      let t = norm([p1[0] - p0[0], 0, p1[1] - p0[1]]), o = [t[2], 0, -t[0]];          // outward normal in plan
      if (dot(o, [x, 0, z - (front ? -1.0 : 1.0)]) < 0) o = mul(o, -1);
      const inner = [x - o[0] * depth, z - o[2] * depth];
      return { o: [x, z], i: inner, s: acc[i] / L, n: o };
    });
    for (let i = 0; i + 1 < cols.length; i++) {
      const A = cols[i], B = cols[i + 1];
      const ins = [(A.i[0] + B.i[0]) / 2 - (A.n[0] + B.n[0]) * 0.2, (y0 + y1) / 2, (A.i[1] + B.i[1]) / 2 - (A.n[2] + B.n[2]) * 0.2];
      const ot = [A.o[0], y1, A.o[1]], ob = [A.o[0], y0, A.o[1]], it = [A.i[0], y1 - 0.02, A.i[1]], ib = [A.i[0], y0 + 0.02, A.i[1]];
      const Ot = [B.o[0], y1, B.o[1]], Ob = [B.o[0], y0, B.o[1]], It = [B.i[0], y1 - 0.02, B.i[1]], Ib = [B.i[0], y0 + 0.02, B.i[1]];
      const V = (p) => b.v(p);
      b.quad(V(ot), V(Ot), V(Ob), V(ob), null, ins, [regionUV(reg, A.s, 0), regionUV(reg, B.s, 0), regionUV(reg, B.s, 1), regionUV(reg, A.s, 1)]);
      b.quad(V(it), V(It), V(Ot), V(ot), 'plastic', ins);
      b.quad(V(ob), V(Ob), V(Ib), V(ib), 'dark', ins);
    }
  };
  bumper(true); bumper(false);
  const box = (x0, y0, z0, x1, y1, z1, regs) => {
    const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const p = (x, y, z) => b.v([x, y, z]);
    const faces = [
      [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], regs.px], [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], regs.nx],
      [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], regs.py], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], regs.ny],
      [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], regs.pz], [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], regs.nz]];
    for (const [a, bb, cc, d, r] of faces) if (r) b.quad(p(...a), p(...bb), p(...cc), p(...d), r, c);
  };
  for (const s of [-1, 1]) {                       // door mirrors, black plastic, glass facing back
    const zm = -0.66, yb = beltY(zm) + 0.045, xin = 0.76, xout = halfWidth(zm) + 0.115;
    const [x0, x1] = s > 0 ? [xin, xout] : [-xout, -xin];
    box(x0, yb, zm - 0.05, x1, yb + 0.095, zm + 0.04, { px: 'plastic', nx: 'plastic', py: 'plastic', ny: 'plastic', pz: 'mirror', nz: 'plastic' });
  }
  // exhaust tailpipe, left-hand side under the rear bumper (GUESS: single pipe; side varied by engine)
  box(-0.52, 0.19, 2.02, -0.44, 0.245, 2.21, { px: 'dark', nx: 'dark', py: 'dark', ny: 'dark', pz: 'dark' });
  const extras = b.geometry(() => 'plastic', 40);
  return merge([shell, glass, extras]);
}

function merge(geos) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const arrs = geos.map((g) => g.getAttribute(name).array), n = arrs.reduce((s, a) => s + a.length, 0);
    const buf = new Float32Array(n); let o = 0;
    for (const a of arrs) { buf.set(a, o); o += a.length; }
    out.setAttribute(name, new THREE.BufferAttribute(buf, name === 'uv' ? 2 : 3));
  }
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

// ---------------------------------------------------------------- wheels (axis = X, outer face toward `side`)
function buildWheel(side) {
  const m = new Mesher(), n = 10, r = SPEC.tyreRadius, hw = SPEC.tyreWidth / 2, xo = side * hw, xi = -side * hw;
  const ang = (i) => (i / n) * Math.PI * 2;
  const o = [], inn = [];
  for (let i = 0; i < n; i++) {
    const a = ang(i), y = Math.cos(a) * r, z = Math.sin(a) * r;
    o.push(m.v([xo, y * 0.97, z * 0.97])); inn.push(m.v([xi, y * 0.97, z * 0.97]));
  }
  // tread band: a second ring at full radius, slightly inset from both faces (rounded shoulder)
  const to = [], ti = [];
  for (let i = 0; i < n; i++) { const a = ang(i); to.push(m.v([xo * 0.8, Math.cos(a) * r, Math.sin(a) * r])); ti.push(m.v([xi * 0.8, Math.cos(a) * r, Math.sin(a) * r])); }
  const T = R.tread;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, s0 = i / n, s1 = (i + 1) / n;
    const mid = [0, Math.cos((ang(i) + ang(j)) / 2) * 0.05, Math.sin((ang(i) + ang(j)) / 2) * 0.05];
    m.quad(to[i], to[j], ti[j], ti[i], 'tread', mid, [regionUV(T, s0, 0.15), regionUV(T, s1, 0.15), regionUV(T, s1, 0.85), regionUV(T, s0, 0.85)]);
    m.quad(o[i], o[j], to[j], to[i], 'dark', [0, 0, 0]);
    m.quad(inn[i], inn[j], ti[j], ti[i], 'dark', [0, 0, 0]);
  }
  // faces: outer = wheel trim texture, inner = dark
  const H = R.hub, hubUV = (i) => regionUV(H, 0.5 + Math.sin(ang(i)) * 0.5 * side, 0.5 - Math.cos(ang(i)) * 0.5);
  const co = m.v([xo, 0, 0]), ci = m.v([xi, 0, 0]);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.tri(co, o[i], o[j], 'hub', [xi * 4, 0, 0], [regionUV(H, 0.5, 0.5), hubUV(i), hubUV(j)]);
    m.tri(ci, inn[j], inn[i], 'dark', [xo * 4, 0, 0]);
  }
  return m.geometry(() => 'dark', 30);
}

// ---------------------------------------------------------------- contact shadow (1-bit dithered cutout)
function buildShadow() {
  const n = 32, d = new Uint8Array(n * n * 4), bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1;
    const e = Math.max(Math.abs(u) ** 6 + Math.abs(v) ** 6, 0) ** (1 / 6);   // rounded rectangle falloff
    const a = Math.max(0, Math.min(1, (1 - e) / 0.45)) * 0.75;
    const i = (y * n + x) * 4; d[i] = d[i + 1] = d[i + 2] = 0;
    d[i + 3] = a * 16 > bayer[(y & 3) * 4 + (x & 3)] + 0.5 ? 255 : 0;
  }
  const tex = new THREE.DataTexture(d, n, n);
  tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({ color: 0x4a4e4e, map: tex, alphaTest: 0.5 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SPEC.width + 0.12, SPEC.length + 0.10), mat);
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = 0.015;
  mesh.name = 'shadow';
  return mesh;
}

// ---------------------------------------------------------------- public
export function createAudi80B3(opts = {}) {
  let paint = opts.paint ?? 'emerald';
  if (typeof paint === 'string') paint = PAINTS[paint] ?? PAINTS.emerald;
  const tex = paintAtlas(paint);
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  const group = new THREE.Group();
  group.name = 'Audi80B3';

  const body = new THREE.Mesh(buildBody(), mat);
  body.name = 'body';
  group.add(body);

  const geoR = buildWheel(1), geoL = buildWheel(-1), wheels = {};
  for (const [name, x, z, geo] of [
    ['wheel_FL', -SPEC.trackFront / 2, ZF, geoL], ['wheel_FR', SPEC.trackFront / 2, ZF, geoR],
    ['wheel_RL', -SPEC.trackRear / 2, ZR, geoL], ['wheel_RR', SPEC.trackRear / 2, ZR, geoR]]) {
    const w = new THREE.Mesh(geo, mat);
    w.name = name; w.position.set(x, SPEC.tyreRadius, z); w.rotation.order = 'YXZ';
    group.add(w); wheels[name] = w;
  }
  if (opts.shadow !== false) group.add(buildShadow());

  let tris = 0;
  group.traverse((o) => { if (o.isMesh && o.name !== 'shadow') tris += o.geometry.getAttribute('position').count / 3; });
  group.userData = {
    slug: 'audi-80-b3', model: 'Audi 80 B3 (Typ 89) saloon', variant: '4-door saloon, 1986-1991, LHD, steel wheels',
    dims: { length: SPEC.length, width: SPEC.width, height: SPEC.height, wheelbase: SPEC.wheelbase },
    trackFront: SPEC.trackFront, trackRear: SPEC.trackRear, wheelRadius: SPEC.tyreRadius, spec: SPEC,
    paint, triangles: tris, axles: { front: ZF, rear: ZR },
    wheels: ['FL', 'FR', 'RL', 'RR'].map((k) => ({ object: wheels['wheel_' + k], radius: SPEC.tyreRadius, front: k[0] === 'F', key: k })),
    // rolling: angle = distance / tyreRadius. Forward motion (-Z) rolls the top of the wheel forward.
    setWheelSpin(a) { for (const w of Object.values(wheels)) w.rotation.x = -a; },
    setSteer(a) { wheels.wheel_FL.rotation.y = a; wheels.wheel_FR.rotation.y = a; },
    sources: ['getoutlines.com 1987 Audi 80 B3 sedan 4-view drawing (CC), measured', 'Wikimedia Commons B3 saloon photos (front, rear)', 'auto-data.net factory dimensions'],
    guesses: [
      'drawing is a third-party trace, not a factory print: profiles within ~2 cm of it, not of the real car',
      'plan rounding of the nose and tail inside the bumpers', 'lamp lens detail (reflector, flutes, ribs) and the exact amber/red/clear split',
      'grille slat count and surround', 'front bumper slot shapes', 'door handle and fuel-flap sizes',
      'dark grey bumpers and strip (base trim; body-colour bumpers existed)', 'steel wheels with plain trims (the drawing shows alloys)',
      'single left tailpipe (side varied by engine)', 'generic plate style, 1990s Latvian format unchecked', 'paint shades toned to the Colville palette',
    ],
  };
  return group;
}
export default createAudi80B3;
