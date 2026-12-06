// Moskvich-412 (IZh-412IE-028 build, Izhevsk 1982-1997): the Moskvich you would see on a Riga street in the 1990s.
// Procedural low-poly / PS1-style model. No external assets: the one 256x128 texture atlas is painted here in code.
//
// Units: metres. Origin: ground level, centre of the car's footprint. +Y up. Forward is -Z. The car's right is +X,
// so the driver (left-hand drive) sits on the -X side.
//
// Usage:
//   import { createMoskvich412 } from './moskvich412.js';
//   const car = createMoskvich412({ color: 'skyBlue', plate: 'AB-4120' });
//   scene.add(car);
//   // roll:  car.userData.wheels.forEach(w => w.spin.rotation.x -= metres / w.radius);
//   // steer: car.userData.wheels.filter(w => w.front).forEach(w => w.object.rotation.y = angle);   // + = left
//
// Sourced vs guessed is listed in README.md. Rev 2 (2026-12-05) re-drew the profile, glass, lamps and bumpers from
// Wikimedia Commons photos of IZh-412-028 cars (one of them Latvian-plated): single round headlamp per side in a
// full-width black grille, amber-over-clear corner lamps, rubber over-riders, horizontal four-segment tail lamps,
// small rear-wing fins with amber triangle lamps, no front quarter vents, cabin set well forward of a long boot.

import * as THREE from 'three';

// ------------------------------------------------------------------ dimensions (metres)
export const DIMENSIONS = {
  length: 4.25,      // over the over-riders (ru.wikipedia infobox, Moskvich-412); 4.22 m over the bumper blades
  width: 1.55,
  height: 1.48,
  wheelbase: 2.40,
  track: 1.27,       // front and rear (ru.wikipedia infobox)
  tyre: '165/80 R13 (6.45-13)',
};
// axle positions: front overhang 0.72 m, rear 1.06 m to the over-rider faces. Ratio measured off a square-on side
// photo (Commons "M-412IE-1974-76-side-view.jpg", same 412IE body) and scaled to the sourced length.
const ZF = -1.365, ZR = 1.035;
const WR = 0.30;                 // tyre radius for 165/80 R13
const HW = 0.775;                // body half width
const CH = 0.045;                // chamfer on all body edges
const AR = 0.355, AC = 0.30, SILL = 0.24;   // wheel arch radius / centre height, sill bottom

export const PAINTS = {          // period Soviet colours, muted toward the project's Colville palette (all GUESSES)
  skyBlue: [146, 172, 186],      // pale blue, very common
  beige: [206, 190, 152],
  white: [222, 220, 208],
  cherry: [140, 54, 50],
  green: [118, 142, 106],
  orange: [196, 112, 60],
  navy: [62, 78, 104],
};

// ------------------------------------------------------------------ atlas layout (pixels in a 256x128 canvas)
const AW = 256, AH = 160;
const R = {
  side: [0, 0, 256, 48],   gh: [0, 48, 128, 32],    ws: [128, 48, 64, 32],  rw: [192, 48, 64, 32],
  grille: [0, 80, 96, 32], tail: [96, 80, 64, 16],  plate: [96, 96, 64, 16], wheel: [160, 80, 32, 32],
  paint: [192, 80, 16, 16], chrome: [208, 80, 16, 16], rubber: [224, 80, 16, 16], under: [240, 80, 16, 16],
  tread: [192, 96, 16, 16], glass: [208, 96, 16, 16], amber: [224, 96, 16, 16], red: [240, 96, 16, 16],
  top: [0, 112, 256, 16],
  lamp: [0, 128, 32, 32], ind: [32, 128, 16, 32], flap: [48, 128, 16, 16], rear: [64, 128, 64, 32],
};
const uvp = (px, py) => [px / AW, 1 - py / AH];
// world -> atlas for the planar-mapped regions
const SIDE_Z = [-2.12, 2.12], SIDE_Y = [0.20, 1.00];
const GH_Z = [-0.80, 1.28], GH_Y = [0.94, 1.49];
const sidePx = (z, y) => [(z - SIDE_Z[0]) / (SIDE_Z[1] - SIDE_Z[0]) * 256, (SIDE_Y[1] - y) / (SIDE_Y[1] - SIDE_Y[0]) * 48];
const ghPx = (z, y) => [(z - GH_Z[0]) / (GH_Z[1] - GH_Z[0]) * 128, 48 + (GH_Y[1] - y) / (GH_Y[1] - GH_Y[0]) * 32];
const rearPx = (x, y) => [64 + (x + 0.8) / 1.6 * 64, 128 + (0.96 - y) / 0.66 * 32];
const topPx = (z, x) => [(z - SIDE_Z[0]) / (SIDE_Z[1] - SIDE_Z[0]) * 256, 112 + (x + 0.8) / 1.6 * 16];
const patchUV = (r, s = 0.5, t = 0.5) => uvp(r[0] + 2 + s * (r[2] - 4), r[1] + 2 + t * (r[3] - 4));

// ------------------------------------------------------------------ 3x5 pixel font for the number plate
const FONT = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111',
  9: '111101111001110', '-': '000000111000000', ' ': '000000000000000',
};

