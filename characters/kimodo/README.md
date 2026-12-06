# Kimodo clips for the people of Rīga

Every motion the characters make is generated with [NVIDIA Kimodo](https://github.com/nv-tlabs/kimodo) (text-to-motion diffusion,
model `Kimodo-SOMA-RP-v1.2`). The clips are then retargeted to the 19-bone rig and packed into `../mocap-data.js`. At runtime
`../animator.js` plays them with two-bone leg IK on top, so the feet land on kerbs and steps and one clip fits every body.

| File | What it does |
| --- | --- |
| `takes*.json` | The prompts: one entry per take (name, prompt, duration, loop, pins, legs). |
| `generate.py` | Runs Kimodo for a takes file: one model load, several samples per take, a score per sample. |
| `pick.py` | Picks the best samples per take (the clip and its variants: `name`, `name_2`, ...) and writes a retarget spec. Cuts the fall take into `fall`, `down` and `getup`. |
| `retarget.py` | SOMA skeleton → the 19-bone rig, one JSON per clip in `clips/`. |
| `build_data.mjs` | Packs `clips/*.json` into `../mocap-data.js`. |

## Where it runs

On chonkster (AMD RX 6900 XT, ROCm). Kimodo lives in `~/ai/kimodo`, in a venv made with `--system-site-packages` so that it uses
the system's ROCm build of PyTorch (`python-pytorch-rocm`). `pip install -e .[all]` pulls a CUDA `torch` and `nvidia-*` wheels into
the venv: uninstall them there, or the venv shadows the ROCm build and `torch.cuda.is_available()` is false.

The text encoder is LLM2Vec on Meta Llama 3 8B Instruct, a gated model: the Hugging Face token in `~/.cache/huggingface/token` must
belong to an account with access. Run the encoder on the CPU (`TEXT_ENCODER_DEVICE=cpu`, about 16 GB of RAM); the motion model takes
about 1.2 GB of VRAM and makes four 6-second samples in about 15 s. The load report lists LoRA keys as MISSING or UNEXPECTED: that is
transformers' own attempt at the adapter, which LLM2Vec then loads and merges correctly (checked: the merged weights differ from
the base, and the supervised adapter matches its file). Loading the model now and then segfaults inside `hipMemcpyWithStream`
(ROCm 10.2); running the same command again works.

```sh
cd ~/ai/riga-kimodo  # this folder, copied to chonkster; the generated takes (NPZ) are kept there
source ~/ai/kimodo/venv/bin/activate
TEXT_ENCODER_DEVICE=cpu TEXT_ENCODER_MODE=local python generate.py takes.json --out takes --samples 4
python pick.py takes.json takes2.json takes3.json takes4.json --dirs takes takes2 takes3 takes4 > spec.json   # spec.json here records the current picks
python retarget.py spec.json --out clips
# back on the laptop: copy clips/*.json here, then
node characters/kimodo/build_data.mjs
```

## How to prompt Kimodo for this game

- **Start with "A person ..."**, or a stylised subject the training data has: "An old person", "A drunk person", "A tired person",
  "A scared person", "An angry person". Kimodo learned styles such as old, drunk, tired, scared, angry, injured.
- **Describe the body, not the story.** "falls backward onto the back", not "is hit by a car". Medium detail: one or two
  behaviours per prompt, the way a motion-capture note is written. No full stops inside a prompt.
- **Several samples per prompt.** Samples differ a lot; `generate.py` makes 4–6 and scores each (foot slide, jitter, loop seam).
  The best two become the clip and its variant, which is where the variety between people comes from. A walk sample that
  stands still is rejected (`"travels": true`).
- **Loops.** Locomotion takes run 5–9 s; `pick.py` uses the cycle the scorer found (the pair of frames whose pose matches best) and
  `retarget.py` spreads the small seam mismatch over the last frames. The root runs straight from the cycle's first to its last hip
  position, so sway and lurches stay in the clip, and `speed` (leg lengths per second) lets the animator turn the game's m/s into
  playback rate, so feet do not slide.
- **Idles and gestures are pinned.** A best-matching cycle inside a gesture take tends to be the calm part, so gesture idles are made
  differently: `"pins"` copies a calm standing pose (from `takes/idle_stand_s2.npz`) onto the first and last two frames as Kimodo
  full-body keyframe constraints, and the whole take is the cycle (`"whole": true`). Every idle then starts and ends in the same
  stance, so they loop and cross-fade into each other cleanly.
- **One-shots in place.** Falls, getting up, dodging and getting into a car are retargeted with `"inplace": true`: the horizontal
  drift is taken out and the game moves the figure. The fall, the time on the ground and getting up are one take ("falls backward,
  lies on the ground for a moment, then rolls to the side and stands back up"), cut where the hips settle and leave the ground,
  so the three clips join exactly.
- **Legs.** Standing and walking clips put the ankles by IK (`"legs": "ik"`, the default). Clips where the legs are not under the
  body (lying, sitting, getting into a car) play the leg rotations directly (`"legs": "fk"`).
- **Limits.** 10 s per prompt at most; fewer than 20 constrained frames per constraint type.

## Retargeting

Kimodo's SOMA skeleton faces +Z with its left side at +X; the game faces -Z with the left at -X, a half turn about Y. The torso
(hips, spine ← Spine2, chest, neck ← Neck1, head) takes the SOMA bone's rotation from its rest pose directly; both rest poses
stand straight, so the stance carries over. The limbs differ in rest pose (SOMA is a T-pose, the game's arms hang down), so each
limb bone is offset by the turn between the two rest directions. Hip height and ankle positions are stored as shares of the SOMA
leg, and the animator scales them by each character's own leg.

Per frame, 17 quaternions and 18 numbers (`../mocap.js` has the layout), int16, base64; 30 frames a second for moving clips,
15 for idles, slerped in between.
