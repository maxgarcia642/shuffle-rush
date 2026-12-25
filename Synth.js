import { buildSamples } from './Zzfx.js';

/**
 * Synth (v2.4) — sounds and songs for when an asset file is missing.
 *
 * The recordings and the licensed songs live in Rosebud, not in the GitHub repo, so a fresh clone used
 * to stop at the first sound.play() of a file that was not there. Now it gets these instead. Where the
 * files exist, none of this runs. No Phaser here: tests check the songs in Node.
 */
const semitones = (n, root = 440) => root * 2 ** (n / 12);
const add = (into, sound, at, gain = 1) => { const from = Math.round(at); for (let i = 0; i < sound.length && from + i < into.length; i++) into[from + i] += sound[i] * gain; };
/** Several short notes after one another. → Float32Array */
function melody(rate, notes, seconds, sound) {
  const out = new Float32Array(Math.round(seconds * rate));
  for (const [at, note] of notes) add(out, buildSamples(rate, { ...sound, frequency: semitones(note) }), at * rate);
  let top = 0; for (const v of out) top = Math.max(top, Math.abs(v));             // notes that ring together must not clip
  if (top > 0.9) for (let i = 0; i < out.length; i++) out[i] *= 0.9 / top;
  return out;
}

export const EFFECTS = {
  'menu-click': (r) => buildSamples(r, { volume: 0.7, frequency: 880, sustain: 0.012, release: 0.05, shape: 1, slide: -4 }),
  'successful-hit': (r) => buildSamples(r, { volume: 0.8, frequency: 784, attack: 0.002, sustain: 0.05, release: 0.16, shape: 1, shapeCurve: 1.3, pitchJump: 392, pitchJumpTime: 0.05 }),
  'missed-hit': (r) => buildSamples(r, { volume: 0.7, frequency: 170, attack: 0.004, sustain: 0.05, release: 0.18, shape: 2, shapeCurve: 0.7, slide: -5, noise: 0.9 }),
  'healing': (r) => melody(r, [[0, 3], [0.08, 7], [0.16, 10], [0.24, 15]], 0.8, { volume: 0.5, attack: 0.01, sustain: 0.06, release: 0.4 }),
  'counterattack': (r) => buildSamples(r, { volume: 0.7, frequency: 150, attack: 0.01, sustain: 0.18, release: 0.3, shape: 2, slide: -1.5, noise: 0.3, repeatTime: 0.09, tremolo: 0.4 }),
  'enemy-death': (r) => buildSamples(r, { volume: 0.9, frequency: 240, attack: 0.002, sustain: 0.08, release: 0.5, shape: 3, shapeCurve: 1.6, slide: -3, noise: 1.4, sustainVolume: 0.7, decay: 0.06 }),
  'player-death': (r) => buildSamples(r, { volume: 1, frequency: 70, attack: 0.005, sustain: 0.2, release: 1, shape: 4, shapeCurve: 1.5, noise: 1, sustainVolume: 0.6, decay: 0.12 }),
  'game-over': (r) => melody(r, [[0, 3], [0.22, 0], [0.44, -4], [0.66, -9]], 2.1, { volume: 0.5, attack: 0.01, sustain: 0.14, release: 0.5, shape: 1 }),
  'severe-warning': (r) => melody(r, [[0, 2], [0.5, -4]], 1, { volume: 0.4, attack: 0.02, sustain: 0.3, release: 0.12, shape: 2, shapeCurve: 0.8 })
};

