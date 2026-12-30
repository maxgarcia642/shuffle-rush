/**
 * TourScene.js (v2.6) — the map of the tour: nine stages to choose from, and the notes the stars have opened.
 * Mouse, touch, or the keyboard alone: arrows choose, ENTER starts, ESC goes back; below the stages the arrows choose the notes.
 */
import Phaser from 'phaser';
import ThemeManager from './ThemeManager.js';
import GlassUI from './GlassUI.js';
import { bakeNotes } from './StageArt.js';
import { STAGES, TWISTS, NOTE_SKINS, Tour, NoteSkin } from './Tour.js';
import { words, starRow, GOLD } from './TourView.js';

const CARD = { w: 304, h: 158, gapX: 16, gapY: 14, top: 104 }, COLS = 3;
const css = (c) => '#' + c.toString(16).padStart(6, '0');

export default class TourScene extends Phaser.Scene {
  constructor() { super({ key: 'TourScene' }); }

  create() {
    const { width, height } = this.scale; this.leaving = false; ThemeManager.init(this.registry);
    const music = this.sound.get('bgm-menu') || (this.cache.audio.exists('bgm-menu') ? this.sound.add('bgm-menu', { loop: true, volume: 0.5 }) : null); if (music) { if (!music.isPlaying) music.play(); music.setVolume?.(0.5); }
    bakeNotes(this, NOTE_SKINS.flatMap(s => s.shapes));
    const back = this.add.graphics(); back.fillStyle(0x120726, 1); back.fillGradientStyle(0x1a0b36, 0x1a0b36, 0x05030c, 0x05030c, 1); back.fillRect(0, 0, width, height);
    words(this, width / 2, 46, 'THE TOUR', 58, { font: 'Impact, "Arial Black", sans-serif' });
    this.total = Tour.total(); words(this, width - 116, 46, `${this.total} / ${STAGES.length * 3}`, 28, { color: '#ffd84a' }); this.add.star(width - 196, 44, 5, 9, 20, GOLD);
    GlassUI.button(this, 86, 46, 130, 48, 'BACK', { color: 0x4b3aa8, fontSize: '20px', onClick: () => this.leave('MenuScene') });
    const left = (width - COLS * CARD.w - (COLS - 1) * CARD.gapX) / 2, saved = Tour.read();
    this.cards = STAGES.map((stage, i) => this.card(stage, i + 1, saved[i], left + (i % COLS) * (CARD.w + CARD.gapX), CARD.top + Math.floor(i / COLS) * (CARD.h + CARD.gapY)));
    this.skins = NOTE_SKINS.map((skin, i) => this.skin(skin, 176 + i * 224, height - 74)); words(this, 512, height - 126, 'NOTES', 18, { color: '#cfe8ff' });
    this.mark = this.add.graphics().setDepth(5); this.at = Tour.next() - 1; this.select(this.at);
    this.input.keyboard?.on('keydown', (e) => this.key(e)); this.cameras.main.fadeIn(250, 0, 0, 0);
  }

  /** One stage: its colours, name, twist, stars and best score. A closed one says what opens it. */
  card(stage, n, saved, x, y) {
    const theme = ThemeManager.get(stage.theme), open = Tour.open(n), g = this.add.graphics(), mid = x + CARD.w / 2, [a, , c] = theme.lanes, dark = (hex, k) => { const o = Phaser.Display.Color.IntegerToRGB(hex); return Phaser.Display.Color.GetColor(o.r * k, o.g * k, o.b * k); };
    // (without WebGL there are no gradients, and the plain colour before one is what is seen)
    if (open) g.fillStyle(dark(a, 0.32), 1).fillGradientStyle(dark(a, 0.5), dark(c, 0.5), dark(a, 0.18), dark(c, 0.18), 1); else g.fillStyle(0x17122a, 1); g.fillRect(x, y, CARD.w, CARD.h); g.lineStyle(3, open ? a : 0x3a3355, 1); g.strokeRect(x, y, CARD.w, CARD.h);
    words(this, x + 26, y + 26, String(n), 34, { font: 'Impact, "Arial Black", sans-serif', color: open ? '#ffffff' : '#8d85a8' }); words(this, mid + 18, y + 26, stage.name, 26, { font: 'Impact, "Arial Black", sans-serif', wide: CARD.w - 74, color: open ? '#ffffff' : '#8d85a8' });
    if (open) {
      words(this, mid, y + 66, stage.twists.length > 1 ? 'Everything at once.' : stage.twists.length ? TWISTS[stage.twists[0]] : 'Find the beat and keep it.', 17, { wide: CARD.w - 20, color: '#f3efff' });
      starRow(this, mid, y + 101, saved.stars, 17, 44); words(this, mid, y + 138, saved.score ? `BEST ${saved.score.toLocaleString('en-US')}` : `${stage.crew.length} RIVALS`, 17, { color: '#cfe8ff' });
    } else words(this, mid, y + 92, `CLEAR STAGE ${n - 1} FIRST`, 18, { color: '#a59dc0' });
    this.tap(this.add.zone(mid, y + CARD.h / 2, CARD.w, CARD.h).setInteractive({ useHandCursor: open }), n - 1);
    return { x, y, w: CARD.w, h: CARD.h, open, go: () => this.leave('GameScene', { stage: n }) };
  }

