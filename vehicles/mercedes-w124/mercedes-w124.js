// Mercedes-Benz W124 saloon (E-Class / 200-300E, 1985-1995), low-poly PS1-era model for "Rīga 1994".
// Everything here is generated in code: geometry from measured proportions, textures painted pixel by pixel.
// No trademark badges (no star, no lettering).
//
// Convention (shared by all vehicles): ES module, THREE.Group, metres, +Y up, forward = -Z,
// origin at ground level, centred on the car's length and width.
//
// Usage:
//   import { createMercedesW124, spinWheels } from './mercedes-w124.js';
//   const car = createMercedesW124({ paint: 'silver' });   // or paint: [r,g,b] (display-space 0..1)
//   scene.add(car);
//   spinWheels(car, metresTravelled);                        // roll the wheels when the car moves
//
// Material convention (same idea as art-direction/colville-ps1.js): texture alpha 255 = surface takes the
// paint tint (vertex colour), alpha 128 = untinted (glass, rubber, chrome, lamps, grey cladding).
// Colours are display-space values meant for renderer.outputColorSpace = LinearSRGBColorSpace,
// as in the shared Colville pipeline (texture x tint x light, no sRGB conversion).

import * as THREE from 'three';

// ---------------------------------------------------------------- measurements (metres)
export const W124 = {
  length: 4.740, width: 1.740, height: 1.440, wheelbase: 2.800,
  trackFront: 1.497, trackRear: 1.491,
  tyreRadius: 0.317, tyreWidth: 0.195,          // 195/65 R15
  frontOverhang: 0.74,                          // measured off a side photo, scaled by the wheelbase (rear = 1.20)
};

// Period colours, toned down for the Colville palette (display-space RGB). Names are descriptive, not paint codes.
export const W124_PAINTS = {
  silver: [0.70, 0.72, 0.73],     // astral / smoke silver, the most common used import
  black:  [0.17, 0.18, 0.20],     // never true black (Colville rule)
  blue:   [0.24, 0.30, 0.42],     // dark blue metallic
  ivory:  [0.88, 0.82, 0.64],     // taxi ivory
  red:    [0.62, 0.17, 0.14],     // signal red
  green:  [0.30, 0.38, 0.34],     // dark green-grey metallic
  beige:  [0.76, 0.70, 0.58],     // champagne / sand
};

