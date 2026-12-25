import { wordTexture } from './StageArt.js';

/**
 * Callouts (v2.4) — the words of a run. A judgment appears at the lane it belongs to, with EARLY or LATE
 * when it was not perfect. Everything else is announced above the lanes, one line at a time. They all
 * used to open in the middle of the screen, over the notes you had to read next.
 */
const JUDGED = { 'PERFECT!': 0xfff36b, 'GOOD!': 0x5dff9b, 'HIT!': 0x86d9ff, MISS: 0xff5f7a };
const WAITING = 4;

export default class Callouts {
  constructor(scene, x, y) {
    this.scene = scene;
    this.words = Array.from({ length: 6 }, () => ({ img: scene.add.image(0, 0, 'sr-dot').setDepth(1190).setVisible(false), t: 9 }));
    this.line = scene.add.text(x, y, '', { fontSize: '38px', fontFamily: 'Impact, Arial, sans-serif', color: '#ffffff', stroke: '#000000', strokeThickness: 7 }).setOrigin(0.5).setDepth(1200).setVisible(false);
    this.queue = []; this.now = null;
  }
  /** word: one of the four judgments. offMs: how late (+) or early (−) the key was. */
  judge(x, y, word, offMs = 0) {
    const w = this.words.reduce((a, b) => (b.t > a.t ? b : a)), hint = word === 'GOOD!' || word === 'HIT!' ? (offMs > 0 ? 'LATE' : 'EARLY') : '';
    w.t = 0; w.x = x; w.y = y;
    w.img.setTexture(wordTexture(this.scene, word, hint, JUDGED[word] ?? 0xffffff)).setPosition(x, y).setVisible(true);
  }
  /** One announcement. big = the moments of the run (a defeat, fever, a record): larger, and they stay longer. */
  say(text, colour = 0xffffff, { big = false } = {}) {
    if (this.now && this.now.text === text) { this.now.t = Math.min(this.now.t, 0.15); return; }
    if (this.queue.some(q => q.text === text)) return;
    this.queue.push({ text, colour, big, t: 0, hold: big ? 1.25 : 0.95 });
    if (this.queue.length > WAITING) this.queue.splice(Math.max(0, this.queue.findIndex(q => !q.big)), 1);   // too many: the oldest small one goes, a big one only when all are big
  }
  clear() { this.queue.length = 0; this.now = null; this.line.setVisible(false); }
  update(ms) {
    const dt = ms / 1000;
    for (const w of this.words) {
      if (w.t >= 0.55) { if (w.img.visible) w.img.setVisible(false); continue; }
      w.t += dt; const k = Math.min(1, w.t / 0.55), pop = w.t < 0.09 ? 0.65 + 0.5 * (w.t / 0.09) : 1.15 - 0.15 * Math.min(1, (w.t - 0.09) / 0.08);
      w.img.setPosition(w.x, w.y - 30 * (1 - (1 - k) ** 2)).setScale(pop).setAlpha(k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4);
    }
    if (this.now) {
      const n = this.now; n.t += dt;
      const end = this.queue.length ? Math.min(n.hold, 0.6) : n.hold, left = end - n.t;             // hurry when others wait
      if (left <= 0) { this.now = null; this.line.setVisible(false); }
      else this.line.setScale(n.fit * (n.t < 0.1 ? 0.6 + 5 * n.t : 1.1 - 0.1 * Math.min(1, (n.t - 0.1) / 0.1))).setAlpha(Math.min(1, left / 0.18));
    }
    if (!this.now && this.queue.length) {
      const n = (this.now = this.queue.shift());
      this.line.setText(n.text).setColor('#' + n.colour.toString(16).padStart(6, '0')).setVisible(true).setAlpha(1);
      n.fit = Math.min(n.big ? 1.3 : 0.85, 560 / Math.max(1, this.line.width));                       // never wider than the lanes leave room for
      this.line.setScale(n.fit * 0.6);
    }
  }
}
