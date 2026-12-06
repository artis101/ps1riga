// Rīga 1994: character animation, all procedural.
//
//   import { CharacterAnimator } from './animator.js';
//   const anim = new CharacterAnimator(character);          // character from createCharacter()
//   anim.play('walk');                                       // idle | walk | run | flee | dodge | fall | down | getup | sit | drive | enter | exit
//   anim.update(dt, { speed: 1.4 });                         // every frame; speed in m/s drives the step phase, so feet do not slide
//
// How it works (and why): there are no stored animation clips. Each state is a small function of time and
// phase that writes a pose description (hip position, spine and head angles, arm angles, foot targets);
// feet and hands are then placed with an analytic two-bone IK, and states cross-fade by quaternion blend.
// Because the pose is computed from the rig's own bone lengths, one set of functions fits every body the
// generator can make: stride follows leg length, a heavy man rolls, an old woman shuffles, a coat tail
// follows the thighs. Nothing is authored outside this file, nothing has to be retargeted, and a figure costs
// about 20 quaternions per frame. Movement is smooth (no vertex snapping, no stepped frames).
import * as THREE from 'three';
import { B } from './character.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const _a = Q(), _b = Q(), _c = Q(), _m = new THREE.Matrix4();
const _d = V(), _p = V(), _k = V(), _e = V(), _x = V(), _y = V(), _z = V(), _H = V(), _T = V(), _pole = V(), _v = V();

// q = Ry(yaw) * Rx(pitch) * Rz(roll). +pitch tips the top backwards (+Z), +yaw turns left, +roll leans to +X... see README
function eul(out, p, yw, r) {
  out.set(0, Math.sin(yw / 2), 0, Math.cos(yw / 2));
  if (p) { _a.set(Math.sin(p / 2), 0, 0, Math.cos(p / 2)); out.multiply(_a); }
  if (r) { _a.set(0, 0, Math.sin(r / 2), Math.cos(r / 2)); out.multiply(_a); }
  return out;
}
// limb = Rx(pitch) * Rz(side * abduct) * Ry(side * twist): a hanging limb swung forward (+pitch), out (+abduct), turned in (+twist)
function limb(out, p, a, t, side) {
  out.set(Math.sin(p / 2), 0, 0, Math.cos(p / 2));
  if (a) { _a.set(0, 0, Math.sin(side * a / 2), Math.cos(side * a / 2)); out.multiply(_a); }
  if (t) { _a.set(0, Math.sin(side * t / 2), 0, Math.cos(side * t / 2)); out.multiply(_a); }
  return out;
}
// Two-bone IK. Hp: root joint, Tp: target, pole: the way the middle joint points. Writes world quaternions qa, qb.
function ik2(Hp, Tp, pole, l1, l2, flip, qa, qb) {
  _d.subVectors(Tp, Hp); let dist = _d.length();
  if (dist < 1e-5) { _d.set(0, -1, 0); dist = 1e-5; } else _d.divideScalar(dist);
  dist = clamp(dist, Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.9995);
  const ca = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1), sa = Math.sqrt(1 - ca * ca);
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_p.lengthSq() < 1e-6) { _p.set(0, 0.3, -1).addScaledVector(_d, -(_d.y * 0.3 - _d.z)); }
  _p.normalize();
  _k.copy(Hp).addScaledVector(_d, l1 * ca).addScaledVector(_p, l1 * sa);
  _e.copy(Hp).addScaledVector(_d, dist);
  _x.crossVectors(_d, _p); if (flip) _x.negate();
  _y.subVectors(Hp, _k).normalize(); _z.crossVectors(_x, _y); qa.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  _y.subVectors(_k, _e).normalize(); _z.crossVectors(_x, _y); qb.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

const newSpec = () => ({
  h: { x: 0, y: 0, z: 0, p: 0, yw: 0, r: 0 }, sp: { p: 0, yw: 0, r: 0 }, ch: { p: 0, yw: 0, r: 0 }, nk: { p: 0, yw: 0, r: 0 }, hd: { p: 0, yw: 0, r: 0 },
  arm: [0, 1].map(() => ({ p: 0, a: 0, t: 0, e: 0, w: 0, ik: 0, x: 0, y: 0, z: 0 })),
  leg: [0, 1].map(() => ({ ik: 1, x: 0, y: 0, z: 0, fp: 0, fyaw: 0, kn: 0, p: 0, a: 0, t: 0, k: 0, f: 0 })),
  sh: { sx: 1, sz: 1, x: 0, z: 0 },
});

