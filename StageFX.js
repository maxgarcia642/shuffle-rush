import Phaser from 'phaser';
import ThemeManager from './ThemeManager.js';
import { ensureStageArt, inColour, keyTexture, rgb, hex, mix, SPEAKER_RINGS, RING_RADIUS, SHAPE_COUNT, bakeNotes, NOTE_RADIUS } from './StageArt.js';
import { NoteSkin } from './Tour.js';
import { lightning } from './Lightning.js';
import { liteShow } from './Quality.js';

/**
 * StageFX (v2.4) — everything behind and under the dancers: halftone dots, speaker rings, drifting
 * shapes, light beams, sparkles, equalizer, lanes. It replaces some 600 separate shapes and 300 tweens
 * in GameScene with pictures (StageArt.js) that ONE function moves, update(). It all follows the beat
 * of the song, and the equalizer shows the sound that is really playing.
 *
 * PARTICLES in Settings: FULL = everything · LOW = wider dots, half the sparkles · OFF = still dots, no
 * sparkles, no rings on the beat.
 * REDUCED MOTION (calm): colours and gentle fades only — whatever stands on the stage stays where it is, at
 * its size. Only the notes move, since they are the game.
 */
const EQ_BARS = 20;
/** Colours change on the beat, but never faster than this: three changes a second at most (WCAG 2.3.1). */
export const MIN_COLOUR_S = 0.34;
/** How much of its light a lane shows when it may not flash: under a tenth of full brightness for any colour. */
export const DIM_LANE = 0.08;
export const LIT_LANE = 0.5;
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** 20 loudness values (0..1), bass first, from the bytes of an AnalyserNode. */
export function bandLevels(bytes, sampleRate, bands = EQ_BARS, low = 45, high = 13000) {
  const perBin = sampleRate / 2 / bytes.length, out = [];
  for (let i = 0; i < bands; i++) {
    const a = low * (high / low) ** (i / bands), b = low * (high / low) ** ((i + 1) / bands);
    const from = Math.min(bytes.length - 1, Math.round(a / perBin)), to = Math.min(bytes.length, Math.max(from + 1, Math.round(b / perBin)));
    let most = 0; for (let k = from; k < to; k++) most = Math.max(most, bytes[k]);
    out.push(Math.min(1, Math.max(0, most / 255 - 0.25) / 0.75 * (0.85 + 0.45 * i / bands)));   // high notes carry less energy
  }
  return out;
}

export default class StageFX {
  constructor(scene) {
    const { width, height } = scene.scale, d = Number(scene.registry.get('particleDensity'));
    Object.assign(this, { scene, w: width, h: height, cx: width / 2, cy: height / 2, density: Number.isFinite(d) ? d : 1 });
    this.calm = scene.registry.get('reducedMotion') === true;
    this.time = 0; this.sinceBeat = 9; this.sinceStep = 9; this.sinceColour = 9; this.beats = 0; this.pulses = 0; this.colour = 0; this.lanes = [];
    ensureStageArt(scene); this.notes = NoteSkin.get().shapes; bakeNotes(scene, this.notes);      // v2.6: the notes the player has chosen
    this._dots(); this._speakers(); this._shapes(); this._light(); this._sparkles(); this._rings(); this._equalizer(); this._frame();
    this.recolour(true);
    if (liteShow(scene)) this.goLite();
  }
  /** Fewer big lights, for a device that can't keep up (see Quality.js). Notes, lanes, dots, bars and rings stay. */
  goLite() {
    if (this.lite) return; this.lite = true;
    for (const o of [this.centre, this.wash, this.sweep.img, ...this.beams.map(b => b.img), ...this.speakers.filter((r, i) => i % 3)]) o.destroy();
    this.beams = []; this.speakers = this.speakers.filter((r, i) => i % 3 === 0);
  }

