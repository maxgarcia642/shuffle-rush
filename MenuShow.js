import Phaser from 'phaser';
import ThemeManager from './ThemeManager.js';
import BeatDetector from './BeatDetector.js';
import { ensureStageArt, hex, mix, rgb } from './StageArt.js';
import { liteShow } from './Quality.js';
import { BUILT_IN_DANCERS, MOVES, dancerPool } from './Dancer.js';
import { DANCE_FRAMES } from './DrawnDancer.js';

/**
 * MenuShow (v2.4) — the show behind the menu and the credits, on the beat of the menu song.
 *
 * Both screens had their own copy of these effects: some 200 tweens, a pale square where a glow was
 * meant, light beams around a point off centre, and dancers whose spin fought with their sway. Here one
 * update() moves everything. The sky fades from one pair of colours to the next, all the time and
 * slowly; that idea comes from granim.js (sarcadass, MIT), the code is our own.
 */
const HOLD = 3.2, FADE = 2.4;                            // seconds a sky stays, and takes to become the next
const smooth = (k) => k * k * (3 - 2 * k);
const css = (c) => `rgb(${rgb(c).map(Math.round).join(',')})`;
const pick = (list) => list[Math.floor(Math.random() * list.length)];
/** Never lighter than white text can stand on. */
const deepen = (c, most = 0.5) => { const [r, g, b] = rgb(c), light = (0.299 * r + 0.587 * g + 0.114 * b) / 255; return light <= most ? c : hex([r, g, b].map(v => v * most / light)); };
/** On 1024 × 768: where the feet are, how tall. The one in the middle dances on the START button. */
const SPOTS = [{ x: 133, y: 549, tall: 184, face: 1 }, { x: 307, y: 524, tall: 160, face: -1 }, { x: 512, y: 465, tall: 94, face: 1 }, { x: 717, y: 524, tall: 160, face: -1 }, { x: 891, y: 549, tall: 184, face: 1 }];
let menuGrid = null;                                     // the beat of the menu song; found once per visit

export default class MenuShow {
  constructor(scene, { dancers = false } = {}) {
    ensureStageArt(scene);
    Object.assign(this, { scene, calm: scene.registry.get('reducedMotion') === true, clock: 0, beatSeen: null, sky: -1 });
    const { width: w, height: h } = scene.scale, light = Phaser.BlendModes.ADD, add = scene.add, rnd = Phaser.Math.FloatBetween;
    this.w = w; this.h = h;
    this.colours = (scene.colors || ThemeManager.menuPalette()).map(({ main, dark }) => ({ main: deepen(main), dark: deepen(dark, 0.3) }));
    if (!scene.textures.exists('sr-sky')) scene.textures.createCanvas('sr-sky', 48, 36);
    this.skyTexture = scene.textures.get('sr-sky');
    add.image(w / 2, h / 2, 'sr-sky').setDisplaySize(w, h).setDepth(-60);
    this.glow = add.image(w / 2, h * 0.34, 'sr-glow').setBlendMode(light).setDepth(-58);
    this.beams = (liteShow(scene) ? [] : [[0.03, 0.72], [0.35, 1.45], [0.65, 1.69], [0.97, 2.42]]).map(([x, aim], i) => ({ aim, i, img: add.image(w * x, -30, 'sr-beam').setOrigin(0, 0.5).setScale(2, 1.25).setBlendMode(light).setDepth(-57) }));
    this.sparks = Array.from({ length: 46 }, () => ({ x: rnd(0, w), y: rnd(0, h), size: rnd(1.5, 6), rise: rnd(8, 34), sway: rnd(6, 22), pace: rnd(0.4, 1.3), phase: rnd(0, 6.3), img: add.image(0, 0, 'sr-disc').setBlendMode(light).setDepth(-56) }));
    this.star = { t: 1, img: add.image(0, 0, 'sr-streak').setOrigin(1, 0.5).setBlendMode(light).setDepth(-55).setVisible(false) }; this.nextStar = 2;
    add.image(w / 2, h / 2, 'sr-vignette').setDisplaySize(w, h).setAlpha(0.55).setDepth(-54);
    this.edge = add.rectangle(w / 2, h / 2, w - 6, h - 6).setStrokeStyle(6, 0xffffff, 0.4).setDepth(-53);
    this.dancers = [];
    if (dancers) SPOTS.forEach((spot, i) => this._addDancer(spot, i));
    this._hearMusic();
    this.update(0);
  }

