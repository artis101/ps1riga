// Rīga 1994: procedural engine synthesis (no samples). One file, three uses:
//   1. AudioWorklet module (registers 'riga-engines'),
//   2. plain ES module (EngineBank) for the ScriptProcessor fallback in engines.js,
//   3. node, for offline calibration and spectral tests.
//
// The model is a four-stroke cycle clock. Every cylinder fires once per 720 degrees at its place in the real firing
// order, plus a small fixed delay for its exhaust runner and cycle-to-cycle combustion jitter. Each firing sends a
// smooth blow-down pulse with a rarefaction trough and band-limited gas turbulence into its bank's exhaust pipe
// (a damped comb with per-bank manifold saturation so cross-plane V8 / V4 burbles survive merge), then through a
// silencer low-pass, fixed muffler/body resonances, and a DC-clearing high-pass. On top: crankcase low-end body,
// throaty AC-coupled intake induction roar, smooth valve gear ticks, deterministic diesel injection clatter,
// Zaporožecs cooling fan air, compression-lugged starter motor, and soft mechanical gear whine.

const TAU = Math.PI * 2;
export const SLOT_FLOATS = 9;   // gain, rpm, load, pan, lpHz, fire, crank, whineHz, whineGain

const fastTanh = (x) => {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const x2 = x * x;
  return x * (27 + x2) / (27 + 9 * x2);
};
// Fast smooth sine for phase p >= 0 in cycles (1.0 = 2*PI rad)
const fastSin = (p) => {
  p -= (p | 0);
  let u = p * 2;
  if (u > 1) u -= 2;
  const y = 4 * u * (1 - (u < 0 ? -u : u));
  return y * (0.225 * ((y < 0 ? -y : y) - 1) + 1);
};
// Transparent master soft-limiter: 1:1 below 0.72, smooth soft-knee ceiling at 0.98
const softLimit = (a) => {
  const abs = a < 0 ? -a : a;
  if (abs <= 0.72) return a;
  const y = 0.72 + 0.26 * fastTanh((abs - 0.72) * (1 / 0.26));
  return a < 0 ? -y : y;
};

class Biquad {
  constructor() { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.z1 = 0; this.z2 = 0; }
  reset() { this.z1 = this.z2 = 0; }
  set(type, f, q, sr) {
    f = Math.max(10, Math.min(sr * 0.45, f));
    const w = TAU * f / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), a0 = 1 + al;
    if (type === 'lp') { this.b0 = (1 - c) / 2 / a0; this.b1 = (1 - c) / a0; this.b2 = this.b0; }
    else if (type === 'hp') { this.b0 = (1 + c) / 2 / a0; this.b1 = -(1 + c) / a0; this.b2 = this.b0; }
    else { this.b0 = al / a0; this.b1 = 0; this.b2 = -al / a0; }   // band-pass, 0 dB at the peak
    this.a1 = -2 * c / a0; this.a2 = (1 - al) / a0;
  }
  run(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
}

const PIPE = 4096;
const SUB = 128;

