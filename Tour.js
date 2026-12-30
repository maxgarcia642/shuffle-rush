/**
 * Tour.js (v2.6) — THE TOUR: nine stages with a beginning and an end, beside the endless run.
 * A stage has a crew of rivals with a boss, a look, a faster song and a twist. Beat the whole crew and the
 * stage is cleared; more stars are for clean and for exact play, and stars open new notes.
 *
 * Nothing in here knows Phaser, so tests/tour.test.mjs can play it in Node.
 * The tour has nothing to do with the leaderboards: its stars and scores have a key of their own. The endless run
 * (and with it the score check of the online board, and a live race) keeps its numbers, because every place in
 * GameScene that asks the tour has the old number for when there is none.
 */
import { store } from './SafeStorage.js';

const KEY = 'shuffleRushTour', SKIN_KEY = 'shuffleRushNoteSkin';

/** What makes a stage different, in the words of its card. */
export const TWISTS = {
  crowd: 'The notes come closer together.',
  roam: 'The notes keep changing lanes.',
  feed: 'Every miss heals the rival.',
  glass: 'You start with half your health.',
  smoke: 'Smoke hides the notes halfway down.',
  sprint: 'Every rival speeds the song up twice as much.',
  late: 'The notes show up late.'
};

/** What helps against a twist, for somebody who has just lost to it. All of it is true: see GameScene. */
export const TIPS = {
  none: 'THE NOTES LAND ON THE BEAT: LISTEN MORE THAN YOU LOOK.',
  crowd: 'TAP ALONG WITH THE BEAT, EVERY NOTE SITS ON ONE.',
  roam: 'LOOK AT THE TOP OF THE LANES, NOT AT THE TARGETS.',
  feed: 'A HIT THAT IS A LITTLE LATE STILL COUNTS. A MISS FEEDS THE RIVAL.',
  glass: 'EVERY 40 HITS GIVE YOU 10 HEALTH BACK.',
  smoke: 'A NOTE KEEPS ITS SPEED IN THE SMOKE: COUNT IT DOWN.',
  sprint: 'THE SONG GETS FASTER WITH EVERY RIVAL: START RELAXED.',
  late: 'MOST NOTES COME DOWN THE LANE OF THE LAST ONE.'
};

/** crew: who is waiting, and with how much health; the last one is the boss. push: BPM on top of the song's own. miss: what a miss costs. */
export const STAGES = [
  { name: 'GROOVE STARTER', theme: 'neonRush', backdrop: 'aurora', crew: [['COAT CHECK', 200], ['PLUS ONE', 240], ['DJ WARM-UP', 320]], push: 0, miss: 1, twists: [] },
  { name: 'BEAT WARRIOR', theme: 'sunsetDrive', backdrop: 'vector', crew: [['ELBOW ROOM', 240], ['FRONT ROW', 280], ['THE HEADLINER', 380]], push: 5, miss: 2, twists: ['crowd'] },
  { name: 'RHYTHM MASTER', theme: 'vaporDusk', backdrop: 'grid', crew: [['OFF BEAT', 260], ['DOWN BEAT', 300], ['MAJOR MINOR', 420]], push: 8, miss: 2, twists: ['roam'] },
  { name: 'SHUFFLE KING', theme: 'acidPop', backdrop: 'flow', crew: [['LEFT FOOT', 280], ['RIGHT FOOT', 320], ['THE OLD KING', 480]], push: 10, miss: 2, twists: ['feed'] },
  { name: 'GLASS FLOOR', theme: 'metroGlass', backdrop: 'metro', crew: [['SQUEAKY SHOE', 260], ['SLIPPERY SAM', 320], ['SHATTERPROOF', 440]], push: 10, miss: 1, twists: ['glass'] },
  { name: 'SMOKE MACHINE', theme: 'monoIce', backdrop: 'flow', crew: [['FOG LIGHT', 280], ['DRY ICE', 340], ['COLD FRONT', 480]], push: 12, miss: 2, twists: ['smoke'] },
  { name: 'SUGAR CRASH', theme: 'candyChrome', backdrop: 'net', crew: [['JELLY LEGS', 260], ['BUBBLE GUM', 300], ['SOUR FACE', 340], ['TOOTHACHE', 480]], push: 10, miss: 2, twists: ['sprint'] },
  { name: 'LIGHTS OUT', theme: 'limeSoda', backdrop: 'vector', crew: [['NIGHT SHIFT', 300], ['EXIT SIGN', 360], ['THE JANITOR', 540]], push: 14, miss: 3, twists: ['late'] },
  { name: 'FINAL RUSH', theme: 'midnightRave', backdrop: 'aurora', crew: [['ENCORE', 320], ['AFTER HOURS', 360], ['LAST CALL', 400], ['LAST TRAIN', 440], ['THE LAST SONG', 800]], push: 18, miss: 2, twists: ['crowd', 'roam', 'feed'] }
];

