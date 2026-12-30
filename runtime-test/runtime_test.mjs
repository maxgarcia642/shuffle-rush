#!/usr/bin/env node
/**
 * Shuffle Rush v2.5 — REAL-BROWSER runtime test (headless Chromium via Playwright).
 * Boots the actual game (vendored Phaser 3.70, local placeholder assets), then
 * drives it the way a player would and asserts the v2/v2.1 claims one by one.
 *   node runtime_test.mjs <appDir> [--out dir]
 *
 * Renderer note: headless Chromium has no GPU; its software WebGL (SwiftShader) runs the
 * GameScene at ~1–2 fps, which breaks any timing test. Static scenes/screenshots run on
 * WebGL (the real look); gameplay/persistence groups run with ?forceCanvas=1 (Phaser's
 * Canvas renderer, 28–47 fps here). The game itself ships with Phaser.AUTO untouched.
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = require('playwright');

const dir = process.argv[2] || 'app';
const OUT = (() => { const i = process.argv.indexOf('--out'); return i > 0 ? process.argv[i + 1] : 'rt-out'; })();
fs.mkdirSync(OUT, { recursive: true });

// ── static server ───────────────────────────────────────────────────────────
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.webm': 'video/webm', '.mp4': 'video/mp4' };
const PIXEL_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
// The test app is read once, before the server starts. A request picks one of these by its address: it never names a file on the disk.
const files = new Map(), serve = (name, body) => files.set('/' + name.replaceAll('\\', '/'), { type: MIME[path.extname(name).toLowerCase()] || 'application/octet-stream', body });
for (const name of fs.readdirSync(dir, { recursive: true })) if (fs.statSync(path.join(dir, name)).isFile()) serve(name, fs.readFileSync(path.join(dir, name)));
files.set('/', files.get('/index.html'));
const served404 = [];
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]), file = files.get(p);
  if (p.startsWith('/__rosebud/')) { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(PIXEL_PNG); return; } // Rosebud serves these in production
  if (!file) { served404.push(p); res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': file.type }); res.end(file.body);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const url = (canvas) => base + 'index.html' + (canvas ? '?forceCanvas=1' : '');

// ── harness ─────────────────────────────────────────────────────────────────
const results = [];
const S = (id, name, reason) => { results.push({ id, name, ok: null, evidence: String(reason).slice(0, 240) }); console.log(`SKIP  ${id} ${name} — ${reason}`); };
// ONLY=G,H,G10 node runtime_test.mjs app → run just those groups (B is part of A, G11 of G10). Full evidence goes to results.json.
const GROUPS = ['A', 'C', 'D', 'E', 'F', 'G', 'G10', 'H', 'L', 'U', 'N', 'T', 'W'];      // W takes about ten minutes and runs only when it is asked for
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.toUpperCase().split(',').map(x => x.trim()).filter(Boolean).map(x => ({ B: 'A', G11: 'G10' })[x] || x)) : null;
if (ONLY && (!ONLY.size || [...ONLY].some(g => !GROUPS.includes(g)))) { console.error(`ONLY=${process.env.ONLY}: the groups are ${GROUPS.join(', ')}`); process.exit(2); }   // it used to run nothing and pass
const want = (g) => !ONLY || ONLY.has(g);
const T = (id, name, ok, evidence = '') => { results.push({ id, name, ok: !!ok, evidence: String(evidence).slice(0, 1500) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${id} ${name}${evidence ? ' — ' + String(evidence).slice(0, 170) : ''}`); };
// Two launches: the GL flags give WebGL (SwiftShader) for the real-look screenshots but route even
// Canvas-2D compositing through software GL (~3 fps); the plain launch runs Canvas at ~34 fps.
const COMMON = ['--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'];
const browserGL = await chromium.launch({ headless: true, args: [...COMMON, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const browser = await chromium.launch({ headless: true, args: COMMON });

async function newPage(ctxOpts = {}, initScript = null, which = 'fast') {
  const context = await (which === 'gl' ? browserGL : browser).newContext({ viewport: { width: 1280, height: 860 }, ...ctxOpts });
  // Phaser gates audio formats on canPlayType; headless builds may lack mp3 — placeholders are WAV bytes anyway.
  await context.addInitScript(() => {
    const orig = HTMLMediaElement.prototype.canPlayType;
    HTMLMediaElement.prototype.canPlayType = function (t) { const r = orig.call(this, t); return r || (/audio\/(mpeg|mp3|ogg|wav|x-wav|webm|aac|mp4)/.test(t) ? 'probably' : r); };
  });
  if (initScript) await context.addInitScript(initScript);
  // v2.3: the shipped LeaderboardConfig.js points at the live Supabase project — keep the test offline
  // and local by default; G10/G11 register their own (later routes win).
  await context.route('**/LeaderboardConfig.js', r => r.fulfill({ contentType: 'text/javascript', body: 'export const SUPABASE_CONFIG = null;' }));
  const page = await context.newPage();
  const log = { errors: [], console: [] };
  page.on('pageerror', e => log.errors.push(String(e.message || e)));
  page.on('console', m => { log.console.push(m.text()); if (m.type() === 'error') log.errors.push('console.error: ' + m.text()); });
  page.log = log; page.ctx = context;
  return page;
}
const shot = (page, name, timeout = 30000) => page.screenshot({ path: path.join(OUT, name + '.png'), timeout }).then(() => true).catch(() => false);
// Pixel analysis of what the user actually sees (page screenshot), not a WebGL readback.
const shotStats = async (page, timeout = 30000) => {
  let buf; try { buf = await page.screenshot({ timeout }); } catch (e) { return { error: 'screenshot timed out after ' + timeout + ' ms (software WebGL)' }; }
  const b64 = Buffer.from(buf).toString('base64');
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; const hist = new Map(); let n = 0;
    for (let i = 0; i < d.length; i += 4 * 97) { const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4); hist.set(k, (hist.get(k) || 0) + 1); n++; }
    const top = Math.max(...hist.values());
    return { distinctColors: hist.size, dominantShare: +(top / n).toFixed(2), sampled: n };
  }, b64);
};
// Where is a coloured stroke actually DRAWN on game row gy? (from the page screenshot, so it works on WebGL too)
const strokeSpanOnRow = async (page, gy, rgb, tol = 30, timeout = 30000) => {
  let buf; try { buf = await page.screenshot({ timeout }); } catch (e) { return { error: 'screenshot timeout' }; }
  return page.evaluate(async ([b64, gy, rgb, tol]) => {
    const sm = window.__game.scale; const b = sm.canvasBounds; const ds = sm.displayScale.x;
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const y = Math.round(b.y + gy / sm.displayScale.y); const row = g.getImageData(0, y, c.width, 1).data; const xs = [];
    for (let x = 0; x < c.width; x++) { const r = row[x * 4], gg = row[x * 4 + 1], bl = row[x * 4 + 2]; if (Math.abs(r - rgb[0]) < tol && Math.abs(gg - rgb[1]) < tol && Math.abs(bl - rgb[2]) < tol) xs.push((x - b.x) * ds); }
    xs.sort((a, b) => a - b); return xs.length ? { span: [+xs[0].toFixed(0), +xs[xs.length - 1].toFixed(0)], centre: +xs[Math.floor(xs.length / 2)].toFixed(1), n: xs.length } : { none: true };
  }, [Buffer.from(buf).toString('base64'), gy, rgb, tol]);
};
const waitFor = async (page, fn, ms = 8000, step = 100) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(fn)) return true; await page.waitForTimeout(step); } return false; };
const boot = async (page, canvas) => { await page.goto(url(canvas), { waitUntil: 'load' }); const ok = await waitFor(page, () => !!window.__game && window.__game.isBooted, 20000); await page.waitForTimeout(600); return ok; };
const startScene = async (page, key) => {
  await page.evaluate((k) => { const g = window.__game; g.scene.getScenes(true).forEach(s => g.scene.stop(s.scene.key)); g.scene.start(k); }, key);
  const t0 = Date.now();
  while (Date.now() - t0 < 10000) { const ok = await page.evaluate((k) => { const s = window.__game.scene.getScene(k); return !!(s && s.scene.isActive()); }, key); if (ok) break; await page.waitForTimeout(100); }
  await page.waitForTimeout(400);
};
// Game-world → page coordinates through Phaser's ScaleManager (FIT + CENTER_BOTH), then a real mouse click.
const clickWorld = async (page, wx, wy) => {
  const p = await page.evaluate(([x, y]) => { const sm = window.__game.scale; const b = sm.canvasBounds; return { x: b.x + x / sm.displayScale.x, y: b.y + y / sm.displayScale.y }; }, [wx, wy]);
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForTimeout(40); await page.mouse.up();
  return p;
};
const until = async (ask, ms = 8000) => { const t0 = Date.now(); for (;;) { const x = await ask(); if (x || Date.now() - t0 > ms) return x; await new Promise(r => setTimeout(r, 80)); } };
/** Every text on the screen of a scene. */
const words = (page, key = 'GameScene') => page.evaluate((key) => { const out = [], walk = (list) => { for (const o of list) if (o.visible) { if (o.type === 'Text' && o.text) out.push(o.text); if (o.list) walk(o.list); } }; walk(window.__game.scene.getScene(key).children.list); return out; }, key);
const reads = (page, what, key, ms) => until(async () => (await words(page, key)).find(w => what.test(w)), ms);
/**
 * The menu's LEADERBOARD window, opened by a real click: the lines of its two halves as they stand on the screen ("1. ANN 900"),
 * and the texts that touch another one or stick out of the window. null: it did not open.
 */
const openHall = async (page) => { await clickWorld(page, 1024 - 100, 768 - 120); return !!(await reads(page, /^HALL OF FAME$/, 'MenuScene', 4000)); };
const hall = (page) => page.evaluate(() => {
  const win = window.__game.scene.getScene('MenuScene').children.list.find(o => o.type === 'Container' && o.depth === 2000); if (!win) return null;
  const all = [], walk = (list) => { for (const o of list) if (o.visible) { if (o.type === 'Text' && o.text) all.push({ t: o.text, b: o.getBounds() }); if (o.list) walk(o.list); } }; walk(win.list);
  const frame = win.list.find(o => o.type === 'Rectangle' && o.strokeColor === 0xff00ff).getBounds(), listed = all.filter(o => o.b.top > 170 && o.b.bottom < 625);
  const half = (from, to) => { const rows = new Map(); for (const o of listed) if (o.b.centerX >= from && o.b.centerX < to) { const y = Math.round(o.b.centerY / 45); rows.set(y, [...(rows.get(y) || []), o]); } return [...rows.keys()].sort((a, b) => a - b).map(y => rows.get(y).sort((a, b) => a.b.x - b.b.x).map(o => o.t).join(' ')); };
  const touch = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  return { words: all.map(o => o.t), left: half(0, 512), right: half(512, 1024), bad: all.filter((o, i) => o.b.left < frame.left || o.b.right > frame.right || o.b.bottom > frame.bottom || all.some((p, k) => k !== i && touch(o.b, p.b))).map(o => o.t) };
});

// A short clip, recorded by the page itself (no ffmpeg needed). Right after the browser starts a recording
// can come out empty, so it tries again.
const recordClip = async (page) => {
  const b64 = await page.evaluate(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 96, height: 64 }), g = c.getContext('2d'); let film = null;
    for (let tries = 0; tries < 5 && !(film && film.size > 1000); tries++) {
      const rec = new MediaRecorder(c.captureStream(15), { mimeType: 'video/webm' }), parts = []; rec.ondataavailable = e => parts.push(e.data);
      const done = new Promise(r => { rec.onstop = r; }); rec.start();
      for (let i = 0; i < 26; i++) { g.fillStyle = i % 2 ? '#ff00aa' : '#00ddff'; g.fillRect(0, 0, 96, 64); g.fillStyle = '#ffffff'; g.fillRect(i * 3, 20, 20, 20); await new Promise(r => setTimeout(r, 65)); }
      rec.stop(); await done; film = new Blob(parts, { type: 'video/webm' });
    }
    return new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(film); });
  });
  return Buffer.from(b64, 'base64');
};

// In-page bot (v2.3): presses a marker's key when the chosen clock reaches targetTime + offsetMs.
// clock 'now' = Conductor.nowMs() (what judgment uses) · 'raw' = the audio clock itself.
const installBot = (page) => page.evaluate(() => {
  window.__rtBot = {
    code(k) { return ({ UP: 'ArrowUp', DOWN: 'ArrowDown', LEFT: 'ArrowLeft', RIGHT: 'ArrowRight', SPACE: 'Space' })[k] || (/^[0-9]$/.test(k) ? 'Digit' + k : 'Key' + k); },
    // late: how many ms ago the finger went down. A busy computer wakes this bot up to 200 ms late. That is not the game's
    // doing, and a real key press says when it was made, however late it is handed over: so does this one.
    press(k, late = 0) { const code = this.code(k), down = new KeyboardEvent('keydown', { code, key: k.length === 1 ? k.toLowerCase() : k, bubbles: true }); if (late > 0) Object.defineProperty(down, 'timeStamp', { value: performance.now() - late }); window.dispatchEvent(down); setTimeout(() => window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k, bubbles: true })), 30); },
    async hit(n, { offsetMs = 0, clock = 'now', minLead = 120 } = {}) {
      const s = window.__game.scene.getScene('GameScene'); const out = []; this.late = [];
      const clk = () => clock === 'raw' ? s.rhythmSystem.now() * 1000 : s.rhythmSystem.nowMs();
      for (let i = 0; i < n; i++) {
        const t0 = performance.now(); let m = null;
        while (!m && performance.now() - t0 < 9000) { const now = s.rhythmSystem.nowMs(); m = s.beatMarkers.filter(x => !x.hit && x.targetTime - now > minLead).sort((a, b) => a.targetTime - b.targetTime)[0]; if (!m) await new Promise(r => setTimeout(r, 15)); }
        if (!m) break;
        while (clk() < m.targetTime + offsetMs - 2) await new Promise(r => setTimeout(r, Math.max(1, Math.min(10, (m.targetTime + offsetMs - clk()) / 2))));
        const before = s.replay.events.length;
        const late = clk() - m.targetTime - offsetMs; this.late.push(Math.round(late));
        this.press(m.requiredKey, late);
        const t1 = performance.now(); while (s.replay.events.length === before && performance.now() - t1 < 600) await new Promise(r => setTimeout(r, 5));
        const ev = s.replay.events[s.replay.events.length - 1];
        out.push(s.replay.events.length > before && ev ? ev[2] : null);
      }
      return out;
    }
  };
});

// ═══════════════════ A. BOOT + MENU (WebGL, the real look) ════════════════════
let bootedWebGL = false;
if (want('A')) {
  const page = await newPage({}, null, 'gl');
  const booted = await boot(page, false);
  await page.waitForTimeout(1500);
  const b = await page.evaluate(() => ({
    scenes: window.__game.scene.scenes.map(s => s.scene.key), active: window.__game.scene.getScenes(true).map(s => s.scene.key),
    reg: ['themeId', 'timingMode', 'noFail', 'backdropStyle', 'juiceOn', 'particleDensity', 'musicVol', 'sfxVol', 'latencyOffsetMs'].map(k => [k, window.__game.registry.get(k)]),
    renderer: window.__game.renderer.type === 2 ? 'WebGL' : 'Canvas'
  }));
  bootedWebGL = booted && b.renderer === 'WebGL';
  const bootLog = page.log.console.find(l => l.includes('SHUFFLE RUSH v2 boot complete'));
  const hydrate = page.log.console.find(l => l.includes('Hydrated:'));
  T('A1', 'boots in real Chromium (WebGL), boot line + hydrate line present, 0 page errors', booted && bootLog && hydrate && page.log.errors.length === 0, `renderer=${b.renderer} · ${hydrate} · errors=${page.log.errors.length}${page.log.errors[0] ? ' first=' + page.log.errors[0] : ''}`);
  T('A2', 'all 6 scenes registered incl. SettingsScene and TourScene; MenuScene active', b.scenes.includes('SettingsScene') && b.scenes.includes('TourScene') && b.scenes.length === 6 && b.active.includes('MenuScene'), b.scenes.join(','));
  const regMap = Object.fromEntries(b.reg);
  T('A3', 'settings defaults seeded (theme/timing/noFail/backdrop/juice/density/volumes/latency)', regMap.themeId === 'neonRush' && regMap.timingMode === 'normal' && regMap.noFail === false && regMap.backdropStyle === 'aurora' && regMap.juiceOn === true && regMap.particleDensity === 1 && regMap.musicVol === 0.4 && regMap.sfxVol === 0.5 && regMap.latencyOffsetMs === 0, JSON.stringify(regMap));
  T('A4', 'no 404s for the 45 referenced assets', served404.filter(p => p.startsWith('/assets')).length === 0, served404.length ? 'missing: ' + served404.slice(0, 5).join(',') : 'all 45 served');
  await shot(page, '01-menu');
  const px = await shotStats(page);
  T('A5', 'menu renders (screenshot has real content: many colours, no single colour dominating) — 01-menu.png', px.distinctColors > 12 && px.dominantShare < 0.9, JSON.stringify(px));
  const menuPal = await page.evaluate(() => { const m = window.__game.scene.getScene('MenuScene'); return m.colors && m.colors.length && m.colors[0].main; });
  T('A6', 'MenuScene palette derives from ThemeManager (neonRush neon[0] = 0xff00ff)', menuPal === 0xff00ff, 'colors[0].main=0x' + (menuPal >>> 0).toString(16));
  // The hexes must be DRAWN where their (x, y) says (v1 drew them 60×70 px off): purple stroke of the
  // SETTINGS hex (0xb967ff) on its centre row must be centred on x=240; cyan DANCER LAB on x=90.
  const h = await page.evaluate(() => window.__game.scale.height);
  // geometry check on a Canvas-renderer page (direct backing-store read in game pixels, no fade/GL noise)
  const geoPage = await newPage(); await boot(geoPage, true); await geoPage.waitForTimeout(3500);
  const spans = await geoPage.evaluate(async ([gy]) => {
    const c = document.querySelector('canvas'); const g2 = c.getContext('2d');
    const one = (cx, rgb) => { const row = g2.getImageData(0, gy, c.width, 1).data; const xs = []; for (let x = Math.max(0, cx - 100); x < Math.min(c.width, cx + 100); x++) { const r = row[x * 4], gg = row[x * 4 + 1], b = row[x * 4 + 2]; if (Math.abs(r - rgb[0]) < 45 && Math.abs(gg - rgb[1]) < 45 && Math.abs(b - rgb[2]) < 45) xs.push(x); } return xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : NaN; };
    const med = (a) => { a = a.filter(v => !isNaN(v)).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : NaN; };
    const S = [], D = []; for (let i = 0; i < 3; i++) { S.push(one(240, [185, 103, 255])); D.push(one(90, [0, 255, 255])); await new Promise(r => setTimeout(r, 300)); }
    return { settings: med(S), dancer: med(D), samples: { S, D } };
  }, [h - 140]);
  await geoPage.ctx.close();
  const spanS = { centre: spans.settings }, spanD = { centre: spans.dancer };
  T('A7a', 'menu hex buttons are drawn where their coordinates say (stroke pixels on the centre row have their median at x=240 / x=90)', spanS.centre != null && Math.abs(spanS.centre - 240) <= 8 && spanD.centre != null && Math.abs(spanD.centre - 90) <= 8, `SETTINGS centre=${spans.settings} · DANCER LAB centre=${spans.dancer} (3 samples each: ${JSON.stringify(spans.samples)})`);
  // negative: a click just outside the hex (v1's old nominal point) must NOT route
  await clickWorld(page, 300, h - 70);
  const wrongly = await waitFor(page, () => { const s = window.__game.scene.getScene('SettingsScene'); return !!(s && s.scene.isActive()); }, 4000);
  T('A7b', 'a click 60×70 px outside the SETTINGS hex (v1\'s old nominal point) does NOT route', !wrongly, `routed=${wrongly}`);
  // REAL pointer click on the SETTINGS hex centre (240, height-140)
  const pt = await clickWorld(page, 240, h - 140);
  const routed = await waitFor(page, () => { const s = window.__game.scene.getScene('SettingsScene'); return !!(s && s.scene.isActive()); }, 15000);
  T('A7', 'REAL mouse click on the CENTRE of the menu SETTINGS hex routes to SettingsScene', routed, `clicked page(${pt.x.toFixed(0)},${pt.y.toFixed(0)}) → active=${routed}`);
  if (!routed) await startScene(page, 'SettingsScene');
  await page.waitForTimeout(800);
  // ── B. SETTINGS (still WebGL for the glass-UI screenshots) ──
  const e0 = page.log.errors.length;
  const st = await page.evaluate(() => { const s = window.__game.scene.getScene('SettingsScene'); return { rows: s._rows.length, children: s.children.list.length, backdrop: s.backdrop && s.backdrop.kind, labels: s._rows.map(r => r.pill.labelText.text) }; });
  T('B1', 'SettingsScene builds: 12 rows on GlassUI over a live Backdrop', st.rows === 12 && st.backdrop === 'aurora' && st.children > 60, `rows=${st.rows} backdrop=${st.backdrop} children=${st.children} labels=${st.labels.slice(0, 4).join('|')}`);
  const paint = await page.evaluate(() => { const g = window.__game, all = g.scene.getScene('SettingsScene').children.list.flatMap(o => o.list || [o]); return { curves: all.filter(o => o.type === 'Graphics').length, pictures: all.filter(o => o.type === 'Image' && /^glass-/.test(o.texture.key)).length, painted: Object.keys(g.textures.list).filter(k => /^glass-/.test(k)).length }; });
  T('B1b', 'the glass buttons of SETTINGS are pictures, painted once per kind, so the page costs little on a phone', paint.curves <= 4 && paint.pictures > 30 && paint.painted < 12, JSON.stringify(paint));
  await shot(page, '02-settings-neonRush');
  await page.evaluate(() => window.__game.scene.getScene('SettingsScene')._cycleTheme(1));
  await page.waitForTimeout(600);
  const th = await page.evaluate(async () => { const TM = (await import('/ThemeManager.js')).default; const s = window.__game.scene.getScene('SettingsScene'); return { id: TM.currentId, reg: window.__game.registry.get('themeId'), label: s._rows[0].pill.labelText.text }; });
  T('B2', 'THEME cycles → ThemeManager + registry + pill label update, scene re-skins live', th.id === 'vaporDusk' && th.reg === 'vaporDusk' && th.label === 'VAPOR DUSK', JSON.stringify(th));
  await shot(page, '03-settings-vaporDusk');
  await page.evaluate(() => { const s = window.__game.scene.getScene('SettingsScene'); s._cycleList('backdropStyle', ['aurora', 'vector', 'metro', 'off'], 1, true); });
  await page.waitForTimeout(600);
  const bd = await page.evaluate(() => { const s = window.__game.scene.getScene('SettingsScene'); return { kind: s.backdrop.kind, reg: window.__game.registry.get('backdropStyle') }; });
  T('B3', 'BACKDROP cycles aurora→vector and rebuilds', bd.kind === 'vector' && bd.reg === 'vector', JSON.stringify(bd));
  await shot(page, '04-settings-vector-backdrop');
  await page.evaluate(() => { const s = window.__game.scene.getScene('SettingsScene'); s._cycleList('timingMode', ['relaxed', 'normal', 'strict'], 1); s._toggle('noFail'); s._cycleList('sfxVol', [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1], 1); s._refresh(); });
  const vals = await page.evaluate(() => ['timingMode', 'noFail', 'sfxVol'].map(k => window.__game.registry.get(k)));
  T('B4', 'TIMING / NO-FAIL / SFX VOL rows mutate registry', vals[0] === 'strict' && vals[1] === true && vals[2] === 0.6, JSON.stringify(vals));
  // REAL pointer click on the THEME pill (row 0) → theme advances again
  const pill = await page.evaluate(() => { const s = window.__game.scene.getScene('SettingsScene'); const p = s._rows[0].pill; return { x: p.x, y: p.y, w: p.width || 0 }; });
  await clickWorld(page, pill.x, pill.y);
  await page.waitForTimeout(700);
  const th2 = await page.evaluate(async () => { const TM = (await import('/ThemeManager.js')).default; return { id: TM.currentId, reg: window.__game.registry.get('themeId'), ids: TM.ids() }; });
  T('B7', 'REAL mouse click on the THEME pill advances the theme (GlassUI hit area works)', th2.id !== 'vaporDusk' && th2.reg === th2.id && th2.ids.includes(th2.id), JSON.stringify(th2));
  const finalTheme = th2.id;
  T('B5', 'no page errors across Settings interactions', page.log.errors.length === e0, page.log.errors.slice(e0).join(' | ') || 'clean');
  // Persistence: wait until IndexedDB actually holds the final bundle (proves write-through), THEN reload
  const flush = await page.evaluate(async (want) => {
    const ML = (await import('/MediaLibrary.js')).default; const t0 = performance.now();
    while (performance.now() - t0 < 8000) { const s = await ML.getKV('settings'); if (s && s.themeId === want.themeId && s.backdropStyle === 'vector' && s.timingMode === 'strict' && s.noFail === true && s.sfxVol === 0.6) return { flushedMs: Math.round(performance.now() - t0), stored: s }; await new Promise(r => setTimeout(r, 100)); }
    return { flushedMs: -1, stored: await ML.getKV('settings') };
  }, { themeId: finalTheme });
  await page.reload({ waitUntil: 'load' });
  await waitFor(page, () => !!window.__game && window.__game.isBooted, 20000);
  await page.waitForTimeout(800);
  const after = await page.evaluate(() => ['themeId', 'backdropStyle', 'timingMode', 'noFail', 'sfxVol'].map(k => window.__game.registry.get(k)));
  T('B6', 'settings SURVIVE a page reload (IndexedDB write-through, bundle verified in IDB before reload)', flush.flushedMs >= 0 && after[0] === finalTheme && after[1] === 'vector' && after[2] === 'strict' && after[3] === true && after[4] === 0.6, `idb flushed in ${flush.flushedMs} ms · after reload ${JSON.stringify(after)}`);
  // themed menu after reload (vector backdrop/theme carried into the menu palette)
  const menuPal2 = await page.evaluate(() => { const m = window.__game.scene.getScene('MenuScene'); return m.colors[0].main; });
  T('B8', 'after reload the MENU uses the persisted theme palette (not the default)', menuPal2 !== 0xff00ff, `theme=${finalTheme} colors[0].main=0x${(menuPal2 >>> 0).toString(16)}`);
  await shot(page, '01b-menu-themed');
  // WebGL gameplay screenshot (slow renderer, but it is the real look)
  await page.evaluate(() => { const r = window.__game.registry; r.set('themeId', 'neonRush'); r.set('backdropStyle', 'aurora'); r.set('timingMode', 'normal'); r.set('noFail', false); r.set('sfxVol', 0.5); });
  await page.waitForTimeout(600);
  await page.mouse.click(640, 430);
  await startScene(page, 'GameScene');
  await page.waitForTimeout(4000);
  const gotShot = await shot(page, '05b-gameplay-webgl', 90000);
  const gpx = gotShot ? await shotStats(page, 90000) : { error: 'no frame within 90 s' };
  if (gpx.error) S('A8', 'GameScene renders on WebGL (screenshot) — 05b-gameplay-webgl.png', 'environment: software WebGL (SwiftShader) could not produce a frame for the screenshot (' + gpx.error + '); Canvas-renderer gameplay screenshots are in 05-gameplay.png');
  else T('A8', 'GameScene renders on WebGL (screenshot has real content) — 05b-gameplay-webgl.png', gpx.distinctColors > 12 && gpx.dominantShare < 0.9, JSON.stringify(gpx));
  await page.ctx.close();
}