// ---------------------------------------------------------------- small helpers
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function lerpTable(t, x) {          // piecewise-linear lookup in [[x, y], ...]
  if (x <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (x <= t[i][0]) {
    const [x0, y0] = t[i - 1], [x1, y1] = t[i];
    return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return t[t.length - 1][1];
}
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- texture atlas (256 x 256, painted in code)
const S = 256;
// regions [x, y, w, h] in pixels, y measured from the top of the image
const R = {
  SIDE:   [0, 0, 256, 64],     // whole flank, s = 0..L horizontally, height 1.05 m (top) .. 0.15 m (bottom)
  FRONT:  [0, 64, 128, 48],    // front face, x -0.9..0.9, height 0.82..0.15
  REAR:   [128, 64, 128, 48],  // rear face, same mapping
  PAINT:  [0, 112, 8, 8],
  DARK:   [8, 112, 8, 8],
  BLACK:  [16, 112, 8, 8],
  CHROME: [24, 112, 8, 8],
  GREY:   [0, 120, 8, 8],      // cladding grey
  WSCR:   [32, 112, 32, 32],   // windscreen
  RWIN:   [64, 112, 32, 32],   // rear window
  SGLASS: [96, 112, 32, 16],   // side glass
  GRILLE: [96, 160, 64, 26],   // chrome surround, horizontal louvres, centre bar
  HEAD:   [160, 144, 48, 26],  // headlamp + amber indicator (outboard end of the region)
  TAIL:   [208, 144, 48, 26],  // tail lamp, inboard edge at u = 0
  AMBER:  [96, 192, 8, 8],
  RED:    [104, 192, 8, 8],
  PLATE:  [208, 112, 48, 12],
  WHEEL:  [0, 144, 64, 64],
  TREAD:  [64, 144, 32, 8],
  MIRGL:  [96, 128, 16, 8],    // mirror glass
};
function uvIn(r, u, v) {   // u,v in 0..1 inside region r, v = 1 at the region's top
  const iu = 0.5 / r[2], iv = 0.5 / r[3];
  u = clamp(u, iu, 1 - iu); v = clamp(v, iv, 1 - iv);
  return [(r[0] + u * r[2]) / S, 1 - (r[1] + (1 - v) * r[3]) / S];
}

let _atlas = null;
function buildAtlas() {
  if (_atlas) return _atlas;
  const px = new Uint8Array(S * S * 4), rnd = mulberry(124);
  const TINT = 255, LIT = 128;
  const set = (x, y, c, a = TINT) => {
    x |= 0; y |= 0; if (x < 0 || y < 0 || x >= S || y >= S) return;
    const i = ((S - 1 - y) * S + x) * 4;
    px[i] = clamp(c[0], 0, 255); px[i + 1] = clamp(c[1], 0, 255); px[i + 2] = clamp(c[2], 0, 255); px[i + 3] = a;
  };
  const g = (v) => [v, v, v];
  const rect = (r, x, y, w, h, c, a = TINT, n = 0) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const d = n ? (rnd() - 0.5) * n : 0;
      set(r[0] + x + i, r[1] + y + j, [c[0] + d, c[1] + d, c[2] + d], a);
    }
  };
  const fill = (r, c, a = TINT, n = 0) => rect(r, 0, 0, r[2], r[3], c, a, n);

  // plain swatches
  fill(R.PAINT, g(232), TINT, 6);
  fill(R.DARK, [34, 34, 36], LIT, 4);
  fill(R.BLACK, [40, 41, 44], LIT, 4);
  fill(R.CHROME, [214, 216, 214], LIT, 10);
  fill(R.GREY, [96, 98, 98], LIT, 6);

  // ---- flank: paint, shoulder crease, door shut lines, handles, grey "Sacco" cladding, lamp wraps
  //      (heights and stations measured off a straight side photo of a W124 saloon, scaled by the 2.80 m wheelbase)
  {
    const r = R.SIDE, L = W124.length;
    const yp = (h) => Math.round((1.05 - h) / 0.90 * r[3]);
    const xp = (s) => Math.round(s / L * r[2]);
    const line = (s, top, bot) => rect(r, xp(s), yp(top), 1, yp(bot) - yp(top), g(118));
    fill(r, g(232), TINT, 6);
    // shoulder crease ~0.74 m, running nose to tail: a light line over a soft shade
    rect(r, 0, yp(0.745), r[2], 1, g(248)); rect(r, 0, yp(0.745) + 1, r[2], 2, g(212), TINT, 4);
    // door shut lines: front door leading edge, B-pillar split, rear door trailing edge stepping round the arch
    line(1.37, 0.94, 0.22); line(2.43, 0.97, 0.22); line(3.41, 0.99, 0.71);
    for (let k = 0; k < 7; k++) set(r[0] + xp(3.41) - k, r[1] + yp(0.71) + k, g(118));
    line(xp(3.41) / r[2] * L - 7 / r[2] * L, 0.62, 0.22);
    // flush pull handles toward the rear edge of each door, a little below the crease line
    for (const s of [2.17, 3.17]) { rect(r, xp(s), yp(0.835), 7, 2, g(240), LIT); rect(r, xp(s), yp(0.835) + 2, 7, 1, g(84), LIT); }
    // amber side repeater on the front wing, just above the cladding behind the arch
    rect(r, xp(1.17), yp(0.585), 3, 2, [226, 140, 50], LIT);
    // tail lamp wrap on the rear quarter: amber over red, ribbed
    for (let y = yp(0.83); y < yp(0.645); y++) for (let x = xp(4.61); x < r[2]; x++) {
      const top = y < yp(0.755), rib = (y & 1) ? 0.82 : 1;
      set(r[0] + x, r[1] + y, (top ? [222, 138, 46] : [178, 40, 36]).map((v) => v * rib), LIT);
    }
    // headlamp / indicator wrap on the front wing corner
    for (let y = yp(0.785); y < yp(0.575); y++) for (let x = 0; x < xp(0.06); x++) set(r[0] + x, r[1] + y, [222, 136, 48], LIT);
    // grey protective cladding below 0.525 m (1989-93 cars): bright top lip, dark groove, faint ribs
    const c0 = yp(0.525);
    rect(r, 0, c0, r[2], r[3] - c0, [98, 100, 100], LIT, 8);
    rect(r, 0, c0, r[2], 1, g(156), LIT);
    rect(r, 0, c0 + 1, r[2], 1, g(60), LIT);
    for (let y = c0 + 4; y < yp(0.30); y += 3) rect(r, 0, y, r[2], 1, g(110), LIT, 6);
  }

  // ---- front and rear faces (planar-mapped: x -0.9..0.9, height 0.82..0.15)
  const face = (r, rear) => {
    const yp = (h) => Math.round((0.82 - h) / 0.67 * r[3]);
    const xp = (x) => Math.round((x + 0.9) / 1.8 * r[2]);
    fill(r, g(232), TINT, 6);
    // deep grey bumper with a darker rub groove, black lip below
    const bTop = rear ? 0.575 : 0.535, bBot = rear ? 0.30 : 0.26;
    rect(r, 0, yp(bTop), r[2], yp(bBot) - yp(bTop), [98, 100, 100], LIT, 8);
    rect(r, 0, yp(bTop), r[2], 1, g(156), LIT);
    rect(r, 0, yp(bTop - 0.085), r[2], 2, g(72), LIT);
    rect(r, 0, yp(bBot), r[2], r[3] - yp(bBot), [56, 57, 58], LIT, 6);
    if (!rear) {
      // dark band behind the lamps and grille (the lamp quads sit 15 mm proud of it)
      rect(r, xp(-0.81), yp(0.80), xp(0.81) - xp(-0.81), yp(0.555) - yp(0.80), g(58), LIT);
      // air slots in the lower apron
      for (const x of [-0.55, 0.55]) rect(r, xp(x) - 5, yp(0.33), 10, 2, g(28), LIT);
    } else {
      // boot lid: shut line drops along the inboard lamp edges to just above the bumper
      rect(r, xp(-0.435), yp(0.605), xp(0.435) - xp(-0.435), 1, g(110));
      rect(r, xp(-0.435), yp(0.83), 1, yp(0.605) - yp(0.83), g(110));
      rect(r, xp(0.435), yp(0.83), 1, yp(0.605) - yp(0.83), g(110));
      // exhaust: twin-pipe tip under the bumper on the left (-X), as in rear photos of a 230E
      rect(r, xp(-0.36) - 4, yp(0.27), 8, 3, g(20), LIT);
    }
  };
  face(R.FRONT, false); face(R.REAR, true);

  // ---- glass: dark blue-grey, lighter toward the bottom where it reflects the street
  const glass = (r, border, lines) => {
    for (let y = 0; y < r[3]; y++) for (let x = 0; x < r[2]; x++) {
      const t = y / (r[3] - 1);
      let c = [62 + 50 * t, 74 + 52 * t, 84 + 48 * t];
      // a single soft sky streak
      if (Math.abs(x - r[2] * 0.62 + y * 0.7) < r[2] * 0.08) c = c.map((v) => v + 22);
      set(r[0] + x, r[1] + y, c.map((v) => v + (rnd() - 0.5) * 4), LIT);
    }
    for (let k = 0; k < border; k++) {
      rect(r, 0, k, r[2], 1, g(38), LIT); rect(r, 0, r[3] - 1 - k, r[2], 1, g(38), LIT);
      rect(r, k, 0, 1, r[3], g(38), LIT); rect(r, r[2] - 1 - k, 0, 1, r[3], g(38), LIT);
    }
    if (lines) for (let y = 8; y < r[3] - 6; y += 3) rect(r, 5, y, r[2] - 10, 1, g(70), LIT);
  };
  glass(R.WSCR, 2, false);
  // windscreen: two parked wipers at the base
  rect(R.WSCR, 5, 27, 12, 1, g(30), LIT); rect(R.WSCR, 15, 28, 12, 1, g(30), LIT);
  glass(R.RWIN, 2, true);
  glass(R.SGLASS, 0, false);
  rect(R.SGLASS, 0, 0, R.SGLASS[2], 1, g(40), LIT);                         // black rubber at the top
  rect(R.SGLASS, 0, R.SGLASS[3] - 2, R.SGLASS[2], 2, g(222), LIT);          // chrome waist strip
  fill(R.MIRGL, [120, 132, 140], LIT, 10);

  // ---- grille: wide chrome surround, fine horizontal louvres, chrome centre bar (no star)
  {
    const r = R.GRILLE, W = r[2], H = r[3];
    fill(r, g(34), LIT);
    // few, bold louvres: fine 1-texel slats shimmer into diagonal moire at 240 lines
    for (let y = 4; y < H - 4; y += 4) { rect(r, 3, y, W - 6, 2, g(150), LIT, 6); rect(r, 3, y + 2, W - 6, 1, g(88), LIT); }
    rect(r, (W >> 1) - 1, 2, 2, H - 4, g(226), LIT);                                     // centre bar
    for (let k = 0; k < 3; k++) {                                                        // thick chrome frame
      const v = 236 - k * 26;
      rect(r, 0, k, W, 1, g(v)); rect(r, 0, H - 1 - k, W, 1, g(v - 30));
      rect(r, k, 0, 1, H, g(v - 10)); rect(r, W - 1 - k, 0, 1, H, g(v - 10));
    }
    for (let k = 0; k < 3; k++) for (const x of [0, 1, 2, W - 3, W - 2, W - 1]) set(r[0] + x, r[1] + k, g(240), LIT);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {                            // all LIT
      const i = ((S - 1 - (r[1] + y)) * S + r[0] + x) * 4; px[i + 3] = LIT;
    }
  }
  // ---- headlamp unit: u = 0 inboard (next to the grille), u = 1 outboard.
  //      Big fluted clear lens with two round reflectors behind it, narrow amber indicator outboard.
  {
    const r = R.HEAD, W = r[2], H = r[3], ind = 40;          // indicator from x = 40
    fill(r, g(64), LIT);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < ind - 1; x++) {
      let v = 196 + (x & 1 ? -14 : 6);                        // vertical flutes
      for (const [cx, cr] of [[11, 9.5], [28, 9.5]]) {        // reflector bowls
        const d = Math.hypot(x - cx, (y - H / 2) * 1.05);
        if (d < cr) v = d > cr - 1.2 ? 176 : 208 + (x & 1 ? -10 : 4);
      }
      set(r[0] + x, r[1] + y, g(v + (rnd() - 0.5) * 6), LIT);
    }
    for (let y = 1; y < H - 1; y++) for (let x = ind; x < W - 1; x++)
      set(r[0] + x, r[1] + y, x & 1 ? [206, 124, 40] : [232, 150, 56], LIT);
    rect(r, ind - 1, 1, 1, H - 2, g(70), LIT);
    rect(r, 1, 1, ind - 2, 1, g(226), LIT);                   // chrome-ish top rim
  }
  // ---- tail lamp: u = 0 inboard. Horizontally ribbed; top band clear (reverse) inboard and amber outboard,
  //      deep red tail / brake band below (layout read off rear photos of a 1987-88 230E)
  {
    const r = R.TAIL, W = r[2], H = r[3], split = 11, amb = 31;
    fill(r, g(50), LIT);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      let c = y < split ? (x < amb ? [214, 208, 198] : [226, 140, 46]) : [176, 36, 34];
      const rib = (y & 1) ? 0.80 : 1.0;
      set(r[0] + x, r[1] + y, c.map((v) => v * rib + (rnd() - 0.5) * 6), LIT);
    }
    rect(r, 1, split, W - 2, 1, g(46), LIT);
    rect(r, amb, 1, 1, split - 1, g(46), LIT);
  }
  fill(R.AMBER, [224, 140, 48], LIT, 6);
  fill(R.RED, [176, 38, 34], LIT, 6);
  // ---- number plate: white, black border, anonymous glyph blocks (no real registration)
  {
    const r = R.PLATE;
    fill(r, g(226), LIT, 4);
    rect(r, 0, 0, r[2], 1, g(30), LIT); rect(r, 0, r[3] - 1, r[2], 1, g(30), LIT);
    rect(r, 0, 0, 1, r[3], g(30), LIT); rect(r, r[2] - 1, 0, 1, r[3], g(30), LIT);
    const glyphs = [4, 10, 19, 25, 31, 37];
    for (const x of glyphs) { rect(r, x, 3, 4, 6, g(40), LIT); rect(r, x + 1, 5, 2, 2, g(200), LIT); }
    rect(r, 15, 6, 2, 1, g(40), LIT);                                       // the dash
  }
  // ---- wheel face: tyre sidewall, silver 15-hole "cookie cutter" style rim (guess for the period look)
  {
    const r = R.WHEEL, c = (r[2] - 1) / 2;
    for (let y = 0; y < r[3]; y++) for (let x = 0; x < r[2]; x++) {
      const dx = (x - c) / c, dy = (y - c) / c, d = Math.hypot(dx, dy);
      let v = 40;
      if (d < 0.97) v = 52;
      if (d < 0.62) v = 214;
      if (d < 0.58) v = 188;
      if (d < 0.16) v = 172;
      if (d < 0.10) v = 150;
      // 15 round holes
      const a = Math.atan2(dy, dx), k = Math.round(a / (Math.PI * 2 / 15)), ha = k * Math.PI * 2 / 15;
      const hx = Math.cos(ha) * 0.40, hy = Math.sin(ha) * 0.40;
      if (Math.hypot(dx - hx, dy - hy) < 0.075) v = 60;
      // five bolts
      const kb = Math.round(a / (Math.PI * 2 / 5)), hb = kb * Math.PI * 2 / 5 + 0.3;
      if (Math.hypot(dx - Math.cos(hb) * 0.24, dy - Math.sin(hb) * 0.24) < 0.04) v = 120;
      set(r[0] + x, r[1] + y, g(v + (rnd() - 0.5) * 4), LIT);
    }
  }
  {
    const r = R.TREAD;
    fill(r, g(42), LIT, 6);
    for (let x = 0; x < r[2]; x += 4) rect(r, x, 0, 1, r[3], g(28), LIT);
    rect(r, 0, 2, r[2], 1, g(30), LIT); rect(r, 0, 5, r[2], 1, g(30), LIT);
  }

  const tex = new THREE.DataTexture(px, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter;   // atlas: no mipmaps (they bleed between regions)
  tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = false; tex.needsUpdate = true;
  _atlas = tex;
  return tex;
}