/** Notes to choose from. Every set has three different shapes, so that the lanes can still be told apart without their colours. stars: how many it takes. */
export const NOTE_SKINS = [
  { id: 'classic', label: 'CLASSIC', stars: 0, shapes: ['circle', 'diamond', 'square'] },
  { id: 'cards', label: 'CARDS', stars: 5, shapes: ['heart', 'diamond', 'spade'] },
  { id: 'party', label: 'PARTY', stars: 12, shapes: ['flower', 'burst', 'hexagon'] },
  { id: 'royal', label: 'ROYAL', stars: 20, shapes: ['crown', 'jewel', 'shield'] }
];

/** The second star: this share of the notes hit. The third: that, and this share of the hits PERFECT. */
export const CLEAN = 0.85, EXACT = 0.6;

/** The health the player has in this game (Player.js). */
const FULL = 50;

/** So long (ms of the run) the card of the stage is read, and no notes fall. */
export const READ_MS = 3400;

const ramp = (p, from, to) => Math.max(0, Math.min(1, (p - from) / (to - from)));

/** One go at a stage: what it asks of the game, and what the player has done so far. */
export class TourRun {
  constructor(n) { this.n = n; this.stage = STAGES[n - 1]; this.hits = this.perfects = this.misses = this.bestCombo = 0; this.up = false; }
  has(twist) { return this.stage.twists.includes(twist); }
  get size() { return this.stage.crew.length; }
  /** The rival with that number, from 0. */
  health(i) { return this.stage.crew[Math.min(i, this.size - 1)][1]; }
  rival(i) { return this.stage.crew[Math.min(i, this.size - 1)][0]; }
  boss(i) { return i === this.size - 1; }
  /** Nothing falls while the card is read. */
  reading(ms) { return ms < READ_MS; }
  /** The boss at half its health turns it up: from now on the notes come closer together. True once, when it happens. */
  turnsUp(i, { health, maxHealth }) { return !this.up && this.boss(i) && health > 0 && health <= maxHealth / 2 && (this.up = true); }
  won(defeated) { return defeated >= this.size; }
  /** What stands over the stage. */
  title(defeated) { return `STAGE ${this.n}   RIVALS ${Math.min(defeated, this.size)}/${this.size}`; }
  get crowd() { return (this.has('crowd') ? 0.45 : 1) * (this.up ? 0.5 : 1); }      // times the dice for the gap: short gaps come up more often
  get stay() { return this.has('roam') ? 0.3 : 0.8; }         // how often a note keeps the lane and the key of the last one
  get step() { return this.has('sprint') ? 20 : 10; }         // BPM a defeat adds
  get feed() { return this.has('feed') ? 12 : 0; }            // health a miss gives the rival
  get startHealth() { return this.has('glass') ? FULL / 2 : FULL; }
  /** How much of a note is seen at p of its way down (0 to 1). */
  alpha(p) {
    if (this.has('late')) return ramp(p, 0.36, 0.46);
    if (this.has('smoke')) return Math.max(1 - ramp(p, 0.3, 0.4), ramp(p, 0.62, 0.72));
    return 1;
  }
  /** Every note that was judged: PERFECT!, GOOD!, HIT! or MISS. combo: the game's own count after it, which a COMBO KEEPER saves from a miss. */
  count(judgment, combo) {
    this.bestCombo = Math.max(this.bestCombo, combo); if (judgment === 'MISS') { this.misses++; return; }
    this.hits++; if (judgment === 'PERFECT!') this.perfects++;
  }
  /** noFail: nobody can lose, so there is one star and not more. */
  result({ won, score = 0, noFail = false }) {
    const notes = this.hits + this.misses, clean = notes ? this.hits / notes : 0, exact = this.hits ? this.perfects / this.hits : 0;
    return { won, score, clean, exact, bestCombo: this.bestCombo, noFail, stars: !won ? 0 : noFail || clean < CLEAN ? 1 : exact < EXACT ? 2 : 3 };
  }
}

