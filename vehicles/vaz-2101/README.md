# VAZ-2101 "Zhiguli" (Kopeyka)

A procedural low-poly model of the VAZ-2101 sedan (built 1970 to 1988, still everywhere in 1990s Riga). It has **1,632 triangles** (body 1,344, four wheels 288) plus a 2-triangle contact shadow. All textures are generated in code (16 to 128 px, nearest filtering, 15-bit colour). Nothing external is loaded.

## Use
```js
import { createVaz2101, VAZ2101_COLOURS } from './vaz2101.js';
const car = createVaz2101({ colour: 'coral', plate: 'KM-2101' });   // colour: name, [r,g,b] sRGB 0..1, or '#rrggbb'
scene.add(car);
car.userData.wheels[0].object.rotation.x -= 0.1;   // roll; front wheels (front: true) steer with rotation.y
car.userData.setColour('sky');              // repaint (shared materials of this one car)
```
Convention: ES module (three r0.187), returns a `THREE.Group`, metres, +Y up, front along **-Z**, driver's side at -X, origin at the centre of the footprint on the ground. Lambert materials, flat-shaded faces.
Colours: `beige` (default), `white`, `coral`, `sky`, `green`, `ochre`, `navy`. Option `shadow: false` hides the dithered contact shadow.
`userData`: `slug`, `dims`, `variant`, `guesses`, `wheels` ([{object, radius, front}], groups named wheel_FL/FR/RL/RR, rotation order YXZ), `body`, `shadow`, `materials`, `triangles`, `axles`, `setColour()`.

**Viewer:** serve the `vehicles/` folder (for example `python3 -m http.server`) and open `vaz-2101/index.html`. Drag to orbit, wheel to zoom, `C` cycles colours, `P` toggles the Colville grade and dither, `R` toggles 240p, `W` rolls the wheels. URL parameters: `yaw pitch dist ty tz colour lineup=1 ps1=0 lowres=0`. The viewer uses the STYLE light tokens and the POST_FS grade from `art-direction/colville-ps1.js`, ported to r187. three is loaded from `../vendor/`.

Previews (240p, graded): `previews/front34.png`, `rear34.png`, `side.png`, `front.png`, `rear.png`, `top.png`, `lineup.png` (all seven colours).

## What's from sources and what's guessed
Second pass (2026-12-05): reworked from reference photos. The main fixes were the overhangs (the old model had them nearly the wrong way round), a longer and further-back greenhouse with a short, high trunk deck, the real lamp layout front and rear, and the side glass split.

**References used** (looked at only; nothing from them is in the model or its textures):
- Side, right-front and right-rear photos of one Lada 1200L in Kerava, Finland, on Wikimedia Commons: [side](https://commons.wikimedia.org/wiki/File:Lada_1200L_in_Kerava,_Finland_(side_view).jpg), [front 3/4](https://commons.wikimedia.org/wiki/File:Lada_1200L_in_Kerava,_Finland_(right-front_view).jpg), [rear 3/4](https://commons.wikimedia.org/wiki/File:Lada_1200L_in_Kerava,_Finland_(right-rear_view).jpg).
- A 4-view line drawing on [the-blueprints.com](https://the-blueprints.com/blueprints/cars/lada/3472/view/vaz_2101) (low-res preview only).

**Factory figures:** length 4,073 mm, width 1,611 mm, height 1,440 mm, wheelbase 2,424 mm, track 1,349 mm front and 1,305 mm rear, tyres 155SR13 (radius about 290 mm), ground clearance 170 mm.

**Measured off the photo and drawing** (scaled from the known length, height and wheelbase; both sources agree within about 3 cm):
- Front overhang 610 mm, rear 1,039 mm (axles at z -1.427 and +0.998).
- Windscreen base 1.05 m behind the front bumper, roof 1.42 to 2.95 m, rear window base 3.32 m.
- Belt line 975 mm, arch tops about 630 mm, bumpers 400 to 470 mm.
- Side glass: broad A-pillar foot, a vertical vent divider in each front door, B-pillar at z +0.015 to +0.085, a triangular fixed quarter glass at the back of each rear door, and a wide sheet-metal C-pillar.
- Door shut lines: front door from z -0.95, rear door edge straight down at z +0.76 then curving forward round the rear arch.
- Front: the hood nose overhangs a recessed chrome grid grille; a round headlamp in a chrome ring at each end of it; a vertical badge in the middle; rectangular amber parking/indicator lamps in chrome frames **under each headlamp** (above the bumper, not below it); slots in the apron; the plate hangs below the bumper.
- Rear: wide, low tail lamps in chrome frames at the corners just under the trunk-lid line, red inboard and amber outboard; a small square reverse lamp under each; the plate on the panel between them; the trunk lock on the lid edge; the plate lamp on the bumper.
- Side: a small round amber marker near the front of each front wing; pull handles at the rear of each door; a square painted fuel flap on the right rear wing; chrome drip rails.

**Still guessed** (please correct anything that looks off):
- Height: 1,440 mm is used (some listings say 1,382 mm). Body heights other than overall height come from one photo: hood 850 to 945 mm, trunk 955 to 905 mm, crease 800 mm.
- The wheel arch radius (340 mm), and the rim and hubcap sizes.
- The grille's bar count and spacing, and the apron slot layout.
- Reverse lamps under both tail lamps. The drawing shows two; on the photographed car, one side is covered by a badge.
- The front overriders are kept because early cars had them. Many later cars in photos don't.
- The plate is white with black text and a small red-white-red flag. The real 1990s Latvian format and layout are not checked. The text `KM-2101` is a placeholder.
- The paint colours are muted to the Colville palette. The names (`coral`, `sky` and so on) are mine, not factory names.
- Left out: the interior (the glass is opaque), chrome window frames, the wipers' exact shape, the antenna and the mud flaps.