// ═══════════════════ C. GAMEPLAY (Canvas renderer): conductor, markers, judgment, pause, BPM ════
if (want('C')) {
  const page = await newPage();
  await boot(page, true);
  await page.mouse.click(640, 430);                       // user gesture for audio
  const e0 = page.log.errors.length;
  // C0: default mode — misses drain HP (NO-FAIL off)
  await startScene(page, 'GameScene');
  await page.waitForTimeout(4500);
  const hp = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return { noFail: s.noFail, health: s.player && s.player.health, misses: s.totalMisses, renderer: window.__game.renderer.type === 2 ? 'WebGL' : 'Canvas', fps: +window.__game.loop.actualFps.toFixed(0) }; });
  T('C0', 'default run (NO-FAIL off): untouched markers are swept as misses AND drain player HP', hp.noFail === false && hp.misses > 0 && hp.health < 50, JSON.stringify(hp));
  // switch to NO-FAIL for the rest so the run survives an input-less harness
  await page.evaluate(() => { window.__game.registry.set('noFail', true); window.__game.scene.getScene('GameScene').scene.restart(); });
  await page.waitForTimeout(3500);
  const gs = await page.evaluate(async () => { const s = window.__game.scene.getScene('GameScene'); const tw = performance.now(); while (!s.beatMarkers.length && performance.now() - tw < 3000) await new Promise(r => setTimeout(r, 30)); return { active: s.scene.isActive(), conductor: typeof s.rhythmSystem.nowMs === 'function' && typeof s.rhythmSystem.syncToPhaserSound === 'function', beats: s.beatCount, markers: s.beatMarkers.length, ctxState: s.sound.context && s.sound.context.state, bpm: s.currentBPM, backdrop: s.backdrop && s.backdrop.kind, juice: !!s.juice, powerups: !!s.powerups, timingScale: s.timingScale, noFail: s.noFail, track: s.currentTrackKey, playing: !!(s.currentTrack && s.currentTrack.isPlaying) }; });
  T('C1', 'GameScene runs on the Conductor (nowMs/syncToPhaserSound), beats firing, markers spawning, NO-FAIL honoured on restart', gs.active && gs.conductor && gs.beats > 2 && gs.markers > 0 && gs.noFail === true, JSON.stringify(gs));
  T('C2', 'music track playing on WebAudio (context running)', gs.playing && gs.ctxState === 'running', `track=${gs.track} state=${gs.ctxState}`);
  await shot(page, '05-gameplay');
  // real-browser beat grid detection (OfflineAudioContext path) on the 128 BPM placeholder
  const detected = await waitFor(page, () => { const s = window.__game.scene.getScene('GameScene'); const v = s.detectedBPMs.get(s.currentTrackKey); return v && typeof v === 'object'; }, 20000, 250);
  const grid = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return { grid: s.detectedBPMs.get(s.currentTrackKey), liveBPM: s.currentBPM, beatInterval: s.rhythmSystem.beatInterval }; });
  T('C3', 'REAL OfflineAudioContext beat detection on the playing track: 128 BPM click → {bpm≈128, offset≈0.25 s} and the live grid follows', detected && grid.grid && Math.abs(grid.grid.bpm - 128) <= 2 && Math.abs(grid.grid.offset - 0.25) < 0.06 && Math.abs(grid.liveBPM - 128) <= 2, JSON.stringify(grid));
  // marker motion is conductor-driven: y advances with audio clock; no tween on markers
  const motion = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene');
    let m = null; const tw = performance.now();
    while (!m && performance.now() - tw < 4000) { m = s.beatMarkers.filter(x => !x.hit && x.sprite && x.sprite.active && x.targetTime - s.rhythmSystem.nowMs() > 650)[0]; if (!m) await new Promise(r => setTimeout(r, 20)); }
    if (!m) return { none: true };
    const y0 = m.sprite.y, t0 = s.rhythmSystem.nowMs(); await new Promise(r => setTimeout(r, 400));
    const y1 = m.sprite.y, t1 = s.rhythmSystem.nowMs();
    const expected = (m.targetY - m.spawnY) * ((t1 - t0) / m.travelTime);
    return { dy: +(y1 - y0).toFixed(1), expected: +expected.toFixed(1), dtMs: Math.round(t1 - t0), tweens: s.tweens.getTweensOf(m.sprite).length, travelTime: m.travelTime };
  });
  T('C4', 'marker position driven by the audio clock (Δy ≈ conductor Δt × speed within one frame; zero tweens on marker)', !motion.none && motion.tweens === 0 && Math.abs(motion.dy - motion.expected) <= Math.max(10, 0.15 * Math.abs(motion.expected)), JSON.stringify(motion));
  // ON-TIME hit via real keyboard event
  const keyCode = (k) => ({ UP: 'ArrowUp', DOWN: 'ArrowDown', LEFT: 'ArrowLeft', RIGHT: 'ArrowRight', SPACE: 'Space' })[k] || (/^[0-9]$/.test(k) ? 'Digit' + k : 'Key' + k);
  async function hitNext(leadMs, lateMs) {                 // returns {before, after}
    const target = await page.evaluate(async (leadMs) => { const s = window.__game.scene.getScene('GameScene'); const tw = performance.now(); let m = null; while (!m && performance.now() - tw < 4000) { const now = s.rhythmSystem.nowMs(); m = s.beatMarkers.filter(x => !x.hit && x.targetTime - now > leadMs + 120).sort((a, b) => a.targetTime - b.targetTime)[0]; if (!m) await new Promise(r => setTimeout(r, 20)); } return m ? { key: m.requiredKey, remaining: Math.round(m.targetTime - s.rhythmSystem.nowMs()), score: s.score, combo: s.combo, misses: s.totalMisses } : null; }, leadMs);
    if (!target) return null;
    const wait = target.remaining - leadMs + (lateMs || 0);
    await page.waitForTimeout(Math.max(0, wait));
    const pressedAt = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return Math.round(s.rhythmSystem.nowMs()); });
    await page.keyboard.press(keyCode(target.key));
    await page.waitForTimeout(150);
    const after = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return { score: s.score, combo: s.combo, misses: s.totalMisses, lastJudge: s.lastJudgement || s.lastFeedback || null }; });
    return { key: target.key, before: target, after, pressedAt };
  }
  const onTime = await hitNext(60, 0);
  T('C5', 'on-time keypress registers a hit (score↑, combo↑) via real keyboard event', onTime && onTime.after.score > onTime.before.score && onTime.after.combo === onTime.before.combo + 1, JSON.stringify(onTime));
  const late = await hitNext(0, 150);                       // press ~150 ms AFTER the line
  T('C6', 'LATE hit (~150 ms after the line) still registers — v1 destroyed markers at the line', late && late.after.score > late.before.score, JSON.stringify(late));
  // miss sweep: wait for untouched markers to be swept (NO-FAIL: counted, no HP loss)
  const m0 = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return { misses: s.totalMisses, health: s.player.health }; });
  await page.waitForTimeout(2600);
  const m1 = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return { misses: s.totalMisses, health: s.player.health }; });
  T('C7', 'untouched markers are swept as misses by update(); under NO-FAIL the HP stays put', m1.misses > m0.misses && m1.health === m0.health, `misses ${m0.misses} → ${m1.misses}, hp ${m0.health} → ${m1.health}`);
  // pause / resume: markers freeze, then continue without a jump
  const pr = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene');
    const live = () => s.beatMarkers.filter(m => m.sprite && m.sprite.active && !m.hit);
    const f0 = s.game.loop.frame, tf = performance.now(); await new Promise(r => setTimeout(r, 500)); const frameMs = (performance.now() - tf) / Math.max(1, s.game.loop.frame - f0);
    const snap = () => live().map(m => ({ m, y: m.sprite.y, t: m.targetTime }));
    const tw = performance.now();                       // pause only while a marker with >600 ms to go is on screen
    while (performance.now() - tw < 4000 && !live().some(m => m.targetTime - s.rhythmSystem.nowMs() > 600)) await new Promise(r => setTimeout(r, 20));
    const p0 = s.rhythmSystem.nowMs(); s.togglePause(); await new Promise(r => setTimeout(r, 150));
    const a = snap(); await new Promise(r => setTimeout(r, 1200)); const b = snap();
    const frozen = a.length > 0 && a.every((x, i) => b[i] && Math.abs(x.y - b[i].y) < 0.5);
    const beatsPaused = s.beatCount;
    s.togglePause(); const tResume = s.rhythmSystem.nowMs(), pausedMs = tResume - p0; await new Promise(r => setTimeout(r, 120));
    const now = s.rhythmSystem.nowMs();
    // after resume each marker must sit where it was frozen PLUS the distance for the time since resume; one that is past the line stops 15 % of the way below it (markerProgress)
    const checks = b.filter(x => live().includes(x.m)).map(x => { const way = x.m.targetY - x.m.spawnY, part = Math.min(1.15, (x.y - x.m.spawnY) / way + (now - tResume) / x.m.travelTime); return { dev: +(x.m.sprite.y - x.m.spawnY - way * part).toFixed(1), shiftMs: Math.round(x.m.targetTime - x.t) }; });
    const twoFrames = Math.max(...b.map(x => Math.abs(x.m.targetY - x.m.spawnY) / x.m.travelTime)) * frameMs * 2;
    const noJump = checks.length > 0 && checks.every(c => Math.abs(c.dev) < Math.max(32, Math.min(160, twoFrames)));   // the bug would be a ~745 px jump
    const shifted = checks.length > 0 && pausedMs > 1000 && checks.every(c => Math.abs(c.shiftMs - pausedMs) < 60);   // the pause as the audio clock saw it
    await new Promise(r => setTimeout(r, 900));
    return { frozen, noJump, frameMs: Math.round(frameMs), pausedMs: Math.round(pausedMs), shifted, checks, beatsResumed: s.beatCount > beatsPaused, paused: s.isPaused, n: a.length };
  });
  T('C8', 'pause freezes markers; resume shifts targetTime by the pause length → no jump; beats resume', pr.frozen && pr.noJump && pr.shifted && pr.beatsResumed && !pr.paused, JSON.stringify(pr));
  // powerups
  const pu = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene'); const r = {};
    s.powerups.apply('time_dilator'); r.window = s.powerups.windowScale();
    const before = s.children.list.length; const rnd = Math.random; Math.random = () => 0; const id = s.powerups.onEnemyDefeated(500, 300); Math.random = rnd;
    r.drop = id; r.orbAdded = s.children.list.length > before;
    const left = () => [s.powerups.fx.windowScaleUntil, [...s.powerups.stars].pop().until].map(until => until - s._runMs());
    s.togglePause(); const a = left(); await new Promise(res => setTimeout(res, 700)); const b = left(); s.togglePause();
    r.waits = a.every((ms, i) => ms > 5000 && ms === b[i]) && left().every((ms, i) => ms <= b[i] && ms > b[i] - 300);
    s.powerups.apply('groove_shield'); const misses = s.totalMisses, combo = s.combo;
    const fake = { sprite: s.add.container(0, 0), targetTime: 0, hit: false }; s.beatMarkers.push(fake); s.handleMiss(fake);
    r.shieldAbsorbed = s.totalMisses === misses && s.combo === combo;
    return r;
  });
  T('C9', 'powerups: TIME DILATOR widens windows ×1.4, defeat spawns an orb, a pause costs neither any time, GROOVE SHIELD absorbs a miss', pu.window === 1.4 && pu.drop && pu.orbAdded && pu.waits && pu.shieldAbsorbed, JSON.stringify(pu));
  // v2.6: a star is caught with ENTER, says what it is, and what is at work stands under the score
  const star = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'), rnd = Math.random; for (const x of s.powerups.stars) x.c.destroy(); s.powerups.stars.clear(); s.powerups.fx.shield = false; Math.random = () => 0.4; s.powerups.dropChance = 1; const id = s.powerups.onEnemyDefeated(768, 400); Math.random = rnd; s.powerups.dropChance = 0.35; return id; });
  await page.waitForTimeout(700); await shot(page, '05b-powerup-star'); const offered = await words(page);
  const note = await page.evaluate(async () => { const s = window.__game.scene.getScene('GameScene'), frame = () => new Promise(r => requestAnimationFrame(r)), due = () => s.beatMarkers.find(m => !m.hit && Math.abs(m.targetTime - s.rhythmSystem.nowMs()) < 150), t0 = performance.now(); while (!due() && performance.now() - t0 < 4000) await frame(); const m = due(), hits = s.totalHits; if (!m) return 'none came'; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter' })); await frame(); await frame(); return { left: !m.hit, hits: s.totalHits - hits }; });
  await page.waitForTimeout(500); await shot(page, '05c-powerup-badge');
  const caught = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return { mult: s.powerups.scoreMult(), stars: s.powerups.stars.size, badges: [...s.badges.shown.keys()].join() }; }), now = await words(page);
  T('C9b', 'a power-up star says what it is, ENTER catches it without the mouse and leaves the note alone that is due, and a badge shows that it is at work', note.left === true && note.hits === 0 && star === 'double_down' && offered.includes('DOUBLE DOWN') && offered.includes('ENTER') && caught.mult === 2 && caught.stars === 0 && /double_down/.test(caught.badges) && now.includes('DOUBLE DOWN') && !now.includes('ENTER'), JSON.stringify({ ...caught, note }));
  // juice + sfx routing
  const jz = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene'); const r = {};
    s.juice.shake(); s.juice.burst(400, 300, 0xff00ff, 8); s.juice.onBeat(); s.backdrop.onBeat();
    s.juice.hitstop(80, 0.3); r.duringHitstop = s.time.timeScale; await new Promise(res => setTimeout(res, 200)); r.afterHitstop = s.time.timeScale;
    window.__game.registry.set('sfxVol', 1); r.sfxMult = s._sfx();
    const calls = []; const orig = s.sound.play.bind(s.sound); s.sound.play = (k, c) => { calls.push([k, c && c.volume]); return orig(k, c); };
    s.showFeedback('x', 0xffffff); s.sound.play('successful-hit', { volume: 0.25 * s._sfx() }); s.sound.play = orig; r.call = calls[0];
    window.__game.registry.set('sfxVol', 0.5);
    return r;
  });
  T('C10', 'juice (shake/burst/beat/hitstop) runs clean; hitstop restores timeScale; SFX volume routed via sfxVol', jz.duringHitstop === 0.3 && jz.afterHitstop === 1 && jz.sfxMult === 2 && jz.call && jz.call[1] === 0.5, JSON.stringify(jz));
  T('C11', 'no page errors across the whole gameplay session', page.log.errors.length === e0, page.log.errors.slice(e0).slice(0, 3).join(' | ') || 'clean');
  // CPU throttle: judgment still lands
  const countFps = () => page.evaluate(() => new Promise(res => { let n = 0; const t = performance.now(); const tick = () => { n++; if (performance.now() - t < 2000) requestAnimationFrame(tick); else res(n / 2); }; requestAnimationFrame(tick); }));
  const rate = Math.max(1.5, Math.min(4, (await countFps()) / 5));             // a software renderer is slow already: aim for about 5 fps
  const cdp = await page.ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const fps = await countFps();
  const thr = await hitNext(60, 0);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  T('C12', 'on a very slow device (throttled) an on-time hit still registers (judgment is clock-based, not frame-based)', thr && thr.after.score > thr.before.score, `${rate.toFixed(1)}× throttle, ${fps.toFixed(0)} fps · ${JSON.stringify(thr && thr.after)}`);
  // restart leak check
  const leak = await page.evaluate(async () => { const g = window.__game; for (let i = 0; i < 5; i++) { g.scene.getScene('GameScene').scene.restart(); await new Promise(r => setTimeout(r, 700)); } return { videos: document.querySelectorAll('video').length, inputs: document.querySelectorAll('input[type=file]').length, active: g.scene.getScenes(true).map(s => s.scene.key) }; });
  await page.waitForTimeout(800);
  T('C13', 'GameScene restarted 5× — no orphan <video>/<input>, no errors', leak.videos === 0 && leak.inputs === 0 && page.log.errors.length === e0, JSON.stringify(leak) + ` errors=${page.log.errors.length - e0}`);
  // relaxed timing: a hit 350 ms early (outside normal ±300) counts when TIMING=relaxed (×1.3 → 390 ms)
  await page.evaluate(() => { window.__game.registry.set('timingMode', 'relaxed'); window.__game.scene.getScene('GameScene').scene.restart(); });
  await page.waitForTimeout(3000);
  const relaxed = await hitNext(350, 0);
  const ts = await page.evaluate(() => window.__game.scene.getScene('GameScene').timingScale);
  T('C14', 'TIMING=relaxed (window ×1.3): a hit 350 ms early — outside the normal ±300 ms — still registers', ts === 1.3 && relaxed && relaxed.after.score > relaxed.before.score, `timingScale=${ts} · ${JSON.stringify(relaxed && relaxed.after)}`);
  // conductor lifecycle: restarts must not stack conductors; scene.stop must silence it
  const life = await page.evaluate(async () => {
    const g = window.__game; const bps = async () => { const s = g.scene.getScene('GameScene'); const b0 = s.beatCount, t0 = performance.now(); await new Promise(r => setTimeout(r, 2500)); return +((s.beatCount - b0) / ((performance.now() - t0) / 1000)).toFixed(2); };
    const r = { fresh: await bps(), after: [] };
    for (let i = 0; i < 3; i++) { g.scene.getScene('GameScene').scene.restart(); await new Promise(res => setTimeout(res, 2500)); r.after.push(await bps()); }
    return r;
  });
  const eStop = page.log.errors.length;
  await page.evaluate(() => { const g = window.__game; g.scene.stop('GameScene'); g.scene.start('MenuScene'); });
  await page.waitForTimeout(3000);
  const bpmExpected = 128 / 60;
  T('C15', 'conductor lifecycle: beat rate stays ≈2.1/s across 3 scene restarts (no stacked conductors) and scene.stop silences it (0 errors)', Math.abs(life.fresh - bpmExpected) < 0.6 && life.after.every(v => Math.abs(v - bpmExpected) < 0.6) && page.log.errors.length === eStop, `beats/s fresh=${life.fresh} after restarts=${life.after.join('/')} · errors after stop=${page.log.errors.length - eStop}`);
  // markers land ON grid beats: targetTime ≡ emitted beat times (mod beatInterval)
  await page.mouse.click(640, 430);
  await startScene(page, 'GameScene');
  await page.waitForTimeout(3000);                      // past the track start + grid re-sync (cached-BPM path)
  const quant = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene'); const beats = []; const seen = new Set(s.beatMarkers); const rows = [];
    s.rhythmSystem.on('beat', (info) => beats.push(info.atTime * 1000));   // v2.3: markers sit on the RAW audio beat
    const t0 = performance.now();                       // only markers spawned AFTER the first observed beat count (steady state)
    // 8 s ≈ 6 markers at 128 BPM (5 s sometimes caught only 3)
    while (performance.now() - t0 < 8000) { if (beats.length) for (const m of s.beatMarkers) if (!seen.has(m)) { seen.add(m); rows.push(m.targetTime); } await new Promise(r => setTimeout(r, 30)); }
    const bi = s.rhythmSystem.beatInterval; const anchor = beats[0];
    const offs = rows.filter(t => t > anchor).map(t => { const r = ((t - anchor) % bi + bi) % bi; return +Math.min(r, bi - r).toFixed(1); });
    return { n: offs.length, maxOffMs: Math.max(...offs), offs: offs.slice(0, 8), beatInterval: bi };
  });
  T('C16', 'markers are anchored to the conductor\'s scheduled beat time: every marker lands ON a grid beat (|offset| ≤ 8 ms)', quant.n >= 4 && quant.maxOffMs <= 8, JSON.stringify(quant));
  await page.evaluate(() => { window.__game.registry.set('timingMode', 'normal'); window.__game.registry.set('noFail', false); });
  await page.ctx.close();
}

// ═══════════════════ D. MEDIA PIPELINE + PERSISTENCE (the headline fix) ═══════
if (want('D')) {
  const page = await newPage();
  await boot(page, true);
  await page.mouse.click(640, 430);
  const mp = await page.evaluate(async () => {
    const MP = await import('/MediaPipeline.js');
    const r = {};
    r.rejectExe = !MP.validateFile({ name: 'x.exe', type: 'application/x-dos', size: 10 }).ok;
    r.rejectBigVideo = !MP.validateFile({ name: 'v.mp4', type: 'video/mp4', size: MP.LIMITS.video + 1 }).ok;
    const wavBuf = await (await fetch('/assets/rave-planet-by-matrika.mp3')).arrayBuffer();
    const audioFile = new File([wavBuf], 'click128.wav', { type: 'audio/wav' });
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const a = await MP.prepareAudio(audioFile, ctx);
    r.audio = { dur: +a.duration.toFixed(2), sr: a.sampleRate, bpm: a.grid.bpm, offset: +a.grid.offset.toFixed(3), conf: +a.grid.confidence.toFixed(2), blob: a.blob.size };
    const pngBuf = await (await fetch('/assets/ipod_1.png')).arrayBuffer();
    const img = await MP.prepareImage(new File([pngBuf], 'd.png', { type: 'image/png' }), 1024);
    r.image = { w: img.width, h: img.height, dataURL: img.dataURL.startsWith('data:image/png'), blob: img.blob && img.blob.size > 0 };
    r.classify = [MP.classifyFile({ name: 'a.gif', type: 'image/gif', size: 1 }), MP.classifyFile({ name: 'a.flac', type: '', size: 1 }), MP.classifyFile({ name: 'a.mov', type: '', size: 1 })];
    return r;
  });
  T('D1', 'MediaPipeline in-browser: validate caps, decodeAudioData + beat grid (bpm≈128, offset≈0.25), createImageBitmap image path', mp.rejectExe && mp.rejectBigVideo && Math.abs(mp.audio.bpm - 128) <= 2 && Math.abs(mp.audio.offset - 0.25) < 0.06 && mp.image.w === 64 && mp.image.dataURL && mp.image.blob && mp.classify.join() === 'gif,audio,video', JSON.stringify(mp));
  // THE FIX: custom track survives reload via IndexedDB
  const key = 'custom-track-rt-' + Date.now();
  const stored = await page.evaluate(async (key) => {
    const r = window.__game.registry;
    const buf = await (await fetch('/assets/supercell-by-tatami.mp3')).arrayBuffer(); // 14 s 128-BPM click track
    const b64 = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(new Blob([buf], { type: 'audio/wav' })); });
    const tracks = (r.get('customTracks') || []).slice(); tracks.push({ key, title: 'RT Test', artist: 'Harness' });
    const audio = Object.assign({}, r.get('customAudioData') || {}); audio[key] = b64;
    r.set('customTracks', tracks); r.set('customAudioData', audio);
    const ML = (await import('/MediaLibrary.js')).default; const t0 = performance.now(); let blob = null;
    while (performance.now() - t0 < 8000 && !blob) { blob = await ML.getBlob('audio:' + key); if (!blob) await new Promise(res => setTimeout(res, 100)); }
    return { idbBlob: blob ? blob.size : 0, flushedMs: Math.round(performance.now() - t0), b64len: b64.length, usage: await ML.estimateUsage() };
  }, key);
  T('D2', 'custom track (1.2 MB — far past the old localStorage comfort zone) written through registry → IndexedDB blob exists', stored.idbBlob > 1000000, JSON.stringify(stored));
  await page.reload({ waitUntil: 'load' });
  await waitFor(page, () => !!window.__game && window.__game.isBooted, 20000);
  await page.waitForTimeout(1000);
  const afterReload = await page.evaluate((key) => { const r = window.__game.registry; const t = (r.get('customTracks') || []).find(x => x.key === key); const a = (r.get('customAudioData') || {})[key]; return { track: !!t, audioLen: a ? a.length : 0 }; }, key);
  const hyd = page.log.console.find(l => l.includes('Hydrated:'));
  T('D3', 'THE FIX — custom track + audio SURVIVE a page reload (the "lost on refresh" bug)', afterReload.track && afterReload.audioLen > 1000, JSON.stringify(afterReload) + ' · ' + hyd);
  // custom track is in the GameScene playlist and decodes/plays
  await page.mouse.click(640, 430);
  await startScene(page, 'GameScene');
  await page.waitForTimeout(2500);
  const inPlaylist = await page.evaluate(async (key) => { const s = window.__game.scene.getScene('GameScene'); const t = s.playlist.find(x => x.key === key); const cached = s.cache.audio.exists(key); if (t) { await s.playSpecificTrack(t); await new Promise(r => setTimeout(r, 1500)); } return { inPlaylist: !!t, cached, playingKey: s.currentTrackKey, playing: !!(s.currentTrack && s.currentTrack.isPlaying), seek: s.currentTrack && +s.currentTrack.seek.toFixed(2), bpmAfter: s.currentBPM }; }, key);
  T('D4', 'restored custom track appears in the playlist, decodes, and plays', inPlaylist.inPlaylist && inPlaylist.cached && inPlaylist.playingKey === key && inPlaylist.playing, JSON.stringify(inPlaylist));
  // delete → IDB blob removed
  const removed = await page.evaluate(async (key) => { const r = window.__game.registry; r.set('customTracks', (r.get('customTracks') || []).filter(x => x.key !== key)); const a = Object.assign({}, r.get('customAudioData')); delete a[key]; r.set('customAudioData', a); const ML = (await import('/MediaLibrary.js')).default; const t0 = performance.now(); while (performance.now() - t0 < 6000) { if (!(await ML.getBlob('audio:' + key))) return true; await new Promise(res => setTimeout(res, 100)); } return false; }, key);
  T('D5', 'deleting a track removes its IndexedDB blob (no orphan storage)', removed, `removed=${removed}`);
  T('D6', 'no page errors across media/persistence tests', page.log.errors.length === 0, page.log.errors.slice(0, 3).join(' | ') || 'clean');
  await page.ctx.close();
}

