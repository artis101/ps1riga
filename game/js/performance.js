// Rīga 1994: how each car really performs, and the longitudinal physics that makes the game car match it.
//
// One entry per engine key (engines.js ENGINES / FITTED), because the engine decides the car's numbers: a W124 250 D and
// a 300 E are different cars on the road. The sandbox asks perfFor(car) for the player's car.
//
//   hp, mass        power (DIN hp) and kerb weight (kg), from the spec sheets listed in src
//   top, t100       top speed (km/h) and 0-100 km/h (s) as published. t100: null where no figure was found: the car is
//                   then driven by the plain physics with the average k of the others (see derive below)
//   limit           top speed is an electronic limiter (W140): drag comes from cdA, not from the top speed
//   cdA             drag area (m²), only where limit is set: Cd x frontal area
//   drive, front    driven axle and the share of weight on the front axle (static)
//   turn            turning circle radius (m, outer front wheel), sets the steering lock
//   lat, brake      cornering grip and best braking, in g, on the tyres of the day (estimates, see guess)
//   guess           which numbers are not from a source
//
// The physics, per step (all SI):
//   drive force   = min(traction, k(v) * η * P / max(v, vLow))      η = 0.85 driveline efficiency
//   k(v)          = k0 + (1 - k0) * (v / vTop)^3: k0 (calibrated) stands in for gear changes, rotating inertia and the
//                   torque curve below the power peak; at top speed the engine gives its full power
//   vLow          = the speed of the power peak in first gear (from the real gear ratios): below it the force is flat
//   resist        = ½ ρ cdA v² + Crr m g                               ρ 1.225, Crr 0.013
//   cdA           = solved so that full power balances the resistance at the published top speed
//   k0            = solved (bisection) so that a flat-out run hits the published 0-100 time
// Everything here is the project's own; the numbers come from the sources named in src.
import { ENGINES } from './engines.js';

const G = 9.81, RHO = 1.225, CRR = 0.013, ETA = 0.85, MROT = 1.06;   // MROT: wheels/driveline add ~6 % to the mass

