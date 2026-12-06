// Freedom Monument (Brīvības piemineklis), Brīvības laukums, Rīga. Kārlis Zāle, 1935. As seen in 1994:
// pedestrian plaza (closed to traffic in 1990), honour guard back since 11 Nov 1992.
// Procedural low-poly model for the Colville PS1 look. No external assets: every texture is generated here.
//
// Units: metres, +Y up. Origin: centre of the column / grey granite block at plaza level.
// The group is pre-rotated to the real map: the front (inscription, Milda's face) looks south-west along
// Brīvības bulvāris towards the Old Town. userData.mapPosition gives the placement in the shared map frame.
// Inside the inner group the front is -Z and +X is the north-west side.
//
// Sourced (lv/en Wikipedia, citing Siliņš 1935 and Latvijas Enciklopēdija; plan diagram on Wikimedia Commons;
// footprint and axis from Overture Maps 2026-11-18 building 3f4eedd8 and its parts):
//   42 m total; 19 m travertine column, 2.5 x 3 m at the base, glass line on front and back; 9 m copper Liberty
//   with three gilded stars and a gilded belt; grey granite block 6 x 7.5 x 6 m with four 5.5-6 m groups
//   (Latvija front, Važu rāvēji back, Lāčplēsis and Vaidelotis on the sides); red granite blocks 9.2 x 11 x 3.5
//   and 8.5 x 10 x 3.5 m, the upper one with corner niches holding three-figure groups (Tēvzemes sargi and Darbs
//   at the front, Ģimene and Gara darbinieki at the back) and travertine panels (inscription front, reliefs
//   "1905" and "Cīņa pret bermontiešiem" on the sides); 10-step red granite stair, 1.8 m, at the back between
//   3 m thick parapets with 1.7 x 4.5 m reliefs (Latvju strēlnieki, Latvju tauta - dziedātāja); two more steps
//   make the 28 m round platform with a rectangle at the front for flowers and the honour guard.
// Guessed (see README): which side each side group/relief is on (plan read as an unmirrored top view), every
//   figure pose and costume, relief content, the column taper and cap, Milda's proportions and the star bar,
//   inscription line break, step tread depth, parapet span and height, plaza paving pattern, guard uniform.

import * as THREE from 'three';

export const MAP_CENTER_XY = [305.35, 301.65];   // map frame (x east, y north), centre of the 6 x 7.5 m block
export const FRONT_BEARING_DEG = 229.7;          // front faces this way, ccw from east (south-west)
const ROT_Y = THREE.MathUtils.degToRad(FRONT_BEARING_DEG - 90);   // local -Z -> front bearing

// Heights (y of the top of each stage)
export const H = { plaza: 0.045, step1: 0.2, step2: 0.4, terrace: 2.2, parapet: 2.9, lower: 3.9, upper: 7.4, grey: 13.4, column: 32.4, plinth: 33.0 };