// ═══════════════════ E. LEGACY MIGRATION (fresh profile, pre-seeded localStorage) ═══
if (want('E')) {
  const page = await newPage({}, () => {
    if (location.pathname.endsWith('index.html') && !localStorage.getItem('__seeded')) {
      localStorage.setItem('__seeded', '1');
      localStorage.setItem('shuffleRushCustomTracks', JSON.stringify([{ key: 'legacy-1', title: 'Legacy Song', artist: 'Old Build' }]));
      // tiny valid WAV (44-byte header + 100 samples of silence) as data URL
      const hdr = new Uint8Array([82,73,70,70,0,0,0,0,87,65,86,69,102,109,116,32,16,0,0,0,1,0,1,0,68,172,0,0,136,88,1,0,2,0,16,0,100,97,116,97,200,0,0,0]);
      const body = new Uint8Array(200); const all = new Uint8Array(hdr.length + body.length); all.set(hdr); all.set(body, hdr.length);
      let bin = ''; all.forEach(b => bin += String.fromCharCode(b));
      localStorage.setItem('shuffleRushCustomAudioData', JSON.stringify({ 'legacy-1': 'data:audio/wav;base64,' + btoa(bin) }));
      localStorage.setItem('shuffleRushBuiltInMusicEnabled', 'false');
    }
  });
  await boot(page, true);
  await page.waitForTimeout(600);
  const mig = page.log.console.filter(l => l.includes('MediaLibrary migration complete'));
  const st = await page.evaluate(() => ({ tracks: (window.__game.registry.get('customTracks') || []).map(t => t.key), audio: Object.keys(window.__game.registry.get('customAudioData') || {}), builtIn: window.__game.registry.get('builtInMusicEnabled'), lsBig: localStorage.getItem('shuffleRushCustomAudioData') }));
  T('E1', 'legacy localStorage data migrates to IndexedDB once; registry contract preserved; quota hog cleared', mig.length === 1 && st.tracks.includes('legacy-1') && st.audio.includes('legacy-1') && st.builtIn === false && st.lsBig === null, `migrationLogs=${mig.length} ${JSON.stringify({ tracks: st.tracks, audio: st.audio, builtIn: st.builtIn, lsBig: !!st.lsBig })}`);
  await page.reload({ waitUntil: 'load' });
  await waitFor(page, () => !!window.__game && window.__game.isBooted, 20000);
  await page.waitForTimeout(800);
  const mig2 = page.log.console.filter(l => l.includes('MediaLibrary migration complete'));
  const st2 = await page.evaluate(() => (window.__game.registry.get('customTracks') || []).map(t => t.key));
  T('E2', 'second boot: migration does NOT re-run; migrated track still present', mig2.length === 1 && st2.includes('legacy-1'), `migrationLogs(total)=${mig2.length} tracks=${st2}`);
  await page.ctx.close();
}

// ═══════════════════ F. VIDEO (VideoActor) + CALIBRATION + OTHER SCENES + MOBILE ═══
if (want('F')) {
  const page = await newPage();
  await boot(page, true);
  await page.mouse.click(640, 430);
  const clip = await recordClip(page); serve('assets/rt-test.webm', clip);
  if (clip.length > 1000) {
    const va = await page.evaluate(async () => {
      const VA = (await import('/VideoActor.js')).default; const ML = (await import('/MediaLibrary.js')).default; const MP = await import('/MediaPipeline.js');
      const blob = await (await fetch('/assets/rt-test.webm')).blob(); const file = new File([blob], 'rt-test.webm', { type: 'video/webm' });
      const v = MP.validateFile(file); const probe = await MP.prepareVideo(file);
      const scene = window.__game.scene.getScene('MenuScene');
      const actor = new VA(scene, probe.blob, { key: 'rt-video', sound: false, maxDim: 96, fps: 12 });
      await new Promise(r => setTimeout(r, 1800));
      const tex = scene.textures.get('rt-video'); const src = tex && tex.getSourceImage && tex.getSourceImage();
      let nonBlack = 0; if (src && src.getContext) { const d = src.getContext('2d').getImageData(0, 0, src.width, src.height).data; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) nonBlack++; }
      const stored = await ML.putBlob('video:rt-video', probe.blob, probe.meta);
      actor.destroy();
      return { valid: v.ok && v.kind === 'video', meta: probe.meta, textureExists: scene.textures.exists('rt-video'), nonBlack, stored, videoEls: document.querySelectorAll('video').length };
    });
    T('F1', 'VideoActor: real webm probed, decoded into a live CanvasTexture (non-black pixels), stored in IDB, destroyed cleanly', va.valid && va.meta.width === 96 && va.nonBlack > 500 && va.stored && !va.textureExists && va.videoEls === 0, JSON.stringify(va));
    // video background + guest inside GameScene
    await page.evaluate(() => { const r = window.__game.registry; r.set('customVideos', [{ key: 'rt-video', name: 'rt-test.webm', duration: 2, w: 96, h: 64 }]); r.set('videoBgEnabled', true); r.set('videoOpponentEnabled', true); });
    await startScene(page, 'GameScene');
    await page.waitForTimeout(3000);
    const vg = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return { bg: !!(s.videoBg && s.videoBg.ready && s.videoBgImage), guest: !!(s.videoGuest && s.videoGuest.ready && s.videoGuestImage), videos: document.querySelectorAll('video').length }; });
    T('F2', 'GameScene video background + VIDEO GUEST panel come up from the stored video', vg.bg && vg.guest && vg.videos === 2, JSON.stringify(vg));
    await shot(page, '06-gameplay-video-guest');
    await page.evaluate(() => { const r = window.__game.registry; r.set('videoBgEnabled', false); r.set('videoOpponentEnabled', false); });
  } else {
    T('F1', 'VideoActor real-video test', false, 'the page could not record a clip: ' + clip.length + ' bytes');
  }
  // Calibration: a finger 40 ms behind each click. The game gets to see it 25 ms later still, as with a real key in a slow frame, and must
  // not count that. The finger goes by the audio clock: on a busy computer that one falls behind the page's.
  await startScene(page, 'SettingsScene');
  await page.waitForTimeout(500);
  const cal = await page.evaluate(async () => {
    const Cal = (await import('/Calibration.js')).default; const s = window.__game.scene.getScene('SettingsScene'); const ctx = s.sound.context;
    const c = new Cal(s); let result = null;
    const ok = c.start((off, err) => { result = { off, err }; }, 100, 8);
    if (!ok) return { ok };
    const sound = () => ctx.currentTime * 1000, until = async (t) => { for (let wait; (wait = t - sound()) > 0;) await new Promise(r => setTimeout(r, wait)); };
    await Promise.all(c.clickTimes.map(async t => { await until(t + 65); c._handler({ timeStamp: performance.now() - (sound() - t - 40) }); }));
    const tw = performance.now(); while (!result && performance.now() - tw < 5000) await new Promise(r => setTimeout(r, 100));
    return { ok, result, waitedMs: Math.round(performance.now() - tw), reg: window.__game.registry.get('latencyOffsetMs'), taps: c.taps.length };
  });
  T('F3', 'Calibration: 8 audio-clock clicks, a finger 40 ms behind each, seen 25 ms later still → offset 40 ms, persisted', cal.ok && cal.result && !cal.result.err && Math.abs(cal.result.off - 40) <= 12 && cal.reg === cal.result.off, JSON.stringify(cal));
  await page.evaluate(() => { window.__game.registry.set('latencyOffsetMs', 0); });
  // Credits + Dancer Lab boot clean
  const e0 = page.log.errors.length;
  await startScene(page, 'CreditsScene'); await page.waitForTimeout(700); await shot(page, '07-credits');
  const credPal = await page.evaluate(() => window.__game.scene.getScene('CreditsScene').colors[0].main);
  await startScene(page, 'ImageUploadScene'); await page.waitForTimeout(1500); await shot(page, '08-dancer-lab');
  const lab = await page.evaluate(() => { const s = window.__game.scene.getScene('ImageUploadScene'); return { active: s.scene.isActive(), children: s.children.list.length }; });
  T('F4', 'Credits (themed palette) and Dancer Lab boot without errors', credPal === 0xff00ff && lab.active && lab.children > 20 && page.log.errors.length === e0, `creditsPal=0x${credPal.toString(16)} lab=${JSON.stringify(lab)} errors=${page.log.errors.length - e0}: ${page.log.errors.slice(e0).slice(0, 2).join(' | ')}`);
  await page.ctx.close();

  // Mobile emulation
  const mob = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  await boot(mob, true);
  await mob.waitForTimeout(800);
  await shot(mob, '09-mobile-menu');
  const turn = () => mob.evaluate(() => { const l = document.querySelector('[data-sr-turn]'), c = window.__game.canvas.getBoundingClientRect(), b = l && l.getBoundingClientRect(); return !l ? 'missing' : getComputedStyle(l).display === 'none' ? 'hidden' : b.top >= c.bottom && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth ? 'below' : 'astray'; }), turned = [await turn()];
  await mob.touchscreen.tap(195, 500);
  await startScene(mob, 'GameScene'); await mob.waitForTimeout(2500); turned.push(await turn());
  const mi = await mob.evaluate(async () => { const s = window.__game.scene.getScene('GameScene'); const tw = performance.now(); while (!s.beatMarkers.length && performance.now() - tw < 3000) await new Promise(r => setTimeout(r, 30)); const m = s.beatMarkers[0]; return { isMobile: s.isMobile, ratio: m ? +(m.travelTime / s.rhythmSystem.beatInterval / (s.powerups.travelScale())).toFixed(2) : null, markers: s.beatMarkers.length }; });
  await shot(mob, '10-mobile-gameplay');
  // a TOUCH tap in the target zone (bottom 15%) must be judged as WILDCARD input and not throw
  const tapRes = await (async () => {
    const t = await mob.evaluate(async () => { const s = window.__game.scene.getScene('GameScene'); const tw = performance.now(); let m = null; while (!m && performance.now() - tw < 4000) { const now = s.rhythmSystem.nowMs(); m = s.beatMarkers.filter(x => !x.hit && x.targetTime - now > 250).sort((a, b) => a.targetTime - b.targetTime)[0]; if (!m) await new Promise(r => setTimeout(r, 20)); } return m ? { remaining: Math.round(m.targetTime - s.rhythmSystem.nowMs()), x: m.sprite.x, score: s.score, misses: s.totalMisses } : null; });
    if (!t) return null;
    await mob.waitForTimeout(Math.max(0, t.remaining - 200));   // software rendering hands a tap over 25-300 ms late; the window is ±300 ms
    const pt = await mob.evaluate(([x]) => { const sm = window.__game.scale; const b = sm.canvasBounds; return { x: b.x + x / sm.displayScale.x, y: b.y + (sm.height * 0.85) / sm.displayScale.y }; }, [t.x]);
    await mob.touchscreen.tap(pt.x, pt.y); await mob.waitForTimeout(150);
    const after = await mob.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return { score: s.score, misses: s.totalMisses }; });
    return { before: t, after };
  })();
  T('F5', 'mobile emulation (iPhone UA, 390×844): boots, isMobile=true, 1.4× marker speed, markers spawn, a real TOUCH tap in the lane scores', mi.isMobile === true && mi.ratio === 1.4 && mi.markers > 0 && tapRes && tapRes.after.score > tapRes.before.score && mob.log.errors.length === 0, JSON.stringify(mi) + ` tap=${JSON.stringify(tapRes)} errors=${mob.log.errors.length}`);
  // F6: upright phone → pads under the stage; a tap on one is a tap on its lane; no pads while paused, none left behind
  const pads = await mob.evaluate(() => { const b = document.querySelector('[data-sr-pads]'), c = window.__game.canvas.getBoundingClientRect(); return b && { shown: getComputedStyle(b).display !== 'none', below: b.getBoundingClientRect().top >= c.bottom, tall: b.getBoundingClientRect().height, n: b.children.length }; });
  const onPad = await (async () => {
    const t = await mob.evaluate(async () => { const s = window.__game.scene.getScene('GameScene'), t0 = performance.now(); let m = null; while (!m && performance.now() - t0 < 6000) { const now = s.rhythmSystem.nowMs(); m = s.beatMarkers.filter(x => !x.hit && x.targetTime - now > 300).sort((a, b) => a.targetTime - b.targetTime)[0]; if (!m) await new Promise(r => setTimeout(r, 20)); } if (!m) return null; const p = document.querySelector('[data-sr-pads]').children[s.laneConfig.findIndex(l => l.x === m.laneX)].getBoundingClientRect(); return { wait: m.targetTime - s.rhythmSystem.nowMs(), x: p.x + p.width / 2, y: p.y + p.height / 2, score: s.score }; });
    if (!t) return null;
    await mob.waitForTimeout(Math.max(0, t.wait - 200)); await mob.touchscreen.tap(t.x, t.y); await mob.waitForTimeout(150);
    return { before: t.score, after: await mob.evaluate(() => window.__game.scene.getScene('GameScene').score) };
  })();
  await mob.evaluate(() => { window.__game.scene.getScene('GameScene').togglePause(); }); const hidden = await mob.evaluate(() => getComputedStyle(document.querySelector('[data-sr-pads]')).display === 'none');
  await startScene(mob, 'MenuScene'); const leftOver = await mob.evaluate(() => document.querySelectorAll('[data-sr-pads]').length);
  T('F6', 'upright phone: three big pads under the stage; a tap on one hits the note in its lane; hidden while paused, gone after the run', pads && pads.shown && pads.below && pads.tall >= 110 && pads.n === 3 && onPad && onPad.after > onPad.before && hidden && leftOver === 0, JSON.stringify({ pads, onPad, hidden, leftOver }));
  await mob.waitForTimeout(300); turned.push(await turn()); await mob.setViewportSize({ width: 844, height: 390 }); await mob.waitForTimeout(700); turned.push(await turn());
  T('F6b', 'upright phone: below every page stands how to get a larger picture; not during a run, where the pads are, and not once the phone is turned', turned.join() === 'below,hidden,below,hidden', turned.join());
  await mob.ctx.close();
}

