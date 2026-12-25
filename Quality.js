/**
 * Quality (v2.4) — fewer lights where a device can't keep up. Notes on time matter more than beams.
 *
 * The big glowing shapes are cheap on a graphics chip and dear without one: drawn in software they took
 * three quarters of every frame. So there is a light show ("lite"): always when the browser has no WebGL,
 * and for the rest of the visit once a run stays below 25 frames a second for three seconds.
 */
const CANVAS = 1;                                        // Phaser.CANVAS

export const liteShow = (scene) => scene.registry.get('liteShow') === true || (scene.sys.game && scene.sys.game.renderer && scene.sys.game.renderer.type === CANVAS);

/** Feed it the time of every frame; frame() is true once, when the frames have been slow for long enough. */
export class SpeedWatch {
  constructor({ limitMs = 40, forMs = 3000, skipMs = 2000 } = {}) { Object.assign(this, { limitMs, forMs, skipMs, last: null, seen: 0, span: 0, frames: 0, done: false }); }
  frame(now) {
    const gap = this.last === null ? 0 : now - this.last; this.last = now;
    if (this.done || gap <= 0 || gap > 1000) { this.span = this.frames = 0; return false; }       // over a second: the tab was hidden
    this.seen += gap; if (this.seen < this.skipMs) return false;                                  // a scene that just started is still loading
    this.span += gap; this.frames++;
    if (this.span < this.forMs) return false;
    const slow = this.span / this.frames > this.limitMs; this.span = this.frames = 0;
    return (this.done = slow);
  }
}
