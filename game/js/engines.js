// Rīga 1994: which engine each car has, how it revs through its gearbox, and the sound voices that play it.
// The synthesis itself is in engine_worklet.js. Nothing here is a recording.
//
//   ENGINES        the engine table: real layout, firing order, power peak, gear ratios, plus physical tone settings
//   engineFor(car) the engine fitted to one car (the W124 and W140 come with different engines, fixed per car)
//   Drivetrain     speed + throttle -> gear, rpm, load (clutch slip, 3-phase shifts, driveline lash, torque converter, cold idle)
//   createEngines  the voices: the player's car (with starter) and the five nearest cars in traffic
import { EngineBank, EngineVoice, SLOT_FLOATS } from './engine_worklet.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- cylinder layouts (position in the 720 degree cycle)
// off[c] is when cylinder c+1 fires, as a fraction of the cycle. bank[c] is the exhaust manifold branch it blows into
// when an engine uses dual downpipes / banks (4-2-1 paired 1-4 / 2-3 on I4, 3+3 twin headers on I6, left/right on V).
const order = (seq) => { const off = []; seq.forEach((c, i) => { off[c - 1] = i / seq.length; }); return off; };
const LAYOUT = {
  I4: { off: order([1, 3, 4, 2]), bank: [0, 1, 1, 0], code: 0, dualTail: false },
  I5: { off: order([1, 2, 4, 5, 3]), bank: [0, 0, 0, 0, 0], code: 1, dualTail: false },
  I6: { off: order([1, 5, 3, 6, 2, 4]), bank: [0, 0, 0, 1, 1, 1], code: 2, dualTail: false },
  V4: { off: order([1, 3, 4, 2]), bank: [0, 0, 1, 1], code: 3, dualTail: true },            // MeMZ-968: 1-3-4-2, uneven 180/540 per bank
  V8: { off: order([1, 5, 4, 8, 6, 3, 7, 2]), bank: [0, 0, 0, 0, 1, 1, 1, 1], code: 4, dualTail: true },   // M119 cross-plane V8
  V12: { off: order([1, 12, 5, 8, 3, 10, 6, 7, 2, 11, 4, 9]), bank: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1], code: 5, dualTail: true },
};

