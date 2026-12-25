/**
 * Charts (v2.3, groundwork) — hand-made note charts for a song, played instead of the random
 * marker generator. The random generator stays the default (Settings ▸ MORE ▸ CHARTS = OFF).
 *
 * Chart JSON v1
 *   { v: 1, meta: { title, artist, bpm, offset }, notes: [[timeMs, lane, key], ...] }
 *   timeMs = song position in ms from the start of the audio file (what the player HEARS: a
 *            recorded tap is stored minus the calibration offset), lane = 0 left · 1 centre ·
 *            2 right, key = the key printed on the marker; it must be one of that lane's keys.
 *   meta.bpm sets how fast markers fall; meta.offset (s) is informational (first-beat offset).
 * Storage: IndexedDB through MediaLibrary's key-value store — 'chart:<songKey>' per song plus
 * 'charts:index' (the list of charted song keys). Boards: 'chart:<song-slug>', kept on the device
 * (the online score check only knows the endless rules).
 * Pure module: no Phaser, no DOM — GameScene drives it; tests/run.mjs tests it in Node.
 */

export const CHART_VERSION = 1;
export const CHART_LIMITS = Object.freeze({ maxNotes: 20000, maxSongMs: 30 * 60 * 1000, minGapSameLaneMs: 40, minNotesToSave: 8 });

export const chartKvKey = (songKey) => 'chart:' + songKey;
export const CHART_INDEX_KEY = 'charts:index';

const slugOf = (songKey) => String(songKey ?? '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');

/**
 * Board name for a charted song: 'chart:' + a short slug (the database allows 32 characters). A key that is
 * too long keeps its start and gets five characters made from the whole key. Simply cut off, songs whose
 * keys differ only at the end ('custom-track-<time>-1' and '…-2') shared one board.
 */
export function chartBoard(songKey) {
  const key = String(songKey ?? ''), slug = slugOf(key);
  if (slug.length <= 26) return 'chart:' + (slug || 'song');
  let h = 0x811c9dc5;                                                  // FNV-1a, as in ScoreRules.fnv1a
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  return 'chart:' + slug.slice(0, 20) + '-' + h.toString(36).padStart(7, '0').slice(-5);
}

/**
 * Up to v2.3 the name was the first 26 characters of the slug, too few for the key of any uploaded song. Runs saved
 * under such a name are copied to today's name once (the best of them is the ghost on that chart). The old entry
 * stays as it is, for a step back to v2.3. Runs that two songs shared are left alone: nobody can tell whose they are.
 */
export async function adoptOldBoards(kv) {
  const songs = (await kv.getKV(CHART_INDEX_KEY, [])) || [], was = (songKey) => 'chart:' + slugOf(songKey).slice(0, 26);
  for (const songKey of songs) {
    const board = chartBoard(songKey), old = was(songKey);
    if (board === old || songs.some(other => other !== songKey && was(other) === old) || await kv.getKV('scores:' + board, null)) continue;
    const runs = await kv.getKV('scores:' + old, null);
    if (Array.isArray(runs) && runs.length) await kv.setKV('scores:' + board, runs.map(e => ({ ...e, replay: e.replay && { ...e.replay, board } })));
  }
}

/**
 * Stores a song's chart (null takes it away) and keeps the list of charted songs in step. The list is read,
 * changed and written back; two of those at the same time would each write their own list and one change
 * would be gone, so saves take turns. kv: MediaLibrary (getKV, setKV → true when stored).
 * → true when the chart and the list are both stored.
 */
let chartTurn = Promise.resolve();
export function storeChart(kv, songKey, chart) {
  const mine = chartTurn.then(async () => {
    if ((await kv.setKV(chartKvKey(songKey), chart)) !== true) return false;
    const had = (await kv.getKV(CHART_INDEX_KEY, [])) || [];
    return (await kv.setKV(CHART_INDEX_KEY, chart ? Array.from(new Set([...had, songKey])) : had.filter(k => k !== songKey))) === true;
  });
  chartTurn = mine.catch(() => {});
  return mine;
}

