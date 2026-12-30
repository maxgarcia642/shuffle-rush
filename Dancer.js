import Phaser from 'phaser';
import { ensureStageArt, picture, glyphTexture, mix, RING_RADIUS } from './StageArt.js';
import { DANCE_FRAMES } from './DrawnDancer.js';

/**
 * Dancer (v2.4) — the body that Player and Enemy share.
 *
 * update() works out ONE pose per frame from the beat of the song and adds spins, lunges and knocks on
 * top of it. These used to be separate tweens: they fought over the same x, y, scale and rotation, and
 * the bounce ran every 600 ms whatever the music did. Now both dancers land on the beat, take turns to
 * change picture, and every move starts and ends on a beat.
 */
export const BUILT_IN_DANCERS = [1, 3, 8, 9, 11, 12, 13, 14, 16, 17, 18, 19, 20, 22, 25, 29, 30, 32, 33, 34, 35, 36, 37, 38, 39, 40].map(n => 'dancer-' + n);
const SIZES = { 'dancer-3': 0.65, 'dancer-8': 0.68, 'dancer-9': 0.52 };      // the others: 0.6
const TAU = Math.PI * 2;
const smooth = (k) => k * k * (3 - 2 * k);
const backOut = (k) => 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2;
const bounceOut = (k) => { const n = 7.5625, d = 2.75; if (k < 1 / d) return n * k * k; if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75; if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375; return n * (k -= 2.625 / d) * k + 0.984375; };
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** k = how far through the move (0..1), d = 1 or -1. Every move ends the way it began. */
export const MOVES = [
  { beats: 1, pose: (k, d) => ({ rot: d * TAU * smooth(k) }) },                                                        // spin
  { beats: 2, pose: (k, d) => ({ rot: d * 2 * TAU * smooth(k) }) },                                                    // double spin
  { beats: 2, pose: (k) => ({ sx: Math.cos(TAU * smooth(k)) }) },                                                      // turn around
  { beats: 1, pose: (k, d) => ({ rot: -d * TAU * smooth(k), size: 1 + 0.25 * Math.sin(Math.PI * k) }) },               // barrel roll
  { beats: 1, pose: (k) => ({ y: -100 * Math.sin(Math.PI * k) }) },                                                    // hop
  { beats: 2, pose: (k, d) => { const f = Math.sin(Math.PI * k) ** 2; return { rot: d * Math.PI * f, sx: Math.cos(Math.PI * f) }; } }   // twist and flip
];

/** Who may dance: the chosen one, or the built-in dancers and the player's own pictures. */
export function dancerPool(scene, role = null) {
  const there = (key) => scene.textures.exists(key), chosen = role && scene.registry.get(role);
  if (chosen && there(chosen)) return [chosen];
  const own = scene.registry.get('customDancers') || [];
  const pool = [...(scene.registry.get('builtInAssetsEnabled') !== false ? BUILT_IN_DANCERS : []), ...own].filter(there);
  return pool.length ? pool : [BUILT_IN_DANCERS[0]];
}

