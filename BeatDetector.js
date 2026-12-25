/**
 * BeatDetector v3 — finds a song's tempo and first beat, exactly enough that the notes are still on
 * the beat when the song ends.
 *
 * v2 rounded the tempo to a whole number, so any song at, say, 125.4 BPM slid off the beat within
 * a minute, and it took its beats from the loudest half-seconds, which singing could win.
 *   1. onsets  — how much each 5 ms adds in the lows, mids and highs (hits, not loudness)
 *   2. tempo   — which spacing repeats over one to four beats (autocorrelation), 90–180 BPM
 *   3. lock    — the exact tempo that keeps the WHOLE song in step, to a few thousandths of a BPM
 *   4. phase   — where the beat falls: kick and snare count for more than hats
 *   5. fit     — a straight line through the hits nearest each beat
 * All plain maths on the samples: no OfflineAudioContext, so Node tests run what the browser runs.
 * The work is cut into short slices, so it can run during play without dropping frames.
 */
const FRAME_RATE = 200;            // onset frames per second
const MAX_SECONDS = 420;           // seven minutes say all there is to say about a tempo
const LOW_BPM = 90, HIGH_BPM = 180;
export const FALLBACK_GRID = { bpm: 120, offset: 0, confidence: 0 };
/** Below this the game says it is unsure and offers TAP TEMPO. */
export const UNSURE_BELOW = 0.35;

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const mod = (x, m) => ((x % m) + m) % m;
/** The same tempo, doubled or halved into the range the game is played in. */
export function foldTempo(bpm) {
  if (!(bpm > 0)) return FALLBACK_GRID.bpm;
  while (bpm < LOW_BPM) bpm *= 2;
  while (bpm >= HIGH_BPM) bpm /= 2;
  return bpm;
}

// ── 1. onsets ───────────────────────────────────────────────────────────────
function* onsets(channels, sampleRate) {
  const hop = Math.max(1, Math.round(sampleRate / FRAME_RATE)), fps = sampleRate / hop;
  const a = channels[0], b = channels[1] || channels[0];
  const frames = Math.floor(Math.min(a.length, sampleRate * MAX_SECONDS) / hop);
  const kLow = 1 - Math.exp(-2 * Math.PI * 160 / sampleRate), kMid = 1 - Math.exp(-2 * Math.PI * 2200 / sampleRate);
  const bands = [new Float32Array(frames), new Float32Array(frames), new Float32Array(frames)];
  let l1 = 0, l2 = 0, m1 = 0;
  for (let f = 0; f < frames; f++) {
    let low = 0, mid = 0, high = 0;
    for (let i = f * hop, end = i + hop; i < end; i++) {
      const x = (a[i] + b[i]) * 0.5;
      l1 += (x - l1) * kLow; l2 += (l1 - l2) * kLow; m1 += (x - m1) * kMid;
      const m = m1 - l2, h = x - m1;
      low += l2 * l2; mid += m * m; high += h * h;
    }
    bands[0][f] = low; bands[1][f] = mid; bands[2][f] = high;
    if ((f & 63) === 63) yield;
  }
  // per band: compress, hold for ~30 ms (a bass note's own wave is not a string of hits), keep the rises
  const total = new Float32Array(frames), drums = new Float32Array(frames);
  const hold = Math.exp(-1 / (0.03 * fps)), weightAll = [1.3, 1, 0.8], weightDrums = [2, 1, 0.35];
  for (let k = 0; k < 3; k++) {
    const e = bands[k];
    let mean = 0; for (let f = 0; f < frames; f++) mean += e[f];
    mean /= frames || 1;
    if (!(mean > 1e-9)) continue;
    let env = 0, prev = 0, sum = 0;
    for (let f = 0; f < frames; f++) {
      env = Math.max(e[f], env * hold);
      const v = Math.log1p(8 * env / mean);
      const rise = Math.max(0, v - prev); prev = v; e[f] = rise; sum += rise;
    }
    const norm = frames / (sum || 1);
    for (let f = 0; f < frames; f++) { total[f] += e[f] * norm * weightAll[k]; drums[f] += e[f] * norm * weightDrums[k]; }
    yield;
  }
  // only what stands out from the second around it counts
  for (const s of [total, drums]) {
    const half = Math.round(fps * 0.5), copy = Float32Array.from(s);
    let run = 0; for (let f = 0; f < Math.min(half, frames); f++) run += copy[f];
    for (let f = 0; f < frames; f++) {
      if (f + half < frames) run += copy[f + half];
      if (f - half - 1 >= 0) run -= copy[f - half - 1];
      s[f] = Math.max(0, copy[f] - run / (Math.min(frames - 1, f + half) - Math.max(0, f - half) + 1));
    }
    yield;
  }
  return { total, drums, fps, frames, seconds: frames / fps };
}

