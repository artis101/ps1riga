# Rīga 1994

A browser game in a PS1 / low-poly style, set in Rīga in the 1990s: Old Rīga (Vecrīga), the Daugava with its bridges, and Āgenskalns on the far bank. Walk the real street layout, get into any car, ride along with Tatra trams and visit the landmarks. Everything is generated: geometry, textures, characters, animation and engine sounds are all made in code from real map data, with no third-party art or recordings. The look is inspired by Alex Colville's paintings, with PS1-era resolution and colour but without vertex jitter, affine texture warp or z-fighting.

Built with three.js (vendored, no build step).

**▶ Play it in the browser: [artis101.github.io/ps1riga](https://artis101.github.io/ps1riga/)**

Every push to `main` rebuilds and redeploys it (see [.github/workflows/pages.yml](.github/workflows/pages.yml)). The build runs the depth (z-fighting) guard first, so a commit that breaks it is not deployed.

## Run it

Serve the repository root (the game imports sibling folders by relative path) and open `game/index.html`:

```sh
python3 -m http.server 8000
# then open http://localhost:8000/game/
```

Controls, URL options and how the pieces fit together are in [game/README.md](game/README.md).

## Layout

| Folder | What it is |
| --- | --- |
| `game/` | The playable game: city builder, traffic, open-world sandbox, map, engine sound synth, depth checks, build/publish scripts. |
| `art-direction/` | The shared Colville-inspired PS1 shader and procedural textures, with reference frames. |
| `riga-map/` | Map data for Old Rīga, the river and Āgenskalns (buildings, streets, water, trees, landmarks) built from Overture Maps / OSM, plus the pipeline that makes it. |
| `landmarks/` | Procedural landmark models: House of the Blackheads, St. Peter's, Riga Cathedral, Three Brothers, Central Market, Freedom Monument, Āgenskalns Market. Each has a preview page and README. |
| `vehicles/` | Procedural 1990s cars (VAZ, Moskvich, Volga, ZAZ, UAZ, RAF, Audi, Mercedes) and the Tatra T3SU tram, each with a preview page and README. |
| `characters/` | Modular procedural people (builds, 1990s clothing) and the code animator used for the player and pedestrians. |
| `riga-street/` | The first street-scene prototype the art direction was developed in (three.js r128). |

Each module folder has its own README with sources, conventions and what is still unverified.

## Conventions

- Units are metres, +Y is up, north is along -Z.
- Landmark modules export a function returning a `THREE.Group` with its origin at the footprint centre.
- Vehicle and character modules face -Z with the origin on the ground.