  _img(key, x, y, depth, { scale = 1, alpha = 1, add = true, origin = null } = {}) {
    const img = this.scene.add.image(x, y, key).setDepth(depth).setScale(scale).setAlpha(alpha);
    if (add) img.setBlendMode(Phaser.BlendModes.ADD);
    if (origin) img.setOrigin(origin[0], origin[1]);
    return img;
  }

  // ── the pieces ──────────────────────────────────────────────────────────────────────
  /** Halftone grid: a sound wave runs through it from the middle on every beat. */
  _dots() {
    const s = this.scene, t = ThemeManager.current, colour = mix(t.bgTop, t.glow, 0.45);
    this.dots = []; s.halftoneDots = this.dots; s.halftoneGraphics = null;
    if (this.density <= 0) {                                  // one repeated picture, nothing moves
      if (!s.textures.exists('sr-dot-tile')) { const c = s.textures.createCanvas('sr-dot-tile', 40, 40), g = c.getContext(); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(20, 20, 2.5, 0, TAU); g.fill(); c.refresh(); }
      s.halftoneGraphics = s.add.tileSprite(this.cx, this.cy, this.w, this.h, inColour(s, 'sr-dot-tile', colour)).setDepth(-90).setTint(colour).setAlpha(0.35);
      return;
    }
    const gap = this.density >= 1 ? 40 : 56, field = s.add.blitter(0, 0, inColour(s, 'sr-dot', colour)).setDepth(-90).setBlendMode(Phaser.BlendModes.ADD);
    for (let x = 0; x < this.w + gap; x += gap) for (let y = 0; y < this.h + gap; y += gap) {
      const bob = field.create(x - 4, y - 4), far = Math.hypot(x - this.cx, y - this.cy) || 1;
      bob.tint = colour;
      this.dots.push({ bob, x: x - 4, y: y - 4, far, ux: (x - this.cx) / far, uy: (y - this.cy) / far, phase: rnd(0, TAU), speed: rnd(1.2, 2) });
    }
  }
  _speakers() { this.speakers = SPEAKER_RINGS.map((r, i) => this._img('sr-speaker-' + i, this.cx, this.cy, -50 + i, { scale: 2, alpha: 0.6 })); }
  /** Triangles, crosses, arrows and targets that drift, and sometimes jump on the beat. */
  _shapes() {
    this.shapes = Array.from({ length: 15 }, () => {
      const img = this._img('sr-shape-' + Math.floor(rnd(0, SHAPE_COUNT)), 0, 0, -40, { alpha: 0.75 });
      img.setTint(pick(this.scene.neonColors));
      return { img, x: rnd(0, this.w), y: rnd(0, this.h), ax: rnd(-100, 100), ay: rnd(-100, 100), turn: rnd(-2, 2), speed: rnd(0.5, 1), phase: rnd(0, TAU), age: 9 };
    });
  }
  _light() {
    this.centre = this._img('sr-glow', this.cx, this.cy, -10, { scale: 3.4, alpha: 0.2 });
    this.wash = this._img('sr-glow', this.cx, this.cy, -2, { scale: 6.4, alpha: 0.25 });
    this.glow = rgb(this.scene.neonColors[0]); this.glowTo = this.glow;
    this.beams = Array.from({ length: 10 }, (_, i) => {
      const img = this._img('sr-beam', this.cx, this.cy, -1, { scale: Math.max(this.w, this.h) / 512, alpha: 0.13, origin: [0, 0.5] });
      return { img, angle: TAU / 10 * i, turn: TAU / (20 + 1.5 * i) };
    });
    this.sweep = { img: this._img('sr-lane', 0, 0, -1, { alpha: 0 }).setDisplaySize(90, this.h * 1.6), t: 0 };
    this._img('sr-vignette', this.cx, this.cy, -0.5, { add: false }).setDisplaySize(this.w + 24, this.h + 24);
    this.sparks = this.scene.add.graphics().setDepth(90).setBlendMode(Phaser.BlendModes.ADD); this.bolts = []; this.bits = [];
  }
  _sparkles() {
    const n = this.density <= 0 ? 0 : this.density >= 1 ? 50 : 25, s = this.scene;
    this.sparkles = Array.from({ length: n }, () => {
      const img = this._img('sr-disc', 0, 0, -1).setTint(pick(s.neonColors));
      return { img, x: rnd(0, this.w), y: rnd(0, this.h), ax: rnd(-40, 40), ay: rnd(-70, 70), size: rnd(4, 10) / 32, speed: rnd(0.6, 1), twinkle: rnd(1.6, 3.1), phase: rnd(0, TAU) };
    });
    this.records = Array.from({ length: n ? n / 5 : 0 }, () => {
      const img = this._img('beat-circle', 0, 0, -1).setTint(pick([ThemeManager.current.glow, ThemeManager.current.beam]));
      return { img, x: rnd(50, this.w - 50), y: rnd(50, this.h - 50), ax: rnd(-50, 50), ay: rnd(-80, 80), size: rnd(24, 56) / img.width, alpha: rnd(0.1, 0.25), speed: rnd(0.4, 0.62), turn: TAU / rnd(10, 18), phase: rnd(0, TAU) };
    });
    this.stars = Array.from({ length: n && !this.calm ? (n >= 50 ? 8 : 4) : 0 }, () => ({ img: this._img('sr-streak', 0, 0, -1, { alpha: 0, origin: [1, 0.5] }), wait: rnd(0, 3), t: 0, dur: 1 }));
  }
  /** Rings that grow and fade, used again and again: the pulse on every beat, and one for each hit. */
  _rings() { this.rings = Array.from({ length: 18 }, () => ({ img: this._img('sr-ring', 0, 0, -1).setVisible(false), t: 1, dur: 1 })); }
  ring(x, y, { from = 0, to = 400, ms = 800, colour = 0xffffff, alpha = 0.7, wait = 0, depth = -1 } = {}) {
    const r = this.rings.reduce((a, b) => (b.t / b.dur > a.t / a.dur ? b : a));       // the one closest to done
    if (this.calm) from = to = from + (to - from) * 0.45;                             // shows up at one size, and fades
    Object.assign(r, { t: -wait / 1000, dur: ms / 1000, from, to, alpha });
    r.img.setPosition(x, y).setTint(colour).setDepth(depth).setVisible(false);
  }
  shockwave(x, y, colour) {
    this.ring(x, y, { from: 10, to: 300, ms: 400, alpha: 1, colour, depth: 100 });
    this.ring(x, y, { from: 6, to: 170, ms: 260, alpha: 0.8, colour: 0xffffff, depth: 100 });
  }
  /** Fever: a hit sends a bolt from its lane into the rival. */
  bolt(x1, y1, x2, y2, colour) {
    if (this.calm) return;
    this.bolts.push({ t: 0, colour, lines: lightning({ x: x1, y: y1 }, { x: x2, y: y2 }, { splits: 5, jitter: 46 }) });
    if (this.bolts.length > 3) this.bolts.shift();
  }
  /** A new record. */
  confetti(x, y, n = 90) {
    const s = this.scene, colours = [0xff0066, 0x00ffff, 0xffff00, 0xff00ff, 0x00ff00, 0xff9900];
    for (let i = 0; i < (this.calm ? n / 3 : n); i++) {
      const a = rnd(0, TAU), v = this.calm ? 0 : rnd(200, 620);
      const at = this.calm ? [rnd(0, this.w), rnd(this.h * 0.1, this.h * 0.7)] : [x + rnd(-160, 160), y];
      this.bits.push({ img: s.add.rectangle(at[0], at[1], rnd(8, 15), rnd(6, 12), pick(colours)).setDepth(1100), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - 160, spin: rnd(-9, 9), sway: rnd(0, TAU), t: 0, life: rnd(2.4, 3.4) });
    }
  }
  _moveBits(dt) {
    this.bits = this.bits.filter(b => {
      b.t += dt; if (b.t >= b.life) { b.img.destroy(); return false; }
      if (this.calm) { b.img.alpha = Math.min(1, b.t * 3, (b.life - b.t) * 2); return true; }
      b.vx *= 1 - 1.4 * dt; b.vy = Math.min(260, b.vy + 520 * dt);                                    // paper: soon falls at a steady speed
      b.img.x += (b.vx + 40 * Math.sin(b.t * 5 + b.sway)) * dt; b.img.y += b.vy * dt; b.img.rotation += b.spin * dt;
      b.img.scaleY = Math.cos(b.t * 7 + b.sway); b.img.alpha = Math.min(1, (b.life - b.t) * 2);
      return true;
    });
  }
  _equalizer() {
    const bw = this.w / EQ_BARS, plain = ThemeManager.currentId === 'neonRush';
    this.bars = Array.from({ length: EQ_BARS }, (_, i) => {
      const bar = this.scene.add.rectangle(i * bw + bw / 2, this.h, bw * 0.8, 100, plain ? 0xffffff : ThemeManager.current.beam, 0.15).setOrigin(0.5, 1).setBlendMode(Phaser.BlendModes.ADD).setDepth(-0.4);
      bar.level = 0; bar.scaleY = 0.25; return bar;
    });
    this.scene.equalizerBars = this.bars; this._painted = -1;
  }
  _frame() {
    const { w, h } = this, bar = (x, y, bw, bh) => this.scene.add.rectangle(x, y, bw, bh, 0xffffff, 0.5).setBlendMode(Phaser.BlendModes.ADD).setDepth(999);
    this.edges = [bar(w / 2, 0, w, 10), bar(w / 2, h, w, 10), bar(0, h / 2, 10, h), bar(w, h / 2, 10, h)];
  }

