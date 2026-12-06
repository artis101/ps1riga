// UAZ-469 (Ульяновский автомобильный завод, 1972-2003), soft-top military jeep, as seen in 1990s Riga.
// Procedural low-poly / PS1-style model. No external assets: every texture is painted here in code.
//
// Units: metres. Origin: ground level, centre of the overall length and width. +Y up, forward along -Z.
// The vehicle's right side is +X (left-hand drive, the driver sits at -X).
//
// Usage:
//   import { createUAZ469 } from './uaz469.js';
//   const uaz = createUAZ469({ preset: 'army' });     // 'army' (default), 'pale', or override colours
//   scene.add(uaz);
//   uaz.userData.setWheelState({ distance: metresTravelled, steer: radians });   // spin + steer the wheels
//
// Sourced dimensions (Wikipedia / auto-data.net): length 4,025 mm, width 1,785 mm, height ~2,015-2,050 mm
// (soft top), wheelbase 2,380 mm, track 1,442-1,453 mm, 215/90 R15 tyres, 300 mm clearance (military 469).
// Proportions, panel heights, arches, glass and lamps were re-measured from side / front / rear photos
// (Wikimedia Commons, see README.md), scaled to the wheelbase. What is still a guess is listed in README.md.

import * as THREE from 'three';

// ------------------------------------------------------------------ key dimensions
export const UAZ469 = {
  length: 4.025, width: 1.785, height: 2.03, wheelbase: 2.38, track: 1.442,
  wheelRadius: 0.384,        // 215/90 R15: 381 mm rim + 2 x 193.5 mm sidewall = 768 mm
  tyreWidth: 0.215,
  frontAxleZ: -1.30, rearAxleZ: 1.08,   // in build coordinates, before the Z0 centring shift
};
const HW = 0.875;           // half body width at the tub sides; the arch lips bring it to 1,785 mm
const WX = UAZ469.track / 2;
const WR = UAZ469.wheelRadius, TW = UAZ469.tyreWidth;
const FRONT_Z = -2.03, REAR_Z = 2.015;          // front bumper face .. spare-wheel hub boss
const Z0 = (FRONT_Z + REAR_Z) / 2;              // shift so the origin sits mid-length

const PRESETS = {
  // Soviet "zashchitny" khaki-green body, faded olive tarpaulin.
  army: { paint: [82, 92, 60], canvas: [110, 108, 80], glass: [52, 60, 64] },
  // (rim: wheel colour; defaults to the body paint. frame: door/windscreen frames; defaults to the body paint.)
  // Civilian "white night" off-white body with a dark green canvas, common on ex-kolkhoz / utility UAZs.
  pale: { paint: [196, 194, 178], canvas: [76, 86, 64], glass: [52, 60, 64], rim: [40, 40, 38] },
};

// ------------------------------------------------------------------ deterministic RNG
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const near = (v, t, w = 0.014) => Math.abs(v - t) < w;
const inR = (a, b, a0, a1, b0, b1) => a >= a0 && a <= a1 && b >= b0 && b <= b1;
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

// ------------------------------------------------------------------ shape tables (build coordinates, metres)
// Measured from near-orthographic photos (Wikimedia Commons, see README) scaled to the 2,380 mm wheelbase,
// then checked against the sourced overall length / width / height.
const S = {
  face: -1.95, wingFront: -1.97, bumper: [-2.03, -1.975],   // grille panel, wing fronts, bumper channel
  cowl: -0.53, tubEnd: 1.72,
  sill: 0.40, tubRearBottom: 0.58, belt: 1.22,
  hoodFront: 1.30, hoodCowl: 1.35, wingTopIn: 1.15, wingTopOut: 1.10,
  frameTop: 1.90, roofPeak: 2.03,
  wsTopZ: -0.36,                                            // windscreen frame top (raked back from the cowl)
};
// wheel-arch openings (z, y), bottom-front to bottom-rear; flat-topped, round-cornered like the real pressings
const ARCH_F = [[-1.78, 0.50], [-1.76, 0.62], [-1.66, 0.78], [-1.50, 0.86], [-1.10, 0.86], [-0.94, 0.78], [-0.85, 0.62], [-0.83, 0.42]];
const ARCH_R = [[0.64, 0.40], [0.66, 0.60], [0.76, 0.76], [0.92, 0.83], [1.30, 0.83], [1.46, 0.76], [1.54, 0.62], [1.56, 0.58]];
const ARCH_FC = [-1.30, 0.40], ARCH_RC = [1.10, 0.40];
const FLARE = 0.10;                     // width of the pressed arch lip seen from the side
const archOut = (pts, c, d = FLARE) => pts.map(([z, y]) => {
  const dz = z - c[0], dy = Math.max(0, y - c[1]) + 0.02, l = Math.hypot(dz, dy);
  return [z + (dz / l) * d, y + (dy / l) * d * (y > c[1] + 0.05 ? 1 : 0)];
});