// ------------------------------------------------------------------ texture atlas
const texCache = new Map();
function paintAtlas(paint, plate) {
  const key = paint.join(',') + '|' + plate;
  if (texCache.has(key)) return texCache.get(key);
  const cv = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(AW, AH);
  cv.width = AW; cv.height = AH;
  const g = cv.getContext('2d');
  const col = (c, k = 1) => `rgb(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)})`;
  const rect = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const poly = (pts, c, stroke) => {
    g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath();
    if (c) { g.fillStyle = c; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); }
  };
  const line = (a, b, c, w = 1) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
  const P = col(paint), Pd = col(paint, 0.82), Pgap = col(paint, 0.45), Pl = col(paint.map((v) => Math.min(255, v * 1.12 + 10)));
  const CHR = 'rgb(176,180,178)', CHRd = 'rgb(120,122,120)', RUB = 'rgb(34,34,36)';
  const glassGrad = (y0, y1) => { const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, 'rgb(150,164,170)'); gr.addColorStop(0.45, 'rgb(84,98,108)'); gr.addColorStop(1, 'rgb(46,54,62)'); return gr; };

  // --- solid patches
  rect(...R.paint, P); rect(...R.chrome, CHR); rect(...R.rubber, RUB); rect(...R.under, 'rgb(40,38,36)');
  rect(...R.tread, 'rgb(30,30,32)'); for (let i = 0; i < 16; i += 3) rect(R.tread[0], R.tread[1] + i, 16, 1, 'rgb(46,46,48)');
  rect(...R.glass, 'rgb(52,60,68)'); rect(...R.amber, 'rgb(226,150,52)'); rect(...R.red, 'rgb(170,40,36)');

  // --- body side (left side as seen from outside: front of the car on the left of the image)
  const S = sidePx;
  rect(...R.side, P);
  { // below the waist the flank turns under, away from the sky: a shade darker, then road grime toward the sill
    const [, yc] = S(0, 0.64); rect(0, yc, 256, 48 - yc, Pd);
    const gr = g.createLinearGradient(0, S(0, 0.42)[1], 0, 48); gr.addColorStop(0, 'rgba(60,54,46,0)'); gr.addColorStop(1, 'rgba(60,54,46,0.55)');
    g.fillStyle = gr; g.fillRect(0, S(0, 0.42)[1], 256, 48);
    rect(0, S(0, 0.945)[1], 256, 1, Pl);                                         // shoulder highlight under the belt
    rect(...S(-0.76, 0.978), S(1.26, 0)[0] - S(-0.76, 0)[0], 1, CHR);           // bright belt moulding under the side glass
    rect(...S(1.26, 0.966), S(2.02, 0)[0] - S(1.26, 0)[0], 1, CHRd);            // ...carried back along the rear wing top
    rect(...S(ZF + AR + 0.03, 0.262), S(ZR - AR - 0.03, 0)[0] - S(ZF + AR + 0.03, 0)[0], 1, CHR); // sill moulding
  }
  // door gaps: front door -0.735..0.115, rear door 0.115..0.94 with its tail cut round the rear arch
  const gapV = (z, y0, y1) => line(S(z, y0), S(z, y1), Pgap);
  gapV(-0.735, 0.975, 0.275); gapV(0.115, 0.975, 0.275); gapV(0.94, 0.975, 0.70);
  line(S(-0.735, 0.275), S(ZR - AR - 0.03, 0.275), Pgap);
  { g.strokeStyle = Pgap; g.beginPath();
    const r = AR + 0.035, th0 = Math.acos((0.94 - ZR) / r);
    for (let a = 0; a <= 1.0001; a += 0.1) {
      const th = th0 + a * (Math.PI - 0.12 - th0), p = S(ZR + r * Math.cos(th), AC + r * Math.sin(th));
      a ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]);
    }
    g.stroke(); }
  // shadow lip round both arches
  for (const zc of [ZF, ZR]) {
    g.strokeStyle = col(paint, 0.6); g.beginPath();
    for (let th = 0; th <= Math.PI + 1e-3; th += Math.PI / 12) { const p = S(zc + (AR + 0.015) * Math.cos(th), AC + (AR + 0.015) * Math.sin(th)); th ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }
    g.stroke();
  }
  // flush door handles (IZh-028 type): chrome strip over a dark recess, high up under the belt, at the rear of each door
  for (const z of [0.03, 0.86]) { const [x, y] = S(z, 0.925); rect(x - 4, y, 7, 2, Pgap); rect(x - 4, y, 7, 1, CHR); }
  { const [x, y] = S(-0.84, 0.82); rect(x - 1, y - 1, 3, 3, CHRd); rect(x, y, 1, 1, 'rgb(226,150,52)'); }   // round side repeater
  { const [x, y] = S(-1.62, 0.83); rect(x, y, 2, 1, CHR); rect(x + 3, y, 6, 1, CHR); }                       // wing script
  { const [x, y] = S(1.95, 0.80); rect(x, y, 1, 3, CHRd); }                                                     // rear wing seam stub

  // --- greenhouse side (pillars in paint, glass painted on; no quarter vents on the 028)
  const Gp = (pts) => pts.map(([z, y]) => ghPx(z, y));
  rect(...R.gh, P);
  const gy0 = ghPx(0, 1.40)[1], gy1 = ghPx(0, 0.99)[1];
  const frontGlass = Gp([[-0.665, 0.99], [-0.37, 1.40], [0.08, 1.40], [0.08, 0.99]]);
  const rearGlass = Gp([[0.15, 0.99], [0.15, 1.40], [0.79, 1.40], [0.905, 0.99]]);
  poly(frontGlass, glassGrad(gy0, gy1), CHR); poly(rearGlass, glassGrad(gy0, gy1), CHR);
  g.globalAlpha = 0.35; poly(Gp([[-0.40, 1.30], [-0.30, 1.40], [-0.16, 1.40], [-0.32, 1.22]]), 'rgb(200,210,212)'); g.globalAlpha = 1; // sky streak
  g.globalAlpha = 0.5; rect(...ghPx(-0.12, 1.20), 6, 5, 'rgb(28,30,34)'); rect(...ghPx(0.62, 1.17), 7, 5, 'rgb(28,30,34)'); g.globalAlpha = 1; // headrests (from 1984)
  rect(0, ghPx(0, 1.44)[1], 128, 1, Pgap);                           // rain gutter line

  // --- windscreen and rear window (rectangles, the mesh squeezes them into the trapezoids)
  const screen = (r, wipers) => {
    const [x, y, w, h] = r;
    rect(x, y, w, h, P);
    rect(x + 3, y + 2, w - 6, h - 4, CHR);
    g.fillStyle = glassGrad(y + 3, y + h - 3); g.fillRect(x + 4, y + 3, w - 8, h - 6);
    g.globalAlpha = 0.3; poly([[x + 10, y + h - 4], [x + 22, y + 3], [x + 30, y + 3], [x + 18, y + h - 4]], 'rgb(214,222,222)'); g.globalAlpha = 1;
    if (wipers) {
      rect(x + 4, y + h - 6, w - 8, 3, 'rgb(36,38,42)');                                 // dashboard
      g.strokeStyle = 'rgb(30,32,36)'; g.beginPath(); g.arc(x + 20, y + h - 8, 5, Math.PI, 0); g.stroke(); // steering wheel, LHD
      line([x + 8, y + h - 4], [x + 26, y + h - 9], 'rgb(24,24,26)'); line([x + 34, y + h - 4], [x + 52, y + h - 9], 'rgb(24,24,26)');
    } else rect(x + 4, y + h - 6, w - 8, 3, 'rgb(40,38,40)');                        // parcel shelf
  };
  screen(R.ws, true); screen(R.rw, false);

  // --- grille (IZh-412-028: full-width black plastic panel, fine horizontal bars, a square black surround round each
  //     single 7-inch headlamp, small IZh badge). Covers x -0.62..0.62, y 0.54..0.80. The lamps themselves are geometry.
  {
    const [gx, gy, gw, gh] = R.grille;
    const X = (x) => gx + (x + 0.62) / 1.24 * gw, Y = (y) => gy + (0.80 - y) / 0.26 * gh;
    rect(gx, gy, gw, gh, 'rgb(30,30,32)');
    for (let yy = gy + 4; yy < gy + gh - 3; yy += 2) rect(X(-0.36), yy, X(0.36) - X(-0.36), 1, 'rgb(60,60,62)');
    rect(X(-0.36), gy + 3, X(0.36) - X(-0.36), 1, 'rgb(84,84,86)');
    rect(gx, gy, gw, 1, 'rgb(70,70,72)'); rect(gx, gy + gh - 1, gw, 1, 'rgb(20,20,22)');
    for (const s of [-1, 1]) {                                  // lamp surrounds: slightly raised black squares
      const x0 = X(s < 0 ? -0.61 : 0.39), x1 = X(s < 0 ? -0.39 : 0.61);
      rect(x0, Y(0.775), x1 - x0, Y(0.555) - Y(0.775), 'rgb(22,22,24)');
      rect(x0, Y(0.775), x1 - x0, 1, 'rgb(64,64,66)');
    }
    rect(X(-0.05), Y(0.70), X(0.05) - X(-0.05), 3, 'rgb(150,156,160)'); rect(X(-0.04), Y(0.70) + 1, X(0.04) - X(-0.04), 1, 'rgb(52,70,130)'); // IZh badge
  }

  // --- headlamp lens (mapped onto the round lens face): chrome rim, fluted glass, bright reflector centre
  {
    const [lx, ly] = R.lamp, cx = lx + 16, cy = ly + 16;
    const disc = (r, c) => { g.fillStyle = c; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); };
    rect(lx, ly, 32, 32, 'rgb(22,22,24)');
    disc(16, CHR); disc(14, 'rgb(196,202,198)'); disc(12.5, 'rgb(214,218,212)');
    g.fillStyle = 'rgb(176,182,180)'; for (let k = -12; k <= 12; k += 3) g.fillRect(cx - 12, cy + k, 24, 1);   // flutes
    disc(4.5, 'rgb(236,236,224)'); rect(cx - 6, cy - 9, 3, 3, 'rgb(248,248,240)');
  }
  // --- corner lamp: amber indicator over a clear side lamp, chrome edge (wraps round the wing corner)
  {
    const [ix, iy, iw, ih] = R.ind;
    rect(ix, iy, iw, ih, CHR);
    rect(ix + 1, iy + 1, iw - 2, 16, 'rgb(222,132,40)'); for (let k = 3; k < 16; k += 3) rect(ix + 1, iy + k, iw - 2, 1, 'rgb(196,108,30)');
    rect(ix + 1, iy + 18, iw - 2, ih - 19, 'rgb(220,218,206)'); for (let k = 20; k < ih - 1; k += 3) rect(ix + 1, iy + k, iw - 2, 1, 'rgb(190,190,180)');
  }
  // --- rear panel (seen from behind, car's left on the left): boot lid comes down to just above the tail lamps
  {
    const [rx, ry, rw, rh] = R.rear;
    rect(rx, ry, rw, rh, P);
    const gy = rearPx(0, 0.775)[1], gx0 = rearPx(-0.66, 0)[0], gx1 = rearPx(0.66, 0)[0];
    rect(rx, ry + Math.round(gy), rw, rh - Math.round(gy - ry), Pd);
    rect(gx0, gy, gx1 - gx0, 1, Pgap); rect(gx0, gy - 1, gx1 - gx0, 1, Pl);
    rect(gx0, ry, 1, gy - ry, Pgap); rect(gx1, ry, 1, gy - ry, Pgap);
    { const [x, y] = rearPx(0, 0.66); rect(x - 3, y, 6, 1, CHRd); }         // plate lamp
  }
  // --- fuel filler flap on the rear panel: body colour with a shut line
  { const [fx, fy] = R.flap; rect(fx, fy, 16, 16, Pgap); rect(fx + 1, fy + 1, 14, 14, P); rect(fx + 1, fy + 1, 14, 1, Pl); }

  // --- tail lamp (right-hand lamp, outer end on the right). Inner to outer: reverse (clear), stop/tail (red),
  //     indicator (amber), tail (red), in a bright frame. x 0.36..0.73, y 0.655..0.755
  {
    const [tx, ty, tw, th] = R.tail;
    rect(tx, ty, tw, th, CHR);
    rect(tx + 1, ty + 2, 11, th - 4, 'rgb(222,218,204)');
    rect(tx + 13, ty + 2, 20, th - 4, 'rgb(164,34,30)');
    rect(tx + 34, ty + 2, 10, th - 4, 'rgb(226,140,60)');
    rect(tx + 45, ty + 2, 18, th - 4, 'rgb(164,34,30)');
    for (let i = tx + 3; i < tx + tw - 1; i += 3) rect(i, ty + 2, 1, th - 4, 'rgba(0,0,0,0.16)');
    rect(tx + 1, ty + 2, tw - 2, 1, 'rgba(255,255,255,0.35)');
  }

  // --- number plate: 1990s Latvian (1992-2004 issue): white, black border, small red-white-red flag over "LV" at
  //     the left, then two letters, a dash and up to four digits.
  {
    const [px, py, pw, ph] = R.plate;
    rect(px, py, pw, ph, 'rgb(30,30,30)'); rect(px + 1, py + 1, pw - 2, ph - 2, 'rgb(228,226,214)');
    rect(px + 2, py + 3, 5, 1, 'rgb(150,40,40)'); rect(px + 2, py + 4, 5, 1, 'rgb(232,230,220)'); rect(px + 2, py + 5, 5, 1, 'rgb(150,40,40)');
    g.fillStyle = 'rgb(24,24,24)'; g.fillRect(px + 2, py + 8, 1, 4); g.fillRect(px + 2, py + 11, 2, 1); g.fillRect(px + 5, py + 8, 1, 3); g.fillRect(px + 6, py + 11, 1, 1);
    const txt = String(plate).toUpperCase().slice(0, 8), cw = 7, x0 = px + 9 + Math.round((pw - 10 - txt.length * cw + 1) / 2), y0 = py + 3;
    [...txt].forEach((ch, i) => { const f = FONT[ch] || FONT[' ']; for (let k = 0; k < 15; k++) if (f[k] === '1') g.fillRect(x0 + i * cw + (k % 3) * 2, y0 + Math.floor(k / 3) * 2, 2, 2); });
  }

  // --- wheel face: tyre, painted steel rim, small chrome hubcap
  {
    const [wx, wy] = R.wheel, cx = wx + 16, cy = wy + 16;
    const disc = (r, c) => { g.fillStyle = c; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); };
    rect(wx, wy, 32, 32, 'rgb(30,30,32)');
    disc(16, 'rgb(32,32,34)'); disc(14.5, 'rgb(44,44,46)'); disc(10.5, 'rgb(96,98,96)'); disc(9.6, 'rgb(150,152,148)');
    disc(5.5, 'rgb(118,120,118)'); disc(4.8, 'rgb(206,208,202)'); rect(cx - 2, cy - 3, 2, 2, 'rgb(246,246,238)');
    g.fillStyle = 'rgb(70,72,70)'; for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + 0.3; g.fillRect(cx + Math.cos(a) * 7.5 - 1, cy + Math.sin(a) * 7.5 - 1, 2, 2); } // rim vents
  }

  // --- top: hood (cowl at z -0.80) and boot lid (from the rear window base to the tail) seams, cowl vent
  {
    const T = topPx;
    rect(...R.top, P);
    const seam = (a, b) => line(T(...a), T(...b), Pgap);
    seam([-0.80, -0.68], [-0.80, 0.68]); seam([-2.0, -0.68], [-0.80, -0.68]); seam([-2.0, 0.68], [-0.80, 0.68]);
    rect(T(-0.86, 0)[0], T(0, -0.6)[1], 2, T(0, 0.6)[1] - T(0, -0.6)[1], 'rgb(40,40,42)');   // cowl vent
    seam([1.29, -0.66], [1.29, 0.66]); seam([1.29, -0.66], [2.05, -0.66]); seam([1.29, 0.66], [2.05, 0.66]);
    { const [x, y] = T(1.85, 0.40); rect(x, y, 5, 1, CHR); }                                   // "Moskvich 412" boot script
  }

  // --- tempera grain + 15-bit colour
  const img = g.getImageData(0, 0, AW, AH), d = img.data;
  let s = 412;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < d.length; i += 4) {
    const k = 1 + (rnd() - 0.5) * 0.07;
    for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, Math.round(d[i + c] * k)) & 0xf8;
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapNearestFilter;
  tex.generateMipmaps = true;
  texCache.set(key, tex);
  return tex;
}

