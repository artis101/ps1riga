"""Retarget Kimodo SOMA motions onto the Riga 19-bone character rig.

Runs in the Kimodo venv on chonkster (needs numpy and kimodo.skeleton for the SOMA rest pose).

    python retarget.py spec.json --out clips/        # one JSON per clip

spec.json is a list of {"name", "src": "take.npz", "loop": bool, "start": f, "end": f, "fps": 15}.
A loop clip runs from frame start to frame end (end = start of the next cycle) and is blended
over its seam; a one-shot keeps its root travel.

Output, per frame (all in the character's own frame: metres scaled away, +Y up, faces -Z, left = -X):
  q   17 quaternions (x, y, z, w):
        hips, spine, chest, neck, head            local (hips relative to the character)
        armL, foreL, handL, armR, foreR, handR    local, arms measured from hanging straight down
        thighL, shinL, thighR, shinR              local, for clips that pose the legs by FK
        footL, footR                              in the character's frame (for the leg IK path)
  p   hips (x, y, z): y is (hip height - ankle height) over the SOMA leg drop, x/z over the same
      ankleL, kneeL, ankleR, kneeR: from the hip joint, over SOMA leg length
      root (x, z, 0): travel since frame 0 (one-shots) over the SOMA leg drop; turning stays in the hips
Encoded as int16, base64, frame-major.
"""
import argparse
import base64
import json
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation as R, Slerp

C = np.diag([-1.0, 1.0, -1.0])           # SOMA (faces +Z, left +X) -> ours (faces -Z, left -X): turn 180 about Y
LEG_DROP = 0.938                         # SOMA rest: hip joint to ankle joint, vertical
LEG_LEN = 0.854                          # SOMA thigh + shin
ANKLE_H = 0.07                           # SOMA ankle joint above the floor when standing
POS_RANGE = 8.0

TORSO = [("hips", "Hips"), ("spine", "Spine2"), ("chest", "Chest"), ("neck", "Neck1"), ("head", "Head")]
PARENT = {"hips": None, "spine": "hips", "chest": "spine", "neck": "chest", "head": "neck",
          "armL": "chest", "foreL": "armL", "handL": "foreL", "armR": "chest", "foreR": "armR", "handR": "foreR",
          "thighL": "hips", "shinL": "thighL", "footL": "shinL", "thighR": "hips", "shinR": "thighR", "footR": "shinR"}
# our bone, SOMA bone, SOMA child that gives its rest direction, our rest direction
LIMBS = [("armL", "LeftArm", "LeftForeArm", (0, -1, 0)), ("foreL", "LeftForeArm", "LeftHand", (0, -1, 0)),
         ("handL", "LeftHand", "LeftHandMiddleEnd", (0, -1, 0)),
         ("armR", "RightArm", "RightForeArm", (0, -1, 0)), ("foreR", "RightForeArm", "RightHand", (0, -1, 0)),
         ("handR", "RightHand", "RightHandMiddleEnd", (0, -1, 0)),
         ("thighL", "LeftLeg", "LeftShin", (0, -1, 0)), ("shinL", "LeftShin", "LeftFoot", (0, -1, 0)),
         ("footL", "LeftFoot", "LeftToeBase", (0, -0.36, -1)),
         ("thighR", "RightLeg", "RightShin", (0, -1, 0)), ("shinR", "RightShin", "RightFoot", (0, -1, 0)),
         ("footR", "RightFoot", "RightToeBase", (0, -0.36, -1))]
OUT_Q = ["hips", "spine", "chest", "neck", "head", "armL", "foreL", "handL", "armR", "foreR", "handR",
         "thighL", "shinL", "thighR", "shinR", "footL", "footR"]
WORLD_Q = {"footL", "footR"}


def minarc(a, b):
    a = np.asarray(a, float) / np.linalg.norm(a)
    b = np.asarray(b, float) / np.linalg.norm(b)
    axis = np.cross(a, b)
    s, c = np.linalg.norm(axis), float(np.dot(a, b))
    if s < 1e-8:
        return np.eye(3)
    return R.from_rotvec(axis / s * np.arctan2(s, c)).as_matrix()


def soma_rest(nj):
    from kimodo.skeleton import SOMASkeleton30, SOMASkeleton77
    sk = SOMASkeleton77() if nj == 77 else SOMASkeleton30()
    names = list(sk.bone_order_names)
    return {n: i for i, n in enumerate(names)}, sk.neutral_joints.numpy() @ C.T


def yaw_of(m):
    f = m @ np.array([0, 0, -1.0])
    return np.arctan2(-f[0], -f[2])


