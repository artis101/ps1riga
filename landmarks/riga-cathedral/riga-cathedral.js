// Riga Cathedral (Rīgas Doms) — PS1-style low-poly landmark for 1990s Old Riga.
//
// Usage:
//   import * as THREE from 'three';
//   import { createRigaCathedral } from './riga-cathedral.js';
//   const doms = createRigaCathedral();
//   doms.position.fromArray(doms.userData.mapPosition);   // no extra rotation
//   scene.add(doms);
//
// Conventions (same as the other landmark modules): meters, +Y up,
// north = -Z, east = +X. Origin = the landmark's center_xy_m in
// riga-map/landmarks.json, and the group is already rotated to true north,
// so it drops onto the map with position (x, 0, -y) only.
//
// Internally the church is modelled in an axis frame (+X from the west tower
// to the east apse, -Z = north side) and an inner group turns it by the real
// axis angle (~11° off east: the apse end sits slightly south).
//
// Massing follows the OSM building:part heights published by the map thread
// (tower 61 m, spire octagon 79 m + 10 m needle, nave 35 m, aisles 21 m,
// transept 23 m, west block 23 m, north porch 18 m). Everything OSM does not
// give (eave heights, openings, spire profile, details) is a guess from memory
// of the building and is marked GUESS. See README.md.
//
// All textures are generated procedurally at runtime (no external assets).
// Geometry is merged into one mesh per material (14 draw calls, ~4.6k tris).
//
// The cloister and museum ranges to the south are separate buildings in the
// map data, so they are not part of this model.

import * as THREE from 'three';

export const RIGA_CATHEDRAL_MAP = {
  slug: 'riga-cathedral',
  center_xy_m: [-211.1, 38.4],
  long_axis_angle_deg_ccw_from_east: 168.9,
};
const AXIS_ROT = THREE.MathUtils.degToRad(RIGA_CATHEDRAL_MAP.long_axis_angle_deg_ccw_from_east - 180);

// Convenience: same as position.fromArray(userData.mapPosition).
export function placeOnMap(obj) {
  obj.position.fromArray(obj.userData.mapPosition);
  return obj;
}

// OSM outline in the axis frame (x, z), from riga-map/landmarks.json.
const OUTLINE = [[-17.8, 22.0], [16.3, 21.9], [18.1, 19.7], [30.3, 19.5], [30.6, 15.6], [31.5, 14.7], [32.2, 13.0],
  [32.0, 11.3], [43.9, 10.7], [43.8, 10.4], [43.1, 10.3], [43.1, 6.3], [43.9, 6.4], [44.0, 4.9], [46.2, 4.1], [47.9, 1.8],
  [48.4, -0.6], [47.6, -3.6], [45.9, -5.3], [43.9, -6.3], [43.9, -8.1], [30.5, -8.1], [30.5, -10.2], [31.7, -11.3],
  [32.2, -13.9], [31.7, -15.3], [30.5, -16.6], [30.5, -20.7], [-2.8, -20.3], [-2.7, -21.3], [-10.9, -21.0], [-11.0, -22.6],
  [-25.2, -22.6], [-25.2, -19.5], [-39.0, -19.4], [-38.9, 18.9], [-23.8, 18.5]];

// ---------------------------------------------------------------------------
// Dimensions (meters, local space). Plan extents come from OSM; heights from
// OSM where given, otherwise GUESS.
// ---------------------------------------------------------------------------
const D = {
  tower: { x0: -39, x1: -24.7, z0: -7.9, z1: 6.8, stages: [24, 42, 58], top: 61 }, // OSM 61 m; stages GUESS
  spireTop: 90,                                   // OSM 79 m octagon + 10 m needle; 90 m incl. weathercock
  west: { x0: -39, x1: -24.7, zN: -19.5, zS: 18.9, eave: 14, ridge: 23 },   // OSM 23 m; eave GUESS
  nave: { x0: -24.7, x1: 30.5, z0: -8.1, z1: 6.7, eave: 22, ridge: 35 },     // OSM 35 m; eave GUESS
  aisle: { x0: -24.7, x1: 16, zN: -20.3, zS: 21.5, eave: 12, top: 20 },      // OSM 21 m; eave GUESS
  transept: { x0: 16, x1: 30.5, zN: -20.7, zS: 19.6, eave: 14, ridge: 23 },  // OSM 23 m; eave GUESS
  choir: { x0: 30.5, x1: 43.9, z0: -8.1, z1: 7.3, eave: 15, ridge: 25 },     // OSM height unreliable; GUESS
  apse: { pts: [[43.9, 4.9], [46.9, 3.3], [48.4, -0.6], [46.8, -4.6], [43.9, -6.3]], eave: 11, apex: 17 },
  sacristy: { x0: 30.5, x1: 43.7, z0: 7.3, z1: 11.0, eave: 5.5, top: 8.5 },   // x1 20 cm short of the choir's east wall so the two faces do not share a plane
  porch: { x0: -12.4, x1: -2.4, z0: -21.3, z1: -11.1, eave: 11, ridge: 18 },  // OSM 18 m
  annex: { x0: -25.2, x1: -12.4, z0: -22.6, z1: -20.3, eave: 7, top: 11 },   // OSM 11 m
  turrets: [[31.3, -13.5], [31.3, 12.8]],                                      // OSM 12 m corner pieces
};

// ---------------------------------------------------------------------------
// Seeded RNG + procedural textures
// ---------------------------------------------------------------------------
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

const rgb = (r, g, b) => `rgb(${r | 0},${g | 0},${b | 0})`;

function noiseFill(ctx, w, h, base, amt, r, px = 1) {
  for (let y = 0; y < h; y += px) for (let x = 0; x < w; x += px) {
    const n = (r() - 0.5) * amt;
    ctx.fillStyle = rgb(base[0] + n, base[1] + n, base[2] + n);
    ctx.fillRect(x, y, px, px);
  }
}

