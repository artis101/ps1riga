// Old Rīga from the baked map (riga-map/riga-oldtown.json) in the Colville PS1 style.
// World frame: metres, three.js x = map x (east), z = -map y (north is -Z), y up.
//
// Builds, per 100 m tile, merged Colville meshes for: ground (cobbles, parks, quays), streets,
// footways, tram tracks, buildings (facade-atlas walls, hip / flat roofs, spires) and bare winter trees.
// Also rasterises a height map (buildings) + water + park masks, used for
//   * per-pixel sun shadows in every shader (U.uHMap), and
//   * walking collisions.
import * as THREE from 'three';
import * as CV from './cv.js';
import { LAYERS } from './depth.js';
import { MARKET_DATA } from 'lm/central-market/central_market_data.js';

const TILE = 100;
const MARKET_RE = /paviljons$/;

// Footprints the Central Market module builds itself (halls, annexes, link buildings), in world (x, z).
// A map building whose centre falls in one of them is left to the module, so the two never overlap.
const MARKET_RINGS = (() => {
  const [ox, oy] = MARKET_DATA.origin_map_xy, out = [];
  const add = (o) => { if (!o || o.length < 6) return; const r = []; for (let i = 0; i < o.length; i += 2) r.push([ox + o[i], -(oy + o[i + 1])]); out.push(r); };
  (MARKET_DATA.pavilions || []).forEach((p) => add(p.outline));
  (MARKET_DATA.meat_annexes || []).forEach(add);
  (MARKET_DATA.links || []).forEach((l) => add(l.p));
  return out;
})();
const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const inMarket = (x, z) => MARKET_RINGS.some((r) => inRing(r, x, z));

// ---------------------------------------------------------------- coplanar walls
// Map footprints overlap (a tower drawn inside its nave, building parts that share an edge). Where two walls of
// different buildings lie in one plane and face the same way, only one may be drawn. The taller building keeps
// its wall; the overlap is cut out of the other wall, which is then built from the rectangles that are left.
// (Walls that face opposite ways, the usual party wall, are handled by back-face culling.)
function resolveWalls(recs) {
  const walls = [];
  recs.forEach((R) => R.walls.forEach((w) => {
    const dx = w.c[0] - w.a[0], dz = w.c[1] - w.a[1], L = Math.hypot(dx, dz);
    w.L = L; w.pieces = [[0, L, w.y0, w.y1]]; w.cut = false;
    if (L < 0.05) return;
    w.ux = dx / L; w.uz = dz / L; w.R = R; walls.push(w);
  }));
  const CELL = 16, grid = new Map();
  walls.forEach((w, wi) => {
    const x0 = Math.floor(Math.min(w.a[0], w.c[0]) / CELL), x1 = Math.floor(Math.max(w.a[0], w.c[0]) / CELL), z0 = Math.floor(Math.min(w.a[1], w.c[1]) / CELL), z1 = Math.floor(Math.max(w.a[1], w.c[1]) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = i + ',' + j; let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(wi); }
  });
  const wins = (A, B) => A.y1 !== B.y1 ? A.y1 > B.y1 : A.R.bi < B.R.bi;   // total order: the top one always draws
  const SIN = Math.sin(1.5 * Math.PI / 180), GAP = 0.02;
  let cuts = 0;
  const done = new Set();
  grid.forEach((arr) => {
    for (let p = 0; p < arr.length; p++) for (let q = p + 1; q < arr.length; q++) {
      let A = walls[arr[p]], B = walls[arr[q]];
      if (A.R === B.R) continue;
      const key = arr[p] < arr[q] ? arr[p] * 65536 + arr[q] : arr[q] * 65536 + arr[p];
      if (done.has(key)) continue;
      if (A.ux * B.ux + A.uz * B.uz < 0.9) continue;                       // same facing only (same winding direction)
      if (Math.abs(A.ux * B.uz - A.uz * B.ux) > SIN) continue;
      done.add(key);
      if (!wins(A, B)) [A, B] = [B, A];                                     // A keeps, B is cut
      const y0 = Math.max(A.y0, B.y0), y1 = Math.min(A.y1, B.y1);
      if (y1 - y0 < 0.002) continue;
      // A's ends along B
      const sa = (A.a[0] - B.a[0]) * B.ux + (A.a[1] - B.a[1]) * B.uz, sc = (A.c[0] - B.a[0]) * B.ux + (A.c[1] - B.a[1]) * B.uz;
      const s0 = Math.max(0, Math.min(sa, sc)), s1 = Math.min(B.L, Math.max(sa, sc));
      if (s1 - s0 < 0.002) continue;
      const sm = (s0 + s1) / 2, mx = B.a[0] + B.ux * sm, mz = B.a[1] + B.uz * sm;
      if (Math.abs((mx - A.a[0]) * A.uz - (mz - A.a[1]) * A.ux) > GAP) continue;   // not in A's plane there
      const out = [];
      for (const [p0, p1, q0, q1] of B.pieces) {
        const a0 = Math.max(p0, s0), a1 = Math.min(p1, s1), b0 = Math.max(q0, y0), b1 = Math.min(q1, y1);
        if (a1 - a0 <= 0 || b1 - b0 <= 0) { out.push([p0, p1, q0, q1]); continue; }
        if (a0 - p0 > 0.05) out.push([p0, a0, q0, q1]);
        if (p1 - a1 > 0.05) out.push([a1, p1, q0, q1]);
        if (b0 - q0 > 0.05) out.push([a0, a1, q0, b0]);
        if (q1 - b1 > 0.05) out.push([a0, a1, b1, q1]);
        B.cut = true;
      }
      B.pieces = out; cuts++;
    }
  });
  // blocked(x, z, y, nx, nz): is the point (a sign's centre, n = its wall's outward normal) in or just behind the
  // plane of another wall (self = the sign's own wall) parallel to it? Then a sign there would sit in that wall.
  const blocked = (x, z, y, nx, nz, self) => {
    const arr = grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)); if (!arr) return false;
    for (const wi of arr) {
      const w = walls[wi]; if (w === self || y < w.y0 || y > w.y1) continue;
      const dot = w.uz * nx - w.ux * nz;                                // w's normal (uz, -ux) against n
      if (Math.abs(dot) < 0.99) continue;
      const rx = x - w.a[0], rz = z - w.a[1], along = rx * w.ux + rz * w.uz, d = rx * w.uz - rz * w.ux;
      if (along < -1.5 || along > w.L + 1.5) continue;
      if (dot > 0 ? (d > -1.0 && d < 0.06) : (d > -0.06 && d < 0.8)) return true;   // same way: in or behind it. Facing us: in it, or a slit under 80 cm
    }
    return false;
  };
  return { cuts, blocked };
}

