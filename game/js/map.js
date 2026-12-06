// Minimap (top right, north up) and the full map on M with zoom, pan and click-to-teleport.
// Drawn once from the real map data (riga-map/riga-oldtown.json) in the game's tempera palette.
// Live markers: the player, landmarks (postcards), trams, moving cars.

const PX = 0.5;   // base raster: pixels per metre
const COL = {
  ground: '#cfc8b4', park: '#a9b391', water: '#7f949a', road: '#9b968c', foot: '#bdb5a2', track: '#5c5652',
  bldg: '#8a7f73', bldgEdge: '#6c635a', lm: '#9c4a3c', ink: '#2a2826', paper: '#e9e2cc',
  player: '#c42a24', tram: '#a6322a', car: '#2f3e58', sight: '#f4ead0', got: '#7d8f6b',
};

export function createMap({ D, city, P, free, sights, got, trams, traffic }) {
  const B = city.bounds, W = Math.ceil(B.WX * PX), H = Math.ceil(B.WZ * PX);
  // ---------- base raster ----------
  const base = document.createElement('canvas'); base.width = W; base.height = H;
  const g = base.getContext('2d');
  const tx = (x) => (x - B.X0) * PX, tz = (z) => (z - B.Z0) * PX;
  const ring = (o) => { g.moveTo(tx(o[0]), tz(-o[1])); for (let i = 2; i < o.length; i += 2) g.lineTo(tx(o[i]), tz(-o[i + 1])); g.closePath(); };
  const poly = (rec, fill, stroke) => { g.beginPath(); ring(rec.o); (rec.h || []).forEach(ring); g.fillStyle = fill; g.fill('evenodd'); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); } };
  const line = (p, w, col) => { g.beginPath(); g.moveTo(tx(p[0]), tz(-p[1])); for (let i = 2; i < p.length; i += 2) g.lineTo(tx(p[i]), tz(-p[i + 1])); g.strokeStyle = col; g.lineWidth = Math.max(1, w * PX); g.lineCap = g.lineJoin = 'round'; g.stroke(); };
  g.fillStyle = COL.ground; g.fillRect(0, 0, W, H);
  D.green.forEach((r) => poly(r, COL.park));
  D.water.forEach((r) => poly(r, COL.water));
  D.roads.forEach((r) => { if (r.t === 'r') line(r.p, r.w, COL.road); });
  D.roads.forEach((r) => { if (r.t === 'f') line(r.p, r.w, COL.foot); });
  D.roads.forEach((r) => { if (r.t === 't') line(r.p, 1.2, COL.track); });
  D.buildings.forEach((b) => poly(b, b.lm || /paviljons$/.test(b.n || '') ? COL.lm : COL.bldg, COL.bldgEdge));
  // street names are not in the data; label the landmarks instead (drawn live so the found ones change colour)

  // ---------- minimap ----------
  const mini = document.createElement('canvas'); mini.id = 'minimap'; mini.width = 150; mini.height = 150;
  mini.title = 'Map (M)';
  document.body.appendChild(mini);
  const mg = mini.getContext('2d'); mg.imageSmoothingEnabled = false;
  const MINI_M = 1.0;   // minimap pixels per metre (150 px ≈ 150 m across)

  // ---------- full map ----------
  const wrap = document.createElement('div'); wrap.id = 'bigmap'; wrap.hidden = true;
  wrap.innerHTML = '<canvas></canvas><div class="mhelp"><b>M</b> close · <b>CLICK</b> a street to go there · <b>WHEEL</b> zoom · <b>DRAG</b> pan</div>';
  document.body.appendChild(wrap);
  const big = wrap.querySelector('canvas'), bg = big.getContext('2d');
  const view = { cx: P.x, cz: P.z, s: 1 };   // centre (world) and screen pixels per metre
  let open = false;

  const css = document.createElement('style');
  css.textContent = `
#minimap{position:fixed;right:12px;top:32px;width:150px;height:150px;border:2px solid #2a2826;box-shadow:0 0 0 2px #e9e2cc;image-rendering:pixelated;cursor:pointer;z-index:3}
#bigmap{position:fixed;inset:0;background:#2a2826e6;z-index:5}
#bigmap canvas{position:absolute;inset:0;width:100%;height:100%;cursor:crosshair;touch-action:none}
#bigmap .mhelp{position:absolute;left:0;right:0;bottom:10px;text-align:center;font-size:12px;letter-spacing:.06em;color:#f1ecd9;pointer-events:none;text-shadow:1px 1px 0 #1d1f1e}
#bigmap .mhelp b{color:#e9d9a0}
@media (max-width:600px){#minimap{width:110px;height:110px}}`;
  document.head.appendChild(css);

  const setOpen = (v) => {
    open = v; wrap.hidden = !v;
    if (v) { if (document.pointerLockElement) document.exitPointerLock(); view.cx = P.x; view.cz = P.z; fitScale(); drawBig(); }
  };
  const fitScale = () => { big.width = innerWidth; big.height = innerHeight; view.s = Math.max(view.s, 0.2); if (view.s === 1) view.s = Math.min(innerWidth / B.WX, innerHeight / B.WZ) * 1.6; };
  addEventListener('keydown', (e) => { if (e.code === 'KeyM') setOpen(!open); if (e.code === 'Escape' && open) setOpen(false); });
  mini.addEventListener('click', () => setOpen(true));
  addEventListener('resize', () => { if (open) { big.width = innerWidth; big.height = innerHeight; drawBig(); } });

  const toScreen = (x, z) => [(x - view.cx) * view.s + big.width / 2, (z - view.cz) * view.s + big.height / 2];
  const toWorld = (sx, sy) => [(sx - big.width / 2) / view.s + view.cx, (sy - big.height / 2) / view.s + view.cz];

  function marker(ctx, x, y, yaw, size, col) {   // arrow pointing where the player looks
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    ctx.beginPath();
    ctx.moveTo(x + fx * size, y + fz * size);
    ctx.lineTo(x - fx * size * 0.6 + fz * size * 0.6, y - fz * size * 0.6 - fx * size * 0.6);
    ctx.lineTo(x - fx * size * 0.25, y - fz * size * 0.25);
    ctx.lineTo(x - fx * size * 0.6 - fz * size * 0.6, y - fz * size * 0.6 + fx * size * 0.6);
    ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = COL.paper; ctx.lineWidth = 1; ctx.stroke();
  }
  function movers(ctx, proj, r) {
    ctx.fillStyle = COL.tram;
    for (const t of trams.list) if (t.g.visible) { const [x, y] = proj(t.g.position.x, t.g.position.z); ctx.fillRect(x - r * 1.5, y - r * 1.5, r * 3, r * 3); }
    ctx.fillStyle = COL.car;
    for (const c of traffic.list) { const [x, y] = proj(c.car.position.x, c.car.position.z); ctx.fillRect(x - r, y - r, r * 2, r * 2); }
  }
  function sightsOn(ctx, proj, labels) {
    ctx.font = '12px "Courier New",monospace'; ctx.textAlign = 'center';
    for (const s of sights) {
      const [x, y] = proj(s.x, s.z), on = got.has(s.id);
      ctx.fillStyle = on ? COL.got : COL.sight; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.rect(x - 4, y - 4, 8, 8); ctx.stroke(); ctx.fill();
      if (labels) { ctx.lineWidth = 3; ctx.strokeText(s.lv, x, y - 9); ctx.fillStyle = on ? '#c9d6b6' : COL.sight; ctx.fillText(s.lv, x, y - 9); }
    }
  }

  function drawMini() {
    const k = MINI_M / PX, w = mini.width, h = mini.height;
    mg.fillStyle = COL.ground; mg.fillRect(0, 0, w, h);
    const sx = tx(P.x) - (w / 2) / k, sy = tz(P.z) - (h / 2) / k;
    mg.drawImage(base, sx, sy, w / k, h / k, 0, 0, w, h);
    const proj = (x, z) => [(x - P.x) * MINI_M + w / 2, (z - P.z) * MINI_M + h / 2];
    movers(mg, proj, 1.5);
    sightsOn(mg, proj, false);
    // nearest postcard off the edge: a tick on the border pointing at it
    marker(mg, w / 2, h / 2, P.heading ?? P.yaw, 7, COL.player);
    mg.fillStyle = COL.ink; mg.font = 'bold 11px "Courier New",monospace'; mg.textAlign = 'center'; mg.fillText('N', w / 2, 11);
  }
  function drawBig() {
    const w = big.width, h = big.height;
    bg.fillStyle = '#2a2826'; bg.fillRect(0, 0, w, h);
    bg.imageSmoothingEnabled = view.s < PX;
    const [x0, y0] = toScreen(B.X0, B.Z0);
    bg.drawImage(base, x0, y0, B.WX * view.s, B.WZ * view.s);
    movers(bg, toScreen, Math.max(1.5, view.s * 1.2));
    sightsOn(bg, toScreen, true);
    const [px, py] = toScreen(P.x, P.z);
    marker(bg, px, py, P.heading ?? P.yaw, 11, COL.player);
    if (hover) {
      const ok = free(hover[0], hover[1]);
      const [hx, hy] = toScreen(hover[0], hover[1]);
      bg.strokeStyle = ok ? COL.paper : '#c42a24'; bg.lineWidth = 2; bg.beginPath(); bg.arc(hx, hy, 7, 0, 6.3); bg.stroke();
    }
  }

  // ---------- interaction on the full map ----------
  let drag = null, hover = null;
  const pts = new Map(); let pinch = 0;
  big.addEventListener('pointerdown', (e) => { big.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); drag = { x: e.clientX, y: e.clientY, moved: 0 }; pinch = 0; });
  big.addEventListener('pointermove', (e) => {
    hover = toWorld(e.clientX, e.clientY);
    if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch); pinch = d; if (drag) drag.moved = 99; return;
    }
    if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); view.cx -= dx / view.s; view.cz -= dy / view.s; drag.x = e.clientX; drag.y = e.clientY; }
    drawBig();
  });
  const end = (e) => {
    pts.delete(e.pointerId);
    if (drag && drag.moved < 6 && e.type === 'pointerup' && pts.size === 0) teleport(...toWorld(e.clientX, e.clientY));
    if (pts.size === 0) drag = null;
  };
  big.addEventListener('pointerup', end); big.addEventListener('pointercancel', end);
  const zoomAt = (sx, sy, f) => {
    const [wx, wz] = toWorld(sx, sy);
    view.s = Math.max(0.15, Math.min(6, view.s * f));
    view.cx = wx - (sx - big.width / 2) / view.s; view.cz = wz - (sy - big.height / 2) / view.s;
    drawBig();
  };
  big.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

  function teleport(x, z) {
    // the nearest walkable spot to the click, searched in growing rings
    let spot = null;
    for (let r = 0; r <= 40 && !spot; r += 1) {
      const n = Math.max(1, Math.round(r * 6));
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (free(px, pz)) { spot = [px, pz]; break; } }
    }
    if (!spot) return;
    P.x = spot[0]; P.z = spot[1];
    if (P.fly) P.fly = false;
    setOpen(false);
  }

  return {
    get open() { return open; },
    update() { drawMini(); if (open) drawBig(); },
  };
}
