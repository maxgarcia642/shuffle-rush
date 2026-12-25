import Phaser from 'phaser';
import GlassUI from './GlassUI.js';

/**
 * PixelEditor (v2.4) — draw a dancer, or animate one, inside the Dancer Lab.
 *
 * It replaces the editor in ImageUploadScene, which had no frames, went back two strokes per UNDO, added
 * another set of pointer handlers each time it opened, and saved a white box around every drawing.
 * Empty pixels are transparent now. With two or more frames the drawing is saved as a looping animation,
 * just like an uploaded GIF; the frame before shows through faintly, to help line the next one up.
 */
export const GRID = 50;
export const EMPTY = -1;
export const MAX_FRAMES = 12;
const SPEEDS = [4, 6, 8, 12];                      // frames a second
const at = (x, y) => y * GRID + x;

/** Frames plus undo and redo; no Phaser in here. A snapshot shares every frame that did not change. */
export class PixelBook {
  constructor() { this.frames = [new Int32Array(GRID * GRID).fill(EMPTY)]; this.at = 0; this.undone = []; this.done = []; }
  get frame() { return this.frames[this.at]; }
  _snap() { return { frames: this.frames.slice(), at: this.at }; }
  /** Call once before each stroke, fill, or change to the frames. */
  begin() { this.done.push(this._snap()); if (this.done.length > 60) this.done.shift(); this.undone = []; this.frames[this.at] = this.frame.slice(); }
  _swap(from, to) { if (!from.length) return false; to.push(this._snap()); const s = from.pop(); this.frames = s.frames.slice(); this.at = s.at; return true; }
  undo() { return this._swap(this.done, this.undone); }
  redo() { return this._swap(this.undone, this.done); }

