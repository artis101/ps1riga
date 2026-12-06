// Rīga 1994 sandbox: the open-world layer on top of the city, the trams and the AI traffic.
//   * the player on foot (third person, V for first person) and in any car: F gets in and out of
//     parked cars, cars standing about and cars in traffic (the driver gets out and runs)
//   * arcade driving: throttle / brake / reverse, speed-sensitive steering, tyres that let go into slides,
//     handbrake turns, a chase camera that stays out of walls, engine / skid / crash / horn sounds, skid marks
//   * collisions: cars are 2D rigid boxes; they hit buildings (the city height map), trees, each other,
//     the AI traffic (hard hits knock an AI car off its lane, it becomes a loose wreck), trams (never move)
//   * pedestrians on the footways and Old Town lanes: they stroll, wait at tram stops, jump out of the way
//     of a fast car, run from crashes and carjackings, and get knocked over (and get up again)
//   * street life: extra cars left on pavements and squares, some with their driver standing beside them
// Everything here is original to this project. Tuning numbers are game feel, not sourced facts.
import * as THREE from 'three';
import { adoptPS1 } from './adopt.js';
import { LAYERS } from './depth.js';
import { makeCar, pickType, rollWheels } from './traffic.js';
import { createCharacter, randomPerson, PRESETS } from 'chr/character.js';
import { CharacterAnimator } from 'chr/animator.js';
import { createEngines, engineFor } from './engines.js';
import { perfFor, derive, driveAccel, brakeDecel, resist } from './performance.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const hyp = Math.hypot;

// display names. How each car drives (power, weight, top speed, 0-100, grip, brakes, steering lock) comes from the real
// figures in performance.js, per engine: a W124 250 D and a 300 E are different cars.
export const CAR_SPECS = {
  'vaz-2101': { name: 'VAZ-2101 Žigulis' }, 'vaz-2106': { name: 'VAZ-2106' }, 'vaz-2108': { name: 'VAZ-2108 Samara' },
  'moskvich-412': { name: 'Moskvič 412' }, 'volga-24': { name: 'GAZ-24 Volga' }, 'zaz-968m': { name: 'ZAZ-968M Zaporožecs' },
  'raf-2203': { name: 'RAF-2203 Latvija' }, 'uaz-469': { name: 'UAZ-469' }, 'mercedes-w124': { name: 'Mercedes W124' },
  'mercedes-w140': { name: 'Mercedes W140' }, 'audi-80-b3': { name: 'Audi 80' },
};
const DEFAULT_SPEC = { name: 'Car' };
const perfOf = (car) => perfFor(engineFor(car), car.userData.dims);
const WALK = 3.2, RUN = 7.5, PR = 0.34;   // player radius on foot

// ---------------------------------------------------------------- people: the procedural characters (characters/character.js)
// One skinned mesh and one draw call each, animated by Kimodo clips with IK on top (characters/animator.js).
// A figure stands on the footway layer; its dark contact patch sits on the shadow layer.
const LOD_FAR = 32;   // metres: beyond this a person is drawn with the plain mesh (a quarter of the triangles)
function makeFigure(opts, seed) {
  const mesh = createCharacter({ ...opts, shadowY: LAYERS.shadow - LAYERS.footway });
  mesh.position.y = LAYERS.footway;
  const b = mesh.userData.spec.build;
  // s: how briskly they move (old and heavy people flee more slowly)
  return { mesh, anim: new CharacterAnimator(mesh, { seed }), V: { s: Math.max(0.9, Math.min(1.04, 1.05 - 0.16 * b.age - 0.06 * Math.max(0, b.weight))) } };
}

// ---------------------------------------------------------------- sound (procedural, Web Audio)
function makeAudio() {
  let ac = null, on = true, master, o1, o2, eg, ef, sg, hg;
  const start = () => {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    master = ac.createGain(); master.gain.value = on ? 0.5 : 0; master.connect(ac.destination);
    const nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    api.nb = nb; api.ac = ac; api.master = master;
    o1 = ac.createOscillator(); o1.type = 'sawtooth'; o2 = ac.createOscillator(); o2.type = 'square';
    ef = ac.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 420; eg = ac.createGain(); eg.gain.value = 0;
    const g2 = ac.createGain(); g2.gain.value = 0.5; o1.connect(ef); o2.connect(g2); g2.connect(ef); ef.connect(eg); eg.connect(master); o1.start(); o2.start();
    const ns = ac.createBufferSource(); ns.buffer = nb; ns.loop = true; const bf = ac.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 1380; bf.Q.value = 4.8;
    const sf = ac.createBiquadFilter(); sf.type = 'lowpass'; sf.frequency.value = 2400; sf.Q.value = 0.7;
    sg = ac.createGain(); sg.gain.value = 0; ns.connect(bf); bf.connect(sf); sf.connect(sg); sg.connect(master); ns.start();
    const h1 = ac.createOscillator(), h2 = ac.createOscillator(); h1.type = h2.type = 'square'; h1.frequency.value = 392; h2.frequency.value = 494;
    const hf = ac.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 1700; hg = ac.createGain(); hg.gain.value = 0;
    h1.connect(hf); h2.connect(hf); hf.connect(hg); hg.connect(master); h1.start(); h2.start();
  };
  const api = {
    start, nb: null, ac: null, master: null, synth: false,
    get on() { return on; },
    toggle() { on = !on; if (master) master.gain.value = on ? 0.5 : 0; return on; },
    set(engine, rpm, load, skid, horn) {
      if (!ac) return; const t = ac.currentTime;
      o1.frequency.setTargetAtTime(34 + rpm * 105, t, 0.04); o2.frequency.setTargetAtTime((34 + rpm * 105) * 0.5, t, 0.04);
      ef.frequency.setTargetAtTime(260 + rpm * 900 + load * 500, t, 0.05);
      eg.gain.setTargetAtTime(engine && !api.synth ? 0.05 + 0.07 * load + 0.03 * rpm : 0, t, 0.06);   // old two-oscillator engine: only if the engine synth (engines.js) could not start
      sg.gain.setTargetAtTime(skid * 0.22, t, 0.05); hg.gain.setTargetAtTime(horn ? 0.12 : 0, t, 0.015);
    },
    crash(vol) {
      if (!ac || !on) return; const t = ac.currentTime, s = ac.createBufferSource(); s.buffer = api.nb;
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500 + vol * 900;
      const g = ac.createGain(); g.gain.setValueAtTime(Math.min(0.9, 0.15 + vol * 0.6), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18 + vol * 0.25);
      s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5, 0.6);
    },
  };
  return api;
}

