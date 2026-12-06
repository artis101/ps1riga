# GAZ-24 Volga (second pass, fitted to the factory drawing)

`volga24.js` exports `createVolga24(opts)`, which returns a `THREE.Group` (three r187, vendored in `../vendor/`).
Open `index.html` through any static server (for example `npx http-server vehicles/`) to orbit it, switch paints, see the taxi and a line-up.

```js
import { createVolga24 } from './volga24.js';
const car = createVolga24({ color: 'ivory' });   // ivory, white, black, blue, green, cherry, grey, or any '#rrggbb'
const taxi = createVolga24({ variant: 'taxi' });
scene.add(car);
// driving: spin and steer
for (const w of car.userData.wheels) { w.object.rotation.x -= dist / w.radius; if (w.front) w.pivot.rotation.y = steer; }
```

Options: `variant` ('sedan' | 'taxi'), `color`, `overriders` (default true), `deer` (false default; 'badge' = small chrome deer on the hood nose, 'mascot' = tall GAZ-21 style), `plate` (text), `seed`.

## Conventions
Metres, +Y up, forward = -Z, driver on the left (-X). Origin = centre of the footprint at road level.
Body: one mesh per material; wheels: four groups (`wheel_FL` … in `steer_FL` … pivots), listed in `userData.wheels`.
About 3.0k triangles and 29 draw calls per car (13 of them wheels; the other cars in the set are 600 to 1,100 triangles, so this one is the detailed hero car). Lambert materials, nearest-filtered textures drawn in code, opaque painted glass, no vertex snapping or affine warp.
Decals and lamps sit at least 8 mm to 2 cm off the surface below them, so nothing is coplanar.

## Sourced
Factory dimensions: length 4735 mm, width 1800, height 1490, wheelbase 2800, track 1476 front / 1420 rear, 175/80 R14 tyres
([ultimatespecs](https://www.ultimatespecs.com/car-specs/GAZ/19986/GAZ-Volga-24.html), [auto-data](https://auto-data.net/en/gaz-24-2.4-95hp-13671)).
GAZ-24-01 taxi (from 1971): checker stripe on the doors; later taxis mostly lime-yellow ([Wikipedia summary](https://en.wikipedia.org/wiki/GAZ-24)).
The tall leaping-deer hood mascot belongs to the GAZ-21 and was dropped in 1962 ([Za Rulem](https://www.zr.ru/content/articles/931941-volga-gaz-m21-retrotest/)), so it is an option here, not the default.

Shape and lamps (second pass, 2026-12-05) were measured off the factory four-view drawing
([getoutlines.com, "1977 GAZ Volga 24 Sedan"](https://getoutlines.com/blueprints/4899/1977-gaz-volga-24-sedan-blueprints), scaled to 4735 mm / 2800 mm)
and checked against Wikimedia Commons photos ([1977-85 front](https://commons.wikimedia.org/wiki/File:GAZ-24_(2nd_generation)_%22Volga%22_(front_view).jpg),
[1977-85 rear](https://commons.wikimedia.org/wiki/File:GAZ-24_(2nd_generation)_%22Volga%22_(rear_view).jpg),
[1974 tail](https://commons.wikimedia.org/wiki/File:1974_GAZ-24_tail.jpg),
[Dresden car, side/front corner](https://commons.wikimedia.org/wiki/File:2014-03-23_Wolga_GAZ-24_in_Dresden_Pesterwitz.jpg)). No photo is used as a texture.
What changed against the first pass:
- Axles: front overhang 0.77 m and rear 1.17 m (was 0.88 / 1.05). Front arch roomy (r 0.43), rear arch hugs the tyre (r 0.37).
- Hood 5-8 cm higher with a centre bulge (1.04 m at the cowl), windshield ~41 deg, roof 1.49 m dipping to 1.44 m, long convex rear window, deck 0.97 -> 0.87 m.
- Greenhouse widths follow the front view (half-width 0.82 m at the beltline to 0.69 m at the roof edge).
- Character line at 0.79 m along the whole side; the waist chrome strip is gone (the real car has none). Door handles at 0.90 m.
- Window layout: front quarter vent, rear-door fixed divider, louvred C-pillar extractor vent, rear door edge curving round the arch.
- Front: headlamps at x +-0.695, y 0.725 (were 0.625 / 0.675), grille 30 chrome slats with the red deer shield, chrome strip below,
  white parking + wrap-round amber turn lamps between grille and bumper, amber side repeaters on the wings.
- Rear: tall vertical corner lamps (red / amber / reverse), ribbed chrome panel under the boot lid, plate in a dark recess (fuel filler behind it), red reflectors, script and boot badge.
- Bumpers at 0.41-0.52 m, overriders at +-0.28 m; plates now full size (520 x 112 mm) and no longer mirrored.
- Profile check: `ortho-check.html` renders an orthographic side or front (`?v=front`) view with the drawing's measurements as red dots;
  hood, glass, roof and deck are within ~2 cm of the drawing (`preview-blueprint-check.png`).

## Third pass (2026-12-06)
Artis: "it has two windshields". The convex rear window is two outline edges, and each edge got the whole glass texture with its chrome frame, so from behind it read as two stacked windows (a second windshield). Glass UVs now run over the whole pane, so it is one window with one frame (`preview-before-after-rear.png`, in-game, dusk).
Also: side glass 4 cm taller with a thinner roof band (matches photos), paint grain 8x finer (the hood no longer shows 12 cm blotches), rear overriders stop at 0.38 m instead of hanging to 0.31 m, tailpipe shorter and tucked under the bumper. API unchanged, 3,024 tris, coplanarity guard clean.

## Guesses (please check against photos)
- Plan-view corner rounding and the size of the hood's centre bulge.
- Trim is a 1977-85 car: deer shield on the grille, no hood badge (the small hood deer is still available as `deer: 'badge'`).
- Exact size of the turn/parking lamps and the round wing repeaters; the split of the tail-lamp lens (red / amber / clear).
- Red reflectors inboard of the tail lamps (seen on a 1974 car), rear overriders (on some cars only).
- Latvian 1990s plate format and text are placeholders.
- Taxi: lime-yellow shade, checkers along both doors, roof lantern, green "free" lamp in the right corner of the windshield.
- Dark cars get silver wheels; light cars get body-colour wheels.

## Not done yet
GAZ-24-10 facelift (1985: plastic-ended bumpers, new grille), estate (24-02), police livery, snow on the roof, lit lamps at night.

## Previews
`preview-front.png`, `preview-rear.png`, `preview-taxi.png`, `preview-street.png`, `preview-lineup.png` (240p PS1 output), `preview-side-hires.png` (full resolution, no post pass)
and `preview-blueprint-check.png` (orthographic side with the drawing's profile as red dots).
Rendered headless with playwright-core + Chrome (`--use-angle=swiftshader`).