// ------------------------------------------------------------------ texture atlas (256 x 256, ~40 px per metre)
// Each region is painted in WORLD coordinates (metres), and geometry is UV-mapped by planar projection
// onto the same region, so painted seams line up with the geometry exactly.
const AW = 256, AH = 256;
const RG = {
  side:  { px: 0,   py: 0,  w: 168, h: 78,  a0: -2.08, a1: 2.08, b0: 0.20, b1: 2.12 },  // a = z, b = y
  front: { px: 168, py: 0,  w: 78,  h: 78,  a0: -0.96, a1: 0.96, b0: 0.20, b1: 2.12 },  // a = x, b = y
  back:  { px: 0,   py: 78, w: 78,  h: 78,  a0: -0.96, a1: 0.96, b0: 0.20, b1: 2.12 },  // a = x, b = y
  top:   { px: 78,  py: 78, w: 78,  h: 168, a0: -0.96, a1: 0.96, b0: -2.08, b1: 2.08 }, // a = x, b = z
};
const SW = {}; // flat colour swatches, 4x4 px blocks: name -> [px, py]
['under', 'dark', 'bumper', 'lens', 'amber', 'red', 'paint', 'canvas', 'metal', 'mirror', 'black', 'chrome', 'lensHi', 'redHi'].forEach((n, i) => {
  SW[n] = [162 + (i % 8) * 6, 170 + Math.floor(i / 8) * 6];
});