// ---------------------------------------------------------------- key poses for the few one-shot actions
// Compact: h [x, y, z, pitch, yaw, roll] (x, z in body heights, y in standing hip heights), sp / ch / nk / hd [pitch, yaw, roll],
// aL / aR [pitch, abduct, twist, elbow], lL / lR [thigh pitch, abduct, knee, foot], sh [sx, sz]. Missing = standing.
const CLIPS = {
  // hit from the front by a car: swept off the feet, thrown onto the back
  fall: [
    { t: 0 },
    { t: 0.14, h: [0, 1.12, 0, 0.5, 0, 0.05], sp: [0.25, 0, 0], hd: [-0.45, 0, 0], aL: [1.3, 0.5, 0, 0.3], aR: [1.1, 0.7, 0, 0.5], lL: [0.7, 0.15, 0.35, 0.3], lR: [0.5, 0.1, 0.2, 0.2] },
    { t: 0.36, h: [0, 0.95, 0, 1.2, 0.1, 0.1], sp: [0.1, 0, 0], hd: [-0.3, 0, 0], aL: [2.5, 0.8, 0, 0.5], aR: [2.1, 1.0, 0, 0.7], lL: [0.95, 0.25, 0.7, 0.4], lR: [0.45, 0.2, 1.1, 0.5], sh: [1.2, 2] },
    { t: 0.58, h: [0, 0.15, 0, 1.66, 0, 0], sp: [-0.12, 0, 0], hd: [0.2, 0, 0], aL: [0.5, 1.2, 0, 0.6], aR: [0.4, 1.3, 0, 0.5], lL: [0.5, 0.2, 0.3, 0.3], lR: [0.3, 0.2, 0.7, 0.4], sh: [1.35, 3] },
    { t: 0.85, h: [0, 0.13, 0, 1.5708, 0, 0], sp: [0, 0, 0], hd: [0.05, 0.3, 0], aL: [0.05, 1.25, 0, 0.5], aR: [0.02, 0.8, 0.3, 0.9], lL: [0.55, 0.12, 1.05, 0.5], lR: [0.03, 0.16, 0.06, 0.6], sh: [1.35, 3] },
  ],
  getup: [
    { t: 0, h: [0, 0.13, 0, 1.5708, 0, 0], hd: [0.05, 0.3, 0], aL: [0.05, 1.25, 0, 0.5], aR: [0.02, 0.8, 0.3, 0.9], lL: [0.55, 0.12, 1.05, 0.5], lR: [0.03, 0.16, 0.06, 0.6], sh: [1.35, 3] },
    { t: 0.5, h: [0, 0.15, 0.05, 0.75, 0, 0], sp: [-0.3, 0, 0], hd: [-0.3, 0, 0], aL: [-0.75, 0.35, 0, 0.25], aR: [-0.7, 0.4, 0, 0.3], lL: [1.2, 0.15, 1.0, 0.3], lR: [0.9, 0.15, 0.5, 0.3], sh: [1.3, 2.2] },
    { t: 1.0, h: [0, 0.5, 0.02, -0.55, 0, 0], sp: [-0.25, 0, 0], hd: [0.35, 0, 0], aL: [0.9, 0.2, 0, 0.5], aR: [0.7, 0.25, 0, 0.4], lL: [2.15, 0.2, 2.3, -0.2], lR: [2.05, 0.2, 2.2, -0.2], sh: [1.15, 1.2] },
    { t: 1.45, h: [0, 0.84, 0, -0.32, 0, 0], sp: [-0.12, 0, 0], hd: [0.2, 0, 0], aL: [0.3, 0.2, 0, 0.5], aR: [0.25, 0.2, 0, 0.4], lL: [0.95, 0.1, 1.1, -0.1], lR: [0.85, 0.1, 1.0, -0.1] },
    { t: 1.85 },
  ],
  // getting into a car through a door straight ahead (0.9 m to the sill); par.side = 1 turns left to sit (driver, left-hand drive)
  enter: [
    { t: 0 },
    { t: 0.3, h: [0, 1, -0.02, -0.14, 0, 0], aR: [1.05, 0.1, 0, 0.35], hd: [0.1, 0, 0] },
    { t: 0.55, h: [0, 0.98, 0.03, -0.05, -0.15, 0], aR: [0.7, 0.45, 0, 0.95], lL: [0.5, 0.05, 0.7, 0] },
    { t: 0.9, h: [0, 0.8, -0.26, -0.5, 0.9, 0], sp: [-0.2, 0, 0], hd: [0.3, 0, 0], aL: [0.9, 0.2, 0, 0.6], aR: [0.4, 0.3, 0, 0.7], lL: [1.35, 0.1, 1.1, 0], lR: [0.2, 0.05, 0.5, 0], sh: [0.9, 0.9] },
    { t: 1.3, h: [0, 0.56, -0.36, 0.22, 1.5708, 0], sp: [-0.05, 0, 0], aL: [0.95, 0.15, 0.2, 0.75], aR: [0.95, 0.15, 0.2, 0.75], lL: [1.2, 0.08, 0.95, -0.2], lR: [1.2, 0.08, 0.8, -0.2], sh: [0.6, 0.6] },
  ],
};
function unpack(K, st) {
  const g = (a, i, d = 0) => (a && a[i] !== undefined ? a[i] : d);
  return { t: K.t, h: [g(K.h, 0), g(K.h, 1, 1), g(K.h, 2), g(K.h, 3), g(K.h, 4), g(K.h, 5)], sp: K.sp || [0, 0, 0], ch: K.ch || [0, 0, 0], nk: K.nk || [0, 0, 0], hd: K.hd || [0, 0, 0],
    aL: K.aL || [0.03, st, 0, 0.15], aR: K.aR || [0.03, st, 0, 0.15], lL: K.lL || [0, 0.02, 0, 0], lR: K.lR || [0, 0.02, 0, 0], sh: K.sh || [1, 1] };
}

