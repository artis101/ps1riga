// Rīga 1994 characters: the one shared texture atlas, painted in code (no third-party art).
// 512 x 512, 8 x 8 tiles of 64 px, nearest filtering. Every tile is a light "detail" image that is
// multiplied by the vertex colour, so one tile serves any colour of the same garment.
// Alpha is a tint mask, as in art-direction/colville-ps1.js: 255 = multiplied by the vertex colour,
// 128 = drawn as painted (zips, buttons, white stripes, eye whites). Nothing is transparent.
// Tile rows are bottom-up: y = 0 is the hem / chin, y = 63 the collar / crown. x = 32 is the front centre,
// x = 0 / 63 the back seam, x = 16 the wearer's right side, x = 48 the left.
import * as THREE from 'three';

export const TS = 64, AW = 512;
export const TILE = {
  plain: 0, leather: 1, puffer: 2, coat: 3, track: 4, stripe: 5, sweater: 6, jeans: 7,
  jeansTop: 8, slacks: 9, slacksTop: 10, skirt: 11, fur: 12, knit: 13, shoe: 14, hair: 15,
  denim: 16, blazer: 17, quilt: 18, check: 19, bag: 20, skin: 21, hand: 22, scarf: 23,
  boot: 24, trainer: 25, plaid: 26, tights: 27, leatherSleeve: 28, pufferSleeve: 29, furcoat: 30, shirt: 31,
  face0: 48,
};
// 16 faces: index = sex * 8 + variant. See FACES below.
export const FACES = [
  { sex: 'm', age: 0.2 }, { sex: 'm', age: 0.35, stubble: 1 }, { sex: 'm', age: 0.45, moustache: 1 }, { sex: 'm', age: 0.3, brow: 2 },
  { sex: 'm', age: 0.6, glasses: 1 }, { sex: 'm', age: 0.75, moustache: 1 }, { sex: 'm', age: 0.9 }, { sex: 'm', age: 0.5, beard: 1 },
  { sex: 'f', age: 0.2 }, { sex: 'f', age: 0.3, lips: 2 }, { sex: 'f', age: 0.25, lips: 1, shadow: 1 }, { sex: 'f', age: 0.45, lips: 1 },
  { sex: 'f', age: 0.6, glasses: 1 }, { sex: 'f', age: 0.75 }, { sex: 'f', age: 0.92 }, { sex: 'f', age: 0.5, lips: 2, shadow: 1 },
];

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function painter(D, i) {
  const x0 = (i % 8) * TS, y0 = ((i / 8) | 0) * TS, R = rng(977 + i * 131);
  const rgb = (c) => (typeof c === 'number' ? [c, c, c] : c);
  const P = {
    R,
    set(x, y, c, a = 255) { x |= 0; y |= 0; if (x < 0 || x > 63 || y < 0 || y > 63) return; const k = ((y0 + y) * AW + x0 + x) * 4; c = rgb(c); D[k] = c[0]; D[k + 1] = c[1]; D[k + 2] = c[2]; D[k + 3] = a; },
    mul(x, y, c) { x |= 0; y |= 0; if (x < 0 || x > 63 || y < 0 || y > 63) return; const k = ((y0 + y) * AW + x0 + x) * 4; c = rgb(c); D[k] = Math.min(255, D[k] * c[0]); D[k + 1] = Math.min(255, D[k + 1] * c[1]); D[k + 2] = Math.min(255, D[k + 2] * c[2]); },
    fill(fn, a = 255) { for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const c = fn(x, y); if (c !== undefined) P.set(x, y, c, a); } },
    rect(xa, ya, xb, yb, c, a = 255) { for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) P.set(x, y, c, a); },
    mrect(xa, ya, xb, yb, c) { for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) P.mul(x, y, c); },
    line(xa, ya, xb, yb, c, a = 255) { const n = Math.max(Math.abs(xb - xa), Math.abs(yb - ya)) || 1; for (let k = 0; k <= n; k++) P.set(Math.round(xa + (xb - xa) * k / n), Math.round(ya + (yb - ya) * k / n), c, a); },
    mline(xa, ya, xb, yb, c) { const n = Math.max(Math.abs(xb - xa), Math.abs(yb - ya)) || 1; for (let k = 0; k <= n; k++) P.mul(Math.round(xa + (xb - xa) * k / n), Math.round(ya + (yb - ya) * k / n), c); },
    sym(fn) { fn(1); fn(-1); },           // mirrored about the front centre: x = 32 + s * dx (use X(s, dx))
  };
  return P;
}
const X = (s, dx) => (s > 0 ? 32 + dx : 31 - dx);
// soft value noise for stonewash / wear
function blot(R) { const g = []; for (let i = 0; i < 81; i++) g.push(R()); return (x, y) => { const fx = x / 8, fy = y / 8, ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy; const a = g[iy * 9 + ix], b = g[iy * 9 + ix + 1], c = g[iy * 9 + 9 + ix], d = g[iy * 9 + 10 + ix]; return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }; }

