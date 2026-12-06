// Rīga 1994: walk and drive Old Rīga from Town Hall Square, and over the Stone Bridge to Āgenskalns. Assembles the shared map, look, landmarks, trams and cars.
import * as THREE from 'three';
import * as CV from './cv.js';
import { addSceneLights, adoptPS1 } from './adopt.js';
import { buildCity, paintCityTextures } from './city.js';
import { makeTrams, makeTraffic, parkCars, makeCar, CAR_TYPES } from './traffic.js';
import { createMap } from './map.js';
import { createSandbox } from './sandbox.js';

import { createStPetersChurch } from 'lm/st-peters-church/st-peters-church.js';
import { createRigaCathedral } from 'lm/riga-cathedral/riga-cathedral.js';
import { createHouseOfBlackheads, createTownHallSquareSurroundings, setPS1Resolution } from 'lm/house-of-the-blackheads/houseOfBlackheads.js';
import { createThreeBrothers } from 'lm/three-brothers/three_brothers.js';
import { createCentralMarket } from 'lm/central-market/central_market.js';
import { createFreedomMonument } from 'lm/freedom-monument/freedom-monument.js';
import { createAgenskalnsMarket } from 'lm/agenskalns-market/agenskalns_market.js';

const DATA = window.RIGA_DATA || '../riga-map/riga.json';
const Q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const status = (t) => { $('load').textContent = t; };
const tick = () => new Promise((r) => requestAnimationFrame(() => r()));

// ---------------------------------------------------------------- game-level tuning (not art-direction tokens)
// Haze. Artis chose 230 m for the afternoon (2026-12-05), then asked for fog again with the dusk look (2026-12-06):
// at dusk it starts at 8 m and closes at 150 m, so the town dissolves into the sky and the lamps glow in it. It also is the draw distance.
const DUSK = (Q.get('mood') || 'dusk') !== 'day';
const FOG_NEAR = Number(Q.get('fog0')) || (DUSK ? 8 : 18), FOG_FAR = Number(Q.get('fog')) || (DUSK ? 150 : 230);
// Frame: full screen resolution with anti-aliasing (Artis, 2026-12-06: no arbitrary limits). ?lines=240 or the P key
// gives the 240-line PS1 frame with its 15-bit dither back; ?lines=N forces any height; ?mood=day is the pale afternoon.
const LINES = Number(Q.get('lines')) || 0;
const MAX_LINES = 1296, MIN_LINES = 540;
// Frame modes (P): 'pixel' (default) and 'paint'; see `view` below. ?frame=pixel|paint, ?px=2 pixel size, ?lines=N forces a height.
const FRAMES = ['pixel', 'paint'], LINE_STEPS = [240, 300, 382, 480, 600, 764, 0];   // 0 = one frame pixel per CSS pixel
const ART_LINES = 382;   // Artis (2026-12-06): "382 lines is the artistic direction I like"
if (Q.get('mood')) CV.setMood(Q.get('mood'));
const EYE = 1.62, WALK = 3.2, RUN = 7.5, RADIUS = 0.32;
const NEAR = 0.2;                      // near plane on foot; it moves out with altitude in fly mode (README: Depth rules)

// Lantern posts on Town Hall Square (GUESS: generated positions, like every lamp in the game).
const SQUARE_LAMPS = [[-119, 127], [-97, 126], [-88, 146], [-93, 166], [-113, 171], [-128, 152], [-105, 147]];

// ---------------------------------------------------------------- landmarks (postcards to collect)
const SIGHTS = [
  { id: 'blackheads', lv: 'Melngalvju nams', en: 'House of the Blackheads', x: -85.3, z: 183.7, r: 38 },
  { id: 'peter', lv: 'Svētā Pētera baznīca', en: "St. Peter's Church", x: 63.9, z: 137.8, r: 55 },
  { id: 'doms', lv: 'Rīgas Doms', en: 'Riga Cathedral', x: -211.1, z: -38.4, r: 55 },
  { id: 'brothers', lv: 'Trīs brāļi', en: 'The Three Brothers', x: -240.5, z: -174.4, r: 25 },
  { id: 'market', lv: 'Centrāltirgus', en: 'Central Market', x: 451.4, z: 518.0, r: 90 },
  { id: 'freedom', lv: 'Brīvības piemineklis', en: 'Freedom Monument', x: 305.4, z: -301.7, r: 40 },
  { id: 'agenskalns', lv: 'Āgenskalna tirgus', en: 'Āgenskalns Market, over the Stone Bridge', x: -2202.7, z: 1437.5, r: 48 },
];

