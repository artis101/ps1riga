// AI traffic for Vecrīga: Tatra trams on the real tram tracks, cars on a lane graph built from the real
// street network (game/js/traffic_data.js, generated from Overture Maps by game/pipeline/build_traffic.py).
//
// Cars: right-hand lanes (two per direction on the big roads), real one-ways, speed limits and banned turns,
// junctions with priority (bigger road first, otherwise give way to the right, left turners give way to
// oncoming traffic), IDM following distance and braking, yielding to trams at track crossings, stopping for
// the player, parking at the kerb and pulling out again. Trams: right-hand running, stops with dwell
// times, headway to the tram ahead, braking for cars and the player on the track.
import * as THREE from 'three';
import * as CV from './cv.js';
import { adoptPS1, fixDisplaySpaceModule } from './adopt.js';
import TD from './traffic_data.js';

import { createVolga24, VOLGA24_PAINTS } from 'veh/volga-24/volga24.js';
import { createVaz2101, VAZ2101_COLOURS } from 'veh/vaz-2101/vaz2101.js';
import { createVaz2106, VAZ2106_COLORS } from 'veh/vaz-2106/vaz2106.js';
import { createVaz2108, VAZ_COLORS } from 'veh/vaz-2108/vaz2108.js';
import { createMoskvich412, PAINTS as MOSKVICH_PAINTS } from 'veh/moskvich-412/moskvich412.js';
import { createZaz968M, COLORS as ZAZ_COLORS } from 'veh/zaz-968m/zaz968m.js';
import { createRAF2203, RAF2203_LIVERIES } from 'veh/raf-2203/raf-2203.js';
import { createUAZ469 } from 'veh/uaz-469/uaz469.js';
import { createMercedesW124, W124_PAINTS } from 'veh/mercedes-w124/mercedes-w124.js';
import { createMercedesW140, PAINTS as W140_PAINTS } from 'veh/mercedes-w140/mercedes_w140.js';
import { createAudi80B3, PAINTS as AUDI_PAINTS } from 'veh/audi-80-b3/audi80b3.js';

const Q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const keys = (o) => Object.keys(o || {});
// weight = how common the car is on 1990s Rīga streets (GUESS: Soviet cars dominate, a few imports)
export const CAR_TYPES = [
  { slug: 'vaz-2101', w: 3, make: (r) => createVaz2101({ colour: pickKey(VAZ2101_COLOURS, r) }) },
  { slug: 'vaz-2106', w: 3, make: (r) => createVaz2106({ color: pickKey(VAZ2106_COLORS, r) }) },
  { slug: 'vaz-2108', w: 2, make: (r) => createVaz2108({ color: pickKey(VAZ_COLORS, r) }) },
  { slug: 'moskvich-412', w: 2, make: (r) => createMoskvich412({ color: pickKey(MOSKVICH_PAINTS, r) }) },
  { slug: 'volga-24', w: 2, make: (r) => createVolga24({ variant: r() < 0.3 ? 'taxi' : 'sedan', color: pickKey(VOLGA24_PAINTS, r) }) },
  { slug: 'zaz-968m', w: 1.5, make: (r) => createZaz968M({ color: pickKey(ZAZ_COLORS, r) }) },
  { slug: 'raf-2203', w: 1, make: (r) => createRAF2203({ livery: pickKey(RAF2203_LIVERIES, r) }) },
  { slug: 'uaz-469', w: 0.8, make: (r) => createUAZ469({ preset: r() < 0.5 ? 'army' : 'pale' }) },
  { slug: 'mercedes-w124', w: 1, make: (r) => createMercedesW124({ paint: pickKey(W124_PAINTS, r) }) },
  { slug: 'mercedes-w140', w: 0.5, make: (r) => createMercedesW140({ paint: pickKey(W140_PAINTS, r) }) },
  { slug: 'audi-80-b3', w: 1, make: (r) => createAudi80B3({ paint: pickKey(AUDI_PAINTS, r) }) },
];
function pickKey(o, r) { const k = keys(o); return k.length ? k[Math.floor(r() * k.length)] : undefined; }

export function makeCar(type, rand) {
  const car = type.make(rand);
  if (type.slug === 'mercedes-w124') fixDisplaySpaceModule(car);
  adoptPS1(car);
  car.userData.slug = car.userData.slug || type.slug;
  return car;
}
export function pickType(rand) {
  const tot = CAR_TYPES.reduce((s, t) => s + t.w, 0); let x = rand() * tot;
  for (const t of CAR_TYPES) { x -= t.w; if (x <= 0) return t; }
  return CAR_TYPES[0];
}

// roll the wheels of any of the car modules (their wheel APIs differ slightly)
export function rollWheels(car, dist, steer) {
  const u = car.userData;
  if (typeof u.setWheelState === 'function') { u._d = (u._d || 0) + dist; u.setWheelState({ distance: u._d, steer }); return; }
  let ws = u.wheels; if (!ws) return;
  if (!Array.isArray(ws)) ws = Object.values(ws).map((o) => (o.isObject3D ? { object: o, radius: 0.3, front: /F/.test(o.name) } : o));
  for (const w of ws) {
    const o = w.spin || w.object || w.mesh; if (!o) continue;
    o.rotation.x -= dist / (w.radius || 0.3);
    if (w.front) { const s = w.pivot && w.pivot !== o ? w.pivot : (w.steer && w.steer.isObject3D ? w.steer : o); s.rotation.y = steer; }
  }
}

// shared between the tram and car systems (main.js creates trams first, then traffic, then parked cars)
let TRAM_PATHS = [];
let TRAFFIC = null;

