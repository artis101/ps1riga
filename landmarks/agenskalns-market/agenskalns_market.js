// Āgenskalns Market (Āgenskalna tirgus), Nometņu iela 64, Rīga. Red-brick market hall, begun 1911, opened 1925.
// Procedural low-poly / PS1-style model. No external assets: every texture is painted here.
//
// Units: metres. Origin: centre of the map footprint at street level. +Y up. The returned group is already
// turned to true north (north = -Z) and carries userData.mapPosition for the shared map frame.
// Inside the group the building is modelled in its own frame: +X runs along the hall away from Nometņu iela,
// the head building with the main front faces -X (west-south-west, towards Nometņu iela).
//
// Usage:
//   import { createAgenskalnsMarket } from './agenskalns_market.js';
//   scene.add(createAgenskalnsMarket());
//
// Sourced: the footprint (Overture / OSM building fd131fcd, 1,854 m2), its mapped height (10.9 m, two floors,
//          gabled roof), red brick, the hall-behind-a-head-building layout, the main front on Nometņu iela.
// GUESSED (first pass, from memory, no photo reference could be fetched): every height, the basilica section
//          (aisles + clerestory), bay rhythm, arched windows, the two corner towers, the front gable and its big
//          window, tin roofs, the sign. See README.md.
import * as THREE from 'three';

export const MAP_CENTER_XY = [-2202.7, -1437.5];   // x east, y north in the shared map frame
export const AXIS_DEG = 28.97;                     // hall axis, counter-clockwise from east (measured on the footprint)
// footprint in the building frame (x along the hall, z across), simplified from the map outline
export const PLAN = {
  head: { x0: -31.0, x1: -19.5, z0: -17.9, z1: 16.7, eave: 9.6, ridge: 12.4 },
  hall: { x0: -19.5, x1: 27.6, z0: -13.7, z1: 13.9, aisle: 6.0, nave: 6.5, lean: 7.4, clere: 9.4, ridge: 11.6 },
  tail: { x0: 27.6, x1: 33.0, z0: -14.2, z1: 16.3, eave: 7.4, ridge: 9.6 },
};

// ---------------------------------------------------------------- textures (canvas -> DataTexture, nearest)
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function canvasTex(w, h, paint, tiling) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); paint(x);
  const src = x.getImageData(0, 0, w, h).data, out = new Uint8Array(w * h * 4);
  for (let r = 0; r < h; r++) out.set(src.subarray((h - 1 - r) * w * 4, (h - r) * w * 4), r * w * 4);   // row 0 = bottom, so v runs up
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  if (tiling) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.NearestMipmapNearestFilter; t.generateMipmaps = true; }
  else { t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; }
  t.needsUpdate = true;
  return t;
}