/** Inside somebody else's page a browser may forbid storage. Then the tour is remembered until the page is closed. */
const unsaved = {}, load = (key) => unsaved[key] ?? store.get(key), keep = (key, value) => { if (store.set(key, value)) delete unsaved[key]; else unsaved[key] = value; };
const whole = (v, most) => (Number.isFinite(v) && v > 0 ? Math.min(most, Math.floor(v)) : 0);

/** What this browser knows of the tour. Whatever stands under the key, what comes out of here can be used. */
export const Tour = {
  /** → [{ stars, score }], one for each stage */
  read() { let saved = null; try { saved = JSON.parse(load(KEY)); } catch (e) { /* damaged: as if there were none */ } const list = Array.isArray(saved?.stages) ? saved.stages : []; return STAGES.map((_, i) => ({ stars: whole(list[i]?.stars, 3), score: whole(list[i]?.score, 1e9) })); },
  total() { return this.read().reduce((sum, s) => sum + s.stars, 0); },
  /** The first stage is open; every other one when the stage before it is cleared. */
  open(n) { return n === 1 || (n > 1 && n <= STAGES.length && this.read()[n - 2].stars > 0); },
  /** Where to go on: the first open stage that is not cleared yet, or the last one. */
  next() { const i = this.read().findIndex(s => !s.stars); return i < 0 ? STAGES.length : i + 1; },
  /** Keeps the best of a stage. → { record, better, finished: the last stage for the first time, opened: the stage that is open now (0: none), notes: a set of notes that is new, or null } */
  save(n, { won, stars, score }) {
    const all = this.read(), old = all[n - 1], before = this.total(); if (!won) return { record: false, better: false, finished: false, opened: 0, notes: null };
    all[n - 1] = { stars: Math.max(old.stars, stars), score: Math.max(old.score, whole(score, 1e9)) }; keep(KEY, JSON.stringify({ v: 1, stages: all }));
    const after = all.reduce((sum, s) => sum + s.stars, 0);
    return { record: old.stars > 0 && score > old.score, better: stars > old.stars, finished: !old.stars && n === STAGES.length, opened: !old.stars && n < STAGES.length ? n + 1 : 0, notes: NOTE_SKINS.filter(s => s.stars > before && s.stars <= after).pop() || null };
  }
};

/** The notes the player has chosen, if there are stars enough for them. */
export const NoteSkin = {
  get() { const id = load(SKIN_KEY), total = Tour.total(); return NOTE_SKINS.find(s => s.id === id && s.stars <= total) || NOTE_SKINS[0]; },
  set(id) { const skin = NOTE_SKINS.find(s => s.id === id); if (!skin || skin.stars > Tour.total()) return false; keep(SKIN_KEY, id); return true; }
};