export const PERF = {
  // ---- Soviet cars
  'vaz-2101': { car: 'VAZ-2101', hp: 59, mass: 955, top: 140, t100: 22, drive: 'RWD', front: 0.53, turn: 5.6, lat: 0.72, brake: 0.72,
    src: 'auto.ru catalogue (2101 1.2, 59 hp: 140 km/h, 22.0 s; kerb 955 kg)', guess: ['turn', 'lat', 'brake', 'front'] },
  'vaz-2106': { car: 'VAZ-2106', hp: 75, mass: 1045, top: 150, t100: 17, drive: 'RWD', front: 0.53, turn: 5.6, lat: 0.74, brake: 0.74,
    src: 'auto.ru / znanierussia (1.6, 75 hp: ~150 km/h, 16-18 s; 1045 kg from the factory sheet as in vehicles/vaz-2106)', guess: ['t100 midpoint of 16-18 s', 'turn', 'lat', 'brake', 'front'] },
  'vaz-2108': { car: 'VAZ-2108', hp: 64, mass: 900, top: 148, t100: 16, drive: 'FWD', front: 0.62, turn: 5.2, lat: 0.76, brake: 0.76,
    src: 'auto.ru and auto.mail.ru (2108 1.3, 64 hp: 148 km/h, 16.0 s)', guess: ['mass 900 kg (3-door, not confirmed)', 'turn', 'lat', 'brake', 'front'] },
  'uzam-412': { car: 'Moskvič 412', hp: 75, mass: 1045, top: 140, t100: 19, drive: 'RWD', front: 0.54, turn: 5.0, lat: 0.70, brake: 0.70,
    src: 'auto-data.net / cararac.com / en.wikipedia (412, 75 hp: 140 km/h, 19 s, 1045 kg)', guess: ['turn', 'lat', 'brake', 'front'] },
  'zmz-24d': { car: 'GAZ-24 Volga', hp: 95, mass: 1420, top: 145, t100: 20, drive: 'RWD', front: 0.52, turn: 6.1, lat: 0.66, brake: 0.62,
    src: 'auto.ru (GAZ-24: 20 s; 24-10 90 hp 22 s / 100 hp 18 s); 145 km/h and 1420 kg from the usual factory figures', guess: ['top', 'mass', 'turn', 'lat', 'brake (drums all round)', 'front'] },
  'memz-968': { car: 'ZAZ-968M', hp: 41, mass: 840, top: 118, t100: 35, drive: 'RWD', front: 0.42, turn: 5.5, lat: 0.66, brake: 0.62,
    src: 'www1.ru (968M 1992: 40 hp, 118 km/h, ~35 s); auto.ru (968, 40 hp: 35 s)', guess: ['mass 840 kg', 'turn', 'lat', 'brake (drums)', 'front (rear engine)'] },
  'zmz-2203': { car: 'RAF-2203', hp: 95, mass: 1670, top: 120, t100: null, drive: 'RWD', front: 0.52, turn: 6.0, lat: 0.60, brake: 0.58,
    src: 'en.wikipedia RAF-2203 (ZMZ 2.445 l, 95 hp, kerb 1670 kg); top 120 km/h usual factory figure; no 0-100 found', guess: ['top', 'turn', 'lat', 'brake (drums)', 'front'] },
  'umz-451': { car: 'UAZ-469', hp: 75, mass: 1540, top: 100, t100: null, drive: '4WD', front: 0.55, turn: 6.5, lat: 0.58, brake: 0.58,
    src: 'auto-data.net (469, 75 hp: kerb 1540 kg; 469B 100 km/h); no 0-100 found (it barely reaches 100)', guess: ['turn', 'lat', 'brake (drums)', 'front'] },
  // ---- imports
  'om602-25': { car: 'Mercedes 250 D', hp: 90, mass: 1360, top: 170, t100: 17, drive: 'RWD', front: 0.53, turn: 5.6, lat: 0.80, brake: 0.88,
    src: 'auto-data.net / W124 complete guide (250 D, 90 hp: 170 km/h, 17.0 s, 1320-1400 kg); turning circle 11.2 m', guess: ['turn', 'lat', 'brake', 'front'] },
  'm102-23': { car: 'Mercedes 230 E', hp: 132, mass: 1360, top: 195, t100: 11.2, drive: 'RWD', front: 0.52, turn: 5.6, lat: 0.80, brake: 0.88,
    src: 'auto-data.net (230 E, 132 hp: 195 km/h, 11.2 s, 1360 kg)', guess: ['turn', 'lat', 'brake', 'front'] },
  'm103-30': { car: 'Mercedes 300 E', hp: 180, mass: 1430, top: 220, t100: 8.5, drive: 'RWD', front: 0.53, turn: 5.6, lat: 0.82, brake: 0.9,
    src: 'auto-data.net (300 E, 180 hp: 220 km/h, 8.5 s)', guess: ['mass 1430 kg', 'turn', 'lat', 'brake', 'front'] },
  'm119-50': { car: 'Mercedes S 500', hp: 320, mass: 2000, top: 250, t100: 7.3, limit: true, cdA: 0.83, drive: 'RWD', front: 0.53, turn: 6.25, lat: 0.80, brake: 0.92,
    src: 'auto-data.net / cararac.com (S 500, 320 hp: 250 km/h limited, 7.3 s, 2000 kg); turning circle 12.51 m (long body)', guess: ['cdA (Cd 0.32 x 2.6 m²)', 'lat', 'brake', 'front'] },
  'm120-60': { car: 'Mercedes S 600', hp: 394, mass: 2180, top: 250, t100: 6.6, limit: true, cdA: 0.83, drive: 'RWD', front: 0.54, turn: 6.25, lat: 0.80, brake: 0.92,
    src: 'auto-data.net (S 600, 394 hp: 250 km/h limited, 6.6 s, 2180 kg); turning circle 12.51 m (long body)', guess: ['cdA (Cd 0.32 x 2.6 m²)', 'lat', 'brake', 'front'] },
  'audi-18': { car: 'Audi 80 1.8 S', hp: 90, mass: 1030, top: 180, t100: 12.3, drive: 'FWD', front: 0.61, turn: 5.15, lat: 0.82, brake: 0.86,
    src: 'auto-data.net / zeperfs / autodata1 (1.8 S manual, 90 hp: 178-182 km/h, 12.2-12.4 s, 1020-1040 kg); turning circle 10.3 m (carsopedia)', guess: ['lat', 'brake', 'front'] },
};