// ---------------------------------------------------------------- rng + textures
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const cl = (v) => Math.max(0, Math.min(255, v | 0));
function noiseGrid(n, seed) {
  const r = rng(seed), g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = r();
  return (x, y) => { // tileable value noise, x,y in grid units
    const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, v = (i, j) => g[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    return (v(x0, y0) * (1 - sx) + v(x0 + 1, y0) * sx) * (1 - sy) + (v(x0, y0 + 1) * (1 - sx) + v(x0 + 1, y0 + 1) * sx) * sy;
  };
}
function dataTex(w, h, seed, fn) {
  const d = new Uint8Array(w * h * 4), r = rng(seed);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = fn(x, y, r), i = (y * w + x) * 4;
    // 15-bit colour, like the shared look
    d[i] = cl(c[0]) & 0xf8; d[i + 1] = cl(c[1]) & 0xf8; d[i + 2] = cl(c[2]) & 0xf8; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapNearestFilter; t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function makeTextures() {
  const T = {};
  // travertine: warm cream, horizontal pore streaks, soot in the lower parts of each tile
  { const n1 = noiseGrid(8, 11), n2 = noiseGrid(16, 12);
    T.travertine = dataTex(64, 64, 1, (x, y, r) => {
      const v = n1(x / 8, y / 8) * 0.6 + n2(x / 4, y / 4) * 0.4;
      let c = mix([214, 202, 172], [236, 226, 200], v);
      if (r() < 0.10 && n2(x / 6, y / 2) > 0.5) c = mix(c, [150, 138, 116], 0.7);        // pores, stretched horizontally
      if ((y % 32) === 31) c = mix(c, [170, 160, 136], 0.6);                               // ashlar joints every ~1 m
      if (((x + (y > 31 ? 16 : 0)) % 48) === 0) c = mix(c, [176, 166, 142], 0.5);
      c = mix(c, [128, 124, 112], 0.22 * n1(x / 5 + 3, y / 16));                          // weathering
      return c; }); }
  // red granite: speckled brown-red
  { const n1 = noiseGrid(8, 21);
    T.redGranite = dataTex(64, 64, 2, (x, y, r) => {
      let c = mix([150, 92, 78], [176, 112, 96], n1(x / 8, y / 8));
      const q = r(); if (q < 0.18) c = mix(c, [88, 60, 58], 0.7); else if (q < 0.28) c = mix(c, [206, 168, 150], 0.6);
      if ((y % 32) === 31 || (x % 64) === 63) c = mix(c, [110, 74, 66], 0.5);
      return c; }); }
  // grey granite (the four big groups and their block)
  { const n1 = noiseGrid(8, 31);
    T.greyGranite = dataTex(64, 64, 3, (x, y, r) => {
      let c = mix([148, 148, 142], [176, 176, 168], n1(x / 8, y / 8));
      const q = r(); if (q < 0.2) c = mix(c, [92, 94, 92], 0.6); else if (q < 0.3) c = mix(c, [212, 210, 200], 0.6);
      return c; }); }
  // copper with green patina, darker runs
  { const n1 = noiseGrid(8, 41), n2 = noiseGrid(16, 42);
    T.copper = dataTex(32, 32, 4, (x, y, r) => {
      let c = mix([92, 150, 132], [128, 182, 160], n1(x / 4, y / 4));
      if (n2(x / 2, y / 8) > 0.7) c = mix(c, [64, 102, 92], 0.5);
      if (r() < 0.05) c = mix(c, [170, 200, 182], 0.5);
      return c; }); }
  T.gold = dataTex(16, 16, 5, (x, y, r) => mix([200, 156, 62], [238, 204, 112], r() * 0.8));
  // plaza paving: 1 m grey granite setts in 4 m tiles, alternating tones, faint snow dust in the joints
  { const n1 = noiseGrid(4, 61);
    T.paving = dataTex(64, 64, 6, (x, y, r) => {
      const cx = x >> 4, cy = y >> 4, tone = ((cx * 7 + cy * 13 + (cx ^ cy)) % 5) / 5;
      let c = mix([150, 150, 144], [184, 182, 172], tone * 0.7 + n1(x / 16, y / 16) * 0.3);
      if ((x & 15) === 0 || (y & 15) === 0) c = mix(c, [196, 198, 198], 0.45);   // frost in the joints
      if (r() < 0.06) c = mix(c, [110, 110, 106], 0.4);
      return c; }); }
  T.plain = dataTex(8, 8, 7, (x, y, r) => [236 + r() * 16, 236 + r() * 16, 236 + r() * 16]);
  return T;
}

// Canvas textures for the inscription and the reliefs (painted shallow relief, lit from the upper left)
function canvasTex(w, h, paint) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); paint(g, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapNearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function travBg(g, w, h, seed) {
  const r = rng(seed); g.fillStyle = '#ddd2b4'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h / 10; i++) { g.fillStyle = r() < 0.5 ? '#c9bc9c' : '#e8dfc6'; g.fillRect((r() * w) | 0, (r() * h) | 0, 1 + (r() * 3 | 0), 1); }
  g.strokeStyle = '#a89c80'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
}
// draw a shape twice: light offset up-left, shadow down-right, then the face. Reads as relief at 240 lines.
function reliefDraw(g, path, face = '#d7cbab') {
  g.save(); g.translate(-1.5, -1.5); g.fillStyle = '#f1ead6'; path(g); g.fill(); g.restore();
  g.save(); g.translate(2, 2); g.fillStyle = '#8a7e66'; path(g); g.fill(); g.restore();
  g.fillStyle = face; path(g); g.fill();
}
// a standing / striding figure in profile or front view, as a closed path. s = scale (px per m)
function figPath(x, y, s, o = {}) {
  return (g) => {
    const h = (o.h || 1.8) * s, w = h * 0.26, lean = (o.lean || 0) * h, stride = (o.stride || 0) * h;
    g.beginPath();
    g.ellipse(x + lean, y - h * 0.93, h * 0.07, h * 0.075, 0, 0, Math.PI * 2);          // head
    g.moveTo(x - w / 2 + lean * 0.8, y - h * 0.83); g.lineTo(x + w / 2 + lean * 0.8, y - h * 0.83);   // shoulders
    g.lineTo(x + w * 0.35 + stride, y); g.lineTo(x + w * 0.05, y); g.lineTo(x, y - h * 0.42);
    g.lineTo(x - w * 0.05, y); g.lineTo(x - w * 0.35 - stride, y); g.closePath();
    if (o.armUp) { g.moveTo(x + w * 0.4 + lean, y - h * 0.8); g.lineTo(x + w * 0.55 + lean * 1.5, y - h * 1.15); g.lineTo(x + w * 0.75 + lean * 1.5, y - h * 1.12); g.lineTo(x + w * 0.55 + lean, y - h * 0.75); g.closePath(); }
    if (o.rifle) { g.moveTo(x + w * 0.3, y - h * 0.3); g.lineTo(x + w * 0.3 + h * 0.5 * (o.rifleDx || 0.35), y - h * 1.15); g.lineTo(x + w * 0.42 + h * 0.5 * (o.rifleDx || 0.35), y - h * 1.15); g.lineTo(x + w * 0.42, y - h * 0.3); g.closePath(); }
    if (o.flag) { g.moveTo(x, y - h * 0.5); g.lineTo(x + 3, y - h * 1.5); g.lineTo(x + h * 0.6, y - h * 1.35); g.lineTo(x + 4, y - h * 1.2); g.lineTo(x + 3, y - h * 0.5); g.closePath(); }
  };
}
function makeCanvasTextures() {
  const C = {};
  C.inscription = canvasTex(256, 128, (g, w, h) => {
    travBg(g, w, h, 71);
    g.fillStyle = '#6f6450'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 34px "Times New Roman", Georgia, serif';
    g.fillText('TĒVZEMEI', w / 2, h * 0.36); g.fillText('UN BRĪVĪBAI', w / 2, h * 0.70);
    g.fillStyle = '#4f4636';
    g.globalAlpha = 0.5; g.fillText('TĒVZEMEI', w / 2 + 1, h * 0.36 + 1); g.fillText('UN BRĪVĪBAI', w / 2 + 1, h * 0.70 + 1); g.globalAlpha = 1;
  });
  // 1905: a crowd with a banner advancing, a fallen figure
  C.r1905 = canvasTex(256, 128, (g, w, h) => {
    travBg(g, w, h, 72); const s = 30, base = h - 10;
    for (let i = 0; i < 9; i++) reliefDraw(g, figPath(20 + i * 26, base - (i % 2) * 4, s, { h: 3.4 - (i % 3) * 0.15, lean: 0.08, stride: 0.12, armUp: i % 3 === 1, flag: i === 4 }));
    reliefDraw(g, (q) => { q.beginPath(); q.ellipse(w * 0.78, base - 6, 36, 7, -0.1, 0, Math.PI * 2); });
  });
  // battle on the Iron Bridge: soldiers with rifles behind the truss
  C.rBridge = canvasTex(256, 128, (g, w, h) => {
    travBg(g, w, h, 73); const s = 30, base = h - 12;
    for (let i = 0; i < 8; i++) reliefDraw(g, figPath(22 + i * 29, base, s, { h: 3.3, lean: -0.1, stride: 0.14, rifle: true, rifleDx: -0.5 }));
    reliefDraw(g, (q) => { q.beginPath(); q.rect(4, base - 4, w - 8, 6); for (let i = 0; i < 9; i++) { q.moveTo(8 + i * 30, base - 4); q.lineTo(26 + i * 30, base - 40); q.lineTo(30 + i * 30, base - 40); q.lineTo(12 + i * 30, base - 4); } q.rect(4, base - 44, w - 8, 5); }, '#cfc3a2');
  });
  // Latvian riflemen marching, rifles shouldered
  C.rRiflemen = canvasTex(256, 96, (g, w, h) => {
    travBg(g, w, h, 74); const s = 30, base = h - 8;
    for (let i = 0; i < 10; i++) reliefDraw(g, figPath(16 + i * 24, base - (i % 2) * 3, s, { h: 2.5, lean: 0.06, stride: 0.12, rifle: true, rifleDx: 0.25 }));
  });
  // the singing nation: figures with raised arms, a kokle player seated
  C.rSingers = canvasTex(256, 96, (g, w, h) => {
    travBg(g, w, h, 75); const s = 30, base = h - 8;
    for (let i = 0; i < 9; i++) reliefDraw(g, figPath(22 + i * 26, base, s, { h: 2.4 + (i % 2) * 0.15, armUp: i % 2 === 0 }));
  });
  return C;
}

// ---------------------------------------------------------------- geometry builder (flat shaded, triplanar UVs)
const V = (x, y, z) => new THREE.Vector3(x, y, z);
class Builder {
  constructor(uvScale = 2) { this.p = []; this.c = []; this.m = new THREE.Matrix4(); this.nm = new THREE.Matrix3(); this.col = [1, 1, 1]; this.s = uvScale; this.uvOverride = null; this.uv = []; }
  with(mat, fn) { const pm = this.m.clone(); this.m = pm.clone().multiply(mat); fn(); this.m = pm; }
  color(c, fn) { const pc = this.col; this.col = c; fn(); this.col = pc; }
  // triangle, flipped if its normal disagrees with the hint direction (local space)
  tri(a, b, c, hint) {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (hint && n.dot(hint) < 0) { const t = b; b = c; c = t; }
    for (const v of [a, b, c]) { const w = v.clone().applyMatrix4(this.m); this.p.push(w.x, w.y, w.z); this.c.push(...this.col); }
  }
  quad(a, b, c, d, hint) { this.tri(a, b, c, hint); this.tri(a, c, d, hint); }
  // convex hull-ish solid from two rings (same count), bottom ring then top ring; hints from the centroid
  loft(bot, top, capB = true, capT = true) {
    const n = bot.length, cen = new THREE.Vector3(); [...bot, ...top].forEach((v) => cen.add(v)); cen.divideScalar(2 * n);
    for (let i = 0; i < n; i++) {
      const a = bot[i], b = bot[(i + 1) % n], c = top[(i + 1) % n], d = top[i];
      const mid = a.clone().add(b).add(c).add(d).multiplyScalar(0.25), hint = mid.sub(cen);
      this.quad(a, b, c, d, hint);
    }
    const capAt = (ring, dir) => { const cc = new THREE.Vector3(); ring.forEach((v) => cc.add(v)); cc.divideScalar(n);
      const up = cc.clone().sub(cen); for (let i = 0; i < n; i++) this.tri(cc, ring[i], ring[(i + 1) % n], up.lengthSq() > 1e-9 ? up : dir); };
    if (capB) capAt(bot, V(0, -1, 0)); if (capT) capAt(top, V(0, 1, 0));
  }
  box(x0, y0, z0, x1, y1, z1) { this.loft([V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1)], [V(x0, y1, z0), V(x1, y1, z0), V(x1, y1, z1), V(x0, y1, z1)]); }
  // tapered box centred on x,z: bottom w0 x d0 at y0, top w1 x d1 at y1
  frustum(x, z, y0, y1, w0, d0, w1, d1, dz1 = 0) {
    const r = (y, w, d, oz) => [V(x - w / 2, y, z - d / 2 + oz), V(x + w / 2, y, z - d / 2 + oz), V(x + w / 2, y, z + d / 2 + oz), V(x - w / 2, y, z + d / 2 + oz)];
    this.loft(r(y0, w0, d0, 0), r(y1, w1, d1, dz1));
  }
  // square beam from p0 to p1, widths w0 -> w1
  beam(p0, p1, w0, w1 = w0, d0 = w0, d1 = w1) {
    const ax = new THREE.Vector3().subVectors(p1, p0); if (ax.lengthSq() < 1e-8) return; ax.normalize();
    const ref = Math.abs(ax.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
    const u = new THREE.Vector3().crossVectors(ax, ref).normalize(), v = new THREE.Vector3().crossVectors(u, ax).normalize();
    const ring = (p, w, d) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => p.clone().addScaledVector(u, a * w / 2).addScaledVector(v, b * d / 2));
    this.loft(ring(p0, w0, d0), ring(p1, w1, d1));
  }
  // lathe: profile [[r, y], ...] bottom to top, seg sides, optional x/z scale
  lathe(cx, cz, prof, seg = 8, sx = 1, sz = 1, a0 = Math.PI / seg) {
    const ring = (r, y) => { const out = []; for (let i = 0; i < seg; i++) { const a = a0 + (i / seg) * Math.PI * 2; out.push(V(cx + Math.cos(a) * r * sx, y, cz + Math.sin(a) * r * sz)); } return out; };
    for (let k = 0; k + 1 < prof.length; k++) {
      const A = ring(prof[k][0], prof[k][1]), B = ring(prof[k + 1][0], prof[k + 1][1]);
      for (let i = 0; i < seg; i++) {
        const j = (i + 1) % seg, mid = A[i].clone().add(A[j]).add(B[i]).add(B[j]).multiplyScalar(0.25);
        const hint = V(mid.x - cx, (prof[k][0] - prof[k + 1][0]) * 0.5, mid.z - cz);
        if (prof[k][0] > 1e-4 || prof[k + 1][0] > 1e-4) this.quad(A[i], A[j], B[j], B[i], hint);
      }
    }
    const f = prof[0], l = prof[prof.length - 1];
    if (f[0] > 1e-4) { const R = ring(f[0], f[1]), c = V(cx, f[1], cz); for (let i = 0; i < seg; i++) this.tri(c, R[i], R[(i + 1) % seg], V(0, -1, 0)); }
    if (l[0] > 1e-4) { const R = ring(l[0], l[1]), c = V(cx, l[1], cz); for (let i = 0; i < seg; i++) this.tri(c, R[i], R[(i + 1) % seg], V(0, 1, 0)); }
  }
  // vertical prism from a polygon [[x,z],...] (any winding, may be concave), y0..y1
  prism(pts, y0, y1, capB = true) {
    let area = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const sgn = area > 0 ? 1 : -1;   // in (x,z): area>0 means counter-clockwise with z down-screen... we just use it for outward normals
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dz = b[1] - a[1];
      const out = V(dz * sgn, 0, -dx * sgn);
      this.quad(V(a[0], y0, a[1]), V(b[0], y0, b[1]), V(b[0], y1, b[1]), V(a[0], y1, a[1]), out);
    }
    const v2 = pts.map((p) => new THREE.Vector2(p[0], p[1])), tris = THREE.ShapeUtils.triangulateShape(v2, []);
    tris.forEach(([i, j, k]) => {
      this.tri(V(pts[i][0], y1, pts[i][1]), V(pts[j][0], y1, pts[j][1]), V(pts[k][0], y1, pts[k][1]), V(0, 1, 0));
      if (capB) this.tri(V(pts[i][0], y0, pts[i][1]), V(pts[j][0], y0, pts[j][1]), V(pts[k][0], y0, pts[k][1]), V(0, -1, 0));
    });
  }
  // flat shaded geometry with triplanar world-scale UVs (or explicit UVs when given)
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.p.length / 3;
    const pos = new Float32Array(this.p), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), s = this.s;
    for (let t = 0; t < n; t += 3) {
      const a = V(pos[t * 3], pos[t * 3 + 1], pos[t * 3 + 2]), b = V(pos[t * 3 + 3], pos[t * 3 + 4], pos[t * 3 + 5]), c = V(pos[t * 3 + 6], pos[t * 3 + 7], pos[t * 3 + 8]);
      const nn = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
      const ax = Math.abs(nn.x), ay = Math.abs(nn.y), az = Math.abs(nn.z);
      for (let k = 0; k < 3; k++) {
        const i = t + k, x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
        nor[i * 3] = nn.x; nor[i * 3 + 1] = nn.y; nor[i * 3 + 2] = nn.z;
        if (this.uv.length) { uv[i * 2] = this.uv[i * 2]; uv[i * 2 + 1] = this.uv[i * 2 + 1]; }
        else if (ay >= ax && ay >= az) { uv[i * 2] = x / s; uv[i * 2 + 1] = z / s; }
        else if (ax >= az) { uv[i * 2] = z / s; uv[i * 2 + 1] = y / s; }
        else { uv[i * 2] = x / s; uv[i * 2 + 1] = y / s; }
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    g.computeBoundingSphere();
    return g;
  }
}
const rotY = (a) => new THREE.Matrix4().makeRotationY(a);
const at = (x, y, z, a = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), a), V(s, s, s));

