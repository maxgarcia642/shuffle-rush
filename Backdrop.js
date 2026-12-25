import Phaser from 'phaser';
import ThemeManager from './ThemeManager.js';
import { bake, ensureStageArt, mix, rgb, SHAPE_COUNT } from './StageArt.js';
import { liteShow } from './Quality.js';

/**
 * Backdrop (v2.4) — what moves behind the stage, in the colours of the theme.
 *
 *   aurora — soft lights drifting across the sky
 *   vector — rings and shapes, slowly turning
 *   metro  — diagonal stripes sliding by
 *   flow   — the sky fades from colour to colour, the way granim.js does it (sarcadass, MIT)
 *   net    — drifting points, joined by a line where two come close: the NET effect of Vanta
 *            (© 2020 Teng Bao, MIT) without three.js
 *   grid   — a neon floor running towards you under a striped sun
 *   off    — only the sky
 *
 * One update moves everything (each blob used to have tweens of its own), and a beat lights up one part.
 */
export const BACKDROP_STYLES = ['aurora', 'vector', 'metro', 'flow', 'net', 'grid', 'off'];
const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a), css = (c, a = 1) => `rgba(${rgb(c).map(Math.round).join(',')},${a})`;
const smooth = (k) => k * k * (3 - 2 * k);

/** Each one makes its pictures and returns { parts, tick(seconds, dt, land) }. land: 1 on a beat, falling to 0. */
const STYLES = {
  aurora({ w, h, dens, neon, light }) {
    const parts = Array.from({ length: Math.round(8 * dens) }, (_, i) => ({ x: rnd(0.1, 0.9) * w, y: rnd(0.1, 0.9) * h, size: rnd(1.9, 3.4), px: rnd(0, TAU), py: rnd(0, TAU), vx: rnd(0.12, 0.26), vy: rnd(0.1, 0.22), hit: 0, img: light('sr-glow', neon(i)) }));
    return { parts, tick(s) { for (const p of parts) p.img.setPosition(p.x + Math.sin(s * p.vx + p.px) * w * 0.28, p.y + Math.sin(s * p.vy + p.py) * h * 0.28).setScale(p.size * (1 + 0.16 * Math.sin(s * p.vy * 1.7 + p.px) + 0.12 * p.hit)).setAlpha(0.24 + 0.26 * p.hit); } };
  },
  vector({ w, h, dens, neon, light }) {
    const parts = Array.from({ length: Math.round(9 * dens) }, (_, i) => ({ x: rnd(0, w), y: rnd(0, h), size: i % 2 ? rnd(1.1, 2.4) : rnd(0.35, 0.95), px: rnd(0, TAU), py: rnd(0, TAU), v: rnd(0.08, 0.16), turn: (i % 4 < 2 ? 1 : -1) * rnd(0.1, 0.25), hit: 0, img: light(i % 2 ? 'sr-shape-' + (i % SHAPE_COUNT) : 'sr-ring', neon(i)) }));
    return { parts, tick(s) { for (const p of parts) p.img.setPosition(p.x + Math.sin(s * p.v + p.px) * w * 0.2, p.y + Math.sin(s * p.v * 0.8 + p.py) * h * 0.2).setRotation(s * p.turn).setScale(p.size * (1 + 0.1 * p.hit)).setAlpha(0.2 + 0.4 * p.hit); } };
  },
  metro({ scene, w, h, neon, keep, lite }) {
    const step = lite ? 320 : 160, count = Math.ceil((w + h) / step) + 3;
    const parts = Array.from({ length: count }, (_, i) => ({ i, hit: 0, img: keep(scene.add.rectangle(0, h / 2, 92, h * 2.2, neon(i), 1).setAngle(-28).setBlendMode(Phaser.BlendModes.ADD)) }));
    return { parts, tick(s) { const run = count * step; for (const p of parts) p.img.setX(((p.i * step + s * 27) % run) - h * 0.7).setAlpha(0.07 + 0.16 * p.hit); } };
  },
  flow({ scene, w, h, t, keep }) {
    if (!scene.textures.exists('sr-flow')) scene.textures.createCanvas('sr-flow', 48, 36);
    const texture = scene.textures.get('sr-flow'), parts = [{ hit: 0, img: keep(scene.add.image(w / 2, h / 2, 'sr-flow').setDisplaySize(w, h)) }], deep = t.neon.map(c => mix(t.bgBottom, c, 0.5)), HOLD = 2.4, FADE = 2.6;
    let drawn = 0;
    return { parts, tick(s, dt, land) {
      if ((drawn -= dt) > 0) return; drawn = 1 / 20;                     // so soft that 20 pictures a second are plenty
      const at = s / (HOLD + FADE), i = Math.floor(at), k = smooth(Math.max(0, (at % 1 * (HOLD + FADE) - HOLD) / FADE)), now = (o) => mix(deep[(i + o) % deep.length], deep[(i + o + 1) % deep.length], k);
      const ctx = texture.getContext(), g = ctx.createLinearGradient(24 - 24 * Math.cos(s * 0.12), 0, 24 + 24 * Math.cos(s * 0.12), 36);
      g.addColorStop(0, css(mix(now(0), 0xffffff, 0.1 * land))); g.addColorStop(0.55, css(mix(t.bgTop, now(1), 0.45))); g.addColorStop(1, css(mix(t.bgBottom, now(2), 0.3)));
      ctx.fillStyle = g; ctx.fillRect(0, 0, 48, 36); texture.refresh();
    } };
  },
  net({ scene, w, h, dens, neon, t, light, keep }) {
    const lines = keep(scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD)), far = 175;
    const parts = Array.from({ length: Math.round(38 * Math.min(1.25, dens)) }, (_, i) => ({ x: rnd(0, w), y: rnd(0, h), vx: rnd(-22, 22), vy: rnd(-22, 22), hit: 0, img: light('sr-disc', neon(i)) }));
    return { parts, tick(s, dt, land) {
      lines.clear();
      for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; if (p.x < -20) p.x = w + 20; else if (p.x > w + 20) p.x = -20; if (p.y < -20) p.y = h + 20; else if (p.y > h + 20) p.y = -20; p.img.setPosition(p.x, p.y).setScale(0.2 + 0.1 * land + 0.35 * p.hit).setAlpha(0.6 + 0.4 * p.hit); }
      for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) {
        const p = parts[a], q = parts[b], d = Math.hypot(p.x - q.x, p.y - q.y); if (d > far) continue;
        lines.lineStyle(1.5 + Math.max(p.hit, q.hit) * 2, t.beam, Math.min(1, (1 - d / far) * 2) * (0.24 + 0.3 * Math.max(p.hit, q.hit, land * 0.5))).lineBetween(p.x, p.y, q.x, q.y);
      }
    } };
  },
  grid({ scene, w, h, t, light, keep }) {
    const sky = h * 0.4, sunKey = 'sr-sun-' + ThemeManager.currentId;
    if (!scene.textures.exists(sunKey)) bake(scene, sunKey, 256, 256, (ctx) => {
      const g = ctx.createLinearGradient(0, 20, 0, 236); g.addColorStop(0, css(t.neon[2] ?? t.beam)); g.addColorStop(1, css(t.glow)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(128, 128, 108, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 6; i++) ctx.fillRect(0, 132 + i * 17, 256, 3 + i * 1.8);
    });
    const halo = light('sr-glow', t.glow), sun = keep(scene.add.image(w / 2, sky - 40, sunKey)), floor = keep(scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD)), parts = [{ hit: 0, img: sun }];
    return { parts, tick(s, dt, land) {
      halo.setPosition(w / 2, sky - 40).setScale(2.4 + 0.25 * land).setAlpha(0.35 + 0.2 * land); sun.setScale(1.25 + 0.04 * land).setAlpha(0.75);
      floor.clear().fillStyle(t.bgBottom, 1).fillRect(0, sky + 62, w, 0.1);
      for (let i = 0; i < 13; i++) { const z = (i + 1 - (s * 1.1) % 1) / 13, y = sky + 62 + (h - sky - 62) * (0.075 / (z + 0.075)) ** 1.25; if (y < h) floor.lineStyle(1 + 2.4 * (1 - z), t.beam, (0.16 + 0.3 * (1 - z)) * (1 + 0.7 * land)).lineBetween(0, y, w, y); }
      for (let i = -11; i <= 11; i++) floor.lineStyle(1.5, t.glow, 0.26 + 0.14 * land).lineBetween(w / 2 + i * 26, sky + 62, w / 2 + i * 190, h);
    } };
  }
};

