// VAZ-2101 "Zhiguli" (Kopeyka), 1970-1988 sedan, as it would be parked in Riga in the 1990s.
// Procedural low-poly / PS1-style model. No external assets: every texture is generated here.
//
// Units: metres. Origin: centre of the footprint at ground level. +Y up, front of the car along -Z,
// driver's side (left) at -X.
//
// Usage:
//   import { createVaz2101, VAZ2101_COLOURS } from './vaz2101.js';
//   const car = createVaz2101({ colour: 'beige' });   // or colour: [r,g,b] 0..1 sRGB, or '#rrggbb'
//   scene.add(car);
//   options: colour, plate (text, default 'KM-2101'; digits and most capitals), shadow (true)
//   car.userData.wheels  -> [{object, radius, front}] (object.rotation.x rolls, .rotation.y steers the front ones)
//
// Dimensions (factory figures): length 4073, width 1611, height 1440, wheelbase 2424,
// track 1349 front / 1305 rear, tyres 155SR13. Everything else is proportioned from photos: see README.md.

import * as THREE from 'three';

// ------------------------------------------------------------------ dimensions
export const VAZ2101_DIMENSIONS = {
  length: 4.073, width: 1.611, height: 1.44, wheelbase: 2.424,
  trackFront: 1.349, trackRear: 1.305, tyreRadius: 0.29, tyreWidth: 0.155,
};
const D = VAZ2101_DIMENSIONS;
const HALF_L = D.length / 2;           // 2.0365, overriders touch this
const BODY_END = 1.975;                // body front/rear panels (bumpers stick out beyond)
const FRONT_OH = 0.61;                 // front overhang incl. bumper (measured off a side photo and a 4-view drawing)
const AXLE_F = -HALF_L + FRONT_OH;     // -1.4265
const AXLE_R = AXLE_F + D.wheelbase;   // +0.9975 (rear overhang 1.039)
const WR = D.tyreRadius;               // wheel centre height (unladen)
const ARCH_R = 0.34;                   // wheel arch radius (arch top about 630 mm off the road in photos)
const FLOOR_Y = 0.25, ROCKER_Y = 0.27, END_Y = 0.335, CREASE_Y = 0.80;
const BODY_W = 0.785;                  // half width of the body sides at the crease (bumpers reach 0.8055)
const WELL_X = 0.50;                   // inner wheelhouse wall

// Colours are sRGB. Muted towards the Colville palette; names are the usual Soviet paint names.
export const VAZ2101_COLOURS = {
  beige:  [0.85, 0.77, 0.60],  // "Sahara"-like beige
  white:  [0.92, 0.91, 0.86],
  coral:  [0.72, 0.27, 0.22],  // the classic red
  sky:    [0.58, 0.71, 0.78],  // pale blue
  green:  [0.47, 0.58, 0.45],  // "Valley"-like green
  ochre:  [0.80, 0.62, 0.30],
  navy:   [0.24, 0.31, 0.45],
};

// ------------------------------------------------------------------ tiny RNG + textures
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp8 = (v) => Math.max(0, Math.min(255, Math.round(v)));
function makeTex(w, h, seed, fn, { repeat = true, alpha = false } = {}) {
  const data = new Uint8Array(w * h * 4), r = rng(seed);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = fn(x, y, r), i = ((h - 1 - y) * w + x) * 4;   // y = 0 is the top row of the image
    // 15-bit colour, like the hardware
    data[i] = clamp8(c[0]) & 0xf8; data[i + 1] = clamp8(c[1]) & 0xf8; data[i + 2] = clamp8(c[2]) & 0xf8;
    data[i + 3] = alpha ? clamp8(c[3]) : 255;
  }
  const t = new THREE.DataTexture(data, w, h);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapNearestFilter; t.generateMipmaps = true;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// chalky tempera paint: near-white with soft blotches and small dabs, multiplied by the body colour
