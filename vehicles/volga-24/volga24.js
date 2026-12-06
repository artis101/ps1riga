// GAZ-24 Volga (1970-1985 body, as seen all over 1990s Riga) — PS1-style low-poly car.
//
// Usage:
//   import * as THREE from 'three';
//   import { createVolga24 } from './volga24.js';
//   const car = createVolga24({ color: 'ivory' });          // or { variant: 'taxi' }
//   scene.add(car);
//   // animate: car.userData.wheels.forEach(w => w.object.rotation.x -= dist / w.radius);
//   //          front wheels: w.object.parent.rotation.y = steer  (each wheel sits in a steer pivot)
//
// Conventions (shared by every vehicle module in the project): metres, +Y up,
// forward = -Z, driver on the left (-X). Origin = centre of the footprint at
// road level. Body is merged into one mesh per material; wheels are separate
// child groups so the game can spin and steer them.
//
// Dimensions are the factory figures (length 4735, width 1800, height 1490,
// wheelbase 2800, track 1476/1420 mm, 175/80 R14 tyres). The profile, glass,
// widths and lamp positions are measured off the factory four-view drawing and
// checked against photos (see README.md); what is still estimated is listed in
// userData.guesses.
//
// Every texture is drawn in code at runtime. No transparency anywhere: the
// glass is opaque and painted, like a PS1 car.

import * as THREE from 'three';

export const VOLGA24_SPEC = {
  slug: 'volga-24',
  name: 'GAZ-24 Volga',
  length: 4.735, width: 1.80, height: 1.49, wheelbase: 2.80,
  trackFront: 1.476, trackRear: 1.420, tyreRadius: 0.318, tyreWidth: 0.178,
};

// Muted, chalky paints in the Colville palette (sRGB). Real GAZ-24 colours
// were mostly white, ivory/beige, black, pale blue, grey-green and cherry.
export const VOLGA24_PAINTS = {
  ivory:  '#d8cba8',
  white:  '#e4e1d6',
  black:  '#2c2d30',
  blue:   '#9db2c2',
  green:  '#8f9e8a',
  cherry: '#7c3432',
  grey:   '#a7a8a2',
  taxi:   '#d9c55c',   // lime-yellow taxi paint (GUESS on the exact shade)
};

const GUESSES = [
  'Shape is fitted to the factory four-view drawing (overhangs, hood/deck/roof heights, glass angles, widths within ~2 cm); the plan-view corner rounding and the hood centre bulge are approximations.',
  'Trim follows a 1977-85 (second series) car: red deer shield on the grille, no hood badge, chrome sill strip, no waist molding. Earlier cars differ in small badges.',
  'Front lamps: round 7-inch headlamps at the grille ends, white parking lamp + amber turn lamp that wraps round the corner below each headlamp, round amber repeater on each front wing (seen on photos; exact size/position estimated).',
  'Tail lamps: tall corner units, red top / amber middle / clear reverse at the bottom (1974 and 1977+ photos); the exact split of the lens is estimated.',
  'Small red reflectors inboard of the tail lamps (seen on a 1974 car; may not be on every year).',
  'Overriders: front pair at +-0.28 m (drawing), rear pair from a 1977+ photo; some cars have none at the rear.',
  'C-pillar extractor vent drawn as a louvred chrome panel; side-window divider positions read off the drawing.',
  'Latvian 1990s number plate format and text are placeholders (size 520 x 112 mm).',
  'Taxi: lime-yellow paint, checker band along both doors under the character line, roof lantern with checkers, green "free" lamp in the right corner of the windshield.',
  'Dark cars get silver wheels; light cars get body-colour wheels.',
];

// ---------------------------------------------------------------------------
// Tiny seeded RNG + canvas helpers
// ---------------------------------------------------------------------------
function rng(seed) {
  let a = seed | 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function canvas(w, h) {
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  return new OffscreenCanvas(w, h);
}
function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const css = (c, k = 1) => `rgb(${Math.round(Math.min(255, c[0] * k))},${Math.round(Math.min(255, c[1] * k))},${Math.round(Math.min(255, c[2] * k))})`;
// tempera grain: +-amp per pixel, then 15-bit quantise so the PS1 output dithers it honestly
function grain(cv, amp, seed) {
  const x = cv.getContext('2d'), d = x.getImageData(0, 0, cv.width, cv.height), r = rng(seed);
  for (let i = 0; i < d.data.length; i += 4) {
    const k = 1 + (r() - 0.5) * amp;
    for (let j = 0; j < 3; j++) d.data[i + j] = Math.min(255, Math.round(d.data[i + j] * k / 8) * 8);
  }
  x.putImageData(d, 0, 0);
}
function tex(cv, repeat = false) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = repeat ? THREE.NearestMipmapNearestFilter : THREE.NearestFilter;
  t.generateMipmaps = repeat;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------------------
// Mesh builder: one buffer per material key. Triangle winding is made to agree
// with the vertex normals, so every part can be written in any order.
// ---------------------------------------------------------------------------
class MB {
  constructor() { this.p = []; this.n = []; this.u = []; this.i = []; }
  vert(p, n, uv) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(uv[0], uv[1]); return this.p.length / 3 - 1; }
  tri(a, b, c) {
    const P = this.p, N = this.n;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const nx = N[a * 3] + N[b * 3] + N[c * 3], ny = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], nz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
    if (fx * nx + fy * ny + fz * nz < 0) this.i.push(a, c, b); else this.i.push(a, b, c);
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i);
    return g;
  }
}
class Builder {
  constructor() { this.m = new Map(); }
  get(k) { if (!this.m.has(k)) this.m.set(k, new MB()); return this.m.get(k); }
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
// rows[r][c] = { p: Vector3, uv: [u,v] }; hint(p) = rough outward direction
function grid(mb, rows, hint) {
  const R = rows.length, C = rows[0].length, idx = [];
  for (let r = 0; r < R; r++) {
    idx.push([]);
    for (let c = 0; c < C; c++) {
      const P = rows[r][c].p;
      _a.subVectors(rows[r][Math.min(C - 1, c + 1)].p, rows[r][Math.max(0, c - 1)].p);
      _b.subVectors(rows[Math.min(R - 1, r + 1)][c].p, rows[Math.max(0, r - 1)][c].p);
      const n = new THREE.Vector3().crossVectors(_a, _b);
      const h = hint(P);
      if (n.lengthSq() < 1e-12) n.copy(h);
      n.normalize();
      if (n.dot(h) < 0) n.negate();
      idx[r].push(mb.vert(P, n, rows[r][c].uv));
    }
  }
  for (let r = 0; r < R - 1; r++) for (let c = 0; c < C - 1; c++) mb.quad(idx[r][c], idx[r][c + 1], idx[r + 1][c + 1], idx[r + 1][c]);
}

// flat-shaded box, optionally through a matrix; uv 0..1 per face (v up)
function box(mb, x0, y0, z0, x1, y1, z1, M) {
  const C = (x, y, z) => { const v = new THREE.Vector3(x, y, z); return M ? v.applyMatrix4(M) : v; };
  const nm = M ? new THREE.Matrix3().getNormalMatrix(M) : null;
  const N = (x, y, z) => { const v = new THREE.Vector3(x, y, z); return nm ? v.applyMatrix3(nm).normalize() : v; };
  const face = (a, b, c, d, n) => {
    const i0 = mb.vert(a, n, [0, 0]), i1 = mb.vert(b, n, [1, 0]), i2 = mb.vert(c, n, [1, 1]), i3 = mb.vert(d, n, [0, 1]);
    mb.quad(i0, i1, i2, i3);
  };
  face(C(x0, y0, z1), C(x1, y0, z1), C(x1, y1, z1), C(x0, y1, z1), N(0, 0, 1));
  face(C(x1, y0, z0), C(x0, y0, z0), C(x0, y1, z0), C(x1, y1, z0), N(0, 0, -1));
  face(C(x1, y0, z1), C(x1, y0, z0), C(x1, y1, z0), C(x1, y1, z1), N(1, 0, 0));
  face(C(x0, y0, z0), C(x0, y0, z1), C(x0, y1, z1), C(x0, y1, z0), N(-1, 0, 0));
  face(C(x0, y1, z1), C(x1, y1, z1), C(x1, y1, z0), C(x0, y1, z0), N(0, 1, 0));
  face(C(x0, y0, z0), C(x1, y0, z0), C(x1, y0, z1), C(x0, y0, z1), N(0, -1, 0));
}

// Lathe around the X axis (for wheels and lamps). prof = [[radius, x], ...]
function latheX(mb, prof, segs, cx, cy, cz, vScale = 1, dirX = 1) {
  const rows = prof.map(([r, x], k) => {
    const row = [];
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2 + Math.PI / segs;
      row.push({ p: new THREE.Vector3(cx + x * dirX, cy + Math.cos(a) * r, cz + Math.sin(a) * r), uv: [s / segs, (k / (prof.length - 1)) * vScale] });
    }
    return row;
  });
  grid(mb, rows, (p) => new THREE.Vector3((p.x - cx) * 4 + dirX * 0.3, p.y - cy, p.z - cz));
}

