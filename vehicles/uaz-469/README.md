# UAZ-469 (soft top), Rīga 1990s

A low-poly model in the PS1 style, built entirely in code (`uaz469.js`). It has **1,208 triangles**: the body is 848, and each of the five wheels is 72. (Second pass, 2026-12-05: re-proportioned from reference photos.) It uses two materials: a 256 px body atlas and a 64×32 px wheel texture. Both are painted procedurally, use nearest filtering, and are Lambert-lit. Nothing external is loaded.

## Use
```js
import { createUAZ469 } from './uaz469.js';
const uaz = createUAZ469();                 // or { preset: 'pale' }, or { paint, canvas, rim, frame: [r,g,b] } (sRGB 0-255)
scene.add(uaz);
uaz.userData.setWheelState({ distance, steer });   // metres rolled, steer in radians (+ = left)
```
- Units are metres. The origin is on the ground at the centre of the overall length and width. +Y is up and the front faces **-Z**. The vehicle's right side is +X, and the driver sits at -X (left-hand drive).
- `userData` follows the shared vehicle convention: `slug`, `dims`, `variant`, `guesses[]`, `triangles` and `wheels[]`. Each `wheels[]` entry is `{object, spin, radius, front}`, where `object` is the hub pivot `wheel_FL/FR/RL/RR` that steers about Y and `spin` is the tyre mesh that rolls about its X. `setWheelState({distance, steer})` does both.
- Geometry, textures and materials are cached per colour set, so 20 UAZs share one GPU copy.
- The viewer is `index.html`. It loads three from `../vendor/`, so serve the `vehicles/` folder (for example with `python3 -m http.server`) and open `uaz-469/index.html`. Drag to orbit and use the wheel to zoom. Keys: `1`/`2` switch presets, `D` drives (wheels spin and steer), `R` toggles 240p, `G` toggles the Colville grade and `H` hides the HUD. URL options: `?yaw=&pitch=&dist=&preset=pale&steer=0.3&lowres=0&grade=0`. The viewer renders through a port of the shared `colvillePost` grade (saturation, lifted blacks, stipple and 15-bit dither) and uses the STYLE light tokens. It has no vertex jitter or affine warp. It uses a 24-bit depth buffer with a near plane of 0.2 m, and no two faces are coplanar.

## Sourced
These come from [Wikipedia](https://en.wikipedia.org/wiki/UAZ-469) and [auto-data.net](https://auto-data.net/en/uaz-469b-2.4-73hp-4x4-42795):
- length 4,025 mm, width 1,785 mm and wheelbase 2,380 mm
- height 2,015 to 2,050 mm with the soft top (the model is 2,045 mm)
- track 1,442 mm
- 215/90 R15 tyres (768 mm diameter)
- 300 mm ground clearance on the military 469 (the civilian 469B has 220 mm)

### Measured from photos (second pass)
Proportions were traced from these Wikimedia Commons photos, scaled to the 2,380 mm wheelbase (photos used as references only; nothing from them is in the textures):
- side, near-orthographic: [UAZ-469 Medical 2009 G1](https://commons.wikimedia.org/wiki/File:UAZ-469_Medical_2009_G1.jpg)
- front and front 3/4: [Havlíčkobrodský sraz veteránů 575](https://commons.wikimedia.org/wiki/File:III._Havl%C3%AD%C4%8Dkobrodsk%C3%BD_sraz_veter%C3%A1n%C5%AF_575.jpg), [… 584](https://commons.wikimedia.org/wiki/File:III._Havl%C3%AD%C4%8Dkobrodsk%C3%BD_sraz_veter%C3%A1n%C5%AF_584.jpg)
- a Riga UAZ: [Militians UAZ-469AP after reconstruction, Riga 2021](https://commons.wikimedia.org/wiki/File:Militians_UAZ-469AP_after_reconstruction,_Riga_2021.jpg)
- rear: a UAZ-469B for sale on classic-racing.fr (rear lamps, offset spare, rear door)

What changed against the first pass:
- **Body much lower on the wheels**: door sills at 0.40 m (were 0.62), belt 1.22, door frames 1.90, canvas peak 2.03.
- **Bonnet** higher and wider (1.30 at the nose to 1.35 at the cowl, ±0.72 m) with a crowned top, rolled edges and a rounded nose; it stands about 13 cm above the door belt, as on the real car. Five pressed louvres on each bonnet side.
- **Front wings** are full-width rounded fenders with a sloping shoulder and pulled-back front corners; **wheel arches** are flat-topped and round-cornered with a pressed lip standing proud of the body (was a trapezoid cut).
- **Windscreen** raked back 17 cm; door windows split into two sliding panes; front door's rear edge slants forward at the bottom, with the oval fuel flap in the B-post foot; external hinges on the leading edges.
- **Lights**: 7-inch headlamps with chrome rims in recessed bowls at ±0.56 m, 0.93 m high; round amber indicator domes below them at ±0.585 m, 0.77 m; amber side repeaters on the wings by the doors; vertical tail units (amber over red) at the tail corners, plus a number-plate lamp.
- **Grille**: upper mesh grille with the winged emblem, lower mesh grille and three slots (was 10 vertical slots).
- **Bumper**: black steel channel at 0.56–0.70 m with turned-back ends and two tow hooks on top; frame horns behind it. No rear bumper (tail crossmember, pintle hook and rear mud flaps instead).
- **Rear**: side-hinged rear door; spare wheel offset 0.23 m to the right; canvas has a wide rear window, two vertical straps and hem buckles; no side window in the rear quarter.
- **Wheels**: plain pressed disc (no vent holes); `pale` gets black wheels.

## Guessed (please correct from photos)
- **Heights and lengths** are scaled from single photos, so expect ±3 cm: sill 0.40, wing tops 1.10–1.15, bonnet 1.30–1.35, belt 1.22, door frames 1.90, roof 2.03 m; arch outlines and the windscreen rake were traced from one side photo.
- **Grille** is the post-1985 mesh type, which is what most 1990s UAZs wore; early 469s differ in detail.
- **Lamp sizes** are scaled from photos, not from parts drawings.
- **Spare wheel offset** comes from one rear photo.
- **Canvas**: strap positions, rear window size, hem buckles.
- **Wheels**: the tread is a generic chunky pattern, not a specific tyre.
- **Colours**: `army` is the Soviet khaki green with an olive tarpaulin. `pale` is an off-white civilian body with a dark green canvas and black wheels. Both are period-plausible tints, not paint codes.
- **Glass** is opaque, painted with a dark interior, a dash, seat backs, the top of the steering wheel and a sky reflection (no transparency, per the art rules). There is no modelled interior.
- **Left out**: number plates (mounts only, because 1990s Latvian plate placement on a UAZ is unchecked), the blackout lamp, the jerrycan, the antenna and the exhaust.