// ------------------------------------------------------------------ geometry builder (flat-shaded triangles)
class Builder {
  constructor() { this.p = []; this.uv = []; }
  // adds triangle a,b,c; flips it if it does not face roughly along `out`
  tri(a, b, c, ta, tb, tc, out) {
    if (out) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * out[0] + ny * out[1] + nz * out[2] < 0) { [b, c] = [c, b]; [tb, tc] = [tc, tb]; }
    }
    this.p.push(...a, ...b, ...c); this.uv.push(...ta, ...tb, ...tc);
  }
  quad(a, b, c, d, ta, tb, tc, td, out) { this.tri(a, b, c, ta, tb, tc, out); this.tri(a, c, d, ta, tc, td, out); }
  // axis-aligned box, every face mapped to one atlas patch, or `faces` = {px,nx,py,ny,pz,nz: [u0,v0,u1,v1]} rects
  box(x0, y0, z0, x1, y1, z1, patch, faces = {}) {
    const F = [
      ['px', [x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [x1, y0, z1], [1, 0, 0]],
      ['nx', [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x0, y0, z0], [-1, 0, 0]],
      ['py', [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]],
      ['ny', [x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [0, -1, 0]],
      ['pz', [x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1], [0, 0, 1]],
      ['nz', [x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [x1, y0, z0], [0, 0, -1]],
    ];
    for (const [k, a, b, cc, d, n] of F) {
      if (faces[k] === null) continue;      // null = skip this face (hidden)
      if (faces[k]) {                        // a=top-left b=top-right c=bottom-right d=bottom-left as seen from outside
        const [u0, v0, u1, v1] = faces[k];
        this.quad(a, b, cc, d, [u0, v0], [u1, v0], [u1, v1], [u0, v1], n);
      } else { const t = patchUV(patch); this.quad(a, b, cc, d, t, t, t, t, n); }
    }
  }
  geometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.computeVertexNormals();      // non-indexed, so these are face normals: flat shading
    return geo;
  }
}
const rectUV = (r, flip = false) => { const [x, y, w, h] = r, a = uvp(x + 0.5, y + 0.5), b = uvp(x + w - 0.5, y + h - 0.5); return flip ? [b[0], a[1], a[0], b[1]] : [a[0], a[1], b[0], b[1]]; };

// ------------------------------------------------------------------ body
// Side silhouette in (z, y), clockwise seen from the -X side: up the nose, back along the top, down the tail,
// forward along the sill with the two wheel arches. tag: 't' painted top/ends, 'w' wheel well, 'u' underside.
// Heights come off the square-on side photo, scaled to the sourced 1.48 m roof: hood 0.86 m at the nose rising to
// 0.975 m at the cowl, belt ~0.98 m, flat boot falling to 0.925 m at the tail.
function silhouette() {
  const P = [];
  const add = (z, y, t) => P.push({ z, y, t });
  add(-1.95, 0.30, 't'); add(-2.03, 0.40, 't'); add(-2.05, 0.52, 't'); add(-2.05, 0.80, 't');
  add(-2.065, 0.835, 't'); add(-2.01, 0.862, 't');                   // hood lip overhanging the grille
  add(-1.60, 0.895, 't'); add(-1.15, 0.935, 't'); add(-0.78, 0.975, 't');
  add(1.24, 0.98, 't'); add(1.70, 0.972, 't'); add(2.00, 0.955, 't');
  add(2.06, 0.925, 't'); add(2.07, 0.62, 't'); add(2.06, 0.42, 't'); add(2.00, 0.34, 'u'); add(1.88, 0.30, 'u');
  const arch = (zc) => {
    add(zc + AR, SILL, 'w');
    for (let i = 0; i <= 8; i++) { const th = (i / 8) * Math.PI; add(zc + AR * Math.cos(th), AC + AR * Math.sin(th), i === 8 ? 'u' : 'w'); }
    add(zc - AR, SILL, 'u');
  };
  arch(ZR); arch(ZF);
  add(-1.85, 0.27, 'u');
  return P;
}
// half width tapers a little toward the nose and tail in plan view
const halfW = (z) => HW - Math.max(0, -1.70 - z) * 0.09 - Math.max(0, z - 1.80) * 0.07;

function buildBody(B) {
  const S = silhouette(), n = S.length;
  // outward 2D normals per edge (clockwise polygon in z-right / y-up): (-dy, dz)
  const en = S.map((p, i) => { const q = S[(i + 1) % n], dz = q.z - p.z, dy = q.y - p.y, l = Math.hypot(dz, dy); return [-dy / l, dz / l]; });
  // inset outline for the flat side panels (chamfer)
  const I = S.map((p, i) => {
    const a = en[(i - 1 + n) % n], b = en[i];
    let mz = a[0] + b[0], my = a[1] + b[1]; const ml = Math.hypot(mz, my) || 1; mz /= ml; my /= ml;
    const k = Math.min(2.5, 1 / Math.max(0.2, mz * b[0] + my * b[1]));
    return { z: p.z - mz * CH * k, y: p.y - my * CH * k };
  });
  const sideUV = (z, y) => uvp(...sidePx(z, y));
  // side caps (one flat-ish panel per side, door lines painted on)
  const tris = THREE.ShapeUtils.triangulateShape(I.map((p) => new THREE.Vector2(p.z, p.y)), []);
  for (const s of [-1, 1]) {
    const V = I.map((p) => [s * halfW(p.z), p.y, p.z]);
    for (const [a, b, c] of tris) B.tri(V[a], V[b], V[c], sideUV(I[a].z, I[a].y), sideUV(I[b].z, I[b].y), sideUV(I[c].z, I[c].y), [s, 0, 0]);
  }
  // rim (top, nose, tail, wells, underside) and chamfer bands
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, p = S[i], q = S[j], ip = I[i], iq = I[j], out = [0, en[i][1], en[i][0]];
    const wp = halfW(p.z) - CH, wq = halfW(q.z) - CH;
    const tag = p.t === 'w' && q.t !== 'u' ? 'w' : p.t === 'u' || q.t === 'u' || p.t === 'w' ? 'u' : 't';
    let ta, tb, tc, td;
    if (tag === 't' && en[i][1] > 0.5) {         // upward faces: hood / roof / boot seams
      const T = (z, x) => uvp(...topPx(z, x));
      ta = T(p.z, -wp); tb = T(p.z, wp); tc = T(q.z, wq); td = T(q.z, -wq);
    } else if (tag === 't' && en[i][0] > 0.7 && p.z > 1.9) {   // tail panel: planar map with the boot-lid shut line
      const Q = (x, y) => uvp(...rearPx(x, y));
      ta = Q(-wp, p.y); tb = Q(wp, p.y); tc = Q(wq, q.y); td = Q(-wq, q.y);
    } else { const t = patchUV(tag === 't' ? R.paint : tag === 'w' ? R.under : R.under, 0.5, 0.5); ta = tb = tc = td = t; }
    B.quad([-wp, p.y, p.z], [wp, p.y, p.z], [wq, q.y, q.z], [-wq, q.y, q.z], ta, tb, tc, td, out);
    for (const s of [-1, 1]) {
      const a = [s * halfW(ip.z), ip.y, ip.z], b = [s * halfW(iq.z), iq.y, iq.z], c = [s * wq, q.y, q.z], d = [s * wp, p.y, p.z];
      const o = [s * 0.7, out[1], out[2]];
      if (tag === 't') B.quad(a, b, c, d, sideUV(ip.z, ip.y), sideUV(iq.z, iq.y), sideUV(q.z, q.y), sideUV(p.z, p.y), o);
      else { const t = patchUV(R.under); B.quad(a, b, c, d, t, t, t, t, o); }
    }
  }
}

