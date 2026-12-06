// Rīga 1994: character animation from Kimodo clips, with leg and hand IK on top.
//
//   import { CharacterAnimator } from './animator.js';
//   const anim = new CharacterAnimator(character);          // character from createCharacter()
//   anim.play('walk');                                       // idle | walk | run | flee | dodge | fall | down | getup | sit | drive | enter | exit
//   anim.play('walk', { gait: 'stagger' });                  // a family from FAMILIES, or play('drunk_stagger'): any clip in mocap.js
//   anim.update(dt, { speed: 1.4 });                         // every frame; speed in m/s sets the step rate, so feet do not slide
//
// Every motion is a clip generated with NVIDIA Kimodo (text to motion) and retargeted to the 19-bone rig
// (characters/kimodo/README.md); mocap-data.js holds them. Each state has a family of clips, each person gets their own
// take from their seed and their body (old people shuffle, heavy-set men swagger, a bag keeps an arm still), and people
// waiting move between the takes of their idle family. On top of the clip the legs are placed by two-bone IK: the clip
// says where each ankle goes as a share of leg length, so one clip fits every build, and the optional ground function
// lifts the feet onto kerbs and steps. Driving puts the hands on the wheel by IK. Clips cross-fade by quaternion blend.
import * as THREE from 'three';
import { B } from './character.js';
import { mocapClip, mocapFrame, MOCAP_NAMES } from './mocap.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const _a = Q(), _b = Q(), _c = Q(), _m = new THREE.Matrix4(), _y0 = new THREE.Vector3(0, 1, 0);
const _d = V(), _p = V(), _k = V(), _e = V(), _x = V(), _y = V(), _z = V(), _H = V(), _T = V(), _pole = V(), _v = V();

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

// ---------------------------------------------------------------- which clips play each state
// A family lists base clip names; every take of a base in mocap-data.js (name, name_2, name_3 ...) is a variant.
export const FAMILIES = {
  stand: ['idle_stand', 'idle_wait'], pockets: ['idle_pockets'], cold: ['idle_cold', 'idle_cold_hands'], smoke: ['idle_smoke', 'idle_smoke_tap'],
  argue: ['kiosk_argue', 'kiosk_shrug'],
  stroll: ['stroll', 'stroll_look', 'stroll_plain'], tired: ['walk_tired'], brisk: ['walk_brisk'], hips: ['walk_hips'], shuffle: ['pensioner_shuffle'], stagger: ['drunk_stagger'],
  swagger: ['bratok_swagger'], hunched: ['walk_cold'], carry: ['walk_carry'],
  jog: ['jog'], sprint: ['sprint'], flee: ['flee'], dodge: ['dodge'], fall: ['fall'], down: ['down'], getup: ['getup'],
  sit: ['sit'], drive: ['drive'], enter: ['car_enter'],
};
const takes = {};
export function familyClips(fam) {
  if (takes[fam]) return takes[fam];
  const bases = FAMILIES[fam] || [fam], re = new RegExp(`^(${bases.join('|')})(_\\d+)?$`);
  return (takes[fam] = MOCAP_NAMES.filter((n) => re.test(n)));
}
const FADE = { fall: 0.08, getup: 0.12, dodge: 0.1, enter: 0.15, exit: 0.12, flee: 0.15 };