// ---------------------------------------------------------------- physics
// forward acceleration (m/s²) at speed v (>= 0) with throttle gas (0..1); aPrev feeds the load transfer
export function driveAccel(p, v, gas, aPrev = 0) {
  const k = p.k0 + (1 - p.k0) * Math.min(1, Math.pow(v / p.vTop, 3));
  let F = gas * k * ETA * p.P / Math.max(v, p.vLow);
  if (p.limit && v >= p.vTop) F = 0;
  // traction: the driven axle's share of the weight, shifted rearwards under acceleration (centre of gravity 0.55 m up)
  const shift = (aPrev * 0.55) / (G * p.wb);
  const share = p.drive === '4WD' ? 1 : p.drive === 'FWD' ? p.front - shift : 1 - p.front + shift;
  F = Math.min(F, p.lat * 1.15 * G * p.mass * Math.max(0.2, share));
  return (F - resist(p, v)) / (p.mass * MROT);
}
// rolling + air resistance (N) at speed v
export const resist = (p, v) => 0.5 * RHO * p.cdA * v * v + CRR * p.mass * G * Math.min(1, Math.abs(v) / 0.5);
// deceleration (m/s², positive) with the brake pedal down: tyres and brakes, plus air
export const brakeDecel = (p, v) => p.brake * G + resist(p, v) / p.mass;

// flat-out 0 -> v1 (m/s) time with the current k0
function run(p, v1, dt = 0.005) {
  let v = 0, t = 0, a = 0;
  while (v < v1 && t < 120) { a = driveAccel(p, v, 1, a); if (a <= 1e-4 && v > 1) return Infinity; v += a * dt; t += dt; }
  return t;
}

const derived = {};
// the full physics spec for an engine key: the table entry plus P, vTop, vLow, cdA, k0, steering lock
export function derive(key) {
  if (derived[key]) return derived[key];
  const src = PERF[key] || PERF['vaz-2106'], e = ENGINES[key] || ENGINES['vaz-2106'];
  const p = { key, ...src, P: src.hp * 735.5, vTop: src.top / 3.6, wb: 2.5 };
  const g = e.gears, gl = g[g.length - 1];
  p.vLow = p.vTop / 0.96 * gl / g[0];   // power peak in first gear, same rule as engines.js Drivetrain.inGear
  if (!p.limit) p.cdA = (ETA * p.P / p.vTop - CRR * p.mass * G) / (0.5 * RHO * p.vTop ** 2);
  if (p.t100) {
    let lo = 0.2, hi = 1;
    for (let i = 0; i < 40; i++) { p.k0 = (lo + hi) / 2; if (run(p, 100 / 3.6) > p.t100) lo = p.k0; else hi = p.k0; }
    p.k0 = (lo + hi) / 2;
  } else p.k0 = K_DEFAULT;
  return (derived[key] = p);
}
// cars without a published 0-100 get the mean k0 of the Soviet cars that have one (same era, same gearboxes)
let K_DEFAULT = 0.7;
{ const ks = ['vaz-2101', 'vaz-2106', 'vaz-2108', 'uzam-412', 'zmz-24d', 'memz-968'].map((k) => derive(k).k0); K_DEFAULT = ks.reduce((s, x) => s + x, 0) / ks.length; }

// the spec the sandbox drives with: wheelbase and track from the model, steering lock from the turning circle
export function perfFor(key, dims = {}) {
  const base = derive(key), wb = dims.wheelbase || 2.5, track = (dims.width || 1.7) * 0.84;
  const p = { ...base, wb };
  p.lock = Math.asin(Math.min(0.95, wb / Math.max(wb + 0.3, base.turn - track / 2)));   // bicycle-model road-wheel angle
  return p;
}

// a report for tests and the README: published vs what the physics gives
export function report(key, dims) {
  const p = perfFor(key, dims), dt = 0.005;
  let v = 0, t = 0, a = 0, t60 = 0, t100 = null, x = 0;
  while (t < 90) { a = driveAccel(p, v, 1, a); v = Math.max(0, v + a * dt); t += dt; if (!t60 && v >= 60 / 3.6) t60 = t; if (t100 === null && v >= 100 / 3.6) t100 = t; }
  let s = 0, u = 100 / 3.6; while (u > 0) { u -= brakeDecel(p, u) * dt; s += Math.max(0, u) * dt; }
  return { key, car: p.car, hp: p.hp, mass: p.mass, top: Math.round(v * 3.6), topReal: p.top, t60: +t60.toFixed(1), t100: t100 && +t100.toFixed(1), t100Real: p.t100,
    brake100: +s.toFixed(1), k0: +p.k0.toFixed(3), cdA: +p.cdA.toFixed(2), lockDeg: +(p.lock * 57.3).toFixed(1) };
}
