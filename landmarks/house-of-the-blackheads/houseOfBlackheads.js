// House of the Blackheads (Melngalvju nams), Town Hall Square, Riga
// Rebuilt state (facade as reconstructed 1995-1999), PS1 / low-poly style.
//
// Conventions: meters, +Y up, north along -Z, origin at the centre of the
// Blackheads House footprint at ground level. All textures are generated
// procedurally on canvas at runtime; there are no external assets.
//
// The main facade faces WEST (-X) onto Town Hall Square (St Peter's spire
// rises behind it in views from the square). The Schwab House adjoins it on
// the SOUTH side (+Z), i.e. on the right when you face the facade.
//
// GUESS markers flag values estimated from photos/memory rather than surveyed
// data. The sandbox this was built in could not reach map or survey sources.
//
// Usage:
//   import { createHouseOfBlackheads, createTownHallSquareSurroundings } from './houseOfBlackheads.js';
//   scene.add(createHouseOfBlackheads());               // house + Schwab House
//   scene.add(createTownHallSquareSurroundings());      // paving, Roland, placeholders

import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Placement and dimensions
// ---------------------------------------------------------------------------
// Footprint from the project map (/riga-map/landmarks.json, slug
// "house-of-the-blackheads", OSM building parts). The 21.5 m main part is a
// 20.35 m x ~24.7 m block whose 20.35 m side faces NNW onto Town Hall Square
// (towards the Town Hall). It holds BOTH the Blackheads House and the Schwab
// House; the split between them (12.4 m + 7.95 m) is a GUESS.
//
// Local frame used while modelling: facade on +Z, Schwab House on +X.
// The returned group is already rotated into map orientation (north = -Z).
export const PLACEMENT = {
  // map metres (x east, y north) of the main block's centre
  mapXY: [-85.33, -183.73],
  // three.js world position for this project's map: (x, 0, -y)
  position: [-85.33, 0, 183.73],
  // rotation applied inside the group so the facade faces NNW
  rotationY: -2.77477,
  facadeFacing: 'NNW (21 deg west of north), towards the Town Hall',
};

// Design space: the facade is drawn on a 15 m wide grid and squeezed to its
// real width, which keeps the drawing code readable.
const BH_DESIGN_W = 15.0;
const SCH_DESIGN_W = 9.0;

export const BLACKHEADS = {
  width: 12.4,      // facade width (from map block, split GUESS)
  depth: 24.7,      // map
  centerX: -3.95,   // local x of its centre within the block
  eave: 10.8,       // top of main cornice                      GUESS
  ridge: 21.5,      // roof ridge = OSM height of main part (map)
  gableTop: 23.8,   // top of the masonry gable                 GUESS
  spireTop: 27.0,   // weathervane tip (published figure ~27 m)
};
export const SCHWAB = {
  width: 7.95,      // remainder of map block                   GUESS
  depth: 19.0,      // GUESS (rear covered by Blackheads annexes)
  centerX: 6.225,
  eave: 13.2,       // GUESS
  ridge: 18.2,      // GUESS
  gableTop: 19.6,   // GUESS
};

// Lower rear/side annexes listed as parts of "Melngalvju nams" in the map,
// in local block coordinates [x, z] (facade +Z, Schwab +X) and height (m).
const ANNEXES = [
  { h: 12.0, pts: [[-10.24, -13.01], [-21.47, -13.9], [-21.5, 1.52], [-10.41, 1.38], [-9.9, -5.67]] },
  { h: 7.0, pts: [[-13.11, 1.42], [-15.48, 1.47], [-15.26, 12.59], [-12.84, 12.45]] },
  { h: 13.0, pts: [[-15.48, 1.47], [-21.5, 1.52], [-21.36, 10.35], [-19.74, 10.33], [-19.6, 12.74], [-15.26, 12.59]] },
  { h: 7.0, pts: [[-10.41, 1.38], [-13.11, 1.42], [-12.84, 12.45], [-10.02, 12.35]] },
  { h: 11.5, pts: [[-19.6, 12.74], [-19.74, 10.33], [-22.44, 10.37], [-22.42, 12.84]] },
];

// ---------------------------------------------------------------------------
// PS1 helpers (exported so other landmark modules can share the look)
// ---------------------------------------------------------------------------

/** Shared uniform for vertex snapping. Set to the internal render resolution / 2. */
export const ps1Snap = { value: new THREE.Vector2(160, 120) };

/** Call when your internal render resolution changes (e.g. 320x240). */
export function setPS1Resolution(w, h) {
  ps1Snap.value.set(w / 2, h / 2);
}