// ---------------------------------------------------------------- the animator
export class CharacterAnimator {
  constructor(character, o = {}) {
    this.ch = character; this.bones = character.userData.rig.bones;
    this.q = this.bones.map(() => Q()); this.from = this.bones.map(() => Q()); this.out = this.bones.map(() => Q());
    this.hip = V(); this.hipFrom = V(); this.sh = [1, 1, 0, 0]; this.shFrom = [1, 1, 0, 0]; this.travel = V();
    this.S = { h: V(), sh: [1, 1, 0, 0] }; this.F = mocapFrame(); this.Fend = mocapFrame();
    this.state = ''; this.time = 0; this.par = {}; this.fade = 1; this.fadeDur = 0.2; this.done = false;
    this.seed = o.seed ?? Math.random() * 100; this.rnd = ((Math.floor(this.seed * 7919) >>> 0) % 9973) / 9973;
    this.mo = null; this.fam = ''; this.mt = 0; this.gh = 0; this.look = 0; this.turn = 0;
    this.play(o.state || 'idle', { fade: 0 }); this.update(0);
  }
  get rig() { return this.ch.userData.rig; }
  // the walk this body has: old people shuffle, heavy-set men swagger, a bag keeps an arm still
  gait() {
    const r = this.rig, u = this.rnd;
    if (r.age > 0.72) return 'shuffle';
    if (r.carry[1]) return 'carry';
    if (r.sex === 'm' && r.muscle > 0.65 && u < 0.7) return 'swagger';
    if (r.sex === 'f' && r.age < 0.6 && u < 0.5) return 'hips';
    if (r.age > 0.5 && u < 0.4) return 'tired';
    return u < 0.6 ? 'stroll' : 'brisk';
  }
  // the speed (m/s) the walk playing now was made at, on this body: the game can keep walkers near it
  naturalSpeed() { const c = this.mo, r = this.rig; return c && c.loop && c.speed > 0.05 ? c.speed * (r.hipY - r.ankleY) : 0; }
  // the clip family for the state and the speed
  family(v) {
    const s = this.state, p = this.par;
    if (s === 'idle') return p.variant && FAMILIES[p.variant] ? p.variant : 'stand';
    if (s === 'walk') { if (v > 2.6) return v > 5.5 ? 'sprint' : 'jog'; return p.gait && FAMILIES[p.gait] ? p.gait : this.gait(); }
    if (s === 'run') return v > 5.5 ? 'sprint' : 'jog';
    if (s === 'exit') return 'enter';
    return FAMILIES[s] ? s : 'stand';
  }
  // play(state, params). params: fade (s), variant (idle: stand | pockets | cold | smoke | argue), gait (walk: a family),
  // seat and steer (sit, drive, enter, exit), rate (one-shots), at (start time in the clip), restart
  play(state, par = {}) {
    if (state === this.state && !par.restart) { Object.assign(this.par, par); return this; }
    this.state = state; this.par = { ...par }; this.time = 0; this.done = false; this.travel.set(0, 0, 0); this.fam = '';
    this.fadeDur = par.fade ?? FADE[state] ?? 0.22;
    this.named = !FAMILIES[state] && !['idle', 'walk', 'run', 'exit'].includes(state) && !!mocapClip(state);   // a clip played by name
    if (this.named) this.setClip(null, this.fadeDur, state);
    return this;
  }
  // start a clip with a cross-fade from the pose on screen: a named clip, or a take from a family
  setClip(fam, fade, name) {
    for (let i = 0; i < this.q.length; i++) this.from[i].copy(this.out[i]);
    this.hipFrom.copy(this.hip); this.shFrom = this.sh.slice();
    this.fadeDur = fade; this.fade = fade > 0 ? 0 : 1;
    let clip = name ? mocapClip(name) : null;
    if (!clip && fam) { const list = familyClips(fam); clip = list.length ? mocapClip(list[(Math.floor(this.rnd * 997) + this.turn) % list.length]) : null; }
    this.fam = fam || name;
    // walk -> jog keeps the step phase, so the feet carry on
    const keep = clip && this.mo && clip.loop && this.mo.loop && clip.speed > 0.05 && this.mo.speed > 0.05;
    this.mt = keep ? ((this.mt / this.mo.duration) % 1) * clip.duration : this.par.at ?? 0;
    this.mo = clip; this.seat0 = null;
  }

