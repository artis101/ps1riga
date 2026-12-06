// Rīga 1994: procedural engine synthesis (no samples). One file, three uses:
//   1. AudioWorklet module (registers 'riga-engines'),
//   2. plain ES module (EngineBank) for the ScriptProcessor fallback in engines.js,
//   3. node, for offline calibration and spectral tests.
//
// Four-stroke physical-acoustics model:
//   - Glitch-free crank clock (720 deg cycle) with dead-zone (p = 0.84) cycle-to-cycle combustion jitter latching.
//   - Physical-time choked sonic exhaust blow-down front + piston scavenging wave + post-valve rarefaction trough.
//   - Coupled header/collector + thermal EGT fractional-delay exhaust pipe waveguides with 2-pole wall damping and
//     asymmetric shockwave steepening (generating warm 2nd/4th even harmonics alongside 3rd/5th metallic rasp).
//   - Lighthill-accurate (flow^2) pulse-gated gas turbulence through a 4-pole (-24 dB/oct) dynamic silencer and
//     three muffler/underbody formant resonators — zero stationary background hiss.
//   - Layout-true engine block inertia orders (I4 2nd order, I5 2.5th warble, I6 3rd/6th silk, V8 cross-plane burble,
//     V12 6th order), dual-resonator pulsed Helmholtz + runner induction roar, dual-mode structural biquad valvetrain
//     & cast-iron prechamber diesel ringing, timing-chain / accessory pulley whir, tonal axial cooling fan, solenoid +
//     compression-lugged starter motor, and phase-coherent M/S engine-bay / tailpipe spatialization.

const TAU = Math.PI * 2;
export const SLOT_FLOATS = 9;   // gain, rpm, load, pan, lpHz, fire, crank, whineHz, whineGain

const fastTanh = (x) => {
  if (x > 3) return 1;
  if (x < -3) return -1;
  const x2 = x * x;
  return x * (27 + x2) / (27 + 9 * x2);
};

// Fast smooth polynomial sine for non-negative phase p >= 0 in cycles (1.0 = 2*PI rad)
const fastSin = (p) => {
  p -= (p | 0);
  let u = p * 2;
  if (u > 1) u -= 2;
  const y = 4 * u * (1 - (u < 0 ? -u : u));
  return y * (0.225 * ((y < 0 ? -y : y) - 1) + 1);
};

// Transparent master soft-limiter: linear 1:1 up to 0.74, smooth ceiling at 0.98
const softLimit = (a) => {
  const abs = a < 0 ? -a : a;
  if (abs <= 0.74) return a;
  const y = 0.74 + 0.24 * fastTanh((abs - 0.74) * (1 / 0.24));
  return a < 0 ? -y : y;
};

class Biquad {
  constructor() { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.z1 = 0; this.z2 = 0; }
  reset() { this.z1 = this.z2 = 0; }
  set(type, f, q, sr) {
    f = Math.max(12, Math.min(sr * 0.44, f));
    const w = TAU * f / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), a0 = 1 + al;
    if (type === 'lp') { this.b0 = (1 - c) * 0.5 / a0; this.b1 = (1 - c) / a0; this.b2 = this.b0; }
    else if (type === 'hp') { this.b0 = (1 + c) * 0.5 / a0; this.b1 = -(1 + c) / a0; this.b2 = this.b0; }
    else { this.b0 = al / a0; this.b1 = 0; this.b2 = -al / a0; }   // 0 dB peak bandpass
    this.a1 = -2 * c / a0; this.a2 = (1 - al) / a0;
  }
  run(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
}

const PIPE = 4096;
const REFL = 64;
const SUB = 64;

