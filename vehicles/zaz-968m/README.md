# ZAZ-968M "Zaporozhets" (1979–1994)

A procedural low-poly PS1-style model of the last air-cooled, rear-engined Zaporozhets, as it looked on Riga streets in the 1990s. It has **2,050 triangles**, uses one Lambert material, and has one 512×256 texture atlas that is generated in code with nearest filtering. Nothing external is loaded.

## Use
```js
import { createZaz968M, COLORS } from './zaz968m.js';
const car = createZaz968M({ color: 'dustyBlue' }); // dustyBlue | cream | sage | ochre | red | white, or [r,g,b] 0..255
scene.add(car);
```
- Units are metres, +Y is up, forward is **-Z**, and the origin is at ground level in the centre of the footprint.
- The group's children are `body` (shell, bumpers, mirror) and `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR`. Each wheel is centred on its hub, so you can spin it with `rotation.x` and steer it with `rotation.y`.
- `car.userData` follows the shared vehicle convention: `slug`, `dims`, `variant`, `wheels` (`[{object, radius, front}]`, rotation order YXZ so steer and spin combine), `guesses`, plus `spec`, `triangles` and `axles.frontZ / rearZ`. The driver sits on the left (-X).
- The texture for each colour is cached, so many cars of the same colour share one texture.

To view it, serve the `vehicles/` folder (the viewer loads three r187 from `../vendor/`) and open `zaz-968m/index.html`. Controls: drag to orbit and use the wheel to zoom. `C` changes the colour, `W` rolls the wheels, `P` turns the project grade on and off (62% saturation, lifted blacks, stipple, 15-bit dither), and `R` switches 240p on and off. There is no vertex jitter or affine warp, as the art direction asks. URL parameters: `?yaw=&pitch=&dist=&color=&ps1=0&lowres=0`.

Previews: `preview-front-34.png`, `preview-rear-34.png` and `preview-colours-*.png` are at 240p with the grade. `preview-side.png`, `preview-front.png`, `preview-rear.png` and `preview-front-34-hires.png` are clean renders for checking the shape.

## From sources
- **Dimensions:** length 3,765 mm, width 1,490 mm, height 1,400 mm, wheelbase 2,160 mm, track 1,228 mm front and 1,212 mm rear, tyres 6.15-13 (wheel radius 0.30 m). Sources: [auto-data.net](https://www.auto-data.net/en/zaz-968m-1.2-v4-42hp-13958) and [Wikipedia](https://en.wikipedia.org/wiki/ZAZ_Zaporozhets).
- **Traits of the 968M:** no side air scoops ("ears"), a slotted intake in each rear wing, large rectangular tail lamps, a convex front panel, bumpers with a rubber strip and plastic ends, two front-hinged doors, a front luggage lid and a rear engine lid. Sources: [ruwiki ЗАЗ-968](https://ru.ruwiki.ru/wiki/ЗАЗ-968) and [classicretrocar.ru](https://classicretrocar.ru/sssr/zaz-968m-istoriya.html).

## Measured from photos (pass 2, 2026-12-05)
The photos were only looked at and measured; none of them is used as a texture. All are on [Wikimedia Commons](https://commons.wikimedia.org/w/index.php?search=ZAZ-968M&title=Special:MediaSearch&type=image): a straight side view ("Moscow, Gagarina Square - ZAZ-968M"), a straight front view ("Sventoji Zaporozec 968M 2"), front and rear three-quarter views ("ZAZ-968M-Gdynia-front view" and "-stern view"), and rear three-quarter views from Tashkent.
- **Overhangs:** front 0.64 m and rear 0.965 m. The first pass had 0.72 m and 0.885 m, so the wheels have moved forward by 8 cm.
- **Profile:** the belt crease runs level all the way round, at 0.745 m at the nose and 0.79 m at the tail. The front lid is high and almost flat (0.90 to 0.95 m) and rounds over a vertical nose. The windscreen is raked at about 48 degrees, from 0.955 m to 1.385 m. The roof is flat at 1.40 m. The rear window is steep (about 54 degrees), and the long engine lid falls from 0.985 m to 0.85 m before rounding over a vertical tail. There is a 16 cm shoulder between the crease and the side glass.
- **Glass:** one-piece door glass with no quarter-light, a slim B-pillar at the back of the door, a large rear quarter glass whose back edge leans forward, and a C-pillar that widens toward the belt.
- **Front lights:** round headlamps with chrome bezels sit right at the corners of the nose, with their centres 0.60 m up. Rectangular amber indicators sit just inboard of them, at the same height. Between the indicators runs a chrome trim strip with a black band and the "968M" badge. There is a small amber side repeater on each front wing. The lamps are now real geometry standing 2 to 4 cm proud of the nose, not paint.
- **Rear lights:** a wide rectangular cluster at each corner, just under the crease, with a chrome frame. The plate sits between the clusters, with a chrome plate lamp above it.
- **Details:** a chrome moulding along the crease. The door handle sits just above the crease at the back of the door. The rear-wing intake is a low horizontal panel with vertical slots behind the rear wheel. There is a pair of louvre fields at each rear corner of the engine lid, a row of heater-intake slots in front of the windscreen, and big domed chrome hubcaps.

## Still guessed
- Heights are measured to about ±3 cm. They come from one side photo, scaled to the factory height of 1,400 mm.
- The plan-view rounding of the nose and tail, and how far the side glass leans in (tumblehome). Only front photos were available for these.
- The rear-wing intake has about 14 slots, and the exact slot count and size of the engine-lid louvres are not checked.
- The order of the tail-lamp segments (red, white reverse, red, then amber at the corner) was read from two small photos.
- The "968M" badge is drawn as blocks, not as the real script.
- One black mirror on the driver's door. The photos show black or chrome mirrors, on either door.
- A chrome bumper bar with black corner pieces. Many cars in the photos have all-black bumpers.
- 1990s Latvian single-line plates, front (on the bumper) and rear, with blocks instead of characters.
- Paint presets and sill grime.
- **Not modelled:** the interior (the glass is opaque, with faint seat shapes), the exhaust, and wipers and door handles as geometry (they are painted on).