function paintTex() {
  return makeTex(32, 32, 2101, (x, y, r) => {
    const b = 0.5 + 0.5 * Math.sin(x * 0.45 + Math.sin(y * 0.3) * 2) * Math.sin(y * 0.38 + 1.3);
    const v = 236 + b * 10 + (r() - 0.5) * 14;
    return [v, v, v - 3];
  });
}
// grille: a chrome grid of thin horizontal and vertical bars over a dark cavity, bright frame
function grilleTex() {
  return makeTex(128, 32, 7, (x, y, r) => {
    if (y < 2 || y > 29 || x < 2 || x > 125) return [218, 220, 222];              // chrome frame
    if (y === 2 || y === 29 || x === 2 || x === 125) return [120, 120, 124];
    const hb = (y - 3) % 4, vb = (x - 3) % 6;
    if (hb === 0 || vb === 0) return [200, 202, 204].map((c) => c + (r() - 0.5) * 12);   // lit bar faces
    if (hb === 1 || vb === 1) return [118, 120, 124];                                   // bar shade
    return [34, 36, 40];                                                                 // dark cavity
  }, { repeat: false });
}
// headlamp lens: cream glass with a fluted pattern
function lensTex() {
  return makeTex(16, 16, 11, (x, y) => {
    const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy);
    const flute = (x % 3 === 0 || y % 4 === 0) ? -14 : 0;
    const hot = Math.max(0, 1 - Math.hypot(dx + 2, dy + 2) / 4) * 20;
    return [228 + flute + hot - d * 2, 226 + flute + hot - d * 2, 210 + flute + hot - d * 2];
  }, { repeat: false });
}
// tail lamp, horizontal: amber indicator outboard (u = 0 is the outer end), red tail/stop inboard; vertical ribs
function tailTex() {
  return makeTex(32, 8, 5, (x, y) => {
    const rib = (x % 2) ? 0.86 : 1.0, edge = (y === 0 || y === 7) ? 0.7 : 1;
    let c = x < 12 ? [228, 132, 46] : [176, 36, 34];
    if (x === 12) c = [96, 90, 86];
    if (y === 2 && x > 1 && x !== 12) c = c.map((v) => v + 22);           // lit top of the moulded lens
    return c.map((v) => v * rib * edge);
  }, { repeat: false });
}
// licence plate: white with black characters, as on 1990s Latvian plates. Text and the little flag are GUESSES.
const FONT = {
  0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001',
  5: '111100111001111', 6: '111100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001111',
  A: '010101111101101', B: '110101110101110', C: '111100100100111', D: '110101101101110', E: '111100110100111',
  G: '111100101101111', H: '101101111101101', K: '101101110101101', L: '100100100100111', M: '101111111101101',
  N: '111101101101101', O: '111101101101111', P: '111101111100100', R: '110101110101101', S: '111100111001111',
  T: '111010010010010', U: '101101101101111', V: '101101101101010', '-': '000000111000000', ' ': '000000000000000',
};
function plateTex(text = 'KM-2101') {
  return makeTex(64, 16, 3, (x, y) => {
    if (x === 0 || x === 63 || y === 0 || y === 15) return [40, 40, 42];
    if (x >= 2 && x <= 6 && y >= 4 && y <= 11) return (y >= 7 && y <= 8) ? [236, 234, 228] : [140, 36, 44];  // red-white-red flag
    const cx = x - 9, gi = Math.floor(cx / 8), gx = Math.floor((cx % 8) / 2), gy = Math.floor((y - 3) / 2);
    if (cx >= 0 && gi < text.length && gx < 3 && y >= 3 && y < 13) {
      const g = FONT[text[gi]];
      if (g && g[gy * 3 + gx] === '1') return [34, 34, 38];
    }
    return [232, 230, 222];
  }, { repeat: false });
}
// tyre: dark rubber with tread blocks on the band
function tyreTex() {
  return makeTex(16, 8, 9, (x, y) => ((x % 4 === 0) || (y === 3 && x % 2)) ? [30, 30, 32] : [54, 53, 52]);
}
// dithered 1-bit contact shadow (cutout, no blending), darkest in the middle
function shadowTex() {
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  return makeTex(32, 64, 1, (x, y) => {
    const u = (x - 15.5) / 16, v = (y - 31.5) / 32;
    const d = Math.max(Math.abs(u) ** 4 + Math.abs(v) ** 4, 0) ** 0.25;
    const k = Math.max(0, Math.min(1, (1.0 - d) * 3.0)) * 0.75;
    const on = k * 16 > bayer[(y % 4) * 4 + (x % 4)] + 0.5;
    return [104, 108, 100, on ? 255 : 0];
  }, { repeat: false, alpha: true });
}

// ------------------------------------------------------------------ geometry builder
// Collects triangles per material. Flat normals (faceted, Gouraud-on-flat like the PS1 did with low-poly cars).
class Builder {
  constructor() { this.parts = new Map(); }
  _p(mat) {
    if (!this.parts.has(mat)) this.parts.set(mat, { pos: [], uv: [], col: [] });
    return this.parts.get(mat);
  }
  // tri with optional uvs [[u,v]x3] and colours [[r,g,b]x3]; outward hint flips winding if needed
  tri(mat, a, b, c, uvs, cols, hint) {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const area = Math.hypot(n[0], n[1], n[2]);
    if (area < 1e-7) return;                                   // drop collapsed triangles
    if (hint && n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) {
      [b, c] = [c, b]; if (uvs) uvs = [uvs[0], uvs[2], uvs[1]]; if (cols) cols = [cols[0], cols[2], cols[1]];
      n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2];
    }
    const P = this._p(mat);
    if (!uvs) {   // box-project 1 texture repeat per metre on the dominant axis
      const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
      const pr = ax >= ay && ax >= az ? (p) => [p[2], p[1]] : ay >= az ? (p) => [p[0], p[2]] : (p) => [p[0], p[1]];
      uvs = [pr(a), pr(b), pr(c)];
    }
    for (const [p, i] of [[a, 0], [b, 1], [c, 2]]) {
      P.pos.push(p[0], p[1], p[2]); P.uv.push(uvs[i][0], uvs[i][1]);
      const cc = cols ? cols[i] : [1, 1, 1]; P.col.push(cc[0], cc[1], cc[2]);
    }
  }
  // quad a-b-c-d in order around the edge
  quad(mat, a, b, c, d, uvs, cols, hint) {
    const u = uvs || [null, null, null, null], k = cols || [null, null, null, null];
    this.tri(mat, a, b, c, uvs && [u[0], u[1], u[2]], cols && [k[0], k[1], k[2]], hint);
    this.tri(mat, a, c, d, uvs && [u[0], u[2], u[3]], cols && [k[0], k[2], k[3]], hint);
  }
  // axis-aligned box (optionally skip faces: {skip:['bottom','back',...]})
  box(mat, x0, y0, z0, x1, y1, z1, o = {}) {
    const s = new Set(o.skip || []), c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const P = (x, y, z) => [x, y, z];
    const f = (name, a, b, cc, d, h) => { if (!s.has(name)) this.quad(mat, a, b, cc, d, o.uvs, null, h); };
    f('top', P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1), [0, 1, 0]);
    f('bottom', P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1), [0, -1, 0]);
    f('front', P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), [0, 0, -1]);
    f('back', P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), [0, 0, 1]);
    f('left', P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), [-1, 0, 0]);
    f('right', P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0), [1, 0, 0]);
    return c;
  }
  // cylinder along an axis ('x' or 'z'), centre c, radius r, from t0 to t1 along the axis
  cyl(mat, axis, c, r, t0, t1, seg, o = {}) {
    const pt = (a, t) => axis === 'z'
      ? [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, t]
      : [t, c[1] + Math.sin(a) * r, c[2] + Math.cos(a) * r];
    const ax = axis === 'z' ? [0, 0, 1] : [1, 0, 0];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
      const out = axis === 'z' ? [Math.cos(am), Math.sin(am), 0] : [0, Math.sin(am), Math.cos(am)];
      if (!o.noSide) this.quad(mat, pt(a0, t0), pt(a1, t0), pt(a1, t1), pt(a0, t1), null, null, out);
      const capT = o.capOnly === 't0' ? null : t1;
      if (o.cap1 !== false && capT !== null) this.tri(o.capMat || mat, pt(a0, t1), pt(a1, t1), axis === 'z' ? [c[0], c[1], t1] : [t1, c[1], c[2]], o.capUv ? [o.capUv(a0), o.capUv(a1), [0.5, 0.5]] : null, null, ax.map((v) => v * Math.sign(t1 - t0)));
    }
  }
  build(materials) {
    const g = new THREE.Group();
    for (const [mat, P] of this.parts) {
      if (!P.pos.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(P.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(P.uv, 2));
      if (materials[mat].vertexColors) geo.setAttribute('color', new THREE.Float32BufferAttribute(P.col, 3));
      geo.computeVertexNormals();   // non-indexed => flat face normals
      const m = new THREE.Mesh(geo, materials[mat]);
      m.name = mat;
      g.add(m);
    }
    return g;
  }
}

