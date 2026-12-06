// VAZ-2108 "Sputnik" / Lada Samara, 3-door hatchback (1984 onwards), low-poly PS1 style.
//
//   import { createVaz2108 } from './vaz2108.js';
//   const car = createVaz2108({ color: 'cherry', plate: 'AB-1994' });
//   scene.add(car);
//
// Units are metres. +Y up, the car faces -Z, +X is the car's right-hand side.
// Origin = ground level, centre of the car's footprint (half way along the 4.006 m length).
// Everything is generated in code: one 256x128 DataTexture atlas (nearest filtering, 15-bit colour),
// Lambert materials, flat-shaded non-indexed geometry (position + normal + uv, so colvilleBake() also works).
//
// Second pass (2026-12-05): the side profile, glass, overhangs, track and lamp layout were traced from the
// factory dimension drawing in the VAZ-2108 owner's manual (side / front / rear / plan views, all dimensioned)
// and checked against period photos (see README). Only the numbers were taken; every texel is still painted in code.
//
// Children: 'body' (one mesh), 'wheel_FL' / 'wheel_FR' / 'wheel_RL' / 'wheel_RR' (pivot at the hub, spin about
// local X; front wheels steer about Y), 'contactShadow' (1-bit cutout quad 2 cm above the ground).
// userData: { slug, dims {length,width,height,wheelbase}, variant, wheelRadius, wheels: [{object, radius, front, key}],
//            triangles, guesses[] } (the shared vehicle convention)
import * as THREE from 'three';

// ---------- real dimensions (factory drawing; see README for what is measured and what is guessed) ----------
const LEN = 4.006, WID = 1.620, HGT = 1.335, WB = 2.460, TRACK_F = 1.390, TRACK_R = 1.360;
const TYRE_R = 0.28;                       // 165/70 R13 is ~0.56 m across
const ZF = -LEN / 2 + 0.785, ZR = ZF + WB; // axles: 785 mm front overhang, 761 mm rear (factory drawing)
const YA = TYRE_R;                         // axle height above ground

// 1990s Soviet factory paints, toned into the Colville palette. Names after the VAZ catalogue; shades are guesses.
export const VAZ_COLORS = {
  cherry:   [0.50, 0.17, 0.20],   // "Vishnya" dark cherry
  red:      [0.72, 0.22, 0.17],   // "Korrida"
  white:    [0.90, 0.89, 0.84],   // plain white (201)
  asphalt:  [0.47, 0.49, 0.50],   // "Mokryi asfalt" metallic grey
  seablue:  [0.25, 0.42, 0.52],   // "Morskaya volna"
  beige:    [0.80, 0.72, 0.56],   // "Sandal" style beige
  green:    [0.38, 0.47, 0.36],   // dark olive green
  graphite: [0.24, 0.25, 0.27],   // dark metallic
};

// ---------- tiny deterministic RNG ----------
function rng(seed) {
  let a = seed | 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mulc = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

// ---------- texture atlas: 256 x 128, painted per pixel from world-space rules ----------
const TW = 256, TH = 128;
// regions in image pixels (y down). `map(a,b)` takes the region's two world axes to image px.
const R = {
  side:  { x: 0,   y: 0,  w: 256, h: 48, a0: -2.03, a1: 2.03, b0: 1.00, b1: 0.12 },  // lower body side: a=z, b=y
  green: { x: 0,   y: 48, w: 256, h: 32, a0: -2.03, a1: 2.03, b0: 1.40, b1: 0.80 },  // greenhouse side: a=z, b=y
  front: { x: 0,   y: 80, w: 64,  h: 40, a0: -0.84, a1: 0.84, b0: 0.82, b1: 0.12 },  // nose: a=x, b=y
  rear:  { x: 64,  y: 80, w: 64,  h: 44, a0: -0.84, a1: 0.84, b0: 1.00, b1: 0.12 },  // tail: a=x, b=y
  paint: { x: 128, y: 80, w: 16,  h: 16, a0: 0, a1: 1, b0: 0, b1: 1 },
  black: { x: 144, y: 80, w: 16,  h: 16, a0: 0, a1: 1, b0: 0, b1: 1 },
  under: { x: 160, y: 80, w: 16,  h: 16, a0: 0, a1: 1, b0: 0, b1: 1 },
  tread: { x: 128, y: 96, w: 16,  h: 16, a0: 0, a1: 1, b0: 0, b1: 1 },
  inner: { x: 144, y: 96, w: 16,  h: 16, a0: 0, a1: 1, b0: 0, b1: 1 },
  shadow:{ x: 160, y: 96, w: 16,  h: 32, a0: 0, a1: 1, b0: 0, b1: 1 },
  wscr:  { x: 176, y: 80, w: 40,  h: 24, a0: 0, a1: 1, b0: 1, b1: 0 },  // windscreen: a=across, b=up the glass
  hatch: { x: 176, y: 104, w: 40, h: 24, a0: 0, a1: 1, b0: 1, b1: 0 },
  wheel: { x: 216, y: 80, w: 32,  h: 32, a0: -1, a1: 1, b0: 1, b1: -1 },
  plate: { x: 216, y: 112, w: 32, h: 8,  a0: 0, a1: 1, b0: 1, b1: 0 },    // number plate, 1.6 cm texels: on its own quads
};
function uvOf(reg, a, b) {
  const px = reg.x + clamp((a - reg.a0) / (reg.a1 - reg.a0), 0, 1) * reg.w;
  const py = reg.y + clamp((b - reg.b0) / (reg.b1 - reg.b0), 0, 1) * reg.h;
  // keep half a texel inside the region so nearest sampling never picks a neighbour
  const cx = clamp(px, reg.x + 0.5, reg.x + reg.w - 0.5), cy = clamp(py, reg.y + 0.5, reg.y + reg.h - 0.5);
  return [cx / TW, 1 - cy / TH];
}

// 3x5 pixel font for the number plate (just enough characters)
const FONT = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', R: '110101110101101', S: '011100010001110', T: '111010010010010', U: '101101101101111',
  V: '101101101101010', Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111',
  3: '110001010001110', 4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010',
  8: '111101111101111', 9: '111101111001110', '-': '000000111000000', ' ': '000000000000000',
};