// ---------------------------------------------------------------- figures
// A low-poly human, feet at the origin, facing -Z, height h. Arms: [pitch, spread, elbow] in radians
// (pitch 0 = hanging, PI/2 = forward, PI = straight up; spread swings outward; elbow bends the forearm further).
function figure(b, o = {}) {
  const h = o.h || 1.8, kneel = !!o.kneel, robe = !!o.robe, k = kneel ? 0.27 : 0;
  const hip = h * (0.5 - k), sh = h * (0.82 - k), sw = h * (o.broad ? 0.3 : 0.26), hw = h * 0.18, d = h * 0.13;
  if (kneel) {
    // left knee down (shin along the ground behind), right foot forward (thigh horizontal)
    b.beam(V(-hw * 0.3, 0.04 * h, h * 0.02), V(-hw * 0.3, 0.04 * h, h * 0.26), 0.08 * h, 0.07 * h, 0.08 * h, 0.06 * h);
    b.beam(V(-hw * 0.3, 0.04 * h, h * 0.02), V(-hw * 0.3, hip, 0), 0.09 * h, 0.1 * h);
    b.beam(V(hw * 0.3, hip, 0), V(hw * 0.3, hip * 0.95, -h * 0.22), 0.1 * h, 0.09 * h);
    b.beam(V(hw * 0.3, hip * 0.95, -h * 0.22), V(hw * 0.3, 0, -h * 0.24), 0.08 * h, 0.07 * h);
  } else if (robe) {
    b.frustum(0, 0, 0, hip + h * 0.04, h * (o.wideRobe || 0.26), h * 0.18, hw * 1.05, d);
  } else {
    const st = (o.stride || 0) * h;
    b.beam(V(-hw * 0.28, 0, st * 0.5), V(-hw * 0.28, hip, 0), 0.075 * h, 0.095 * h);
    b.beam(V(hw * 0.28, 0, -st * 0.5), V(hw * 0.28, hip, 0), 0.075 * h, 0.095 * h);
  }
  // torso (with optional coat skirt), neck, head
  b.frustum(0, 0, hip, sh, hw, d, sw, d * 1.1);
  if (o.coat) b.frustum(0, 0, hip - h * 0.2, hip + h * 0.05, hw * 1.25, d * 1.3, hw * 1.05, d * 1.05);
  b.frustum(0, 0, sh, sh + h * 0.05, h * 0.07, h * 0.07, h * 0.065, h * 0.065);
  const hy = sh + h * 0.04, tilt = o.headTilt || 0;
  b.with(new THREE.Matrix4().makeTranslation(0, hy, 0).multiply(new THREE.Matrix4().makeRotationX(tilt)), () => {
    b.lathe(0, 0, [[0.045 * h, 0], [0.06 * h, 0.04 * h], [0.06 * h, 0.1 * h], [0.04 * h, 0.13 * h], [0.0, 0.135 * h]], 6, 0.95, 1.1);
    if (o.cap) b.lathe(0, 0, [[0.07 * h, 0.1 * h], [0.068 * h, 0.15 * h], [0.0, 0.16 * h]], 6);
    if (o.helmet) b.lathe(0, 0, [[0.075 * h, 0.08 * h], [0.07 * h, 0.13 * h], [0.03 * h, 0.165 * h], [0.0, 0.17 * h]], 6);
  });
  // arms
  const arm = (side, a) => {
    if (!a) a = [0.1, 0.12, 0.1];
    const [pitch, spread, elbow] = a;
    const s0 = V(side * sw * 0.45, sh - h * 0.03, 0);
    const dir = (p, sp) => V(side * Math.sin(sp) * Math.cos(p) * 0.0 + side * Math.sin(sp), -Math.cos(p), -Math.sin(p)).normalize();
    const e = s0.clone().addScaledVector(dir(pitch, spread), h * 0.19), w = e.clone().addScaledVector(dir(pitch + elbow, spread * 0.6), h * 0.18);
    b.beam(s0, e, 0.075 * h, 0.065 * h); b.beam(e, w, 0.062 * h, 0.05 * h);
    return w;
  };
  const L = arm(-1, o.armL), R = arm(1, o.armR);
  if (o.cape) b.frustum(0, h * 0.06, h * 0.15, sh + h * 0.01, sw * 1.15, d * 0.4, sw * 0.95, d * 0.3);
  // props held in the right hand (or both)
  const P = o.prop;
  if (P === 'sword-down') b.beam(R.clone().add(V(0, 0.02 * h, 0)), V(R.x, 0.02, R.z - 0.05 * h), 0.03 * h, 0.012 * h);
  if (P === 'sword-up') b.beam(R, R.clone().add(V(0, 0.5 * h, -0.05 * h)), 0.03 * h, 0.012 * h);
  if (P === 'staff') b.beam(V(R.x, 0, R.z), V(R.x, h * 1.05, R.z), 0.03 * h);
  if (P === 'crook') { b.beam(V(R.x, 0, R.z), V(R.x, h * 1.0, R.z), 0.03 * h); b.beam(V(R.x, h, R.z), V(R.x + 0.08 * h, h * 1.06, R.z), 0.026 * h); }   // hook a little thinner than the staff: its sides are not in the staff's planes
  if (P === 'scythe') { b.beam(V(R.x, 0, R.z), V(R.x, h * 1.1, R.z), 0.028 * h); b.beam(V(R.x, h * 1.08, R.z), V(R.x - 0.3 * h, h * 1.0, R.z - 0.02 * h), 0.05 * h, 0.015 * h, 0.012 * h, 0.01 * h); }
  if (P === 'rifle') b.beam(V(R.x, 0.02, R.z), V(R.x + 0.02 * h, h * 0.75, R.z + 0.02 * h), 0.035 * h);
  if (P === 'oar') b.beam(V(R.x, 0, R.z), V(R.x - 0.05 * h, h * 1.0, R.z), 0.03 * h, 0.03 * h, 0.03 * h, 0.08 * h);
  if (P === 'hammer') { b.beam(R, R.clone().add(V(0, 0.25 * h, 0)), 0.025 * h); b.box(R.x - 0.05 * h, R.y + 0.22 * h, R.z - 0.03 * h, R.x + 0.05 * h, R.y + 0.29 * h, R.z + 0.03 * h); }
  if (P === 'book') b.box(L.x - 0.06 * h, L.y - 0.02 * h, L.z - 0.06 * h, L.x + 0.06 * h, L.y + 0.1 * h, L.z + 0.02 * h);
  if (P === 'kokle') b.with(at(0, hip + 0.04 * h, -d * 0.9, 0), () => b.frustum(0, 0, 0, 0.08 * h, 0.34 * h, 0.12 * h, 0.2 * h, 0.1 * h));
  if (P === 'chains') { b.beam(L, R, 0.035 * h); }
  return { L, R };
}
// A group of figures; each item: [x, z, angle, opts]; placed by matrix m
function group(b, m, figs) { b.with(m, () => figs.forEach(([x, z, a, o]) => b.with(at(x, 0, z, a || 0), () => figure(b, o)))); }