// Lathe around the Z axis (for headlamps facing forward/back). dirZ = -1 faces forward.
function latheZ(mb, prof, segs, cx, cy, cz, dirZ) {
  const rows = prof.map(([r, z], k) => {
    const row = [];
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2 + Math.PI / segs;
      row.push({ p: new THREE.Vector3(cx + Math.cos(a) * r, cy + Math.sin(a) * r, cz + z * dirZ), uv: [0.5 + Math.cos(a) * r * 5, 0.5 + Math.sin(a) * r * 5] });
    }
    return row;
  });
  grid(mb, rows, (p) => new THREE.Vector3(p.x - cx, p.y - cy, dirZ * 0.5));
}

// Sweep a closed cross-section along a plan-view path (bumpers).
// path = [[x,z],...]; sect = [[out, y],...] where out is the offset away from the car.
function sweep(mb, path, sect) {
  const outs = path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    let nx = b[1] - a[1], nz = -(b[0] - a[0]);
    const l = Math.hypot(nx, nz); nx /= l; nz /= l;
    if (nx * p[0] + nz * p[1] < 0) { nx = -nx; nz = -nz; }
    return [nx, nz];
  });
  const S = [...sect, sect[0]];
  const rows = S.map(([o, y], k) => path.map((p, i) => ({
    p: new THREE.Vector3(p[0] + outs[i][0] * o, y, p[1] + outs[i][1] * o),
    uv: [i / (path.length - 1), k / (S.length - 1)],
  })));
  // section centre for outward hints
  const so = sect.reduce((s, q) => s + q[0], 0) / sect.length, sy = sect.reduce((s, q) => s + q[1], 0) / sect.length;
  const centres = path.map((p, i) => new THREE.Vector3(p[0] + outs[i][0] * so, sy, p[1] + outs[i][1] * so));
  grid(mb, rows, (P) => {
    let best = centres[0], bd = 1e9;
    for (const c of centres) { const d = c.distanceToSquared(P); if (d < bd) { bd = d; best = c; } }
    return new THREE.Vector3().subVectors(P, best);
  });
  // end caps
  for (const i of [0, path.length - 1]) {
    const c = centres[i], tgt = new THREE.Vector3(...(i === 0 ? [path[0][0] - path[1][0], 0, path[0][1] - path[1][1]] : [path[i][0] - path[i - 1][0], 0, path[i][1] - path[i - 1][1]])).normalize();
    const ci = mb.vert(c, tgt, [0.5, 0.5]);
    const ring = sect.map(([o, y]) => mb.vert(new THREE.Vector3(path[i][0] + outs[i][0] * o, y, path[i][1] + outs[i][1] * o), tgt, [0.5, 0.5]));
    for (let k = 0; k < ring.length; k++) mb.tri(ci, ring[k], ring[(k + 1) % ring.length]);
  }
}