// ---------------------------------------------------------------- polyline paths
class Path {
  constructor(pts) {
    this.p = pts; this.s = [0];
    for (let i = 1; i < pts.length; i++) this.s.push(this.s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.len = Math.max(1e-3, this.s[this.s.length - 1]);
  }
  seg(d) { let lo = 1, hi = this.s.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (this.s[m] < d) lo = m + 1; else hi = m; } return lo; }
  at(d, off = 0) {   // [x, z, dirx, dirz] at distance d with a lateral offset to the right of travel
    d = Math.max(0, Math.min(this.len, d));
    if (this.p.length < 2) return [this.p[0][0], this.p[0][1], 0, -1];
    const i = this.seg(d);
    const a = this.p[i - 1], b = this.p[i], l = this.s[i] - this.s[i - 1] || 1, t = (d - this.s[i - 1]) / l;
    const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
    return [a[0] + (b[0] - a[0]) * t - dz * off, a[1] + (b[1] - a[1]) * t + dx * off, dx, dz];
  }
  sub(d0, d1) {     // the part between two distances
    const out = [this.at(d0).slice(0, 2)];
    for (let i = 1; i < this.p.length - 1; i++) if (this.s[i] > d0 && this.s[i] < d1) out.push(this.p[i].slice());
    out.push(this.at(d1).slice(0, 2));
    return out;
  }
}
const keyOf = (p) => Math.round(p[0] * 2) + ':' + Math.round(p[1] * 2);
const pairs = (a) => { const r = []; for (let i = 0; i < a.length; i += 2) r.push([a[i], a[i + 1]]); return r; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// a polyline moved sideways (right of travel = positive), mitred at the corners
function offsetPts(pts, off) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    let nx = 0, nz = 0, k = 1;
    const d0 = i > 0 ? dir(pts[i - 1], pts[i]) : null, d1 = i < n - 1 ? dir(pts[i], pts[i + 1]) : null;
    if (d0) { nx -= d0[1]; nz += d0[0]; }
    if (d1) { nx -= d1[1]; nz += d1[0]; }
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    if (d0 && d1) k = 1 / Math.max(0.6, -d0[1] * nx + d0[0] * nz);
    out.push([pts[i][0] + nx * off * k, pts[i][1] + nz * off * k]);
  }
  return out;
}
function dir(a, b) { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; }
function bezier(p0, t0, p3, t3, k) {
  const p1 = [p0[0] + t0[0] * k, p0[1] + t0[1] * k], p2 = [p3[0] - t3[0] * k, p3[1] - t3[1] * k];
  const n = Math.max(3, Math.ceil(Math.hypot(p3[0] - p0[0], p3[1] - p0[1]) / 1.2)), out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    out.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
  }
  return out;
}
// all crossings of two polylines as [distance along A, distance along B]
function crossings(A, B) {
  const out = [];
  for (let i = 0; i < A.p.length - 1; i++) {
    const a = A.p[i], b = A.p[i + 1];
    for (let j = 0; j < B.p.length - 1; j++) {
      const c = B.p[j], d = B.p[j + 1];
      if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) ||
          Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) continue;
      const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0];
      if (Math.abs(den) < 1e-9) continue;
      const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) out.push([A.s[i] + t * (A.s[i + 1] - A.s[i]), B.s[j] + u * (B.s[j + 1] - B.s[j])]);
    }
  }
  return out;
}
const bbox = (P) => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const p of P.p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); } return [x0, z0, x1, z1]; };
const boxHit = (a, b, m = 0) => a[0] - m <= b[2] && b[0] - m <= a[2] && a[1] - m <= b[3] && b[1] - m <= a[3];

// chain polylines that share end points into longer routes (for trams)
function chain(lines) {
  const ends = new Map(), used = new Set();
  const add = (k, i, end) => { if (!ends.has(k)) ends.set(k, []); ends.get(k).push([i, end]); };
  lines.forEach((l, i) => { add(keyOf(l[0]), i, 0); add(keyOf(l[l.length - 1]), i, 1); });
  const out = [];
  const grow = (pts, fwd) => {
    for (;;) {
      const tail = fwd ? pts[pts.length - 1] : pts[0];
      const nxt = (ends.get(keyOf(tail)) || []).find(([j]) => !used.has(j));
      if (!nxt) return pts;
      const [j, end] = nxt; used.add(j);
      let q = lines[j].slice(); if ((fwd && end === 1) || (!fwd && end === 0)) q.reverse();
      pts = fwd ? pts.concat(q.slice(1)) : q.slice(0, -1).concat(pts);
    }
  };
  lines.forEach((l, i) => {
    if (used.has(i)) return; used.add(i);
    let pts = grow(l.slice(), true); pts = grow(pts, false);
    out.push(pts);
  });
  return out;
}

