/**
 * Made-up songs whose tempo and first beat are known exactly, to judge the beat detector with (the real
 * tracks are licensed and not in the repo). Seeded: the same song every time.
 *   song({ style, bpm, offset, seconds, seed, introBars, vocals }) → an AudioBuffer look-alike
 */
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

const SR = 44100, TAU = 2 * Math.PI;
const add = (out, t, len, fn) => { const a = Math.max(0, Math.round(t * SR)), n = Math.round(len * SR); for (let i = 0; i < n && a + i < out.length; i++) out[a + i] += fn(i / SR, i / n); };
const kick = (o, t, g = 1) => add(o, t, 0.28, (x) => g * 0.95 * Math.sin(TAU * (48 * x + 110 / 38 * (1 - Math.exp(-x * 38)))) * Math.exp(-x * 13) + (x < 0.004 ? g * 0.3 * (1 - x / 0.004) : 0));
const noise = (o, t, len, g, r, hp, decay) => { let p = 0; add(o, t, len, (x) => { const w = r() * 2 - 1, h = w - p; p += h * hp; return g * h * Math.exp(-x * decay); }); };
const hat = (o, t, g, r) => noise(o, t, 0.05, 0.22 * g, r, 0.35, 70);
const snare = (o, t, g, r) => { noise(o, t, 0.2, 0.5 * g, r, 0.8, 22); add(o, t, 0.12, (x) => g * 0.35 * Math.sin(TAU * 190 * x) * Math.exp(-x * 28)); };
const bass = (o, t, len, f, g = 0.35) => add(o, t, len, (x, u) => { let s = 0; for (let h = 1; h < 6; h++) s += Math.sin(TAU * f * h * x) / h; return g * s * 0.5 * Math.min(1, x * 200) * Math.sqrt(1 - u); });
const pad = (o, t, len, f, g = 0.12) => add(o, t, len, (x, u) => g * (Math.sin(TAU * f * x) + Math.sin(TAU * f * 1.5 * x + 1) + Math.sin(TAU * f * 2.01 * x)) * Math.sqrt(Math.sin(Math.PI * u)));

const STYLES = {
  house(o, bt, b, r, at) { kick(o, at(b)); hat(o, at(b + 0.5), 1, r); if (b % 2) snare(o, at(b), 0.6, r); bass(o, at(b + 0.5), bt * 0.4, [55, 55, 65.4, 49][(b >> 2) % 4]); },
  dnb(o, bt, b, r, at) { const k = b % 4; if (!k) { kick(o, at(b)); kick(o, at(b + 2.5), 0.9); bass(o, at(b), bt * 3.5, 45, 0.3); } if (k % 2) snare(o, at(b), 1, r); hat(o, at(b), 0.8, r); hat(o, at(b + 0.5), 1, r); },
  hiphop(o, bt, b, r, at) { const k = b % 4; if (k % 2 === 0) kick(o, at(b)); if (k === 1) kick(o, at(b + 0.5), 0.7); if (k % 2) snare(o, at(b), 1, r); hat(o, at(b), 0.8, r); hat(o, at(b + 0.56), 0.8, r); if (!k) bass(o, at(b), bt * 2, 49); },
  dembow(o, bt, b, r, at) { kick(o, at(b)); snare(o, at(b + (b % 2 ? 0.5 : 0.75)), 0.9, r); hat(o, at(b + 0.5), 0.5, r); },
  pop(o, bt, b, r, at) { const k = b % 4; if (k % 2 === 0) kick(o, at(b)); else snare(o, at(b), 0.9, r); hat(o, at(b), 0.6, r); hat(o, at(b + 0.5), 0.6, r); bass(o, at(b), bt * 0.9, [55, 82.4, 73.4, 49][(b >> 2) % 4], 0.25); }
};

export function song({ style = 'house', bpm = 128, offset = 0.2, seconds = 40, seed = 1, introBars = 0, vocals = 0 }) {
  const r = rng(seed * 7919 + 13), out = new Float32Array(Math.round(seconds * SR)), bt = 60 / bpm;
  const at = (x) => offset + x * bt;
  for (let b = 0; b < Math.floor((seconds - offset) / bt); b++) {
    if (b < introBars * 4) { hat(out, at(b + 0.5), 0.7, r); if (b % 8 === 0) pad(out, at(b), bt * 8, 220, 0.16); continue; }
    STYLES[style](out, bt, b, r, at);
    if (b % 8 === 0) pad(out, at(b), bt * 8, [220, 196, 174.6, 233][(b >> 3) % 4]);
  }
  for (let t = 0.3; vocals && t < seconds - 0.5;) {                     // someone singing over it, not on the beat
    const l = 0.12 + r() * 0.5, f = 160 + r() * 240, g = vocals * (0.5 + r());
    add(out, t, l, (x, u) => { let s = 0; for (let h = 1; h < 8; h++) s += Math.sin(TAU * f * h * x * (1 + 0.004 * Math.sin(35 * x))) / h; return g * 0.3 * s * Math.sin(Math.PI * u); });
    t += l * (0.6 + r());
  }
  let peak = 1e-9; for (let i = 0; i < out.length; i++) { out[i] += (r() * 2 - 1) * 0.004; peak = Math.max(peak, Math.abs(out[i])); }
  for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, out[i] / peak * 1.4));   // clipped a little, as loud masters are
  return { length: out.length, sampleRate: SR, duration: seconds, numberOfChannels: 1, getChannelData: () => out };
}

/** How far (ms) the detected beat is from the real one at its worst, over the whole song. */
export function worstMiss(spec, grid) {
  const step = 60 / grid.bpm; let worst = 0;
  for (let t = spec.offset; t < spec.seconds - 0.5; t += 60 / spec.bpm) worst = Math.max(worst, Math.abs(grid.offset + Math.round((t - grid.offset) / step) * step - t));
  return worst * 1000;
}
