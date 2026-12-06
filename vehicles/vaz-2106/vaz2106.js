// VAZ-2106 "Zhiguli" (Lada 1600), low-poly PS1-style model for the Rīga 1994 project.
// Pure code: geometry and the 256x512 texture atlas are generated here, nothing is loaded.
//
// Convention (shared by all vehicle threads):
//   ES module, returns a THREE.Group. Metres, +Y up, the car faces -Z,
//   origin = centre of the footprint on the ground (bumper to bumper, side to side).
//
//   import { createVaz2106 } from './vaz2106.js';
//   const car = createVaz2106({ color: 'beige' });
//   scene.add(car);
//   car.userData.roll(metres);   // spin the wheels after moving the car
//   car.userData.steer(radians); // turn the front wheels (+ = left)
//
// Children: 'body' (one mesh), 'wheel_FL' / 'wheel_FR' / 'wheel_RL' / 'wheel_RR' (pivot at the hub, spin about
// local X, front wheels steer about Y, rotation order YXZ), 'contactShadow' (opaque, 2 cm above the ground).
// userData: { slug, model, variant, dims {length,width,height,wheelbase}, wheelRadius,
//             wheels: [{object, radius, front, key}], triangles, guesses[] } (the shared vehicle convention)
//
// Second pass (2026-12-05): proportions re-taken from the AvtoVAZ dimensioned drawing (front overhang 650 mm,
// wheelbase 2424, rear overhang 1092, 4166 overall) and the lamps, grille and glass re-drawn from photos.
// Most measurements below are written in millimetres from the front bumper (zm) and from the ground (y),
// the way they were read off that drawing.

import * as THREE from 'three';

// ---------------------------------------------------------------- real dimensions
// Factory figures (AvtoVAZ drawing): 4166 x 1611 x 1440 mm, overhangs 650 / 1092, wheelbase 2424,
// track 1365 / 1321, 1700 mm over the mirror, tyres 175/70 R13.
export const VAZ2106_DIMENSIONS = {
  length: 4.166, width: 1.611, height: 1.44,
  wheelbase: 2.424, trackFront: 1.365, trackRear: 1.321,
  overhangFront: 0.650, overhangRear: 1.092,
  tyreRadius: 0.2875, tyreWidth: 0.175, rimRadius: 0.165,
  frontAxleZ: -1.433, rearAxleZ: 0.991,
};
const D = VAZ2106_DIMENSIONS;
const Zm = (mm) => mm / 1000 - D.length / 2;          // millimetres from the front bumper -> model z

// Factory-style enamel colours of the late Soviet / early 1990s range, muted to sit in the
// Colville palette. Names are descriptive; exact AvtoVAZ paint codes are not modelled.
export const VAZ2106_COLORS = {
  'pale-blue': [138, 160, 172],
  beige: [196, 178, 140],
  white: [226, 222, 208],
  cherry: [122, 42, 40],
  red: [168, 58, 44],
  ochre: [184, 142, 70],
  green: [92, 120, 96],
  'sea-blue': [62, 96, 118],
  grey: [140, 142, 138],
  brown: [104, 76, 58],
};

// ---------------------------------------------------------------- tiny rasteriser
function rng(seed) { let a = seed | 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

class Raster {
  constructor(w, h, seed) { this.w = w; this.h = h; this.d = new Uint8Array(w * h * 4); this.r = rng(seed); }
  // image space: y = 0 is the top row
  px(x, y, c, n = 0) {
    x |= 0; y |= 0; if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = ((this.h - 1 - y) * this.w + x) * 4, k = n ? 1 + (this.r() - 0.5) * n : 1;
    this.d[i] = Math.min(255, c[0] * k); this.d[i + 1] = Math.min(255, c[1] * k); this.d[i + 2] = Math.min(255, c[2] * k); this.d[i + 3] = 255;
  }
  get(x, y) { const i = ((this.h - 1 - (y | 0)) * this.w + (x | 0)) * 4; return [this.d[i], this.d[i + 1], this.d[i + 2]]; }
  rect(x0, y0, x1, y1, c, n = 0) { for (let y = Math.round(y0); y < Math.round(y1); y++) for (let x = Math.round(x0); x < Math.round(x1); x++) this.px(x, y, c, n); }
  ellipse(cx, cy, rx, ry, c, n = 0) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry; if (dx * dx + dy * dy <= 1) this.px(x, y, c, n);
    }
  }
  line(x0, y0, x1, y1, c) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.px(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), c);
  }
  poly(pts, c, n = 0) { // even-odd scanline fill
    const ys = pts.map(p => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
      const yc = y + 0.5, xs = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= yc) !== (b[1] <= yc)) xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.round(xs[i]); x < Math.round(xs[i + 1]); x++) this.px(x, y, c, n);
    }
  }
  mix(x0, y0, x1, y1, c, t) { // blend a colour over a region
    for (let y = y0 | 0; y < y1; y++) for (let x = x0 | 0; x < x1; x++) {
      const o = this.get(x, y); this.px(x, y, [o[0] + (c[0] - o[0]) * t, o[1] + (c[1] - o[1]) * t, o[2] + (c[2] - o[2]) * t]);
    }
  }
}

// ---------------------------------------------------------------- atlas layout (pixels, y down)
const AW = 256, AH = 512;
const T = {
  paint: [0, 0, 16, 16], dark: [16, 0, 16, 16], chrome: [32, 0, 16, 16], black: [48, 0, 16, 16],
  amber: [64, 0, 16, 16], red: [80, 0, 16, 16], glass: [96, 0, 16, 16], under: [112, 0, 16, 16],
  tread: [128, 0, 16, 16], mirror: [144, 0, 16, 16], indicator: [160, 0, 32, 8],
  repA: [160, 8, 16, 8], repR: [176, 8, 16, 8], headlamp: [192, 0, 32, 32], rubber: [224, 0, 16, 16],
  plateF: [0, 16, 64, 14], plateR: [64, 16, 64, 14], tail: [128, 16, 64, 16],
  windscreen: [0, 32, 64, 32], backlight: [64, 32, 64, 32], wheel: [128, 32, 64, 64], plateLamp: [192, 32, 16, 16],
  grille: [0, 64, 128, 32],
  sideL: [0, 96, 256, 48], sideR: [0, 144, 256, 48],
  glassL: [0, 192, 256, 48], glassR: [0, 240, 256, 48],
  front: [0, 288, 128, 48], rear: [128, 288, 128, 48],
  top: [0, 336, 64, 128],
};
// fu, fv in 0..1 across a tile (fv = 0 at the tile's top); clamped half a texel in
function tuv(tile, fu, fv) {
  const [x, y, w, h] = tile;
  fu = Math.min(1 - 0.5 / w, Math.max(0.5 / w, fu)); fv = Math.min(1 - 0.5 / h, Math.max(0.5 / h, fv));
  return [(x + fu * w) / AW, 1 - (y + fv * h) / AH];
}
const solid = (tile) => tuv(tile, 0.5, 0.5);