// ═══════════════════ G. v2.2 — leaderboard/ghosts, safety, settings page 2, gallery, perf, theming, search, hardening, online mode ═══
if (want('G')) {
  const page = await newPage();
  await boot(page, true);
  await page.waitForTimeout(800);
  const g1 = await page.evaluate(() => { const r = window.__game.registry; return { reduced: r.get('reducedMotion'), ghost: r.get('ghostMode'), sel: r.get('selectedVideoKey') }; });
  const localLines = page.log.console.filter(l => l === 'leaderboard: local mode').length;
  T('G1', 'v2.2 boot: "leaderboard: local mode" once; new settings seeded (reducedMotion, ghostMode, selectedVideoKey); 0 errors', localLines === 1 && typeof g1.reduced === 'boolean' && g1.ghost === 'local' && g1.sel === null && page.log.errors.length === 0, `localModeLines=${localLines} ${JSON.stringify(g1)} errors=${page.log.errors.length}${page.log.errors[0] ? ' first=' + page.log.errors[0] : ''}`);

  // G2 — WCAG 2.3.1 flash budget + reduced motion, through the real GameScene camera
  await startScene(page, 'GameScene'); await page.waitForTimeout(1200);
  const g2 = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene'); const cam = s.cameras.main; const st = s.safetyFX;
    const before = { shown: st.flashesShown, dropped: st.flashesDropped };
    for (let i = 0; i < 8; i++) cam.flash(200, 255, 0, 0);
    const fe = cam.flashEffect; const colour = [fe.red, fe.green, fe.blue];
    const burst = { shown: st.flashesShown - before.shown, dropped: st.flashesDropped - before.dropped, running: fe.isRunning };
    await new Promise(r => setTimeout(r, 1200));
    window.__game.registry.set('reducedMotion', true);
    const d0 = st.flashesDropped, s0 = st.shakesSkipped;
    cam.flash(200); cam.shake(200, 0.02);
    const reduced = { flashDropped: st.flashesDropped - d0, shakeSkipped: st.shakesSkipped - s0, shaking: cam.shakeEffect.isRunning };
    window.__game.registry.set('reducedMotion', false);
    return { burst, colour, reduced };
  });
  T('G2', 'WCAG 2.3.1: 8 rapid red camera flashes → ≤3 shown (rest dropped), red lightened below the saturated-red ratio; REDUCED MOTION blocks flash + shake', g2.burst.shown <= 3 && g2.burst.dropped >= 5 && g2.burst.running && g2.colour[1] > 0 && g2.colour[0] / (g2.colour[0] + g2.colour[1] + g2.colour[2]) < 0.8 && g2.reduced.flashDropped === 1 && g2.reduced.shakeSkipped === 1 && !g2.reduced.shaking, JSON.stringify(g2));

  // G2b — v2.4: the lights on the beat and the lanes keep to three a second as well, in the real GameScene
  const g2b = await page.evaluate(() => {
    const s = window.__game.scene.getScene('GameScene'), stage = s.stage, reg = window.__game.registry, real = { bpm: s.rhythmSystem.bpm, sub: s.subdivide };
    const answered = (bpm, sub = 1) => { s.rhythmSystem.bpm = bpm; s.subdivide = sub; const lights = stage.pulses, steps = stage.beats; for (let i = 0; i < 12; i++) s._stageBeat(); return (stage.pulses - lights) * 100 + (stage.beats - steps); };
    const beats = { at120: answered(120), at179: answered(179), at180: answered(180), at300: answered(300), at300double: answered(300, 2) };
    s.rhythmSystem.bpm = real.bpm; s.subdivide = real.sub;
    const things = () => s.children.list.length, was = reg.get('reducedMotion');
    reg.set('reducedMotion', true); let n = things(); s.juice.onBeat(); const calmBorder = things() - n;
    reg.set('reducedMotion', false); n = things(); s.juice.onBeat(); const border = things() - n; reg.set('reducedMotion', was);
    for (const l of stage.lanes) { l.flash = 0; l.bright = false; l.pop = 0; }
    for (let i = 0; i < 12; i++) stage.flashLane(i % 3);
    return { beats, calmBorder, border, lit: stage.lanes.filter(l => l.bright).length, popped: stage.lanes.filter(l => l.pop === 1).length, answering: stage.lanes.filter(l => l.flash === 1).length };
  });
  T('G2b', 'of 12 beats the lights answer 12 up to 179 BPM and 6 from 180 (also at 300; in double time they follow the song), the dancers get all 12 (lights × 100 + steps); REDUCED MOTION: no border on the beat; twelve hits at once: every lane answers, at most two light up fully', g2b.beats.at120 === 1212 && g2b.beats.at179 === 1212 && g2b.beats.at180 === 612 && g2b.beats.at300 === 612 && g2b.beats.at300double === 1212 &&g2b.calmBorder === 0 && g2b.border === 1 && g2b.lit <= 2 && g2b.popped === 3 && g2b.answering === 3, JSON.stringify(g2b));

  // G2c — v2.4: a page that goes out of sight pauses the run; coming back shows the pause menu, and it can be gone on with
  const g2c = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene'), wait = (ms) => new Promise(r => setTimeout(r, ms));
    const see = (hidden) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden }); document.dispatchEvent(new Event('visibilitychange')); };
    const before = s.isPaused; see(true); const away = s.isPaused; see(false); const back = s.isPaused; delete document.hidden;
    await wait(300); s.togglePause(); await wait(200);
    return { before, away, back, resumed: !s.isPaused, running: s.rhythmSystem._running, hiddenNow: document.hidden };
  });
  T('G2c', 'the page goes out of sight: the run pauses itself and is still paused on coming back; then it goes on', g2c.before === false && g2c.away === true && g2c.back === true && g2c.resumed && g2c.running && g2c.hiddenNow === false, JSON.stringify(g2c));

  // G3 — a run is recorded (conductor clock), saved to the local board with its replay, and raced as a ghost next run
  await page.waitForTimeout(3500);                                   // markers pass unhit → MISS events
  const g3 = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene');
    const LB = (await import('/LeaderboardService.js')).default;
    s.score = 4321; s.enemiesDefeated = 2;
    s.replay.record(s.rhythmSystem.nowMs(), 1, 'PERFECT!', 4321);    // make sure the stream ends on the final score
    s._submitRun('RT Tester');
    const t0 = performance.now(); while (!s.lastSubmit && performance.now() - t0 < 3000) await new Promise(r => setTimeout(r, 50));
    const top = await LB.top10('endless');
    const g = await LB.ghost('endless', 1, { rules: s.replay.rules });
    return { submit: s.lastSubmit, top: top.slice(0, 2).map(e => [e.name, e.score, e.hasReplay]), events: g ? g.replay.events.length : 0, misses: g ? g.replay.events.filter(e => e[2] === 'M').length : 0, ms: g ? g.replay.events.map(e => e[0]) : [] };
  });
  const mono = g3.ms.every((v, i, a) => i === 0 || v >= a[i - 1]);
  T('G3', 'run → local board with replay ([ms,lane,code,score], monotonic, MISS events from real unhit markers)', g3.submit && g3.submit.rank === 1 && g3.submit.remote === 'skipped' && g3.top[0][0] === 'RT Tester' && g3.top[0][1] === 4321 && g3.top[0][2] && g3.events >= 2 && g3.misses >= 1 && mono, JSON.stringify({ ...g3, ms: g3.ms.slice(0, 6) }));
  await startScene(page, 'GameScene'); await waitFor(page, () => window.__game.scene.getScene('GameScene').ghost?.i > 0, 12000);     // it passes the first note of its run: 2.5 s, longer on a busy computer
  const g3b = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return { ghost: !!s.ghost, name: s.ghost && s.ghost.name, text: s.ghostText && s.ghostText.text, advanced: s.ghost ? s.ghost.i : -1 }; });
  await page.evaluate(() => { window.__game.registry.set('timingMode', 'strict'); });
  await startScene(page, 'GameScene'); await page.waitForTimeout(1500);
  const g3c = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return { ghost: !!s.ghost }; });
  await page.evaluate(() => { window.__game.registry.set('timingMode', 'normal'); });
  T('G3b', 'next run races the best run as a ghost (HUD shows it, ghost clock advances); a run under different rules (STRICT) gets no ghost', g3b.ghost && g3b.name === 'RT Tester' && /GHOST · BEST RUN RT Tester/.test(g3b.text || '') && g3b.advanced > 0 && !g3c.ghost, JSON.stringify({ g3b, g3c }));
  await shot(page, '11-ghost-hud');

  // G3d — the menu's LEADERBOARD without an online board: this device's runs, and nothing about a world
  await startScene(page, 'MenuScene'); await page.waitForTimeout(500); const g3dOpen = await openHall(page); await until(async () => (await hall(page))?.words.includes('RT TESTER'), 4000);
  const g3d = await hall(page); await shot(page, '48-hall-of-fame-local'); await clickWorld(page, 512 - 80, 659); await page.waitForTimeout(300);
  T('G3d', 'the menu\'s LEADERBOARD without an online board: one list, the runs of this device; nothing touches; CLOSE closes it', g3dOpen && g3d && g3d.words.includes('RT TESTER') && g3d.words.includes('4,321') && !g3d.words.some(w => /WORLD|DEVICE|LOADING/.test(w)) && g3d.bad.length === 0 && (await hall(page)) === null && page.log.errors.length === 0, JSON.stringify({ ...g3d, errors: page.log.errors.slice(0, 2) }));

  // G4 — Settings page 2 through real clicks; values persist across a reload
  await startScene(page, 'SettingsScene'); await page.waitForTimeout(600);
  await clickWorld(page, 1024 - 112, 44); await page.waitForTimeout(500);
  const g4a = await page.evaluate(() => { const s = window.__game.scene.getScene('SettingsScene'); return { page: s._page, labels: s._rows.map(r => r.label), values: s._rows.map(r => r.getter()) }; });
  await clickWorld(page, 512 + 120, 132); await page.waitForTimeout(250);        // MOTION pill
  await clickWorld(page, 512 + 270, 188); await page.waitForTimeout(250);        // GHOST RACE ▶
  await page.waitForTimeout(600);
  const g4b = await page.evaluate(() => { const s = window.__game.scene.getScene('SettingsScene'); const r = window.__game.registry; return { reduced: r.get('reducedMotion'), ghost: r.get('ghostMode'), values: s._rows.map(x => x.getter()) }; });
  const g4s = await page.evaluate(async () => { const s = window.__game.scene.getScene('SettingsScene'); await s._keepUploads(); return s._videoStatus.text; });     // what a tap on STORAGE says
  await shot(page, '12-settings-page2');
  await page.waitForTimeout(500);
  await boot(page, true); await page.waitForTimeout(500);
  const g4c = await page.evaluate(() => { const r = window.__game.registry; return { reduced: r.get('reducedMotion'), ghost: r.get('ghostMode') }; });
  T('G4', 'Settings MORE ▶ page: MOTION / GHOST RACE / VIDEO IN USE / STORAGE / ONLINE BOARD / CHARTS (v2.3); real clicks change values; they survive a reload; a tap on STORAGE says how much room is used', g4a.page === 2 && g4a.labels.join() === 'MOTION,GHOST RACE,VIDEO IN USE,STORAGE,ONLINE BOARD,CHARTS' && g4b.reduced === true && g4b.ghost === 'world' && g4b.values[4] === 'LOCAL ONLY' && !/CHECKING/.test(g4b.values[3]) && g4c.reduced === true && g4c.ghost === 'world' && /Used: [\d.]+ MB of about [\d.]+ (MB|GB)\./.test(g4s), JSON.stringify({ g4s, g4a, g4b, g4c }));
  await page.evaluate(() => { const r = window.__game.registry; r.set('reducedMotion', false); r.set('ghostMode', 'local'); });

  // G5 — video gallery: thumbnails, USE → GameScene uses that video, two-tap DELETE removes list entry + blob
  const clip = await recordClip(page); serve('assets/rt-test-g.webm', clip);
  if (clip.length > 1000) {
    await page.evaluate(async () => {
      const ML = (await import('/MediaLibrary.js')).default; const blob = await (await fetch('/assets/rt-test-g.webm')).blob();
      await ML.putBlob('video:vid-a', blob, {}); await ML.putBlob('video:vid-b', blob, {});
      window.__game.registry.set('customVideos', [{ key: 'vid-a', name: 'first-clip.webm', duration: 2, w: 96, h: 64 }, { key: 'vid-b', name: 'second-clip.webm', duration: 2, w: 96, h: 64 }]);
    });
    await startScene(page, 'SettingsScene'); await page.waitForTimeout(400);
    await clickWorld(page, 1024 - 112, 44); await page.waitForTimeout(400);
    await clickWorld(page, 512 - 300, 686); await page.waitForTimeout(2500);      // 🎬 VIDEO GALLERY
    const thumbs = await page.evaluate(() => { const s = window.__game.scene.getScene('SettingsScene'); return { a: s.textures.exists('vthumb-vid-a'), b: s.textures.exists('vthumb-vid-b'), overlay: !!s._overlay, videoEls: document.querySelectorAll('video').length }; });
    await shot(page, '13-video-gallery');
    await clickWorld(page, 512 + 200, 186 + 88); await page.waitForTimeout(400);   // USE on row 2
    const sel = await page.evaluate(() => window.__game.registry.get('selectedVideoKey'));
    await clickWorld(page, 512 + 330, 186); await page.waitForTimeout(250);        // DELETE row 1 → SURE?
    await clickWorld(page, 512 + 330, 186); await page.waitForTimeout(800);        // confirm
    const afterDel = await page.evaluate(async () => { const ML = (await import('/MediaLibrary.js')).default; return { list: window.__game.registry.get('customVideos').map(v => v.key), blobA: !!(await ML.getBlob('video:vid-a')), blobB: !!(await ML.getBlob('video:vid-b')), sel: window.__game.registry.get('selectedVideoKey') }; });
    await page.evaluate(() => { const r = window.__game.registry; r.set('videoBgEnabled', true); });
    await startScene(page, 'GameScene'); await page.waitForTimeout(2500);
    const inUse = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return { key: s.videoKeyInUse, bg: !!(s.videoBg && s.videoBg.ready) }; });
    await page.evaluate(() => { window.__game.registry.set('videoBgEnabled', false); });
    T('G5', 'VIDEO GALLERY: real thumbnails (no leftover <video>), USE selects, GameScene plays the selected video, two-tap DELETE removes entry + IndexedDB blob', thumbs.a && thumbs.b && thumbs.videoEls === 0 && sel === 'vid-b' && afterDel.list.join() === 'vid-b' && !afterDel.blobA && afterDel.blobB && afterDel.sel === 'vid-b' && inUse.key === 'vid-b' && inUse.bg, JSON.stringify({ thumbs, sel, afterDel, inUse }));
  } else {
    S('G5', 'video gallery', 'the page could not record a clip');
  }

  // G5b — DELETE in the video gallery asks every time, for every video by itself, and remembers no "SURE?" from an earlier visit
  const kept5 = await page.evaluate(() => { const r = window.__game.registry, was = r.get('customVideos'); r.set('customVideos', ['one', 'two', 'three'].map(k => ({ key: 'rt-' + k, name: k + '.webm', duration: 2, w: 96, h: 64 }))); return was; });
  const gallery = () => page.evaluate(() => {
    const says = [], walk = (o) => { if (/^(DELETE|SURE\?)$/.test(o.text || '')) says.push(o.text); (o.list || []).forEach(walk); };
    (window.__game.scene.getScene('SettingsScene')._overlay || []).forEach(walk);
    return says.join() + ' | ' + window.__game.registry.get('customVideos').map(v => v.key.slice(3)).join();
  });
  const openGallery = async () => { await page.evaluate(() => { const s = window.__game.scene.getScene('SettingsScene'); s._closeOverlay(); s._openGallery(); }); await page.waitForTimeout(250); };
  const tapDelete = async (row) => { await clickWorld(page, 512 + 330, 186 + row * 88); await page.waitForTimeout(250); return gallery(); };
  await startScene(page, 'SettingsScene'); await openGallery(); const g5b = { first: await tapDelete(0) };
  await startScene(page, 'MenuScene'); await startScene(page, 'SettingsScene'); await openGallery(); g5b.nextVisit = await tapDelete(0);
  await openGallery(); g5b.openedAgain = await tapDelete(0); g5b.another = await tapDelete(1);
  await waitFor(page, () => { let n = 0; const walk = (o) => { if (o.text === 'DELETE') n++; (o.list || []).forEach(walk); }; window.__game.scene.getScene('SettingsScene')._overlay.forEach(walk); return n === 3; }, 8000);
  g5b.waited = await gallery(); await tapDelete(0); await tapDelete(0); await page.waitForTimeout(400); g5b.gone = await gallery();
  await page.evaluate((was) => window.__game.registry.set('customVideos', was || []), kept5);
  const asks = 'SURE?,DELETE,DELETE | one,two,three';
  T('G5b', 'VIDEO GALLERY: DELETE asks again on the next visit and when the gallery is opened again, each video by itself; without a second tap every button goes back to DELETE; two taps delete', g5b.first === asks && g5b.nextVisit === asks && g5b.openedAgain === asks && g5b.another === 'SURE?,SURE?,DELETE | one,two,three' && g5b.waited === 'DELETE,DELETE,DELETE | one,two,three' && g5b.gone === 'DELETE,DELETE | two,three', JSON.stringify(g5b));

  // G6 — Block P: ambient object/tween budget per PARTICLES setting
  const census = async (d) => {
    await page.evaluate((d) => { window.__game.registry.set('particleDensity', d); }, d);
    await startScene(page, 'GameScene'); await page.waitForTimeout(900);
    return page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); const types = {}; s.children.list.forEach(c => { types[c.type] = (types[c.type] || 0) + 1; }); const used = s.halftoneGraphics ? s.halftoneGraphics.displayTexture : s.halftoneDots[0].bob.frame.texture, at = used.getSourceImage().width / 2, dot = [...used.getSourceImage().getContext('2d').getImageData(at, at, 1, 1).data.slice(0, 3)]; return { dot, dots: s.halftoneDots.length, staticLayer: !!s.halftoneGraphics, tweens: s.tweens.getTweens().length, arcs: types.Arc || 0, objects: s.children.list.length }; });
  };
  const pFull = await census(1), pLow = await census(0.5), pOff = await census(0);
  const dotColour = await page.evaluate(async () => { const t = (await import('/ThemeManager.js')).default.current, A = await import('/StageArt.js'); return A.rgb(A.mix(t.bgTop, t.glow, 0.45)); }), inTheme = (p) => p.dot.every((v, i) => Math.abs(v - dotColour[i]) <= 9);
  await page.evaluate(() => { window.__game.registry.set('particleDensity', 1); });
  T('G6', 'PARTICLES budget: FULL = v1 grid (spacing 40), LOW = spacing 56 + half sparkles, OFF = one static halftone layer; fewer objects at each step, under 400 objects and 40 tweens at FULL (v2.3: 744 and 194); the dots have the colour of the theme without WebGL too', [pFull, pLow, pOff].every(inTheme) && pFull.dots === 567 && !pFull.staticLayer && pLow.dots === 300 && pOff.dots === 0 && pOff.staticLayer && pFull.objects > pLow.objects && pLow.objects > pOff.objects && pFull.tweens < 40 && pFull.objects < 400, JSON.stringify({ dotColour, pFull, pLow, pOff }));

  // G7 — Block 4: a non-default theme re-skins lanes, target zones, equalizer and the effect palette
  const themeState = async (id) => {
    await page.evaluate(async (id) => { const TM = (await import('/ThemeManager.js')).default; TM.set(id, window.__game.registry); }, id);
    await startScene(page, 'GameScene'); await page.waitForTimeout(800);
    await page.waitForTimeout(1500);                                  // let a few beats recolour the equalizer
    return page.evaluate(async () => { const s = window.__game.scene.getScene('GameScene'); return { lanes: s.laneConfig.map(l => l.color), zones: s.targetZones.map(z => z.strokeColor), eq: [...new Set(s.equalizerBars.map(b => b.fillColor))], neon: s.neonColors.slice(0, 3) }; });
  };
  const tNeon = await themeState('neonRush');
  await shot(page, '14-theme-neon-rush');
  const tVapor = await themeState('vaporDusk');
  await shot(page, '15-theme-vapor-dusk');
  const VD = await page.evaluate(async () => (await import('/ThemeManager.js')).THEMES.vaporDusk);
  await page.evaluate(async () => { const TM = (await import('/ThemeManager.js')).default; TM.set('neonRush', window.__game.registry); });
  const vdSet = new Set([...VD.neon, VD.beam]);
  T('G7', 'themes: NEON RUSH keeps v1 lanes (cyan/magenta/yellow) + rainbow EQ; VAPOR DUSK re-skins lanes, target zones, equalizer (only its own palette) and effect palette', tNeon.lanes.join() === [0x00ffff, 0xff00ff, 0xffff00].join() && tNeon.eq.some(c => !vdSet.has(c)) && tVapor.lanes.join() === VD.lanes.join() && tVapor.zones.join() === VD.lanes.join() && tVapor.eq.length >= 1 && tVapor.eq.every(c => vdSet.has(c)) && tVapor.neon.join() === VD.neon.slice(0, 3).join(), JSON.stringify({ tNeon, tVapor }));

  // G8 — search: in-game playlist (real typing; game keys stay inert) and Dancer Lab
  await startScene(page, 'GameScene'); await page.waitForTimeout(800);
  await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); s.__hitInputs = 0; const o = s.onHitInput.bind(s); s.onHitInput = (...a) => { s.__hitInputs++; return o(...a); }; s.showPlaylistDisplay(); });
  await page.waitForTimeout(500);
  const inputCount = await page.evaluate(() => document.querySelectorAll('input[data-sr-search]').length);
  await page.click('input[data-sr-search]'); await page.keyboard.type('super', { delay: 40 }); await page.waitForTimeout(400);
  const typed = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return { shown: s.playlistShownKeys.slice(), hits: s.__hitInputs, kbEnabled: s.input.keyboard.enabled, total: s.playlist.length, visible: s.playlistDisplayVisible }; });
  await shot(page, '16-playlist-search');
  await page.fill('input[data-sr-search]', ''); await page.dispatchEvent('input[data-sr-search]', 'input'); await page.waitForTimeout(400);
  const cleared = await page.evaluate(() => window.__game.scene.getScene('GameScene').playlistShownKeys.length);
  await page.evaluate(() => window.__game.scene.getScene('GameScene').hidePlaylistDisplay()); await page.waitForTimeout(400);
  const afterHide = await page.evaluate(() => ({ inputs: document.querySelectorAll('input[data-sr-search]').length, kb: window.__game.scene.getScene('GameScene').input.keyboard.enabled }));
  T('G8', 'playlist search: DOM box over the canvas, typing "super" → 1 row (Supercell) with 0 game hits fired; clear → all rows; closing removes the box and restores keys', inputCount === 1 && typed.visible && typed.shown.join() === 'supercell' && typed.hits === 0 && typed.kbEnabled === false && cleared === typed.total && afterHide.inputs === 0 && afterHide.kb === true, JSON.stringify({ inputCount, typed, cleared, afterHide }));
  // G8c — closed and opened again before the old list has faded out
  const again8 = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene'), lists = () => s.children.list.filter(o => o.type === 'Container' && o.depth === 2500).length, until = async (ok) => { for (let i = 0; i < 40 && !ok(); i++) await new Promise(r => setTimeout(r, 100)); return ok(); };
    s.showPlaylistDisplay(); await until(() => s.playlistContainer.alpha === 1); s.hidePlaylistDisplay(); s.showPlaylistDisplay();
    const res = { faded: await until(() => lists() === 1), list: await until(() => s.playlistContainer?.active && s.playlistContainer.alpha === 1), rows: s._playlistRowObjs.filter(o => o.active).length > 0, open: s.playlistDisplayVisible };
    s.hidePlaylistDisplay(); return { ...res, closed: await until(() => lists() === 0), boxes: document.querySelectorAll('input[data-sr-search]').length };
  });
  T('G8c', 'the playlist closed and opened again at once: the new list stays (not just its search box), and closing leaves nothing behind', again8.faded && again8.list === true && again8.rows && again8.open && again8.closed && again8.boxes === 0, JSON.stringify(again8));
  // G8d — the pause button lies above the open list. Pressed there, the run goes on; here it ends in the same moment, with the list still fading
  await page.evaluate(() => {
    const s = window.__game.scene.getScene('GameScene'); s.togglePause(); s.togglePlaylistDisplay();
    s.togglePause = () => { delete s.togglePause; s.togglePause(); window.__resumed = { paused: s.isPaused, open: s.playlistDisplayVisible }; s.playPlayerDeath(); };
  });
  await page.waitForTimeout(500);
  await clickWorld(page, ...await page.evaluate(() => { const b = window.__game.scene.getScene('GameScene').pauseButton; return [b.x, b.y]; }));
  await waitFor(page, () => window.__game.scene.getScene('GameScene').children.list.some(o => o.text === 'TRY AGAIN'), 20000);
  const end8 = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'), b = s.children.list.find(o => o.text === 'TRY AGAIN'); delete s.togglePause; return { ...window.__resumed, lists: s.children.list.filter(o => o.type === 'Container' && o.depth === 2500).length, button: b ? [b.x, b.y] : null }; });
  await shot(page, '16b-game-over-after-the-playlist');
  if (end8.button) await clickWorld(page, ...end8.button);
  const newRun8 = await waitFor(page, () => !window.__game.scene.getScene('GameScene').isDying, 5000);
  T('G8d', 'the pause button pressed with the playlist open: the run goes on without the list, and if it ends at once, GAME OVER is free and TRY AGAIN starts a new run', end8.paused === false && end8.open === false && end8.lists === 0 && newRun8, JSON.stringify({ ...end8, newRun: newRun8 }));
  await page.evaluate(async () => {
    // Dancer Lab drops "ghost" tracks that have no audio data, so give both a real (placeholder) clip
    const b = await (await fetch('/assets/back-2-back-by-one-wave.mp3')).arrayBuffer();
    let bin = ''; new Uint8Array(b).forEach(x => { bin += String.fromCharCode(x); });
    const uri = 'data:audio/wav;base64,' + btoa(bin);
    const r = window.__game.registry;
    r.set('customAudioData', { 'custom-alpha': uri, 'custom-beta': uri });
    r.set('customTracks', [{ key: 'custom-alpha', title: 'Alpha Song', artist: 'Ann' }, { key: 'custom-beta', title: 'Beta Beat', artist: 'Bo' }]);
  });
  const e8 = page.log.errors.length;
  await startScene(page, 'ImageUploadScene'); await page.waitForTimeout(1200);
  const lab0 = await page.evaluate(() => window.__game.scene.getScene('ImageUploadScene').labShown);
  await page.click('input[data-sr-search]'); await page.keyboard.type('beta', { delay: 40 }); await page.waitForTimeout(600);
  const lab1 = await page.evaluate(() => window.__game.scene.getScene('ImageUploadScene').labShown);
  await shot(page, '17-dancer-lab-search');
  await page.fill('input[data-sr-search]', 'zzzz'); await page.dispatchEvent('input[data-sr-search]', 'input'); await page.waitForTimeout(600);
  const lab2 = await page.evaluate(() => { const s = window.__game.scene.getScene('ImageUploadScene'); return { shown: s.labShown, empty: s.emptyText && s.emptyText.text }; });
  await startScene(page, 'MenuScene'); await page.waitForTimeout(300);
  const labGone = await page.evaluate(() => document.querySelectorAll('input[data-sr-search]').length);
  await page.evaluate(() => { const r = window.__game.registry; r.set('customTracks', []); r.set('customAudioData', {}); });
  T('G8b', 'Dancer Lab search: 2 tracks → "beta" → 1 → "zzzz" → "No matches"; box removed when leaving the scene; no errors', lab0 && lab0.tracks === 2 && lab1.tracks === 1 && lab2.shown.tracks === 0 && /No matches/.test(lab2.empty || '') && labGone === 0 && page.log.errors.length === e8, JSON.stringify({ lab0, lab1, lab2, labGone, errors: page.log.errors.slice(e8, e8 + 2) }));

  // G9 — hardening: restarts leave no orphan DOM; bad files fail politely
  for (let i = 0; i < 5; i++) { await startScene(page, 'GameScene'); await page.waitForTimeout(500); }
  await startScene(page, 'MenuScene'); await page.waitForTimeout(300);
  const dom = await page.evaluate(() => ({ video: document.querySelectorAll('video').length, input: document.querySelectorAll('input').length }));
  const e9 = page.log.errors.length;
  const bad = await page.evaluate(async () => {
    const MP = await import('/MediaPipeline.js');
    const res = {};
    res.empty = MP.validateFile(new File([], 'empty.mp3', { type: 'audio/mpeg' }));
    res.exe = MP.validateFile(new File([new Uint8Array(10)], 'virus.exe', { type: 'application/x-msdownload' }));
    res.hugeGif = MP.validateFile({ name: 'huge.gif', type: 'image/gif', size: 16 * 1024 * 1024 });
    const junk = new Blob([new Uint8Array(4096).map((_, i) => (i * 37) & 255)], { type: 'audio/mpeg' });
    try { await MP.prepareAudio(new File([junk], 'corrupt.mp3', { type: 'audio/mpeg' })); res.corruptAudio = 'accepted?!'; } catch (e) { res.corruptAudio = 'rejected: ' + String(e.message || e).slice(0, 60); }
    try { await MP.prepareVideo(new File([junk], 'broken.mp4', { type: 'video/mp4' })); res.badVideo = 'accepted?!'; } catch (e) { res.badVideo = 'rejected: ' + String(e.message || e).slice(0, 60); }
    return res;
  });
  T('G9', 'hardening: after Dancer Lab + 5 restarts → no orphan <video>/<input> (v1 left 2 invisible upload inputs per Dancer Lab visit — fixed); empty/exe/huge-GIF refused with reasons; corrupt MP3 + broken MP4 rejected with an error, no crash', dom.video === 0 && dom.input === 0 && !bad.empty.ok && !bad.exe.ok && !bad.hugeGif.ok && /^rejected/.test(bad.corruptAudio) && /^rejected/.test(bad.badVideo) && page.log.errors.length === e9, JSON.stringify({ dom, bad: { empty: bad.empty.reason, exe: bad.exe.reason, gif: bad.hugeGif.reason, audio: bad.corruptAudio, video: bad.badVideo } }));
  await page.ctx.close();
}

// ═══════════════════ H. v2.3 — the score check on real play, kill guard, calibration, charts ═══
if (want('H')) {
  const page = await newPage();
  await boot(page, true);
  await page.evaluate(() => { const r = window.__game.registry; r.set('noFail', true); r.set('ghostMode', 'off'); r.set('chartMode', 'off'); r.set('latencyOffsetMs', 0); });
  const SR = '/ScoreRules.js';

  // H1 — a real run (bot hits, real misses, a DOUBLE DOWN after the first defeat) passes ScoreRules.checkRun in the browser
  await startScene(page, 'GameScene'); await installBot(page);
  const h1a = await page.evaluate(() => window.__rtBot.hit(6));
  const dd = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); const k = s.enemiesDefeated; s.powerups.apply('double_down'); return { kills: k, fx: s.replay.fx.slice() }; });
  const h1b = await page.evaluate(() => window.__rtBot.hit(5));
  await waitFor(page, () => window.__game.scene.getScene('GameScene').totalMisses > 0, 9000);   // let a marker pass → MISS event
  await page.waitForTimeout(300);
  const h1 = await page.evaluate(async (SR) => {
    const { checkRun } = await import(SR);
    const s = window.__game.scene.getScene('GameScene');
    const replay = s.replay.toJSON(s.rhythmSystem.nowMs());
    const run = { board: 'endless', rules: replay.rules, score: s.score, enemies: s.enemiesDefeated, replay };
    const v = checkRun(run);
    return { ok: v.ok, code: v.code, reason: v.reason, stats: v.stats, score: s.score, enemies: s.enemiesDefeated, events: replay.events.length, codes: [...new Set(replay.events.map(e => e[2]))].join(''), fx: replay.fx };
  }, SR);
  T('H1', 'real play → the replay the game records passes the server\'s score check (ScoreRules.checkRun) — incl. a DOUBLE DOWN after a defeat and real MISS events', h1.ok && dd.kills >= 1 && h1.fx.length === 1 && h1.stats.doubled >= 1 && h1.stats.misses >= 1 && h1.enemies >= 1 && page.log.errors.length === 0, JSON.stringify({ h1, dd, hits: [h1a, h1b] }));

  // H2 — kill guard: two hits inside the 500 ms respawn gap count as ONE defeat (v2.2 counted two)
  const h2 = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene');
    const until = async (ok) => { const t0 = performance.now(); while (!ok() && performance.now() - t0 < 3000) await new Promise(r => setTimeout(r, 4)); };
    await until(() => !s._enemyRespawning);
    s.beatMarkers.slice().forEach(m => { if (m.sprite) m.sprite.destroy(); }); s.beatMarkers.length = 0;
    s.enemy.health = 1;
    const k0 = s.enemiesDefeated, raw = s.rhythmSystem.now() * 1000;
    const a = s._spawnMarker(0, 'A', raw + 700, 600), b = s._spawnMarker(2, 'K', raw + 750, 600);
    await until(() => s.rhythmSystem.nowMs() >= a.targetTime); window.__rtBot.press('A');
    await until(() => a.hit); window.__rtBot.press('K');           // right after the defeat, so inside the gap on a slow computer too
    await until(() => b.hit);
    const mid = { kills: s.enemiesDefeated - k0, respawning: s._enemyRespawning, hitA: a.hit, hitB: b.hit };
    await until(() => !s._enemyRespawning);
    return { ...mid, after: { respawning: s._enemyRespawning, newEnemyHp: s.enemy.health } };
  });
  T('H2', 'kill guard: a hit during the 500 ms respawn gap still scores but is not a second defeat; the next enemy arrives with 100 + 20×defeats HP', h2.hitA && h2.hitB && h2.kills === 1 && h2.respawning === true && h2.after.respawning === false && h2.after.newEnemyHp >= 120, JSON.stringify(h2));

  // H2b — v2.4: that gap is 500 ms of play even when Phaser's clock crawls, as it does on a device that drops frames
  const h2b = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene'), sleep = (ms) => new Promise(r => setTimeout(r, ms));
    while (s._enemyRespawning) await sleep(20);
    s.beatMarkers.slice().forEach(m => { if (m.sprite) m.sprite.destroy(); }); s.beatMarkers.length = 0;
    s.enemy.health = 1; s.time.timeScale = 0.05;
    const beaten = s.enemy, k0 = s.enemiesDefeated, raw = s.rhythmSystem.now() * 1000;
    const a = s._spawnMarker(0, 'A', raw + 500, 400), b = s._spawnMarker(2, 'K', raw + 1300, 400);
    const waitFor = async (t) => { while (s.rhythmSystem.nowMs() < t - 2) await sleep(2); };
    await waitFor(a.targetTime); window.__rtBot.press('A');
    await waitFor(b.targetTime); window.__rtBot.press('K');
    const t0 = performance.now(); while (!b.hit && performance.now() - t0 < 1000) await sleep(10);
    const out = { hitA: a.hit, hitB: b.hit, kills: s.enemiesDefeated - k0, next: s.enemy !== beaten, hp: s.enemy.health, of: s.enemy.maxHealth };
    s.time.timeScale = 1; return out;
  });
  T('H2b', 'the next enemy comes after half a second of play even with Phaser\'s clock at a twentieth of its speed: a hit 800 ms after the defeat hurts it', h2b.hitA && h2b.hitB && h2b.kills === 1 && h2b.next && h2b.hp < h2b.of, JSON.stringify(h2b));

  // H3 — calibration now changes judgment (v2.1–v2.2: the offset cancelled out)
  await page.evaluate(() => { window.__game.registry.set('latencyOffsetMs', 250); });
  await startScene(page, 'GameScene'); await installBot(page);
  const h3 = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene');
    const beats = []; const orig = s.onBeat.bind(s);
    s.onBeat = (info) => { const n0 = s.beatMarkers.length; orig(info); if (s.beatMarkers.length > n0) beats.push({ atMs: info.atTime * 1000, m: s.beatMarkers[s.beatMarkers.length - 1] }); };
    const t0 = performance.now(); while (beats.length < 1 && performance.now() - t0 < 8000) await new Promise(r => setTimeout(r, 20));
    const b = beats[0];
    return b ? { latency: s.rhythmSystem.userLatencyMs, targetMinusBeat: Math.round(b.m.targetTime - b.atMs), travel: Math.round(b.m.travelTime) } : null;
  });
  // 250 ms: pressed on the raw beat is then clearly early (more than a GOOD allows), 250 ms later is on time
  const early = await page.evaluate(() => window.__rtBot.hit(1, { clock: 'raw', offsetMs: 0, minLead: 300 }));      // on the audio beat = 250 ms early for this player
  const onTime = await page.evaluate(() => window.__rtBot.hit(1, { clock: 'raw', offsetMs: 250, minLead: 300 }));   // 250 ms after it = what they hear
  await page.evaluate(() => { window.__game.registry.set('latencyOffsetMs', 0); });
  T('H3', 'calibration works: with a 250 ms offset markers sit on the raw beat (target − beat = travel); a press on the raw beat is judged early (HIT/GOOD), 250 ms later PERFECT', h3 && h3.latency === 250 && Math.abs(h3.targetMinusBeat - h3.travel) <= 3 && (early[0] === 'H' || early[0] === 'G') && onTime[0] === 'P', JSON.stringify({ h3, early, onTime, late: await page.evaluate(() => window.__rtBot.late) }));

  // H4 — CHARTS = RECORD: no random markers; taps along the song become a saved, valid chart
  await page.evaluate(() => { window.__game.registry.set('chartMode', 'record'); });
  await startScene(page, 'GameScene'); await installBot(page);
  await page.waitForTimeout(1500);
  const h4 = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene');
    const t0 = performance.now(); while (!s.chartRecorder && performance.now() - t0 < 5000) await new Promise(r => setTimeout(r, 20));
    const markersBefore = s.beatMarkers.length, key = s.currentTrackKey;
    const keys = ['A', 'R', 'K', 'S', 'SPACE', 'L', 'D', 'UP', 'J', 'Q'];
    for (const k of keys) { window.__rtBot.press(k); await new Promise(r => setTimeout(r, 260)); }
    window.__rtBot.press('MINUS_NOT_A_LANE');                      // not a lane key → ignored
    await new Promise(r => setTimeout(r, 200));
    const count = s.chartRecorder ? s.chartRecorder.count : -1;
    const saved = s._saveChartRecording();
    await new Promise(r => setTimeout(r, 500));
    const { validateChart } = await import('/Charts.js');
    const ML = (await import('/MediaLibrary.js')).default;
    const stored = await ML.getKV('chart:' + key, null); const idx = await ML.getKV('charts:index', []);
    return { key, markersBefore, markersAfter: s.beatMarkers.length, count, saved: saved && saved.notes.length, stored: stored && stored.notes.length, valid: stored ? validateChart(stored, s.laneConfig.map(l => l.keys)).ok : false, lanes: stored ? [...new Set(stored.notes.map(n => n[1]))].sort().join() : '', indexed: (idx || []).includes(key), score: s.score };
  });
  T('H4', 'CHARTS = RECORD: no random markers, 10 lane-key taps → a 10-note chart saved to IndexedDB (valid, all 3 lanes, indexed), non-lane keys ignored, no score', h4.markersBefore === 0 && h4.markersAfter === 0 && h4.count === 10 && h4.saved === 10 && h4.stored === 10 && h4.valid && h4.lanes === '0,1,2' && h4.indexed && h4.score === 0, JSON.stringify(h4));

  // H5 — CHARTS = PLAY: a saved chart drives the markers (one song clock), the bot hits them PERFECT, the run goes to a per-song local board
  const tracks = await page.evaluate(() => window.__game.scene.getScene('GameScene').playlist.map(t => t.key));
  await page.evaluate(async (tracks) => {
    const s = window.__game.scene.getScene('GameScene'); const lanes = s.laneConfig.map(l => l.keys);
    const beat = 60000 / 128, notes = [];
    for (let i = 0, t = 1250 + 2 * beat; t < 13000; i++, t += 2 * beat) { const lane = i % 3; notes.push([Math.round(t), lane, lanes[lane][i % 4]]); }
    for (const k of tracks) await window.ShuffleRushCharts.import(k, { v: 1, meta: { title: 'RT ' + k, artist: 'bot', bpm: 128, offset: 0.25 }, notes });
  }, tracks);
  await page.evaluate(() => { window.__game.registry.set('chartMode', 'play'); });
  await startScene(page, 'GameScene'); await installBot(page);
  const h5load = await waitFor(page, () => { const s = window.__game.scene.getScene('GameScene'); return !!(s.chartRun && s.chartRun.key === s.currentTrackKey); }, 8000);
  const h5hits = await page.evaluate(() => window.__rtBot.hit(5));
  const h5 = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene'); const run = s.chartRun;
    const notes = run.chart.notes; const spawned = run.spawner.i;
    const live = s.beatMarkers.filter(m => !m.hit);
    const songStart = live.map(m => { const lane = s.laneConfig.findIndex(l => l.x === m.laneX); const n = notes.find(x => x[1] === lane && x[2] === m.requiredKey && Math.abs((m.targetTime - x[0]) - (live[0].targetTime - notes.find(y => y[1] === s.laneConfig.findIndex(l => l.x === live[0].laneX) && y[2] === live[0].requiredKey)[0])) < 40); return n ? Math.round(m.targetTime - n[0]) : null; });
    s._submitRun('Chart Bot');
    const t0 = performance.now(); while (!s.lastSubmit && performance.now() - t0 < 3000) await new Promise(r => setTimeout(r, 30));
    const LB = (await import('/LeaderboardService.js')).default;
    const top = await LB.top10(s.runBoard);
    return { board: s.runBoard, spawned, live: live.length, songStarts: songStart, matchedAll: songStart.every(x => x !== null), spread: songStart.length ? Math.max(...songStart) - Math.min(...songStart) : 0, submit: s.lastSubmit, top: top.slice(0, 1).map(e => [e.name, e.score]) };
  });
  T('H5', 'CHARTS = PLAY: markers come only from the saved chart, all on one song clock (target − note time constant), bot hits are PERFECT, the run lands on its own local board chart:<song>', h5load && h5hits.length === 5 && h5hits.every(c => c === 'P') && /^chart:/.test(h5.board) && h5.matchedAll && h5.spread <= 30 && h5.submit && h5.submit.remote === 'skipped' && h5.top[0] && h5.top[0][0] === 'Chart Bot', JSON.stringify({ h5load, h5hits, late: await page.evaluate(() => window.__rtBot.late), ...h5, songStarts: h5.songStarts.slice(0, 4) }));
  await shot(page, '19-chart-play');

  // H6 — Settings CHARTS row by real clicks, persisted across a reload
  await page.evaluate(() => { window.__game.registry.set('chartMode', 'off'); });
  await startScene(page, 'SettingsScene'); await page.waitForTimeout(500);
  await clickWorld(page, 1024 - 112, 44); await page.waitForTimeout(500);
  await clickWorld(page, 512 + 120, 132 + 5 * 56); await page.waitForTimeout(300);   // CHARTS pill
  const h6a = await page.evaluate(() => ({ mode: window.__game.registry.get('chartMode'), label: window.__game.scene.getScene('SettingsScene')._rows[5].getter(), tip: window.__game.scene.getScene('SettingsScene')._videoStatus.text }));
  await clickWorld(page, 512 + 120, 132 + 5 * 56); await page.waitForTimeout(600);
  await boot(page, true); await page.waitForTimeout(400);
  const h6b = await page.evaluate(() => window.__game.registry.get('chartMode'));
  await page.evaluate(() => { window.__game.registry.set('chartMode', 'off'); });
  T('H6', 'Settings ▸ MORE ▸ CHARTS cycles OFF → PLAY SAVED → RECORD by real clicks (with a tip) and survives a reload', h6a.mode === 'play' && h6a.label === 'PLAY SAVED' && /CHARTS · PLAY/.test(h6a.tip) && h6b === 'record' && page.log.errors.length === 0, JSON.stringify({ h6a, h6b, errors: page.log.errors.slice(0, 2) }));

  // H7 — what v2.3 has stored: a run on the chart of an uploaded song, under the cut-off board name of that time
  const old = { song: 'custom-track-1733800000000-77', board: 'chart:custom-track-1733800000000', from: h5.board };
  await page.evaluate(async (old) => {
    const ML = (await import('/MediaLibrary.js')).default, runs = (await ML.getKV('scores:' + old.from)) || [];
    await ML.setKV('charts:index', [old.song]); await ML.setKV('scores:' + old.board, runs.map(e => ({ ...e, replay: { ...e.replay, board: old.board } })));
  }, old);
  await boot(page, true); await page.waitForTimeout(400);
  const h7 = await page.evaluate(async (old) => {
    const { chartBoard } = await import('/Charts.js'), LB = (await import('/LeaderboardService.js')).default, ML = (await import('/MediaLibrary.js')).default, board = chartBoard(old.song);
    const ghost = await LB.ghost(board, 1), left = (await ML.getKV('scores:' + old.board)) || []; return { board, ghost: ghost && ghost.name, left: left.map(e => e.replay.board).join() };
  }, old);
  T('H7', 'an update from v2.3: the best run on the chart of an uploaded song is the ghost on that song\'s board of today, and the old entry is still there', h7.ghost === 'Chart Bot' && h7.board !== old.board && h7.left === old.board && page.log.errors.length === 0, JSON.stringify({ h7, errors: page.log.errors.slice(0, 2) }));
  await page.ctx.close();
}