// ---------------------------------------------------------------- the sandbox
export function createSandbox(ctx) {
  const { scene, camera, city, D, P, keys, touch, traffic, trams, toast } = ctx;
  const Q = new URLSearchParams(location.search);
  let seed = 4991; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const audio = makeAudio();
  // engine sounds per car and engine type (engines.js): the player's car and the nearest traffic
  const engines = createEngines({ topOf: (car) => derive(engineFor(car)).vTop });
  const B = city.bounds;

  // ---- ground truth: solid (buildings), water (minus bridge decks), trees
  const DW = Math.ceil(B.WX), DH = Math.ceil(B.WZ);
  const deck = (() => {
    const c = document.createElement('canvas'); c.width = DW; c.height = DH; const g = c.getContext('2d');
    g.strokeStyle = '#fff'; g.lineCap = 'butt'; g.lineJoin = 'round';
    for (const r of D.roads) { g.lineWidth = Math.max(1.8, r.t === 't' ? 3 : r.w); g.beginPath(); g.moveTo(r.p[0] - B.X0, -r.p[1] - B.Z0); for (let i = 2; i < r.p.length; i += 2) g.lineTo(r.p[i] - B.X0, -r.p[i + 1] - B.Z0); g.stroke(); }
    const d = g.getImageData(0, 0, DW, DH).data, m = new Uint8Array(DW * DH); for (let i = 0; i < m.length; i++) m[i] = d[i * 4] > 127 ? 1 : 0; return m;
  })();
  const deckAt = (x, z) => { const i = Math.floor(x - B.X0), j = Math.floor(z - B.Z0); return i >= 0 && j >= 0 && i < DW && j < DH && deck[j * DW + i] === 1; };
  const water = (x, z) => city.waterAt(x, z) && !deckAt(x, z) && !city.deckAt(x, z);
  const EDGE = 38, solid = (x, z) => city.heightAt(x, z) > 0.6 || x < B.X0 - EDGE || x > B.X0 + B.WX + EDGE || z < B.Z0 - EDGE || z > B.Z0 + B.WZ + EDGE;
  const walkable = (x, z, r = PR) => !(solid(x + r, z) || solid(x - r, z) || solid(x, z + r) || solid(x, z - r) || water(x, z));
  const TREE_R = 0.24, treeGrid = new Map(), tkey = (x, z) => Math.floor(x / 8) * 4096 + Math.floor(z / 8);
  const addRound = (x, z, r) => { const k = tkey(x, z); if (!treeGrid.has(k)) treeGrid.set(k, []); treeGrid.get(k).push([x, z, r]); };
  for (let i = 0; i + 1 < D.trees.length; i += 2) { const x = D.trees[i], z = -D.trees[i + 1]; if (city.heightAt(x, z) > 1 || city.waterAt(x, z)) continue; addRound(x, z, TREE_R); }
  addRound(-112.5, 152, 1.3); addRound(-125, 140, 1.9);   // the Christmas tree and the kiosk on Town Hall Square (main.js squareLife)
  const roundsNear = (x, z, out) => { out.length = 0; const cx = Math.floor(x / 8), cz = Math.floor(z / 8); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = treeGrid.get((cx + i) * 4096 + cz + j); if (a) for (const t of a) out.push(t); } return out; };
  const nearestWalkable = (x, z) => { for (let r = 0; r <= 60; r += 1) { const n = Math.max(1, Math.round(r * 6)); for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (walkable(px, pz, 0.6)) return [px, pz]; } } return [x, z]; };

  // ---- cars as 2D rigid boxes
  const bodies = [];   // every car the sandbox owns: left about (home 'static'), taken from traffic (home 'traffic')
  const dimsOf = (car) => { const d = car.userData.dims || {}; return [(d.length || 4.3) / 2, (d.width || 1.7) / 2, d.wheelbase || 2.5]; };
  function makeBody(car, home) {
    const [hl, hw, wb] = dimsOf(car), spec = CAR_SPECS[car.userData.slug] || DEFAULT_SPEC, perf = perfOf(car), m = perf.mass;
    const b = { car, perf, aPrev: 0, x: car.position.x, z: car.position.z, yaw: car.rotation.y, vx: 0, vz: 0, w: 0, hl, hw, wb, spec, m, inv: 1 / m, invI: 12 / (m * (4 * hl * hl + 4 * hw * hw)),
      steer: 0, home, asleep: true, idle: 0, driverT: 0, sink: 0, skidL: null, skidR: null, slip: 0 };
    bodies.push(b); return b;
  }
  const dropBody = (b) => { const i = bodies.indexOf(b); if (i >= 0) bodies.splice(i, 1); };
  const syncCar = (b) => { b.car.position.set(b.x, b.sink ? -b.sink : 0, b.z); b.car.rotation.y = b.yaw; };

  // colliders near the player, rebuilt every frame: sandbox bodies, traffic cars (kinematic), trams (kinematic)
  const near = [];
  const col = (x, z, yaw, hl, hw) => ({ x, z, fx: -Math.sin(yaw), fz: -Math.cos(yaw), hl, hw, vx: 0, vz: 0, w: 0, inv: 0, invI: 0, body: null, rec: null, tram: null });
  function gather(cx, cz, R) {
    near.length = 0;
    for (const b of bodies) { if (Math.abs(b.x - cx) > R || Math.abs(b.z - cz) > R) continue; near.push(b); b.fx = -Math.sin(b.yaw); b.fz = -Math.cos(b.yaw); }
    for (const c of traffic.all) {
      const p = c.car.position; if (Math.abs(p.x - cx) > R || Math.abs(p.z - cz) > R) continue;
      const u = c.car.userData; if (!u._hl) [u._hl, u._hw] = dimsOf(c.car);
      const k = col(p.x, p.z, c.car.rotation.y, u._hl, u._hw); k.rec = c; k.vx = k.fx * c.v; k.vz = k.fz * c.v; near.push(k);
    }
    for (const t of trams.list) {
      if (!t.g.visible || t.hidden) continue; const p = t.g.position; if (Math.abs(p.x - cx) > R + 15 || Math.abs(p.z - cz) > R + 15) continue;
      const k = col(p.x, p.z, t.g.rotation.y + Math.PI, t.len / 2, 1.3); k.tram = t; k.vx = -k.fx * t.v; k.vz = -k.fz * t.v; near.push(k);
    }
  }
  // signed box distance helper: point in a collider's frame -> [along, across]
  const toLocal = (c, x, z) => { const dx = x - c.x, dz = z - c.z; return [dx * c.fx + dz * c.fz, -dx * c.fz + dz * c.fx]; };
  // push a circle out of a box; returns the push [px, pz] or null
  function circleOut(c, x, z, r) {
    const [la, lc] = toLocal(c, x, z), qa = clamp(la, -c.hl, c.hl), qc = clamp(lc, -c.hw, c.hw);
    let da = la - qa, dc = lc - qc, d = hyp(da, dc);
    if (d >= r) return null;
    if (d < 1e-6) { const ea = c.hl - Math.abs(la), ec = c.hw - Math.abs(lc); if (ea < ec) { da = Math.sign(la) || 1; dc = 0; d = -ea; } else { da = 0; dc = Math.sign(lc) || 1; d = -ec; } }
    else { da /= d; dc /= d; }
    const k = r - d; return [(da * c.fx - dc * c.fz) * k, (da * c.fz + dc * c.fx) * k];
  }
  const boxDist = (c, x, z) => { const [la, lc] = toLocal(c, x, z); return hyp(Math.max(0, Math.abs(la) - c.hl), Math.max(0, Math.abs(lc) - c.hw)); };

  // impulse between A (dynamic) and Bq (dynamic or kinematic) at point (px, pz), normal n from B to A. Returns A's speed change.
  function impulse(A, Bq, nx, nz, px, pz, e, mu) {
    const rax = px - A.x, raz = pz - A.z, rbx = px - Bq.x, rbz = pz - Bq.z;
    const rvx = (A.vx + A.w * raz) - (Bq.vx + Bq.w * rbz), rvz = (A.vz - A.w * rax) - (Bq.vz - Bq.w * rbx);
    const vn = rvx * nx + rvz * nz; if (vn >= 0) return 0;
    const ca = raz * nx - rax * nz, cb = rbz * nx - rbx * nz;
    const j = -(1 + e) * vn / (A.inv + Bq.inv + ca * ca * A.invI + cb * cb * Bq.invI);
    A.vx += j * nx * A.inv; A.vz += j * nz * A.inv; A.w += j * ca * A.invI;
    Bq.vx -= j * nx * Bq.inv; Bq.vz -= j * nz * Bq.inv; Bq.w -= j * cb * Bq.invI;
    const tx = -nz, tz = nx, vt = rvx * tx + rvz * tz, ta = raz * tx - rax * tz, tb = rbz * tx - rbx * tz;
    const jt = clamp(-vt / (A.inv + Bq.inv + ta * ta * A.invI + tb * tb * Bq.invI), -mu * j, mu * j);
    A.vx += jt * tx * A.inv; A.vz += jt * tz * A.inv; A.w += jt * ta * A.invI;
    Bq.vx -= jt * tx * Bq.inv; Bq.vz -= jt * tz * Bq.inv; Bq.w -= jt * tb * Bq.invI;
    return j * A.inv;
  }
  const corners = (c, out) => { let k = 0; for (const sa of [1, -1]) for (const sc of [1, -1]) { out[k++] = c.x + c.fx * c.hl * sa - c.fz * c.hw * sc; out[k++] = c.z + c.fz * c.hl * sa + c.fx * c.hw * sc; } return out; };
  const cA = new Float64Array(8), cB = new Float64Array(8);
  // box against box (SAT). Returns [nx, nz, depth, px, pz] with n from Bq to A, or null.
  function boxHit(A, Bq) {
    const dx = A.x - Bq.x, dz = A.z - Bq.z, reach = A.hl + A.hw + Bq.hl + Bq.hw; if (Math.abs(dx) > reach || Math.abs(dz) > reach) return null;
    let best = 1e9, bx = 0, bz = 0;
    for (const [ax, az] of [[A.fx, A.fz], [-A.fz, A.fx], [Bq.fx, Bq.fz], [-Bq.fz, Bq.fx]]) {
      const ra = A.hl * Math.abs(A.fx * ax + A.fz * az) + A.hw * Math.abs(-A.fz * ax + A.fx * az);
      const rb = Bq.hl * Math.abs(Bq.fx * ax + Bq.fz * az) + Bq.hw * Math.abs(-Bq.fz * ax + Bq.fx * az);
      const d = dx * ax + dz * az, o = ra + rb - Math.abs(d); if (o <= 0) return null;
      if (o < best) { best = o; const s = d < 0 ? -1 : 1; bx = ax * s; bz = az * s; }
    }
    corners(A, cA); corners(Bq, cB);
    let px = 0, pz = 0, n = 0;
    for (let i = 0; i < 8; i += 2) { const [la, lc] = toLocal(Bq, cA[i], cA[i + 1]); if (Math.abs(la) <= Bq.hl + 0.02 && Math.abs(lc) <= Bq.hw + 0.02) { px += cA[i]; pz += cA[i + 1]; n++; } }
    for (let i = 0; i < 8; i += 2) { const [la, lc] = toLocal(A, cB[i], cB[i + 1]); if (Math.abs(la) <= A.hl + 0.02 && Math.abs(lc) <= A.hw + 0.02) { px += cB[i]; pz += cB[i + 1]; n++; } }
    if (n) { px /= n; pz /= n; } else { px = (A.x + Bq.x) / 2; pz = (A.z + Bq.z) / 2; }
    return [bx, bz, best, px, pz];
  }
  // the way out of a wall at a solid point: towards the free side
  function wallNormal(x, z) {
    let nx = 0, nz = 0;
    for (let r = 0.6; r <= 2.4; r *= 2) { for (let k = 0; k < 8; k++) { const a = k * 0.7854, dx = Math.cos(a), dz = Math.sin(a); if (!solid(x + dx * r, z + dz * r)) { nx += dx; nz += dz; } } if (nx || nz) break; }
    const l = hyp(nx, nz); return l < 1e-6 ? null : [nx / l, nz / l];
  }
  const SAMPLES = [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1], [0.5, 1], [0.5, -1], [-0.5, 1], [-0.5, -1]];
  const rounds = [];
  let crashVol = 0, crashAt = null, shake = 0;
  const hitEvent = (dv, x, z, isPlayer) => { if (dv > 1.2) { crashVol = Math.max(crashVol, Math.min(1, dv / 12)); if (isPlayer) shake = Math.max(shake, Math.min(0.5, dv * 0.035)); if (dv > 3.5) crashAt = [x, z]; } };
  const STATICW = { x: 0, z: 0, vx: 0, vz: 0, w: 0, inv: 0, invI: 0 };
  function collideWorld(b) {
    for (const [sa, sc] of SAMPLES) {
      const x = b.x + b.fx * b.hl * sa - b.fz * b.hw * sc, z = b.z + b.fz * b.hl * sa + b.fx * b.hw * sc;
      if (!solid(x, z)) continue;
      let n = wallNormal(x, z); if (!n) { const l = hyp(b.x - x, b.z - z) || 1; n = [(b.x - x) / l, (b.z - z) / l]; }
      let d = 0.1; while (d < 2.5 && solid(x + n[0] * d, z + n[1] * d)) d += 0.1;
      const dv = impulse(b, STATICW, n[0], n[1], x, z, 0.18, 0.35);
      b.x += n[0] * d; b.z += n[1] * d;
      hitEvent(dv, x, z, b === player.car);
    }
    for (const t of roundsNear(b.x, b.z, rounds)) {
      const [la, lc] = toLocal(b, t[0], t[1]), qa = clamp(la, -b.hl, b.hl), qc = clamp(lc, -b.hw, b.hw);
      let da = qa - la, dc = qc - lc, d = hyp(da, dc); if (d >= t[2]) continue;
      if (d < 1e-4) { da = -la; dc = -lc; d = hyp(da, dc) || 1; da /= d; dc /= d; d = 0; } else { da /= d; dc /= d; }
      const nx = da * b.fx - dc * b.fz, nz = da * b.fz + dc * b.fx, px = t[0] + nx * d, pz = t[1] + nz * d;
      const dv = impulse(b, STATICW, nx, nz, px, pz, 0.15, 0.3);
      b.x += nx * (t[2] - d); b.z += nz * (t[2] - d);
      hitEvent(dv, px, pz, b === player.car);
    }
  }
  // take a traffic car off its lane: it becomes a loose body with the speed it had
  function loosen(c, withDriver) {
    const wasMoving = c.state === 'drive', v = c.v || 0;
    traffic.release(c);
    const b = makeBody(c.car, 'traffic'); b.fx = -Math.sin(b.yaw); b.fz = -Math.cos(b.yaw);
    b.vx = b.fx * v; b.vz = b.fz * v; b.asleep = false;
    if (wasMoving && withDriver) b.driverT = 1.4;
    return b;
  }
  function collideBodies(b) {
    for (let i = 0; i < near.length; i++) {
      let o = near[i]; if (o === b) continue;
      if (o.body) o = o.body;   // a traffic car that was loosened earlier this frame
      const h = boxHit(b, o); if (!h) continue;
      if (o.rec) {
        const c = o.rec;
        if (c.state === 'parked') { const nb = loosen(c, false); near[i].body = nb; o = nb; }
        else {
          const rvn = (b.vx - o.vx) * h[0] + (b.vz - o.vz) * h[1];
          if (rvn < -4.5) { const nb = loosen(c, true); near[i].body = nb; o = nb; }
        }
      }
      const dv = impulse(b, o, h[0], h[1], h[3], h[4], 0.2, 0.3);
      if (o.inv) { const k = b.inv / (b.inv + o.inv); b.x += h[0] * h[2] * k; b.z += h[1] * h[2] * k; o.x -= h[0] * h[2] * (1 - k); o.z -= h[1] * h[2] * (1 - k); o.asleep = false; o.idle = 0; }
      else { b.x += h[0] * h[2]; b.z += h[1] * h[2]; if (o.rec && dv > 0.4) o.rec.v *= 0.3; }
      hitEvent(dv, h[3], h[4], b === player.car || o === player.car);
    }
  }

  // ---- driving model (the player's car)
  // Longitudinal forces come from performance.js (real power, weight, drag, traction: the published top speed and 0-100);
  // braking and cornering are capped at the car's grip in g, and the steering lock comes from its turning circle.
  // Arcade parts that stay: keyboard steering eases off with speed, the handbrake swings the tail, slides recover.
  function drive(b, inp, dt) {
    const p = b.perf, fx = b.fx, fz = b.fz, rx = -fz, rz = fx;
    let vf = b.vx * fx + b.vz * fz, vl = b.vx * rx + b.vz * rz;
    const sp = Math.abs(vf), maxSteer = (p.lock - 0.045) / (1 + sp * sp / 170) + 0.045;
    b.steer += clamp(inp.steer * maxSteer - b.steer, -dt * 2.4, dt * 2.4);
    let a = 0;
    if (inp.hand && sp < 1.2) a = -Math.sign(vf) * Math.min(sp / dt, 10);
    else {
      if (inp.gas > 0) a = vf < -0.5 ? brakeDecel(p, sp) * inp.gas : driveAccel(p, Math.max(0, vf), inp.gas, b.aPrev);
      else if (inp.gas < 0) {
        // reverse gear pulls like first gear and tops out a little above first gear's power peak
        if (vf > 0.5) a = brakeDecel(p, sp) * inp.gas;
        else a = driveAccel(p, 0, 1, 0) * 0.8 * inp.gas * Math.max(0, 1 + vf / (p.vLow * 1.4));
      } else a = -Math.sign(vf) * Math.min(sp / dt, resist(p, sp) / p.mass + 0.45);   // coasting: air, tyres, engine braking
      if (inp.hand) a -= Math.sign(vf) * Math.min(sp / dt, p.brake * 9.81 * 0.45);   // handbrake: rear wheels only
    }
    b.aPrev = inp.gas > 0 && vf >= 0 ? a : 0;
    const braking = (inp.gas < 0 && vf > 0.5) || (inp.gas > 0 && vf < -0.5);
    const nv = vf + a * dt; vf = braking && nv * vf < 0 ? 0 : nv;
    // tyres: sideways speed is killed fast while they hold, slowly once they slide; the handbrake lets the tail go
    const slip = Math.abs(vl), latMax = p.lat * 9.81 * (inp.hand ? 1.17 : 1);
    let grip = p.lat * 12 * (inp.hand ? 0.2 : 1); if (slip > 3.2) grip *= 0.5;
    const kill = latMax * (inp.hand ? 0.3 : 0.86);
    vl += clamp(-vl * Math.min(1, grip * dt), -kill * dt, kill * dt);
    let wd = -vf * Math.tan(b.steer) / b.wb;
    if (Math.abs(wd * vf) > latMax) wd = Math.sign(wd) * latMax / Math.abs(vf);
    if (inp.hand && sp > 4) wd *= 1.55;
    b.w += (wd - b.w) * Math.min(1, dt * (inp.hand ? 4.5 : 9));
    b.vx = fx * vf + rx * vl; b.vz = fz * vf + rz * vl;
    b.slip = (slip > 2.6 || (inp.hand && sp > 5) || (braking && sp > 9 && inp.hand)) ? Math.min(1, 0.35 + slip / 8) : 0;
    b.vf = vf;
  }
  // a car nobody drives: it rolls a little, scrubs sideways speed, comes to rest
  function coast(b, dt) {
    const fx = b.fx, fz = b.fz, rx = -fz, rz = fx;
    let vf = b.vx * fx + b.vz * fz, vl = b.vx * rx + b.vz * rz;
    vf -= Math.sign(vf) * Math.min(Math.abs(vf), 3.2 * dt); vl -= Math.sign(vl) * Math.min(Math.abs(vl), 9 * dt);
    b.vx = fx * vf + rx * vl; b.vz = fz * vf + rz * vl; b.w *= Math.exp(-3.5 * dt); b.vf = vf;
    if (hyp(b.vx, b.vz) < 0.06 && Math.abs(b.w) < 0.05) { b.vx = b.vz = b.w = 0; b.asleep = true; }
  }
  function stepBody(b, dt) {
    b.yaw += b.w * dt; b.x += b.vx * dt; b.z += b.vz * dt;
    b.fx = -Math.sin(b.yaw); b.fz = -Math.cos(b.yaw);
    collideWorld(b); collideBodies(b);
    if (!b.sink && water(b.x, b.z)) { b.sink = 0.01; b.asleep = false; }
  }

  // ---- skid marks: a ring of dark quads just above the street
  const SK = 600, skPos = new Float32Array(SK * 12), skGeo = new THREE.BufferGeometry();
  { const idx = [], nor = new Float32Array(SK * 12); for (let i = 0; i < SK; i++) { idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); for (let k = 0; k < 4; k++) nor[i * 12 + k * 3 + 1] = 1; }
    skGeo.setAttribute('position', new THREE.BufferAttribute(skPos, 3)); skGeo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); skGeo.setIndex(idx); }
  const skMesh = new THREE.Mesh(skGeo, new THREE.MeshLambertMaterial({ color: new THREE.Color(lin(0.13), lin(0.13), lin(0.14)), side: THREE.DoubleSide }));
  skMesh.frustumCulled = false; skMesh.name = 'skid-marks'; adoptPS1(skMesh); scene.add(skMesh);
  let skN = 0; const SKY = LAYERS.decal + 0.005;
  function skidQuad(a, b2) {
    const dx = b2[0] - a[0], dz = b2[1] - a[1], l = hyp(dx, dz); if (l < 0.05) return;
    const nx = -dz / l * 0.09, nz = dx / l * 0.09, o = (skN++ % SK) * 12;
    skPos.set([a[0] - nx, SKY, a[1] - nz, a[0] + nx, SKY, a[1] + nz, b2[0] + nx, SKY, b2[1] + nz, b2[0] - nx, SKY, b2[1] - nz], o);
    skGeo.attributes.position.needsUpdate = true;
  }
  function skid(b) {
    const ax = b.x - b.fx * b.wb * 0.5, az = b.z - b.fz * b.wb * 0.5, t = b.hw * 0.82;
    const L = [ax + b.fz * t, az - b.fx * t], R = [ax - b.fz * t, az + b.fx * t];
    if (b.slip > 0 && !b.sink) { if (b.skidL && hyp(L[0] - b.skidL[0], L[1] - b.skidL[1]) < 3) { skidQuad(b.skidL, L); skidQuad(b.skidR, R); } b.skidL = L; b.skidR = R; }
    else b.skidL = b.skidR = null;
  }

  // ---------------------------------------------------------------- pedestrians
  let figSeed = 1;
  adoptPS1(createCharacter());   // brings the shared character material into the Colville frame (haze, sun, building shadows)
  const pedOK = (p) => walkable(p[0], p[1], 0.4);
  // the driving lanes cut into pieces of 8 m or less, in a 16 m grid: [ax, az, bx, bz, dirx, dirz]
  const laneGrid = new Map();
  for (const l of traffic.graph.lanes) for (let i = 0; i < l.path.p.length - 1; i++) {
    const a = l.path.p[i], b = l.path.p[i + 1], L = hyp(b[0] - a[0], b[1] - a[1]) || 1, n = Math.ceil(L / 8);
    for (let k = 0; k < n; k++) {
      const s = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n, (b[0] - a[0]) / L, (b[1] - a[1]) / L];
      const key = Math.floor((s[0] + s[2]) / 32) * 4096 + Math.floor((s[1] + s[3]) / 32); if (!laneGrid.has(key)) laneGrid.set(key, []); laneGrid.get(key).push(s);
    }
  }
  // distance to the nearest lane centre line within r (Infinity if none); with a direction, only lanes running that way count
  const laneDist = (x, z, r, dx, dz) => {
    let best = Infinity; const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of laneGrid.get((cx + i) * 4096 + cz + j) || []) {
      if (dx !== undefined && Math.abs(dx * s[4] + dz * s[5]) < 0.7) continue;
      const ex = s[2] - s[0], ez = s[3] - s[1], u = clamp(((x - s[0]) * ex + (z - s[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1), d = hyp(x - s[0] - ex * u, z - s[1] - ez * u);
      if (d < r && d < best) best = d;
    }
    return best;
  };
  const net = (() => {
    const lines = [];
    const add = (pts) => {
      let cur = []; const flush = () => { if (cur.length >= 2) lines.push({ pts: cur, next: [[], []] }); cur = []; };
      // people walk beside the lanes, never along them (footways mapped on top of a carriageway are dropped); crossing is fine
      let ddx = 0, ddz = 1;
      const put = (q) => { if (pedOK(q) && laneDist(q[0], q[1], 1.3, ddx, ddz) === Infinity) cur.push(q); else flush(); };
      for (let i = 0; i < pts.length; i++) {
        { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i === 0 ? 1 : i)], l = hyp(b[0] - a[0], b[1] - a[1]) || 1; ddx = (b[0] - a[0]) / l; ddz = (b[1] - a[1]) / l; }
        if (i > 0) { const a = pts[i - 1], b = pts[i], n = Math.ceil(hyp(b[0] - a[0], b[1] - a[1]) / 7); for (let k = 1; k < n; k++) put([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
        put(pts[i]);
      }
      flush();
    };
    const offs = (pts, off) => pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)], dx = c[0] - a[0], dz = c[1] - a[1], l = hyp(dx, dz) || 1; return [p[0] - dz / l * off, p[1] + dx / l * off]; });
    for (const r of D.roads) {
      if (r.t !== 'f' && r.t !== 'p') continue;
      const pts = []; for (let i = 0; i < r.p.length; i += 2) pts.push([r.p[i], -r.p[i + 1]]);
      if (r.t === 'f') add(pts); else { add(offs(pts, 1.6)); add(offs(pts, -1.6)); }
    }
    // Old Town lanes have no footways in the map: people keep to the walls, cars take the middle
    for (const e of traffic.graph.edges) if (e.c === 'living_street') { add(offs(e.pts, 2.1)); add(offs(e.pts, -2.1)); }
    const ends = new Map(), ek = (p) => Math.floor(p[0] / 6) * 4096 + Math.floor(p[1] / 6);
    lines.forEach((l, li) => [l.pts[0], l.pts[l.pts.length - 1]].forEach((p, end) => { const k = ek(p); if (!ends.has(k)) ends.set(k, []); ends.get(k).push([li, end, p]); }));
    lines.forEach((l, li) => [l.pts[0], l.pts[l.pts.length - 1]].forEach((p, end) => {
      const cx = Math.floor(p[0] / 6), cz = Math.floor(p[1] / 6);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [lj, e2, q] of ends.get((cx + i) * 4096 + cz + j) || []) if (lj !== li && hyp(q[0] - p[0], q[1] - p[1]) < 6) l.next[end].push([lj, e2]);
    }));
    const cells = new Map();
    lines.forEach((l, li) => l.pts.forEach((p, i) => { const k = Math.floor(p[0] / 40) * 4096 + Math.floor(p[1] / 40); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([li, i]); }));
    return { lines, cells };
  })();
  const PEDS = Number(Q.get('peds')) || 110;
  const peds = [];
  function newPed() {
    const { mesh, anim, V } = makeFigure(randomPerson(figSeed), figSeed++); mesh.visible = false; scene.add(mesh);
    const g = (figSeed * 0.618034) % 1;   // most walk as their body does (animator.js); a few are drunk or hunched against the cold
    return { mesh, anim, V, gait: g < 0.05 ? 'stagger' : g > 0.86 ? 'hunched' : null, idle: ['stand', 'pockets', 'stand', 'cold', 'pockets', 'smoke', 'argue'][figSeed % 7], x: 0, z: 0, yaw: 0, state: 'off', t: 0, line: null, i: 0, dir: 1, sp: 1.3, ph: rand() * 6.28, vx: 0, vz: 0, fx: 0, fz: 0, side: rand() < 0.5 ? -1 : 1, anchor: null, look: 0 };
  }
  for (let i = 0; i < PEDS; i++) peds.push(newPed());
  // nobody stands in anybody (two figures in one spot would also share surfaces: depth rules)
  const crowded = (x, z, r, self) => { for (const q of peds) if (q !== self && q.state !== 'off' && Math.abs(q.x - x) < r && Math.abs(q.z - z) < r) return true; for (const q of residents) if (q !== self && Math.abs(q.x - x) < r && Math.abs(q.z - z) < r) return true; return false; };
  function spawnPed(p, cx, cz, rmin, rmax, avoidView) {
    for (let k = 0; k < 10; k++) {
      const a = rand() * 6.2832, r = rmin + rand() * (rmax - rmin), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const cell = net.cells.get(Math.floor(x / 40) * 4096 + Math.floor(z / 40)); if (!cell) continue;
      const [li, i] = cell[Math.floor(rand() * cell.length)], q = net.lines[li].pts[i], d = hyp(q[0] - P.x, q[1] - P.z);
      if (d < rmin * 0.8 || d > rmax + 30) continue;
      if (crowded(q[0], q[1], 1.3, p)) continue;
      if (avoidView && d < 95) { const vx = -Math.sin(P.yaw), vz = -Math.cos(P.yaw); if (((q[0] - P.x) * vx + (q[1] - P.z) * vz) / d > 0.45) continue; }
      p.line = net.lines[li]; p.i = i; p.dir = rand() < 0.5 ? 1 : -1; p.x = q[0] + (rand() - 0.5) * 0.5; p.z = q[1] + (rand() - 0.5) * 0.5;
      p.sp = 1.05 + rand() * 0.6; p.state = 'walk'; p.t = 0; p.anchor = null; p.mesh.visible = true; return true;
    }
    return false;
  }
  // people who stay put: waiting at tram stops, standing by a car
  const residents = [];
  function addResident(x, z, yaw) {
    if (!walkable(x, z, 0.3) || crowded(x, z, 0.9, null)) return null;
    const p = newPed();
    p.x = x; p.z = z; p.yaw = yaw; p.state = 'idle'; p.t = 1e9; p.anchor = [x, z, yaw]; p.mesh.visible = true; residents.push(p); return p;
  }
  for (const [x, z, yaw] of ctx.standing || []) addResident(x, z, yaw);   // the still figures on Town Hall Square (main.js)
  for (const s of trams.stops || []) {
    const n = 1 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) { const a = rand() * 6.28, r = 0.8 + rand() * 1.6; addResident(s.x + s.dir[1] * 0.9 + Math.cos(a) * r, s.z - s.dir[0] * 0.9 + Math.sin(a) * r, Math.atan2(-s.dir[1], s.dir[0]) + (rand() - 0.5)); }
  }
  const scare = (x, z, R, time) => { for (const p of [...peds, ...residents]) { if (p.state === 'off' || p.state === 'down') continue; const dx = p.x - x, dz = p.z - z, d = hyp(dx, dz); if (d < R) { p.state = 'flee'; p.t = time * (0.7 + rand() * 0.6); const l = d || 1; p.fx = dx / l; p.fz = dz / l; } } };
  function knock(p, vx, vz) { p.state = 'down'; p.t = 5 + rand() * 5; p.vx = vx; p.vz = vz; p.yaw = Math.atan2(vx, vz); stats.knocked++; }
  function movePed(p, dx, dz) {   // slide along walls
    if (walkable(p.x + dx, p.z, 0.3)) p.x += dx; else p.fx = -p.fx * 0.5 + (rand() - 0.5);
    if (walkable(p.x, p.z + dz, 0.3)) p.z += dz; else p.fz = -p.fz * 0.5 + (rand() - 0.5);
  }
  function updatePed(p, dt, threat) {
    const dP = hyp(p.x - P.x, p.z - P.z);
    if (p.state === 'off') return;
    p.mesh.visible = dP < 150;
    if (dP > 150 && p.anchor) return;
    // a fast car coming straight at them: jump clear
    if (threat && p.state !== 'down' && dP < 40) {
      const dx = p.x - threat.x, dz = p.z - threat.z, ah = dx * threat.dx + dz * threat.dz, lat = dx * threat.dz - dz * threat.dx;
      if (ah > -1 && ah < threat.reach && Math.abs(lat) < 2.0 && p.state !== 'dodge') { const s = lat === 0 ? p.side : Math.sign(lat); p.state = 'dodge'; p.t = 0.9; p.fx = threat.dz * s; p.fz = -threat.dx * s; stats.dodged++; }
    }
    // cars: knocked over by a fast one, otherwise step around
    if (dP < 60 && p.state !== 'down') for (const c of near) {
      if (Math.abs(c.x - p.x) > 16 || Math.abs(c.z - p.z) > 16) continue;
      const out = circleOut(c, p.x, p.z, 0.32); if (!out) continue;
      const rvx = c.vx + c.w * (p.z - c.z), rvz = c.vz - c.w * (p.x - c.x), sp = hyp(rvx, rvz), l = hyp(out[0], out[1]) || 1;
      if (sp > 2.8 && (rvx * out[0] + rvz * out[1]) / l > 1.5) { knock(p, rvx * 0.75 + out[0] / l * 2, rvz * 0.75 + out[1] / l * 2); crashVol = Math.max(crashVol, 0.25); scare(p.x, p.z, 16, 6); if (c.inv) { c.vx *= 0.97; c.vz *= 0.97; } break; }
      p.x += out[0]; p.z += out[1];
      if (p.state === 'walk' || p.state === 'back') { p.x += -out[1] / l * p.side * dt * 1.2; p.z += out[0] / l * p.side * dt * 1.2; }
    }
    let kind = 'stand', sp = 0;
    if (p.state === 'walk') {
      const L = p.line.pts; let ti = p.i + p.dir;
      if (ti < 0 || ti >= L.length) {
        const opts = p.line.next[p.dir > 0 ? 1 : 0];
        if (opts.length && rand() < 0.85) { const [lj, e2] = opts[Math.floor(rand() * opts.length)]; p.line = net.lines[lj]; p.i = e2 ? p.line.pts.length - 1 : 0; p.dir = e2 ? -1 : 1; }
        else p.dir = -p.dir;
        ti = clamp(p.i + p.dir, 0, p.line.pts.length - 1);
      }
      const q = p.line.pts[ti], dx = q[0] - p.x, dz = q[1] - p.z, d = hyp(dx, dz);
      const nat = p.anim.naturalSpeed(), ws = nat ? Math.max(nat * 0.8, Math.min(nat * 1.6, p.sp)) : p.sp;   // near the pace their walk was made at, so the steps fit
      if (d < 0.5) { p.i = ti; if (rand() < 0.03) { p.state = 'idle'; p.t = 2 + rand() * 6; } }
      else { p.x += dx / d * ws * dt; p.z += dz / d * ws * dt; p.yaw += wrap(Math.atan2(-dx, -dz) - p.yaw) * Math.min(1, dt * 6); }
      kind = 'walk'; sp = ws;
    } else if (p.state === 'idle') {
      p.t -= dt; if (p.t <= 0) p.state = 'walk';
      if (p.look > 0) { p.look -= dt; p.yaw += wrap(Math.atan2(-(P.x - p.x), -(P.z - p.z)) - p.yaw) * Math.min(1, dt * 5); }
    } else if (p.state === 'flee' || p.state === 'dodge') {
      const run = p.state === 'dodge' ? 6.2 : 4.6 + (p.V.s - 0.9) * 4, l = hyp(p.fx, p.fz) || 1; p.fx /= l; p.fz /= l;
      movePed(p, p.fx * run * dt, p.fz * run * dt);
      p.yaw += wrap(Math.atan2(-p.fx, -p.fz) - p.yaw) * Math.min(1, dt * 10);
      p.t -= dt; if (p.t <= 0) p.state = p.state === 'dodge' ? 'flee' : 'back', p.t = p.state === 'flee' ? 1.5 + rand() * 2 : 0;
      kind = 'run'; sp = run;
    } else if (p.state === 'back') {   // walk back to where they were going (or to their spot)
      const q = p.anchor || p.line.pts[p.i], dx = q[0] - p.x, dz = q[1] - p.z, d = hyp(dx, dz);
      if (d < 0.6) { if (p.anchor) { p.state = 'idle'; p.t = 1e9; p.yaw = p.anchor[2]; } else p.state = 'walk'; }
      else { p.fx = dx / d; p.fz = dz / d; movePed(p, p.fx * 1.5 * dt, p.fz * 1.5 * dt); p.yaw += wrap(Math.atan2(-dx, -dz) - p.yaw) * Math.min(1, dt * 6); p.t += dt; if (p.t > 25 && !p.anchor) p.state = 'off'; }
      kind = 'walk'; sp = 1.5;
    } else if (p.state === 'down') {
      const v = hyp(p.vx, p.vz);
      if (v > 0.05) { movePed(p, p.vx * dt, p.vz * dt); const k = Math.max(0, v - 9 * dt) / v; p.vx *= k; p.vz *= k; }
      p.t -= dt; if (p.t <= 0 && ((p.anim.state === 'getup' && p.anim.done) || !p.mesh.visible)) { p.state = 'flee'; p.t = 4 + rand() * 3; const dx = p.x - P.x, dz = p.z - P.z, l = hyp(dx, dz) || 1; p.fx = dx / l; p.fz = dz / l; }
      kind = 'down';
    }
    // animation: the animator turns speed into steps, so feet do not slide
    const a = p.anim;
    if (kind === 'down') { if (a.state === 'getup') { /* until it ends */ } else if (p.t < 0.6 && a.state === 'down') a.play('getup'); else if (a.state === 'fall' && a.done) a.play('down'); else if (a.state !== 'fall' && a.state !== 'down') a.play('fall'); }
    else if (kind === 'run') a.play(p.state === 'dodge' && !(a.state === 'dodge' && a.done) && a.state !== 'flee' ? 'dodge' : 'flee');
    else if (kind === 'walk') a.play('walk', { gait: p.gait });
    else a.play('idle', { variant: p.idle });
    if (p.mesh.visible) a.update(dt, { speed: sp });
    p.mesh.position.x = p.x; p.mesh.position.z = p.z; p.mesh.rotation.y = p.yaw;
  }

  // ---------------------------------------------------------------- cars left about (pavements, squares), some with their driver
  const segDist = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1, u = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2, 0, 1); return hyp(x - a[0] - dx * u, z - a[1] - dz * u); };
  const nearTrack = (x, z, r) => city.tracks.some((t) => t.some((p, i) => i < t.length - 1 && Math.abs(p[0] - x) < 150 && segDist(x, z, p, t[i + 1]) < r));
  const nearLane = (x, z, r) => laneDist(x, z, r) < Infinity;
  (function leaveCars() {
    const want = Number(Q.get('standing') ?? 100), E = traffic.graph.edges.filter((e) => e.c !== 'trunk' && e.pts.length > 1); let tries = 0, made = 0;
    const taken = traffic.all.map((c) => [c.car.position.x, c.car.position.z]);
    while (made < want && tries++ < want * 60) {
      const e = E[Math.floor(rand() * E.length)], i = Math.floor(rand() * (e.pts.length - 1)), a = e.pts[i], b = e.pts[i + 1], L = hyp(b[0] - a[0], b[1] - a[1]); if (L < 9) continue;
      const u = 0.2 + rand() * 0.6, dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, side = rand() < 0.5 ? 1 : -1, nose = rand() < 0.3;
      const lat = e.w / 2 + (nose ? 2.9 : 1.5) + rand() * 0.8, x = a[0] + (b[0] - a[0]) * u - dz * lat * side, z = a[1] + (b[1] - a[1]) * u + dx * lat * side;
      let yaw = Math.atan2(-dx, -dz) + (rand() < 0.5 ? Math.PI : 0) + (rand() - 0.5) * 0.12; if (nose) yaw += Math.PI / 2;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw); let ok = !city.parkAt(x, z);
      for (const [sa, sc] of SAMPLES) { const qx = x + fx * 2.7 * sa - fz * 1.25 * sc, qz = z + fz * 2.7 * sa + fx * 1.25 * sc; if (solid(qx, qz) || city.waterAt(qx, qz)) { ok = false; break; } }
      if (!ok || nearLane(x, z, 2.9) || nearTrack(x, z, 4.2) || taken.some((t) => hyp(t[0] - x, t[1] - z) < 6.5)) continue;
      const car = makeCar(pickType(rand), rand); car.position.set(x, 0, z); car.rotation.y = yaw; scene.add(car);
      makeBody(car, 'static'); taken.push([x, z]); made++;
      if (rand() < 0.3) addResident(x + fz * 1.5 + fx * 0.4, z - fx * 1.5 + fz * 0.4, yaw + Math.PI / 2 + (rand() - 0.5));   // the driver, waiting by the door
    }
  })();

  // ---------------------------------------------------------------- the player
  const player = { x: P.x, z: P.z, yaw: P.yaw, car: null, mesh: null, ph: 0, first: false, moving: 0 };
  { const f = makeFigure(PRESETS.player, 0); player.mesh = f.mesh; player.anim = f.anim; scene.add(player.mesh); }
  const stats = { knocked: 0, dodged: 0, loosened: 0, entered: 0, crashes: 0 };
  let lastYaw = P.yaw, lastPitch = P.pitch, mouseIdle = 9, camDist = 4, camX = P.x, camZ = P.z, camY = 1.5, last = [P.x, P.z];
  let target = null;   // the car F would get into

  function enterCar() {
    if (!target) return;
    let b = target.body || (bodies.includes(target) ? target : null);
    let running = false;
    if (!b && target.rec) {
      const c = target.rec, moving = c.state === 'drive';
      b = loosen(c, false); stats.loosened++;
      running = moving;
      if (moving) { ejectDriver(b); scare(b.x, b.z, 14, 7); }
    }
    if (!b || b.sink) return;
    engines.enter(b, running);   // a car taken from traffic is already running; anything else needs the starter
    player.car = b; b.asleep = false; b.idle = 0; b.driverT = 0; P.car = b; stats.entered++;
    player.mesh.visible = false; mouseIdle = 9;
    toast(`<b>${b.spec.name.toUpperCase()}</b>`);
    audio.start();
  }
  function ejectDriver(b) {
    const p = peds.find((q) => q.state === 'off') || peds[Math.floor(rand() * peds.length)];
    for (const s of [1, -1]) { const x = b.x + b.fz * (b.hw + 0.7) * s, z = b.z - b.fx * (b.hw + 0.7) * s; if (!walkable(x, z, 0.3)) continue;
      p.x = x; p.z = z; p.state = 'flee'; p.t = 8; p.fx = b.fz * s; p.fz = -b.fx * s; p.mesh.visible = true; p.anchor = null;
      if (!p.line) { const any = net.lines[Math.floor(rand() * net.lines.length)]; p.line = any; p.i = 0; }
      return; }
  }
  function exitCar(force) {
    const b = player.car; if (!b) return;
    if (!force && hyp(b.vx, b.vz) > 7) { toast('Too fast to get out'); return; }
    let spot = null;
    for (const [sa, sc] of [[0.1, -1], [0.1, 1], [-0.5, -1], [-0.5, 1], [-1.4, 0], [1.4, 0]]) {   // driver's door first (left)
      const x = b.x + b.fx * b.hl * sa - b.fz * (b.hw + 0.65) * sc, z = b.z + b.fz * b.hl * sa + b.fx * (b.hw + 0.65) * sc;
      if (walkable(x, z) && !near.some((c) => c !== b && boxDist(c, x, z) < PR)) { spot = [x, z]; break; }
    }
    if (!spot) spot = nearestWalkable(b.x, b.z);
    engines.exit();
    player.car = null; P.car = null; player.x = spot[0]; player.z = spot[1]; player.yaw = b.yaw; player.mesh.visible = true;
    b.skidL = b.skidR = null; b.slip = 0; mouseIdle = 9;
  }
  addEventListener('keydown', (e) => {
    audio.start();
    if (e.repeat || P.fly) return;
    if (e.code === 'KeyF' || e.code === 'Enter') { if (player.car) exitCar(false); else enterCar(); }
    if (e.code === 'KeyV') player.first = !player.first;
    if (e.code === 'KeyN') toast(audio.toggle() ? 'Sound on' : 'Sound off');
    if (e.code === 'KeyH' && player.car) hornScare();
  });
  addEventListener('pointerdown', () => audio.start());
  function hornScare() {
    const b = player.car;
    for (const p of [...peds, ...residents]) {
      if (p.state === 'off' || p.state === 'down') continue; const dx = p.x - b.x, dz = p.z - b.z, d = hyp(dx, dz); if (d > 16) continue;
      const ah = dx * b.fx + dz * b.fz, lat = dx * b.fz - dz * b.fx;
      if (ah > 0 && Math.abs(lat) < 2.2) { p.state = 'dodge'; p.t = 0.8; const s = Math.sign(lat) || p.side; p.fx = b.fz * s; p.fz = -b.fx * s; }
      else if (p.state === 'idle') p.look = 2.5;
    }
  }

  // ---------------------------------------------------------------- HUD
  const css = document.createElement('style');
  css.textContent = `
#speedo{right:14px;bottom:34px;text-align:right;font-size:12px;line-height:1.25}
#speedo b{display:block;font-size:34px;letter-spacing:.04em;color:#f4ead0}
#speedo i{font-style:normal;color:#e9d9a0}
#prompt{left:0;right:0;bottom:64px;text-align:center;font-size:14px}
#prompt b{color:#1d1f1e;background:#e9d9a0;padding:1px 6px;margin-right:6px;text-shadow:none}
.tbtn{position:fixed;right:16px;width:64px;height:64px;border-radius:50%;border:2px solid #e9e2cc;background:#2a2826aa;color:#f1ecd9;font:bold 13px "Courier New",monospace;z-index:4;touch-action:none}
#tb-f{bottom:120px}#tb-h{bottom:196px}
@media (pointer:fine){.tbtn{display:none}}`;
  document.head.appendChild(css);
  const el = (tag, id, cls) => { const e = document.createElement(tag); e.id = id; if (cls) e.className = cls; document.body.appendChild(e); return e; };
  const speedo = el('div', 'speedo', 'hud'), prompt = el('div', 'prompt', 'hud');
  const tbF = el('button', 'tb-f', 'tbtn'), tbH = el('button', 'tb-h', 'tbtn'); tbF.textContent = 'CAR'; tbH.textContent = 'BRAKE'; tbH.hidden = true;
  tbF.addEventListener('touchstart', (e) => { e.preventDefault(); audio.start(); if (player.car) exitCar(false); else enterCar(); }, { passive: false });
  tbH.addEventListener('touchstart', (e) => { e.preventDefault(); keys.Space = true; }, { passive: false }); tbH.addEventListener('touchend', () => { keys.Space = false; });
  const help = document.getElementById('help');
  const HELP = {
    foot: '<span class="desk"><b>WASD</b> walk · <b>SHIFT</b> run · <b>F</b> get in a car · <b>V</b> view · <b>M</b> map · <b>G</b> fly · <b>N</b> sound</span><span class="touch">left thumb walks · right thumb looks · CAR gets in</span>',
    car: '<span class="desk"><b>W/S</b> gas, brake · <b>A/D</b> steer · <b>SPACE</b> handbrake · <b>H</b> horn · <b>C</b> look back · <b>F</b> get out · <b>M</b> map</span><span class="touch">left thumb drives · right thumb looks · CAR gets out</span>',
  };
  let helpMode = '';
  const setHelp = (m) => { if (m !== helpMode && help) { help.innerHTML = HELP[m]; helpMode = m; } };

  // ---------------------------------------------------------------- per frame
  const obstacles = traffic.obstacles;
  let spawnT = 0, cullT = 0;
  function update(dt) {
    const b = player.car;
    // the map (teleport) and fly mode move P directly
    if (P.fly) { last = [P.x, P.z]; }
    else if (hyp(P.x - last[0], P.z - last[1]) > 0.5) {
      const s = walkable(P.x, P.z, 0.6) ? [P.x, P.z] : nearestWalkable(P.x, P.z);
      if (b) { b.x = s[0]; b.z = s[1]; b.vx = b.vz = b.w = 0; b.skidL = b.skidR = null; } else { player.x = s[0]; player.z = s[1]; }
      camX = s[0]; camZ = s[1];
    }
    const cx = b ? b.x : P.fly ? P.x : player.x, cz = b ? b.z : P.fly ? P.z : player.z;
    gather(cx, cz, 70);

    // ---- input
    const mapOpen = ctx.mapOpen && ctx.mapOpen();
    let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - touch.mz;
    let r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + touch.mx;
    if (mapOpen || P.fly) f = r = 0;
    if (P.yaw !== lastYaw || P.pitch !== lastPitch) mouseIdle = 0; else mouseIdle += dt;

    // ---- the player's car
    if (b) {
      const inp = { gas: clamp(f, -1, 1), steer: clamp(r + (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0), -1, 1), hand: !!keys.Space && !mapOpen };
      if (b.sink) inp.gas = inp.steer = 0;
      if (engines.cranking) inp.gas = 0;   // the starter is still turning
      const n = Math.max(3, Math.ceil(hyp(b.vx, b.vz) * dt / 0.35)), h = dt / n; let d0x = b.x, d0z = b.z;
      for (let k = 0; k < n; k++) { drive(b, inp, h); stepBody(b, h); }
      const moved = hyp(b.x - d0x, b.z - d0z) * Math.sign(b.vf || 0);
      rollWheels(b.car, moved, -b.steer * 1.0);
      skid(b); syncCar(b);
      b.asleep = false; b.gas = inp.gas;
    } else if (!P.fly) {
      // ---- on foot
      const l = hyp(f, r); if (l > 1) { f /= l; r /= l; }
      const sp = keys.ShiftLeft || keys.ShiftRight ? RUN : WALK, cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
      const mx = (-sy * f + cy * r) * sp * dt, mz = (-cy * f - sy * r) * sp * dt;
      if (walkable(player.x + mx, player.z)) player.x += mx;
      if (walkable(player.x, player.z + mz)) player.z += mz;
      if (!walkable(player.x, player.z)) { const s = nearestWalkable(player.x, player.z); player.x = s[0]; player.z = s[1]; }
      for (const c of near) { const out = circleOut(c, player.x, player.z, PR); if (out && walkable(player.x + out[0], player.z + out[1])) { player.x += out[0]; player.z += out[1]; } }
      for (const t of roundsNear(player.x, player.z, rounds)) { const dx = player.x - t[0], dz = player.z - t[1], d = hyp(dx, dz) || 1; if (d < t[2] + PR) { const k = (t[2] + PR - d) / d; if (walkable(player.x + dx * k, player.z + dz * k)) { player.x += dx * k; player.z += dz * k; } } }
      const v = hyp(mx, mz) / Math.max(dt, 1e-4); player.moving = v;
      if (v > 0.3) { player.yaw += wrap(Math.atan2(-mx, -mz) - player.yaw) * Math.min(1, dt * 12); player.ph += v * dt * (v > 5 ? 2.1 : 3.9); }
      if (player.first) player.yaw = P.yaw;
      player.anim.play(v > 5 ? 'run' : v > 0.3 ? 'walk' : 'idle'); player.anim.update(dt, { speed: v });
      player.mesh.position.x = player.x; player.mesh.position.z = player.z; player.mesh.rotation.y = player.yaw;
    }

    // ---- other loose cars
    for (let i = bodies.length - 1; i >= 0; i--) {
      const o = bodies[i]; if (o === b) continue;
      if (o.sink) {
        o.sink += dt * 0.9; syncCar(o);
        if (o.sink > 2.2) { o.sink = 0; dropBody(o); if (o.home === 'traffic') { o.car.rotation.set(0, o.yaw, 0); o.car.position.y = 0; traffic.adopt(o.car, P); } else { scene.remove(o.car); } }
        continue;
      }
      if (o.asleep) {
        o.idle += dt;
        // cars taken from the traffic go back into it once they are left far behind
        if (o.home === 'traffic' && o.idle > 20 && hyp(o.x - cx, o.z - cz) > 170) { dropBody(o); o.car.position.y = 0; traffic.adopt(o.car, P); }
        continue;
      }
      o.idle = 0; const ox = o.x, oz = o.z;
      coast(o, dt); stepBody(o, dt);
      rollWheels(o.car, hyp(o.x - ox, o.z - oz) * Math.sign(o.vf || 0), 0); syncCar(o);
      if (o.driverT > 0) { o.driverT -= dt; if (o.driverT <= 0) { if (hyp(o.vx, o.vz) < 1.5) ejectDriver(o); else o.driverT = 0.3; } }
    }
    // the player's car in the water: it sinks, the player swims out
    if (b && b.sink) {
      b.sink += dt * 0.9; syncCar(b);
      if (b.sink > 1.5) { exitCar(true); const s = nearestWalkable(b.x, b.z); player.x = s[0]; player.z = s[1]; camX = s[0]; camZ = s[1]; toast('<b>PLUNKŠ</b><br>The water is cold in December'); }
    }

    // ---- pedestrians
    let threat = null;
    if (b) { const v = hyp(b.vx, b.vz); if (v > 5) threat = { x: b.x, z: b.z, dx: b.vx / v, dz: b.vz / v, reach: v * 1.15 + 4 }; }
    spawnT -= dt;
    const ahead = b ? [b.vx * 1.6, b.vz * 1.6] : [0, 0];
    for (const p of peds) {
      if (p.state === 'off') { if (spawnT <= 0 && spawnPed(p, cx + ahead[0], cz + ahead[1], started ? 60 : 12, started ? 135 : 130, started)) spawnT = started ? 0.05 : 0; continue; }
      if (hyp(p.x - cx, p.z - cz) > 165) { p.state = 'off'; p.mesh.visible = false; continue; }
      updatePed(p, dt, threat);
      p.mesh.userData.setLOD(hyp(p.x - camera.position.x, p.z - camera.position.z) > LOD_FAR);
    }
    started = true;
    for (const p of residents) { updatePed(p, dt, threat); p.mesh.userData.setLOD(hyp(p.x - camera.position.x, p.z - camera.position.z) > LOD_FAR); }
    // people keep a little apart
    for (let i = 0; i < peds.length; i++) { const p = peds[i]; if (p.state === 'off' || p.state === 'down' || !p.mesh.visible) continue;
      for (let j = i + 1; j < peds.length + residents.length; j++) { const q = j < peds.length ? peds[j] : residents[j - peds.length]; if (q.state === 'off') continue;
        const dx = p.x - q.x; if (dx > 0.6 || dx < -0.6) continue; const dz = p.z - q.z; if (dz > 0.6 || dz < -0.6) continue;
        const d = hyp(dx, dz) || 0.01; if (d >= 0.6) continue; const k = (0.6 - d) / d * 0.5, ax = dx * k, az = dz * k;
        if (walkable(p.x + ax, p.z + az, 0.3)) { p.x += ax; p.z += az; } if (!q.anchor && q.state !== 'down' && walkable(q.x - ax, q.z - az, 0.3)) { q.x -= ax; q.z -= az; } } }
    if (crashAt) { scare(crashAt[0], crashAt[1], 24, 7); stats.crashes++; crashAt = null; }
    if (crashVol > 0) { audio.crash(crashVol); crashVol = 0; }

    // ---- what the AI traffic and the trams must stop for
    obstacles.length = 0;
    for (const o of bodies) { if (o === b || Math.abs(o.x - cx) > 260 || Math.abs(o.z - cz) > 260) continue; obstacles.push({ x: o.x, z: o.z, half: 1.9, range: 30, gap: 4.2, tram: 2.4 }); }
    for (const p of peds) if (p.state !== 'off' && p.mesh.visible) obstacles.push({ x: p.x, z: p.z, half: p.state === 'walk' || p.state === 'idle' ? 1.0 : 1.5, range: 14, gap: 2.4, tram: 1.5 });
    P.gap = b ? 4.6 : 0;

    // ---- P: where the player is (the map, the trams, the traffic and the postcards read it)
    if (!P.fly) { P.x = b ? b.x : player.x; P.z = b ? b.z : player.z; }
    P.heading = b ? b.yaw : player.yaw;
    last = [P.x, P.z];

    // ---- which car F would take
    target = null;
    if (!b && !P.fly) { let bd = 1.7; for (const c of near) { if (c.tram || c.sink) continue; const d = boxDist(c, player.x, player.z); if (d < bd) { bd = d; target = c; } } }

    // ---- camera
    if (!P.fly) {
      const sp = b ? hyp(b.vx, b.vz) : 0;
      if (b && mouseIdle > 1.3 && sp > 1.5) P.yaw += wrap(b.yaw - P.yaw) * Math.min(1, dt * (2.2 + sp * 0.06));
      if (b && mouseIdle > 2.5) P.pitch += (-0.2 - P.pitch) * Math.min(1, dt * 1.5);
      const first = player.first && !b;
      const tx = b ? b.x : player.x, tz = b ? b.z : player.z, ty = b ? 1.25 : first ? 1.62 : 1.55;
      const k = Math.min(1, dt * (b ? 14 : 18)); camX += (tx - camX) * k; camZ += (tz - camZ) * k; camY += (ty - camY) * Math.min(1, dt * 8);
      if (hyp(tx - camX, tz - camZ) > 12) { camX = tx; camZ = tz; }
      const yaw = P.yaw + (b && keys.KeyC ? Math.PI : 0), pitch = clamp(P.pitch, -1.2, first ? 1.3 : 0.45);
      const want = first ? 0 : b ? 6.4 + sp * 0.07 : 4.0;
      const dx = Math.sin(yaw) * Math.cos(pitch), dy = -Math.sin(pitch), dz = Math.cos(yaw) * Math.cos(pitch);   // from the target back to the camera
      let dist = want;
      for (let t = 0.3; t <= want; t += 0.25) { const hx = camX + dx * t, hz = camZ + dz * t; if (city.heightAt(hx, hz) > camY + dy * t - 0.2 && solid(hx, hz)) { dist = Math.max(0.1, t - 0.45); break; } }
      camDist += (dist - camDist) * Math.min(1, dt * (dist < camDist ? 30 : 4));
      const sh = shake > 0.001 ? shake : 0; shake *= Math.exp(-dt * 7);
      const side = b || first ? 0 : 0.35;   // over the shoulder on foot
      camera.position.set(camX + dx * camDist + Math.cos(yaw) * side + (Math.random() - 0.5) * sh, Math.max(0.35, camY + dy * camDist + (b ? 0.35 : 0.12) + (Math.random() - 0.5) * sh), camZ + dz * camDist - Math.sin(yaw) * side);
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      const fov = 62 + (b ? Math.min(14, sp * 0.4) : 0); if (Math.abs(camera.fov - fov) > 0.3) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
      player.mesh.visible = !b && !(first || camDist < 1.3);
    } else player.mesh.visible = false;
    lastYaw = P.yaw; lastPitch = P.pitch;

    // ---- distance culling for the cars the traffic does not hide itself
    cullT -= dt;
    if (cullT <= 0) { cullT = 0.4;
      for (const o of bodies) o.car.visible = Math.abs(o.x - P.x) < 255 && Math.abs(o.z - P.z) < 255;
      for (const c of traffic.all) if (c.state === 'parked') c.car.visible = Math.abs(c.car.position.x - P.x) < 255 && Math.abs(c.car.position.z - P.z) < 255;
    }

    // ---- HUD + sound
    setHelp(b ? 'car' : 'foot'); tbH.hidden = !b;
    if (b) {
      const hud = engFrame(dt, b), rpm = clamp(hud.rpm / engines.engine.red, 0.1, 1);
      speedo.innerHTML = `<b>${Math.round(hyp(b.vx, b.vz) * 3.6)}</b>km/h · <i>${hud.gear}</i> · ${Math.round(hud.rpm / 100) * 100} rpm<br>${b.spec.name}<br>${engines.engine.desc}`;
      audio.set(true, rpm, Math.abs(b.gas || 0), b.slip, !!keys.KeyH);
      prompt.innerHTML = '';
    } else {
      speedo.innerHTML = ''; audio.set(false, 0, 0, 0, false); engFrame(dt, null);
      const name = target ? (CAR_SPECS[(target.rec ? target.rec.car : target.car).userData.slug] || DEFAULT_SPEC).name : '';
      const h = target ? `<b>F</b>${name}` : ''; if (prompt.innerHTML !== h) prompt.innerHTML = h;
    }
  }
  let started = false, engAttached = false;
  function engFrame(dt, b) {
    if (audio.ac && !engAttached) { engines.attach(audio.ac, audio.master, audio.nb); engAttached = true; }
    audio.synth = engAttached && engines.mode !== 'off';
    return engines.frame(dt, camera.position, P.yaw, traffic.list, b ? { gas: b.gas || 0, hand: !!keys.Space } : {});
  }

  return {
    update, player, bodies, peds, residents, net, stats, audio, engines,
    enterCar, exitCar, water, walkable, drive,   // drive: exposed for the headless handling test
    get inCar() { return !!player.car; },
  };
}