// ---------------------------------------------------------------------------
// Profile body: a side-view outline (z, y) given a width at every point.
// Edges get rounded corners of radius r towards the flat sides, top edges get a
// crown, and the side caps carry the painted side texture.
// outline: [{ z, y, key }] — key is the material of the edge leaving this point
//          ('none' = no surface).  hw(z, y) = half width.
// ---------------------------------------------------------------------------
const SIDE = { z0: -2.4, z1: 2.4, y0: 0, y1: 1.65 };   // side texture frame (metres)
function profileBody(B, outline, { hw, r, crown, capKey, capNy = 0, roundKeyFor = (k) => k }) {
  const n = outline.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const a = outline[i], b = outline[(i + 1) % n]; area += a.z * b.y - b.z * a.y; }
  const ccw = area > 0;
  const en = outline.map((a, i) => {
    const b = outline[(i + 1) % n];
    let dz = b.z - a.z, dy = b.y - a.y; const l = Math.hypot(dz, dy) || 1; dz /= l; dy /= l;
    return ccw ? [dy, -dz] : [-dy, dz];                // outward normal (nz, ny)
  });
  const vn = outline.map((_, i) => {
    const a = en[(i - 1 + n) % n], b = en[i];
    let z = a[0] + b[0], y = a[1] + b[1]; const l = Math.hypot(z, y) || 1; return [z / l, y / l];
  });
  const W = outline.map((p) => hw(p.z, p.y));
  const cr = vn.map(([, ny]) => crown * THREE.MathUtils.clamp((ny - 0.35) / 0.4, 0, 1));

  // columns across the width: [side, theta] for the rounded edges, [0, frac] for the middle
  const cols = [[-1, 90], [-1, 45], [-1, 0], [0, -0.55], [0, 0], [0, 0.55], [1, 0], [1, 45], [1, 90]];
  const point = (i, col) => {
    const P = outline[i], [nz, ny] = vn[i], h = W[i];
    let x, off;
    if (col[0] !== 0) { const th = col[1] * Math.PI / 180; off = -r + r * Math.cos(th); x = col[0] * ((h - r) + r * Math.sin(th)); }
    else { x = col[1] * (h - r); off = cr[i] * (1 - col[1] * col[1]); }
    return new THREE.Vector3(x, P.y + ny * off, P.z + nz * off);
  };

  // arc length for paint UVs
  const s = [0];
  for (let i = 1; i <= n; i++) { const a = outline[i - 1], b = outline[i % n]; s.push(s[i - 1] + Math.hypot(b.z - a.z, b.y - a.y)); }

  // a glass pane may span several outline edges (the convex rear window): map v
  // over the whole run of same-key edges so it reads as ONE pane with one frame
  const run = outline.map((p, i) => {
    if (!p.key.startsWith('glass')) return null;
    let a = i, b = i;
    while (outline[(a - 1 + n) % n].key === p.key && a > 0) a--;
    while (outline[(b + 1) % n].key === p.key && b < n - 1) b++;
    return [s[a], s[b + 1]];
  });
  for (let i = 0; i < n; i++) {
    const key = outline[i].key;
    if (key === 'none') continue;
    const j = (i + 1) % n;
    const hint = () => new THREE.Vector3(0, en[i][1], en[i][0]);
    const glassy = key.startsWith('glass');
    const mk = (c0, c1, k) => {
      const rows = [i, j].map((v, rr) => {
        const row = [];
        for (let c = c0; c <= c1; c++) {
          const p = point(v, cols[c]);
          const uv = glassy && k === key ? [(p.x / (W[v] - r) + 1) / 2, (s[rr ? i + 1 : i] - run[i][0]) / (run[i][1] - run[i][0])] : [p.x * 4, s[rr ? i + 1 : i] * 4];   // 16 px paint grain every 25 cm (fine, no blotches)
          row.push({ p, uv });
        }
        return row;
      });
      grid(B.get(k), rows, (p) => { const h = hint(); h.x = p.x * 0.6; return h; });
    };
    const rk = roundKeyFor(key);
    mk(0, 2, rk); mk(2, 6, key); mk(6, 8, rk);
  }

  // side caps
  const contour = outline.map((p, i) => new THREE.Vector2(p.z - vn[i][0] * r, p.y - vn[i][1] * r));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const side of [-1, 1]) {
    const mb = B.get(capKey), nrm = new THREE.Vector3(side, capNy, 0).normalize();
    const ids = contour.map((c, i) => mb.vert(new THREE.Vector3(side * W[i], c.y, c.x), nrm,
      [(c.x - SIDE.z0) / (SIDE.z1 - SIDE.z0), (c.y - SIDE.y0) / (SIDE.y1 - SIDE.y0)]));
    for (const t of tris) mb.tri(ids[t[0]], ids[t[1]], ids[t[2]]);
  }
}

// ---------------------------------------------------------------------------
// Geometry of the GAZ-24 (metres), measured off the factory four-view drawing
// (getoutlines.com "1977 GAZ Volga 24", scaled to the 4735 mm length and
// 2800 mm wheelbase): front overhang 0.77 m, rear overhang 1.17 m, hood edge
// 0.86-0.98 m with the centre 5 cm higher, beltline 0.97 m, roof 1.49 m,
// windshield ~41 deg, long sloping rear window, deck 0.97 -> 0.87 m.
// The front arch is roomy (radius 0.44), the rear one hugs the tyre (0.37).
// ---------------------------------------------------------------------------
const ZF = -1.60, ZR = 1.20, AC = 0.318, ARF = 0.43, ARR = 0.37;

function arch(zc, R, pts, key) {
  // over the wheel, front to rear, slightly below the axle line at both ends
  const segs = 9, a0 = -0.12, a1 = Math.PI + 0.12;
  for (let k = 0; k <= segs; k++) {
    const a = a0 + (a1 - a0) * (k / segs);
    pts.push({ z: zc - R * Math.cos(a), y: AC + 0.01 + R * Math.sin(a), key });
  }
}
function bodyOutline() {
  const p = [];
  // nose: lower valance, bumper zone, grille face, hood edge
  p.push({ z: -2.18, y: 0.30, key: 'under' });
  p.push({ z: -2.06, y: 0.28, key: 'under' });
  arch(ZF, ARF, p, 'under');
  p.push({ z: -0.95, y: 0.255, key: 'under' });
  p.push({ z: 0.75, y: 0.255, key: 'under' });
  arch(ZR, ARR, p, 'under');
  p.push({ z: 1.70, y: 0.29, key: 'paint' });
  p.push({ z: 2.17, y: 0.32, key: 'paint' });
  p.push({ z: 2.275, y: 0.42, key: 'paint' });
  p.push({ z: 2.30, y: 0.56, key: 'paint' });
  p.push({ z: 2.305, y: 0.795, key: 'paint' });
  p.push({ z: 2.27, y: 0.825, key: 'paint' });
  p.push({ z: 2.18, y: 0.84, key: 'paint' });      // deck rear edge (centre +5 cm crown)
  p.push({ z: 1.80, y: 0.89, key: 'paint' });
  p.push({ z: 1.45, y: 0.925, key: 'paint' });
  p.push({ z: 0.90, y: 0.965, key: 'paint' });      // beltline
  p.push({ z: -0.90, y: 0.97, key: 'paint' });
  p.push({ z: -1.15, y: 0.985, key: 'paint' });     // cowl (hood centre ~1.04)
  p.push({ z: -1.50, y: 0.975, key: 'paint' });
  p.push({ z: -1.75, y: 0.96, key: 'paint' });
  p.push({ z: -1.95, y: 0.945, key: 'paint' });
  p.push({ z: -2.15, y: 0.905, key: 'paint' });
  p.push({ z: -2.27, y: 0.875, key: 'paint' });
  p.push({ z: -2.325, y: 0.84, key: 'paint' });
  p.push({ z: -2.335, y: 0.56, key: 'paint' });
  p.push({ z: -2.30, y: 0.40, key: 'paint' });
  return p;   // each key names the edge that starts at its point
}