async function main() {
  const canvas = $('gl');
  let renderer;   // reversed-Z + float depth where the browser has EXT_clip_control (README: Depth rules)
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', reversedDepthBuffer: true }); }
  catch (e) { status('WebGL is not available in this browser.'); return; }
  renderer.setPixelRatio(1); renderer.info.autoReset = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 4 / 3, NEAR, FOG_FAR + 25);
  CV.U.uFogNear.value = FOG_NEAR; CV.U.uFogFar.value = FOG_FAR;
  const post = CV.colvillePost(renderer);
  // Default frame 'pixel': ART_LINES lines on every screen, not anti-aliased, shown with hard pixel edges, 15-bit colour with
  // ordered dither. [ and ] step through LINE_STEPS (remembered). P switches to 'paint': device resolution, anti-aliased.
  let ln0 = ART_LINES; try { const v = Q.get('px') ? Math.round(innerHeight / Number(Q.get('px'))) : localStorage.getItem('riga94-lines'); if (v !== null && v !== '' && !isNaN(Number(v))) ln0 = Number(v); } catch (e) { /* no storage */ }
  const view = { mode: FRAMES.includes(Q.get('frame')) ? Q.get('frame') : 'pixel', lines: ln0, scale: 1, get ps1() { return this.mode !== 'paint'; } };   // scale: dynamic resolution in paint mode
  const resize = () => {
    const a = innerWidth / innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    const full = Math.min(MAX_LINES, Math.round(innerHeight * dpr));
    const h = view.ps1 ? (LINES || view.lines || innerHeight) : LINES || Math.max(Math.min(MIN_LINES, full), Math.round(full * view.scale)), w = Math.round(h * a);
    post.setSize(w, h, { ps1: view.ps1, dab: h / innerHeight }); camera.aspect = a; camera.updateProjectionMatrix();
    canvas.style.imageRendering = view.ps1 ? 'pixelated' : 'auto';
  };
  addEventListener('resize', resize); resize();

  status('Painting textures…'); await tick();
  { const t = performance.now(); CV.buildTextures(); paintCityTextures(); console.log('perf textures', Math.round(performance.now() - t) + ' ms'); }
  setPS1Resolution(1e7, 1e7);   // Blackheads ships optional vertex snapping; the project turned snapping off
  addSceneLights(scene);

  status('Loading the map of Rīga…'); await tick();
  const D = await (await fetch(DATA)).json();
  status(`Building ${Math.round(D.buildings.length / 100) * 100} houses…`.replace(/(\d)(\d{3}) /, '$1,$2 ')); await tick();
  const t0 = performance.now();
  const city = buildCity(D, { lampPosts: SQUARE_LAMPS });
  scene.add(city.group);
  const ringGround = farGround(city.bounds); scene.add(ringGround);
  console.log('city', city.stats, Math.round(performance.now() - t0) + ' ms');

  status('Placing the landmarks…'); await tick();
  const place = (g) => { if (g.userData.mapPosition) g.position.fromArray(g.userData.mapPosition); adoptPS1(g); scene.add(g); return g; };
  const landmarks = {};
  const tryPlace = (name, fn) => { try { landmarks[name] = place(fn()); } catch (e) { console.error(name, e); } };
  tryPlace('peter', createStPetersChurch);
  tryPlace('doms', createRigaCathedral);
  tryPlace('blackheads', () => createHouseOfBlackheads());
  tryPlace('roland', () => createTownHallSquareSurroundings({ paving: false }));
  tryPlace('brothers', createThreeBrothers);
  tryPlace('market', () => createCentralMarket({ surroundings: false, life: false, backdrop: true }));
  tryPlace('freedom', () => createFreedomMonument());
  tryPlace('agenskalns', createAgenskalnsMarket);

  // Town Hall Square life: Christmas tree, kiosk, a few still figures, a dog, crows (riga-street props)
  const life = new CV.Model(false), halos = new CV.Halos();
  CV.cvTarget(life, halos); CV.setSeed(1994);
  squareLife(city);
  const lifeG = life.toGroup(); scene.add(lifeG); scene.add(halos.build());

  status('Trams and traffic…'); await tick();
  let seed = 1994; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const trams = makeTrams(scene, city, rand);
  const traffic = makeTraffic(scene, city, rand, { count: Number(Q.get('cars')) || 34 });
  const parked = parkCars(scene, city, rand, { count: Number(Q.get('parked')) || 260 });
  squareCars(scene, rand);

  // The sky is its own scene: the post pass draws it first, clears depth, then draws the world, so the moon can never show through a wall.
  const skyScene = new THREE.Scene(); skyScene.add(CV.buildSky());
  const snow = CV.makeSnow(600); scene.add(snow);

  // ---------------------------------------------------------------- player
  const P = { x: -104.5, z: 128.5, yaw: 0, pitch: 0.02, fly: false, y: EYE };
  P.yaw = Math.atan2(-(-85.3 - P.x), -(183.7 - P.z));
  if (Q.get('x')) { P.x = +Q.get('x'); P.z = +Q.get('z'); P.yaw = +(Q.get('yaw') || 0); }
  if (Q.get('fly')) { P.fly = true; P.y = +Q.get('fly'); P.pitch = -0.5; }
  const CB = city.bounds, EDGE = 38;   // how far past the mapped area the player may go
  const blocked = (x, z) => city.heightAt(x, z) > 0.9 || (city.waterAt(x, z) && !city.deckAt(x, z)) || x < CB.X0 - EDGE || x > CB.X0 + CB.WX + EDGE || z < CB.Z0 - EDGE || z > CB.Z0 + CB.WZ + EDGE;
  const free = (x, z) => !blocked(x + RADIUS, z) && !blocked(x - RADIUS, z) && !blocked(x, z + RADIUS) && !blocked(x, z - RADIUS);
  const keys = {};
  addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'KeyG') { P.fly = !P.fly; if (!P.fly) P.y = EYE; else P.y = Math.max(P.y, 40); }   // F gets in and out of cars (sandbox.js)
    if (e.code === 'KeyP') { view.mode = FRAMES[(FRAMES.indexOf(view.mode) + 1) % FRAMES.length]; resize(); toast(view.ps1 ? `<b>PIXELS</b><br>${renderer.domElement.height} lines, crisp` : '<b>PAINTING</b><br>full resolution, smooth'); }
    if ((e.code === 'BracketLeft' || e.code === 'BracketRight') && view.ps1) {   // [ chunkier, ] finer
      const cur = view.lines || 1e9; let i = LINE_STEPS.reduce((b, v, k) => (Math.abs((v || 1e9) - cur) < Math.abs((LINE_STEPS[b] || 1e9) - cur) ? k : b), 0);
      i = Math.max(0, Math.min(LINE_STEPS.length - 1, i + (e.code === 'BracketRight' ? 1 : -1))); view.lines = LINE_STEPS[i];
      try { localStorage.setItem('riga94-lines', String(view.lines)); } catch (err) { /* no storage */ }
      resize(); toast(`<b>${renderer.domElement.height} LINES</b>`);
    }
    if (e.code === 'Backquote') $('fps').hidden = !$('fps').hidden;
  });
  addEventListener('keyup', (e) => { keys[e.code] = false; });
  let locked = false;
  canvas.addEventListener('click', () => { if (matchMedia('(pointer:coarse)').matches) return; try { const r = canvas.requestPointerLock?.(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* drag to look instead */ } });
  let drag = null;   // fallback when pointer lock is refused (sandboxed frames): drag to look
  canvas.addEventListener('mousedown', (e) => { if (!locked) drag = { x: e.clientX, y: e.clientY }; });
  addEventListener('mouseup', () => { drag = null; });
  addEventListener('mousemove', (e) => { if (locked || !drag) return; P.yaw -= (e.clientX - drag.x) * 0.005; P.pitch = Math.max(-1.3, Math.min(1.3, P.pitch - (e.clientY - drag.y) * 0.005)); drag.x = e.clientX; drag.y = e.clientY; });
  document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; $('help').classList.toggle('dim', locked); });
  addEventListener('mousemove', (e) => { if (!locked) return; P.yaw -= e.movementX * 0.0024; P.pitch = Math.max(-1.3, Math.min(1.3, P.pitch - e.movementY * 0.0024)); });
  // touch: left half = move stick, right half = look
  const touch = { move: null, look: null, mx: 0, mz: 0 };
  canvas.addEventListener('touchstart', (e) => { for (const t of e.changedTouches) { const s = { id: t.identifier, x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY }; if (t.clientX < innerWidth / 2 && !touch.move) touch.move = s; else if (!touch.look) touch.look = s; } e.preventDefault(); }, { passive: false });
  canvas.addEventListener('touchmove', (e) => { for (const t of e.changedTouches) {
    if (touch.move && t.identifier === touch.move.id) { touch.mx = Math.max(-1, Math.min(1, (t.clientX - touch.move.x0) / 50)); touch.mz = Math.max(-1, Math.min(1, (t.clientY - touch.move.y0) / 50)); }
    if (touch.look && t.identifier === touch.look.id) { P.yaw -= (t.clientX - touch.look.x) * 0.006; P.pitch = Math.max(-1.3, Math.min(1.3, P.pitch - (t.clientY - touch.look.y) * 0.006)); touch.look.x = t.clientX; touch.look.y = t.clientY; }
  } e.preventDefault(); }, { passive: false });
  canvas.addEventListener('touchend', (e) => { for (const t of e.changedTouches) { if (touch.move && t.identifier === touch.move.id) { touch.move = null; touch.mx = touch.mz = 0; } if (touch.look && t.identifier === touch.look.id) touch.look = null; } });

  // ---------------------------------------------------------------- HUD
  let got; try { got = new Set(JSON.parse(localStorage.getItem('riga94-postcards') || '[]')); } catch (e) { got = new Set(); }
  const drawCards = () => { $('cards').innerHTML = SIGHTS.map((s) => `<span class="${got.has(s.id) ? 'on' : ''}" title="${s.en}">${got.has(s.id) ? '▣' : '□'}</span>`).join('') + ` ${got.size}/${SIGHTS.length}`; };
  drawCards();
  let toastT = 0;
  const toast = (h) => { $('toast').innerHTML = h; $('toast').classList.add('show'); toastT = 4.5; };

  const map = createMap({ D, city, P, free, sights: SIGHTS, got, trams, traffic });
  // the open-world layer: the player on foot and in cars, collisions, pedestrians, cars left about (sandbox.js)
  const sandbox = createSandbox({ scene, camera, city, D, P, keys, touch, traffic, trams, toast, mapOpen: () => map.open, standing: squareLife.spots || [] });
  $('load').remove(); $('help').hidden = false;
  if (!Q.get('x')) toast('<b>RĀTSLAUKUMS</b><br>Town Hall Square, a still December ' + (CV.STYLE.mood === 'day' ? 'afternoon' : 'dusk'));

  // ---------------------------------------------------------------- loop
  let last = performance.now(), time = 0, fpsAcc = 0, fpsN = 0;
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
    // move: on foot and in cars the sandbox moves the player and the camera; fly mode stays here
    if (!P.car) { const turn = (keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0); P.yaw += turn * dt * 1.9; }
    if (map.open) { for (const k in keys) keys[k] = false; touch.mx = touch.mz = 0; }
    if (P.fly) {
      let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - touch.mz;
      let r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + touch.mx;
      const l = Math.hypot(f, r); if (l > 1) { f /= l; r /= l; }
      const sp = (keys.ShiftLeft || keys.ShiftRight ? RUN : WALK) * 6, cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
      P.x += (-sy * f + cy * r) * sp * dt; P.z += (-cy * f - sy * r) * sp * dt;
      P.y = Math.max(2, P.y + ((keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0)) * 20 * dt);
      camera.position.set(P.x, P.y, P.z);
      camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
    }
    // world
    trams.update(dt, P);
    traffic.update(dt, P, trams.list);
    sandbox.update(dt);
    const eyeY = camera.position.y;
    CV.U.uTime.value = time; CV.U.uCam.value.copy(camera.position);
    { const lift = Math.max(0, eyeY - 12) * 2.2; CV.U.uFogNear.value = FOG_NEAR + lift; CV.U.uFogFar.value = FOG_FAR + lift;
      const far = FOG_FAR + lift + 25, near = Math.min(12, NEAR + Math.max(0, eyeY - 4) * 0.04);   // higher up, nothing is close: spend the depth range on the city
      if (Math.abs(camera.far - far) > 1 || Math.abs(camera.near - near) > 0.02) { camera.far = far; camera.near = near; camera.updateProjectionMatrix(); } }
    // postcards + compass to the nearest one not yet found
    let near = null, nd = 1e9;
    for (const s of SIGHTS) {
      const d = Math.hypot(s.x - P.x, s.z - P.z);
      if (d < s.r && !got.has(s.id)) { got.add(s.id); try { localStorage.setItem('riga94-postcards', JSON.stringify([...got])); } catch (e) { /* no storage */ } drawCards(); toast(`<b>${s.lv.toUpperCase()}</b><br>${s.en} · postcard ${got.size}/${SIGHTS.length}`); }
      if (!got.has(s.id) && d < nd) { nd = d; near = s; }
    }
    if (near) {
      const a = Math.atan2(near.x - P.x, near.z - P.z), rel = a - Math.atan2(-Math.sin(P.yaw), -Math.cos(P.yaw));
      const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'], k = ((Math.round(-rel / (Math.PI / 4)) % 8) + 8) % 8;
      $('compass').textContent = `${arrows[k]} ${near.lv} ${Math.round(nd)} m`;
    } else $('compass').textContent = `All ${SIGHTS.length} postcards. Paldies!`;
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('show'); }
    renderer.info.reset(); post.render(scene, camera, skyScene);
    map.update();
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5 && !view.ps1 && !LINES && time > 4) {   // hold the frame rate: step the resolution down (and slowly back up)
      const fps = fpsN / fpsAcc;
      // target 60: under 50 fps for a second the resolution steps down an eighth (to half at most); it climbs back only after
      // ten steady seconds at the display's rate, and never past a level that has failed twice (no pumping up and down)
      if (fps < 50) { if ((view.slow = (view.slow || 0) + 1) >= 2 && view.scale > 0.5) { view.slow = 0; view.calm = 0; if (view.triedUp === view.scale) view.cap = view.scale - 0.125; view.scale = Math.max(0.5, view.scale - 0.125); resize(); } }
      else { view.slow = 0; if (fps > 58 && view.scale < (view.cap || 1) && (view.calm = (view.calm || 0) + 1) > 20) { view.calm = 0; view.scale = Math.min(1, view.scale + 0.125); view.triedUp = view.scale; resize(); } else if (fps <= 58) view.calm = 0; }
    }
    if (fpsAcc > 0.5) { const info = renderer.info.render; $('fps').textContent = `${Math.round(fpsN / fpsAcc)} fps · ${info.calls} draws · ${Math.round(info.triangles / 1000)}k tris · ${P.x.toFixed(0)},${P.z.toFixed(0)} · ${renderer.domElement.height} lines`; fpsAcc = 0; fpsN = 0; }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.__riga = { THREE, CV, view, map, scene, skyScene, camera, renderer, post, city, P, trams, traffic, parked, landmarks, sandbox, keys };
  if (Q.get('zcheck')) import('./zcheck.js').then((Z) => { const r = Z.checkCoplanar(scene); console.log('zcheck', r.total ? 'FAIL' : 'ok', r); window.__riga.zcheck = r; });   // coplanarity guard, also run by pipeline/check_coplanar.mjs
}

