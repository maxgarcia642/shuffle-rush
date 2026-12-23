import Dancer from './Dancer.js';

/** Your rival, on the right. Every one you beat sends in a tougher one. */
export default class Enemy extends Dancer {
  constructor(scene, x, y, maxHealth = 100) {
    super(scene, x, y, { dir: -1, tint: 0xff0066, health: maxHealth, role: 'playAgainst', name: `RIVAL ${(scene.enemiesDefeated || 0) + 1}`, bar: 0xff2244, meter: 0xffaa00, sign: '–' });
  }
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
  }
}