/** Lambert material with nearest-filtered texture and PS1-style vertex jitter. */
export function ps1Material(opts = {}) {
  const m = new THREE.MeshLambertMaterial({ flatShading: false, ...opts });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSnap = ps1Snap;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform vec2 uSnap;\nvoid main() {')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 p = gl_Position;
          p.xy = floor(p.xy / p.w * uSnap + 0.5) / uSnap * p.w;
          gl_Position = p;
        }`
      );
  };
  m.customProgramCacheKey = () => 'ps1';
  return m;
}

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/** Nearest-filtered, non-mipmapped texture: the PS1 look. */
export function ps1Texture(canvas, repeatX = 1, repeatY = 1) {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  return t;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Fill a whole canvas with brick (stretcher bond) with per-pixel noise. */
function paintBrick(ctx, w, h, base, mortar, seed, courseH = 3, brickW = 8) {
  const r = rng(seed);
  const img = ctx.createImageData(w, h);
  const b = hex(base), m = hex(mortar);
  const brickTint = [];
  for (let y = 0; y < h; y++) {
    const course = Math.floor(y / courseH);
    const off = (course % 2) * (brickW >> 1);
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const isMortar = y % courseH === courseH - 1 || (x + off) % brickW === 0;
      const key = course * 1000 + Math.floor((x + off) / brickW);
      if (brickTint[key] === undefined) brickTint[key] = (r() - 0.5) * 34;
      const n = (r() - 0.5) * 14;
      const c = isMortar ? m : b;
      const t = isMortar ? n * 0.5 : brickTint[key] + n;
      img.data[i] = Math.max(0, Math.min(255, c[0] + t));
      img.data[i + 1] = Math.max(0, Math.min(255, c[1] + t * 0.7));
      img.data[i + 2] = Math.max(0, Math.min(255, c[2] + t * 0.6));
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Add speckle noise over whatever is already painted. */
function addNoise(ctx, w, h, amount, seed) {
  const r = rng(seed);
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * amount;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

// Palette (rebuilt facade, read from photos; GUESS on exact tones)
const C = {
  brick: '#93402c',
  brickDark: '#6e2c1f',
  mortar: '#b9a690',
  stone: '#d8ccb0',
  stoneShade: '#a89c84',
  gold: '#d9a93a',
  goldDark: '#8f6a1c',
  glass: '#1d2833',
  glassHi: '#4d6378',
  frame: '#ece6d6',
  door: '#4a2a18',
  zinc: '#5b625c',
  clockBlue: '#1f3d86',
  roof: '#9b4a30',
  roofDark: '#6f2f1d',
  stucco: '#d9c7a3',     // Schwab House GUESS
  stuccoTrim: '#f1ebdd',
  paving: '#8d8a83',
};

// ---------------------------------------------------------------------------
// Facade painter: draws in metres onto a canvas covering [-W/2..W/2] x [0..top]
// ---------------------------------------------------------------------------
class FacadePainter {
  constructor(widthM, heightM, pxPerM) {
    this.W = widthM;
    this.S = pxPerM;
    this.cw = Math.round(widthM * pxPerM);
    this.ch = Math.round(heightM * pxPerM);
    this.top = this.ch / pxPerM;
    this.canvas = makeCanvas(this.cw, this.ch);
    this.g = this.canvas.getContext('2d', { willReadFrequently: true });
    this.g.imageSmoothingEnabled = false;
  }
  X(x) { return (x + this.W / 2) * this.S; }
  Y(y) { return (this.top - y) * this.S; }
  rect(x0, y0, x1, y1, color) {
    const g = this.g;
    g.fillStyle = color;
    const px0 = Math.round(this.X(Math.min(x0, x1)));
    const px1 = Math.round(this.X(Math.max(x0, x1)));
    const py0 = Math.round(this.Y(Math.max(y0, y1)));
    const py1 = Math.round(this.Y(Math.min(y0, y1)));
    g.fillRect(px0, py0, Math.max(1, px1 - px0), Math.max(1, py1 - py0));
  }
  disc(cx, cy, r, color) {
    const g = this.g;
    g.fillStyle = color;
    g.beginPath();
    g.arc(this.X(cx), this.Y(cy), r * this.S, 0, Math.PI * 2);
    g.fill();
  }
  arch(cx, y0, w, h, color) {
    // rectangle with semicircular head; h includes the arch
    const r = w / 2;
    this.rect(cx - r, y0, cx + r, y0 + h - r, color);
    const g = this.g;
    g.fillStyle = color;
    g.beginPath();
    g.arc(this.X(cx), this.Y(y0 + h - r), r * this.S, Math.PI, 0);
    g.fill();
  }
  /** Mullioned window with stone surround. */
  window(cx, y0, w, h, { arched = false, frame = C.stone, crossAt = 0.62, keystone = false } = {}) {
    const f = 0.16;
    if (arched) this.arch(cx, y0 - f, w + 2 * f, h + 2 * f, frame);
    else this.rect(cx - w / 2 - f, y0 - f, cx + w / 2 + f, y0 + h + f, frame);
    if (arched) this.arch(cx, y0, w, h, C.glass);
    else this.rect(cx - w / 2, y0, cx + w / 2, y0 + h, C.glass);
    // reflections (diagonal pixel streaks)
    this.rect(cx - w / 2 + 0.12, y0 + h * 0.55, cx - w / 2 + 0.24, y0 + h * 0.8, C.glassHi);
    this.rect(cx + 0.1, y0 + h * 0.15, cx + 0.2, y0 + h * 0.3, C.glassHi);
    // mullion + transom in white joinery
    this.rect(cx - 0.05, y0, cx + 0.05, y0 + h - (arched ? w * 0.1 : 0), C.frame);
    this.rect(cx - w / 2, y0 + h * crossAt - 0.05, cx + w / 2, y0 + h * crossAt + 0.05, C.frame);
    // small panes (lead lines)
    for (let yy = y0 + 0.35; yy < y0 + h - 0.2; yy += 0.35) {
      this.g.globalAlpha = 0.35;
      this.rect(cx - w / 2, yy, cx + w / 2, yy + 0.02, C.frame);
      this.g.globalAlpha = 1;
    }
    // sill
    this.rect(cx - w / 2 - f - 0.1, y0 - f - 0.12, cx + w / 2 + f + 0.1, y0 - f, C.stoneShade);
    if (keystone) this.rect(cx - 0.15, y0 + h - 0.05, cx + 0.15, y0 + h + f + 0.12, C.stoneShade);
  }
  /** Simple gold strapwork scroll at a step corner. side = +1 / -1 */
  scroll(x, y, side, size = 0.9) {
    // gilded rosette in the step corner
    const cx = x - side * size * 0.55, cy = y + size * 0.5;
    this.disc(cx, cy, size * 0.36, C.gold);
    this.disc(cx, cy, size * 0.2, C.goldDark);
  }
  texture() { return ps1Texture(this.canvas); }
}

// ---------------------------------------------------------------------------
// Stepped-gable outline of the Blackheads facade (half profile, right side)
// ---------------------------------------------------------------------------
function blackheadsProfile(B) {
  const hw = B.width / 2;
  // [x, y] from ground at the right edge up to the apex.     ALL GUESS
  return [
    [hw, 0], [hw, 13.0],        // tier 1 (clock storey)
    [6.0, 13.0], [6.0, 16.0],   // tier 2
    [4.5, 16.0], [4.5, 19.0],   // tier 3
    [3.0, 19.0], [3.0, 21.6],   // tier 4
    [1.4, 21.6], [1.4, 23.0],   // crowning aedicule
    [0, B.gableTop],
  ];
}

function shapeFromHalfProfile(half) {
  const s = new THREE.Shape();
  const left = half.slice().reverse().map(([x, y]) => [-x, y]);
  // go up the right side then down the left side
  s.moveTo(half[0][0], half[0][1]);
  for (let i = 1; i < half.length; i++) s.lineTo(half[i][0], half[i][1]);
  for (let i = 1; i < left.length; i++) s.lineTo(left[i][0], left[i][1]);
  s.closePath();
  return s;
}

/** Remap ShapeGeometry UVs (which default to raw x,y) to a painter's canvas. */
function fitUV(geo, W, top) {
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (pos.getX(i) + W / 2) / W, pos.getY(i) / top);
  }
  uv.needsUpdate = true;
  return geo;
}

// ---------------------------------------------------------------------------
// Textures
// ---------------------------------------------------------------------------
function paintBlackheadsFacade(B) {
  const P = new FacadePainter(B.width, B.gableTop + 0.2, 17);
  paintBrick(P.g, P.cw, P.ch, C.brick, C.mortar, 7, 3, 8);
  const hw = B.width / 2;

  // --- ground storey (0 - 4.6) ---
  P.rect(-hw, 0, hw, 0.7, C.stoneShade);                 // plinth
  P.rect(-hw, 0.62, hw, 0.7, C.stone);
  // quoins at the corners
  for (let y = 0.7; y < B.eave; y += 0.7) {
    const w = (Math.round(y / 0.7) % 2) ? 0.55 : 0.35;
    P.rect(-hw, y, -hw + w, y + 0.6, C.stone);
    P.rect(hw - w, y, hw, y + 0.6, C.stone);
  }
  // central portal: round-arched, stone surround, dark double door
  P.arch(0, 0.7, 3.2, 4.0, C.stone);
  P.arch(0, 0.7, 2.3, 3.5, C.door);
  P.rect(-0.04, 0.7, 0.04, 3.1, '#2a170c');
  for (const s of [-1, 1]) {           // door panels
    P.rect(s * 0.25, 1.0, s * 1.0, 1.9, '#5b3720');
    P.rect(s * 0.25, 2.1, s * 1.0, 3.0, '#5b3720');
  }
  P.rect(-0.18, 4.25, 0.18, 4.75, C.stoneShade);         // keystone
  // ground floor windows
  for (const x of [-5.6, -3.0, 3.0, 5.6]) P.window(x, 1.4, 1.5, 2.5, { keystone: true });
  // string course
  P.rect(-hw, 4.6, hw, 4.95, C.stone);

  // --- hall storey (4.95 - 10.8): tall arched windows ---
  for (const x of [-5.1, -1.7, 1.7, 5.1]) P.window(x, 5.5, 1.5, 3.7, { arched: true, crossAt: 0.55 });
  // statue niches between windows (shadowed backplates, statues are geometry)
  for (const x of [-6.6, -3.4, 3.4, 6.6]) {
    P.arch(x, 5.4, 0.9, 2.6, C.brickDark);
  }
  // Hanseatic coats of arms above the hall windows: Hamburg, Bremen, Lübeck, Riga
  const shields = [
    { x: -5.1, f: (cx, y) => { P.rect(cx - 0.4, y, cx + 0.4, y + 0.8, '#c0272d'); P.rect(cx - 0.2, y + 0.15, cx + 0.2, y + 0.5, '#eee'); P.rect(cx - 0.3, y + 0.5, cx - 0.15, y + 0.65, '#eee'); P.rect(cx + 0.15, y + 0.5, cx + 0.3, y + 0.65, '#eee'); } },
    { x: -1.7, f: (cx, y) => { P.rect(cx - 0.4, y, cx + 0.4, y + 0.8, '#c0272d'); P.rect(cx - 0.05, y + 0.12, cx + 0.05, y + 0.66, '#e8e8e8'); P.rect(cx + 0.05, y + 0.15, cx + 0.2, y + 0.25, '#e8e8e8'); P.disc(cx, y + 0.62, 0.1, '#e8e8e8'); } },
    { x: 1.7, f: (cx, y) => { P.rect(cx - 0.4, y + 0.4, cx + 0.4, y + 0.8, '#f0f0f0'); P.rect(cx - 0.4, y, cx + 0.4, y + 0.4, '#c0272d'); } },
    { x: 5.1, f: (cx, y) => { P.rect(cx - 0.4, y, cx + 0.4, y + 0.8, '#c0272d'); P.rect(cx - 0.28, y + 0.08, cx + 0.28, y + 0.55, '#b8b8b8'); P.rect(cx - 0.12, y + 0.08, cx + 0.12, y + 0.4, '#2a1a10'); P.disc(cx, y + 0.65, 0.09, C.gold); } },
  ];
  for (const s of shields) {
    P.rect(s.x - 0.5, 9.55, s.x + 0.5, 10.55, C.gold);
    s.f(s.x, 9.65);
  }
  // main cornice
  P.rect(-hw, 10.6, hw, 10.95, C.stone);
  P.rect(-hw, 10.55, hw, 10.62, C.stoneShade);

  // --- gable tier 1 (10.95 - 13.0): astronomical clock (disc is geometry) ---
  P.disc(0, 11.95, 1.35, C.gold);
  P.disc(0, 11.95, 1.2, C.goldDark);
  for (const x of [-3.2, 3.2]) P.window(x, 11.3, 0.9, 1.3, { arched: true });
  for (const x of [-5.8, -1.85, 1.85, 5.8]) P.rect(x - 0.18, 10.95, x + 0.18, 13.0, C.stone); // pilasters
  P.rect(-6.0, 12.85, 6.0, 13.15, C.stone);
  P.scroll(6.0, 13.0, 1);
  P.scroll(-6.0, 13.0, -1);

  // --- tier 2 (13.15 - 16.0) ---
  for (const x of [-4.2, -1.4, 1.4, 4.2]) P.rect(x - 0.16, 13.15, x + 0.16, 16.0, C.stone);
  for (const x of [-2.8, 2.8]) P.window(x, 13.7, 0.85, 1.6, { arched: true });
  P.rect(-0.9, 13.6, 0.9, 15.6, C.stone);               // cartouche with gilded relief
  P.disc(0, 14.6, 0.75, C.gold);
  P.disc(0, 14.6, 0.5, C.clockBlue);
  P.disc(0, 14.6, 0.22, C.gold);
  P.rect(-4.5, 15.85, 4.5, 16.15, C.stone);
  P.scroll(4.5, 16.0, 1, 0.8);
  P.scroll(-4.5, 16.0, -1, 0.8);

  // --- tier 3 (16.15 - 19.0) ---
  for (const x of [-2.9, 2.9]) P.rect(x - 0.15, 16.15, x + 0.15, 19.0, C.stone);
  P.window(-1.5, 16.6, 0.7, 1.5, { arched: true });
  P.window(1.5, 16.6, 0.7, 1.5, { arched: true });
  P.rect(-0.35, 16.4, 0.35, 18.7, C.gold);              // gilded central herm
  P.rect(-0.2, 16.6, 0.2, 18.4, C.goldDark);
  P.rect(-3.0, 18.85, 3.0, 19.15, C.stone);
  P.scroll(3.0, 19.0, 1, 0.7);
  P.scroll(-3.0, 19.0, -1, 0.7);

  // --- tier 4 (19.15 - 21.6) ---
  P.disc(0, 20.3, 0.7, C.stone);
  P.disc(0, 20.3, 0.52, C.glass);
  P.rect(-0.04, 19.8, 0.04, 20.8, C.frame);
  P.rect(-1.4, 21.45, 1.4, 21.75, C.stone);
  P.scroll(1.4, 21.6, 1, 0.6);
  P.scroll(-1.4, 21.6, -1, 0.6);

  // --- crowning aedicule ---
  P.rect(-1.0, 21.75, 1.0, 22.95, C.stone);
  P.arch(0, 21.85, 0.9, 1.0, C.gold);                   // gilded sun / emblem panel
  P.arch(0, 21.95, 0.6, 0.8, C.brickDark);
  P.disc(0, 22.35, 0.2, C.gold);

  addNoise(P.g, P.cw, P.ch, 10, 99);
  return P;
}

function paintClockFace() {
  const s = 64;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const cx = s / 2;
  g.fillStyle = C.gold; g.fillRect(0, 0, s, s);
  g.fillStyle = C.clockBlue;
  g.beginPath(); g.arc(cx, cx, 28, 0, Math.PI * 2); g.fill();
  // 24 hour ring with zodiac-like gold ticks
  g.fillStyle = C.gold;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = i % 2 ? 24 : 23;
    g.fillRect(Math.round(cx + Math.cos(a) * r) - 1, Math.round(cx + Math.sin(a) * r) - 1, i % 2 ? 2 : 3, i % 2 ? 2 : 3);
  }
  g.strokeStyle = C.gold; g.lineWidth = 1;
  g.beginPath(); g.arc(cx, cx, 19, 0, Math.PI * 2); g.stroke();
  // inner dial: moon-phase ball + sun
  g.fillStyle = '#0e1d45';
  g.beginPath(); g.arc(cx, cx, 12, 0, Math.PI * 2); g.fill();
  g.fillStyle = C.gold;
  g.beginPath(); g.arc(cx - 4, cx - 3, 4, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#c9c9c9';
  g.beginPath(); g.arc(cx + 5, cx + 4, 3, 0, Math.PI * 2); g.fill();
  // hands
  g.strokeStyle = C.gold; g.lineWidth = 2;
  g.beginPath(); g.moveTo(cx, cx); g.lineTo(cx + 9, cx - 14); g.stroke();
  g.beginPath(); g.moveTo(cx, cx); g.lineTo(cx - 12, cx + 2); g.stroke();
  return ps1Texture(c);
}

function paintBrickTile(seed, withWindows, base = C.brick, plaster = false) {
  // 6 m x 10.8 m tile for side/rear walls
  const S = 12, W = 6, H = 10.8;
  const P = new FacadePainter(W, H, S);
  if (plaster) {
    P.g.fillStyle = base; P.g.fillRect(0, 0, P.cw, P.ch);
    addNoise(P.g, P.cw, P.ch, 14, seed + 7);
  } else {
    paintBrick(P.g, P.cw, P.ch, base, C.mortar, seed, 3, 7);
  }
  P.rect(-3, 0, 3, 0.6, C.stoneShade);
  if (withWindows) {
    P.window(0, 1.6, 1.1, 2.0, {});
    P.window(0, 6.0, 1.1, 2.6, {});
  }
  P.rect(-3, 10.5, 3, 10.8, C.stone);
  addNoise(P.g, P.cw, P.ch, 8, seed + 1);
  return P.texture();
}

function paintRoofTiles(seed, base = C.roof) {
  const w = 32, h = 32;
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  const r = rng(seed);
  const b = hex(base), d = hex(C.roofDark);
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const row = y % 4 === 3;                               // shadow under each course
    const ridge = (x + (Math.floor(y / 4) % 2) * 2) % 4 === 0; // pantile wave
    const n = (r() - 0.5) * 22;
    const col = row ? d : b;
    const k = ridge ? -14 : 0;
    img.data[i] = col[0] + n + k; img.data[i + 1] = col[1] + n * 0.6 + k; img.data[i + 2] = col[2] + n * 0.5 + k;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return ps1Texture(c);
}

function paintSchwabFacade(S) {
  const P = new FacadePainter(S.width, S.gableTop + 0.2, 17);
  const g = P.g;
  g.fillStyle = C.stucco; g.fillRect(0, 0, P.cw, P.ch);
  const hw = S.width / 2;
  // rusticated ground floor
  P.rect(-hw, 0, hw, 4.2, '#c9b691');
  for (let y = 0.6; y < 4.2; y += 0.55) P.rect(-hw, y, hw, y + 0.05, '#ad9a76');
  P.rect(-hw, 0, hw, 0.5, C.stoneShade);
  // shop window + door (GUESS)
  P.arch(-2.0, 0.5, 3.2, 3.2, C.stuccoTrim);
  P.arch(-2.0, 0.6, 2.8, 2.95, C.glass);
  P.rect(-2.05, 0.6, -1.95, 3.1, C.frame);
  P.arch(2.6, 0.5, 1.9, 3.3, C.stuccoTrim);
  P.arch(2.6, 0.5, 1.5, 3.05, C.door);
  P.rect(-hw, 4.2, hw, 4.5, C.stuccoTrim);
  // three upper floors, 3 windows each
  const floors = [5.0, 8.0, 10.9];
  for (const [fi, y] of floors.entries()) {
    for (const x of [-2.8, 0, 2.8]) {
      P.window(x, y, 1.2, fi === 0 ? 2.2 : 2.0, { frame: C.stuccoTrim, keystone: true });
      if (fi === 0) P.rect(x - 0.9, y + 2.55, x + 0.9, y + 2.7, C.stuccoTrim);  // pediment hint
    }
  }
  // pilasters
  for (const x of [-hw + 0.25, -1.4, 1.4, hw - 0.25]) P.rect(x - 0.22, 4.5, x + 0.22, 13.0, '#e5d8bc');
  P.rect(-hw, 12.95, hw, 13.35, C.stuccoTrim);           // cornice
  // gable: oval window + niche
  P.disc(0, 15.2, 0.75, C.stuccoTrim);
  P.disc(0, 15.2, 0.58, C.glass);
  P.rect(-0.05, 14.65, 0.05, 15.75, C.frame);
  P.rect(-2.4, 16.75, 2.4, 17.0, C.stuccoTrim);
  P.arch(0, 17.3, 0.6, 1.2, '#b9a47e');
  addNoise(P.g, P.cw, P.ch, 9, 31);
  return P;
}

function paintPaving(seed) {
  const s = 64;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');
  const r = rng(seed);
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const i = (y * s + x) * 4;
    // fan-less simple setts: 4x4 px stones with dark joints
    const bx = (x + (Math.floor(y / 4) % 2) * 2) % 4, by = y % 4;
    const joint = bx === 0 || by === 0;
    const base = joint ? 70 : 128 + Math.sin(Math.floor((x + (Math.floor(y / 4) % 2) * 2) / 4) * 12.9 + Math.floor(y / 4) * 78.2) * 16;
    const n = (r() - 0.5) * 16;
    img.data[i] = base + n + 4; img.data[i + 1] = base + n; img.data[i + 2] = base + n - 6;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return ps1Texture(c);
}

function paintWeathervane() {
  // St George slaying the dragon, as a flat gilded cut-out (alpha tested)
  const w = 32, h = 32;
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = C.gold;
  g.fillRect(7, 14, 15, 6);   // horse body
  g.fillRect(20, 9, 4, 7);    // neck
  g.fillRect(22, 8, 6, 3);    // head
  g.fillRect(8, 20, 2, 7); g.fillRect(19, 20, 2, 7); // legs
  g.fillRect(5, 14, 3, 7);    // tail
  g.fillRect(13, 6, 4, 8);    // rider
  g.fillRect(14, 3, 3, 3);    // head
  g.fillRect(16, 9, 14, 1);   // lance
  g.fillRect(24, 24, 7, 3);   // dragon
  g.fillRect(28, 21, 3, 3);
  return ps1Texture(c);
}

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------
class Builder {
  constructor() { this.parts = new Map(); }
  add(geo, mat, matrix) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.clearGroups();
    if (matrix) g.applyMatrix4(matrix);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
  }
  box(w, h, d, x, y, z, mat, ry = 0) {
    const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    this.add(new THREE.BoxGeometry(w, h, d), mat, m);
  }
  /** Copy every part of another builder in, transformed. */
  absorb(other, matrix) {
    for (const [mat, geos] of other.parts) for (const g of geos) this.add(g, mat, matrix);
  }
  /** One merged mesh per material: few draw calls, like a real PS1 scene. */
  build(name) {
    const group = new THREE.Group();
    group.name = name;
    for (const [mat, geos] of this.parts) {
      const merged = mergeSimple(geos);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `${name}:${mat.name || 'mat'}`;
      group.add(mesh);
    }
    return group;
  }
}

/** Concatenate non-indexed geometries with position/normal/uv (no addons needed). */
function mergeSimple(geos) {
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    let n = 0;
    for (const g of geos) n += g.attributes[name].count * size;
    const arr = new Float32Array(n);
    let o = 0;
    for (const g of geos) {
      const a = g.attributes[name];
      for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) arr[o++] = a.array[i * a.itemSize + k];
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  out.computeBoundingSphere();
  return out;
}

const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

/** Quad wall in the XY plane facing +Z, then transformed. */
function wallQuad(w, h, uRepeat = 1, vRepeat = 1) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uRepeat, uv.getY(i) * vRepeat);
  return g;
}

/** Gable roof running along Z, eaves at +/-hw, ridge at x=0. */
function addGableRoof(b, mat, hw, eave, ridge, z0, z1, overhang = 0.35) {
  const len = z1 - z0;
  const run = hw + overhang;
  const rise = (ridge - eave) * (run / hw);
  const slope = Math.hypot(run, rise);
  const ang = Math.atan2(rise, run);
  for (const s of [-1, 1]) {
    const g = wallQuad(slope, len, slope / 2.5, len / 2.5);
    const m = new THREE.Matrix4()
      .makeTranslation(s * run / 2, ridge - rise / 2, (z0 + z1) / 2)
      .multiply(new THREE.Matrix4().makeRotationZ(-s * ang))
      .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
    if (s < 0) m.multiply(new THREE.Matrix4().makeRotationZ(Math.PI)); // keep normals outward
    b.add(g, mat, m);
  }
  // ridge cap
  b.box(0.35, 0.25, len, 0, ridge + 0.05, (z0 + z1) / 2, mat);
}

function triangleGable(hw, eave, ridge) {
  const s = new THREE.Shape();
  s.moveTo(-hw, eave); s.lineTo(hw, eave); s.lineTo(0, ridge); s.closePath();
  return s;
}

function obelisk(b, x, y, z, matStone, matGold, h = 1.3) {
  b.box(0.5, 0.25, 0.5, x, y + 0.125, z, matStone);
  const cone = new THREE.ConeGeometry(0.24, h, 4);
  b.add(cone, matStone, new THREE.Matrix4().makeRotationY(Math.PI / 4).setPosition(x, y + 0.25 + h / 2, z));
  b.add(new THREE.OctahedronGeometry(0.16, 0), matGold, T(x, y + 0.3 + h, z));
}

/** Low-poly standing figure on a console. kind: neptune|mercury|unity|peace */
function statue(b, kind, x, y, z, mat, matGold) {
  b.box(0.8, 0.3, 0.55, x, y + 0.15, z, mat);                       // console
  const base = y + 0.3;
  b.add(new THREE.CylinderGeometry(0.22, 0.34, 1.15, 5), mat, T(x, base + 0.575, z));   // robe / legs
  b.add(new THREE.CylinderGeometry(0.2, 0.22, 0.55, 5), mat, T(x, base + 1.42, z));     // torso
  b.add(new THREE.IcosahedronGeometry(0.15, 0), mat, T(x, base + 1.85, z));             // head
  const arm = (side, ang) => {
    const m = new THREE.Matrix4().makeTranslation(x + side * 0.27, base + 1.45, z + 0.05)
      .multiply(new THREE.Matrix4().makeRotationZ(side * ang))
      .multiply(T(0, -0.25, 0));
    b.add(new THREE.BoxGeometry(0.11, 0.55, 0.11), mat, m);
  };
  switch (kind) {
    case 'neptune':   // trident held upright
      arm(1, 2.6); arm(-1, 0.2);
      b.box(0.05, 2.3, 0.05, x + 0.42, base + 1.2, z + 0.1, mat);
      for (const dx of [-0.12, 0, 0.12]) b.box(0.04, 0.3, 0.04, x + 0.42 + dx, base + 2.4, z + 0.1, mat);
      b.box(0.28, 0.04, 0.04, x + 0.42, base + 2.26, z + 0.1, mat);
      break;
    case 'mercury':   // caduceus + winged hat
      arm(-1, 2.5); arm(1, 0.3);
      b.box(0.04, 1.2, 0.04, x - 0.42, base + 2.0, z + 0.1, mat);
      b.add(new THREE.OctahedronGeometry(0.08, 0), matGold, T(x - 0.42, base + 2.65, z + 0.1));
      b.box(0.42, 0.05, 0.12, x, base + 1.95, z, mat);
      break;
    case 'unity':     // clasped hands / bundle of rods
      arm(1, 0.9); arm(-1, 0.9);
      b.box(0.18, 0.7, 0.18, x, base + 1.15, z + 0.25, mat);
      break;
    case 'peace':     // palm branch raised
    default:
      arm(1, 2.4); arm(-1, 0.4);
      b.add(new THREE.ConeGeometry(0.14, 0.7, 4), matGold, T(x + 0.4, base + 2.25, z + 0.1));
      break;
  }
}

// ---------------------------------------------------------------------------
// Main builders
// ---------------------------------------------------------------------------

/** Planar UVs for walls: u along the wall (metres / tileW), v = height / tileH. */
function wallUV(geo, tileW, tileH) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const horiz = Math.abs(n.getY(i)) > 0.5;
    if (horiz) uv.setXY(i, p.getX(i) / tileW, p.getZ(i) / tileW);
    else if (Math.abs(n.getX(i)) > Math.abs(n.getZ(i))) uv.setXY(i, p.getZ(i) / tileW, p.getY(i) / tileH);
    else uv.setXY(i, p.getX(i) / tileW, p.getY(i) / tileH);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Build the House of the Blackheads with the adjoining Schwab House and the
 * lower annexes that the map lists as parts of the same building.
 * Returned group: metres, +Y up, north = -Z, origin at the centre of the
 * 20.35 m x 24.7 m main block at ground level. Place it at PLACEMENT.position.
 * @param {object} [opts]
 * @param {boolean} [opts.schwab=true]   include the Schwab House
 * @param {boolean} [opts.annexes=true]  include the low rear/side annexes
 * @returns {THREE.Group}
 */
export function createHouseOfBlackheads(opts = {}) {
  const { schwab = true, annexes = true } = opts;
  const B = { ...BLACKHEADS, width: BH_DESIGN_W };   // design space
  const S = { ...SCHWAB, width: SCH_DESIGN_W };
  const hw = B.width / 2, fz = BLACKHEADS.depth / 2;   // facade at +Z

  // materials
  const facadeP = paintBlackheadsFacade(B);
  const mFacade = ps1Material({ map: facadeP.texture(), name: 'blackheadsFacade' });
  const mBrick = ps1Material({ map: paintBrickTile(3, false), name: 'brick' });
  const mBrickWin = ps1Material({ map: paintBrickTile(5, true), name: 'brickWindows' });
  const mPlasterWin = ps1Material({ map: paintBrickTile(9, true, '#cdbb9a', true), name: 'plasterWindows' });
  const mRoof = ps1Material({ map: paintRoofTiles(11), name: 'roof' });
  const mFlat = ps1Material({ color: '#4d4a48', name: 'flatRoof' });
  const mStone = ps1Material({ color: C.stone, name: 'stone' });
  const mGold = ps1Material({ color: C.gold, emissive: '#3a2a05', name: 'gold' });
  const mZinc = ps1Material({ color: C.zinc, name: 'zinc' });
  const mClock = ps1Material({ map: paintClockFace(), name: 'clock' });
  const mVane = ps1Material({ map: paintWeathervane(), alphaTest: 0.5, side: THREE.DoubleSide, name: 'vane' });

  // ---------------- Blackheads House, built in 15 m design space -------------
  const b = new Builder();
  {
    const side = wallQuad(B.depth, B.eave, B.depth / 6, 1);
    b.add(side, mBrickWin, new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(-hw + 0.015, B.eave / 2, 0));   // 1.5 cm inside the gable slab's side face, not in its plane
    const back = wallQuad(B.width, B.eave, B.width / 6, 1);
    b.add(back, mBrickWin, new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, B.eave / 2, -fz));
    const g = new THREE.ShapeGeometry(triangleGable(hw, B.eave, B.ridge));
    const uv = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 6, p.getY(i) / 10.8);
    b.add(g, mBrick, new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, 0, -fz));
  }
  addGableRoof(b, mRoof, hw, B.eave, B.ridge, -fz - 0.3, fz - 0.4);

  // front stepped gable: thick brick slab + painted facade skin
  const shape = shapeFromHalfProfile(blackheadsProfile(B));
  {
    const slab = new THREE.ExtrudeGeometry(shape, { depth: 0.7, bevelEnabled: false, curveSegments: 1 });
    const uv = slab.attributes.uv, p = slab.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) / 6, p.getY(i) / 10.8);
    b.add(slab, mBrick, T(0, 0, fz - 0.7));
    const skin = fitUV(new THREE.ShapeGeometry(shape, 1), B.width, facadeP.top);
    b.add(skin, mFacade, T(0, 0, fz + 0.02));
  }

  const front = fz;
  b.box(B.width + 0.2, 0.35, 0.3, 0, 4.78, front + 0.12, mStone);       // string course
  b.box(B.width + 0.4, 0.4, 0.45, 0, 10.75, front + 0.2, mStone);       // main cornice
  for (const [hwT, y] of [[6.0, 13.0], [4.5, 16.0], [3.0, 19.0], [1.4, 21.6]]) {
    b.box(hwT * 2 + 0.3, 0.3, 0.35, 0, y, front + 0.12, mStone);        // tier cornices
  }
  b.box(B.width + 0.1, 0.7, 0.2, 0, 0.35, front + 0.08, mStone);        // plinth
  for (let i = 0; i < 3; i++) b.box(3.6 - i * 0.3, 0.17, 0.5, 0, 0.085 + i * 0.17, front + 1.25 - i * 0.45, mStone); // steps
  for (const s of [-1, 1]) b.box(0.4, 3.2, 0.2, s * 1.38, 2.3, front + 0.08, mStone);   // portal jambs
  for (const x of [-5.6, -3.0, 3.0, 5.6]) b.box(1.9, 0.12, 0.25, x, 1.2, front + 0.1, mStone);
  for (const x of [-5.1, -1.7, 1.7, 5.1]) b.box(1.9, 0.12, 0.25, x, 5.3, front + 0.1, mStone);

  // obelisks with gilded balls on every step corner
  for (const s of [-1, 1]) {
    obelisk(b, s * (hw - 0.25), 13.15, front - 0.25, mStone, mGold, 1.4);
    obelisk(b, s * 5.75, 16.15, front - 0.25, mStone, mGold, 1.2);
    obelisk(b, s * 4.25, 19.15, front - 0.25, mStone, mGold, 1.1);
    obelisk(b, s * 2.75, 21.75, front - 0.25, mStone, mGold, 1.0);
    obelisk(b, s * 1.2, 23.0, front - 0.2, mStone, mGold, 0.6);   // 5 cm proud of the aedicule face
  }

  // astronomical clock: gilded rim + painted dial
  b.add(new THREE.CylinderGeometry(1.15, 1.15, 0.12, 16), mGold,
    new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 11.95, front + 0.07));
  b.add(new THREE.CircleGeometry(1.05, 16), mClock, T(0, 11.95, front + 0.135));

  // four zinc statues (Volz workshop): Neptune, Mercury, Unity, Peace.
  // Left-to-right order as seen from the square is a GUESS.
  const kinds = ['neptune', 'unity', 'peace', 'mercury'];
  [-6.6, -3.4, 3.4, 6.6].forEach((x, i) => statue(b, kinds[i], x, 5.4, front + 0.35, mZinc, mGold));

  // crowning spire + St George weathervane
  b.box(1.0, 0.35, 0.8, 0, B.gableTop + 0.05, front - 0.35, mStone);
  b.add(new THREE.CylinderGeometry(0.05, 0.28, 2.0, 6), mGold, T(0, B.gableTop + 1.2, front - 0.35));
  b.add(new THREE.OctahedronGeometry(0.22, 0), mGold, T(0, B.gableTop + 2.2, front - 0.35));
  b.box(0.05, 0.9, 0.05, 0, B.gableTop + 2.6, front - 0.35, mGold);
  b.add(new THREE.PlaneGeometry(1.0, 1.0), mVane, T(0, B.spireTop - 0.5, front - 0.35));

  // ---------------- Schwab House, built in 9 m design space ------------------
  const sb = new Builder();
  if (schwab) {
    const shw = S.width / 2;
    const sz0 = fz - S.depth;
    const schP = paintSchwabFacade(S);
    const mSch = ps1Material({ map: schP.texture(), name: 'schwabFacade' });
    const mStucco = ps1Material({ color: C.stucco, name: 'stucco' });
    const mTrim = ps1Material({ color: C.stuccoTrim, name: 'stuccoTrim' });
    const mRoofS = ps1Material({ map: paintRoofTiles(23, '#8c4632'), name: 'roofSchwab' });

    const gs = new THREE.Shape();
    gs.moveTo(-shw, 0);
    gs.lineTo(shw, 0);
    gs.lineTo(shw, S.eave);
    gs.lineTo(shw - 0.6, S.eave);
    gs.quadraticCurveTo(2.6, S.eave + 0.2, 2.6, 15.6);   // lower volute
    gs.lineTo(2.6, 16.9);
    gs.lineTo(2.3, 16.9);
    gs.quadraticCurveTo(1.0, 17.1, 1.0, 18.6);           // upper volute
    gs.lineTo(0.5, 18.9);
    gs.lineTo(0, S.gableTop);
    gs.lineTo(-0.5, 18.9);
    gs.lineTo(-1.0, 18.6);
    gs.quadraticCurveTo(-1.0, 17.1, -2.3, 16.9);
    gs.lineTo(-2.6, 16.9);
    gs.lineTo(-2.6, 15.6);
    gs.quadraticCurveTo(-2.6, S.eave + 0.2, -shw + 0.6, S.eave);
    gs.lineTo(-shw, S.eave);
    gs.closePath();

    sb.add(new THREE.ExtrudeGeometry(gs, { depth: 0.6, bevelEnabled: false, curveSegments: 3 }), mStucco, T(0, 0, fz - 0.6));
    sb.add(fitUV(new THREE.ShapeGeometry(gs, 3), S.width, schP.top), mSch, T(0, 0, fz + 0.02));
    sb.add(wallQuad(S.depth, S.eave, S.depth / 6, S.eave / 10.8), mPlasterWin, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(shw - 0.015, S.eave / 2, fz - S.depth / 2));
    sb.add(wallQuad(S.width, S.eave), mStucco, new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, S.eave / 2, sz0));
    sb.add(new THREE.ShapeGeometry(triangleGable(shw, S.eave, S.ridge)), mStucco, new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, 0, sz0));
    addGableRoof(sb, mRoofS, shw, S.eave, S.ridge, sz0 - 0.3, fz - 0.4);
    sb.box(S.width + 0.3, 0.35, 0.4, 0, S.eave + 0.05, fz + 0.15, mTrim);
    sb.box(S.width + 0.1, 0.3, 0.25, 0, 4.35, fz + 0.1, mTrim);
    for (const y of [4.85, 7.85, 10.75]) for (const x of [-2.8, 0, 2.8]) sb.box(1.6, 0.12, 0.22, x, y, fz + 0.1, mTrim);
    sb.add(new THREE.ConeGeometry(0.2, 0.9, 4), mTrim, T(0, S.gableTop + 0.4, fz - 0.3));
    sb.add(new THREE.OctahedronGeometry(0.15, 0), mGold, T(0, S.gableTop + 0.95, fz - 0.3));
    for (const s of [-1, 1]) sb.add(new THREE.OctahedronGeometry(0.2, 0), mTrim, T(s * 2.6, 17.15, fz - 0.2));
    // Schwab's own rear end sits against the taller Blackheads annex; fill
    // the gap between its rear wall and the block's back with a plain mass.
    const gapD = BLACKHEADS.depth - S.depth;
    const fill = wallUV(new THREE.BoxGeometry(S.width, 10.5, gapD), 6, 10.8);
    sb.add(fill, mPlasterWin, T(0, 5.25, -fz + gapD / 2));
    sb.add(new THREE.PlaneGeometry(S.width, gapD), mFlat,
      new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, 10.51, -fz + gapD / 2));
  }

  // ---------------- combine at real widths -----------------------------------
  const all = new Builder();
  const squeeze = (k) => new THREE.Matrix4().makeScale(k, 1, 1);
  all.absorb(b, T(BLACKHEADS.centerX, 0, 0).multiply(squeeze(BLACKHEADS.width / BH_DESIGN_W)));
  all.absorb(sb, T(SCHWAB.centerX, 0, 0).multiply(squeeze(SCHWAB.width / SCH_DESIGN_W)));

  // ---------------- annexes from the map footprint ---------------------------
  if (annexes) {
    for (const a of ANNEXES) {
      const sh = new THREE.Shape(a.pts.map(([x, z]) => new THREE.Vector2(x, -z)));
      const geo = new THREE.ExtrudeGeometry(sh, { depth: a.h, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);                        // shape y -> -z, extrude -> +y
      geo.computeVertexNormals();
      const walls = wallUV(geo, 6, 10.8);
      all.add(walls, mPlasterWin);
      const roof = new THREE.ShapeGeometry(sh);
      roof.rotateX(-Math.PI / 2);
      all.add(roof, mFlat, T(0, a.h + 0.02, 0));
    }
  }

  const local = all.build('HouseOfBlackheads');
  local.rotation.y = PLACEMENT.rotationY;            // facade (+Z) -> NNW
  const group = new THREE.Group();
  group.name = 'HouseOfBlackheads';
  group.add(local);
  group.userData = {
    landmark: 'House of the Blackheads (Melngalvju nams) + Schwab House',
    state: 'rebuilt-1999',
    placement: PLACEMENT,
    // same convention as the other landmark modules: tb.position.fromArray(userData.mapPosition)
    mapPosition: PLACEMENT.position,
    note: 'Footprint and ridge height from the project map; facade details are estimates (GUESS in source).',
  };
  return group;
}

/**
 * Town Hall Square context in the SAME frame as createHouseOfBlackheads()
 * (add both to one parent placed at PLACEMENT.position). Contains a paving
 * patch for the viewer, the Roland statue (replica, re-erected 1999) and the
 * Latvian Riflemen monument (1971). Positions are GUESSES.
 * @param {object} [opts]
 * @param {boolean} [opts.paving=true]  paving patch (the game map may have its own ground)
 */
export function createTownHallSquareSurroundings(opts = {}) {
  const { paving = true } = opts;
  const b = new Builder();
  // Ground uses mipmaps (nearest) to avoid shimmering moire at distance.
  const paveTex = paintPaving(5);
  paveTex.generateMipmaps = true;
  paveTex.minFilter = THREE.NearestMipmapNearestFilter;
  const mPave = ps1Material({ map: paveTex, name: 'paving' });
  const mStone = ps1Material({ color: C.stone, name: 'stone' });
  const mGranite = ps1Material({ color: '#6b4a44', name: 'redGranite' });
  const mRoland = ps1Material({ color: '#8b8f88', name: 'rolandStone' });

  // local frame: facade at z = +12.35, square extends towards +z
  if (paving) {
    const w = 90, d = 90;
    const g = new THREE.PlaneGeometry(w, d);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 4, uv.getY(i) * d / 4);
    b.add(g, mPave, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, -0.01, 25));
  }

  // Roland, mid-square in front of the Blackheads facade. GUESS: ~16 m out.
  {
    const x = BLACKHEADS.centerX - 2, z = 28;
    b.box(2.2, 0.4, 2.2, x, 0.2, z, mStone);
    b.box(1.5, 2.6, 1.5, x, 1.7, z, mStone);
    b.box(1.8, 0.3, 1.8, x, 3.15, z, mStone);
    b.add(new THREE.CylinderGeometry(0.4, 0.5, 2.0, 6), mRoland, T(x, 4.3, z));
    b.add(new THREE.IcosahedronGeometry(0.28, 0), mRoland, T(x, 5.55, z));
    b.box(0.12, 2.4, 0.08, x + 0.55, 4.8, z, mRoland);                                 // raised sword
    b.box(0.8, 1.1, 0.15, x - 0.45, 4.3, z + 0.35, mRoland);                           // shield
  }

  // Latvian Riflemen monument, by the Riflemen (Occupation) Museum, west of
  // the Schwab House. GUESS position.
  {
    const x = 26, z = 20;
    b.box(6, 0.5, 3, x, 0.25, z, mGranite);
    for (const dx of [-1.6, 0, 1.6]) {
      b.box(1.2, 4.6, 1.1, x + dx, 2.8, z, mGranite);
      b.add(new THREE.IcosahedronGeometry(0.45, 0), mGranite, T(x + dx, 5.5, z));
    }
  }

  const local = b.build('TownHallSquare');
  local.rotation.y = PLACEMENT.rotationY;
  const g = new THREE.Group();
  g.name = 'TownHallSquare';
  g.add(local);
  g.userData = { note: 'Context props; positions are estimates.', mapPosition: PLACEMENT.position };
  return g;
}

export default createHouseOfBlackheads;
