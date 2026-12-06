# House of the Blackheads (Melngalvju nams) + Schwab House, Town Hall Square

A procedural low-poly model in PS1 style of the facade as rebuilt in 1995–1999 (the state Artis chose). All textures are drawn in code on canvas at 17 px/m or less with nearest filtering. Nothing external is loaded and there are no addon imports.

## Use
```js
import { createHouseOfBlackheads, createTownHallSquareSurroundings } from './houseOfBlackheads.js';
const house = createHouseOfBlackheads();            // { schwab: true, annexes: true }
house.position.fromArray(house.userData.mapPosition); // (-85.33, 0, 183.73)
scene.add(house);
const props = createTownHallSquareSurroundings({ paving: false }); // Roland + Riflemen monument
props.position.fromArray(props.userData.mapPosition);
scene.add(props);
```
Already rotated to map north (-Z = north). The origin is the centre of the 21.5 m main block from landmarks.json, not the landmark's `center_xy_m`, because that centre also includes the low annexes. Materials snap vertices to a 320x240 grid by default. Call `setPS1Resolution(w, h)` if you render at another size.

To view it, serve this folder (for example with `python3 -m http.server`) and open `index.html`. Use `?view=square|close|air|back`.

## From the map (riga-map/landmarks.json, OSM)
- The main block is 20.35 m by about 24.7 m with a 21.5 m height, which I used as the roof ridge. Its 20.35 m side faces NNW (21° west of north) onto the square, towards the Town Hall.
- The five lower annexes (7 to 13 m) on the east side are extruded straight from the map parts.
- The map lists a 4 m part in front of the facade, 8 to 10 m out into the square. I left it out because the real square there is open paving. It is probably a mapping artifact, such as the cellar.

## Guessed (not confirmed by a photo or survey)
- The split of the block into the Blackheads House (12.4 m) and the Schwab House (7.95 m, on the right when you face the facade).
- The storey heights: eave 10.8 m, gable tiers at 13, 16, 19 and 21.6 m, gable top 23.8 m, weathervane 27 m. The figure of about 27 m is published.
- The number and position of the windows, the portal and the steps.
- The order of the four zinc statues (Neptune, Unity, Peace, Mercury from left to right).
- The positions and designs of the four Hanseatic coats of arms (Hamburg, Bremen, Lübeck, Riga).
- The look of the astronomical clock dial and the St George weathervane.
- The Schwab House facade (pale stucco, three window axes, a curved Baroque gable), its depth and its colours.
- The positions of the Roland (about 16 m in front of the facade) and the Riflemen monument.