// ═══════════════════ G10. ONLINE MODE in the browser: real supabase-js → (intercepted) → the REAL submit-score handler ═══
if (want('G10')) {
  const sbVendored = fs.existsSync(path.join(dir, 'vendor', 'supabase-js.js'));
  const handlerPath = path.join(HERE, '..', 'supabase', 'functions', 'submit-score', 'handler.js');
  if (!sbVendored || !fs.existsSync(handlerPath)) { S('G10', 'online leaderboard in the browser', 'vendor/supabase-js.js or the function handler missing (see runtime-test/README.md)'); }
  else {
    const { makeHandler, RUN_ID } = await import(pathToFileURL(handlerPath).href);
    const { fakeScoreDb } = await import(pathToFileURL(path.join(HERE, '..', 'tests', 'submit_score_fake.mjs')).href);
    const UID = '11111111-1111-1111-1111-111111111111', SECRET = 'sb_secret_RT_SERVER_ONLY';
    const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const ACCESS = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: UID, role: 'authenticated', is_anonymous: true, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
    const net = { signups: 0, fnCalls: [], reads: 0, browserKeys: new Set(), browserBodies: [] };
    const table = [{ id: 1, user_id: '99999999-9999-9999-9999-999999999999', display_name: 'Ann', score: 900, enemies: 3, board: 'endless', rules: '', created_at: '2026-11-20T10:00:00Z', replay: null }];
    const J = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    // the function's own backend (Auth + submit_score), in Node — only the handler talks to it
    const db = fakeScoreDb({ rows: table });
    const backend = async (u, init = {}) => {
      const url = new URL(u), h = Object.fromEntries(new Headers(init.headers || {}).entries());
      if (h.apikey !== SECRET) return J(401, { message: 'bad apikey' });
      if (url.pathname === '/auth/v1/user') return h.authorization === 'Bearer ' + ACCESS ? J(200, { id: UID }) : J(401, { msg: 'invalid JWT' });
      if (url.pathname === '/rest/v1/rpc/submit_score') return J(...db.rpc(JSON.parse(init.body)));
      return J(404, {});
    };
    const handler = makeHandler({ env: { SUPABASE_URL: 'https://testproj.supabase.co', SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET }) }, fetchImpl: backend, log: { error() {}, warn() {} } });
    const page = await newPage();
    await page.ctx.route('**/LeaderboardConfig.js', r => r.fulfill({ contentType: 'text/javascript', body: `export const SUPABASE_CONFIG = { url: 'https://testproj.supabase.co', publishableKey: 'sb_publishable_RT', esmUrl: '/vendor/supabase-js.js' };` }));
    await page.ctx.route('https://testproj.supabase.co/**', async (route) => {
      const req = route.request(); const u = new URL(req.url()); const h = req.headers();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      net.browserKeys.add(h.apikey); net.browserBodies.push((req.postData() || '') + JSON.stringify(h));
      if (u.pathname === '/auth/v1/settings') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ external: { anonymous_users: true, email: true } }) });   // as the live project answers once switched on
      if (u.pathname === '/auth/v1/signup') { net.signups++; return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ access_token: ACCESS, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: { id: UID, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {} } }) }); }
      if (u.pathname === '/functions/v1/submit-score') {
        net.fnCalls.push({ auth: h.authorization, apikey: h.apikey, body: JSON.parse(req.postData() || '{}') });
        if (h.authorization !== 'Bearer ' + ACCESS) return route.fulfill({ status: 401, headers: cors, body: '{"msg":"Invalid JWT"}' });   // verify_jwt = true
        const res = await handler(new Request(req.url(), { method: 'POST', headers: h, body: req.postData() }));
        return route.fulfill({ status: res.status, headers: { ...cors, ...Object.fromEntries(res.headers.entries()) }, body: await res.text() });
      }
      if (u.pathname === '/rest/v1/scores' && req.method() === 'GET') { net.reads++; const lim = Number(u.searchParams.get('limit') || 10), off = Number(u.searchParams.get('offset') || 0); const cols = (u.searchParams.get('select') || '*').split(','); if (cols.includes('user_id') || cols[0] === '*') return route.fulfill({ status: 401, headers: cors, body: '{"message":"permission denied for table scores"}' }); const rows = table.filter(r => r.board === (u.searchParams.get('board') || '').replace('eq.', '')).sort((a, b) => b.score - a.score).slice(off, off + lim).map(r => Object.fromEntries(cols.map(c => [c, r[c]]))); return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(rows) }); }
      if (u.pathname === '/rest/v1/scores') return route.fulfill({ status: 401, headers: cors, body: '{"message":"permission denied for table scores"}' });   // v2.3: no direct writes
      return route.fulfill({ status: 404, headers: cors, body: '{}' });
    });
    await boot(page, true);
    await page.evaluate(() => { const r = window.__game.registry; r.set('noFail', true); r.set('chartMode', 'off'); r.set('ghostMode', 'local'); });
    const online = await waitFor(page, async () => (await import('/LeaderboardService.js')).default.status === 'online', 8000);
    await startScene(page, 'GameScene'); await installBot(page);
    const played = await page.evaluate(() => window.__rtBot.hit(6));
    const sub = await page.evaluate(async () => { const s = window.__game.scene.getScene('GameScene'); s._submitRun('Online Max'); const t0 = performance.now(); while (!s.lastSubmit && performance.now() - t0 < 6000) await new Promise(r => setTimeout(r, 50)); return { ...s.lastSubmit, score: s.score }; });
    const forged = await page.evaluate(async () => { const LB = (await import('/LeaderboardService.js')).default; const s = window.__game.scene.getScene('GameScene'); const replay = s.replay.toJSON(s.rhythmSystem.nowMs()); try { await LB.remote.submit({ name: 'Cheat', score: s.score + 5000, enemies: s.enemiesDefeated, board: 'endless', replay }); return 'accepted?!'; } catch (e) { return { status: e.status, permanent: e.permanent, msg: e.message }; } });
    await startScene(page, 'SettingsScene'); await page.waitForTimeout(400);
    await clickWorld(page, 1024 - 112, 44); await page.waitForTimeout(500);
    const boardLabel = await page.evaluate(() => window.__game.scene.getScene('SettingsScene')._rows[4].getter());
    await clickWorld(page, 512, 686); await page.waitForTimeout(1500);                 // 🏆 LEADERBOARD
    const worldText = await page.evaluate(() => { const s = window.__game.scene.getScene('SettingsScene'); return (s._overlay || []).filter(o => o.type === 'Text').map(o => o.text).join(' | '); });
    await shot(page, '18-online-leaderboard');
    const signupsBefore = net.signups;
    await boot(page, true);
    await waitFor(page, async () => (await import('/LeaderboardService.js')).default.status === 'online', 8000);
    const ins = table[1], fn = net.fnCalls[0];
    const secretLeak = net.browserBodies.some(b => b.includes('sb_secret_'));
    // Chromium logs every 4xx fetch as "Failed to load resource …" — the forged submit's 422 is expected here
    const gameErrors = page.log.errors.filter(e => !/Failed to load resource: the server responded with a status of 422/.test(e));
    T('G10', 'online (real supabase-js → the REAL submit-score handler): real play is accepted and stored as the looked-up player, with the id the game gave the run; browser uses only the publishable key + its session token, never the secret; a tampered score gets 422 (final); ONLINE ✓; world board lists both; reload reuses the session',
      online && played.length === 6 && sub.remote === 'sent' && sub.remoteRank === 1 && fn && fn.auth === 'Bearer ' + ACCESS && fn.apikey === 'sb_publishable_RT' && !('user_id' in fn.body) && ins && ins.display_name === 'Online Max' && ins.user_id === UID && ins.score === sub.score && RUN_ID.test(fn.body.run_id) && ins.run_id === fn.body.run_id && table.length === 2
      && forged && forged.status === 422 && forged.permanent === true && [...net.browserKeys].every(k => k === 'sb_publishable_RT') && !secretLeak && boardLabel === 'ONLINE ✓' && /Online Max/.test(worldText) && /Ann/.test(worldText) && signupsBefore === 1 && net.signups === 1 && gameErrors.length === 0,
      JSON.stringify({ online, played, sub, forged, boardLabel, world: worldText.slice(0, 120), inserts: table.length - 1, runId: fn && fn.body.run_id, signups: net.signups, keys: [...net.browserKeys], gameErrors: gameErrors.slice(0, 2), expected422Logs: page.log.errors.length - gameErrors.length }));

    // G10b — v2.5.1: a run against a ghost that scores 100 every half second, its end, and a real click on SAVE SCORE
    const errorsBefore = page.log.errors.length, someone = '99999999-9999-9999-9999-999999999999';
    const addGhost = () => page.evaluate(async () => {
      localStorage.setItem('shuffleRushPlayerName', 'RT TWO');
      const LB = (await import('/LeaderboardService.js')).default, rules = window.__game.scene.getScene('GameScene')._currentRules(), events = Array.from({ length: 240 }, (_, i) => [500 * (i + 1), i % 3, 'H', 100 * (i + 1)]);
      await LB.local.submit({ name: 'Long Ghost', score: 24000, enemies: 0, board: 'endless', replay: { v: 1, board: 'endless', rules, durationMs: 120000, finalScore: 24000, events, fx: [] } });
    });
    const ghostLine = () => page.evaluate(() => window.__game.scene.getScene('GameScene').ghostText?.text), ghostHas = (line, score) => !!line && line.startsWith(`GHOST · BEST RUN Long Ghost: ${score}  (`);
    /** Ends the run between two frames, right after the ghost has scored once more. → its score then, and its line on the screen, which does not know that yet */
    const die = () => page.evaluate(() => {
      const s = window.__game.scene.getScene('GameScene'), due = () => 100 * Math.floor(s._runMs() / 500), was = due(), t0 = performance.now(); while (due() === was && performance.now() - t0 < 2000);
      const end = { score: due(), line: s.ghostText?.text }; s.player.health = 0; s.playPlayerDeath(); s.lastSubmit = null; return end;
    });
    await addGhost(); await startScene(page, 'GameScene'); await installBot(page); await waitFor(page, () => window.__game.scene.getScene('GameScene').ghost?.i > 0, 12000);
    await page.evaluate(() => window.__rtBot.hit(2));
    const atDeath = await die(), over = await reads(page, /^GAME OVER$/, 'GameScene', 9000); await page.waitForTimeout(1500);
    const atEnd = await ghostLine(); await clickWorld(page, 1024 * 0.85, 768 * 0.65);
    const place = await reads(page, /^(WORLD RANK|ON THE|SENT|KEEP|NOT ON)/, 'GameScene', 8000), mine = table[2]; await shot(page, '49-world-rank');
    T('G10b', 'the end screen: the ghost\'s score is the one it had at the very moment the run ended, and stands still; SAVE SCORE sends the run, and its rank in the world stands under the button', !!over && atDeath.score > 100 && !!atDeath.line && !ghostHas(atDeath.line, atDeath.score) && ghostHas(atEnd, atDeath.score) && !!mine && mine.display_name === 'RT TWO' && mine.score > 0 && place === `WORLD RANK #${1 + table.filter(r => r.score > mine.score).length}` && page.log.errors.length === errorsBefore, JSON.stringify({ over, atDeath, atEnd, place, table: table.map(r => [r.display_name, r.score]), errors: page.log.errors.slice(errorsBefore, errorsBefore + 2) }));

    // G10c — v2.5.1: the menu's LEADERBOARD: this device next to the world, whose ten best are other people by now
    for (let i = 0; i < 10; i++) table.push({ id: 100 + i, user_id: someone, display_name: i ? `Far ${i}` : 'W'.repeat(16), score: i ? 90000 - i : 45000000, enemies: 0, board: 'endless', rules: '', created_at: '2026-11-21T10:00:00Z', replay: null });
    await clickWorld(page, 512, 768 * 0.8); await waitFor(page, () => window.__game.scene.isActive('MenuScene')); await page.waitForTimeout(700);
    const opened = await openHall(page); await until(async () => { const h = await hall(page); return h?.right.length === 10 && h.left.length === 3; }, 8000); const both = await hall(page); await shot(page, '50-hall-of-fame');
    const world = ['W'.repeat(16) + ' 45,000,000', ...Array.from({ length: 9 }, (_, i) => `FAR ${i + 1} ${(89999 - i).toLocaleString('en-US')}`)].map((x, i) => `${i + 1}. ${x}`);
    // CLEAR (it asks once more) stands under this device's list and empties only that one
    await clickWorld(page, 287, 659); await page.waitForTimeout(150); const sure = (await words(page, 'MenuScene')).includes('SURE?'); await clickWorld(page, 287, 659); await page.waitForTimeout(500);
    const cleared = await hall(page), leftHere = await page.evaluate(async () => (await (await import('/LeaderboardService.js')).default.top10('endless')).length); await clickWorld(page, 512, 659); await page.waitForTimeout(300); const shut = (await hall(page)) === null;
    T('G10c', 'the menu\'s LEADERBOARD: the runs of this device on the left, the ten best of the world on the right, and no text touches another, whatever the name; CLEAR empties the left one only', opened && !!both && both.words.includes('THIS DEVICE') && both.words.includes('WORLD') && both.left.length === 3 && both.left[0] === '1. LONG GHOST 24,000' && both.left.some(x => / RT TWO /.test(x)) && both.left.some(x => / ONLINE MAX /.test(x)) && both.right.join() === world.join() && both.bad.length === 0 && sure && !!cleared && cleared.left.join() === 'NO RECORDS YET' && cleared.right.join() === world.join() && leftHere === 0 && table.length === 13 && shut, JSON.stringify({ opened, left: both?.left, right: both?.right, bad: both?.bad, sure, cleared: cleared?.left, stillThere: cleared?.right.length, leftHere, shut }));

    // G10d — SAVE SCORE, and TRY AGAIN before the board has answered: the answer comes into the next run
    // G10f — in the same two runs, a ghost that is slow to load: it is there when __ghostComes() is called
    await page.ctx.route('https://testproj.supabase.co/functions/**', async (route) => { await new Promise(r => setTimeout(r, 3000)); return route.fallback(); });
    await addGhost(); await page.evaluate(async () => { const LB = (await import('/LeaderboardService.js')).default, ghost = LB.ghost.bind(LB); LB.ghost = (...a) => new Promise(yes => { window.__ghostComes = async () => { yes(await ghost(...a)); await new Promise(r => setTimeout(r, 100)); }; }); });
    await startScene(page, 'GameScene'); await installBot(page); await page.evaluate(() => window.__rtBot.hit(1)); const ended = await die(); await reads(page, /^GAME OVER$/, 'GameScene', 9000);
    const without = await ghostLine(); await page.evaluate(() => window.__ghostComes()); const slow = await ghostLine();
    await clickWorld(page, 1024 * 0.85, 768 * 0.65); const sending = await reads(page, /^SENDING…$/, 'GameScene', 2000); await clickWorld(page, 512, 768 * 0.65);
    const next = await waitFor(page, () => { const s = window.__game.scene.getScene('GameScene'); return s.scene.isActive() && !s.isDying; }, 8000), early = await page.evaluate(() => window.__game.scene.getScene('GameScene').lastSubmit);
    const came = await waitFor(page, () => window.__game.scene.getScene('GameScene').lastSubmit?.remote === 'sent', 9000), strays = (await words(page)).filter(w => /WORLD|SENDING|RECORDED/.test(w)), late = page.log.errors.slice(errorsBefore);
    T('G10d', 'SAVE SCORE, then TRY AGAIN before the board has answered: the run is saved, and the next one starts clean', !!sending && next && early === null && came && table.length === 14 && strays.length === 0 && late.length === 0, JSON.stringify({ sending, next, early, came, runs: table.length, strays, late: late.slice(0, 2) }));
    const again = await page.evaluate(async () => { await window.__ghostComes(); const s = window.__game.scene.getScene('GameScene'), score = () => Number(/Long Ghost: (\d+) /.exec(s.ghostText?.text)?.[1]), a = score(), t0 = performance.now(); while (score() === a && performance.now() - t0 < 4000) await new Promise(r => setTimeout(r, 50)); return [a, score()]; });
    T('G10f', 'a ghost that has loaded only after the run is over: its line shows the score it had when the run ended, and is not empty; in the next run it scores again', !without && ended.score > 0 && ghostHas(slow, ended.score) && again[0] > 0 && again[1] > again[0], JSON.stringify({ without, ended, slow, again }));
    await startScene(page, 'MenuScene'); await page.waitForTimeout(700); await page.evaluate(async () => (await import('/LeaderboardService.js')).default.clearLocal('endless')); await page.evaluate(() => localStorage.removeItem('shuffleRushLeaderboard'));

    // G10e — the world's answer takes its time, or does not come
    await page.ctx.route('https://testproj.supabase.co/rest/**', async (route) => { await new Promise(r => setTimeout(r, 1500)); return route.fallback(); });
    const menu = (await words(page, 'MenuScene')).length, errorsThen = page.log.errors.length; await openHall(page); const loading = (await hall(page))?.right; await clickWorld(page, 512, 659); await page.waitForTimeout(2500); const after = (await words(page, 'MenuScene')).length, wrong = page.log.errors.slice(errorsThen);
    await page.ctx.route('https://testproj.supabase.co/**', r => r.abort('namenotresolved')); await openHall(page); const dark = await reads(page, /^NO CONNECTION$/, 'MenuScene', 20000), half = await hall(page); await shot(page, '51-hall-of-fame-offline'); await clickWorld(page, 512, 659); await page.waitForTimeout(300);
    T('G10e', 'the world\'s list: LOADING… until it is there; closed before that, nothing is drawn any more; NO CONNECTION when there is none, with this device\'s list as before', loading?.join() === 'LOADING…' && after === menu && wrong.length === 0 && !!dark && half?.right.join() === 'NO CONNECTION' && half.left.join() === 'NO RECORDS YET' && half.bad.length === 0, JSON.stringify({ loading, menu, after, wrong: wrong.slice(0, 2), dark, half }));
    await page.ctx.close();
  }
}

// ═══════════════════ G11. v2.3 — online board set up but anonymous sign-ins switched off ═══
if (want('G10')) {
  const page = await newPage();
  const seen = { settings: 0, signups: 0, other: [] };
  await page.ctx.route('**/LeaderboardConfig.js', r => r.fulfill({ contentType: 'text/javascript', body: `export const SUPABASE_CONFIG = { url: 'https://anonoff.supabase.co', publishableKey: 'sb_publishable_RT', esmUrl: '/vendor/supabase-js.js' };` }));
  await page.ctx.route('https://anonoff.supabase.co/**', async (route) => {
    const u = new URL(route.request().url()); const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (u.pathname === '/auth/v1/settings') { seen.settings++; return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ external: { anonymous_users: false, email: true }, disable_signup: false }) }); }
    if (u.pathname === '/auth/v1/signup') { seen.signups++; return route.fulfill({ status: 422, headers: cors, body: '{"code":"anonymous_provider_disabled"}' }); }
    seen.other.push(u.pathname); return route.fulfill({ status: 404, headers: cors, body: '{}' });
  });
  await boot(page, true);
  const settled = await waitFor(page, async () => (await import('/LeaderboardService.js')).default.status === 'disabled', 8000);
  const lines = page.log.console.filter(l => /^leaderboard:/.test(l));
  await page.evaluate(() => { const r = window.__game.registry; r.set('noFail', true); r.set('chartMode', 'off'); });
  await startScene(page, 'GameScene'); await installBot(page);
  await page.evaluate(() => window.__rtBot.hit(3));
  const sub = await page.evaluate(async () => { const s = window.__game.scene.getScene('GameScene'); s._submitRun('Queued Max'); const t0 = performance.now(); while (!s.lastSubmit && performance.now() - t0 < 5000) await new Promise(r => setTimeout(r, 50)); const LB = (await import('/LeaderboardService.js')).default; return { ...s.lastSubmit, pending: await LB.pendingCount(), status: LB.status }; });
  await startScene(page, 'SettingsScene'); await page.waitForTimeout(400);
  await clickWorld(page, 1024 - 112, 44); await page.waitForTimeout(500);
  const label = await page.evaluate(() => window.__game.scene.getScene('SettingsScene')._rows[4].getter());
  await startScene(page, 'MenuScene'); await page.waitForTimeout(500); await openHall(page); await reads(page, /^COMING SOON$/, 'MenuScene', 8000); const board = await hall(page);
  T('G11', 'set up but not switched on (anonymous sign-ins off): Auth settings checked once, NO sign-in attempted (no red 422), status COMING SOON (in Settings and in the menu\'s LEADERBOARD), one clear console line, runs kept locally AND queued for when it goes live, no errors',
    settled && seen.settings >= 1 && seen.signups === 0 && lines.some(l => /not switched on yet/.test(l)) && sub.remote === 'queued' && sub.rank >= 1 && sub.pending === 1 && sub.status === 'disabled' && label === 'COMING SOON' && board?.right.join() === 'COMING SOON' && /^1\. QUEUED MAX /.test(board.left.join()) && page.log.errors.length === 0,
    JSON.stringify({ settled, seen, lines, sub, label, board: board && [board.left, board.right], errors: page.log.errors.slice(0, 2) }));
  await page.ctx.close();
}

