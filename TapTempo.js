/**
 * TapTempo (v2.4) — for songs whose beat the detector gets wrong: the player taps along, and that is
 * the beat from then on.
 *
 * It plays the song in a second sound, so the paused run keeps its place. Six taps or more make a
 * straight line (BeatDetector.gridFromTaps); the detector then looks only around that line, which turns
 * "roughly there" into "exactly there". The pad pulses on the beat it has found, so the player can see
 * whether it is right before saving. Saved per song in IndexedDB ('grid:<songKey>').
 */
import BeatDetector, { gridFromTaps } from './BeatDetector.js';
import MediaLibrary from './MediaLibrary.js';
import GlassUI from './GlassUI.js';
import { inputAge } from './Conductor.js';

export const gridKvKey = (songKey) => 'grid:' + songKey;
export const MIN_TAPS = 6;
/** A longer pause than this starts a new count: nobody holds a beat across it. */
const NEW_COUNT_AFTER_S = 2.5;

/** Where the song's beat is right now, 0..1. */
export function phaseAt(grid, songSeconds) {
  const x = (songSeconds - grid.offset) * grid.bpm / 60;
  return x - Math.floor(x);
}

/** The taps, and the beat they add up to. No Phaser in here: tests/engine.test.mjs runs it as it is. */
export class TapCounter {
  constructor(refine) { this.refine = refine; this.taps = []; this.grid = null; this._job = 0; }
  tap(songSeconds) {
    const last = this.taps[this.taps.length - 1];
    if (last !== undefined && (songSeconds - last > NEW_COUNT_AFTER_S || songSeconds < last)) this.taps.length = 0;
    this.taps.push(songSeconds);
    if (this.taps.length > 64) this.taps.shift();
    return this._update();
  }
  async _update() {
    const job = ++this._job, rough = gridFromTaps(this.taps, MIN_TAPS);
    if (!rough) { if (this.taps.length < MIN_TAPS) this.grid = null; return this.grid; }
    this.grid = { bpm: rough.bpm, offset: rough.offset, confidence: 1, tapped: true };
    const exact = this.refine ? await this.refine(rough) : null;
    if (job !== this._job) return this.grid;           // tapped again meanwhile: that answer counts
    // the detector may sharpen the player's beat, never replace it
    if (exact && exact.confidence > 0 && Math.abs(exact.bpm / rough.bpm - 1) < 0.045) {
      this.grid = { bpm: exact.bpm, offset: exact.offset, confidence: 1, tapped: true };
    }
    return this.grid;
  }
}

export default class TapTempo {
  constructor(scene, { track, from = 0, buffer = null, latencyMs = 0, onClose }) {
    this.scene = scene; this.track = track; this.latency = latencyMs / 1000; this.onClose = onClose; this.parts = [];
    this.counter = new TapCounter(buffer ? (near) => BeatDetector.detectBeatGrid(buffer, near) : null);
    const length = buffer ? buffer.duration : 0;
    this.sound = scene.sound.add(track.key, { volume: Math.max(0.3, scene.registry.get('musicVol') ?? 0.4), loop: true });
    this.sound.play({ seek: length && from > length - 20 ? 0 : from });
    this._build();
    this._key = (e) => { if (e.repeat) return; if (e.code === 'Escape') this.close(); else if (e.code === 'Enter') this._save(); else this._tap(e); };
    scene.input.keyboard?.on('keydown', this._key);
    this._tick = () => this._pulse();
    scene.events.on('update', this._tick);
  }

