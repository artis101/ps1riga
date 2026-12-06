# Vehicles

## tatra-t3.js: ČKD Tatra T3SU coupled pair (Rīga, 1974 onwards)

Classic script for three.js r128. Load after `art-direction/colville-ps1.js` and `art-direction/colville-textures.js`.

```js
const set = TatraT3({cars: 2, livery: 'factory', route: '11', fleet: '2035'});  // THREE.Group
scene.add(set);            // metres, +Y up, centred on origin, drives towards +Z, rail top at y = 0
set.rotation.y = Math.PI;  // to drive towards -Z
```

Options: `cars` (1 or 2), `livery` ('factory' ivory over red, or 'riga' white over blue), `route`, `fleet`, `pole` (false to omit), `wire` (contact wire height, default 5.6 m). `set.userData.length` and `.front` give the set length and nose position. The track needs 1524 mm gauge; doors are on the right-hand side of travel only.

Checked against sources: 14.0 m body (15.2 m over couplers), 2.5 m wide, 3.05 m roof height, three four-leaf folding doors, 243 T3SU delivered to Rīga 1974-87, run in pairs with one trolley pole on the leading car and a cable to the second.
Not verified from 1990s photos: the livery in 1994, fleet number style, route board style.

## vaz-2108/: VAZ-2108 Samara, 3-door hatch

ES module for three.js r187 (`import { createVaz2108 } from './vaz-2108/vaz2108.js'`). Returns a THREE.Group: metres, +Y up, faces -Z, origin on the ground at the footprint centre. 602 triangles, wheels as separate child meshes (`userData.wheels`), 8 period colours. Viewer, previews and the list of guesses are in `vaz-2108/README.md`.

## vaz-2106/: VAZ-2106 Žiguļi (Lada 1600), sedan

ES module for three.js r187 (`import { createVaz2106 } from './vaz-2106/vaz2106.js'`). Same convention: metres, +Y up, faces -Z, origin on the ground at the footprint centre. 938 triangles, one material and one generated 256 px atlas, wheels `wheel_FL/FR/RL/RR` with `userData.roll()` and `userData.steer()`, 10 period colours and a `dirt` option. Viewer, previews and the list of guesses are in `vaz-2106/README.md`.

## audi-80-b3/: Audi 80 B3 (Typ 89), 4-door saloon 1986-91

ES module for three.js r187 (`import { createAudi80B3 } from './audi-80-b3/audi80b3.js'`). Same convention: metres, +Y up, faces -Z, origin on the ground at the footprint centre. 1,122 triangles, one material and one generated 256 px atlas, no badges. Wheels `wheel_FL/FR/RL/RR` (`userData.wheels`, `setWheelSpin()`, `setSteer()`), 6 period colours or any RGB, optional dithered contact shadow. Viewer, previews and the list of guesses are in `audi-80-b3/README.md`.

## vaz-2101/: VAZ-2101 Žiguļi (Kopeyka), sedan 1970-88

ES module for three.js r187 (`import { createVaz2101 } from './vaz-2101/vaz2101.js'`). Same convention: metres, +Y up, faces -Z, origin on the ground at the footprint centre. 1,418 triangles, Lambert materials with small generated textures, wheels `wheel_FL/FR/RL/RR` in `userData.wheels` as `{object, radius, front}`, 7 period colours or any RGB, a `plate` text option and an optional dithered contact shadow. Viewer, previews and the list of guesses are in `vaz-2101/README.md`.

## mercedes-w140/: Mercedes-Benz W140 S-Class "Kabans", long wheelbase

ES module for three.js r187 (`import { createMercedesW140 } from './mercedes-w140/mercedes_w140.js'`). Same convention: metres, +Y up, faces -Z, origin on the ground at the footprint centre. 1,248 triangles, one material and one generated 128 x 64 atlas, no badges or bonnet star. Wheels `wheel_FL/FR/RL/RR` (`userData.wheels`, `roll()`, `steer()`), 7 period paints, optional pre-1994 two-tone lower body and dithered contact shadow. Viewer, previews and the list of guesses are in `mercedes-w140/README.md`.

## zaz-968m/: ZAZ-968M Zaporozhets, 2-door rear-engined saloon 1979-94

ES module for three.js r187 (`import { createZaz968M } from './zaz-968m/zaz968m.js'`). Same convention: metres, +Y up, faces -Z, origin on the ground at the footprint centre. 1,432 triangles, one material and one generated 512x256 atlas, wheels `wheel_FL/FR/RL/RR` (`userData.wheels`), 6 period colours or any RGB. Viewer, previews and the list of guesses are in `zaz-968m/README.md`.

## uaz-469/: UAZ-469 soft-top 4x4 (military, with a civilian colour option)

ES module for three.js r187 (`import { createUAZ469 } from './uaz-469/uaz469.js'`). It follows the same convention: metres, +Y up, faces -Z, and the origin is on the ground at the footprint centre. It has 816 triangles, a 256 px body atlas plus a wheel texture, and portal hubs. The spare wheel sits on the rear door. Wheels are `wheel_FL/FR/RL/RR` (`userData.wheels`, `setWheelState({distance, steer})`). The presets are `army` (khaki) and `pale` (civilian off-white with a green canvas). Viewer, previews and the list of guesses are in `uaz-469/README.md`.