const METAL = [156, 154, 146], WHITE = [226, 222, 208], DARK = [42, 40, 38];

const PAINT = {
  plain(P) { P.fill((x, y) => 230 + ((x + y) & 1) * 5 + P.R() * 10); },
  skin(P) { P.fill(() => 236 + P.R() * 8); },
  tights(P) { P.fill((x) => 214 + (Math.abs(x - 32) < 5 ? 26 : Math.abs(x - 32) < 10 ? 12 : 0) + P.R() * 6); },
  hand(P) { P.fill(() => 234 + P.R() * 8); for (const x of [10, 22, 42, 54]) P.mline(x, 6, x, 22, 0.86); },
  leather(P) {
    P.fill(() => 222 + P.R() * 12);
    for (let k = 0; k < 14; k++) { const x = 4 + P.R() * 56, y = 8 + P.R() * 40, l = 3 + P.R() * 6, d = P.R() < 0.5 ? 1 : -1; P.mline(x, y, x + l, y + d * l * 0.6, 0.86); P.mline(x, y + 1, x + l, y + d * l * 0.6 + 1, 1.08); }
    for (let y = 14; y < 50; y++) for (const x of [22, 41]) if ((y + x) % 3) P.mul(x, y, 1.12);                   // dull sheen
    for (let x = 0; x < 64; x++) for (let y = 0; y < 6; y++) P.set(x, y, x % 3 === 0 ? 176 : 214);                  // knitted waistband
    P.sym((s) => { P.line(X(s, 9), 22, X(s, 16), 16, 150); P.line(X(s, 9), 21, X(s, 16), 15, 240);                 // slanted pockets
      for (let y = 50; y < 64; y++) { const w = (y - 48) * 0.8; for (let d = 1; d < w + 3; d++) P.set(X(s, d), y, d > w ? 160 : 204); } });   // lapels
    P.rect(31, 6, 32, 54, METAL, 128); for (let y = 7; y < 54; y += 2) P.set(31, y, [110, 108, 102], 128);          // zip
    for (let y = 56; y < 64; y++) for (let d = 0; d < (y - 55) * 0.5; d++) P.sym((s) => P.set(X(s, d), y, [196, 190, 176], 128));   // jumper at the throat
  },
  leatherSleeve(P) {
    P.fill(() => 222 + P.R() * 12);
    for (let k = 0; k < 16; k++) { const x = P.R() * 60, y = 22 + P.R() * 20, l = 3 + P.R() * 7; P.mline(x, y, x + l, y + (P.R() - 0.5) * 3, 0.84); P.mline(x, y + 1, x + l, y + 1, 1.08); }
    for (let x = 0; x < 64; x++) for (let y = 0; y < 5; y++) P.set(x, y, x % 3 === 0 ? 176 : 214);
    for (let y = 8; y < 60; y++) if (y % 3) P.mul(32, y, 1.1);
  },
  puffer(P) {
    P.fill((x, y) => { const b = y % 9; return b === 0 ? 162 : 196 + b * 7 + P.R() * 6; });
    P.rect(30, 0, 33, 63, 206); P.rect(31, 0, 31, 63, 170); for (let y = 4; y < 60; y += 9) P.rect(33, y, 33, y + 1, METAL, 128);   // storm flap + snaps
    P.rect(0, 56, 63, 63, 236); P.rect(0, 56, 63, 56, 170);
    P.sym((s) => P.line(X(s, 10), 20, X(s, 17), 17, 160));
  },
  pufferSleeve(P) { P.fill((x, y) => { const b = y % 9; return b === 0 ? 162 : 196 + b * 7 + P.R() * 6; }); P.rect(0, 0, 63, 3, 180); },
  coat(P) {
    P.fill((x, y) => 224 + ((x * 3 + y) % 4 === 0 ? -10 : 0) + P.R() * 8);
    P.line(36, 0, 36, 47, 176); P.line(37, 0, 37, 47, 240);                                                          // front overlap
    for (let y = 45; y < 64; y++) { const w = (y - 44) * 0.5; P.sym((s) => { for (let d = 0; d < w; d++) P.set(X(s, d), y, ((d + y) >> 1) % 3 ? [112, 106, 98] : [146, 138, 124], 128); P.set(X(s, w | 0), y, 150); for (let d = 1; d < 5; d++) P.mul(X(s, (w | 0) + d), y, 0.9); }); }   // lapels and a checked scarf
    for (const y of [38, 28, 18]) for (const x of [28, 40]) P.rect(x, y, x + 1, y + 1, DARK, 128);                    // double-breasted buttons
    P.sym((s) => { P.line(X(s, 12), 22, X(s, 20), 22, 172); P.line(X(s, 12), 21, X(s, 20), 21, 240); });
    P.rect(0, 0, 63, 1, 184); P.line(0, 2, 0, 30, 180); P.line(63, 2, 63, 30, 180);                                 // hem, back vent
  },
  furcoat(P) {
    P.fill(() => 212 + P.R() * 16);
    for (let k = 0; k < 420; k++) { const x = P.R() * 64, y = P.R() * 64, l = 2 + P.R() * 3, v = P.R() < 0.5 ? 0.8 : 1.14; for (let j = 0; j < l; j++) P.mul(x, y - j, v); }
    P.line(33, 0, 33, 52, 168);
  },
  fur(P) { P.fill(() => 212 + P.R() * 16); for (let k = 0; k < 420; k++) { const x = P.R() * 64, y = P.R() * 64, l = 2 + P.R() * 3, v = P.R() < 0.5 ? 0.78 : 1.15; for (let j = 0; j < l; j++) P.mul(x, y - j, v); } },
  track(P) {
    P.fill((x, y) => 232 + ((x + y) & 1) * 4 + P.R() * 6);
    P.rect(0, 38, 63, 49, WHITE, 128); P.rect(0, 36, 63, 36, WHITE, 128);                                           // colour-block chest, shell-suit fashion
    for (let x = 0; x < 64; x++) for (let y = 0; y < 5; y++) P.set(x, y, x % 3 === 0 ? 186 : 222);
    P.rect(0, 56, 63, 63, 214); P.rect(0, 59, 63, 60, WHITE, 128);
    P.rect(31, 5, 32, 63, [206, 204, 196], 128); for (let y = 6; y < 63; y += 2) P.set(32, y, [150, 150, 146], 128);
  },
  stripe(P) {                                                                                                       // sleeve or leg with two side stripes (wearer's outer side)
    P.fill((x, y) => 232 + ((x + y) & 1) * 4 + P.R() * 6);
    P.rect(13, 0, 14, 63, WHITE, 128); P.rect(17, 0, 18, 63, WHITE, 128);
    for (let x = 0; x < 64; x++) for (let y = 0; y < 4; y++) P.set(x, y, x % 3 === 0 ? 186 : 222);
  },
  sweater(P) {
    P.fill((x, y) => ((x + (y >> 1)) & 1 ? 216 : 234) + P.R() * 5);
    for (let x = 0; x < 64; x++) { for (let y = 0; y < 6; y++) P.set(x, y, x % 3 === 0 ? 180 : 220); for (let y = 58; y < 64; y++) P.set(x, y, x % 3 === 0 ? 184 : 224); }
    const O = [224, 214, 188];
    for (let x = 0; x < 64; x++) {                                                                                  // ornament band, in the manner of Latvian mitten patterns
      P.set(x, 27, O, 128); P.set(x, 45, O, 128);
      for (let y = 30; y < 43; y++) { const dx = Math.abs((x % 12) - 6), dy = Math.abs(y - 36); if (dx + dy === 5 || dx + dy === 2 || (dx === 0 && dy === 0)) P.set(x, y, O, 128); }
      if ((x + 48) % 4 < 2) P.set(x, 49, O, 128); else P.set(x, 50, O, 128);
      if (x % 4 < 2) P.set(x, 23, O, 128); else P.set(x, 22, O, 128);
    }
  },
  jeans(P) {
    const b = blot(P.R); P.fill((x, y) => 196 + b(x, y) * 44 + ((x + y) & 1) * 6 + (Math.abs(x - 32) < 9 && y > 26 && y < 42 ? 12 : 0));
    for (const x of [15, 47]) { P.line(x, 0, x, 63, 244); P.line(x + 1, 0, x + 1, 63, 176); }
    P.rect(0, 0, 63, 2, 186); P.line(0, 3, 63, 3, 240);
  },
  jeansTop(P) {
    const b = blot(P.R); P.fill((x, y) => 196 + b(x, y) * 44 + ((x + y) & 1) * 6);
    P.rect(0, 52, 63, 60, [78, 54, 38], 128); P.rect(30, 52, 34, 60, [176, 164, 120], 128); P.rect(31, 54, 33, 58, [78, 54, 38], 128);   // belt, buckle
    for (const x of [8, 22, 42, 56]) P.rect(x, 51, x, 61, 176);
    P.line(33, 22, 33, 51, 170); P.line(34, 22, 34, 51, 240);
    P.sym((s) => { for (let k = 0; k <= 10; k++) P.set(X(s, 8 + k), 51 - Math.round(k * k * 0.11), 170); });
    for (const xa of [3, 51]) { P.line(xa, 44, xa + 9, 44, 172); P.line(xa, 44, xa, 30, 172); P.line(xa + 9, 44, xa + 9, 30, 172); P.line(xa, 30, xa + 4, 27, 172); P.line(xa + 9, 30, xa + 5, 27, 172); }
  },
  slacks(P) { P.fill((x, y) => 224 + ((x + y * 2) % 3 === 0 ? -8 : 0) + P.R() * 6); P.line(32, 0, 32, 63, 246); P.line(33, 0, 33, 63, 196); P.rect(0, 0, 63, 1, 190); },
  slacksTop(P) {
    P.fill((x, y) => 224 + ((x + y * 2) % 3 === 0 ? -8 : 0) + P.R() * 6);
    P.rect(0, 53, 63, 59, [36, 34, 33], 128); P.rect(30, 53, 33, 59, [150, 146, 136], 128);
    P.line(33, 24, 33, 52, 180); P.sym((s) => { P.line(X(s, 12), 52, X(s, 12), 38, 190); P.line(X(s, 20), 52, X(s, 24), 36, 176); });
  },
  skirt(P) { P.fill((x, y) => 226 + P.R() * 8 + (x % 8 === 0 ? -34 : x % 8 === 1 ? 18 : 0)); P.rect(0, 0, 63, 1, 184); P.rect(0, 58, 63, 63, 206); },
  plaid(P) { P.fill((x, y) => 232 - (x % 12 < 4 ? 26 : 0) - (y % 12 < 4 ? 26 : 0) + P.R() * 6); for (let k = 8; k < 64; k += 12) { P.line(k, 0, k, 63, 250); P.line(0, k, 63, k, 250); } },
  knit(P) { P.fill((x, y) => (x % 4 < 2 ? 238 : 198) + P.R() * 6); P.mrect(0, 9, 63, 10, 0.78); },
  shoe(P) {                                                                                                         // u runs round the shoe section: 0 / 1 under the sole, 0.5 on top
    P.fill((x) => (x < 11 || x > 52 ? 96 : 222) + P.R() * 8);
    for (let y = 22; y < 44; y += 5) P.rect(29, y, 34, y, 156); P.line(32, 20, 32, 46, 186);
    for (let y = 0; y < 64; y++) if (y % 2) { P.mul(22, y, 1.1); P.mul(41, y, 1.1); }
  },
  trainer(P) {
    P.fill((x) => (x < 11 || x > 52 ? [150, 146, 136] : [222, 218, 204]), 128);
    for (const x of [16, 17, 46, 47]) P.rect(x, 12, x, 50, 236, 255); for (const x of [20, 21, 42, 43]) P.rect(x, 12, x, 50, 236, 255);   // tinted side stripes
    for (let y = 22; y < 46; y += 5) P.rect(29, y, 34, y, [150, 148, 140], 128); P.rect(24, 0, 39, 10, 236, 255);
  },
  boot(P) { P.fill(() => 220 + P.R() * 10); for (let y = 4; y < 60; y++) if (y % 3) P.mul(31, y, 1.14); P.rect(0, 58, 63, 63, 190); for (let k = 0; k < 8; k++) P.mline(P.R() * 60, 8 + P.R() * 12, P.R() * 60, 10 + P.R() * 12, 0.86); },
  hair(P) { P.fill(() => 222 + P.R() * 14); for (let k = 0; k < 150; k++) { const x = P.R() * 64, y = P.R() * 64, l = 4 + P.R() * 12, v = P.R() < 0.6 ? 0.78 : 1.12; for (let j = 0; j < l; j++) P.mul(x + (j >> 3), y - j, v); } },
  denim(P) {
    const b = blot(P.R); P.fill((x, y) => 204 + b(x, y) * 36 + ((x + y) & 1) * 6);
    P.rect(30, 6, 33, 52, 236); P.line(30, 6, 30, 52, 180); for (let y = 10; y < 52; y += 9) P.rect(31, y, 32, y + 1, [170, 158, 122], 128);
    P.sym((s) => { P.line(X(s, 6), 46, X(s, 17), 46, 172); P.line(X(s, 6), 36, X(s, 17), 36, 172); P.line(X(s, 6), 36, X(s, 6), 46, 172); P.line(X(s, 17), 36, X(s, 17), 46, 172); P.line(X(s, 6), 42, X(s, 17), 42, 244); P.rect(X(s, 11), 43, X(s, 11), 44, [170, 158, 122], 128); P.line(X(s, 4), 6, X(s, 8), 34, 180); });
    P.rect(0, 0, 63, 5, 216); P.line(0, 5, 63, 5, 170);
    for (let y = 52; y < 64; y++) for (let x = 0; x < 64; x++) { const w = 10 + (y - 52) * 1.2; if (Math.abs(x - 31.5) < w || y > 57) P.set(x, y, [212 + P.R() * 16, 198 + P.R() * 14, 164 + P.R() * 14], 128); }   // sheepskin collar
  },
  blazer(P) {
    P.fill((x, y) => 226 + ((x + y) % 5 === 0 ? -8 : 0) + P.R() * 6);
    for (let y = 26; y < 64; y++) { const w = (y - 25) * 0.2; P.sym((s) => { for (let d = 0; d < w; d++) P.set(X(s, d), y, [228, 224, 212], 128); P.set(X(s, w | 0), y, 160); for (let d = 1; d < 4 + (y - 26) * 0.12; d++) P.mul(X(s, (w | 0) + d), y, 0.9); }); }
    for (let y = 30; y < 60; y++) P.rect(31, y, 32, y, [116, 34, 40], 128); P.rect(30, 59, 33, 62, [116, 34, 40], 128);      // tie
    for (const y of [22, 14]) P.rect(33, y, 34, y + 1, [200, 168, 84], 128);                                            // gilt buttons
    P.line(35, 0, 35, 25, 180);
    P.sym((s) => { P.line(X(s, 11), 16, X(s, 20), 16, 176); P.line(X(s, 11), 15, X(s, 20), 15, 240); });
    P.line(14, 44, 19, 44, 176);
  },
  shirt(P) {
    P.fill(() => 232 + P.R() * 6);
    P.line(32, 0, 32, 56, 196); for (let y = 6; y < 56; y += 8) P.set(33, y, [120, 120, 116], 128);
    for (let y = 56; y < 64; y++) P.sym((s) => { const w = 10 - (y - 56); for (let d = 1; d < w; d++) P.mul(X(s, d), y, 0.92); P.set(X(s, w), y, 176); });
    P.rect(22, 38, 28, 44, 222); P.line(22, 44, 28, 44, 190);
  },
  quilt(P) {                                                                                                         // vatnik / telogreika
    P.fill((x, y) => 224 + P.R() * 10 - (x % 7 === 0 ? 40 : x % 7 === 1 ? -14 : 0));
    P.rect(30, 0, 34, 55, 222); P.line(34, 0, 34, 55, 170); for (let y = 8; y < 54; y += 10) P.rect(31, y, 32, y + 1, DARK, 128);
    P.rect(0, 56, 63, 63, 208); P.line(0, 56, 63, 56, 168); P.rect(0, 0, 63, 1, 184);
    P.sym((s) => { P.line(X(s, 9), 20, X(s, 18), 20, 164); P.line(X(s, 9), 12, X(s, 18), 12, 180); });
  },
  check(P) {                                                                                                         // the big checked market bag
    P.fill((x, y) => { const a = x % 10 < 4, b = y % 10 < 4; return a && b ? [58, 74, 128] : a || b ? [128, 142, 176] : [214, 212, 204]; }, 128);
    for (let k = 7; k < 64; k += 10) { P.line(k, 0, k, 63, [170, 56, 50], 128); P.line(0, k, 63, k, [170, 56, 50], 128); }
  },
  bag(P) {                                                                                                           // polythene carrier bag with a printed block
    P.fill(() => { const v = 214 + P.R() * 8; return [v, v - 2, v - 12]; }, 128);
    P.rect(8, 16, 55, 44, 236, 255); P.rect(12, 26, 51, 28, WHITE, 128); P.rect(12, 34, 40, 35, WHITE, 128);
    for (let k = 0; k < 9; k++) { const x = P.R() * 60; P.mline(x, 0, x + (P.R() - 0.5) * 8, 63, 0.9); }
  },
  scarf(P) {                                                                                                         // printed headscarf
    P.fill(() => 226 + P.R() * 8);
    for (let k = 0; k < 16; k++) { const x = 3 + P.R() * 58, y = 9 + P.R() * 52; P.rect(x, y, x + 2, y + 2, [168, 62, 62], 128); P.set(x + 1, y + 1, [214, 170, 120], 128); P.set(x - 1, y - 1, [74, 104, 76], 128); P.set(x + 3, y - 1, [74, 104, 76], 128); }
    P.rect(0, 0, 63, 5, 178); P.rect(0, 6, 63, 6, [214, 170, 120], 128);
  },
};

