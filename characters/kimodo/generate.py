"""Generate the takes in takes.json with Kimodo, several samples each, and score them.

Runs in the Kimodo venv on a machine with Kimodo installed (chonkster: ~/ai/kimodo/venv). One model load for all takes.

    TEXT_ENCODER_DEVICE=cpu TEXT_ENCODER_MODE=local python generate.py takes.json --out takes/ [--only walk run] [--samples 4]

Writes takes/<name>_s<k>.npz (Kimodo's NPZ: posed_joints, global_rot_mats, foot_contacts, ...) and takes/scores.json.
Score (lower is better): foot slide while a foot is in contact (m/s) + joint jitter, plus the loop seam error for loops.
Then pick a sample per take (pick.json, or the best score) and run retarget.py.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from retarget import C, find_loop, soma_rest  # noqa: E402

FPS = 30


def score(P, contacts, ix, loop, period):
    feet = [ix["LeftFoot"], ix["LeftToeBase"], ix["RightFoot"], ix["RightToeBase"]]
    v = np.linalg.norm(np.diff(P[:, feet][:, :, [0, 2]], axis=0), axis=2) * FPS        # horizontal speed per foot joint
    c = contacts[1:, :4].astype(bool) if contacts.shape[1] >= 4 else np.zeros_like(v, bool)
    slide = float((v * c).sum() / max(1, c.sum()))
    acc = np.diff(P, n=2, axis=0) * FPS * FPS
    jitter = float(np.median(np.linalg.norm(acc, axis=2)) / 100)
    s = {"slide": round(slide, 4), "jitter": round(jitter, 4)}
    total = slide + jitter
    if loop:
        err, i, j = find_loop(P, ix, *period)
        s.update({"seam": round(float(err), 4), "cycle": [int(i), int(j)]})
        total += err
    s["total"] = round(total, 4)
    return s


def pin_constraints(pins, total, skeleton):
    """Full-body keyframes copied from another take: {"take": npz, "frames": [0, 1], "at": [0, 1] | "end"}.
    Pinning a calm standing pose at both ends makes an idle that starts and ends in the same stance, so it loops
    and cross-fades into the other idles cleanly. Roots are placed relative to the source's first pinned frame."""
    import torch
    from kimodo.constraints import load_constraints_lst
    from kimodo.geometry import matrix_to_axis_angle
    merged = {"type": "fullbody", "frame_indices": [], "local_joints_rot": [], "root_positions": [], "smooth_root_2d": []}
    for pin in pins:
        src = np.load(pin["take"])
        frames = pin["frames"]
        at = list(range(total - len(frames), total)) if pin["at"] == "end" else pin["at"]
        rot = matrix_to_axis_angle(torch.from_numpy(src["local_rot_mats"][frames])).numpy()
        root = src["root_positions"][frames].astype(np.float64)
        sm = np.asarray(src["smooth_root_pos"][frames] if "smooth_root_pos" in src.files else root, dtype=np.float64)
        org = np.array([root[0, 0], 0.0, root[0, 2]])
        merged["frame_indices"] += list(at)
        merged["local_joints_rot"] += rot.tolist()
        merged["root_positions"] += (root - org).tolist()
        merged["smooth_root_2d"] += (sm - org)[:, [0, 2]].tolist()
    return load_constraints_lst([merged], skeleton) if pins else []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("takes")
    ap.add_argument("--out", default="takes")
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--samples", type=int, default=4)
    ap.add_argument("--steps", type=int, default=100)
    a = ap.parse_args()
    import torch
    from kimodo import load_model

    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    takes = [t for t in json.loads(Path(a.takes).read_text()) if not a.only or t["name"] in a.only]
    model = load_model("Kimodo-SOMA-RP-v1.2", device="cuda")
    scores_path = out / "scores.json"
    scores = json.loads(scores_path.read_text()) if scores_path.exists() else {}
    for t in takes:
        frames = int(t["dur"] * FPS)
        torch.manual_seed(t.get("seed", 7)); np.random.seed(t.get("seed", 7))
        cons = pin_constraints(t.get("pins", []), frames, model.skeleton)
        res = model([t["prompt"].rstrip(".") + "."], [frames], constraint_lst=cons, num_denoising_steps=a.steps,
                    num_samples=a.samples, multi_prompt=True, post_processing=True, return_numpy=True)
        ix, _ = soma_rest(res["posed_joints"].shape[2])
        scores[t["name"]] = []
        for k in range(a.samples):
            one = {key: np.asarray(v)[k] for key, v in res.items() if hasattr(v, "shape") and np.asarray(v).ndim > 0 and np.asarray(v).shape[0] == a.samples}
            np.savez(out / f"{t['name']}_s{k}.npz", **one)
            s = score(one["posed_joints"] @ C.T, one["foot_contacts"], ix, t.get("loop") and not t.get("whole"), tuple(t.get("period", (18, 60))))
            scores[t["name"]].append(s)
            print(t["name"], k, s, flush=True)
        scores_path.write_text(json.dumps(scores, indent=1))


if __name__ == "__main__":
    main()