function makeAtlas(paintRGB, plateText, seed) {
  const rnd = rng(seed);
  const data = new Uint8Array(TW * TH * 4);
  const put = (px, py, c, alpha = 255) => {
    const i = ((TH - 1 - py) * TW + px) * 4;
    for (let k = 0; k < 3; k++) data[i + k] = Math.round(clamp(c[k], 0, 1) * 31) / 31 * 255; // 15-bit colour
    data[i + 3] = alpha;
  };
  // Colville-ish dabs: a small fixed per-pixel variation, stronger on paint
  const dab = (c, amt) => mulc(c, 1 + (rnd() - 0.5) * amt);
  const paint = (k = 1) => dab(mulc(paintRGB, k), 0.07);
  const BLACK = [0.16, 0.16, 0.155], DARK = [0.09, 0.09, 0.09], EDGE = [0.25, 0.25, 0.24], SEAM = mulc(paintRGB, 0.55);
  const AMBER = [0.90, 0.52, 0.17], RED = [0.70, 0.14, 0.12], DEEPRED = [0.48, 0.10, 0.10], LAMPRIM = [0.30, 0.10, 0.09];
  const CHROME = [0.78, 0.79, 0.76];
  const glass = (t, a) => { // t: 0 bottom .. 1 top of the glass; a: along, for a soft diagonal reflection
    let c = mixc([0.16, 0.19, 0.22], [0.42, 0.48, 0.52], clamp(t, 0, 1) ** 1.4);
    const band = Math.abs(((a * 1.3 + t * 0.9) % 1 + 1) % 1 - 0.55);
    if (band < 0.07) c = mixc(c, [0.70, 0.73, 0.72], 0.35);
    return dab(c, 0.04);
  };
  const region = (reg, fn) => {
    for (let py = reg.y; py < reg.y + reg.h; py++) for (let px = reg.x; px < reg.x + reg.w; px++) {
      const a = reg.a0 + ((px - reg.x + 0.5) / reg.w) * (reg.a1 - reg.a0);
      const b = reg.b0 + ((py - reg.y + 0.5) / reg.h) * (reg.b1 - reg.b0);
      const r = fn(a, b, px - reg.x, py - reg.y);
      if (r.length === 4) put(px, py, r, r[3]); else put(px, py, r);
    }
  };
  const pxz = (R.side.a1 - R.side.a0) / R.side.w;   // metres per texel along the car (~1.6 cm)
  const near = (v, c, tol = pxz * 0.6) => Math.abs(v - c) < tol;

  // --- lower body side (z along, y up). Heights and stations read off the factory side view. ---
  const archLip = (z, y) => {
    for (const zc of [ZF, ZR]) { const d = Math.hypot(z - zc, y - YA); if (y > 0.2 && d > 0.355 && d < 0.395) return true; }
    return false;
  };
  const DOOR0 = -0.750, DOOR1 = 0.500, DOORB = 0.290;        // door shut lines (side view)
  region(R.side, (z, y) => {
    if (y < 0.235) return dab(mulc(paintRGB, 0.62), 0.05);                  // sill underside in shade
    // thick black plastic bumpers wrap round the corners and run back to the wheel arches
    if (z < ZF - 0.31 && y < 0.592) return dab(y > 0.574 ? EDGE : (y < 0.33 ? DARK : BLACK), 0.04);
    if (z > ZR + 0.345 && y < 0.558) return dab(y > 0.541 ? EDGE : (y < 0.33 ? DARK : BLACK), 0.04);
    // the headlamp block's amber indicator section wraps round the front corner; the tail lamp's amber section the rear
    if (z < -1.945 && y > 0.616 && y < 0.762) return y < 0.624 || y > 0.754 ? DARK : dab(AMBER, 0.03);
    if (z > 1.842 && y > 0.570 && y < 0.700) return y < 0.578 || y > 0.692 ? LAMPRIM : dab(AMBER, 0.03);
    if (archLip(z, y)) return dab(mulc(paintRGB, 0.78), 0.05);
    // door shut lines
    if ((near(z, DOOR0) || near(z, DOOR1)) && y > DOORB && y < 0.93) return SEAM;
    if (near(y, DOORB, 0.012) && z > DOOR0 && z < DOOR1) return SEAM;
    if (z > 0.31 && z < 0.45 && y > 0.763 && y < 0.787) return y > 0.781 ? EDGE : BLACK; // flush door pull
    if (z > -0.955 && z < -0.895 && y > 0.652 && y < 0.678) return AMBER;      // side repeater on the wing
    // two body creases: the shoulder line at 0.73 m and a lower one at 0.43 m (light catches the top edge)
    if (z > -1.90 && z < 1.85) {
      if (y > 0.727 && y < 0.742) return paint(1.10);
      if (y > 0.712 && y <= 0.727) return paint(0.80);
      if (y > 0.432 && y < 0.446 && z > ZF + 0.36 && z < ZR - 0.36) return paint(1.06);
      if (y > 0.418 && y <= 0.432 && z > ZF + 0.36 && z < ZR - 0.36) return paint(0.78);
    }
    // a soft highlight above the shoulder, darker towards the sill (painted light, like the house textures)
    const k = y > 0.735 ? 1.0 : 0.86 + 0.10 * clamp((y - 0.25) / 0.45, 0, 1);
    return paint(k);
  });

  // --- greenhouse side: big door glass, black B-pillar, big quarter glass whose rear edge follows the hatch ---
  const zA = (y) => -0.775 + (y - 0.900) * (0.485 / 0.425);   // A-pillar outer line in side view
  const yH = (z) => 1.312 - (z - 1.165) * (0.394 / 0.627);    // hatch line in side view
  const GT = 1.268;                                           // top of the side glass
  const g0 = (z) => 0.935 + 0.012 * clamp((z - 0.4) / 1.1, 0, 1); // glass bottom: the belt rises a little to the rear
  region(R.green, (z, y) => {
    const b0 = g0(z);
    const bpF = 0.440, bpR = 0.605 - (y - 0.93) * 0.12;        // B-pillar, its rear edge leans forward
    const inFront = z > zA(y) + 0.085 && z < bpF && y > b0 && y < GT;
    const inQuarter = z > bpR && y > b0 && y < Math.min(GT, yH(z) - 0.075) && z < 1.70;
    const inBpillar = z >= bpF && z <= bpR && y > b0 && y < GT;
    if (inBpillar) return near(z, bpF) || near(z, bpR) ? DARK : dab(BLACK, 0.05);
    if (inFront || inQuarter) {
      // a dark rubber seal, one texel wide, round each pane
      const edge = (inFront && (z < zA(y) + 0.085 + pxz || z > bpF - pxz)) || (inQuarter && (z < bpR + pxz || y > Math.min(GT, yH(z) - 0.075) - 0.02))
        || y < b0 + 0.02 || y > GT - 0.02;
      if (inFront && z < -0.52 && y < 1.005) return dab(BLACK, 0.05);        // mirror sail
      if (edge) return DARK;
      return glass((y - b0) / (GT - b0), z * 0.6);
    }
    if (y > b0 - 0.014 && y <= b0 && z > zA(y) + 0.06 && z < 1.65) return DARK; // waist seal
    if (y < 0.92) return paint(1.0);
    return paint(1.04);
  });

  // --- nose (x across, y up): bumper, lamp line, grille. Read off the factory front view and photos. ---
  region(R.front, (x, y) => {
    const ax = Math.abs(x);
    if (y < 0.300) return dab(DARK, 0.05);
    if (y < 0.592) {                                                          // deep black plastic bumper
      if (ax < 0.27 && y > 0.437 && y < 0.563) return DARK;                    // shadow behind the plate quad
      if (y > 0.574) return EDGE;
      if (ax < 0.44 && y > 0.356 && y < 0.404) return ((x + 0.44) % 0.176) < 0.148 ? DARK : BLACK; // five air slots
      if (y < 0.335) return dab([0.13, 0.13, 0.125], 0.05);                   // lower lip
      return dab(BLACK, 0.05);
    }
    if (y < 0.612) return DARK;                                               // shadow gap above the bumper
    if (y < 0.766) {
      const xo = 0.738 - (y - 0.612) * 0.22;                                  // lamp block's outer edge leans in at the top
      if (ax > 0.322 && ax < xo) {                                            // rectangular headlamp block
        if (ax < 0.334 || ax > xo - 0.012 || y < 0.622 || y > 0.756) return DARK;
        if (Math.abs(ax - (xo - 0.105)) < 0.007) return DARK;                // divider
        if (ax > xo - 0.105) return dab(AMBER, 0.03);                         // indicator section at the outer end
        const hot = Math.hypot((ax - 0.47) / 0.075, (y - 0.684) / 0.045) < 1;  // reflector behind the clear lens
        return dab(hot ? [0.92, 0.92, 0.86] : (y < 0.66 ? [0.74, 0.77, 0.76] : [0.64, 0.68, 0.69]), 0.03);
      }
      if (ax <= 0.322 && ax > 0.302) return DARK;                             // gap between grille and lamps
      if (ax <= 0.302) {                                                      // body-colour grille: two slots, raised bar, badge
        if (ax < 0.032 && y > 0.668 && y < 0.712) return ax < 0.018 && y > 0.676 && y < 0.704 ? [0.66, 0.16, 0.14] : CHROME;
        const slot = (y > 0.720 && y < 0.752) || (y > 0.626 && y < 0.658);
        if (slot && ax < 0.286) return (ax % 0.0715) < 0.012 ? paint(0.78) : DARK;
        if (y > 0.712 && y <= 0.720) return paint(1.08);                     // light on the bar's top edge
        return paint(0.94);
      }
      return paint(0.96);                                                     // wing corners outside the lamps
    }
    if (near(y, 0.778, 0.006) && ax < 0.76) return SEAM;                      // bonnet front shut line
    return paint(1.02);
  });

  // --- tail (x across, y up): lamps sit on the bumper at the corners, the plate between them in the tailgate ---
  region(R.rear, (x, y) => {
    const ax = Math.abs(x);
    if (y < 0.300) return dab(DARK, 0.05);
    if (y < 0.560) {                                                          // black bumper
      if (y > 0.543) return EDGE;
      if (y < 0.335) return dab([0.13, 0.13, 0.125], 0.05);
      return dab(BLACK, 0.05);
    }
    if (y < 0.568) return DARK;
    if (y < 0.700 && ax > 0.340 && ax < 0.775) {                              // tail lamp: inner red | red over white | red | amber
      if (y < 0.577 || y > 0.691 || ax < 0.349 || ax > 0.766) return LAMPRIM;
      if (near(ax, 0.430, 0.007) || near(ax, 0.565, 0.007) || near(ax, 0.645, 0.007)) return LAMPRIM;
      if (ax < 0.430) return dab(DEEPRED, 0.04);
      if (ax < 0.565) return y > 0.636 ? dab(RED, 0.04) : dab([0.88, 0.88, 0.84], 0.03); // reversing lamp below
      if (ax < 0.645) return dab(RED, 0.04);
      return dab(AMBER, 0.03);
    }
    if (y < 0.700 && ax <= 0.340) {                                           // plate recess in the tailgate
      if (ax < 0.262 && y > 0.578 && y < 0.695) return DARK;                   // shadow behind the plate quad
      if (near(ax, 0.334, 0.008)) return SEAM;
      return paint(0.70);
    }
    if (near(y, 0.706, 0.007) && ax < 0.78) return SEAM;                      // tailgate shut line over the lamps
    if (x > -0.68 && x < -0.55 && y > 0.765 && y < 0.785) return Math.floor((x + 0.68) * 60) % 2 ? CHROME : mulc(paintRGB, 0.7); // LADA badge
    if (ax < 0.014 && y > 0.79 && y < 0.812) return [0.55, 0.55, 0.53];       // lock barrel
    if (x > 0.42 && x < 0.66 && y > 0.735 && y < 0.762) return Math.floor((x - 0.42) * 50) % 3 ? CHROME : mulc(paintRGB, 0.7); // model script
    return paint(y > 0.86 ? 1.04 : 0.93);
  });

  // --- number plate tile: 32 x 8 texels, 3x5 glyphs on a 4-texel pitch, black rim ---
  {
    const cols = plateText.length * 4 - 1, off = Math.floor((32 - cols) / 2);
    region(R.plate, (a, b, i, j) => {
      if (i === 0 || i === 31 || j === 0 || j === 7) return [0.12, 0.12, 0.12];
      const cx = i - off, cy = j - 1, ch = plateText[Math.floor(cx / 4)], col = cx % 4;
      if (cx >= 0 && cx < cols && ch && col < 3 && cy < 5 && FONT[ch] && FONT[ch][cy * 3 + col] === '1') return [0.10, 0.10, 0.10];
      return [0.93, 0.93, 0.88];
    });
  }
  // --- small tiles ---
  region(R.paint, () => paint(1.02));
  region(R.black, () => dab(BLACK, 0.06));
  region(R.under, () => dab(DARK, 0.06));
  region(R.inner, () => dab([0.13, 0.13, 0.13], 0.05));
  region(R.tread, (a, b, i, j) => ((i + (j >> 2)) % 4 === 0 ? [0.08, 0.08, 0.08] : dab([0.16, 0.16, 0.16], 0.08)));
  region(R.shadow, (a, b, i, j) => { // dithered 1-bit cutout ellipse
    const d = Math.hypot((a - 0.5) / 0.5, (b - 0.5) / 0.5);
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(j % 4) * 4 + (i % 4)] / 16;
    const op = clamp((1.0 - d) / 0.12, 0, 1);
    return [0.30, 0.31, 0.32, op > bayer ? 255 : 0];
  });
  const glassTile = (reg, wipers) => region(reg, (u, v) => {
    if (u < 0.05 || u > 0.95 || v < 0.09 || v > 0.93) return BLACK;            // rubber surround / pillars
    for (const [c, len] of wipers) {                                           // parked wiper arms
      if (u > c && u < c + len && Math.abs(v - (0.16 + (u - c) * 0.10)) < 0.03) return DARK;
    }
    return glass((v - 0.09) / 0.84, u);
  });
  glassTile(R.wscr, [[0.20, 0.30], [0.56, 0.30]]);
  glassTile(R.hatch, [[0.36, 0.34]]);                                           // single rear wiper
  region(R.wheel, (a, b) => { // stamped 13" steel wheel with a small hub cap
    const r = Math.hypot(a, b), ang = Math.atan2(b, a);
    if (r > 0.98) return [0.07, 0.07, 0.07];
    if (r > 0.62) return dab(r > 0.94 || r < 0.66 ? [0.11, 0.11, 0.11] : [0.17, 0.17, 0.17], 0.05);
    if (r > 0.58) return [0.36, 0.37, 0.37];
    const hole = r > 0.40 && r < 0.50 && Math.cos(ang * 4) > 0.75;
    if (hole) return DARK;
    if (r < 0.30) return r < 0.27 ? dab([0.80, 0.81, 0.79], 0.04) : [0.45, 0.46, 0.45];
    return dab([0.56, 0.57, 0.56], 0.04);
  });

  const tex = new THREE.DataTexture(data, TW, TH, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapNearestFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// ---------- triangle soup builder ----------
class Soup {
  constructor() { this.p = []; this.uv = []; this.fn = []; }
  // add a triangle, flipping it if its normal disagrees with the outward `hint`
  // `flatN` (optional) forces the shading normal, e.g. on the slightly tapered side caps, so long triangles there
  // don't show as lighter wedges under grazing light
  tri(a, b, c, ua, ub, uc, hint, flatN) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const area = Math.hypot(n[0], n[1], n[2]);
    if (area < 1e-7) return;                                                   // skip degenerate slivers
    if (hint && n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) { [b, c] = [c, b]; [ub, uc] = [uc, ub]; }
    this.p.push(...a, ...b, ...c); this.uv.push(...ua, ...ub, ...uc); this.fn.push(flatN || null);
  }
  quad(a, b, c, d, ua, ub, uc, ud, hint) { this.tri(a, b, c, ua, ub, uc, hint); this.tri(a, c, d, ua, uc, ud, hint); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();                                                  // non-indexed: flat facets
    const nrm = g.attributes.normal;
    this.fn.forEach((f, t) => { if (f) for (let k = 0; k < 3; k++) nrm.setXYZ(t * 3 + k, f[0], f[1], f[2]); });
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

// ---------- the shell builder: a side-view outline swept across the car ----------
// Each outline point {z, y, b, c1, c2, t}: the side silhouette edge sits at x = ±W; the surface then rolls over
// through a chamfer column at ±(W-b) (pushed out along the outline normal by c1) to the centreline (pushed out by c2),
// which gives crowned bonnets, a curved nose in plan and a rounded roof from few polygons. `t` tags the segment
// that starts at this point: which texture region it uses (or 'none' to leave it open).
function sweep(soup, pts, widthAt, regionFor, sideRegion) {
  const n = pts.length;
  // orientation of the loop in the (z, y) plane, so normals can point away from the inside
  let area = 0;
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; area += p.z * q.y - q.z * p.y; }
  const s = area > 0 ? 1 : -1;
  const segN = (i) => { const p = pts[i], q = pts[(i + 1) % n]; const dz = q.z - p.z, dy = q.y - p.y, l = Math.hypot(dz, dy) || 1; return [s * dy / l, -s * dz / l]; }; // (nz, ny)
  const rows = pts.map((p, i) => {
    const a = segN((i - 1 + n) % n), b = segN(i);
    let nz = a[0] + b[0], ny = a[1] + b[1]; const l = Math.hypot(nz, ny) || 1; nz /= l; ny /= l;
    const W = widthAt(p.z, p.y);
    const col = (x, c) => [x, p.y + ny * c, p.z + nz * c];
    return [col(-W, 0), col(-(W - p.b), p.c1), col(0, p.c2), col(W - p.b, p.c1), col(W, 0)];
  });
  // swept strips
  for (let i = 0; i < n; i++) {
    const t = pts[i].t; if (t === 'none') continue;
    const j = (i + 1) % n, A = rows[i], B = rows[j], [nz, ny] = segN(i);
    for (let k = 0; k < 4; k++) {
      const sx = (k < 2 ? -1 : 1) * 0.6;
      const corners = [A[k], A[k + 1], B[k + 1], B[k]];
      const uvs = corners.map((v, m) => regionFor(t, v, m < 2 ? i : j, rows));
      soup.quad(...corners, ...uvs, [sx, ny, nz]);
    }
  }
  // flat side caps (triangulated outline), at the actual silhouette edge positions
  const contour = pts.map((p) => new THREE.Vector2(p.z, p.y));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const side of [-1, 1]) {
    for (const [a, b, c] of tris) {
      const P = [a, b, c].map((i) => rows[i][side < 0 ? 0 : 4]);
      const U = [a, b, c].map((i) => uvOf(sideRegion, pts[i].z, pts[i].y));
      soup.tri(P[0], P[1], P[2], U[0], U[1], U[2], [side, 0, 0], [side, 0, 0]);
    }
  }
}

