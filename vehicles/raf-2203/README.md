# RAF-2203 "Latvija" minibus (Rīgas Autobusu Fabrika, Jelgava, 1976–1997)

Procedural low-poly PS1-style model, second pass, rebuilt against the factory drawing and photos. It has 982 to 1,130 triangles depending on series and livery: a body mesh, the parts, the lamps (one mesh per lamp function so they can light up), four wheel groups and a 1-bit stipple contact shadow. One 256 px atlas is painted in code at about 3 cm per pixel, with nearest filtering and 15-bit colour. No photos or external assets are used.

## Use (three.js r0.187, ES module)
```js
import { createRAF2203, RAF2203_LIVERIES } from './raf-2203.js';
const van = createRAF2203({ livery: 'cherry' });   // 'cherry' | 'blue' | 'marshrutka' | 'ambulance'
scene.add(van);  // metres, +Y up, forward along -Z, origin on the ground under the body centre
// shared vehicle convention: wheel_FL/FR/RL/RR groups at the hubs (rotation order YXZ)
van.userData.wheels.forEach(w => { w.object.rotation.x -= dist / w.radius; if (w.front) w.object.rotation.y = steer; });
van.userData.setLights({ head: true, brake: false, left: blinkOn, right: false, reverse: false });
// ambulance: van.userData.beacon (mesh with emissive material) for blinking
```
Options: `livery` (a key, or an object `{ lower, upper, band, series, checker, route, ambulance }`), `route` (the route number board on the marshrutka) and `series`:
- `'76'` (1976–87): rounded chrome bumper above the front indicators, two small rear corner bumpers, quarter-lights in the front doors, round mirrors, chrome hubcaps, marker lamps on the roof and rear pillars. Default for `cherry` and `blue`.
- `'87'` (RAF-2203-01, 1987 on): aluminium-profile bumpers (5.07 m overall), no quarter-lights, rectangular mirrors, reversing lamps in the rear clusters, black plastic wheel caps. Default for `marshrutka` and `ambulance`.

`userData` holds `slug`, `model`, `variant`, `series`, `dims`, `wheelRadius`, `wheels`, `triangles`, `guesses[]`, `lights` (the lamp materials), `setLights()`, and `front`/`rear` (bumper extents on Z). The API is unchanged from the first pass apart from the additions.

Viewer: serve the project folder and open `index.html`. Drag to orbit and use the wheel to zoom. [R] toggles 240p, [D] drives, [A] shows all liveries, [L] lights (indicator and brake blink), [S] switches series. URL parameters: `livery`, `series`, `lights=1`, `view` (34/side/rear/street/front/back), `all=1`, `lowres=0`, `clean=1`.

Coplanarity guard: `node game/pipeline/check_coplanar.mjs vehicles/raf-2203` passes, and all eight livery and series combinations were also checked on their own (0 coplanar pairs). Lamps, plates and bumpers stand 0.5 to 2 cm proud of the body.

## Sources
- Factory general-arrangement drawing "Общий вид автобуса РАФ-2203" (2203-0000010SB), side, front, rear and top views (a 650 px scan on autoar.org). The side profile, overhangs, window layout, lamp positions and roof ribs were traced from it, scaled by the wheelbase.
- ru.wikipedia "РАФ-2203": wheelbase 2630 mm, track 1476 front / 1420 rear, height 1970, width 1940, clearance 180, 15" wheels with 185/82 tyres, plus the 1976 and 1987 equipment differences listed above.
- Wikimedia Commons, Category:RAF-2203: photos of a 1979 van (front 3/4 and rear 3/4), a 1987+ RAF-2203-01 in Tyumen, and a 2203-01 rear on Khoroshovskoye highway, used for the lamp layout, the two-tone and band liveries, and the window panes.

## Corrected from the first pass
- The axles were about 0.2 m too far forward. On the drawing the two overhangs are almost equal (1.17 m each over the bumpers), so the rear wheels moved back and the rear overhang shrank.
- The wheelbase is now 2.63 m (was 2.62), with 15" wheels (was 14") and a sill at 0.45 m.
- The nose is now a vertical face with a short bonnet and a 40° windscreen, which matches the drawing. The roof has a tight front radius and a large rear radius.
- Windows: the left side has the cab door, one saloon window and one long two-pane window. The right side has the cab door, the hinged saloon door and the same long window. The glass sits in black rubber with rounded corners. The sliding panes split vertically, not with top vents.
- Front: there is a black headlamp panel across the nose with 7" round headlamps as real meshes. The grille has vertical bars (1976) or horizontal slats (1987). On 1976 vans the indicators sit under the chrome bumper, and on 1987 vans they sit in the panel.
- Rear: the vertical lamp clusters are on the corner panels beside a full-width tailgate. The plate is centred low with a lamp hood above it.
- The roof has three long pressed ribs instead of hatches.

## Still guessed (please check against photos)
- The profile was traced from a small scan, so heights and curves are only good to about 3 cm. The tumblehome and plan-view rounding are guesses.
- Window corner radii, the sliding pane split positions and the quarter-light divider angle.
- The headlamp panel height, the grille bar pattern, and the badge and "Latvija" script positions.
- The 1987+ front indicators in the panel below the lamps (seen in one photo only).
- The rear cluster cells: amber over red over red, plus a white reversing cell on 1987+ vans.
- Plates are a generic white plate with no lettering.
- Livery colours: cherry with a cream band (from 1979 photos), blue under cream, and an ochre route taxi with a checker band and route board.
- The ambulance is white with a red stripe and crosses, frosted saloon glass, and one blue beacon on the radio box. It has no lettering.
- The fuel filler on the left rear corner, and mud flaps behind all four wheels.

## Files
- `raf-2203.js`: the model module.
- `index.html`: the viewer. It loads three from `../vendor/`.
- `preview-*.png`: 240p renders, plus one full-res side view (`preview-side-hires.png`). `preview-lights.png` has the lamps on, and `preview-front-1987.png` shows the 1987 series.