// world-space extents that the big tiles map onto (model metres)
const BODY_HW = 0.805;                                   // half width of the body sides
const SIDE_Z = [-2.10, 2.10], SIDE_Y = [0.18, 0.98];     // body side tiles
const GH_Z = [Zm(950), Zm(3500)], GH_Y = [0.90, 1.44];   // greenhouse side tiles
const FRONT_Y = [0.28, 0.82], REAR_Y = [0.28, 0.84], TOP_Z = [-2.10, 2.10];
const GRILLE = { hw: 0.727, y0: 0.505, y1: 0.760, zm: 42 }; // black grille with chrome frame, face 42 mm behind the bumper

// lamps (from the drawing and photos): four equal round headlamps, centres 415 and 593 mm off the
// centre line at 643 mm, glass 150 mm in a 170 mm chrome ring; tail lamps 350-660 mm off centre
const HEAD = { y: 0.643, xs: [0.415, 0.593], r: 0.085 };
const TAIL = { x0: 0.352, x1: 0.660, y0: 0.565, y1: 0.695 };

const CH = [205, 208, 206], CH_D = [120, 124, 126], BLK = [34, 34, 32], RUB = [24, 24, 24];
const GLASS_TOP = [148, 160, 160], GLASS_BOT = [46, 56, 60];
const AMBER = [222, 142, 48], RED = [156, 34, 30], RED_D = [104, 24, 24], CLEAR = [222, 220, 208];

