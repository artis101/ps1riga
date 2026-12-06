# Riga Central Market (Rīgas Centrāltirgus), 1990s

A procedural low-poly model in PS1 style of the five market pavilions, the blocks around them and the market life. About 56,000 triangles in 33 draw calls with everything on, and about 4,750 triangles for the five pavilions alone. All textures are generated in code at 16 to 64 px. Nothing external is loaded.

## Use
```js
import { createCentralMarket } from './central_market.js';
const market = createCentralMarket();                 // everything
// const market = createCentralMarket({ surroundings: false, life: false, backdrop: false }); // pavilions only
market.position.fromArray(market.userData.mapPosition); // (451.4, 0, 518.0)
scene.add(market);
```
The model is already rotated to true north (north is -Z). It has four child groups, `pavilions`, `surroundings`, `life` and `backdrop`, which can be hidden or dropped separately.

Options: `surroundings`, `life`, `backdrop`, `people` (booleans), `density` (0 to 1, thins stalls, cars and walkers), `seed`, and `materials` (an object of replacement materials by name, see `CENTRAL_MARKET_MATERIALS`). The colours live in `PALETTE`. They are stand-ins until the shared visual style is ready.

To view it, serve this folder (for example `python3 -m http.server`) and open `index.html`. Drag orbits, right-drag or WASD moves, the wheel zooms, keys 1 to 6 jump between views, `P` toggles the PS1 effects, `R` toggles 240p, `L` toggles market life and `G` toggles the surroundings.

## Position in the shared map frame
- Origin of the model: map x 451.4 m east, y -518.0 m north (lon 24.115685, lat 56.944089). In three.js that is position (451.4, 0, 518.0).
- The market straddles the south edge of the current Old Town tile (which ends at x 562, y -583). The meat, dairy and gastronomy halls are inside the tile. The vegetable and fish halls are partly or fully south of it.
- So the city map already draws some of these halls as plain extruded blocks. They are named Gaļas, Piena, Gastronomijas, Sakņu and Zivju paviljons in the map data and should be skipped there in favour of this module.
- The surroundings tile is a 580 m square around the origin and overlaps the Old Town tile. Where the city map covers the same ground, drop the `surroundings` group and keep `pavilions` and `life`.

## Files
- `central_market.js`: the model.
- `central_market_data.js`: map data baked for this area (generated, do not edit by hand).
- `pipeline/fetch_overture.py` and `pipeline/bake.py`: regenerate the data file from Overture Maps (release 2026-11-18.0, derived from OpenStreetMap, ODbL).
- `index.html`: the viewer. `preview-*.png`: renders.

## What is from sources and what is guessed
**From map data (Overture / OSM):**
- The footprint, position and bearing of all five pavilions. The four smaller halls are each about 73.5 m by 38 m. The meat hall nave is 111.6 m by 31.9 m, with annexes on its canal side.
- The 20.5 m height of the four smaller halls.
- The link buildings between the four halls, every surrounding building footprint, the covered open-air rows, the canal, the Daugava bank, streets, tram tracks, the railway and the squares.
- Building heights where the data has them (roughly half the buildings). The rest come from floor counts or a default by building type.

**From memory of written sources (not checked online in this session):**
- The market was built in 1924 to 1930 and the halls reuse the steel frames of German First World War Zeppelin hangars, which is why they have arched roofs.
- The names and trades of the halls: meat, dairy, gastronomy, vegetables and fish.

**Guessed** (none of these are confirmed by a photo or a survey):
- The height of the meat hall. The map data says 18 m. The model uses 20.5 m like the others.
- All pavilion detail: 4 m side aisles, wall heights, the 5.25 m bay rhythm and window pattern, the skylight strips, the ridge lantern, the gable glazing in five bays, the corner pylons, the stepped crest, the entrance portal with three doors and a canopy.
- All colours: sand plaster, grey-green sheet-metal roofs, brick warehouses, red-brown tin roofs.
- The enamel signs and their wording (GAĻA, PIENS, GASTRONOMIJA, SAKNES, ZIVIS).
- The heights of the meat hall annexes (8 m) and the link buildings (7 m).
- The railway embankment height (5.5 m, uniform). Streets that pass under the railway in reality run into the embankment here.
- All market life: where the stalls stand (a regular grid inside the real market area, clear of buildings and streets), the awnings, goods, people, cars, the lorry, the minibus and the tram, including the tram's red and cream colours.
- The Academy of Sciences tower in the `backdrop` group. Its position and 107 m height are real. Its shape is a crude stand-in for the skyline and should be replaced by a proper landmark module.

**Known anachronisms:** the map data is present-day, in line with the project decision for the map. So the kiosks and covered rows follow today's layout, not the larger and messier open-air market of the 1990s. One shopping centre north of the railway, built in 2003, is left out.