export function paintCityTextures() {
  const { makeTex, rgb, ri, rand: rnd } = CV;
  CV.setSeed(4242);
  makeTex('asphalt', 64, 64, 0, (P) => {
    P.rect(0, 0, 64, 64, rgb(118, 116, 112), CV.TINT);
    for (let i = 0; i < 240; i++) { const v = ri(90, 150); P.rect(ri(0, 63), ri(0, 63), 1, 1, rgb(v, v - 1, v - 3)); }
    for (let i = 0; i < 6; i++) { P.x.globalAlpha = 0.14; P.rect(ri(0, 50), ri(0, 50), ri(6, 20), ri(4, 14), rnd() < 0.5 ? '#3a3632' : '#d8dae4'); P.x.globalAlpha = 1; }
    P.stroke((c) => { c.moveTo(ri(0, 20), ri(0, 64)); c.lineTo(ri(20, 44), ri(0, 64)); c.lineTo(ri(44, 64), ri(0, 64)); }, 'rgba(40,36,34,0.5)', 1);
    for (let i = 0; i < 10; i++) { P.x.globalAlpha = 0.7; P.rect(ri(0, 60), ri(0, 62), ri(2, 6), 1, '#e6e8f2'); P.x.globalAlpha = 1; }   // salt and slush
    P.noise(0, 0, 64, 64, 6);
  });
  makeTex('grass', 64, 64, 0, (P) => {
    P.rect(0, 0, 64, 64, rgb(150, 156, 128), CV.TINT);
    for (let i = 0; i < 260; i++) { const v = ri(110, 170); P.rect(ri(0, 63), ri(0, 63), 1, ri(1, 2), rgb(v * 0.92, v, v * 0.72)); }
    for (let i = 0; i < 9; i++) { P.x.globalAlpha = 0.85; P.rect(ri(0, 56), ri(0, 56), ri(4, 14), ri(3, 9), '#e8ebf4'); P.x.globalAlpha = 1; }  // snow patches
    P.noise(0, 0, 64, 64, 7);
  });
  makeTex('water', 64, 64, 0, (P) => {
    P.rect(0, 0, 64, 64, rgb(118, 132, 136), CV.TINT);
    for (let r = 0; r < 16; r++) for (let i = 0; i < 4; i++) { P.x.globalAlpha = 0.35; P.rect(ri(0, 60), r * 4 + ri(0, 2), ri(4, 18), 1, rnd() < 0.6 ? '#d8e0e0' : '#5a686c'); P.x.globalAlpha = 1; }
    for (let i = 0; i < 5; i++) { P.x.globalAlpha = 0.6; P.rect(ri(0, 50), ri(0, 58), ri(5, 14), ri(2, 5), '#eef0f6'); P.x.globalAlpha = 1; }   // ice floes
    P.noise(0, 0, 64, 64, 5);
  });
  makeTex('stone', 64, 64, 0, (P) => {
    P.rect(0, 0, 64, 64, rgb(120, 116, 108), CV.TINT);
    for (let r = 0; r < 4; r++) for (let c = -1; c < 3; c++) { const v = ri(150, 178); P.rect(c * 32 + (r % 2) * 16 + 1, r * 16 + 1, 30, 14, rgb(v, v - 3, v - 8)); }
    P.noise(0, 0, 64, 64, 9);
  });
  // City walls get their own single-sided material. Terraced houses share party walls exactly; the two walls face
  // opposite ways, so with back faces culled only one of them can ever be drawn and they cannot z-fight.
  CV.TEX.cityWall = Object.assign({}, CV.TEX.facade);
  CV.MAT('cityWall').side = THREE.FrontSide;
}