export class EngineVoice {
  constructor(sr) {
    this.sr = sr; this.spec = null; this.pending = null;
    this.ph = Math.random(); this.fanPh = 0; this.stPh = 0; this.wPh = 0; this.w2 = 0;
    this.gain = 0; this.rpm = 800; this.load = 0; this.fire = 0; this.crank = 0; this.lpHz = 20000; this.wHz = 0; this.wG = 0; this.pan = 0;
    this.t = new Float32Array(SLOT_FLOATS);   // targets
    this.jit = new Float32Array(16).fill(1);
    this.pJit = new Float32Array(16).fill(0);
    this.effOff = new Float32Array(16).fill(0);
    this.prevP = new Float32Array(16).fill(0.5);
    this.pipe = [new Float32Array(PIPE), new Float32Array(PIPE)]; this.pw = 0; this.pl = [0, 0];
    this.dc = [0, 0]; this.inDc = 0;
    this.g1 = 0; this.g2 = 0; this.g3 = 0; this.g4 = 0;
    this.inN = 0; this.fanN = 0; this.mechN = 0; this.popE = 0; this.popN = 0; this.popN2 = 0;
    this.breath = 0; this.whineLp = 0;
    this.fLp = new Biquad(); this.fR1 = new Biquad(); this.fR2 = new Biquad(); this.fR3 = new Biquad(); this.fHp = new Biquad();
    this.fMech = new Biquad(); this.fKnock = new Biquad(); this.fIn = new Biquad(); this.fSt = new Biquad(); this.fBody = new Biquad();
    this.dz = 0; this.seed = (Math.random() * 0x7fffffff) | 1;
  }
  setSpec(s) { if (this.spec && this.gain > 1e-4) this.pending = s; else this.apply(s); }
  apply(s) {
    this.spec = s; this.pending = null; if (!s) return;
    const sr = this.sr;
    this.n = s.off.length;
    this.fR1.set('bp', s.res[0][0], s.res[0][1], sr);
    this.fR2.set('bp', s.res[1][0], s.res[1][1], sr);
    this.fR3.set('bp', s.res[2] ? s.res[2][0] : 760, s.res[2] ? s.res[2][1] : 1.5, sr);
    this.fHp.set('hp', 24, 0.707, sr);
    this.fBody.set('lp', 125, 0.85, sr);
    this.fMech.set('bp', s.mech[1], s.mech[2], sr);
    this.fKnock.set('bp', s.knock ? s.knock[1] : 1280, s.knock ? s.knock[2] : 2.2, sr);
    this.fIn.set('bp', s.intake[1], s.intake[2], sr);
    this.fSt.set('bp', s.starter[0] * 0.85, 1.3, sr);
    for (const f of [this.fLp, this.fR1, this.fR2, this.fR3, this.fHp, this.fBody, this.fMech, this.fKnock, this.fIn, this.fSt]) f.reset();
    this.pipe[0].fill(0); this.pipe[1].fill(0); this.pl[0] = this.pl[1] = 0;
    this.dc[0] = this.dc[1] = this.inDc = 0;
    this.g1 = this.g2 = this.g3 = this.g4 = 0;
    this.inN = this.fanN = this.mechN = this.popE = this.popN = this.popN2 = this.breath = this.whineLp = this.dz = 0;
    this.pd = s.pipe.map((p) => Math.max(1, Math.min(PIPE - 1, Math.round(p[0] * 0.001 * sr))));
    this.pDamp = s.pipe.map((p) => { const hz = p[2] > 1 ? p[2] : 420 + p[2] * 500; return 1 - Math.exp(-TAU * hz / sr); });
    for (let c = 0; c < this.n; c++) { this.jit[c] = s.amp[c]; this.pJit[c] = 0; this.prevP[c] = 0.5; this.effOff[c] = s.off[c]; }
  }
  rnd() { let x = this.seed; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.seed = x; return (x >>> 0) / 2147483648 - 1; }   // -1..1
  cylFire(c, rpmN, over, cf) {
    const s = this.spec;
    const lumpy = s.rough * (1.5 - 0.8 * Math.min(1, rpmN * 1.25)) * (1.2 - 0.4 * this.load);
    let j = s.amp[c] * (1 + lumpy * this.rnd());
    const r = (this.rnd() + 1) * 0.5;
    if (over) {
      if (r < s.pops) this.popE = Math.min(1.6, this.popE + 0.75 + 0.6 * ((this.rnd() + 1) * 0.5));
    } else if (r < s.misfire * (1 - Math.min(1, rpmN * 2.2))) {
      j *= 0.35;
    }
    this.jit[c] = j;
    this.pJit[c] = (0.002 + 0.010 * s.rough) * this.rnd();
    let eo = s.off[c] + s.rd[c] * cf + this.pJit[c];
    eo -= Math.floor(eo);
    if (eo >= 1) eo -= 1;
    this.effOff[c] = eo;
  }
  render(L, R, N) {
    for (let off = 0; off < N; off += SUB) this.renderSub(L, R, off, Math.min(SUB, N - off));
  }
  renderSub(L, R, off0, N) {
    const s = this.spec, T = this.t, sr = this.sr, isr = 1 / sr;
    if (!s) { if (this.pending) this.apply(this.pending); return; }
    const gT = this.pending ? 0 : T[0];
    if (gT < 1e-4 && this.gain < 1e-4) { this.gain = 0; if (this.pending) this.apply(this.pending); this.rpm = T[1] || this.rpm; return; }
    // block-rate smoothing with per-sample ramps
    const k = 1 - Math.exp(-N * isr / 0.025), kg = 1 - Math.exp(-N * isr / (this.pending ? 0.012 : 0.045));
    const g1 = this.gain + (gT - this.gain) * kg, dG = (g1 - this.gain) / N;
    const rpm1 = this.rpm + (Math.max(55, T[1]) - this.rpm) * k, dRpm = (rpm1 - this.rpm) / N;
    this.load += (T[2] - this.load) * k; this.fire += (T[5] - this.fire) * k; this.crank += (T[6] - this.crank) * k;
    this.pan += (T[3] - this.pan) * k; this.lpHz += (T[4] - this.lpHz) * k; this.wHz += (T[7] - this.wHz) * k; this.wG += (T[8] - this.wG) * k;
    const load = this.load, fire = this.fire, crank = this.crank, rpmN = Math.min(1.1, rpm1 / s.red);
    const over = load < 0.08 && rpm1 > s.idle * 1.9 ? 1 : 0;

    const cfBlock = rpm1 / 120;
    const off = s.off, rd = s.rd, pJit = this.pJit, effOff = this.effOff, n = this.n;
    for (let c = 0; c < n; c++) {
      let eo = off[c] + rd[c] * cfBlock + pJit[c];
      eo -= Math.floor(eo);
      if (eo >= 1) eo -= 1;
      effOff[c] = eo;
    }

    this.fLp.set('lp', s.lp[0] + s.lp[1] * rpmN + s.lp[2] * Math.sqrt(load), 0.72, sr);

    const gasHz = 280 + 660 * load + 460 * rpmN;
    const aGas = 1 - Math.exp(-TAU * gasHz * isr), gasNorm = 2.2 / Math.sqrt(aGas + 1e-4);
    const aDc = 1 - Math.exp(-TAU * 18 * isr);
    const aPop = 1 - Math.exp(-TAU * 230 * isr), popNorm = 2.3 / Math.sqrt(aPop + 1e-4), popDec = Math.exp(-isr / 0.025);
    const aInN = 1 - Math.exp(-TAU * (420 + 500 * load) * isr), inNNorm = 1.8 / Math.sqrt(aInN + 1e-4);
    const aFanN = 1 - Math.exp(-TAU * 820 * isr), fanNNorm = 1.8 / Math.sqrt(aFanN + 1e-4);
    const aMechN = 1 - Math.exp(-TAU * 2200 * isr), aWhLp = 1 - Math.exp(-TAU * 1300 * isr), aBreath = 1 - Math.exp(-TAU * 5.5 * isr);

    const runAmp = (s.idleAmt * (1 - 0.4 * Math.min(1, rpmN)) * (1 - load) + (0.28 + 0.72 * load) * load) * (0.68 + 0.52 * rpmN) * fire;
    const amp = runAmp + crank * 0.28 * (1 - fire * 0.7);   // firing exhaust + muted compression chugs on crank
    const gasAmt = s.exNoise * (0.7 + 0.6 * load + 0.35 * rpmN) * (fire + crank * 0.35);
    const mechG = s.mech[0] * (0.65 + 0.45 * rpmN + 0.25 * load) * Math.max(fire, crank * 0.45);
    const knockG = s.knock ? s.knock[0] * (0.72 + 0.28 * load) * (1.5 - 0.95 * Math.min(1, rpmN * 1.15)) * fire : 0;
    const inG = s.intake[0] * (0.04 + 0.96 * load * load) * (0.45 + 0.8 * rpmN) * fire;
    const fanG = s.fan ? s.fan[0] * (0.15 + 0.85 * rpmN * rpmN) * Math.max(fire, crank * 0.5) : 0, fanO = s.fan ? s.fan[1] : 0;
    const stG = s.starter[1] * crank, stHz = s.starter[0];
    const wG = this.wG, wHz = this.wHz;

    const pwBase = s.pw * (1 - 0.22 * load), pt = s.pt * 0.001;
    const A = 0.20 - 0.08 * load, iA = 1 / A, i1A = 1 / (1 - A);
    const dr = s.drive * (0.9 + 0.65 * load), idr = 1 / (dr || 1);
    const r1 = s.res[0][2], r2 = s.res[1][2], r3 = (s.res[2] ? s.res[2][2] : 0) * (0.3 + 0.7 * load);
    const nb = s.pipe.length;
    const fb0 = s.pipe[0][1], da0 = this.pDamp[0], fb1 = nb > 1 ? s.pipe[1][1] : 0, da1 = nb > 1 ? this.pDamp[1] : 0;
    const d0 = this.pd[0], d1 = nb > 1 ? this.pd[1] : 1, b0 = this.pipe[0], b1 = this.pipe[1];
    const bank = s.bank, tap = s.tap, jit = this.jit, prevP = this.prevP;
    const aLp = 1 - Math.exp(-TAU * Math.min(this.lpHz, sr * 0.45) * isr);
    const pan = Math.max(-1, Math.min(1, this.pan)), gl = Math.cos((pan + 1) * Math.PI / 4) * 1.41421356, gr = Math.sin((pan + 1) * Math.PI / 4) * 1.41421356;
    const out = s.gain;
    const bodyAmt = (s.body ?? 0.16) * (0.5 + 0.5 * load) * (fire + crank * 0.45);
    const bankAsym = nb > 1 ? (s.bankAsym ?? 0.66) : 1;
    const compN = Math.min(n, 6);
    const doMech = mechG > 0.001, doKnock = knockG > 0.001, doIn = inG > 0.001, doR3 = r3 > 0.001, doBody = bodyAmt > 0.001;

    let ph = this.ph, rpm = this.rpm, g = this.gain, pw = this.pw, pl0 = this.pl[0], pl1 = this.pl[1], dz = this.dz;
    let dc0 = this.dc[0], dc1 = this.dc[1], inDc = this.inDc;
    let g1s = this.g1, g2s = this.g2, g3s = this.g3, g4s = this.g4;
    let inN = this.inN, fanN = this.fanN, mechN = this.mechN, popE = this.popE, popN = this.popN, popN2 = this.popN2, breath = this.breath, whLp = this.whineLp;

    for (let i = 0; i < N; i++) {
      rpm += dRpm; g += dG;
      const cf = rpm * (1 / 120);
      ph += cf * isr; if (ph >= 1) ph -= 1;

      let W = pwBase + pt * cf; if (W > 0.52) W = 0.52; const iW = 1 / W;
      const Wm = 0.0032 * cf < 0.12 ? 0.0032 * cf : 0.12, iWm = 1 / Wm;
      const Wk = 0.0024 * cf < 0.10 ? 0.0024 * cf : 0.10, iWk = 1 / Wk;

      let e0 = 0, e1 = 0, ev0 = 0, ev1 = 0, mEnv = 0, iEnv = 0, kPulse = 0;
      for (let c = 0; c < n; c++) {
        let p = ph - effOff[c]; if (p < 0) p += 1;
        if (p < prevP[c] - 0.5) this.cylFire(c, rpmN, over, cf);
        prevP[c] = p;

        if (p < W) {
          const x = p * iW;
          let v = 0, env = 0;
          if (x < 0.66) {
            const t = x * 1.5151515;
            if (t < A) { const u = t * iA; v = u * u * (3 - 2 * u); }
            else { const u = (1 - t) * i1A; v = u * u * u; }
            env = v;
          }
          if (x > 0.42) { const t = (x - 0.42) * 1.7241379, tr = t * (1 - t); v -= 6.0 * tr * tr; }
          const jv = jit[c];
          if (bank[c]) { e1 += v * jv; ev1 += env * jv; } else { e0 += v * jv; ev0 += env * jv; }
        }
        if (doMech) {
          if (p < Wm) { const u = p * iWm, e = 4 * u * (1 - u); mEnv += e * e * tap[c]; }
          else { const q = p - 0.36; if (q >= 0 && q < Wm) { const u = q * iWm, e = 4 * u * (1 - u); mEnv += e * e * tap[c] * 0.65; } }
        }
        if (doKnock && p < Wk) {
          const u = p * iWk, e = u < 0.16 ? (u * 6.25) : (1 - u) * (1 - u);
          kPulse += e * fastSin(u * 1.5) * jit[c];
        }
        if (doIn) { const q = p - 0.5; if (q >= 0 && q < 0.28) { const t = q * 3.5714286; iEnv += 4 * t * (1 - t); } }
      }

      const n1 = this.rnd(), n2 = this.rnd();
      breath += aBreath * (n1 - breath);
      g1s += aGas * (n1 - g1s); g2s += aGas * (g1s - g2s);
      const gas0 = g2s * gasNorm, bMod = 1 + 0.10 * breath;

      let pop = 0;
      if (popE > 0.001) {
        popN += aPop * (n2 - popN); popN2 += aPop * (popN - popN2);
        pop = popN2 * popNorm * popE * 1.6;
        popE *= popDec;
      }

      // exhaust: blow-down pulse + warm gas turbulence into damped comb and soft manifold saturation per bank
      let x0 = (e0 + gas0 * gasAmt * (0.28 + 1.25 * ev0) + pop) * bMod;
      let dl = b0[(pw - d0) & (PIPE - 1)]; pl0 += da0 * (dl - pl0); x0 += fb0 * pl0; b0[pw] = x0;
      dc0 += aDc * (x0 - dc0);
      let sum = fastTanh((x0 - dc0) * dr) * idr;
      if (nb > 1) {
        g3s += aGas * (n2 - g3s); g4s += aGas * (g3s - g4s);
        let x1 = (e1 + g4s * gasNorm * gasAmt * (0.28 + 1.25 * ev1) + pop * 0.5) * bMod;
        dl = b1[(pw - d1) & (PIPE - 1)]; pl1 += da1 * (dl - pl1); x1 += fb1 * pl1; b1[pw] = x1;
        dc1 += aDc * (x1 - dc1);
        sum += fastTanh((x1 - dc1) * dr) * idr * bankAsym;
      }
      pw = (pw + 1) & (PIPE - 1);
      sum *= amp;

      const vLp = this.fLp.run(sum);
      let y = vLp + r1 * this.fR1.run(vLp) + r2 * this.fR2.run(vLp);
      if (doR3) y += r3 * this.fR3.run(vLp);
      y = this.fHp.run(y);

      if (doBody) {
        const crankW = (fastSin(ph * 2) * 0.45 + fastSin(ph) * (0.15 + 0.4 * s.rough)) * (0.75 + 0.5 * gas0) + 0.45 * gas0;
        y += this.fBody.run(crankW) * bodyAmt * (0.55 + 0.45 * load);
      }
      if (doIn || stG > 0.0005 || wG > 0.0005) inN += aInN * (n1 - inN);
      if (doIn) {
        inDc += aDc * (iEnv - inDc);
        y += this.fIn.run((iEnv - inDc) * 0.85 + inN * inNNorm * iEnv * 0.28) * inG;
      }
      if (doMech) {
        mechN += aMechN * (n2 - mechN);
        y += this.fMech.run(mechN * mEnv) * mechG;
      }
      if (doKnock) y += this.fKnock.run(kPulse * 0.85 + n1 * (kPulse < 0 ? -kPulse : kPulse) * 0.35) * knockG;
      if (fanG > 0.001) {
        this.fanPh += rpm * (1 / 60) * fanO * isr; if (this.fanPh >= 1) this.fanPh -= 1;
        fanN += aFanN * (n1 - fanN);
        const fAir = fanN * fanNNorm;
        y += ((fastSin(this.fanPh) * 0.55 + fastSin(this.fanPh * 2) * 0.22) * (0.72 + 0.28 * fAir) + fAir * 0.42) * fanG;
      }
      if (stG > 0.0005) {   // starter: band-limited pinion whir that slows on each compression stroke
        const comp = 0.5 + 0.5 * fastSin(ph * compN);
        const hz = stHz * 0.52 * (rpm / 210) * (1 - 0.22 * comp);
        this.stPh += hz * isr; if (this.stPh >= 1) this.stPh -= 1;
        const gear = fastSin(this.stPh) * 0.65 + fastSin(this.stPh * 2) * 0.30 + fastSin(this.stPh * 3) * 0.14;
        y += this.fSt.run(gear * (0.85 + 0.15 * inN * inNNorm) + 0.14 * inN * inNNorm) * stG * (0.70 + 0.38 * comp);
      }
      if (wG > 0.0005) {
        this.wPh += wHz * isr; if (this.wPh >= 1) this.wPh -= 1;
        this.w2 += wHz * 2.02 * isr; if (this.w2 >= 1) this.w2 -= 1;
        whLp += aWhLp * ((fastSin(this.wPh) * 0.75 + fastSin(this.w2) * 0.22) * (0.88 + 0.12 * inN * inNNorm) - whLp);
        y += whLp * wG;
      }

      dz += aLp * (y * out * g - dz);
      L[off0 + i] += dz * gl; R[off0 + i] += dz * gr;
    }
    this.ph = ph; this.rpm = rpm; this.gain = g; this.pw = pw; this.pl[0] = pl0; this.pl[1] = pl1;
    this.dc[0] = dc0; this.dc[1] = dc1; this.inDc = inDc;
    this.g1 = g1s; this.g2 = g2s; this.g3 = g3s; this.g4 = g4s;
    this.inN = inN; this.fanN = fanN; this.mechN = mechN; this.popE = popE; this.popN = popN; this.popN2 = popN2; this.breath = breath; this.whineLp = whLp;
    this.dz = Math.abs(dz) < 1e-20 ? 0 : dz;
  }
}

