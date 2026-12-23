import Dancer from './Dancer.js';

/** You, on the left. */
export default class Player extends Dancer {
  constructor(scene, x, y) {
    super(scene, x, y, { dir: 1, tint: 0x00ffff, health: 50, role: 'playAs', name: 'YOU', bar: 0x00ff66, meter: 0x00ffff, sign: '+' });
  }
  /** The small bar: full = +10 HP. */
  updateHealProgress(current, max) { this._meterTo(current, max); }
  attack() { this._swap(); this._lunge(300); }
  _colourBar() { const k = this.health / this.maxHealth; this.healthBar.setFillStyle(k > 0.5 ? 0x00ff66 : k > 0.25 ? 0xffe600 : 0xff3344); }
  heal(amount) {
    this._hpTo(this.health + amount); this._colourBar();
    this._flash(0x00ff66, 0.3); this._floatText(`+${amount} HP`, '#4dff88'); this._hearts();
    this.checkLowHealth();
  }
  takeDamage(amount) {
    this._hpTo(this.health - amount); this._colourBar();
    this._flash(0xff2244, 0.25); this.shake = 1;
    this.checkLowHealth();
  }
  /** The alarm goes off at 20% or less. */
  checkLowHealth() { this.scene?.setLowHealthState?.(this.health / this.maxHealth <= 0.2); }
}