// cabin outline at the roof/glass edges; the crown adds ~6 cm at the centre line
function cabinOutline() {
  return [
    { z: -1.10, y: 0.965, key: 'glassF' },     // windshield base (buried under the cowl)
    { z: -0.60, y: 1.372, key: 'paint' },
    { z: -0.50, y: 1.425, key: 'paint' },     // roof
    { z: 0.30, y: 1.43, key: 'paint' },
    { z: 0.68, y: 1.405, key: 'paint' },
    { z: 0.84, y: 1.375, key: 'glassR' },     // rear window, convex
    { z: 1.05, y: 1.235, key: 'glassR' },
    { z: 1.42, y: 0.915, key: 'paint' },
    { z: 1.48, y: 0.90, key: 'none' },        // bottom (inside the body)
    { z: -1.10, y: 0.90, key: 'none' },
  ];
}
const bodyHW = (z, y) => {
  const e = THREE.MathUtils.smoothstep(Math.abs(z), 1.85, 2.34);
  let w = 0.90 - 0.075 * e * e;
  if (y < 0.55) w -= 0.09 * ((0.55 - y) / 0.27) ** 2;          // sills tuck under
  if (y > 0.86) w -= 0.045 * Math.min(1, (y - 0.86) / 0.12);    // shoulder rolls in to the beltline
  return w;
};
const cabinHW = (z, y) => 0.845 - Math.max(0, y - 0.95) * 0.28 - 0.025 * THREE.MathUtils.smoothstep(z, 0.6, 1.45);

// window line helpers for the side texture (z of the A-pillar / C-pillar line at height y)
const aLine = (y) => -1.10 + (y - 0.965) / (1.372 - 0.965) * 0.50;
const cLine = (y) => (y > 1.235 ? 0.84 + (1.375 - y) / 0.14 * 0.21 : 1.05 + (1.235 - y) / 0.32 * 0.37);

// ---------------------------------------------------------------------------
// Textures
// ---------------------------------------------------------------------------
const GLASS_LO = [58, 66, 74], GLASS_HI = [150, 160, 160], CHROME = [214, 216, 210], SEAM = 0.72;

function sideTexture(paint, taxi, seed) {
  const W = 384, H = 132, cv = canvas(W, H), x = cv.getContext('2d');
  const X = (z) => (z - SIDE.z0) / (SIDE.z1 - SIDE.z0) * W, Y = (y) => (SIDE.y1 - y) / (SIDE.y1 - SIDE.y0) * H;
  const poly = (pts, fill) => { x.beginPath(); pts.forEach(([z, y], i) => (i ? x.lineTo(X(z), Y(y)) : x.moveTo(X(z), Y(y)))); x.closePath(); x.fillStyle = fill; x.fill(); };
  const line = (pts, col, w = 1) => { x.beginPath(); pts.forEach(([z, y], i) => (i ? x.lineTo(X(z), Y(y)) : x.moveTo(X(z), Y(y)))); x.strokeStyle = col; x.lineWidth = w; x.stroke(); };
  const band = (y0, y1, col) => { x.fillStyle = col; x.fillRect(0, Math.round(Y(y1)), W, Math.max(1, Math.round(Y(y0) - Y(y1)))); };
  x.imageSmoothingEnabled = false;
  x.fillStyle = css(paint); x.fillRect(0, 0, W, H);
  // body side modelling: the panel turns under below 0.40 m, and the long
  // character line at 0.79 m (factory drawing) catches light above, shades below
  band(0, 0.40, css(paint, 0.9));
  band(0, 0.33, css(paint, 0.82));
  band(0.79, 0.86, css(paint, 1.06));
  band(0.86, 0.975, css(paint, 1.02));
  band(0.765, 0.788, css(paint, 0.93));
  line([[-2.40, 0.789], [2.40, 0.789]], css(paint, 0.74));
  // door seams: front door -0.91 .. 0.00, rear door 0.03 .. 0.92 (curving round the rear arch)
  const seam = css(paint, SEAM);
  line([[-0.91, 0.975], [-0.91, 0.275]], seam);
  line([[0.0, 0.975], [0.0, 0.27]], seam);
  line([[0.03, 0.975], [0.03, 0.27]], seam);
  line([[0.92, 0.975], [0.925, 0.70], [0.89, 0.56], [0.82, 0.45], [0.795, 0.27]], seam);
  line([[-0.91, 0.272], [0.80, 0.272]], seam);
  // taxi checkers along both doors, just under the character line
  if (taxi) {
    const z0 = -0.88, z1 = 0.88, y0 = 0.655, cell = 0.06;
    for (let r = 0; r < 2; r++) for (let c = 0; z0 + c * cell < z1; c++) {
      x.fillStyle = (r + c) % 2 ? '#2a2a2a' : '#e8e3d2';
      x.fillRect(Math.round(X(z0 + c * cell)), Math.round(Y(y0 + (r + 1) * cell)), Math.round(X(cell) - X(0)), Math.round(Y(0) - Y(cell)));
    }
  }
  // chrome sill strip between the arches
  line([[-1.15, 0.30], [0.82, 0.30]], css(CHROME, 0.95), 2);
  // door handles: at the rear of each door, just under the beltline (drawing: 0.90 m)
  for (const z of [-0.17, 0.60]) {
    x.fillStyle = css(CHROME); x.fillRect(Math.round(X(z)), Math.round(Y(0.905)), Math.round(X(z + 0.15) - X(z)), 2);
    x.fillStyle = css(paint, 0.55); x.fillRect(Math.round(X(z + 0.02)), Math.round(Y(0.905)) + 2, Math.round(X(z + 0.11) - X(z + 0.02)), 1);
  }
  // "Volga" script on the front wing, under the character line, above the arch
  x.fillStyle = css(CHROME);
  x.fillRect(Math.round(X(-1.42)), Math.round(Y(0.74)), Math.round(X(-1.24) - X(-1.42)), 1);
  for (let k = 0; k < 5; k++) x.fillRect(Math.round(X(-1.42 + k * 0.036)), Math.round(Y(0.755)), 1, 2);
  // ---- greenhouse (cabin side cap) ----
  const glass = x.createLinearGradient(0, Y(1.36), 0, Y(0.98));
  glass.addColorStop(0, css(GLASS_HI)); glass.addColorStop(0.45, css(GLASS_LO, 1.15)); glass.addColorStop(1, css(GLASS_LO));
  const wb = 0.99, top = (z) => 1.348 + 0.012 * (z + 0.6) / 1.4;   // tall glass, thin roof (photos)
  const front = [[aLine(wb) + 0.07, wb], [aLine(top(-0.6)) + 0.06, top(-0.6)], [-0.02, top(-0.02)], [-0.02, wb]];
  const rear = [[0.05, wb], [0.05, top(0.05)], [0.62, top(0.62)], [0.72, top(0.62) - 0.05], [0.83, wb]];
  // painted window surrounds first (the pillars between glass are body colour)
  poly(front, glass); poly(rear, glass);
  line([...front, front[0]], css(CHROME));
  line([...rear, rear[0]], css(CHROME));
  // front quarter vent and the rear door's fixed quarter-light divider (drawing)
  line([[-0.46, wb], [-0.46, top(-0.46)]], css(CHROME));
  line([[0.59, wb], [0.59, top(0.59)]], css(CHROME));
  // C-pillar extractor vent with chrome louvres
  const v0 = 0.935, vy0 = 1.045, vy1 = 1.185;
  const vent = [[v0, vy0], [v0, vy1], [cLine(vy1) - 0.09, vy1], [cLine(vy0) - 0.10, vy0]];
  poly(vent, css(paint, 0.55));
  for (let y = vy0 + 0.02; y < vy1; y += 0.028) line([[v0 + 0.01, y], [cLine(y) - 0.11, y]], css(CHROME, 0.9));
  line([...vent, vent[0]], css(CHROME));
  // drip rail
  line([[aLine(1.372) + 0.03, 1.372], [cLine(1.372) - 0.04, 1.372]], css(CHROME, 0.95));
  grain(cv, 0.025, seed);
  return tex(cv);
}

