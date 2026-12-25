// Test-only shim: Phaser's own ESM build exports a namespace (no default). esm.sh adds a
// default; we replicate that and expose the Game instance as window.__game for the harness.
// ?forceCanvas=1 swaps AUTO→CANVAS because headless Chromium's software WebGL runs at ~1 fps.
import * as NS from '/vendor/phaser.esm.js';
const Phaser = Object.assign({}, NS.default || NS);
const RealGame = Phaser.Game;
class SpyGame extends RealGame {
  constructor(cfg) {
    if (location.search.includes('forceCanvas')) cfg = { ...cfg, type: Phaser.CANVAS };
    super(cfg); window.__game = this;
  }
}
Phaser.Game = SpyGame;
export default Phaser;