// ---------------------------------------------------------------- trams
const TRAM = { cruise: 8.5, acc: 0.9, brake: 1.4, hard: 3.5, stopEvery: 330, dwell: [12, 22] };
export function makeTrams(scene, city, rand) {
  const routes = chain(city.tracks).filter((r) => new Path(r).len > 60);
  // right-hand running: each track is used in the direction that keeps the other track of the pair on the left
  const paths = routes.map((pts) => {
    const P = new Path(pts), m = P.at(P.len / 2), left = [m[3], -m[2]];
    let best = null, bd = 9;
    routes.forEach((o) => { if (o === pts) return; for (let i = 0; i < o.length; i++) { const d = Math.hypot(o[i][0] - m[0], o[i][1] - m[1]); if (d < bd) { bd = d; best = o[i]; } } });
    if (best && (best[0] - m[0]) * left[0] + (best[1] - m[1]) * left[1] < 0) return new Path(pts.slice().reverse());
    return P;
  });
  TRAM_PATHS = paths;
  paths.forEach((P) => { P.box = bbox(P); });

  // ---- stops: on straight track away from the ends, every ~330 m, paired across the two directions.
  // GUESS: positions are generated, not the real stop list; names come from Overture "pietura" places nearby.
  const stopPts = [], stops = [];
  const straight = (P, s) => { const a = P.at(s - 18), b = P.at(s + 18); return a[2] * b[2] + a[3] * b[3] > 0.985; };
  const kerbOk = (P, s) => { const q = P.at(s + 6, 2.75); return city.heightAt(q[0], q[1]) < 0.5 && !city.waterAt(q[0], q[1]); };
  [...paths].sort((a, b) => b.len - a.len).forEach((P) => {
    P.stops = [];
    let last = -TRAM.stopEvery * 0.55;
    for (let s = 40; s < P.len - 40; s += 2) {
      const p = P.at(s);
      const pair = stopPts.find((q) => Math.hypot(q.x - p[0], q.z - p[1]) < 14 && !q.paths.includes(P));
      const ok = straight(P, s) && kerbOk(P, s);
      if (pair && ok && s - last > 120) { P.stops.push(s); pair.paths.push(P); last = s; place(P, s, pair.name); continue; }
      if (s - last > TRAM.stopEvery && ok) {
        let name = null, nd = 70;
        for (const [x, z, n] of TD.stopNames || []) { const dd = Math.hypot(x - p[0], z - p[1]); if (dd < nd) { nd = dd; name = n; } }
        stopPts.push({ x: p[0], z: p[1], paths: [P], name }); P.stops.push(s); last = s; place(P, s, name);
      }
    }
  });
  function place(P, s, name) {
    const p = P.at(s + 6, 2.75);   // pole beside the right-hand doors, near the front of the stopped pair
    stops.push({ x: p[0], z: p[1], name, dir: [p[2], p[3]] });
  }
  scene.add(stopSigns(stops));

  const ROUTES = ['2', '4', '5', '7', '10'];   // GUESS: route numbers seen around Vecrīga
  const trams = [];
  paths.forEach((path, i) => {
    const n = Math.max(1, Math.min(3, Math.floor(path.len / 450)));
    for (let k = 0; k < n; k++) {
      const g = CV.TatraT3({ cars: 2, livery: 'factory', route: ROUTES[(i + k) % ROUTES.length], fleet: String(2000 + Math.floor(rand() * 240)) });
      scene.add(g);
      trams.push({ g, path, d: (k + rand() * 0.5) * path.len / n, v: TRAM.cruise * 0.8, len: g.userData.length || 29, dwell: 0, lastStop: -1 });
    }
  });
  const ahead = (t, x, z, range, half) => {   // distance from the tram's nose to a point on its track ahead
    const f = t.path.at(t.d + t.len / 2), dx = x - f[0], dz = z - f[1], a = dx * f[2] + dz * f[3];
    if (a < -1 || a > range) return Infinity;
    const g = t.path.at(t.d + t.len / 2 + Math.max(0, a)), side = Math.hypot(x - g[0], z - g[1]);
    return side < half ? Math.max(0, a) : Infinity;
  };
  return {
    list: trams, stops, paths,
    update(dt, player) {
      for (const t of trams) {
        if (t.hidden) {   // waiting off-map for a free start of the track
          if (trams.every((o) => o === t || o.path !== t.path || o.hidden || o.d - o.len / 2 > t.len * 0.8)) { t.hidden = false; t.d = -t.len * 0.5; t.v = TRAM.cruise * 0.7; }
          else { t.g.visible = false; continue; }
        }
        let target = TRAM.cruise, hard = false;
        // stops: brake to stand with the centre of the pair on the stop, dwell, then move on
        if (t.dwell > 0) { t.dwell -= dt; target = 0; if (t.dwell <= 0) t.dwell = 0; }
        else {
          const s = (t.path.stops || []).find((q) => q > t.d + 0.3 && q !== t.lastStop);
          if (s !== undefined) {
            const rem = s - t.d;
            target = Math.min(target, Math.sqrt(2 * TRAM.brake * 0.8 * Math.max(0, rem - 0.4)) + 0.1);
            if (rem < 0.8 && t.v < 1.6) { t.dwell = TRAM.dwell[0] + rand() * (TRAM.dwell[1] - TRAM.dwell[0]); t.lastStop = s; t.v = 0; target = 0; }
          }
        }
        // headway to the tram ahead on the same track
        for (const o of trams) {
          if (o === t || o.path !== t.path || o.hidden) continue;
          const gap = o.d - t.d - (o.len + t.len) / 2;
          if (gap > -2 && gap < 80) target = Math.min(target, Math.sqrt(2 * TRAM.brake * Math.max(0, gap - 7)));
        }
        // cars and the player on the track ahead
        let block = player.fly ? Infinity : ahead(t, player.x, player.z, 30, 2.0);
        if (TRAFFIC) for (const c of TRAFFIC.all) block = Math.min(block, ahead(t, c.car.position.x, c.car.position.z, 30, 2.1));
        if (TRAFFIC) for (const o of TRAFFIC.obstacles) block = Math.min(block, ahead(t, o.x, o.z, 30, o.tram || 1.6));
        if (block < 30) { target = Math.min(target, Math.sqrt(2 * TRAM.hard * Math.max(0, block - 3))); hard = block < 12; }
        const dv = target - t.v;
        t.v += clamp(dv, -(hard ? TRAM.hard : TRAM.brake * 1.6) * dt, TRAM.acc * dt);
        if (t.v < 0) t.v = 0;
        t.d += t.v * dt;
        if (t.d > t.path.len + t.len) { t.hidden = true; t.lastStop = -1; t.dwell = 0; t.g.visible = false; continue; }   // leaves the map
        const a = t.path.at(t.d + t.len * 0.25), b = t.path.at(t.d - t.len * 0.25);
        t.g.position.set((a[0] + b[0]) / 2, 0.0, (a[1] + b[1]) / 2);
        t.g.rotation.y = Math.atan2(a[0] - b[0], a[1] - b[1]);
        t.g.visible = t.d > -t.len * 0.4 && t.d < t.path.len + t.len * 0.4;
      }
    },
  };
}

// tram stop poles: a grey pole with a white sign and a red "T" (GUESS: generic Soviet-era stop sign)
function stopSigns(stops) {
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 32;
  const x = cv.getContext('2d');
  x.fillStyle = '#e8e4da'; x.fillRect(0, 0, 32, 32); x.strokeStyle = '#2a2a2c'; x.lineWidth = 2; x.strokeRect(1, 1, 30, 30);
  x.fillStyle = '#a8322a'; x.fillRect(7, 7, 18, 5); x.fillRect(13, 7, 6, 18);
  const tex = new THREE.CanvasTexture(cv); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.colorSpace = THREE.SRGBColorSpace;
  const g = new THREE.Group(); g.name = 'tram-stops';
  const pole = new THREE.BoxGeometry(0.07, 2.6, 0.07); pole.translate(0, 1.3, 0);
  const sign = new THREE.BoxGeometry(0.46, 0.46, 0.04); sign.translate(0, 2.35, 0.06);
  const mp = new THREE.MeshLambertMaterial({ color: 0x6a6c70 }), ms = new THREE.MeshLambertMaterial({ map: tex });
  for (const s of stops) {
    const o = new THREE.Group(); o.add(new THREE.Mesh(pole, mp)); o.add(new THREE.Mesh(sign, ms));
    o.position.set(s.x, 0, s.z); o.rotation.y = Math.atan2(-s.dir[0], -s.dir[1]);   // sign faces oncoming trams
    o.userData.stopName = s.name; g.add(o);
  }
  adoptPS1(g);
  return g;
}