function paintAtlas(pal) {
  const d = new Uint8Array(AW * AH * 4);
  const R = rng(469);
  const P = pal.paint, C = pal.canvas, G = pal.glass, F = pal.frame || P;
  const seam = scl(P, 0.58), hi = mix(P, [235, 230, 210], 0.18), dk = [34, 36, 32], mesh = [44, 46, 42];
  const mud = [104, 94, 74], under = [46, 46, 42];
  const cseam = scl(C, 0.72), cdk = scl(C, 0.55), plastic = mix(G, [170, 176, 170], 0.45);
  const fseam = scl(F, 0.6);
  const put = (x, y, c, n = 0.05) => {
    const k = 1 + (R() - 0.5) * n, i = (y * AW + x) * 4;
    d[i] = Math.max(0, Math.min(255, c[0] * k)); d[i + 1] = Math.max(0, Math.min(255, c[1] * k));
    d[i + 2] = Math.max(0, Math.min(255, c[2] * k)); d[i + 3] = 255;
  };
  const region = (r, fn) => {
    for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) {
      const a = r.a0 + (i + 0.5) / r.w * (r.a1 - r.a0), b = r.b0 + (j + 0.5) / r.h * (r.b1 - r.b0);
      put(r.px + i, r.py + j, fn(a, b));
    }
  };
  // window glass: dark interior with a soft pale sky reflection band (no transparency, PS1 style)
  const glass = (a, b, a0, b0) => {
    const t = (a - a0) * 0.8 + (b - b0);
    const band = Math.max(0, 1 - Math.abs(((t % 0.9) + 0.9) % 0.9 - 0.55) / 0.12);
    return mix(G, [178, 186, 186], 0.12 + 0.28 * band + 0.15 * Math.max(0, b - b0 - 0.25));
  };
  // dirt creeping up from the wheels
  const grime = (c, y) => (y < 0.9 ? mix(c, mud, Math.min(0.45, (0.9 - y) * 1.4) * (0.7 + R() * 0.6)) : c);
  // distance from a point to a polyline
  const polyDist = (z, y, pts) => { let m = 9; for (let i = 0; i < pts.length - 1; i++) m = Math.min(m, segDist(z, y, ...pts[i], ...pts[i + 1])); return m; };
  const flareF = archOut(ARCH_F, ARCH_FC), flareR = archOut(ARCH_R, ARCH_RC);

  // ---------------- SIDE (z, y). Same drawing on both sides (doors are symmetric on the 469).
  region(RG.side, (z, y) => {
    if (y < S.sill - 0.005) return under;
    // upper body: metal door frames, canvas above them and over the rear quarter
    if (y >= S.belt && z > S.cowl) {
      if (y > S.frameTop) return near(y, S.frameTop + 0.015, 0.01) ? cdk : C;
      if (z > 1.045) {                                                         // rear quarter: plain canvas
        if (y < 1.28) {                                                        // hem + hanging strap buckles
          for (const sz of [1.14, 1.30, 1.46, 1.62]) if (Math.abs(z - sz) < 0.022) return y < 1.25 ? dk : cdk;
          return near(y, 1.265, 0.012) ? cdk : C;
        }
        return near(z, 1.06, 0.012) ? cdk : C;
      }
      // front door: sliding glass in two panes, the divider a third of the way back
      if (inR(z, y, -0.44, 0.245, 1.285, 1.85)) return near(z, -0.17, 0.016) ? fseam : glass(z, y, -0.44, 1.285);
      if (inR(z, y, 0.395, 0.975, 1.285, 1.85)) return near(z, 0.71, 0.016) ? fseam : glass(z, y, 0.395, 1.285);
      if (near(z, 0.31, 0.012) || near(z, 1.03, 0.01)) return fseam;            // door gaps through the frames
      if (near(y, S.belt + 0.012, 0.008)) return fseam;
      return F;
    }
    let c = P;
    if (z < S.cowl) {                                                           // wing + bonnet side
      if (y > 1.135) {
        if (near(y, 1.14, 0.012)) c = seam;                                     // bonnet / wing split
        if (z > -1.25 && z < -1.06 && y > 1.17 && y < 1.26) {                   // 5 pressed louvres
          const k = (z + 1.235) / 0.04;
          if (Math.abs(k - Math.round(k)) < 0.28) c = dk;
        }
      } else if (near(y, 1.085, 0.012)) c = hi;                                  // shoulder highlight
      if (polyDist(z, y, flareF) < 0.016) c = seam;                              // lip of the arch
      return grime(c, y);
    }
    // tub: door outlines, hinges, handles, fuel flap, rear arch lip
    if (near(y, S.belt - 0.012, 0.008)) c = hi;                                  // rolled top edge
    if (near(z, -0.505, 0.012) && y > 0.43) c = seam;                            // front door, front edge
    if (y > 0.86 && near(z, 0.29, 0.011)) c = seam;                              // front door rear edge ...
    if (y <= 0.86 && segDist(z, y, 0.29, 0.86, 0.03, 0.44) < 0.012) c = seam;   // ... slanting forward to the sill
    if (near(y, 0.435, 0.01) && z > -0.505 && z < 0.03) c = seam;
    if (near(z, 0.33, 0.011) && y > 0.43) c = seam;                              // rear door
    if (near(y, 0.435, 0.01) && z > 0.33 && z < 0.56) c = seam;
    if (near(z, 1.03, 0.011) && y > 0.90) c = seam;
    const fr = Math.hypot((z - 0.20) / 0.055, (y - 0.62) / 0.085);              // oval fuel flap in the B-post foot
    if (fr < 1) c = fr > 0.78 ? seam : scl(P, 0.94);
    if (inR(z, y, -0.535, -0.48, 0.60, 0.66) || inR(z, y, -0.535, -0.48, 1.02, 1.08)) c = scl(P, 0.7);  // hinges
    if (inR(z, y, 0.30, 0.36, 0.60, 0.66) || inR(z, y, 0.30, 0.36, 1.02, 1.08)) c = scl(P, 0.7);
    if (inR(z, y, 0.12, 0.23, 1.10, 1.13) || inR(z, y, 0.86, 0.97, 1.10, 1.13)) c = [150, 152, 146];   // chrome handles
    if (polyDist(z, y, flareR) < 0.016) c = seam;
    return grime(c, y);
  });

  // ---------------- FRONT (x, y): grille panel with wing fronts, cowl, windscreen
  region(RG.front, (x, y) => {
    const ax = Math.abs(x);
    if (y < 0.55) return under;
    if (y < 1.355) {
      let c = P;
      if (near(y, 1.13, 0.01) && ax < 0.70) c = seam;                            // bonnet shut line
      if (near(ax, 0.715, 0.01) && y < 1.13) c = seam;                           // panel / wing-front joint
      const hr = Math.hypot(ax - 0.56, y - 0.93);
      if (hr < 0.135) c = hr > 0.118 ? scl(P, 0.72) : scl(P, 0.5);              // recessed headlamp bowls
      // upper grille (mesh, rounded ends, winged emblem), lower grille, three slots
      if (inR(ax, y, 0, 0.32, 0.965, 1.07) && Math.hypot(Math.max(0, ax - 0.27), 0) < 0.06) {
        c = ((Math.round(x * 40) + Math.round(y * 40)) & 1) ? mesh : dk;
        if (y > 1.0 && y < 1.035 && ax < 0.10 && Math.abs(y - 1.0 - ax * 0.3) < 0.012) c = [168, 170, 160];
      }
      if (inR(ax, y, 0, 0.34, 0.835, 0.935)) c = ((Math.round(x * 40) + Math.round(y * 40)) & 1) ? mesh : dk;
      if (y > 0.758 && y < 0.792) for (const [a, b] of [[-0.33, -0.13], [-0.09, 0.09], [0.13, 0.33]]) if (x > a && x < b) c = dk;
      if (ax > 0.72 && y > 1.0) c = P;                                           // cowl ends / wing tops
      return grime(c, y);
    }
    if (y > S.frameTop + 0.005) return C;
    if (ax > 0.75 || y < 1.40 || y > 1.85) return near(y, 1.385, 0.01) && ax < 0.75 ? fseam : F;   // windscreen frame
    let c = glass(x, y, -0.75, 1.40);
    if (y < 1.47) c = mix(c, dk, 0.55);                                              // dashboard behind the glass
    if (y >= 1.47 && Math.abs(Math.hypot((x + 0.38) / 1.6, y - 1.42) - 0.10) < 0.014) c = dk;   // top of the steering wheel
    for (const sx of [-1, 1]) if (inR(x, y, sx * 0.40 - 0.16, sx * 0.40 + 0.16, 1.47, 1.60)) c = mix(c, dk, 0.3);  // seat backs
    for (const wx of [-0.42, 0.10])                                                  // top-hung wipers, parked
      if (segDist(x, y, wx, 1.85, wx + 0.05, 1.62) < 0.010) c = dk;
    if (inR(x, y, -0.06, 0.06, 1.77, 1.82)) c = dk;                                 // interior mirror
    return c;
  });

  // ---------------- BACK (x, y): tub tail with the side-hinged rear door, canvas with window and straps
  region(RG.back, (x, y) => {
    if (y < S.tubRearBottom) return under;
    if (y < S.belt) {
      let c = P;
      if ((near(x, -0.62) || near(x, 0.64)) && y > 0.62) c = seam;               // rear door, hinged on the left
      if (near(y, 0.625, 0.01) && x > -0.62 && x < 0.64) c = seam;
      if (near(y, S.belt - 0.012, 0.008)) c = hi;
      if (inR(x, y, -0.67, -0.61, 0.72, 0.78) || inR(x, y, -0.67, -0.61, 1.06, 1.12)) c = scl(P, 0.7);   // hinges
      if (inR(x, y, 0.56, 0.62, 0.92, 0.99)) c = dk;                                 // latch
      if (inR(x, y, -0.48, -0.20, 0.66, 0.80)) c = scl(P, 0.8);                      // number-plate mount (no plate)
      return grime(c, y);
    }
    if (inR(x, y, -0.32, 0.32, 1.52, 1.82)) {                                       // rear window, rounded corners
      const ex = Math.max(0, Math.abs(x) - 0.26), ey = Math.max(0, Math.abs(y - 1.67) - 0.09);
      const r = Math.hypot(ex, ey);
      if (r < 0.06) return r > 0.045 ? cseam : plastic;
    }
    for (const sx of [-0.62, 0.62]) if (Math.abs(x - sx) < 0.025) return Math.round(y * 9) % 2 ? cdk : dk;   // vertical straps
    if (y < 1.28) { if (Math.round(x * 6) % 2 === 0 && y < 1.25) return dk; return near(y, 1.265, 0.012) ? cdk : C; }
    return C;
  });

  // ---------------- TOP (x, z): bonnet, wing tops, cowl, canvas roof
  region(RG.top, (x, z) => {
    const ax = Math.abs(x);
    if (z < S.cowl + 0.04) {
      if (near(ax, 0.72, 0.012)) return seam;                                     // bonnet edge
      if (ax > 0.72) return P;                                                     // wing tops
      if (z > S.cowl - 0.03) return near(z, S.cowl - 0.02, 0.012) ? seam : P;     // bonnet rear edge / cowl
      if ((near(ax, 0.20, 0.01) || near(ax, 0.46, 0.01)) && z > -1.80 && z < -0.70) return hi;   // shallow bonnet ribs
      if (near(z, -1.86, 0.012)) return hi;
      return P;
    }
    if (ax > 0.82) return F;                                                       // frame rail / tub ledge
    let c = C;
    if (near(z, 0.32, 0.016) || near(z, 1.03, 0.016)) c = cseam;                   // roof bows
    if (near(ax, 0.62, 0.012)) c = cseam;                                          // strap seams
    return c;
  });

  // swatches
  const sw = { under, dark: dk, bumper: [40, 40, 38], lens: [196, 200, 196], amber: [214, 120, 40], red: [150, 36, 30],
    paint: P, canvas: C, metal: [70, 72, 70], mirror: [150, 160, 162], black: [36, 36, 34], chrome: [168, 170, 166],
    lensHi: [236, 236, 226], redHi: [190, 60, 46] };
  for (const n in SW) for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) put(SW[n][0] + i, SW[n][1] + j, sw[n], 0);
  return tex(d, AW, AH);
}