function paintTexture(paint, seed) {
  const cv = canvas(16, 16), x = cv.getContext('2d');
  x.fillStyle = css(paint); x.fillRect(0, 0, 16, 16);
  grain(cv, 0.018, seed);
  return tex(cv, true);
}
function flatTexture(rgb, amp, seed, size = 16) {
  const cv = canvas(size, size), x = cv.getContext('2d');
  x.fillStyle = css(rgb); x.fillRect(0, 0, size, size);
  grain(cv, amp, seed);
  return tex(cv, true);
}
// window glass for windshield / backlight: u across the car, v along the glass
function glassTexture(seed, front) {
  const W = 64, H = 32, cv = canvas(W, H), x = cv.getContext('2d');
  const g = x.createLinearGradient(0, 0, W * 0.4, H);
  g.addColorStop(0, css(GLASS_HI)); g.addColorStop(0.5, css(GLASS_LO, 1.2)); g.addColorStop(1, css(GLASS_LO));
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // a pale reflection band (sky in the glass)
  x.fillStyle = 'rgba(205,210,200,0.35)';
  x.beginPath(); x.moveTo(W * 0.15, 0); x.lineTo(W * 0.32, 0); x.lineTo(W * 0.22, H); x.lineTo(W * 0.05, H); x.fill();
  if (front) {
    // rear-view mirror at the top centre, and the two parked wiper blades along the bottom
    x.fillStyle = css([40, 42, 46]); x.fillRect(W / 2 - 4, H - 4, 8, 2); x.fillRect(W / 2 - 1, H - 2, 2, 2);
    x.fillStyle = css([30, 30, 32]);
    for (const [u0, u1] of [[6, 30], [34, 58]]) for (let u = u0; u < u1; u++) x.fillRect(u, 2 + Math.round((u - u0) / (u1 - u0) * 1.5), 1, 1);
  }
  x.strokeStyle = css(CHROME); x.lineWidth = 1; x.strokeRect(0.5, 0.5, W - 1, H - 1);
  grain(cv, 0.05, seed);
  const t = tex(cv);
  t.flipY = !front;   // the rear-window edge runs top -> bottom
  return t;
}
function chromeTexture() {
  const cv = canvas(4, 16), x = cv.getContext('2d');
  const g = x.createLinearGradient(0, 16, 0, 0);   // bottom -> top
  g.addColorStop(0, '#8d8a82'); g.addColorStop(0.42, '#b9b8b0'); g.addColorStop(0.5, '#585a5e');
  g.addColorStop(0.62, '#9ea4aa'); g.addColorStop(1, '#ecece4');
  x.fillStyle = g; x.fillRect(0, 0, 4, 16);
  return tex(cv);
}
function grilleTexture() {
  // 30 convex chrome slats between the headlamps, dark gaps, a thin centre spine
  const W = 128, H = 24, cv = canvas(W, H), x = cv.getContext('2d');
  x.fillStyle = '#26272a'; x.fillRect(0, 0, W, H);
  const n = 30, pitch = (W - 6) / n;
  for (let i = 0; i < n; i++) {
    const u = Math.round(3 + i * pitch);
    x.fillStyle = '#8c8c86'; x.fillRect(u, 3, 3, H - 6);
    x.fillStyle = '#e8e8e0'; x.fillRect(u + 1, 3, 1, H - 6);
    x.fillStyle = '#f4f4ec'; x.fillRect(u, 3, 3, 1);
  }
  x.fillStyle = '#d8d8d0'; x.fillRect(W / 2 - 1, 2, 2, H - 4);
  x.fillStyle = '#e6e6de'; x.fillRect(0, 0, W, 2); x.fillStyle = '#9a9a94'; x.fillRect(0, H - 2, W, 2);
  x.fillStyle = '#d0d0c8'; x.fillRect(0, 0, 2, H); x.fillRect(W - 2, 0, 2, H);
  const t = tex(cv, true);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
function lensTexture(kind) {
  const cv = canvas(16, 16), x = cv.getContext('2d');
  if (kind === 'head') {
    // fluted glass: horizontal prism bands + a bright bulb spot
    x.fillStyle = '#dcd8c4'; x.fillRect(0, 0, 16, 16);
    x.fillStyle = '#c2bea8'; for (let i = 1; i < 16; i += 3) x.fillRect(0, i, 16, 1);
    x.fillStyle = '#a9a694'; for (let i = 0; i < 16; i += 4) x.fillRect(i, 0, 1, 16);
    x.fillStyle = '#f8f5e8'; x.fillRect(6, 6, 4, 4);
  } else if (kind === 'tail') {
    // tall corner unit (1970-85 cars): red tail/stop on top, amber indicator, clear reverse at the bottom
    x.fillStyle = '#dcdcd4'; x.fillRect(0, 0, 16, 16);              // chrome rim
    x.fillStyle = '#a6251f'; x.fillRect(1, 1, 14, 7);               // red (v up: canvas top = lamp top)
    x.fillStyle = '#7e1914'; for (let i = 2; i < 8; i += 2) x.fillRect(1, i, 14, 1);
    x.fillStyle = '#d27a22'; x.fillRect(1, 9, 14, 3);               // amber
    x.fillStyle = '#e4e2d8'; x.fillRect(1, 13, 14, 2);              // white reverse
    x.fillStyle = '#b8b6ac'; x.fillRect(1, 8, 14, 1); x.fillRect(1, 12, 14, 1);
  } else if (kind === 'park') {
    x.fillStyle = '#d8d8d0'; x.fillRect(0, 0, 16, 16);
    x.fillStyle = '#ece8d6'; x.fillRect(1, 2, 14, 12);
    x.fillStyle = '#d2cdb8'; for (let i = 2; i < 15; i += 3) x.fillRect(i, 2, 1, 12);
  } else if (kind === 'ind') {
    x.fillStyle = '#d8d8d0'; x.fillRect(0, 0, 16, 16);
    x.fillStyle = '#d88a2c'; x.fillRect(1, 2, 14, 12);
    x.fillStyle = '#b86a1c'; for (let i = 2; i < 15; i += 3) x.fillRect(i, 2, 1, 12);
    x.fillStyle = '#f0b060'; x.fillRect(3, 5, 3, 2);
  } else if (kind === 'reflector') {
    x.fillStyle = '#c8c8c0'; x.fillRect(0, 0, 16, 16);
    for (let j = 1; j < 15; j += 2) for (let i = 1; i < 15; i += 2) { x.fillStyle = (i + j) % 4 ? '#9a1e1a' : '#c8402e'; x.fillRect(i, j, 2, 2); }
  } else if (kind === 'ribs') {
    // the ribbed chrome trim panel under the boot lid: horizontal grooves
    x.fillStyle = '#d4d4cc'; x.fillRect(0, 0, 16, 16);
    x.fillStyle = '#6e6f70'; for (let j = 2; j < 15; j += 3) x.fillRect(0, j, 16, 1);
    x.fillStyle = '#f2f2ea'; for (let j = 1; j < 15; j += 3) x.fillRect(0, j, 16, 1);
  } else if (kind === 'emblem') {
    // red enamel shield with a chrome rim and a pale deer mark (1977-on grille badge)
    x.fillStyle = '#dcdcd4'; x.fillRect(0, 0, 16, 16);
    x.fillStyle = '#9c2420'; x.beginPath(); x.moveTo(2, 2); x.lineTo(14, 2); x.lineTo(14, 10); x.lineTo(8, 15); x.lineTo(2, 10); x.fill();
    x.fillStyle = '#e8e4d8'; x.fillRect(5, 5, 6, 2); x.fillRect(9, 3, 1, 3); x.fillRect(6, 7, 1, 3); x.fillRect(9, 7, 1, 3);
  }
  return tex(cv);
}
function plateTexture(text) {
  const W = 96, H = 21, cv = canvas(W, H), x = cv.getContext('2d');
  x.fillStyle = '#ecebe4'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#202020'; x.lineWidth = 1; x.strokeRect(0.5, 0.5, W - 1, H - 1);
  x.fillStyle = '#1c1c1c'; x.font = 'bold 15px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, W / 2 + 1, H / 2 + 1);
  // threshold to 1-bit so the glyphs stay crisp at PS1 resolution
  const d = x.getImageData(0, 0, W, H);
  for (let i = 0; i < d.data.length; i += 4) { const v = d.data[i] < 140 ? 28 : 236; d.data[i] = d.data[i + 1] = v; d.data[i + 2] = v - 6; }
  x.putImageData(d, 0, 0);
  return tex(cv);
}
function taxiLampTexture() {
  const cv = canvas(32, 8), x = cv.getContext('2d');
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? '#262626' : '#ece6d2'; x.fillRect(i * 2, 4 + j * 2, 2, 2); }
  x.fillStyle = '#e0b040'; x.fillRect(0, 0, 32, 4);
  x.fillStyle = '#262626'; x.font = 'bold 5px monospace'; x.textAlign = 'center'; x.textBaseline = 'top';
  x.fillText('TAXI', 16, -1);
  return tex(cv);
}

