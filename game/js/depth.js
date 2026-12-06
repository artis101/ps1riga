// Depth rules for the whole game (see game/README.md, "Depth rules"). One place for the numbers.
//
//  1. Depth buffer: reversed-Z with 32-bit float depth where the browser has EXT_clip_control, else 24-bit
//     with a near plane that is never closer than 0.2 m and moves out with altitude (main.js).
//  2. Sky: drawn first in its own scene, then depth is cleared (cv.js colvillePost.render(scene, camera, sky)).
//  3. No coplanar surfaces. Two different-looking parallel surfaces are at least DEPTH_RULES.minGap apart.
//     Flat things on the ground sit on a LAYERS height, never on y = 0 directly. No polygon offset anywhere:
//     real gaps are checked by the guard (zcheck.js), polygon offset is not.
//  4. Opaque materials write depth; additive ones (halos, moon, lit glass glow) never do. Nothing writes gl_FragDepth.
//  5. The guard, game/pipeline/check_coplanar.mjs, fails the build when rule 3 is broken, in the game or in any asset module.
export const DEPTH_RULES = {
  minGap: 0.003,      // metres: closest two different-looking parallel surfaces may sit (30x the float depth step at 600 m)
  maxAngle: 1.0,      // degrees: surfaces closer to parallel than this count as coplanar
  minArea: 0.0004,    // m^2 (4 cm^2): smaller overlaps never cover a 240p pixel
  minWidth: 0.003,    // metres: overlaps thinner than this (two cornices meeting at a corner) are not visible
  near: 0.2,          // metres: closest near plane
};

// Heights of flat ground layers, in metres above the cobbles. 1 cm steps, lowest first.
export const LAYERS = {
  ground: 0,          // cobbles, grass (city.js)
  deck: 0.005,        // bridge deck slabs: they overlap the bank's cobbles for a few metres (city.js)
  paving: 0.01,       // a landmark's own paving, steps and plinth tops that were modelled at y = 0 (adopt.js lifts them)
  asphalt: 0.02,      // streets
  trackbed: 0.03,     // cobbled tram track bed
  footway: 0.04,      // slab footways
  rail: 0.05,         // tram rails
  decal: 0.06,        // anything painted on the street: stop platforms, markings
  shadow: 0.07,       // blob shadows under vehicles (adopt.js moves them here)
};
