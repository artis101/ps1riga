"""Choose the takes that become clips and write the retarget spec.

    python pick.py takes.json takes2.json --dirs takes takes2 [--keep 2] [--overrides pick.json] > spec.json

For each take, the samples with the lowest score (generate.py) become the clip and its variants: name, name_2, ...
pick.json can name samples by hand ({"stroll": [2, 0]}) or drop one ({"jog": []}).
fall_lie_getup is cut in three where the hips settle on the ground and leave it: fall, down (a loop) and getup.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from retarget import C, soma_rest  # noqa: E402


def cut_fall(npz):
    d = np.load(npz)
    P = d["posed_joints"] @ C.T
    ix, _ = soma_rest(P.shape[1])
    y = P[:, ix["Hips"], 1]
    low = np.where(y < 0.35)[0]
    if len(low) < 20 or y[-1] < 0.8:          # must reach the ground and be standing again at the end
        return None
    a, b = int(low[0]), int(low[-1])
    v = np.abs(np.diff(y, prepend=y[0])) * 30
    # settled: the first frame after the hips reach the ground where they stop moving
    settle = next((f for f in range(a, b) if v[f:f + 6].max() < 0.08), a + 10)
    lie = float(np.median(y[settle:b]))
    rise = max(f for f in range(settle, b + 1) if y[f] < lie + 0.04)   # the last moment flat on the ground
    mid = (settle + rise) // 2
    return {"fall": (0, settle + 4), "down": (settle + 4, max(settle + 24, mid)), "getup": (rise - 6, len(y) - 1)}


def travel_speed(npz, s):
    """Forward speed over the chosen cycle, m/s: a walk take that stands still is no use."""
    P = np.load(npz)["posed_joints"]
    i, j = s["cycle"]
    return float(np.linalg.norm((P[j, 0] - P[i, 0])[[0, 2]]) / ((j - i) / 30))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("takes", nargs="+")
    ap.add_argument("--dirs", nargs="+", required=True)
    ap.add_argument("--keep", type=int, default=2)
    ap.add_argument("--overrides")
    a = ap.parse_args()
    over = json.loads(Path(a.overrides).read_text()) if a.overrides else {}
    spec = []
    for tf, dr in zip(a.takes, a.dirs):
        scores = json.loads((Path(dr) / "scores.json").read_text())
        for t in json.loads(Path(tf).read_text()):
            name = t["name"]
            if name not in scores:
                continue
            ok = [k for k in range(len(scores[name])) if not t.get("travels") or travel_speed(Path(dr) / f"{name}_s{k}.npz", scores[name][k]) > 0.3]
            order = over.get(name) if name in over else sorted(ok, key=lambda k: scores[name][k]["total"])
            made = 0
            for k in order:
                if made >= a.keep and name not in over:
                    break
                n = made
                src = str(Path(dr) / f"{name}_s{k}.npz")
                suffix = "" if n == 0 else f"_{n + 1}"
                base = {"src": src, "legs": t.get("legs", "ik"), "fps": t.get("fps", 20 if t.get("travels") else 24 if not t.get("loop") else 10)}
                if name == "fall_lie_getup":
                    cuts = cut_fall(src)
                    if not cuts:
                        continue
                    made += 1
                    spec.append({**base, "name": "fall" + suffix, "loop": False, "inplace": True, "start": cuts["fall"][0], "end": cuts["fall"][1]})
                    spec.append({**base, "fps": 10, "name": "down" + suffix, "loop": True, "start": cuts["down"][0], "end": cuts["down"][1]})
                    spec.append({**base, "name": "getup" + suffix, "loop": False, "inplace": True, "start": cuts["getup"][0], "end": cuts["getup"][1]})
                    continue
                made += 1
                c = {**base, "name": name + suffix, "loop": bool(t.get("loop")), "inplace": bool(t.get("inplace"))}
                if t.get("whole"):        # pinned at both ends: the whole take is the cycle
                    c["start"], c["end"] = 0, int(round(t["dur"] * 30)) - 1
                elif t.get("loop"):
                    c["start"], c["end"] = scores[name][k]["cycle"]
                spec.append(c)
    print(json.dumps(spec, indent=1))


if __name__ == "__main__":
    main()