function buildAtlas(paint, seed, dirt) {
  const R = new Raster(AW, AH, seed);
  const P = paint, Pd = P.map(v => v * 0.78), Pl = P.map(v => Math.min(255, v * 1.08));
  const grime = [92, 86, 74];
  const fill = (t, c, n) => R.rect(t[0], t[1], t[0] + t[2], t[1] + t[3], c, n);

  fill(T.paint, P, 0.04); fill(T.dark, [44, 44, 42], 0.1); fill(T.under, [58, 56, 50], 0.12);
  fill(T.black, BLK, 0.05); fill(T.amber, AMBER); fill(T.red, RED); fill(T.glass, [70, 82, 86]); fill(T.rubber, RUB);
  { const [x, y] = T.chrome; for (let j = 0; j < 16; j++) R.rect(x, y + j, x + 16, y + j + 1, j < 7 ? CH : CH_D.map((v, i) => v + (CH[i] - v) * (j - 7) / 12)); }
  { const [x, y] = T.mirror; fill(T.mirror, [120, 136, 140]); R.rect(x, y, x + 16, y + 3, [200, 208, 206]); }
  { const [x, y] = T.tread; fill(T.tread, [30, 30, 30]); for (let j = 0; j < 16; j += 4) R.rect(x, y + j, x + 16, y + j + 1, [48, 48, 46]); }
  // side repeaters: amber on the front wings, red reflector on the rear wings (chrome rim)
  for (const [t, c] of [[T.repA, AMBER], [T.repR, RED]]) { const [x, y] = t; fill(t, CH_D); R.rect(x + 1, y + 1, x + 15, y + 7, c); R.rect(x + 2, y + 1, x + 14, y + 3, c.map(v => Math.min(255, v * 1.25))); }
  // front indicator / parking lamp: amber lens with a chrome rim and fine horizontal flutes
  { const [x, y, w, h] = T.indicator; fill(T.indicator, CH); R.rect(x + 1, y + 1, x + w - 1, y + h - 1, AMBER);
    for (let j = y + 2; j < y + h - 1; j += 2) R.rect(x + 1, j, x + w - 1, j + 1, AMBER.map(v => v * 0.86)); R.rect(x + 2, y + 1, x + w - 2, y + 2, [246, 196, 120]); }
  // plate lamp housings beside the rear plate (black plastic, small clear window)
  { const [x, y] = T.plateLamp; fill(T.plateLamp, BLK); R.rect(x + 3, y + 5, x + 13, y + 11, [70, 70, 66]); }

  // ---- headlamp: chrome ring, clear fluted lens, bulb cap in the middle
  { const [x, y] = T.headlamp, c = 16;
    fill(T.headlamp, CH_D);
    R.ellipse(x + c, y + c, 16, 16, CH); R.ellipse(x + c, y + c, 14.6, 14.6, CH_D);
    R.ellipse(x + c, y + c, 14.1, 14.1, [178, 182, 176], 0.04);
    for (let j = 3; j < 29; j += 3) for (let i = 0; i < 32; i++) { // lens flutes
      const dx = i + 0.5 - c, dy = j + 0.5 - c; if (dx * dx + dy * dy < 13.5 * 13.5) R.px(x + i, y + j, [160, 164, 160]);
    }
    R.ellipse(x + c, y + c - 1, 9, 6, [204, 206, 198]);                     // reflector glow behind the lens
    R.ellipse(x + c, y + c, 3.2, 3.2, [236, 234, 222]); R.ellipse(x + c, y + c, 1.6, 1.6, [150, 150, 146]); // bulb cap
    R.ellipse(x + c - 6, y + c - 6, 2.5, 2.0, [246, 246, 238]);              // sky glint
  }

  // ---- grille: chrome frame, black lattice of fine bars, centre bar with the Lada boat badge
  { const [x, y, w, h] = T.grille, X = (gx) => x + (gx + GRILLE.hw) / (2 * GRILLE.hw) * w, Y = (gy) => y + (GRILLE.y1 - gy) / (GRILLE.y1 - GRILLE.y0) * h;
    fill(T.grille, [26, 26, 25]);
    for (let j = y + 3; j < y + h - 2; j += 3) R.rect(x + 2, j, x + w - 2, j + 1, [78, 80, 78]);     // horizontal bars
    for (let i = x + 4; i < x + w - 2; i += 4) R.rect(i, y + 2, i + 1, y + h - 2, [62, 64, 62]);       // vertical bars
    R.rect(x, y, x + w, y + 2, CH); R.rect(x, y + h - 2, x + w, y + h, CH_D);                        // frame
    R.rect(x, y, x + 2, y + h, CH); R.rect(x + w - 2, y, x + w, y + h, CH);
    R.rect(X(-0.008), y + 2, X(0.008), y + h - 2, [150, 152, 150]);                                  // centre bar
    R.rect(X(-0.034), Y(0.69), X(0.034), Y(0.585), CH); R.rect(X(-0.024), Y(0.68), X(0.024), Y(0.595), [24, 24, 24]); // badge
    R.poly([[X(-0.012), Y(0.665)], [X(0.014), Y(0.62)], [X(-0.012), Y(0.612)]], [226, 224, 214]);          // the sail
    for (const s of [-1, 1]) for (const cx of HEAD.xs) R.ellipse(X(s * cx), Y(HEAD.y), HEAD.r / (2 * GRILLE.hw) * w + 1, HEAD.r / (GRILLE.y1 - GRILLE.y0) * h + 1, [20, 20, 20]); // lamp wells
  }

  // ---- wheel face: tyre, painted steel rim with slots, chrome hub cap
  { const [x, y] = T.wheel, cx = x + 32, cy = y + 32, s = 32 / D.tyreRadius;
    R.rect(x, y, x + 64, y + 64, [30, 30, 30]);
    R.ellipse(cx, cy, 31.5, 31.5, [36, 36, 35], 0.06);
    R.ellipse(cx, cy, D.rimRadius * s, D.rimRadius * s, [150, 152, 148]);
    R.ellipse(cx, cy, 0.148 * s, 0.148 * s, [112, 114, 112]); R.ellipse(cx, cy, 0.135 * s, 0.135 * s, [168, 170, 166]);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + 0.39; R.ellipse(cx + Math.cos(a) * 0.118 * s, cy + Math.sin(a) * 0.118 * s, 1.6, 1.6, [52, 52, 50]); } // rim slots
    R.ellipse(cx, cy, 0.085 * s, 0.085 * s, [196, 198, 194]); R.ellipse(cx - 2, cy - 2, 0.03 * s, 0.03 * s, [232, 232, 226]);
  }

  // ---- body sides (left + right; the fuel filler is on the right rear wing)
  for (const side of ['L', 'R']) {
    const t = T['side' + side], [tx, ty, tw, th] = t;
    const X = zm => tx + (Zm(zm) - SIDE_Z[0]) / (SIDE_Z[1] - SIDE_Z[0]) * tw;
    const Y = y => ty + (SIDE_Y[1] - y) / (SIDE_Y[1] - SIDE_Y[0]) * th;
    fill(t, P, 0.035);
    R.rect(tx, Y(0.98), tx + tw, Y(0.87), Pl);                                   // shoulder catches the light
    R.rect(tx, Y(0.826), tx + tw, Y(0.818), Pl.map(v => Math.min(255, v * 1.06))); // feature crease: lit top
    R.rect(tx, Y(0.818), tx + tw, Y(0.810), Pd);                                 // and its shadow
    const seam = Pd.map(v => v * 0.7);
    R.line(X(1194), Y(0.93), X(1194), Y(0.26), seam);                            // front door, front edge
    R.line(X(2100), Y(0.93), X(2100), Y(0.26), seam);                            // B-pillar shut line
    R.line(X(2968), Y(0.93), X(2968), Y(0.72), seam);                            // rear door, rear edge round the arch
    R.line(X(2968), Y(0.72), X(2800), Y(0.56), seam); R.line(X(2800), Y(0.56), X(2760), Y(0.26), seam);
    R.line(X(1194), Y(0.26), X(2760), Y(0.26), seam);                            // door bottoms
    // side moulding: chrome with a black rubber insert, nose to tail
    R.rect(X(70), Y(0.752), X(4080), Y(0.732), CH); R.rect(X(70), Y(0.745), X(4080), Y(0.739), RUB);
    // bright sill trim between the arches
    R.rect(X(1000), Y(0.262), X(2720), Y(0.252), CH_D);
    // door handles (flush chrome pulls just ahead of each door's rear edge) and the lock
    for (const [a, b] of [[1905, 2070], [2785, 2945]]) { R.rect(X(a), Y(0.805), X(b), Y(0.785), CH); R.rect(X(a), Y(0.790), X(b), Y(0.785), CH_D); }
    R.rect(X(2040), Y(0.775), X(2062), Y(0.760), CH);
    if (side === 'R') { const fx = X(3720), fy = Y(0.81); R.ellipse(fx, fy, 4.4, 3.6, CH_D); R.ellipse(fx, fy, 3.4, 2.7, P); R.line(fx - 2, fy, fx + 2, fy, Pd); }
    // road grime: Rīga winter slush along the sills and behind the wheels
    for (let x = tx; x < tx + tw; x++) for (let y = ty; y < ty + th; y++) {
      const wy = SIDE_Y[1] - (y - ty + 0.5) / th * (SIDE_Y[1] - SIDE_Y[0]);
      const g = dirt * Math.max(0, Math.min(1, (0.42 - wy) / 0.22)) * (0.75 + 0.5 * R.r());
      if (g > 0) R.mix(x, y, x + 1, y + 1, grime, Math.min(0.85, g));
    }
  }

  // ---- greenhouse sides: quarter vent, two door windows, rear quarter light, C-pillar vent grille
  for (const side of ['L', 'R']) {
    const t = T['glass' + side], [tx, ty, tw, th] = t;
    const X = zm => tx + (Zm(zm) - GH_Z[0]) / (GH_Z[1] - GH_Z[0]) * tw;
    const Y = y => ty + (GH_Y[1] - y) / (GH_Y[1] - GH_Y[0]) * th;
    fill(t, P, 0.03);
    const glass = (pts) => {
      const q = pts.map(([z, y]) => [X(z), Y(y)]); R.poly(q, GLASS_BOT);
      const y0 = Math.min(...q.map(p => p[1])), y1 = Math.max(...q.map(p => p[1]));
      for (let y = Math.floor(y0); y < y1; y++) for (let x = tx; x < tx + tw; x++) { // sky reflection gradient
        const o = R.get(x, y); if (o[0] !== GLASS_BOT[0] || o[1] !== GLASS_BOT[1]) continue;
        const k = 1 - (y - y0) / (y1 - y0); R.px(x, y, GLASS_BOT.map((v, i) => v + (GLASS_TOP[i] - v) * k * k * 0.8));
      }
      for (let i = 0; i < q.length; i++) R.line(q[i][0], q[i][1], q[(i + 1) % q.length][0], q[(i + 1) % q.length][1], CH);
    };
    const yb = 0.918, yt = 1.300;
    glass([[1078, yb], [1470, yt], [1568, yt], [1568, yb]]);                   // front quarter vent
    glass([[1582, yb], [1582, yt], [2078, yt], [2078, yb]]);                   // front door window
    glass([[2152, yb], [2152, yt], [2686, yt], [2686, yb]]);                   // rear door window
    glass([[2708, yb], [2708, yt], [2730, yt], [2958, yb]]);                   // rear quarter light (fixed)
    R.rect(X(1568), Y(yt), X(1582), Y(yb), CH); R.rect(X(2686), Y(yt), X(2708), Y(yb), CH); // vent and quarter dividers
    // head-rests and the driver seen through the glass
    R.rect(X(1930), Y(1.20), X(2030), Y(1.08), [36, 40, 42]); R.rect(X(2560), Y(1.16), X(2650), Y(1.06), [36, 40, 42]);
    // drip rail along the roof edge, beltline trim
    R.rect(tx, Y(1.372), tx + tw, Y(1.356), CH); R.rect(tx, Y(1.356), tx + tw, Y(1.350), CH_D);
    R.rect(X(1078), Y(0.928), X(2958), Y(0.916), CH_D);
    // C-pillar vent grille (black plastic, horizontal slats), 2965-3150 mm, 930-1005 mm
    R.poly([[X(2975), Y(1.006)], [X(3140), Y(1.006)], [X(3155), Y(0.990)], [X(3150), Y(0.930)], [X(2985), Y(0.930)], [X(2968), Y(0.946)]], BLK);
    for (let y = 0.942; y < 1.0; y += 0.016) R.line(X(2985), Y(y), X(3142), Y(y), [78, 78, 76]);
  }

  // ---- windscreen and rear window (u across the glass, v from top to bottom)
  for (const [t, wipers] of [[T.windscreen, true], [T.backlight, false]]) {
    const [tx, ty, tw, th] = t;
    for (let y = 0; y < th; y++) { const k = 1 - y / th; R.rect(tx, ty + y, tx + tw, ty + y + 1, GLASS_BOT.map((v, i) => v + (GLASS_TOP[i] - v) * k * 0.9), 0.02); }
    // body-coloured header and pillars round the glass (the roof curves away above the frame)
    const hd = wipers ? 5 : 6;
    R.rect(tx, ty, tx + tw, ty + hd, P, 0.03); R.rect(tx, ty, tx + 3, ty + th, P, 0.03); R.rect(tx + tw - 3, ty, tx + tw, ty + th, P, 0.03);
    R.rect(tx + 3, ty + hd, tx + tw - 3, ty + hd + 1, CH); R.rect(tx + 3, ty + th - 1, tx + tw - 3, ty + th, CH);
    R.rect(tx + 3, ty + hd, tx + 4, ty + th, CH); R.rect(tx + tw - 4, ty + hd, tx + tw - 3, ty + th, CH);
    if (wipers) {
      R.line(tx + 8, ty + th - 3, tx + 28, ty + th - 6, RUB); R.line(tx + 34, ty + th - 3, tx + 54, ty + th - 6, RUB);
      R.rect(tx + 29, ty + 2, tx + 35, ty + 5, [30, 32, 34]);                    // interior mirror
      R.rect(tx + 8, ty + 15, tx + 24, ty + 22, [40, 44, 46]); R.rect(tx + 40, ty + 15, tx + 56, ty + 22, [40, 44, 46]); // head-rests
      R.ellipse(tx + 46, ty + 25, 6, 3, [30, 32, 34]);                             // steering wheel (left-hand drive)
    } else {
      R.rect(tx + 2, ty + th - 6, tx + tw - 2, ty + th - 2, [52, 50, 46]);       // parcel shelf
      R.rect(tx + 10, ty + 12, tx + 22, ty + 20, [40, 44, 46]); R.rect(tx + 42, ty + 12, tx + 54, ty + 20, [40, 44, 46]);
    }
  }

  // ---- front panel behind the grille and the valance below it
  { const t = T.front, [tx, ty, tw, th] = t;
    const Y = y => ty + (FRONT_Y[1] - y) / (FRONT_Y[1] - FRONT_Y[0]) * th;
    fill(t, P, 0.035);
    R.rect(tx, Y(0.82), tx + tw, Y(0.78), Pl);                                     // hood lip
    const X = x => tx + (x + BODY_HW) / (2 * BODY_HW) * tw;
    R.rect(X(-0.735), Y(0.765), X(0.735), Y(0.50), [26, 26, 25]);                // shadowed opening round the grille
    R.mix(tx, Y(0.40), tx + tw, ty + th, grime, dirt * 0.5);
  }

  // ---- rear: trunk lid edge, chrome strip, recessed lamp panel
  { const t = T.rear, [tx, ty, tw, th] = t;
    const X = x => tx + (x + BODY_HW) / (2 * BODY_HW) * tw, Y = y => ty + (REAR_Y[1] - y) / (REAR_Y[1] - REAR_Y[0]) * th;
    fill(t, P, 0.035);
    R.rect(tx, Y(0.84), tx + tw, Y(0.80), Pl);
    R.line(X(-0.70), Y(0.738), X(0.70), Y(0.738), Pd.map(v => v * 0.7));           // trunk lid lower edge
    R.rect(X(-0.016), Y(0.772), X(0.016), Y(0.752), CH); R.ellipse(X(0), Y(0.762), 1.2, 1.2, CH_D); // lock
    R.rect(X(-0.775), Y(0.733), X(0.775), Y(0.722), CH);                            // chrome strip under the lid
    R.rect(X(-0.770), Y(0.722), X(0.770), Y(0.505), Pd.map(v => v * 0.92), 0.03);   // lamp panel, in shadow
    R.rect(X(-0.780), Y(0.722), X(-0.770), Y(0.505), CH); R.rect(X(0.770), Y(0.722), X(0.780), Y(0.505), CH);
    R.rect(X(-0.780), Y(0.510), X(0.780), Y(0.503), CH_D);
    R.mix(tx, Y(0.45), tx + tw, ty + th, grime, dirt * 0.6);
  }

  // ---- tail lamp (u = 0 outer end, 1 inner end): amber, red/clear/red block, big dark red block
  { const [x, y, w, h] = T.tail, U = (f) => x + f * w;
    fill(T.tail, CH);
    R.rect(U(0.02), y + 1, U(0.18), y + h - 1, AMBER, 0.04);                       // turn signal
    R.rect(U(0.18), y + 1, U(0.20), y + h - 1, CH_D);
    R.rect(U(0.20), y + 1, U(0.46), y + 5, RED, 0.04);                             // tail / stop
    R.rect(U(0.20), y + 5, U(0.46), y + 10, CLEAR, 0.03);                          // reversing lamp
    R.rect(U(0.20), y + 10, U(0.46), y + h - 1, RED_D, 0.04);
    R.rect(U(0.46), y + 1, U(0.48), y + h - 1, CH_D);
    R.rect(U(0.48), y + 1, U(0.98), y + h - 1, RED_D, 0.05);                       // stop / tail, ribbed
    for (let j = y + 3; j < y + h - 1; j += 3) R.rect(U(0.48), j, U(0.98), j + 1, [128, 30, 28]);
  }

  // ---- hood and trunk lid seen from above: shut lines, ribs, hood vents, scuttle
  { const t = T.top, [tx, ty, tw, th] = t;
    const X = x => tx + (x + BODY_HW) / (2 * BODY_HW) * tw, Z = zm => ty + (Zm(zm) - TOP_Z[0]) / (TOP_Z[1] - TOP_Z[0]) * th;
    fill(t, P, 0.035);
    R.rect(X(-0.30), ty, X(0.30), ty + th, Pl.map(v => v * 1.02), 0.03);
    const seam = Pd.map(v => v * 0.75);
    R.line(X(-0.70), Z(40), X(-0.70), Z(930), seam); R.line(X(0.70), Z(40), X(0.70), Z(930), seam);
    R.line(X(-0.70), Z(930), X(0.70), Z(930), seam);                               // hood rear edge
    R.line(X(-0.36), Z(120), X(-0.36), Z(900), Pd); R.line(X(0.36), Z(120), X(0.36), Z(900), Pd); // hood ribs
    for (const s of [-1, 1]) R.rect(X(s < 0 ? -0.40 : 0.12), Z(840), X(s < 0 ? -0.12 : 0.40), Z(866), [40, 42, 40]); // vents
    R.rect(X(-0.66), Z(944), X(0.66), Z(985), [52, 54, 52]);                       // scuttle grille
    R.line(X(-0.68), Z(3520), X(0.68), Z(3520), seam);                             // trunk lid
    R.line(X(-0.68), Z(3520), X(-0.68), Z(4075), seam); R.line(X(0.68), Z(3520), X(0.68), Z(4075), seam);
  }

  // ---- number plates: 1990s Latvian style (white, black characters, small flag)
  for (const [t, txt] of [[T.plateF, 'GA-4518'], [T.plateR, 'GA-4518']]) {
    const [tx, ty, tw, th] = t;
    R.rect(tx, ty, tx + tw, ty + th, [20, 20, 20]); R.rect(tx + 1, ty + 1, tx + tw - 1, ty + th - 1, [226, 224, 214]);
    R.rect(tx + 3, ty + 3, tx + 7, ty + 5, [130, 40, 44]); R.rect(tx + 3, ty + 5, tx + 7, ty + 6, [226, 224, 214]); R.rect(tx + 3, ty + 6, tx + 7, ty + 8, [130, 40, 44]);
    drawText(R, txt, tx + 11, ty + 3, [24, 24, 24]);
  }

  const tex = new THREE.DataTexture(R.d, AW, AH, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestMipmapNearestFilter;
  tex.generateMipmaps = true; tex.needsUpdate = true;
  return tex;
}