// ---------------------------------------------------------------- the monument
function shapeUnion(r, cz, hx, zFront, seg = 48) {
  // circle (centre 0,cz, radius r) joined with the front rectangle |x|<=hx, z>=zFront; outline in (x,z)
  const zc = cz - Math.sqrt(r * r - hx * hx), a0 = Math.atan2(zc - cz, hx), pts = [[-hx, zFront], [hx, zFront], [hx, zc]];
  const a1 = Math.atan2(zc - cz, -hx) + Math.PI * 2;   // sweep from the +x join round the back to the -x join
  for (let i = 1; i < seg; i++) { const a = a0 + (a1 - a0) * (i / seg); pts.push([Math.cos(a) * r, cz + Math.sin(a) * r]); }
  pts.push([-hx, zc]);
  return pts;
}
function ringSector(r0, r1, cz, aMid, span, seg) {
  const pts = [];
  for (let i = 0; i <= seg; i++) { const a = aMid - span / 2 + span * (i / seg); pts.push([Math.cos(a) * r1, cz + Math.sin(a) * r1]); }
  for (let i = seg; i >= 0; i--) { const a = aMid - span / 2 + span * (i / seg); pts.push([Math.cos(a) * r0, cz + Math.sin(a) * r0]); }
  return pts;
}

