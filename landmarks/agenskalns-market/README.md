# Āgenskalns Market (Āgenskalna tirgus)

Red-brick market hall at Nometņu iela 64, the 7th postcard of the game and the reason to cross the Stone Bridge.
First pass, 398 triangles, two materials (a 256 px facade atlas and a tin roof), no external assets.

- `agenskalns_market.js`: `createAgenskalnsMarket()` returns a `THREE.Group`, metres, origin at the centre of the map footprint, already turned to true north. `userData.mapPosition` is `[-2202.7, 0, 1437.5]` in the shared map frame.
- `index.html`: orbit viewer (`?ps1=1` for the old vertex-snap toggle, off by default).
- Passes the coplanarity guard: `node game/pipeline/check_coplanar.mjs landmarks/agenskalns-market`.

## Sourced
- Footprint, position and axis (29° north of east): Overture / OSM building `fd131fcd-9171-45fb-b311-5e622affedbd`, 1,854 m², tagged retail, two floors, gabled roof, 10.9 m high. `riga-map/pipeline/build_map.py` tags it `lm: "agenskalns-market"`, so the city mesh leaves it to this module and the height map keeps it for collisions and shadows.
- Red brick, a long hall behind a wider head building, the main front towards Nometņu iela.

## Guessed (to check against photos)
No photo reference could be fetched while building it, so everything below is from memory:
- All heights: head building eaves 9.6 m, ridge 12.4 m; hall aisles 6 m, clerestory to 9.4 m, ridge 11.6 m; far-end building eaves 7.4 m.
- The basilica section of the hall (low aisles, clerestory, nave roof) and the bay rhythm of 3.4 m.
- Arched windows with plaster surrounds, plaster bands, granite plinth.
- The front gable with one big arched window, the two corner towers with tented roofs.
- Dull oxide-red tin roofs (1990s state), the painted "ĀGENSKALNA TIRGUS" board.
- No stalls, kiosks or market life around it yet.