// ------------------------------------------------------------------ glasshouse: windscreen, roof, side glass, backlight
// Measured off the side photo: windscreen base 0.60 m behind the front axle, roof from 0.92 m to 2.30 m behind it,
// rear window base 2.60 m behind it, so the cabin sits well forward and the boot deck is ~0.85 m long.
function buildCabin(B) {
  const yb = 0.96, yr = 1.425, yc = 1.48, wb = 0.70, wr = 0.585;   // yb is 2 cm under the body top (buried)
  const zA = -0.765, zB = -0.44, zC = 0.92, zD = 1.235;
  const BF = (s) => [s * wb, yb, zA], RF = (s) => [s * wr, yr, zB], RR = (s) => [s * wr, yr, zC], BR = (s) => [s * wb, yb, zD];
  const RFc = [0, yc, zB + 0.035], RRc = [0, yc, zC - 0.035];
  // windscreen and rear window: texture rectangle squeezed onto the trapezoid
  const screen = (r, b0, b1, t0, tcn, t1, out) => {
    const [x, y, w, h] = r, U = (s, t) => uvp(x + 0.5 + s * (w - 1), y + 0.5 + t * (h - 1));
    B.tri(b0, b1, t1, U(0, 1), U(1, 1), U(1, 0), out); B.tri(b0, t1, tcn, U(0, 1), U(1, 0), U(0.5, 0), out); B.tri(b0, tcn, t0, U(0, 1), U(0.5, 0), U(0, 0), out);
  };
  screen(R.ws, BF(-1), BF(1), RF(-1), RFc, RF(1), [0, 0.6, -1]);
  screen(R.rw, BR(1), BR(-1), RR(1), RRc, RR(-1), [0, 0.6, 1]);
  // roof (two shallow panels for the crown)
  const T = (p) => uvp(...topPx(p[2], p[0]));
  for (const s of [-1, 1]) {
    B.quad(RF(s), RFc, RRc, RR(s), T(RF(s)), T(RFc), T(RRc), T(RR(s)), [0, 1, 0]);
    // side glass band, planar mapped in (z, y)
    const G = (p) => uvp(...ghPx(p[2], p[1]));
    B.quad(BF(s), RF(s), RR(s), BR(s), G(BF(s)), G(RF(s)), G(RR(s)), G(BR(s)), [s, 0.3, 0]);
  }
}