  update(dt, ctx = {}) {
    const r = this.rig, S = this.S, v = Math.abs(ctx.speed ?? this.par.speed ?? 0); this.time += dt;
    if (!this.named) { const fam = this.family(v); if (fam !== this.fam) this.setClip(fam, this.mo && this.time > 0 ? 0.3 : this.fadeDur); }
    const c = this.mo, F = this.F, drop = r.hipY - r.ankleY;
    if (!c) return this;
    let rate = this.par.rate ?? 1;
    this.stride = 1;
    if (c.loop && c.speed > 0.05 && (ctx.speed !== undefined || this.par.speed !== undefined)) {
      const ratio = Math.max(0.05, v / (c.speed * drop)); this.stride = clamp(Math.sqrt(ratio), 0.85, 1.3); rate = clamp(ratio / this.stride, 0.25, 3);   // part of a speed change goes into longer or shorter steps
    }
    const before = this.mt; this.mt += dt * rate;
    // standing about: at the end of a cycle, now and then move on to another take of the family
    if (this.state === 'idle' && c.loop && Math.floor(this.mt / c.duration) > Math.floor(before / c.duration) && familyClips(this.fam).length > 1 && Math.random() < 0.4) {
      this.turn++; this.setClip(this.fam, 0.6); return this.update(0, ctx);
    }
    if (!c.loop && this.mt >= c.duration) this.done = true;
    const t = this.state === 'exit' ? Math.max(0, c.duration - this.mt) : this.mt;
    c.sample(t, F); const p = F.p;
    S.h.set(p[0] * drop, r.ankleY + p[1] * drop, p[2] * drop); this.travel.set(p[15] * drop, 0, p[16] * drop);
    const st = this.state;
    if (st === 'sit' || st === 'drive' || ((st === 'enter' || st === 'exit') && this.par.seat !== undefined)) {
      if (this.seat0 === null) this.seat0 = c.loop ? p[1] : c.sample(c.duration, this.Fend).p[1];
      S.h.y += (this.par.seat ?? 0.5) - (r.ankleY + this.seat0 * drop);       // the clip's seat height becomes the car's
    }
    const lying = smooth((0.62 - p[1]) / 0.4);
    S.sh[0] = 1 + 0.35 * lying; S.sh[1] = 1 + 2 * lying; S.sh[2] = this.travel.x; S.sh[3] = this.travel.z + 0.22 * lying * r.H;
    this.solve(F, ctx);
    // cross-fade from the pose the previous clip left
    let k = 1; if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / this.fadeDur); k = smooth(this.fade); }
    const bones = this.bones;
    for (let i = 0; i < bones.length; i++) { const o = this.out[i]; if (k < 1) o.copy(this.from[i]).slerp(this.q[i], k); else o.copy(this.q[i]); bones[i].quaternion.copy(o); }
    if (k < 1) this.hip.lerpVectors(this.hipFrom, S.h, k); else this.hip.copy(S.h);
    bones[B.hips].position.copy(this.hip);
    const sh = this.sh; for (let i = 0; i < 4; i++) sh[i] = k < 1 ? lerp(this.shFrom[i], S.sh[i], k) : S.sh[i];
    bones[B.shadow].scale.set(sh[0], 1, sh[1]); bones[B.shadow].position.set(sh[2], this.gh, sh[3]);
    return this;
  }

  // clip frame -> local bone quaternions, with IK on top
  solve(F, ctx) {
    const r = this.rig, q = this.q, RL = r.restLocal, M = F.q, p = F.p, S = this.S, L = r.thigh + r.shin, fk = this.mo.legs === 'fk';
    q[B.hips].copy(M[0]); q[B.spine].copy(M[1]); q[B.chest].copy(M[2]); q[B.neck].copy(M[3]); q[B.head].copy(M[4]);
    q[B.root].identity(); q[B.shadow].identity();
    // looking at something (ctx.look or par.look, radians to the left): the neck and head share the turn
    const lk = ctx.look ?? this.par.look; this.look += ((lk ?? 0) - this.look) * 0.15;
    if (Math.abs(this.look) > 1e-3) { q[B.neck].multiply(_a.setFromAxisAngle(_y0, this.look * 0.45)); q[B.head].multiply(_a.setFromAxisAngle(_y0, this.look * 0.55)); }
    const hw = q[B.hips];
    if (!fk) {
      // legs: the ankles go where the clip puts them, scaled to this body's legs, then onto the ground
      const T2 = this._T2 || (this._T2 = [V(), V()]), H2 = this._H2 || (this._H2 = [V(), V()]), gy = this._gy || (this._gy = [0, 0]);
      for (let i = 0; i < 2; i++) { const H = H2[i].copy(RL[i ? B.thighR : B.thighL]).applyQuaternion(hw).add(S.h); T2[i].set(p[3 + 6 * i], p[4 + 6 * i], p[5 + 6 * i] * this.stride).multiplyScalar(L).add(H); }
      let gl = 0; gy[0] = gy[1] = 0;
      if (ctx.ground) { gy[0] = ctx.ground(T2[0].x, T2[0].z); gy[1] = ctx.ground(T2[1].x, T2[1].z); gl = Math.min(gy[0], gy[1]) * 0.65 + Math.max(gy[0], gy[1]) * 0.35; }
      this.gh += (gl - this.gh) * 0.3; S.h.y += this.gh;
      for (let i = 0; i < 2; i++) {
        const bT = i ? B.thighR : B.thighL;
        H2[i].y += this.gh; T2[i].y += gy[i];
        _pole.set(p[6 + 6 * i], p[7 + 6 * i], p[8 + 6 * i]);
        ik2(H2[i], T2[i], _pole, r.thigh, r.shin, false, _b, _c);
        q[bT].copy(hw).invert().multiply(_b); q[bT + 1].copy(_b).invert().multiply(_c); q[bT + 2].copy(_c).invert().multiply(M[15 + i]);
      }
    } else {
      for (let i = 0; i < 2; i++) {
        const bT = i ? B.thighR : B.thighL;
        q[bT].copy(M[11 + 2 * i]); q[bT + 1].copy(M[12 + 2 * i]);
        _a.copy(hw).multiply(q[bT]).multiply(q[bT + 1]).invert(); q[bT + 2].copy(_a).multiply(M[15 + i]);
      }
    }
    // chest in character space, for the hands on the wheel
    const cw = this._cw || (this._cw = Q()), cp = this._cp || (this._cp = V()), wheel = this.state === 'drive';
    if (wheel) { cw.copy(hw).multiply(q[B.spine]); cp.copy(RL[B.spine]).applyQuaternion(hw).add(S.h).add(_v.copy(RL[B.chest]).applyQuaternion(cw)); cw.multiply(q[B.chest]); }
    const steer = clamp(ctx.steer ?? this.par.steer ?? 0, -1, 1);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, bA = i ? B.armR : B.armL, k = 5 + 3 * i;
      if (wheel) {
        const ang = s * 1.0 + steer * 1.5, R = 0.18, cy = (this.par.seat ?? 0.5) + 0.32 * r.H / 1.75, cz = -(r.upper + r.fore) * 0.74;
        _H.copy(RL[bA]).applyQuaternion(cw).add(cp); _T.set(Math.sin(ang) * R, cy + Math.cos(ang) * R * 0.9, cz - Math.cos(ang) * R * 0.42); _pole.set(s * 0.5, -0.8, 0.5);
        ik2(_H, _T, _pole, r.upper, r.fore, true, _b, _c);
        q[bA].copy(cw).invert().multiply(_b); q[bA + 1].copy(_b).invert().multiply(_c); q[bA + 2].identity();
      } else {
        q[bA].copy(M[k]); q[bA + 1].copy(M[k + 1]); q[bA + 2].copy(M[k + 2]);
        if (r.carry[i] && this.mo.speed > 0.05) { _b.identity(); q[bA].slerp(_b, 0.7); q[bA + 1].slerp(_b, 0.5); q[bA + 2].slerp(_b, 0.8); }   // a bag keeps that arm hanging
      }
      // the rest pose has the arms turned out by rig.armBind (A-pose): take that turn back out
      const hb = s * r.armBind / 2; _a.set(0, 0, Math.sin(hb), Math.cos(hb)); _c.copy(_a).invert();
      q[bA].multiply(_c); q[bA + 1].premultiply(_a).multiply(_c); q[bA + 2].premultiply(_a).multiply(_c);
    }
  }
}