  _build() {
    const s = this.scene, { width, height } = s.scale, cx = width / 2, put = (o, d = 3201) => { this.parts.push(o.setDepth(d)); return o; };
    const say = (y, size, color, text) => put(s.add.text(cx, y, text, { fontSize: size + 'px', fontFamily: 'Arial', color, align: 'center', wordWrap: { width: width - 120 } }).setOrigin(0.5));
    put(s.add.rectangle(cx, height / 2, width, height, 0x05010f, 0.94), 3200).setInteractive();   // over the pause and music buttons (3000)
    put(s.add.text(cx, 84, 'TAP TEMPO', { fontSize: '56px', fontFamily: 'Impact, Arial', color: '#ffffff', stroke: '#9d00ff', strokeThickness: 8 }).setOrigin(0.5));
    say(138, 20, '#cfc4ff', `♪ ${this.track.title}`);
    this.ring = put(s.add.circle(cx, 350, 145).setStrokeStyle(6, 0x00ffff, 0.9));
    this.pad = put(s.add.circle(cx, 350, 130, 0x9d00ff, 0.9).setStrokeStyle(5, 0xffffff)).setInteractive({ useHandCursor: true });
    this.padText = put(s.add.text(cx, 350, 'TAP', { fontSize: '54px', fontFamily: 'Impact, Arial', color: '#ffffff', align: 'center' }).setOrigin(0.5), 3202);
    this.pad.on('pointerdown', (pointer) => this._tap(pointer));
    this.hint = say(576, 22, '#ffffff', 'Tap the circle, or any key, in time with the music.');
    const btn = (x, label, color, onClick) => put(GlassUI.button(s, x, 660, 220, 54, label, { color, fontSize: '20px', onClick }));
    this.saveBtn = btn(cx - 250, 'SAVE', 0x00aa55, () => this._save()).setAlpha(0.35);
    btn(cx, 'FIND IT FOR ME', 0x0077cc, () => this._automatic());
    btn(cx + 250, 'BACK', 0xcc0055, () => this.close());
  }

  _songSeconds() { return this.sound && this.sound.isPlaying ? this.sound.seek : null; }

  _tap(event) {
    const at = this._songSeconds();
    if (at === null || this._closed) return;
    this.scene.tweens.add({ targets: [this.pad, this.padText], scale: { from: 1.12, to: 1 }, duration: 140 });
    this.counter.tap(at - this.latency - inputAge(event) / 1000).then(() => this._show());   // what the player HEARD: less the calibration offset
    this._show();
  }
  _show() {
    if (this._closed) return;
    const n = this.counter.taps.length, g = this.counter.grid;
    this.saveBtn.setAlpha(g ? 1 : 0.35);
    this.padText.setText(g ? `${g.bpm.toFixed(1)}\nBPM` : n ? String(MIN_TAPS - n > 0 ? MIN_TAPS - n : '…') : 'TAP').setFontSize(g ? 46 : 54);
    this.hint.setText(g ? 'The circle now pulses on your beat. SAVE it, or keep tapping to correct it.'
      : n ? (n < MIN_TAPS ? 'Keep going…' : 'Those taps were not even enough. Keep going, it follows the latest ones.')
        : 'Tap the circle, or any key, in time with the music.');
  }
  _pulse() {
    const at = this._songSeconds(), g = this.counter.grid;
    if (at === null || !g) { this.ring.setScale(1); return; }
    const p = phaseAt(g, at - this.latency);
    this.ring.setScale(1.28 - 0.28 * p).setAlpha(1 - 0.7 * p);
  }

  /**
   * Stores this song's beat (null: forgets it). → true: go on. The browser can refuse (storage full or
   * switched off): that is said once and nothing else happens, so the player can try again; the second
   * time it goes on anyway, with a beat that lasts as long as the page.
   */
  async _store(value, sorry) {
    if (this._storing) return false;
    this._storing = true;
    const stored = (await MediaLibrary.setKV(gridKvKey(this.track.key), value)) || (value === null && !MediaLibrary.available());   // no storage: no kept beat to forget
    this._storing = false;
    if (stored || this._closed || this._saidNotStored) return !this._closed;
    this._saidNotStored = true; this.hint.setText(sorry);
    return false;
  }
  async _save() {
    const g = this.counter.grid;
    if (!g || this._closed) return;
    if (await this._store({ bpm: g.bpm, offset: g.offset }, 'The browser did not store this beat (its storage is full or switched off). SAVE again to play with it until you close the page.')) this.close(g);
  }
  /** Forget the tapped beat and let the detector decide. */
  async _automatic() {
    if (this._closed) return;
    this.hint.setText('Listening…');
    if (!(await this._store(null, 'The browser did not forget your tapped beat: it will be back when the page is loaded again. FIND IT FOR ME again to go on for now.'))) return;
    const buffer = this.sound && this.sound.audioBuffer;
    this.close(buffer ? await BeatDetector.detectBeatGrid(buffer) : null);
  }

  /** grid = the beat to play with from now on; nothing = leave it as it was. */
  close(grid = null) {
    if (this._closed) return;
    this._closed = true;
    this.scene.input.keyboard?.off('keydown', this._key);
    this.scene.events.off('update', this._tick);
    this.sound.stop(); this.sound.destroy(); this.sound = null;
    this.scene.tweens.killTweensOf(this.parts);
    this.parts.forEach(p => p.destroy()); this.parts = [];
    this.onClose?.(grid);
  }
}
