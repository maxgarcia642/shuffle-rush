import Phaser from 'phaser';

/**
 * Conductor — Web Audio master clock for Shuffle Rush.
 * Replaces the Phaser-timer heartbeat with the "Tale of Two Clocks" pattern
 * (cwilso/metronome): a light setInterval scheduler that places beats on the
 * AudioContext clock inside a lookahead window, so beats never drift with
 * frame drops. Drop-in compatible with the old RhythmSystem API:
 *   new Conductor(scene, 120) · start() · stop() · setBPM(n) · .beatInterval
 *   .on('beat', fn)
 * New capabilities: nowMs() (audio-clock ms), syncToPhaserSound(), setOffset(),
 * judge(). All gameplay judgment should read nowMs(), never scene.time.now.
 */
export default class Conductor extends Phaser.Events.EventEmitter {
  constructor(scene, bpm = 120) {
    super();
    this.scene = scene;
    this.bpm = bpm;
    this.offsetMs = 0;                                  // beat-grid offset from track analysis
    this.userLatencyMs = Number(scene?.registry?.get('latencyOffsetMs')) || 0; // calibration
    this._ctx = null;
    this._running = false;
    this._lookaheadMs = 25;                             // scheduler tick
    this._scheduleAheadS = 0.12;                        // schedule window (~120ms)
    this._nextBeatTime = 0;                             // audio-clock seconds
    this._beatNumber = 0;
    this._timer = null;
    this._boundSound = null;
    this._ownsCtx = false;                              // true when WE made the AudioContext (destroy() then closes it)
    this._gen = 0;                                      // raised by start/stop/re-sync: beats queued before it never fire
  }

  /** ms per beat — legacy name kept because GameScene reads it. */
  get beatInterval() { return 60000 / this.bpm; }

  get ctx() {
    if (!this._ctx) {
      const sm = this.scene && this.scene.sound;
      if (sm && sm.context && typeof sm.context.currentTime === 'number') {
        this._ctx = sm.context;                          // reuse Phaser's WebAudio context
      } else if (typeof AudioContext !== 'undefined') {
        this._ctx = new AudioContext(); this._ownsCtx = true;
      } else if (typeof webkitAudioContext !== 'undefined') {
        this._ctx = new webkitAudioContext(); this._ownsCtx = true;   // eslint-disable-line no-undef
      }
    }
    return this._ctx;
  }

  /** Audio-clock time in seconds (falls back to game clock only if WebAudio is absent). */
  now() {
    const c = this.ctx;
    if (c) return c.currentTime;
    return (this.scene ? this.scene.time.now : Date.now()) / 1000;
  }

  /** Audio-clock time in ms, with the user's calibration offset applied. */
  nowMs() { return this.now() * 1000 - this.userLatencyMs; }

  start() {
    if (this._running) return;
    const c = this.ctx;
    if (c && c.state === 'suspended') { try { c.resume(); } catch (e) { /* gesture-gated */ } }
    this._running = true;
    this._gen++;
    this._beatNumber = 0;
    this._nextBeatTime = this.now() + 0.1;
    this._timer = setInterval(() => this._schedule(), this._lookaheadMs);
    this._schedule();
  }

  stop() {
    this._running = false;
    this._gen++;
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
  }

  _schedule() {
    if (!this._running) return;
    const horizon = this.now() + this._scheduleAheadS;
    while (this._nextBeatTime < horizon) {
      this._emitAt(this._nextBeatTime, this._beatNumber);
      this._beatNumber++;
      this._nextBeatTime += 60 / this.bpm;               // reads CURRENT bpm — setBPM keeps phase
    }
  }

  _emitAt(atTime, beat) {
    const delayMs = Math.max(0, (atTime - this.now()) * 1000);
    const gen = this._gen;                               // a pause/resume or re-sync inside the 120 ms window must not let old beats through
    setTimeout(() => { if (this._running && gen === this._gen) this.emit('beat', { beat, atTime }); }, delayMs);
    // NOTE: the setTimeout jitter (±few ms) affects VISUAL beat events only.
    // Judgment never uses event timing — it compares against nowMs() directly.
  }

  /** Tempo change WITHOUT phase reset — the old system restarted its timer here. */
  setBPM(newBPM) {
    const n = Number(newBPM);
    if (!n || n <= 0 || n === this.bpm) return;
    this.bpm = Math.max(40, Math.min(300, n));
  }

  /** First-beat offset (seconds) from BeatDetector.detectBeatGrid. */
  setOffset(offsetSec) { this.offsetMs = (Number(offsetSec) || 0) * 1000; }

  /**
   * Put the beat grid on a playing Phaser sound (call after sound.play(), sound.setRate() or resume()).
   * gridOffsetSec = the song's first beat, in SONG seconds. rate = its playback rate (v2.4): this.bpm
   * is what the player hears, so one grid step is 60/bpm × rate seconds of song.
   */
  syncToPhaserSound(sound, gridOffsetSec = 0, { rate = 1 } = {}) {
    this._boundSound = sound || null;
    this.setOffset(gridOffsetSec);
    const off = Number(gridOffsetSec) || 0;
    const r = rate > 0 ? rate : 1;
    this._gen++;
    if (sound && typeof sound.seek === 'number' && sound.isPlaying) {
      const pos = sound.seek;
      const wait = ConductorMath.secondsToNextLine(pos, this.bpm, off, r);
      this._beatNumber = Math.round((pos + wait * r - off) / (60 / this.bpm * r));   // the song's own beat count
      this._nextBeatTime = this.now() + wait;
    } else {
      this._beatNumber = 0;
      this._nextBeatTime = this.now() + Math.max(0.05, off / r);
    }
  }