// round lamp lens: an n-sided disc facing `dir` (-1 = -Z, +1 = +Z) at depth zf, with short sides back to zb
function lens(B, cx, cy, r, zf, zb, dir, n = 10) {
  const [lx, ly] = R.lamp, side = patchUV(R.chrome);
  const pt = (k, z) => { const a = (k / n) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, z]; };
  const uvk = (k) => { const a = (k / n) * Math.PI * 2; return uvp(lx + 16 - dir * Math.cos(a) * 15.5, ly + 16 - Math.sin(a) * 15.5); };
  for (let k = 0; k < n; k++) {
    const k2 = (k + 1) % n, a = (k + 0.5) / n * Math.PI * 2;
    B.tri([cx, cy, zf], pt(k, zf), pt(k2, zf), uvp(lx + 16, ly + 16), uvk(k), uvk(k2), [0, 0, dir]);
    B.quad(pt(k, zf), pt(k2, zf), pt(k2, zb), pt(k, zb), side, side, side, side, [Math.cos(a), Math.sin(a), 0]);
  }
}

// ------------------------------------------------------------------ bolt-on parts (all stand clear of the body skin)
function buildParts(B, opt) {
  const chrome = R.chrome, rub = R.rubber;
  // --- front. Body face is at z -2.05 between y 0.52 and 0.80.
  B.box(-0.62, 0.54, -2.085, 0.62, 0.80, -2.02, rub, { nz: rectUV(R.grille), pz: null });           // grille panel
  for (const s of [-1, 1]) {
    lens(B, s * 0.50, 0.665, 0.092, -2.10, -2.07, -1);                                                // single 7" headlamp
    const ind = rectUV(R.ind), x0 = s > 0 ? 0.62 : -0.76, x1 = s > 0 ? 0.76 : -0.62;              // corner lamp, wraps the wing
    B.box(x0, 0.555, -2.095, x1, 0.785, -1.99, rub, { nz: ind, pz: null, [s > 0 ? 'px' : 'nx']: ind, [s > 0 ? 'nx' : 'px']: null });
  }
  B.box(-0.70, 0.36, -2.115, 0.70, 0.47, -2.04, chrome, { pz: null });                               // bumper blade
  for (const s of [-1, 1]) B.box(s > 0 ? 0.70 : -0.785, 0.36, -2.10, s > 0 ? 0.785 : -0.70, 0.47, -1.90, chrome, { [s > 0 ? 'nx' : 'px']: null }); // wrap-round ends
  for (const s of [-1, 1]) B.box(s * 0.335 - 0.035, 0.31, -2.125, s * 0.335 + 0.035, 0.55, -2.07, rub); // rubber over-riders
  B.box(-0.26, 0.41, -2.135, 0.26, 0.522, -2.10, rub, { nz: rectUV(R.plate) });                        // front plate, 2 cm proud of the blade
  B.box(-0.62, 0.30, -2.00, 0.62, 0.36, -1.96, R.under);                                              // valance / apron under the bumper

  // --- rear. Body face is at z 2.06-2.07 between y 0.42 and 0.925.
  for (const s of [-1, 1]) {
    const flip = s < 0;
    B.box(s > 0 ? 0.36 : -0.73, 0.655, 2.04, s > 0 ? 0.73 : -0.36, 0.755, 2.09, chrome, { pz: rectUV(R.tail, flip), nz: null });
  }
  B.box(-0.30, 0.65, 2.04, -0.12, 0.76, 2.078, chrome, { pz: rectUV(R.flap), nz: null });           // fuel filler flap (car's left)
  B.box(-0.26, 0.525, 2.04, 0.26, 0.637, 2.085, rub, { pz: rectUV(R.plate), nz: null });            // rear plate
  B.box(-0.70, 0.40, 2.04, 0.70, 0.51, 2.115, chrome, { nz: null });                                // bumper blade
  for (const s of [-1, 1]) B.box(s > 0 ? 0.70 : -0.785, 0.40, 1.92, s > 0 ? 0.785 : -0.70, 0.51, 2.10, chrome, { [s > 0 ? 'nx' : 'px']: null });
  for (const s of [-1, 1]) B.box(s * 0.365 - 0.035, 0.33, 2.07, s * 0.365 + 0.035, 0.57, 2.125, rub); // rubber over-riders
  B.box(0.40, 0.21, 1.90, 0.46, 0.26, 2.15, R.under);                                                // exhaust, right side
  // small fins on the rear wing tops, each ending in a triangular amber indicator facing back
  for (const s of [-1, 1]) {
    const xo = s * (halfW(2.0) - 0.035), xi = s * (halfW(2.0) - 0.10);
    const A = (x) => [x, 0.955, 1.42], Bp = (x) => [x, 0.905, 2.074], C = (x) => [x, 0.982, 2.074];
    const p = patchUV(R.paint), am = patchUV(R.amber);
    B.tri(A(xo), Bp(xo), C(xo), p, p, p, [s, 0, 0]); B.tri(A(xi), Bp(xi), C(xi), p, p, p, [-s, 0, 0]);
    B.quad(A(xo), C(xo), C(xi), A(xi), p, p, p, p, [0, 1, -0.1]);
    const [ax, ay] = R.amber;
    B.quad(C(xo), C(xi), Bp(xi), Bp(xo), uvp(ax + 8, ay + 2), uvp(ax + 8, ay + 2), uvp(ax + 2, ay + 14), uvp(ax + 14, ay + 14), [0, 0, 1]);
  }
  // driver's mirror on the front top corner of the left door
  B.box(-0.80, 0.985, -0.69, -0.76, 1.01, -0.66, chrome);
  B.box(-0.90, 0.995, -0.70, -0.795, 1.075, -0.645, chrome, { pz: [...patchUV(R.glass), ...patchUV(R.glass)] });
  // mud flaps behind each wheel, very common on Soviet cars
  if (opt.mudflaps) for (const s of [-1, 1]) for (const zc of [ZF, ZR]) {
    const z0 = zc + AR + 0.012;
    B.box(s > 0 ? 0.56 : -0.75, 0.13, z0, s > 0 ? 0.75 : -0.56, SILL + 0.05, z0 + 0.012, rub);
  }
  // optional roof rack (common in the 1990s): two rails on four feet
  if (opt.roofRack) for (const s of [-1, 1]) {
    B.box(s * 0.56 - 0.02, 1.53, -0.30, s * 0.56 + 0.02, 1.56, 0.82, rub);
    for (const z of [-0.20, 0.72]) B.box(s * 0.56 - 0.025, 1.41, z - 0.025, s * 0.56 + 0.025, 1.53, z + 0.025, rub);
  }
  if (opt.roofRack) for (const z of [-0.12, 0.64]) B.box(-0.60, 1.565, z - 0.02, 0.60, 1.59, z + 0.02, rub);
}