// Lambert with the shared tint convention: vertex colour applies only where texture alpha is high.
let _mat = null;
export function w124Material() {
  if (_mat) return _mat;
  const m = new THREE.MeshLambertMaterial({ map: buildAtlas(), vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>',
        `vec4 w124Tex = texture2D( map, vMapUv );
         diffuseColor.rgb *= w124Tex.rgb;
         float w124Tint = step( 0.75, w124Tex.a );`)
      .replace('#include <color_fragment>',
        `diffuseColor.rgb *= mix( vec3( 1.0 ), vColor.rgb, w124Tint );`);
  };
  m.customProgramCacheKey = () => 'w124-tintmask';
  m.name = 'w124';
  return (_mat = m);
}

// ---------------------------------------------------------------- geometry builder (flat-shaded triangles)
class Builder {
  constructor() { this.P = []; this.N = []; this.U = []; this.C = []; }
  tri(a, b, c, ua, ub, uc, col, out) {
    let n = cross(sub(b, a), sub(c, a));
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-7) return;                       // degenerate (collapsed loft edge)
    n = [n[0] / l, n[1] / l, n[2] / l];
    if (out && dot(n, out) < 0) { [b, c] = [c, b]; [ub, uc] = [uc, ub]; n = [-n[0], -n[1], -n[2]]; }
    for (const [p, uv] of [[a, ua], [b, ub], [c, uc]]) {
      this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.U.push(uv[0], uv[1]); this.C.push(col[0], col[1], col[2]);
    }
  }
  quad(a, b, c, d, ua, ub, uc, ud, col, out) { this.tri(a, b, c, ua, ub, uc, col, out); this.tri(a, c, d, ua, uc, ud, col, out); }
  // axis-aligned box; faces: {px,nx,py,ny,pz,nz: region} (missing = skipped)
  box(x0, y0, z0, x1, y1, z1, faces, col) {
    const f = (r, a, b, c, d, out) => r && this.quad(a, b, c, d, uvIn(r, 0, 1), uvIn(r, 1, 1), uvIn(r, 1, 0), uvIn(r, 0, 0), col, out);
    f(faces.nz, [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], [0, 0, -1]);
    f(faces.pz, [x1, y1, z1], [x0, y1, z1], [x0, y0, z1], [x1, y0, z1], [0, 0, 1]);
    f(faces.px, [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [x1, y0, z0], [1, 0, 0]);
    f(faces.nx, [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [-1, 0, 0]);
    f(faces.py, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
    f(faces.ny, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

// ---------------------------------------------------------------- body profile
// s = distance from the front bumper (m). z = s - L/2, so the front is at -Z.
// Stations and heights below were measured off a straight side photo of a W124 saloon (pixels scaled by the
// 2.80 m wheelbase and the 0.634 m tyre diameter, corrected for perspective) and cross-checked with front and rear
// photos of a 1987-88 230E. They are photo measurements, not factory drawings: expect +-3 cm.
const L = W124.length, AX_F = W124.frontOverhang, AX_R = AX_F + W124.wheelbase;
const ARCH_R = 0.37, HUB = W124.tyreRadius;    // arch crown ~0.69 m above the road
const HALF_W = [[0, 0.81], [0.06, 0.855], [0.20, 0.87], [4.55, 0.87], [4.68, 0.855], [4.74, 0.82]];
const SILL = [[0, 0.26], [0.14, 0.215], [4.58, 0.225], [4.74, 0.30]];
// top of the lower body: bonnet, then the waistline under the glasshouse (rising toward the tail), then the boot lid
const DECK = [[0, 0.80], [0.05, 0.828], [0.40, 0.875], [0.90, 0.925], [1.39, 0.975], [3.87, 1.03], [4.30, 1.05], [4.60, 1.04], [4.70, 1.015], [4.74, 0.975]];
const CABIN_S0 = 1.39, CABIN_S1 = 3.87;
// glasshouse stations: s, glass top [y, half-width], roof edge [y, half-width], roof centre y, side strip.
// null glass = station collapsed onto the waist (windscreen base, rear window base).
const CABIN = [
  { s: 1.39 },                                                          // windscreen base
  { s: 2.03,  g: [1.345, 0.668], e: [1.392, 0.628], c: 1.414 },         // A-pillar top
  { s: 2.42,  g: [1.360, 0.672], e: [1.412, 0.634], c: 1.438 },         // B-pillar front edge
  { s: 2.50,  g: [1.360, 0.672], e: [1.414, 0.634], c: 1.440 },         // B-pillar rear edge
  { s: 3.04,  g: [1.352, 0.668], e: [1.410, 0.632], c: 1.436 },         // rear door: drop glass / quarter vent bar
  { s: 3.065, g: [1.351, 0.668], e: [1.409, 0.632], c: 1.435 },
  { s: 3.14,  g: [1.345, 0.664], e: [1.405, 0.629], c: 1.432 },         // quarter glass top-rear corner
  { s: 3.39,  g: [1.320, 0.655], e: [1.385, 0.620], c: 1.408 },         // C-pillar top / rear window header
  { s: 3.87 },                                                          // rear window base
];
// per segment: side strip below the glass top (GLASS, BAR = black pillar, QTR = glass in front of the sloping
// C-pillar edge, PAINT), and the top strip between the roof edges
const CABIN_SIDE = ['GLASS', 'GLASS', 'BAR', 'GLASS', 'BAR', 'GLASS', 'QTR', 'PAINT'];
const CABIN_TOP = ['WSCR', 'PAINT', 'PAINT', 'PAINT', 'PAINT', 'PAINT', 'PAINT', 'RWIN'];

function sillAt(s) {
  let y = lerpTable(SILL, s);
  for (const c of [AX_F, AX_R]) {
    const d = Math.abs(s - c);
    if (d <= ARCH_R + 0.012) y = Math.max(y, HUB + Math.sqrt(Math.max(0, ARCH_R * ARCH_R - Math.min(d, ARCH_R) ** 2)));
  }
  return y;
}
function lowerSection(s) {   // half section, outer-bottom to centre-top, as [x, y]
  const hw = lerpTable(HALF_W, s), yb = sillAt(s), top = lerpTable(DECK, s);
  const crown = (s < CABIN_S0 || s > CABIN_S1) ? 0.016 : 0;
  return [
    [hw - 0.05, yb],
    [hw, Math.max(yb, 0.525)],
    [hw - 0.008, Math.max(yb, 0.745)],
    [hw - 0.035, top - 0.04],
    [hw - 0.17, top],
    [0, top + crown],
  ];
}

function buildBody(B, paint) {
  // stations: ends, bonnet curve, arches (dense), cabin ends
  const st = new Set([0, 0.07, 0.22, 0.5, 1.30, 1.78, 2.50, 2.93, 4.10, 4.55, 4.70, L]);
  for (const c of [AX_F, AX_R]) for (const d of [-0.402, -0.39, -0.28, -0.14, 0, 0.14, 0.28, 0.39, 0.402]) st.add(+(c + d).toFixed(4));
  const S_ = [...st].sort((a, b) => a - b);
  const secs = S_.map(lowerSection);
  const z = (s) => s - L / 2;
  const sideUV = (s, y) => uvIn(R.SIDE, s / L, (y - 0.15) / 0.90);
  const topUV = (x, s) => uvIn(R.PAINT, x, s);

  for (let i = 0; i < S_.length - 1; i++) {
    const sa = S_[i], sb = S_[i + 1], A = secs[i], Bs = secs[i + 1];
    for (const sx of [1, -1]) {
      for (let j = 0; j < A.length - 1; j++) {
        const a0 = [sx * A[j][0], A[j][1], z(sa)], a1 = [sx * A[j + 1][0], A[j + 1][1], z(sa)];
        const b0 = [sx * Bs[j][0], Bs[j][1], z(sb)], b1 = [sx * Bs[j + 1][0], Bs[j + 1][1], z(sb)];
        const cx = (a0[0] + a1[0] + b0[0] + b1[0]) / 4, cy = (a0[1] + a1[1] + b0[1] + b1[1]) / 4;
        const out = [cx, cy - 0.55, 0];
        if (j <= 2) B.quad(a0, b0, b1, a1, sideUV(sa, a0[1]), sideUV(sb, b0[1]), sideUV(sb, b1[1]), sideUV(sa, a1[1]), paint, out);
        else B.quad(a0, b0, b1, a1, topUV(0.2, 0.2), topUV(0.8, 0.2), topUV(0.8, 0.8), topUV(0.2, 0.8), paint, out);
      }
    }
    // underside (dark), also forms the wheel-arch roofs
    const l0 = [-A[0][0], A[0][1], z(sa)], r0 = [A[0][0], A[0][1], z(sa)], l1 = [-Bs[0][0], Bs[0][1], z(sb)], r1 = [Bs[0][0], Bs[0][1], z(sb)];
    const d = uvIn(R.DARK, 0.5, 0.5);
    B.quad(l0, r0, r1, l1, d, d, d, d, paint, [0, -1, (Bs[0][1] - A[0][1]) * 4]);
  }

  // end caps: fan from the middle, planar-mapped front / rear textures
  for (const [k, region, zz, outZ] of [[0, R.FRONT, z(0), -1], [S_.length - 1, R.REAR, z(L), 1]]) {
    const h = secs[k];
    const ring = [...h.map(([x, y]) => [x, y]), ...h.slice().reverse().map(([x, y]) => [-x, y])];
    const cy = (h[0][1] + h[h.length - 1][1]) / 2;
    const uv = ([x, y]) => uvIn(region, (x * outZ + 0.9) / 1.8, (y - 0.15) / 0.67);
    const c = [0, cy];
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      B.tri([c[0], c[1], zz], [p[0], p[1], zz], [q[0], q[1], zz], uv(c), uv(p), uv(q), paint, [0, 0, outZ]);
    }
  }

  // inner wheel-well walls so you cannot see through the arches
  const d = uvIn(R.DARK, 0.5, 0.5);
  for (const c of [AX_F, AX_R]) for (const sx of [1, -1]) {
    const x = sx * 0.58, za = z(c - 0.40), zb = z(c + 0.40);
    B.quad([x, 0.19, za], [x, 0.19, zb], [x, HUB + ARCH_R, zb], [x, HUB + ARCH_R, za], d, d, d, d, paint, [sx, 0, 0]);
  }

  // glasshouse loft: each station is [waist, glass top, roof edge, roof centre]
  const cab = CABIN.map((c) => {
    const low = lowerSection(c.s), belt = low[3];              // glass starts at the waist edge of the lower body
    if (!c.g) return { s: c.s, q: [belt, [belt[0] - 0.012, belt[1] + 0.008], [belt[0] - 0.03, belt[1] + 0.02], [0, low[5][1] + 0.006]] };
    return { s: c.s, q: [belt, [c.g[1], c.g[0]], [c.e[1], c.e[0]], [0, c.c]] };
  });
  const pUV = uvIn(R.PAINT, 0.5, 0.5);
  for (let k = 0; k < cab.length - 1; k++) {
    const A = cab[k], Bc = cab[k + 1], za = z(A.s), zb = z(Bc.s);
    for (const sx of [1, -1]) {
      const P = (st, i, zz) => [sx * st.q[i][0], st.q[i][1], zz];
      const a0 = P(A, 0, za), a1 = P(A, 1, za), a2 = P(A, 2, za), a3 = P(A, 3, za);
      const b0 = P(Bc, 0, zb), b1 = P(Bc, 1, zb), b2 = P(Bc, 2, zb), b3 = P(Bc, 3, zb);
      const out = [sx, 0.3, 0];
      // side strip: window, pillar or painted C-pillar
      const kind = CABIN_SIDE[k];
      const u0 = sx > 0 ? 0 : 1, u1 = 1 - u0;
      const gl = (u, v) => uvIn(R.SGLASS, u, v);
      if (kind === 'GLASS') B.quad(a0, b0, b1, a1, gl(u0, 0), gl(u1, 0), gl(u1, 1), gl(u0, 1), paint, out);
      else if (kind === 'BAR') { const d = uvIn(R.BLACK, 0.5, 0.5); B.quad(a0, b0, b1, a1, d, d, d, d, paint, out); }
      else if (kind === 'QTR') {
        // quarter glass ends on the sloping front edge of the C-pillar: glass below the diagonal, paint above
        B.tri(a0, b0, a1, gl(u0, 0), gl(u1, 0), gl(u0, 1), paint, out);
        B.tri(b0, b1, a1, pUV, pUV, pUV, paint, out);
      } else B.quad(a0, b0, b1, a1, pUV, pUV, pUV, pUV, paint, out);
      // roof side rail / A-pillar (painted)
      B.quad(a1, b1, b2, a2, pUV, pUV, pUV, pUV, paint, [sx, 0.8, 0]);
      // top strip: windscreen, roof or rear window
      const tn = CABIN_TOP[k], tr = R[tn];
      const ue = sx > 0 ? 0 : 1;
      const vA = tn === 'RWIN' ? 1 : 0, vB = 1 - vA;
      B.quad(a2, b2, b3, a3, uvIn(tr, ue, vA), uvIn(tr, ue, vB), uvIn(tr, 0.5, vB), uvIn(tr, 0.5, vA), paint, [0, 1, 0]);
    }
  }
}

function buildDetails(B, paint) {
  const zf = -L / 2, zr = L / 2;
  // grille: wide chrome-framed box standing proud of the nose; its top rises 2 cm above the bonnet edge
  B.box(-0.355, 0.55, zf - 0.032, 0.355, 0.836, zf + 0.10,
    { nz: R.GRILLE, py: R.CHROME, px: R.CHROME, nx: R.CHROME }, paint);
  // headlamp units: shallow boxes, lens 15 mm proud of the face, indicator outboard and wrapping round the corner
  for (const sx of [1, -1]) {
    const xi = 0.372, xo = 0.792, y0 = 0.572, y1 = 0.785, z0 = zf - 0.015, z1 = zf + 0.07;
    const u = (t) => sx > 0 ? t : t;       // u = 0 inboard on both sides
    const xa = sx * xi, xb = sx * xo;
    B.quad([xa, y1, z0], [xb, y1, z0], [xb, y0, z0], [xa, y0, z0], uvIn(R.HEAD, u(0), 1), uvIn(R.HEAD, u(1), 1), uvIn(R.HEAD, u(1), 0), uvIn(R.HEAD, u(0), 0), paint, [0, 0, -1]);
    const am = uvIn(R.AMBER, 0.5, 0.5), pt = uvIn(R.PAINT, 0.5, 0.5), dk = uvIn(R.DARK, 0.5, 0.5);
    B.quad([xb, y1, z0], [xb, y1, z1], [xb, y0, z1], [xb, y0, z0], am, am, am, am, paint, [sx, 0, 0]);       // corner wrap
    B.quad([xa, y1, z0], [xb, y1, z0], [xb, y1, z1], [xa, y1, z1], pt, pt, pt, pt, paint, [0, 1, 0]);        // body-coloured lip
    B.quad([xa, y0, z0], [xb, y0, z0], [xb, y0, z1], [xa, y0, z1], dk, dk, dk, dk, paint, [0, -1, 0]);
  }
  // tail lamps: wide ribbed units, 15 mm proud, wrapping onto the rear quarter
  for (const sx of [1, -1]) {
    const xi = sx * 0.44, xo = sx * 0.812, y0 = 0.645, y1 = 0.83, z1 = zr + 0.015, z0 = zr - 0.05;
    B.quad([xi, y1, z1], [xo, y1, z1], [xo, y0, z1], [xi, y0, z1], uvIn(R.TAIL, 0, 1), uvIn(R.TAIL, 1, 1), uvIn(R.TAIL, 1, 0), uvIn(R.TAIL, 0, 0), paint, [0, 0, 1]);
    const yh = 0.755, am = uvIn(R.AMBER, 0.5, 0.5), rd = uvIn(R.RED, 0.5, 0.5), pt = uvIn(R.PAINT, 0.5, 0.5);
    B.quad([xo, y1, z1], [xo, y1, z0], [xo, yh, z0], [xo, yh, z1], am, am, am, am, paint, [sx, 0, 0]);
    B.quad([xo, yh, z1], [xo, yh, z0], [xo, y0, z0], [xo, y0, z1], rd, rd, rd, rd, paint, [sx, 0, 0]);
    B.quad([xi, y1, z1], [xo, y1, z1], [xo, y1, z0], [xi, y1, z0], pt, pt, pt, pt, paint, [0, 1, 0]);
  }
  // number plates: rear between the lamps on the boot lid, front on the bumper
  {
    const zz = zr + 0.010, x = 0.26, y0 = 0.665, y1 = 0.775;
    B.quad([-x, y1, zz], [x, y1, zz], [x, y0, zz], [-x, y0, zz], uvIn(R.PLATE, 0, 1), uvIn(R.PLATE, 1, 1), uvIn(R.PLATE, 1, 0), uvIn(R.PLATE, 0, 0), paint, [0, 0, 1]);
    const zf2 = zf - 0.012, y2 = 0.33, y3 = 0.44;
    B.quad([x, y3, zf2], [-x, y3, zf2], [-x, y2, zf2], [x, y2, zf2], uvIn(R.PLATE, 0, 1), uvIn(R.PLATE, 1, 1), uvIn(R.PLATE, 1, 0), uvIn(R.PLATE, 0, 0), paint, [0, 0, -1]);
  }
  // door mirrors at the foot of the A-pillar: body-coloured housing, glass facing back
  for (const sx of [1, -1]) {
    const s0 = 1.43, s1 = 1.55, hw = lerpTable(HALF_W, 1.5);
    const xa = sx > 0 ? hw - 0.04 : -(hw + 0.14), xb = sx > 0 ? hw + 0.14 : -(hw - 0.04);
    B.box(xa, 0.958, s0 - L / 2, xb, 1.072, s1 - L / 2,
      { nz: R.PAINT, py: R.PAINT, ny: R.PAINT, [sx > 0 ? 'px' : 'nx']: R.PAINT, pz: R.MIRGL }, paint);
  }
}

// one wheel, hub at the origin, outer face toward +X
function buildWheelGeometry(segs = 12) {
  const B = new Builder(), r = W124.tyreRadius, hw = W124.tyreWidth / 2, white = [1, 1, 1];
  const ring = [];
  for (let i = 0; i < segs; i++) { const a = (i / segs) * Math.PI * 2; ring.push([Math.cos(a), Math.sin(a)]); }
  for (let i = 0; i < segs; i++) {
    const [c0, s0] = ring[i], [c1, s1] = ring[(i + 1) % segs];
    const u0 = i / segs, u1 = (i + 1) / segs;
    // tread
    B.quad([hw, s0 * r, c0 * r], [hw, s1 * r, c1 * r], [-hw, s1 * r, c1 * r], [-hw, s0 * r, c0 * r],
      uvIn(R.TREAD, u0, 1), uvIn(R.TREAD, u1, 1), uvIn(R.TREAD, u1, 0), uvIn(R.TREAD, u0, 0), white, [0, s0 + s1, c0 + c1]);
    // outer face (rim + sidewall)
    B.tri([hw, 0, 0], [hw, s0 * r, c0 * r], [hw, s1 * r, c1 * r],
      uvIn(R.WHEEL, 0.5, 0.5), uvIn(R.WHEEL, 0.5 + 0.5 * c0, 0.5 + 0.5 * s0), uvIn(R.WHEEL, 0.5 + 0.5 * c1, 0.5 + 0.5 * s1), white, [1, 0, 0]);
    // inner face (plain dark), so the wheels read as solid from any angle
    const d = uvIn(R.DARK, 0.5, 0.5);
    B.tri([-hw, 0, 0], [-hw, s0 * r, c0 * r], [-hw, s1 * r, c1 * r], d, d, d, white, [-1, 0, 0]);
  }
  return B.geometry();
}

// ---------------------------------------------------------------- public API
export function createMercedesW124(opts = {}) {
  const paint = Array.isArray(opts.paint) ? opts.paint : (W124_PAINTS[opts.paint] || W124_PAINTS.silver);
  const mat = opts.material || w124Material();

  const B = new Builder();
  buildBody(B, paint);
  buildDetails(B, paint);
  const body = new THREE.Mesh(B.geometry(), mat);
  body.name = 'body';
  body.castShadow = true; body.receiveShadow = true;

  const group = new THREE.Group();
  group.name = 'mercedes-w124';
  group.add(body);

  // wheels: shared vehicle convention. Driver sits on the left (-X). Each wheel_XX group pivots at the hub,
  // rotation.order 'YXZ' so rotation.y steers and rotation.x spins about the steered axle.
  const wheelGeo = buildWheelGeometry(opts.wheelSegments || 12);
  const wheels = [];
  for (const [key, side, axle, track] of [['FL', -1, AX_F, W124.trackFront], ['FR', 1, AX_F, W124.trackFront], ['RL', -1, AX_R, W124.trackRear], ['RR', 1, AX_R, W124.trackRear]]) {
    const pivot = new THREE.Group();
    pivot.name = 'wheel_' + key;
    pivot.rotation.order = 'YXZ';
    pivot.position.set(side * track / 2, HUB, axle - L / 2);
    const w = new THREE.Mesh(wheelGeo, mat);
    w.castShadow = true;
    if (side < 0) w.rotation.y = Math.PI;                 // geometry has its rim face on +X
    pivot.add(w);
    group.add(pivot);
    wheels.push({ object: pivot, radius: HUB, front: key[0] === 'F', key });
  }

  let tris = 0;
  group.traverse((o) => { if (o.isMesh) tris += o.geometry.attributes.position.count / 3; });
  group.userData = {
    slug: 'mercedes-w124', kind: 'vehicle', variant: 'W124 saloon, 1989-93 look (e.g. 230E / 250D) with grey side cladding',
    dims: { length: W124.length, width: W124.width, height: W124.height, wheelbase: W124.wheelbase },
    wheelRadius: HUB, wheels, triangles: tris, paint,
    guesses: [
      'Overhangs 0.74 m front / 1.20 m rear, measured off a side photo (no factory figure found), +-3 cm',
      'Glasshouse stations and section heights measured off photos, not factory drawings',
      'Grey contrasting side cladding and bumpers of 1989-93 cars (many had body-coloured; 1985-88 had none)',
      'Headlamp reflector shapes inside the fluted lens simplified to two round bowls',
      'Tail lamp split (clear/amber top band, red below) read off photos; fog/reverse sides not checked',
      '15-hole wheel look (many cars ran steel wheels with covers or 8-hole alloys)',
      'Number plate style (anonymous glyphs, 1990s Latvian format not checked)',
      'Twin-pipe exhaust tip on the left, as on the photographed 230E; other engines differ',
      'Paint presets are plausible period colours, not factory codes',
    ],
  };
  return group;
}

// Roll the wheels for a distance travelled forward along -Z (negative = reversing).
export function spinWheels(car, metres) {
  for (const w of car.userData.wheels) w.object.rotation.x -= metres / w.radius;
}

// Steer the front wheels (radians, positive = turn left).
export function steer(car, angle) {
  for (const w of car.userData.wheels) if (w.front) w.object.rotation.y = angle;
}

export default createMercedesW124;