function bricks(x, X, Y, W, H, r, base = [150, 62, 48]) {
  x.fillStyle = `rgb(${base[0] - 34},${base[1] - 8},${base[2] - 4})`; x.fillRect(X, Y, W, H);          // mortar, dark and sooty
  for (let j = 0; j * 4 < H; j++) for (let i = -1; i * 8 < W; i++) {
    const k = 0.82 + r() * 0.3, bx = X + i * 8 + (j % 2) * 4, by = Y + j * 4;
    x.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`;
    const x0 = Math.max(X, bx), x1 = Math.min(X + W, bx + 7); if (x1 > x0) x.fillRect(x0, by, x1 - x0, Math.min(3, Y + H - by));
  }
}
const PLASTER = 'rgb(214,206,188)', PLASTER_D = 'rgb(176,168,152)', GLASS = ['#18203a', '#2c3a5c'], FRAME = 'rgb(226,220,204)';
function archWindow(x, x0, y0, x1, y1, bars) {       // white surround, dark glass, glazing bars; y0 = top of the arch
  const R = (x1 - x0) / 2, shape = (g, d) => { g.beginPath(); g.moveTo(x0 - d, y1); g.lineTo(x0 - d, y0 + R); g.arc(x0 + R, y0 + R, R + d, Math.PI, 0); g.lineTo(x1 + d, y1); g.closePath(); };
  shape(x, 3); x.fillStyle = PLASTER; x.fill();
  shape(x, 0); const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, GLASS[0]); g.addColorStop(1, GLASS[1]); x.fillStyle = g; x.fill();
  x.save(); shape(x, 0); x.clip(); x.fillStyle = FRAME;
  for (let i = 1; i < bars; i++) x.fillRect(Math.round(x0 + (x1 - x0) * i / bars) - 1, y0, 1, y1 - y0);
  for (let yy = y0 + R; yy < y1 - 3; yy += Math.max(7, (y1 - y0 - R) / 3)) x.fillRect(x0, Math.round(yy), x1 - x0, 1);
  x.restore();
  x.fillStyle = PLASTER; x.fillRect(x0 - 4, y1, x1 - x0 + 8, 3); x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(x0 - 4, y1 + 3, x1 - x0 + 8, 1);
}

let MATS = null;
export function getMaterials() {
  if (MATS) return MATS;
  // facade atlas, 256 x 256. Tiles: tall bay, door bay, blank bay (64 x 128 each), clerestory strip (64 x 48),
  // the big gable window (128 x 128), the sign (128 x 24)
  const atlas = canvasTex(256, 256, (x) => {
    const r = rng(1925);
    const bay = (X, kind) => {
      bricks(x, X, 0, 64, 128, r);
      x.fillStyle = PLASTER; x.fillRect(X, 0, 64, 5); x.fillStyle = PLASTER_D; x.fillRect(X, 5, 64, 2);              // cornice band
      x.fillStyle = PLASTER; x.fillRect(X, 26, 64, 2);                                                                  // string course
      x.fillStyle = 'rgb(124,120,114)'; x.fillRect(X, 116, 64, 12); x.fillStyle = 'rgb(98,94,90)'; x.fillRect(X, 116, 64, 1);   // granite plinth
      x.fillStyle = `rgb(120,48,38)`; x.fillRect(X, 7, 3, 109); x.fillRect(X + 61, 7, 3, 109);                          // brick pilaster strips at the bay edges
      if (kind === 'win') archWindow(x, X + 16, 36, X + 48, 100, 3);
      if (kind === 'door') {
        archWindow(x, X + 12, 34, X + 52, 116, 2);
        x.fillStyle = 'rgb(58,40,30)'; x.fillRect(X + 12, 70, 40, 46); x.fillStyle = 'rgb(40,28,22)'; x.fillRect(X + 31, 70, 2, 46);
        for (let k = 0; k < 2; k++) { x.fillStyle = 'rgb(72,50,36)'; x.fillRect(X + 15 + k * 20, 74, 14, 16); x.fillRect(X + 15 + k * 20, 94, 14, 18); }
        x.fillStyle = PLASTER; x.fillRect(X + 12, 68, 40, 2);
      }
      for (let i = 0; i < 5; i++) { x.fillStyle = 'rgba(30,24,22,0.10)'; x.fillRect(X + (r() * 56 | 0), 8 + (r() * 90 | 0), 3 + (r() * 6 | 0), 14 + (r() * 22 | 0)); }   // soot streaks
    };
    bay(0, 'win'); bay(64, 'door'); bay(128, 'blank');
    // clerestory strip at (192, 0), 64 x 48: a low segmental window
    bricks(x, 192, 0, 64, 48, r); x.fillStyle = PLASTER; x.fillRect(192, 0, 64, 4); x.fillRect(192, 44, 64, 4);
    x.fillStyle = PLASTER; x.fillRect(204, 11, 40, 27); x.fillStyle = GLASS[0]; x.fillRect(207, 14, 34, 21);
    x.fillStyle = FRAME; for (let i = 1; i < 4; i++) x.fillRect(207 + Math.round(34 * i / 4), 14, 1, 21); x.fillRect(207, 24, 34, 1);
    // big gable window at (0, 128), 128 x 128
    bricks(x, 0, 128, 128, 128, r);
    x.fillStyle = PLASTER; x.fillRect(0, 250, 128, 6);
    archWindow(x, 26, 142, 102, 236, 6);
    // sign at (128, 128), 128 x 24: white board, dark letters
    x.fillStyle = 'rgb(222,216,198)'; x.fillRect(128, 128, 128, 24); x.fillStyle = 'rgb(60,40,32)'; x.fillRect(128, 128, 128, 1); x.fillRect(128, 151, 128, 1);
    x.fillStyle = 'rgb(46,40,44)'; x.font = 'bold 13px "Courier New", monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('ĀGENSKALNA TIRGUS', 192, 141, 122);
    // plain brick at (128, 160), 64 x 64 (gable triangles, tower tops)
    bricks(x, 128, 160, 64, 64, r); x.fillStyle = PLASTER; x.fillRect(128, 160, 64, 3);
  }, false);
  const roof = canvasTex(64, 64, (x) => {     // standing-seam tin, oxide red gone dull, snow in the seams
    const r = rng(77); x.fillStyle = 'rgb(158,104,88)'; x.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 64; i += 8) { x.fillStyle = 'rgb(118,76,66)'; x.fillRect(i, 0, 1, 64); x.fillStyle = 'rgb(184,128,110)'; x.fillRect(i + 1, 0, 1, 64); }
    for (let i = 0; i < 26; i++) { x.fillStyle = r() < 0.5 ? 'rgba(60,40,36,0.25)' : 'rgba(170,150,140,0.18)'; x.fillRect(r() * 60 | 0, r() * 60 | 0, 2 + (r() * 5 | 0), 4 + (r() * 12 | 0)); }
    for (let i = 0; i < 12; i++) { x.fillStyle = 'rgba(232,236,246,0.85)'; x.fillRect((r() * 8 | 0) * 8 + 2, r() * 58 | 0, 5, 2 + (r() * 3 | 0)); }
  }, true);
  const mk = (map) => new THREE.MeshLambertMaterial({ map, side: THREE.FrontSide });
  MATS = { wall: mk(atlas), roof: new THREE.MeshLambertMaterial({ map: roof, side: THREE.DoubleSide }) };
  return MATS;
}

// atlas tiles as [u0, v0, u1, v1] with v up
const T = (px, py, w, h) => [(px + 0.5) / 256, 1 - (py + h - 0.5) / 256, (px + w - 0.5) / 256, 1 - (py + 0.5) / 256];
const TILE = { win: T(0, 0, 64, 128), door: T(64, 0, 64, 128), blank: T(128, 0, 64, 128), clere: T(192, 0, 64, 48), big: T(0, 128, 128, 128), sign: T(128, 128, 128, 24), brick: T(128, 160, 64, 64) };

// ---------------------------------------------------------------- geometry helpers
class Geo {
  constructor() { this.p = []; this.u = []; this.n = []; this.i = []; }
  // a, b, c, d = bottom-left, bottom-right, top-right, top-left as seen from the visible side
  quad(a, b, c, d, uv) {
    const k = this.p.length / 3, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const l = Math.hypot(...n) || 1; n = n.map((v) => v / l);
    for (const q of [a, b, c, d]) { this.p.push(...q); this.n.push(...n); }
    this.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  tri(a, b, c, ua, ub, uc) {
    const k = this.p.length / 3, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const l = Math.hypot(...n) || 1; n = n.map((v) => v / l);
    for (const q of [a, b, c]) { this.p.push(...q); this.n.push(...n); }
    this.u.push(...ua, ...ub, ...uc); this.i.push(k, k + 1, k + 2);
  }
  mesh(mat, name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setIndex(this.i);
    const m = new THREE.Mesh(g, mat); m.name = name; return m;
  }
}

export function createAgenskalnsMarket() {
  const M = getMaterials(), W = new Geo(), R = new Geo();
  const { head: H, hall: A, tail: E } = PLAN;
  // A wall from (xa, za) to (xb, zb), seen from outside with a on the left, split into bays of about `bayW` metres.
  // `pick(i, n)` names the tile of bay i. Tiles are stretched to the storey height (y0..y1).
  const wall = (xa, za, xb, zb, y0, y1, bayW, pick) => {
    const L = Math.hypot(xb - xa, zb - za), n = Math.max(1, Math.round(L / bayW));
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, p = (t, y) => [xa + (xb - xa) * t, y, za + (zb - za) * t];
      W.quad(p(t0, y0), p(t1, y0), p(t1, y1), p(t0, y1), TILE[pick ? pick(i, n) : 'win']);
    }
  };
  const mid = (i, n) => (i === (n >> 1) ? 'door' : 'win');
  const ends = (i, n) => (i === 0 || i === n - 1 ? 'blank' : 'win');

  // ---- the hall: aisles, lean-to roofs, clerestory, nave roof (a basilica section)
  const hx0 = A.x0 - 0.3, hx1 = A.x1 + 0.3;       // runs a little into the head and tail buildings, so no end faces show
  wall(hx1, A.z0, hx0, A.z0, 0, A.aisle, 3.4, (i, n) => (i % 5 === 2 ? 'door' : 'win'));       // -z side (north-west)
  wall(hx0, A.z1, hx1, A.z1, 0, A.aisle, 3.4, (i, n) => (i % 5 === 2 ? 'door' : 'win'));       // +z side (south-east)
  for (const s of [-1, 1]) {
    const zo = s < 0 ? A.z0 - 0.35 : A.z1 + 0.35, zi = s * A.nave, ru = (hx1 - hx0) / 4;
    const a = [hx0, A.aisle - 0.12, zo], b = [hx1, A.aisle - 0.12, zo], c = [hx1, A.lean, zi], d = [hx0, A.lean, zi];
    if (s < 0) R.quad(b, a, d, c, [0, 0, ru, 2]); else R.quad(a, b, c, d, [0, 0, ru, 2]);       // lean-to roof over the aisle
    if (s < 0) wall(hx1, zi, hx0, zi, A.lean, A.clere, 3.4, () => 'clere'); else wall(hx0, zi, hx1, zi, A.lean, A.clere, 3.4, () => 'clere');
    const nx0 = H.x0 + 7.0, e = [nx0, A.clere - 0.15, s * (A.nave + 0.4)], f = [hx1 + 0.25, A.clere - 0.15, s * (A.nave + 0.4)], g = [hx1 + 0.25, A.ridge, 0], h = [nx0, A.ridge, 0];
    if (s < 0) R.quad(f, e, h, g, [0, 0, ru, 2]); else R.quad(e, f, g, h, [0, 0, ru, 2]);       // nave roof, run into the head building's roof
  }
  // the nave's end over the tail building: clerestory wall + gable
  { const x = hx1, z = A.nave, b = TILE.brick;
    W.quad([x, A.lean - 1.2, z], [x, A.lean - 1.2, -z], [x, A.clere, -z], [x, A.clere, z], TILE.clere);
    W.tri([x, A.clere, z], [x, A.clere, -z], [x, A.ridge - 0.1, 0], [b[0], b[1]], [b[2], b[1]], [(b[0] + b[2]) / 2, b[3]]); }

  // ---- the head building on Nometņu iela: two storeys, hipped roof, front gable with the big window, two corner towers
  const st = H.eave / 2;
  for (const [y0, y1] of [[0, st], [st, H.eave]]) {
    wall(H.x0, H.z0, H.x0, H.z1, y0, y1, 3.3, y0 ? ends : (i, n) => (i === 2 || i === n - 3 ? 'door' : ends(i, n)));   // front, faces -x
    wall(H.x0, H.z1, H.x1, H.z1, y0, y1, 3.6, y0 ? null : mid);                                  // +z side
    wall(H.x1, H.z0, H.x0, H.z0, y0, y1, 3.6, y0 ? null : mid);                                  // -z side
    wall(H.x1, H.z1, H.x1, H.z0, y0, y1, 3.6, () => 'blank');                                    // back, mostly behind the hall
  }
  { const xr = (H.x0 + H.x1) / 2, o = 0.4, zr0 = H.z0 + 6, zr1 = H.z1 - 6, y = H.eave - 0.1, t = H.ridge;
    const A0 = [H.x0 - o, y, H.z0 - o], B0 = [H.x1 + o, y, H.z0 - o], C0 = [H.x1 + o, y, H.z1 + o], D0 = [H.x0 - o, y, H.z1 + o], r0 = [xr, t, zr0], r1 = [xr, t, zr1];
    R.quad(D0, A0, r0, r1, [0, 0, 9, 2]); R.quad(B0, C0, r1, r0, [0, 0, 9, 2]);                  // front and back slopes
    R.tri(A0, B0, r0, [0, 0], [3, 0], [1.5, 2]); R.tri(C0, D0, r1, [0, 0], [3, 0], [1.5, 2]);    // hips
  }
  { // front gable: a shallow risalit, the big arched window, the sign, its own little roof
    const x = H.x0 - 0.6, z = 6.0, top = H.eave + 0.4, peak = H.ridge + 0.9, b = TILE.brick;
    W.quad([x, 0, -z], [x, 0, z], [x, 4.4, z], [x, 4.4, -z], TILE.door);
    W.quad([x, 4.4, -z], [x, 4.4, z], [x, top, z], [x, top, -z], TILE.big);
    W.tri([x, top, -z], [x, top, z], [x, peak, 0], [b[0], b[1]], [b[2], b[1]], [(b[0] + b[2]) / 2, b[3]]);
    W.quad([H.x0, 0, -z], [x, 0, -z], [x, top, -z], [H.x0, top, -z], TILE.blank); W.quad([x, 0, z], [H.x0, 0, z], [H.x0, top, z], [x, top, z], TILE.blank);   // cheeks
    W.quad([x - 0.06, 4.45, -3.6], [x - 0.06, 4.45, 3.6], [x - 0.06, 5.8, 3.6], [x - 0.06, 5.8, -3.6], TILE.sign);
    const xb = (H.x0 + H.x1) / 2 + 1.2, e = 0.35;
    R.quad([x - e, top - 0.12, z + e], [xb, top - 0.12, z + e], [xb, peak, 0], [x - e, peak, 0], [0, 0, 2, 1.5]);
    R.quad([xb, top - 0.12, -z - e], [x - e, top - 0.12, -z - e], [x - e, peak, 0], [xb, peak, 0], [0, 0, 2, 1.5]);
  }
  for (const s of [-1, 1]) {   // corner towers with tented roofs
    const zc = s < 0 ? H.z0 + 2.0 : H.z1 - 2.0, xc = H.x0 + 2.0, h = 2.45, top = H.eave + 2.2, tip = top + 3.6;
    const x0 = xc - h, x1 = xc + h, z0 = zc - h, z1 = zc + h;
    for (const [y0, y1, k] of [[0, st, 'win'], [st, H.eave, 'win'], [H.eave, top, 'clere']]) {
      wall(x0, z0, x0, z1, y0, y1, 9, () => k); wall(x0, z1, x1, z1, y0, y1, 9, () => k); wall(x1, z1, x1, z0, y0, y1, 9, () => k); wall(x1, z0, x0, z0, y0, y1, 9, () => k);
    }
    const o = 0.3, c = [[x0 - o, top - 0.08, z0 - o], [x0 - o, top - 0.08, z1 + o], [x1 + o, top - 0.08, z1 + o], [x1 + o, top - 0.08, z0 - o]];
    for (let i = 0; i < 4; i++) R.tri(c[i], c[(i + 1) % 4], [xc, tip, zc], [0, 0], [1, 0], [0.5, 1.2]);
  }

  // ---- the tail building at the far end: two low storeys, hipped roof
  const et = E.eave / 2;
  for (const [y0, y1] of [[0, et], [et, E.eave]]) {
    wall(E.x1, E.z1, E.x1, E.z0, y0, y1, 3.4, y0 ? null : mid);                                  // far end, faces +x
    wall(E.x0, E.z1, E.x1, E.z1, y0, y1, 2.7, () => 'win'); wall(E.x1, E.z0, E.x0, E.z0, y0, y1, 2.7, () => 'win');
    wall(E.x0, E.z0, E.x0, E.z1, y0, y1, 3.4, () => 'blank');                                    // towards the hall
  }
  { const xr = (E.x0 + E.x1) / 2, o = 0.35, y = E.eave - 0.1, t = E.ridge, zr0 = E.z0 + 3, zr1 = E.z1 - 3;
    const A0 = [E.x0 - o, y, E.z0 - o], B0 = [E.x1 + o, y, E.z0 - o], C0 = [E.x1 + o, y, E.z1 + o], D0 = [E.x0 - o, y, E.z1 + o], r0 = [xr, t, zr0], r1 = [xr, t, zr1];
    R.quad(D0, A0, r0, r1, [0, 0, 8, 1.5]); R.quad(B0, C0, r1, r0, [0, 0, 8, 1.5]);
    R.tri(A0, B0, r0, [0, 0], [2, 0], [1, 1.5]); R.tri(C0, D0, r1, [0, 0], [2, 0], [1, 1.5]);
  }

  const body = new THREE.Group(); body.name = 'agenskalns-market-body';
  body.add(W.mesh(M.wall, 'walls'), R.mesh(M.roof, 'roofs'));
  body.rotation.y = THREE.MathUtils.degToRad(AXIS_DEG);
  const root = new THREE.Group(); root.name = 'agenskalns-market'; root.add(body);
  root.userData = {
    name: 'Āgenskalna tirgus', mapCenterXY: MAP_CENTER_XY, mapPosition: [MAP_CENTER_XY[0], 0, -MAP_CENTER_XY[1]],
    axisDeg: AXIS_DEG, heightM: PLAN.head.ridge + 0.9, triangles: (W.i.length + R.i.length) / 3,
  };
  return root;
}
export default createAgenskalnsMarket;