// 3x5 pixel font for the plates
const FONT = {
  A: '010101111101101', G: '011100101101011', 0: '111101101101111', 1: '010110010010111', 2: '111001111100111',
  3: '111001111001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001001001001',
  8: '111101111101111', 9: '111101111001111', '-': '000000111000000', ' ': '000000000000000',
};
function drawText(R, s, x, y, c) {
  for (const ch of s) {
    const g = FONT[ch] || FONT[' '];
    for (let i = 0; i < 15; i++) if (g[i] === '1') R.px(x + i % 3, y + Math.floor(i / 3), c);
    x += 4;
  }
}

// ---------------------------------------------------------------- geometry builder
class Builder {
  constructor() { this.p = []; this.n = []; this.u = []; }
  // triangle with explicit outward hint so winding is always right
  tri(a, b, c, ua, ub, uc, out) {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const l = Math.hypot(n[0], n[1], n[2]); if (l < 1e-9) return;
    n = n.map(v => v / l);
    if (out && n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) { [b, c] = [c, b]; [ub, uc] = [uc, ub]; n = n.map(v => -v); }
    for (const [p, uv] of [[a, ua], [b, ub], [c, uc]]) { this.p.push(...p); this.n.push(...n); this.u.push(...uv); }
  }
  quad(a, b, c, d, ua, ub, uc, ud, out) { this.tri(a, b, c, ua, ub, uc, out); this.tri(a, c, d, ua, uc, ud, out); }
  // axis-aligned box with one tile (or a per-face map {px,nx,py,ny,pz,nz}); skip lists faces to omit
  box(x0, y0, z0, x1, y1, z1, tile, skip = '') {
    const f = (k) => (tile[k] || tile.all || tile);
    const faces = {
      px: [[x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [x1, y0, z1], [1, 0, 0]],
      nx: [[x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x0, y0, z0], [-1, 0, 0]],
      py: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]],
      ny: [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [0, -1, 0]],
      pz: [[x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1], [0, 0, 1]],
      nz: [[x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [x1, y0, z0], [0, 0, -1]],
    };
    for (const k in faces) {
      if (skip.includes(k)) continue;
      const [a, b, c, d, o] = faces[k], t = f(k);
      this.quad(a, b, c, d, tuv(t, 0, 0), tuv(t, 1, 0), tuv(t, 1, 1), tuv(t, 0, 1), o);
    }
  }
  // flat round lamp facing -z (dir -1) or +z (dir 1): an n-gon with the tile mapped as a circle
  disc(cx, cy, z, r, n, tile, dir) {
    const c = [cx, cy, z], uc = tuv(tile, 0.5, 0.5);
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, z], p1 = [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, z];
      this.tri(c, p0, p1, uc, tuv(tile, 0.5 + Math.cos(a0) * 0.5, 0.5 - Math.sin(a0) * 0.5), tuv(tile, 0.5 + Math.cos(a1) * 0.5, 0.5 - Math.sin(a1) * 0.5), [0, 0, dir]);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// ---------------------------------------------------------------- body
// Side silhouette in (z, y), read off the factory drawing in mm from the front bumper. Traversed
// front-top -> rear -> along the bottom -> front (clockwise with z to the right). k = how much the edge
// rounds over (0 = sharp), tag = what the strip leaving this point is painted as.
function sideProfile() {
  const P = [];
  const add = (zm, y, k, tag) => P.push({ z: Zm(zm), y, k, tag });
  // the drawing gives the crowned centre line; the side edges sit 42 mm lower (k = 1), see OFF in buildBody
  add(35, 0.780, 0.4, 'top');        // hood lip
  add(200, 0.816, 1.0, 'top');
  add(500, 0.861, 1.0, 'top');
  add(800, 0.888, 1.0, 'top');
  add(990, 0.903, 1.0, 'top');       // scuttle, windscreen base
  add(1600, 0.888, 1.0, 'top');
  add(2700, 0.882, 1.0, 'top');
  add(3450, 0.885, 1.0, 'top');      // rear window base
  add(3800, 0.857, 1.0, 'top');      // trunk lid falls away to the tail
  add(4030, 0.831, 0.6, 'top');
  add(4085, 0.800, 0.0, 'rear');     // rear top edge -> rear face
  add(4090, 0.330, 0.0, 'under');    // rear valance
  add(3990, 0.290, 0.0, 'under');
  const arch = (zc, tagEnd) => {      // arch radius 345 mm, top of the opening at 645 mm
    const R = 0.345, yc = 0.30, n = 7;
    for (let i = 0; i < n; i++) { const a = i / (n - 1) * Math.PI; P.push({ z: zc + R * Math.cos(a), y: yc + R * Math.sin(a), k: 0, tag: i === n - 1 ? tagEnd : 'arch' }); }
  };
  arch(D.rearAxleZ, 'under');
  add(2700, 0.225, 0.0, 'under');    // sill
  add(1010, 0.225, 0.0, 'under');
  arch(D.frontAxleZ, 'under');
  add(220, 0.285, 0.0, 'under');
  add(68, 0.320, 0.0, 'front');      // front panel, set back behind the grille
  add(56, 0.762, 0.0, 'front');      // under the hood lip
  return P;
}

function buildBody(B) {
  const P = sideProfile(), N = P.length, HW = BODY_HW, IW = 0.768;
  // outward normals per edge (clockwise in z-right/y-up => outward = (-dy, dz) in (z, y))
  const en = P.map((p, i) => { const q = P[(i + 1) % N], dz = q.z - p.z, dy = q.y - p.y, l = Math.hypot(dz, dy); return [-dy / l, dz / l]; });
  const vn = P.map((p, i) => { const a = en[(i + N - 1) % N], b = en[i], z = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(z, y) || 1; return [z / l, y / l]; });
  // five points across the car at each profile vertex: sharp side edges, crowned middle
  const XS = [-HW, -IW, 0, IW, HW], OFF = [0, 0.028, 0.042, 0.028, 0];
  const ring = P.map((p, i) => XS.map((x, j) => [x, p.y + vn[i][1] * OFF[j] * p.k, p.z + vn[i][0] * OFF[j] * p.k]));

  const uvFor = (tag, pt) => {
    switch (tag) {
      case 'front': return tuv(T.front, (pt[0] + HW) / (2 * HW), (FRONT_Y[1] - pt[1]) / (FRONT_Y[1] - FRONT_Y[0]));
      case 'rear': return tuv(T.rear, (pt[0] + HW) / (2 * HW), (REAR_Y[1] - pt[1]) / (REAR_Y[1] - REAR_Y[0]));
      case 'top': return tuv(T.top, (pt[0] + HW) / (2 * HW), (pt[2] - TOP_Z[0]) / (TOP_Z[1] - TOP_Z[0]));
      case 'arch': return solid(T.dark);
      default: return solid(T.under);
    }
  };
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, tag = P[i].tag;
    for (let s = 0; s < 4; s++) {
      const a = ring[i][s], b = ring[j][s], c = ring[j][s + 1], d = ring[i][s + 1];
      const out = [s === 0 ? -0.6 : s === 3 ? 0.6 : 0, en[i][1], en[i][0]];
      B.quad(a, b, c, d, uvFor(tag, a), uvFor(tag, b), uvFor(tag, c), uvFor(tag, d), out);
    }
  }
  // wheel-house liners inboard of the tyres, so the arches read dark instead of see-through
  for (const zc of [D.frontAxleZ, D.rearAxleZ]) for (const sx of [-1, 1]) {
    const x = sx * 0.53, d = solid(T.dark), pts = [];
    for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI; pts.push([x, 0.30 + 0.345 * Math.sin(a), zc + 0.345 * Math.cos(a)]); }
    for (let i = 0; i < 6; i++) B.tri([x, 0.30, zc], pts[i], pts[i + 1], d, d, d, [sx, 0, 0]);
  }
  // flat sides
  const contour = P.map(p => new THREE.Vector2(p.z, p.y));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const [sx, tile] of [[-1, T.sideL], [1, T.sideR]]) {
    const uvS = p => tuv(tile, (p.z - SIDE_Z[0]) / (SIDE_Z[1] - SIDE_Z[0]), (SIDE_Y[1] - p.y) / (SIDE_Y[1] - SIDE_Y[0]));
    for (const [a, b, c] of tris) {
      const pa = P[a], pb = P[b], pc = P[c];
      B.tri([sx * HW, pa.y, pa.z], [sx * HW, pb.y, pb.z], [sx * HW, pc.y, pc.z], uvS(pa), uvS(pb), uvS(pc), [sx, 0, 0]);
    }
  }
}