  /** The lanes the notes fall down: a dark strip each, so notes stand out from the show behind them. */
  buildLanes(laneConfig, topY, targetY) {
    const s = this.scene, len = targetY - topY + 90, y = topY + len / 2 - 20;
    this.lanes = laneConfig.map((lane, i) => {
      const shape = this.notes[i % this.notes.length];
      s.add.image(lane.x, y, 'sr-lane').setDisplaySize(104, len).setTint(0x000000).setAlpha(0.6).setDepth(2);
      const light = this._img('sr-lane', lane.x, y, 2.1, { alpha: 0.12 }).setDisplaySize(104, len).setTint(lane.color);
      for (const side of [-52, 52]) this._img('sr-lane', lane.x + side, y, 2.2, { alpha: 0.5 }).setDisplaySize(2, len).setTint(lane.color);
      const target = this._img('sr-target-' + shape, lane.x, targetY, 3).setTint(lane.color);
      target.strokeColor = lane.color;
      return { light, target, colour: lane.color, shown: lane.color, flash: 0, pop: 0, bright: false };
    });
    return this.lanes.map(l => l.target);
  }
  /**
   * Light up a lane: its own colour for a hit, red for a miss. A lane fully lit is a flash like the
   * camera's and shares its budget (SafetyFX): together never more than three in a second, of which
   * the lanes take two. Past that, and with REDUCED MOTION, the lane still answers, but only a little
   * (DIM_LANE), which is no flash. The target under the lane pops every time.
   */
  flashLane(i, miss = false) {
    const l = this.lanes[i]; if (!l) return;
    const limiter = this.scene.safetyFX && this.scene.safetyFX.limiter, bright = !this.calm && (!limiter || limiter.allow(1)), colour = miss ? 0xff3355 : l.colour;
    l.pop = 1;
    // It may not flash, and the lane is still bright: in the same colour it fades on in its own time. For
    // another colour it goes dim first: a lane that turns red while it is bright would be one more flash.
    if (!bright && l.bright && l.flash > 0 && l.shown === colour) return;
    l.flash = 1; l.bright = bright; l.shown = colour; l.light.setTint(colour);
  }