// ---------------------------------------------------------------- the engines
// Facts per engine: name, desc (shown in the HUD), layout, idle / peak (power peak rpm) / red (rev limit),
// gears (real ratios, first to top), auto (torque converter), efi / diesel (redline governor), fly (flywheel inertia).
// Tone: pw pulse width, pt blowdown tail (ms), pipe [ms, feedback, wall-damping Hz] per branch/bank,
// lp [base Hz, + at redline, + at WOT], res three muffler/body formants [Hz, Q, level], drive & asym (shockwave rasp),
// exNoise (high-flow WOT gas rush), mech [level, Hz, Q] deterministic valvetrain, knock [level, Hz, Q] diesel clatter,
// intake [level, Hz, Q], fan [level, order], starter [Hz, level], rough / uneven, misfire, pops, idleAmt, loud,
// body & blockHz (crankcase orders), bankAsym, runner (ms), crankT, balky, whine [level, Hz per m/s], choke (rpm).
const SOVIET_I4 = {
  layout: 'I4', idle: 850, pw: 0.142, pt: 1.3, pipe: [[6.3, -0.28, 580], [7.0, -0.26, 560]], lp: [430, 1060, 940],
  res: [[108, 1.75, 0.82], [285, 1.85, 0.72], [750, 1.5, 0.42]],
  drive: 1.55, asym: 0.44, exNoise: 0.42, mech: [0.055, 1980, 2.5], intake: [0.50, 355, 2.0], starter: [560, 0.24],
  rough: 0.12, uneven: 0.13, misfire: 0.02, pops: 0.08, idleAmt: 0.40, loud: 0.26, body: 0.15, blockHz: 320, bankAsym: 0.90,
  runner: [0.45, 0, 0.12, 0.55], crankT: 1.0, balky: 0.15, whine: [0.008, 24], choke: 1250, fly: [0.16, 0.30],
};
export const ENGINES = {
  'vaz-2101': { ...SOVIET_I4, name: 'VAZ-2101', desc: '1.2 l inline-4 · 59 hp', peak: 5600, red: 6100, gears: [3.75, 2.30, 1.49, 1.00] },
  'vaz-2106': { ...SOVIET_I4, name: 'VAZ-2106', desc: '1.6 l inline-4 · 75 hp', peak: 5400, red: 5900, gears: [3.24, 1.98, 1.29, 1.00],
    pw: 0.148, pipe: [[6.7, -0.28, 550], [7.5, -0.26, 530]], res: [[98, 1.75, 0.88], [262, 1.85, 0.74], [690, 1.5, 0.40]],
    lp: [400, 1010, 920], asym: 0.40, loud: 0.27, body: 0.16, blockHz: 295 },
  'vaz-2108': { ...SOVIET_I4, name: 'VAZ-2108', desc: '1.3 l inline-4 · 64 hp', peak: 5600, red: 6300, gears: [3.64, 1.95, 1.36, 0.94],
    pw: 0.134, pipe: [[5.5, -0.25, 620], [6.1, -0.24, 600]], res: [[120, 1.7, 0.74], [335, 1.85, 0.70], [830, 1.5, 0.44]],
    lp: [460, 1200, 990], drive: 1.35, asym: 0.36, exNoise: 0.36, mech: [0.032, 2150, 2.6], intake: [0.56, 415, 2.1],
    rough: 0.075, uneven: 0.085, misfire: 0.01, pops: 0.04, idleAmt: 0.38, whine: [0.015, 31], fly: [0.12, 0.24], balky: 0.08, body: 0.13, blockHz: 345 },
  'uzam-412': { ...SOVIET_I4, name: 'UZAM-412', desc: '1.5 l inline-4 · 75 hp', peak: 5800, red: 6200, gears: [3.49, 2.04, 1.33, 1.00],
    pipe: [[5.1, -0.32, 650], [5.9, -0.30, 620]], res: [[124, 1.8, 0.82], [355, 1.9, 0.80], [860, 1.55, 0.52]],
    lp: [480, 1160, 1050], drive: 1.95, asym: 0.52, exNoise: 0.48, mech: [0.072, 1860, 2.4], rough: 0.16, uneven: 0.17,
    misfire: 0.035, pops: 0.18, idleAmt: 0.42, loud: 0.27, crankT: 1.35, balky: 0.28, whine: [0.012, 26], body: 0.16, blockHz: 330 },
  'zmz-24d': { ...SOVIET_I4, name: 'ZMZ-24D', desc: '2.4 l inline-4 OHV · 95 hp', idle: 700, peak: 4500, red: 4900, gears: [3.50, 2.26, 1.45, 1.00],
    pw: 0.162, pt: 1.65, pipe: [[8.8, -0.31, 470], [10.1, -0.29, 450]], res: [[84, 1.65, 0.96], [236, 2.15, 0.82], [560, 1.5, 0.36]],
    lp: [350, 850, 810], drive: 1.45, asym: 0.42, exNoise: 0.38, mech: [0.068, 1740, 2.4], intake: [0.52, 290, 1.95],
    rough: 0.13, uneven: 0.14, idleAmt: 0.42, loud: 0.27, crankT: 1.2, whine: [0.010, 22], choke: 1050, fly: [0.24, 0.42], body: 0.20, blockHz: 255, bankAsym: 0.86 },
  'zmz-2203': { ...SOVIET_I4, name: 'ZMZ-2203', desc: '2.4 l inline-4 OHV · 95 hp', idle: 700, peak: 4500, red: 4900, gears: [3.50, 2.26, 1.45, 1.00],
    pw: 0.162, pt: 1.65, pipe: [[9.8, -0.32, 450], [11.1, -0.30, 430]], res: [[80, 1.65, 0.96], [218, 2.0, 0.80], [535, 1.5, 0.38]],
    lp: [360, 870, 840], drive: 1.55, asym: 0.44, exNoise: 0.40, mech: [0.088, 1740, 2.3], intake: [0.62, 280, 1.9],
    rough: 0.14, uneven: 0.15, idleAmt: 0.44, loud: 0.25, crankT: 1.25, whine: [0.017, 27], choke: 1050, fly: [0.24, 0.42], body: 0.22, blockHz: 265, bankAsym: 0.86, accOrder: 3.15 },
  'umz-451': { ...SOVIET_I4, name: 'UMZ-451MI', desc: '2.4 l inline-4 OHV · 75 hp', idle: 650, peak: 4000, red: 4400, gears: [4.12, 2.64, 1.58, 1.00],
    pw: 0.168, pt: 1.75, pipe: [[8.1, -0.34, 490]], res: [[88, 1.75, 0.96], [250, 1.85, 0.80], [640, 1.5, 0.46]],
    lp: [380, 860, 880], drive: 1.85, asym: 0.48, exNoise: 0.44, mech: [0.078, 1680, 2.3], intake: [0.52, 280, 1.9],
    rough: 0.17, uneven: 0.17, misfire: 0.03, pops: 0.12, idleAmt: 0.50, loud: 0.28, crankT: 1.3, balky: 0.2,
    whine: [0.025, 34], choke: 1000, fly: [0.26, 0.45], body: 0.24, blockHz: 245, accOrder: 3.0 },
  'memz-968': { ...SOVIET_I4, name: 'MeMZ-968', desc: '1.2 l air-cooled V4 · 41 hp', layout: 'V4', idle: 900, peak: 4200, red: 4700, gears: [3.80, 2.12, 1.41, 0.96],
    pw: 0.150, pt: 1.25, pipe: [[4.3, -0.32, 660], [5.7, -0.30, 580]], res: [[128, 1.75, 0.76], [370, 1.9, 0.78], [880, 1.55, 0.48]],
    lp: [490, 1060, 1020], drive: 1.98, asym: 0.54, exNoise: 0.46, mech: [0.088, 1880, 2.3], intake: [0.40, 395, 1.95],
    fan: [0.048, 15], starter: [520, 0.25], rough: 0.17, uneven: 0.19, misfire: 0.04, pops: 0.20, idleAmt: 0.46, loud: 0.27,
    body: 0.16, blockHz: 350, bankAsym: 0.62, runner: [0, 0.9, 0.3, 1.3], crankT: 1.6, balky: 0.38, whine: [0.015, 30], choke: 1400, fly: [0.15, 0.30], accOrder: 2.9 },
  'm102-23': { ...SOVIET_I4, name: 'M102 E23', desc: '230E · 2.3 l inline-4 · 132 hp', idle: 750, peak: 5100, red: 6000, gears: [3.86, 2.18, 1.38, 1.00, 0.80], efi: true,
    pw: 0.134, pipe: [[7.4, -0.24, 500], [8.1, -0.23, 480]], res: [[98, 1.65, 0.80], [268, 1.8, 0.64], [660, 1.5, 0.32]],
    lp: [355, 1020, 830], drive: 1.15, asym: 0.26, exNoise: 0.28, mech: [0.022, 2080, 2.7], intake: [0.48, 365, 2.05],
    starter: [680, 0.18], rough: 0.04, uneven: 0.05, misfire: 0, pops: 0, idleAmt: 0.38, loud: 0.24, crankT: 0.65, balky: 0,
    whine: [0, 24], choke: 950, fly: [0.14, 0.28], body: 0.17, blockHz: 290, bankAsym: 0.92, accOrder: 3.45 },
  'm103-30': { ...SOVIET_I4, name: 'M103 E30', desc: '300E · 3.0 l inline-6 · 180 hp', layout: 'I6', idle: 700, peak: 5700, red: 6200, gears: [3.87, 2.25, 1.44, 1.00], auto: true, efi: true,
    pw: 0.118, pt: 1.0, pipe: [[8.0, -0.24, 540], [9.1, -0.23, 510]], res: [[95, 1.65, 0.78], [285, 1.9, 0.72], [750, 1.65, 0.42]],
    lp: [380, 1320, 920], drive: 1.15, asym: 0.30, exNoise: 0.26, mech: [0.018, 2180, 2.8], intake: [0.58, 430, 2.2],
    starter: [700, 0.17], rough: 0.028, uneven: 0.04, misfire: 0, pops: 0, idleAmt: 0.38, loud: 0.25,
    runner: [0.45, 0.22, 0, 0, 0.22, 0.45], crankT: 0.6, balky: 0, whine: [0, 24], choke: 900, fly: [0.15, 0.30], body: 0.19, blockHz: 340, bankAsym: 0.88, accOrder: 3.6 },
  'om602-25': { ...SOVIET_I4, name: 'OM602 D25', desc: '250D · 2.5 l inline-5 diesel · 90 hp', layout: 'I5', idle: 720, peak: 4600, red: 5000, gears: [3.86, 2.18, 1.38, 1.00, 0.80], diesel: true,
    pw: 0.148, pt: 1.55, pipe: [[8.8, -0.26, 470]], res: [[90, 1.7, 0.88], [242, 1.85, 0.66], [590, 1.5, 0.28]],
    lp: [340, 780, 680], drive: 1.25, asym: 0.32, exNoise: 0.30, mech: [0.036, 1820, 2.5], knock: [1.35, 1280, 2.0],
    intake: [0.34, 315, 2.0], starter: [640, 0.22], rough: 0.06, uneven: 0.09, misfire: 0, pops: 0, idleAmt: 0.46, loud: 0.25,
    runner: [0, 1.2, 0.4, 1.6, 0.8], crankT: 1.0, balky: 0, whine: [0, 24], choke: 780, fly: [0.26, 0.40], body: 0.20, blockHz: 265, accOrder: 3.25 },
  'm119-50': { ...SOVIET_I4, name: 'M119 E50', desc: 'S 500 · 5.0 l V8 · 320 hp', layout: 'V8', idle: 620, peak: 5600, red: 6000, gears: [3.87, 2.25, 1.44, 1.00], auto: true, efi: true,
    pw: 0.142, pt: 1.38, pipe: [[10.2, -0.34, 450], [13.1, -0.32, 390]], res: [[74, 1.65, 1.08], [208, 1.85, 0.80], [565, 1.5, 0.40]],
    lp: [340, 1020, 920], drive: 1.85, asym: 0.42, exNoise: 0.32, mech: [0.018, 2120, 2.8], intake: [0.62, 330, 2.0],
    starter: [720, 0.18], rough: 0.042, uneven: 0.06, misfire: 0, pops: 0.03, idleAmt: 0.46, loud: 0.26, body: 0.25, blockHz: 240, bankAsym: 0.58,
    runner: [0, 0.3, 0.6, 0.9, 0.1, 0.4, 0.7, 1.0], crankT: 0.55, balky: 0, whine: [0, 24], choke: 800, fly: [0.16, 0.34], accOrder: 3.7 },
  'm120-60': { ...SOVIET_I4, name: 'M120 E60', desc: 'S 600 · 6.0 l V12 · 394 hp', layout: 'V12', idle: 600, peak: 5200, red: 6000, gears: [3.87, 2.25, 1.44, 1.00], auto: true, efi: true,
    pw: 0.112, pt: 0.88, pipe: [[9.3, -0.23, 520], [10.7, -0.23, 490]], res: [[104, 1.65, 0.78], [305, 1.85, 0.68], [760, 1.55, 0.40]],
    lp: [395, 1380, 960], drive: 1.08, asym: 0.28, exNoise: 0.24, mech: [0.014, 2240, 2.8], intake: [0.58, 460, 2.15],
    starter: [740, 0.16], rough: 0.022, uneven: 0.035, misfire: 0, pops: 0, idleAmt: 0.38, loud: 0.25, body: 0.22, blockHz: 360, bankAsym: 0.86,
    runner: [0.5, 0.25, 0, 0, 0.25, 0.5, 0.5, 0.25, 0, 0, 0.25, 0.5], crankT: 0.5, balky: 0, whine: [0, 24], choke: 760, fly: [0.15, 0.32], accOrder: 3.85 },
  'audi-18': { ...SOVIET_I4, name: 'Audi 1.8 S', desc: '1.8 l inline-4 · 90 hp', idle: 800, peak: 5200, red: 6300, gears: [3.55, 2.11, 1.30, 0.94, 0.79], efi: true,
    pw: 0.132, pipe: [[6.6, -0.25, 540], [7.3, -0.24, 520]], res: [[112, 1.7, 0.80], [312, 1.85, 0.70], [790, 1.5, 0.40]],
    lp: [405, 1180, 930], drive: 1.28, asym: 0.32, exNoise: 0.30, mech: [0.030, 2120, 2.7], intake: [0.54, 405, 2.05],
    starter: [680, 0.18], rough: 0.05, uneven: 0.06, misfire: 0, pops: 0.02, idleAmt: 0.38, loud: 0.25, crankT: 0.7, balky: 0,
    whine: [0.005, 28], choke: 1050, fly: [0.12, 0.25], body: 0.15, blockHz: 315, bankAsym: 0.91, accOrder: 2.75 },
};

