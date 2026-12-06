// Rīga from the baked map (riga-map/riga.json: Old Town, the Daugava and its bridges, Āgenskalns) in the Colville PS1 style.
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
      // distance of B from A's plane at both ends of the overlap: in the plane, or crossing it at a shallow angle
      const off = (sv) => (B.a[0] + B.ux * sv - A.a[0]) * A.uz - (B.a[1] + B.uz * sv - A.a[1]) * A.ux, d0 = off(s0), d1 = off(s1);
      if (Math.min(Math.abs(d0), Math.abs(d1)) > GAP && d0 * d1 > 0) continue;   // not in A's plane anywhere along the overlap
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
  const { blotT, rr } = CV, FINE = CV.STYLE.texScale > 1, X2 = { scale: FINE ? CV.STYLE.texScale * 2 : 1 };
  makeTex('asphalt', 64, 64, 0, (P) => {
    if (FINE) {   // worn asphalt: fine aggregate, darker patches of repair, pale salt stains, hairline cracks, slush at random
      const x = P.x; P.rect(0, 0, 64, 64, rgb(104, 102, 98), CV.TINT);
      for (let i = 0; i < 26; i++) blotT(P, rr(0, 64), rr(0, 64), rr(5, 16), rnd() < 0.55 ? '#2e2c2a' : '#cfd0d4', rr(0.08, 0.2), 64, 64);
      for (let i = 0; i < 2600; i++) { const v = ri(70, 165); x.fillStyle = rgb(v, v - 1, v - 3); x.globalAlpha = 0.55; const d = rr(0.12, 0.34); x.fillRect(rr(0, 64), rr(0, 64), d, d); }
      x.globalAlpha = 1;
      for (let i = 0; i < 3; i++) { let cx = rr(0, 64), cy = rr(0, 64); x.beginPath(); x.moveTo(cx, cy); for (let k = 0; k < 7; k++) { cx += rr(-4, 4); cy += rr(1.5, 5); x.lineTo(cx, cy); } x.strokeStyle = 'rgba(28,26,24,0.5)'; x.lineWidth = 0.22; x.stroke(); }
      for (let i = 0; i < 12; i++) { const sx = rr(0, 64), sy = rr(0, 64); for (let k = 0; k < 4; k++) blotT(P, sx + k * 1.3, sy + rr(-0.5, 0.5), rr(0.8, 1.7), '#e6e8f2', 0.55, 64, 64); }
      P.noise(0, 0, 64, 64, 7); return;
    }
    P.rect(0, 0, 64, 64, rgb(118, 116, 112), CV.TINT);
    for (let i = 0; i < 240; i++) { const v = ri(90, 150); P.rect(ri(0, 63), ri(0, 63), 1, 1, rgb(v, v - 1, v - 3)); }
    for (let i = 0; i < 6; i++) { P.x.globalAlpha = 0.14; P.rect(ri(0, 50), ri(0, 50), ri(6, 20), ri(4, 14), rnd() < 0.5 ? '#3a3632' : '#d8dae4'); P.x.globalAlpha = 1; }
    P.stroke((c) => { c.moveTo(ri(0, 20), ri(0, 64)); c.lineTo(ri(20, 44), ri(0, 64)); c.lineTo(ri(44, 64), ri(0, 64)); }, 'rgba(40,36,34,0.5)', 1);
    for (let i = 0; i < 10; i++) { P.x.globalAlpha = 0.7; P.rect(ri(0, 60), ri(0, 62), ri(2, 6), 1, '#e6e8f2'); P.x.globalAlpha = 1; }   // salt and slush
    P.noise(0, 0, 64, 64, 6);
  }, X2);
  makeTex('grass', 64, 64, 0, (P) => {
    if (FINE) {   // December grass: dull straw and olive blades, bare earth showing, soft patches of old snow
      const x = P.x; P.rect(0, 0, 64, 64, rgb(128, 132, 104), CV.TINT);
      for (let i = 0; i < 22; i++) blotT(P, rr(0, 64), rr(0, 64), rr(5, 15), rnd() < 0.5 ? '#4e4a38' : '#b4b08a', rr(0.12, 0.25), 64, 64);
      for (let i = 0; i < 3200; i++) { const v = rr(96, 176), X = rr(-1, 65), Y = rr(-1, 65), a = rr(-0.5, 0.5); x.strokeStyle = rgb(v * 0.94, v, v * 0.68); x.lineWidth = rr(0.1, 0.22); x.globalAlpha = 0.8; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + Math.sin(a) * 1.6, Y - Math.cos(a) * rr(0.8, 2)); x.stroke(); }
      x.globalAlpha = 1;
      for (let i = 0; i < 9; i++) { const sx = rr(0, 64), sy = rr(0, 64), n = ri(3, 8); for (let k = 0; k < n; k++) blotT(P, sx + rr(-4, 4), sy + rr(-2.5, 2.5), rr(1.6, 4.2), '#e8ebf4', 0.7, 64, 64); }
      P.noise(0, 0, 64, 64, 6); return;
    }
    P.rect(0, 0, 64, 64, rgb(150, 156, 128), CV.TINT);
    for (let i = 0; i < 260; i++) { const v = ri(110, 170); P.rect(ri(0, 63), ri(0, 63), 1, ri(1, 2), rgb(v * 0.92, v, v * 0.72)); }
    for (let i = 0; i < 9; i++) { P.x.globalAlpha = 0.85; P.rect(ri(0, 56), ri(0, 56), ri(4, 14), ri(3, 9), '#e8ebf4'); P.x.globalAlpha = 1; }  // snow patches
    P.noise(0, 0, 64, 64, 7);
  }, X2);
  makeTex('water', 64, 64, 0, (P) => {
    if (FINE) {   // still river water: long soft horizontal ripples, lighter where they catch the sky, thin ice floes
      const x = P.x; P.rect(0, 0, 64, 64, rgb(112, 126, 128), CV.TINT);
      for (let i = 0; i < 150; i++) { const X = rr(0, 64), Y = rr(0, 64), w = rr(4, 20), h = rr(0.25, 0.8), c = rnd() < 0.6 ? '216,224,224' : '74,88,92';
        for (const dx of [-64, 0, 64]) { const g = x.createLinearGradient(X + dx - w / 2, 0, X + dx + w / 2, 0); g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(0.5, `rgba(${c},0.34)`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(X + dx - w / 2, Y, w, h); } }
      for (let i = 0; i < 5; i++) { const sx = rr(0, 64), sy = rr(0, 64), n = ri(3, 6); for (let k = 0; k < n; k++) blotT(P, sx + rr(-4, 4), sy + rr(-1, 1), rr(1.5, 3.5), '#eef0f6', 0.5, 64, 64); }
      P.noise(0, 0, 64, 64, 4); return;
    }
    P.rect(0, 0, 64, 64, rgb(118, 132, 136), CV.TINT);
    for (let r = 0; r < 16; r++) for (let i = 0; i < 4; i++) { P.x.globalAlpha = 0.35; P.rect(ri(0, 60), r * 4 + ri(0, 2), ri(4, 18), 1, rnd() < 0.6 ? '#d8e0e0' : '#5a686c'); P.x.globalAlpha = 1; }
    for (let i = 0; i < 5; i++) { P.x.globalAlpha = 0.6; P.rect(ri(0, 50), ri(0, 58), ri(5, 14), ri(2, 5), '#eef0f6'); P.x.globalAlpha = 1; }   // ice floes
    P.noise(0, 0, 64, 64, 5);
  }, X2);
  makeTex('stone', 64, 64, 0, (P) => {
    if (FINE) {   // dressed granite blocks: each with its own tone and a bevel, dark weathering under the joints
      const x = P.x; P.rect(0, 0, 64, 64, rgb(104, 100, 94), CV.TINT);
      for (let r = 0; r < 4; r++) { const vs = [rr(148, 180), rr(148, 180)];
        for (let c = -1; c < 3; c++) { const v = vs[(c + 2) % 2], X = c * 32 + (r % 2) * 16 + 0.6, Y = r * 16 + 0.6, g = x.createLinearGradient(0, Y, 0, Y + 14.8); g.addColorStop(0, rgb(v + 10, v + 7, v + 2)); g.addColorStop(0.2, rgb(v, v - 3, v - 8)); g.addColorStop(1, rgb(v - 14, v - 17, v - 22)); x.beginPath(); CV.rrect(x, X, Y, 30.8, 14.8, 0.7); x.fillStyle = g; x.fill(); } }
      for (let i = 0; i < 18; i++) blotT(P, rr(0, 64), rr(0, 64), rr(3, 10), rnd() < 0.6 ? '#3a362e' : '#e8e2d4', 0.12, 64, 64);
      P.noise(0, 0, 64, 64, 8); return;
    }
    P.rect(0, 0, 64, 64, rgb(120, 116, 108), CV.TINT);
    for (let r = 0; r < 4; r++) for (let c = -1; c < 3; c++) { const v = ri(150, 178); P.rect(c * 32 + (r % 2) * 16 + 1, r * 16 + 1, 30, 14, rgb(v, v - 3, v - 8)); }
    P.noise(0, 0, 64, 64, 9);
  }, X2);
  makeTex('railing', 32, 16, 1, (P) => {   // cast-iron bridge railing, cut out
    const c = '#3c4244';
    P.rect(0, 0, 32, 2, c, '#fff'); P.rect(0, 13, 32, 2, c, '#fff'); P.rect(0, 0, 3, 16, c, '#fff');
    for (let i = 0; i < 5; i++) P.rect(6 + i * 5, 2, 1, 11, c, '#fff');
  });
  // Wooden houses of Pārdaugava (Āgenskalns, Ķīpsala): the facade atlas again, same 4x4 layout as CV.F, in plank siding.
  // Boards are near white so the per-house tint paints them; frames stay white, glass stays dark.
  CV.setSeed(1898);
  makeTex('cityWood', 256, 256, 0, (P) => {
    const planks = (X, Y, vertical) => {
      P.rect(X, Y, 64, 64, rgb(214, 208, 196), CV.TINT);
      for (let i = 0; i < 64; i += vertical ? 4 : 5) {
        const v = ri(150, 176);
        if (vertical) P.rect(X + i, Y, 1, 64, rgb(v, v - 4, v - 10), CV.TINT); else { P.rect(X, Y + i + 4, 64, 1, rgb(v, v - 4, v - 10), CV.TINT); P.rect(X, Y + i, 64, 1, rgb(232, 228, 216), CV.TINT); }
      }
      for (let i = 0; i < 7; i++) { P.x.globalAlpha = 0.1; P.rect(X + ri(0, 50), Y + ri(0, 56), ri(6, 14), ri(3, 8), rnd() < 0.6 ? '#5a5046' : '#fffaf0'); P.x.globalAlpha = 1; }
      P.noise(X, Y, 64, 64, 7);
    };
    const frame = rgb(238, 234, 224), glassD = ['#141a2c', '#27314e'], glassW = ['#ffdf94', '#eea24c'];
    const win = (tx, ty, lit, kind) => {
      planks(tx, ty);
      P.rect(tx + 14, ty + 9, 36, 44, frame, CV.LIT); P.rect(tx + 12, ty + 6, 40, 4, frame, CV.LIT); P.rect(tx + 12, ty + 52, 40, 3, frame, CV.LIT);
      P.grad(tx + 17, ty + 12, 30, 38, lit ? glassW[0] : glassD[0], lit ? glassW[1] : glassD[1], lit ? CV.EMI : CV.LIT);
      if (!lit) { P.x.globalAlpha = 0.22; P.rect(tx + 17, ty + 12, 30, 14, '#e8e0d0'); P.x.globalAlpha = 1; }   // net curtain
      if (kind === 'tv') { P.rect(tx + 17, ty + 12, 30, 20, '#1a2444', CV.EMI); P.rect(tx + 24, ty + 36, 14, 10, '#a8d0ff', CV.EMI); }
      if (kind === 'curt') for (let i = 0; i < 7; i++) P.rect(tx + 18 + i * 4, ty + 12, 1, 38, '#8a4420', CV.EMI);
      P.rect(tx + 31, ty + 12, 2, 38, frame, CV.LIT); P.rect(tx + 17, ty + 24, 30, 2, frame, CV.LIT);
    };
    win(0, 0, 0); win(64, 0, 1); win(128, 0, 1, 'tv'); win(192, 0, 1, 'curt'); win(0, 64, 0); win(64, 64, 1); win(192, 192, 1, 'curt');
    planks(128, 64);
    planks(192, 64); P.rect(192, 64, 64, 5, frame, CV.LIT); P.rect(192, 120, 64, 8, frame, CV.LIT);                    // eaves board
    { const tx = 0, ty = 128; planks(tx, ty); P.rect(tx + 17, ty + 8, 30, 56, frame, CV.LIT); P.rect(tx + 20, ty + 11, 24, 53, rgb(70, 46, 34), CV.LIT);   // door
      P.rect(tx + 22, ty + 13, 20, 9, '#e0a050', CV.EMI); for (let k = 0; k < 2; k++) { P.rect(tx + 22 + k * 11, ty + 26, 9, 15, rgb(52, 34, 26)); P.rect(tx + 22 + k * 11, ty + 44, 9, 16, rgb(52, 34, 26)); }
      P.rect(tx + 14, ty + 61, 36, 3, rgb(128, 124, 118), CV.TINT); }
    const shop = (tx, ty, lit) => { planks(tx, ty); P.rect(tx + 5, ty + 12, 54, 40, frame, CV.LIT);
      P.grad(tx + 8, ty + 15, 48, 34, lit ? glassW[0] : glassD[0], lit ? glassW[1] : glassD[1], lit ? CV.EMI : CV.LIT); P.rect(tx + 31, ty + 15, 2, 34, frame, CV.LIT);
      P.rect(tx, ty + 56, 64, 8, rgb(132, 128, 122), CV.TINT); };
    shop(64, 128, 1); shop(128, 128, 0); shop(128, 192, 1);
    planks(192, 128, 1); P.rect(192 + 4, 128 + 10, 56, 2, rgb(96, 90, 84), CV.TINT); P.rect(192 + 31, 128 + 10, 2, 54, rgb(96, 90, 84), CV.TINT);   // plank gate
    planks(0, 192);
    planks(64, 192); P.rect(64, 192 + 50, 64, 14, rgb(136, 132, 126), CV.TINT); P.noise(64, 192 + 50, 64, 14, 10);     // boards on a stone plinth
  }, X2);
  CV.MAT('cityWood').side = THREE.FrontSide;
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
  // mask raster: 2048 px across the first (Old Town) tile, 4096 px across the long side of the bigger map (square pixels)
  const NL = Math.max(WX, WZ) > 1500 ? 4096 : 2048, NW = Math.round(NL * WX / Math.max(WX, WZ)), NH = Math.round(NL * WZ / Math.max(WX, WZ));
  const sx = NW / WX, sz = NH / WZ;
  const skipLm = opts.skipLandmarks !== false;

  // ---------- masks: R = building height x2, G = water, B = park ----------
  const cnv = document.createElement('canvas'); cnv.width = NW; cnv.height = NH;
  const g = cnv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, NW, NH);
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
  const NP = NW * NH, HM = new Uint8Array(NP), WA = new Uint8Array(NP), PK = new Uint8Array(NP), DK = new Uint8Array(NP);
  { const img = g.getImageData(0, 0, NW, NH).data; for (let i = 0; i < NP; i++) { HM[i] = img[i * 4]; WA[i] = img[i * 4 + 1]; PK[i] = img[i * 4 + 2]; } }
  // second pass on the same canvas: bridge decks (ground over water)
  g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, NW, NH);
  (D.decks || []).forEach((r) => fill(r, '#fff'));
  { const img = g.getImageData(0, 0, NW, NH).data; for (let i = 0; i < NP; i++) DK[i] = img[i * 4]; }
  cnv.width = cnv.height = 1;
  const hmTex = new THREE.DataTexture(HM, NW, NH, THREE.RedFormat, THREE.UnsignedByteType);
  hmTex.magFilter = hmTex.minFilter = THREE.LinearFilter; hmTex.generateMipmaps = false; hmTex.needsUpdate = true;   // linear: shadow edges are smooth lines, not map cells
  CV.U.uHMap.value = hmTex;
  CV.U.uHB.value.set(X0, Z0, 1 / WX, 1 / WZ);
  CV.U.uHS.value.set(127.5, 72);
  const px = (x, z) => { const i = Math.floor((x - X0) * sx), j = Math.floor((z - Z0) * sz); return (i < 0 || j < 0 || i >= NW || j >= NH) ? -1 : j * NW + i; };
  const heightAt = (x, z) => { const k = px(x, z); return k < 0 ? 0 : HM[k] * 0.5; };
  const waterAt = (x, z) => { const k = px(x, z); return k >= 0 && WA[k] > 127; };
  const parkAt = (x, z) => { const k = px(x, z); return k >= 0 && PK[k] > 127; };
  const deckAt = (x, z) => { const k = px(x, z); return k >= 0 && DK[k] > 127; };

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
  // no segment longer than 30 m: haze is per vertex, and a 500 m bridge is two points in the data
  const dense = (pts) => {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 30); for (let k = 1; k <= n; k++) out.push(k === n ? b : [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
    return out;
  };
  const strip = (pts, w, y, tex, tint, uvScale, off = 0) => {
    pts = dense(pts);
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

  // ---------- bridges: deck slabs over the water, side faces, railings, piers, lamps; the Vanšu tilts pylon and stays ----------
  const wire = [];
  const deckTint = [0.9, 0.9, 0.88], sideTint = [0.72, 0.71, 0.68], pierTint = [0.8, 0.78, 0.74], DECK_UNDER = -0.55;
  (D.decks || []).forEach((dk) => {
    const dOuter = pairs(dk.o), dHoles = (dk.h || []).map(pairs);
    const inDeck = (x, z) => inRing(dOuter, x, z) && !dHoles.some((h) => inRing(h, x, z));
    const big = dk.ax && dk.ax[4] > 80;
    (dk.c || [dk]).forEach((c) => {
      let outer = pairs(c.o); if (outer.length < 3) return;
      if (area(outer) < 0) outer.reverse();
      const holes = (c.h || []).map((h) => { const r = pairs(h); if (area(r) > 0) r.reverse(); return r; });
      let cx = 0, cz = 0; outer.forEach((q) => { cx += q[0]; cz += q[1]; }); cx /= outer.length; cz /= outer.length;
      const M = tileOf(cx, cz);
      flatPoly(M.g('slab'), outer, holes, LAYERS.deck, deckTint, up);
      [outer, ...holes].forEach((r) => { let run = 0; for (let i = 0; i < r.length; i++) {
        const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
        if (L < 0.05) continue;
        const nx = dz / L, nz = -dx / L, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
        if (inDeck(mx + nx * 0.4, mz + nz * 0.4)) continue;                     // a seam between two pieces of the same deck
        if (!waterAt(mx + nx * 1.6, mz + nz * 1.6)) continue;                   // the end on the bank: the street carries on
        M.g('stone').quad([b[0], LAYERS.deck, b[1]], [a[0], LAYERS.deck, a[1]], [a[0], DECK_UNDER, a[1]], [b[0], DECK_UNDER, b[1]], [run / 3, 0, (run + L) / 3, 0.2], sideTint, [nx, 0, nz]);
        const tr = Math.min(0.015, L / 4) / L;   // 1.5 cm short at both ends: the pieces of one deck never share a railing plane
        const ia = [a[0] + dx * tr - nx * 0.18, a[1] + dz * tr - nz * 0.18], ib = [b[0] - dx * tr - nx * 0.18, b[1] - dz * tr - nz * 0.18];
        M.g('railing').quad([ib[0], 1.08, ib[1]], [ia[0], 1.08, ia[1]], [ia[0], LAYERS.deck, ia[1]], [ib[0], LAYERS.deck, ib[1]], [run / 1.6, 0.02, (run + L) / 1.6, 0.98], [1, 1, 1], [nx, 0, nz]);
        if (big) for (let s = 18 - (run % 36); s < L; s += 36) {                 // a lamp standard every 36 m along the big bridges
          if (s < 0) continue;
          const lx = a[0] + dx * s / L - nx * 0.55, lz = a[1] + dz * s / L - nz * 0.55, f = M.g('flat'), dark = [0.16, 0.18, 0.18];
          f.box(CV.ID, lx - 0.08, LAYERS.deck, lz - 0.08, lx + 0.08, 7.2, lz + 0.08, dark);
          f.box(CV.ID, lx - 0.16, LAYERS.deck, lz - 0.16, lx + 0.16, 0.9, lz + 0.16, dark);
          const ax = lx - nx * 1.5, az = lz - nz * 1.5;
          wire.push(lx, 7.15, lz, ax, 7.3, az);
          M.g('glow').box(CV.ID, ax - 0.22, 7.12, az - 0.22, ax + 0.22, 7.3, az + 0.22, [1, 0.9, 0.7], { bottom: 1 });
        }
        run += L;
      } });
    });
    (dk.piers || []).forEach((pr) => {
      let r = pairs(pr); if (area(r) < 0) r.reverse();
      let cx = 0, cz = 0; r.forEach((q) => { cx += q[0]; cz += q[1]; }); cx /= r.length; cz /= r.length;
      const st = tileOf(cx, cz).g('stone');
      for (let i = 0; i < r.length; i++) {
        const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
        st.quad([b[0], DECK_UNDER - 0.004, b[1]], [a[0], DECK_UNDER - 0.004, a[1]], [a[0], -2.6, a[1]], [b[0], -2.6, b[1]], [0, 0, L / 3, 0.7], pierTint, [dz / L, 0, -dx / L]);
      }
    });
    if (dk.n === 'Vanšu tilts' && dk.ax) vansuPylon(dk, tileOf, wire);
  });

  // ---------- overhead contact wire + poles along the tram tracks ----------
  const poleGeo = (x, z) => tileOf(x, z).g('flat');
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
        if (heightAt(pxp, pzp) > 1 || (waterAt(pxp, pzp) && !deckAt(pxp, pzp))) continue;
        poleGeo(pxp, pzp).box(CV.ID, pxp - 0.09, 0, pzp - 0.09, pxp + 0.09, 6.3, pzp + 0.09, [0.2, 0.22, 0.22]);
        wire.push(pxp, 6.0, pzp, x, 5.75, z);
      }
    }
  });

  // ---------- street lamps (lit: the game is set at dusk) ----------
  // GUESS: positions are generated, not surveyed. Tall standards with an arm on the wider streets (every 36 m, sides
  // alternating), cast-iron lantern posts in the lanes and pedestrian streets (every 26 m), a bracket lantern on the
  // wall where a lane leaves no room for a post. Each lamp gets a glowing head, a halo, and a pool in the lamp map
  // that every shader reads (U.uLMap), so the light lies on streets, walls, cars and people alike.
  const lamps = [], lampHalos = new CV.Halos(), lampGrid = new Map();
  const lampFree = (x, z, r) => {
    const gi = Math.floor(x / 16), gj = Math.floor(z / 16);
    for (let i = gi - 1; i <= gi + 1; i++) for (let j = gj - 1; j <= gj + 1; j++) { const a = lampGrid.get(i + ',' + j); if (a) for (const q of a) if (Math.hypot(q[0] - x, q[1] - z) < r) return false; }
    return true;
  };
  const lampAdd = (x, y, z, R, k) => { lamps.push([x, y, z, R, k]); const key = Math.floor(x / 16) + ',' + Math.floor(z / 16); let a = lampGrid.get(key); if (!a) lampGrid.set(key, a = []); a.push([x, z]); };
  const iron = [0.10, 0.11, 0.11], GLOW = [1.0, 0.88, 0.60], HALO = [0.80, 0.66, 0.36];
  const onTrack = (x, z) => { for (const t of tracks) for (let i = 0; i < t.length - 1; i++) { const a = t[i], b = t[i + 1]; if (Math.min(a[0], b[0]) - 2.5 > x || Math.max(a[0], b[0]) + 2.5 < x || Math.min(a[1], b[1]) - 2.5 > z || Math.max(a[1], b[1]) + 2.5 < z) continue;
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)); if (Math.hypot(x - a[0] - dx * u, z - a[1] - dz * u) < 2.2) return true; } return false; };
  const treeGrid = new Map();   // lamps keep 2 m clear of the mapped trees (their billboards must not share a plane with a post)
  for (let i = 0; i + 1 < D.trees.length; i += 2) { const k = Math.floor(D.trees[i] / 6) + ',' + Math.floor(-D.trees[i + 1] / 6); let a = treeGrid.get(k); if (!a) treeGrid.set(k, a = []); a.push(D.trees[i], -D.trees[i + 1]); }
  const treeNear = (x, z) => { const gi = Math.floor(x / 6), gj = Math.floor(z / 6); for (let i = gi - 1; i <= gi + 1; i++) for (let j = gj - 1; j <= gj + 1; j++) { const a = treeGrid.get(i + ',' + j); if (a) for (let k = 0; k < a.length; k += 2) if (Math.hypot(a[k] - x, a[k + 1] - z) < 2) return true; } return false; };
  const solid = (x, z) => heightAt(x, z) > 0.6;
  const lanternHead = (g, gl, x, y, z) => {   // a four-sided lantern: glowing glass, iron cap and finial
    gl.lathe(x, z, [[0.105, y - 0.27, GLOW], [0.185, y + 0.15, GLOW]], 4, 1);                       // tapered glass, four panes
    g.lathe(x, z, [[0.06, y - 0.33, iron], [0.125, y - 0.27, iron]], 4, 1);                          // cup under the glass
    g.lathe(x, z, [[0.27, y + 0.15, iron], [0.2, y + 0.2, iron], [0.09, y + 0.31, iron], [0.03, y + 0.36, iron], [0.03, y + 0.47, iron], [0, y + 0.5, iron]], 4, 1);   // cap and finial
    g.quad([x - 0.27, y + 0.15, z - 0.27], [x + 0.27, y + 0.15, z - 0.27], [x + 0.27, y + 0.15, z + 0.27], [x - 0.27, y + 0.15, z + 0.27], [0, 0, 1, 1], iron, [0, -1, 0]);   // underside of the cap
  };
  const lanternPost = (x, z) => {
    const g = tileOf(x, z).g('flat'), gl = tileOf(x, z).g('glow');
    const i2 = [0.15, 0.16, 0.16];
    g.lathe(x, z, [[0.17, 0, iron], [0.16, 0.12, iron], [0.115, 0.2, i2], [0.105, 0.62, i2], [0.13, 0.68, iron], [0.075, 0.82, i2], [0.058, 1.0, iron], [0.045, 3.45, iron], [0.07, 3.52, i2], [0.07, 3.6, i2], [0.04, 3.68, iron], [0.04, 3.8, iron]], 10, 2);
    g.box(CV.ID, x - 0.3, 3.5, z - 0.022, x + 0.3, 3.545, z + 0.022, iron, { bottom: 1 });   // ladder bar
    lanternHead(g, gl, x, 4.1, z);
    lampHalos.add([x, 4.05, z], HALO, 3.4, 0.03); lampAdd(x, 4.1, z, 13, 0.92);
  };
  const wallLantern = (wx, wz, nx, nz) => {   // (wx, wz) on the wall, n pointing away from it
    const lx = wx + nx * 0.85, lz = wz + nz * 0.85, g = tileOf(lx, lz).g('flat'), gl = tileOf(lx, lz).g('glow');
    wire.push(wx - nx * 0.1, 4.85, wz - nz * 0.1, lx, 4.85, lz); wire.push(wx - nx * 0.1, 4.3, wz - nz * 0.1, lx, 4.8, lz);
    lanternHead(g, gl, lx, 4.4, lz);
    lampHalos.add([lx, 4.35, lz], HALO, 3.4, 0.03); lampAdd(lx, 4.4, lz, 13, 0.92);
  };
  (opts.lampPosts || []).forEach(([x, z]) => { if (!solid(x, z) && !treeNear(x, z) && !waterAt(x, z) && lampFree(x, z, 8)) lanternPost(x, z); });
  const streetLamps = (pts, w, tall) => {
    const step = tall ? 36 : 26; let acc = step * 0.5, side = 1;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.01) continue;
      const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
      for (let sd = 0; sd < l; sd += 2) {
        acc += 2; if (acc < step) continue;
        const cx = a[0] + ux * sd, cz = a[1] + uz * sd;
        if (waterAt(cx, cz) && !deckAt(cx, cz)) continue;
        if (deckAt(cx, cz)) { acc = 0; continue; }                         // the bridges have their own standards
        let placed = false;
        for (const sg of [side, -side]) {
          const nx = -uz * sg, nz = ux * sg, off = w / 2 + (tall ? 0.9 : 0.55), x = cx + nx * off, z = cz + nz * off;
          if (!lampFree(x, z, tall ? 20 : 15)) { placed = true; break; }      // another street already lit this spot
          const g = tileOf(x, z).g('flat'), gl = tileOf(x, z).g('glow');
          if (treeNear(x, z)) continue;
          if (!solid(x, z) && !solid(x + nx * 0.4, z + nz * 0.4) && !onTrack(x, z) && !waterAt(x, z)) {
            if (tall) {
              const H = 8.2, ax = x - nx * 1.7, az = z - nz * 1.7;
              g.box(CV.ID, x - 0.13, 0, z - 0.13, x + 0.13, 1.1, z + 0.13, iron);
              g.box(CV.ID, x - 0.075, 1.1, z - 0.075, x + 0.075, H, z + 0.075, [0.16, 0.17, 0.17]);
              wire.push(x, H - 0.05, z, ax, H + 0.2, az);
              g.box(CV.ID, ax - 0.2, H + 0.17, az - 0.2, ax + 0.2, H + 0.27, az + 0.2, iron);
              gl.box(CV.ID, ax - 0.16, H + 0.05, az - 0.16, ax + 0.16, H + 0.17, az + 0.16, GLOW, { bottom: 1 });
              lampHalos.add([ax, H + 0.05, az], HALO, 4.4, 0.02); lampAdd(ax, H, az, 21, 1);
            } else {
              lanternPost(x, z);
            }
            placed = true; break;
          }
          // no room for a post: hang a bracket lantern on the wall, if the wall is right there
          if (!tall) {
            let dw = -1; for (let d = 0.2; d <= off + 1.2; d += 0.1) if (solid(cx + nx * d, cz + nz * d)) { dw = d; break; }
            if (dw > 0.9 && !treeNear(cx + nx * (dw - 0.75), cz + nz * (dw - 0.75)) && heightAt(cx + nx * (dw + 0.6), cz + nz * (dw + 0.6)) > 5.5) {
              wallLantern(cx + nx * (dw + 0.1), cz + nz * (dw + 0.1), -nx, -nz);
              placed = true; break;
            }
          }
        }
        if (placed) { acc = 0; side = -side; }
      }
    }
  };
  if (opts.lamps !== false) D.roads.forEach((r) => { if (r.t === 'r' || r.t === 'p') streetLamps(pairs(r.p), r.t === 'p' ? Math.min(r.w, 4.2) : r.w, r.t === 'r' && r.w >= 6); });
  // house fronts on squares, yards and quays that no street lamp reaches: a bracket lantern on the wall every 24 m or so
  if (opts.lamps !== false) D.buildings.forEach((b) => {
    if (b.ht < 6.5 || (skipLm && b.lm)) return;
    const r = pairs(b.o);
    for (let i = 0; i < r.length; i++) {
      const a = r[i], c = r[(i + 1) % r.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 9) continue;
      const ux = (c[0] - a[0]) / L, uz = (c[1] - a[1]) / L, n = Math.max(1, Math.round(L / 24));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n * L, mx = a[0] + ux * t, mz = a[1] + uz * t;
        for (const sg of [1, -1]) {
          const nx = -uz * sg, nz = ux * sg;
          if (!solid(mx - nx * 0.9, mz - nz * 0.9)) continue;                 // n must point out of the house
          let open = true; for (const d of [0.9, 2, 3.5, 5.5]) { const qx = mx + nx * d, qz = mz + nz * d; if (solid(qx, qz) || (waterAt(qx, qz) && !deckAt(qx, qz))) { open = false; break; } }
          if (!open || treeNear(mx + nx * 0.85, mz + nz * 0.85) || onTrack(mx + nx * 0.85, mz + nz * 0.85) || !lampFree(mx + nx * 0.85, mz + nz * 0.85, 19)) continue;
          wallLantern(mx, mz, nx, nz); break;
        }
      }
    }
  });
  // the lamp map: same world rectangle as the height map, half its resolution, one channel (shader squares it)
  {
    const LW = Math.round(NW / 2), LH = Math.round(NH / 2), lc = document.createElement('canvas'); lc.width = LW; lc.height = LH;
    const lg = lc.getContext('2d'); lg.fillStyle = '#000'; lg.fillRect(0, 0, LW, LH); lg.globalCompositeOperation = 'lighter';
    const kx = LW / WX, kz = LH / WZ;
    for (const [x, , z, R, k] of lamps) {
      const px = (x - X0) * kx, pz = (z - Z0) * kz, r = R * kx, gr = lg.createRadialGradient(px, pz, 0, px, pz, r), v = (t) => `rgb(${Math.round(255 * k * t)},0,0)`;
      gr.addColorStop(0, v(1)); gr.addColorStop(0.12, v(0.9)); gr.addColorStop(0.32, v(0.62)); gr.addColorStop(0.62, v(0.3)); gr.addColorStop(1, v(0));
      lg.fillStyle = gr; lg.fillRect(px - r, pz - r, r * 2, r * 2);
    }
    const img = lg.getImageData(0, 0, LW, LH).data, LM = new Uint8Array(LW * LH); for (let i = 0; i < LM.length; i++) LM[i] = img[i * 4];
    lc.width = lc.height = 1;
    const lmTex = new THREE.DataTexture(LM, LW, LH, THREE.RedFormat, THREE.UnsignedByteType);
    lmTex.magFilter = lmTex.minFilter = THREE.LinearFilter; lmTex.generateMipmaps = false; lmTex.needsUpdate = true;
    CV.U.uLMap.value = lmTex;
  }

  // ---------- buildings ----------
  const DUSK = CV.STYLE.mood !== 'day';   // people are home and the shops are still open: many more lit windows
  const PAL = CV.PALETTE;
  const plainClass = /^(warehouse|garage|garages|shed|shelter|roof|parking|industrial|service|guardhouse)$/;
  const churchClass = /^(church|cathedral|chapel)$/;
  const shopClass = /^(retail|commercial|hotel|office|)$/;
  const woodClass = /^(house|detached|semidetached_house|residential|apartments|)$/;
  const WOOD_EAST = -640;   // world x of the Daugava's left bank at its nearest: everything west of it is Pārdaugava
  const WOOD_PAL = [[0.78, 0.66, 0.42], [0.56, 0.62, 0.5], [0.62, 0.46, 0.36], [0.7, 0.36, 0.3], [0.62, 0.68, 0.72], [0.86, 0.82, 0.7], [0.5, 0.44, 0.38], [0.74, 0.72, 0.62]];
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
  // Flat tops of hipped roofs: two overlapping buildings can end at the same height. Each top claims its height
  // over its bounding box; a later one that would share it moves up 4 mm at a time.
  const claimed = new Map();
  const claimY = (y, ringPts) => {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; ringPts.forEach((q) => { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); });
    const cell = Math.floor((x0 + x1) / 2 / 64) + ',' + Math.floor((z0 + z1) / 2 / 64), near = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = claimed.get((Math.floor((x0 + x1) / 2 / 64) + i) + ',' + (Math.floor((z0 + z1) / 2 / 64) + j)); if (a) near.push(...a); }
    for (let tries = 0; tries < 20 && near.some((c) => Math.abs(c.y - y) < 0.0035 && c.x0 < x1 && c.x1 > x0 && c.z0 < z1 && c.z1 > z0); tries++) y += 0.004;
    if (!claimed.has(cell)) claimed.set(cell, []);
    claimed.get(cell).push({ y, x0, z0, x1, z1 });
    return y;
  };
  // pass 2: geometry
  recs.forEach((R) => {
    const { b, bi, outer, holes, cx, cz, base, top, bodyTop } = R;
    const s = b.s || 0.5;
    const M = tileOf(cx, cz);
    const cls = b.c || '';
    let tint = CV.V.mul(PAL[Math.floor(s * 997) % PAL.length], 0.84 + 0.16 * frac(s * 13.7));
    const plain = plainClass.test(cls) || top - base < 3.2, church = churchClass.test(cls) || !!b.spire;
    // GUESS: west of the Daugava a low, small house is a wooden one three times in four (the data does not say)
    const wood = !plain && !church && cx < WOOD_EAST && base < 0.5 && top - base < 9.7 && Math.abs(area(outer)) < 460 && woodClass.test(cls) && frac(s * 7.31 + 0.2) < 0.75;
    const wallTex = wood ? 'cityWood' : 'cityWall';
    if (wood) tint = CV.V.mul(WOOD_PAL[Math.floor(s * 613) % WOOD_PAL.length], 0.86 + 0.14 * frac(s * 13.7));
    const r01 = (k) => frac(Math.sin(bi * 12.9898 + k * 78.233) * 43758.5453);
    let rk = 0, curWall = null;
    const wall = (a, c, y0, y1) => {
      // a -> c along a CCW ring in world (x, z): outward normal in world is (dz, 0, -dx)
      const dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz);
      if (L < 0.05) return;
      // CCW in (x,z) with y up: area>0 means counter-clockwise seen from -y ... outward = (dz,-dx)
      const n = [dz / L, 0, -dx / L];
      const fa = M.g(wallTex);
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
          else if (shopClass.test(cls) && r01(rk++) < (wood ? 0.07 : 0.45)) kind = r01(rk++) < (DUSK ? 0.58 : 0.12) ? 'shopLit' : 'shopDark';
          else { const q = r01(rk++); kind = q < 0.15 ? 'base' : DUSK && q > 0.8 ? (q > 0.9 ? 'winLit' : 'winCurt') : 'winDark'; }
          fa.quad(P(u0, yg), P(u1, yg), P(u1, y0), P(u0, y0), CV.F[kind], tint, n);
          if ((kind === 'shopDark' || kind === 'shopLit') && r01(rk++) < 0.35 && L / cols > 1.6) {
            const si = signPool[Math.floor(r01(rk++) * signPool.length)], sw = Math.min(L / cols * 0.94, 2.6), sh = sw / 4, um = (u0 + u1) / 2, du = sw / 2 / L, yc = yg + 0.02 + sh / 2;
            const sd = 0.16, sc = P(um, yc, sd);
            // a sign needs wall above the shop front to sit on, and none of it may lie in a neighbour's wall
            if (nf > 0 && ![yc, yc - sh / 2 + 0.02, yc + sh / 2 - 0.02].some((yy) => signBlocked(sc[0], sc[2], yy, n[0], n[2], curWall))) M.g('signs').quad(P(um - du, yc + sh / 2, sd), P(um + du, yc + sh / 2, sd), P(um + du, yc - sh / 2, sd), P(um - du, yc - sh / 2, sd), CV.signUV(si), white, n);
          }
        }
        for (let f = 0; f < nf; f++) {
          let kind;
          if (plain) kind = 'wall';
          else if (church) kind = f === nf - 1 || r01(rk++) < 0.5 ? 'archDark' : 'wall';
          else { const q = r01(rk++); kind = DUSK ? (q < 0.12 ? 'winCurt' : q < 0.15 ? 'winTV' : q < 0.23 ? 'winLit2' : q < 0.31 ? 'winLit' : 'winDark') : (q < 0.06 ? 'winCurt' : q < 0.08 ? 'winTV' : q < 0.1 ? 'winLit2' : 'winDark'); }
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
      const tex = r01(99) < (wood ? 0.2 : 0.62) ? 'rooftile' : 'rooftin', rt = tex === 'rooftin' && r01(98) < 0.3 ? [0.62, 0.95, 0.8] : white;
      try {
        const O = outer.map(v2), I = inner.map(v2), all = O.concat(I), tris = THREE.ShapeUtils.triangulateShape(O, [I]), no = O.length;
        const rg = M.g(tex);
        const yTop = claimY(top + b.rh, inner);
        tris.forEach((t) => {
          const q = t.map((k) => [all[k].x, k < no ? top : yTop, all[k].y]);
          // a triangle between three ridge points is part of the flat top: same height, same mapping as the top itself
          if (t.every((k) => k >= no)) { rg.tri(q[0], q[1], q[2], [q[0][0] / 3, q[0][2] / 3], [q[1][0] / 3, q[1][2] / 3], [q[2][0] / 3, q[2][2] / 3], rt, up); return; }
          rg.tri(q[0], q[1], q[2], [q[0][0] / 3, q[0][2] / 3 + q[0][1] / 3], [q[1][0] / 3, q[1][2] / 3 + q[1][1] / 3], [q[2][0] / 3, q[2][2] / 3 + q[2][1] / 3], rt, upNormal(q));
        });
        flatPoly(rg, inner.slice().reverse(), [], yTop, rt, up);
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
  const lampGlow = lampHalos.build(); lampGlow.name = 'lamp-halos'; group.add(lampGlow);
  return { group, heightAt, waterAt, parkAt, deckAt, roads, tracks, foot, bounds: { X0, Z0, WX, WZ }, lamps, stats: { tiles: tiles.size, tris: Math.round(tris), buildings: built, wallCuts, lamps: lamps.length } };
}

// Vanšu tilts (1981): one A-shaped pylon by the Ķīpsala bank, the deck hung from it on fans of stays.
// GUESS: proportions from memory (pylon about 109 m, main span about 312 m); the stays are single lines.
function vansuPylon(dk, tileOf, wire) {
  const [ax, ay, ux, uy, L, Wd] = dk.ax, cx = ax, cz = -ay, dx = ux, dz = -uy, px = -dz, pz = dx;   // d = along the deck (east), p = across
  const s0 = -L / 2 + 26, bx = cx + dx * s0, bz = cz + dz * s0, half = Math.min(Wd, 30) / 2 + 2.5, H1 = 74, H2 = 109;
  const g = tileOf(bx, bz).g('flat'), tint = [0.74, 0.74, 0.72];
  const prism = (a, ra, b, rb) => {   // a tapered square column from point a (half-size ra) to point b (half-size rb)
    const c = (q, r, i) => [q[0] + (i & 1 ? r : -r) * dx + (i & 2 ? r : -r) * px, q[1], q[2] + (i & 1 ? r : -r) * dz + (i & 2 ? r : -r) * pz];
    [[0, 1], [1, 3], [3, 2], [2, 0]].forEach(([i, j]) => g.quad(c(b, rb, i), c(b, rb, j), c(a, ra, j), c(a, ra, i), [0, 0, 1, 1], tint));
  };
  for (const sgn of [-1, 1]) prism([bx + px * half * sgn, -2.6, bz + pz * half * sgn], 2.4, [bx + px * 2.2 * sgn, H1, bz + pz * 2.2 * sgn], 1.9);
  prism([bx, H1 - 4, bz], 3.6, [bx, H2, bz], 1.6);
  for (let i = 0; i < 12; i++) {       // river side fan, then the back stays over Ķīpsala
    const y = H1 + 2 + i * 2.6, s = s0 + 36 + i * 23; if (s > L / 2 - 6) break;
    for (const sgn of [-1, 1]) wire.push(bx, y, bz, cx + dx * s + px * 1.2 * sgn, 1.0, cz + dz * s + pz * 1.2 * sgn);
  }
  for (let i = 0; i < 6; i++) { const y = H1 + 6 + i * 5, s = s0 - 26 - i * 18; for (const sgn of [-1, 1]) wire.push(bx, y, bz, cx + dx * s + px * 1.2 * sgn, 1.0, cz + dz * s + pz * 1.2 * sgn); }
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