// greenhouse: curved windscreen, crowned roof, rear window, side glass with tumblehome.
// Base 740 mm off the centre line (sunk into the body shoulder), roof edge 655 mm, roof 1440 mm.
function buildGreenhouse(B) {
  const bw = 0.740, rw = 0.655;
  // rows from the windscreen base to the rear window base: [zm side, zm centre, y side, y centre, half width]
  const rows = [
    [1000, 982, 0.905, 0.920, bw],     // windscreen base (sunk ~2.5 cm into the scuttle)
    [1430, 1405, 1.385, 1.405, rw],    // windscreen top
    [1700, 1700, 1.400, 1.440, rw],    // roof crown starts
    [2850, 2850, 1.400, 1.440, rw],
    [3020, 3045, 1.385, 1.398, rw],    // rear window top
    [3440, 3462, 0.895, 0.900, bw],    // rear window base
  ];
  const pt = rows.map(([zs, zc, ys, yc, hw]) => [[-hw, ys, Zm(zs)], [0, yc, Zm(zc)], [hw, ys, Zm(zs)]]);
  const ws = (p, top, flip) => tuv(flip ? T.backlight : T.windscreen, flip ? 0.5 - p[0] / (2 * rows[0][4]) : 0.5 + p[0] / (2 * rows[0][4]), top ? 0 : 1);
  // windscreen (rows 0-1) and rear window (rows 4-5): u across, v top to bottom
  for (const [lo, hi, flip, out] of [[0, 1, false, [0, 0.7, -1]], [5, 4, true, [0, 0.7, 1]]]) {
    for (const [a, b] of [[0, 1], [1, 2]]) {
      const p0 = pt[lo][a], p1 = pt[lo][b], p2 = pt[hi][b], p3 = pt[hi][a];
      // top corners use the roof half width for u so the glass tile stays square to the frame
      B.quad(p0, p1, p2, p3, ws(p0, false, flip), ws(p1, false, flip), ws([p2[0] * bw / rw, 0, 0], true, flip), ws([p3[0] * bw / rw, 0, 0], true, flip), out);
    }
  }
  // roof (rows 1-4), plain paint
  const pp = solid(T.paint);
  for (let r = 1; r < 4; r++) for (const [a, b] of [[0, 1], [1, 2]]) B.quad(pt[r][a], pt[r][b], pt[r + 1][b], pt[r + 1][a], pp, pp, pp, pp, [0, 1, 0]);
  // sides: strip from base to roof edge, sampled at the row positions
  for (const [s, tile, k] of [[-1, T.glassL, 0], [1, T.glassR, 2]]) {
    const g = p => tuv(tile, (p[2] - GH_Z[0]) / (GH_Z[1] - GH_Z[0]), (GH_Y[1] - p[1]) / (GH_Y[1] - GH_Y[0]));
    const base = (zm) => [s * bw, 0.895, Zm(zm)];      // sunk ~2 cm into the shoulder
    const top = rows.slice(1, 5).map(r => pt[rows.indexOf(r)][k]);
    const bF = pt[0][k], bR = pt[5][k], b1 = base(1700), b2 = base(2850);
    B.quad(bF, b1, top[1], top[0], g(bF), g(b1), g(top[1]), g(top[0]), [s, 0.2, 0]);
    B.quad(b1, b2, top[2], top[1], g(b1), g(b2), g(top[2]), g(top[1]), [s, 0.2, 0]);
    B.quad(b2, bR, top[3], top[2], g(b2), g(bR), g(top[3]), g(top[2]), [s, 0.2, 0]);
  }
}