// ---------------------------------------------------------------- the lane graph
const GAME_SPEED = (kmh) => clamp(kmh / 3.6 * 0.85, 3.5, 13);   // game speeds a little under the limit
const IDM = { a: 1.6, b: 2.6, s0: 2.0, T: 1.2 };
const PARK_ROADS = new Set(['secondary', 'tertiary', 'residential', 'unclassified']);

function buildGraph(city) {
  const nodes = TD.nodes.map(([x, z, edge], i) => ({ i, x, z, edge: !!edge, deg: 0, ins: [], outs: [], mvs: [], hw: 0 }));
  const edges = TD.edges.map((e, i) => ({ ...e, i, pts: pairs(e.p) }));
  for (const e of edges) { for (const n of [nodes[e.a], nodes[e.b]]) { n.deg++; n.hw = Math.max(n.hw, e.w / 2); } }
  const ban = new Set((TD.ban || []).map((b) => b.join(':')));
  const near = (x, z, r) => city.tracks.some((t) => t.some((p, i) => i < t.length - 1 && segDist(x, z, p, t[i + 1]) < r));
  // lanes that run beside a tram track used in the other direction are pushed clear of the oncoming trams
  const TS = []; for (const T of TRAM_PATHS) for (let i = 0; i < T.p.length - 1; i++) TS.push([T.p[i], T.p[i + 1]]);
  const clearTracks = (pts) => {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 4));
      for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    out.push(pts[pts.length - 1].slice());
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      const q = out[i], d = dir(out[Math.max(0, i - 1)], out[Math.min(out.length - 1, i + 1)]);
      let best = 9, bs = null;
      for (const sg of TS) { const r = segDist(q[0], q[1], sg[0], sg[1]); if (r < best) { best = r; bs = sg; } }
      if (!bs || best > 2.45) continue;
      const td = dir(bs[0], bs[1]);
      if (td[0] * d[0] + td[1] * d[1] > 0) continue;   // same direction: cars share the street with the trams
      // away from the track, sideways to the lane
      const nx = -d[1], nz = d[0], side = Math.sign((q[0] - bs[0][0]) * (-td[1]) + (q[1] - bs[0][1]) * td[0]) || 1;
      const tx = -td[1] * side, tz = td[0] * side, sgn = Math.sign(tx * nx + tz * nz) || 1, push = Math.min(1.6, 2.45 - best);
      q[0] += nx * sgn * push; q[1] += nz * sgn * push; moved = true;
    }
    return moved ? out : pts;
  };
  const lanes = [], groups = [];
  for (const e of edges) {
    for (const dir of [1, -1]) {
      if ((e.ow === 1 && dir < 0) || (e.ow === -1 && dir > 0)) continue;
      const pts = dir > 0 ? e.pts : e.pts.slice().reverse();
      const C = new Path(pts), from = nodes[dir > 0 ? e.a : e.b], to = nodes[dir > 0 ? e.b : e.a];
      const twoWay = e.ow === 0, n = twoWay ? (e.r >= 5 ? 2 : 1) : (e.r >= 4 ? 2 : 1);
      const LW = Math.min(3.0, e.w / (twoWay ? 2 * n : n));
      const park = PARK_ROADS.has(e.c) && n === 1 && ((twoWay && e.w >= 10) || (!twoWay && e.w >= 6));
      // set back from junctions so the turn curves have room; short links get a share of their length
      const sbOf = (nd) => (nd.deg >= 3 ? nd.hw + 1.2 : nd.deg === 2 ? 0.6 : 0);
      let s0 = sbOf(from), s1 = sbOf(to);
      if (s0 + s1 > C.len * 0.7) { const k = C.len * 0.7 / (s0 + s1); s0 *= k; s1 *= k; }
      const g = { e, dir, from, to, lanes: [], twoWay, vmax: GAME_SPEED(e.v), park, len: C.len, C };
      for (let i = 0; i < n; i++) {   // lane 0 = rightmost
        let off = twoWay ? LW * (n - 1 - i) + LW / 2 : LW * ((n - 1) / 2 - i);
        if (!twoWay && n === 1 && park) off = -Math.min(0.8, e.w / 2 - 2.2);
        const O = new Path(clearTracks(offsetPts(pts, off))), k = O.len / C.len;
        const path = new Path(O.sub(s0 * k, O.len - s1 * k));
        const lane = { id: lanes.length, g, e, i, off, path, len: path.len, from, to, vmax: g.vmax, mvs: [], cars: [], xing: [], spots: [], isLane: true };
        lanes.push(lane); g.lanes.push(lane);
      }
      if (park) {   // kerb-side parking spots on the right
        const lane = g.lanes[0], lat = e.w / 2 - 1.05 - lane.off;
        for (let s = 7; s < lane.len - 7; s += 6.2) {
          const p = lane.path.at(s, lat);
          if (city.heightAt(p[0], p[1]) > 0.5 || city.waterAt(p[0], p[1]) || near(p[0], p[1], 4.6)) continue;
          lane.spots.push({ s, lat, car: null, res: null, x: p[0], z: p[1] });
        }
      }
      groups.push(g); from.outs.push(g); to.ins.push(g);
    }
  }
  // ---- movements through each node, lane to lane
  const mvs = [];
  for (const n of nodes) {
    for (const A of n.ins) for (const B of n.outs) {
      if (B.e === A.e && !(n.deg === 1 && !n.edge)) continue;   // U-turns only at real dead ends
      if (ban.has([A.e.i, A.dir, B.e.i, B.dir].join(':'))) continue;
      const ea = A.C.at(A.C.len), sb = B.C.at(0);
      const cr = ea[2] * sb[3] - ea[3] * sb[2], dt = ea[2] * sb[2] + ea[3] * sb[3], ang = Math.atan2(cr, dt);
      const turn = B.e === A.e ? 'U' : n.deg < 3 ? 'S' : ang > 0.6 ? 'R' : ang < -0.6 ? 'L' : 'S';
      const nA = A.lanes.length, nB = B.lanes.length, map = [];
      if (turn === 'R') map.push([0, 0]); else if (turn === 'L' || turn === 'U') map.push([nA - 1, nB - 1]);
      else for (let i = 0; i < nA; i++) map.push([i, Math.min(i, nB - 1)]);
      for (const [i, j] of map) {
        const la = A.lanes[i], lb = B.lanes[j];
        const p0 = la.path.at(la.len), p3 = lb.path.at(0), dd = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]);
        const path = new Path(dd < 0.05 ? [p0.slice(0, 2), [p0[0] + p0[2] * 0.05, p0[1] + p0[3] * 0.05]] : bezier(p0, [p0[2], p0[3]], p3, [p3[2], p3[3]], turn === 'U' ? 3.5 : dd * 0.42));
        const R = path.len / Math.max(0.2, Math.abs(ang));
        const mv = { id: mvs.length, node: n, from: la, to: lb, path, len: path.len, turn, ang, rank: A.e.r, head: [ea[2], ea[3]], conf: [], yieldTo: [], cars: [], claims: new Set(), xing: [], isMv: true,
          vc: turn === 'S' ? la.vmax : clamp(Math.sqrt(2.2 * R), 3, la.vmax), box: bbox(path), vmax: la.vmax };
        mvs.push(mv); la.mvs.push(mv); n.mvs.push(mv);
      }
    }
    // priority: the two highest-ranked roads form the main road if the rest are lower; otherwise give way to the right
    if (n.deg >= 3) {
      const R = [...new Set([...n.ins, ...n.outs].map((g) => g.e))].map((e) => e.r).sort((a, b) => b - a);
      const top = R.length >= 3 && R[1] > R[2] ? R[1] : Infinity;
      for (const m of n.mvs) m.prio = top === Infinity ? 1 : (m.rank >= top ? 2 : 0);
      for (const a of n.mvs) for (const b of n.mvs) {
        if (a === b || a.from === b.from) continue;
        const clash = a.to === b.to || (boxHit(a.box, b.box, 0.5) && crossings(a.path, b.path).some(([s, t]) => s > 0.3 && t > 0.3 && s < a.len - 0.1 && t < b.len - 0.1));
        if (!clash) continue;
        a.conf.push(b);
        if (yields(a, b)) a.yieldTo.push(b);
      }
    }
  }
  // ---- where car paths cross tram tracks
  for (const el of [...lanes, ...mvs]) {
    const bx = el.isMv ? el.box : bbox(el.path);
    TRAM_PATHS.forEach((T, ti) => {
      if (!T.box || !boxHit(bx, T.box, 1)) return;
      for (const [s, ts] of crossings(el.path, T)) el.xing.push({ s, ti, ts });
    });
    el.xing.sort((a, b) => a.s - b.s);
  }
  return { nodes, edges, lanes, groups, mvs };
}
function yields(a, b) {   // does movement a give way to movement b?
  if (a.prio !== b.prio) return a.prio < b.prio;
  const cr = a.head[0] * b.head[1] - a.head[1] * b.head[0], dt = a.head[0] * b.head[0] + a.head[1] * b.head[1];
  if (dt < -0.6) return a.turn === 'L' && b.turn !== 'L';   // oncoming: left turners wait
  if (a.prio === 2) return false;                             // both on the main road, not oncoming
  return cr < 0;                                              // b comes from the right
}