  set(x, y, colour) { if (x >= 0 && y >= 0 && x < GRID && y < GRID) this.frame[at(x, y)] = colour; }
  /** Every cell between two points, so a fast stroke has no gaps. */
  line(x0, y0, x1, y1, colour) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) this.set(Math.round(x0 + (x1 - x0) * i / steps), Math.round(y0 + (y1 - y0) * i / steps), colour);
  }
  fill(x, y, colour) {
    const old = this.frame[at(x, y)], todo = [[x, y]];
    if (old === colour) return;
    while (todo.length) {
      const [a, b] = todo.pop();
      if (a < 0 || b < 0 || a >= GRID || b >= GRID || this.frame[at(a, b)] !== old) continue;
      this.frame[at(a, b)] = colour; todo.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]);
    }
  }
  clear() { this.begin(); this.frame.fill(EMPTY); }
  addFrame() { if (this.frames.length >= MAX_FRAMES) return false; this.begin(); this.frames.splice(this.at + 1, 0, this.frame.slice()); this.at++; return true; }
  removeFrame() { if (this.frames.length < 2) return false; this.begin(); this.frames.splice(this.at, 1); this.at = Math.min(this.at, this.frames.length - 1); return true; }
  go(step) { const n = this.frames.length; this.at = (this.at + step + n) % n; }
  /** The part that has something in it, the same for every frame; null when all is empty. */
  bounds() {
    let x0 = GRID, y0 = GRID, x1 = -1, y1 = -1;
    for (const f of this.frames) f.forEach((c, i) => { if (c === EMPTY) return; const x = i % GRID, y = Math.floor(i / GRID); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
    return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  }
}

/** 100 colours: ten greys, then the rainbow in three strengths and three brightnesses. */
export function palette() {
  const out = Array.from({ length: 10 }, (_, i) => { const v = Math.round(i / 9 * 255); return (v << 16) | (v << 8) | v; });
  for (let i = 0; i < 90; i++) {
    const s = (70 + i % 3 * 15) / 100, l = (40 + Math.floor(i / 3) % 3 * 15) / 100, a = s * Math.min(l, 1 - l);
    const part = (n) => { const k = (n + i * 4 / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    out.push((part(0) << 16) | (part(8) << 8) | part(4));
  }
  return out;
}
const css = (c) => '#' + c.toString(16).padStart(6, '0');

export default class PixelEditor {
  /** onSave(book, framesPerSecond): called with something to save only. onClose(): always. */
  constructor(scene, { onSave, onClose }) {
    Object.assign(this, { scene, onSave, onClose });
    this.book = new PixelBook(); this.colour = 0x000000; this.tool = 'brush'; this.speed = 1; this.last = null; this.clock = 0; this.shown = -1;
    const { width: w, height: h } = scene.scale, cell = this.cell = 8, side = GRID * cell, add = scene.add;
    this.left = Math.round(w / 2 - side / 2); this.top = 92;
    this.box = add.container(0, 0).setDepth(12000);      // above the whole page behind, its CLEAR ALL button (10001) too: that one showed through, and a click reached it
    const put = (o) => { this.box.add(o); return o; };
    put(add.rectangle(w / 2, h / 2, w, h, 0x000000, 0.86).setInteractive());
    put(GlassUI.panel(scene, w / 2, h / 2, 880, 716, { alpha: 0.95 }));
    put(add.text(w / 2, 58, 'DRAW A DANCER', { fontSize: '32px', fontFamily: 'Impact, Arial', color: '#00ffff', stroke: '#000000', strokeThickness: 5 }).setOrigin(0.5));

    this.sheet = this._texture('sr-pixels', side, side); this.mini = this._texture('sr-pixels-mini', GRID, GRID);
    put(add.image(this.left, this.top, 'sr-pixels').setOrigin(0, 0));
    put(add.rectangle(w / 2, this.top + side / 2, side + 6, side + 6).setStrokeStyle(3, 0x00ffff, 0.8));
    this.zone = put(add.zone(this.left, this.top, side, side).setOrigin(0, 0).setInteractive({ cursor: 'crosshair' }));

    // tools on the left, frames on the right
    const button = (x, y, label, color, onClick, bw = 150) => put(GlassUI.button(scene, x, y, bw, 40, label, { color, fontSize: '17px', onClick }));
    const lx = this.left - 122, rx = this.left + side + 122;
    this.tools = [['brush', 'BRUSH', 0x00cc66], ['bucket', 'FILL', 0x0099ff], ['eraser', 'ERASER', 0xff7a00]].map(([id, label, colour], i) => {
      const mark = put(add.rectangle(lx, this.top + 24 + i * 52, 158, 48).setStrokeStyle(3, 0xffffff));
      button(lx, this.top + 24 + i * 52, label, colour, () => { this.tool = id; this._marks(); });
      return { id, mark };
    });
    button(lx, this.top + 206, 'UNDO', 0x7788aa, () => this.book.undo() && this._draw());
    button(lx, this.top + 258, 'REDO', 0x7788aa, () => this.book.redo() && this._draw());
    button(lx, this.top + 324, 'CLEAR', 0xff3355, () => { this.book.clear(); this._draw(); });

    put(add.rectangle(rx, this.top + 60, 122, 122, 0x1b2340).setStrokeStyle(2, 0xffffff, 0.5));
    this.preview = put(add.image(rx, this.top + 60, 'sr-pixels-mini').setDisplaySize(114, 114));
    this.label = put(add.text(rx, this.top + 142, '', { fontSize: '18px', fontFamily: 'Arial, sans-serif', fontStyle: 'bold', color: '#ffffff', stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5));
    put(GlassUI.arrow(scene, rx - 60, this.top + 142, '◀', () => { this.book.go(-1); this._draw(); }, { radius: 16 }));
    put(GlassUI.arrow(scene, rx + 60, this.top + 142, '▶', () => { this.book.go(1); this._draw(); }, { radius: 16 }));
    button(rx, this.top + 206, '+ FRAME', 0x00cc66, () => { if (this.book.addFrame()) this._draw(); else this._say(`${MAX_FRAMES} FRAMES IS THE MOST`); });
    button(rx, this.top + 258, '− FRAME', 0xff7a00, () => { if (this.book.removeFrame()) this._draw(); });
    this.speedButton = button(rx, this.top + 324, '', 0x9944ff, () => { this.speed = (this.speed + 1) % SPEEDS.length; this._marks(); });
    put(add.text(rx, this.top + 376, '+ FRAME copies this one.\nChange it a little: it moves!', { fontSize: '14px', fontFamily: 'Arial, sans-serif', color: '#ccddff', align: 'center' }).setOrigin(0.5));

    // the palette: one picture, one zone
    const box = 24, cols = 20, px = w / 2 - cols * box / 2, py = this.top + side + 14, colours = palette();
    const pal = this._texture('sr-palette', cols * box, 5 * box), pen = pal.getContext();
    colours.forEach((c, i) => { pen.fillStyle = css(c); pen.fillRect(i % cols * box + 1, Math.floor(i / cols) * box + 1, box - 2, box - 2); });
    pal.refresh();
    put(add.image(px, py, 'sr-palette').setOrigin(0, 0));
    this.chosen = put(add.rectangle(0, 0, box, box).setStrokeStyle(3, 0xffffff));
    this.place = () => { const i = Math.max(0, colours.indexOf(this.colour)); this.chosen.setPosition(px + i % cols * box + box / 2, py + Math.floor(i / cols) * box + box / 2); };
    put(add.zone(px, py, cols * box, 5 * box).setOrigin(0, 0).setInteractive({ useHandCursor: true })).on('pointerdown', (p) => {
      const c = colours[Math.floor((p.y - py) / box) * cols + Math.floor((p.x - px) / box)];
      if (c === undefined) return;
      this.colour = c; if (this.tool === 'eraser') this.tool = 'brush'; this._marks();
    });
    this.note = put(add.text(w / 2, 653, '', { fontSize: '24px', fontFamily: 'Impact, Arial', color: '#ffff00', stroke: '#000000', strokeThickness: 5 }).setOrigin(0.5));
    button(w / 2 - 110, 700, 'SAVE', 0x00cc66, () => this._save(), 190);
    button(w / 2 + 110, 700, 'CLOSE', 0xff3377, () => this.close(), 190);

    // drawing: these handlers live exactly as long as the editor
    const cellAt = (p) => [Math.floor((p.x - this.left) / cell), Math.floor((p.y - this.top) / cell)];
    this.zone.on('pointerdown', (p) => {
      const [x, y] = cellAt(p); this.book.begin();
      if (this.tool === 'bucket') this.book.fill(x, y, this.colour); else { this.last = [x, y]; this.book.line(x, y, x, y, this._ink()); }
      this._draw();
    });
    this._move = (p) => { if (!this.last) return; if (!p.isDown) { this.last = null; return; } const to = cellAt(p); if (to[0] === this.last[0] && to[1] === this.last[1]) return; this.book.line(...this.last, ...to, this._ink()); this.last = to; this._draw(); };
    this._up = () => { this.last = null; };
    this._keys = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase(), redo = key === 'y' || (key === 'z' && e.shiftKey);
      if (!redo && key !== 'z') return;
      e.preventDefault(); if (redo ? this.book.redo() : this.book.undo()) this._draw();
    };
    this._tick = (time, delta) => this._play(delta);
    scene.input.on('pointermove', this._move); scene.input.on('pointerup', this._up); scene.events.on('update', this._tick); scene.events.once('shutdown', this.close, this);
    window.addEventListener('keydown', this._keys);
    this._marks(); this._draw();
  }

  _texture(key, w, h) {
    const all = this.scene.textures; if (all.exists(key)) all.remove(key);
    const t = all.createCanvas(key, w, h); t.setFilter(Phaser.Textures.FilterMode.NEAREST); return t;
  }
  _ink() { return this.tool === 'eraser' ? EMPTY : this.colour; }
  _marks() { this.tools.forEach(t => t.mark.setVisible(t.id === this.tool)); this.speedButton.setLabel(`SPEED: ${SPEEDS[this.speed]}/s`); this.place(); }

  _draw() {
    const ctx = this.sheet.getContext(), c = this.cell, { frame, frames, at: n } = this.book, ghost = n > 0 ? frames[n - 1] : null;
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      const v = frame[at(x, y)];
      ctx.fillStyle = v !== EMPTY ? css(v) : (x + y) % 2 ? '#e3e6ee' : '#f4f6fb'; ctx.fillRect(x * c, y * c, c, c);
      if (v === EMPTY && ghost && ghost[at(x, y)] !== EMPTY) { ctx.globalAlpha = 0.22; ctx.fillStyle = css(ghost[at(x, y)]); ctx.fillRect(x * c, y * c, c, c); ctx.globalAlpha = 1; }
    }
    this.sheet.refresh(); this.shown = -1;
    this.label.setText(`${n + 1} / ${frames.length}`);
  }
  /** A message under the palette, for a moment. The Lab's own messages are behind this window. */
  _say(text) { this.note.setText(text); this.noteEnds = this.clock + 2500; }
  /** The small picture on the right plays the frames at the chosen speed. */
  _play(ms) {
    this.clock += ms; if (this.noteEnds && this.clock > this.noteEnds) { this.noteEnds = 0; this.note.setText(''); }
    const i = Math.floor(this.clock / 1000 * SPEEDS[this.speed]) % this.book.frames.length;
    if (i === this.shown) return;
    this.shown = i; paint(this.mini.getContext(), this.book.frames[i], { x: 0, y: 0, width: GRID, height: GRID }, 1); this.mini.refresh();
  }

  _save() {
    if (!this.book.bounds()) { this._say('DRAW SOMETHING FIRST'); return; }
    this.onSave(this.book, SPEEDS[this.speed]); this.close();
  }
  close() {
    if (!this.box) return;
    const s = this.scene;
    s.input.off('pointermove', this._move); s.input.off('pointerup', this._up); s.events.off('update', this._tick); s.events.off('shutdown', this.close, this);
    window.removeEventListener('keydown', this._keys);
    this.box.destroy(); this.box = null;
    this.onClose?.();
  }
}

function paint(ctx, frame, box, size) {
  ctx.clearRect(0, 0, box.width * size, box.height * size);
  for (let y = 0; y < box.height; y++) for (let x = 0; x < box.width; x++) {
    const v = frame[at(box.x + x, box.y + y)];
    if (v !== EMPTY) { ctx.fillStyle = css(v); ctx.fillRect(x * size, y * size, size, size); }
  }
}
/** The frames as pictures, cut to the drawing and big enough to stay crisp on stage. → [data URL] */
export function pixelPictures(book) {
  const box = book.bounds(); if (!box) return [];
  const size = Math.max(4, Math.floor(400 / Math.max(box.width, box.height)));
  return book.frames.map(f => {
    const c = Object.assign(document.createElement('canvas'), { width: box.width * size, height: box.height * size });
    paint(c.getContext('2d'), f, box, size);
    return c.toDataURL('image/png');
  });
}
