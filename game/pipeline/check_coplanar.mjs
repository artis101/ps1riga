#!/usr/bin/env node
// Coplanarity guard (game/README.md, "Depth rules"). Fails (exit 1) when any two different-looking surfaces
// share a plane, in the assembled game or in any landmark / vehicle module on its own.
//
//   node game/pipeline/check_coplanar.mjs            whole game + every module under landmarks/ and vehicles/
//   node game/pipeline/check_coplanar.mjs --game     the assembled game only
//   node game/pipeline/check_coplanar.mjs vehicles/vaz-2101 landmarks/riga-cathedral characters     only these modules
//   options: --top=N (lines per report, default 12), --json=out.json
//
// Modules are discovered, not listed: every .js file directly inside landmarks/<slug>/ or vehicles/<slug>/ is
// imported and every exported create*() function is called with no arguments; each THREE.Object3D that comes back
// is checked with game/js/zcheck.js. A new asset is covered as soon as its folder exists.
// Needs: node 18+, playwright (or playwright-core) and Chrome/Chromium. Set CHROME=/path/to/chrome if it is not found.
import fs from 'fs'; import path from 'path'; import { fileURLToPath, pathToFileURL } from 'url'; import { createRequire } from 'module';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2), flag = (n, d) => { const a = args.find((x) => x.startsWith('--' + n + '=')); return a ? a.split('=')[1] : d; };
const TOP = Number(flag('top', 12)), only = args.filter((a) => !a.startsWith('--')).map((a) => a.replace(/\/$/, ''));
const gameOnly = args.includes('--game');

async function loadPlaywright() {
  const req = createRequire(import.meta.url);
  const tries = ['playwright', 'playwright-core'];
  const globalDirs = [process.env.NODE_PATH, '/opt/node22/lib/node_modules', path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules')].filter(Boolean);
  for (const t of tries) { try { return (await import(t)).chromium; } catch (e) { /* next */ } }
  for (const d of globalDirs) for (const t of tries) { const f = path.join(d, t, 'index.mjs'); if (fs.existsSync(f)) return (await import(pathToFileURL(f).href)).chromium; }
  try { return req('playwright').chromium; } catch (e) { /* fall through */ }
  console.error('check_coplanar: playwright is not installed (npm i -D playwright-core).'); process.exit(2);
}
const chromium = await loadPlaywright();
const exe = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((f) => fs.existsSync(f));
const browser = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 640, height: 480 } });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const BLANK = `<!DOCTYPE html><meta charset="utf-8"><script type="importmap">{"imports":{"three":"/game/vendor/three.module.js","lm/":"/landmarks/","veh/":"/vehicles/","chr/":"/characters/"}}</script><canvas id="c"></canvas>`;
async function newPage() {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('  [page error]', e.message));
  await page.route('http://riga.test/**', (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/__blank.html') return route.fulfill({ status: 200, contentType: 'text/html', body: BLANK });
    const f = path.join(ROOT, decodeURIComponent(u.pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  return page;
}
const report = {}; let bad = 0;
function print(name, r) {
  report[name] = r;
  if (r.error) { console.log(`ERROR ${name}: ${r.error}`); bad++; return; }
  console.log(`${r.total ? 'FAIL' : 'ok  '} ${name}: ${r.triangles} triangles, ${r.total} coplanar pairs` + (r.total ? `, ${r.area} m2` : ''));
  if (r.total) bad++;
  for (const f of r.findings.slice(0, TOP)) console.log(`       ${String(f.count).padStart(5)} pairs ${String(f.area).padStart(9)} m2  gap ${(f.minGap * 1000).toFixed(1)} mm  normal ${f.normal.join(',')}  at ${f.at.join(',')}  ${f.pair}`);
  if (r.findings.length > TOP) console.log(`       ... ${r.findings.length - TOP} more groups (--top=N)`);
}

// ---------------------------------------------------------------- the assembled game
if (!only.length) {
  const page = await newPage();
  await page.goto('http://riga.test/game/index.html?cars=34&parked=60');
  try {
    await page.waitForFunction(() => window.__riga, null, { timeout: 240000 });
    print('game', await page.evaluate(async () => {
      const Z = await import('/game/js/zcheck.js'), CV = await import('/game/js/cv.js');
      const names = new Map(); for (const k in CV.TEX) { try { names.set(CV.MAT(k), k); } catch (e) { /* no material */ } }
      for (const [k, g] of Object.entries(window.__riga.landmarks)) g.name = g.name || k;
      return Z.checkCoplanar(window.__riga.scene, { texNames: (m) => names.get(m) });
    }));
  } catch (e) { print('game', { error: e.message.split('\n')[0] }); }
  await page.close();
}

// ---------------------------------------------------------------- every asset module on its own
if (!gameOnly) {
  const dirs = [];
  for (const kind of ['landmarks', 'vehicles', '.']) {   // '.' picks up characters/ (the people generator)
    const base = path.join(ROOT, kind); if (!fs.existsSync(base)) continue;
    for (const d of fs.readdirSync(base).sort()) {
      const rel = kind === '.' ? d : kind + '/' + d;
      if (kind === '.' && d !== 'characters') continue;
      if (!fs.statSync(path.join(base, d)).isDirectory() || d === 'vendor' || d.startsWith('.')) continue;
      if (only.length && !only.includes(rel)) continue;
      const files = fs.readdirSync(path.join(base, d)).filter((f) => f.endsWith('.js') && !/_data\.js$|^ps1\.js$/.test(f));
      if (files.length) dirs.push({ rel, files });
    }
  }
  for (const { rel, files } of dirs) {
    const page = await newPage();
    await page.goto('http://riga.test/__blank.html');
    try {
      const res = await page.evaluate(async ({ rel, files }) => {
        const THREE = await import('three'), Z = await import('/game/js/zcheck.js');
        const out = [];
        for (const f of files) {
          let mod; try { mod = await import('/' + rel + '/' + f); } catch (e) { out.push({ name: f, r: { error: 'import failed: ' + e.message } }); continue; }
          for (const [k, fn] of Object.entries(mod)) {
            if (typeof fn !== 'function' || !/^create/.test(k)) continue;
            let obj; try { obj = fn(); } catch (e) { out.push({ name: f + ' ' + k + '()', r: { error: e.message } }); continue; }
            if (!obj || !obj.isObject3D) continue;
            out.push({ name: k + '()', r: Z.checkCoplanar(obj) });
          }
        }
        return out;
      }, { rel, files });
      if (!res.length) console.log(`skip ${rel}: no create*() export`);
      for (const { name, r } of res) print(rel + ' ' + name, r);
    } catch (e) { print(rel, { error: e.message.split('\n')[0] }); }
    await page.close();
  }
}
await browser.close();
if (flag('json')) fs.writeFileSync(flag('json'), JSON.stringify(report, null, 1));
console.log(bad ? `\ncheck_coplanar: ${bad} target(s) FAILED. Separate the surfaces by at least 3 mm, or put flat ground pieces on a LAYERS height (game/js/depth.js).` : '\ncheck_coplanar: all clear.');
process.exit(bad ? 1 : 0);
