#!/bin/sh
# Stages a self-contained copy of the game for publishing as an artifact (three.js from jsDelivr,
# landmark/vehicle modules and the map copied beside the page). Usage: sh stage_publish.sh /home/user/publish/riga94
set -e
SRC=$(cd "$(dirname "$0")/../.." && pwd); OUT=${1:-/home/user/publish/riga94}
# Depth rules guard: nothing is staged while any two surfaces share a plane (game/README.md, "Depth rules").
# SKIP_ZCHECK=1 skips it, for a machine without Chrome; say so when you publish.
if [ -z "$SKIP_ZCHECK" ]; then node "$SRC/game/pipeline/check_coplanar.mjs" --top=6 || { echo "stage_publish: coplanarity guard failed, nothing staged." >&2; exit 1; }; fi
rm -rf "$OUT"; mkdir -p "$OUT/js" "$OUT/data"
cp "$SRC"/game/js/*.js "$OUT/js/"
cp "$SRC/riga-map/riga.json" "$OUT/data/"
for d in st-peters-church riga-cathedral house-of-the-blackheads three-brothers central-market freedom-monument agenskalns-market; do
  mkdir -p "$OUT/lm/$d"; for f in "$SRC/landmarks/$d"/*.js; do case "$(basename "$f")" in ps1.js) ;; *) cp "$f" "$OUT/lm/$d/";; esac; done
done
for d in volga-24 vaz-2101 vaz-2106 vaz-2108 moskvich-412 zaz-968m raf-2203 uaz-469 mercedes-w124 mercedes-w140 audi-80-b3; do
  mkdir -p "$OUT/veh/$d"; cp "$SRC/vehicles/$d"/*.js "$OUT/veh/$d/"
done
mkdir -p "$OUT/chr"; cp "$SRC"/characters/atlas.js "$SRC"/characters/character.js "$SRC"/characters/animator.js "$SRC"/characters/mocap.js "$SRC"/characters/mocap-data.js "$OUT/chr/"
sed -e 's#"three": "./vendor/three.module.js", "lm/": "../landmarks/", "veh/": "../vehicles/", "chr/": "../characters/"#"three": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js", "lm/": "./lm/", "veh/": "./veh/", "chr/": "./chr/"#' \
    -e 's#<script type="module" src="./js/main.js"></script>#<script>window.RIGA_DATA="./data/riga.json";</script>\n<script type="module" src="./js/main.js"></script>#' \
    "$SRC/game/index.html" > "$OUT/index.html"
grep -q 'cdn.jsdelivr.net/npm/three@0.187.0' "$OUT/index.html"
find "$OUT" -type f | wc -l