// which engines a model comes with: [weight, engine]
const FITTED = {
  'vaz-2101': [[1, 'vaz-2101']], 'vaz-2106': [[1, 'vaz-2106']], 'vaz-2108': [[1, 'vaz-2108']], 'moskvich-412': [[1, 'uzam-412']],
  'volga-24': [[1, 'zmz-24d']], 'zaz-968m': [[1, 'memz-968']], 'raf-2203': [[1, 'zmz-2203']], 'uaz-469': [[1, 'umz-451']],
  'mercedes-w124': [[0.4, 'om602-25'], [0.35, 'm102-23'], [0.25, 'm103-30']],
  'mercedes-w140': [[0.65, 'm119-50'], [0.35, 'm120-60']],
  'audi-80-b3': [[1, 'audi-18']],
};
let engSeed = 90210;
export function engineFor(car) {
  const u = car.userData; if (u._engine) return u._engine;
  const list = FITTED[u.slug] || [[1, 'vaz-2106']];
  engSeed = (engSeed * 16807) % 2147483647; let x = engSeed / 2147483647 * list.reduce((s, e) => s + e[0], 0);
  let key = list[0][1]; for (const e of list) { x -= e[0]; if (x <= 0) { key = e[1]; break; } }
  u._engine = key; return key;
}

