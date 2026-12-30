/**
 * TouchPads (v2.4) — three big pads for thumbs, under the stage on an upright phone.
 *
 * The stage is 4:3. On a phone held upright that leaves a strip 290 px high, with targets 58 px wide, and
 * nothing in the room below it. The pads fill that room, in the colours and shapes of the lanes. A tap on
 * one is the same as a tap on the lane's own target. Held sideways there is no room, and no pads.
 *
 * Plain DOM elements, so that they can lie outside the canvas; destroy() takes them away again.
 * v2.6: on all other pages a line stands there that says how to get a larger picture (turnHint).
 */
const LEAST = 110;                                       // px of free height that make pads worth showing
const css = (c) => '#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6);
const SHAPES = ['border-radius:50%', 'transform:rotate(45deg) scale(0.8);border-radius:12%', 'border-radius:16%'];

/** Where the pads go: under the canvas, as wide as the screen. null = no room. */
export function padArea(canvas, view) {
  const top = Math.max(0, Math.round(canvas.bottom)) + 10, height = Math.round(view.height - top - 14);
  return height >= LEAST && view.height > view.width ? { left: 8, top, width: view.width - 16, height: Math.min(height, 300) } : null;
}

/** Once for the whole game: while no run is on, an upright phone shows below the stage what helps. During a run the pads have that room. */
export function turnHint(game) {
  const line = document.createElement('div'); let run = null;
  line.dataset.srTurn = '1'; line.textContent = 'Turn the phone sideways for a larger picture';
  line.style.cssText = 'position:fixed;left:16px;right:16px;display:none;z-index:4;text-align:center;color:#c9b8ea;font:600 17px Arial,sans-serif;pointer-events:none';
  document.body.appendChild(line);
  const place = () => {
    const a = !run && game.canvas && window.matchMedia('(pointer: coarse)').matches ? padArea(game.canvas.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }) : null;
    line.style.display = a ? 'block' : 'none'; if (a) line.style.top = a.top + 22 + 'px';
  };
  game.scale.on('resize', place); window.addEventListener('resize', place);
  game.events.on('poststep', () => { const on = game.scene.isActive('GameScene'); if (on !== run) { run = on; place(); } });
}

export default class TouchPads {
  /** onTap(lane, event); lanes: [{ color }] */
  constructor(scene, lanes, onTap) {
    this.scene = scene; this.box = document.createElement('div'); this.box.dataset.srPads = '1';
    this.box.style.cssText = 'position:fixed;display:none;gap:8px;z-index:5;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent';
    this.pads = lanes.map((lane, i) => {
      const pad = document.createElement('div'), c = css(lane.color), shape = document.createElement('div');
      pad.setAttribute('role', 'button'); pad.setAttribute('aria-label', `Lane ${i + 1}`);
      pad.style.cssText = `flex:1;display:flex;align-items:center;justify-content:center;border:2px solid ${c}88;border-radius:22px;background:${c}14;touch-action:none;transition:background 0.18s`;
      shape.style.cssText = `width:56px;height:56px;box-sizing:border-box;border:5px solid ${c};pointer-events:none;${SHAPES[i % SHAPES.length]}`;
      pad.appendChild(shape); this.box.appendChild(pad);
      pad.addEventListener('pointerdown', (e) => { e.preventDefault(); this._light(pad, c); onTap(i, e); });
      return pad;
    });
    document.body.appendChild(this.box);
    this.place = this.place.bind(this);
    scene.scale.on('resize', this.place); window.addEventListener('resize', this.place); this.place();
  }
  _light(pad, c) { pad.style.transition = 'none'; pad.style.background = `${c}77`; requestAnimationFrame(() => { pad.style.transition = 'background 0.25s'; pad.style.background = `${c}14`; }); }
  get shown() { return this.box.style.display !== 'none'; }
  place() {
    const canvas = this.scene.game.canvas.getBoundingClientRect(), a = this.hidden ? null : padArea(canvas, { width: window.innerWidth, height: window.innerHeight });
    this.box.style.display = a ? 'flex' : 'none';
    if (a) for (const k of ['left', 'top', 'width', 'height']) this.box.style[k] = a[k] + 'px';
  }
  /** Out of the way while a menu is open. */
  show(on) { this.hidden = !on; this.place(); }
  destroy() { this.scene.scale.off('resize', this.place); window.removeEventListener('resize', this.place); this.box.remove(); }
}