const Backdrop = {
  /** → { kind, onBeat(), destroy() }. Everything sits at depth -95 / -90, behind the stage and its effects. */
  create(scene, style) {
    ensureStageArt(scene);
    const t = ThemeManager.current, kind = BACKDROP_STYLES.includes(style) ? style : 'aurora', { width: w, height: h } = scene.scale, objs = [];
    const density = Number(scene.registry?.get('particleDensity')), calm = scene.registry?.get('reducedMotion') === true;
    const keep = (o, depth = -90) => { objs.push(o.setDepth(depth)); return o; };
    const sky = keep(scene.add.graphics(), -95); sky.fillGradientStyle(t.bgTop, t.bgTop, t.bgBottom, t.bgBottom, 1, 1, 1, 1); sky.fillRect(0, 0, w, h);
    const lite = liteShow(scene), dens = Number.isFinite(density) ? Math.max(0.5, density) : 1;
    const show = STYLES[kind] ? STYLES[kind]({ scene, t, w, h, keep, lite, dens: lite ? Math.min(0.4, dens) : dens, neon: (i) => t.neon[i % t.neon.length], light: (key, colour) => keep(scene.add.image(0, 0, key).setTint(colour).setBlendMode(Phaser.BlendModes.ADD)) }) : null;
    let s = rnd(0, 60), land = 0;
    const update = (time, delta) => {
      if (!show || scene.isPaused) return;
      const dt = Math.min(0.1, delta / 1000); s += dt * (calm ? 0.35 : 1); land = Math.max(0, land - dt * 3.2);
      for (const p of show.parts) if (p.hit > 0) p.hit = Math.max(0, p.hit - dt * 2.6);
      show.tick(s, dt * (calm ? 0.35 : 1), land);
    };
    update(0, 0); scene.events.on('update', update);
    return {
      kind,
      onBeat() { if (!show || !show.parts.length) return; land = calm ? 0.25 : 1; show.parts[Math.floor(Math.random() * show.parts.length)].hit = calm ? 0.25 : 1; },
      destroy() { scene.events.off('update', update); for (const o of objs) try { o.destroy(); } catch (e) { /* the scene took it down already */ } objs.length = 0; }
    };
  }
};
export default Backdrop;
