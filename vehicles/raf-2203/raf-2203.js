// RAF-2203 "Latvija" minibus (Rīgas Autobusu Fabrika, Jelgava, 1976-1997), PS1-style low-poly model.
// ES module for three.js r0.187. Everything is generated in code: geometry from a side profile traced
// off the factory general-arrangement drawing (2203-0000010SB), one 256 px painted atlas (nearest
// filtering, 15-bit colour), Lambert materials. Lamps are separate little meshes so they can light up.
//
// Convention: metres, +Y up, forward along -Z, origin at ground level under the body centre.
//   const van = createRAF2203({ livery: 'cherry' });   // 'cherry' | 'blue' | 'marshrutka' | 'ambulance'
//   van.userData.wheels.forEach(w => { w.object.rotation.x -= speed * dt / w.radius; if (w.front) w.object.rotation.y = steer; });
//   van.userData.setLights({ head: true, brake: false, left: blink, right: false, reverse: false });
// Two build series: '76' (1976-87: chrome bumper over the front indicators, two rear corner bumpers,
// front door quarter-lights, round mirrors, chrome hubcaps, roof marker lamps) and '87' (RAF-2203-01,
// 1987 on: aluminium bumpers, no quarter-lights, rectangular mirrors, reversing lamps in the rear
// clusters, black plastic wheel caps). Each livery picks one; `series` overrides it.
// Children: 'body', 'parts' (one mesh per material), 'beacon' (ambulance), 'contactShadow', 'wheel_FL/FR/RL/RR'.
// userData: { slug, model, variant, series, dims, wheelRadius, wheels: [{object, radius, front, key}],
//             triangles, guesses[], beacon, lights, setLights(), front, rear }
import * as THREE from 'three';

// ---- dimensions ------------------------------------------------------------------------------------
// Length/width/height, wheelbase, tracks, clearance and the 15" wheels: ru.wikipedia RAF-2203 infobox
// and text. Everything else is scaled off the factory drawing using the 2630 mm wheelbase.
export const RAF2203 = {
  length: 4.98, width: 1.94, height: 1.97,      // over the 1976-87 bumpers; 5.07 m with the 1987 aluminium bumpers
  wheelbase: 2.63, trackFront: 1.476, trackRear: 1.42, tyreRadius: 0.342, clearance: 0.18,
};
const HW = RAF2203.width / 2;
const NOSE = -2.44, TAIL = 2.44;                    // body ends (drawing: 4.85 m of body between the bumpers)
const ZF = -1.315, ZR = ZF + RAF2203.wheelbase;   // axles: overhangs are almost equal on the drawing
const TR = RAF2203.tyreRadius, TW = 0.185;         // 185/82 R15
const AR = 0.43, AY = 0.345;                       // wheel arch radius and centre height
const SILL = 0.45, BELT = 1.17;                    // body bottom edge and waist (window sill) line
const WB = 1.205, WT = 1.765;                      // side glass bottom and top
const BT = 0.09, BS = 0.07;                        // chamfer on the body edges (across, in profile)

const GUESSES = [
  'side profile traced from a 650 px scan of the factory drawing: heights and curves are good to about 3 cm',
  'tumblehome amount and plan-view rounding of the nose and tail',
  'window corner radii, sliding pane split positions, quarter-light divider angle (1976-87)',
  'headlamp panel height and grille bar pattern per series; badge and "Latvija" script position',
  '1987+ front indicators placed in the headlamp panel below the lamps (from one photo)',
  'rear cluster cells: amber over red over red, plus a white reversing cell on 1987+ vans',
  'plate positions and styles (generic white plate, no lettering)',
  'livery colours: cherry with cream band (1979 photos), blue under cream, ochre route taxi with checker band and route board',
  'ambulance: white with red stripe and crosses, frosted saloon glass, one blue beacon on the radio box; no lettering',
  'fuel filler on the left rear corner; mud flaps behind all four wheels',
];

export const RAF2203_LIVERIES = {
  cherry:     { label: 'Factory, cherry with cream band', lower: '#9e3a34', upper: '#9e3a34', band: '#ebe4cf', series: '76' },
  blue:       { label: 'Factory two-tone, blue',          lower: '#4f6f92', upper: '#ebe4cf', series: '76' },
  marshrutka: { label: 'Route taxi',                      lower: '#d2a552', upper: '#ebe1c2', series: '87', checker: true, route: '11' },
  ambulance:  { label: 'Ambulance (RAF-22031-01)',        lower: '#e9e6dc', upper: '#e9e6dc', series: '87', ambulance: true },
};

