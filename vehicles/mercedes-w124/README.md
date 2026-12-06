# Mercedes-Benz W124 saloon (second pass, refined from photos)

The 1985-1995 E-Class saloon, the classic 1990s used import on Riga's streets. Low-poly, PS1-era, all geometry and textures generated in code. No badges or lettering (no star on the grille, no model script).

- `mercedes-w124.js`: ES module (three r187). `createMercedesW124({ paint })` returns a `THREE.Group`. `paint` is a preset name (`silver`, `black`, `blue`, `ivory`, `red`, `green`, `beige`) or an `[r,g,b]` tint.
- `index.html`: viewer (drag to orbit, scroll to zoom, paint swatches, rolling wheels). URL options: `?view=side&paint=black&ps1=0&ui=0`.
- `preview-*.png`: 240-line renders through a Colville-style grade. `preview-before-after-side.png` shows the first pass (top) against this one (bottom).
- The viewer loads three r187 from the shared `vehicles/vendor/`.

## Convention

Metres, +Y up, forward is -Z, origin on the ground at the centre of length and width. 1,020 triangles: body about 875 (one mesh), each wheel 36. One material and one 256x256 atlas with nearest filtering.

- Shared vehicle convention: children `body` and `wheel_FL/FR/RL/RR` (hub pivots, driver on the left at -X). `group.userData` has `slug`, `dims`, `variant`, `wheelRadius`, `wheels: [{object, radius, front, key}]`, `triangles` and `guesses[]`.
- `spinWheels(car, metres)` rolls the wheels and `steer(car, radians)` turns the front ones. Wheel groups use rotation order YXZ, so steering and spin combine correctly.
- Tint mask, same idea as `art-direction/colville-ps1.js`: texture alpha 255 takes the paint tint (vertex colour), and alpha 128 stays untinted (glass, chrome, rubber, grey cladding, lamps). The Lambert material is patched for this (`w124Material()`).
- Colours are display-space values for `renderer.outputColorSpace = LinearSRGBColorSpace`, like the shared Colville pipeline. Through an sRGB output they come out lighter.
- No coplanar faces. Lamps and plates stand 10 to 15 mm proud and have side walls. The viewer uses a 0.2 m near plane.

## Sources

Published W124 saloon figures: length 4,740 mm, width 1,740 mm, height about 1,440 mm (varies by variant, 1,425 to 1,451), wheelbase 2,800 mm, track 1,497 mm front and 1,491 mm rear, 195/65 R15 tyres (auto-data.net, Wikipedia).

Reference photos (looked at only; nothing from them is in the model or textures), all on Wikimedia Commons:
- "1994 Mercedes-Benz E200 2.0 Side.jpg": a near-straight side view, used to measure overhangs, glasshouse stations, belt, bonnet, boot, arch and cladding heights. Pixels were scaled by the wheelbase and the tyre diameter, with a correction for perspective (the rear wheel is about 12% nearer the camera).
- "1987-1988 Mercedes-Benz 230E (W124) Sedan (15-07-2018) 01 to 07.jpg": straight front and rear views and four 3/4 views, used for grille, headlamp, indicator, tail lamp, plate, bumper and exhaust layout.

What changed from the first pass:
- Overhangs are now 0.74 m front and 1.20 m rear (they were 0.86 and 1.08). The long rear overhang and short nose are a W124 trait.
- The glasshouse moved forward and grew. The windscreen base is at 1.39 m from the nose (was 1.78), the A-pillar top at 2.03, the B-pillar at 2.42 to 2.50, the rear-door vent bar at 3.05, and the C-pillar top at 3.39. The rear window base is at 3.87, which leaves the long boot deck.
- Side glass now has its own top edge under a painted roof rail. The rear quarter glass ends on the sloping front edge of a painted C-pillar.
- The belt line rises from 0.935 m to 0.99 m toward the tail, and the boot deck sits at about 1.05 m. The bonnet nose is at 0.80 m, and the arch crown at about 0.69 m.
- Front: a wide chrome grille (0.71 m, with bold louvres and a centre bar) sits between large fluted headlamps (0.42 m each, including the indicator). The amber indicators are at the outboard ends and wrap round the corners. The headlamp units are shallow boxes with a body-coloured top lip.
- Rear: wide ribbed tail lamps (0.37 x 0.185 m). Each has a clear inboard and amber outboard band on top and red below, and wraps onto the rear quarter. The plate sits between the lamps on the boot lid, and the shut line drops beside the lamps to the bumper.
- The grey cladding top was raised to 0.525 m, level with the bumper tops. The shoulder crease is at 0.745 m. An amber side repeater was added on the front wing.

## Guesses (please correct)

- **Measurements are from photos**, not factory drawings. Expect about 3 cm of error on stations and heights. No factory overhang figure was found.
- **Grey "Sacco" side cladding and bumpers**: this is the 1989-93 look in a contrasting grey. Many cars had body-coloured cladding (after the 1993 facelift especially), and 1985-88 cars had no wide cladding at all.
- **Front**: this is the pre-1993 separate chrome grille. The reflectors inside the headlamp are simplified to two round bowls behind the fluted lens.
- **Tail lamps**: the band layout comes from photos. Which side carries the rear fog lamp has not been checked.
- **Wheels**: a silver 15-hole look. Many cars ran steel wheels with covers or 8-hole alloys instead.
- **Number plate**: a white plate with anonymous glyph blocks. No real registration format has been checked against 1990s Latvian plates.
- **Exhaust**: a twin-pipe tip on the left, as on the photographed 230E. Other engines differ.
- **Interior**: none. The glass is opaque, which is period-appropriate for a PS1 car.
- **Paint presets**: plausible period colours, toned for the Colville palette. They are not factory paint codes.