// ── 2. tempo ────────────────────────────────────────────────────────────────
function* tempoCandidates(on, near) {
  const n = on.frames >> 1, rate = on.fps / 2, d = new Float32Array(n);
  let mean = 0; for (let i = 0; i < n; i++) { d[i] = on.total[2 * i] + on.total[2 * i + 1]; mean += d[i]; }
  mean /= n || 1;
  // widen each hit a little, so a swung or hand-played beat still meets the next one
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = 0.25 * (d[i - 1] || 0) + 0.5 * d[i] + 0.25 * (d[i + 1] || 0) - mean;
  const lags = Math.min(n - 1, Math.ceil(4 * 60 / LOW_BPM * rate) + 2), acf = new Float32Array(lags + 1);
  let zero = 0; for (let i = 0; i < n; i++) zero += s[i] * s[i];
  if (!(zero > 1e-9)) return [];
  for (let lag = Math.floor(60 / HIGH_BPM * rate) - 1; lag <= lags; lag++) {
    let c = 0; for (let i = lag; i < n; i++) c += s[i] * s[i - lag];
    acf[lag] = c / zero * n / (n - lag);
    yield;
  }
  const at = (x) => { const i = Math.floor(x), u = x - i; return i + 1 <= lags ? acf[i] * (1 - u) + acf[i + 1] * u : 0; };
  const from = near ? near * 0.96 : LOW_BPM, to = near ? near * 1.04 : HIGH_BPM, list = [];
  for (let bpm = from; bpm < to; bpm += 0.2) {
    const lag = 60 / bpm * rate;
    const score = (at(lag) + at(2 * lag) + 0.7 * at(3 * lag) + 1.3 * at(4 * lag)) / 4;
    list.push({ bpm, score: score * (near ? 1 : Math.exp(-0.5 * (Math.log2(bpm / 126) / 0.9) ** 2)) });
  }
  const best = [];
  for (const c of list.sort((x, y) => y.score - x.score)) {
    if (c.score > 0 && best.every(o => Math.abs(o.bpm / c.bpm - 1) > 0.025)) best.push(c);
    if (best.length === 4) break;
  }
  return best;
}