// ---- side profile (z, y), outer surface, front first --------------------------------------------
function profile() {
  const P = [
    [NOSE + 0.02, SILL], [NOSE + 0.005, 0.56], [NOSE, 0.96],                                       // nose face
    [NOSE + 0.035, 1.015], [NOSE + 0.12, 1.08], [NOSE + 0.24, 1.14], [-2.10, 1.185],                // short bonnet
    [-1.56, 1.83],                                                                                   // windscreen, ~40 deg
    [-1.47, 1.915], [-1.33, 1.958], [-1.15, 1.97],                                                   // roof front
    [1.98, 1.97], [2.17, 1.945], [2.30, 1.87], [2.38, 1.74], [2.425, 1.55],                          // roof rear
    [TAIL - 0.005, 1.20], [TAIL, 0.60], [TAIL - 0.015, SILL],                                        // tailgate
  ];
  const a0 = Math.asin((SILL - AY) / AR), n = 9;
  for (const z0 of [ZR, ZF]) {                       // arches, walked from the back to the front
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * (Math.PI - 2 * a0);
      P.push([z0 + AR * Math.cos(a), AY + AR * Math.sin(a)]);
    }
  }
  return P;
}
// tumblehome above the waist, rounded nose and tail in plan view, slight tuck at the sill
function plan(x, y, z) {
  let f = 1;
  if (y > BELT) f *= 1 - 0.075 * Math.min(1, (y - BELT) / 0.80);
  if (z < -2.22) f *= 1 - 0.05 * Math.pow(Math.min(1, (-2.22 - z) / 0.22), 1.5);
  if (z > 2.20) f *= 1 - 0.045 * Math.pow(Math.min(1, (z - 2.20) / 0.24), 1.3);
  if (y < 0.56) f *= 1 - 0.02 * (0.56 - y) / 0.11;
  return x * f;
}

// ---- texture atlas ---------------------------------------------------------------------------------
const AT = 256, YT = 2.02, YB = 0.30, YS = 64 / (YT - YB), ZS = 32;
const REG = {                                         // canvas pixel rectangles
  L: [0, 0, 160, 64], R: [0, 64, 160, 64], F: [160, 0, 64, 64], B: [160, 64, 64, 64],
  T: [0, 128, 160, 64], D: [232, 136, 16, 16], P: [224, 160, 32, 8],
};
const MAP = {                                         // vehicle coords -> canvas px
  L: (x, y, z) => [(z + 2.5) * ZS, (YT - y) * YS],
  R: (x, y, z) => [(2.5 - z) * ZS, 64 + (YT - y) * YS],
  F: (x, y, z) => [160 + (1 - x) * 32, (YT - y) * YS],
  B: (x, y, z) => [160 + (x + 1) * 32, 64 + (YT - y) * YS],
  T: (x, y, z) => [(z + 2.5) * ZS, 128 + (x + 1) * 32],
  D: () => [240, 144],
};

function shade(hex, k) {
  const c = new THREE.Color(hex); c.r *= k; c.g *= k; c.b *= k;
  return '#' + c.getHexString();
}

