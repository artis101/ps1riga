# Art direction: Alex Colville inspired, PS1-era CD cover detail

**Update 2026-12-06 (Artis).** The target is now Colville's "Soldier and Girl at Station": dusk, lamps lit with soft halos, olive and ochre air, fine stippled surfaces, at the detail of a PS1-era CD cover rather than of the console. What changed against the rules below: the default mood is `dusk` (`MOODS` in `colville-ps1.js`; `setMood('day')` gives the pale afternoon tokens in the table back), textures are painted at `STYLE.texScale` (4) times the old size and filtered smoothly, the frame is full resolution with anti-aliasing, and the 15-bit dither gives way to a fine stipple. Lamps and lit windows now carry the scene. Still true: stillness, matte tempera surfaces, shadows never black, no vertex jitter, no affine warp, no z-fighting. `texScale: 1` and the post pass's PS1 mode restore the chunky look. The game's side of this is described in `game/README.md` ("The look").

Project-wide look for "Rīga 1994". Reference frames: `reference-street.png`, `reference-square.png`.
Working scene that uses all of it: `/mnt/project-files/riga-street/` (three.js r128, classic scripts).

## The rules

**Mood.** Stillness. A pale, clear winter afternoon; nothing dramatic happens, and that is the tension. Figures stand, wait, look away from the camera. Quiet animals (a dog, crows). No neon glow, no night, no lens effects.

**Light.** One low, pale-straw sun plus a high, even, cool ambient. Shadows are crisp in shape but never black: the darkest value on screen is a lifted olive-grey. Lamps and shop windows are a trace only (16% of their night strength). All lighting is baked per vertex (Gouraud).

| Token | Value (linear 0..1 RGB) |
|---|---|
| ambient | 0.60, 0.63, 0.68 |
| sun colour | 0.62, 0.56, 0.44 |
| sun direction (towards sun) | normalize(-0.45, 0.50, 0.74) |
| ground bounce | 0.10, 0.09, 0.07 |
| fog / haze | 0.76, 0.77, 0.74, from 10 m to 170 m |
| sky | horizon 0.86, 0.85, 0.80 to zenith 0.40, 0.54, 0.68 |

**Palette.** Tempera, not oil: matte and slightly chalky. Wall tints (multiply a near-white plaster texture):
ochre 0.90/0.80/0.58, salmon 0.86/0.68/0.60, sage 0.70/0.78/0.66, dusty blue 0.68/0.76/0.82, cream 0.93/0.90/0.80, terracotta 0.80/0.60/0.50, stone 0.80/0.80/0.80, rose-grey 0.84/0.76/0.74, grey-green 0.62/0.70/0.66, straw 0.88/0.76/0.50, off-white 0.92/0.91/0.86. Multiply by 0.84 to 1.0 per building for age.
Accents are small and rare: tram blue (38,84,158), signal red (200,40,36), copper green tint 0.50/0.84/0.70.

**Materials.** Every surface is a small painted texture (64 px per 2 to 3 m, nearest filtering, 15-bit colour) times a flat tint times baked light. No specular, no normal maps, no transparency except 1-bit cutout. Snow is a near-white tint (1.5, 1.55, 1.75) on top faces.

**Final image.** Rendered at 240 lines, then in one pass: saturation to 62%, blacks lifted to (0.115, 0.125, 0.12), whites capped at cream (0.965, 0.945, 0.875), cool shadows and warm lights, a fixed per-pixel stipple (Colville's small dabs; it does not animate), then 15-bit colour with a 4x4 ordered dither.

**Steady image (Artis, 2026-12-05).** PS1-era look, but no twitching and no geometry glitches: vertex snapping and affine texture warp are OFF (`STYLE.jitter = 0`, `STYLE.affine = 0`). Keep the low resolution, low poly, dither and chunky nearest-filtered textures. Square opaque textures use nearest mipmaps so distant surfaces do not sparkle.

**No z-fighting.** Never leave two surfaces on the same plane. Offset decals (signs, cornices, windows) by at least 5 cm, inset walls that meet a neighbour by 3 to 11 cm, split the ground instead of laying strips on top of it, use a 24-bit depth buffer (`colvillePost` does) and a camera near plane of 0.2 m or more.

## Using the module (three.js r128)

Load `colville-ps1.js` after three.js (and `colville-textures.js` if you want `makeTex` and the shared atlases).

```js
// 1. optional: tell the baker what casts sun shadows (axis-aligned boxes)
OCC.push([x0, y0, z0, x1, y1, z1]);
// 2. any BufferGeometry with position + normal (+ uv):
colvilleBake(geometry, [0.90, 0.80, 0.58], mesh.matrixWorld);   // tint from the palette
mesh.material = colvilleMaterial(myTextureOrNull);              // mode 0 opaque, 1 cutout, 2 additive
// 3. render through the shared post pass
const post = colvillePost(renderer); post.setSize(427, 240);
post.render(scene, camera);
```

Or build geometry with the `Geo` / `Model` helpers (quads, boxes, lathes) as the street scene does. All tokens live in the `STYLE` object at the top of `colville-ps1.js`; change them there, not per scene.

Texture alpha in mode 0 is a material mask, not transparency: 255 = tinted and lit, 128 = lit but untinted (frames, glass), 0 = self-lit (lit windows, signs).