  // ── the beat ────────────────────────────────────────────────────────────────────────
  async _hearMusic() {
    if (menuGrid) return;
    const song = this.scene.cache.audio.get('bgm-menu');
    if (!song || !song.getChannelData) return;
    try { const grid = await BeatDetector.detectBeatGrid(song); if (grid && grid.bpm > 0) menuGrid = grid; } catch (e) { console.warn('menu song: no beat found', e); }
  }
  /** → { n, phase }. Before the browser lets sound play (it wants a click first): 120 beats a minute. */
  beat() {
    const song = this.scene.sound.get('bgm-menu');
    const b = song && song.isPlaying && !this.scene.sound.locked && menuGrid ? Math.max(0, (song.seek - menuGrid.offset) * menuGrid.bpm / 60) : this.clock * 2;
    return { n: Math.floor(b), phase: b - Math.floor(b) };
  }

  // ── the dancers ─────────────────────────────────────────────────────────────────────
  _addDancer(spot, i) {
    const s = this.scene, x = spot.x / 1024 * this.w, y = spot.y / 768 * this.h;
    const d = { ...spot, x, y, i, stay: 4 + i * 2, turn: null, move: null, moveIn: 5 + i * 3 };
    d.halo = s.add.image(x, y - spot.tall * 0.5, 'sr-glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(-3);
    d.shadow = s.add.image(x, y, 'sr-glow').setTint(0x000000).setDepth(-2);
    d.sprite = s.add.sprite(x, y, 'sr-dot').setOrigin(0.5, 1).setDepth(-1);
    this.dancers.push(d);
    this._dress(d);
    d.sprite.setInteractive({ useHandCursor: true }).on('pointerdown', () => { if (!d.turn) { d.turn = { t: 0, done: false }; s.sound.play('menu-click', { volume: 0.3 * ((s.registry.get('sfxVol') ?? 0.5) / 0.5) }); } });
  }
  /** Somebody nobody else is showing. Built-in dancers are black silhouettes, your own keep their colours. */
  _dress(d) {
    const s = this.scene, pool = dancerPool(s), shown = this.dancers.map(o => o.key), free = pool.filter(k => !shown.includes(k)), own = free.filter(k => !BUILT_IN_DANCERS.includes(k));
    d.key = pick(own.length && Math.random() < 0.4 ? own : free.length ? free : pool);
    const texture = s.textures.get(d.key), name = d.key + '-anim';
    d.dance = !!texture.customData.dance;
    d.sprite.anims?.stop();
    d.sprite.setTexture(d.key, d.dance ? 0 : undefined).setOrigin(0.5, 1).setFlipX(false).setTint(BUILT_IN_DANCERS.includes(d.key) ? 0x000000 : 0xffffff);   // a dance sheet may have left it mirrored
    if (s.anims.exists(name)) d.sprite.play(name);
    const { realWidth: w, realHeight: h } = d.sprite.frame;
    d.size = Math.min(d.tall / h, d.tall * 0.85 / w);
    if (d.sprite.input) d.sprite.input.hitArea.setTo(0, 0, w, h);
    d.stay = 8;
  }
  /** Pictures and GIFs of the player that have loaded since. */
  refresh() { for (const d of this.dancers) if (!this.scene.textures.exists(d.key)) this._dress(d); }

  _moveDancer(d, dt, { n, phase: p }, newBeat, now) {
    const k = this.calm ? 0.3 : 1, land = Math.exp(-p * 7);
    if (newBeat) {
      if (--d.stay <= 0 && !d.turn) d.turn = { t: 0, done: false };
      if (!this.calm && !d.move && !d.turn && --d.moveIn <= 0) { d.move = { ...pick([MOVES[2], MOVES[4], MOVES[4]]), from: n, d: 1 }; d.moveIn = 7 + Math.floor(Math.random() * 8); }
    }
    let y = -(d.dance ? 2 : 9) * Math.sin(Math.PI * p) * k, sx = 1 + 0.03 * land * k, sy = 1 - 0.045 * land * k;
    const rot = (d.dance ? 0.015 : 0.055) * Math.sin(Math.PI * (n + p + d.i * 0.5)) * k;
    if (d.move) { const at = (n - d.move.from + p) / d.move.beats; if (at >= 1 || at < 0) d.move = null; else { const m = d.move.pose(at, 1); y += (m.y || 0) * d.tall / 260; sx *= m.sx ?? 1; } }
    if (d.turn) { d.turn.t += dt / 0.34; if (d.turn.t >= 0.5 && !d.turn.done) { d.turn.done = true; this._dress(d); } sx *= Math.abs(Math.cos(Math.PI * Math.min(1, d.turn.t))); if (d.turn.t >= 1) d.turn = null; }
    if (d.dance) d.sprite.setFrame(Math.min(DANCE_FRAMES - 1, Math.floor(p * DANCE_FRAMES)), false, false).setFlipX((n + d.i) % 2 === 1);
    d.sprite.setPosition(d.x, d.y + y).setRotation(rot).setScale(d.size * sx * (d.dance ? 1 : d.face), d.size * sy);
    const near = Math.max(0.4, 1 + y / 120);
    d.shadow.setScale(d.tall / 256 * 0.95 * near, d.tall / 256 * 0.17 * near).setAlpha(0.5 * near);
    d.halo.setScale(d.tall / 256 * (1.55 + 0.12 * land * k)).setAlpha(0.3 + 0.16 * land * k).setTint(mix(now.main, 0xffffff, 0.65));
  }

  // ── every frame ─────────────────────────────────────────────────────────────────────
  update(ms) {
    const dt = Math.min(0.1, ms / 1000), { w, h, colours, calm } = this; this.clock += dt;
    const beat = this.beat(), newBeat = beat.n !== this.beatSeen, land = Math.exp(-beat.phase * 6) * (calm ? 0.3 : 1); this.beatSeen = beat.n;
    // the sky
    const at = this.clock / (HOLD + FADE), i = Math.floor(at) % colours.length, a = colours[i], b = colours[(i + 1) % colours.length], k = smooth(Math.max(0, (at % 1 * (HOLD + FADE) - HOLD) / FADE));
    const now = { main: mix(a.main, b.main, k), dark: mix(a.dark, b.dark, k) };
    if (k > 0 || this.sky !== i) {
      const ctx = this.skyTexture.getContext(), g = ctx.createLinearGradient(6, 0, 42, 36);
      g.addColorStop(0, css(mix(now.main, 0xffffff, 0.12))); g.addColorStop(0.45, css(now.main)); g.addColorStop(1, css(hex(rgb(now.dark).map(v => v * 0.72))));
      ctx.fillStyle = g; ctx.fillRect(0, 0, 48, 36); this.skyTexture.refresh(); this.sky = k > 0 ? -1 : i;
    }
    const bright = mix(now.main, 0xffffff, 0.55);
    this.glow.setScale((3.5 + 0.16 * land) * w / 1024, (2.5 + 0.12 * land) * w / 1024).setAlpha(0.42 + 0.14 * land).setTint(bright);
    this.edge.setStrokeStyle(6, bright, 0.35 + 0.35 * land);
    for (const beam of this.beams) beam.img.setRotation(beam.aim + (calm ? 0 : 0.2 * Math.sin(this.clock * (0.5 + beam.i * 0.07) + beam.i * 1.7))).setAlpha(0.1 + 0.05 * land).setTint(bright);
    for (const s of this.sparks) {
      s.y -= s.rise * dt * (calm ? 0.4 : 1); if (s.y < -10) { s.y = h + 10; s.x = Math.random() * w; }
      s.img.setPosition(s.x + s.sway * Math.sin(this.clock * s.pace + s.phase), s.y).setAlpha(0.35 + 0.3 * Math.sin(this.clock * s.pace * 2 + s.phase)).setScale(s.size / 16 * (1 + 0.35 * land));
    }
    // now and then, a shooting star
    const star = this.star;
    if (star.t < 1) { star.t += dt / 0.9; const e = Math.min(1, star.t); star.img.setPosition(star.x + star.dx * e, star.y + star.dy * e).setAlpha(Math.sin(Math.PI * e) * 0.85); if (e >= 1) star.img.setVisible(false); }
    else if (!calm && (this.nextStar -= dt) <= 0) { this.nextStar = 2.5 + Math.random() * 4; const right = Math.random() < 0.5 ? 1 : -1; Object.assign(star, { t: 0, x: right > 0 ? w * 0.05 : w * 0.95, y: h * (0.03 + Math.random() * 0.3), dx: right * w * (0.4 + Math.random() * 0.4), dy: h * (0.1 + Math.random() * 0.15) }); star.img.setVisible(true).setRotation(Math.atan2(star.dy, star.dx)).setScale(1.5, 0.9); }
    for (const d of this.dancers) this._moveDancer(d, dt, beat, newBeat, now);
  }
}