/** root: semitones from A. chords: steps from the root, one chord a bar, m = minor. */
export const SONGS = {
  'rave-planet': { bpm: 132, root: 0, chords: [[0, 'm'], [-4, ''], [3, ''], [-2, '']], lead: [0, 7, 12, 7, 15, 12, 7, 3], wave: 2 },
  'guns-n-drive': { bpm: 124, root: -5, chords: [[0, 'm'], [0, 'm'], [-4, ''], [-2, '']], lead: [0, 0, 12, 0, 10, 0, 7, 3], wave: 2 },
  'supercell': { bpm: 128, root: -3, chords: [[0, 'm'], [3, ''], [-2, ''], [5, 'm']], lead: [12, 7, 3, 7, 12, 15, 14, 7], wave: 1 },
  'dont-stop-me': { bpm: 120, root: 3, chords: [[0, ''], [-3, 'm'], [5, ''], [7, '']], lead: [4, 7, 12, 7, 16, 12, 7, 4], wave: 1 },
  'find-home': { bpm: 112, root: 5, chords: [[0, 'm'], [-4, ''], [-7, ''], [-2, '']], lead: [7, 12, 15, 19, 15, 12, 7, 3], wave: 0 },
  'fast-light': { bpm: 140, root: -2, chords: [[0, 'm'], [-2, ''], [-4, ''], [-5, 'm']], lead: [0, 12, 3, 12, 7, 12, 10, 12], wave: 2 },
  'bgm-menu': { bpm: 118, root: -4, chords: [[0, ''], [5, ''], [-3, 'm'], [7, '']], lead: [12, 7, 4, 7, 12, 16, 14, 7], wave: 1 }
};

/** A whole song: 4 bars of drums and bass, then more joins in. The first beat is at 0. → Float32Array */
export function renderSong(rate, { bpm, root, chords, lead, wave }, bars = 24) {
  const beat = 60 / bpm * rate, out = new Float32Array(Math.round(bars * 4 * beat)), made = new Map();
  const sound = (name, params) => { if (!made.has(name)) made.set(name, buildSamples(rate, params)); return made.get(name); };
  const kick = sound('kick', { volume: 0.95, frequency: 128, sustain: 0.05, release: 0.18, slide: -11, deltaSlide: 0.2, shape: 0 });
  const clap = sound('clap', { volume: 0.4, frequency: 900, attack: 0.002, sustain: 0.03, release: 0.14, shape: 1, noise: 6, filter: 900 });
  const hat = sound('hat', { volume: 0.22, frequency: 5200, attack: 0.001, sustain: 0.006, release: 0.05, shape: 1, noise: 4, filter: 4200 });
  const bass = (n) => sound('b' + n, { volume: 0.4, frequency: semitones(n, 55), attack: 0.004, sustain: 0.1, release: 0.09, shape: 2, filter: -520 });
  const stab = (n) => sound('s' + n, { volume: 0.1, frequency: semitones(n, 220), attack: 0.004, sustain: 0.07, release: 0.22, shape: 2, filter: -1900 });
  const tone = (n) => sound('l' + n, { volume: wave === 2 ? 0.1 : 0.17, frequency: semitones(n, 440), attack: 0.003, sustain: 0.05, release: 0.14, shape: wave, filter: wave === 2 ? -3000 : 0 });
  for (let bar = 0; bar < bars; bar++) {
    const at = bar * 4 * beat, [step, kind] = chords[bar % 4], base = root + step, part = Math.floor(bar / 4), quiet = part === 3, chord = [0, kind === 'm' ? 3 : 4, 7];
    for (let q = 0; q < 4; q++) {
      if (!quiet || bar % 4 === 3 || q === 0) add(out, kick, at + q * beat);
      if (q % 2 === 1 && !quiet) add(out, clap, at + q * beat);
      add(out, hat, at + (q + 0.5) * beat);
      if (part > 1) add(out, hat, at + (q + 0.25) * beat, 0.45);
      for (const e of [0.5, 0.75]) if (!quiet) add(out, bass(base + (e > 0.5 && q === 3 ? 12 : 0)), at + (q + e) * beat);
    }
    if (part > 0) for (const e of [0, 1.5, 3]) for (const c of chord) add(out, stab(base + c), at + e * beat);
    if (part > 1) lead.forEach((n, i) => add(out, tone(root + n + (i === 7 ? step % 12 : 0)), at + i * 0.5 * beat, quiet ? 0.7 : 1));
  }
  let top = 0.0001; for (const v of out) top = Math.max(top, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i] *= 0.85 / top;
  return out;
}

/** The sound for a key, or null when there is none. Songs take half the usual rate: half the work, half the memory. */
export function synthesize(key, rate = 44100) {
  if (EFFECTS[key]) return { rate, samples: EFFECTS[key](rate) };
  return SONGS[key] ? { rate: 22050, samples: renderSong(22050, SONGS[key]) } : null;
}