  /** A set of notes: its three shapes, or how many stars it takes. */
  skin(skin, x, y) {
    const open = skin.stars <= this.total, now = NoteSkin.get().id === skin.id, w = 208, h = 76, box = { x: x - w / 2, y: y - h / 2, w, h, open, go: () => { if (NoteSkin.set(skin.id)) this.scene.restart(); } }, g = this.add.graphics();
    g.fillStyle(now ? 0x2b2150 : 0x120d22, 1); g.fillRect(box.x, box.y, w, h); g.lineStyle(now ? 3 : 2, now ? GOLD : open ? 0x8f7bff : 0x3a3355, 1); g.strokeRect(box.x, box.y, w, h);
    skin.shapes.forEach((shape, i) => { const c = open ? ThemeManager.current.lanes[i] : 0x4a4560, k = 0.36; this.add.image(x + (i - 1) * 50, y - 10, 'sr-note-' + shape).setScale(k).setTint(c); if (open) this.add.image(x + (i - 1) * 50, y - 10, 'sr-gloss-' + shape).setScale(k); });
    words(this, x, y + 25, open ? (now ? `${skin.label}: ON` : skin.label) : `${skin.stars} STARS`, 15, { color: now ? '#ffd84a' : open ? '#ffffff' : '#a59dc0' });
    this.tap(this.add.zone(x, y, w, h).setInteractive({ useHandCursor: open }), STAGES.length + NOTE_SKINS.indexOf(skin)); return box;
  }
  /** A place is chosen by a press and a release on it. A button that is still held from the page before does not count. */
  tap(zone, i) {
    let down = false; zone.on('pointerover', () => this.select(i)); zone.on('pointerout', () => { down = false; });
    zone.on('pointerdown', () => { down = true; }); zone.on('pointerup', () => { if (!down) return; down = false; this.select(i); this.press(); });
  }

  get places() { return [...this.cards, ...this.skins]; }
  select(i) {
    const p = this.places[i]; if (!p) return; if (i !== this.at) this.click(0.15); this.at = i;
    this.mark.clear().lineStyle(5, 0xffffff, 1).strokeRect(p.x - 4, p.y - 4, p.w + 8, p.h + 8);
  }
  press() { const p = this.places[this.at]; if (this.leaving || !p) return; if (p.open) { this.click(0.3); p.go(); } else { this.click(0.1); if (!this.registry.get('reducedMotion')) this.cameras.main.shake(120, 0.003); } }
  click(volume) { if (this.cache.audio.exists('menu-click')) this.sound.play('menu-click', { volume: volume * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) }); }
  key(e) {
    const n = STAGES.length, i = this.at, notes = i >= n; if (e.code === 'Escape') { if (!e.repeat) this.leave('MenuScene'); return; } if (!e.repeat && (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space')) { e.preventDefault?.(); this.press(); return; }
    if (e.code === 'ArrowRight') this.select(Math.min(n + NOTE_SKINS.length - 1, i + 1)); else if (e.code === 'ArrowLeft') this.select(Math.max(0, i - 1));
    else if (e.code === 'ArrowDown') { if (!notes) this.select(i + COLS < n ? i + COLS : n + Math.min(NOTE_SKINS.length - 1, i % COLS)); } else if (e.code === 'ArrowUp') this.select(notes ? n - COLS + Math.min(COLS - 1, i - n) : Math.max(i % COLS, i - COLS));
  }
  leave(scene, data) {
    if (this.leaving) return; this.leaving = true; if (scene === 'GameScene') { const music = this.sound.get('bgm-menu'); if (music?.isPlaying) this.tweens.add({ targets: music, volume: 0, duration: 260 }); }
    this.cameras.main.fadeOut(280, 0, 0, 0); this.time.delayedCall(290, () => { if (scene === 'GameScene') this.sound.get('bgm-menu')?.stop(); this.scene.start(scene, data); });
  }
}
