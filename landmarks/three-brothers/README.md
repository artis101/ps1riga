# Three Brothers (Trīs brāļi), Mazā Pils iela 17 / 19 / 21

A procedural low-poly model in PS1 style, showing the houses as they looked in the 1990s (after the 1955–57 restoration). It has about 2,450 triangles in 21 meshes. All textures are generated in code at 32 to 64 px and use nearest filtering. Nothing external is loaded.

## Use
```js
import { createThreeBrothers } from './three_brothers.js';
const tb = createThreeBrothers();
// Model origin = landmarks.json center_xy_m. Already rotated to true north (-Z = north).
tb.position.fromArray(tb.userData.mapPosition); // (-240.5, 0, -174.4)
scene.add(tb);
```
To view it, serve this folder (for example with `python3 -m http.server`) and open `index.html`. Controls: drag to orbit, wheel to zoom, `P` toggles PS1 effects (vertex snap, affine textures, 15-bit dither) and `R` toggles 240p rendering.
URL parameters: `?yaw=&pitch=&dist=&ps1=0&lowres=0`.

## What's from sources and what's guessed
**From the map (riga-map/landmarks.json, OSM):** the footprints, the facade widths (17: 7.0 m, 19: 7.0 m, 21: 4.2 m) and the street bearing (3.5° ccw from east). The facades face north onto Mazā Pils iela. The map shows the facade of No. 17 about 2.4 m behind the other two, and the model keeps that. Heights: the apex of 19 is 17.5 m and the apex of 21 is 14.2 m. Both are estimates from floor counts in OSM.

**From written sources:** No. 17 is white, from about 1490, with a stepped gable, Gothic pointed niches, a pointed-arch doorway and stone benches by the door. No. 19 is pale yellow, from 1646, Dutch Mannerist, with a classical stone portal from 1746. No. 21 is green, the narrowest, from the late 17th century, with a Baroque curved gable.

**Guessed** (none of these are confirmed by a photo or a survey):
- The apex of No. 17 is 14.6 m. The map gives 17.5 m, but that is a floor-count default, and the white house reads lower in photos.
- The storey heights, and the number and position of the windows on every floor.
- No. 17: five steps on each side of the gable, five niches with small loft openings in three of them, and the door on the left with the hall window on the right.
- No. 19: three window axes, two gable tiers with volutes and obelisk pinnacles, and the shape of the portal. The "1646" date and the "Soli Deo gloria" inscription are not modelled.
- No. 21: the door is on the right, and the details of the gable curve.
- The pitched roofs run 12 to 14 m back from the street. The rest of each plot is shown as flat-topped back wings. Roof tiles are weathered red clay.
- Colour shades and the window frame colours.