// ---------------------------------------------------------------- what the synth needs for one engine
const SPECS = {};
export function synthSpec(key, sr = 48000) {
  const k = key + '@' + sr; if (SPECS[k]) return SPECS[k];
  const e = ENGINES[key], lay = LAYOUT[e.layout], n = lay.off.length;
  let h = 7; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) % 2147483647;
  const r = () => { h = (h * 16807) % 2147483647; return h / 2147483647 * 2 - 1; };
  const s = {
    off: lay.off.slice(),
    bank: e.pipe.length > 1 ? lay.bank.slice() : new Array(n).fill(0),
    layCode: lay.code,
    dualTail: !!lay.dualTail,
    rd: (e.runner || new Array(n).fill(0)).map((x) => x * 0.001),
    amp: lay.off.map(() => 1 + e.uneven * r()),
    tap: lay.off.map(() => 0.62 + 0.76 * Math.abs(r())),
    inTap: lay.off.map((_, i) => 0.76 + 0.48 * Math.abs(Math.sin((i + 1) * 1.9 + h * 0.001))),
    idle: e.idle, red: e.red, pw: e.pw, pt: e.pt, pipe: e.pipe, lp: e.lp, res: e.res,
    drive: e.drive, asym: e.asym ?? 0.38, exNoise: e.exNoise, mech: e.mech,
    knock: e.knock || null, intake: e.intake, fan: e.fan || null, starter: e.starter,
    rough: e.rough, misfire: e.misfire, pops: e.pops, idleAmt: e.idleAmt, loud: e.loud,
    body: e.body ?? 0.16, blockHz: e.blockHz ?? 310, bankAsym: e.bankAsym ?? 0.86, accOrder: e.accOrder ?? 3.35, gain: 1,
  };
  // Swept-RPM loudness calibration across 40%..86% redline WOT so pipe comb peaks/notches average out cleanly
  const v = new EngineVoice(sr, 424242);
  v.apply(s); v.egt = 0.82; v.load = 1; v.loadSlow = 1; v.fire = 1; v.gain = 1; v.rpm = e.red * 0.40;
  const N = 128, L = new Float32Array(N), R = new Float32Array(N); let sum = 0, cnt = 0;
  for (let b = 0; b < 224; b++) {
    const u = Math.max(0, (b - 32) / 191);
    const rpmCal = e.red * (0.40 + 0.46 * u);
    v.t.set([1, rpmCal, 1, 0, 20000, 1, 0, 0, 0]);
    L.fill(0); R.fill(0); v.render(L, R, N);
    if (b >= 32) { for (let i = 0; i < N; i++) sum += 0.5 * (L[i] * L[i] + R[i] * R[i]); cnt += N; }
  }
  s.gain = e.loud / (Math.sqrt(sum / cnt) || 1);
  return (SPECS[k] = s);
}