// wheel texture 64 x 32: left 32x32 = tyre sidewall + steel rim (polar), right 32x32 = tread band
function paintWheel(pal) {
  const W = 64, H = 32, d = new Uint8Array(W * H * 4), R = rng(215);
  const rub = [46, 45, 42], rubL = [66, 64, 58], rim = pal.rim || pal.paint, rimD = scl(rim, 0.6);
  const put = (x, y, c) => { const k = 1 + (R() - 0.5) * 0.06, i = (y * W + x) * 4; d[i] = c[0] * k; d[i + 1] = c[1] * k; d[i + 2] = c[2] * k; d[i + 3] = 255; };
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const dx = (x + 0.5 - 16) / 16, dy = (y + 0.5 - 16) / 16, r = Math.hypot(dx, dy) * WR, ang = Math.atan2(dy, dx);
    let c;
    if (r > 0.33) c = r > 0.37 ? rubL : rub;               // tyre sidewall, worn shoulder
    else if (r > 0.205) c = rub;
    else if (r > 0.19) c = scl(rim, 1.12);                 // rim lip
    else if (r > 0.12) {                                   // plain pressed disc (the 469 wheel has no vent holes)
      c = r > 0.165 ? scl(rim, 0.85) : rim;
    } else c = r > 0.105 ? rimD : rim;                     // hub flange
    put(x, y, c);
  }
  // tread: two rows of chunky offset lugs per 32 px, grooves dark ("military" mud pattern)
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const across = (y + 0.5) / 32;                         // 0..1 across the tyre width
    const side = across < 0.5 ? 0 : 1;
    const ph = (x + side * 8 + Math.abs(across - 0.5) * 10) % 16;
    let c = ph < 9 ? rubL : [28, 28, 26];
    if (Math.abs(across - 0.5) < 0.06) c = rub;            // centre rib
    put(32 + x, y, c);
  }
  return tex(d, W, H);
}

function tex(data, w, h) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapNearestFilter; t.generateMipmaps = true;
  t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}