function buildTrim(B) {
  const ch = T.chrome, bk = T.black, rb = T.rubber, HW = BODY_HW;
  // ---- front: grille panel with chrome frame, four round headlamps proud of it, indicators below
  const gz = Zm(GRILLE.zm);
  B.box(-GRILLE.hw, GRILLE.y0, gz, GRILLE.hw, GRILLE.y1, Zm(78), { all: bk, nz: T.grille }, 'pz');
  for (const s of [-1, 1]) for (const cx of HEAD.xs) B.disc(s * cx, HEAD.y, gz - 0.008, HEAD.r, 10, T.headlamp, -1);
  for (const s of [-1, 1]) B.box(s * 0.60 - 0.08, 0.448, Zm(34), s * 0.60 + 0.08, 0.498, Zm(76), { all: bk, nz: T.indicator }, 'pz');
  // ---- bumpers: chrome blade, rubber insert, black wrap-round ends, black rubber overriders
  for (const e of [-1, 1]) {                         // e = -1 front, +1 rear
    const zf = e < 0 ? Zm(15) : Zm(4151);              // blade outer face
    const zb = e < 0 ? Zm(82) : Zm(4078);              // blade back, buried in the body
    const box = (x0, y0, x1, y1, outer, inner, tile, skip = '') => B.box(x0, y0, e < 0 ? outer : inner, x1, y1, e < 0 ? inner : outer, tile, skip);
    box(-0.695, 0.375, 0.695, 0.440, zf, zb, ch);
    box(-0.690, 0.398, 0.690, 0.416, zf - e * 0.005, zb + e * 0.004, rb);
    for (const x of [-1, 1]) {                       // plastic ends wrap round to the wings
      const xa = x < 0 ? -0.838 : 0.692, xb = x < 0 ? -0.692 : 0.838;
      box(xa, 0.370, xb, 0.447, zf - e * 0.006, zb + e * 0.010, bk);
      const za = e < 0 ? Zm(30) : Zm(3930), zb2 = e < 0 ? Zm(236) : Zm(4136);
      B.box(x < 0 ? -0.842 : 0.780, 0.374, za, x < 0 ? -0.780 : 0.842, 0.443, zb2, bk);
    }
    const ox = e < 0 ? 0.42 : 0.50;                  // overriders: inboard of the plate in front, wider at the rear
    for (const x of [-ox, ox]) box(x - 0.035, 0.330, x + 0.035, 0.480, e < 0 ? Zm(0) : Zm(4166), e < 0 ? Zm(90) : Zm(4070), rb);
  }
  // number plates (520 x 112 mm): on the front bumper, and on the rear panel between the tail lamps
  B.box(-0.255, 0.350, Zm(8), 0.255, 0.462, Zm(14), { all: bk, nz: T.plateF });
  B.box(-0.255, 0.572, Zm(4080), 0.255, 0.684, Zm(4100), { all: bk, pz: T.plateR }, 'nz');
  // ---- rear lamps: wide tail lamps and the black plate-lamp blocks beside the plate
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -TAIL.x1 : TAIL.x0, x1 = s < 0 ? -TAIL.x0 : TAIL.x1;
    const u = (x) => s < 0 ? (x + TAIL.x1) / (TAIL.x1 - TAIL.x0) : (TAIL.x1 - x) / (TAIL.x1 - TAIL.x0); // 0 at the outer end
    const z0 = Zm(4070), z1 = Zm(4101), y0 = TAIL.y0, y1 = TAIL.y1;
    const q = (a, b, c, d) => B.quad(a, b, c, d, tuv(T.tail, u(a[0]), 0), tuv(T.tail, u(b[0]), 0), tuv(T.tail, u(c[0]), 1), tuv(T.tail, u(d[0]), 1), [0, 0, 1]);
    q([x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1]);
    B.box(x0, y0, z0, x1, y1, z1, ch, 'nzpz');
    B.box(s < 0 ? -0.350 : 0.263, 0.556, Zm(4070), s < 0 ? -0.263 : 0.350, 0.704, Zm(4112), { all: bk, pz: T.plateLamp }, 'nz');
  }
  // side repeaters: amber on the front wings, red reflectors at the tail
  for (const s of [-1, 1]) {
    B.box(s < 0 ? -HW - 0.006 : HW - 0.01, 0.688, Zm(150), s < 0 ? -HW + 0.01 : HW + 0.006, 0.712, Zm(280), { all: ch, [s < 0 ? 'nx' : 'px']: T.repA });
    B.box(s < 0 ? -HW - 0.006 : HW - 0.01, 0.688, Zm(3880), s < 0 ? -HW + 0.01 : HW + 0.006, 0.712, Zm(4000), { all: ch, [s < 0 ? 'nx' : 'px']: T.repR });
  }
  // driver's door mirror (left-hand drive), on the door just behind the quarter vent: 1700 mm over the mirrors
  B.box(-0.845, 0.925, Zm(1250), -0.790, 0.950, Zm(1290), bk);
  B.box(-0.850, 0.940, Zm(1240), -0.820, 0.960, Zm(1270), bk);
  B.box(-0.935, 0.945, Zm(1235), -0.845, 1.012, Zm(1285), { all: bk, pz: T.mirror });
  // exhaust tail pipe (right of centre, under the bumper)
  B.box(0.255, 0.20, Zm(3900), 0.305, 0.245, Zm(4130), { all: T.dark, pz: T.black });
  // mud flaps behind each wheel (rubber)
  for (const [z, x] of [[D.frontAxleZ + 0.36, D.trackFront / 2], [D.rearAxleZ + 0.36, D.trackRear / 2]]) for (const s of [-1, 1])
    B.box(s * x - 0.085, 0.13, z, s * x + 0.085, 0.285, z + 0.012, rb);
  // radio aerial on the right front wing
  B.box(0.70, 0.86, Zm(420), 0.708, 1.52, Zm(428), ch, 'nypy');
}