// ---------------------------------------------------------------- gearbox and revs
// rpm in gear g at speed v: top gear reaches 96% of power peak at the car's (game) top speed; lower gears follow real ratios.
export class Drivetrain {
  constructor(key, top) {
    this.key = key; this.e = ENGINES[key]; this.top = top;
    this.gear = 0; this.rpm = this.e.idle; this.load = 0;
    this.shift = 0; this.shiftDur = 0.28; this.shiftUp = true; this.preShiftRpm = this.e.idle;
    this.lash = 0; this.lashPh = 0;
    this.rev = false; this.cold = 0; this.hunt = 0; this.ht = 0; this.cut = 0;
  }
  inGear(g, v) { const e = this.e; return Math.abs(v) / this.top * e.peak * 0.96 * e.gears[g] / e.gears[e.gears.length - 1]; }
  settle(v) { const e = this.e; let g = 0; while (g < e.gears.length - 1 && this.inGear(g, v) > e.peak * 0.62) g++; this.gear = g; this.rpm = Math.max(e.idle, this.inGear(g, v)); }
  // v: forward speed (m/s, negative in reverse), thr: 0..1 throttle, o.free: clutch in (revving on the handbrake)
  update(dt, v, thr, o = {}) {
    const e = this.e, last = e.gears.length - 1, av = Math.abs(v);
    this.rev = v < -0.3 || (o.reverse && av < 0.5);
    if (this.rev) this.gear = 0;
    let load = thr;

    // Idle: fast and slightly uneven on the choke when cold, subtle organic hunting
    this.ht -= dt; if (this.ht <= 0) { this.ht = 0.28 + Math.random() * 0.52; this.hunt = (Math.random() - 0.5) * 2; }
    this.cold = Math.max(0, this.cold - dt / 45);
    const idle = lerp(e.idle, e.choke, this.cold) + this.hunt * e.rough * 135;

    // 3-phase gearshifts with clutch unload, synchro match, and driveline torsional bite
    if (this.shift > 0) {
      this.shift -= dt;
      const prog = 1 - Math.max(0, this.shift / this.shiftDur);
      if (this.shiftUp) {
        if (e.auto) load *= 0.52 + 0.25 * prog;
        else load = prog > 0.84 ? thr * (prog - 0.84) * 6.25 : 0;
      } else {
        // Downshift synchro rev-match blip
        load = e.auto ? Math.max(load, 0.24) : (prog < 0.55 ? Math.max(load, 0.36) : load * 0.5);
      }
      if (this.shift <= 0 && this.shiftUp && !e.auto && thr > 0.35) {
        this.lash = 1; this.lashPh = 0;
      }
    } else if (!this.rev && !o.free) {
      const r = this.inGear(this.gear, v);
      const up = lerp(e.peak * 0.5, Math.min(e.red * 0.95, e.peak * 1.04), Math.min(1, thr * 1.15));
      const down = lerp(e.idle * 1.65, e.peak * 0.44, thr);
      if (this.gear < last && r > up) {
        this.preShiftRpm = this.rpm;
        this.gear++; this.shiftDur = e.auto ? 0.22 : 0.28; this.shift = this.shiftDur; this.shiftUp = true;
      } else if (this.gear > 0 && r < down && this.inGear(this.gear - 1, v) < up * 0.92) {
        this.preShiftRpm = this.rpm;
        this.gear--; this.shiftDur = e.auto ? 0.18 : 0.22; this.shift = this.shiftDur; this.shiftUp = false;
      }
    }

    let target = this.inGear(this.gear, v);
    if (this.shift > 0 && this.shiftUp && !e.auto) {
      const prog = 1 - Math.max(0, this.shift / this.shiftDur);
      if (prog < 0.24) target = this.preShiftRpm + 38 * thr * Math.sin(prog / 0.24 * Math.PI);
    }

    if (o.free) target = idle + thr * (e.red * 1.02 - idle);
    else if (e.auto) { const stall = idle + thr * (e.peak * 0.42 - idle); target = Math.max(target, stall, idle); }
    else if (this.gear === 0) target = Math.max(target, idle + thr * (e.peak * 0.36 - idle) * clamp(1.4 - target / (e.peak * 0.36), 0, 1));
    target = Math.max(target, idle);

    // Period-authentic 1994 redline governors: Bosch diesel governor vs German EFI fuel-cut vs Soviet carb valve-float
    if (e.diesel) {
      if (target > e.red * 0.93) load *= clamp((e.red * 1.01 - target) / (e.red * 0.08), 0.06, 1);
      target = Math.min(target, e.red);
    } else if (target > e.red) {
      target = e.red;
      this.cut = e.efi ? 0.068 : 0.030;
    }
    if (this.cut > 0) {
      this.cut -= dt;
      load = e.efi ? 0 : load * 0.18;
    }

    // Damped driveline torsional bounce after crisp manual upshift bite
    let lashRpm = 0;
    if (this.lash > 0.01) {
      this.lashPh += dt * 11.5;
      this.lash *= Math.exp(-dt * 12);
      lashRpm = Math.sin(this.lashPh * Math.PI * 2) * 32 * this.lash;
      load = clamp(load * (1 + 0.14 * this.lash), 0, 1);
    } else this.lash = 0;

    const tau = target > this.rpm ? e.fly[0] * (o.free ? 1.45 : 0.52) : e.fly[1] * (o.free ? 1.4 : (this.shift > 0 ? 0.42 : 0.5));
    this.rpm += (target + lashRpm - this.rpm) * (1 - Math.exp(-dt / tau));
    this.load = load;
  }
  get label() { return this.rev ? 'R' : String(this.gear + 1); }
}

