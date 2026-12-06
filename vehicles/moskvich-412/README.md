# Moskvich-412 (IZh-412IE-028, Izhevsk build 1982–1997)

A procedural low-poly model in the project's PS1 / Colville style. It has **876 triangles** (972 with the roof rack): the body is one mesh, and each wheel is 48 triangles in its own mesh. Everything is drawn with one 256×160 texture atlas, which the module paints in code at load time (a canvas, 15-bit colour, nearest filtering). Nothing external is loaded, and no photo is used as a texture.

I chose the Izhevsk build because it was the Moskvich-412 still being made in the 1990s, so it is the one most likely to be on a Riga street in 1994.

**Rev 2 (2026-12-05)** redrew the car from reference photos on Wikimedia Commons: the profile, the glass, the lamps and the bumpers. See "What changed in rev 2" below.

## Use
```js
import { createMoskvich412, PAINTS, DIMENSIONS } from './moskvich412.js';
const car = createMoskvich412({ color: 'beige', plate: 'AB-4120', mudflaps: true, roofRack: false });
scene.add(car);   // metres, +Y up, forward = -Z, origin = ground under the centre of the footprint
// roll:  car.userData.wheels.forEach(w => w.spin.rotation.x -= metres / w.radius);
// steer: car.userData.wheels.filter(w => w.front).forEach(w => w.object.rotation.y = angle);   // + = left
```
Options: `color` (a key of `PAINTS`: skyBlue, beige, white, cherry, green, orange, navy, or an `[r,g,b]` array), `plate` (A–Z, 0–9, `-`, up to 8 characters), `mudflaps`, `roofRack`. Geometry is cached and shared between cars. The atlas is cached per colour and plate.

`userData` follows the shared vehicle convention: `slug`, `variant`, `dims`, `wheels` (`[{object, spin, radius, front}]`, pivot groups named `wheel_FL`/`FR`/`RL`/`RR`), and `guesses`. Materials are plain `MeshLambertMaterial` (three r0.187), like the landmark modules. Lighting is not baked, so the car takes the scene's sun and its shadows. `userData.atlas` exposes the texture if the game wants to switch to the shared Colville material later.

Viewer: serve the `vehicles/` folder (the viewer loads three from `../vendor/`) and open `moskvich-412/index.html`. Drag to orbit, use the mouse wheel to zoom, press `1`–`7` for the paints, `K` for the roof rack, `S` to spin, `R` for 240p and `P` for the Colville post pass. The post pass does saturation, lifted blacks, cream whites, stipple and the 15-bit dither. Vertex jitter and affine warp are off, as the project rules require. URL parameters: `?yaw=&pitch=&dist=&color=&rack=1&lowres=0&post=0&hud=0`.

## Reference photos used (Wikimedia Commons, looked at only, not copied)
- `IZH-412 Latvia (34643659281).jpg`: Latvian-plated IZh-412-028, front three-quarter view. Used for the grille, the lamps, the bumper, the over-riders, the plate and the side glass.
- `Izh Moskvich 412 orange rear.jpg`: rear three-quarter view. Used for the tail lamps, the fins, the fuel flap, the boot lid and the rear bumper.
- `M-412IE-1974-76-side-view.jpg`: a nearly square-on side view of the same 412IE body. I measured the overhangs, the heights, the windscreen and roof positions, and the door lines off it.
- `IZH-412-late.jpg`, `412-Grille-restyled-IZH.jpg`, `IZh-412 grey colored (front view).jpg` and `Moskvich in Tallinn.JPG`: cross-checks.

## What changed in rev 2
- **Proportions.** The cabin moved about 0.3 m forward. The windscreen base is now 0.60 m behind the front axle, and the roof runs from 0.92 m to 2.30 m behind it, so there is a long, flat boot of about 0.85 m. The front overhang is now 0.72 m and the rear 1.06 m (it was 0.78 m and 0.99 m). The hood rises from 0.86 m at the nose to 0.975 m at the cowl, under a lip that overhangs the grille. The belt is about 0.98 m high. The wheel arches are tighter and the tyre radius is 0.30 m.
- **Glass.** There are no front quarter vents (the photos of 028 cars show none). The C-pillar is slim at the roof and wider at the base. The window frames are bright, and a bright belt moulding and a sill moulding run along the side.
- **Front lights.** The old model had four round lamps, but the IZh-028 has **one round 7-inch headlamp per side**. Each lamp is its own 10-sided lens, 1.5 cm proud, in a black square surround on a full-width black grille. Outboard of it sits a corner lamp with **amber over clear**, and it wraps round the wing corner.
- **Rear lights.** Each horizontal tail lamp is in a bright frame with four segments, from inner to outer: clear (reverse), red, amber, red. **Small fins** on the rear wing tops end in **amber triangle lamps**. The boot lid's shut line comes down to just above the tail lamps, and a fuel filler flap sits above the plate on the car's left.
- **Bumpers.** Chrome blades with wrap-round ends, now with **black rubber over-riders** at the front and rear. The plate sits on the front bumper between the over-riders.
- **Plate.** The plate is now a 1992–2004 Latvian plate: a small red-white-red flag over "LV" at the left.
- **Smaller details.** Flush door handles sit high, at the rear edge of each door. There is a round side repeater on the front wing, and the mirror sits at the front top corner of the driver's door.

## What's sourced and what's guessed
**From sources:**
- From the ru.wikipedia Moskvich-412 infobox: length 4.25 m, width 1.55 m, height 1.48 m, wheelbase 2.40 m, front and rear track 1.27 m, ground clearance 173 mm. The model is 4.25 m over the over-riders and 4.22 m over the bumper blades.
- Also from ru.wikipedia: the Izhevsk 412IE kept round headlamps, and the rectangular GDR lamps went on Moscow (AZLK) cars. The 1982 "412IE-028" brought a black grille and recessed door handles. Headrests came in 1984.
- Tyres are 6.45-13 / 165 R13.
- From the photos: everything listed under "What changed in rev 2", and the proportions within the limits below.

**Still guessed:**
- The overhangs and every height are read off photos taken with an ordinary (slightly wide) lens. Expect errors of a few centimetres, more at the ends of the car.
- The windscreen and rear window rake, the exact roof length and the C-pillar shape.
- The exact door shut lines, and the positions of the handles and the side repeater.
- The grille pattern. The 028 had more than one grille: one photo shows a bright grille. I drew fine black horizontal bars and a small IZh badge.
- The tail lamp segment widths, and which segment is amber in the main lamp. The fin lamps are clearly amber.
- The fuel flap size and position.
- The steel wheels with small chrome hubcaps, a mirror on the driver's door only, the mud flaps and the roof rack are typical period touches, not checked against a specific car.
- The Latvian plate layout is drawn from one photo (an `LV` plate on a 412), not from a specification.
- All paint colours are period Soviet shades, toned down to fit the Colville palette.

## Previews
- `preview-front34.png` and `preview-front34-240p.png`: front three-quarter view, without and with the 240p post pass.
- `preview-front.png` and `preview-rear.png`: straight-on front and rear, to check the lamps.
- `preview-side.png`: left side.
- `preview-rear34.png`: rear three-quarter view.
- `preview-paints-240p.png`: beige, cherry, white (with the roof rack) and green.
- The coplanarity guard passes: `node game/pipeline/check_coplanar.mjs vehicles/moskvich-412` reports 0 coplanar pairs.