// arch: points on a circle around an axle, from the rear-lower intersection with the floor over the top to the front
function arch(zc, rad, tag, from, to, steps) {
  const out = [];
  for (let k = 0; k <= steps; k++) {
    const th = (from + (to - from) * k / steps) * Math.PI / 180;
    out.push({ z: zc + rad * Math.cos(th), y: YA + rad * Math.sin(th), b: 0.03, c1: 0, c2: 0, t: tag });
  }
  return out;
}

function buildBody(atlasRegions) {
  const soup = new Soup();
  const W0 = WID / 2;
  // plan view (factory drawing): nose corners round back over the last 0.4 m, the tail is squarer
  const widthLower = (z) => {
    const dF = z + LEN / 2, dR = LEN / 2 - z;
    let w = W0;
    if (dF < 0.42) w -= 0.085 * (1 - dF / 0.42) ** 2;
    if (dR < 0.30) w -= 0.055 * (1 - dR / 0.30) ** 2;
    return w;
  };
  const F = (z, y, t, b = 0.065, c1 = 0.02, c2 = 0.05) => ({ z, y, t, b, c1, c2 });
  const T = (z, y, t, b = 0.075, c1 = 0.015, c2 = 0.035) => ({ z, y, t, b, c1, c2 });
  const U = (z, y, t = 'under') => ({ z, y, t, b: 0.03, c1: 0, c2: 0 });
  const zN = -LEN / 2, zT = LEN / 2;
  // ---- lower body outline, traced from the factory side view: up the nose, over the bonnet and belt,
  // down the tail, back along the floor through both wheel arches
  const lower = [
    F(zN + 0.123, 0.275, 'front', 0.06, 0.01, 0.03),   // bumper lower lip
    F(zN + 0.028, 0.320, 'front', 0.06, 0.01, 0.03),
    F(zN, 0.420, 'front', 0.065, 0.015, 0.03),
    F(zN, 0.580, 'front', 0.065, 0.015, 0.03),          // bumper top front edge
    F(zN + 0.035, 0.596, 'front', 0.07, 0.015, 0.04),   // narrow shelf back to the lamp line
    F(zN + 0.053, 0.610, 'front', 0.07, 0.015, 0.04),   // lamp bottom; the lamp face leans back
    F(zN + 0.091, 0.768, 'front', 0.07, 0.015, 0.04),   // lamp / grille top
    T(zN + 0.125, 0.800, 'top', 0.08, 0.02, 0.035),     // bonnet leading edge
    T(-1.600, 0.836, 'top'),
    T(-1.300, 0.870, 'top'),
    T(-1.000, 0.900, 'top'),
    T(-0.780, 0.920, 'top', 0.07, 0.01, 0.02),          // scuttle at the windscreen base
    T(0.500, 0.905, 'top', 0.07, 0.01, 0.01),           // beltline under the side glass
    T(1.500, 0.925, 'top', 0.07, 0.012, 0.015),
    T(1.785, 0.935, 'top', 0.07, 0.012, 0.02),          // hatch glass base
    F(1.835, 0.905, 'rear', 0.07, 0.015, 0.03),         // tailgate top lip
    F(1.858, 0.790, 'rear', 0.065, 0.02, 0.04),
    F(1.872, 0.568, 'rear', 0.065, 0.02, 0.04),         // lamp bottom, on the bumper shelf
    F(zT - 0.018, 0.556, 'rear', 0.065, 0.02, 0.04),    // bumper top
    F(zT, 0.530, 'rear', 0.06, 0.015, 0.035),
    F(zT, 0.400, 'rear', 0.06, 0.015, 0.03),
    F(zT - 0.048, 0.300, 'rear', 0.06, 0.01, 0.03),
    U(zT - 0.123, 0.240),
    ...arch(ZR, 0.36, 'well', -13, 193, 8).map((p, k, a) => (k === a.length - 1 ? { ...p, t: 'under' } : p)),
    U(-0.40, 0.200),
    ...arch(ZF, 0.36, 'well', -13, 193, 8).map((p, k, a) => (k === a.length - 1 ? { ...p, t: 'under' } : p)),
  ];
  const regionFor = (t, v, i, rows) => {
    const x = v[0], y = v[1], z = v[2];
    if (t === 'front') return uvOf(atlasRegions.front, x, y);
    if (t === 'rear') return uvOf(atlasRegions.rear, x, y);
    if (t === 'well' || t === 'under') return uvOf(atlasRegions.under, 0.5, 0.5);
    return uvOf(atlasRegions.paint, (x + 1) / 2, (z + 2) / 4);
  };
  sweep(soup, lower, (z) => widthLower(z), regionFor, atlasRegions.side);

  // ---- greenhouse: windscreen, long flat roof, raked hatch glass. Its bottom sinks 1-2 cm into the belt
  // (no coplanar faces). Width ±0.725 m at the belt, ±0.60 m at the roof (front and plan views).
  const widthGreen = (z, y) => 0.725 - (y - 0.90) * 0.28 - 0.045 * clamp((z - 1.15) / 0.65, 0, 1) - 0.02 * clamp((-0.35 - z) / 0.43, 0, 1);
  const green = [
    { z: -0.775, y: 0.900, t: 'wscr', b: 0.05, c1: 0.015, c2: 0.05 },
    { z: -0.290, y: 1.325, t: 'paint', b: 0.075, c1: 0.015, c2: 0.035 },
    { z: 0.500, y: HGT, t: 'paint', b: 0.075, c1: 0.015, c2: 0.035 },
    { z: 1.165, y: 1.312, t: 'hatch', b: 0.07, c1: 0.015, c2: 0.03 },
    { z: 1.792, y: 0.918, t: 'none', b: 0.06, c1: 0.01, c2: 0.01 },
    { z: 0.500, y: 0.885, t: 'none', b: 0.06, c1: 0, c2: 0 },
  ];
  const ys = { wscr: [0.900, 1.325], hatch: [0.918, 1.312] };
  const regionG = (t, v, i, rows) => {
    const x = v[0], y = v[1];
    if (t === 'wscr' || t === 'hatch') {
      const edge = Math.abs(rows[i][4][0]) || 0.7;
      const [y0, y1] = ys[t];
      return uvOf(atlasRegions[t], 0.5 + x / (2 * edge), (y - y0) / (y1 - y0));
    }
    return uvOf(atlasRegions.paint, (x + 1) / 2, y);
  };
  sweep(soup, green, widthGreen, regionG, atlasRegions.green);

  // ---- number plates: own quads with 1.6 cm texels, standing 1.5 cm+ proud of the bumper / tailgate recess
  {
    const P = atlasRegions.plate, u = (a, b) => uvOf(P, a, b);
    const zf = -LEN / 2 - 0.030 - 0.016;                       // bumper face is crowned 3 cm at the centreline
    soup.quad([0.26, 0.445, zf], [-0.26, 0.445, zf], [-0.26, 0.555, zf], [0.26, 0.555, zf], u(0, 0), u(1, 0), u(1, 1), u(0, 1), [0, 0, -1]);
    const zr = (y) => 1.858 + (0.790 - y) / 0.222 * 0.014 + 0.040 + 0.016; // tail face plus its crown plus 1.6 cm
    soup.quad([-0.255, 0.583, zr(0.583)], [0.255, 0.583, zr(0.583)], [0.255, 0.690, zr(0.690)], [-0.255, 0.690, zr(0.690)], u(0, 0), u(1, 0), u(1, 1), u(0, 1), [0, 0, 1]);
  }
  // ---- dark liners inside the wheel arches, inboard of the tyres, so the hollow shell can't be seen through
  {
    const d = uvOf(atlasRegions.under, 0.5, 0.5);
    for (const [zc, tr] of [[ZF, TRACK_F], [ZR, TRACK_R]]) for (const sx of [-1, 1]) {
      const x = sx * (tr / 2 - 0.13), z0 = zc - 0.37, z1 = zc + 0.37, y0 = 0.19, y1 = YA + 0.37;
      soup.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], d, d, d, d, [sx, 0, 0]);
    }
  }
  // ---- door mirrors: small black wedges on the sail at the front corner of the door glass.
  // Width over the mirrors is 1.75 m on the factory front view, so they reach x = ±0.875.
  for (const sx of [-1, 1]) {
    const x0 = sx * 0.70, x1 = sx * 0.875, z0 = -0.715, z1 = -0.605, y0 = 0.885, y1 = 0.980;
    const bl = uvOf(atlasRegions.black, 0.5, 0.5);
    const box = [
      [x0, y0, z0], [x1, y0 + 0.01, z0 + 0.025], [x1, y1 - 0.01, z0 + 0.025], [x0, y1, z0],   // front (leaning)
      [x0, y0, z1], [x1, y0 + 0.01, z1], [x1, y1 - 0.01, z1], [x0, y1, z1],                 // back
    ];
    const f = (a, b, c, d, h) => soup.quad(box[a], box[b], box[c], box[d], bl, bl, bl, bl, h);
    f(0, 1, 2, 3, [0, 0, -1]); f(4, 5, 6, 7, [0, 0, 1]); f(1, 5, 6, 2, [sx, 0, 0]);
    f(3, 2, 6, 7, [0, 1, 0]); f(0, 1, 5, 4, [0, -1, 0]);
    // mirror glass facing back, 1 cm proud of the back face
    const mg = uvOf(atlasRegions.wscr, 0.5, 0.7);
    soup.quad([x0 + sx * 0.03, y0 + 0.018, z1 + 0.01], [x1 - sx * 0.015, y0 + 0.022, z1 + 0.01], [x1 - sx * 0.015, y1 - 0.022, z1 + 0.01], [x0 + sx * 0.03, y1 - 0.018, z1 + 0.01], mg, mg, mg, mg, [0, 0, 1]);
  }
  // ---- exhaust tail pipe, left rear, just under the bumper
  {
    const d = uvOf(atlasRegions.under, 0.5, 0.5), x = -0.42, y = 0.20, z0 = 1.70, z1 = 1.985, r = 0.025;
    const c = [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]];
    for (let k = 0; k < 4; k++) { const a = c[k], b = c[(k + 1) % 4]; soup.quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1], d, d, d, d, [(a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - y, 0]); }
    soup.quad([c[0][0], c[0][1], z1], [c[1][0], c[1][1], z1], [c[2][0], c[2][1], z1], [c[3][0], c[3][1], z1], d, d, d, d, [0, 0, 1]);
  }
  return soup.geometry();
}