// big plain ground outside the mapped tile, so the edge of the world is not a void
function farGround(b) {
  const M = new CV.Model(false), g = M.g('asphalt'), y = -0.02, E = 1500, up = [0, 1, 0], t = [0.92, 0.92, 0.9];
  const x0 = b.X0, z0 = b.Z0, x1 = b.X0 + b.WX, z1 = b.Z0 + b.WZ;
  const q = (a, c, d, e) => g.quad([a, y, c], [d, y, c], [d, y, e], [a, y, e], [a / 4, c / 4, d / 4, e / 4], t, up);
  q(x0 - E, z0 - E, x1 + E, z0); q(x0 - E, z1, x1 + E, z1 + E); q(x0 - E, z0, x0, z1); q(x1, z0, x1 + E, z1);
  return M.toGroup();
}

// Town Hall Square dressing. GUESS: a Christmas tree on the square in December, one kiosk, people waiting.
function squareLife(city) {
  CV.xmasTree(-112.5, 152);
  CV.kiosk(-125, 140, Math.PI * 0.5, 3);
  const coats = [[0.22, 0.24, 0.3], [0.38, 0.3, 0.24], [0.5, 0.46, 0.4], [0.18, 0.2, 0.18], [0.6, 0.22, 0.2], [0.3, 0.34, 0.42]];
  const spots = [[-100, 146, 2.6], [-98.8, 146.6, 3.3], [-117, 133, 1.2], [-92, 132, 4.4], [-108, 160, 0.4], [-121, 147, 5.6], [-96, 164, 2.2], [-110, 122, 3.0]];
  squareLife.spots = spots.filter(([x, z]) => city.heightAt(x, z) < 0.5);   // the sandbox stands a character on each (characters/)
  CV.dog(-103, 139, 1.0, [0.42, 0.34, 0.26]);
  CV.crow(-106, 0.02, 128, 0.3); CV.crow(-105.2, 0.02, 127.4, 2.1); CV.crow(-115, 0.02, 141, 4.2);
}
// two cars parked at the edge of the square (GUESS: 1990s Vecrīga still had cars on its squares)
function squareCars(scene, rand) {
  [[3, -127.5, 125.5, 0.2], [4, -130.0, 130.8, 0.25]].forEach(([ti, x, z, yaw]) => {
    const c = makeCar(CAR_TYPES[ti], rand); c.position.set(x, 0, z); c.rotation.y = yaw; scene.add(c);
  });
}

main().catch((e) => { console.error(e); status('Something went wrong: ' + e.message); });