// ---------------------------------------------------------------- voices
const AI = 5, SLOTS = 1 + AI;
export function createEngines({ topOf }) {
  let ac = null, post = null, bus = null, rumG = null, outNode = null, mode = 'none';
  const params = new Float32Array(SLOTS * SLOT_FLOATS);
  const pl = { body: null, dt: null, key: null, state: 'off', t: 0, tries: 0, gain: 0, stopRpm: 0 };
  const ai = []; for (let i = 0; i < AI; i++) ai.push({ rec: null, dt: null, key: null, v0: 0, acc: 0, gain: 0 });
  const slotKey = new Array(SLOTS).fill(null);
  let pickT = 0, lx = 0, lz = 0, lvx = 0, lvz = 0, first = true;

  function attach(context, dest, noiseBuf) {
    if (ac) return; ac = context;
    bus = ac.createGain(); bus.gain.value = 1.28; bus.connect(dest);
    const url = new URL('./engine_worklet.js', import.meta.url);
    const fallback = () => {   // same synthesis on the main thread
      try {
        const bank = new EngineBank(ac.sampleRate, SLOTS), sp = ac.createScriptProcessor(1024, 0, 2);
        sp.onaudioprocess = (ev) => { const L = ev.outputBuffer.getChannelData(0), R = ev.outputBuffer.getChannelData(1); L.fill(0); R.fill(0); bank.render(L, R, L.length); };
        sp.connect(bus); outNode = sp; post = (m) => bank.message(m); mode = 'main thread'; resend();
      } catch (err) { mode = 'off'; }
    };
    if (ac.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
      const viaBlob = () => fetch(url).then((r) => r.text()).then((src) => ac.audioWorklet.addModule(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))));
      ac.audioWorklet.addModule(url).catch(viaBlob).then(() => {
        const node = new AudioWorkletNode(ac, 'riga-engines', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { slots: SLOTS } });
        node.connect(bus); outNode = node; post = (m) => node.port.postMessage(m); mode = 'worklet'; resend();
      }).catch(fallback);
    } else fallback();
    if (noiseBuf) {   // tyres on cobbles and asphalt: 4-pole (-24 dB/oct) low-passed so zero HF hiss leaks
      const ns = ac.createBufferSource(); ns.buffer = noiseBuf; ns.loop = true; ns.playbackRate.value = 0.5;
      const f1 = ac.createBiquadFilter(); f1.type = 'lowpass'; f1.frequency.value = 148; f1.Q.value = 0.85;
      const f2 = ac.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 230; f2.Q.value = 0.707;
      rumG = ac.createGain(); rumG.gain.value = 0; ns.connect(f1); f1.connect(f2); f2.connect(rumG); rumG.connect(dest); ns.start();
    }
  }
  function resend() { for (let i = 0; i < SLOTS; i++) if (slotKey[i]) post({ slot: i, spec: synthSpec(slotKey[i], ac.sampleRate) }); }
  function setSlot(i, key) { if (slotKey[i] === key) return; slotKey[i] = key; if (post) post({ slot: i, spec: synthSpec(key, ac.sampleRate) }); }
  const put = (i, gain, rpm, load, pan, lp, fire, crank, wHz, wG) => { const o = i * SLOT_FLOATS; params[o] = gain; params[o + 1] = rpm; params[o + 2] = load; params[o + 3] = pan; params[o + 4] = lp; params[o + 5] = fire; params[o + 6] = crank; params[o + 7] = wHz; params[o + 8] = wG; };

  // ---- the player's car
  function enter(body, running) {
    const key = engineFor(body.car);
    pl.body = body; pl.key = key; pl.dt = new Drivetrain(key, topOf(body.car)); setSlot(0, key);
    if (running) { pl.state = 'run'; pl.dt.settle(body.vf || 0); }
    else { const e = ENGINES[key]; pl.state = 'crank'; pl.tries = Math.random() < e.balky ? 1 : 0; pl.t = e.crankT * (0.8 + Math.random() * 0.5) * (pl.tries ? 0.7 : 1); pl.dt.rpm = 60; pl.dt.cold = 1; }
  }
  function exit() { if (pl.state === 'off') return; pl.state = 'stop'; pl.t = 0.55; pl.stopRpm = pl.dt ? pl.dt.rpm : 600; pl.body = null; }

  // ---- every frame. cam: listener position {x, z}, yaw: camera yaw, o: { gas, hand } for the player's car
  function frame(dt, cam, yaw, list, o = {}) {
    dt = Math.min(dt, 0.1);
    if (first || Math.hypot(cam.x - lx, cam.z - lz) > 15) { lx = cam.x; lz = cam.z; lvx = lvz = 0; first = false; }
    if (dt > 0) { lvx += ((cam.x - lx) / dt - lvx) * 0.2; lvz += ((cam.z - lz) / dt - lvz) * 0.2; } lx = cam.x; lz = cam.z;
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let hud = null, rum = 0;
    // player
    if (pl.state === 'off') put(0, 0, 600, 0, 0, 20000, 0, 0, 0, 0);
    else if (pl.state === 'stop') { pl.t -= dt; const k = Math.max(0, pl.t / 0.55); put(0, Math.min(1, k * 2.5), Math.max(55, pl.stopRpm * k * k), 0, 0, 20000, Math.max(0, (k - 0.55) / 0.45), 0, 0, 0); if (pl.t <= 0) pl.state = 'off'; }
    else {
      const b = pl.body, e = ENGINES[pl.key], d = pl.dt, vf = b.vf || 0, gas = o.gas || 0;
      if (pl.state === 'crank') {
        pl.t -= dt; d.rpm += ((pl.t > -0.001 ? 215 + 25 * Math.sin(pl.t * 23) : 0) - d.rpm) * Math.min(1, dt * 14);
        if (pl.t <= 0) {
          if (pl.tries > 0) { if (pl.t < -0.45) { pl.tries--; pl.t = e.crankT * (0.9 + Math.random() * 0.5); } }
          else { pl.state = 'run'; d.rpm = Math.max(d.rpm, 320); d.catchT = 0.44; }
        }
        put(0, 1, Math.max(60, d.rpm), 0, 0, 20000, 0, pl.t > 0 ? 1 : 0, 0, 0);
        hud = { gear: 'N', rpm: d.rpm, cranking: true };
      } else {
        const braking = (gas < 0 && vf > 0.5) || (gas > 0 && vf < -0.5);
        let thr = braking ? 0 : Math.abs(gas);
        const free = !!o.hand && Math.abs(vf) < 1.2;
        if (d.catchT > 0) { d.catchT -= dt; thr = Math.max(thr, 0.22 * Math.max(0, d.catchT / 0.44)); d.update(dt, vf, thr, { free: true }); }   // catches and flares cleanly
        else d.update(dt, vf, thr, { free, reverse: gas < 0 });
        const av = Math.abs(vf), wh = e.whine;
        put(0, 1, d.rpm, d.load, 0, 20000, 1, 0, av * wh[1] * (d.rev ? 2.3 : 1), (wh[0] * (0.35 + 0.65 * d.load) + (d.rev ? 0.020 : 0)) * Math.min(1, av / 3));
        rum = Math.min(1, av / 26);
        hud = { gear: free ? 'N' : d.label, rpm: d.rpm, cranking: false };
      }
    }
    // traffic: the nearest running cars
    pickT -= dt;
    if (pickT <= 0 && list) { pickT = 0.2;
      const held = new Set();
      for (const s of ai) {
        if (!s.rec) continue; const c = s.rec, p = c.car.position, dd = Math.hypot(p.x - cam.x, p.z - cam.z);
        if (c.state !== 'drive' || dd > 85 || !c.car.visible) { s.rec = null; continue; } held.add(c);
      }
      const cand = [];
      for (const c of list) { if (c.state !== 'drive' || held.has(c) || !c.car.visible) continue; const p = c.car.position, dd = Math.hypot(p.x - cam.x, p.z - cam.z); if (dd < 70) cand.push([dd, c]); }
      cand.sort((a, b) => a[0] - b[0]);
      // free slots take the nearest; a far car gives way to a much nearer one
      for (const [dd, c] of cand) {
        let s = ai.find((q) => !q.rec && q.gain < 0.003);
        if (!s) { let worst = null, wd = dd * 1.6 + 6; for (const q of ai) { if (!q.rec) continue; const p = q.rec.car.position, qd = Math.hypot(p.x - cam.x, p.z - cam.z); if (qd > wd) { wd = qd; worst = q; } } if (worst) { worst.rec = null; } continue; }
        s.rec = c; s.key = engineFor(c.car); s.dt = new Drivetrain(s.key, topOf(c.car)); s.dt.settle(c.v); s.v0 = c.v; s.acc = 0; setSlot(1 + ai.indexOf(s), s.key);
      }
    }
    for (let i = 0; i < AI; i++) {
      const s = ai[i], c = s.rec;
      if (!c) { s.gain = 0; const o9 = (1 + i) * SLOT_FLOATS; params[o9] = 0; continue; }
      const p = c.car.position, dx = p.x - cam.x, dz = p.z - cam.z, dd = Math.hypot(dx, dz) || 1, yawC = c.car.rotation.y;
      if (dt > 0) s.acc += ((c.v - s.v0) / dt - s.acc) * Math.min(1, dt * 5); s.v0 = c.v;
      const thr = c.v < 0.3 && s.acc < 0.2 ? 0 : clamp(0.14 + c.v * 0.006 + s.acc * 0.42, 0, 1);
      s.dt.update(dt, c.v, thr);
      const e = ENGINES[s.key], vx = -Math.sin(yawC) * c.v, vz = -Math.cos(yawC) * c.v;
      const closing = -((vx - lvx) * dx + (vz - lvz) * dz) / dd, dop = clamp(1 + closing / 340, 0.85, 1.15);
      const g = Math.pow(clamp(1 - dd / 80, 0, 1), 1.5) * 7 / (7 + dd) * (pl.state === 'run' ? 0.72 : 1);
      s.gain = g;
      put(1 + i, g, s.dt.rpm * dop, s.dt.load, clamp((dx * rx + dz * rz) / dd, -1, 1) * 0.85 * Math.min(1, dd / 4), 720 + 6800 / (1 + Math.pow(dd / 13, 1.55)), 1, 0,
        c.v * e.whine[1] * dop, e.whine[0] * (0.35 + 0.65 * s.dt.load) * Math.min(1, c.v / 3));
    }
    if (post) post({ p: params.slice() });
    if (rumG) rumG.gain.setTargetAtTime(rum * 0.22, ac.currentTime, 0.12);
    return hud;
  }
  return {
    attach, enter, exit, frame,
    get cranking() { return pl.state === 'crank'; },
    get mode() { return mode; },
    get engine() { return pl.key ? ENGINES[pl.key] : null; },
    describe: (car) => ENGINES[engineFor(car)].desc,
    debug: { pl, ai, params },
  };
}