  /** Where we are inside the current beat, 0..1 (0 = on the beat), as the player hears it. For visuals. */
  beatPhase() {
    const x = (this.nowMs() / 1000 - this._nextBeatTime) / (60 / this.bpm);
    return x - Math.floor(x);
  }

  judge(deltaMs, windows) { return ConductorMath.judge(deltaMs, windows || Conductor.DEFAULT_WINDOWS); }

  destroy() {
    this.stop(); this.removeAllListeners(); this._boundSound = null;
    if (this._ownsCtx && this._ctx) { try { this._ctx.close(); } catch (e) { /* already closed */ } }
    this._ctx = null; this._ownsCtx = false;
  }
}

/** Shipped-feel defaults (matches the live 100/200/300ms tiers); Settings can scale. */
Conductor.DEFAULT_WINDOWS = { perfect: 100, good: 200, ok: 300 };

/**
 * How many ms ago a key or finger went down. A press waits for the next frame before the game sees it: 5 to 9 ms
 * as a rule at 60 frames a second, about 50 at 16, over 200 when a device can hardly keep up. The player should
 * not pay for that, so whatever turns a press into a time on the audio clock takes this off.
 * event: a DOM event, a Phaser pointer, or null.
 */
export function inputAge(event, now = performance.now()) {
  const dom = event && event.event ? event.event : event, age = dom && dom.timeStamp > 0 ? now - dom.timeStamp : 0;
  return age > 0 && age < 600 ? age : 0;                 // anything else is a clock that counts from somewhere else
}

/** Pure math — unit-testable without Phaser or WebAudio. */
export const ConductorMath = {
  beatLenMs(bpm) { return 60000 / bpm; },
  /** Signed distance (ms) from time t to the nearest grid line. */
  gridDelta(tMs, bpm, offsetMs = 0) {
    const bl = 60000 / bpm;
    let p = ((tMs - offsetMs) % bl + bl) % bl;
    return p > bl / 2 ? p - bl : p;
  },
  judge(deltaMs, w) {
    const d = Math.abs(deltaMs);
    if (d <= w.perfect) return 'perfect';
    if (d <= w.good) return 'good';
    if (d <= w.ok) return 'ok';
    return 'miss';
  },
  /** Marker fall progress 0..1 (clamped to maxOver) from conductor time. */
  markerProgress(targetTimeMs, nowMs, travelTimeMs, maxOver = 1.15) {
    if (!travelTimeMs) return 1;
    const p = 1 - (targetTimeMs - nowMs) / travelTimeMs;
    return Math.max(0, Math.min(maxOver, p));
  },
  /** Real seconds until the song reaches its next grid line, when it plays at `rate` and `bpm` is what you hear. */
  secondsToNextLine(songPosS, bpm, offsetS = 0, rate = 1, minWaitS = 0.02) {
    const step = 60 / bpm * rate;                        // one grid step in song seconds
    const since = ((songPosS - offsetS) % step + step) % step;
    let wait = ((step - since) % step) / rate;
    if (wait <= minWaitS) wait += step / rate;           // too close to schedule: take the one after
    return wait;
  },
  /**
   * v2.4 — play a song at a target tempo with the notes still on its beat. The music speeds up with
   * the run (never below its own speed, at most maxRate). When double time is nearer to the target
   * than that ceiling, notes come twice per song beat and the music drops back to its own speed.
   * → { rate, subdivide, bpm }; bpm = beats per minute heard and played, never above 300.
   */
  tempoPlan(songBpm, targetBpm, maxRate = 1.5) {
    const song = Math.max(40, Math.min(300, Number(songBpm) || 120));
    const target = Math.max(song, Math.min(300, Number(targetBpm) || song));
    let best = null;
    for (const subdivide of [1, 2, 4]) {
      const base = song * subdivide;
      if (base > 300) break;
      const rate = Math.max(1, Math.min(maxRate, target / base, 300 / base));
      const bpm = base * rate;
      const off = Math.abs(bpm - target);
      if (!best || off < best.off - 1e-6) best = { rate, subdivide, bpm, off };
    }
    return { rate: best.rate, subdivide: best.subdivide, bpm: best.bpm };
  },
  /** Whole beats a note needs so it LANDS on a beat, however long it takes to fall. */
  beatsAhead(travelMs, beatMs) { return Math.max(1, Math.ceil(travelMs / beatMs - 1e-6)); },
  /** A note already falling when the tempo changes keeps its place in the song. ratio = old rate / new rate. */
  retime(targetMs, nowMs, ratio) { return targetMs > nowMs ? nowMs + (targetMs - nowMs) * ratio : targetMs; }
};