// ── 3. lock: the tempo whose beats stay in step from the first second to the last ──
function* lockTempo(on, bpm0) {
  const f0 = bpm0 / 60, size = Math.round(6 * on.fps), harmonics = [1, 2, 4], parts = [];
  for (let start = 0; start < on.frames; start += size) {
    const end = Math.min(on.frames, start + size), centre = (start + end) / 2 / on.fps;
    const p = { centre, re: [0, 0, 0], im: [0, 0, 0] };
    for (let i = start; i < end; i++) {
      const v = on.total[i]; if (!v) continue;
      const w = 2 * Math.PI * f0 * ((i + 0.5) / on.fps - centre);
      for (let h = 0; h < 3; h++) { p.re[h] += v * Math.cos(w * harmonics[h]); p.im[h] -= v * Math.sin(w * harmonics[h]); }
    }
    parts.push(p);
    yield;
  }
  const inStep = (f) => {
    let sum = 0;
    for (let h = 0; h < 3; h++) {
      let re = 0, im = 0;
      for (const p of parts) {
        const w = -2 * Math.PI * f * harmonics[h] * p.centre, c = Math.cos(w), s = Math.sin(w);
        re += p.re[h] * c - p.im[h] * s; im += p.re[h] * s + p.im[h] * c;
      }
      sum += Math.sqrt(re * re + im * im) / (1 + 0.5 * h);
    }
    return sum;
  };
  // the longer the song, the finer the tempo has to be: one step moves its last beat by about 8 ms
  let best = { f: f0, v: -1 };
  const step = 0.008 * f0 / Math.max(10, on.seconds), reach = 0.006 * f0;
  for (let f = f0 - reach, i = 0; f <= f0 + reach; f += step, i++) {
    const v = inStep(f); if (v > best.v) best = { f, v };
    if ((i & 15) === 15) yield;
  }
  return best.f * 60;
}

// ── 4 + 5. phase, then a line through the hits ──────────────────────────────
function phaseOf(on, beat, near) {
  const step = 0.0025, count = Math.max(1, Math.round(beat / step)), score = new Float32Array(count);
  const at = (t) => { const i = Math.floor(t * on.fps); return i < on.frames ? on.drums[i] : 0; };
  let mean = 0;
  for (let p = 0; p < count; p++) {
    let s = 0; for (let t = p * step; t < on.seconds; t += beat) s += at(t);
    score[p] = s; mean += s;
  }
  mean /= count;
  let best = { p: 0, v: -1 };
  for (let p = 0; p < count; p++) {
    let v = 0; for (let k = -4; k <= 4; k++) v += score[mod(p + k, count)] * (5 - Math.abs(k));
    if (near != null) { let far = Math.abs(mod(p * step - near, beat)); far = Math.min(far, beat - far); if (far > beat * 0.22) continue; }
    if (v > best.v) best = { p, v };
  }
  return { offset: best.p * step, contrast: mean > 0 ? best.v / 25 / mean : 0 };
}
function fitLine(on, beat, offset) {
  const reach = Math.min(0.035, beat * 0.09);
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, hits = 0, beats = 0;
  for (let k = 0; offset + k * beat < on.seconds; k++) {
    const t = offset + k * beat; beats++;
    let w = 0, wt = 0;
    for (let i = Math.max(0, Math.floor((t - reach) * on.fps)); i <= Math.min(on.frames - 1, Math.ceil((t + reach) * on.fps)); i++) {
      const v = on.drums[i] * on.drums[i]; w += v; wt += v * (i + 0.5) / on.fps;
    }
    if (w < 1) continue;
    const g = Math.min(8, Math.sqrt(w)), y = wt / w; hits++;
    n += g; sx += g * k; sy += g * y; sxx += g * k * k; sxy += g * k * y;
  }
  const den = n * sxx - sx * sx;
  if (hits < 8 || !(den > 0)) return { beat, offset, hitRate: hits / (beats || 1) };
  const slope = (n * sxy - sx * sy) / den;
  if (Math.abs(slope / beat - 1) > 0.004) return { beat, offset, hitRate: hits / beats };
  return { beat: slope, offset: (sy - slope * sx) / n, hitRate: hits / beats };
}