// ------------------------------------------------------------------ body shape functions
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
// wheel arch opening height at z (top of the opening), or 0 outside the arches
function archY(z) {
  for (const ax of [AXLE_F, AXLE_R]) {
    const d = z - ax;
    if (Math.abs(d) <= ARCH_R + 1e-6) return WR + Math.sqrt(Math.max(0, ARCH_R * ARCH_R - d * d));
  }
  return 0;
}
// bottom edge of the outer skin: sill height between the arches, lifting to END_Y under the overhangs
function lowY(z) {
  if (z < AXLE_F - ARCH_R) return lerp(ROCKER_Y, END_Y, smooth(Math.min(1, (AXLE_F - ARCH_R - z) / 0.12)));
  if (z > AXLE_R + ARCH_R) return lerp(ROCKER_Y, END_Y, smooth(Math.min(1, (z - AXLE_R - ARCH_R) / 0.12)));
  return ROCKER_Y;
}
// plan-view half width at the crease: slightly rounded corners front and rear
function halfW(z) {
  const df = z + BODY_END, dr = BODY_END - z;
  if (df < 0.11) return lerp(0.735, BODY_W, smooth(df / 0.11));
  if (dr < 0.11) return lerp(0.745, BODY_W - 0.005, smooth(dr / 0.11));
  return BODY_W;
}
// top of the hood / deck at the edge (shoulder) and at the centre
// Greenhouse stations measured off a side photo: windscreen base 1.05 m behind the front bumper, roof 1.42 to 2.95 m,
// rear window base 3.32 m. That leaves the 2101's long hood and short, high trunk deck.
const WS_BASE_Z = -0.99, RW_BASE_Z = 1.28;        // windscreen base, rear window base
function deckY(z) {
  if (z <= WS_BASE_Z) return lerp(0.85, 0.945, smooth((z + BODY_END) / (WS_BASE_Z + BODY_END)) * 0.6 + (z + BODY_END) / (WS_BASE_Z + BODY_END) * 0.4);   // hood rises to the cowl
  if (z >= RW_BASE_Z) return lerp(0.955, 0.905, ((z - RW_BASE_Z) / (BODY_END - RW_BASE_Z)) ** 1.6);  // trunk lid, rounding off at the rear
  return lerp(0.945, 0.955, (z - WS_BASE_Z) / (RW_BASE_Z - WS_BASE_Z));                    // hidden under the cabin
}
// cross-section of the lower body at z, right half, counter-clockwise from the bottom centre (x>=0)
function section(z) {
  const w = halfW(z), a = Math.max(archY(z), lowY(z)), top = deckY(z);
  return [
    [0, FLOOR_Y],
    [WELL_X, FLOOR_Y],
    [WELL_X, Math.max(a, FLOOR_Y)],
    [w - 0.01, a],                 // bottom of the outer skin (or the arch rim)
    [w, CREASE_Y],                 // the side crease, the widest line of the car
    [w - 0.012, top - 0.025],      // shoulder
    [w - 0.045, top],              // hood / deck edge
    [0, top + 0.018],              // crown
  ];
}
// x of the outer skin at (z, y) on the side (for door seams and trim)
function sideX(z, y) {
  const s = section(z);
  if (y <= CREASE_Y) return lerp(s[3][0], s[4][0], (y - s[3][1]) / (s[4][1] - s[3][1]));
  return lerp(s[4][0], s[5][0], (y - s[4][1]) / (s[5][1] - s[4][1]));
}
// y of the hood/deck top at (z, x)
function topY(z, x) {
  const s = section(z);
  return lerp(s[7][1], s[6][1], Math.abs(x) / s[6][0]);
}

// cabin (greenhouse): the side glass plane runs from the belt (x=CB_X, y=CB_Y) to the roof edge
const CB_X = 0.770, CB_Y = 0.90;       // base line, tucked just inside the shoulder (hidden in the body)
const RE_X = 0.635, RE_Y = 1.40;       // roof edge (rain gutter line)
const ROOF_Y = D.height;               // crown of the roof
const ROOF_F = -0.62, ROOF_R = 0.91;   // roof front / rear edges (top of windscreen / rear window)
const cabX = (y) => lerp(CB_X, RE_X, (y - CB_Y) / (RE_Y - CB_Y));
const aZ = (y) => lerp(WS_BASE_Z, ROOF_F, (y - CB_Y) / (RE_Y - CB_Y));   // A-pillar line in side view
const cZ = (y) => lerp(RW_BASE_Z, ROOF_R, (y - CB_Y) / (RE_Y - CB_Y));   // C-pillar line in side view