function buildMonument(B, opts) {
  const CZ = 9.25;                                   // centre of the round platform, behind the block (Overture)
  // --- platform: two steps, circle + front rectangle (sourced shape, 28 m)
  B.red.prism(shapeUnion(14.2, CZ, 7.5, -10.65), 0, H.step1);
  B.red.prism(shapeUnion(13.8, CZ, 7.1, -10.25), H.step1, H.step2, false);
  // --- ten-step round stair up to the terrace behind the monument (red granite); tread 0.5 m is a guess
  for (let k = 0; k < 10; k++) B.red.lathe(0, CZ, [[13.4 - 0.5 * k, H.step2 - 0.01], [13.4 - 0.5 * k, H.step2 + 0.18 * (k + 1)]], 48, 1, 1, 0);
  // --- parapets with reliefs either side of the stair (span and height guessed)
  const pr0 = 9.0, pr1 = 12.1, span = 1.55;
  for (const side of [1, -1]) {
    const aMid = side > 0 ? 0.08 : Math.PI - 0.08;
    B.trav.prism(ringSector(pr0, pr1, CZ, aMid, span, 10), H.step2, H.parapet, false);
    B.red.prism(ringSector(pr0 - 0.08, pr1 + 0.08, CZ, aMid, span + 0.02, 10), H.parapet, H.parapet + 0.12, false);   // coping
    // relief on the outer face: 4.5 m wide, 1.7 m high, 6 cm proud
    const rr = pr1 + 0.06, half = 4.5 / 2 / rr, y0 = 1.08, y1 = 2.78, segs = 6;
    const R = side > 0 ? B.rRiflemen : B.rSingers;
    for (let i = 0; i < segs; i++) {
      const a = aMid - half + (2 * half) * (i / segs), a2 = aMid - half + (2 * half) * ((i + 1) / segs);
      const p = (aa, y) => V(Math.cos(aa) * rr, y, CZ + Math.sin(aa) * rr), out = V(Math.cos((a + a2) / 2), 0, Math.sin((a + a2) / 2));
      let u0 = i / segs, u1 = (i + 1) / segs; if (side > 0) { u0 = 1 - u0; u1 = 1 - u1; }
      R.quadUV(p(a, y0), p(a2, y0), p(a2, y1), p(a, y1), [u0, 0, u1, 0, u1, 1, u0, 1], out);
    }
  }
  // --- lower red granite block 9.2 x 11 x 3.5 (sourced), with a small plinth course
  B.red.box(-4.75, H.step2, -5.65, 4.75, H.step2 + 0.3, 5.65);
  B.red.box(-4.6, H.step2 + 0.3, -5.5, 4.6, H.lower, 5.5);
  // --- upper block 8.5 x 10 x 3.5 with round corner niches (red granite core, travertine panels)
  const ux = 4.25, uz = 5.0, nr = 1.35, ub = [];
  const corner = (cx, cz, a0) => { for (let i = 0; i <= 6; i++) { const a = a0 - (i / 6) * Math.PI / 2; ub.push([cx + Math.cos(a) * nr, cz + Math.sin(a) * nr]); } };
  // walk the outline: corners at (+ux,-uz), (+ux,+uz), (-ux,+uz), (-ux,-uz); each niche is a concave quarter circle
  corner(ux, -uz, Math.PI);                 // from (ux - nr, -uz) to (ux, -uz + nr)
  corner(ux, uz, Math.PI * 1.5);            // (ux, uz - nr) to (ux - nr, uz)
  corner(-ux, uz, 0);                       // (-ux + nr, uz) to (-ux, uz - nr)
  corner(-ux, -uz, Math.PI / 2);            // (-ux, -uz + nr) to (-ux + nr, -uz)
  B.red.prism(ub, H.lower, H.upper - 0.25, false);
  B.red.box(-ux - 0.12, H.upper - 0.25, -uz - 0.12, ux + 0.12, H.upper, uz + 0.12);   // cornice slab
  // niche floors
  for (const [sx, sz] of [[1, -1], [1, 1], [-1, 1], [-1, -1]]) B.red.box(Math.min(sx * ux, sx * (ux - nr)), H.lower, Math.min(sz * uz, sz * (uz - nr)), Math.max(sx * ux, sx * (ux - nr)), H.lower + 0.08, Math.max(sz * uz, sz * (uz - nr)));
  // travertine panels between the niches (6 cm proud), the front one inscribed, side ones with reliefs
  const pz = uz + 0.06, px = ux + 0.06, py0 = H.lower + 0.35, py1 = H.upper - 0.45;
  B.inscr.quadUV(V(-ux + nr + 0.15, py0, -pz), V(ux - nr - 0.15, py0, -pz), V(ux - nr - 0.15, py1, -pz), V(-ux + nr + 0.15, py1, -pz), [1, 0, 0, 0, 0, 1, 1, 1], V(0, 0, -1));
  B.trav.box(-ux + nr + 0.2, py0, uz - 0.02, ux - nr - 0.2, py1, pz);                           // back panel
  B.r1905.quadUV(V(px, py0, -uz + nr + 0.15), V(px, py0, uz - nr - 0.15), V(px, py1, uz - nr - 0.15), V(px, py1, -uz + nr + 0.15), [0, 0, 1, 0, 1, 1, 0, 1], V(1, 0, 0));
  B.rBridge.quadUV(V(-px, py0, uz - nr - 0.15), V(-px, py0, -uz + nr + 0.15), V(-px, py1, -uz + nr + 0.15), V(-px, py1, uz - nr - 0.15), [0, 0, 1, 0, 1, 1, 0, 1], V(-1, 0, 0));
  // frames round the panels (travertine, 10 cm proud) so the painted panels sit in a border
  for (const s of [-1, 1]) {
    B.trav.box(-ux + nr + 0.05, py0 - 0.12, s * uz - 0.02, ux - nr - 0.05, py0, s * uz + s * 0.1);
    B.trav.box(-ux + nr + 0.05, py1, s * uz - 0.02, ux - nr - 0.05, py1 + 0.12, s * uz + s * 0.1);
    B.trav.box(s * ux - 0.02, py0 - 0.12, -uz + nr + 0.05, s * ux + s * 0.1, py0, uz - nr - 0.05);
    B.trav.box(s * ux - 0.02, py1, -uz + nr + 0.05, s * ux + s * 0.1, py1 + 0.12, uz - nr - 0.05);
  }
  // --- grey granite block 6 x 7.5 x 6 (sourced)
  B.grey.box(-3.0, H.upper, -3.75, 3.0, H.grey - 0.3, 3.75);
  B.grey.box(-3.15, H.grey - 0.3, -3.9, 3.15, H.grey, 3.9);
  // --- travertine column, 19 m, 2.5 x 3 at the base; taper and cap are guesses
  B.trav.frustum(0, 0, H.grey, H.column - 0.5, 2.5, 3.0, 1.9, 2.3);
  B.trav.frustum(0, 0, H.column - 0.5, H.column, 2.05, 2.45, 2.05, 2.45);
  // glass line along the middle of the front and back (dark, 7 cm proud)
  for (const s of [-1, 1]) {
    const q = (y) => (3.0 + (2.3 - 3.0) * ((y - H.grey) / (H.column - 0.5 - H.grey))) / 2 + 0.07;
    B.glass.quad(V(-0.18, H.grey + 0.4, s * q(H.grey + 0.4)), V(0.18, H.grey + 0.4, s * q(H.grey + 0.4)), V(0.16, H.column - 0.9, s * q(H.column - 0.9)), V(-0.16, H.column - 0.9, s * q(H.column - 0.9)), V(0, 0, s));
  }
  // --- Liberty ("Milda"), copper, 9 m with the stars; gilded belt and stars
  milda(B);
  // --- sculpture groups on the grey block (5.5-6 m, grey granite), standing on the upper block's top
  const gy = H.upper;
  // Latvija (front): a tall woman in a cloak between two kneeling figures (composition guessed)
  group(B.grey, at(0, gy, -3.75 - 0.75, 0), [[0, 0, 0, { h: 5.6, robe: true, cape: true, armL: [0.5, 0.2, 0.6], armR: [0.5, 0.2, 0.6] }],
    [-1.75, -0.2, 0.25, { h: 4.6, kneel: true, armL: [1.0, 0.2, 0.4], armR: [0.4, 0.1, 0.3] }], [1.75, -0.2, -0.25, { h: 4.6, kneel: true, robe: false, armL: [0.4, 0.1, 0.3], armR: [1.0, 0.2, 0.4] }]]);
  // Važu rāvēji (back): three chained men straining (sourced subject, poses guessed)
  group(B.grey, at(0, gy, 3.75 + 0.75, Math.PI), [[0, 0, 0, { h: 5.7, broad: true, armL: [1.6, 0.9, 0.3], armR: [1.6, 0.9, 0.3], prop: 'chains' }],
    [-1.8, 0.1, 0.3, { h: 4.4, kneel: true, broad: true, armL: [2.3, 0.4, 0.2], armR: [2.6, 0.4, 0.2], headTilt: -0.3 }], [1.8, 0.1, -0.3, { h: 4.4, kneel: true, broad: true, armL: [2.6, 0.4, 0.2], armR: [2.3, 0.4, 0.2], headTilt: -0.3 }]]);
  // Lāčplēsis (north-west side, guess): the bear-slayer with a raised sword over a fallen foe
  group(B.grey, at(3.0 + 0.75, gy, 0, -Math.PI / 2), [[0, -0.1, 0, { h: 5.8, broad: true, stride: 0.12, armR: [2.7, 0.2, 0.1], armL: [0.6, 0.3, 0.6], prop: 'sword-up', cape: true }],
    [-1.6, 0.2, 0.6, { h: 3.6, kneel: true, headTilt: 0.4, armL: [0.3, 0.3, 0.2], armR: [0.3, 0.3, 0.2] }], [1.7, 0.2, -0.4, { h: 4.0, kneel: true, armL: [1.2, 0.2, 0.3], armR: [0.6, 0.2, 0.2] }]]);
  // Vaidelotis (south-east side, guess): the priest with a kokle, a youth with his sword point in the ground, a horse skull
  group(B.grey, at(-3.0 - 0.75, gy, 0, Math.PI / 2), [[0.6, 0, 0, { h: 5.8, robe: true, wideRobe: 0.3, armL: [0.9, 0.2, 0.6], armR: [0.9, 0.2, 0.6], prop: 'kokle' }],
    [-1.5, 0.1, 0.2, { h: 5.2, armR: [0.3, 0.15, 0.0], armL: [0.2, 0.1, 0.1], prop: 'sword-down' }]]);
  B.grey.with(at(-3.0 - 0.7, gy, 1.9, Math.PI / 2), () => B.grey.lathe(0, 0, [[0.2, 0], [0.32, 0.25], [0.18, 0.55], [0.0, 0.6]], 5, 1, 1.8));
  // --- corner niche groups, three figures each (~3 m, travertine), facing out at 45 degrees
  const cg = (sx, sz, figs) => group(B.trav, at(sx * (ux - 0.3), H.lower + 0.08, sz * (uz - 0.3), Math.atan2(-sx, -sz)), figs);
  // front, south-east corner: Tēvzemes sargi, an ancient warrior between two kneeling modern soldiers
  cg(-1, -1, [[0, 0, 0, { h: 3.0, cape: true, helmet: true, armR: [0.2, 0.15, 0], prop: 'sword-down' }],
    [-0.75, -0.1, 0.3, { h: 2.6, kneel: true, helmet: true, prop: 'rifle', armR: [0.3, 0.1, 0.2] }], [0.75, -0.1, -0.3, { h: 2.6, kneel: true, helmet: true, prop: 'rifle', armR: [0.3, 0.1, 0.2] }]]);
  // front, north-west corner: Darbs, fisherman, farmer with scythe in the middle, craftsman
  cg(1, -1, [[0, 0, 0, { h: 3.1, broad: true, armR: [0.2, 0.15, 0], prop: 'scythe' }],
    [-0.8, 0.05, 0.25, { h: 2.8, coat: true, armR: [0.2, 0.15, 0], prop: 'oar' }], [0.8, 0.05, -0.25, { h: 2.8, armR: [0.4, 0.15, 0.3], prop: 'hammer' }]]);
  // back, north-west corner: Gara darbinieki, priest with a crooked staff between a scientist and a writer
  cg(1, 1, [[0, 0, 0, { h: 3.1, robe: true, armR: [0.3, 0.15, 0.2], prop: 'crook' }],
    [-0.8, 0.05, 0.25, { h: 2.8, coat: true, armL: [0.9, 0.1, 0.6], prop: 'book' }], [0.8, 0.05, -0.25, { h: 2.8, coat: true, armL: [0.9, 0.1, 0.6], prop: 'book' }]]);
  // back, south-east corner: Ģimene, a mother between her two children
  cg(-1, 1, [[0, 0, 0, { h: 3.0, robe: true, armL: [0.5, 0.5, 0.3], armR: [0.5, 0.5, 0.3] }],
    [-0.65, -0.1, 0.2, { h: 1.7, armR: [0.8, 0.0, 0.3] }], [0.65, -0.1, -0.2, { h: 2.0, armL: [0.8, 0.0, 0.3] }]]);
}