function* findGrid(on, near) {
  if (on.seconds < 3) return { ...FALLBACK_GRID };
  const candidates = yield* tempoCandidates(on, near && near.bpm);
  let best = null;
  for (const c of candidates) {
    let beat = 60 / (yield* lockTempo(on, c.bpm));
    const { offset, contrast } = phaseOf(on, beat, near && near.offset);
    let line = { beat, offset, hitRate: 0 };
    for (let i = 0; i < 3; i++) line = fitLine(on, line.beat, line.offset);
    const quality = c.score * Math.min(1, contrast / 4) * (0.4 + 0.6 * line.hitRate);
    if (!best || quality > best.quality) best = { ...line, quality, contrast, score: c.score };
    yield;
  }
  if (!best) return { ...FALLBACK_GRID };
  let { beat, offset } = best, bpm = 60 / beat;
  // studio music is nearly always at a whole tempo: take it when the measurement is that close
  const whole = Math.round(bpm);
  if (Math.abs(bpm - whole) < Math.min(0.05, 1.5 / on.seconds)) {
    const middle = on.seconds / 2, k = Math.round((middle - offset) / beat), anchor = offset + k * beat;
    bpm = whole; beat = 60 / bpm; offset = anchor - k * beat;
  }
  return {
    bpm: Math.round(bpm * 1000) / 1000,
    offset: mod(offset - 0.002, beat),                    // hits are read 2 ms late: half a frame, less the filters
    confidence: clamp01((best.score - 0.08) / 0.4) * clamp01((best.contrast - 1.2) / 2.2)
  };
}

/**
 * A grid from the player's own taps (song seconds). Straight line through the taps, no audio needed.
 * → { bpm, offset, spreadMs } or null when there are too few, or they are not a steady beat.
 */
export function gridFromTaps(taps, minTaps = 6) {
  if (!taps || taps.length < minTaps) return null;
  const gaps = taps.slice(1).map((t, i) => t - taps[i]).sort((a, b) => a - b);
  const typical = gaps[gaps.length >> 1];
  if (!(typical > 0.15 && typical < 2.5)) return null;
  // number each tap by its beat, so one missed tap does not bend the line
  const points = []; let k = 0;
  taps.forEach((t, i) => { if (i) k += Math.max(1, Math.round((t - taps[i - 1]) / typical)); points.push([k, t]); });
  const n = points.length, mx = points.reduce((s, p) => s + p[0], 0) / n, my = points.reduce((s, p) => s + p[1], 0) / n;
  const slope = points.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / points.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  const at = my - slope * mx;
  const spreadMs = Math.sqrt(points.reduce((s, p) => s + (p[1] - at - slope * p[0]) ** 2, 0) / n) * 1000;
  if (!(slope > 0) || spreadMs > slope * 1000 * 0.2) return null;
  const bpm = foldTempo(60 / slope);
  return { bpm, offset: mod(at, 60 / bpm), spreadMs };
}

// ── running it ──────────────────────────────────────────────────────────────
const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** Runs a generator a few milliseconds at a time and lets the game draw in between. */
async function inSlices(gen, sliceMs = 5) {
  let t = clock();
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
    if (clock() - t > sliceMs) { await new Promise(res => setTimeout(res, 0)); t = clock(); }
  }
}
const onsetCache = new WeakMap();                          // AudioBuffer → its onsets: TAP TEMPO asks about the same song again

export default class BeatDetector {
  /** Just the tempo. */
  static async detectBPM(audioBuffer) { return (await BeatDetector.detectBeatGrid(audioBuffer)).bpm; }

  /**
   * → { bpm, offset (sec of the first beat), confidence (0..1) }.
   * near = { bpm, offset }: only look around this grid (from the player's taps).
   */
  static async detectBeatGrid(audioBuffer, near = null) {
    try {
      if (!audioBuffer || !audioBuffer.length) return { ...FALLBACK_GRID };
      let on = onsetCache.get(audioBuffer);
      if (!on) {
        const channels = [audioBuffer.getChannelData(0)];
        if (audioBuffer.numberOfChannels > 1) channels.push(audioBuffer.getChannelData(1));
        on = await inSlices(onsets(channels, audioBuffer.sampleRate || 44100));
        onsetCache.set(audioBuffer, on);
      }
      return await inSlices(findGrid(on, near));
    } catch (e) {
      console.warn('BeatDetector: analysis failed, using 120 BPM', e);
      return { ...FALLBACK_GRID };
    }
  }
}
