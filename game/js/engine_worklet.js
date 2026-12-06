// Rīga 1994: procedural engine synthesis (no samples). One file, three uses:
//   1. AudioWorklet module (registers 'riga-engines'),
//   2. plain ES module (EngineBank) for the ScriptProcessor fallback in engines.js,
//   3. node, for the offline test render (pipeline/render_engines.mjs).
//
// The model is a four-stroke cycle clock. Every cylinder fires once per 720 degrees at its place in the real firing
// order, plus a small fixed delay for its exhaust runner. Each firing sends a blow-down pulse into its bank's exhaust
// pipe (a damped comb), the banks meet, pass a soft clipper (thin rusty pipes rasp, good ones do not), two fixed
// resonances (silencer and body) and the silencer low-pass, which opens with revs and throttle. Because the
// resonances are fixed while the pulse rate moves, an engine keeps its voice across the rev range instead of
// sounding like a record played faster. On top: valve gear ticks, diesel knock, intake roar, the Zaporožecs cooling
// fan, the starter motor and gear whine.

const TAU = Math.PI * 2;
export const SLOT_FLOATS = 9;   // gain, rpm, load, pan, lpHz, fire, crank, whineHz, whineGain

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

const PIPE = 2048;
export class EngineVoice {
  constructor(sr) {
    this.sr = sr; this.spec = null; this.pending = null;
    this.ph = Math.random(); this.fanPh = 0; this.stPh = 0; this.wPh = 0; this.w2 = 0;
    this.gain = 0; this.rpm = 800; this.load = 0; this.fire = 0; this.crank = 0; this.lpHz = 20000; this.wHz = 0; this.wG = 0; this.pan = 0;
    this.t = new Float32Array(SLOT_FLOATS);   // targets
    this.jit = new Float32Array(16).fill(1);
    this.pipe = [new Float32Array(PIPE), new Float32Array(PIPE)]; this.pw = 0; this.pl = [0, 0];
    this.fLp = new Biquad(); this.fR1 = new Biquad(); this.fR2 = new Biquad(); this.fHp = new Biquad();
    this.fMech = new Biquad(); this.fKnock = new Biquad(); this.fIn = new Biquad(); this.fSt = new Biquad();
    this.dz = 0; this.stz = 0; this.seed = (Math.random() * 0x7fffffff) | 1;
  }
  setSpec(s) { if (this.spec && this.gain > 1e-4) this.pending = s; else this.apply(s); }
  apply(s) {
    this.spec = s; this.pending = null; if (!s) return;
    const sr = this.sr;
    this.n = s.off.length;
    this.fR1.set('bp', s.res[0][0], s.res[0][1], sr); this.fR2.set('bp', s.res[1][0], s.res[1][1], sr);
    this.fHp.set('hp', 32, 0.7, sr); this.fMech.set('bp', s.mech[1], s.mech[2], sr);
    this.fKnock.set('bp', s.knock ? s.knock[1] : 1500, s.knock ? s.knock[2] : 2, sr);
    this.fIn.set('bp', s.intake[1], s.intake[2], sr); this.fSt.set('bp', s.starter[0] * 1.6, 1.2, sr);
    for (const f of [this.fLp, this.fR1, this.fR2, this.fHp, this.fMech, this.fKnock, this.fIn, this.fSt]) f.reset();
    this.pipe[0].fill(0); this.pipe[1].fill(0); this.pl[0] = this.pl[1] = 0; this.dz = 0;
    this.pd = s.pipe.map((p) => Math.max(1, Math.min(PIPE - 1, Math.round(p[0] * 0.001 * sr))));
    this.jit.fill(1);
  }
  rnd() { let x = this.seed; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.seed = x; return (x >>> 0) / 2147483648 - 1; }   // -1..1
  newCycle() {
    const s = this.spec, n = this.n, rpmN = this.rpm / s.red;
    const over = this.load < 0.06 && this.rpm > s.idle * 2.2 ? 1 : 0;   // overrun
    const lumpy = s.rough * (1.6 - 1.1 * Math.min(1, rpmN * 1.4)) * (1.2 - 0.6 * this.load);   // idle is lumpier than full song
    for (let c = 0; c < n; c++) {
      let j = s.amp[c] * (1 + lumpy * this.rnd());
      const r = (this.rnd() + 1) * 0.5;
      if (over) j = r < s.pops ? 2.4 : j;
      else if (r < s.misfire * (1 - Math.min(1, rpmN * 2))) j *= 0.25;
      this.jit[c] = j;
    }
  }
  render(L, R, N) {
    const s = this.spec, T = this.t, sr = this.sr, isr = 1 / sr;
    if (!s) { if (this.pending) this.apply(this.pending); return; }
    const gT = this.pending ? 0 : T[0];
    if (gT < 1e-4 && this.gain < 1e-4) { this.gain = 0; if (this.pending) this.apply(this.pending); this.rpm = T[1] || this.rpm; return; }
    // block-rate smoothing with per-sample ramps
    const k = 1 - Math.exp(-N * isr / 0.025), kg = 1 - Math.exp(-N * isr / (this.pending ? 0.012 : 0.05));
    const g1 = this.gain + (gT - this.gain) * kg, dG = (g1 - this.gain) / N;
    const rpm1 = this.rpm + (Math.max(60, T[1]) - this.rpm) * k, dRpm = (rpm1 - this.rpm) / N;
    this.load += (T[2] - this.load) * k; this.fire += (T[5] - this.fire) * k; this.crank += (T[6] - this.crank) * k;
    this.pan += (T[3] - this.pan) * k; this.lpHz += (T[4] - this.lpHz) * k; this.wHz += (T[7] - this.wHz) * k; this.wG += (T[8] - this.wG) * k;
    const load = this.load, fire = this.fire, crank = this.crank, rpmN = Math.min(1.1, rpm1 / s.red);
    this.fLp.set('lp', s.lp[0] + s.lp[1] * rpmN + s.lp[2] * load, 0.8, sr);
    const amp = (s.idleAmt * (1 - 0.55 * Math.min(1, rpmN)) * (1 - load) + load) * (0.7 + 0.5 * rpmN) * fire;   // quiet on the overrun
    const mechG = s.mech[0] * (0.7 + 0.6 * rpmN + 0.3 * load) * Math.max(fire, crank * 0.5);
    const knockG = s.knock ? s.knock[0] * (0.55 + 0.45 * load) * (1.25 - 0.7 * rpmN) * fire : 0;
    const inG = s.intake[0] * (0.05 + load * load) * (0.4 + rpmN) * fire;
    const fanG = s.fan ? s.fan[0] * rpmN * rpmN * Math.max(fire, crank) : 0, fanO = s.fan ? s.fan[1] : 0;
    const stG = s.starter[1] * crank, stHz = s.starter[0];
    const wG = this.wG, wHz = this.wHz;
    const pwBase = s.pw * (1 - 0.3 * load), pt = s.pt * 0.001, exN = s.exNoise, dr = s.drive, idr = 1 / dr;
    const r1 = s.res[0][2], r2 = s.res[1][2], nb = s.pipe.length;
    const fb0 = s.pipe[0][1], da0 = s.pipe[0][2], fb1 = nb > 1 ? s.pipe[1][1] : 0, da1 = nb > 1 ? s.pipe[1][2] : 0;
    const d0 = this.pd[0], d1 = nb > 1 ? this.pd[1] : 1, b0 = this.pipe[0], b1 = this.pipe[1];
    const off = s.off, rd = s.rd, bank = s.bank, tap = s.tap, jit = this.jit, n = this.n;
    const A = 0.07, iA = 1 / A, i1A = 1 / (1 - A);
    const aLp = 1 - Math.exp(-TAU * Math.min(this.lpHz, sr * 0.45) * isr);
    const pan = Math.max(-1, Math.min(1, this.pan)), gl = Math.cos((pan + 1) * Math.PI / 4) * 1.414, gr = Math.sin((pan + 1) * Math.PI / 4) * 1.414;
    const out = s.gain;
    let ph = this.ph, rpm = this.rpm, g = this.gain, pw = this.pw, pl0 = this.pl[0], pl1 = this.pl[1], dz = this.dz;
    for (let i = 0; i < N; i++) {
      rpm += dRpm; g += dG;
      const cf = rpm / 120;
      ph += cf * isr; if (ph >= 1) { ph -= 1; this.rpm = rpm; this.newCycle(); }
      let W = pwBase + pt * cf; if (W > 0.6) W = 0.6; const iW = 1 / W;
      const Wm = 0.0022 * cf, iWm = 1 / Wm;
      let e0 = 0, e1 = 0, mEnv = 0, iEnv = 0, kEnv = 0;
      for (let c = 0; c < n; c++) {
        let p = ph - off[c] - rd[c] * cf; p -= Math.floor(p);
        if (p < W) { const x = p * iW; let v; if (x < A) { const u = x * iA; v = u * (2 - u); } else { const u = (1 - x) * i1A; v = u * u * u; } if (bank[c]) e1 += v * jit[c]; else e0 += v * jit[c]; }
        if (p < Wm) { const u = 1 - p * iWm; mEnv += u * u * tap[c]; kEnv += u * jit[c]; }
        else { const q = p - 0.36; if (q >= 0 && q < Wm) { const u = 1 - q * iWm; mEnv += u * u * tap[c] * 0.7; } }
        const q = p - 0.5; if (q >= 0 && q < 0.25) { const t = q * 4; iEnv += 4 * t * (1 - t); }
      }
      const n1 = this.rnd(), n2 = this.rnd();
      // exhaust: pulse (plus gas noise riding on it) into a damped comb per bank
      let x0 = e0 * (1 + exN * n1) * amp;
      let dl = b0[(pw - d0) & (PIPE - 1)]; pl0 += da0 * (dl - pl0); x0 += fb0 * pl0; b0[pw] = x0;
      let sum = x0;
      if (nb > 1) { let x1 = e1 * (1 + exN * n2) * amp; dl = b1[(pw - d1) & (PIPE - 1)]; pl1 += da1 * (dl - pl1); x1 += fb1 * pl1; b1[pw] = x1; sum += x1; }
      pw = (pw + 1) & (PIPE - 1);
      let v = sum * dr; v = v / (1 + (v < 0 ? -v : v)) * idr;
      let y = this.fHp.run(this.fLp.run(v) + r1 * this.fR1.run(v) + r2 * this.fR2.run(v));
      if (mechG > 0) y += this.fMech.run(n2 * mEnv) * mechG;
      if (knockG > 0) y += this.fKnock.run(n1 * kEnv) * knockG;
      y += this.fIn.run(n1 * iEnv) * inG;
      if (fanG > 0) { this.fanPh += rpm * (1 / 60) * fanO * isr; if (this.fanPh > 1) this.fanPh -= 1; y += (Math.sin(TAU * this.fanPh) * (0.55 + 0.45 * n2) + 0.5 * n1) * fanG; }
      if (stG > 0.0005) {   // starter: a whining motor that slows on each compression stroke
        const hz = stHz * (rpm / 220) * (1 - 0.1 * iEnv); this.stPh += hz * isr; if (this.stPh > 1) this.stPh -= 1;
        y += this.fSt.run((this.stPh * 2 - 1) * (0.7 + 0.3 * n1) + 0.6 * n2) * stG * (0.75 + 0.25 * iEnv);
      }
      if (wG > 0.0005) { this.wPh += wHz * isr; if (this.wPh > 1) this.wPh -= 1; this.w2 += wHz * 2.03 * isr; if (this.w2 > 1) this.w2 -= 1; y += (Math.sin(TAU * this.wPh) + 0.35 * Math.sin(TAU * this.w2)) * wG; }
      dz += aLp * (y * out * g - dz);
      L[i] += dz * gl; R[i] += dz * gr;
    }
    this.ph = ph; this.rpm = rpm; this.gain = g; this.pw = pw; this.pl[0] = pl0; this.pl[1] = pl1; this.dz = Math.abs(dz) < 1e-20 ? 0 : dz;
  }
}

export class EngineBank {
  constructor(sr, slots = 6) { this.sr = sr; this.v = []; for (let i = 0; i < slots; i++) this.v.push(new EngineVoice(sr)); }
  message(m) {
    if (m.spec !== undefined) { const v = this.v[m.slot]; if (v) v.setSpec(m.spec); return; }
    if (m.p) for (let i = 0; i < this.v.length; i++) for (let k = 0; k < SLOT_FLOATS; k++) this.v[i].t[k] = m.p[i * SLOT_FLOATS + k];
  }
  render(L, R, N) {   // adds into L and R, then soft-limits
    for (const v of this.v) v.render(L, R, N);
    for (let i = 0; i < N; i++) { let a = L[i]; L[i] = a / (1 + 0.6 * (a < 0 ? -a : a)); a = R[i]; R[i] = a / (1 + 0.6 * (a < 0 ? -a : a)); }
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