function buildWheel(atlasRegions, side) {
  const soup = new Soup(), seg = 10, r = TYRE_R, hw = 0.0825;  // 165 mm tyre
  const xo = side * hw, xi = -side * hw;                        // outer face towards the car's outside
  const face = (k) => { const a = (k / seg) * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; };
  for (let k = 0; k < seg; k++) {
    const [c0, s0] = face(k), [c1, s1] = face(k + 1);
    const p0 = (x, rr = r) => [x, s0 * rr, c0 * rr], p1 = (x, rr = r) => [x, s1 * rr, c1 * rr];
    // outer face: steel wheel texture
    soup.tri([xo * 1.0, 0, 0], p0(xo), p1(xo), uvOf(atlasRegions.wheel, 0, 0), uvOf(atlasRegions.wheel, side * c0, s0), uvOf(atlasRegions.wheel, side * c1, s1), [side, 0, 0]);
    // inner face: plain dark
    const ui = uvOf(atlasRegions.inner, 0.5, 0.5);
    soup.tri([xi, 0, 0], p0(xi), p1(xi), ui, ui, ui, [-side, 0, 0]);
    // tread, slightly rounded shoulder via a mid ring
    const u0 = k / seg, u1 = (k + 1) / seg;
    soup.quad(p0(xi), p1(xi), p1(xo), p0(xo), uvOf(atlasRegions.tread, 0, u0), uvOf(atlasRegions.tread, 0, u1), uvOf(atlasRegions.tread, 1, u1), uvOf(atlasRegions.tread, 1, u0), [0, (s0 + s1) / 2, (c0 + c1) / 2]);
  }
  return soup.geometry();
}

