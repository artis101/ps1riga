# St. Peter's Church (Sv. Pētera baznīca)

`st-peters-church.js` exports `createStPetersChurch()` → `THREE.Group` (~2k triangles, 9 draw calls, all textures generated in code).
Meters, +Y up, north = -Z, already rotated to the map. Place it with
`church.position.fromArray(church.userData.mapPosition)` → (63.9, 0, 137.8).

`index.html` is a viewer (orbit, 320×240 + PS1 vertex jitter toggles, OSM footprint overlay from `../../riga-map/landmarks.json`). Views: `?view=sw|street|north|east|spire|top`, `&osm=0` hides the overlay.

## Sources
- Footprint and part heights: OSM building parts in `riga-map/landmarks.json` (walls 16 m, aisle roofs to 30 m, nave 40 m, square tower 39 m, octagonal stages 35-61 / 57-76 / 72-90 / 85-116 m).
- Spire top 123.25 m with gilded weathercock, viewing gallery at 72 m, nave height 30 m (Wikipedia / celotajs.lv via search).
- Three Baroque sandstone portals on the west front (1692); steel spire rebuilt 1967-73 after the 1941 fire.

## Guesses (no source)
- Spire stage profiles: bell roofs and three open lanterns interpreted from the OSM stage heights.
- Octagonal 39-50 m stage drawn as brick with belfry openings; 50-57 m copper clock stage with 4 clocks.
- Aisle lean-to roofs rising to 27 m with a short clerestory; nave eaves 30 m, ridge 40 m.
- Roof and spire colour: dark weathered copper green.
- North porch and east sacristy shapes, window sizes, tracery, portal details.
