# People of Rīga 1994: procedural modular character

One generator makes every person in the game: men and women of any height, weight, muscle, age and proportions, dressed from swappable 1990s clothing, hair, hat, face and bag modules. Geometry, the 512 px texture atlas and the skeleton are generated in code; the motion is generated with Kimodo from text prompts (see below). No third-party art.

- `character.js`: the body and clothing generator. `createCharacter(opts)` returns a `THREE.Group` (metres, +Y up, faces -Z, origin on the ground between the feet), the same convention as the cars.
- `atlas.js`: the one shared texture atlas (8 x 8 tiles of 64 px, nearest filtering), painted in code: garments, 16 faces, hair, fur, bags.
- `animator.js`: `CharacterAnimator`, plays the Kimodo clips with leg and hand IK on top.
- `mocap.js`, `mocap-data.js`: the clips (generated; `kimodo/` has the pipeline).
- `index.html`: viewer. Three modes: one person (sliders for the body, selectors for the modules, every animation), the range of bodies, and a street with a kerb and steps.

Previews: `preview-range.png`, `preview-street.png`, `preview-animations.png`, `preview-steps-ik.png`, `preview-skeleton.png`, and three from inside the game (`preview-game-*.png`).

## Use

```js
import { createCharacter, randomPerson, PRESETS } from 'chr/character.js';   // 'chr/' = ../characters/ in the game's import map
import { CharacterAnimator } from 'chr/animator.js';

const man = createCharacter({
  build:  { sex: 'm', height: 1.86, weight: 0.35, muscle: 1, age: 0.3, legs: 0, shoulders: 0.6, hips: 0, head: 0 },
  outfit: { top: { type: 'leather' }, bottom: { type: 'track' }, shoes: 'trainers', hair: { type: 'buzz' }, hat: 'none', bag: { type: 'plastic', hand: 'R' } },
});
const anyone = createCharacter(randomPerson(42));        // a seeded December passer-by
const hero   = createCharacter(PRESETS.player);          // 16 presets: player, bratok, businessman, pensionerF, ...
man.userData.setOutfit({ top: { type: 'puffer', col: [0.16, 0.38, 0.4] } });   // swap a module on a live character
man.userData.setBuild({ weight: 0.8 });                                        // the animator keeps working: same bones

const anim = new CharacterAnimator(man);
anim.play('walk');                       // idle | walk | run | flee | dodge | fall | down | getup | sit | drive | enter | exit
anim.update(dt, { speed: 1.4 });         // every frame; speed in m/s
```

**Build** (all optional): `sex` 'm' | 'f', `height` in metres, `weight` -1 (thin) to 1 (heavy), `muscle` 0 to 1, `age` 0 (about 18) to 1 (about 80), and `legs`, `shoulders`, `hips`, `head` from -1 to 1 for proportions.

**Modules** (`outfit`): `top` leather, puffer, coat, longcoat, furcoat, sheepskin, track, sweater, denim, blazer, quilt, shirt, tee. `bottom` jeans, slacks, track, leggings, skirt, mini, longskirt. `shoes` shoes, trainers, boots, tallboots, valenki. `hair` none, buzz, short, balding, bob, long, ponytail, bun, perm. `hat` none, beanie, ushanka, furhat, flatcap, beret, headscarf. `bag` none, plastic, check, briefcase, handbag. Also `face` (0 to 15), `skin` (pale, ruddy, sallow, tan or RGB), `scarf` (RGB), `gloves` (RGB), `collarCol`. Every part takes `col: [r, g, b]` in display values; left out, a muted colour from `PALETTE` is picked from the seed.

A character is one skinned mesh, one material and one draw call, 850 to 1,100 triangles, 19 bones. `userData` carries `rig` (bones, lengths), `spec` (the resolved options), `triangles`, `setOutfit`, `setBuild`, `rebuild`, `dispose`.

## How it is built

The body is a stack of low-poly rings (8 sides on the torso, 6 on limbs) whose sizes come from the build numbers. Clothes are not layered over the body: a garment reshapes, recolours and re-textures the rings it covers and adds its own (collar, hem, coat skirt, cuffs, boot shaft). So no two surfaces ever lie in one plane, whatever the combination. Hair and hats are shells generated from the skull's own shape. Texture tiles are light detail multiplied by the vertex colour, so one jacket tile serves any colour; the texture's alpha is a tint mask (zips, buttons, stripes and eye whites stay as painted), not transparency.

