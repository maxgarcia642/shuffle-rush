/**
 * PowerupView.js (v2.6) — what a power-up looks like: the star that waits to be caught, and a badge for everything that is at work.
 * What a power-up does is in Powerups.js.
 */
import { bakeNotes, ensureStageArt } from './StageArt.js';

/** Each one has a shape of its own, and all but the shield a sign on it, so that it is known without its colour. */
export const LOOKS = {
  time_dilator: ['circle', '↔'],
  groove_shield: ['shield', ''],
  double_down: ['burst', '×2'],
  combo_keeper: ['hexagon', '∞'],
  second_wind: ['heart', '+'],
  slow_groove: ['jewel', '↓']
};
const label = (scene, x, y, text, size, color = '#ffffff') => scene.add.text(x, y, text, { fontFamily: 'Arial, sans-serif', fontStyle: 'bold', fontSize: `${size}px`, color, stroke: '#000000', strokeThickness: 4 });

/** The shape in its colour, its gloss and its sign, around (0, 0). k: 1 is 100 px wide. */
function icon(scene, id, colour, k) {
  const [shape, sign] = LOOKS[id]; ensureStageArt(scene); bakeNotes(scene, [shape]);
  const parts = [scene.add.image(0, 0, 'sr-note-' + shape).setScale(k).setTint(colour), scene.add.image(0, 0, 'sr-gloss-' + shape).setScale(k)];
  if (sign) parts.push(scene.add.text(0, 0, sign, { fontFamily: 'Arial, sans-serif', fontStyle: 'bold', fontSize: `${Math.round(54 * k)}px`, color: '#10081e' }).setOrigin(0.5));
  return parts;
}

/** Fills the container of a star: what it is, and how to catch it. */
export function dressStar(scene, c, id, def) {
  const halo = scene.add.image(0, 0, 'sr-glow').setTint(def.color).setAlpha(0.8).setScale(0.55).setBlendMode('ADD');
  c.add([halo, ...icon(scene, id, def.color, 0.62), label(scene, 0, 47, def.label, 14).setOrigin(0.5), label(scene, 0, 65, scene.isMobile ? 'TAP IT' : 'ENTER', 13, '#ffe27a').setOrigin(0.5)]);
}

/** On the left, under the score: what is at work, and how much of it is left. */
export class PowerupBadges {
  constructor(scene, defs) { Object.assign(this, { scene, defs, shown: new Map() }); }
  update() {
    const active = this.scene.powerups?.active() || []; if (!active.length && !this.shown.size) return;
    for (const [id, b] of this.shown) if (!active.some(a => a.id === id)) { b.c.destroy(); this.shown.delete(id); }
    active.forEach(({ id, left }, i) => { const b = this.shown.get(id) || this._make(id, i), to = 142 + i * 52; b.c.y += (to - b.c.y) * 0.25; if (b.bar) b.bar.setScale(Math.max(0, left), 1); });
  }
  _make(id, i) {
    const { scene } = this, def = this.defs[id], c = scene.add.container(40, 142 + i * 52).setDepth(60), bar = def.durationMs ? scene.add.rectangle(30, 12, 104, 6, def.color).setOrigin(0, 0.5) : null;
    c.add([...icon(scene, id, def.color, 0.4), label(scene, 30, bar ? -5 : 0, def.label, 13).setOrigin(0, 0.5)]); if (bar) c.add([scene.add.rectangle(29, 12, 106, 8, 0x000000, 0.6).setOrigin(0, 0.5), bar]);
    const b = { c, bar }; this.shown.set(id, b); return b;
  }
}