  /** A falling note: colour, shine, letter. → a container that GameScene moves. */
  note(x, y, laneIdx, colour, key, fever) {
    const s = this.scene, shape = this.notes[laneIdx % this.notes.length], k = (fever ? 48 : 40) / NOTE_RADIUS;
    const part = (key) => s.add.image(0, 0, key).setScale(k);
    const halo = s.add.image(0, 0, 'sr-glow').setScale(k * 0.66).setTint(colour).setAlpha(0.7).setBlendMode(Phaser.BlendModes.ADD);
    return s.add.container(x, y, [halo, part('sr-note-' + shape).setTint(colour), part('sr-gloss-' + shape), s.add.image(0, 1, keyTexture(s, key)).setScale(k * 0.95)]).setDepth(10);
  }

  // ── the show ────────────────────────────────────────────────────────────────────────
  /** The song's own beat, every one of them: the dancers move to this (beats, sinceStep). */
  step() { this.sinceStep = 0; this.beats++; }
  /**
   * The lights answer a beat (pulses, sinceBeat). GameScene calls this fewer than three times a second
   * (SafetyFX.beatStride): everything in update() that swells with `kick` covers a large part of the screen.
   */
  onBeat() {
    this.sinceBeat = 0; this.pulses++;
    const s = this.scene, now = s.neonColors[this.colour];
    if (this.sinceColour >= MIN_COLOUR_S) this.recolour();
    if (this.density > 0) for (let i = 0; i < (this.density >= 1 && !this.lite ? 3 : 1); i++) this.ring(this.cx, this.cy, { to: 400 + i * 100, ms: 800 + i * 200, wait: i * 100, colour: now, alpha: 0.55 });
    if (this.pulses % 4 === 0 && this.density > 0 && !this.lite) this.ring(this.cx, this.cy, { from: 50, to: 620, ms: 1500, colour: pick(s.neonColors), alpha: 0.45 });
    if (!this.calm) for (const g of this.shapes) if (Math.random() > 0.7) {
      g.x = rnd(0, this.w); g.y = rnd(0, this.h); g.age = 0;
      g.img.setTexture('sr-shape-' + Math.floor(rnd(0, SHAPE_COUNT))).setTint(pick(s.neonColors));
    }
  }
  recolour(first = false) {
    const s = this.scene, neon = s.neonColors, n = neon.length;
    this.sinceColour = 0; this.colour = first ? 0 : (this.colour + 1) % n; s.currentColorIndex = this.colour;
    this.glowTo = rgb(neon[this.colour]);                                   // large areas fade to it, see update()
    this.speakers.forEach((ring, i) => ring.setTint(neon[(this.colour + i) % n]));
    this.beams.forEach(b => b.img.setTint(pick(neon)));
    this.edges.forEach(e => e.setFillStyle(neon[this.colour], 0.5));
    if (first) return;
    s.player?.setThemeColor(pick(neon)); s.enemy?.setThemeColor(pick(neon));
  }

