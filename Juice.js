import Phaser from 'phaser';

/**
 * Juice — screen shake, hit-stop, floaters, bursts, beat pulse (v2).
 * Complements (does not replace) the scene's existing effect arsenal — this is
 * the reusable, settings-aware layer on top. All calls no-op when juiceOn is
 * false or particle density is 0. Hit-stop is tween/physics-safe: it scales
 * scene.time and tweens briefly rather than freezing the loop.
 */
import ThemeManager from './ThemeManager.js';
import { ensureStageArt, glyphTexture } from './StageArt.js';

export default class Juice {
  constructor(scene) {
    this.scene = scene;
    this.enabled = scene.registry?.get('juiceOn') !== false;
    this.density = Number(scene.registry?.get('particleDensity'));
    if (!Number.isFinite(this.density)) this.density = 1;      // 0 .. 1.5
    this._floaterTimer = null;
    this._hitstopTimer = null;
    this._hitstopPrev = null;
  }

  setEnabled(on) { this.enabled = !!on; this.scene.registry?.set('juiceOn', this.enabled); }
  setDensity(d) { this.density = Math.max(0, Math.min(1.5, d)); this.scene.registry?.set('particleDensity', this.density); }

  shake(intensity = 0.006, ms = 120) {
    if (!this.enabled) return;
    this.scene.cameras?.main?.shake(ms, intensity);
  }

  /** Brief global slowdown — reads as impact without freezing audio. */
  hitstop(ms = 70, scale = 0.25) {
    if (!this.enabled) return;
    const s = this.scene;
    if (s._juiceStopped) return;
    s._juiceStopped = true;
    this._hitstopPrev = { time: s.time.timeScale, tween: s.tweens.timeScale };
    s.time.timeScale = scale; s.tweens.timeScale = scale;
    this._hitstopTimer = setTimeout(() => this._endHitstop(), ms);
  }
  _endHitstop() {
    if (this._hitstopTimer) { clearTimeout(this._hitstopTimer); this._hitstopTimer = null; }
    const s = this.scene, prev = this._hitstopPrev;
    this._hitstopPrev = null;
    if (!prev || !s) return;
    if (s.time) s.time.timeScale = prev.time;
    if (s.tweens) s.tweens.timeScale = prev.tween;
    s._juiceStopped = false;
  }

  burst(x, y, color, n = 12, { reach = 220, ms = 650, size = 0.3, depth = 950 } = {}) {
    if (!this.enabled || this.density <= 0) return;
    ensureStageArt(this.scene);
    const t = ThemeManager.current;
    const count = Math.max(1, Math.round(n * this.density));
    for (let i = 0; i < count; i++) {
      const dot = this.scene.add.image(x, y, 'sr-disc').setScale(size * (0.4 + 0.6 * Math.random())).setTint(color ?? t.particle)
        .setDepth(depth).setBlendMode(Phaser.BlendModes.ADD);
      const a = Math.random() * Math.PI * 2, sp = reach * (0.27 + 0.73 * Math.random());
      this.scene.tweens.add({
        targets: dot,
        x: x + Math.cos(a) * sp, y: y + Math.sin(a) * sp - 30,
        alpha: 0, scale: 0.05, duration: ms * (0.55 + 0.45 * Math.random()),
        ease: 'Cubic.easeOut', onComplete: () => dot.destroy()
      });
    }
  }

  /** Themed floating glyphs (♪ ✦ …) drifting upward — ambient party energy. */
  startFloaters(everyMs = 900) {
    if (this._floaterTimer) return;
    this._floaterTimer = this.scene.time.addEvent({
      delay: everyMs, loop: true, callback: () => {
        if (!this.enabled || this.density <= 0) return;
        const { width, height } = this.scene.scale;
        const t = ThemeManager.current;
        const glyph = Phaser.Utils.Array.GetRandom(t.floaters);
        const txt = this.scene.add.image(Phaser.Math.Between(20, width - 20), height + 20, glyphTexture(this.scene, glyph))
          .setScale(Phaser.Math.FloatBetween(0.4, 0.85)).setAlpha(0.5).setDepth(1).setTint(t.particle);
        this.scene.tweens.add({
          targets: txt, y: -40, x: txt.x + Phaser.Math.Between(-60, 60),
          angle: Phaser.Math.Between(-40, 40), alpha: 0,
          duration: Phaser.Math.Between(3500, 6500), onComplete: () => txt.destroy()
        });
      }
    });
  }

  stopFloaters() { this._floaterTimer?.remove(); this._floaterTimer = null; }

  onBeat() {
    if (!this.enabled || this.scene.registry?.get('reducedMotion') === true) return;      // REDUCED MOTION promises no flashes
    // light beat accent beyond the scene's own camera punch: border flash
    const t = ThemeManager.current;
    const { width, height } = this.scene.scale;
    const g = this.scene.add.rectangle(width / 2, height / 2, width, height)
      .setStrokeStyle(4, t.beam, 0.35).setFillStyle(0, 0).setDepth(900);
    this.scene.tweens.add({ targets: g, alpha: 0, duration: 180, onComplete: () => g.destroy() });
  }

  destroy() { this.stopFloaters(); this._endHitstop(); }
}