def ry(a):
    return R.from_euler("y", a).as_matrix()


def find_loop(P, ix, lo=18, hi=60, skip=10):
    """Best cycle [i, j): the pair of frames whose hip-relative limb pose matches most closely."""
    keys = ["LeftFoot", "RightFoot", "LeftShin", "RightShin", "LeftHand", "RightHand", "Head"]
    lat = P[:, ix["RightLeg"]] - P[:, ix["LeftLeg"]]
    yaw = np.arctan2(-lat[:, 2], lat[:, 0])
    F = []
    for f in range(len(P)):
        Hi = ry(yaw[f]).T
        F.append(np.concatenate([Hi @ (P[f, ix[k]] - P[f, ix["Hips"]]) for k in keys] + [[P[f, ix["Hips"], 1]]]))
    F = np.array(F)
    vel = np.diff(F, axis=0, prepend=F[:1])
    best = (1e9, 0, 0)
    for i in range(skip, len(P) - lo):
        for j in range(i + lo, min(len(P) - 1, i + hi) + 1):
            e = np.linalg.norm(F[i] - F[j]) + 0.5 * np.linalg.norm(vel[i] - vel[j]) * 30 / 30
            e += 0.002 * (j - i) / hi          # prefer the shorter of equal cycles less than a clean seam
            if e < best[0]:
                best = (e, i, j)
    return best


def gsmooth(x, sigma):
    r = int(3 * sigma)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2); k /= k.sum()
    pad = np.concatenate([x[:1].repeat(r, 0), x, x[-1:].repeat(r, 0)])
    return np.stack([np.convolve(pad[:, i], k, 'valid') for i in range(x.shape[1])], 1)


def retarget(npz, start, end, loop, period=None, inplace=False):
    d = np.load(npz)
    G, P = d["global_rot_mats"], d["posed_joints"]
    if G.ndim == 5:
        G, P = G[0], P[0]
    ix, rest = soma_rest(G.shape[1])
    if loop and end is None:
        lo, hi = period or (18, 60)
        err, start, end = find_loop(P @ C.T, ix, lo, hi)
        print(f"  loop {start}-{end} ({(end - start) / 30:.2f} s) seam error {err:.3f}")
    G = np.einsum("ij,fkjl,lm->fkim", C, G, C)                 # rotations into our axes
    P = P @ C.T
    end = end or len(G)
    G, P = G[start:end + (1 if loop else 0)], P[start:end + (1 if loop else 0)]
    n = len(G)
    # heading: the hip line's yaw, unwrapped and smoothed (loops); one-shots keep frame 0's
    lat = P[:, ix["RightLeg"]] - P[:, ix["LeftLeg"]] + P[:, ix["RightArm"]] - P[:, ix["LeftArm"]]
    yaw = np.unwrap(np.arctan2(-lat[:, 2], lat[:, 0]))
    yaw0 = float(np.mean(yaw)) if loop else yaw[0]               # loops: one facing for the whole cycle
    hip0 = P[0, ix["Hips"]].copy()
    hxz = P[:, ix["Hips"]] * np.array([1, 0, 1])
    if loop:      # the root runs straight from the cycle's first hip position to its last: sway and lurches stay
        path = hxz[0] + (hxz[-1] - hxz[0]) * (np.arange(n) / (n - 1))[:, None]
    elif inplace:  # one-shots played on the spot: the game moves the figure
        path = gsmooth(hxz, 9.0)
    else:
        path = np.repeat(hxz[:1], n, 0)
    A = {b: minarc(our, rest[ix[c]] - rest[ix[s]]) for b, s, c, our in LIMBS}
    out_q, out_p = [], []
    for f in range(n):
        Hf = ry(yaw0)
        Hi = Hf.T
        W = {}
        for b, s in TORSO:
            W[b] = Hi @ G[f, ix[s]]
        for b, s, c, our in LIMBS:
            W[b] = Hi @ G[f, ix[s]] @ A[b]
        qs = []
        for b in OUT_Q:
            par = PARENT[b]
            m = W[b] if (par is None or b in WORLD_Q) else W[par].T @ W[b]
            qs.append(R.from_matrix(m).as_quat())
        org = path[f]
        loc = lambda v: Hi @ (v - org)
        hips = loc(P[f, ix["Hips"]])
        ps = [hips[0] / LEG_DROP, (hips[1] - ANKLE_H) / LEG_DROP, hips[2] / LEG_DROP]
        for side in ("Left", "Right"):
            hj = P[f, ix[side + "Leg"]]
            ps += list(Hi @ (P[f, ix[side + "Foot"]] - hj) / LEG_LEN)
            ps += list(Hi @ (P[f, ix[side + "Shin"]] - hj) / LEG_LEN)
        tr = ry(yaw0).T @ (np.array([P[f, ix["Hips"], 0], 0, P[f, ix["Hips"], 2]]) - np.array([hip0[0], 0, hip0[2]]))
        ps += [0.0, 0.0, 0.0] if (loop or inplace) else [tr[0] / LEG_DROP, tr[2] / LEG_DROP, 0.0]
        out_q.append(np.concatenate(qs))
        out_p.append(ps)
    Q, Pp = np.array(out_q), np.array(out_p)
    # keep quaternion signs continuous so the player can slerp between neighbours
    for j in range(len(OUT_Q)):
        sl = slice(4 * j, 4 * j + 4)
        for f in range(1, n):
            if np.dot(Q[f, sl], Q[f - 1, sl]) < 0:
                Q[f, sl] *= -1
    speed = 0.0
    if loop:
        trav = ry(yaw0).T @ (P[-1, ix["Hips"]] - P[0, ix["Hips"]])
        speed = float(-trav[2] / LEG_DROP / ((n - 1) / 30.0))         # forward travel per second, leg drops
        Q, Pp = seam(Q[:-1], Pp[:-1], Q[-1], Pp[-1])
    return Q, Pp, speed