const TEX = {
  // Weathered Baltic brick-gothic red brick. 64px = 2 m.
  brick(r) {
    const c = makeCanvas(64, 64), x = c.getContext('2d');
    x.fillStyle = rgb(150, 128, 112); x.fillRect(0, 0, 64, 64); // mortar
    for (let row = 0; row < 16; row++) {
      const off = (row % 2) * 8;
      for (let col = -1; col < 4; col++) {
        const k = 0.82 + r() * 0.3, dark = r() < 0.12 ? 0.7 : 1;
        const b = [128 * k * dark, 54 * k * dark, 38 * k * dark];
        const bx = col * 16 + off;
        x.fillStyle = rgb(...b); x.fillRect(bx + 1, row * 4 + 1, 15, 3);
        for (let i = 0; i < 3; i++) {
          const n = (r() - 0.5) * 22;
          x.fillStyle = rgb(b[0] + n, b[1] + n, b[2] + n);
          x.fillRect(bx + 1 + ((r() * 14) | 0), row * 4 + 1 + ((r() * 3) | 0), 2, 1);
        }
      }
    }
    return c;
  },
  // Lime plaster / whitewash, slightly ochre and grimy.
  plaster(r) {
    const c = makeCanvas(32, 32), x = c.getContext('2d');
    noiseFill(x, 32, 32, [214, 204, 180], 22, r, 2);
    for (let i = 0; i < 6; i++) {
      x.fillStyle = 'rgba(90,80,60,0.10)';
      x.fillRect((r() * 32) | 0, 0, 1 + ((r() * 2) | 0), 32);
    }
    return c;
  },
  // Verdigris copper, standing seams. 32px = 2 m.
  copper(r, base = [92, 150, 126]) {
    const c = makeCanvas(32, 32), x = c.getContext('2d');
    noiseFill(x, 32, 32, base, 26, r, 2);
    for (let i = 0; i < 32; i += 8) {
      x.fillStyle = rgb(base[0] * 0.7, base[1] * 0.7, base[2] * 0.7);
      x.fillRect(i, 0, 1, 32);
      x.fillStyle = rgb(base[0] * 1.15, base[1] * 1.12, base[2] * 1.1);
      x.fillRect(i + 1, 0, 1, 32);
    }
    for (let i = 0; i < 5; i++) { // dark streaks
      x.fillStyle = 'rgba(30,50,40,0.25)';
      x.fillRect((r() * 32) | 0, (r() * 16) | 0, 1, 10 + ((r() * 16) | 0));
    }
    return c;
  },
  // Dolomite / limestone ashlar trim.
  stone(r) {
    const c = makeCanvas(32, 32), x = c.getContext('2d');
    noiseFill(x, 32, 32, [182, 176, 160], 20, r, 2);
    x.fillStyle = rgb(130, 124, 112);
    for (let y = 0; y < 32; y += 8) x.fillRect(0, y, 32, 1);
    for (let y = 0; y < 32; y += 8) x.fillRect(((y / 8) % 2) * 16 + 4, y, 1, 8);
    return c;
  },
  gold(r) {
    const c = makeCanvas(16, 16), x = c.getContext('2d');
    noiseFill(x, 16, 16, [206, 166, 70], 40, r, 2);
    return c;
  },
  dark(r) {
    const c = makeCanvas(16, 16), x = c.getContext('2d');
    noiseFill(x, 16, 16, [34, 30, 30], 10, r, 2);
    return c;
  },
  // Pointed lancet window with lead lines, transparent outside the arch.
  lancet(r) {
    const W = 32, H = 96, c = makeCanvas(W, H), x = c.getContext('2d');
    const arch = (inset) => {
      x.beginPath();
      const L = inset, R = W - inset, top = inset + 2, spring = W * 0.55 + inset;
      x.moveTo(L, H);
      x.lineTo(L, spring);
      x.quadraticCurveTo(L, top + 2, W / 2, top);
      x.quadraticCurveTo(R, top + 2, R, spring);
      x.lineTo(R, H);
      x.closePath();
    };
    arch(0); x.fillStyle = rgb(168, 160, 146); x.fill();       // stone/plaster splay
    arch(3); x.fillStyle = rgb(52, 60, 74); x.fill();          // glass
    x.save(); arch(3); x.clip();
    for (let y = 0; y < H; y += 6) { // leaded quarries
      for (let xx = 3; xx < W - 3; xx += 4) {
        const n = (r() - 0.5) * 30;
        x.fillStyle = rgb(60 + n, 72 + n, 90 + n * 1.2);
        x.fillRect(xx, y, 3, 5);
      }
    }
    x.fillStyle = rgb(150, 142, 128); x.fillRect(W / 2 - 1, 0, 2, H); // mullion
    x.fillStyle = rgb(40, 40, 44);
    for (let y = 20; y < H; y += 22) x.fillRect(3, y, W - 6, 1);      // saddle bars
    x.restore();
    return c;
  },
  // Whitewashed blind niche (typical Baltic brick gothic decoration).
  blind(r) {
    const W = 16, H = 64, c = makeCanvas(W, H), x = c.getContext('2d');
    x.beginPath();
    x.moveTo(0, H); x.lineTo(0, 10); x.quadraticCurveTo(0, 1, W / 2, 0);
    x.quadraticCurveTo(W, 1, W, 10); x.lineTo(W, H); x.closePath();
    x.fillStyle = rgb(200, 192, 172); x.fill();
    x.save(); x.clip();
    for (let i = 0; i < 40; i++) {
      x.fillStyle = 'rgba(110,95,75,0.18)';
      x.fillRect((r() * W) | 0, (r() * H) | 0, 2, 2);
    }
    x.restore();
    return c;
  },
  // Belfry opening: round-headed, dark, with louvre boards.
  belfry(r) {
    const W = 32, H = 64, c = makeCanvas(W, H), x = c.getContext('2d');
    const shape = (i) => {
      x.beginPath();
      x.moveTo(i, H); x.lineTo(i, W / 2); x.arc(W / 2, W / 2, W / 2 - i, Math.PI, 0); x.lineTo(W - i, H);
      x.closePath();
    };
    shape(0); x.fillStyle = rgb(170, 162, 148); x.fill();
    shape(3); x.fillStyle = rgb(20, 18, 18); x.fill();
    x.fillStyle = rgb(70, 52, 40);
    for (let y = 18; y < H - 3; y += 5) x.fillRect(3, y, W - 6, 2);
    return c;
  },
  // Clock dial. GUESS: dark face with gilded ring/hands.
  clock() {
    const S = 64, c = makeCanvas(S, S), x = c.getContext('2d');
    x.beginPath(); x.arc(32, 32, 31, 0, Math.PI * 2); x.fillStyle = rgb(196, 160, 70); x.fill();
    x.beginPath(); x.arc(32, 32, 27, 0, Math.PI * 2); x.fillStyle = rgb(28, 34, 48); x.fill();
    x.fillStyle = rgb(214, 180, 90);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      x.fillRect(32 + Math.cos(a) * 22 - 2, 32 + Math.sin(a) * 22 - 2, 4, 4);
    }
    x.strokeStyle = rgb(214, 180, 90); x.lineWidth = 3;
    x.beginPath(); x.moveTo(32, 32); x.lineTo(32, 12); x.stroke();          // minute
    x.beginPath(); x.moveTo(32, 32); x.lineTo(44, 38); x.stroke();          // hour
    return c;
  },
  // Pointed portal with stepped orders and timber doors.
  portal(r) {
    const W = 64, H = 96, c = makeCanvas(W, H), x = c.getContext('2d');
    const arch = (i) => {
      x.beginPath();
      x.moveTo(i, H); x.lineTo(i, 40 + i * 0.6);
      x.quadraticCurveTo(i, i * 0.8 + 6, W / 2, i * 0.9 + 2);
      x.quadraticCurveTo(W - i, i * 0.8 + 6, W - i, 40 + i * 0.6);
      x.lineTo(W - i, H); x.closePath();
    };
    const cols = [[176, 168, 150], [122, 58, 40], [176, 168, 150], [110, 50, 36], [176, 168, 150]];
    cols.forEach((col, i) => { arch(i * 4); x.fillStyle = rgb(...col); x.fill(); });
    arch(20); x.fillStyle = rgb(62, 40, 28); x.fill();
    x.save(); arch(20); x.clip();
    for (let xx = 20; xx < W - 20; xx += 3) {
      const n = (r() - 0.5) * 18;
      x.fillStyle = rgb(70 + n, 46 + n, 30 + n); x.fillRect(xx, 0, 2, H);
    }
    x.fillStyle = rgb(30, 22, 16); x.fillRect(W / 2 - 1, 30, 2, H);
    x.fillStyle = rgb(40, 34, 30);
    for (let y = 50; y < H; y += 14) x.fillRect(20, y, W - 40, 2);
    x.restore();
    return c;
  },
  // "1727" date on the baroque east gable.
  date1727() {
    const c = makeCanvas(64, 16), x = c.getContext('2d');
    x.fillStyle = rgb(60, 50, 40);
    // Chunky pixel digits so it reads at PS1 resolution.
    const G = {
      1: ['010', '110', '010', '010', '111'],
      7: ['111', '001', '010', '010', '010'],
      2: ['110', '001', '010', '100', '111'],
    };
    [...'1727'].forEach((d, i) => G[d].forEach((row, yy) => [...row].forEach((v, xx) => {
      if (v === '1') x.fillRect(6 + i * 14 + xx * 3, 1 + yy * 3, 3, 3);
    })));
    return c;
  },
};