function milda(B) {
  const y0 = H.column, c = B.copper, g = B.gold;
  c.lathe(0, 0, [[0.85, y0], [0.85, y0 + 0.6], [0.0, y0 + 0.6]], 8);                         // round plinth (guess)
  const f = y0 + 0.6, h = 6.9;                                                                // figure to the crown of the head
  // long dress falling straight, slightly wider at the hem, deep front-back
  c.lathe(0, 0, [[0.62, f], [0.6, f + h * 0.15], [0.5, f + h * 0.45], [0.42, f + h * 0.56], [0.5, f + h * 0.7], [0.55, f + h * 0.8], [0.2, f + h * 0.86], [0, f + h * 0.86]], 8, 1, 0.75);
  g.lathe(0, 0, [[0.45, f + h * 0.55], [0.46, f + h * 0.6], [0.0, f + h * 0.6]], 8, 1, 0.76);        // gilded belt, slightly proud
  c.frustum(0, 0, f + h * 0.84, f + h * 0.88, 0.22, 0.22, 0.2, 0.2);                           // neck
  c.lathe(0, 0, [[0.18, f + h * 0.87], [0.25, f + h * 0.9], [0.24, f + h * 0.96], [0.15, f + h], [0, f + h * 1.01]], 6, 0.95, 1.1);  // head, hair up
  // arms raised forward and up, bent, hands meeting under the star bar
  const sh = f + h * 0.8, hand = V(0, f + h * 1.12, -0.85);
  for (const s of [-1, 1]) {
    const S = V(s * 0.5, sh, 0), E = V(s * 0.55, sh + 0.75, -0.55);
    c.beam(S, E, 0.26, 0.22); c.beam(E, hand.clone().add(V(s * 0.22, 0, 0)), 0.22, 0.17);
  }
  // star bar: a shallow arc carrying three five-point stars (gilded), facing the front
  const stars = [[-1.2, 0.3], [0, 0.6], [1.2, 0.3]], by = hand.y + 0.15;
  g.beam(V(-1.25, by + 0.2, hand.z), V(0, by + 0.32, hand.z), 0.13, 0.13); g.beam(V(0, by + 0.32, hand.z), V(1.25, by + 0.2, hand.z), 0.13, 0.13);
  for (const [sx, sy] of stars) star(g, sx, by + sy + 0.45, hand.z, 0.6, 0.13);
}
function star(b, x, y, z, R, t) {
  const pts = []; for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? R * 0.42 : R; pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); }
  const c = V(x, y, z);
  for (let i = 0; i < 10; i++) {
    const a = pts[i], n = pts[(i + 1) % 10];
    b.tri(V(x, y, z - t), V(a[0], a[1], z - t * 0.3), V(n[0], n[1], z - t * 0.3), V(0, 0, -1));       // front, faceted
    b.tri(V(x, y, z + t), V(a[0], a[1], z + t * 0.3), V(n[0], n[1], z + t * 0.3), V(0, 0, 1));
    const mid = V((a[0] + n[0]) / 2 - x, (a[1] + n[1]) / 2 - y, 0);
    b.quad(V(a[0], a[1], z - t * 0.3), V(n[0], n[1], z - t * 0.3), V(n[0], n[1], z + t * 0.3), V(a[0], a[1], z + t * 0.3), mid);
  }
  void c;
}

