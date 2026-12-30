import Dancer from './Dancer.js';
import { bakeNotes } from './StageArt.js';

/** Your rival, on the right. Every one you beat sends in a tougher one. */
export default class Enemy extends Dancer {
  constructor(scene, x, y, maxHealth = 100) {
    super(scene, x, y, { dir: -1, tint: 0xff0066, health: maxHealth, role: 'playAgainst', name: scene.tour ? scene.tour.rival(scene.enemiesDefeated || 0) : `RIVAL ${(scene.enemiesDefeated || 0) + 1}`, bar: 0xff2244, meter: 0xffaa00, sign: '–' });
    if (scene.tour?.boss(scene.enemiesDefeated || 0)) this._crown();
  }

  /** The boss of a stage (v2.6): bigger, with its name in gold under a crown. */
  _crown() {
    bakeNotes(this.scene, ['crown']); this.big = 1.22; this.nameText.setColor('#ffd84a');
    this.crown = this.scene.add.image(this.nameText.x, this.nameText.y - 27, 'sr-note-crown').setTint(0xffd84a).setScale(0.3); this.parts.push(this.crown);
  }
  /** At half its health the boss turns it up: it glows and jumps with all it has, whatever the player's combo is. */
  rage() { this.raging = true; this.combo = 1; this._flash(0xff3b3b, 0.7); this.burstT = 0; }
  setComboIntensity(k) { super.setComboIntensity(this.raging ? 1 : k); }
  update(ms, beat) { super.update(ms, beat); if (this.crown && !this.gone && !this.calm) this.crown.setRotation(0.13 * Math.sin(Math.PI * (beat.n + beat.phase))); }
  /** The small bar: full = a counter-attack. */
  updateMissProgress(current, max) { this._meterTo(current, max); }
  attack() { this._swap(); this._lunge(400); }
  takeDamage(amount) {
    this._hpTo(this.health - amount); this._swap();
    this._flash(0xffffff, 0.25); this.shake = 1;
    if (this.health <= 0) this.die();
  }
  die() {
    this.scene.sound.play('enemy-death', { volume: 0.6 * (this.scene._sfx ? this.scene._sfx() : 1) });
    this._leave();
    if (!this.crown) return;                                                                  // the crown stays behind
    if (this.calm) { this.crown.setY(this.baseY + 72).setAlpha(0); this.scene.tweens.add({ targets: this.crown, alpha: 1, duration: 500 }); }
    else this.scene.tweens.add({ targets: this.crown, y: this.baseY + 72, angle: 340, duration: 900, ease: 'Bounce.easeOut' });
  }
}