export class EngineVoice {
  constructor(sr, seed = 0) {
    this.sr = sr; this.spec = null; this.pending = null;
    this.seed = (seed || ((Math.random() * 0x7fffffff) | 1)) | 1;
    this.ph = (this.rnd() + 1) * 0.5;
    this.fanPh = 0; this.stPh = 0; this.wPh = 0; this.w2 = 0; this.accPh = 0;
    this.gain = 0; this.rpm = 800; this.load = 0; this.loadSlow = 0; this.egt = 0.15;
    this.fire = 0; this.crank = 0; this.prevCrank = 0; this.lpHz = 20000; this.wHz = 0; this.wG = 0; this.pan = 0;
    this.t = new Float32Array(SLOT_FLOATS);
    this.jit = new Float32Array(16).fill(1);
    this.pJit = new Float32Array(16).fill(0);
    this.effOff = new Float32Array(16).fill(0);
    this.armed = new Uint8Array(16).fill(1);
    this.pipe = [new Float32Array(PIPE), new Float32Array(PIPE)];
    this.pw = 0;
    this.plA = [0, 0]; this.plB = [0, 0];
    this.dc = [0, 0]; this.wDc = [0, 0]; this.inDc = 0;
    this.g1 = 0; this.g2 = 0; this.g3 = 0; this.g4 = 0;
    this.inN1 = 0; this.inN2 = 0; this.inOutLp = 0;
    this.mechLp = 0; this.knockLp = 0; this.fanLp = 0; this.fanLp2 = 0; this.fanN1 = 0; this.fanN2 = 0;
    this.breath = 0; this.whineLp = 0;
    this.popPh = 0; this.popDur = 0.007; this.popAmp = 0; this.popBank = 0;
    this.solPh = 0; this.solAmp = 0;
    this.refl = new Float32Array(REFL); this.rw = 0;
    this.fLp1 = new Biquad(); this.fLp2 = new Biquad();
    this.fR1 = new Biquad(); this.fR2 = new Biquad(); this.fR3 = new Biquad();
    this.fHp = new Biquad(); this.fBody = new Biquad(); this.fBlock = new Biquad();
    this.fIn = new Biquad(); this.fIn2 = new Biquad();
    this.fMech = new Biquad(); this.fMech2 = new Biquad();
    this.fKnock = new Biquad(); this.fKnock2 = new Biquad();
    this.fSt = new Biquad();
    this.dzL = 0; this.dzR = 0;
  }
  rnd() { let x = this.seed; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.seed = x; return (x >>> 0) / 2147483648 - 1; }
  setSpec(s) { if (this.spec && this.gain > 1e-4) this.pending = s; else this.apply(s); }
  apply(s) {
    this.spec = s; this.pending = null; if (!s) return;
    const sr = this.sr;
    this.n = s.off.length;
    this.fR1.set('bp', s.res[0][0], s.res[0][1], sr);
    this.fR2.set('bp', s.res[1][0], s.res[1][1], sr);
    this.fR3.set('bp', s.res[2] ? s.res[2][0] : 760, s.res[2] ? s.res[2][1] : 1.6, sr);
    this.fHp.set('hp', 26, 0.707, sr);
    this.fBody.set('lp', 145, 0.82, sr);
    this.fBlock.set('bp', s.blockHz || 310, 1.5, sr);
    // Dual-mode damped structural metallic resonances for valve cover & cast-iron diesel prechamber
    this.fMech.set('bp', s.mech[1] * 0.84, 2.0, sr);
    this.fMech2.set('bp', Math.min(sr * 0.4, s.mech[1] * 1.36), 2.3, sr);
    const kHz = s.knock ? s.knock[1] : 1180;
    this.fKnock.set('bp', kHz * 0.88, 2.1, sr);
    this.fKnock2.set('bp', Math.min(sr * 0.4, kHz * 1.48), 2.5, sr);
    this.fIn.set('bp', s.intake[1], s.intake[2], sr);
    this.fIn2.set('bp', Math.min(1680, s.intake[1] * 2.32), s.intake[2] * 1.15, sr);
    this.fSt.set('bp', s.starter[0] * 0.92, 1.15, sr);
    for (const f of [this.fLp1, this.fLp2, this.fR1, this.fR2, this.fR3, this.fHp, this.fBody, this.fBlock, this.fMech, this.fMech2, this.fKnock, this.fKnock2, this.fIn, this.fIn2, this.fSt]) f.reset();
    this.pipe[0].fill(0); this.pipe[1].fill(0); this.refl.fill(0);
    this.plA[0] = this.plA[1] = this.plB[0] = this.plB[1] = 0;
    this.dc[0] = this.dc[1] = this.wDc[0] = this.wDc[1] = this.inDc = 0;
    this.g1 = this.g2 = this.g3 = this.g4 = 0;
    this.inN1 = this.inN2 = this.inOutLp = 0;
    this.mechLp = this.knockLp = this.fanLp = this.fanLp2 = this.fanN1 = this.fanN2 = 0;
    this.breath = this.whineLp = this.dzL = this.dzR = 0;
    this.popPh = 0; this.popAmp = 0; this.solPh = 0; this.solAmp = 0;
    this.pd = s.pipe.map((p) => Math.max(4, Math.min(PIPE - 4, p[0] * 0.001 * sr)));
    this.pHdr = this.pd.map((d) => Math.max(2, Math.round(d * 0.29)));
    this.pDamp = s.pipe.map((p) => {
      const hz = p[2] > 2 ? p[2] * 1.35 : 680 + p[2] * 550;
      return 1 - Math.exp(-TAU * Math.min(sr * 0.4, hz) / sr);
    });
    this.reflDelay = Math.max(4, Math.min(REFL - 2, Math.round(0.00072 * sr)));
    const isr = 1 / sr;
    this.aDc = 1 - Math.exp(-TAU * 20 * isr);
    this.aMechLp = 1 - Math.exp(-TAU * 3200 * isr);
    this.aKnockLp = 1 - Math.exp(-TAU * 2900 * isr);
    this.aFanN = 1 - Math.exp(-TAU * 520 * isr);
    this.fanNNorm = 1.25 / Math.sqrt(this.aFanN + 1e-4);
    this.aFanLp = 1 - Math.exp(-TAU * 1550 * isr);
    this.aWhLp = 1 - Math.exp(-TAU * 1450 * isr);
    this.aBreath = 1 - Math.exp(-TAU * 4.5 * isr);
    const cf0 = (s.idle || 800) / 120;
    for (let c = 0; c < this.n; c++) {
      this.jit[c] = s.amp[c]; this.pJit[c] = 0; this.armed[c] = 1;
      let eo = s.off[c] + s.rd[c] * cf0; eo -= Math.floor(eo);
      this.effOff[c] = eo;
    }
  }
  // Latches next cycle's jitter ONLY in the dead zone (p >= 0.84) where all cylinder envelopes are identically zero
  cylPrepare(c, rpmN, over, cf) {
    const s = this.spec;
    const stab = (1 - 0.78 * Math.min(1, rpmN * 1.2)) * (1 - 0.55 * Math.min(1, this.load));
    const lumpy = s.rough * (0.22 + 1.25 * stab);
    let j = s.amp[c] * (1 + lumpy * this.rnd());
    const r = (this.rnd() + 1) * 0.5;
    if (over > 0.05) {
      if (this.popAmp < 0.05 && r < s.pops * over * (0.4 + 0.7 * this.egt)) {
        this.popAmp = 0.75 + 0.65 * ((this.rnd() + 1) * 0.5);
        this.popDur = 0.0055 + 0.004 * ((this.rnd() + 1) * 0.5);
        this.popPh = 1e-5;
        this.popBank = s.bank[c];
      }
    } else if (r < s.misfire * (1 - Math.min(1, rpmN * 2.2))) {
      j *= 0.32;
    }
    this.jit[c] = j;
    this.pJit[c] = (0.00025 + (0.0009 + 0.0058 * s.rough) * stab) * this.rnd();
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
    if (gT < 1e-4 && this.gain < 1e-4) {
      this.gain = 0;
      if (this.pending) this.apply(this.pending);
      this.rpm = T[1] || this.rpm;
      this.prevCrank = T[6] || 0;
      return;
    }

    const dtSub = N * isr;
    const k = 1 - Math.exp(-dtSub / 0.022), kg = 1 - Math.exp(-dtSub / (this.pending ? 0.012 : 0.042));
    const g1 = this.gain + (gT - this.gain) * kg, dG = (g1 - this.gain) / N;
    const rpm1 = this.rpm + (Math.max(55, T[1]) - this.rpm) * k, dRpm = (rpm1 - this.rpm) / N;

    // Starter solenoid click when crank first engages
    if (T[6] > 0.5 && this.prevCrank <= 0.5) { this.solAmp = 1; this.solPh = 1e-5; }
    this.prevCrank = T[6];

    this.load += (T[2] - this.load) * k;
    this.loadSlow += (this.load - this.loadSlow) * (1 - Math.exp(-dtSub / 0.14));
    const tipIn = Math.max(0, Math.min(0.65, (this.load - this.loadSlow) * 1.45));
    const liftOff = Math.max(0, Math.min(1, (this.loadSlow - this.load) * 2.4));

    this.fire += (T[5] - this.fire) * k;
    this.crank += (T[6] - this.crank) * k;
    this.pan += (T[3] - this.pan) * k;
    this.lpHz += (T[4] - this.lpHz) * k;
    this.wHz += (T[7] - this.wHz) * k;
    this.wG += (T[8] - this.wG) * k;

    const load = this.load, effLoad = Math.min(1.2, load + tipIn * 0.75);
    const fire = this.fire, crank = this.crank, rpmN = Math.min(1.12, rpm1 / s.red);
    const egtTarget = (0.12 + 0.88 * load) * (0.2 + 0.8 * rpmN) * fire;
    this.egt += (egtTarget - this.egt) * (1 - Math.exp(-dtSub / (egtTarget > this.egt ? 0.20 : 0.85)));
    const egt = this.egt;

    const over = (load < 0.07 && rpm1 > s.idle * 1.65) ? Math.min(1.5, 0.55 + liftOff * 1.3 + 0.45 * rpmN) : 0;

    // 4-pole dynamic silencer low-pass (-24 dB/oct eliminates any high-frequency fizz/hiss leak)
    const lpCut = (s.lp[0] * 1.28 + s.lp[1] * 1.18 * Math.pow(rpmN, 0.90) + s.lp[2] * 1.18 * Math.pow(effLoad, 0.66)) * (0.94 + 0.12 * egt);
    this.fLp1.set('lp', lpCut, 0.84, sr);
    this.fLp2.set('lp', Math.min(sr * 0.42, lpCut * 1.72), 0.64, sr);

    // Lighthill-scaled (flow^2) pulse-gated gas rush: silent (-75 dB) at idle, visceral only under real high-flow WOT
    const gasHz = 240 + 520 * effLoad + 380 * rpmN;
    const aGas = 1 - Math.exp(-TAU * gasHz * isr), gasNorm = 1.6 / Math.sqrt(aGas + 1e-4);
    const flow = (0.08 + 0.92 * effLoad) * (0.14 + 0.86 * rpmN);
    const gasAmt = s.exNoise * 0.32 * flow * flow * fire;

    const aDc = this.aDc, aMechLp = this.aMechLp, aKnockLp = this.aKnockLp;
    const aFanN = this.aFanN, fanNNorm = this.fanNNorm, aFanLp = this.aFanLp, aWhLp = this.aWhLp, aBreath = this.aBreath;
    const aInN = 1 - Math.exp(-TAU * (380 + 420 * effLoad) * isr), inNNorm = 1.35 / Math.sqrt(aInN + 1e-4);
    const aInOut = 1 - Math.exp(-TAU * Math.min(sr * 0.42, 1200 + 950 * effLoad + 520 * rpmN) * isr);

    // Monotonic exhaust amplitude from idle/overrun up to full-throttle bark (+ spin-down compression chug)
    const baseEx = s.idleAmt * (0.90 - 0.22 * Math.min(1, rpmN));
    const runAmp = (baseEx + (1 - baseEx) * Math.pow(Math.min(1.15, effLoad), 0.76)) * (0.74 + 0.48 * rpmN) * fire;
    const spinComp = (1 - fire) * (crank > 0.01 ? crank * 0.24 : Math.min(0.18, rpmN * 0.45));
    const amp = runAmp + spinComp;

    const mechG = s.mech[0] * 2.1 * (0.88 - 0.34 * Math.min(1, rpmN) + 0.18 * load) * Math.max(fire, crank * 0.4);
    const accG = s.mech[0] * 0.28 * (0.35 + 0.65 * rpmN) * fire;   // subtle timing-chain / alternator whir
    const knockG = s.knock ? s.knock[0] * 1.45 * (0.68 + 0.32 * effLoad) * (1.45 - 0.92 * Math.min(1, rpmN * 1.15)) * fire : 0;
    const inG = s.intake[0] * 1.32 * (0.015 + 0.985 * Math.pow(effLoad, 1.36)) * (0.42 + 0.84 * rpmN) * fire;
    const fanG = s.fan ? s.fan[0] * 0.85 * (0.14 + 0.86 * rpmN * rpmN) * Math.max(fire, crank * 0.45) : 0, fanO = s.fan ? s.fan[1] : 0;
    const stG = s.starter[1] * crank, stHz = s.starter[0];
    const wG = this.wG, wHz = this.wHz;

    const pwScale = s.pw * 0.64 * (1.06 - 0.18 * Math.min(1, effLoad)), pt = s.pt * 0.0011;
    const tAttSec = 0.00038 + 0.00066 * (1 - Math.min(1, effLoad));

    const dr = s.drive * (0.88 + 0.72 * effLoad), idr = 1 / (dr || 1);
    const asym = s.asym ?? 0.38;
    const asymPos = 1 + asym, asymNeg = 1 - 0.24 * asym, asymScale = 1 / (1 + 0.48 * asym);

    const r1 = s.res[0][2], r2 = s.res[1][2], r3 = (s.res[2] ? s.res[2][2] : 0) * (0.35 + 0.65 * effLoad);
    const nb = s.pipe.length;
    const fb0 = s.pipe[0][1], da0 = this.pDamp[0], fb1 = nb > 1 ? s.pipe[1][1] : 0, da1 = nb > 1 ? this.pDamp[1] : 0;
    const thShift = 1 - 0.11 * egt;
    const d0Eff = Math.max(3, this.pd[0] * thShift), d0i = d0Eff | 0, d0f = d0Eff - d0i, dHdr0 = this.pHdr[0];
    const d1Eff = nb > 1 ? Math.max(3, this.pd[1] * thShift) : 3, d1i = d1Eff | 0, d1f = d1Eff - d1i, dHdr1 = nb > 1 ? this.pHdr[1] : 2;
    const b0 = this.pipe[0], b1 = this.pipe[1];

    const bank = s.bank, tap = s.tap, inTap = s.inTap, jit = this.jit, effOff = this.effOff, armed = this.armed, n = this.n;
    const aLp = 1 - Math.exp(-TAU * Math.min(this.lpHz, sr * 0.44) * isr);
    const pan = Math.max(-1, Math.min(1, this.pan));
    const gl = Math.cos((pan + 1) * Math.PI * 0.25) * 1.41421356, gr = Math.sin((pan + 1) * Math.PI * 0.25) * 1.41421356;
    const isPlayer = this.lpHz > 16500 && Math.abs(pan) < 0.04;
    const dualSpread = isPlayer && s.dualTail ? 0.18 : (isPlayer && nb > 1 ? 0.06 : 0);
    const cabWidth = isPlayer ? 0.13 : 0;

    const out = s.gain;
    const bodyAmt = (s.body ?? 0.16) * (0.55 + 0.45 * effLoad) * (fire + crank * 0.4);
    const blockAmt = bodyAmt * (0.30 + 0.52 * rpmN) * fire;
    const bankAsym = nb > 1 ? (s.bankAsym ?? 0.78) : 1;
    const layCode = s.layCode || 0;
    const accOrder = s.accOrder || 3.35;
    const doMech = mechG > 0.0006, doKnock = knockG > 0.0006, doIn = inG > 0.0006, doR3 = r3 > 0.001, doBody = bodyAmt > 0.0008, doGas = gasAmt > 0.0003;

    let ph = this.ph, rpm = this.rpm, g = this.gain, pw = this.pw, rw = this.rw, rDel = this.reflDelay, refl = this.refl, accPh = this.accPh;
    let pl0a = this.plA[0], pl0b = this.plB[0], pl1a = this.plA[1], pl1b = this.plB[1];
    let dc0 = this.dc[0], dc1 = this.dc[1], wDc0 = this.wDc[0], wDc1 = this.wDc[1], inDc = this.inDc;
    let g1s = this.g1, g2s = this.g2, g3s = this.g3, g4s = this.g4;
    let inN1 = this.inN1, inN2 = this.inN2, inOutLp = this.inOutLp;
    let mechLp = this.mechLp, knockLp = this.knockLp, fanLp = this.fanLp, fanLp2 = this.fanLp2, fanN1 = this.fanN1, fanN2 = this.fanN2;
    let breath = this.breath, whLp = this.whineLp, dzL = this.dzL, dzR = this.dzR;
    let popPh = this.popPh, popAmp = this.popAmp, popDur = this.popDur, popBank = this.popBank;
    let solPh = this.solPh, solAmp = this.solAmp;

    for (let i = 0; i < N; i++) {
      rpm += dRpm; g += dG;
      const cf = rpm * (1 / 120);
      ph += cf * isr; if (ph >= 1) ph -= 1;

      const wAtt = tAttSec * cf < 0.038 ? tAttSec * cf : 0.038, iWAtt = 1 / wAtt;
      const wBd = (pwScale + pt * cf) < 0.185 ? (pwScale + pt * cf) : 0.185, iWBd = 1 / wBd;
      const wExEnd = wAtt + wBd;
      // Fixed ~0.65 ms physical impulse width to strike modal valve-cover / diesel-head resonators
      const wImp = 0.00068 * cf < 0.028 ? 0.00068 * cf : 0.028, iWImp = 1 / wImp;
      const wKImp = 0.00085 * cf < 0.034 ? 0.00085 * cf : 0.034, iWKImp = 1 / wKImp;

      let e0 = 0, e1 = 0, ev0 = 0, ev1 = 0, mImp = 0, iEnv = 0, kImp = 0;
      for (let c = 0; c < n; c++) {
        let p = ph - effOff[c]; if (p < 0) p += 1;
        const tc = tap[c], iLash = 0.78 + 0.32 * tc;

        if (p < 0.36) {
          armed[c] = 1;
          const wAc = wAtt * iLash;
          let vBd = 0;
          if (p < wAc) {
            const u = p / wAc;
            vBd = u * u * (3 - 2 * u);
          } else if (p < wAc + wBd) {
            const q = 1 - (p - wAc) * iWBd;
            vBd = q * q * (0.42 + 0.58 * q * q);
          }
          let vScav = 0;
          if (p < 0.25) { const u = p * 4, q = u * (1 - u); vScav = 16 * q * q; }
          let vRare = 0;
          if (p > 0.13) { const u = (p - 0.13) * 4.347826, q = u * (1 - u); vRare = -16 * q * q; }
          const jv = jit[c];
          const v = ((0.78 + 0.58 * effLoad) * vBd + (0.34 + 0.18 * effLoad) * vScav + (0.48 + 0.24 * effLoad) * vRare) * jv;
          if (bank[c]) { e1 += v; ev1 += vBd * jv; } else { e0 += v; ev0 += vBd * jv; }

          if (doMech) {
            const wIc = wImp * iLash;
            if (p < wIc) { const u = p / wIc, q = u * (1 - u); mImp += 16 * q * q * tc * jv; }
            else if (p >= 0.34 && p < 0.34 + wIc) { const u = (p - 0.34) / wIc, q = u * (1 - u); mImp -= 11 * q * q * tc; }
          }
          if (doKnock) {
            const wKc = wKImp * iLash;
            if (p < wKc) { const u = p / wKc, q = u * (1 - u); kImp += 16 * q * q * jv; }
          }
        } else {
          if (doMech && p < 0.34 + wImp * iLash) {
            const u = (p - 0.34) / (wImp * iLash), q = u * (1 - u);
            mImp -= 11 * q * q * tc;
          } else if (doIn && p >= 0.50 && p < 0.635) {
            const u = (p - 0.50) * 7.4074074, om = 1 - u;
            iEnv += u * om * om * 6.75 * inTap[c] * jit[c];
          } else if (armed[c] && p >= 0.84) {
            armed[c] = 0;
            this.cylPrepare(c, rpmN, over, cf);
          }
        }
      }

      const n1 = this.rnd(), n2 = this.rnd();
      breath += aBreath * (n1 - breath);
      const bMod = 1 + 0.055 * breath;

      let gas0 = 0, gas1 = 0;
      if (doGas) {
        g1s += aGas * (n1 - g1s); g2s += aGas * (g1s - g2s);
        gas0 = g2s * gasNorm;
        if (nb > 1) { g3s += aGas * (n2 - g3s); g4s += aGas * (g3s - g4s); gas1 = g4s * gasNorm; }
      }

      // Deterministic hot-pipe overrun pop / afterfire shockwave inside the exhaust manifold
      let pop0 = 0, pop1 = 0;
      if (popPh > 0) {
        const u = popPh / popDur;
        if (u >= 1) { popPh = 0; popAmp = 0; }
        else {
          const q = 1 - u;
          const pwv = (u < 0.09 ? u * 11.111 : q * q * q) * fastSin(u * 1.35) * popAmp * 2.3;
          if (popBank) pop1 = pwv; else pop0 = pwv;
          popPh += isr;
        }
      }

      // Bank 0 coupled header + thermal fractional pipe waveguide + asymmetric steepening
      const dl0 = b0[(pw - d0i) & (PIPE - 1)] * (1 - d0f) + b0[(pw - d0i - 1) & (PIPE - 1)] * d0f;
      const hdr0 = b0[(pw - dHdr0) & (PIPE - 1)];
      pl0a += da0 * (dl0 - pl0a); pl0b += da0 * (pl0a - pl0b);
      const ev0c = ev0 < 1.6 ? ev0 : 1.6;
      let x0 = (e0 + gas0 * gasAmt * ev0c * ev0c + pop0) * bMod + 0.15 * hdr0 + fb0 * pl0b;
      if (x0 > 6) x0 = 6; else if (x0 < -6) x0 = -6;
      b0[pw] = x0;
      dc0 += aDc * (x0 - dc0);
      const u0 = (x0 - dc0) * dr;
      const raw0 = (u0 >= 0 ? fastTanh(u0 * asymPos) * asymScale : fastTanh(u0 * asymNeg)) * idr;
      wDc0 += aDc * (raw0 - wDc0);
      const w0 = raw0 - wDc0;

      let sum = w0, bankSide = 0;
      if (nb > 1) {
        const dl1 = b1[(pw - d1i) & (PIPE - 1)] * (1 - d1f) + b1[(pw - d1i - 1) & (PIPE - 1)] * d1f;
        const hdr1 = b1[(pw - dHdr1) & (PIPE - 1)];
        pl1a += da1 * (dl1 - pl1a); pl1b += da1 * (pl1a - pl1b);
        const ev1c = ev1 < 1.6 ? ev1 : 1.6;
        let x1 = (e1 + gas1 * gasAmt * ev1c * ev1c + pop1) * bMod + 0.15 * hdr1 + fb1 * pl1b;
        if (x1 > 6) x1 = 6; else if (x1 < -6) x1 = -6;
        b1[pw] = x1;
        dc1 += aDc * (x1 - dc1);
        const u1 = (x1 - dc1) * dr;
        const raw1 = (u1 >= 0 ? fastTanh(u1 * asymPos) * asymScale : fastTanh(u1 * asymNeg)) * idr;
        wDc1 += aDc * (raw1 - wDc1);
        const w1 = (raw1 - wDc1) * bankAsym;
        sum = (w0 + w1) * 0.76;
        bankSide = (w0 - w1) * amp * dualSpread;
      }
      pw = (pw + 1) & (PIPE - 1);
      sum *= amp;

      // 4-pole dynamic silencer + fixed muffler/underbody formants
      const vLp1 = this.fLp1.run(sum);
      const vLp2 = this.fLp2.run(vLp1);
      let yEx = vLp2 + r1 * this.fR1.run(vLp1) + r2 * this.fR2.run(vLp1);
      if (doR3) yEx += r3 * this.fR3.run(vLp1);
      yEx = this.fHp.run(yEx);

      // Layout-accurate deterministic crankcase & block orders (zero noise)
      let ySub = 0, yFront = 0;
      if (doBody) {
        let cLo = 0, cHi = 0;
        if (layCode === 0) {   // I4: iconic 2nd-order secondary inertia hum + 1st/4th
          cLo = fastSin(ph * 4) * 0.64 + fastSin(ph * 2) * (0.20 + 0.25 * s.rough);
          cHi = fastSin(ph * 4) * 0.55 + fastSin(ph * 8) * 0.35;
        } else if (layCode === 1) {   // I5: 2.5th-order five-cylinder block warble
          cLo = fastSin(ph * 5) * 0.62 + fastSin(ph * 2) * 0.26 + fastSin(ph * 3) * 0.14;
          cHi = fastSin(ph * 5) * 0.60 + fastSin(ph * 10) * 0.30;
        } else if (layCode === 2) {   // I6: balanced 3rd & 6th order turbine purr
          cLo = fastSin(ph * 6) * 0.68 + fastSin(ph * 3) * 0.18;
          cHi = fastSin(ph * 6) * 0.55 + fastSin(ph * 12) * 0.38;
        } else if (layCode === 3) {   // V4: uneven primary couple + V4 rock
          cLo = fastSin(ph * 2) * 0.52 + fastSin(ph * 4) * 0.38 + fastSin(ph * 3) * 0.24;
          cHi = fastSin(ph * 4) * 0.55 + fastSin(ph * 6) * 0.30;
        } else if (layCode === 4) {   // Cross-plane V8: 1st/1.5th/4th order burble & chest rumble
          cLo = fastSin(ph * 2) * 0.42 + fastSin(ph * 3) * 0.26 + fastSin(ph * 8) * 0.42;
          cHi = fastSin(ph * 8) * 0.58 + fastSin(ph * 5) * 0.26;
        } else {   // V12: velvety 6th & 12th order silk
          cLo = fastSin(ph * 6) * 0.42 + fastSin(ph * 12) * 0.52;
          cHi = fastSin(ph * 12) * 0.65 + fastSin(ph * 18) * 0.25;
        }
        ySub = this.fBody.run(cLo) * bodyAmt;
        yFront += this.fBlock.run(cHi) * blockAmt;
      }

      // Dual-resonator pulsed Helmholtz + runner induction roar
      if (doIn) {
        inDc += aDc * (iEnv - inDc);
        const iAc = iEnv - inDc;
        let air = 0;
        if (effLoad > 0.2) {
          inN1 += aInN * (n1 - inN1); inN2 += aInN * (inN1 - inN2);
          air = inN2 * inNNorm * iEnv * effLoad * 0.07;
        }
        const inExcite = iAc * 0.92 + air;
        const inRes = this.fIn.run(inExcite) + 0.54 * this.fIn2.run(inExcite);
        inOutLp += aInOut * (inRes - inOutLp);
        yFront += inOutLp * inG;
      }

      // Dual-mode structural metallic valve-cover ringing + timing-chain / alternator pulley whir
      if (doMech) {
        accPh += rpm * (1 / 60) * accOrder * isr; if (accPh >= 1) accPh -= 1;
        const acc = (fastSin(accPh) * 0.68 + fastSin(accPh * 2) * 0.24) * accG;
        const mRes = this.fMech.run(mImp) + 0.62 * this.fMech2.run(mImp);
        mechLp += aMechLp * (mRes * mechG + acc - mechLp);
        yFront += mechLp;
      }

      // Dual-mode cast-iron prechamber diesel combustion ringing
      if (doKnock) {
        const kRes = this.fKnock.run(kImp) + 0.55 * this.fKnock2.run(kImp);
        knockLp += aKnockLp * (kRes - knockLp);
        yFront += knockLp * knockG;
      }

      // Axial cooling fan (tonal blade-pass harmonics + 2-pole low-passed air movement, zero HF hiss)
      if (fanG > 0.0005) {
        this.fanPh += rpm * (1 / 60) * fanO * isr; if (this.fanPh >= 1) this.fanPh -= 1;
        fanN1 += aFanN * (n2 - fanN1); fanN2 += aFanN * (fanN1 - fanN2);
        const fBlade = fastSin(this.fanPh) * 0.64 + fastSin(this.fanPh * 2) * 0.25 + fastSin(this.fanPh * 3) * 0.09;
        const fRaw = fBlade * (0.90 + 0.10 * fanN2 * fanNNorm) + fanN2 * fanNNorm * 0.04 * rpmN;
        fanLp += aFanLp * (fRaw - fanLp);
        fanLp2 += aFanLp * (fanLp - fanLp2);
        yFront += fanLp2 * fanG;
      }

      // Starter solenoid clack + compression-lugged Bendix pinion & DC motor harmonics
      if (solAmp > 0.001) {
        const u = solPh * (1 / 0.0065);
        if (u >= 1) { solAmp = 0; solPh = 0; }
        else {
          const q = 1 - u;
          yFront += q * q * q * (fastSin(solPh * 1450) * 0.65 + fastSin(solPh * 2380) * 0.45) * s.starter[1] * 1.4;
          solPh += isr;
        }
      }
      if (stG > 0.0005) {
        const comp = 0.5 + 0.5 * fastSin(ph * n);
        const hz = stHz * 0.54 * (rpm / 210) * (1 - 0.26 * comp);
        this.stPh += hz * isr; if (this.stPh >= 1) this.stPh -= 1;
        const gear = fastSin(this.stPh) * 0.62 + fastSin(this.stPh * 2) * 0.30 + fastSin(this.stPh * 3) * 0.14 + fastSin(this.stPh * 4) * 0.06;
        yFront += this.fSt.run(gear) * stG * (0.66 + 0.44 * comp);
      }

      // Helical / straight-cut transmission & portal-axle whine
      if (wG > 0.0005) {
        this.wPh += wHz * isr; if (this.wPh >= 1) this.wPh -= 1;
        this.w2 += wHz * 2.0 * isr; if (this.w2 >= 1) this.w2 -= 1;
        whLp += aWhLp * ((fastSin(this.wPh) * 0.78 + fastSin(this.w2) * 0.22) - whLp);
        yFront += whLp * wG;
      }

      // Phase-coherent M/S spatialization: rock-solid mono sub, subtle 3D engine-bay / tailpipe width on player car
      const mid = (ySub + yEx + yFront) * out * g;
      let side = 0;
      if (cabWidth > 0) {
        const exRefl = refl[(rw - rDel) & (REFL - 1)];
        refl[rw] = yEx;
        rw = (rw + 1) & (REFL - 1);
        side = ((exRefl - yFront * 0.7) * cabWidth + bankSide) * out * g;
      }

      dzL += aLp * (mid + side - dzL);
      dzR += aLp * (mid - side - dzR);
      if (isPlayer) {
        L[off0 + i] += dzL;
        R[off0 + i] += dzR;
      } else {
        L[off0 + i] += dzL * gl;
        R[off0 + i] += dzL * gr;
      }
    }

    this.ph = ph; this.rpm = rpm; this.gain = g; this.pw = pw; this.rw = rw; this.accPh = accPh;
    this.plA[0] = pl0a; this.plB[0] = pl0b; this.plA[1] = pl1a; this.plB[1] = pl1b;
    this.dc[0] = dc0; this.dc[1] = dc1; this.wDc[0] = wDc0; this.wDc[1] = wDc1; this.inDc = inDc;
    this.g1 = g1s; this.g2 = g2s; this.g3 = g3s; this.g4 = g4s;
    this.inN1 = inN1; this.inN2 = inN2; this.inOutLp = inOutLp;
    this.mechLp = mechLp; this.knockLp = knockLp; this.fanLp = fanLp; this.fanLp2 = fanLp2; this.fanN1 = fanN1; this.fanN2 = fanN2;
    this.breath = breath; this.whineLp = whLp;
    this.popPh = popPh; this.popAmp = popAmp; this.popDur = popDur; this.popBank = popBank;
    this.solPh = solPh; this.solAmp = solAmp;
    this.dzL = Math.abs(dzL) < 1e-20 ? 0 : dzL;
    this.dzR = Math.abs(dzR) < 1e-20 ? 0 : dzR;
  }
}

export class EngineBank {
  constructor(sr, slots = 6) { this.sr = sr; this.v = []; for (let i = 0; i < slots; i++) this.v.push(new EngineVoice(sr, 10007 * (i + 1))); }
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