// ---------------------------------------------------------------- plaza, guard, flowers
// Brīvības laukums pedestrian area (Overture land_use), in the monument's local frame
const PLAZA = [[3.59, 35.7], [9.22, 33.68], [8.88, 39.61], [8.72, 43.29], [15.87, 43.38], [21.55, 43.42], [21.74, 41.02], [24.06, 18.08], [24.53, 5.35], [23.54, -4.95], [21.98, -11.89], [18.45, -21.61], [13.89, -38.59], [12.69, -44.79], [11.56, -50.91], [11.43, -82.92], [11.54, -90.36], [12.08, -133.95], [12.94, -134.95], [14.14, -136.62], [17.22, -137.79], [-0.41, -141.72], [-14.1, -144.41], [-11.74, -141.94], [-11.09, -140.4], [-9.73, -137.09], [-9.14, -131.3], [-9.56, -92.52], [-9.61, -83.3], [-9.9, -55.66], [-9.93, -49.2], [-10.23, -48.16], [-12.39, -40.04], [-13.84, -33.56], [-22.6, -9.88], [-24.58, 3.87], [-24.48, 18.99], [-23.32, 37.67], [-25.04, 40.44], [-15.62, 41.5], [-9.3, 42.3], [-9.2, 38.55], [-8.97, 33.11], [-3.64, 35.67]];

function buildPlaza(b) {
  // a single paved surface 4.5 cm above the ground: above the city's asphalt (3 cm), below its footways (10 cm)
  const v2 = PLAZA.map((p) => new THREE.Vector2(p[0], p[1]));
  THREE.ShapeUtils.triangulateShape(v2, []).forEach(([i, j, k]) => b.tri(V(PLAZA[i][0], H.plaza, PLAZA[i][1]), V(PLAZA[j][0], H.plaza, PLAZA[j][1]), V(PLAZA[k][0], H.plaza, PLAZA[k][1]), V(0, 1, 0)));
}