// ------------------------------------------------------------------ mesh builder with planar atlas skins
class Mesher {
  constructor() { this.P = []; this.N = []; this.U = []; }
  get tris() { return this.P.length / 9; }
  uvFor(p, n, skin) {
    if (skin && skin !== 'auto') { const s = SW[skin]; return [(s[0] + 2) / AW, (s[1] + 2) / AH]; }
    let r, a, b;
    if (n[1] < -0.3) { const s = SW.under; return [(s[0] + 2) / AW, (s[1] + 2) / AH]; }
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    if (ax >= ay && ax >= az) { r = RG.side; a = p[2]; b = p[1]; }
    else if (ay >= az) { r = RG.top; a = p[0]; b = p[2]; }
    else if (n[2] < 0) { r = RG.front; a = p[0]; b = p[1]; }
    else { r = RG.back; a = p[0]; b = p[1]; }
    const ca = Math.max(r.a0 + 1e-3, Math.min(r.a1 - 1e-3, a)), cb = Math.max(r.b0 + 1e-3, Math.min(r.b1 - 1e-3, b));
    return [(r.px + (ca - r.a0) / (r.a1 - r.a0) * r.w) / AW, (r.py + (cb - r.b0) / (r.b1 - r.b0) * r.h) / AH];
  }
  tri(a, b, c, skin = 'auto', want) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n); if (l < 1e-9) return;
    n = n.map((v) => v / l);
    if (want && n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) { [b, c] = [c, b]; n = n.map((v) => -v); }
    for (const p of [a, b, c]) { this.P.push(...p); this.N.push(...n); this.U.push(...this.uvFor(p, n, skin)); }
  }
  // convex polygon, fan-triangulated, wound to face `want`
  poly(pts, want, skin) { for (let i = 1; i < pts.length - 1; i++) this.tri(pts[0], pts[i], pts[i + 1], skin, want); }
  box(x0, y0, z0, x1, y1, z1, skin, faces = 'xXyYzZ') {
    const f = {
      x: [[[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0]],
      X: [[[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]],
      y: [[[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]],
      Y: [[[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]],
      z: [[[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]],
      Z: [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]],
    };
    for (const k of faces) this.poly(f[k][0], f[k][1], skin);
  }
  // Extrude along X from a (z, y) profile at x0 to a matching profile at x1 (same point count; pass the same
  // array twice for a straight prism). skipEdges: edge indices (i -> i+1) left open. caps: [at x0, at x1].
  extrudeX(prof, x0, x1, { skin = 'auto', caps = [true, true], skipEdges = [], prof1 = prof } = {}) {
    const area = prof.reduce((s, p, i) => { const q = prof[(i + 1) % prof.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
    const ccw = area > 0, sx = Math.sign(x1 - x0);
    prof.forEach((p, i) => {
      if (skipEdges.includes(i)) return;
      const j = (i + 1) % prof.length, q = prof[j], p1 = prof1[i], q1 = prof1[j];
      const dz = q[0] - p[0] + q1[0] - p1[0], dy = q[1] - p[1] + q1[1] - p1[1];
      const out = ccw ? [0, -dz, dy] : [0, dz, -dy];
      // lean of the side face when the two profiles differ (e.g. a rounded shoulder): outward x component
      const mz = (p[0] + q[0]) / 2 - (p1[0] + q1[0]) / 2, my = (p[1] + q[1]) / 2 - (p1[1] + q1[1]) / 2;
      const lean = (mz * out[2] + my * out[1]) / (Math.hypot(out[1], out[2]) || 1);
      const w = [lean * sx, out[1], out[2]];
      this.poly([[x0, p[1], p[0]], [x0, q[1], q[0]], [x1, q1[1], q1[0]], [x1, p1[1], p1[0]]], w, skin);
    });
    [[x0, -sx, caps[0], prof], [x1, sx, caps[1], prof1]].forEach(([x, s, on, pr]) => {
      if (!on) return;
      const tr = THREE.ShapeUtils.triangulateShape(pr.map((p) => new THREE.Vector2(p[0], p[1])), []);
      for (const t of tr) this.tri(...t.map((k) => [x, pr[k][1], pr[k][0]]), skin, [s, 0, 0]);
    });
  }
  // pressed wheel-arch lip: a band `pts`..`outer` standing proud of the body side between x0 (inner) and x1 (outer)
  flare(pts, outer, x0, x1) {
    const s = Math.sign(x1), n = pts.length;
    for (let i = 0; i < n - 1; i++) {
      const A = pts[i], B = pts[i + 1], A2 = outer[i], B2 = outer[i + 1];
      this.poly([[x1, A[1], A[0]], [x1, B[1], B[0]], [x1, B2[1], B2[0]], [x1, A2[1], A2[0]]], [s, 0, 0]);        // face
      // inner edge faces the wheel (towards the arch centre), outer edge faces away from it
      const inn = [0, -(A2[1] + B2[1] - A[1] - B[1]), -(A2[0] + B2[0] - A[0] - B[0])];
      this.poly([[x0, A[1], A[0]], [x0, B[1], B[0]], [x1, B[1], B[0]], [x1, A[1], A[0]]], inn);
      this.poly([[x0, A2[1], A2[0]], [x0, B2[1], B2[0]], [x1, B2[1], B2[0]], [x1, A2[1], A2[0]]], inn.map((v) => -v));
    }
    for (const i of [0, n - 1]) {   // bottom ends
      const A = pts[i], A2 = outer[i];
      this.poly([[x0, A[1], A[0]], [x1, A[1], A[0]], [x1, A2[1], A2[0]], [x0, A2[1], A2[0]]], [0, -1, 0]);
    }
  }
  // loft between cross-sections (arrays of [x,y,z] with equal counts, open along the bottom edge)
  loft(secs, axisY, { capFront = true, capBack = true } = {}) {
    for (let s = 0; s < secs.length - 1; s++) {
      const A = secs[s], B = secs[s + 1];
      for (let i = 0; i < A.length - 1; i++) {
        const mid = [(A[i][0] + A[i + 1][0]) / 2, (A[i][1] + A[i + 1][1]) / 2];
        const out = [mid[0], mid[1] - axisY, 0];
        this.poly([A[i], A[i + 1], B[i + 1], B[i]], out);
      }
    }
    if (capFront) this.poly(secs[0], [0, 0.25, -1]);
    if (capBack) this.poly(secs[secs.length - 1], [0, 0, 1]);
  }
  // cylinder along Z (lamps): side faces get sideSkin, the -Z cap capSkin; the +Z (back) cap only if back = true
  cylZ(cx, cy, z0, z1, r, seg, sideSkin, capSkin, back = false) {
    const ring = (z) => Array.from({ length: seg }, (_, i) => { const a = (i / seg) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, z]; });
    const A = ring(z0), B = ring(z1);
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg, a = ((i + 0.5) / seg) * Math.PI * 2;
      this.poly([A[i], A[j], B[j], B[i]], [Math.cos(a), Math.sin(a), 0], sideSkin);
    }
    this.poly(A, [0, 0, -1], capSkin);
    if (back) this.poly(B, [0, 0, 1], capSkin);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.computeBoundingSphere();
    return g;
  }
}

// ------------------------------------------------------------------ body
function buildBody() {
  const m = new Mesher();
  const flareF = archOut(ARCH_F, ARCH_FC), flareR = archOut(ARCH_R, ARCH_RC);

  // Tub: cowl to tail, low door sills (0.40 m), rounded rear arch, tail bottom raised behind the arch.
  m.extrudeX([[S.cowl, S.sill], ...ARCH_R, [S.tubEnd, S.tubRearBottom], [S.tubEnd, S.belt], [S.cowl, S.belt]], -HW, HW);
  for (const s of [-1, 1]) m.flare(ARCH_R, flareR, s * (HW + 0.001), s * (HW + 0.0175));

  // Bonnet + grille panel, in two halves so the top has a crown and rolled outer edges. The rear end
  // (z = -0.49) is buried inside the windscreen base; the halves meet at x = 0 with no caps.
  const hoodMid = [[-0.49, 0.55], [S.face, 0.55], [S.face, 1.18], [-1.92, 1.265], [-1.86, S.hoodFront], [-0.49, S.hoodCowl]];
  const hoodEdge = [[-0.49, 0.55], [S.face, 0.55], [S.face, 1.13], [-1.92, 1.215], [-1.86, S.hoodFront - 0.05], [-0.49, S.hoodCowl - 0.05]];
  m.extrudeX(hoodMid, 0, 0.72, { prof1: hoodEdge, caps: [false, true], skipEdges: [5] });
  m.extrudeX(hoodMid, 0, -0.72, { prof1: hoodEdge, caps: [false, true], skipEdges: [5] });

  // Front wings: from inside the bonnet (x 0.64) to the body side, the top rolling down to a shoulder and the
  // front corner pulled back so it reads rounded. Inner cap and rear face are hidden, so they are left out.
  const wing = (top, front) => [[S.cowl, 0.42], ...ARCH_F.slice().reverse(), [front, 0.56], [front, top - 0.04], [front + 0.05, top], [S.cowl, top]];
  const wIn = wing(S.wingTopIn, S.wingFront), wOut = wing(S.wingTopOut, S.wingFront + 0.06);
  for (const s of [-1, 1]) {
    m.extrudeX(wIn, s * 0.64, s * HW, { prof1: wOut, caps: [false, true], skipEdges: [wIn.length - 1] });
    m.flare(ARCH_F, flareF, s * (HW + 0.001), s * (HW + 0.0175));
  }

  // Upper body: raked windscreen, metal door frames, canvas top, lofted from the windscreen to the tail.
  const rake = (S.wsTopZ - S.cowl) / (S.frameTop - S.belt);
  const ws = (y) => S.cowl + (y - S.belt) * rake;
  const sec0 = [[-0.86, S.belt], [-0.80, S.frameTop], [-0.45, S.frameTop], [0, S.frameTop], [0.45, S.frameTop], [0.80, S.frameTop], [0.86, S.belt]]
    .map(([x, y]) => [x, y, ws(y)]);
  const sec = (z, hz = 0) => [[-0.86, S.belt, z], [-0.80, S.frameTop, z], [-0.46, 1.99 - hz, z], [0, S.roofPeak - hz, z], [0.46, 1.99 - hz, z], [0.80, S.frameTop, z], [0.86, S.belt, z]];
  m.loft([sec0, sec(-0.30, 0.03), sec(0.32), sec(1.03), sec(1.66, 0.01), sec(1.70, 0.06)], 1.55);

  // Front bumper: black steel channel with ends turned back, two tow hooks on top.
  m.box(-0.89, 0.56, S.bumper[0], 0.89, 0.70, S.bumper[1], 'black', 'xXyYz');
  for (const s of [-1, 1]) {
    m.box(Math.min(s * 0.80, s * 0.89), 0.56, S.bumper[1], Math.max(s * 0.80, s * 0.89), 0.70, -1.90, 'black', 'xXyYZ');
    m.box(s * 0.32 - 0.03, 0.70, -2.015, s * 0.32 + 0.03, 0.77, -1.985, 'dark', 'xXYzZ');
  }

  // Lamps. Headlamps: 7-inch units in recessed bowls, chrome rim, lens with a bright centre.
  // Indicators: round amber domes under the headlamps. Side repeaters on the wings. Tail: amber over red.
  for (const s of [-1, 1]) {
    m.cylZ(s * 0.56, 0.93, -1.985, -1.93, 0.105, 12, 'chrome', 'lens');
    m.cylZ(s * 0.56 - s * 0.015, 0.945, -1.995, -1.984, 0.045, 6, 'lens', 'lensHi');
    m.cylZ(s * 0.585, 0.77, -2.0, -1.94, 0.042, 8, 'amber', 'amber');
    m.box(Math.min(s * 0.86, s * 0.895), 1.00, -0.88, Math.max(s * 0.86, s * 0.895), 1.045, -0.80, 'amber', s > 0 ? 'XyYzZ' : 'xyYzZ');
    m.box(s * 0.79 - 0.04, 0.82, S.tubEnd, s * 0.79 + 0.04, 0.94, S.tubEnd + 0.045, 'red', 'xXyZ');
    m.box(s * 0.79 - 0.04, 0.94, S.tubEnd, s * 0.79 + 0.04, 1.01, S.tubEnd + 0.045, 'amber', 'xXYZ');
  }
  m.box(-0.40, 0.84, S.tubEnd, -0.28, 0.885, S.tubEnd + 0.04, 'lens', 'xXyYZ');      // number-plate lamp

  // Round door mirrors on stalks from the windscreen posts.
  for (const s of [-1, 1]) {
    const zp = ws(1.45);
    m.box(Math.min(s * 0.84, s * 1.0), 1.43, zp - 0.012, Math.max(s * 0.84, s * 1.0), 1.455, zp + 0.012, 'metal', 'yYzZ');
    m.cylZ(s * 1.0, 1.52, zp - 0.03, zp, 0.075, 8, 'metal', 'metal', false);
    m.poly(Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return [s * 1.0 + Math.cos(a) * 0.065, 1.52 + Math.sin(a) * 0.065, zp + 0.004]; }), [0, 0, 1], 'mirror');
  }

  // Running gear: ladder frame, portal axles with offset differentials, transfer case, tail crossmember, mud flaps.
  for (const s of [-1, 1]) {
    const xa = Math.min(s * 0.42, s * 0.52), xb = Math.max(s * 0.42, s * 0.52);
    m.box(xa, 0.30, -1.25, xb, 0.395, 1.70, 'under', 'xXyzZ');          // rails under the tub
    m.box(xa, 0.40, -1.96, xb, 0.545, -1.20, 'under', 'xXyzZ');         // front horns, up under the bonnet to the bumper
  }
  for (const az of [UAZ469.frontAxleZ, UAZ469.rearAxleZ]) {
    m.box(-WX + 0.10, 0.40, az - 0.05, WX - 0.10, 0.48, az + 0.05, 'under', 'yYzZ');
    m.box(0.05, 0.30, az - 0.16, 0.33, 0.52, az + 0.14, 'under', 'xXyzZ');
  }
  m.box(-0.30, 0.31, -0.30, 0.20, 0.395, 0.10, 'under', 'xXyzZ');
  m.box(-0.55, 0.44, 1.64, 0.55, 0.575, 1.70, 'under', 'xXyZ');
  m.box(-0.05, 0.42, 1.70, 0.05, 0.52, 1.80, 'dark', 'xXyYZ');                          // pintle hook
  for (const s of [-1, 1]) m.box(Math.min(s * 0.62, s * 0.82), 0.22, 1.60, Math.max(s * 0.62, s * 0.82), 0.575, 1.612, 'black', 'xXyzZ');
  return m;
}

// ------------------------------------------------------------------ wheel (axis along X, outer face +X)
function buildWheel() {
  const m = { P: [], N: [], U: [] }, SEG = 12;
  const push = (p, n, u) => { m.P.push(...p); m.N.push(...n); m.U.push(...u); };
  const faceUV = (y, z) => [(16 + (z / WR) * 15.5) / 64, (16 + (y / WR) * 15.5) / 32];
  const h = TW / 2, ang = (i) => (i / SEG) * Math.PI * 2;
  for (let i = 0; i < SEG; i++) {
    const a0 = ang(i), a1 = ang(i + 1);
    const p = (a, x) => [x, Math.sin(a) * WR, Math.cos(a) * WR], n = (a) => [0, Math.sin(a), Math.cos(a)];
    // tread (smooth normals), the 32 px tread tile repeats once per segment
    const q = [[p(a0, -h), n(a0), [32.5 / 64, 0.5 / 32]], [p(a1, -h), n(a1), [63.5 / 64, 0.5 / 32]], [p(a1, h), n(a1), [63.5 / 64, 31.5 / 32]], [p(a0, h), n(a0), [32.5 / 64, 31.5 / 32]]];
    for (const k of [0, 2, 1, 0, 3, 2]) push(...q[k]);
    // sidewalls (fans)
    for (const s of [-1, 1]) {
      const c = [s * h, 0, 0], A = p(a0, s * h), B = p(a1, s * h), nn = [s, 0, 0];
      const tri = s > 0 ? [c, B, A] : [c, A, B];
      for (const v of tri) push(v, nn, faceUV(v[1], v[2]));
    }
  }
  // portal reduction hub cap on the outer face (8-sided boss)
  const HS = 8, hr = 0.11, hx0 = h, hx1 = h + 0.05;
  for (let i = 0; i < HS; i++) {
    const a0 = (i / HS) * Math.PI * 2, a1 = ((i + 1) / HS) * Math.PI * 2;
    const P0 = (a, x) => [x, Math.sin(a) * hr, Math.cos(a) * hr], n0 = [0, Math.sin((a0 + a1) / 2), Math.cos((a0 + a1) / 2)];
    const uvR = faceUV(0, 0.14);
    for (const v of [P0(a0, hx0), P0(a1, hx1), P0(a1, hx0), P0(a0, hx0), P0(a0, hx1), P0(a1, hx1)]) push(v, n0, uvR);
    for (const v of [[hx1, 0, 0], P0(a1, hx1), P0(a0, hx1)]) push(v, [1, 0, 0], faceUV(v[1] * 0.9, v[2] * 0.9));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(m.N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(m.U, 2));
  g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------ public factory
const GUESSES = [
  'heights scaled from photos (+/- 3 cm): sill 0.40, wing tops 1.10-1.15, bonnet 1.30-1.35, belt 1.22, door frames 1.90, roof 2.03 m',
  'windscreen rake (17 cm over the frame height) and arch outlines traced from one side photo',
  'grille drawn as the post-1985 mesh grille with three slots; early 469s differ in detail',
  'headlamp / indicator / tail-lamp sizes scaled from photos, not from parts drawings',
  'spare wheel offset 0.23 m to the right on the rear door, from one rear photo',
  'canvas straps, rear window size and hem buckles',
  'tyre tread pattern (not a specific tyre)',
  'paint and canvas tints (army khaki, pale civilian)',
  'no number plates painted (plate mounts only)',
];
const cache = new Map();
export function createUAZ469(opts = {}) {
  const base = PRESETS[opts.preset || 'army'] || PRESETS.army;
  const pal = { paint: opts.paint || base.paint, canvas: opts.canvas || base.canvas, glass: opts.glass || base.glass,
    rim: opts.rim || base.rim, frame: opts.frame || base.frame };
  const key = JSON.stringify(pal);
  if (!cache.has(key)) {
    cache.set(key, {
      body: buildBody().geometry(), wheel: buildWheel(),
      bodyMat: new THREE.MeshLambertMaterial({ map: paintAtlas(pal) }),
      wheelMat: new THREE.MeshLambertMaterial({ map: paintWheel(pal) }),
    });
  }
  const C = cache.get(key);

  const root = new THREE.Group();
  root.name = 'UAZ-469';
  const inner = new THREE.Group();
  inner.position.z = -Z0;                         // origin at mid-length
  root.add(inner);

  const body = new THREE.Mesh(C.body, C.bodyMat);
  body.name = 'body'; body.castShadow = body.receiveShadow = true;
  inner.add(body);

  const wheels = [];
  const addWheel = (x, y, z, outward, steer, name) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, z); pivot.name = name;
    const face = new THREE.Group(); face.rotation.y = outward > 0 ? 0 : Math.PI;   // hub boss faces outward
    const mesh = new THREE.Mesh(C.wheel, C.wheelMat); mesh.castShadow = true; mesh.name = name + '-tyre';
    face.add(mesh); pivot.add(face); inner.add(pivot);
    wheels.push({ pivot, mesh, steer, spin: outward > 0 ? 1 : -1 });
  };
  addWheel(-WX, WR, UAZ469.frontAxleZ, -1, true, 'wheel_FL');
  addWheel(WX, WR, UAZ469.frontAxleZ, 1, true, 'wheel_FR');
  addWheel(-WX, WR, UAZ469.rearAxleZ, -1, false, 'wheel_RL');
  addWheel(WX, WR, UAZ469.rearAxleZ, 1, false, 'wheel_RR');

  // spare wheel on the rear door, hub facing backwards
  const spare = new THREE.Mesh(C.wheel, C.wheelMat);
  spare.name = 'spare'; spare.castShadow = true;
  spare.position.set(0.23, 1.03, S.tubEnd + 0.03 + TW / 2); spare.rotation.y = -Math.PI / 2;   // offset right, as on the real door
  inner.add(spare);

  const tris = C.body.attributes.position.count / 3 + 5 * (C.wheel.attributes.position.count / 3);
  root.userData = {
    kind: 'vehicle', model: 'UAZ-469', slug: 'uaz-469', variant: opts.preset || 'army', triangles: tris,
    dims: { length: UAZ469.length, width: UAZ469.width, height: UAZ469.height, wheelbase: UAZ469.wheelbase },
    dimensions: { ...UAZ469 },
    // shared vehicle convention: pivot at the hub (steer about Y), `spin` = tyre mesh (roll about its X)
    wheels: wheels.map((w) => ({ object: w.pivot, spin: w.mesh, radius: WR, front: w.steer })),
    guesses: GUESSES,
    // distance: metres rolled (forward positive). steer: radians, positive turns left.
    setWheelState({ distance = 0, steer = 0 } = {}) {
      for (const w of wheels) {
        w.mesh.rotation.x = -(distance / WR) * w.spin;
        w.pivot.rotation.y = w.steer ? steer : 0;
      }
    },
  };
  return root;
}

export default createUAZ469;