// Leaping deer silhouette (facing -Z), unit length.
const DEER = [[1.0, 0.56], [0.93, 0.67], [0.9, 0.97], [0.86, 0.72], [0.8, 0.94], [0.79, 0.66], [0.7, 0.52], [0.36, 0.5],
  [0.13, 0.58], [0.09, 0.45], [-0.03, 0.13], [0.01, 0.08], [0.2, 0.31], [0.42, 0.33], [0.7, 0.31], [0.98, 0.18], [1.01, 0.23],
  [0.81, 0.39], [0.88, 0.47]];

// ---------------------------------------------------------------------------
export function createVolga24(opts = {}) {
  const taxi = opts.variant === 'taxi';
  const colorName = opts.color || (taxi ? 'taxi' : 'ivory');
  const paint = hexRgb(VOLGA24_PAINTS[colorName] || colorName);
  const overriders = opts.overriders !== false;
  const deer = opts.deer === undefined ? false : opts.deer;
  const plate = opts.plate || (taxi ? 'TX 0417' : 'AB 2471');
  const seed = opts.seed || 24;
  const B = new Builder();

  // ---- body + cabin ----
  profileBody(B, bodyOutline(), { hw: bodyHW, r: 0.055, crown: 0.055, capKey: 'side', roundKeyFor: (k) => (k === 'under' ? 'paint' : k) });
  // inner wheelhouses: stop the arches reading as see-through tunnels
  for (const [zc, R] of [[ZF, ARF], [ZR, ARR]]) box(B.get('under'), -0.62, 0.22, zc - R + 0.02, 0.62, AC + R + 0.03, zc + R - 0.02);
  profileBody(B, cabinOutline(), {
    hw: cabinHW, r: 0.05, crown: 0.06, capKey: 'side', capNy: 0.27,
    roundKeyFor: (k) => (k.startsWith('glass') ? 'paint' : k),
  });

  // ---- bumpers: chrome blades wrapping round the corners, 0.41-0.52 m ----
  const bumperF = [[-0.875, -2.06], [-0.845, -2.21], [-0.70, -2.30], [0, -2.32], [0.70, -2.30], [0.845, -2.21], [0.875, -2.06]];
  const sect = [[-0.03, 0.41], [0.025, 0.415], [0.045, 0.45], [0.045, 0.49], [0.03, 0.515], [-0.03, 0.522]];
  sweep(B.get('chrome'), bumperF, sect);
  const bumperR = bumperF.map(([x, z]) => [x, -z + 0.005]);
  sweep(B.get('chrome'), bumperR, sect.map(([o, y]) => [o, y + 0.005]));
  if (overriders) {
    // vertical "fangs" 0.28 m either side of the centre line (factory drawing), rubber-faced
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const z = sz * 2.395, x = sx * 0.28;
      box(B.get('chrome'), x - 0.03, sz < 0 ? 0.36 : 0.38, Math.min(z, z - sz * 0.075), x + 0.03, 0.555, Math.max(z, z - sz * 0.075));
      box(B.get('rubber'), x - 0.02, 0.42, sz < 0 ? z - 0.012 : z - 0.005, x + 0.02, 0.50, sz < 0 ? z + 0.005 : z + 0.012);
    }
  }

  // ---- front: grille, headlamps, parking + turn lamps, side repeaters ----
  {
    // grille: full width between the headlamp bezels, 1.5 cm proud of the nose
    const mb = B.get('grille'), n = new THREE.Vector3(0, 0, -1), z = -2.352;
    const a = mb.vert(new THREE.Vector3(-0.565, 0.605, z), n, [0, 0]), b = mb.vert(new THREE.Vector3(0.565, 0.605, z), n, [1, 0]);
    const c = mb.vert(new THREE.Vector3(0.565, 0.825, z), n, [1, 1]), d = mb.vert(new THREE.Vector3(-0.565, 0.825, z), n, [0, 1]);
    mb.quad(a, b, c, d);
    box(B.get('chrome'), -0.585, 0.594, -2.346, 0.585, 0.84, -2.32);     // chrome surround, 6 mm behind the grille face
    box(B.get('chrome'), -0.54, 0.574, -2.358, 0.54, 0.587, -2.32);      // chrome strip under the grille
    box(B.get('emblem'), -0.032, 0.775, -2.372, 0.032, 0.835, -2.357);   // red deer shield on the grille top
  }
  for (const sx of [-1, 1]) {
    const cx = sx * 0.695, cy = 0.725;
    // headlamp: chrome bezel ring + domed fluted lens (7-inch unit, r = 0.089)
    latheZ(B.get('chrome'), [[0.0, 0.0], [0.118, 0.0], [0.118, 0.022], [0.104, 0.04], [0.092, 0.04]], 12, cx, cy, -2.34, -1);
    latheZ(B.get('lensHead'), [[0.092, 0.03], [0.07, 0.05], [0.0, 0.058]], 12, cx, cy, -2.34, -1);
    // white parking lamp + amber turn lamp that wraps round the corner, between grille strip and bumper
    const mbP = B.get('lensPark');
    box(mbP, sx < 0 ? -0.665 : 0.55, 0.53, -2.352, sx < 0 ? -0.55 : 0.665, 0.574, -2.33);
    const mbI = B.get('lensInd');
    box(mbI, sx < 0 ? -0.86 : 0.70, 0.525, -2.35, sx < 0 ? -0.70 : 0.86, 0.585, -2.20);
    // round amber side repeater on the front wing, ahead of the "Volga" script
    latheX(B.get('lensInd'), [[0.0, 0.0], [0.024, 0.0], [0.024, 0.035], [0.016, 0.045], [0.0, 0.048]], 8, sx * 0.865, 0.74, -1.98, 1, sx);
  }
  if (deer) {
    const big = deer === 'mascot', L = big ? 0.22 : 0.10, d = big ? 0.012 : 0.008;
    const shape = new THREE.Shape(DEER.map(([u, v]) => new THREE.Vector2(-u * L, v * L)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    g.rotateY(-Math.PI / 2);              // silhouette in the y-z plane, nose to -Z
    const zTail = big ? -2.02 : -2.17, yBase = big ? 0.965 : 0.94;   // legs sink ~1 cm into the hood
    g.translate(d / 2, yBase - 0.08 * L, zTail);
    appendGeometry(B.get('chrome'), g);
    if (big) box(B.get('chrome'), -0.02, yBase - 0.03, zTail - 0.2, 0.02, yBase + 0.012, zTail + 0.03);
  }

  // ---- rear: tall corner lamps, ribbed trim panel, reflectors, badges ----
  for (const sx of [-1, 1]) {
    const mbT = B.get('lensTail');
    box(mbT, sx < 0 ? -0.83 : 0.685, 0.57, 2.24, sx < 0 ? -0.685 : 0.83, 0.80, 2.326);
    if (sx < 0) mirrorUV(mbT);
    box(B.get('reflector'), sx < 0 ? -0.63 : 0.55, 0.55, 2.29, sx < 0 ? -0.55 : 0.63, 0.595, 2.322);
  }
  box(B.get('ribs'), -0.665, 0.712, 2.285, 0.665, 0.765, 2.322);              // ribbed chrome panel under the boot lid
  box(B.get('chrome'), 0.30, 0.618, 2.29, 0.50, 0.632, 2.318);                // "Volga" script (right of the plate)
  box(B.get('chrome'), -0.025, 0.90, 1.99, 0.025, 0.935, 2.05);               // small deer badge on the boot lid

  // ---- plates (520 x 112 mm) ----
  plateQuad(B.get('plateF'), 0, 0.285, -2.33, 0.52, 0.112, -1);
  box(B.get('rubber'), -0.24, 0.28, -2.322, 0.24, 0.402, -2.25);               // plate bracket behind the front plate
  plateQuad(B.get('plateR'), 0, 0.548, 2.33, 0.52, 0.112, 1);
  box(B.get('rubber'), -0.27, 0.54, 2.29, 0.27, 0.668, 2.322);                // dark recess behind the rear plate (fuel filler)

  // ---- small parts: mirror, exhaust (wipers are painted on the windshield) ----
  box(B.get('chrome'), -0.93, 0.98, -0.82, -0.82, 0.992, -0.79);       // mirror stalk (driver side), into the door
  box(B.get('chrome'), -0.99, 0.975, -0.84, -0.91, 1.06, -0.78);       // mirror head
  latheZ(B.get('rubber'), [[0.025, -0.35], [0.025, 0], [0.0, 0.0]], 6, -0.42, 0.24, 2.20, 1);   // tailpipe ends under the bumper

  // ---- taxi extras ----
  if (taxi) {
    box(B.get('taxiLamp'), -0.17, 1.495, -0.21, 0.17, 1.60, -0.07);
    box(B.get('rubber'), -0.19, 1.482, -0.23, 0.19, 1.50, -0.05);
    // green "free" lamp, right corner of the windshield, 3 cm proud of the glass (glass ~41 deg)
    const M = new THREE.Matrix4().makeRotationX(0.855).setPosition(0.54, 1.145, -0.97);
    box(B.get('greenLamp'), -0.035, -0.02, -0.01, 0.035, 0.02, 0.01, M);
  }

  // ---- materials ----
  const lam = (map, extra = {}) => new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, ...extra });
  const mats = {
    side: lam(sideTexture(paint, taxi, seed)),
    paint: lam(paintTexture(paint, seed + 1)),
    under: lam(flatTexture([62, 60, 56], 0.1, 3)),
    glassF: lam(glassTexture(5, true)),
    glassR: lam(glassTexture(6, false)),
    chrome: lam(chromeTexture()),
    rubber: lam(flatTexture([44, 44, 46], 0.08, 4)),
    grille: lam(grilleTexture()),   // mipmapped: 30 slats alias badly at 240p otherwise
    lensHead: lam(lensTexture('head')),
    lensPark: lam(lensTexture('park')),
    lensTail: lam(lensTexture('tail')),
    lensInd: lam(lensTexture('ind')),
    reflector: lam(lensTexture('reflector')),
    ribs: lam(lensTexture('ribs')),
    emblem: lam(lensTexture('emblem')),
    plateF: lam(plateTexture(plate)),
    plateR: lam(plateTexture(plate)),
    taxiLamp: lam(taxiLampTexture()),
    greenLamp: new THREE.MeshBasicMaterial({ color: 0x5fd07a }),
  };

  const car = new THREE.Group();
  car.name = 'volga-24' + (taxi ? '-taxi' : '');
  const body = new THREE.Group(); body.name = 'body';
  for (const [k, mb] of B.m) {
    if (!mb.i.length) continue;
    const mesh = new THREE.Mesh(mb.geometry(), mats[k]);
    mesh.name = k;
    body.add(mesh);
  }
  car.add(body);

  // ---- wheels ----
  const wheels = [];
  const wheelParts = buildWheel(paint);
  for (const [name, x, z, front] of [['FL', -VOLGA24_SPEC.trackFront / 2, ZF, true], ['FR', VOLGA24_SPEC.trackFront / 2, ZF, true],
    ['RL', -VOLGA24_SPEC.trackRear / 2, ZR, false], ['RR', VOLGA24_SPEC.trackRear / 2, ZR, false]]) {
    const pivot = new THREE.Group(); pivot.name = 'steer_' + name;
    pivot.position.set(x, VOLGA24_SPEC.tyreRadius, z);
    const w = new THREE.Group(); w.name = 'wheel_' + name;
    for (const part of wheelParts) {
      const m = new THREE.Mesh(part.geo, part.mat);
      if (x < 0) m.scale.x = -1;         // mirror so the hubcap faces out on the left
      w.add(m);
    }
    pivot.add(w);
    car.add(pivot);
    wheels.push({ object: w, pivot, radius: VOLGA24_SPEC.tyreRadius, front });
  }

  car.userData = {
    slug: 'volga-24', variant: taxi ? 'taxi' : 'sedan', color: colorName,
    dims: { length: VOLGA24_SPEC.length, width: VOLGA24_SPEC.width, height: VOLGA24_SPEC.height, wheelbase: VOLGA24_SPEC.wheelbase },
    wheels, guesses: GUESSES,
  };
  return car;
}