// ---------------------------------------------------------------- wheels
function buildWheel(side) { // side: -1 left (face points -x), +1 right
  const B = new Builder(), N = 12, r = D.tyreRadius, w = D.tyreWidth / 2;
  const ring = (x, rad) => Array.from({ length: N }, (_, i) => { const a = (i + 0.5) / N * Math.PI * 2; return [x, Math.sin(a) * rad, Math.cos(a) * rad]; });
  const o = ring(side * w, r), inn = ring(-side * w, r), oR = ring(side * (w + 0.012), r * 0.86), iR = ring(-side * w, r * 0.7);
  const tr = T.tread;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, a = (i + 0.5) / N * Math.PI * 2, mid = [0, Math.sin(a + Math.PI / N), Math.cos(a + Math.PI / N)];
    B.quad(o[i], o[j], inn[j], inn[i], tuv(tr, 0, 0), tuv(tr, 1, 0), tuv(tr, 1, 1), tuv(tr, 0, 1), mid);
    // bulging sidewall to the rim face
    const wu = p => tuv(T.wheel, 0.5 + p[2] / (2 * r), 0.5 - p[1] / (2 * r));
    B.quad(o[i], o[j], oR[j], oR[i], wu(o[i]), wu(o[j]), wu(oR[j]), wu(oR[i]), [side, mid[1] * 0.5, mid[2] * 0.5]);
    B.tri(oR[i], oR[j], [side * (w + 0.012), 0, 0], wu(oR[i]), wu(oR[j]), tuv(T.wheel, 0.5, 0.5), [side, 0, 0]);
    const d = solid(T.dark);
    B.quad(inn[i], inn[j], iR[j], iR[i], d, d, d, d, [-side, 0, 0]);
    B.tri(iR[i], iR[j], [-side * w, 0, 0], d, d, d, [-side, 0, 0]);
  }
  return B.geometry();
}