function painter(g, region, m) {           // m(a, b) -> [px, py]; a/b in metres
  const [rx, ry, rw, rh] = REG[region];
  const P = {
    begin() { g.save(); g.beginPath(); g.rect(rx, ry, rw, rh); g.clip(); },
    end() { g.restore(); },
    rect(a0, b0, a1, b1, col) {
      const [x0, y0] = m(a0, b0), [x1, y1] = m(a1, b1);
      const X0 = Math.round(Math.min(x0, x1)), Y0 = Math.round(Math.min(y0, y1));
      g.fillStyle = col;
      g.fillRect(X0, Y0, Math.max(1, Math.round(Math.max(x0, x1)) - X0), Math.max(1, Math.round(Math.max(y0, y1)) - Y0));
    },
    poly(pts, col) { g.fillStyle = col; P.path(pts); g.fill(); },
    path(pts) { g.beginPath(); pts.forEach(([a, b], i) => { const [x, y] = m(a, b); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); },
    line(pts, col, w = 1) {
      g.strokeStyle = col; g.lineWidth = w; g.beginPath();
      pts.forEach(([a, b], i) => { const [x, y] = m(a, b); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
    },
    outline(pts, col, closed = true) {
      g.strokeStyle = col; g.lineWidth = 1;
      if (closed) P.path(pts); else { g.beginPath(); pts.forEach(([a, b], i) => { const [x, y] = m(a, b); i ? g.lineTo(x, y) : g.moveTo(x, y); }); }
      g.stroke();
    },
    circle(a, b, r, col) { const [x, y] = m(a, b); g.fillStyle = col; g.beginPath(); g.arc(x, y, r * 32, 0, 7); g.fill(); },
    clip(pts) { g.save(); P.path(pts); g.clip(); },
    text(a, b, s, px, col) { const [x, y] = m(a, b); g.fillStyle = col; g.font = `bold ${px}px monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); },
  };
  return P;
}
// rounded rectangle as a polygon; r0 for the corners at a0, r1 for those at a1
function rr(a0, b0, a1, b1, r0 = 0.06, r1 = r0) {
  const pts = [], arc = (ca, cb, r, s, e) => { for (let i = 0; i <= 3; i++) { const t = s + (e - s) * i / 3; pts.push([ca + r * Math.cos(t), cb + r * Math.sin(t)]); } };
  arc(a1 - r1, b0 + r1, r1, -Math.PI / 2, 0);
  arc(a1 - r1, b1 - r1, r1, 0, Math.PI / 2);
  arc(a0 + r0, b1 - r0, r0, Math.PI / 2, Math.PI);
  arc(a0 + r0, b0 + r0, r0, Math.PI, Math.PI * 1.5);
  return pts;
}

const GLASS = '#56646c', GLASS_HI = '#8d9ca2', GLASS_LO = '#3f4a51', RUBBER = '#272827', FROST = '#d3d7d2';
const RED = '#b8392f', CHROME = '#c9c6bc', DARK = '#2b2a27', PANEL = '#232322';

// glass in a black rubber seal with a still sky reflection; frosted = ambulance saloon panes
function glass(P, pts, a0, b0, a1, b1, frosted, flip) {
  P.poly(pts, RUBBER);
  const w = a1 - a0, h = b1 - b0, s = flip ? -1 : 1, am = (a0 + a1) / 2;
  P.clip(pts);
  P.poly(pts.map(([a, b]) => [am + (a - am) * (1 - 0.05 / w), (b0 + b1) / 2 + (b - (b0 + b1) / 2) * (1 - 0.05 / h)]), GLASS);
  P.poly([[am - s * w * 0.9, b0], [am - s * w * 0.55, b0], [am + s * w * 0.15, b1], [am - s * w * 0.2, b1]], GLASS_HI);
  P.rect(a0, b0, a1, b0 + h * 0.20, GLASS_LO);         // dark interior below the seat backs
  if (frosted) P.rect(a0, b0, a1, b0 + h * 0.72, FROST);
  P.end();
}
function cross(P, a, b, s, col) { P.rect(a - s / 2, b - s / 6, a + s / 2, b + s / 6, col); P.rect(a - s / 6, b - s / 2, a + s / 6, b + s / 2, col); }

// paint bands shared by the sides, the front and the rear: by height only
function baseColours(P, lv, a0, a1, front) {
  P.rect(a0, YT, a1, BELT, lv.upper);
  P.rect(a0, BELT, a1, YB, lv.lower);
  if (lv.band) P.rect(a0, front ? 1.30 : WB - 0.01, a1, front ? 0.985 : 0.85, lv.band);
  if (lv.ambulance) P.rect(a0, 0.86, a1, 0.98, RED);
  if (lv.checker) for (let i = 0; i < 80; i++) for (let j = 0; j < 2; j++)
    P.rect(a0 + i * 0.09, 1.02 + j * 0.06, a0 + (i + 1) * 0.09, 1.08 + j * 0.06, (i + j) % 2 ? '#2f2d2a' : '#ece6d0');
}

function paintSide(g, side, lv) {
  const P = painter(g, side, (z, y) => MAP[side](0, y, z));
  const right = side === 'R', seam = shade(lv.lower, 0.52), early = lv.series === '76';
  P.begin();
  baseColours(P, lv, -2.6, 2.6, false);
  P.rect(-2.6, 0.56, 2.6, YB, shade(lv.lower, 0.84));                  // sill in shade
  if (!lv.band) P.rect(-2.6, BELT - 0.012, 2.6, BELT + 0.006, shade(lv.upper, 0.8));  // waist crease
  P.rect(-2.6, 1.85, 2.6, 1.865, shade(lv.upper, 0.62));                // rain gutter
  for (const z0 of [ZF, ZR]) {                                         // arch lips and wells
    P.circle(z0, AY, AR + 0.045, shade(lv.lower, 0.66));
    P.circle(z0, AY, AR, DARK);
  }
  // cab door: front edge follows the windscreen, bottom wraps over the front wheel
  const arch = [];
  for (let i = 0; i <= 8; i++) { const a = Math.PI * (0.18 + 0.64 * i / 8); arch.push([ZF - (AR + 0.06) * Math.cos(a), AY + (AR + 0.06) * Math.sin(a)]); }
  P.outline([[-1.50, 1.86], [-2.07, 1.17], [-2.07, 0.66], ...arch.filter(([z]) => z < -0.95), [-0.95, 0.70], [-0.95, 1.86]], seam);
  const cab = [[-2.015, WB], [-1.04, WB], [-0.985, WB + 0.05], [-0.985, WT - 0.05], [-1.04, WT], [-1.54, WT]];
  glass(P, cab, -2.015, WB, -0.985, WT, false, right);
  if (early) P.line([[-1.72, WB], [-1.43, WT]], RUBBER);                // quarter-light divider (1976-87)
  P.rect(-1.13, 1.085, -1.03, 1.11, CHROME);                           // handle near the rear edge
  if (early) P.circle(-2.30, 0.80, 0.022, '#cf8b3c');                   // GAZ-24 side lamp on the front corner
  else P.rect(-2.33, 0.78, -2.27, 0.81, '#cf8b3c');                     // bus-type side repeater
  // saloon
  if (right) {                                                        // hinged saloon door, handle at the rear edge
    P.outline([[-0.88, SILL + 0.02], [0.17, SILL + 0.02], [0.17, 1.86], [-0.88, 1.86]], seam);
    glass(P, rr(-0.82, WB, 0.11, WT, 0.06), -0.82, WB, 0.11, WT, lv.ambulance, right);
    P.rect(0.02, 1.085, 0.12, 1.11, CHROME);
    if (lv.checker) { P.rect(-0.70, 1.30, -0.22, 1.48, '#efeadb'); P.text(-0.46, 1.39, lv.route, 7, '#2a2a2a'); }
  } else {
    glass(P, rr(-0.82, WB, 0.12, WT, 0.06), -0.82, WB, 0.12, WT, lv.ambulance, right);
    P.line([[-0.24, WB], [-0.24, WT]], RUBBER);                           // sliding pane
  }
  glass(P, rr(0.24, WB, 2.02, WT, 0.06, 0.13), 0.24, WB, 2.02, WT, lv.ambulance, right);
  P.line([[1.10, WB], [1.10, WT]], RUBBER);                                // two sliding panes
  if (lv.ambulance) cross(P, 1.56, 1.40, 0.30, RED);
  if (early) P.circle(2.20, 1.83, 0.018, '#cf8b3c');                       // marker lamp on the rear pillar
  if (!right) P.rect(2.14, 0.70, 2.26, 0.80, shade(lv.lower, 0.7));        // fuel filler flap
  P.end();
}

function paintFront(g, lv) {
  const P = painter(g, 'F', (x, y) => MAP.F(x, y, 0));
  const early = lv.series === '76';
  P.begin();
  baseColours(P, lv, -1.1, 1.1, true);
  if (!lv.band && !lv.ambulance) P.rect(-1.1, 1.30, 1.1, BELT, lv.upper);   // bonnet top in the upper colour
  P.rect(-1.1, 0.985, 1.1, 0.97, shade(lv.band || lv.lower, 0.8));      // bonnet shut line
  // windscreen: one wide curved pane in a rubber seal
  const ws = [[-0.79, 1.205], [0.79, 1.205], [0.83, 1.25], [0.79, 1.79], [0.73, 1.825], [-0.73, 1.825], [-0.79, 1.79], [-0.83, 1.25]];
  glass(P, ws, -0.83, 1.205, 0.83, 1.825, false, false);
  P.rect(-0.05, 1.70, 0.05, 1.75, RUBBER);                              // interior mirror
  P.line([[0.62, 1.24], [0.06, 1.27]], RUBBER); P.line([[-0.16, 1.24], [-0.72, 1.27]], RUBBER); // parked wipers
  if (lv.checker) { P.rect(0.26, 1.24, 0.74, 1.42, '#efeadb'); P.text(0.50, 1.33, lv.route, 7, '#2a2a2a'); }
  // black headlamp panel across the nose; lamps are separate meshes
  P.poly(rr(-0.93, early ? 0.70 : 0.615, 0.93, 0.975, 0.035), PANEL);
  if (early) {                                                         // grille of vertical bars in two rows
    P.rect(-0.47, 0.735, 0.47, 0.945, '#141414');
    for (let x = -0.45; x < 0.46; x += 0.05) { P.rect(x, 0.75, x + 0.022, 0.835, '#4b4a46'); P.rect(x, 0.85, x + 0.022, 0.935, '#4b4a46'); }
    P.rect(-0.05, 0.815, 0.05, 0.87, '#b43a30'); P.rect(-0.035, 0.83, 0.035, 0.855, CHROME);   // RAF badge
  } else {                                                             // black slatted grille, 1987 on
    P.rect(-0.47, 0.72, 0.47, 0.955, '#141414');
    for (let y = 0.735; y < 0.95; y += 0.04) P.rect(-0.45, y, 0.45, y + 0.016, '#3c3b38');
    P.rect(-0.05, 0.665, 0.05, 0.70, CHROME);                           // RAF badge under the grille
  }
  for (const s of [-1, 1]) P.poly(rr(s * 0.71 - 0.115, 0.73, s * 0.71 + 0.115, 0.955, 0.03), '#3a3936');   // lamp bezels
  if (lv.ambulance) cross(P, 0, 1.08, 0.12, RED);
  else P.line([[0.36, 1.06], [0.42, 1.085], [0.48, 1.065], [0.55, 1.09]], CHROME);      // "Latvija" script
  P.end();
}

function paintRear(g, lv) {
  const P = painter(g, 'B', (x, y) => MAP.B(x, y, 0));
  const seam = shade(lv.lower, 0.52);
  P.begin();
  baseColours(P, lv, -1.1, 1.1, false);
  P.outline([[-0.715, 0.47], [0.715, 0.47], [0.715, 1.80], [0.66, 1.86], [-0.66, 1.86], [-0.715, 1.80]], seam);   // tailgate
  const rg = [[-0.64, 1.215], [0.64, 1.215], [0.66, 1.26], [0.62, 1.70], [0.57, 1.745], [-0.57, 1.745], [-0.62, 1.70], [-0.66, 1.26]];
  glass(P, rg, -0.66, 1.215, 0.66, 1.745, false, true);
  if (lv.ambulance) cross(P, 0, 0.96, 0.16, RED);
  P.rect(-0.11, 0.985, 0.11, 1.01, CHROME);                             // handle
  P.rect(-0.17, 0.695, 0.17, 0.73, DARK);                               // plate lamp hood
  for (const s of [-1, 1]) P.rect(s * 0.70, 0.52, s * 0.88, 0.955, PANEL);   // lamp housings
  P.end();
}

function paintRoof(g, lv) {
  const P = painter(g, 'T', (z, x) => MAP.T(x, 0, z));
  P.begin();
  P.rect(-2.6, -1.1, 2.6, 1.1, lv.upper);
  for (const s of [-1, 1]) P.rect(-2.6, s * 0.86, 2.6, s * 0.875, shade(lv.upper, 0.68));   // gutters
  for (const x of [-0.42, 0, 0.42]) {                                    // three long pressed ribs (drawing plan view)
    P.poly(rr(-0.75, x - 0.07, 1.55, x + 0.07, 0.07), shade(lv.upper, 0.9));
    P.rect(-0.70, x + 0.045, 1.50, x + 0.065, shade(lv.upper, 1.06));
  }
  P.end();
}

function makeAtlas(lv) {
  const c = document.createElement('canvas'); c.width = c.height = AT;
  const g = c.getContext('2d');
  g.fillStyle = DARK; g.fillRect(0, 0, AT, AT);
  paintSide(g, 'L', lv); paintSide(g, 'R', lv); paintFront(g, lv); paintRear(g, lv); paintRoof(g, lv);
  // number plate (white, black border, dark characters), used front and rear
  const [px, py] = REG.P;
  g.fillStyle = '#2d2c29'; g.fillRect(px, py, 32, 8);
  g.fillStyle = '#e8e6dd'; g.fillRect(px + 1, py + 1, 30, 6);
  g.fillStyle = '#34332f'; for (let i = 0; i < 6; i++) g.fillRect(px + 4 + i * 4, py + 2, 2, 4);
  // 15-bit colour, like the console's VRAM
  const im = g.getImageData(0, 0, AT, AT), d = im.data;
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) d[i + k] = Math.round(d[i + k] / 255 * 31) * 255 / 31;
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapNearestFilter;
  t.generateMipmaps = true; t.anisotropy = 1;
  return t;
}

// ---- body geometry ---------------------------------------------------------------------------------
function bodyGeometry() {
  const shape = new THREE.Shape(profile().map(([z, y]) => new THREE.Vector2(z, y)));
  const ex = new THREE.ExtrudeGeometry(shape, {
    depth: 2 * HW - 2 * BT, steps: 1, curveSegments: 1,
    bevelEnabled: true, bevelThickness: BT, bevelSize: BS, bevelOffset: -BS, bevelSegments: 1,
  });
  const src = (ex.index ? ex.toNonIndexed() : ex).getAttribute('position').array;
  const capEnd = ex.groups.length ? (ex.groups[0].start + ex.groups[0].count) / 3 : 0;   // group 0 = the two caps = the van's sides
  ex.dispose();
  const n = src.length / 9, pos = new Float32Array(n * 9), uv = new Float32Array(n * 6), side = new Int8Array(n);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (let t = 0; t < n; t++) {
    // extrude space (z, y, across) -> vehicle space (x, y, z); swap two vertices to keep the winding
    for (const [dst, s] of [[0, 0], [1, 2], [2, 1]]) {
      const o = (t * 3 + s) * 3, x0 = src[o + 2] - (HW - BT), y = src[o + 1], z = src[o];
      pos.set([plan(x0, y, z), y, z], (t * 3 + dst) * 3);
    }
    a.fromArray(pos, t * 9); b.fromArray(pos, t * 9 + 3); c.fromArray(pos, t * 9 + 6);
    nrm.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    const cy = (a.y + b.y + c.y) / 3, cz = (a.z + b.z + c.z) / 3, cx = (a.x + b.x + c.x) / 3;
    const ax = Math.abs(nrm.x), ay = Math.abs(nrm.y), az = Math.abs(nrm.z);
    let r;
    if (t < capEnd) { r = cx < 0 ? 'L' : 'R'; side[t] = cx < 0 ? -1 : 1; }   // slivers too: never trust their normals
    else if (nrm.y < -0.35 || (cy < 0.80 && Math.abs(cz) < 2.30 && ax < 0.7)) r = 'D';   // underside, arch wells
    else if (ax >= ay && ax >= az) r = cx < 0 ? 'L' : 'R';
    else if (cz < -1.9 && nrm.z < -0.25) r = 'F';                                     // nose, bonnet, windscreen
    else if (nrm.y >= az) r = 'T';
    else r = nrm.z < 0 ? 'F' : 'B';
    const [rx, ry, rw, rh] = REG[r];
    for (let k = 0; k < 3; k++) {
      const o = (t * 3 + k) * 3;
      let [px, py] = MAP[r](pos[o], pos[o + 1], pos[o + 2]);
      px = Math.min(rx + rw - 0.5, Math.max(rx + 0.5, px)); py = Math.min(ry + rh - 0.5, Math.max(ry + 0.5, py));
      uv[(t * 3 + k) * 2] = px / AT; uv[(t * 3 + k) * 2 + 1] = 1 - py / AT;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeVertexNormals();                          // non-indexed: flat facets
  // The big side panels are triangulated into long slivers that are slightly bent by the tumblehome,
  // so flat normals would draw light streaks across them. Give them the analytic panel normal instead.
  const nrmA = geo.getAttribute('normal');
  for (let t = 0; t < n; t++) if (side[t]) for (let k = 0; k < 3; k++) {
    const y = pos[(t * 3 + k) * 3 + 1], ny = y > BELT ? 0.09 * Math.min(1, (y - BELT) / 0.1) : 0;
    const l = Math.hypot(1, ny);
    nrmA.setXYZ(t * 3 + k, side[t] / l, ny / l, 0);
  }
  return geo;
}

function box(w, h, d, x, y, z, mat, ry = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.y = ry;
  return m;
}
// octagonal lamp lens facing -Z (front) or +Z (rear); depth d, centred at z
function lens(r, d, x, y, z, mat, segs = 8) {
  const g = new THREE.CylinderGeometry(r, r, d, segs, 1); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / segs);
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z);
  return m;
}

// ---- public -----------------------------------------------------------------------------------------
export function createRAF2203(opts = {}) {
  const lvKey = typeof opts.livery === 'string' && RAF2203_LIVERIES[opts.livery] ? opts.livery : 'cherry';
  const lv = { ...RAF2203_LIVERIES[lvKey], ...(typeof opts.livery === 'object' ? opts.livery : {}) };
  if (opts.route) lv.route = String(opts.route);
  if (opts.series) lv.series = String(opts.series);
  const early = lv.series !== '87';
  lv.series = early ? '76' : '87';

  const atlas = makeAtlas(lv);
  const M = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
  const mats = {
    body: new THREE.MeshLambertMaterial({ map: atlas }),
    tyre: M('#2e2c2a'), dark: M('#33312e'),
    wheel: new THREE.MeshLambertMaterial({ vertexColors: true }),
    bumper: M(early ? '#b4b6b2' : '#3a3936'),
    chrome: M('#b4b6b2'),
    roof: M(shade(lv.upper, 0.93)),
    plate: new THREE.MeshLambertMaterial({ map: atlas }),
    // lamps: one material per function so the game can light them (userData.setLights)
    head: M('#e8e3cf'), tail: M('#9e2b25'), amberL: M('#cf8432'), amberR: M('#cf8432'), reverse: M('#e2ded2'),
  };
  const van = new THREE.Group();
  van.name = 'RAF-2203';

  const body = new THREE.Mesh(bodyGeometry(), mats.body);
  body.name = 'body';
  van.add(body);

  // ---- front: headlamps in the black panel, bumper, indicators, plate
  const front = [];
  for (const s of [-1, 1]) {
    const amber = s < 0 ? mats.amberL : mats.amberR;
    van.add(lens(0.086, 0.04, s * 0.71, 0.842, NOSE - 0.002, mats.head));        // 7" round headlamps, 2 cm proud
    if (early) van.add(box(0.15, 0.06, 0.04, s * 0.74, 0.535, NOSE + 0.010, amber));   // under the bumper
    else van.add(box(0.14, 0.05, 0.04, s * 0.71, 0.66, NOSE - 0.002, amber));          // in the panel, under the lamp
  }
  let zFront, zRear;
  if (early) {                                                         // rounded chrome bumper over the indicators
    van.add(box(1.62, 0.07, 0.07, 0, 0.635, NOSE - 0.06, mats.bumper));
    for (const s of [-1, 1]) van.add(box(0.30, 0.07, 0.07, s * 0.885, 0.635, NOSE + 0.005, mats.bumper, s * 0.62));
    zFront = NOSE - 0.095;
    // two small corner bumpers at the back
    for (const s of [-1, 1]) {
      van.add(box(0.30, 0.06, 0.07, s * 0.78, 0.50, TAIL + 0.055, mats.bumper));
      van.add(box(0.07, 0.06, 0.24, s * 0.955, 0.50, TAIL - 0.03, mats.bumper));
    }
    zRear = TAIL + 0.09;
  } else {                                                             // aluminium-profile bumpers, 1987 on
    van.add(box(1.96, 0.12, 0.08, 0, 0.53, NOSE - 0.055, mats.bumper));
    van.add(box(1.88, 0.12, 0.08, 0, 0.50, TAIL + 0.055, mats.bumper));
    zFront = NOSE - 0.095; zRear = TAIL + 0.095;
  }
  // number plates use the atlas plate region
  const plateMesh = (x, y, z) => {
    const p = box(0.52, 0.11, 0.012, x, y, z, mats.plate);
    const puv = p.geometry.getAttribute('uv'), [qx, qy, qw, qh] = REG.P;
    for (let i = 0; i < puv.count; i++) puv.setXY(i, (qx + 0.5 + puv.getX(i) * (qw - 1)) / AT, 1 - (qy + 0.5 + (1 - puv.getY(i)) * (qh - 1)) / AT);
    return p;
  };
  if (early) van.add(plateMesh(0, 0.515, NOSE - 0.016));
  else van.add(plateMesh(0, 0.53, NOSE - 0.106));
  van.add(plateMesh(0, 0.635, TAIL + 0.018));

  // ---- rear lamp clusters on the corner panels beside the tailgate (vertical stacks)
  const cells = early ? [['amber', 0.885], ['tail', 0.775], ['tail', 0.665]] : [['amber', 0.885], ['tail', 0.785], ['tail', 0.685], ['reverse', 0.60]];
  for (const s of [-1, 1]) for (const [k, y] of cells) {
    const mat = k === 'amber' ? (s < 0 ? mats.amberL : mats.amberR) : mats[k];
    van.add(box(0.13, k === 'reverse' ? 0.06 : 0.095, 0.04, s * 0.79, y, TAIL - 0.005, mat));
  }

  // ---- mirrors on arms from the door front corners
  for (const s of [-1, 1]) {
    van.add(box(0.16, 0.025, 0.025, s * 1.02, 1.21, -2.00, mats.dark));
    if (early) van.add(lens(0.07, 0.03, s * 1.11, 1.29, -2.00, mats.chrome, 8));
    else van.add(box(0.04, 0.20, 0.13, s * 1.11, 1.30, -2.00, mats.dark));
  }
  // ---- chassis shadow block, exhaust, mud flaps
  van.add(box(1.10, 0.20, 4.10, 0, 0.32, 0, mats.dark));
  const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.28, 6, 1, true), mats.dark);
  exh.rotation.x = Math.PI / 2; exh.position.set(-0.55, 0.27, TAIL - 0.08); van.add(exh);
  for (const z0 of [ZF, ZR]) for (const s of [-1, 1]) van.add(box(0.22, 0.28, 0.015, s * 0.70, 0.29, z0 + 0.47, mats.dark));

  // ---- roof
  if (early && !lv.ambulance) for (const s of [-1, 1]) van.add(box(0.06, 0.04, 0.05, s * 0.78, 1.975, -1.24, s < 0 ? mats.amberL : mats.amberR));  // roof marker lamps
  if (lv.ambulance) {                                                  // radio box with the blue beacon, air intake at the back
    van.add(box(0.40, 0.06, 0.34, 0, 1.995, -1.00, mats.roof));
    van.add(box(0.46, 0.08, 0.30, 0, 1.995, 1.55, mats.roof));
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.15, 8),
      M('#4f74b8', { emissive: new THREE.Color('#2a4a9a'), emissiveIntensity: 0.6 }));
    beacon.position.set(0, 2.095, -1.00); beacon.name = 'beacon'; van.add(beacon);
  }

  // contact shadow: 1-bit stipple cutout 2 cm above the road
  const st = new Uint8Array(4 * 4 * 4);
  for (let i = 0; i < 16; i++) { const x = i % 4, y = i >> 2; st.set([58, 60, 54, (x + y) % 2 ? 255 : 0], i * 4); }
  const stTex = new THREE.DataTexture(st, 4, 4); stTex.magFilter = stTex.minFilter = THREE.NearestFilter;
  stTex.wrapS = stTex.wrapT = THREE.RepeatWrapping; stTex.repeat.set(16, 40); stTex.needsUpdate = true;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 5.0), new THREE.MeshBasicMaterial({ map: stTex, alphaTest: 0.5 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; shadow.name = 'contactShadow';

  // merge the static parts into one mesh per material
  van.updateMatrixWorld(true);
  const groups = new Map();
  van.traverse((o) => { if (o.isMesh) { if (!groups.has(o.material)) groups.set(o.material, []); groups.get(o.material).push(o); } });
  const merged = new THREE.Group();
  for (const [mat, list] of groups) {
    const parts = list.map((o) => { const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()); g.applyMatrix4(o.matrixWorld); return g; });
    const geo = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const size = name === 'uv' ? 2 : 3, arrs = parts.map((g) => g.getAttribute(name)?.array || new Float32Array(g.getAttribute('position').count * size));
      const out = new Float32Array(arrs.reduce((n, a) => n + a.length, 0)); let off = 0;
      for (const a of arrs) { out.set(a, off); off += a.length; }
      geo.setAttribute(name, new THREE.BufferAttribute(out, size));
    }
    const m = new THREE.Mesh(geo, mat);
    m.name = mat === mats.body ? 'body' : Object.keys(mats).find((k) => mats[k] === mat && ['head', 'tail', 'amberL', 'amberR', 'reverse'].includes(k)) ? 'lamps' : 'parts';
    if (mat.emissive && lv.ambulance && list.some((o) => o.name === 'beacon')) { m.name = 'beacon'; van.userData.beacon = m; }
    merged.add(m);
  }
  van.clear();
  merged.children.slice().forEach((m) => van.add(m));
  van.add(shadow);

  // wheels: one group per wheel at the hub, rotation order YXZ so steer (y) and spin (x) can both be set
  const wheels = [];
  const tyreGeo = new THREE.CylinderGeometry(TR, TR, TW, 12, 1); tyreGeo.rotateZ(Math.PI / 2);
  // wheel face: painted steel disc plus hubcap in one vertex-coloured mesh (one draw per wheel face)
  const faceGeo = (side) => {
    const disc = new THREE.CircleGeometry(0.205, 12); disc.rotateY(Math.PI / 2); disc.translate(TW / 2 + 0.006, 0, 0);
    const cap = early ? new THREE.CylinderGeometry(0.07, 0.165, 0.05, 8, 1, true) : new THREE.CylinderGeometry(0.15, 0.15, 0.03, 5, 1);
    cap.rotateZ(-Math.PI / 2); cap.translate(TW / 2 + 0.035, 0, 0);
    if (early) { const top = new THREE.CircleGeometry(0.07, 8); top.rotateY(Math.PI / 2); top.translate(TW / 2 + 0.06, 0, 0); cap.userData.top = top; }
    const parts = [[disc, early ? '#d9d5c8' : '#b9b5aa'], [cap, early ? '#c4c1b6' : '#2c2b29']];
    if (cap.userData.top) parts.push([cap.userData.top, '#d2d0c8']);
    const pos = [], nor = [], col = [], c = new THREE.Color();
    for (const [g0, hex] of parts) {
      const g = g0.index ? g0.toNonIndexed() : g0; c.set(hex);
      pos.push(...g.getAttribute('position').array); nor.push(...g.getAttribute('normal').array);
      for (let i = 0; i < g.getAttribute('position').count; i++) col.push(c.r, c.g, c.b);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    if (side < 0) { out.scale(-1, 1, 1); const ix = out.getAttribute('position'); for (let i = 0; i < ix.count; i += 3) { for (const a of ['position', 'normal', 'color']) { const at = out.getAttribute(a), t = [at.getX(i + 1), at.getY(i + 1), at.getZ(i + 1)]; at.setXYZ(i + 1, at.getX(i + 2), at.getY(i + 2), at.getZ(i + 2)); at.setXYZ(i + 2, ...t); } } }
    return out;
  };
  const faces = { '-1': faceGeo(-1), '1': faceGeo(1) };
  for (const [z0, track, F] of [[ZF, RAF2203.trackFront, 'F'], [ZR, RAF2203.trackRear, 'R']]) for (const s of [-1, 1]) {
    const key = F + (s < 0 ? 'L' : 'R');
    const w = new THREE.Group(); w.name = 'wheel_' + key; w.rotation.order = 'YXZ';
    w.position.set(s * track / 2, TR, z0);
    w.add(new THREE.Mesh(tyreGeo, mats.tyre));
    w.add(new THREE.Mesh(faces[s], mats.wheel));                     // disc 6 mm proud of the sidewall, cap beyond it
    van.add(w);
    wheels.push({ object: w, radius: TR, front: F === 'F', key });
  }

  // lights: emissive on the lamp materials. Tail lamps glow dimly with the headlamps, fully on brake.
  const lights = { head: mats.head, tail: mats.tail, left: mats.amberL, right: mats.amberR, reverse: mats.reverse };
  const glow = (m, on, col, k) => { m.emissive.set(on ? col : '#000000'); m.emissiveIntensity = on ? k : 0; };
  function setLights({ head = false, tail = head, brake = false, left = false, right = false, reverse = false } = {}) {
    glow(mats.head, head, '#fff1c8', 0.9);
    glow(mats.tail, tail || brake, '#ff3a26', brake ? 0.95 : 0.4);
    glow(mats.amberL, left, '#ffa030', 0.95);
    glow(mats.amberR, right, '#ffa030', 0.95);
    glow(mats.reverse, reverse, '#fff6e0', 0.9);
  }

  let tris = 0;
  van.traverse((o) => { if (o.isMesh) { const g = o.geometry; tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3; } });
  const length = +(zRear - zFront).toFixed(2);
  Object.assign(van.userData, {
    slug: 'raf-2203', model: early ? 'RAF-2203 Latvija' : 'RAF-2203-01 Latvija', variant: lvKey, series: lv.series,
    dims: { length, width: RAF2203.width, height: RAF2203.height, wheelbase: RAF2203.wheelbase },
    wheelRadius: TR, wheels, triangles: tris,
    front: zFront, rear: zRear,                        // bumper extents along Z
    lights, setLights,
    guesses: GUESSES,
  });
  van.traverse((o) => { if (o.isMesh && o !== shadow) { o.castShadow = true; o.receiveShadow = true; } });
  return van;
}

export default createRAF2203;