// wheel geometry, built once per car (shared by the four wheels), outer face +X
function buildWheel(paint) {
  const w = VOLGA24_SPEC.tyreWidth / 2, R = VOLGA24_SPEC.tyreRadius;
  const tyre = new Builder(), rim = new Builder(), cap = new Builder();
  latheX(tyre.get('t'), [[0.19, -w + 0.01], [0.29, -w], [R, -w + 0.035], [R, w - 0.035], [0.29, w], [0.19, w - 0.01]], 14, 0, 0, 0, 3);
  // painted steel rim, recessed in the tyre
  latheX(rim.get('r'), [[0.0, w - 0.05], [0.15, w - 0.05], [0.19, w - 0.03], [0.192, w - 0.012]], 14, 0, 0, 0);
  // domed chrome hubcap
  latheX(cap.get('c'), [[0.152, w - 0.02], [0.148, w + 0.005], [0.12, w + 0.022], [0.05, w + 0.034], [0.0, w + 0.036]], 14, 0, 0, 0);
  const tyreMat = new THREE.MeshLambertMaterial({ map: flatTexture([46, 46, 48], 0.12, 9), side: THREE.DoubleSide });
  const rimCol = paint[0] + paint[1] + paint[2] < 200 ? [150, 150, 146] : paint;   // dark cars get silver rims (GUESS)
  const rimMat = new THREE.MeshLambertMaterial({ map: flatTexture(rimCol, 0.05, 10), side: THREE.DoubleSide });
  const capMat = new THREE.MeshLambertMaterial({ map: chromeTexture(), side: THREE.DoubleSide });
  return [
    { geo: tyre.get('t').geometry(), mat: tyreMat },
    { geo: rim.get('r').geometry(), mat: rimMat },
    { geo: cap.get('c').geometry(), mat: capMat },
  ];
}

