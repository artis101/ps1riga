# VAZ-2108 "Sputnik" / Lada Samara, 3-door hatch

A procedural low-poly model in the project's PS1 + Colville style. It has 664 triangles (body with mirrors, tail pipe, number plates and arch liners, four wheels at 40 each, and a 2-triangle contact shadow), one 256x128 texture atlas generated in code and two Lambert materials. Nothing external is loaded.

**Second pass (2026-12-05):** the side profile, glass, overhangs, track, mirrors and every lamp were re-traced from the factory dimension drawing and checked against period photos (sources below). An orthographic render of the model was overlaid on the drawing's side, front and rear views to check the fit.

## Use
```js
import { createVaz2108, VAZ_COLORS } from './vaz2108.js';   // needs 'three' (r187) in the import map
const car = createVaz2108({ color: 'seablue', plate: 'AB-1994', shadow: true });
scene.add(car);
car.userData.wheels[0].object.rotation.y = 0.3;   // FL: steer about Y, spin about local X
```
- Metres, +Y up, the car faces -Z, +X is its right side. The origin is on the ground at the middle of the footprint.
- Children: `body`, `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR` (pivots at the hubs) and `contactShadow` (a 1-bit cutout 2 cm above the ground).
- `userData` follows the shared vehicle convention: `slug`, `dims {length, width, height, wheelbase}`, `variant`, `wheels` (`[{object, radius, front, key}]`), `guesses[]`, plus `trackFront`, `trackRear`, `wheelRadius` and `triangles`.
- Colours (`VAZ_COLORS`): cherry (default), red, white, asphalt, seablue, beige, green, graphite, or pass a linear `[r,g,b]`.
- The geometry is non-indexed with position, normal and uv, so the shared `colvilleBake()` can bake light into it as well.
- No coplanar faces: the greenhouse sinks 1 to 2 cm into the beltline and the mirrors sink into the door. Seams and lamps are painted into the texture. The two number plates are their own quads (so the text gets 1.6 cm texels and stays readable) and stand 1.5 cm or more proud of the bumper and the tailgate recess. `node game/pipeline/check_coplanar.mjs vehicles/vaz-2108` passes.

**Viewer:** `index.html` (serve `/mnt/project-files/` and open `vehicles/vaz-2108/`). Drag to orbit, wheel to zoom, `C` cycles colours, `D` drives the wheels and steers, space starts a turntable, `P` toggles the Colville grade and dither, `R` toggles 240p. URL options: `?yaw=&pitch=&dist=&color=&lowres=0&post=0&lineup=1&clean=1`.

**Previews:** `preview-front34-240p.png`, `preview-rear34-240p.png`, `preview-front.png`, `preview-rear-240p.png` (all at 240p), `preview-side.png` and `preview-hires.png` (full resolution) and `preview-colours-240p.png` (all colours in a row).

## What's from sources and what's guessed
**From the factory dimension drawing** (Fig. 1 of the VAZ-2108 owner's manual, as reproduced at [vazbook.ru](https://www.vazbook.ru/en/09/2108/main/intro/obschie-svedeniya-ob-avtomobile): side, front, rear and plan views, all dimensioned): length 4,006 mm, height 1,335 mm, body width 1,620 mm (1,750 mm over the mirrors), wheelbase 2,460 mm, overhangs 785 mm front and 761 mm rear, track 1,390 mm front and 1,360 mm rear. Other sources quote a 1,650 mm width or a height up to 1,402 mm, which is for later versions. The tyres are 165/70 R13, so the wheel radius is 0.28 m.

Traced off the same drawing (read to about 1 to 2 cm): the whole side profile (bumper heights, lamp face, bonnet line, scuttle, windscreen rake, the long flat roof, the hatch angle, the short tail and the bumper shelf), the beltline, the door shut lines, the door glass and A-pillar line, the black B-pillar, the big quarter window whose rear edge follows the hatch, the mirror position, the side repeater and door handle positions, the two body creases at 0.73 m and 0.43 m, the arch size, the headlamp, grille, plate and bumper slot positions in the front view, and the tail lamp, plate and badge positions in the rear view. The plan view gives the greenhouse width at the belt and the roof.

**From period photos** (Wikimedia Commons, CC BY 4.0: [1987 VAZ-2108 Olympic, front](https://commons.wikimedia.org/wiki/File:1987_VAZ-2108_Olympic_red_front.jpg) and [1988 Lada Samara 1300SL, rear](https://commons.wikimedia.org/wiki/File:1988_Lada_Samara_1300SL_red_rear.jpg)): the headlamp blocks are clear rectangles with the indicator section at the outer end, and their outer edge leans in. The grille is body colour, with two black slots and a raised bar carrying the badge. The bumpers are deep and black and wrap back to the arches. Each tail lamp runs, from the inside out: dark red, then red over a white reversing lamp, then red, then an amber indicator that wraps round the corner. The plate sits in a recess in the tailgate between the lamps, with the tailgate shut line running over the lamps. The photos were only looked at. Nothing from them is in the texture.

**Still guessed:**
- The body sections between the traced outlines: how much the bonnet and roof crown, and how the nose and tail corners round off in plan.
- The indicator lens colour in the headlamp block. It is painted amber, but some cars had a clear lens there.
- The exact widths of the tail lamp sections, the number of grille and bumper slots, and the badge artwork, which is stylised.
- There's no fuel filler painted, because the side texture is shared by both sides.
- The paint shades: named after VAZ catalogue colours and toned down into the Colville palette, but not matched to swatches.
- The plates are white with black text in the 1990s Latvian `AB-1234` style, which is also unverified.
- There's no interior. The glass is opaque and tinted, as everywhere in the project.
