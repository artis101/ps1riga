# Brīvības piemineklis (Freedom Monument), Rīga, as in 1994

Kārlis Zāle, 1935. A low-poly, procedural model for the Colville PS1 look. No third-party art: every texture is generated in code (DataTextures, plus canvas-painted panels for the inscription and reliefs).

- `freedom-monument.js`: `createFreedomMonument({ plaza, guard, flowers })` returns a `THREE.Group` (three r187, Lambert + vertex colours). About 10.5k triangles in 12 draw calls.
- `index.html`: an orbit viewer at 240 lines (`?view=front|back|side|milda|aerial|guard|base`, `?lowres=0`). Serve the project folder; it uses `../../game/vendor/` and the cathedral's OrbitControls.
- Previews: `preview-front|back|base|milda.png` (viewer), `preview-game-plaza|guard|air.png` (in the game).

## Placement
- Map frame (x east, y north): centre of the 6 x 7.5 m granite block at **(305.35, 301.65)**. The group is already rotated: the front (inscription, Milda's face) looks **south-west** (bearing 229.7° ccw from east) along Brīvības bulvāris to the Old Town. `userData.mapPosition = [305.35, 0, -301.65]`.
- Inside, `userData.inner` is the unrotated model: front = -Z, +X = north-west side, origin at plaza level.
- Axis, block footprints and the platform outline come from Overture building `3f4eedd8-…` and its parts. They match the published sizes to within 10 cm.
- The map's seven stand-in blocks for the monument are tagged `lm: "freedom-monument"` in `riga-map/riga-oldtown.json` (and in `build_map.py`'s LM list), so the city skips them. They stay in the height map for collisions and shadows.

## Sourced (lv/en Wikipedia, which cite Siliņš 1935 and Latvijas Enciklopēdija; plan diagram on Wikimedia Commons)
- 42 m in total. The 19 m travertine column is 2.5 x 3 m at the base, with a glass line down the front and back. The 9 m copper Liberty holds three gilded stars and wears a gilded belt.
- Grey granite block, 6 x 7.5 x 6 m. Four 5.5 to 6 m groups surround it: Latvija (front), Važu rāvēji (back), Lāčplēsis and Vaidelotis (the sides). Vaidelotis has a kokle, a youth with his sword point down, and a horse skull.
- Red granite blocks: the lower is 9.2 x 11 x 3.5 m; the upper is 8.5 x 10 x 3.5 m, with corner niches holding three-figure groups. Tēvzemes sargi and Darbs are at the front, Ģimene and Gara darbinieki at the back.
- Travertine panels: "TĒVZEMEI UN BRĪVĪBAI" on the front, and the reliefs "1905" and "Cīņa pret bermontiešiem" on the sides.
- A 10-step, 1.8 m red granite stair wraps the back, between 3 m thick parapets with 1.7 x 4.5 m reliefs (Latvju strēlnieki, Latvju tauta – dziedātāja). Two more steps form the 28 m round platform, which has a rectangle at the front for flowers and the honour guard.
- 1994 state: the plaza has been pedestrian since 1990 (paved area = Overture "Brīvības laukums"). The honour guard returned on 11 Nov 1992 and stands in daytime when it is above -10 °C.

## Guesses (please check, Artis)
- **Which side is which.** I read the Commons plan as an unmirrored top view. That puts Lāčplēsis, "1905", the Riflemen relief, Darbs and Gara darbinieki on the **north-west** side, and Vaidelotis, the Iron Bridge relief, the Singers, Tēvzemes sargi and Ģimene on the **south-east** side. If the plan is mirrored, they all swap.
- Every figure's pose, costume and prop, and the composition of the Latvija and Lāčplēsis groups. They are blocky stand-ins in Zāle's Art Deco spirit, not portraits of the sculptures.
- What the reliefs show: painted shallow-relief silhouettes (a crowd with a banner, soldiers on a truss bridge, marching riflemen, singers).
- Milda's proportions, her arm pose, the curved bar carrying the stars, the star size, and her round plinth. Also the column's taper and the cap.
- The inscription's line break ("TĒVZEMEI" / "UN BRĪVĪBAI") and its font.
- Stair tread depth (0.5 m), the parapets' span, height and material (travertine with a red granite coping), and the ledge depths.
- Plaza paving pattern (1 m grey setts on a 4 m grid, aligned with the monument).
- Honour guard: two soldiers in grey-green greatcoats and dark caps, rifles at the order, at the front corners of the flower rectangle. I don't know what the 1994 uniform looked like.
- Flowers and two spruce wreaths with red-white-red ribbons at the foot; light snow on the high ledges.

## Not modelled
- The door at the back and the room inside; the Laima clock and the Opera garden (both are near the plaza). The lawns beside the plaza come from the city map.