export class EngineBank {
  constructor(sr, slots = 6) { this.sr = sr; this.v = []; for (let i = 0; i < slots; i++) this.v.push(new EngineVoice(sr)); }
  message(m) {
    if (m.spec !== undefined) { const v = this.v[m.slot]; if (v) v.setSpec(m.spec); return; }
    if (m.p) for (let i = 0; i < this.v.length; i++) for (let k = 0; k < SLOT_FLOATS; k++) this.v[i].t[k] = m.p[i * SLOT_FLOATS + k];
  }
  render(L, R, N) {   // adds into L and R, then soft-limits transparently
    for (const v of this.v) v.render(L, R, N);
    for (let i = 0; i < N; i++) { L[i] = softLimit(L[i]); R[i] = softLimit(R[i]); }
  }
}

if (typeof registerProcessor === 'function' && typeof AudioWorkletProcessor !== 'undefined') {
  registerProcessor('riga-engines', class extends AudioWorkletProcessor {
    constructor(o) {
      super();
      this.bank = new EngineBank(sampleRate, (o && o.processorOptions && o.processorOptions.slots) || 6);
      this.port.onmessage = (e) => this.bank.message(e.data);
    }
    process(_, outputs) {
      const o = outputs[0], L = o[0], R = o[1] || o[0];
      if (R === L) { if (!this.tmp || this.tmp.length !== L.length) this.tmp = new Float32Array(L.length); this.tmp.fill(0); this.bank.render(L, this.tmp, L.length); for (let i = 0; i < L.length; i++) L[i] = (L[i] + this.tmp[i]) * 0.5; }
      else this.bank.render(L, R, L.length);
      return true;
    }
  });
}