export default class Dancer {
  /** dir: 1 = stands on the left and lunges right, -1 = the other way round. */
  constructor(scene, x, y, { dir, tint, health, role, name, bar, meter, sign }) {
    Object.assign(this, { scene, dir, role, health, maxHealth: health, baseX: x, baseY: y, baseTint: tint, tintNow: tint });
    ensureStageArt(scene);
    this.calm = scene.registry.get('reducedMotion') === true;
    this.pool = dancerPool(scene, role);
    this.combo = 0; this.beatSeen = null; this.stay = 2; this.moveIn = 3; this.move = null; this.loose = false;
    this.entered = 0; this.gone = null; this.lunge = null; this.shake = 0; this.clock = 0; this.flash = null; this.half = 75; this.big = 1;

    const add = scene.add, light = Phaser.BlendModes.ADD;
    this.floor = add.image(x, y + 86, 'sr-glow').setBlendMode(light);
    this.hoop = add.image(x, y + 86, 'sr-ring').setBlendMode(light);
    this.trail = [0, 1, 2].map(i => ({ img: add.image(x, y, 'sr-dot').setBlendMode(light).setVisible(false), t: 1, len: 0.3 + i * 0.1, dx: i * 40 }));
    this.sprite = add.sprite(x, y, this.pool[0]);
    this.glow = add.sprite(x, y, this.pool[0]).setBlendMode(light);
    this.burst = add.image(x, y, 'attack-burst').setBlendMode(light).setVisible(false); this.burstT = 1;
    this._show(this.pool[0]);

    const label = (tx, ty, text, colour, size) => add.text(tx, ty, text, { fontSize: size, fontFamily: 'Arial, sans-serif', fontStyle: 'bold', color: colour, stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5);
    this.healthBarBg = add.rectangle(x, y - 120, 104, 14, 0x000000, 0.65).setStrokeStyle(1, 0xffffff, 0.55);
    this.healthBar = add.rectangle(x - 50, y - 120, 100, 10, bar).setOrigin(0, 0.5);
    this.meterBg = add.rectangle(x, y - 106, 104, 7, 0x000000, 0.65);
    this.meter = add.rectangle(x - 50, y - 106, 0, 4, meter).setOrigin(0, 0.5);
    this.meterIcon = label(x - dir * 64, y - 106, sign, '#' + meter.toString(16).padStart(6, '0'), '18px');
    this.nameText = label(x, y - 139, name, '#ffffff', '15px');
    this.shown = { hp: 100, meter: 0 }; this.want = { hp: 100, meter: 0 };
    this.parts = [this.floor, this.hoop, ...this.trail.map(t => t.img), this.sprite, this.glow, this.burst, this.healthBarBg, this.healthBar, this.meterBg, this.meter, this.meterIcon, this.nameText];
  }

  // ── pictures ────────────────────────────────────────────────────────────────────────
  _show(key) {
    this.currentImageKey = key;
    const s = this.scene, name = `${key}-anim`, anim = s.anims.exists(name) ? s.anims.get(name) : null;
    this.live = !!(anim && anim.frames && anim.frames.length);
    this.dance = !!s.textures.get(key).customData.dance;      // made by DrawnDancer.js: one picture for every 1/12 of a beat
    for (const part of [this.sprite, this.glow]) {
      part.anims?.stop();
      if (this.dance) part.setTexture(key, 0); else part.setTexture(this.live ? key : picture(s, key)).setFlipX(false);
      if (this.live) try { part.play(name); } catch (e) { this.live = false; console.warn('GIF will not play:', key, e); }
    }
    // uploads come in every size: show them all about 200 px tall. The built-in dancers keep their old size.
    const { realHeight: h, realWidth: w } = this.sprite.frame;
    this.own = !BUILT_IN_DANCERS.includes(key);
    this.size = this.own ? Math.min(200 / h, 240 / w) : 250 * (SIZES[key] || 0.6) * Math.max(1, (s.textures.get(key).getSourceImage().height || 1000) / 1000) / h;
    this.half = Math.min(110, h * this.size / 2);
  }
  /** Look again who may dance: uploads can finish loading after the show has begun. */
  recast() {
    this.pool = dancerPool(this.scene, this.role);
    if (this.sprite.active && !this.pool.includes(this.currentImageKey)) this._show(this.pool[0]);
  }
  /** Dance as this picture or live video from now on. */
  play(key) { this.pool = [key]; if (this.sprite.active) this._show(key); }
  /** The next picture: never the one on screen, never the other dancer's; uploads come up half the time. */
  _swap(force = false) {
    if (!this.sprite.active || this.pool.length < 2 || (this.live && this.stay > 0 && !force)) return;
    const other = (this.scene.player === this ? this.scene.enemy : this.scene.player)?.currentImageKey;
    const free = this.pool.filter(k => k !== this.currentImageKey && k !== other), own = free.filter(k => !BUILT_IN_DANCERS.includes(k));
    if (!free.length) return;
    this._show(pick(own.length && Math.random() < 0.5 ? own : free));
    this.stay = this.live ? 8 : 2;                       // beats; a GIF stays long enough to be seen looping
  }

  // ── things that happen to a dancer ──────────────────────────────────────────────────
  setThemeColor(colour) { this.baseTint = colour; }
  setComboIntensity(k) { this.combo = k; }
  _flash(colour, seconds) { this.flash = { colour, left: seconds, len: seconds }; }
  _lunge(ms) { this.lunge = { t: 0, half: ms / 2000, from: this._lungeNow() }; this._ghosts(); this.burstT = 0; }
  _lungeNow() { const l = this.lunge; if (!l) return 0; if (l.t < l.half) return l.from + (1 - l.from) * backOut(l.t / l.half); return Math.max(0, 1 - smooth(Math.min(1, (l.t - l.half) / l.half))); }
  _ghosts() {
    for (const g of this.trail) { g.t = 0; g.x = this.sprite.x; g.scale = Math.abs(this.sprite.scaleY); g.img.setTexture(this.sprite.texture.key, this.sprite.frame.name).setFlipX(this.sprite.flipX).setPosition(g.x, this.sprite.y).setRotation(this.sprite.rotation).setTint(this.baseTint); }
  }
  _hpTo(health) { this.health = Math.max(0, Math.min(this.maxHealth, health)); this.want.hp = 100 * this.health / this.maxHealth; }
  _meterTo(current, max) {
    if (current >= max || (current === 0 && this.want.meter > 0)) this.meterFlash = 0.4;                             // full: it blinks and starts again
    this.want.meter = 100 * Math.min(1, current / max);
  }
  _floatText(text, colour) {
    const t = this.scene.add.text(this.baseX, this.baseY - 60, text, { fontSize: '34px', fontFamily: 'Impact, Arial', color: colour, stroke: '#000000', strokeThickness: 5 }).setOrigin(0.5).setDepth(200);
    this.scene.tweens.add({ targets: t, y: t.y - 100, alpha: { from: 1, to: 0 }, duration: 1200, ease: 'Sine.easeIn', onComplete: () => t.destroy() });
  }
  _hearts(n = 6) {
    for (let i = 0; i < n; i++) {
      const h = this.scene.add.image(this.baseX + (Math.random() - 0.5) * 80, this.baseY - 30 + (Math.random() - 0.5) * 60, glyphTexture(this.scene, '♥')).setTint(0x4dff88).setScale(0.5).setDepth(199);
      this.scene.tweens.add({ targets: h, x: h.x + (Math.random() - 0.5) * 80, y: h.y - 70 - Math.random() * 50, alpha: 0, scale: 0.25, duration: 800 + Math.random() * 400, ease: 'Sine.easeOut', onComplete: () => h.destroy() });
    }
  }
  /** The run is over: the bar runs empty, the dancer turns red, and the scene's own tweens take the body. */
  fall() {
    this.loose = true; this.want.hp = 0; this.burst.setVisible(false); this.trail.forEach(g => { g.t = g.len; g.img.setVisible(false); });
    this.sprite.setTint(0xff3355); this.glow.setTint(0xff3355); this.floor.setVisible(false); this.hoop.setVisible(false);
  }
  /** Out of the show: flies off backwards. */
  _leave() { this.gone = { t: 0 }; this.move = null; }

  // ── the pose ────────────────────────────────────────────────────────────────────────
  _onBeat(beat) {
    if (beat.n % 2 === (this.dir > 0 ? 0 : 1)) { this.stay -= 2; if (this.stay <= 0) this._swap(true); }             // you on one beat, your rival on the next
    if (this.combo > 0.6) this._ghosts();
    if (this.calm || this.gone) return;
    if (!this.move && --this.moveIn <= 0) { this.move = { ...pick(MOVES), from: beat.n, d: Math.random() < 0.5 ? 1 : -1 }; this.moveIn = 3 + Math.floor(Math.random() * 5); }
  }

  /** beat = { n, phase }: which beat of the song we are in, and how far through it (0..1). */
  update(ms, beat) {
    const { sprite, glow, dir, calm } = this, dt = ms / 1000;
    if (!sprite.active) return;
    this._bars(dt); this._extras(dt);
    if (this.loose) return;
    if (beat.n !== this.beatSeen) { this.beatSeen = beat.n; this._onBeat(beat); }
    this.clock += dt;
    const p = Math.min(1, Math.max(0, beat.phase)), land = Math.exp(-p * 7), sway = Math.sin(Math.PI * (beat.n + p)), k = calm ? 0.25 : 1;
    // feet down ON the beat, in the air between beats, weight from one foot to the other
    if (this.dance) for (const part of [sprite, glow]) part.setFrame(Math.min(DANCE_FRAMES - 1, Math.floor(p * DANCE_FRAMES)), false, false).setFlipX(beat.n % 2 !== 0);
    let x = 6 * sway * k, y = -(this.dance ? 5 + 14 * this.combo : 18 + 14 * this.combo) * Math.sin(Math.PI * p) * k, rot = 0.05 * sway * k, sx = 1 + 0.05 * land * k, sy = 1 - 0.07 * land * k, size = this.big, alpha = 1;

    if (this.move) {
      const at = (beat.n - this.move.from + p) / this.move.beats;
      if (at >= 1 || at < 0) this.move = null;
      else { const m = this.move.pose(at, this.move.d); rot += m.rot || 0; y += m.y || 0; sx *= m.sx ?? 1; size *= m.size || 1; }
    }
    if (this.lunge) { const w = this._lungeNow(); this.lunge.t += dt; x += dir * 150 * w; size *= 1 + 0.25 * w; if (this.lunge.t > this.lunge.half * 2) this.lunge = null; }
    if (this.shake > 0) { x -= dir * 11 * Math.sin(this.clock * 62) * this.shake * k; this.shake = Math.max(0, this.shake - dt * 2.5); }
    if (this.entered < 1) { this.entered = Math.min(1, this.entered + dt / 0.55); if (!calm) y -= 420 * (1 - bounceOut(this.entered)); alpha = Math.min(1, this.entered * 4); }
    if (this.gone) { const g = Math.min(1, this.gone.t / 0.5); this.gone.t += dt; x -= dir * 280 * g * g * k; y -= 150 * Math.sin(Math.PI * g * 0.85) * k; rot -= dir * 5 * g * k; alpha = 1 - g ** 3; size *= 1 - 0.3 * g; }

    const step = Math.min(1, dt * 14); this.tintNow = mix(this.tintNow, this.baseTint, step);
    let tint = this.own ? mix(0xffffff, this.tintNow, 0.35) : this.tintNow;                                          // a photo stays recognisable
    if (this.flash) { tint = mix(tint, this.flash.colour, Math.min(1, this.flash.left / this.flash.len * 1.4)); this.flash.left -= dt; if (this.flash.left <= 0) this.flash = null; }
    const px = this.baseX + x, py = this.baseY + y - this.half * (this.big - 1), s = this.size * size;      // a big one stands on the same floor
    sprite.setPosition(px, py).setRotation(rot).setScale(s * sx, s * sy).setAlpha(alpha).setTint(tint);
    glow.setPosition(px, py).setRotation(rot).setScale(s * sx * 1.08 * (1 + 0.22 * this.combo * land), s * sy * 1.08 * (1 + 0.22 * this.combo * land)).setAlpha(alpha * Math.min(1, 0.25 + 0.4 * this.combo + 0.3 * land)).setTint(this.tintNow);
    // the light on the floor shrinks as the dancer leaves it
    const near = Math.max(0.35, 1 + y / 320) * alpha, fy = this.baseY + this.half + 8;
    this.floor.setPosition(px, fy).setScale(0.95 * near, 0.2 * near).setAlpha(0.5 * near).setTint(this.tintNow);
    this.hoop.setPosition(px, fy).setScale((74 + 12 * land) * near / RING_RADIUS, (15 + 3 * land) * near / RING_RADIUS).setAlpha((0.35 + 0.5 * land) * near).setTint(this.tintNow);
  }
  _bars(dt) {
    const { shown, want } = this, k = Math.min(1, dt * 12);
    shown.hp += (want.hp - shown.hp) * k; shown.meter += (want.meter - shown.meter) * k;
    this.healthBar.width = shown.hp; this.meter.width = shown.meter;
    if (this.meterFlash > 0) { this.meterFlash -= dt; const a = this.meterFlash > 0 && Math.floor(this.meterFlash * 10) % 2 ? 0.25 : 1; this.meterBg.setAlpha(a); this.meterIcon.setAlpha(a); }
  }
  _extras(dt) {
    for (const g of this.trail) {
      if (g.t >= g.len) { if (g.img.visible) g.img.setVisible(false); continue; }
      g.t += dt; const k = Math.min(1, g.t / g.len);
      g.img.setVisible(true).setAlpha(0.4 * (1 - k)).setScale(g.scale * (1 + 0.2 * k)).setX(g.x + this.dir * g.dx * k);
    }
    if (this.burstT >= 0.4) { if (this.burst.visible) this.burst.setVisible(false); return; }
    this.burstT += dt; const k = Math.min(1, this.burstT / 0.4);
    this.burst.setVisible(true).setPosition(this.sprite.x + this.dir * 90, this.sprite.y).setTint(this.tintNow).setAlpha(0.8 * (1 - k)).setScale((130 + 270 * (1 - (1 - k) ** 3)) / this.burst.width);
  }
  destroy() { this.parts.forEach(p => p.destroy()); }
}