// A face. Features multiply the skin colour, so one face tile serves any complexion.
function face(P, o) {
  const m = o.sex === 'm', a = o.age, R = P.R;
  P.fill((x, y) => 238 + R() * 6 - (y < 5 ? 26 : 0));
  // ears (x = 16 and 48 are the sides of the head)
  for (const xc of [16, 47]) { P.mrect(xc - 1, 23, xc + 2, 35, [0.9, 0.84, 0.82]); P.mrect(xc, 25, xc + 1, 32, [0.78, 0.66, 0.64]); }
  // sockets, lids
  P.sym((s) => {
    P.mrect(Math.min(X(s, 3), X(s, 9)), 34, Math.max(X(s, 3), X(s, 9)), 38, [0.9, 0.86, 0.86]);
    for (let d = 3; d <= 8; d++) P.mul(X(s, d), 39 + (m ? 0 : 1), 0.94);
    // brows
    const bt = o.brow === 2 ? 2 : m ? 1.5 : 1;
    for (let d = 2; d <= 9; d++) { P.mul(X(s, d), 40 + (d > 6 ? 0 : 1), m ? 0.42 : 0.5); if (bt > 1.2 && d < 8) P.mul(X(s, d), 41 + (d > 6 ? 0 : 1), bt > 1.6 ? 0.45 : 0.72); }
    // eyes: lash line, white, iris
    for (let d = 3; d <= 7; d++) P.mul(X(s, d), 37, m ? 0.55 : 0.36);
    P.set(X(s, 3), 36, [226, 222, 212], 128); P.set(X(s, 7), 36, [226, 222, 212], 128); P.set(X(s, 6), 36, [226, 222, 212], 128);
    P.set(X(s, 4), 36, [44, 40, 40], 128); P.set(X(s, 5), 36, [58, 62, 70], 128);
    P.set(X(s, 3), 35, [214, 196, 184], 128); for (let d = 4; d <= 6; d++) P.set(X(s, d), 35, d === 6 ? [214, 204, 194] : [50, 46, 46], 128); P.set(X(s, 7), 35, [206, 186, 174], 128);
    if (o.shadow) for (let d = 3; d <= 8; d++) P.mul(X(s, d), 38, [0.72, 0.74, 0.86]);
    if (a > 0.5) { for (let d = 3; d <= 7; d++) P.mul(X(s, d), 33, 0.86); if (a > 0.7) for (let d = 4; d <= 8; d++) P.mul(X(s, d), 32 - (d > 6 ? 1 : 0), 0.92); }
    // cheeks, cold air
    P.mrect(Math.min(X(s, 7), X(s, 11)), 22, Math.max(X(s, 7), X(s, 11)), 27, m ? [1, 0.93, 0.91] : [1, 0.88, 0.87]);
    // nostril, nose side
    P.mul(X(s, 2), 25, 0.6); P.mul(X(s, 3), 26, 0.86);
    if (a > 0.45) { P.mline(X(s, 4), 24, X(s, 6), 18, a > 0.7 ? 0.76 : 0.87); }                                       // nasolabial fold
    if (a > 0.6) for (let d = 1; d <= 8; d++) { P.mul(X(s, d), 46, 0.9); if (a > 0.8) P.mul(X(s, d + 1), 49, 0.91); }  // forehead lines
    // mouth
    const lw = m ? 4 : 3;
    for (let d = 0; d <= lw; d++) { P.mul(X(s, d), 17, o.lips ? [0.62, 0.28, 0.3] : m ? [0.6, 0.42, 0.4] : [0.72, 0.42, 0.42]); if (!m || o.lips) P.mul(X(s, d), 16, o.lips === 2 ? [0.74, 0.3, 0.32] : o.lips ? [0.84, 0.5, 0.5] : [0.92, 0.74, 0.72]); }
    if (!m && lw > 1) for (let d = 0; d <= 2; d++) P.mul(X(s, d), 18, o.lips ? [0.76, 0.36, 0.38] : [0.9, 0.7, 0.7]);
    P.mul(X(s, lw + 1), 17, 0.8);
    for (let d = 0; d <= 2; d++) P.mul(X(s, d), 13, 0.9);                                                           // chin shadow
    if (o.stubble || o.beard) for (let y = 3; y < (o.beard ? 23 : 21); y++) for (let d = 0; d < 15 - (y > 18 ? (y - 18) * -0.3 : 0); d++) {
      const inMouth = y >= 15 && y <= 19 && d <= lw + 1 && !o.beard; if (inMouth) continue; if (y > 19 && d < 6 && !o.beard) continue;
      if (o.beard) P.mul(X(s, d), y, (d + y) % 3 ? 0.36 : 0.5); else if ((d + y) & 1) P.mul(X(s, d), y, [0.8, 0.82, 0.85]);
    }
    if (o.moustache) { for (let d = 0; d <= 5; d++) { P.mul(X(s, d), 19, 0.36); P.mul(X(s, d), 20, d < 4 ? 0.4 : 0.8); } P.mul(X(s, 6), 18, 0.5); }
    if (o.glasses) { const F = [52, 46, 40]; for (let d = 1; d <= 9; d++) { P.set(X(s, d), 39, F, 128); P.set(X(s, d), 33, F, 128); } for (let y = 33; y <= 39; y++) { P.set(X(s, 1), y, F, 128); P.set(X(s, 9), y, F, 128); } P.set(X(s, 0), 37, F, 128); for (let d = 10; d <= 16; d++) P.set(X(s, d), 37, F, 128); P.mul(X(s, 7), 38, 1.06); }
  });
  P.mline(33, 27, 33, 36, 0.9); P.mul(32, 24, 0.82); P.mul(31, 24, 0.82);                                           // nose shadow on the lit side's far edge
  if (!m) { P.mul(31, 15, 0.86); P.mul(32, 15, 0.86); } else { P.mul(31, 15, 0.82); P.mul(32, 15, 0.82); }
}

let cached = null;
export function makeAtlas() {
  if (cached) return cached;
  const D = new Uint8Array(AW * AW * 4);
  for (let i = 0; i < AW * AW; i++) { D[i * 4] = D[i * 4 + 1] = D[i * 4 + 2] = 230; D[i * 4 + 3] = 255; }
  for (const k in PAINT) PAINT[k](painter(D, TILE[k]));
  FACES.forEach((f, i) => face(painter(D, TILE.face0 + i), f));
  const t = new THREE.DataTexture(D, AW, AW, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; t.name = 'riga-characters-atlas';
  return (cached = t);
}