// ---------------------------------------------------------------- the animator
export class CharacterAnimator {
  constructor(character, o = {}) {
    this.ch = character; this.bones = character.userData.rig.bones;
    this.q = this.bones.map(() => Q()); this.from = this.bones.map(() => Q()); this.out = this.bones.map(() => Q());
    this.hip = V(); this.hipFrom = V(); this.sh = [1, 1, 0, 0]; this.shFrom = [1, 1, 0, 0];
    this.S = newSpec(); this.state = ''; this.time = 0; this.par = {}; this.fade = 1; this.fadeDur = 0.2;
    this.seed = o.seed ?? Math.random() * 100; this.phase = (this.seed * 0.37) % 1; this.gait = 0; this.gh = 0; this.look = 0; this.done = false; this.dist = 0;
    this.play(o.state || 'idle', { fade: 0 }); this.update(0);
  }
  get rig() { return this.ch.userData.rig; }
  // style numbers derived from the body: this is what makes each build move differently
  style() {
    const r = this.rig; if (this._sr === r) return this._st; this._sr = r;
    const f = r.sex === 'f', wp = Math.max(0, r.weight), old = clamp((r.age - 0.55) * 2.2, 0, 1), mu = r.muscle;
    return (this._st = {
      width: (0.044 + 0.03 * wp + (f ? -0.014 : 0) + 0.012 * mu + 0.008 * old) * r.H, sway: (0.012 + 0.016 * wp + 0.006 * old) * r.H / 1.75,
      yaw: (f ? 0.15 : 0.09) * (1 - 0.4 * old), roll: (f ? 0.075 : 0.04) + 0.025 * wp, stoop: 0.3 * old, stride: (1 - 0.24 * old - 0.07 * wp) * (r.skirt && r.long ? 0.9 : 1),
      arm: (1 + 0.25 * mu) * (1 - 0.35 * old), swagger: clamp((mu - 0.5) * 2, 0, 1) * (f ? 0 : 1), toe: (f ? 0.06 : 0.14) + 0.08 * wp, armOut: r.armRest + 0.05 * clamp((mu - 0.5) * 2, 0, 1),
      shuffle: old, bounce: f ? 1.1 : 1,
    });
  }
  // play(state, params). params: fade (s), variant (idle: 'stand' | 'pockets' | 'cold' | 'smoke'), side, seat, speed
  play(state, par = {}) {
    if (state === this.state && !par.restart) { Object.assign(this.par, par); return this; }
    for (let i = 0; i < this.q.length; i++) this.from[i].copy(this.out[i]);
    this.hipFrom.copy(this.hip); this.shFrom = this.sh.slice();
    this.fadeDur = par.fade ?? ({ fall: 0.06, down: 0.1, getup: 0.1, enter: 0.15, exit: 0.1, dodge: 0.1, flee: 0.15 }[state] ?? 0.22); this.fade = this.fadeDur > 0 ? 0 : 1;
    this.state = state; this.par = { ...par }; this.time = 0; this.done = false;
    return this;
  }
  stand(S) {
    const r = this.rig, st = this.style();
    S.h.x = 0; S.h.y = r.hipY; S.h.z = 0; S.h.p = 0; S.h.yw = 0; S.h.r = 0;
    for (const k of ['sp', 'ch', 'nk', 'hd']) { S[k].p = 0; S[k].yw = 0; S[k].r = 0; }
    S.sp.p = -st.stoop * 0.55; S.ch.p = -st.stoop * 0.45; S.nk.p = st.stoop * 0.5; S.hd.p = st.stoop * 0.25;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, a = S.arm[i], l = S.leg[i];
      a.p = 0.03 + st.stoop * 0.5; a.a = st.armOut; a.t = 0; a.e = 0.16 + st.swagger * 0.12; a.w = 0; a.ik = 0;
      l.ik = 1; l.x = s * st.width; l.y = 0; l.z = 0; l.fp = 0; l.fyaw = -s * st.toe; l.kn = 0; l.p = 0; l.a = 0; l.t = 0; l.k = 0; l.f = 0;
    }
    S.sh.sx = 1; S.sh.sz = 1; S.sh.x = 0; S.sh.z = 0;
  }
  clip(name, t, S, o = {}) {
    const r = this.rig, key = name + (this._sr ? '' : '');
    if (!this._clips || this._clipRig !== r) { this._clips = {}; this._clipRig = r; }
    const K = this._clips[key] || (this._clips[key] = CLIPS[name].map((k) => unpack(k, this.style().armOut)));
    let i = 0; while (i < K.length - 2 && t > K[i + 1].t) i++;
    const A = K[i], C = K[i + 1], u = smooth((t - A.t) / (C.t - A.t)), m = (k, j) => lerp(A[k][j], C[k][j], u), sd = o.side ?? 1;
    S.h.x = m('h', 0) * r.H; S.h.y = m('h', 1) * r.hipY; S.h.z = m('h', 2) * r.H; S.h.p = m('h', 3); S.h.yw = m('h', 4) * sd; S.h.r = m('h', 5);
    for (const k of ['sp', 'ch', 'nk', 'hd']) { S[k].p = m(k, 0); S[k].yw = m(k, 1); S[k].r = m(k, 2); }
    for (let j = 0; j < 2; j++) {
      const a = S.arm[j], l = S.leg[j], ak = j ? 'aR' : 'aL', lk = j ? 'lR' : 'lL';
      a.p = m(ak, 0); a.a = m(ak, 1); a.t = m(ak, 2); a.e = m(ak, 3); a.ik = 0;
      l.ik = 0; l.p = m(lk, 0); l.a = m(lk, 1); l.k = m(lk, 2); l.f = m(lk, 3); l.t = 0;
    }
    S.sh.sx = m('sh', 0); S.sh.sz = m('sh', 1);
    return t >= K[K.length - 1].t;
  }

  // ---- walking and running: one function, blended by speed
  locomotion(S, dt, ctx, mode) {
    const r = this.rig, st = this.style(), L = r.thigh + r.shin;
    const v = Math.abs(ctx.speed ?? this.par.speed ?? (mode === 'walk' ? 1.3 : 4.5));
    const want = mode === 'walk' ? smooth((v - 2.3) / 0.9) : 1;
    this.gait += (want - this.gait) * Math.min(1, dt * 7); const g = this.gait;
    const Fr = v / Math.sqrt(9.81 * r.hipY);
    const stride = Math.max(0.3, lerp(r.hipY * (0.74 + 1.62 * Fr) * st.stride, r.hipY * (1.0 + 1.22 * Fr) * (0.8 + 0.2 * st.stride), g));
    this.phase = (this.phase + v * dt / stride) % 1; const ph = this.phase;
    const amp = clamp(v / 0.6, 0, 1), duty = lerp(0.62, 0.36, g), a = duty * stride / 2 * amp;
    const c2 = Math.cos(TAU * ph), s2 = Math.sin(TAU * ph);
    S.h.yw = -st.yaw * c2 * amp * (1 + 0.5 * g); S.h.r = -st.roll * s2 * amp * (1 - 0.5 * g); S.h.x = -st.sway * s2 * amp * (1 - 0.6 * g);
    const lean = lerp(0.02 + 0.022 * v, 0.14 + 0.022 * v, g) * amp + (mode === 'flee' ? 0.08 : 0) + (mode === 'dodge' ? 0.2 : 0);
    S.h.p = -lean * 0.6 - st.stoop * 0.1; S.sp.p += -lean * 0.3; S.ch.p += -lean * 0.2; S.nk.p += lean * 0.5;
    S.sp.r = st.roll * s2 * amp * 0.6; S.sp.yw = st.yaw * c2 * amp * 0.9; S.ch.yw = (st.yaw * 0.9 + 0.06 + 0.1 * st.swagger + 0.12 * g) * c2 * amp; S.ch.r = st.swagger * 0.05 * s2 * amp;
    S.nk.yw = -(S.h.yw + S.sp.yw + S.ch.yw) * 0.9;
    let hipMax = 0;
    const toeOff = lerp(0.62, 1.0, g) * (1 - 0.5 * st.shuffle), strike = lerp(0.3, 0.12, g) * (1 - 0.6 * st.shuffle), clear = lerp(0.045 * (1 - 0.6 * st.shuffle), 0.3, g) * L * amp;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, l = S.leg[i], p = (ph + (i ? 0.5 : 0)) % 1;
      let z, y = 0, fp;
      if (p < duty) {                                                 // stance: the foot stays on the ground, the body passes over it
        const u = p / duty; z = lerp(-a, a, u);
        fp = u < 0.14 ? -strike * (1 - u / 0.14) : u > 0.5 ? toeOff * smooth((u - 0.5) / 0.5) : 0;
        y = fp > 0 ? r.footLen * 0.55 * Math.sin(fp) : -fp * r.footLen * 0.2;
      } else {                                                        // swing
        const u = (p - duty) / (1 - duty), e = u - Math.sin(TAU * u) / TAU * 0.5;
        z = lerp(a, -a, e) - Math.sin(Math.PI * u) * 0.04 * L * g;
        fp = lerp(toeOff, -strike, smooth(u * 1.25));
        y = r.footLen * 0.55 * Math.sin(Math.max(fp, 0)) * (1 - u) + clear * Math.sin(Math.PI * Math.pow(u, lerp(1, 0.62, g))) + strike * r.footLen * 0.2 * u;
      }
      l.ik = 1; l.x = s * st.width * (1 - 0.35 * g) + S.h.x * 0.3; l.y = y * amp; l.z = z; l.fp = fp * amp; l.fyaw = -s * st.toe * (1 - 0.6 * g); l.kn = s * 0.04;
    }
    // ground under each foot (optional): kerbs, steps, slopes
    let gl = 0;
    if (ctx.ground) {
      const g0 = ctx.ground(S.leg[0].x, S.leg[0].z), g1 = ctx.ground(S.leg[1].x, S.leg[1].z); gl = Math.min(g0, g1) * 0.65 + Math.max(g0, g1) * 0.35;
      for (let i = 0; i < 2; i++) { const l = S.leg[i], gy = i ? g1 : g0, near = 1 - clamp(l.y / 0.08, 0, 1), fl = r.footLen; l.y += gy; if (near > 0) l.fp += near * clamp(Math.atan2(ctx.ground(l.x, l.z + fl * 0.3) - ctx.ground(l.x, l.z - fl * 0.7), fl), -0.5, 0.5); }
    }
    this.gh += (gl - this.gh) * Math.min(1, dt * 9);
    hipMax = r.hipY + this.gh - (0.008 + 0.05 * g) * L;               // as high as both legs can reach, a little flexed
    for (let i = 0; i < 2; i++) { const l = S.leg[i], dx = l.x - (i ? 1 : -1) * r.hipX - S.h.x; hipMax = Math.min(hipMax, r.ankleY + l.y + Math.sqrt(Math.max(0.01, (L * 0.992) ** 2 - l.z * l.z - dx * dx))); }
    S.h.y = hipMax - 0.03 * L * g * amp * st.bounce * (1 + Math.cos(2 * TAU * (ph - duty / 2)));   // running: lowest in mid-stance, highest in flight
    // arms: opposite the legs; carried things keep an arm quiet
    const aw = lerp(0.1 + 0.2 * Math.min(v, 2), 0.8, g) * st.arm * amp;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, ar = S.arm[i], c = (i ? 1 : -1) * Math.cos(TAU * ph - 0.25), q = r.carry[i] ? 0.25 : 1;
      ar.p = lean * 0.5 + aw * c * q + st.stoop * 0.4; ar.a = st.armOut + st.swagger * 0.08 + g * 0.06;
      ar.e = lerp(0.2 + 0.28 * Math.max(0, c) * q + st.swagger * 0.15, 1.45 + 0.35 * c, g * (r.carry[i] ? 0.2 : 1)); ar.t = g * 0.25 * (r.carry[i] ? 0 : 1);
      if (mode === 'flee' && !r.carry[i]) { const w = Math.sin(this.time * 9 + i * 2.1); ar.p = 2.3 + 0.25 * w; ar.a = 0.5 + 0.12 * w; ar.e = 1.25 + 0.2 * w; ar.t = 0.5; }   // hands up round the head
      void s;
    }
    if (mode === 'flee') { S.hd.p += -0.1; S.nk.yw += Math.sin(this.time * 2.2 + this.seed) > 0.75 ? 0.7 : 0; }
  }
  idle(S, dt, ctx) {
    const r = this.rig, st = this.style(), t = this.time + this.seed * 10, v = this.par.variant || 'stand';
    const br = Math.sin(t * 1.5), sw = Math.sin(t * 0.33) + 0.5 * Math.sin(t * 0.13 + 1);
    S.h.x = sw * 0.016 * r.H / 1.75; S.h.r = -sw * 0.02; S.sp.r = sw * 0.015; S.h.y = r.hipY - 0.008 * r.H; S.ch.p += -0.012 * br - 0.02; S.nk.p += 0.01 * br;
    const lookN = Math.sin(t * 0.21 + 2) * Math.sin(t * 0.083); this.look += ((ctx.look ?? this.par.look ?? lookN * 0.5) - this.look) * Math.min(1, dt * 4);
    S.nk.yw = this.look * 0.45; S.hd.yw = this.look * 0.55; S.ch.yw = this.look * 0.12;
    S.leg[0].z = 0.03 * r.H * 0.5; S.leg[1].z = -0.03 * r.H * 0.5;
    for (let i = 0; i < 2; i++) { S.arm[i].p += 0.01 * br; S.arm[i].a += 0.006 * br; }
    if (v === 'pockets') for (let i = 0; i < 2; i++) { const a = S.arm[i]; if (r.carry[i]) continue; a.p = -0.28; a.a = st.armOut + 0.16; a.e = 0.95; a.t = 0.75; S.ch.p += -0.02; }
    else if (v === 'cold') {
      const b = Math.abs(Math.sin(t * 3.1)) * 0.012 * r.H; S.h.y -= b; S.ch.p += -0.08; S.nk.p += 0.1; S.hd.p += -0.06;
      for (let i = 0; i < 2; i++) { const a = S.arm[i]; if (r.carry[i]) continue; a.p = 0.62 + i * 0.1; a.a = 0.02; a.e = 1.9 - i * 0.12; a.t = 1.15; }
      S.leg[0].y = Math.max(0, Math.sin(t * 3.1)) * 0.03; S.leg[1].y = Math.max(0, -Math.sin(t * 3.1)) * 0.03;
    } else if (v === 'smoke' && !r.carry[1]) {
      const c = (t % 7) / 7, up = smooth(c / 0.12) * (1 - smooth((c - 0.3) / 0.12)), a = S.arm[1];
      a.p = lerp(0.2, 1.05, up); a.e = lerp(0.6, 2.35, up); a.t = lerp(0.3, 0.75, up); a.a = st.armOut + 0.1 * up; S.hd.p += 0.06 * up;
      if (!r.carry[0]) { const b = S.arm[0]; b.p = -0.28; b.a = st.armOut + 0.16; b.e = 0.95; b.t = 0.75; }
    }
  }
  sit(S, dt, ctx, drive) {
    const r = this.rig, seat = this.par.seat ?? 0.5, steer = clamp(ctx.steer ?? this.par.steer ?? 0, -1, 1), br = Math.sin(this.time * 1.4 + this.seed);
    S.h.y = seat; S.h.z = 0; S.h.p = 0.26; S.sp.p = -0.08; S.ch.p = -0.06 + 0.008 * br; S.nk.p = -0.1; S.hd.yw = steer * 0.35; S.ch.r = -steer * 0.05;
    const floor = Math.max(0.05, seat - 0.3 * r.H / 1.75);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, l = S.leg[i], a = S.arm[i];
      l.ik = 1; l.x = s * (r.hipX + 0.03); l.y = floor; l.z = -(r.thigh * 0.98 + r.shin * (i ? 0.62 : 0.5)); l.fp = -0.25; l.fyaw = -s * 0.1; l.kn = s * 0.12;
      if (drive) { const ang = s * 1.0 + steer * 1.5, R = 0.18, cy = seat + 0.32 * r.H / 1.75, cz = -(r.upper + r.fore) * 0.74; a.ik = 1; a.x = Math.sin(ang) * R; a.y = cy + Math.cos(ang) * R * 0.9; a.z = cz - Math.cos(ang) * R * 0.42; }
      else { a.p = 0.75; a.a = 0.1; a.e = 0.75; a.t = 0.4; }
    }
    S.sh.sx = 0.6; S.sh.sz = 0.6;
  }

  update(dt, ctx = {}) {
    const S = this.S, r = this.rig, st = this.style(); this.time += dt;
    this.stand(S);
    switch (this.state) {
      case 'walk': case 'run': case 'flee': case 'dodge': this.locomotion(S, dt, ctx, this.state); break;
      case 'fall': if (this.clip('fall', this.time, S)) { this.done = true; } break;
      case 'down': this.clip('fall', 9, S); S.ch.p += 0.01 * Math.sin(this.time * 1.8); this.done = true; break;
      case 'getup': this.done = this.clip('getup', this.time * (this.par.rate ?? 1), S); break;
      case 'enter': this.done = this.clip('enter', this.time * (this.par.rate ?? 1), S, this.par); break;
      case 'exit': { const tt = this.time * (this.par.rate ?? 1.15); this.clip('enter', Math.max(0, 1.3 - tt), S, this.par); this.done = tt >= 1.3; break; }
      case 'sit': this.sit(S, dt, ctx, false); break;
      case 'drive': this.sit(S, dt, ctx, true); break;
      default: this.idle(S, dt, ctx);
    }
    this.solve(S);
    // cross-fade from the pose the previous state left
    let k = 1; if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / this.fadeDur); k = smooth(this.fade); }
    const bones = this.bones;
    for (let i = 0; i < bones.length; i++) { const o = this.out[i]; if (k < 1) o.copy(this.from[i]).slerp(this.q[i], k); else o.copy(this.q[i]); bones[i].quaternion.copy(o); }
    if (k < 1) this.hip.lerpVectors(this.hipFrom, _v.set(S.h.x, S.h.y, S.h.z), k); else this.hip.set(S.h.x, S.h.y, S.h.z);
    bones[B.hips].position.copy(this.hip);
    const sh = this.sh, tg = [S.sh.sx, S.sh.sz, S.h.x + S.sh.x, S.h.z + S.sh.z]; for (let i = 0; i < 4; i++) sh[i] = k < 1 ? lerp(this.shFrom[i], tg[i], k) : tg[i];
    bones[B.shadow].scale.set(sh[0], 1, sh[1]); bones[B.shadow].position.set(sh[2], this.gh, sh[3]);
    void st; return this;
  }
  // pose description -> local bone quaternions
  solve(S) {
    const r = this.rig, q = this.q, RL = r.restLocal;
    eul(q[B.hips], S.h.p, S.h.yw, S.h.r); eul(q[B.spine], S.sp.p, S.sp.yw, S.sp.r); eul(q[B.chest], S.ch.p, S.ch.yw, S.ch.r); eul(q[B.neck], S.nk.p, S.nk.yw, S.nk.r); eul(q[B.head], S.hd.p, S.hd.yw, S.hd.r);
    q[B.root].identity(); q[B.shadow].identity();
    const hw = q[B.hips];
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, l = S.leg[i], bT = i ? B.thighR : B.thighL, bS = bT + 1, bF = bT + 2;
      if (l.ik) {
        _H.copy(RL[bT]).applyQuaternion(hw); _H.x += S.h.x; _H.y += S.h.y; _H.z += S.h.z;
        _T.set(l.x, r.ankleY + l.y, l.z); const ky = l.fyaw * 0.6 + l.kn; _pole.set(-Math.sin(ky), 0.22, -Math.cos(ky));
        ik2(_H, _T, _pole, r.thigh, r.shin, false, _b, _c);
        q[bT].copy(hw).invert().multiply(_b); q[bS].copy(_b).invert().multiply(_c);
        eul(q[bF], -l.fp, l.fyaw, 0); q[bF].premultiply(_c.invert());
      } else { limb(q[bT], l.p, l.a, l.t, s); q[bS].set(Math.sin(-l.k / 2), 0, 0, Math.cos(-l.k / 2)); q[bF].set(Math.sin(-l.f / 2), 0, 0, Math.cos(-l.f / 2)); }
    }
    // chest in character space, for the arms
    _b.copy(hw).multiply(q[B.spine]); _H.copy(RL[B.spine]).applyQuaternion(hw); _H.x += S.h.x; _H.y += S.h.y; _H.z += S.h.z;
    _v.copy(RL[B.chest]).applyQuaternion(_b); _H.add(_v); _b.multiply(q[B.chest]);             // _b = chest world rotation, _H = chest position
    const cw = this._cw || (this._cw = Q()), cp = this._cp || (this._cp = V()); cw.copy(_b); cp.copy(_H);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, a = S.arm[i], bA = i ? B.armR : B.armL, bFo = bA + 1, bH = bA + 2;
      if (a.ik) {
        _H.copy(RL[bA]).applyQuaternion(cw).add(cp); _T.set(a.x, a.y, a.z); _pole.set(s * 0.5, -0.8, 0.5);
        ik2(_H, _T, _pole, r.upper, r.fore, true, _b, _c);
        q[bA].copy(cw).invert().multiply(_b); q[bFo].copy(_b).invert().multiply(_c);
      } else { limb(q[bA], a.p, a.a, a.t, s); q[bFo].set(Math.sin(a.e / 2), 0, 0, Math.cos(a.e / 2)); }
      q[bH].set(Math.sin(a.w / 2), 0, 0, Math.cos(a.w / 2));
      // the rest pose has the arms turned out by rig.armBind (A-pose): take that turn back out
      const hb = s * r.armBind / 2; _a.set(0, 0, Math.sin(hb), Math.cos(hb)); _c.copy(_a).invert();
      q[bA].multiply(_c); q[bFo].premultiply(_a).multiply(_c); q[bH].premultiply(_a).multiply(_c);
    }
  }
}