// ---------------------------------------------------------------- helpers
const pairs = (a) => { const r = []; for (let i = 0; i < a.length; i += 2) r.push([a[i], -a[i + 1]]); return r; };   // map xy -> world xz
const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
function frac(x) { return x - Math.floor(x); }

export function buildCity(D, opts = {}) {
  const B = D.bounds, X0 = B[0], Z0 = -B[3], WX = B[2] - B[0], WZ = B[3] - B[1];
  const N = 2048, sx = N / WX, sz = N / WZ;
  const skipLm = opts.skipLandmarks !== false;

  // ---------- masks: R = building height x2, G = water, B = park ----------
  const cnv = document.createElement('canvas'); cnv.width = cnv.height = N;
  const g = cnv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
  g.globalCompositeOperation = 'lighten';
  const ring = (o) => { g.moveTo((o[0] - X0) * sx, (B[3] - o[1]) * sz); for (let i = 2; i < o.length; i += 2) g.lineTo((o[i] - X0) * sx, (B[3] - o[i + 1]) * sz); g.closePath(); };
  const fill = (rec, style) => { g.beginPath(); ring(rec.o); (rec.h || []).forEach(ring); g.fillStyle = style; g.fill('evenodd'); };
  D.green.forEach((r) => fill(r, 'rgb(0,0,255)'));
  D.water.forEach((r) => fill(r, 'rgb(0,255,0)'));
  const hmHeight = (b) => {
    if (b.lm === 'house-of-the-blackheads' && b.ht < 5) return 0;        // likely a cellar artifact in front of the facade (landmark thread)
    let h = b.ht;
    if (b.spire) h = Math.max(b.mh || 0, b.ht - b.spire) + b.spire * 0.25;
    else if (b.rh) h += b.rh * 0.45;
    return Math.min(h, 120);
  };
  D.buildings.forEach((b) => { const h = hmHeight(b); if (h > 0.3) fill(b, `rgb(${Math.min(255, Math.round(h * 2))},0,0)`); });
  const img = g.getImageData(0, 0, N, N).data;
  const HM = new Uint8Array(N * N), WA = new Uint8Array(N * N), PK = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) { HM[i] = img[i * 4]; WA[i] = img[i * 4 + 1]; PK[i] = img[i * 4 + 2]; }
  const hmTex = new THREE.DataTexture(HM, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  hmTex.magFilter = hmTex.minFilter = THREE.NearestFilter; hmTex.generateMipmaps = false; hmTex.needsUpdate = true;
  CV.U.uHMap.value = hmTex;
  CV.U.uHB.value.set(X0, Z0, 1 / WX, 1 / WZ);
  CV.U.uHS.value.set(127.5, 72);
  const px = (x, z) => { const i = Math.floor((x - X0) * sx), j = Math.floor((z - Z0) * sz); return (i < 0 || j < 0 || i >= N || j >= N) ? -1 : j * N + i; };
  const heightAt = (x, z) => { const k = px(x, z); return k < 0 ? 0 : HM[k] * 0.5; };
  const waterAt = (x, z) => { const k = px(x, z); return k >= 0 && WA[k] > 127; };
  const parkAt = (x, z) => { const k = px(x, z); return k >= 0 && PK[k] > 127; };

  // ---------- tiles ----------
  const tiles = new Map();
  const tileOf = (x, z) => {
    const key = Math.floor((x - X0) / TILE) + ',' + Math.floor((z - Z0) / TILE);
    let t = tiles.get(key);
    if (!t) { t = new CV.Model(false); tiles.set(key, t); }
    return t;
  };

  // ---------- ground: 2 m cells, runs merged, marching squares at the water's edge ----------
  const C = 2, NX = Math.ceil(WX / C), NZ = Math.ceil(WZ / C);
  const cw = new Uint8Array((NX + 1) * (NZ + 1)), cb = new Uint8Array((NX + 1) * (NZ + 1));
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const x = X0 + Math.min(i * C, WX - 0.01), z = Z0 + Math.min(j * C, WZ - 0.01);
    cw[j * (NX + 1) + i] = waterAt(x, z) ? 1 : 0; cb[j * (NX + 1) + i] = heightAt(x, z) > 2 ? 1 : 0;
  }
  const up = [0, 1, 0], white = [1, 1, 1];
  const groundQuad = (tex, x0, z0, x1, z1, tint) => {
    tileOf((x0 + x1) / 2, (z0 + z1) / 2).g(tex).quad([x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], [x0 / 2, z0 / 2, x1 / 2, z1 / 2], tint, up);
  };
  const quayTint = [0.86, 0.84, 0.8], parkTint = [1, 1, 1];
  for (let j = 0; j < NZ; j++) {
    let run = null;
    const flush = () => { if (run) { groundQuad(run.tex, X0 + run.i0 * C, Z0 + j * C, X0 + run.i1 * C, Z0 + (j + 1) * C, run.tex === 'grass' ? parkTint : white); run = null; } };
    for (let i = 0; i < NX; i++) {
      const k = j * (NX + 1) + i, a = cw[k], b = cw[k + 1], c = cw[k + NX + 2], d = cw[k + NX + 1], nw = a + b + c + d;
      const xc = X0 + (i + 0.5) * C, zc = Z0 + (j + 0.5) * C;
      let tex = null;
      if (nw === 0) {
        const buried = cb[k] && cb[k + 1] && cb[k + NX + 2] && cb[k + NX + 1] && heightAt(xc, zc) > 2;
        if (!buried) tex = parkAt(xc, zc) ? 'grass' : 'cobble';
      }
      const tileBreak = ((i * C) % TILE) === 0;
      if (!tex || !run || run.tex !== tex || tileBreak) flush();
      if (tex) { if (!run) run = { tex, i0: i, i1: i + 1 }; else run.i1 = i + 1; }
      if (nw > 0 && nw < 4) {
        // marching squares: land part of the cell + a quay wall along the cut
        const x0 = X0 + i * C, z0 = Z0 + j * C, x1 = x0 + C, z1 = z0 + C;
        const cs = [[x0, z0, a], [x1, z0, b], [x1, z1, c], [x0, z1, d]];
        const poly = [], cuts = [];
        for (let q = 0; q < 4; q++) {
          const P = cs[q], Q = cs[(q + 1) % 4];
          if (!P[2]) poly.push([P[0], P[1]]);
          if (P[2] !== Q[2]) { const m = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2]; poly.push(m); cuts.push(m); }
        }
        const m = tileOf(xc, zc), gc = m.g('cobble');
        for (let q = 1; q + 1 < poly.length; q++) {
          const A = poly[0], Bp = poly[q], Cp = poly[q + 1];
          gc.tri([A[0], 0, A[1]], [Bp[0], 0, Bp[1]], [Cp[0], 0, Cp[1]], [A[0] / 2, A[1] / 2], [Bp[0] / 2, Bp[1] / 2], [Cp[0] / 2, Cp[1] / 2], white, up);
        }
        if (cuts.length === 2) {
          const [p, q] = cuts, wx = (a ? 0 : 1) * 0;
          // wall normal points towards the water side
          let n = [q[1] - p[1], 0, -(q[0] - p[0])]; const l = Math.hypot(n[0], n[2]) || 1; n = [n[0] / l, 0, n[2] / l];
          if (!waterAt(xc + n[0] * 0.8 + wx, zc + n[2] * 0.8)) n = [-n[0], 0, -n[2]];
          m.g('stone').quad([p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], -2.6, q[1]], [p[0], -2.6, p[1]], [0, 0, C / 3, 0.9], quayTint, n);
        }
      }
    }
    flush();
  }
  // water surface (one big polygon set, below the quays)
  D.water.forEach((w) => {
    try {
      const outer = pairs(w.o).map((p) => new THREE.Vector2(p[0], p[1])), holes = (w.h || []).map((h) => pairs(h).map((p) => new THREE.Vector2(p[0], p[1])));
      const all = outer.concat(...holes), tris = THREE.ShapeUtils.triangulateShape(outer, holes);
      tris.forEach((t) => {
        const [A, Bp, Cp] = t.map((i) => all[i]);
        tileOf((A.x + Bp.x + Cp.x) / 3, (A.y + Bp.y + Cp.y) / 3).g('water').tri([A.x, -1.3, A.y], [Bp.x, -1.3, Bp.y], [Cp.x, -1.3, Cp.y], [A.x / 6, A.y / 6], [Bp.x / 6, Bp.y / 6], [Cp.x / 6, Cp.y / 6], white, up);
      });
    } catch (e) { /* skip a broken polygon */ }
  });

  // ---------- streets, footways, tram tracks ----------
  const strip = (pts, w, y, tex, tint, uvScale, off = 0) => {
    const n = pts.length, hw = w / 2, L = [], R = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l, nz = dx / l;
      L.push([pts[i][0] + nx * (off + hw), pts[i][1] + nz * (off + hw)]); R.push([pts[i][0] + nx * (off - hw), pts[i][1] + nz * (off - hw)]);
    }
    for (let i = 0; i < n - 1; i++) {
      const geo = tileOf((pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2).g(tex), s = uvScale;
      const P = [L[i], L[i + 1], R[i + 1], R[i]];
      const b = geo.p.length / 3;
      for (const q of P) geo.v([q[0], y, q[1]], q[0] / s, q[1] / s, up, tint);
      geo.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  };
  const roads = [], tracks = [], foot = [];
  D.roads.forEach((r) => {
    const pts = pairs(r.p);
    if (r.t === 'r') { strip(pts, r.w, LAYERS.asphalt, 'asphalt', white, 4); roads.push({ pts, w: r.w }); }
    else if (r.t === 'f') { strip(pts, r.w, LAYERS.footway, 'slab', [0.95, 0.95, 0.95], 2); foot.push(pts); }
    else if (r.t === 't') tracks.push(pts);
  });
  const railTint = [0.42, 0.42, 0.44], bedTint = [0.82, 0.8, 0.78];
  tracks.forEach((pts) => {
    strip(pts, 2.7, LAYERS.trackbed, 'cobble', bedTint, 2);
    strip(pts, 0.11, LAYERS.rail, 'flat', railTint, 1, 0.762);
    strip(pts, 0.11, LAYERS.rail, 'flat', railTint, 1, -0.762);
  });

  // ---------- overhead contact wire + poles along the tram tracks ----------
  const wire = [], poleGeo = (x, z) => tileOf(x, z).g('flat');
  const nearestOther = (pt, self) => {
    let best = null, bd = 9;
    tracks.forEach((t) => { if (t === self) return; for (let i = 0; i < t.length - 1; i++) {
      const a = t[i], b = t[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
      const u = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dz) / l2)), qx = a[0] + dx * u, qz = a[1] + dz * u, d = Math.hypot(pt[0] - qx, pt[1] - qz);
      if (d < bd) { bd = d; best = [qx, qz]; }
    } });
    return best;
  };
  tracks.forEach((pts) => {
    let acc = 18;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      wire.push(a[0], 5.6, a[1], b[0], 5.6, b[1]);
      for (let s = 0; s < l; s += 1) {
        acc += 1; if (acc < 34) continue; acc = 0;
        const t = s / l, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
        let nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
        const o = nearestOther([x, z], pts);
        if (o && (o[0] - x) * nx + (o[1] - z) * nz > 0) { nx = -nx; nz = -nz; }
        const pxp = x + nx * 3.1, pzp = z + nz * 3.1;
        if (heightAt(pxp, pzp) > 1 || waterAt(pxp, pzp)) continue;
        poleGeo(pxp, pzp).box(CV.ID, pxp - 0.09, 0, pzp - 0.09, pxp + 0.09, 6.3, pzp + 0.09, [0.2, 0.22, 0.22]);
        wire.push(pxp, 6.0, pzp, x, 5.75, z);
      }
    }
  });

  // ---------- buildings ----------
  const PAL = CV.PALETTE;
  const plainClass = /^(warehouse|garage|garages|shed|shelter|roof|parking|industrial|service|guardhouse)$/;
  const churchClass = /^(church|cathedral|chapel)$/;
  const shopClass = /^(retail|commercial|hotel|office|)$/;
  const signPool = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
  let built = 0;
  // pass 1: footprints and wall rectangles of every building, then cut walls that share a plane (resolveWalls)
  const recs = [];
  D.buildings.forEach((b, bi) => {
    if (skipLm && b.lm) return;
    if (b.n && MARKET_RE.test(b.n)) return;           // Central Market pavilions come from the landmark module
    let outer = pairs(b.o);
    if (outer.length < 3) return;
    // Footprints are used exactly as mapped: neighbours meet with no gap. Shared party walls are back-face culled (cityWall).
    let cx = 0, cz = 0; outer.forEach((p) => { cx += p[0]; cz += p[1]; }); cx /= outer.length; cz /= outer.length;
    if (inMarket(cx, cz)) return;                     // annexes and link buildings the market module also builds
    if (area(outer) < 0) outer.reverse();          // CCW in (x, z) -> outward normal (dz, -dx) ... see wall()
    const holes = (b.h || []).map((h) => { const r = pairs(h); if (area(r) > 0) r.reverse(); return r; });
    // Roof heights get 0 to 12 cm per building (13 steps of 1 cm), so roofs of overlapping parts mapped at the same
    // height do not share a plane. An overhanging part's underside sits 1.5 cm below its mapped base for the same reason.
    const lift = ((bi * 7) % 13) * 0.01;
    const base = b.mh || 0, top = b.ht + lift;
    const bodyTop = b.spire ? Math.max(base + 3, top - b.spire) : top;
    const R = { b, bi, outer, holes, cx, cz, base, top, bodyTop, walls: [] };
    const ringWalls = (r) => { for (let i = 0; i < r.length; i++) R.walls.push({ a: r[i], c: r[(i + 1) % r.length], y0: base, y1: bodyTop }); };
    ringWalls(outer); holes.forEach(ringWalls);
    recs.push(R);
  });
  const { cuts: wallCuts, blocked: signBlocked } = resolveWalls(recs);
  // pass 2: geometry
  recs.forEach((R) => {
    const { b, bi, outer, holes, cx, cz, base, top, bodyTop } = R;
    const s = b.s || 0.5;
    const M = tileOf(cx, cz);
    const cls = b.c || '';
    const tint = CV.V.mul(PAL[Math.floor(s * 997) % PAL.length], 0.84 + 0.16 * frac(s * 13.7));
    const plain = plainClass.test(cls) || top - base < 3.2, church = churchClass.test(cls) || !!b.spire;
    const r01 = (k) => frac(Math.sin(bi * 12.9898 + k * 78.233) * 43758.5453);
    let rk = 0, curWall = null;
    const wall = (a, c, y0, y1) => {
      // a -> c along a CCW ring in world (x, z): outward normal in world is (dz, 0, -dx)
      const dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz);
      if (L < 0.05) return;
      // CCW in (x,z) with y up: area>0 means counter-clockwise seen from -y ... outward = (dz,-dx)
      const n = [dz / L, 0, -dx / L];
      const fa = M.g('cityWall');
      const P = (u, y, d = 0) => [a[0] + dx * (1 - u) + n[0] * d, y, a[1] + dz * (1 - u) + n[2] * d];   // u runs left to right as seen from outside
      const cols = Math.max(1, Math.round(L / 2.8));
      if (L < 1.4 || y1 - y0 < 1) { fa.quad(P(0, y1), P(1, y1), P(1, y0), P(0, y0), CV.F.wall, tint, n); return; }
      const gh = base < 0.5 && y0 - base < 0.01 ? Math.min(4.0, y1 - y0) : 0, yg = y0 + gh;   // ground floor only where the wall stands on the ground
      const nf = Math.max(0, Math.round((y1 - yg) / 3.25)), fh = nf ? (y1 - yg) / nf : 0;
      const doorAt = L > 5 && gh > 0 ? Math.floor(r01(rk++) * cols) : -1;
      for (let ci = 0; ci < cols; ci++) {
        const u0 = ci / cols, u1 = (ci + 1) / cols;
        if (gh > 0) {
          let kind;
          if (plain) kind = ci === doorAt && r01(rk++) < 0.5 ? 'gate' : 'wall';
          else if (church) kind = ci === doorAt ? 'door' : 'wall';
          else if (ci === doorAt) kind = r01(rk++) < 0.3 ? 'gate' : 'door';
          else if (shopClass.test(cls) && r01(rk++) < 0.45) kind = r01(rk++) < 0.12 ? 'shopLit' : 'shopDark';
          else kind = r01(rk++) < 0.15 ? 'base' : 'winDark';
          fa.quad(P(u0, yg), P(u1, yg), P(u1, y0), P(u0, y0), CV.F[kind], tint, n);
          if ((kind === 'shopDark' || kind === 'shopLit') && r01(rk++) < 0.35 && L / cols > 1.6) {
            const si = signPool[Math.floor(r01(rk++) * signPool.length)], sw = Math.min(L / cols * 0.94, 2.6), sh = sw / 4, um = (u0 + u1) / 2, du = sw / 2 / L, yc = yg + 0.02 + sh / 2;
            const sd = 0.16, sc = P(um, yc, sd);
            if (!signBlocked(sc[0], sc[2], yc, n[0], n[2], curWall)) M.g('signs').quad(P(um - du, yc + sh / 2, sd), P(um + du, yc + sh / 2, sd), P(um + du, yc - sh / 2, sd), P(um - du, yc - sh / 2, sd), CV.signUV(si), white, n);
          }
        }
        for (let f = 0; f < nf; f++) {
          let kind;
          if (plain) kind = 'wall';
          else if (church) kind = f === nf - 1 || r01(rk++) < 0.5 ? 'archDark' : 'wall';
          else { const q = r01(rk++); kind = q < 0.06 ? 'winCurt' : q < 0.08 ? 'winTV' : q < 0.1 ? 'winLit2' : 'winDark'; }
          fa.quad(P(u0, yg + (f + 1) * fh), P(u1, yg + (f + 1) * fh), P(u1, yg + f * fh), P(u0, yg + f * fh), CV.F[kind], tint, n);
        }
      }
      if (!plain && y1 - y0 > 6 && y1 > bodyTop - 0.01) {   // cornice band, 12 cm proud of the wall
        const cu = [CV.F.cornice[0], CV.F.cornice[1], CV.F.cornice[2], CV.F.cornice[1] + 16 / 256], tr = CV.V.mul(tint, 1.1);
        fa.quad(P(0, y1 + 0.05, 0.12), P(1, y1 + 0.05, 0.12), P(1, y1 - 0.4, 0.12), P(0, y1 - 0.4, 0.12), cu, tr, n);
      }
    };
    R.walls.forEach((w) => {
      curWall = w;
      if (!w.cut) { wall(w.a, w.c, w.y0, w.y1); return; }
      for (const [s0, s1, q0, q1] of w.pieces) wall([w.a[0] + w.ux * s0, w.a[1] + w.uz * s0], [w.a[0] + w.ux * s1, w.a[1] + w.uz * s1], q0, q1);
    });
    if (base > 0.5) {   // underside of an overhang / bridge part
      flatPoly(M.g('plaster'), outer, holes, base - 0.015, CV.V.mul(tint, 0.7), [0, -1, 0]);
    }
    // roofs
    const v2 = (p) => new THREE.Vector2(p[0], p[1]);
    if (b.spire) {
      const roofT = [0.42, 0.7, 0.58], tin = M.g('rooftin');
      for (let i = 0; i < outer.length; i++) {
        const A = outer[i], Cc = outer[(i + 1) % outer.length];
        tin.tri([A[0], bodyTop, A[1]], [Cc[0], bodyTop, Cc[1]], [cx, top, cz], [0, 0], [1, 0], [0.5, 2], roofT);
      }
    } else if (b.ri && b.rh) {
      let inner = pairs(b.ri);
      if (area(inner) > 0) inner.reverse();
      const tex = r01(99) < 0.62 ? 'rooftile' : 'rooftin', rt = tex === 'rooftin' && r01(98) < 0.3 ? [0.62, 0.95, 0.8] : white;
      try {
        const O = outer.map(v2), I = inner.map(v2), all = O.concat(I), tris = THREE.ShapeUtils.triangulateShape(O, [I]), no = O.length;
        const rg = M.g(tex);
        tris.forEach((t) => {
          const q = t.map((k) => [all[k].x, k < no ? top : top + b.rh, all[k].y]);
          rg.tri(q[0], q[1], q[2], [q[0][0] / 3, q[0][2] / 3 + q[0][1] / 3], [q[1][0] / 3, q[1][2] / 3 + q[1][1] / 3], [q[2][0] / 3, q[2][2] / 3 + q[2][1] / 3], rt, upNormal(q));
        });
        flatPoly(rg, inner.slice().reverse(), [], top + b.rh, rt, up);
      } catch (e) { flatPoly(M.g('flat'), outer, holes, top, [1.32, 1.36, 1.5], up); }
    } else {
      flatPoly(M.g('flat'), outer, holes, top, top < 5 ? [0.9, 0.92, 1.0] : [1.32, 1.36, 1.5], up);   // snow on flat roofs
    }
    built++;
  });

  // ---------- bare winter trees ----------
  const halos = new CV.Halos();
  for (let i = 0; i + 1 < D.trees.length; i += 2) {
    const x = D.trees[i], z = -D.trees[i + 1];
    if (heightAt(x, z) > 1 || waterAt(x, z)) continue;
    CV.cvTarget(tileOf(x, z), halos);
    CV.bareTree(x, z, 0.75 + frac(i * 0.6180339) * 0.6);
  }

  // ---------- finish ----------
  const group = new THREE.Group(); group.name = 'city';
  let tris = 0;
  tiles.forEach((m) => {
    const tg = m.toGroup();
    tg.children.forEach((mesh) => { mesh.frustumCulled = true; mesh.geometry.computeBoundingSphere(); tris += mesh.geometry.index.count / 3; });
    group.add(tg);
  });
  const wires = CV.makeLines(wire, [0.12, 0.12, 0.13]); group.add(wires);
  return { group, heightAt, waterAt, parkAt, roads, tracks, foot, bounds: { X0, Z0, WX, WZ }, stats: { tiles: tiles.size, tris: Math.round(tris), buildings: built, wallCuts } };
}

function upNormal(q) {
  const ux = q[1][0] - q[0][0], uy = q[1][1] - q[0][1], uz = q[1][2] - q[0][2], vx = q[2][0] - q[0][0], vy = q[2][1] - q[0][1], vz = q[2][2] - q[0][2];
  let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(n[0], n[1], n[2]) || 1;
  n = [n[0] / l, n[1] / l, n[2] / l]; if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
  return n;
}
function flatPoly(geo, outer, holes, y, tint, n) {
  try {
    const O = outer.map((p) => new THREE.Vector2(p[0], p[1])), H = holes.map((h) => h.map((p) => new THREE.Vector2(p[0], p[1])));
    const all = O.concat(...H);
    THREE.ShapeUtils.triangulateShape(O, H).forEach((t) => {
      const [a, b, c] = t.map((k) => all[k]);
      geo.tri([a.x, y, a.y], [b.x, y, b.y], [c.x, y, c.y], [a.x / 3, a.y / 3], [b.x / 3, b.y / 3], [c.x / 3, c.y / 3], tint, n);
    });
  } catch (e) { /* degenerate footprint */ }
}
