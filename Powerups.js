/**
 * Powerups — six pickups + effect engine (v2).
 * Drops roll on enemy defeat; effects surface through query methods the scene
 * calls at the exact points it already computes score/windows/misses:
 *   windowScale() → widens judgment windows (TIME DILATOR)
 *   scoreMult()   → score multiplier (DOUBLE DOWN / HYPE TRAIN)
 *   consumeShield() → absorbs one miss (GROOVE SHIELD)
 *   consumeComboKeeper() → next miss keeps combo
 * SECOND WIND heals immediately; SLOW GROOVE eases marker travel speed.
 * v2.4: all of it is timed on the run's own clock (GameScene._runMs), so a pause costs no power-up any time.
 */
import { dressStar } from './PowerupView.js';

export const POWERUP_DEFS = {
  time_dilator: { label: 'TIME DILATOR', color: 0x01cdfe, desc: 'Wider timing windows · 10s', durationMs: 10000 },
  groove_shield:{ label: 'GROOVE SHIELD', color: 0x05ffa1, desc: 'Absorbs the next miss', durationMs: 0 },
  double_down:  { label: 'DOUBLE DOWN', color: 0xffee00, desc: '2× score · 12s', durationMs: 12000 },
  combo_keeper: { label: 'COMBO KEEPER', color: 0xb967ff, desc: 'Next miss keeps thy combo', durationMs: 0 },
  second_wind:  { label: 'SECOND WIND', color: 0x00ff88, desc: '+25 HP instantly', durationMs: 0 },
  slow_groove:  { label: 'SLOW GROOVE', color: 0xff71ce, desc: 'Markers fall 25% slower · 8s', durationMs: 8000 }
};

/** A star that nobody takes is gone after this much play. */
const STAR_MS = 6000;

export default class PowerupManager {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.dropChance = opts.dropChance ?? 0.35;          // per enemy defeat
    this.fx = { windowScaleUntil: 0, scoreMultUntil: 0, slowUntil: 0, shield: false, comboKeeper: false };
    this.nowFn = opts.nowFn || (() => Date.now());      // ms: the run's own clock
    this.roll = opts.roll || (() => Math.random());     // (nth) => 0..1; in a live race both players get the same throws
    this.stars = new Set();                             // on the stage: { c, id, calm, until }
    this.onApply = opts.onApply || null;                // (id, def) => void  (feedback hook)
  }

  windowScale() { return this.nowFn() < this.fx.windowScaleUntil ? 1.4 : 1; }
  scoreMult()   { return this.nowFn() < this.fx.scoreMultUntil ? 2 : 1; }
  travelScale() { return this.nowFn() < this.fx.slowUntil ? 1.25 : 1; }
  consumeShield() { if (this.fx.shield) { this.fx.shield = false; return true; } return false; }
  consumeComboKeeper() { if (this.fx.comboKeeper) { this.fx.comboKeeper = false; return true; } return false; }

  apply(id) {
    const def = POWERUP_DEFS[id];
    if (!def) return false;
    const now = this.nowFn();
    switch (id) {
      case 'time_dilator': this.fx.windowScaleUntil = now + def.durationMs; break;
      case 'double_down':  this.fx.scoreMultUntil = now + def.durationMs; break;
      case 'slow_groove':  this.fx.slowUntil = now + def.durationMs; break;
      case 'groove_shield': this.fx.shield = true; break;
      case 'combo_keeper':  this.fx.comboKeeper = true; break;
      case 'second_wind':
        if (this.scene?.player?.heal) this.scene.player.heal(25);
        break;
      default: return false;
    }
    if (this.onApply) this.onApply(id, def);
    return true;
  }

  /** Every frame: takes away the stars that nobody took in time. */
  update() {
    for (const star of this.stars) {
      const left = star.until - this.nowFn();
      if (left <= 0) { this.stars.delete(star); star.c.destroy(); }
      else if (left < 1500) star.c.setAlpha(star.calm ? 0.5 : 0.65 + 0.35 * Math.cos(left / 600 * 2 * Math.PI));      // about to go: it blinks, less than twice a second; with REDUCED MOTION it turns pale
    }
  }
  /** v2.6: the hands are on the keys, so ENTER catches the star that has waited longest. → what it was, or null */
  catchOldest() { const star = this.stars.values().next().value; if (!star) return null; this._take(star); return star.id; }
  _take(star) { this.stars.delete(star); this.apply(star.id); star.c.destroy(); }
  /** v2.6: what is at work, and how much of its time is left (1 to 0). A shield and a keeper wait until they are used. */
  active() {
    const now = this.nowFn(), out = [], timed = (id, until) => { if (until > now) out.push({ id, left: (until - now) / POWERUP_DEFS[id].durationMs }); };
    timed('double_down', this.fx.scoreMultUntil); timed('time_dilator', this.fx.windowScaleUntil); timed('slow_groove', this.fx.slowUntil);
    if (this.fx.shield) out.push({ id: 'groove_shield', left: 1 });
    if (this.fx.comboKeeper) out.push({ id: 'combo_keeper', left: 1 });
    return out;
  }

  /** Roll a drop at (x,y); spawns a tappable pickup that auto-applies on click
   *  or auto-expires (update). Pure-visual pickup, safe in any scene. */
  onEnemyDefeated(x, y) {
    if (!this.scene || this.roll(0) > this.dropChance) return null;
    const ids = Object.keys(POWERUP_DEFS);
    const id = ids[Math.floor(this.roll(1) * ids.length)];
    const def = POWERUP_DEFS[id];
    const c = this.scene.add.container(x, y).setDepth(940);
    dressStar(this.scene, c, id, def);
    c.setSize(132, 144).setInteractive({ useHandCursor: true });
    // it floats to the side, out of the way of the next rival; with REDUCED MOTION it stands there from the start
    const calm = this.scene.registry?.get('reducedMotion') === true;
    if (calm) c.setX(x + 162);
    else {
      this.scene.tweens.add({ targets: c, x: x + 162, duration: 450, ease: 'Back.easeOut' });
      this.scene.tweens.add({ targets: c, y: y - 14, yoyo: true, repeat: -1, duration: 600, ease: 'Sine.easeInOut' });
    }
    const star = { c, id, calm, until: this.nowFn() + STAR_MS };
    this.stars.add(star);
    c.once('pointerdown', () => this._take(star));
    return id;
  }
}