// ---------------------------------------------------------------- cars
export function makeTraffic(scene, city, rand, opts = {}) {
  const G = buildGraph(city);
  const N = opts.count || 36;
  const moving = [], all = [];
  let idc = 0;
  const lenOf = (car) => (car.userData.dims && car.userData.dims.length) || 4.3;
  const spawnable = G.lanes.filter((l) => l.len > 18 && l.mvs.length);
  const weightOf = (l) => l.len * (0.4 + 0.3 * l.e.r);

  // ---- choosing where to go next
  function chooseNext(c) {
    const lane = c.el; c.nextMv = null; c.want = null;
    const groups = new Map();
    for (const l of lane.g.lanes) for (const m of l.mvs) { const k = m.to.g; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
    if (!groups.size) return;
    let tot = 0; const opt = [];
    for (const [g, ms] of groups) {
      const m0 = ms[0];
      let w = (m0.turn === 'S' ? 1 : m0.turn === 'U' ? 0.05 : 0.55) * (0.5 + 0.25 * g.e.r);
      if (!g.to.edge && !g.to.outs.some((o) => o.e !== g.e)) w *= 0.15;   // a dead end ahead
      opt.push([ms, w]); tot += w;
    }
    let x = rand() * tot, pick = opt[0][0];
    for (const [ms, w] of opt) { x -= w; if (x <= 0) { pick = ms; break; } }
    const own = pick.find((m) => m.from === lane);
    if (own) c.nextMv = own;
    else { c.nextMv = pick[Math.floor(rand() * pick.length)]; c.want = c.nextMv.from; }
  }
  function leave(c) {
    if (!c.el) return;
    const a = c.el.cars, i = a.indexOf(c); if (i >= 0) a.splice(i, 1);
    if (c.el.isMv) c.el.claims.delete(c);
    if (c.commit) { c.commit.claims.delete(c); c.commit = null; }
  }
  function enter(c, el, d) {
    if (c.el) { leave(c); c.prev = c.el; }
    c.el = el; c.d = d; el.cars.push(c); c.commit = null; c.wait = 0;
    if (el.isLane) {
      chooseNext(c);
      // sometimes look for a kerb spot on this street
      if (!c.parkSpot && el.spots.length && rand() < (opts.parkChance ?? 0.25)) {
        const sp = el.spots.filter((s) => !s.car && !s.res && s.s > d + 14);
        if (sp.length) { c.parkSpot = sp[Math.floor(rand() * sp.length)]; c.parkSpot.res = c; c.nextMv = null; c.want = null; }
      }
    }
  }
  function newCar(type) {
    const car = makeCar(type || pickType(rand), rand); scene.add(car);
    return { id: idc++, car, len: lenOf(car), v: 0, d: 0, el: null, prev: null, lat: 0, lat0: 0, latFade: 0, nextMv: null, want: null, wait: 0, stuck: 0, aggr: 0.85 + rand() * 0.3, state: 'drive' };
  }
  function laneFree(l, d, back, fwd) { return l.cars.every((o) => o.d < d - back || o.d > d + fwd); }
  function spawnOn(c, lane, d) {
    leave(c); c.el = null; c.prev = null; c.lat = 0; c.lat0 = 0; c.latFade = 0; c.stuck = 0;
    if (c.parkSpot) { c.parkSpot.res = null; c.parkSpot = null; }
    enter(c, lane, d); c.v = lane.vmax * 0.6; place(c, 0);
  }
  // put a car back in play somewhere 150 to 330 m from the player (beyond the haze), or anywhere at the start
  function respawn(c, player) {
    let tot = 0; for (const l of spawnable) tot += weightOf(l);
    for (let k = 0; k < 40; k++) {
      let x = rand() * tot, lane = spawnable[0];
      for (const l of spawnable) { x -= weightOf(l); if (x <= 0) { lane = l; break; } }
      const d = 3 + rand() * (lane.len - 6), p = lane.path.at(d);
      if (player) { const dist = Math.hypot(p[0] - player.x, p[1] - player.z); if (dist < 150 || dist > 330) continue; }
      if (!laneFree(lane, d, 12, 12)) continue;
      spawnOn(c, lane, d); return true;
    }
    return false;
  }

  for (let i = 0; i < N && spawnable.length; i++) { const c = newCar(); moving.push(c); all.push(c); respawn(c, null); }

  // ---- junction gate: may this car start its next movement?
  function canGo(c, mv) {
    if (mv.node.deg < 3) return true;
    for (const m of mv.conf) {
      for (const o of m.claims) if (o !== c) return false;
      for (const o of m.cars) if (o.d < m.len - o.len * 0.5) return false;   // still crossing our path
    }
    const patient = c.wait > 4 + (c.id % 4);
    if (!patient) for (const m of mv.yieldTo) {
      for (const o of m.from.cars) {
        if (o.nextMv !== m || o.state !== 'drive') continue;
        const rem = m.from.len - o.d;
        if (rem < Math.max(6, o.v * 3.2 + 3) && !(o.v < 0.3 && o.wait > 4)) return false;
      }
    }
    // don't drive into the junction unless there is room on the far side
    const t = mv.to; let room = Infinity;
    for (const o of t.cars) room = Math.min(room, o.d - o.len / 2);
    for (const m of mv.node.mvs) if (m.to === t && m !== mv) for (const o of m.cars) if (o !== c) room = -1;
    return room >= c.len * 0.6 + 1.5;
  }

  // ---- position along the car's own route (wraps into the previous / next element)
  function along(c, s) {
    let el = c.el;
    if (s > el.len) { const nx = el.isMv ? el.to : (c.nextMv || null); if (nx) { s -= el.len; el = nx; } }
    else if (s < 0 && c.prev) { el = c.prev; s += el.len; }
    return el.path.at(s);
  }
  const tmpLead = { gap: 0, v: 0 };
  function leader(c) {   // nearest car ahead along the route (same element, then the next ones)
    let gap = Infinity, lv = 0, el = c.el, base = -c.d, nextMv = c.nextMv;
    for (let k = 0; k < 3 && el; k++) {
      for (const o of el.cars) {
        if (o === c) continue;
        const g = base + o.d - (o.len + c.len) / 2;
        if ((k > 0 || o.d > c.d) && g < gap) { gap = g; lv = o.v; }
      }
      // cars from other movements merging into the same lane
      if (el.isMv) for (const m of el.node.mvs) if (m !== el && m.to === el.to) for (const o of m.cars) {
        const g = base + el.len - (m.len - o.d) - (o.len + c.len) / 2;
        if (o.d > m.len * 0.5 && g > -1 && g < gap) { gap = g; lv = o.v; }
      }
      if (gap < Infinity || base + el.len > 70) break;
      base += el.len;
      el = el.isMv ? el.to : nextMv; nextMv = null;
    }
    tmpLead.gap = gap; tmpLead.v = lv; return tmpLead;
  }
  const idm = (v, v0, gap, dv) => {
    const ss = IDM.s0 + Math.max(0, v * IDM.T + v * dv / (2 * Math.sqrt(IDM.a * IDM.b)));
    return IDM.a * (1 - Math.pow(v / Math.max(0.1, v0), 4) - (gap < Infinity ? (ss / Math.max(0.1, gap)) ** 2 : 0));
  };
  // braking to stand still at a line `gap` metres ahead (comfortable if possible, hard if needed)
  const stopAcc = (v, gap) => {
    if (gap <= 0.3) return -8;
    const need = (v * v) / (2 * gap);
    if (need > 1.2) return -Math.min(8, need * 1.15);
    return Math.min(IDM.a * 0.6, Math.sqrt(gap) * 0.8 - v);   // creep up to the line
  };
  function tramDanger(x, trams) {   // a tram on (or soon on) this crossing?
    for (const t of trams) {
      if (t.path !== TRAM_PATHS[x.ti] || t.hidden) continue;
      const front = t.d + t.len / 2, rear = t.d - t.len / 2;
      if (x.ts > rear - 3 && x.ts < front + Math.max(10, t.v * 7) + 4) return true;
    }
    return false;
  }

  function place(c, dt) {
    const f = along(c, c.d + c.len * 0.32), r = along(c, c.d - c.len * 0.32);
    let x = (f[0] + r[0]) / 2, z = (f[1] + r[1]) / 2;
    const hx = f[0] - r[0], hz = f[1] - r[1], hl = Math.hypot(hx, hz) || 1;
    if (c.lat) { x += -hz / hl * c.lat; z += hx / hl * c.lat; }
    const hd = Math.atan2(-hx, -hz);
    let dh = hd - c.car.rotation.y; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    if (!dt || Math.hypot(x - c.car.position.x, z - c.car.position.z) > 6) c.car.rotation.y = hd;
    else c.car.rotation.y += dh * Math.min(1, dt * 10);
    c.car.position.set(x, 0, z);
    const ff = along(c, c.d + c.len * 0.9);
    const st = Math.atan2(ff[2] * f[3] - ff[3] * f[2], ff[2] * f[2] + ff[3] * f[3]);
    c.steer = clamp(-st * 2.2, -0.5, 0.5);
  }

  function park(c) {
    const sp = c.parkSpot; c.parkSpot = null; sp.res = null; sp.car = c;
    leave(c);
    ev.parked++; c.state = 'parked'; c.spot = sp; c.spotLane = c.el; c.v = 0; c.d = sp.s; c.lat = sp.lat; c.lat0 = 0; place(c, 0);
    const k = moving.indexOf(c); if (k >= 0) moving.splice(k, 1);
  }
  function pullOut(c) {
    const lane = c.spotLane, sp = c.spot;
    if (!laneFree(lane, sp.s, 28, 7)) return false;
    if (sp.s < 30) for (const m of G.mvs) if (m.to === lane && m.cars.length) return false;
    ev.pulledOut++; sp.car = null; c.spot = null; c.state = 'drive';
    c.el = null; enter(c, lane, sp.s); c.prev = null;
    c.lat0 = sp.lat; c.lat = sp.lat; c.latFade = 0; c.v = 0;
    moving.push(c); return true;
  }

  const debug = Q.get('traffic') === 'debug' ? debugLines(scene, G) : null;
  let clock = 0, pullTimer = 2;
  const ev = { parked: 0, pulledOut: 0, respawned: 0, unstuck: 0, gateWaits: 0, tramWaits: 0 };
  const api = {
    list: moving, all, graph: G, ev,
    obstacles: [],   // [{x, z, half, range, gap, tram}] refreshed every frame by sandbox.js; cars and trams stop for them
    // hand a car over to the sandbox (the player takes it, or it is knocked off its lane); it leaves the traffic
    release(c) {
      if (c.parkSpot) { c.parkSpot.res = null; c.parkSpot = null; }
      if (c.spot) { c.spot.car = null; c.spot = null; }
      leave(c); c.el = null; c.state = 'gone';
      let k = moving.indexOf(c); if (k >= 0) moving.splice(k, 1);
      k = all.indexOf(c); if (k >= 0) all.splice(k, 1);
      return c;
    },
    // a car (back) into the traffic, on a street out of sight of the player
    adopt(car, player) {
      const c = { id: idc++, car, len: lenOf(car), v: 0, d: 0, el: null, prev: null, lat: 0, lat0: 0, latFade: 0, nextMv: null, want: null, wait: 0, stuck: 0, aggr: 0.85 + rand() * 0.3, state: 'drive' };
      moving.push(c); all.push(c);
      if (!respawn(c, player)) respawn(c, null);
      return c;
    },
    stats() {
      const s = { moving: moving.length, parked: all.length - moving.length, waiting: 0, stopped: 0, overlaps: 0, avgKmh: 0 };
      for (const c of moving) { s.avgKmh += c.v * 3.6 / Math.max(1, moving.length); if (c.v < 0.2) s.stopped++; if (c.wait > 8) s.waiting++; }
      for (let i = 0; i < moving.length; i++) for (let j = i + 1; j < moving.length; j++) {
        const a = moving[i].car.position, b = moving[j].car.position;
        if (Math.hypot(a.x - b.x, a.z - b.z) < 2.2) s.overlaps++;
      }
      s.avgKmh = Math.round(s.avgKmh); return s;
    },
    update(dt, player, trams = []) {
      clock += dt;
      // when traffic is thinner than asked for (cars parked), a parked car near the player pulls out
      pullTimer -= dt;
      if (pullTimer <= 0) {
        pullTimer = 3 + rand() * 4;
        if (moving.length < N) {
          const cand = all.filter((c) => c.state === 'parked' && Math.hypot(c.car.position.x - player.x, c.car.position.z - player.z) < 140);
          const c = cand[Math.floor(rand() * cand.length)];
          if (!(c && pullOut(c))) {
            const far = all.find((c2) => c2.state === 'parked' && Math.hypot(c2.car.position.x - player.x, c2.car.position.z - player.z) > 230);
            if (far) { far.spot.car = null; far.spot = null; far.state = 'drive'; far.el = null; far.lat = 0; moving.push(far); if (!respawn(far, player)) respawn(far, null); }
          }
        }
      }
      for (let ci = 0; ci < moving.length; ci++) {
        const c = moving[ci];
        const dist = Math.hypot(c.car.position.x - player.x, c.car.position.z - player.z);
        // recycle cars far from the player, or stuck out of sight
        if ((dist > 360 || (c.stuck > 40 && dist > 90)) && ((clock + c.id * 0.37) % 1) < dt * 1.5) { if (respawn(c, player)) { ev.respawned++; if (dist <= 360) ev.unstuck++; continue; } }
        // lane change towards the lane of the next turn
        if (c.want && c.el.isLane && c.want !== c.el) {
          const el = c.el, w = c.want, dm = c.d * w.len / el.len;
          if (el.len - c.d < 6) { const own = el.mvs.find((m) => m.to.g === c.nextMv.to.g) || el.mvs[0]; c.nextMv = own || null; c.want = null; }
          else if (laneFree(w, dm, c.len + Math.max(6, c.v * 1.2), c.len + 4)) {
            leave(c); w.cars.push(c);
            c.lat0 = c.lat = el.off - w.off + c.lat; c.latFade = 0; c.el = w; c.d = dm; c.want = null;
          }
        }
        const cur = c.el;
        const rem = cur.len - c.d;
        const v0 = cur.vmax * c.aggr;
        let acc = idm(c.v, cur.isMv ? Math.min(v0, cur.vc) : v0, Infinity, 0);
        // the car ahead
        const L = leader(c);
        if (L.gap < Infinity) acc = Math.min(acc, idm(c.v, v0, Math.max(0.05, L.gap), c.v - L.v));
        // slow down for the coming turn
        if (cur.isLane && c.nextMv && c.v > c.nextMv.vc) acc = Math.min(acc, (c.nextMv.vc ** 2 - c.v ** 2) / (2 * Math.max(2, rem - 1)));
        // junction gate
        let gate = Infinity;
        if (cur.isLane && !c.parkSpot) {
          if (!c.nextMv) { if (!cur.to.edge) gate = rem - 0.5; }   // dead end with no way on: stop (gets recycled later)
          else if (c.commit !== c.nextMv && c.nextMv.node.deg >= 3) {
            if (rem < Math.max(14, c.v * c.v / 3 + 6)) {
              if (canGo(c, c.nextMv)) { if (rem < Math.max(3, c.v * 1.1)) { c.commit = c.nextMv; c.nextMv.claims.add(c); } }
              else { gate = rem - 0.6; if (c.wait === 0 && c.v < 0.5) ev.gateWaits++; }
            }
          }
        }
        // tram crossings ahead on this element and the next
        if (trams.length) {
          let base = -c.d, e2 = cur, nm = c.nextMv;
          for (let k = 0; k < 2 && e2; k++) {
            for (const x of e2.xing) {
              const g = base + x.s - c.len / 2 - 2.5;
              if (g < 0.6 || g > 45) continue;
              if (tramDanger(x, trams)) { gate = Math.min(gate, g); if (c.wait === 0 && c.v < 0.5) ev.tramWaits++; }
            }
            base += e2.len; e2 = e2.isMv ? e2.to : nm; nm = null;
          }
          // trams sharing the road ahead (same lane or crossing in front)
          const p = c.car.position, hx = -Math.sin(c.car.rotation.y), hz = -Math.cos(c.car.rotation.y);
          for (const t of trams) {
            if (!t.g.visible || t.hidden) continue;
            if (Math.abs(t.g.position.x - p.x) > 55 || Math.abs(t.g.position.z - p.z) > 55) continue;
            for (let k = -2; k <= 2; k++) {
              const q = t.path.at(t.d + k * t.len / 4.5), dx = q[0] - p.x, dz = q[1] - p.z;
              const ah = dx * hx + dz * hz, side = Math.abs(dx * hz - dz * hx);
              if (ah > 0 && ah < 40 && side < 2.3) {
                const g = ah - c.len / 2 - 2.5, same = q[2] * hx + q[3] * hz;
                if (same > 0.7) acc = Math.min(acc, idm(c.v, v0, Math.max(0.05, g), c.v - t.v));
                else gate = Math.min(gate, Math.max(0.05, g));
              }
            }
          }
        }
        // the player in front
        if (!player.fly) {
          const p = c.car.position, hx = -Math.sin(c.car.rotation.y), hz = -Math.cos(c.car.rotation.y);
          const dx = player.x - p.x, dz = player.z - p.z, ah = dx * hx + dz * hz, side = Math.abs(dx * hz - dz * hx);
          if (ah > 0 && ah < 30 && side < 1.7 + Math.min(1, ah / 15)) gate = Math.min(gate, Math.max(0.05, ah - c.len / 2 - (player.gap || 2.2)));
        }
        // things the sandbox (sandbox.js) leaves in the road: abandoned and wrecked cars, people crossing or running
        if (api.obstacles.length) {
          const p = c.car.position, hx = -Math.sin(c.car.rotation.y), hz = -Math.cos(c.car.rotation.y);
          for (const o of api.obstacles) {
            const dx = o.x - p.x, dz = o.z - p.z; if (dx > 32 || dx < -32 || dz > 32 || dz < -32) continue;
            const ah = dx * hx + dz * hz, side = Math.abs(dx * hz - dz * hx);
            if (ah > 0 && ah < (o.range || 30) && side < (o.half || 1.7)) gate = Math.min(gate, Math.max(0.05, ah - c.len / 2 - (o.gap || 2.2)));
          }
        }
        // parking: brake to the spot, then ease sideways to the kerb
        if (c.parkSpot) {
          const sp = c.parkSpot, r2 = sp.s - c.d;
          if (sp.s > cur.len) { sp.res = null; c.parkSpot = null; chooseNext(c); }
          else {
            gate = Math.min(gate, r2 + IDM.s0 * 0);
            if (r2 < 0.4 && c.v < 0.5) { park(c); ci--; continue; }
            c.lat = sp.lat * smooth(1 - r2 / 12);
          }
        }
        if (gate < Infinity) acc = Math.min(acc, stopAcc(c.v, gate));
        c.v = Math.max(0, c.v + clamp(acc, -8, IDM.a) * dt);
        const step = Math.min(c.v * dt, gate < Infinity ? Math.max(0, gate) + 0.05 : Infinity);
        c.d += step;
        if (c.v < 0.3) { c.wait += dt; c.stuck += dt; } else { c.wait = 0; c.stuck = Math.max(0, c.stuck - dt * 2); }
        // pulling out / lane change: fade the sideways offset over ~12 m
        if (c.lat0 && !c.parkSpot) { c.latFade += step / 12; c.lat = c.lat0 * (1 - smooth(c.latFade)); if (c.latFade >= 1) c.lat = c.lat0 = 0; }
        // next element
        let guard = 0, gone = false;
        while (c.d > c.el.len && guard++ < 4) {
          const e0 = c.el, over = c.d - e0.len;
          if (e0.isMv) enter(c, e0.to, over);
          else if (c.nextMv) { const m = c.nextMv; enter(c, m, over); if (m.node.deg >= 3) m.claims.add(c); }
          else { if (!respawn(c, player)) respawn(c, null); gone = true; break; }
        }
        if (gone) continue;
        place(c, dt);
        c.car.visible = dist < 270;
        if (c.car.visible) rollWheels(c.car, step, c.steer);
      }
    },
  };
  TRAFFIC = api;
  return api;
}

// ---------------------------------------------------------------- parked cars along the kerbs (part of the traffic)
export function parkCars(scene, city, rand, opts = {}) {
  const T = TRAFFIC; if (!T) return [];
  const max = opts.count || 60, out = [];
  const spots = [];
  for (const l of T.graph.lanes) for (const s of l.spots) spots.push([l, s]);
  for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
  for (const [lane, sp] of spots) {
    if (out.length >= max) break;
    if (sp.car || sp.res) continue;
    const car = makeCar(pickType(rand), rand); scene.add(car);
    const p = lane.path.at(sp.s, sp.lat);
    car.position.set(p[0], 0, p[1]); car.rotation.y = Math.atan2(-p[2], -p[3]);
    const c = { id: 10000 + out.length, car, len: (car.userData.dims && car.userData.dims.length) || 4.3, v: 0, d: sp.s, el: lane, prev: null, lat: sp.lat, lat0: 0, latFade: 0,
      nextMv: null, want: null, wait: 0, stuck: 0, aggr: 0.85 + rand() * 0.3, state: 'parked', spot: sp, spotLane: lane };
    sp.car = c; T.all.push(c); out.push(car);
  }
  return out;
}

// ?traffic=debug draws the lanes (blue), turn curves (green = priority, orange = give way) and tram crossings (red)
function debugLines(scene, G) {
  const mk = (col) => ({ col, v: [] });
  const sets = [mk(0x3060ff), mk(0x20c040), mk(0xff8020), mk(0xff2020)];
  const add = (s, P) => { for (let i = 0; i < P.p.length - 1; i++) s.v.push(P.p[i][0], 0.25, P.p[i][1], P.p[i + 1][0], 0.25, P.p[i + 1][1]); };
  for (const l of G.lanes) add(sets[0], l.path);
  for (const m of G.mvs) add(m.yieldTo.length ? sets[2] : sets[1], m.path);
  for (const el of [...G.lanes, ...G.mvs]) for (const x of el.xing) { const p = el.path.at(x.s); sets[3].v.push(p[0], 0.2, p[1], p[0], 2.5, p[1]); }
  for (const s of sets) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(s.v, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: s.col, fog: false })); l.renderOrder = 10; scene.add(l);
  }
  return true;
}

function segDist(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
  const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
  return Math.hypot(x - a[0] - dx * u, z - a[1] - dz * u);
}