  /** What is playing, as 20 levels; null when there is nothing to hear (muted, or no Web Audio). */
  _listen() {
    const m = this.scene.sound;
    if (!m || !m.context || !m.masterVolumeNode) return null;
    try {
      if (!m.__srAnalyser) {                                                // one per game: scenes come and go
        const a = m.context.createAnalyser(); a.fftSize = 2048; a.smoothingTimeConstant = 0.55;
        m.masterVolumeNode.connect(a); m.__srAnalyser = a; m.__srBytes = new Uint8Array(a.frequencyBinCount);
      }
      m.__srAnalyser.getByteFrequencyData(m.__srBytes);
      const levels = bandLevels(m.__srBytes, m.context.sampleRate);
      return levels.some(v => v > 0.02) ? levels : null;
    } catch (e) { return null; }
  }
  _moveBars(dt, kick) {
    const live = this._listen(), neonRush = ThemeManager.currentId === 'neonRush', pal = ThemeManager.current.neon;
    const step = Math.floor(this.time * 10), paint = step !== this._painted; this._painted = step;
    this.bars.forEach((bar, i) => {
      const want = live ? live[i] : kick * (0.3 + 0.6 * Math.abs(Math.sin(i * 12.99 + this.pulses * 78.2)));
      bar.level = want > bar.level ? bar.level + (want - bar.level) * (this.calm ? 0.1 : 0.6) : Math.max(want, bar.level - dt * (this.calm ? 0.6 : 1.7));      // up fast, down slowly
      bar.scaleY = this.calm ? 1 : 0.2 + bar.level * 3.3;
      const alpha = 0.12 + bar.level * 0.26;
      if (paint) bar.setFillStyle(neonRush ? Phaser.Display.Color.HSVToRGB((this.time * 0.14 + i / 36) % 1, 1, 1).color : pal[(i + Math.floor(this.time * 2.5)) % pal.length], alpha);
      else bar.fillAlpha = alpha;
    });
  }

