# People of Rīga 1994: procedural modular character

One generator makes every person in the game: men and women of any height, weight, muscle, age and proportions, dressed from swappable 1990s clothing, hair, hat, face and bag modules. Everything is generated in code (geometry, the 512 px texture atlas, the skeleton, the animation). No third-party art, no animation files.

- `character.js`: the body and clothing generator. `createCharacter(opts)` returns a `THREE.Group` (metres, +Y up, faces -Z, origin on the ground between the feet), the same convention as the cars.
- `atlas.js`: the one shared texture atlas (8 x 8 tiles of 64 px, nearest filtering), painted in code: garments, 16 faces, hair, fur, bags.
- `animator.js`: `CharacterAnimator`, all animation, computed in code.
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

## Animation: what was chosen and why

Chosen: **a skinned skeleton animated procedurally, with analytic two-bone IK for legs and arms**. Each state is a small function of time and step phase that writes a pose (hip position, spine and head angles, arm angles, foot targets); feet and hands are then placed by IK, and states cross-fade by quaternion blend. Three one-shot actions (fall, get up, get into a car) are short key-pose lists in the same file.

Why this and not the alternatives:

| Option | Verdict |
|---|---|
| Baked mesh frames per pose (what PS1 games and the placeholder figures did) | Cheap, but every body and outfit would need its own frames: 16 presets x thousands of random people is not possible, and motion is stepped. |
| Authored or motion-capture clips | Not generated, and clips made for one body slide and clip on another. They would need retargeting for every build. |
| Physics ragdoll | Right for falls only; overkill for 110 pedestrians and hard to keep stable at 240 lines. The fall here is a short key-pose throw that the game moves along the ground. |
| **Procedural poses + IK on one skeleton** | One set of functions fits every body because it reads the rig's own bone lengths. Stride follows leg length and speed, so feet do not slide. Costs about 20 quaternions per person per frame (0.7 ms for all 110 pedestrians in software rendering). |

What the body changes in the motion: step length and cadence follow leg length (Froude scaling); heavy people stand wider, sway and hold their arms out; women take a narrower track with more hip swing; the old stoop, shuffle and take short steps; muscular men swagger; a hand carrying a bag hardly swings; coat tails and skirts follow the thighs. Walking blends into running between 2.3 and 3.2 m/s.

IK foot placement: `anim.update(dt, { speed, ground: (x, z) => height })` takes an optional ground function in the character's own frame. Feet then land on kerbs and steps, the hips rise and drop with them, and the foot tilts to the slope (`preview-steps-ik.png`). The game's streets are flat today, so the game does not pass one yet.

States: `idle` (variants `stand`, `pockets`, `cold`, `smoke`), `walk`, `run`, `flee` (hands up), `dodge`, `fall` (thrown onto the back; face the car, the game slides the body), `down`, `getup` (1.85 s), `sit`, `drive` (hands on the wheel by IK, `steer` -1 to 1), `enter` (1.3 s, door straight ahead, `side: 1` turns left to sit) and `exit`. `anim.done` turns true when a one-shot ends.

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
