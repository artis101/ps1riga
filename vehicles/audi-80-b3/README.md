# Audi 80 B3 saloon (1986–1991)

Low-poly PS1-style model of the four-door Audi 80 B3 (Typ 89), the rounded "aero" 80 that was one of the most common used imports on Riga streets in the 1990s. Everything is generated in code: geometry and a 256×512 painted texture atlas. No manufacturer logos, rings or lettering anywhere.

Pass 2 (2026-12-05) rebuilt the shape from a scaled four-view drawing and period photos (see Sources).

## Files

- `audi80b3.js`: ES module, `createAudi80B3({ paint, shadow })` returns a `THREE.Group` (three r0.187).
- `index.html`: viewer (loads three from `../vendor/`). Orbit, preset views, paint swatches, PS1 output toggle (240 lines, 15-bit ordered dither, Colville black/white limits), rolling wheels and steering demo. `?lineup=1&view=lineup` shows all six paints, `?ui=0` hides the panel for clean screenshots.
- `preview-*.png`: front ¾, rear ¾, side, front, rear (full-res, PS1 output off) and street/lineup at 240p with PS1 output on.
- `preview-check-drawing.png`: orthographic side / front / rear renders with the reference drawing's lines traced over them in red, at the same scale. This is a check image only; the drawing is not used as a texture.

## Convention

Metres, +Y up, forward along −Z, origin on the ground under the middle of the car. Children:

| name | what |
|---|---|
| `body` | shell, glass, bumpers, mirrors, exhaust: one mesh, one material, one draw call |
| `wheel_FL/FR/RL/RR` | separate meshes positioned at the hubs, axis X, so they can spin and steer |
| `shadow` | dithered 1-bit contact shadow 1.5 cm above y=0 (`shadow: false` to omit) |

`car.userData`: `triangles` (1,468 without the shadow quad), `spec`, `axles`, `sources`, `guesses`, `setWheelSpin(angle)` (angle = distance / 0.30 m), `setSteer(angle)` (+ = left). Paints: `tornado` (red), `alpine` (white), `silver`, `navy`, `emerald` (default), `beige`, or any `[r,g,b]` 0..255.

Material is `MeshLambertMaterial` with a nearest-filtered atlas (no mipmaps, so atlas regions cannot bleed). No vertex jitter or affine warp. Coplanarity guard: `node game/pipeline/check_coplanar.mjs vehicles/audi-80-b3` passes (0 pairs).

## Sources

- Dimensions: length 4,393 mm, width 1,695, height 1,397, wheelbase 2,546, track 1,411 front / 1,430 rear ([auto-data.net](https://www.auto-data.net/en/audi-80-b3-typ-89-89q-8a-1.8-s-88hp-4587)). Tyres 175/70 R14 (radius 0.30 m).
- Shape: the free 1987 Audi 80 B3 sedan four-view drawing on [getoutlines.com](https://getoutlines.com/blueprints/205/1987-audi-80-b3-sedan-blueprints). Its side view scales to 4,393 mm long and 1,397 mm high within 1%, so every profile in `audi80b3.js` was measured off it: overhangs (0.877 m front / 0.970 m rear), bonnet and boot heights, windscreen and rear-screen positions and rake, roof crown, belt line (about 0.96 m), body taper in plan, side-glass layout, door shut lines, lamp, grille, bumper and plate positions.
- Details and colours: B3 saloon photos on [Wikimedia Commons](https://commons.wikimedia.org/w/index.php?search=Audi+80+B3&title=Special:MediaSearch&type=image) (front and rear).

What pass 2 changed, all from those sources:
- Cabin about 25 cm longer: windscreen base moved forward to z −0.97, roof front edge to −0.40, rear screen base back to 1.67. The old model had a short cabin and a long low bonnet.
- Higher, rounder nose (bonnet 0.75 m at the front edge, was 0.70), and a plan view that tapers towards both ends.
- Narrower roof with more tumblehome (roof edge at ±0.53 m), and a new shoulder point in the body section.
- Side glass: black mirror sail, front door glass leaning with the A-pillar, black B-post, rear door with a small fixed vent pane behind a slanted bar, wide body-colour C-pillar.
- Headlamps: one wide rectangular lens per side (0.60 to 0.74 m high, x 0.41 to 0.75), amber indicator at the outer end wrapping round onto the wing. Grille between them, same height, plain.
- Tail lamps: full-height band 0.67 to 0.86 m, amber outboard (wrapping round the corner), red, then a small clear reversing lamp. The rear plate is now on the tail panel between the lamps (it was in the bumper, which was wrong), with the boot-lid cut line round it. The old red reflector panel is gone.
- Bumpers: deeper dark-grey wrap-round mouldings reaching back to the wheel arches; front plate plus three slots below it; plain rear with a rubbing band. Dark side strip at bumper height from arch to arch.
- Fuel flap on the right rear wing only (the right side now has its own atlas strip), feature crease from headlamp top to tail-lamp top, door handles and shut lines at the drawing's positions, sunroof removed (the base car had none).

## Still guessed

- The drawing is a third-party trace, not a factory print. The model follows it to about 2 cm, which is as good as the drawing.
- How round the nose and tail are in plan inside the bumpers.
- Lamp lens detail: reflector shape, flutes and ribs, and the exact split between amber, red and clear segments.
- Grille slat count and surround, front bumper slot shapes, door handle and fuel-flap sizes.
- Dark grey bumpers and side strip (base trim; many B3s had body-colour bumpers).
- Steel wheels with plain plastic trims (the drawing shows alloys; photos show both).
- Single tailpipe on the left (the side varied by engine). Left-hand drive.
- Number plates: generic white plate with black border and dash "characters". Real 1990s Latvian plate format not checked.
- Paint palette: muted versions of typical period colours, toned to the Colville palette, not factory paint codes.
- Seats and heads behind the glass are dark shapes painted on opaque glass (no interior).