// ═══════════════════ L. LIVE RACES (v2.5): two pages, the real supabase-js, a stand-in for Supabase Realtime ═══
// A WebSocket server on this suite's own http server, as much of one as a client library needs: text and binary frames, ping, close.
// (Playwright's routeWebSocket stands in for a socket inside the page: what a page sends while it closes would be lost with it.)
const openSocket = (req, sock, heard, gone) => {
  sock.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', 'Sec-WebSocket-Accept: ' + createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64'), '', ''].join('\r\n'));
  const send = (data, op = typeof data === 'string' ? 1 : 2) => {
    const body = Buffer.from(data), n = body.length, head = Buffer.alloc(n < 126 ? 2 : n < 65536 ? 4 : 10); head[0] = 128 | op; head[1] = n < 126 ? n : n < 65536 ? 126 : 127;
    if (head.length === 4) head.writeUInt16BE(n, 2); else if (head.length === 10) head.writeUInt32BE(n, 6);
    if (!sock.destroyed && sock.writable) sock.write(Buffer.concat([head, body]));
  };
  let got = Buffer.alloc(0), parts = [], kind = 0;
  sock.on('data', (d) => {
    got = Buffer.concat([got, d]);
    while (got.length >= 6) {
      let n = got[1] & 127, at = 2; if (n === 126) { n = got.readUInt16BE(2); at = 4; } else if (n === 127) { if (got.length < 14) return; n = Number(got.readBigUInt64BE(2)); at = 10; }
      if (got.length < at + 4 + n) return;
      const op = got[0] & 15, last = got[0] & 128, mask = got.subarray(at, at + 4), body = Buffer.from(got.subarray(at + 4, at + 4 + n)).map((b, i) => b ^ mask[i & 3]); got = got.subarray(at + 4 + n);
      if (op === 8) { send(body, 8); sock.end(); } else if (op === 9) send(body, 10);
      else if (op < 3) { if (op) kind = op; parts.push(body); if (last) { const all = Buffer.concat(parts); parts = []; heard(kind === 1 ? all.toString() : all); } }
    }
  });
  sock.on('error', () => {}); sock.on('close', gone);
  return { send, cut: () => sock.destroy() };
};
// What Realtime does with a broadcast, and nothing else: Phoenix frames over a WebSocket, as @supabase/realtime-js 2.119.2 writes and
// reads them. A broadcast comes in as a binary frame of kind 3 and goes out to everybody else in the room as one of kind 4.
const realtimes = new Map();
server.on('upgrade', (req, sock) => { const [, name, who] = /^\/(rt\d+)\/(\w+)\/realtime\/v1\/websocket\?/.exec(req.url) || [], rt = realtimes.get(name); if (rt) rt.serve(who, req, sock); else sock.destroy(); });
const makeRealtime = () => {
  const name = 'rt' + (realtimes.size + 1), socks = new Set(), rt = { url: base + name, joins: [], broadcasts: 0, strays: 0, posts: 0, gone: new Set(), mute: new Set() };       // gone: refused · mute: the line is dead and nobody has noticed
  realtimes.set(name, rt);
  rt.serve = (who, req, sock) => {
    if (rt.gone.has(who)) { sock.destroy(); return; }
    const me = { who, rooms: new Map() }; socks.add(me);
    me.ws = openSocket(req, sock, (raw) => {
      if (rt.mute.has(who)) return;
      if (typeof raw === 'string') {
        const [join, ref, topic, event, payload] = JSON.parse(raw), ok = (response) => me.ws.send(JSON.stringify([join, ref, topic, 'phx_reply', { status: 'ok', response }]));
        if (event === 'phx_join') { me.rooms.set(topic, join); rt.joins.push({ who, topic, config: payload.config, token: payload.access_token }); ok({ postgres_changes: [] }); }
        else if (event === 'phx_leave') { me.rooms.delete(topic); ok({}); } else if (event === 'heartbeat') ok({});
        return;
      }
      const [kind, join, ref, topic, event, meta, encoding] = raw; let at = 7; const cut = (n) => raw.subarray(at, at += n);
      const from = cut(join).toString(); cut(ref); const room = cut(topic).toString(), word = cut(event).toString(), more = cut(meta);
      if (kind !== 3 || me.rooms.get(room) !== from) { rt.strays++; return; }
      rt.broadcasts++; rt.tell(room, word, raw.subarray(at), { encoding, more, from: me });
    }, () => socks.delete(me));
  };
  rt.tell = (room, name, body, { encoding = 1, more = Buffer.alloc(0), from = null } = {}) => {
    const frame = Buffer.concat([Buffer.from([4, room.length, name.length, more.length, encoding]), Buffer.from(room + name), more, Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body))]);
    for (const o of socks) if (o !== from && o.rooms.has(room) && !rt.mute.has(o.who)) o.ws.send(frame);
  };
  rt.hangUp = (who) => { for (const o of [...socks]) if (o.who === who) { socks.delete(o); o.ws.cut(); } };
  return rt;
};
if (want('L') && !fs.existsSync(path.join(dir, 'vendor', 'supabase-js.js'))) S('L1', 'live races', 'vendor/supabase-js.js missing (see runtime-test/README.md)');
else if (want('L')) {
  const state = (page) => page.evaluate(() => {
    const s = window.__game.scene.getScene('GameScene'), v = s.race, r = v && v.race;
    return { race: !!v, phase: r && r.phase, why: r && r.why, started: !!v && v.started, line: v && v.line ? v.line.text : null, end: v && v.title ? [v.title.text, v.verdict.text] : null,
      score: s.score, combo: s.combo, dying: s.isDying, paused: s.isPaused, list: !!s.playlistDisplayVisible, song: s.currentTrackKey, plays: !!s.currentTrack && s.currentTrack.isPlaying, notes: s.__notes || [], rules: s._rules() };
  });
  const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  // a lost connection takes 12 s to be certain of, and the placeholder songs last 14: here they go round three times (29 whole beats each)
  const longer = (wav) => { const n = Math.round(29 * 44100 * 60 / 128) * 2, head = Buffer.from(wav.subarray(0, 44)), turn = wav.subarray(44, 44 + n); head.writeUInt32LE(36 + 3 * n, 4); head.writeUInt32LE(3 * n, 40); return Buffer.concat([head, turn, turn, turn]); };
  const player = async (who, rt, { name = '', long = false, noFail = false, signIns = true, offline = false } = {}) => {
    const page = await newPage(), n = who === 'host' ? 1 : 2, uid = `${n}1111111-1111-1111-1111-111111111111`, exp = Math.floor(Date.now() / 1000) + 3600, asked = page.asked = [];
    const token = page.token = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: uid, role: 'authenticated', is_anonymous: true, exp })}.sig`;
    const url = `${rt.url}/${who}`;                    // each page has an address of its own at the stand-in, so that it knows who is who
    await page.ctx.route('**/LeaderboardConfig.js', r => r.fulfill({ contentType: 'text/javascript', body: `export const SUPABASE_CONFIG = { url: '${url}', publishableKey: 'sb_publishable_RT', esmUrl: '/vendor/supabase-js.js' };` }));
    await page.ctx.route(url + '/**', (route) => {
      const at = route.request().url().slice(url.length).split('?')[0], answer = (body) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
      asked.push(at); if (at === '/realtime/v1/api/broadcast') rt.posts++;
      if (at === '/auth/v1/settings') return answer({ external: { anonymous_users: signIns, email: true } });
      if (at === '/auth/v1/signup') return answer({ access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user: { id: uid, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {} } });
      return answer([]);
    });
    // no way to Supabase from the start: 'all' = not even to the library; 'project' = only the project's address is gone, as when Supabase has paused it
    if (offline) { rt.gone.add(who); await page.ctx.route(offline === 'project' ? /\/rt\d+\// : /\/supabase-js\.js|\/rt\d+\//, r => r.abort('namenotresolved')); }
    if (long) await page.ctx.route(/\/assets\/.*-by-(tatami|audio-tape|arenas|inplusmusic|matrika)\.mp3/, r => r.fulfill({ contentType: 'audio/wav', body: longer(files.get(new URL(r.request().url()).pathname).body) }));
    await boot(page, true); await waitFor(page, () => window.__game.scene.isActive('MenuScene'));
    await page.evaluate(([name, noFail]) => { if (name) localStorage.setItem('shuffleRushPlayerName', name); window.__game.registry.set('noFail', noFail); }, [name, noFail]); await page.waitForTimeout(500);
    return page;
  };
  const raceWindow = async (page) => { await clickWorld(page, 1024 - 260, 768 - 120); return reads(page, /^Two players/, 'MenuScene'); };
  const typeCode = async (page, code) => { await page.locator('input[data-sr-search]').click(); await page.keyboard.type(code); await page.keyboard.press('Enter'); };
  const ROOM = /^[BCDFGHJKMNPQRSTVWXYZ3479]{5}$/;
  /** Two players find each other by real clicks and keys, up to the moment when both have the game in front of them. */
  const meet = async (opts = {}) => {
    const rt = makeRealtime(), [host, guest] = await Promise.all([player('host', rt, { name: 'Ann', noFail: true, ...opts }), player('guest', rt, { name: 'Bob', ...opts })]);
    await raceWindow(host); await clickWorld(host, 512, 384 - 58); const code = await reads(host, ROOM, 'MenuScene'); if (!opts.long) await shot(host, '39-race-room');
    await raceWindow(guest); await typeCode(guest, ` ${code.slice(0, 3)}-${code.slice(3)} `.toLowerCase());
    for (const page of [host, guest]) {
      page.met = await waitFor(page, () => window.__game.scene.isActive('GameScene') && !!window.__game.scene.getScene('GameScene').race, 15000); await installBot(page);
      await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'), real = s._spawnMarker; s.__notes = []; s._spawnMarker = function (lane, key, ...rest) { this.__notes.push(`${this._place}:${lane}${key}`); return real.call(this, lane, key, ...rest); }; });
    }
    return { rt, host, guest, code, both: [host, guest], room: 'realtime:shuffle-rush-race:' + code, end: async () => { await host.ctx.close(); await guest.ctx.close(); } };
  };
  const go = (page) => waitFor(page, () => { const s = window.__game.scene.getScene('GameScene'); return !!s.race && s.race.started && !!s.currentTrack && s.currentTrack.isPlaying && s.currentTrack.seek > 0.05; }, 20000, 30);
  const errors = (page) => page.log.errors.filter(e => !/WebSocket connection to/.test(e));
  const hit = (page, n) => page.evaluate((n) => window.__rtBot.hit(n), n);

  // ── one whole race, from the menu to the end screen ──
  {
    const x = await meet(), { rt, host, guest, both } = x;
    const waiting = await reads(host, /WAITING FOR Bob|GETTING THE SONG READY|GET READY|^[123]$/); await shot(guest, '40-race-countdown');
    const ready = (await Promise.all(both.map(go))).every(Boolean);
    const at = await Promise.all(both.map(p => p.evaluate(() => { const s = window.__game.scene.getScene('GameScene'), r = s.race.race, now = performance.timeOrigin + performance.now(); return { agreed: performance.timeOrigin + r.startAt, song: now - s.currentTrack.seek * 1000, key: s.currentTrackKey, bpm: Math.round(s.songGrid.bpm), offset: s.songGrid.offset }; })));
    T('L1', 'two players meet by real clicks: one opens a room, the other types its code (small letters, spaces and a dash are fine); both get into the game as signed-in players, in a room of their own', host.met && guest.met && ROOM.test(x.code) && !!waiting && rt.joins.length === 2 && rt.joins.every(j => j.topic === x.room && j.config.private !== true && j.config.broadcast.self === false && j.token === (j.who === 'host' ? host : guest).token), JSON.stringify({ code: x.code, waiting, joins: rt.joins.map(j => [j.who, j.topic]) }));
    T('L2', 'the same song from the same start: both pages begin it within a fifth of a second of each other', ready && at[0].key === at[1].key && at[0].bpm === 128 && Math.abs(at[0].agreed - at[1].agreed) < 100 && Math.abs(at[0].song - at[1].song) < 200, JSON.stringify({ song: at.map(a => a.key), agreedApartMs: +(at[0].agreed - at[1].agreed).toFixed(1), songsApartMs: +(at[0].song - at[1].song).toFixed(1), offset: at.map(a => +a.offset.toFixed(3)) }));
    const [played, , combo] = await Promise.all([hit(host, 4), hit(guest, 2), reads(guest, /^Ann: [1-9]\d*  COMBO [2-9]/, 'GameScene', 20000)]); await Promise.all([shot(host, '41-race-host'), shot(guest, '42-race-guest')]);
    // what is on the screen is half a second old at most: wait until both say the same
    let mid = []; const same = await until(async () => { mid = await Promise.all(both.map(state)); return `${mid[0].line}`.startsWith(`Bob: ${mid[1].score}  COMBO ${mid[1].combo}  (+`) && `${mid[1].line}`.startsWith(`Ann: ${mid[0].score}  COMBO ${mid[0].combo}  (-`); }, 4000);
    // which star falls after each of thirty defeats, dropped the way the game does it (off the stage, and taken away again)
    const stars = await Promise.all(both.map(p => p.evaluate(() => { const s = window.__game.scene.getScene('GameScene'), had = s.enemiesDefeated, seen = new Set(s.powerups.stars), out = []; for (let n = 0; n < 30; n++) { s.enemiesDefeated = n; out.push(s.powerups.onEnemyDefeated(-500, -500) || '-'); } s.enemiesDefeated = had; for (const x of s.powerups.stars) if (!seen.has(x)) { s.powerups.stars.delete(x); x.c.destroy(); } return out; })));
    T('L3', 'while they play, each has the other\'s name, score and combo on the screen', played.filter(Boolean).length === 4 && !!combo && !!same && mid[0].score > mid[1].score && mid[1].score > 0, JSON.stringify([combo, ...mid.map(m => [m.score, m.combo, m.line])]));
    const over = await Promise.all(both.map(p => until(async () => { const s = await state(p); return s.phase === 'over' && s.end && /^YOU /.test(s.end[0]) && s; }, 40000))); await Promise.all([shot(host, '43-race-won'), shot(guest, '44-race-lost')]);
    // one after the other the same lanes and keys. A page that loses a beat when it speeds up brings the note of that one with the next, four quarter beats later
    const [a, b] = over.map(o => (o ? o.notes : []).map(n => n.split(':'))), both1 = Math.min(a.length, b.length), differ = a.slice(0, both1).map((n, i) => [n, b[i]]).filter(([n, m]) => n[1] !== m[1] || Math.abs(n[0] - m[0]) > 4), late = a.slice(0, both1).filter((n, i) => n[0] !== b[i][0]).length;
    T('L4', 'both got the same notes and the same stars, and played by the rules of the one who opened the room', both1 > 5 && Math.abs(a.length - b.length) <= 1 && differ.length === 0 && +a[0][0] >= 16 && stars[0].join() === stars[1].join() && new Set(stars[0]).size > 2 && over[1].rules.noFail === true, JSON.stringify({ host: a.length, guest: b.length, differ, aBeatLate: late, stars: stars.map(s => s.filter(x => x !== '-').length), guestRules: over[1] && over[1].rules }));
    const fair = await Promise.all(both.map(p => p.evaluate(async (SR) => { const { checkRun } = await import(SR), s = window.__game.scene.getScene('GameScene'), replay = s.replay.toJSON(s.rhythmSystem.nowMs()), v = checkRun({ board: 'endless', rules: replay.rules, score: s.score, enemies: s.enemiesDefeated, replay }); return { ok: v.ok, reason: v.reason, events: replay.events.length }; }, '/ScoreRules.js')));
    T('L5', 'the song ends the race, both pages say who has won, and each run passes the score check like any other', !!over[0] && !!over[1] && over[0].end[0] === 'YOU WIN!' && over[1].end[0] === 'YOU LOSE' && over[0].end[1] === `Bob: ${over[1].score}` && over[1].end[1] === `Ann: ${over[0].score}` && over[0].score > over[1].score && fair.every(f => f.ok && f.events > 4), JSON.stringify([over.map(o => o && [o.end, o.score]), fair]));
    await clickWorld(host, 512, 768 * 0.65); await host.waitForTimeout(1500); await waitFor(host, () => { const s = window.__game.scene.getScene('GameScene'); return s.scene.isActive() && !s.race && !!s.currentTrack && s.currentTrack.isPlaying; }, 10000);
    const again = await state(host), sent = rt.broadcasts; await host.waitForTimeout(1500);
    T('L6', 'TRY AGAIN is an ordinary run: no race in it, its own song, and nothing goes over the line any more', !again.race && again.plays && !again.dying && again.line === null && rt.broadcasts === sent && rt.strays === 0 && rt.posts === 0 && both.every(p => errors(p).length === 0), JSON.stringify({ race: again.race, plays: again.plays, sent, after: rt.broadcasts, posts: rt.posts, errors: both.map(p => errors(p).slice(0, 2)) }));
    await x.end();
  }

  // ── the connection: a short drop, and then for good ──
  {
    const x = await meet({ long: true }), { rt, host, guest, both } = x; await Promise.all(both.map(go)); await Promise.all(both.map(p => hit(p, 1)));
    rt.gone.add('guest'); rt.hangUp('guest'); await guest.waitForTimeout(1500); rt.gone.delete('guest');
    const back = await until(() => rt.joins.filter(j => j.who === 'guest').length === 2, 9000); await hit(guest, 2);
    const seen = await until(async () => { const [h, g] = await Promise.all(both.map(state)); return h.phase === 'race' && g.phase === 'race' && h.line.startsWith(`Bob: ${g.score}  COMBO ${g.combo} `) && { line: h.line, guest: g.score }; }, 5000);
    T('L7', 'a short drop: the connection comes back by itself, the race goes on and the scores with it', !!back && !!seen && seen.guest > 100, JSON.stringify({ back, seen }));
    rt.mute.add('guest'); const t0 = Date.now(), quiet = await reads(host, /NO SIGNAL/, 'GameScene', 9000);
    const lost = await Promise.all(both.map(p => until(async () => { const s = await state(p); return s.phase === 'closed' && / ALONE$/.test(s.line) && s; }, 16000))), secs = (Date.now() - t0) / 1000; await shot(host, '45-race-connection-lost');
    const more = (await Promise.all(both.map(p => hit(p, 2)))).map(r => r.filter(Boolean).length), on = await Promise.all(both.map(state));
    T('L8', 'the connection is lost: both are told after twelve seconds, and both runs go on with their song, their score and new notes', !!quiet && lost.every(s => s && s.why === 'lost' && s.line === 'CONNECTION LOST. YOU PLAY ON ALONE' && s.plays && !s.dying) && secs > 8 && secs < 15 && more.join() === '2,2' && on.every((s, i) => s.score > lost[i].score && s.song === lost[i].song && s.end === null), JSON.stringify({ quiet, secs: +secs.toFixed(1), lost: lost.map(s => s && [s.why, s.line, s.score]), after: on.map(s => s.score) }));
    await host.keyboard.press('-'); const other = await until(async () => { const s = await state(host); return s.song !== on[0].song && s.plays && s; }, 5000);
    await host.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); s.player.health = 0; s.playPlayerDeath(); }); const end = await until(async () => { const w = await words(host); return w.includes('GAME OVER') && w; }, 9000); await shot(host, '46-race-lost-end');
    T('L9', '…as ordinary runs: another song can be chosen again, and the end is GAME OVER without a winner', !!other && !!end && !end.some(w => /WIN|LOSE|Bob/.test(w)) && both.every(p => errors(p).length === 0), JSON.stringify({ songs: [on[0].song, other && other.song], end: end && end.filter(w => /OVER|SCORE/.test(w)), errors: both.map(p => errors(p).slice(0, 2)) }));
    await x.end();
  }

  // ── a stranger in the room, and a page that is closed ──
  {
    const x = await meet({ long: true }), { rt, host, guest, both } = x; await Promise.all(both.map(go)); await Promise.all(both.map(p => hit(p, 1))); await host.waitForTimeout(800);
    const before = await state(host), id = await guest.evaluate(() => window.__game.scene.getScene('GameScene').race.race.id), m = { v: 1, id, n: 9000000 };
    const nasty = [null, 7, 'x', [], {}, { ...m, t: 'state', s: 1e99, k: 1, p: 0, d: 0, h: 0 }, { ...m, t: 'state', s: '900', k: 1, p: 0, d: 0, h: 0 }, { ...m, t: 'state', s: -5, k: 0, p: 0, d: 0, h: 0 }, { ...m, t: 'state', s: { valueOf: 1 }, k: [], p: 'no', d: 2, h: null }, { ...m, t: '__proto__' }, { ...m, t: 'constructor' }, { ...m, t: 'go', in: 1e9, c: 0, held: 0, bpm: 1, off: 9 }, { ...m, id: '<script>', t: 'bye' },
      { v: 1, id: 'aaaaaaaaaaaa', n: 1, t: 'bye' }, { v: 1, id: 'aaaaaaaaaaaa', n: 2, t: 'state', s: 99999, k: 9, p: 0, d: 1, h: 0 }, { v: 1, id: 'aaaaaaaaaaaa', n: 3, t: 'hello', name: '<img src=x onerror=alert(1)>' }, { v: 1, id: 'aaaaaaaaaaaa', n: 4, t: 'no', to: id, why: 'full' }, { v: 99, id: 'aaaaaaaaaaaa', n: 5, t: 'hello', name: 'x'.repeat(200000) }];
    for (const body of nasty) rt.tell(x.room, 'race', body); rt.tell(x.room, 'race', Buffer.from('{"v":1,"t":"state"'), { encoding: 0 }); rt.tell(x.room, 'other', { v: 1, id, n: 9000001, t: 'bye' }); await host.waitForTimeout(1200);
    const after = await Promise.all(both.map(state)); await hit(guest, 1); const still = await until(async () => { const [h, g] = await Promise.all(both.map(state)); return h.line && h.line.startsWith(`Bob: ${g.score} `) && g.score > 100 && h.line; }, 4000);
    T('L10', 'a stranger who knows the code sends rubbish: nothing of it reaches the race, and the two play on', after.every(s => s.phase === 'race' && !s.dying) && after[0].line.split('  ')[0] === before.line.split('  ')[0] && !!still && both.every(p => errors(p).length === 0), JSON.stringify({ before: before.line, after: after.map(s => [s.phase, s.line]), still, errors: both.map(p => errors(p).slice(0, 2)) }));
    // the pause menu of a race still holds RESTART, unseen: a real click on its place, then the keys for another song and for the playlist
    await guest.keyboard.press('='); const told = await reads(host, /^Bob: \d+  PAUSED/), menu = (await words(guest)).filter(w => /^(PAUSED|RESUME|RESTART|MAIN MENU|TAP TEMPO)$/.test(w));
    await clickWorld(guest, 512, 768 * 0.575); await guest.keyboard.press('-'); await guest.keyboard.press(';'); await guest.waitForTimeout(800); const held = await Promise.all(both.map(state));
    await clickWorld(guest, 512, 768 * 0.45); const goes = await reads(host, /^Bob: \d+  COMBO/), next = await hit(guest, 1), on = await state(guest);
    T('L16', 'a pause in a race: the other player sees it, the menu offers neither RESTART nor TAP TEMPO, a click where RESTART is in a run alone does nothing, nor do the keys for another song; RESUME, and the race goes on', !!told && menu.join() === 'PAUSED,RESUME,MAIN MENU' && held.every(s => s.phase === 'race' && s.song === after[1].song && !s.list) && held[0].plays && held[1].paused && !held[1].plays && !!goes && !!next[0] && on.phase === 'race' && on.plays && on.song === after[1].song && errors(guest).length === 0, JSON.stringify({ told, menu, held: held.map(s => [s.phase, s.song, s.paused, s.plays, s.list]), goes, next, on: [on.phase, on.song, on.plays], errors: errors(guest).slice(0, 2) }));
    const t0 = Date.now(); await guest.goto('about:blank'); const left = await until(async () => { const s = await state(host); return s.phase === 'closed' && s; }, 16000), secs = (Date.now() - t0) / 1000;
    T('L11', 'the other player closes the page: it still says goodbye, so this one knows at once and plays on', !!left && left.why === 'left' && left.plays && !left.dying && secs < 4, JSON.stringify({ why: left && left.why, secs: +secs.toFixed(1), plays: left && left.plays }));
    await x.end();
  }

  // ── the window in the menu, when there is nobody to race ──
  {
    const rt = makeRealtime(), page = await player('host', rt, { signIns: false }); await raceWindow(page); await shot(page, '47-race-window');
    await typeCode(page, 'hello!'); const typo = await reads(page, /^A code has 5/, 'MenuScene'), calm = rt.joins.length;
    await page.locator('input[data-sr-search]').fill(''); await typeCode(page, 'BCDFG'); const off = await reads(page, /NOT SWITCHED ON YET/, 'MenuScene'); await clickWorld(page, 512 + 95, 384 + 200); await page.waitForTimeout(300);
    const closed = (await words(page, 'MenuScene')).filter(w => /RACE/.test(w)), field = await page.locator('input[data-sr-search]').count();
    T('L12', 'sign-ins not switched on in Supabase: the window says so, nobody is signed in and no connection is opened; a code that can\'t be one is refused on the spot', !!typo && calm === 0 && !!off && closed.join() === 'LIVE RACE' && field === 0 && rt.joins.length === 0 && !page.asked.includes('/auth/v1/signup') && errors(page).length === 0, JSON.stringify({ typo, off, closed, field, asked: page.asked, errors: errors(page).slice(0, 2) }));
    await page.ctx.close();
    const lone = makeRealtime(), one = await player('host', lone); await raceWindow(one); await typeCode(one, 'BCDFG'); const looking = await reads(one, /^LOOKING FOR THIS ROOM/, 'MenuScene'); await clickWorld(one, 512, 384 + 200); await one.waitForTimeout(400); const sent = lone.broadcasts; await one.waitForTimeout(2200);
    await clickWorld(one, 512, 768 * 0.65); await waitFor(one, () => { const s = window.__game.scene.getScene('GameScene'); return s.scene.isActive() && !!s.currentTrack && s.currentTrack.isPlaying; }, 12000); const alone = await state(one);
    T('L13', 'a room that does not exist: the window looks for it until it is closed; START is an ordinary run after that', !!looking && lone.broadcasts === sent && !alone.race && alone.plays && errors(one).length === 0, JSON.stringify({ looking, sent, after: lone.broadcasts, race: alone.race, plays: alone.plays }));
    await one.ctx.close();
    const off2 = await newPage(); let sockets = 0; await off2.ctx.routeWebSocket(/.*/, (ws) => { sockets++; ws.close(); }); const calls = []; off2.on('request', r => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) calls.push(r.url()); });
    await boot(off2, true); await waitFor(off2, () => window.__game.scene.isActive('MenuScene')); await off2.waitForTimeout(600); const menu = await words(off2, 'MenuScene'); await clickWorld(off2, 1024 - 260, 768 - 120); await off2.waitForTimeout(400); const same = (await words(off2, 'MenuScene')).length === menu.length;
    await clickWorld(off2, 512, 768 * 0.65); await waitFor(off2, () => { const s = window.__game.scene.getScene('GameScene'); return s.scene.isActive() && !!s.currentTrack && s.currentTrack.isPlaying; }, 12000); await installBot(off2); const hits = await hit(off2, 2), run = await state(off2);
    T('L14', 'SUPABASE_CONFIG = null: no LIVE RACE button, nothing leaves the page, and START plays as before', menu.includes('LEADERBOARD') && !menu.includes('LIVE RACE') && same && sockets === 0 && calls.length === 0 && !run.race && run.plays && hits.filter(Boolean).length === 2 && errors(off2).length === 0, JSON.stringify({ button: menu.includes('LIVE RACE'), sockets, calls: calls.slice(0, 3), race: run.race, hits, score: run.score }));
    await off2.ctx.close();
    const told = [];
    for (const offline of ['all', 'project']) {
      const dark = await player('host', makeRealtime(), { offline }); await raceWindow(dark); await clickWorld(dark, 512, 384 - 58); const none = await reads(dark, /^NO CONNECTION$/, 'MenuScene', 20000); await clickWorld(dark, 512 + 95, 384 + 200); await dark.waitForTimeout(300);
      await clickWorld(dark, 512, 768 * 0.65); await waitFor(dark, () => { const s = window.__game.scene.getScene('GameScene'); return s.scene.isActive() && !!s.currentTrack && s.currentTrack.isPlaying; }, 12000); await installBot(dark); const struck = await hit(dark, 2), solo = await state(dark), wrong = errors(dark).filter(e => !/Failed to load resource/.test(e));
      told.push({ gone: offline, ok: !!none && !solo.race && solo.plays && struck.filter(Boolean).length === 2 && wrong.length === 0, none, race: solo.race, plays: solo.plays, struck, score: solo.score, errors: wrong.slice(0, 2) }); await dark.ctx.close();
    }
    T('L15', 'no way to Supabase, whether the player is offline or the project is paused: the window says NO CONNECTION, and START plays as before', told.length === 2 && told.every(t => t.ok), JSON.stringify(told));
  }
}

// ═══════════════════ U. UPLOADS (v2.4): real files through the Dancer Lab ═══
// A GIF by hand, 40 × 30: a red picture, then two patches with see-through pixels (LZW codes without compression).
const tinyGif = () => {
  const bytes = [], u16 = (v) => bytes.push(v & 255, v >> 8), str = (s) => bytes.push(...Buffer.from(s, 'latin1'));
  str('GIF89a'); u16(40); u16(30); bytes.push(0x81, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255);
  bytes.push(0x21, 0xff, 11); str('NETSCAPE2.0'); bytes.push(3, 1, 0, 0, 0);
  const frame = (x, y, w, h, delay, pixel) => {
    bytes.push(0x21, 0xf9, 4, (1 << 2) | 1, delay & 255, delay >> 8, 3, 0, 0x2c); u16(x); u16(y); u16(w); u16(h); bytes.push(0, 2);
    const codes = [4]; let since = 0; for (let i = 0; i < w * h; i++) { if (since === 2) { codes.push(4); since = 0; } codes.push(pixel(i % w)); since++; } codes.push(5);
    let acc = 0, bits = 0; const data = []; for (const c of codes) { acc |= c << bits; bits += 3; while (bits >= 8) { data.push(acc & 255); acc >>= 8; bits -= 8; } } if (bits) data.push(acc & 255);
    for (let i = 0; i < data.length; i += 255) { const part = data.slice(i, i + 255); bytes.push(part.length, ...part); } bytes.push(0);
  };
  frame(0, 0, 40, 30, 20, () => 0); frame(5, 5, 10, 10, 50, (x) => (x < 5 ? 1 : 3)); frame(20, 10, 10, 10, 10, () => 2);
  bytes.push(0x3b); return Buffer.from(bytes);
};
if (want('U')) {
  const page = await newPage({ viewport: { width: 1024, height: 768 } }); await boot(page, true);
  const lab = (fn, arg) => page.evaluate(fn, arg), clip = await recordClip(page);
  const made = await page.evaluate(async () => {
    const png = async (w, h, type, draw) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); draw(c.getContext('2d')); return c.toDataURL(type).split(',')[1]; };
    return { photo: await png(3000, 2000, 'image/jpeg', (g) => { g.fillStyle = '#ff8800'; g.fillRect(0, 0, 3000, 2000); }), dot: await png(60, 90, 'image/png', (g) => { g.fillStyle = '#00ff66'; g.beginPath(); g.arc(30, 45, 28, 0, 7); g.fill(); }), ring: await png(50, 50, 'image/png', (g) => { g.strokeStyle = '#ff00aa'; g.lineWidth = 8; g.strokeRect(8, 8, 34, 34); }), spot: await png(40, 40, 'image/png', (g) => { g.fillStyle = '#3355ff'; g.fillRect(10, 10, 20, 20); }) };
  });
  const file = (name, mimeType, data) => ({ name, mimeType, buffer: Buffer.isBuffer(data) ? data : Buffer.from(data, 'base64') });
  await startScene(page, 'ImageUploadScene');
  await page.locator('input[type=file]').first().setInputFiles([file('party.jpg', 'image/jpeg', made.photo), file('dot.png', 'image/png', made.dot), file('blink.gif', 'image/gif', tinyGif()), file('clip.webm', 'video/webm', clip), file('broken.png', 'image/png', Buffer.from('no picture')), file('notes.txt', 'text/plain', Buffer.from('hello'))]);
  await waitFor(page, () => { const s = window.__game.scene.getScene('ImageUploadScene'); return !s.isProcessingBatch && (window.__game.registry.get('customVideos') || []).length === 1; }, 15000); await page.waitForTimeout(700); await shot(page, '30-lab-uploads');
  const u1 = await lab(() => {
    const g = window.__game, r = g.registry, anims = r.get('customAnimations'), gif = Object.keys(anims)[0], still = r.get('customDancers').filter(k => k !== gif), size = (k) => { const s = g.textures.get(k).getSourceImage(); return s.width + 'x' + s.height; };
    const px = (k, x, y) => { const s = g.textures.get(k).getSourceImage(), c = Object.assign(document.createElement('canvas'), { width: s.width, height: s.height }), ctx = c.getContext('2d'); ctx.drawImage(s, 0, 0); return [...ctx.getImageData(x, y, 1, 1).data].map(v => (v > 127 ? 1 : 0)).join(''); };
    const f = anims[gif].frameKeys, a = g.anims.get(gif + '-anim');
    // the video's card says how long the video is, when the file says (a browser's own recording does not)
    const texts = [], walk = (list) => { for (const o of list) { if (o.type === 'Text') texts.push(o.text); if (o.list) walk(o.list); } }; walk(g.scene.getScene('ImageUploadScene').children.list);
    const secs = r.get('customVideos')[0].duration, told = Number.isFinite(secs) && secs >= 0.5, lengths = texts.filter(x => /^\d+:\d\d$/.test(x));
    const length = { secs: told ? secs : String(secs), shown: lengths.join(), right: told ? lengths.length === 1 && lengths[0] === `${Math.floor(Math.round(secs) / 60)}:${String(Math.round(secs) % 60).padStart(2, '0')}` : lengths.length === 0 };
    return { length, dancers: r.get('customDancers').length, videos: r.get('customVideos').length, sizes: still.map(size), corner: px(still[1], 1, 1), ms: anims[gif].frameData.map(x => x.ms).join(), plays: a && a.frames.map(x => Math.round(a.msPerFrame + x.duration)).join(), pixels: [px(f[0], 7, 7), px(f[1], 7, 7), px(f[1], 12, 7), px(f[2], 7, 7), px(f[2], 25, 15)].join(' '), gif };
  });
  T('U1', 'pictures, GIF and video go in together; a broken picture and a text file stay out; a photo is shrunk, a small picture is not blown up, see-through stays see-through; the video\'s card shows its length when the file tells it', u1.dancers === 3 && u1.videos === 1 && u1.sizes.join() === '1000x667,60x90' && u1.corner === '0000' && u1.length.right, JSON.stringify(u1));
  T('U2', 'a GIF that stores only changes comes out as whole pictures, each with its own time', u1.ms === '200,500,100' && u1.plays === '200,500,100' && u1.pixels === '1001 0101 1001 0101 0011', JSON.stringify([u1.ms, u1.plays, u1.pixels]));
  const rise = await lab(() => { const s = window.__game.scene.getScene('ImageUploadScene'), go = (calm) => { const b = { ...s.bubbles[0], y: 500 }; s._moveBubbles.call({ scale: s.scale, time: s.time, bubbles: [b], registry: { get: (k) => k === 'reducedMotion' && calm } }, 50); return 500 - b.y; }; return { full: go(false), calm: go(true) }; });
  T('U13', 'with REDUCED MOTION the bubbles of the Lab rise at less than half their speed', rise.calm > 0 && rise.calm < rise.full / 2, JSON.stringify(rise));
  const badge = (role, video) => lab(([role, video]) => { const s = window.__game.scene.getScene('ImageUploadScene'), gifs = window.__game.registry.get('customAnimations') || {}, b = s._badges.find(b => b.role === role && (video ? b.value.startsWith('video:') : !!gifs[b.value])), m = b.bg.getWorldTransformMatrix(); return { x: m.tx, y: m.ty, value: b.value }; }, [role, video]);
  const you = await badge('playAs', false), rival = await badge('playAgainst', true); await clickWorld(page, you.x, you.y); await page.waitForTimeout(200); await clickWorld(page, rival.x, rival.y); await page.waitForTimeout(900);
  await boot(page, true); await waitFor(page, () => window.__game.scene.isActive('MenuScene'), 8000); await page.waitForTimeout(700);
  const u3 = await lab((k) => ({ you: window.__game.registry.get('playAs'), rival: window.__game.registry.get('playAgainst'), moves: window.__game.anims.exists(k + '-anim') }), you.value);
  T('U3', 'YOU and RIVAL are chosen by a click, survive a reload, and the GIF moves on the very first menu', u3.you === you.value && u3.rival === rival.value && u3.moves, JSON.stringify(u3));
  await startScene(page, 'GameScene'); await waitFor(page, () => { const s = window.__game.scene.getScene('GameScene'); return (s.enemy.currentImageKey || '').startsWith('vdancer-'); }, 9000); await page.waitForTimeout(300); await shot(page, '31-play-as-gif');
  const u4 = await lab(() => { const s = window.__game.scene.getScene('GameScene'); return { you: s.player.currentImageKey, playing: s.player.sprite.anims.isPlaying, rival: s.enemy.currentImageKey, videos: document.querySelectorAll('video').length }; });
  await lab(() => { window.__game.scene.getScene('GameScene').enemy.takeDamage(9999); }); await page.waitForTimeout(400);
  await startScene(page, 'ImageUploadScene'); await page.waitForTimeout(700);
  const left = await lab(() => document.querySelectorAll('video').length);
  T('U4', 'in the game the GIF plays as you and the video dances as your rival; no video keeps running afterwards', u4.you === you.value && u4.playing && u4.rival === 'vdancer-' + rival.value.slice(6) && u4.videos === 1 && left === 0, JSON.stringify({ ...u4, left }));
  await lab((k) => { window.__game.scene.getScene('ImageUploadScene').removeCustomDancer(k); }, you.value); await page.waitForTimeout(1200);
  const u5 = await lab((k) => { const g = window.__game; return { textures: g.textures.getTextureKeys().filter(x => x.startsWith(k)).length, anim: g.anims.exists(k + '-anim'), you: g.registry.get('playAs'), data: !!g.registry.get('customAnimations')[k] }; }, you.value);
  T('U5', 'deleting a GIF frees its frames, its animation, its data and the YOU choice', u5.textures === 0 && !u5.anim && u5.you === null && !u5.data, JSON.stringify(u5));
  await lab(() => { window.__game.scene.getScene('ImageUploadScene').openPixelArtEditor(); }); await page.waitForTimeout(500);
  const grid = await lab(() => { const e = window.__game.scene.getScene('ImageUploadScene')._editor; return { left: e.left, top: e.top, cell: e.cell }; });
  await page.mouse.click(512 - 110, 700); await page.waitForTimeout(250);
  const empty = await lab(() => { const e = window.__game.scene.getScene('ImageUploadScene')._editor; return { open: !!e, says: e && e.note.text, inside: !!e && e.box.list.includes(e.note) }; });
  await page.mouse.click(1024 - 170, 50); await page.waitForTimeout(300);      // where the page's CLEAR ALL CUSTOM CONTENT button is, behind the window
  const behind = await lab(() => { const s = window.__game.scene.getScene('ImageUploadScene'); return { asked: s.children.list.some(o => o.depth === 25000), open: !!s._editor, things: (s.registry.get('customDancers') || []).length + (s.registry.get('customVideos') || []).length }; });
  const stroke = async (...pts) => { for (const [i, [x, y]] of pts.entries()) { await page.mouse.move(grid.left + (x + 0.5) * grid.cell, grid.top + (y + 0.5) * grid.cell, { steps: i ? 5 : 1 }); if (!i) await page.mouse.down(); await page.waitForTimeout(40); } await page.mouse.up(); await page.waitForTimeout(60); };
  await stroke([20, 10], [30, 10], [30, 20], [20, 20], [20, 10]); await lab(() => { const e = window.__game.scene.getScene('ImageUploadScene')._editor; e.book.addFrame(); e._draw(); }); await stroke([25, 24], [35, 16]); await shot(page, '32-drawing');
  const u6 = await lab(() => { const e = window.__game.scene.getScene('ImageUploadScene')._editor, n = () => e.book.frames.map(f => f.reduce((c, v) => c + (v !== -1), 0)).join(), a = n(); e.book.undo(); const b = n(); e.book.redo(); return { a, b, c: n() }; });
  await page.mouse.click(512 - 110, 700); await page.waitForTimeout(1200);
  const drawn = await lab(() => { const a = window.__game.registry.get('customAnimations'), k = Object.keys(a)[0]; return { n: Object.keys(a).length, frames: k && a[k].frameKeys.length, open: !!window.__game.scene.getScene('ImageUploadScene')._editor }; });
  T('U6', 'drawing: SAVE on an empty page says so inside the window; the page\'s CLEAR ALL button behind the window can not be clicked; a stroke draws, UNDO takes back exactly one, REDO brings it back, two frames are saved as an animation', empty.open && empty.says === 'DRAW SOMETHING FIRST' && empty.inside && behind.things > 0 && !behind.asked && behind.open && u6.a !== u6.b && u6.a === u6.c && drawn.n === 1 && drawn.frames === 2 && !drawn.open, JSON.stringify({ empty, behind, u6, drawn }));
  const tune = (hz) => { const n = 4000, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(90 * Math.sin(2 * Math.PI * hz * i / 8000)); return b; };
  const songNow = () => lab(() => { const r = window.__game.registry, k = r.get('customTracks')[0]?.key, sound = r.get('customAudioData')[k] || ''; return { n: r.get('customTracks').length, key: k, sum: [...sound].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) }; });
  const addSong = async (hz) => { await page.locator('input[type=file]').nth(1).setInputFiles([file('tune.wav', 'audio/wav', tune(hz))]); await page.waitForTimeout(900); const s = await songNow(); return { ...s, stored: await lab((k) => window.__game.trackStored(k), s.key) }; };
  const first = await addSong(300), second = await addSong(700);
  await boot(page, true); await waitFor(page, () => window.__game.scene.isActive('MenuScene'), 8000); const after = await songNow();
  T('U8', 'a song uploaded again under the same name replaces the old file, also after a reload', first.n === 1 && second.n === 1 && first.key === second.key && first.sum !== second.sum && first.stored && second.stored && after.key === second.key && after.sum === second.sum, JSON.stringify({ first, second, after }));
  // U10/U11 — v2.4: a sound file the browser can not read. It used to be reported as added and then never played.
  await startScene(page, 'ImageUploadScene'); await page.waitForTimeout(700);
  const junk = Buffer.from(Array.from({ length: 3000 }, (_, i) => (i * 37 + 11) % 251)), labSays = () => lab(() => (window.__game.scene.getScene('ImageUploadScene').activeFeedbacks || []).map(m => m.text).join(' | '));
  await page.locator('input[type=file]').nth(1).setInputFiles([file('noise.mp3', 'audio/mpeg', junk)]); await page.waitForTimeout(900);
  const refused = { ...(await songNow()), says: await labSays() };
  await page.locator('input[type=file]').nth(1).setInputFiles([file('tune.wav', 'audio/wav', junk)]); await page.waitForTimeout(900);
  const kept = { ...(await songNow()), plays: await lab((k) => window.__game.cache.audio.exists(k), second.key) };
  await page.locator('input[type=file]').first().setInputFiles([file('hiss.ogg', 'audio/ogg', junk)]); await page.waitForTimeout(900);
  const viaAll = { ...(await songNow()), says: await labSays() };
  T('U10', 'a sound file the browser can not read is not added, by either button, and the Lab says why; the song of the same name stays as it was', refused.n === 1 && /noise\.mp3: this browser can not play this file/.test(refused.says) && !/ADDED/.test(refused.says) && kept.n === 1 && kept.key === second.key && kept.sum === second.sum && kept.plays && viaAll.n === 1 && /hiss\.ogg: this browser can not play this file/.test(viaAll.says) && !/ADDED/.test(viaAll.says), JSON.stringify({ refused, kept, viaAll }));
  // one that is already stored (added by an older version): the Lab marks it and keeps it, a run leaves it out
  await lab(() => { const r = window.__game.registry; r.set('customTracks', [...r.get('customTracks'), { key: 'custom-dead', title: 'Dead Air', artist: 'Custom Upload' }]); r.set('customAudioData', { ...r.get('customAudioData'), 'custom-dead': 'data:audio/mpeg;base64,' + btoa('not a song at all, not even nearly one') }); r.set('noFail', true); });
  await startScene(page, 'ImageUploadScene'); await page.waitForTimeout(1100);
  const marked = await lab(() => { const s = window.__game.scene.getScene('ImageUploadScene'), texts = []; const walk = (o) => { if (o.list) o.list.forEach(walk); else if (typeof o.text === 'string') texts.push(o.text); }; walk(s.musicGalleryContainer); return { dead: s._deadSongs.has('custom-dead'), shown: texts.filter(x => /can not play/.test(x)).length, kept: !!window.__game.registry.get('customAudioData')['custom-dead'], tracks: window.__game.registry.get('customTracks').length }; });
  await startScene(page, 'GameScene'); await page.waitForTimeout(1300);
  const u11 = await lab(async (goodKey) => {
    const s = window.__game.scene.getScene('GameScene'), wait = (ms) => new Promise(r => setTimeout(r, ms)), said = [], real = s.showFeedback;
    s.showFeedback = function (text, ...rest) { said.push(text); return real.call(this, text, ...rest); };
    const song = () => !!s.currentTrack && s.currentTrack.isPlaying, until = async (ok) => { for (let i = 0; i < 40 && !ok(); i++) await wait(200); return ok(); };      // on a busy computer the next song takes longer than the 2 s
    const state = { dead: s.deadSongs.has('custom-dead'), waiting: s.decodingAudio.size, listed: s.playlist.some(t => t.key === 'custom-dead'), good: s.playlist.some(t => t.key === goodKey) };
    s.playSpecificTrack({ key: 'custom-dead', title: 'Dead Air', artist: 'x' }); await wait(2000);
    const plays = await until(() => s.currentTrackKey !== 'custom-dead' && song()), moved = { told: said.filter(x => /CAN NOT BE PLAYED/.test(x)).length, plays };
    said.length = 0; s.decodingAudio.add('custom-slow'); s.playSpecificTrack({ key: 'custom-slow', title: 'Slow', artist: 'x' }); await wait(1400);
    const loading = said.filter(x => /LOADING THE SONG/.test(x)).length; s.decodingAudio.delete('custom-slow'); await wait(2400);
    const after = await until(song); s.showFeedback = real;
    return { state, moved, loading, after };
  }, second.key);
  // its file can be read after all (a pack brought it again, or a second try worked): the mark on its card goes
  await startScene(page, 'ImageUploadScene'); await page.waitForTimeout(900);
  const cleared = await lab(async (goodKey) => {
    const s = window.__game.scene.getScene('ImageUploadScene'), r = window.__game.registry, says = () => { const texts = [], walk = (o) => { if (o.list) o.list.forEach(walk); else if (typeof o.text === 'string') texts.push(o.text); }; walk(s.musicGalleryContainer); return texts.filter(x => /can not play/.test(x)).length; };
    const before = says(); r.set('customAudioData', { ...r.get('customAudioData'), 'custom-dead': r.get('customAudioData')[goodKey] });
    await s.restoreCustomAssets(); await new Promise(ok => setTimeout(ok, 900)); return { before, after: says(), marked: s._deadSongs.has('custom-dead'), plays: window.__game.cache.audio.exists('custom-dead') };
  }, second.key);
  await lab(() => { window.__game.cache.audio.remove('custom-dead'); const r = window.__game.registry, data = { ...r.get('customAudioData') }; delete data['custom-dead']; r.set('customTracks', r.get('customTracks').filter(t => t.key !== 'custom-dead')); r.set('customAudioData', data); r.set('noFail', false); });
  T('U11', 'a stored song that can not be read: the Lab marks it and keeps the file; a run leaves it out of the playlist, says so once when it is asked for and plays another; a song still loading is announced once, not twice a second; the mark goes when a second try can read it', marked.dead && marked.shown === 1 && marked.kept && marked.tracks === 2 && u11.state.dead && u11.state.waiting === 0 && !u11.state.listed && u11.state.good && u11.moved.told === 1 && u11.moved.plays && u11.loading === 1 && u11.after && cleared.before === 1 && cleared.after === 0 && !cleared.marked && cleared.plays, JSON.stringify({ cleared, marked, u11 }));
  // U12 — v2.4: all GIFs are one record. When there is no room for it, a small picture added after it is stored all the same, and is not called lost.
  await startScene(page, 'ImageUploadScene'); await lab(async () => { const M = (await import('/MediaLibrary.js')).default, real = M.setKV; M.setKV = async (key, value) => (key === 'customAnimations' ? false : real.call(M, key, value)); window.__setKV = () => { M.setKV = real; }; });
  const addOne = async (f) => {
    const had = await lab(() => (window.__had = window.__game.registry.get('customDancers').slice())); await page.locator('input[type=file]').first().setInputFiles([f]);
    await waitFor(page, () => { const s = window.__game.scene.getScene('ImageUploadScene'); return !s.isProcessingBatch && window.__game.registry.get('customDancers').length > window.__had.length; }); await page.waitForTimeout(500);
    return lab(async (had) => { const g = window.__game, key = g.registry.get('customDancers').find(k => !had.includes(k)); return { key, stored: await g.dancerStored(key), says: (g.scene.getScene('ImageUploadScene').activeFeedbacks || []).map(m => m.text).join(' | ') }; }, had);
  };
  const noRoom = await addOne(file('wink.gif', 'image/gif', tinyGif())), small = await addOne(file('spot.png', 'image/png', made.spot)); await lab(() => window.__setKV());
  await boot(page, true); await waitFor(page, () => window.__game.scene.isActive('MenuScene'), 8000); await lab((keys) => { window.__keys = keys; }, { gif: noRoom.key, small: small.key });
  const back = await waitFor(page, () => !!(window.__game.registry.get('customImageData') || {})[window.__keys.small] && window.__game.textures.exists(window.__keys.small));
  await startScene(page, 'ImageUploadScene'); const gone = await waitFor(page, () => !window.__game.registry.get('customDancers').includes(window.__keys.gif));
  T('U12', 'when the GIFs find no room, the Lab says so about the GIF and not about a small picture added after it; after a reload the picture is there again and the GIF has left no empty entry', !!noRoom.key && !!small.key && noRoom.stored === false && /wink\.gif: here until you close the page/.test(noRoom.says) && small.stored === true && !/spot\.png: here until you close the page/.test(small.says) && back && gone, JSON.stringify({ back, gone, noRoom, small }));
  // U14 — whoever left the Lab while its progress window was up could add nothing more until the page was reloaded: the next upload wrote into the window of that visit, which was gone, and failed.
  // A file is read when the test lets it in, so the test can leave in the middle of an upload however slow the computer is.
  const pics = await lab(() => Array.from({ length: 8 }, (_, i) => { const c = Object.assign(document.createElement('canvas'), { width: 24 + i, height: 24 }), g = c.getContext('2d'); g.fillStyle = `hsl(${i * 45} 90% 50%)`; g.fillRect(4, 4, 14, 14); return c.toDataURL('image/png').split(',')[1]; }));
  const pic = (i) => file(`pic${i}.png`, 'image/png', pics[i]), pick = (button, ...files) => page.locator('input[type=file]').nth(button).setInputFiles(files);
  const hold = () => lab(() => { const s = window.__game.scene.getScene('ImageUploadScene'), waiting = window.__waiting = []; s.readFileAsync = (...a) => new Promise(go => waiting.push(go)).then(() => Object.getPrototypeOf(s).readFileAsync.apply(s, a)); });
  const waits = () => waitFor(page, () => window.__waiting.length > 0, 8000, 20), letIn = async (n) => { for (; n > 0; n--) { await waits(); await lab(() => { window.__waiting.shift()?.(); }); } };
  const free = () => lab(() => { delete window.__game.scene.getScene('ImageUploadScene').readFileAsync; }), dancersAre = async (n) => { await lab((n) => { window.__n = n; }, n); return waitFor(page, () => window.__game.registry.get('customDancers').length >= window.__n, 8000, 20); };
  const through = async () => { await waitFor(page, () => !window.__game.scene.getScene('ImageUploadScene').isProcessingBatch, 8000, 20); await page.waitForTimeout(500); await free(); };
  const labNow = () => lab(() => { const g = window.__game, s = g.scene.getScene('ImageUploadScene'); return { dancers: g.registry.get('customDancers').length, shown: s.labShown.dancers, waiting: (window.__waiting || []).length, windows: s.children.list.filter(o => o.list && o.list.some(t => t.text === 'PROCESSING FILES...')).length, says: (s.activeFeedbacks || []).map(m => m.text).join(' | ') }; });
  const enterLab = async () => { await startScene(page, 'ImageUploadScene'); await page.waitForTimeout(400); };
  const leaveAfter = (method) => lab((method) => new Promise((done) => { const g = window.__game, s = g.scene.getScene('ImageUploadScene'); s[method] = function (...a) { delete s[method]; s[method](...a); setTimeout(() => { g.scene.stop('ImageUploadScene'); g.scene.start('MenuScene'); done(true); }, 0); }; setTimeout(() => done(false), 9000); }), method);
  const had = (await labNow()).dancers;
  await hold(); await pick(0, pic(0)); await waits(); const during = await labNow(); await startScene(page, 'MenuScene'); await letIn(1); await dancersAre(had + 1); await free();
  await enterLab(); const midway = { during: during.windows, ...(await addOne(pic(1))), ...(await labNow()) }, tuneThen = await songNow(), tuneNow = await addSong(420); midway.song = tuneNow.sum !== tuneThen.sum && /TRACK ADDED/.test(await labSays());
  const inTheFade = leaveAfter('hideUploadProgress'); await pick(0, pic(2)); const fade = { left: await inTheFade }; await page.waitForTimeout(500);
  await enterLab(); Object.assign(fade, await addOne(pic(3)), await labNow());
  const inThePause = leaveAfter('showFeedback'); await pick(1, file('noise.mp3', 'audio/mpeg', junk), file('second.wav', 'audio/wav', tune(520))); const pause = { left: await inThePause }; await page.waitForTimeout(1200);
  await enterLab(); Object.assign(pause, await labNow());
  T('U14', 'whoever leaves the Lab during an upload, or while its progress window fades out, can add pictures and songs on the next visit; no window stays behind when the Lab is left between two songs',
    midway.during === 1 && !!midway.key && midway.dancers === had + 2 && midway.song && fade.left && !!fade.key && fade.dancers === had + 4 && /1 PICTURE ADDED/.test(fade.says) && pause.left && pause.windows === 0,
    JSON.stringify({ had, midway, fade, pause }));
  // U15 — whoever was back before the file was in could start an upload beside the old one, which went on: both used one window, and the first to end cleared the busy mark of the other.
  await hold(); await pick(0, pic(4), pic(5), pic(6)); await waits(); await startScene(page, 'MenuScene'); await enterLab();
  await pick(0, pic(7)); await waitFor(page, () => window.__waiting.length > 1, 8000, 20); const back2 = await labNow(); await shot(page, '32b-lab-back-during-an-upload');
  await letIn(1); await dancersAre(had + 5); await page.waitForTimeout(300); const ended = await labNow();      // the old upload's file is in; it must not ask for the next one
  await pick(0, pic(5)); await page.waitForTimeout(300); const busy = await labNow(); await letIn(1); await through(); const both = await labNow();
  await hold(); await pick(1, file('first.wav', 'audio/wav', tune(610)), file('second.wav', 'audio/wav', tune(520))); await waits(); await startScene(page, 'MenuScene'); await enterLab(); await letIn(1);
  const songIn = await waitFor(page, () => window.__game.registry.get('customTracks').some(t => t.title === 'first'), 8000, 20); await page.waitForTimeout(300); const songs = await labNow(); await free();
  T('U15', 'an upload ends with the visit it was started in, after the file it is at: whoever is back before that can add more at once, and the old upload does not go on beside the new one or let a third one in; the same goes for songs',
    back2.waiting === 2 && back2.windows === 1 && !/STILL WORKING/.test(back2.says) && ended.waiting === 1 && ended.dancers === had + 5 && busy.waiting === 1 && busy.windows === 1 && /STILL WORKING ON THE LAST FILES/.test(busy.says) && both.dancers === had + 6 && both.shown === had + 6 && both.windows === 0 && /1 PICTURE ADDED/.test(both.says) && songIn && songs.waiting === 0 && songs.windows === 0,
    JSON.stringify({ had, back: back2, ended, busy, both, songIn, songs }));
  await startScene(page, 'ImageUploadScene'); await lab(async () => { const M = (await import('/MediaLibrary.js')).default; M.putBlob = async () => false; });
  await page.locator('input[type=file]').first().setInputFiles([file('ring.png', 'image/png', made.ring)]); await page.waitForTimeout(700);
  const said = await lab(() => window.__game.scene.getScene('ImageUploadScene').activeFeedbacks.map(m => m.text).join(' | ')), song3 = await addSong(500);
  T('U9', 'when the browser does not store an upload, the game says that it is only here until the page is closed', /ring\.png: here until you close the page/.test(said) && song3.stored === false, JSON.stringify({ said, song3 }));
  const errs = page.log.errors.filter(e => !/Could not add (broken\.png|hiss\.ogg)|Failed to process (noise\.mp3|tune\.wav)|Failed to load resource/.test(e)); T('U7', 'no errors on the way', errs.length === 0, errs.slice(0, 3).join(' | '));
  await page.ctx.close();
}

// ═══════════════════ N. NOTHING IN assets/ (a fresh clone), a frame that fails, every theme and backdrop ═══
if (want('N')) {
  const page = await newPage({ viewport: { width: 1024, height: 768 } }); await page.ctx.route('**/assets/**', r => r.fulfill({ status: 404, body: '' }));
  await boot(page, true); await waitFor(page, () => window.__game.scene.isActive('MenuScene'), 15000); await page.waitForTimeout(1200); await shot(page, '33-menu-without-assets');
  const n1 = await page.evaluate(() => { const g = window.__game, s = g.scene.getScene('MenuScene'), keys = s.show.dancers.map(d => d.key); return { drawn: s.show.dancers.every(d => d.dance), different: new Set(keys).size, song: g.cache.audio.exists('bgm-menu'), click: g.cache.audio.exists('menu-click') }; });
  T('N1', 'without assets/ the menu still has five different (drawn) dancers, a song and a click', n1.drawn && n1.different === 5 && n1.song && n1.click, JSON.stringify(n1));
  await page.evaluate(() => { window.__game.registry.set('noFail', true); });
  await startScene(page, 'GameScene'); await installBot(page); await waitFor(page, () => window.__game.scene.isActive('GameScene'), 20000);
  const hits = await page.evaluate(() => window.__rtBot.hit(3)), n2 = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return { score: s.score, song: s.currentTrackKey, playing: s.sound.sounds.some(x => x.isPlaying && x.duration > 20), dance: s.player.dance }; });
  T('N2', 'and the game can be played: a made-up song plays, notes land, hits score', hits.filter(Boolean).length === 3 && n2.score > 0 && n2.playing && n2.dance, JSON.stringify({ hits, n2 }));
  const n3 = await page.evaluate(async () => { const g = window.__game, s = g.scene.getScene('GameScene'), f = g.loop.frame; g.textures.remove(s.player.sprite.texture.key); await new Promise(r => setTimeout(r, 1500)); return { frames: g.loop.frame - f, active: s.sys.isActive() }; });
  const said = page.log.errors.filter(e => /A frame failed/.test(e)).length;
  T('N3', 'a picture that vanishes while it is on screen costs one frame, not the game (Phaser would stop for good)', n3.frames > 8 && n3.active && said >= 1 && said <= 5, JSON.stringify({ ...n3, said }));
  const real = () => page.log.errors.filter(e => !/Failed to load resource/.test(e)), e0 = real().length, looks = [];   // the 404s are this group's own doing
  for (const [theme, style] of await page.evaluate(async () => { const ids = Object.keys((await import('/ThemeManager.js')).THEMES), styles = (await import('/Backdrop.js')).BACKDROP_STYLES; return ids.map((id, i) => [id, styles[i % styles.length]]); })) {
    await page.evaluate(async ([theme, style]) => { (await import('/ThemeManager.js')).default.set(theme, window.__game.registry); window.__game.registry.set('backdropStyle', style); }, [theme, style]);
    await startScene(page, 'GameScene'); await page.waitForTimeout(350); looks.push(await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return s.backdrop.kind + (s.sys.isActive() ? '' : ' (not running)'); }));
  }
  T('N4', 'every theme and every backdrop starts without an error', new Set(looks).size >= 7 && !looks.some(l => /not running/.test(l)) && real().length === e0, looks.join() + ' ' + real().slice(e0, e0 + 2).join(' | '));
  await page.evaluate(() => { window.__game.registry.set('reducedMotion', true); window.__game.registry.set('particleDensity', 1); }); await startScene(page, 'GameScene'); await page.waitForTimeout(500);
  const n5 = await page.evaluate(async () => {
    const g = window.__game.scene.getScene('GameScene').stage, first = new Map(), moved = new Set(); let rings = 0; const beats = g.beats; g.confetti(512, 300, 30);
    const things = () => [...g.dots.map(d => ['dot', d.bob]), ...g.speakers.map(o => ['speaker', o]), ...['shapes', 'beams', 'sparkles', 'records', 'bits'].flatMap(k => g[k].map(o => [k, o.img])), ...g.bars.map(o => ['bar', o]), ...g.lanes.map(o => ['target', o.target])];
    for (let i = 0; i < 45; i++) {
      if (i % 10 === 3) { g.shockwave(300, 300, 0xffffff); g.flashLane(1); g.bolt(0, 0, 100, 100, 0xffffff); }
      await new Promise(r => setTimeout(r, 35));
      for (const [name, o] of things()) { const now = [o.x, o.y, o.scaleX ?? 1, o.scaleY ?? 1, o.rotation ?? 0].map(v => Math.round(v * 1000)).join(); if (!first.has(o)) first.set(o, now); else if (first.get(o) !== now) moved.add(name); }
      for (const r of g.rings) if (r.t > 0 && r.t < r.dur) { rings++; if (r.from !== r.to) moved.add('ring'); }
      if (g.bolts.length) moved.add('bolt'); if (g.stars.length) moved.add('star');
    }
    return { moved: [...moved], things: first.size, rings, beats: g.beats - beats };
  });
  T('N5', 'REDUCED MOTION: over several beats and hits nothing on the stage moves, turns or grows; it only changes colour and fades', n5.moved.length === 0 && n5.things > 500 && n5.rings > 0 && n5.beats >= 1, JSON.stringify(n5));
  await page.ctx.close();
}

// ═══════════════════ T. THE TOUR (v2.6) ════════════════════
if (want('T')) {
  const page = await newPage({ viewport: { width: 1024, height: 768 } }); await boot(page, true); await waitFor(page, () => window.__game.scene.isActive('MenuScene'), 15000); await page.waitForTimeout(700);
  const on = (key) => page.evaluate((k) => window.__game.scene.isActive(k), key), kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('shuffleRushTour') || 'null')), press = (code) => page.keyboard.press(code);
  const look = () => page.evaluate(async () => { const s = window.__game.scene.getScene('GameScene'), T = (await import('/ThemeManager.js')).default; return { stage: s.tour?.n ?? null, theme: T.currentId, chosen: window.__game.registry.get('themeId') ?? null, backdrop: s.backdrop?.kind, rival: s.enemy?.nameText?.text, health: s.enemy?.maxHealth, board: s.runBoard, line: s.enemyCountText?.text, mine: s.player?.health }; });
  const startStage = async (n) => { await page.evaluate((n) => { const g = window.__game; g.scene.getScenes(true).forEach(s => g.scene.stop(s.scene.key)); g.scene.start('GameScene', { stage: n }); }, n); await waitFor(page, () => window.__game.scene.isActive('GameScene'), 15000); await page.waitForTimeout(900); };
  /** Words that stand (partly) beside the screen. */
  const outside = (key) => page.evaluate((key) => { const bad = [], walk = (list, dx = 0) => { for (const o of list) { if (!o.visible) continue; if (o.type === 'Container') walk(o.list, dx + o.x); else if (o.type === 'Text' && o.text && o.alpha > 0) { const b = o.getBounds(); if (b.left < -1 || b.right > 1025 || b.top < -1 || b.bottom > 769) bad.push(o.text.slice(0, 40)); } } }; walk(window.__game.scene.getScene(key).children.list); return bad; }, key);
  await page.evaluate(async () => { const L = await import('/LeaderboardService.js'), service = L.default || L.Leaderboard, old = service.submitScore; window.__sent = 0; service.submitScore = function (...a) { window.__sent++; return old.apply(this, a); }; });

  await openHall(page); await press('Enter'); await press('KeyT'); await page.waitForTimeout(700); const quiet = await on('MenuScene'); await startScene(page, 'MenuScene'); await press('KeyT'); const byKey = await waitFor(page, () => window.__game.scene.isActive('TourScene'), 5000);
  await startScene(page, 'MenuScene'); await press('Enter'); const byEnter = await waitFor(page, () => window.__game.scene.isActive('GameScene'), 5000), free0 = await look(); await startScene(page, 'MenuScene');
  T('T0', 'on the menu ENTER starts the endless run and T opens the tour, but not behind an open window', quiet && byKey && byEnter && free0.stage === null && free0.board === 'endless', JSON.stringify({ quiet, byKey, byEnter, stage: free0.stage }));
  await clickWorld(page, 512, 768 * 0.65 + 70); await waitFor(page, () => window.__game.scene.isActive('TourScene'), 5000); await page.waitForTimeout(500); await shot(page, '34-tour-map');
  const map = await words(page, 'TourScene'), wide = await outside('TourScene'); await clickWorld(page, 512, 104 + 79); await page.waitForTimeout(700); const stayed = await on('TourScene');
  T('T1', 'the menu\'s TOUR button opens the map: nine stages, the first one open, and a closed one does not start', map.includes('GROOVE STARTER') && map.includes('FINAL RUSH') && map.filter(w => /^CLEAR STAGE \d FIRST$/.test(w)).length === 8 && stayed && !wide.length, JSON.stringify({ stayed, wide }));
  await startScene(page, 'MenuScene'); const box = await page.evaluate(() => { const r = window.__game.canvas.getBoundingClientRect(); return { x: r.left, y: r.top, k: r.width / 1024 }; }); await page.mouse.move(box.x + 192 * box.k, box.y + 183 * box.k); await page.mouse.down(); await press('KeyT'); await waitFor(page, () => window.__game.scene.isActive('TourScene'), 5000); await page.waitForTimeout(500); await page.mouse.up();
  await page.evaluate(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', repeat: true })); }); await page.waitForTimeout(800); const calmMap = await on('TourScene'); await clickWorld(page, 192, 183); const clicked = await waitFor(page, () => window.__game.scene.isActive('GameScene') && window.__game.scene.getScene('GameScene').tour?.n === 1, 5000);
  T('T1b', 'a mouse button or an ESC still held from the page before chooses nothing on the map; a click on stage 1 starts it', calmMap && !!clicked, JSON.stringify({ calmMap, clicked: !!clicked })); await startScene(page, 'TourScene');

  const before = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage))); await press('ArrowLeft'); await press('Enter'); await waitFor(page, () => window.__game.scene.isActive('GameScene'), 8000); await page.waitForTimeout(1200); await shot(page, '35-stage-card');
  const card = await words(page), at = await look(), early = await page.evaluate(async () => { const s = window.__game.scene.getScene('GameScene'); let most = 0, at = null; const t0 = performance.now(); while (performance.now() - t0 < 12000 && at === null) { if (s.beatMarkers.length) at = Math.round(s._runMs()); most = Math.max(most, s.beatMarkers.length); await new Promise(r => setTimeout(r, 20)); } return at; });
  T('T2', 'arrows and ENTER start it: its card, its look, its first rival, and no note before the card is read', card.includes('STAGE 1 OF 9') && card.some(w => /BOSS IS DJ WARM-UP/.test(w)) && at.stage === 1 && at.theme === 'neonRush' && at.backdrop === 'aurora' && at.rival === 'COAT CHECK' && at.health === 200 && early >= 3400, JSON.stringify({ ...at, early }));

  await installBot(page); const played = await page.evaluate(async () => {
    const s = window.__game.scene.getScene('GameScene'), t0 = performance.now(), names = new Set(), seen = { crown: false, up: false, big: 1 }, judged = [];
    const eye = setInterval(() => { names.add(s.enemy?.nameText?.active ? s.enemy.nameText.text : ''); if (s.enemy?.crown) { seen.crown = true; seen.big = s.enemy.big; } if (s.tour.up && s.enemy?.raging) seen.up = true; }, 40);
    while (!s.isDying && performance.now() - t0 < 150000) judged.push(...await window.__rtBot.hit(1)); clearInterval(eye); const atOnce = s._stageEnded ? 'too late to tell' : JSON.parse(localStorage.getItem('shuffleRushTour') || 'null')?.stages[0].stars ?? 0; return { ...seen, atOnce, names: [...names].filter(Boolean), hits: judged.filter(Boolean).length, defeated: s.enemiesDefeated, won: s.tour.won(s.enemiesDefeated), s: Math.round((performance.now() - t0) / 1000) };
  });
  T('T3', 'a whole stage, note by note: three rivals, the last one a boss with a crown who turns it up', played.won && played.defeated === 3 && played.crown && played.big > 1 && played.up && played.names.join() === 'COAT CHECK,PLUS ONE,DJ WARM-UP', JSON.stringify(played));

  await reads(page, /^NEXT STAGE$/, 'GameScene', 6000); await page.waitForTimeout(1900); await shot(page, '36-stage-clear'); const end = await words(page), saved = await kept(), after = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage))), sent = await page.evaluate(() => window.__sent);
  const changed = Object.keys({ ...before, ...after }).filter(k => before[k] !== after[k]).sort();
  T('T4', 'the end: stars and score are kept, and already when the boss falls; the next stage is open, and neither the high score nor any board hears of it', played.atOnce === saved.stages[0].stars && end.includes('STAGE CLEAR!') && end.some(w => /STAGE 2 IS OPEN/.test(w)) && saved.stages[0].stars >= 1 && saved.stages[0].score > 0 && sent === 0 && !changed.some(k => /HighScore|board|scores|replay|ghost/i.test(k)) && !(await outside('GameScene')).length, JSON.stringify({ first: saved.stages[0], atOnce: played.atOnce, sent, changed }));

  await press('Enter'); await until(async () => (await look()).stage === 2, 8000); await page.waitForTimeout(900); const two = await look();
  await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); s.player._hpTo(1); }); const failed = await reads(page, /^STAGE FAILED$/, 'GameScene', 30000); await page.waitForTimeout(1500); await shot(page, '37-stage-failed'); const wayOut = await words(page); await press('Escape'); await waitFor(page, () => window.__game.scene.isActive('TourScene'), 6000); await page.waitForTimeout(400); const home = await page.evaluate(async () => (await import('/ThemeManager.js')).default.currentId);
  T('T5', 'ENTER goes on to stage 2 in its own colours; who loses gets AGAIN and the map, and the player\'s own colours are back', two.stage === 2 && two.theme === 'sunsetDrive' && two.backdrop === 'vector' && two.chosen === at.chosen && !!failed && wayOut.includes('AGAIN') && !wayOut.includes('NEXT STAGE') && home === at.theme && (await kept()).stages[1].stars === 0, JSON.stringify({ two, failed, home }));

  await page.evaluate(() => { localStorage.setItem('shuffleRushTour', JSON.stringify({ v: 1, stages: Array(9).fill({ stars: 3, score: 1000 }) })); }); await startScene(page, 'TourScene'); for (let i = 0; i < 3; i++) await press('ArrowDown'); await press('ArrowRight'); await press('Enter'); await page.waitForTimeout(700); await shot(page, '38-tour-map-full'); const skins = await words(page, 'TourScene'), wideFull = await outside('TourScene');
  await startScene(page, 'GameScene'); const free = await look(), art = await page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return { targets: s.stage.lanes.map(l => l.target.texture.key).join(), note: s.stage.note(0, -99, 0, 0xffffff, 'A', false).list[1].texture.key }; });
  T('T6', 'the stars bring new notes: chosen on the map with the keyboard, they are what falls', skins.some(w => /^[A-Z]+: ON$/.test(w) && w !== 'CLASSIC: ON') && !/circle/.test(art.targets) && /sr-note-(heart|flower|crown)/.test(art.note) && !wideFull.length, JSON.stringify({ on: skins.filter(w => / ON$/.test(w)), art, wideFull }));
  T('T7', 'the endless run after a stage is the endless run: first rival with 100 health, its own words, its own board', free.stage === null && free.health === 100 && free.rival === 'RIVAL 1' && free.board === 'endless' && free.line === 'ENEMIES DEFEATED: 0', JSON.stringify(free));

  const tours = [], e0 = page.log.errors.length; for (let n = 1; n <= 9; n++) { await startStage(n); const x = await look(), bad = await outside('GameScene'); tours.push(`${x.stage}:${x.theme}/${x.backdrop}/${x.rival}/${x.mine}${bad.length ? ' OUTSIDE ' + bad : ''}`); if (n === 5 || n === 9) await shot(page, '39-stage-' + n); }
  T('T8', 'all nine stages start, each with its own theme, and their words stay on the screen', new Set(tours.map(x => x.split(/[:/]/)[1])).size === 9 && !tours.some(x => /OUTSIDE|null|undefined/.test(x)) && tours.every((x, i) => x.endsWith(i === 4 ? '/25' : '/50')) && page.log.errors.length === e0, tours.join(' ') + ' ' + page.log.errors.slice(e0, e0 + 2).join(' | '));

  await page.evaluate(() => { window.__game.registry.set('reducedMotion', true); }); await page.evaluate(() => { const g = window.__game; g.scene.getScenes(true).forEach(s => g.scene.stop(s.scene.key)); g.scene.start('GameScene', { stage: 6 }); });
  const calm = await page.evaluate(async () => { const g = window.__game, xs = new Set(), t0 = performance.now(); while (performance.now() - t0 < 2500) { const s = g.scene.getScene('GameScene'), c = s?.sys?.isActive() && s.children.list.find(o => o.type === 'Container' && o.list.some(t => t.type === 'Text' && t.text === 'SMOKE MACHINE')); if (c) xs.add(Math.round(c.x)); await new Promise(r => setTimeout(r, 25)); } return [...xs]; });
  T('T9', 'REDUCED MOTION: the card of a stage does not slide, it only fades', calm.length === 1 && calm[0] === 0, calm.join());

  await startStage(2); await page.waitForTimeout(600); await press('Equal'); const held = await waitFor(page, () => window.__game.scene.getScene('GameScene').isPaused, 4000), pauseWords = await words(page); await clickWorld(page, 512, 768 * 0.70);
  const onMap = await waitFor(page, () => window.__game.scene.isActive('TourScene'), 6000), own = await page.evaluate(async () => (await import('/ThemeManager.js')).default.currentId); await startStage(1);
  const falls = await until(() => page.evaluate(() => { const s = window.__game.scene.getScene('GameScene'); return !s.isPaused && s.beatMarkers.length > 0; }), 12000);
  T('T10', 'the pause menu of a stage leads back to the map in the player\'s own colours, and the next stage starts unpaused', !!held && pauseWords.includes('TOUR MAP') && !pauseWords.includes('MAIN MENU') && !!onMap && own === at.theme && !!falls && page.log.errors.length === e0, JSON.stringify({ held: !!held, onMap: !!onMap, own, falls: !!falls }));

  // the endless run before it has asked for its ghost and for the chart of its song, and both answers come while a stage is on
  const late = await page.evaluate(async () => {
    const g = window.__game, board = (await import('/LeaderboardService.js')).default, media = (await import('/MediaLibrary.js')).default, { getKV } = media, asked = {}, wait = (ms) => new Promise(r => setTimeout(r, ms));
    const run = async (data) => { g.scene.getScenes(true).forEach(s => g.scene.stop(s.scene.key)); g.scene.start('GameScene', data); await wait(1500); return g.scene.getScene('GameScene'); };
    board.ghost = () => new Promise(r => { asked.ghost = r; }); media.getKV = function (key, ...rest) { return key === 'chart:late' ? new Promise(r => { asked.chart = r; }) : getKV.call(this, key, ...rest); };
    const free = await run(); free.chartMode = 'play'; free.chartRun = null; free._onTrackStarted({ key: 'late', title: 'LATE', artist: '' }); const both = !!asked.ghost && !!asked.chart;
    const s = await run({ stage: 1 }); asked.ghost?.({ advance: () => 500, lead: () => -500, name: 'LATE' }); asked.chart?.(null); await wait(300);
    delete board.ghost; media.getKV = getKV; return { both, stage: s.tour?.n, board: s.runBoard, chart: s.chartRun, ghost: !!(s.ghost || s.ghostText) };
  });
  T('T11', 'a ghost and a chart that the endless run before it had asked for come too late for a stage', late.both && late.stage === 1 && late.board === 'tour:1' && late.chart === null && !late.ghost, JSON.stringify(late)); await page.ctx.close();
}

// ═══════════════════ W. THE WHOLE TOUR, only when asked for (ONLY=W) ════════════════════
if (ONLY?.has('W')) {
  const page = await newPage({ viewport: { width: 1024, height: 768 } }); await boot(page, true); await waitFor(page, () => window.__game.scene.isActive('MenuScene'), 15000); await page.waitForTimeout(700); await installBot(page);
  await page.keyboard.press('KeyT'); await waitFor(page, () => window.__game.scene.isActive('TourScene'), 5000); await page.waitForTimeout(700); await page.keyboard.press('Enter');
  const rows = []; let card = [], cleared = 0;
  for (let n = 1; n <= 9 && cleared === n - 1; n++) {
    if (!await until(() => page.evaluate((n) => { const g = window.__game, s = g.scene.getScene('GameScene'); return g.scene.isActive('GameScene') && s.tour?.n === n && !s.isDying; }, n), 12000)) { rows.push(n + ': did not start'); break; }
    const played = await page.evaluate(async () => {
      const s = window.__game.scene.getScene('GameScene'), t0 = performance.now(), sleep = (ms) => new Promise(r => setTimeout(r, ms)); let notes = 0, stars = 0, low = s.player.health;
      while (!s.isDying && performance.now() - t0 < 240000) {
        if (s.powerups.stars.size) { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter', bubbles: true })); stars++; await sleep(20); }
        if (++notes % 12) await window.__rtBot.hit(1); else { const { misses } = s.tour, t1 = performance.now(); while (!s.isDying && s.tour.misses === misses && performance.now() - t1 < 5000) await sleep(10); }      // one in twelve goes by
        low = Math.min(low, s.player.health);
      }
      return { s: Math.round((performance.now() - t0) / 1000), hits: s.tour.hits, misses: s.tour.misses, low, stars, up: s.tour.up };
    });
    await reads(page, /^AGAIN$/, 'GameScene', 9000); await page.waitForTimeout(2000); card = await words(page); await shot(page, '40-tour-end-' + n);
    const kept = await page.evaluate((n) => JSON.parse(localStorage.getItem('shuffleRushTour') || 'null')?.stages[n - 1], n); if (card.includes('STAGE CLEAR!') && kept?.stars >= 1 && played.up) cleared = n;
    rows.push(`${n}: ${cleared === n ? kept.stars + ' stars' : 'LOST'}, ${played.s} s, ${played.hits} hits, ${played.misses} misses, health down to ${played.low}, ${played.stars} power-ups`); console.log('      ' + rows.at(-1));
    if (n < 9) await page.keyboard.press('Enter');
  }
  T('W1', 'a script plays the tour from the map to the last boss and lets one note in twelve go by: all nine stages can be cleared one after the other, every boss turns it up, and the last card says so', cleared === 9 && card.some(w => /^THE WHOLE TOUR IS CLEARED/.test(w)) && page.log.errors.length === 0, rows.join(' | ') + ' ' + page.log.errors.slice(0, 2).join(' | ')); await page.ctx.close();
}

await browser.close(); await browserGL.close(); server.close();
const passed = results.filter(r => r.ok === true).length, skipped = results.filter(r => r.ok === null).length, total = results.length - skipped;
const md = [`# Shuffle Rush v2.6 — real-browser runtime test (headless Chromium, Phaser 3.70 vendored, placeholder assets)`, '', `**${passed}/${total} PASS** (${skipped} skipped for environment reasons — listed below)`, '', 'Groups A/B ran on WebGL (SwiftShader, the real look, slow); groups C–G ran on Phaser\'s Canvas renderer (`?forceCanvas=1`, test shim only — the game ships with `Phaser.AUTO`). Group G = the v2.2 additions; group H = v2.3 (score check on real play, kill guard, calibration, charts). G10 runs the real supabase-js client against the REAL submit-score handler, with the Supabase gateway, Auth and PostgREST faked by request interception. Group L (v2.5) races two pages against each other: the real supabase-js client, and a small WebSocket server in place of Supabase Realtime.', '', '| id | check | result | evidence |', '|---|---|---|---|', ...results.map(r => `| ${r.id} | ${r.name} | ${r.ok === null ? 'SKIP' : r.ok ? 'PASS' : 'FAIL'} | ${r.evidence.slice(0, 300).replace(/\|/g, '/')} |`), '', `Screenshots: ${fs.readdirSync(OUT).filter(f => f.endsWith('.png')).join(', ')}`];
fs.writeFileSync(path.join(OUT, 'RUNTIME_REPORT.md'), md.join('\n'));
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
console.log(`\n${passed}/${total} PASS, ${skipped} skipped → ${OUT}/RUNTIME_REPORT.md`);
process.exit(total && passed === total ? 0 : 1);