/**
 * Create a VAZ-2108 Samara.
 * @param {object} [opts]
 * @param {string|number[]} [opts.color='cherry'] key of VAZ_COLORS or linear [r,g,b] 0..1
 * @param {string} [opts.plate='AB-1994'] number plate text (A-Z, 0-9, '-', max 7 chars)
 * @param {boolean} [opts.shadow=true] add the 1-bit cutout contact shadow
 * @param {number} [opts.seed=2108] seed for the paint dabs
 * @returns {THREE.Group}
 */
export function createVaz2108(opts = {}) {
  const color = Array.isArray(opts.color) ? opts.color : (VAZ_COLORS[opts.color] || VAZ_COLORS.cherry);
  const plateText = String(opts.plate ?? 'AB-1994').toUpperCase().slice(0, 7);
  const tex = makeAtlas(color, plateText, opts.seed ?? 2108);
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  mat.name = 'vaz2108';

  const group = new THREE.Group();
  group.name = 'VAZ-2108';
  const body = new THREE.Mesh(buildBody(R), mat);
  body.name = 'body';
  group.add(body);

  const wheels = {};
  const wheelGeo = { [-1]: buildWheel(R, -1), [1]: buildWheel(R, 1) };
  for (const [key, z, track] of [['FL', ZF, TRACK_F], ['FR', ZF, TRACK_F], ['RL', ZR, TRACK_R], ['RR', ZR, TRACK_R]]) {
    const side = key[1] === 'L' ? -1 : 1;
    const w = new THREE.Mesh(wheelGeo[side], mat);
    w.name = 'wheel_' + key;
    w.position.set(side * track / 2, YA, z);
    group.add(w);
    wheels[key] = w;
  }

  if (opts.shadow !== false) {
    const sm = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 });
    sm.name = 'vaz2108-shadow';
    const sg = new THREE.PlaneGeometry(1.95, 4.35);
    const uv = sg.attributes.uv; // remap the plane's 0..1 uvs into the shadow tile
    for (let i = 0; i < uv.count; i++) { const q = uvOf(R.shadow, uv.getX(i), 1 - uv.getY(i)); uv.setXY(i, q[0], q[1]); }
    const sh = new THREE.Mesh(sg, sm);
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02;
    sh.name = 'contactShadow';
    group.add(sh);
  }

  let triangles = 0;
  group.traverse((o) => { if (o.isMesh) triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  group.userData = {
    slug: 'vaz-2108', model: 'VAZ-2108 (Lada Samara, 3-door)', variant: '3-door hatch, early short-nose front',
    dims: { length: LEN, width: WID, height: HGT, wheelbase: WB }, trackFront: TRACK_F, trackRear: TRACK_R,
    wheelRadius: TYRE_R,
    wheels: ['FL', 'FR', 'RL', 'RR'].map((k) => ({ object: wheels[k], radius: TYRE_R, front: k[0] === 'F', key: k })),
    triangles,
    guesses: [
      'body sections between the traced side, front, rear and plan outlines (crown of bonnet and roof, corner rounding)',
      'exact lens colours: amber indicator in the headlamp block (some cars had a clear lens), tail lamp section widths',
      'grille slot and bumper slot counts, badge artwork (stylised), no fuel filler painted',
      'paint shades (VAZ catalogue names, toned to the Colville palette)', '1990s Latvian plate style',
    ],
  };
  return group;
}

export default createVaz2108;