function plateQuad(mb, cx, cy, z, w, h, dir) {
  const n = new THREE.Vector3(0, 0, dir);
  const L = cx - w / 2, R = cx + w / 2;
  // u runs left-to-right as seen by a viewer facing the plate
  const uL = dir < 0 ? 1 : 0, uR = 1 - uL;
  const a = mb.vert(new THREE.Vector3(L, cy, z), n, [uL, 0]), b = mb.vert(new THREE.Vector3(R, cy, z), n, [uR, 0]);
  const c = mb.vert(new THREE.Vector3(R, cy + h, z), n, [uR, 1]), d = mb.vert(new THREE.Vector3(L, cy + h, z), n, [uL, 1]);
  mb.quad(a, b, c, d);
}

// mirror the u of the last 24 vertices (one box) so paired lamps read symmetrically
function mirrorUV(mb) {
  for (let i = mb.u.length - 48; i < mb.u.length; i += 2) mb.u[i] = 1 - mb.u[i];
}

function appendGeometry(mb, g) {
  const ng = g.index ? g.toNonIndexed() : g;
  ng.computeVertexNormals();
  const P = ng.attributes.position, N = ng.attributes.normal;
  for (let i = 0; i < P.count; i += 3) {
    const ids = [0, 1, 2].map((k) => mb.vert(
      new THREE.Vector3(P.getX(i + k), P.getY(i + k), P.getZ(i + k)),
      new THREE.Vector3(N.getX(i + k), N.getY(i + k), N.getZ(i + k)), [0.5, 0.8]));
    mb.tri(ids[0], ids[1], ids[2]);
  }
}