// honour guard: two soldiers at the front corners of the flower rectangle, facing out (uniform guessed)
function buildGuard(b) {
  const coat = [0.42, 0.45, 0.36], boot = [0.16, 0.15, 0.14], skin = [0.86, 0.7, 0.6], belt = [0.85, 0.82, 0.74];
  for (const s of [-1, 1]) {
    b.with(at(s * 2.6, H.step2, -8.6, 0), () => {
      b.color(coat, () => figure(b, { h: 1.88, coat: true, armR: [0.05, 0.1, 0.05], armL: [0.05, 0.1, 0.05] }));
      b.color(boot, () => { b.box(-0.17, 0, -0.12, -0.05, 0.42, 0.1); b.box(0.05, 0, -0.12, 0.17, 0.42, 0.1); });
      b.color(skin, () => b.box(-0.09, 1.6, -0.14, 0.09, 1.72, -0.06));
      b.color(boot, () => b.lathe(0, 0, [[0.13, 1.8], [0.15, 1.86], [0.0, 1.9]], 6));   // peaked cap crown, dark
      b.color(belt, () => b.box(-0.2, 0.98, -0.14, 0.2, 1.03, 0.14));
      b.color(boot, () => b.beam(V(s * 0.27, 0.05, -0.08), V(s * 0.27, 1.55, -0.12), 0.06, 0.04));   // rifle at the order (guess)
    });
  }
}
// flowers and wreaths laid at the foot of the inscription panel
function buildFlowers(b) {
  const r = rng(1918), cols = [[0.78, 0.16, 0.14], [0.95, 0.93, 0.88], [0.78, 0.16, 0.14], [0.92, 0.78, 0.3], [0.62, 0.15, 0.2]];
  for (let i = 0; i < 26; i++) {
    const x = (r() - 0.5) * 6.2, z = -5.75 - r() * 1.1, c = cols[(r() * cols.length) | 0];
    b.color([0.28, 0.4, 0.26], () => b.beam(V(x, H.step2, z), V(x + (r() - 0.5) * 0.3, H.step2 + 0.07, z - 0.35), 0.05, 0.05));
    b.color(c, () => b.lathe(x + (r() - 0.5) * 0.3, z - 0.38, [[0.08, H.step2 + 0.03], [0.13, H.step2 + 0.1], [0.0, H.step2 + 0.16]], 5));
  }
  // two wreaths leaning on the block (spruce green, red-white-red ribbon)
  for (const s of [-1, 1]) b.with(new THREE.Matrix4().makeTranslation(s * 1.4, H.step2 + 0.62, -5.95).multiply(new THREE.Matrix4().makeRotationX(-0.25)), () => {
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, a2 = (i + 1) / 10 * Math.PI * 2;
      b.color([0.2, 0.32, 0.22], () => b.beam(V(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0), V(Math.cos(a2) * 0.5, Math.sin(a2) * 0.5, 0), 0.16, 0.16)); }
    b.color([0.6, 0.12, 0.14], () => b.beam(V(-0.08, -0.3, -0.1), V(-0.12, -0.62, -0.1), 0.09, 0.09, 0.02, 0.02));
    b.color([0.95, 0.94, 0.9], () => b.beam(V(0.0, -0.3, -0.11), V(0.0, -0.62, -0.11), 0.03, 0.03, 0.02, 0.02));
    b.color([0.6, 0.12, 0.14], () => b.beam(V(0.08, -0.3, -0.1), V(0.12, -0.62, -0.1), 0.09, 0.09, 0.02, 0.02));
  });
}

// ---------------------------------------------------------------- assembly
export function getMaterials(T = makeTextures(), C = makeCanvasTextures()) {
  const lam = (map, extra = {}) => new THREE.MeshLambertMaterial(Object.assign({ map, vertexColors: true }, extra));
  const flat = (tex) => new THREE.MeshLambertMaterial({ map: tex || T.travertine });
  return {
    trav: lam(T.travertine), red: lam(T.redGranite), grey: lam(T.greyGranite), copper: lam(T.copper), gold: lam(T.gold),
    paving: lam(T.paving), people: lam(T.plain), glass: new THREE.MeshLambertMaterial({ color: 0x3c4a52 }),
    inscr: flat(C.inscription), r1905: flat(C.r1905), rBridge: flat(C.rBridge), rRiflemen: flat(C.rRiflemen), rSingers: flat(C.rSingers),
  };
}

// UV-mapped quads for the painted panels
class PanelBuilder {
  constructor() { this.p = []; this.uv = []; this.n = []; }
  quadUV(a, b, c, d, uv, out) {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    let A = [a, b, c, d], U = [[uv[0], uv[1]], [uv[2], uv[3]], [uv[4], uv[5]], [uv[6], uv[7]]];
    if (n.dot(out) < 0) { A = [a, d, c, b]; U = [U[0], U[3], U[2], U[1]]; }
    const nn = out.clone().normalize();
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) for (const q of [i, j, k]) { this.p.push(A[q].x, A[q].y, A[q].z); this.uv.push(...U[q]); this.n.push(nn.x, nn.y, nn.z); }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere(); return g;
  }
}

/**
 * createFreedomMonument(opts)
 *   opts.plaza  (default true)  paved Brīvības laukums from the map (pedestrian since 1990)
 *   opts.guard  (default true)  the honour guard pair (renewed 11 Nov 1992; on duty in daytime above -10 C)
 *   opts.flowers (default true) flowers and two wreaths at the foot
 * Returns a THREE.Group, pre-rotated to the map; userData.mapPosition = [x, 0, z] in the shared three.js frame.
 */
export function createFreedomMonument(opts = {}) {
  const o = Object.assign({ plaza: true, guard: true, flowers: true }, opts);
  const M = getMaterials();
  const B = {
    trav: new Builder(2), red: new Builder(1.6), grey: new Builder(1.6), copper: new Builder(1.2), gold: new Builder(0.6), glass: new Builder(1),
    inscr: new PanelBuilder(), r1905: new PanelBuilder(), rBridge: new PanelBuilder(), rRiflemen: new PanelBuilder(), rSingers: new PanelBuilder(),
  };
  buildMonument(B, o);
  // light snow on the high ledges (top faces above 3 m) -- tint the vertices of upward faces
  const inner = new THREE.Group(); inner.name = 'freedom-monument';
  const mesh = (name, geo, mat) => { const m = new THREE.Mesh(geo, mat); m.name = name; inner.add(m); return m; };
  const snowify = (b, minY) => { for (let t = 0; t < b.p.length; t += 9) {
    const a = V(b.p[t], b.p[t + 1], b.p[t + 2]), bb = V(b.p[t + 3], b.p[t + 4], b.p[t + 5]), c = V(b.p[t + 6], b.p[t + 7], b.p[t + 8]);
    const n = new THREE.Vector3().subVectors(bb, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    if (n.y > 0.85 && Math.min(a.y, bb.y, c.y) > minY) for (let k = 0; k < 9; k++) b.c[t + k] = [1.22, 1.24, 1.3][k % 3];
  } };
  snowify(B.trav, 3.0); snowify(B.red, 3.0); snowify(B.grey, 3.0);
  for (const k of ['trav', 'red', 'grey', 'copper', 'gold', 'glass']) mesh(k, B[k].geometry(), M[k]);
  for (const k of ['inscr', 'r1905', 'rBridge', 'rRiflemen', 'rSingers']) if (B[k].p.length) mesh(k, B[k].geometry(), M[k]);
  if (o.plaza) { const pb = new Builder(4); buildPlaza(pb); mesh('plaza', pb.geometry(), M.paving); }
  if (o.guard || o.flowers) {
    const pb = new Builder(1);
    if (o.guard) buildGuard(pb); if (o.flowers) buildFlowers(pb);
    mesh('guard-and-flowers', pb.geometry(), M.people);
  }
  inner.rotation.y = ROT_Y;
  const root = new THREE.Group(); root.name = 'Brīvības piemineklis'; root.add(inner);
  let tris = 0; inner.traverse((m) => { if (m.isMesh) tris += m.geometry.attributes.position.count / 3; });
  root.userData = {
    slug: 'freedom-monument', mapPosition: [MAP_CENTER_XY[0], 0, -MAP_CENTER_XY[1]], height: 42.3, tris,
    front: 'south-west, towards the Old Town', inner,
  };
  return root;
}
export default createFreedomMonument;