// ---------------------------------------------------------------- public factory
const atlasCache = new Map();

export function createVaz2106(opts = {}) {
  let color = opts.color ?? 'pale-blue';
  if (typeof color === 'string') color = VAZ2106_COLORS[color] ?? hexToRgb(color);
  const seed = opts.seed ?? 2106, dirt = opts.dirt ?? 0.55;
  const key = color.join(',') + '|' + seed + '|' + dirt;
  let tex = atlasCache.get(key);
  if (!tex) { tex = buildAtlas(color, seed, dirt); atlasCache.set(key, tex); }
  const mat = new THREE.MeshLambertMaterial({ map: tex });

  const B = new Builder();
  buildBody(B); buildGreenhouse(B); buildTrim(B);
  const body = new THREE.Mesh(B.geometry(), mat); body.name = 'body';

  const car = new THREE.Group(); car.name = 'VAZ-2106';
  car.add(body);

  const geoL = buildWheel(-1), geoR = buildWheel(1);
  const wheels = [];
  for (const [key, z, track] of [['FL', D.frontAxleZ, D.trackFront], ['FR', D.frontAxleZ, D.trackFront], ['RL', D.rearAxleZ, D.trackRear], ['RR', D.rearAxleZ, D.trackRear]]) {
    const s = key[1] === 'L' ? -1 : 1;
    const w = new THREE.Mesh(s < 0 ? geoL : geoR, mat);
    w.name = 'wheel_' + key; w.position.set(s * track / 2, D.tyreRadius, z);
    w.rotation.order = 'YXZ';                  // steer about Y, then spin about the steered axle
    car.add(w); wheels.push({ object: w, radius: D.tyreRadius, front: key[0] === 'F', key });
  }

  if (opts.shadow !== false) { // opaque contact shadow just above the ground (no blending, no z-fight)
    const g = new THREE.BufferGeometry(), p = [], hw = 0.84, hl = 2.04, c = 0.16;
    const o = [[-hw + c, -hl], [hw - c, -hl], [hw, -hl + c], [hw, hl - c], [hw - c, hl], [-hw + c, hl], [-hw, hl - c], [-hw, -hl + c]];
    for (let i = 1; i < o.length - 1; i++) p.push(o[0][0], 0.02, o[0][1], o[i + 1][0], 0.02, o[i + 1][1], o[i][0], 0.02, o[i][1]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const sh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: opts.shadowColor ?? 0x3a3c38, side: THREE.DoubleSide }));
    sh.name = 'contactShadow'; sh.renderOrder = -1; car.add(sh);
  }

  let tris = 0; car.traverse(o => { if (o.isMesh) tris += o.geometry.attributes.position.count / 3; });
  car.userData = {
    slug: 'vaz-2106', model: 'VAZ-2106 (Lada 1600, Zhiguli)', variant: 'sedan, chrome bumpers, colour ' + (typeof opts.color === 'string' ? opts.color : 'pale-blue'),
    dims: { length: D.length, width: D.width, height: D.height, wheelbase: D.wheelbase },
    trackFront: D.trackFront, trackRear: D.trackRear, wheelRadius: D.tyreRadius, dimensions: { ...D },
    wheels, triangles: tris,
    guesses: [
      'heights read off a scanned factory drawing (about 2 cm accuracy): hood, deck, beltline, window and arch heights',
      'greenhouse widths in plan (740 mm at the base, 655 mm at the roof edge, half widths) and the crown of hood and roof',
      'lamp colours and the split of the tail-lamp sections (from photos, not from a parts catalogue)',
      'steel wheel and hub cap pattern; mud flaps; aerial on the right front wing; exhaust right of centre',
      'paint shades (muted late-Soviet enamels, not AvtoVAZ codes)', '1990s Latvian plate style and number',
    ],
    roll(dist) { for (const w of wheels) w.object.rotation.x -= dist / D.tyreRadius; },
    steer(angle) { for (const w of wheels) if (w.front) w.object.rotation.y = angle; },
  };
  return car;
}

function hexToRgb(h) { const n = parseInt(String(h).replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }

export default createVaz2106;