  /** Moves everything (not called while paused). slow < 1 during hit-stop: the show slows down, the beat does not. */
  update(ms, slow = 1) {
    const dt = Math.min(0.1, ms / 1000) * slow, t = (this.time += dt), calm = this.calm;
    this.sinceBeat += ms / 1000; this.sinceStep += ms / 1000; this.sinceColour += ms / 1000;
    const since = this.sinceBeat, kick = Math.exp(-since * 7), sin = Math.sin;

    const front = since * 950, strength = Math.exp(-since * 2.4);           // where the wave is now, and how strong
    for (const d of this.dots) {
      const off = (d.far - front) / 80, wave = off > -2.6 && off < 2.6 ? Math.exp(-off * off) * strength : 0;
      if (!calm) { d.bob.x = d.x + d.ux * wave * 11; d.bob.y = d.y + d.uy * wave * 11; }
      d.bob.alpha = 0.3 + 0.13 * sin(t * d.speed + d.phase) + (calm ? 0.12 * kick : 0.55 * wave);
    }
    this.speakers.forEach((ring, i) => {
      const mine = since - i * 0.022, k = mine < 0 ? 0 : Math.exp(-mine * 8);                    // the thump travels outwards
      ring.alpha = 0.45 + 0.4 * k; if (!calm) ring.setScale(2 * (1 + 0.09 * k));
    });
    for (const g of this.shapes) {
      const a = t * g.speed + g.phase; g.age += dt;
      if (calm) { g.img.setPosition(g.x, g.y).setAlpha(0.6 + 0.15 * sin(a)); continue; }
      g.img.setPosition(g.x + g.ax * sin(a), g.y + g.ay * sin(a * 0.83)).setRotation(g.turn * sin(a * 0.6)).setScale(g.age < 0.2 ? 0.4 + g.age * 3 : 1);
    }
    for (let i = 0; i < 3; i++) this.glow[i] += (this.glowTo[i] - this.glow[i]) * (1 - Math.exp(-dt * 9));
    const colour = hex(this.glow);
    if (!this.lite) {
      this.centre.setTint(colour).setAlpha(0.18 + 0.22 * kick).setScale(3.2 + (calm ? 0 : 0.5 * kick));
      this.wash.setTint(colour).setAlpha(0.24 + 0.08 * sin(t * 1.57));
      if (!calm) for (const b of this.beams) b.img.rotation = b.angle + t * b.turn;
      if (!calm) this._moveSweep(dt);
    }
    this._drawBolts(dt); this._moveBits(dt);
    for (const p of this.sparkles) {
      const f = 0.5 + 0.5 * sin(t * p.twinkle + p.phase);
      if (calm) { p.img.setPosition(p.x, p.y).setAlpha(0.2 + 0.6 * f).setScale(p.size * 0.9); continue; }
      p.img.setPosition(p.x + p.ax * sin(t * p.speed + p.phase), p.y + p.ay * sin(t * p.speed * 0.8 + p.phase)).setAlpha(0.2 + 0.6 * f).setScale(p.size * (0.5 + 0.8 * f));
    }
    for (const r of this.records) {
      const a = t * r.speed + r.phase, f = 0.5 + 0.5 * sin(a * 2);
      if (calm) { r.img.setPosition(r.x, r.y).setScale(r.size).setAlpha(r.alpha * (1 - 0.6 * f)); continue; }
      r.img.setPosition(r.x + r.ax * sin(a), r.y + r.ay * sin(a * 0.9)).setRotation(t * r.turn).setScale(r.size * (1 + 0.4 * f)).setAlpha(r.alpha * (1 - 0.6 * f));
    }
    for (const s of this.stars) this._moveStar(s, dt);
    for (const r of this.rings) {
      if (r.t >= r.dur) { if (r.img.visible) r.img.setVisible(false); continue; }
      r.t += dt; if (r.t < 0) continue;
      const k = Math.min(1, r.t / r.dur), out = 1 - (1 - k) ** 3;
      r.img.setVisible(k < 1).setScale((r.from + (r.to - r.from) * out) / RING_RADIUS).setAlpha(r.alpha * (1 - k));
    }
    this._moveBars(dt, kick);
    for (const e of this.edges) e.setAlpha(0.45 + 0.5 * kick);
    for (const l of this.lanes) {
      l.flash = Math.max(0, l.flash - dt * 4); l.pop = Math.max(0, l.pop - dt * 4);
      l.light.setAlpha(0.12 + 0.06 * kick + (l.bright ? LIT_LANE : DIM_LANE) * l.flash);
      if (l.flash === 0 && l.light.tintTopLeft !== l.colour) l.light.setTint(l.colour);
      l.target.setScale(calm ? 1 : 1 + 0.09 * kick + 0.12 * l.pop).setAlpha(0.72 + 0.28 * Math.max(kick, l.pop));
    }
  }
  /** Every few seconds a band of light falls across the stage. */
  _moveSweep(dt) {
    const s = this.sweep; s.t += dt;
    if (s.t >= 2.6) { s.t = 0; s.img.setTint(pick(this.scene.neonColors)).setRotation(rnd(-0.3, 0.3)); s.x = rnd(0, this.w); }
    const k = s.t / 2; if (k >= 1 || s.x === undefined) { s.img.setAlpha(0); return; }
    s.img.setPosition(s.x, -this.h * 0.3 + this.h * 1.4 * k).setAlpha(0.2 * Math.sin(Math.PI * k));
  }
  _drawBolts(dt) {
    if (!this.bolts.length) return;
    this.sparks.clear();
    this.bolts = this.bolts.filter(b => (b.t += dt) < 0.22);
    for (const b of this.bolts) for (const [width, colour, alpha] of [[9, b.colour, 0.22], [3, 0xffffff, 0.9]]) for (const l of b.lines) {
      this.sparks.lineStyle(width / l.level, colour, alpha * (1 - b.t / 0.22) / l.level); this.sparks.lineBetween(l.x1, l.y1, l.x2, l.y2);
    }
  }
  _moveStar(s, dt) {
    if (s.wait > 0) {
      s.wait -= dt; if (s.wait > 0) return;
      s.x = rnd(-50, this.w + 50); s.y = rnd(-50, this.h / 3); s.dx = rnd(-300, 300); s.dy = rnd(200, 500); s.t = 0; s.dur = rnd(0.8, 1.5);
      s.img.setTint(pick(this.scene.neonColors)).setRotation(Math.atan2(s.dy, s.dx));
    }
    s.t += dt; const k = Math.min(1, s.t / s.dur), way = k ** 3;
    s.img.setPosition(s.x + s.dx * way, s.y + s.dy * way).setAlpha(0.9 * (1 - k)).setScale(Math.max(0.02, Math.min(1.4, Math.hypot(s.dx, s.dy) * way / 160)), 0.7);
    if (k >= 1) { s.img.setAlpha(0); s.wait = rnd(1.5, 4); }
  }
}