// ------------------------------------------------------------------ wheels
function buildWheel(side) {     // side = +1: hub cap faces +X
  const B = new Builder(), N = 12, w = 0.165 / 2, out = side * w, inn = -side * w;
  const ring = (x, r) => Array.from({ length: N }, (_, k) => { const a = (k / N) * Math.PI * 2; return [x, Math.cos(a) * r, Math.sin(a) * r]; });
  const o = ring(out, WR), i = ring(inn, WR);
  const [wx, wy] = R.wheel;
  const wuv = (k) => { const a = (k / N) * Math.PI * 2; return uvp(wx + 16 + Math.sin(a) * 15.5 * side, wy + 16 - Math.cos(a) * 15.5); };
  const cuv = uvp(wx + 16, wy + 16);
  for (let k = 0; k < N; k++) {
    const k2 = (k + 1) % N, a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2;
    const nm = [0, Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2)];
    const tu = R.tread[0] + 2 + (k % 2) * 6;
    B.quad(o[k], o[k2], i[k2], i[k], uvp(tu, 98), uvp(tu + 6, 98), uvp(tu + 6, 110), uvp(tu, 110), nm);
    B.tri([out, 0, 0], o[k], o[k2], cuv, wuv(k), wuv(k2), [side, 0, 0]);
    const t = patchUV(R.under); B.tri([inn, 0, 0], i[k], i[k2], t, t, t, [-side, 0, 0]);
  }
  return B.geometry();
}

