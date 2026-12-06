# Mercedes-Benz W140 S-Class ("Kabans"), long wheelbase

A procedural low-poly model of the 1990s status car, in the project's PS1 / Colville style. It has **1,310 triangles** (plus a 2-triangle contact shadow) in one shared material and one 128 × 64 texture atlas, all generated in code. There are no badges and no bonnet star.

## Use
```js
import { createMercedesW140, PAINTS } from './vehicles/mercedes-w140/mercedes_w140.js';
const car = createMercedesW140({ paint: 'blueblack', twoTone: true, plate: 'AK-1994', shadow: true });
scene.add(car);
car.userData.roll(metres);    // spin the wheels after moving the car
car.userData.steer(radians);  // turn the front wheels (+ = left)
```
- Same convention as the other cars: metres, +Y up, nose along **-Z**, origin on the ground at the centre of the footprint, driver on the left (-X).
- Children: `body` (one mesh), `wheel_FL/FR/RL/RR` (meshes at the hub, rotation order YXZ), `shadow`. `userData` has `slug`, `model`, `variant`, `dims`, `wheelRadius`, `wheels` ([{object, radius, front, key}]), `triangles`, `guesses`, `roll()`, `steer()`.
- Options: `paint` (`blueblack`, `black`, `silver`, `smoke`, `green`, `burgundy`, `white`, or `{ body, lower }` hex colours), `twoTone` (pre-1994 contrasting lower body, default on), `plate` (up to 8 characters the pixel font knows: A-Z mostly, 0-9 and `-`), `shadow`, `shadowColor`.
- `MeshLambertMaterial` with vertex colours and a nearest-filtered atlas, three r187 (vendored at `vehicles/vendor/`). No vertex snapping or affine warp. Decals stand 8 to 30 mm proud of the skin, so nothing is coplanar.

Viewer: serve the `vehicles/` folder (for example `python3 -m http.server`) and open `mercedes-w140/index.html`. Previews: `preview-*.png` (240-line output), `preview-*-hires.png` (raw render) and `preview-front-burgundy.png` (single-colour car, raw). Extra viewer views for checking against drawings: `?view=sideo|fronto|rearo` (near-orthographic), or `?cam=x,y,z,tx,ty,tz`. It uses the art-direction light tokens and a Colville output pass (240 lines, 62% saturation, lifted blacks, cream whites, fixed stipple, 15-bit dither). URL parameters: `?view=front|rear|side|street|top|sideo|fronto|rearo&paint=silver&twotone=0&post=0&ui=0`.

## Sourced
Long-wheelbase V140 figures: length 5.213 m, width 1.886 m, height 1.486 m, wheelbase 3.140 m, track 1.606 m front and 1.579 m rear, tyres 235/60 R16 (688 mm across). Sources: [Wikipedia, Mercedes-Benz W140](https://en.wikipedia.org/wiki/Mercedes-Benz_W140) and [auto-data.net, S 600 V140](https://www.auto-data.net/en/mercedes-benz-s-class-long-v140-s-600-v12-394hp-automatic-13089). The long wheelbase was chosen because the S 500 / S 600 "SEL" is the car people picture.

Second pass (2026-12-05), measured rather than eyeballed. References, used for measuring only (nothing from them is in the model or its textures):
- Four-view line drawing of a 1991 600 SEL: [getoutlines.com](https://getoutlines.com/blueprints/3380/1991-mercedes-benz-s-class-w140-600-sel-sedan-blueprints), scaled by the wheelbase (577 px = 3.14 m, which also gives 1.49 m height, so the scale holds). The drawn car wears an aftermarket body kit and larger wheels, so its bumpers, sills and tyres were not used. A stock short-wheelbase drawing ([getoutlines.com](https://getoutlines.com/blueprints/7895/1994-mercedes-benz-s-class-w140-sedan-blueprints)) was used to cross-check.
- Photos on [Wikimedia Commons, Category: Mercedes-Benz W140](https://commons.wikimedia.org/wiki/Category:Mercedes-Benz_W140): a pre-facelift 300 SE from behind (tail lamps and light band), a pre-facelift 300 SE front three-quarter (headlamps, indicators, grille, bumper strip, side repeater) and an S 500 V140 side view.

What that changed:
- Overhangs: 0.88 m front, 1.20 m rear (was 0.99 / 1.09). The cabin moved forward with the axles.
- Side silhouette: bonnet 0.82 m at the nose rising to 1.02 m at the windscreen foot (z -1.03), windscreen header at -0.41, roof 1.486 m, rear window header 1.16, rear window foot 1.97 at 1.12 m, boot deck falling to 1.045 m at the tail. The new geometry lies on the drawing's outline within a few centimetres over the cabin and boot.
- Glass: B-pillar at z 0.08 to 0.27, rear door glass to 0.93, a division bar, and the triangular rear quarter light (z 0.98 to 1.37) on the C-pillar. Mirrors moved back to the front corner of the door glass.
- Doors: front door from -0.98, door split at 0.16, rear door shut line curving down round the wheel arch. Handles moved to match.
- Front (pre-facelift, 1991-94): low wide grille (about 0.73 x 0.26 m) with horizontal slats and one vertical centre bar; headlamps 0.40 to 0.86 m out from the centre, 0.60 to 0.78 m high, with the amber indicator at the outer end wrapping round the corner; amber side repeater behind the front arch; chrome strip along the top of the bumper; plate on the bumper face. The bumper fog lamps are gone (the W140 has them in the headlamp units).
- Rear (pre-facelift): trapezoid tail lamps whose inner edge follows the diagonal boot-lid shut line, ribbed in amber-red and red bands; a full-width champagne light band under them; plate higher, in the boot lid between the lamps; deeper rear bumper (0.30 to 0.645 m).
- Chrome strip on the colour break (0.54 m) between the arches.

## Guessed
- Cross-section shapes between the measured points: plan curvature of the nose and tail, tumblehome, shoulder.
- Exact sizes of lamps, grille and the light band (scaled from a small drawing and photos, about +-2 cm).
- Bumper profiles and the dark intake band at the bottom of the front bumper. The quarter light's corner shape.
- Colours of the light band and the tail-lamp ribs (taken from one photo).
- 8-hole flat alloys. Twin exhaust tips on the right, tucked under the bumper.
- Paint names and shades. The two-tone lower body ("Sacco plates") colour.
- The Latvian plate: white with black letters, no flag or country strip, text `AK-1994` is made up.

## Not modelled
Interior (the glass is opaque and painted with a sky gradient), wipers, aerial, the pop-up parking rods on the rear wings of 1991-93 cars, headlamp washers, door-handle detail, number-plate lamps.
