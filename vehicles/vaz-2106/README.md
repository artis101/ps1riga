# VAZ-2106 (Žiguļi / Lada 1600)

A low-poly PS1-style model of the VAZ-2106 sedan, the most common car on 1990s Rīga streets. It has 1,238 triangles in 5 meshes (body plus 4 wheels) and 1 contact shadow. Everything shares one material and one 256×512 texture atlas, generated in code with nearest filtering. Nothing external is loaded.

## Use
```js
import { createVaz2106, VAZ2106_COLORS } from './vaz2106.js';
const car = createVaz2106({ color: 'beige', dirt: 0.55 });  // colour name, '#rrggbb' or [r,g,b]
scene.add(car);
car.userData.roll(metres);    // spin the wheels by the distance driven
car.userData.steer(radians);  // front wheels, + = left
```
Convention: ES module, returns a `THREE.Group`, metres, +Y up, the car faces −Z, and the origin is the centre of the footprint on the ground (bumper to bumper). It uses `import * as THREE from 'three'` and is tested with three r187 (the shared `vehicles/vendor/`).

Options: `color` (keys of `VAZ2106_COLORS`: pale-blue, beige, white, cherry, red, ochre, green, sea-blue, grey, brown), `seed` (texture noise), `dirt` (0 to 1, winter slush on the sills, default 0.55), `shadow` (false removes the contact shadow), `shadowColor`. Atlases are cached per colour, seed and dirt.

Children: `body`, `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR` (each pivots at its hub, spins about local X and steers about Y, rotation order YXZ) and `contactShadow`. `userData` follows the shared vehicle convention: `slug`, `model`, `variant`, `dims`, `wheelRadius`, `wheels` [{object, radius, front, key}], `triangles` and `guesses`. Meshes are plain BufferGeometry with position, normal and uv, so the street scene's `colvilleBake()` can bake them.

To view it, serve the `vehicles/` folder (for example `python3 -m http.server`) and open `index.html`. `ortho.html?v=side|front|rear|top` draws flat drawing-style views for checking proportions against the factory drawing (`preview-ortho-*.png`). It has view buttons, a colour picker, wireframe, roll and steer, and the Colville/PS1 output pass (240 lines, 62% saturation, lifted blacks, stipple, 15-bit dither). URL parameters: `?view=front34|rear34|side|front|rear|top|street&color=…&ps1=0&ui=0`.

## From sources (second pass, 2026-12-05)
- Factory dimensions: length 4166 mm, width 1611 mm, height 1440 mm, wheelbase 2424 mm, front track 1365 mm, rear track 1321 mm, 1700 mm over the mirror, tyres 175/70 R13 (wheel radius 0.2875 m). Spec tables such as [auto.ru](https://auto.ru/catalog/cars/vaz/2106/specifications/razmer-koles/) and [Wikipedia](https://en.wikipedia.org/wiki/VAZ-2106) agree on these (Wikipedia gives 4090 × 1370 mm without the overriders).
- Overhangs and the side profile come from the AvtoVAZ dimensioned drawing ([getoutlines.com](https://getoutlines.com/blueprints/13304/1976-lada-2106-1600-sedan-blueprints)): front overhang 650 mm and rear overhang 1092 mm. The first pass had guessed 780 and 940 mm, so the wheels have moved 13 cm forward. The hood, scuttle, roof, rear window and trunk heights were traced off the same drawing, along with the arch size (345 mm radius, top 645 mm), the beltline (about 920 mm), window tops (1300 mm), the door, pillar, quarter-vent and quarter-light positions, and the C-pillar vent (2965 to 3150 mm from the front).
- Lamps and grille follow the drawing and photos on Wikimedia Commons, for example [the front of a 2106 in Tallinn](https://commons.wikimedia.org/wiki/File:Lada_in_Tallin_2005.jpg), [a rear close-up](https://commons.wikimedia.org/wiki/File:%D0%A0%D1%8F%D0%B4%D1%8F%D0%BD%D1%81%D1%8C%D0%BA%D0%BE-%D1%83%D0%BA%D1%80%D0%B0%D1%97%D0%BD%D1%81%D1%8C%D0%BA%D0%B8%D0%B9_%D0%BD%D0%BE%D0%BC%D0%B5%D1%80.jpg) and [a 2106 passing in Tolyatti](https://commons.wikimedia.org/wiki/File:Avtozavodskiy_rayon,_Tolyatti,_Samarskaya_oblast%27,_Russia_-_panoramio_(19).jpg). They show four equal round headlamps set in one full-width black lattice grille with a chrome frame, a centre bar and the boat badge. The lamp centres are 415 and 593 mm off the centre line at a height of 643 mm. There are rectangular amber indicators under the grille, above the bumper, and amber repeaters on the front wings. The tail lamps are wide and sit in a recessed panel under a chrome strip. From the outside in, each has amber, then a red, clear and red block, then a big dark red block. A black plate-lamp block sits beside the rear plate, and the plate is mounted between the tail lamps. Red reflectors sit on the rear wings. The front plate is on the bumper between black overriders. The headlamps, indicators, tail lamps, plate-lamp blocks and repeaters are now separate pieces standing proud of the body, not paint.
- Other features: chrome bumper blades with a rubber insert and black wrap-round ends, a side moulding at 740 mm, a feature crease at 820 mm, flush chrome door pulls, front quarter vents, a fixed rear quarter light, two hood vents by the windscreen, the fuel filler on the right rear wing, and the mirror on the driver's side (left-hand drive). The photos were only looked at. All textures are still generated in code.

## Guessed (not checked against drawings or photos here)
- Heights are read off a scanned drawing with about 2 cm accuracy. The scan is stretched about 6% vertically, so heights were scaled to the 1440 mm total.
- Plan shape: the body is a straight-sided box with a 42 mm crown on hood, roof and trunk. The greenhouse is 740 mm wide at the base and 655 mm at the roof edge (half widths).
- The exact split and shades of the tail-lamp sections. The amber indicator lens colour (some cars have clear parking-lamp sections).
- Steel wheel slot and hub cap pattern, mud flaps, the aerial on the right front wing, the exhaust just right of centre.
- Plates: 1990s Latvian style, white with black characters and a small flag, with a made-up number "GA-4518". The real 1992–2004 plate layout is not verified.
- The colour list is a muted set inspired by late Soviet factory enamels, not exact AvtoVAZ paint codes.
- The contact shadow is an opaque dark octagon 2 cm above the ground (opaque, so there is no blending and no z-fight). Turn it off if a scene casts its own shadows.

## Known simplifications
- Glass is opaque and painted. The seats and head-rests are hints in the texture. There is no interior. Dark wheel-house liners stand in for the inner arches.
- Lamps are not emissive. A `lights` option (headlamps, brake lamps) can be added for night or dusk scenes.
- No coplanar faces: lamps, plates and trim stand at least 6 mm proud of, or are buried in, the body. `node game/pipeline/check_coplanar.mjs vehicles/vaz-2106` passes.