// ------------------------------------------------------------------ public
export const GUESSES = [
  'overhangs 0.72 m front / 1.06 m rear: ratio measured off one side photo taken with a wide lens',
  'heights of hood, belt, boot and bumpers: read off photos, accurate to a few cm at best',
  'windscreen and rear window rake, roof length, C-pillar shape',
  'door shut lines, handle and side repeater positions',
  'grille bar pattern and badge colours (several grille variants existed on the 028)',
  'tail lamp segment order and widths', 'fuel filler flap position and size',
  'steel wheels with small chrome hubcaps', 'driver mirror only, mud flaps, roof rack',
  'Latvian plate layout (flag over LV at the left)', 'paint colours',
];
const geoCache = new Map();
/**
 * @param {object} [opts]
 * @param {string|number[]} [opts.color='skyBlue'] a key of PAINTS or an [r,g,b] 0..255 colour
 * @param {string} [opts.plate='AB-4120'] number plate text (A-Z, 0-9, '-', up to 8 chars)
 * @param {boolean} [opts.mudflaps=true]
 * @param {boolean} [opts.roofRack=false]
 * @returns {THREE.Group}
 */
export function createMoskvich412(opts = {}) {
  const opt = { color: 'skyBlue', plate: 'AB-4120', mudflaps: true, roofRack: false, ...opts };
  const paint = Array.isArray(opt.color) ? opt.color : PAINTS[opt.color] || PAINTS.skyBlue;
  const mat = new THREE.MeshLambertMaterial({ map: paintAtlas(paint, opt.plate) });

  const gk = `${opt.mudflaps}|${opt.roofRack}`;
  if (!geoCache.has(gk)) {
    const B = new Builder();
    buildBody(B); buildCabin(B); buildParts(B, opt);
    geoCache.set(gk, { body: B.geometry(), wl: buildWheel(-1), wr: buildWheel(1) });
  }
  const G = geoCache.get(gk);

  const car = new THREE.Group();
  car.name = 'Moskvich412';
  const body = new THREE.Mesh(G.body, mat);
  body.name = 'body';
  car.add(body);

  const wheels = [], steer = [];
  const x = DIMENSIONS.track / 2;
  for (const [z, front] of [[ZF, true], [ZR, false]]) for (const side of [-1, 1]) {
    const pivot = new THREE.Group();                 // pivots at the hub: rotation.y steers, child rotation.x rolls
    pivot.name = `wheel_${front ? 'F' : 'R'}${side > 0 ? 'R' : 'L'}`;
    pivot.position.set(side * x, WR, z);
    const wheel = new THREE.Mesh(side > 0 ? G.wr : G.wl, mat);
    wheel.name = pivot.name + '_tyre';
    pivot.add(wheel); car.add(pivot);
    wheels.push({ object: pivot, spin: wheel, radius: WR, front });
    if (front) steer.push(pivot);
  }
  car.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  const tris = G.body.attributes.position.count / 3 + 2 * (G.wl.attributes.position.count / 3 + G.wr.attributes.position.count / 3);
  car.userData = {
    slug: 'moskvich-412',
    variant: 'IZh-412IE-028 (Izhevsk, 1982-1997 facelift)',
    dims: { length: DIMENSIONS.length, width: DIMENSIONS.width, height: DIMENSIONS.height, wheelbase: DIMENSIONS.wheelbase, track: DIMENSIONS.track },
    wheels, steer, wheelRadius: WR, triangles: tris, atlas: mat.map,
    guesses: GUESSES,
  };
  return car;
}

export default createMoskvich412;
