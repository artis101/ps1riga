# Riga Cathedral (Rīgas Doms) — PS1 landmark

`riga-cathedral.js` is an ES module for three.js r0.187. `createRigaCathedral()` returns a `THREE.Group`:
meters, +Y up, north = -Z, already turned to true north. Origin = `center_xy_m` of `riga-cathedral` in
`riga-map/landmarks.json`, so placing it is just:

```js
const doms = createRigaCathedral();
doms.position.fromArray(doms.userData.mapPosition); // (-211.1, 0, -38.4), no extra rotation
```

`userData` also has `footprint` (OSM outline in local x/z), `entrances` (north portal, NW annex door, west
tower portal) and `height` (90). About 4.6k triangles in 14 draw calls (one merged mesh per material).
Textures are generated on canvases at load: brick, plaster, copper, stone, gold, lancet windows,
whitewashed blind niches, belfry louvres, clock dial, portal and the "1727" date.

`ps1.js` is an optional look for the viewer: vertex snapping, affine texture mapping and a 240p
15-bit dithered output. The visual style thread owns the shared look, so treat it as a stand-in.
`index.html` is the viewer (`?view=square|aerial|west|east|tower`, `&ps1=0`, `&outline=1`, `&ui=0`).

## From data (OSM building:part via the map thread)

- Plan: every block's extents (tower 14×15 m, west block flanking the tower, nave, north and south aisles,
  transept, choir, 5-sided apse, south sacristy, north porch, north-west annex, two corner turrets).
  Overall 87.4 × 44.7 m, axis 11° off east.
- Heights: tower 61 m, spire octagon 79 m plus a 10 m needle (90 m with the weathercock), nave ridge 35 m,
  aisles 21 m, transept and west block 23 m, north porch 18 m, NW annex 11 m, corner turrets 12 m.

## Guesses (please correct)

- Eave heights everywhere, roof pitches and the aisle shed roofs.
- Choir and apse heights (OSM's numbers there are floor-count estimates); choir ridge set to 25 m so the
  baroque 1727 east gable of the nave shows above it.
- The spire profile: skirt, clock drum, bell cupola, open 8-post lantern, second cupola, small lantern,
  needle, orb and rooster. Clock faces (dark with gilt) and their placement on the drum.
- Tower stage breaks (24/42/58 m), the whitewashed blind arcade on the middle stage, paired belfry openings.
- West portal in the tower, the north porch's pinnacled gable and the stepped transept gables.
- The north transept window shown bricked up and whitewashed.
- Which annex is which: the 18 m gabled block is treated as the main north portal onto Doma laukums,
  the low 11 m block as a side entrance/chapel.
- Colours: nave roof as older, darker green copper (it was replaced in 2011, so in the 1990s it was old
  copper); brick tones; plastered sacristy and annex.
- The cloister and museum ranges to the south are left out because the map already has them as
  separate buildings.