def seam(Q, Pp, Qend, Pend, blend=8):
    """Spread the mismatch between the cycle's end and its start over its last frames."""
    n = len(Q)
    for i in range(blend):
        t = (i + 1) / blend
        f = n - blend + i
        w = t * t * (3 - 2 * t)
        for j in range(len(OUT_Q)):
            sl = slice(4 * j, 4 * j + 4)
            # the target at frame f is where frame f would be if the clip ended on frame 0
            delta = R.from_quat(Q[0, sl]) * R.from_quat(Qend[sl]).inv()
            Q[f, sl] = (R.from_rotvec(delta.as_rotvec() * w) * R.from_quat(Q[f, sl])).as_quat()
        Pp[f] += (Pp[0] - Pend) * w
    return Q, Pp


def resample(Q, Pp, fps, loop):
    n = len(Q)
    dur = n / 30.0 if loop else (n - 1) / 30.0
    m = max(2, int(round(dur * fps)) + (0 if loop else 1))
    ts = np.arange(m) / fps
    src = np.arange(n) / 30.0
    if loop:
        src = np.append(src, n / 30.0)
        Q, Pp = np.vstack([Q, Q[:1]]), np.vstack([Pp, Pp[:1]])
    ts = np.clip(ts, 0, src[-1])
    Qo = np.zeros((m, Q.shape[1]))
    for j in range(Q.shape[1] // 4):
        sl = slice(4 * j, 4 * j + 4)
        Qo[:, sl] = Slerp(src, R.from_quat(Q[:, sl]))(ts).as_quat()
        for f in range(1, m):
            if np.dot(Qo[f, sl], Qo[f - 1, sl]) < 0:
                Qo[f, sl] *= -1
    Po = np.stack([np.interp(ts, src, Pp[:, k]) for k in range(Pp.shape[1])], 1)
    return Qo, Po, dur


def encode(Q, Pp):
    q = np.round(np.clip(Q, -1, 1) * 32767).astype("<i2")
    p = np.round(np.clip(Pp / POS_RANGE, -1, 1) * 32767).astype("<i2")
    return base64.b64encode(np.concatenate([q, p], 1).tobytes()).decode()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("spec")
    ap.add_argument("--out", default="clips")
    a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    for c in json.loads(Path(a.spec).read_text()):
        loop = bool(c.get("loop"))
        Q, Pp, speed = retarget(c["src"], c.get("start", 0), c.get("end"), loop, c.get("period"), c.get("inplace", False))
        fps = c.get("fps", 15)
        Qo, Po, dur = resample(Q, Pp, fps, loop)
        rec = {"name": c["name"], "fps": fps, "frames": len(Qo), "duration": round(dur, 4), "loop": loop,
               "speed": round(speed, 4), "legs": c.get("legs", "ik"), "data": encode(Qo, Po)}
        (out / (c["name"] + ".json")).write_text(json.dumps(rec))
        print(c["name"], len(Qo), "frames", round(dur, 2), "s", "speed", round(speed, 3), len(rec["data"]) // 1024, "KB")


if __name__ == "__main__":
    main()