export const GUESSES = [
  'Height: 1,440 mm used (some listings say 1,382 mm); body heights other than overall are scaled off one side photo (belt 975 mm, hood 850 to 945 mm, trunk 955 to 905 mm, crease 800 mm)',
  'Overhangs 610 mm front / 1,039 mm rear and greenhouse stations measured off one side photo and a 4-view drawing (about +-3 cm)',
  'Wheel arch radius 340 mm, rim and hubcap sizes',
  'Grille bar count and spacing; apron slot layout',
  'Reverse lamps under both tail lamps (the drawing shows two; the photographed car has one side covered by a badge)',
  'Front overriders kept (early cars had them; many later cars in photos do not)',
  'Plate: white with black text and a small red-white-red flag; 1990s Latvian format not checked; KM-2101 is a placeholder',
  'Paint shades muted to the Colville palette; colour names are not factory names',
];

// ------------------------------------------------------------------ the car
export function createVaz2101(opts = {}) {
  let paint = opts.colour ?? opts.color ?? 'beige';
  if (typeof paint === 'string') paint = VAZ2101_COLOURS[paint] ?? new THREE.Color(paint).convertLinearToSRGB().toArray();
  const C = (rgb) => new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
  const lam = (o) => new THREE.MeshLambertMaterial(o);

  const T = { paint: paintTex() };
  const M = {
    paint: lam({ color: C(paint), map: T.paint }),
    under: lam({ color: C([0.20, 0.21, 0.20]) }),
    chrome: lam({ color: C([0.80, 0.82, 0.84]) }),
    rubber: lam({ color: C([0.15, 0.15, 0.16]) }),
    seam: lam({ color: C(paint.map((v) => v * 0.42)) }),
    glass: lam({ vertexColors: true }),
    grille: lam({ map: grilleTex() }),
    lens: lam({ map: lensTex(), emissive: C([0.10, 0.10, 0.09]) }),
    tail: lam({ map: tailTex() }),
    amber: lam({ color: C([0.88, 0.52, 0.18]), emissive: C([0.06, 0.03, 0.0]) }),
    reverse: lam({ color: C([0.86, 0.86, 0.82]), emissive: C([0.05, 0.05, 0.05]) }),
    plate: lam({ map: plateTex(opts.plate) }),
    tyre: lam({ map: tyreTex() }),
    sidewall: lam({ color: C([0.17, 0.17, 0.17]) }),
    rim: lam({ color: C([0.62, 0.63, 0.63]) }),
    shadow: lam({ map: shadowTex(), alphaTest: 0.5 }),
  };

  const b = new Builder();
  const mirror = (p) => [-p[0], p[1], p[2]];

  // ---------------- lower body: loft of cross-sections along z
  const st = [-BODY_END, -BODY_END + 0.045, -BODY_END + 0.11];
  for (const ax of [AXLE_F, AXLE_R]) {
    for (const k of [-1, -0.72, 0, 0.72, 1]) st.push(ax + k * ARCH_R);
    if (ax === AXLE_F) st.push(WS_BASE_Z);
  }
  st.push(RW_BASE_Z + 0.03, BODY_END - 0.11, BODY_END - 0.045, BODY_END);
  st.sort((p, q) => p - q);
  const rings = st.map((z) => ({ z, s: section(z) }));
  const segMat = ['under', 'under', 'under', 'paint', 'paint', 'paint', 'paint'];
  for (let i = 0; i < rings.length - 1; i++) {
    const A = rings[i], B = rings[i + 1];
    for (let j = 0; j < 7; j++) {
      for (const side of [1, -1]) {
        const p = (r, k) => [side * r.s[k][0], r.s[k][1], r.z];
        const a = p(A, j), bb = p(A, j + 1), c = p(B, j + 1), d = p(B, j);
        // outward hint from the 2D section (CCW ring => outward = (dy, -dx))
        const dx = (A.s[j + 1][0] - A.s[j][0] + B.s[j + 1][0] - B.s[j][0]) * side;
        const dy = A.s[j + 1][1] - A.s[j][1] + B.s[j + 1][1] - B.s[j][1];
        b.quad(segMat[j], a, bb, c, d, null, null, [dy * side, -dx * side, 0]);
      }
    }
  }
  // end caps (front and rear panels), fan from the centre
  for (const [r, dir] of [[rings[0], -1], [rings[rings.length - 1], 1]]) {
    const ring = [...r.s.map((q) => [q[0], q[1]]), ...r.s.slice(1, 7).reverse().map((q) => [-q[0], q[1]])];
    const cy = ring.reduce((s, q) => s + q[1], 0) / ring.length;
    for (let k = 0; k < ring.length; k++) {
      const q0 = ring[k], q1 = ring[(k + 1) % ring.length];
      b.tri('paint', [q0[0], q0[1], r.z], [q1[0], q1[1], r.z], [0, cy, r.z], null, null, [0, 0, dir]);
    }
  }

  // ---------------- cabin: 4 stations (windscreen base, roof front, roof rear, rear window base)
  const cab = [
    { z: WS_BASE_Z, base: [CB_X, CB_Y], edge: [CB_X, CB_Y], ctr: [0, topY(WS_BASE_Z, 0) - 0.012] },
    { z: ROOF_F, base: [CB_X, CB_Y], edge: [RE_X, RE_Y], ctr: [0, ROOF_Y] },
    { z: ROOF_R, base: [CB_X, CB_Y], edge: [RE_X, RE_Y], ctr: [0, ROOF_Y] },
    { z: RW_BASE_Z, base: [CB_X, CB_Y], edge: [CB_X, CB_Y], ctr: [0, topY(RW_BASE_Z, 0) - 0.012] },
  ];
  // the windscreen and rear window bottoms dip into the hood/deck so no gap shows at the edges
  cab[0].edge = [CB_X - 0.02, topY(WS_BASE_Z, CB_X - 0.02) - 0.012];
  cab[3].edge = [CB_X - 0.02, topY(RW_BASE_Z, CB_X - 0.02) - 0.012];
  for (let i = 0; i < 3; i++) {
    const A = cab[i], B = cab[i + 1];
    for (const side of [1, -1]) {
      const P = (s, k) => [side * s[k][0], s[k][1], s.z];
      // side panel (pillars; glass goes on top as separate panels)
      b.quad('paint', P(A, 'base'), P(A, 'edge'), P(B, 'edge'), P(B, 'base'), null, null, [side, 0.3, 0]);
      // roof / windscreen frame / rear window frame
      b.quad('paint', P(A, 'edge'), P(A, 'ctr'), P(B, 'ctr'), P(B, 'edge'), null, null, [side * 0.2, 1, i === 0 ? -1 : i === 2 ? 1 : 0]);
    }
  }
  // rain gutter: a thin strip along each roof edge
  for (const side of [1, -1]) {
    const y = RE_Y, x = side * (RE_X + 0.008);
    b.quad('chrome', [x, y + 0.012, ROOF_F + 0.02], [x, y + 0.012, ROOF_R - 0.02], [x, y - 0.012, ROOF_R - 0.02], [x, y - 0.012, ROOF_F + 0.02], null, null, [side, 0, 0]);
  }

  // ---------------- glass (separate panels lifted 12 mm off the body; vertex colour = sky reflection)
  const glassCol = (y, k = 1) => {
    const t = Math.max(0, Math.min(1, (y - 0.9) / 0.55));
    return [lerp(0.16, 0.50, t) * k, lerp(0.19, 0.55, t) * k, lerp(0.23, 0.60, t) * k];
  };
  const sideN = new THREE.Vector3(RE_Y - CB_Y, CB_X - RE_X, 0).normalize();   // outward normal of the right side plane
  const sideP = (side, z, y, lift = 0.012) => [side * (cabX(y) + sideN.x * lift), y + sideN.y * lift, z];
  // Side glass from the side photo: belt 975 mm, B-pillar at z +0.015..+0.085, a vertical front vent divider at z -0.52
  // and a triangular fixed quarter glass at the back of each rear door (divider at z +0.67). The A-pillar is broad at
  // its foot; the C-pillar is a wide sheet-metal triangle.
  const BELT = 0.975, TOP = 1.36, B_F = 0.015, B_R = 0.085;
  const ventZ0 = -0.52, qZ = 0.67;
  const tY = (y) => (y - BELT) / (TOP - BELT);
  for (const side of [1, -1]) {
    const poly = (pts, mat = 'glass') => {
      const P = pts.map(([z, y]) => sideP(side, z, y));
      const cols = pts.map(([, y]) => glassCol(y));
      for (let k = 1; k < P.length - 1; k++) b.tri(mat, P[0], P[k], P[k + 1], null, [cols[0], cols[k], cols[k + 1]], [side, 0.3, 0]);
    };
    const aF = (y) => aZ(y) + lerp(0.185, 0.04, tY(y));
    const cR = 0.99;                                                   // quarter glass tail at the belt
    // front quarter vent, front door glass, rear door glass, rear fixed quarter glass (triangle)
    poly([[aF(BELT), BELT], [ventZ0 - 0.012, BELT], [ventZ0 - 0.012, TOP], [aF(TOP), TOP]]);
    poly([[ventZ0 + 0.012, BELT], [B_F, BELT], [B_F, TOP], [ventZ0 + 0.012, TOP]]);
    poly([[B_R, BELT], [qZ - 0.012, BELT], [qZ - 0.012, TOP], [B_R, TOP]]);
    poly([[qZ + 0.012, BELT], [cR, BELT], [qZ + 0.012, TOP - 0.02]]);
    // chrome window surround along the belt
    const s0 = sideP(side, aF(BELT) - 0.03, BELT - 0.02, 0.014), s1 = sideP(side, cR + 0.03, BELT - 0.02, 0.014);
    const s2 = sideP(side, cR + 0.03, BELT - 0.004, 0.014), s3 = sideP(side, aF(BELT) - 0.03, BELT - 0.004, 0.014);
    b.quad('chrome', s0, s1, s2, s3, null, null, [side, 0, 0]);
  }
  // windscreen and rear window: bilinear patches inside the cabin end quads, lifted along their normals
  const endGlass = (i, flip) => {
    const A = cab[i], B = cab[i + 1];
    const pt = (side, u, v) => {   // u: 0 at pillar edge .. 1 at centre; v: 0 at A .. 1 at B
      const e = [lerp(A.edge[0], B.edge[0], v) * side, lerp(A.edge[1], B.edge[1], v), lerp(A.z, B.z, v)];
      const c = [0, lerp(A.ctr[1], B.ctr[1], v), lerp(A.z, B.z, v)];
      return [lerp(e[0], c[0], u), lerp(e[1], c[1], u), lerp(e[2], c[2], u)];
    };
    const v0 = flip ? 0.06 : 0.09, v1 = flip ? 0.91 : 0.94;
    for (const side of [1, -1]) {
      const q = [pt(side, 0.075, v0), pt(side, 1, v0), pt(side, 1, v1), pt(side, 0.075, v1)];
      const n = new THREE.Vector3().crossVectors(
        new THREE.Vector3(...q[1]).sub(new THREE.Vector3(...q[0])),
        new THREE.Vector3(...q[3]).sub(new THREE.Vector3(...q[0]))).normalize();
      if (n.y < 0) n.negate();
      const L = q.map((p) => [p[0] + n.x * 0.012, p[1] + n.y * 0.012, p[2] + n.z * 0.012]);
      b.quad('glass', L[0], L[1], L[2], L[3], null, L.map((p) => glassCol(p[1], 1.05)), [n.x, n.y, n.z]);
    }
  };
  endGlass(0, false);
  endGlass(2, true);

  // ---------------- panel seams (thin dark strips lifted 4 mm off the skin)
  const seamOn = (side, pts, w = 0.010) => {
    for (let k = 0; k < pts.length - 1; k++) {
      let [z0, y0] = pts[k], [z1, y1] = pts[k + 1];
      // split at the crease so every strip lies on one flat facet
      if ((y0 - CREASE_Y) * (y1 - CREASE_Y) < 0) {
        const t = (CREASE_Y - y0) / (y1 - y0), zm = lerp(z0, z1, t);
        seamOn(side, [[z0, y0], [zm, CREASE_Y], [z1, y1]], w); continue;
      }
      const len = Math.hypot(z1 - z0, y1 - y0), nz = -(y1 - y0) / len * w / 2, ny = (z1 - z0) / len * w / 2;
      const P = (z, y) => [side * (sideX(z, y) + 0.004), y, z];
      b.quad('seam', P(z0 + nz, y0 + ny), P(z1 + nz, y1 + ny), P(z1 - nz, y1 - ny), P(z0 - nz, y0 - ny), null, null, [side, 0, 0]);
    }
  };
  const DOOR_F = -0.95, DOOR_B = 0.05, SILL = 0.315;
  for (const side of [1, -1]) {
    seamOn(side, [[DOOR_F, 0.91], [DOOR_F, SILL]]);                         // front door, front edge
    seamOn(side, [[DOOR_F, SILL], [0.60, SILL]]);                           // bottom of both doors
    seamOn(side, [[DOOR_B, 0.91], [DOOR_B, SILL]]);                         // B-pillar shut line
    seamOn(side, [[0.76, 0.91], [0.76, 0.66], [0.70, 0.52], [0.63, 0.40], [0.60, SILL]]);   // rear door, straight down then forward round the arch
  }
  // hood and trunk lid shut lines on the top surface
  const topSeam = (pts0) => {
    const pts = [pts0[0]];    // split long runs so each strip follows the curved hood / lid
    for (let k = 1; k < pts0.length; k++) {
      const [xa, za] = pts0[k - 1], [xb, zb] = pts0[k], n = Math.max(1, Math.ceil(Math.hypot(xb - xa, zb - za) / 0.12));
      for (let q = 1; q <= n; q++) pts.push([lerp(xa, xb, q / n), lerp(za, zb, q / n)]);
    }
    for (let k = 0; k < pts.length - 1; k++) {
      const [x0, z0] = pts[k], [x1, z1] = pts[k + 1];
      const len = Math.hypot(x1 - x0, z1 - z0), ox = -(z1 - z0) / len * 0.005, oz = (x1 - x0) / len * 0.005;
      const P = (x, z) => [x, topY(z, x) + 0.005, z];
      b.quad('seam', P(x0 + ox, z0 + oz), P(x1 + ox, z1 + oz), P(x1 - ox, z1 - oz), P(x0 - ox, z0 - oz), null, null, [0, 1, 0]);
    }
  };
  const HX = 0.70;
  topSeam([[-HX, -BODY_END + 0.06], [-HX, WS_BASE_Z - 0.06], [HX, WS_BASE_Z - 0.06], [HX, -BODY_END + 0.06]]);
  topSeam([[-HX, RW_BASE_Z + 0.08], [HX, RW_BASE_Z + 0.08]]);
  topSeam([[-HX, RW_BASE_Z + 0.08], [-HX, BODY_END - 0.04]]);
  topSeam([[HX, RW_BASE_Z + 0.08], [HX, BODY_END - 0.04]]);

  // ---------------- side trim: chrome sill strip, door handles, mirror, side repeaters, fuel cap
  for (const side of [1, -1]) {
    const y0 = 0.345, y1 = 0.365;
    const P = (z, y) => [side * (sideX(z, y) + 0.006), y, z];
    b.quad('chrome', P(-0.93, y0), P(0.58, y0), P(0.58, y1), P(-0.93, y1), null, null, [side, 0, 0]);
    for (const zc of [-0.025, 0.69]) {               // pull handles at the rear of each door
      const x = side * sideX(zc, 0.84);
      b.box('chrome', Math.min(x, x + side * 0.025), 0.835, zc - 0.075, Math.max(x, x + side * 0.025), 0.855, zc + 0.01, { skip: [side > 0 ? 'left' : 'right'] });
    }
    const xr = side * sideX(-1.83, 0.80);           // small round amber marker near the front of the wing, at shoulder height
    b.box('amber', Math.min(xr, xr + side * 0.012), 0.788, -1.848, Math.max(xr, xr + side * 0.012), 0.818, -1.818, { skip: [side > 0 ? 'left' : 'right'] });
  }
  {   // fuel filler: square painted flap on the right rear wing
    const x = sideX(1.45, 0.80);
    b.box('paint', x - 0.01, 0.755, 1.40, x + 0.007, 0.845, 1.49, { skip: ['left'] });
  }
  {   // one round mirror on the driver's door (left)
    const x = -sideX(-0.78, 0.90);
    b.box('chrome', x - 0.05, 0.93, -0.80, x + 0.005, 0.95, -0.76);       // stalk
    b.box('chrome', x - 0.10, 0.94, -0.78, x - 0.04, 1.04, -0.75);        // head
    b.box('glass', x - 0.095, 0.948, -0.785, x - 0.045, 1.032, -0.779, { skip: ['back'] });   // 5 mm proud of the head
  }
  // windscreen wipers, parked along the cowl
  for (const x0 of [-0.55, 0.05]) {
    const z = WS_BASE_Z - 0.03, y = topY(z, x0) + 0.012;
    b.box('rubber', x0, y, z - 0.012, x0 + 0.46, y + 0.016, z + 0.01);
  }

  // ---------------- front end (from front 3/4 photos): the hood nose overhangs a recessed full-width chrome grid grille,
  // one round headlamp in a chrome ring at each end, a vertical badge in the middle, rectangular amber parking/indicator
  // lamps in chrome frames under the headlamps, slotted apron, then the blade bumper with the plate hanging below it.
  const ZF = -BODY_END;
  b.quad('grille', [-0.47, 0.565, ZF - 0.012], [0.47, 0.565, ZF - 0.012], [0.47, 0.735, ZF - 0.012], [-0.47, 0.735, ZF - 0.012],
    [[0, 0], [1, 0], [1, 1], [0, 1]], null, [0, 0, -1]);
  b.box('chrome', -0.025, 0.615, ZF - 0.032, 0.025, 0.69, ZF - 0.004, { skip: ['back'] });     // badge
  for (const sx of [-1, 1]) {
    const c = [sx * 0.60, 0.648, 0];
    b.cyl('chrome', 'z', c, 0.103, ZF - 0.004, ZF - 0.04, 10, { capMat: 'chrome' });
    b.cyl('lens', 'z', c, 0.088, ZF - 0.04, ZF - 0.05, 10, { noSide: false,
      capUv: (a) => [0.5 + Math.cos(a) * 0.5 * sx, 0.5 + Math.sin(a) * 0.5] });
    // parking lamp / indicator: amber lens in a chrome frame, under the headlamp
    b.box('chrome', sx * 0.60 - 0.062, 0.488, ZF - 0.022, sx * 0.60 + 0.062, 0.552, ZF + 0.005, { skip: ['back'] });
    b.box('amber', sx * 0.60 - 0.055, 0.495, ZF - 0.030, sx * 0.60 + 0.055, 0.545, ZF - 0.012, { skip: ['back'] });
    // apron air slots between the indicators
    for (const xc of [0.13, 0.36]) b.box('rubber', sx * xc - 0.075, 0.497, ZF - 0.006, sx * xc + 0.075, 0.522, ZF + 0.01, { skip: ['back'] });
  }
  // hood nose: a lip that overhangs the grille and the headlamp rings
  b.box('paint', -0.742, 0.758, ZF - 0.035, 0.742, deckY(ZF) - 0.012, ZF + 0.02, { skip: ['back'] });

  // bumpers: a chrome blade wrapping round the corners, two overriders with rubber tips
  const bumper = (zEnd, dir, y0, y1, ovZ, plateY) => {
    const zf = zEnd + dir * 0.045, zb = zEnd + dir * 0.012;     // face and back of the blade
    const xi = 0.70;
    // front face (centre), corner pieces angled back along the sides
    b.box('chrome', -xi, y0, Math.min(zf, zb), xi, y1, Math.max(zf, zb), { skip: [dir < 0 ? 'back' : 'front'] });
    for (const sx of [-1, 1]) {
      const zc = zEnd - dir * 0.16;   // corner wraps 16 cm back along the side
      const a = [sx * xi, 0, zf], bb = [sx * 0.8055, 0, zEnd - dir * 0.01], c = [sx * 0.8055, 0, zc];
      const ai = [sx * xi, 0, zb], bi = [sx * 0.79, 0, zEnd - dir * 0.03], ci = [sx * 0.79, 0, zc];
      const Y = (p, y) => [p[0], y, p[2]];
      for (const [p, q, h] of [[a, bb, [sx * 0.4, 0, dir]], [bb, c, [sx, 0, 0]]]) b.quad('chrome', Y(p, y0), Y(q, y0), Y(q, y1), Y(p, y1), null, null, h);
      for (const [p, q, h] of [[ai, bi, [-sx * 0.4, 0, -dir]], [bi, ci, [-sx, 0, 0]]]) b.quad('chrome', Y(p, y0), Y(q, y0), Y(q, y1), Y(p, y1), null, null, h);
      b.quad('chrome', Y(a, y1), Y(bb, y1), Y(bi, y1), Y(ai, y1), null, null, [0, 1, 0]);
      b.quad('chrome', Y(bb, y1), Y(c, y1), Y(ci, y1), Y(bi, y1), null, null, [0, 1, 0]);
      b.quad('chrome', Y(a, y0), Y(bb, y0), Y(bi, y0), Y(ai, y0), null, null, [0, -1, 0]);
      b.quad('chrome', Y(bb, y0), Y(c, y0), Y(ci, y0), Y(bi, y0), null, null, [0, -1, 0]);
      b.quad('chrome', Y(c, y0), Y(ci, y0), Y(ci, y1), Y(c, y1), null, null, [0, 0, -dir]);
      // overrider: chrome post with a black rubber face
      const ox = sx * ovZ;
      const zp = zEnd + dir * 0.05;
      b.box('chrome', ox - 0.03, y0 - 0.07, Math.min(zp, zb), ox + 0.03, y1 + 0.08, Math.max(zp, zb), { skip: ['back', 'front'] });
      b.box('rubber', ox - 0.012, y0 - 0.05, Math.min(HALF_L * dir, zp), ox + 0.012, y1 + 0.06, Math.max(HALF_L * dir, zp), { skip: [dir < 0 ? 'back' : 'front'] });
    }
    // licence plate on the bumper / panel
    const pz = dir < 0 ? zf - 0.006 : zEnd + 0.01;
    const py = plateY;
    b.quad('plate', [0.26 * -dir, py, pz], [-0.26 * -dir, py, pz], [-0.26 * -dir, py + 0.112, pz], [0.26 * -dir, py + 0.112, pz],
      [[0, 0], [1, 0], [1, 1], [0, 1]], null, [0, 0, dir]);
  };
  bumper(ZF, -1, 0.40, 0.47, 0.33, 0.27);

  // ---------------- rear end (from rear 3/4 photos and the 4-view drawing): wide, low tail lamps in chrome frames at
  // the corners just under the trunk lid line (red inboard, amber indicator outboard), a small square reverse lamp
  // under each, the plate on the panel between them, the trunk lock above.
  const ZR = BODY_END;
  for (const sx of [-1, 1]) {
    const xo = sx * 0.733, xi = sx * 0.515;
    b.box('chrome', Math.min(xo, xi), 0.632, ZR - 0.01, Math.max(xo, xi), 0.728, ZR + 0.009, { skip: ['front'] });
    b.quad('tail', [xo - sx * 0.007, 0.640, ZR + 0.015], [xi + sx * 0.007, 0.640, ZR + 0.015], [xi + sx * 0.007, 0.720, ZR + 0.015], [xo - sx * 0.007, 0.720, ZR + 0.015],
      [[0, 0], [1, 0], [1, 1], [0, 1]], null, [0, 0, 1]);
    b.box('chrome', sx * 0.615 - 0.045, 0.553, ZR - 0.01, sx * 0.615 + 0.045, 0.612, ZR + 0.009, { skip: ['front'] });
    b.box('reverse', sx * 0.615 - 0.038, 0.560, ZR - 0.01, sx * 0.615 + 0.038, 0.605, ZR + 0.016, { skip: ['front'] });
  }
  // trunk lid shut line across the rear panel, and the lock on the lid
  b.quad('seam', [0.71, 0.757, ZR + 0.004], [-0.71, 0.757, ZR + 0.004], [-0.71, 0.766, ZR + 0.004], [0.71, 0.766, ZR + 0.004], null, null, [0, 0, 1]);
  b.box('chrome', -0.022, 0.795, ZR - 0.01, 0.022, 0.83, ZR + 0.018, { skip: ['front'] });
  bumper(ZR, 1, 0.40, 0.47, 0.33, 0.60);
  // plate lamp on top of the bumper and the exhaust tail pipe (left side, below the bumper)
  b.box('chrome', -0.07, 0.462, ZR + 0.02, 0.07, 0.49, ZR + 0.042, { skip: ['bottom'] });
  b.cyl('rubber', 'z', [-0.45, 0.22, 0], 0.024, ZR - 0.25, ZR + 0.03, 6);

  // ---------------- underbody: fuel tank / axle blocks so the car is not hollow from low angles
  b.box('under', -0.62, FLOOR_Y - 0.06, AXLE_R - 0.08, 0.62, FLOOR_Y, AXLE_R + 0.08, { skip: ['top'] });   // rear axle housing
  b.box('under', -0.40, FLOOR_Y - 0.08, -1.8, 0.40, FLOOR_Y, -0.9, { skip: ['top'] });                    // engine sump / crossmember

  const body = b.build(M);
  body.name = 'body';

  // ---------------- wheels: 155SR13 tyres, painted steel rim, chrome hubcap
  const wheels = [];
  const makeWheel = (side) => {
    const w = new Builder(), seg = 8, r = WR, rRim = 0.178, rCap = 0.095, hw = D.tyreWidth / 2;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
      const P = (rad, a, x) => [x, Math.sin(a) * rad, Math.cos(a) * rad];
      // tread
      w.quad('tyre', P(r, a0, -hw), P(r, a1, -hw), P(r, a1, hw), P(r, a0, hw),
        [[i / seg * 4, 0], [(i + 1) / seg * 4, 0], [(i + 1) / seg * 4, 1], [i / seg * 4, 1]], null, [0, Math.sin(am), Math.cos(am)]);
      // outer sidewall (bulges out a little), rim, hubcap dome
      const ox = hw * side, sw = side * (hw + 0.008);
      w.quad('sidewall', P(r, a0, ox), P(r, a1, ox), P(r * 0.82, a1, sw), P(r * 0.82, a0, sw), null, null, [side, 0, 0]);
      w.quad('sidewall', P(r * 0.82, a0, sw), P(r * 0.82, a1, sw), P(rRim, a1, ox), P(rRim, a0, ox), null, null, [side, 0, 0]);
      // painted steel rim, dished in towards the hub, and a small chrome hubcap dome
      w.quad('rim', P(rRim, a0, ox), P(rRim, a1, ox), P(rCap, a1, ox - side * 0.025), P(rCap, a0, ox - side * 0.025), null, null, [side, 0, 0]);
      w.tri('chrome', P(rCap, a0, ox - side * 0.025), P(rCap, a1, ox - side * 0.025), [ox + side * 0.005, 0, 0], null, null, [side, 0, 0]);
    }
    return w.build(M);
  };
  for (const [ax, track] of [[AXLE_F, D.trackFront], [AXLE_R, D.trackRear]]) {
    for (const side of [-1, 1]) {
      const wg = new THREE.Group();
      wg.name = `wheel_${ax < 0 ? 'F' : 'R'}${side < 0 ? 'L' : 'R'}`;
      wg.rotation.order = 'YXZ';   // spin (x) and steer (y) combine correctly
      const mesh = makeWheel(side);
      wg.add(mesh);
      wg.position.set(side * track / 2, WR, ax);
      wheels.push({ object: wg, radius: WR, front: ax < 0 });
    }
  }

  // ---------------- contact shadow (dithered 1-bit cutout, 6 mm above the ground)
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 4.2), M.shadow);
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.006; shadow.name = 'shadow';
  shadow.visible = opts.shadow !== false;

  const car = new THREE.Group();
  car.name = 'VAZ-2101';
  car.add(body, ...wheels.map((w) => w.object), shadow);
  let tris = 0;
  car.traverse((o) => { if (o.isMesh && o !== shadow) tris += o.geometry.attributes.position.count / 3; });
  car.userData = {
    slug: 'vaz-2101', model: 'VAZ-2101 Zhiguli', variant: 'sedan, 1970-1988',
    dims: { length: D.length, width: D.width, height: D.height, wheelbase: D.wheelbase }, dimensions: { ...D }, wheels, guesses: GUESSES, body, shadow, materials: M,
    triangles: tris, axles: { front: AXLE_F, rear: AXLE_R },
    setColour(rgb) { if (typeof rgb === 'string') rgb = VAZ2101_COLOURS[rgb]; M.paint.color.copy(C(rgb)); M.seam.color.copy(C(rgb.map((v) => v * 0.42))); },
  };
  return car;
}