function texture(canvas, repeat = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.NearestFilter;
  // PS1 had no mipmaps; tiling textures get nearest-mip anyway to tame
  // distance shimmer on big walls. Decals stay pure nearest.
  t.minFilter = repeat ? THREE.NearestMipmapNearestFilter : THREE.NearestFilter;
  t.generateMipmaps = repeat;
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------------------
// Geometry builder: flat-shaded triangles, planar world-space UVs (meters),
// coarse tessellation of big faces (reduces affine texture warp in PS1 mode),
// baked vertex-colour "ambient occlusion" darkening near the ground.
// ---------------------------------------------------------------------------
class Builder {
  constructor(scales) {
    this.scales = scales;   // material key -> texture world size (m)
    this.buckets = {};
    this.maxEdge = 4;
  }
  bucket(k) {
    return this.buckets[k] || (this.buckets[k] = { p: [], n: [], uv: [], c: [] });
  }
  static sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  static cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  static dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  static norm(a) { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  static lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

  shade(p, n) {
    const y = Math.max(0, Math.min(1, p[1] / 6));
    let v = 0.62 + 0.38 * y * y * (3 - 2 * y);
    if (n[1] < -0.5) v *= 0.6;
    return v;
  }

  // Raw triangle. uvs optional (explicit decal UVs). hint = outward direction.
  tri(k, a, b, c, hint, uvs) {
    let n = Builder.norm(Builder.cross(Builder.sub(b, a), Builder.sub(c, a)));
    if (hint && Builder.dot(n, hint) < 0) {
      [b, c] = [c, b];
      if (uvs) uvs = [uvs[0], uvs[2], uvs[1]];
      n = [-n[0], -n[1], -n[2]];
    }
    const B = this.bucket(k);
    let u, v;
    if (!uvs) {
      u = Builder.cross([0, 1, 0], n);
      if (Math.hypot(...u) < 1e-3) u = [1, 0, 0];
      u = Builder.norm(u);
      v = Builder.cross(n, u);
    }
    const S = this.scales[k] || 2;
    [a, b, c].forEach((p, i) => {
      B.p.push(...p); B.n.push(...n);
      if (uvs) B.uv.push(...uvs[i]);
      else B.uv.push(Builder.dot(p, u) / S, Builder.dot(p, v) / S);
      const s = this.shade(p, n); B.c.push(s, s, s);
    });
  }

  // Triangle subdivided until edges <= maxEdge.
  triT(k, a, b, c, hint) {
    const e = Math.max(Math.hypot(...Builder.sub(a, b)), Math.hypot(...Builder.sub(b, c)), Math.hypot(...Builder.sub(c, a)));
    if (e <= this.maxEdge * 1.5) return this.tri(k, a, b, c, hint);
    const ab = Builder.lerp(a, b, 0.5), bc = Builder.lerp(b, c, 0.5), ca = Builder.lerp(c, a, 0.5);
    this.triT(k, a, ab, ca, hint); this.triT(k, ab, b, bc, hint);
    this.triT(k, ca, bc, c, hint); this.triT(k, ab, bc, ca, hint);
  }

  // Quad a-b-c-d (in order around the edge), tessellated into a grid.
  quad(k, a, b, c, d, hint) {
    const nx = Math.max(1, Math.ceil(Math.hypot(...Builder.sub(b, a)) / this.maxEdge));
    const ny = Math.max(1, Math.ceil(Math.hypot(...Builder.sub(d, a)) / this.maxEdge));
    const P = (i, j) => Builder.lerp(Builder.lerp(a, b, i / nx), Builder.lerp(d, c, i / nx), j / ny);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const p00 = P(i, j), p10 = P(i + 1, j), p11 = P(i + 1, j + 1), p01 = P(i, j + 1);
      this.tri(k, p00, p10, p11, hint); this.tri(k, p00, p11, p01, hint);
    }
  }

  // Axis-aligned box. opts.skip = array of 'top','bottom','+x','-x','+z','-z'.
  box(k, x0, x1, y0, y1, z0, z1, opts = {}) {
    const skip = new Set(opts.skip || ['bottom']);
    const tk = opts.topMat || k;
    if (!skip.has('-z')) this.quad(k, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
    if (!skip.has('+z')) this.quad(k, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
    if (!skip.has('-x')) this.quad(k, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    if (!skip.has('+x')) this.quad(k, [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0]);
    if (!skip.has('top')) this.quad(tk, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]);
    if (!skip.has('bottom')) this.quad(k, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
  }

  // Gable roof. axis 'x': ridge runs along X from a0..a1, cross section c0..c1 (z).
  // endMat: material for the triangular gable ends (null = none).
  gable(k, axis, a0, a1, c0, c1, yE, yR, { over = 0.4, endMat = null, ends = [true, true] } = {}) {
    const cm = (c0 + c1) / 2;
    const P = axis === 'x' ? (a, c, y) => [a, y, c] : (a, c, y) => [c, y, a];
    const h = axis === 'x' ? (dc, dy) => [0, dy, dc] : (dc, dy) => [dc, dy, 0];
    // eave overhang drops the eave line slightly
    const drop = over * (yR - yE) / ((c1 - c0) / 2);
    const A0 = a0 - (ends[0] ? over * 0.5 : 0), A1 = a1 + (ends[1] ? over * 0.5 : 0);
    this.quad(k, P(A0, c0 - over, yE - drop), P(A1, c0 - over, yE - drop), P(A1, cm, yR), P(A0, cm, yR), h(-1, 1));
    this.quad(k, P(A0, c1 + over, yE - drop), P(A1, c1 + over, yE - drop), P(A1, cm, yR), P(A0, cm, yR), h(1, 1));
    // soffit undersides (so roofs are not paper-thin from below)
    this.tri(k, P(A0, c0 - over, yE - drop), P(A1, c0 - over, yE - drop), P(A1, c0, yE), axis === 'x' ? [0, -1, 0] : [0, -1, 0]);
    this.tri(k, P(A0, c0 - over, yE - drop), P(A1, c0, yE), P(A0, c0, yE), [0, -1, 0]);
    this.tri(k, P(A0, c1 + over, yE - drop), P(A1, c1 + over, yE - drop), P(A1, c1, yE), [0, -1, 0]);
    this.tri(k, P(A0, c1 + over, yE - drop), P(A1, c1, yE), P(A0, c1, yE), [0, -1, 0]);
    if (endMat) {
      const dir = axis === 'x' ? [[-1, 0, 0], [1, 0, 0]] : [[0, 0, -1], [0, 0, 1]];
      [a0, a1].forEach((a, i) => {
        if (ends[i]) this.triT(endMat, P(a, c0, yE), P(a, c1, yE), P(a, cm, yR), dir[i]);
      });
    }
  }

  // Shed (lean-to) roof sloping across Z: high edge at zHi (y=yHi), low edge at zLo (y=yLo).
  shed(k, x0, x1, zHi, zLo, yHi, yLo, { over = 0.4, endMat = null, ends = [true, true] } = {}) {
    const s = Math.sign(zLo - zHi);
    const drop = over * (yHi - yLo) / Math.abs(zLo - zHi);
    const zL = zLo + s * over;
    this.quad(k, [x0, yHi, zHi], [x1, yHi, zHi], [x1, yLo - drop, zL], [x0, yLo - drop, zL], [0, 1, s]);
    this.quad(k, [x0, yLo, zLo], [x1, yLo, zLo], [x1, yLo - drop, zL], [x0, yLo - drop, zL], [0, -1, 0]);
    if (endMat) [x0, x1].forEach((x, i) => {
      if (ends[i]) this.triT(endMat, [x, yLo, zLo], [x, yHi, zLo], [x, yHi, zHi], [i ? 1 : -1, 0, 0]);
    });
  }

  // Lathe around vertical axis at (cx,cz) with `segs` flat facets.
  // profile: [[r, y], ...] bottom->top. Facet faces line up with axes when phase = PI/segs.
  lathe(k, cx, cz, profile, segs = 8, phase = Math.PI / 8, { capBottom = false } = {}) {
    for (let j = 0; j < profile.length - 1; j++) {
      const [r0, y0] = profile[j], [r1, y1] = profile[j + 1];
      for (let i = 0; i < segs; i++) {
        const a0 = phase + (i / segs) * Math.PI * 2, a1 = phase + ((i + 1) / segs) * Math.PI * 2;
        const am = (a0 + a1) / 2;
        const p = (r, y, a) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
        const hint = [Math.cos(am), (r0 - r1) / Math.max(1e-3, Math.abs(y1 - y0) + Math.abs(r0 - r1)), Math.sin(am)];
        if (r0 < 1e-4) this.tri(k, p(0, y0, a0), p(r1, y1, a0), p(r1, y1, a1), hint);
        else if (r1 < 1e-4) this.tri(k, p(r0, y0, a0), p(r0, y0, a1), p(0, y1, a0), hint);
        else {
          this.tri(k, p(r0, y0, a0), p(r0, y0, a1), p(r1, y1, a1), hint);
          this.tri(k, p(r0, y0, a0), p(r1, y1, a1), p(r1, y1, a0), hint);
        }
      }
    }
    if (capBottom) {
      const [r0, y0] = profile[0];
      for (let i = 0; i < segs; i++) {
        const a0 = phase + (i / segs) * Math.PI * 2, a1 = phase + ((i + 1) / segs) * Math.PI * 2;
        this.tri(k, [cx, y0, cz], [cx + Math.cos(a0) * r0, y0, cz + Math.sin(a0) * r0],
          [cx + Math.cos(a1) * r0, y0, cz + Math.sin(a1) * r0], [0, -1, 0]);
      }
    }
  }

  // Extrude a 2D polygon (local x,y) between local z0..z1, mapped by T(x,y,z)->world.
  extrude(k, pts, z0, z1, T, sideMat = k) {
    let poly = pts.map(([x, y]) => new THREE.Vector2(x, y));
    if (THREE.ShapeUtils.isClockWise(poly)) poly = poly.reverse();
    const tris = THREE.ShapeUtils.triangulateShape(poly, []);
    const W = (x, y, z) => T(x, y, z);
    const dirOf = (x, y, z, dx, dy, dz) => Builder.sub(W(x + dx, y + dy, z + dz), W(x, y, z));
    for (const [i, j, l] of tris) {
      const A = poly[i], B = poly[j], C = poly[l];
      this.tri(k, W(A.x, A.y, z1), W(B.x, B.y, z1), W(C.x, C.y, z1), dirOf(A.x, A.y, z1, 0, 0, 1));
      this.tri(k, W(A.x, A.y, z0), W(B.x, B.y, z0), W(C.x, C.y, z0), dirOf(A.x, A.y, z0, 0, 0, -1));
    }
    for (let i = 0; i < poly.length; i++) {
      const A = poly[i], B = poly[(i + 1) % poly.length];
      const ox = B.y - A.y, oy = -(B.x - A.x);
      this.quad(sideMat, W(A.x, A.y, z0), W(B.x, B.y, z0), W(B.x, B.y, z1), W(A.x, A.y, z1),
        dirOf((A.x + B.x) / 2, (A.y + B.y) / 2, (z0 + z1) / 2, ox, oy, 0));
    }
  }

  // Flat decal quad on a vertical wall. n = horizontal outward normal [nx, 0, nz].
  decal(k, c, n, w, h, off = 0.05) {
    const r = Builder.norm(Builder.cross([0, 1, 0], n));
    const o = [c[0] + n[0] * off, c[1], c[2] + n[2] * off];
    const P = (sx, sy) => [o[0] + r[0] * sx * w / 2, o[1] + sy * h / 2, o[2] + r[2] * sx * w / 2];
    const a = P(-1, -1), b = P(1, -1), cc = P(1, 1), d = P(-1, 1);
    this.tri(k, a, b, cc, n, [[0, 0], [1, 0], [1, 1]]);
    this.tri(k, a, cc, d, n, [[0, 0], [1, 1], [0, 1]]);
  }

  build(materials) {
    const group = new THREE.Group();
    for (const [k, B] of Object.entries(this.buckets)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 3));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, materials[k]);
      m.name = `RigaCathedral_${k}`;
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    }
    return group;
  }
}

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------------
export function createRigaCathedral(options = {}) {
  const { seed = 1211 } = options;
  const r = rng(seed);

  // material key -> [canvas, world size (m), alphaTest?]
  const defs = {
    brick: [TEX.brick(r), 2],
    brickOld: [TEX.brick(rng(seed + 1)), 2],
    plaster: [TEX.plaster(r), 2],
    copper: [TEX.copper(r), 2],
    roof: [TEX.copper(r, [74, 118, 98]), 2.5],   // older, darker nave roof copper
    stone: [TEX.stone(r), 2],
    gold: [TEX.gold(r), 1],
    dark: [TEX.dark(r), 1],
    lancet: [TEX.lancet(r), 1, 0.5],
    blind: [TEX.blind(r), 1, 0.5],
    belfry: [TEX.belfry(r), 1, 0.5],
    clock: [TEX.clock(), 1, 0.5],
    portal: [TEX.portal(r), 1, 0.5],
    date: [TEX.date1727(), 1, 0.5],
  };
  const materials = {}, scales = {};
  for (const [k, [canvas, size, alpha]] of Object.entries(defs)) {
    scales[k] = size;
    materials[k] = new THREE.MeshLambertMaterial({
      map: texture(canvas, !alpha),
      vertexColors: true,
      alphaTest: alpha || 0,
      side: alpha ? THREE.DoubleSide : THREE.FrontSide,
      name: `RigaCathedral_${k}`,
    });
  }

  const b = new Builder(scales);
  const NZ = [0, 0, -1], SZ = [0, 0, 1], WX = [-1, 0, 0], EX = [1, 0, 0];
  const zOut = (s, zN, zS) => (s < 0 ? zN : zS);
  // thin slab hugging a wall plane on side s (plinths)
  const plinth = (x0, x1, s, z, h = 0.9) =>
    b.box('stone', x0 + 0.02, x1 - 0.02, 0, h, s < 0 ? z - 0.3 : z - 0.01, s < 0 ? z + 0.01 : z + 0.3, { skip: ['bottom', s < 0 ? '+z' : '-z'] });   // ends 2 cm short, so an end face never lies in the plane of the cross wall it meets
  const buttress = (x, s, z, h, depth = 1.6, w = 1.4) => {
    const z0 = s < 0 ? z - depth : z, z1 = s < 0 ? z : z + depth;
    b.box('brickOld', x - w / 2, x + w / 2, 0, h, z0, z1, { topMat: 'copper' });
    b.box('brickOld', x - w / 2, x + w / 2, 0, 3.5, s < 0 ? z0 - 0.5 : z0, s < 0 ? z1 : z1 + 0.5, { topMat: 'stone' });
  };

  // ---------------- West tower (brick shaft) ----------------
  const T = D.tower;
  const tcx = (T.x0 + T.x1) / 2, tcz = (T.z0 + T.z1) / 2;
  {
    const { x0, x1, z0, z1 } = T;
    const [s1, s2, s3] = T.stages;
    b.box('stone', x0 - 0.4, x1, 0, 1.2, z0, z1, { skip: ['bottom', '+x', '-z', '+z'] });
    b.box('brickOld', x0, x1, 1.2, s1, z0, z1, { skip: ['bottom', '+x', 'top'] });
    b.box('brick', x0 + 0.3, x1 - 0.3, s1, s2, z0 + 0.3, z1 - 0.3, { skip: ['bottom', 'top'] });
    b.box('brick', x0 + 0.5, x1 - 0.5, s2, s3, z0 + 0.5, z1 - 0.5, { skip: ['bottom'], topMat: 'copper' });
    for (const [y, i] of [[s1, 0], [s2, 0.3], [s3 - 0.6, 0.5]]) {
      b.box('stone', x0 + i - 0.3, x1 - i + 0.3, y - 0.35, y + 0.25, z0 + i - 0.3, z1 - i + 0.3);
    }
    // west front corner buttresses
    for (const z of [z0, z1]) b.box('brickOld', x0 - 1.4, x0 + 0.01, 0, s1 - 3, z - 0.8, z + 0.8, { topMat: 'copper' });
    b.decal('portal', [x0 - 0.4, 3.9, tcz], WX, 4.4, 6.6);        // west portal — GUESS
    b.decal('lancet', [x0, 13.5, tcz], WX, 2.8, 8);
    const facesOf = (i) => [
      { n: WX, at: (t, y) => [x0 + i, y, tcz + t] },
      { n: EX, at: (t, y) => [x1 - i, y, tcz - t] },
      { n: NZ, at: (t, y) => [tcx + t, y, z0 + i] },
      { n: SZ, at: (t, y) => [tcx - t, y, z1 - i] },
    ];
    // stage 2: whitewashed blind arcade
    for (const f of facesOf(0.3)) for (let i = -2; i <= 2; i++) b.decal('blind', f.at(i * 2.4, s1 + 9), f.n, 1.4, 12);
    // stage 3: belfry, two openings per face
    for (const f of facesOf(0.5)) for (const t of [-2.6, 2.6]) b.decal('belfry', f.at(t, s2 + 7.5), f.n, 2.4, 8);
  }

  // ---------------- Baroque spire (1776), copper over timber ----------------
  {
    const cx = tcx, cz = tcz;
    const L = (k, prof, segs = 8, ph = Math.PI / 8, o) => b.lathe(k, cx, cz, prof, segs, ph, o);
    const sy = T.top - 2.4;              // just above the brick cornice
    // octagonal skirt from the square top, then drum with 4 clock faces
    L('copper', [[7.0, sy], [4.6, sy + 2.4]]);
    L('copper', [[4.6, sy + 2.4], [4.6, sy + 6.0]]);
    const ap = 4.6 * Math.cos(Math.PI / 8);
    for (const n of [WX, EX, NZ, SZ]) b.decal('clock', [cx + n[0] * ap, sy + 4.2, cz + n[2] * ap], n, 2.6, 2.6, 0.06);
    L('stone', [[4.9, sy + 6.0], [4.9, sy + 6.4]], 8, Math.PI / 8, { capBottom: true });
    // first bell-shaped cupola (top of the OSM 79 m octagon sits around the second lantern)
    const c1 = sy + 6.4;
    L('copper', [[4.7, c1], [4.8, c1 + 0.6], [4.5, c1 + 1.7], [3.8, c1 + 2.9], [2.9, c1 + 3.9], [2.2, c1 + 4.6], [2.0, c1 + 5.0]]);
    // gallery 1: open lantern of 8 posts around a dark core
    const g1 = c1 + 5.0;
    L('stone', [[2.6, g1], [2.6, g1 + 0.25]], 8, Math.PI / 8, { capBottom: true });
    L('dark', [[1.0, g1 + 0.25], [1.0, g1 + 3.8]]);
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i / 8) * Math.PI * 2;
      b.lathe('copper', cx + Math.cos(a) * 1.95, cz + Math.sin(a) * 1.95, [[0.24, g1 + 0.25], [0.2, g1 + 3.8]], 4, Math.PI / 4);
    }
    L('copper', [[2.55, g1 + 0.25], [2.55, g1 + 0.9], [2.45, g1 + 0.9]]);              // railing
    L('copper', [[2.35, g1 + 3.6], [2.6, g1 + 3.95], [2.3, g1 + 4.2]], 8, Math.PI / 8, { capBottom: true });
    // second cupola
    const c2 = g1 + 4.2;
    L('copper', [[2.3, c2], [2.3, c2 + 0.5], [1.95, c2 + 1.3], [1.4, c2 + 2.2], [1.0, c2 + 2.8], [0.9, c2 + 3.1]]);
    // gallery 2: small lantern
    const g2 = c2 + 3.1;
    L('dark', [[0.45, g2], [0.45, g2 + 2.4]]);
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i / 8) * Math.PI * 2;
      b.lathe('copper', cx + Math.cos(a) * 0.9, cz + Math.sin(a) * 0.9, [[0.13, g2], [0.12, g2 + 2.4]], 4, Math.PI / 4);
    }
    L('copper', [[1.0, g2 + 2.2], [1.2, g2 + 2.5], [1.0, g2 + 2.7]], 8, Math.PI / 8, { capBottom: true });
    // little third bulb + needle, orb and weathercock up to ~90 m
    const c3 = g2 + 2.7;
    const needleTop = D.spireTop - 2.6;
    L('copper', [[1.0, c3], [0.9, c3 + 0.6], [0.55, c3 + 1.4], [0.28, c3 + 2.2], [0.2, c3 + 4.5], [0.09, needleTop - 0.4], [0, needleTop]]);
    const oy = needleTop - 0.5;
    b.lathe('gold', cx, cz, [[0.0, oy - 0.42], [0.3, oy - 0.3], [0.42, oy], [0.3, oy + 0.3], [0.0, oy + 0.42]], 6);
    const ry = oy + 0.6;
    b.lathe('gold', cx, cz, [[0.05, oy + 0.4], [0.05, ry + 0.3]], 4);
    const rooster = [
      [-0.95, 0.35], [-0.8, 1.5], [-0.55, 1.15], [-0.45, 1.55], [-0.2, 1.0], [0.15, 0.85], [0.3, 1.35], [0.28, 1.65],
      [0.45, 1.85], [0.55, 1.75], [0.62, 1.9], [0.72, 1.72], [0.9, 1.58], [0.66, 1.42], [0.62, 1.1], [0.48, 0.62],
      [0.22, 0.25], [0.08, 0.15], [0.08, -0.05], [-0.08, -0.05], [-0.12, 0.15], [-0.55, 0.2],
    ];
    b.extrude('gold', rooster, -0.06, 0.06, (x, y, z) => [cx + x, ry + y, cz + z]);
  }

  // ---------------- West block flanking the tower ----------------
  {
    const W = D.west;
    for (const s of [-1, 1]) {
      const zIn = s < 0 ? T.z0 : T.z1, zO = zOut(s, W.zN, W.zS);
      const za = Math.min(zIn, zO), zb = Math.max(zIn, zO);
      b.box('brickOld', W.x0, W.x1, 0, W.eave, za, zb, { skip: ['bottom', 'top', '+x', s < 0 ? '+z' : '-z'] });
      plinth(W.x0, W.x1, s, zO);
      b.gable('roof', 'x', W.x0, W.x1, za, zb, W.eave, W.ridge, { over: 0.4, endMat: 'brick', ends: [true, true] });
      const zm = (za + zb) / 2;
      b.decal('lancet', [W.x0, 6.5, zm], WX, 3.0, 8.5);
      for (const t of [-2.5, 0, 2.5]) b.decal('blind', [W.x0 - 0.05, W.eave + 3.4 - Math.abs(t) * 0.8, zm + t], WX, 1.2, 4.2 - Math.abs(t) * 0.8);
      b.decal('lancet', [(W.x0 + W.x1) / 2, 6.5, zO], [0, 0, s], 3.0, 8.5);
      buttress(W.x0 + 0.7, s, zO, W.eave - 2);
    }
  }

  // ---------------- Nave, aisles ----------------
  {
    const N = D.nave, A = D.aisle;
    const half = (N.z1 - N.z0) / 2, zc = (N.z0 + N.z1) / 2;
    for (const s of [-1, 1]) {
      const zw = s < 0 ? N.z0 : N.z1;
      b.quad('brick', [N.x0, A.top - 0.6, zw], [N.x1, A.top - 0.6, zw], [N.x1, N.eave, zw], [N.x0, N.eave, zw], [0, 0, s]);
    }
    b.gable('roof', 'x', N.x0, N.x1, N.z0, N.z1, N.eave, N.ridge, { over: 0.5, ends: [false, true] });

    for (const s of [-1, 1]) {
      const zO = zOut(s, A.zN, A.zS), zIn = s < 0 ? N.z0 : N.z1;
      b.quad('brickOld', [A.x0, 0, zO], [A.x1, 0, zO], [A.x1, A.eave, zO], [A.x0, A.eave, zO], [0, 0, s]);
      plinth(A.x0, A.x1, s, zO);
      b.shed('roof', A.x0, A.x1, zIn, zO, A.top, A.eave, { over: 0.5, ends: [false, false] });
      const bays = 5, bw = (A.x1 - A.x0) / bays;
      for (let i = 0; i < bays; i++) {
        const bx = A.x0 + i * bw, mx = bx + bw / 2;
        if (i > 0) buttress(bx, s, zO, A.eave - 1.2);
        const blocked = s < 0 && ((mx > D.porch.x0 - 1 && mx < D.porch.x1 + 1) || (mx > D.annex.x0 && mx < D.annex.x1));
        if (!blocked) b.decal('lancet', [mx, 6, zO], [0, 0, s], 3.4, 8.6);
      }
    }
  }

  // ---------------- North porch (main portal toward Doma laukums) ----------------
  {
    const P = D.porch;
    b.box('brick', P.x0, P.x1, 0, P.eave, P.z0, D.aisle.zN + 0.05, { skip: ['bottom', '+z', 'top'] });
    plinth(P.x0, P.x1, -1, P.z0);
    b.gable('roof', 'z', P.z0, P.z1, P.x0, P.x1, P.eave, P.ridge, { over: 0.3, ends: [false, false] });
    const hw = (P.x1 - P.x0) / 2, gh = P.ridge - P.eave, xm = (P.x0 + P.x1) / 2;
    // pinnacled brick-gothic gable front — GUESS profile
    const front = [[-hw - 0.4, 0], [hw + 0.4, 0], [hw + 0.4, gh * 0.35], [hw - 0.4, gh * 0.35], [hw * 0.55, gh * 0.62],
      [hw * 0.55 + 0.5, gh * 0.62], [hw * 0.2, gh + 0.2], [0.45, gh + 0.2], [0, gh + 1.6], [-0.45, gh + 0.2], [-hw * 0.2, gh + 0.2],
      [-hw * 0.55 - 0.5, gh * 0.62], [-hw * 0.55, gh * 0.62], [-hw + 0.4, gh * 0.35], [-hw - 0.4, gh * 0.35]];
    b.extrude('brick', front, -0.3, 0.5, (x, y, z) => [xm + x, P.eave + y, P.z0 - z]);
    b.decal('portal', [xm, 3.9, P.z0], NZ, 4.8, 7.4);
    for (const [t, y, h] of [[-2.6, 2.4, 3.6], [0, 3.4, 5.4], [2.6, 2.4, 3.6]]) b.decal('blind', [xm + t, P.eave + y, P.z0 - 0.55], NZ, 1.2, h);
    for (const x of [P.x0, P.x1]) {
      b.box('brickOld', x - 0.6, x + 0.6, 0, P.eave + 1, P.z0 - 0.9, P.z0 + 1.2, { topMat: 'stone' });
      b.lathe('stone', x, P.z0 + 0.15, [[0.8, P.eave + 1], [0.0, P.eave + 4]], 4, Math.PI / 4);
    }
    // side windows
    for (const s of [-1, 1]) b.decal('lancet', [s < 0 ? P.x0 : P.x1, 6, (P.z0 + D.aisle.zN) / 2], s < 0 ? WX : EX, 0.6, 3.5);
  }

  // ---------------- North-west annex (low entrance / chapel — GUESS use) ----------------
  {
    const X = D.annex;
    b.box('plaster', X.x0, X.x1, 0, X.eave, X.z0, X.z1 + 0.05, { skip: ['bottom', 'top', '+z'] });
    plinth(X.x0, X.x1, -1, X.z0);
    b.shed('roof', X.x0, X.x1, X.z1, X.z0, X.top, X.eave, { over: 0.3, endMat: 'plaster' });
    b.decal('portal', [(X.x0 + X.x1) / 2, 2.4, X.z0], NZ, 2.6, 4.2);
    for (const t of [-4, 4]) b.decal('lancet', [(X.x0 + X.x1) / 2 + t, 3.8, X.z0], NZ, 1.4, 3.6);
  }

  // ---------------- Transept ----------------
  {
    const R = D.transept, A = D.aisle;
    const xm = (R.x0 + R.x1) / 2, gw = (R.x1 - R.x0) / 2, gh = R.ridge - R.eave;
    for (const s of [-1, 1]) {
      const zO = zOut(s, R.zN, R.zS);
      b.quad('brickOld', [R.x0, 0, zO], [R.x1, 0, zO], [R.x1, R.eave, zO], [R.x0, R.eave, zO], [0, 0, s]);
      plinth(R.x0 - 0.3, R.x1 + 0.3, s, zO);
      // stepped gable (19th-c. eclectic on the north side) — GUESS profile
      const steps = [[-gw, 0], [gw, 0], [gw, gh * 0.3], [gw * 0.66, gh * 0.3], [gw * 0.66, gh * 0.62], [gw * 0.33, gh * 0.62],
        [gw * 0.33, gh * 0.9], [0.6, gh * 0.9], [0.6, gh + 1.6], [-0.6, gh + 1.6], [-0.6, gh * 0.9], [-gw * 0.33, gh * 0.9],
        [-gw * 0.33, gh * 0.62], [-gw * 0.66, gh * 0.62], [-gw * 0.66, gh * 0.3], [-gw, gh * 0.3]];
      b.extrude('brick', steps, -0.4, 0.4, (x, y, z) => [xm + x, R.eave + y, zO - s * 0.1 + z]);
      for (const [t, y, h] of [[-2.4, 3.0, 4.2], [0, 4.4, 6.8], [2.4, 3.0, 4.2]]) {
        b.decal('blind', [xm + t, R.eave + y, zO + s * 0.35], [0, 0, s], 1.3, h);
      }
      // the north transept window is bricked over (shown as a whitewashed blind arch)
      b.decal(s < 0 ? 'blind' : 'lancet', [xm, 7, zO], [0, 0, s], 4, 11);
      for (const x of [R.x0, R.x1]) buttress(x, s, zO, R.eave - 2);
      // west wall above aisle roof, east wall down to ground (outside the choir)
      const zAisle = zOut(s, A.zN, A.zS), zNave = s < 0 ? D.nave.z0 : D.nave.z1, zCh = s < 0 ? D.choir.z0 : D.choir.z1;
      b.quad('brickOld', [R.x0, A.eave - 0.5, zO], [R.x0, A.eave - 0.5, zNave], [R.x0, R.eave, zNave], [R.x0, R.eave, zO], WX);
      if (Math.abs(zAisle) > Math.abs(zO)) b.quad('brickOld', [R.x0, 0, zO], [R.x0, 0, zAisle], [R.x0, A.eave, zAisle], [R.x0, A.eave, zO], [0, 0, s]);
      b.quad('brickOld', [R.x1, 0, zO], [R.x1, 0, zCh], [R.x1, R.eave, zCh], [R.x1, R.eave, zO], EX);
      b.decal('lancet', [R.x1, 7, (zO + zCh) / 2], EX, 3, 9);
    }
    b.gable('roof', 'z', R.zN, R.zS, R.x0, R.x1, R.eave, R.ridge, { over: 0.5, ends: [false, false] });
    // small stair turrets in the transept/choir corners (OSM 12 m parts) — GUESS form
    for (const [x, z] of D.turrets) {
      b.lathe('brickOld', x, z, [[1.3, 0], [1.3, 11]], 8);
      b.lathe('copper', x, z, [[1.6, 11], [0, 14.5]], 8, Math.PI / 8, { capBottom: true });
    }
  }

  // ---------------- Choir, apse, sacristy ----------------
  {
    const C = D.choir;
    const zc = (C.z0 + C.z1) / 2;
    for (const s of [-1, 1]) {
      const zw = s < 0 ? C.z0 : C.z1;
      b.quad('brickOld', [C.x0, 0, zw], [C.x1, 0, zw], [C.x1, C.eave, zw], [C.x0, C.eave, zw], [0, 0, s]);
      if (s < 0) plinth(C.x0, C.x1, s, zw);
      for (let i = 0; i < 2; i++) {
        const mx = C.x0 + (C.x1 - C.x0) * (i + 0.5) / 2;
        b.decal('lancet', [mx, s > 0 ? 10.5 : 8, zw], [0, 0, s], 2.8, s > 0 ? 6.5 : 10.5);
      }
      if (s < 0) buttress((C.x0 + C.x1) / 2, s, zw, C.eave - 3, 1.4, 1.2);
    }
    b.quad('brickOld', [C.x1, 0, C.z0], [C.x1, 0, C.z1], [C.x1, C.eave, C.z1], [C.x1, C.eave, C.z0], EX);
    b.gable('roof', 'x', C.x0, C.x1, C.z0, C.z1, C.eave, C.ridge, { over: 0.5, ends: [false, true], endMat: 'brickOld' });
    b.decal('blind', [C.x1 + 0.05, C.eave + 3.6, zc], EX, 1.6, 5);
    // 5/8 polygonal apse (19th-century east end)
    const AP = D.apse, pts = AP.pts, acx = C.x1, acz = (pts[0][1] + pts[pts.length - 1][1]) / 2;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const n = Builder.norm([mx - acx, 0, mz - acz]);
      b.quad('brickOld', [ax, 0, az], [bx, 0, bz], [bx, AP.eave, bz], [ax, AP.eave, az], n);
      b.quad('stone', [ax, 0, az], [bx, 0, bz], [bx + n[0] * 0.3, 0.9, bz + n[2] * 0.3], [ax + n[0] * 0.3, 0.9, az + n[2] * 0.3], [n[0], 1, n[2]]);
      b.decal('lancet', [mx, 6, mz], n, 1.8, 7.5);
      const ov = 0.5, d = (px, pz) => Builder.norm([px - acx, 0, pz - acz]);
      const da = d(ax, az), db = d(bx, bz);
      b.triT('roof', [ax + da[0] * ov, AP.eave - 0.3, az + da[2] * ov], [bx + db[0] * ov, AP.eave - 0.3, bz + db[2] * ov], [acx, AP.apex, acz], [n[0], 0.7, n[2]]);
      if (i > 0) b.lathe('brickOld', ax + da[0] * 0.6, az + da[2] * 0.6, [[0.8, 0], [0.8, AP.eave - 2], [0.3, AP.eave - 0.8]], 4, Math.atan2(da[2], da[0]) + Math.PI / 4);
    }
    // sacristy lean-to on the south side of the choir
    const S = D.sacristy;
    b.box('plaster', S.x0, S.x1, 0, S.eave, S.z0 - 0.05, S.z1, { skip: ['bottom', 'top', '-z'] });
    b.shed('roof', S.x0, S.x1, S.z0, S.z1, S.top, S.eave, { over: 0.3, endMat: 'plaster' });
    for (const t of [-4, 0, 4]) b.decal('lancet', [(S.x0 + S.x1) / 2 + t, 3, S.z1], SZ, 1.2, 2.6);

    // baroque east gable of the nave (dated 1727), plastered
    const N = D.nave, nh = (N.z1 - N.z0) / 2, nz = (N.z0 + N.z1) / 2, k = nh / 6.9, kh = (N.ridge - N.eave + 0.7) / 13.7;
    const gp = [[-6.9, 0], [-6.9, 1.4], [-6.0, 2.2], [-5.2, 3.6], [-5.0, 5.2], [-4.2, 5.8], [-3.6, 7.2], [-3.5, 8.8],
      [-2.7, 9.5], [-2.2, 10.8], [-2.1, 12.0], [-1.2, 12.6], [-0.6, 13.4], [0, 13.7]];
    const gable = [...gp, ...gp.slice(0, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x * (k + 0.03), y * kh]);
    const gx = N.x1;
    b.extrude('plaster', gable, -0.3, 0.5, (x, y, z) => [gx + z, N.eave - 0.5 + y, nz + x]);
    b.decal('date', [gx + 0.5, N.eave + 9.8, nz], EX, 2.6, 0.65, 0.06);
    b.decal('blind', [gx + 0.5, N.eave + 6.2, nz], EX, 1.5, 4.4, 0.06);
    for (const t of [-2.4, 2.4]) b.decal('blind', [gx + 0.5, N.eave + 4.6, nz + t], EX, 1.0, 2.6, 0.06);
  }

  const body = b.build(materials);
  body.name = 'RigaCathedral_axisFrame';
  body.rotation.y = AXIS_ROT;
  const group = new THREE.Group();
  group.add(body);
  group.name = 'RigaCathedral';
  // axis frame -> north-aligned local frame (what the map sees)
  const toLocal = ([x, y, z]) => new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), AXIS_ROT);
  const pt = (x, z) => { const v = toLocal([x, 0, z]); return [+v.x.toFixed(2), +v.z.toFixed(2)]; };
  const [mx, my] = RIGA_CATHEDRAL_MAP.center_xy_m;
  const entrance = (name, x, z, fx, fz) => {
    const f = toLocal([fx, 0, fz]);
    return { name, position: [...pt(x, z)].flatMap((v, i) => (i === 0 ? [v, 0] : [v])), facing: [+f.x.toFixed(3), 0, +f.z.toFixed(3)] };
  };
  group.userData = {
    landmark: 'Riga Cathedral (Rīgas Doms)',
    slug: 'riga-cathedral',
    units: 'meters',
    height: D.spireTop,
    mapPosition: [mx, 0, -my],
    axisRotationY: AXIS_ROT,
    footprint: OUTLINE.map(([x, z]) => pt(x, z)),   // local (x, z), north = -Z
    entrances: [
      entrance('north portal (Doma laukums)', (D.porch.x0 + D.porch.x1) / 2, D.porch.z0, 0, -1),
      entrance('north-west annex door', (D.annex.x0 + D.annex.x1) / 2, D.annex.z0, 0, -1),
      entrance('west tower portal', D.tower.x0 - 0.4, (D.tower.z0 + D.tower.z1) / 2, -1, 0),
    ],
  };
  return group;
}

export default createRigaCathedral;