/** laneKeys: [['1','2',…], […], […]] from GameScene.laneConfig (optional: skip the key check). */
export function validateChart(c, laneKeys = null) {
  const bad = (reason) => ({ ok: false, reason });
  if (!c || typeof c !== 'object') return bad('no chart');
  if (c.v !== CHART_VERSION) return bad('unknown chart version ' + c.v);
  const m = c.meta;
  if (!m || typeof m !== 'object') return bad('meta missing');
  if (typeof m.title !== 'string' || !m.title.trim()) return bad('meta.title missing');
  if (!Number.isFinite(m.bpm) || m.bpm < 40 || m.bpm > 300) return bad('meta.bpm must be 40–300');
  if (m.offset !== undefined && !Number.isFinite(m.offset)) return bad('meta.offset must be a number');
  if (!Array.isArray(c.notes) || !c.notes.length) return bad('no notes');
  if (c.notes.length > CHART_LIMITS.maxNotes) return bad('too many notes');
  let last = 0;
  const lastInLane = [-Infinity, -Infinity, -Infinity];
  for (const n of c.notes) {
    if (!Array.isArray(n) || n.length !== 3) return bad('bad note');
    const [t, lane, key] = n;
    if (!Number.isInteger(t) || t < 0 || t > CHART_LIMITS.maxSongMs) return bad('bad note time ' + t);
    if (t < last) return bad('notes are not in time order');
    if (!Number.isInteger(lane) || lane < 0 || lane > 2) return bad('bad lane ' + lane);
    if (typeof key !== 'string' || !key) return bad('bad key');
    if (laneKeys && !(laneKeys[lane] || []).includes(key)) return bad(`key ${key} is not on lane ${lane}`);
    if (t - lastInLane[lane] < CHART_LIMITS.minGapSameLaneMs) return bad(`two notes ${t - lastInLane[lane]} ms apart on lane ${lane}`);
    lastInLane[lane] = t; last = t;
  }
  return { ok: true, reason: '' };
}

/** Snap note times to the nearest 1/division of a beat (division 4 = sixteenths at 4/4). */
export function quantizeNotes(notes, { bpm, offsetMs = 0, division = 4 } = {}) {
  const step = 60000 / bpm / division;
  return notes.map(([t, lane, key]) => [Math.max(0, Math.round(Math.round((t - offsetMs) / step) * step + offsetMs)), lane, key]);
}

/** Sort by time and drop same-lane duplicates closer than the minimum gap (keeps the first). */
export function normalizeNotes(notes) {
  const sorted = notes.map(n => [Math.max(0, Math.round(n[0])), n[1] | 0, String(n[2])]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lastInLane = [-Infinity, -Infinity, -Infinity];
  const out = [];
  for (const n of sorted) {
    if (n[1] < 0 || n[1] > 2 || n[0] > CHART_LIMITS.maxSongMs) continue;   // a note snapped past the end would void the whole chart
    if (n[0] - lastInLane[n[1]] < CHART_LIMITS.minGapSameLaneMs) continue;
    lastInLane[n[1]] = n[0]; out.push(n);
  }
  return out;
}

/** Tap-to-record: the player taps along to a song; every tap becomes a note. */
export class ChartRecorder {
  constructor({ songKey = '', title = '', artist = '' } = {}) {
    this.songKey = songKey; this.title = title; this.artist = artist; this.notes = [];
  }
  /** songMs = song position the player heard (seek − calibration offset). → false: not taken (validateChart would refuse it). */
  tap(songMs, lane, key) {
    if (!Number.isFinite(songMs) || songMs < 0 || Math.round(songMs) > CHART_LIMITS.maxSongMs || this.notes.length >= CHART_LIMITS.maxNotes) return false;
    this.notes.push([Math.round(songMs), lane | 0, String(key)]);
    return true;
  }
  get count() { return this.notes.length; }
  /** → chart JSON v1. quantize: { division } snaps to the beat grid of meta.bpm/offset. */
  toChart({ bpm, offset = 0, quantize = null } = {}) {
    let notes = normalizeNotes(this.notes);
    if (quantize && bpm) notes = normalizeNotes(quantizeNotes(notes, { bpm, offsetMs: offset * 1000, division: quantize.division || 4 }));
    return { v: CHART_VERSION, meta: { title: this.title || this.songKey || 'Untitled', artist: this.artist || '', bpm: Math.round(Math.max(40, Math.min(300, bpm || 120))), offset: Number(offset) || 0 }, notes };
  }
}

/** Hands out the notes whose marker should appear now: note time − travel ≤ song position. */
export class ChartSpawner {
  constructor(chart) { this.chart = chart; this.notes = chart.notes; this.i = 0; }
  /** Jump to a song position (song start, a seek, or a loop): notes already due are skipped. */
  reset(songMs = 0) { this.i = 0; while (this.i < this.notes.length && this.notes[this.i][0] < songMs) this.i++; }
  due(songMs, leadMs) {
    const out = [];
    while (this.i < this.notes.length && this.notes[this.i][0] - leadMs <= songMs) out.push(this.notes[this.i++]);
    return out;
  }
  get finished() { return this.i >= this.notes.length; }
  get remaining() { return this.notes.length - this.i; }
}