Depth rules: `node game/pipeline/check_coplanar.mjs characters` checks the default character and a line-up of all presets (the guard now discovers this folder). 1,200 random people were also scanned clean. No vertex snapping, no affine warp, no transparency.

## Animation: Kimodo clips with IK on top

Every motion is a clip generated with NVIDIA Kimodo (text to motion) on chonkster's GPU and retargeted to the 19-bone rig;
how they are made, prompted and retargeted is in [kimodo/README.md](kimodo/README.md). `mocap-data.js` holds 61 clips
(about 650 KB, 470 KB gzipped), `mocap.js` decodes and samples them, and `animator.js` plays them:

- **Each state is a family of clips, and each take of a clip is a variant.** People get their own take from their seed and their
  body: old people shuffle (`pensioner_shuffle`) or walk tired, heavy-set men swagger (`bratok_swagger`), some women walk with
  swaying hips, a bag in the right hand gets the carrying walk, everyone else strolls or walks briskly. People standing about
  move between the takes of their idle family now and then. `play('walk', { gait: 'stagger' })` picks a family by hand, and
  `play('drunk_stagger')` plays any clip by name.
- **Feet by IK.** The clip says where each ankle goes as a share of leg length, so one clip fits every height and build, and
  `anim.update(dt, { speed, ground })` lifts the feet onto kerbs and steps (`preview-steps-ik.png`). Walking speed sets the playback
  rate, so feet do not slide; `anim.naturalSpeed()` is the pace the current walk was made at, and the game keeps walkers near it.
- **Hands by IK** only when driving: they hold the wheel, which turns with `steer`.
- Clips cross-fade by quaternion blend; walk, jog and sprint keep the step phase when one hands over to the next.

States: `idle` (variants `stand`, `pockets`, `cold`, `smoke`, `argue`), `walk` (gaits `stroll`, `brisk`, `hips`, `tired`, `shuffle`,
`stagger`, `swagger`, `hunched`, `carry`; jog above 2.6 m/s, sprint above 5.5), `run`, `flee` (hands over the head), `dodge`,
`fall` (backwards onto the back, on the spot: the game slides the body), `down`, `getup`, `sit`, `drive`, `enter` (steps in,
turns left and sits; `seat` sets the seat height) and `exit` (the same, backwards). Also `stumble`. `anim.done` turns true when a
one-shot ends.

Why clips now: the procedural animator (one function per state, from the rig's bone lengths) fitted every body but moved like a
diagram. Kimodo gives motion-capture-quality movement from a sentence, and retargeting by shares of leg length plus IK keeps the
one thing the procedural version did well: one set of motions fits every generated body.

## In the game

`game/js/sandbox.js` now makes the player (`PRESETS.player`), the 110 pedestrians, the people at tram stops and by cars, and the eight figures on Town Hall Square from this module (`makeFigure`). Their states map to animations: stroll = walk, wait = an idle variant, jump clear = dodge, run from a crash = flee, knocked over = fall then getup.

Not wired yet: getting into and out of cars is still instant. The `enter`, `exit` and `drive` animations are ready, but using them means snapping the player to the driver's door and a 1.3 s wait before the car responds, and the cars' windows are painted (opaque), so a driver would not be seen inside. That is a game-feel decision for Artis.

## Guesses to confirm (Artis)

All period styling is from general knowledge, not from dated photographs of Rīga:
- The wardrobe: black and brown leather jackets, bright puffer jackets, long wool coats, fur coats and hats, sheepskin coats, quilted work jackets, tracksuits with side stripes, stonewashed jeans, the crimson blazer with gilt buttons, ushanka, knitted cap with a bobble, flat cap, mohair-style beret, printed headscarf, felt boots, the checked market bag, polythene carrier bags, the hard briefcase.
- The mix on the street (`randomPerson`): who wears what by age and sex, how many carry bags, hair colours (including henna red and bleached blond).
- The tracksuit has two side stripes, not three, to stay clear of a real brand.
- Faces: 8 per sex by age, with stubble, moustache, beard, glasses and lipstick variants. Skin tones are four pale to tan values.
- The player is a man of about 30 in a black leather jacket and jeans (kept from the placeholder).
- No children, no uniforms (militia, army, tram drivers) and no summer wardrobe beyond a T-shirt yet.
- Sweater ornament is "in the manner of" Latvian mitten patterns, not a copy of a specific one.
