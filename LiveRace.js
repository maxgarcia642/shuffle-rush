import { CHECK_LIMITS, SCORE_RULES, sanitizeName } from './ScoreRules.js';

/**
 * LiveRace (v2.5) — two players race each other, live.
 *
 * One opens a room and gets a short code, the other joins with it. Both play the same song from the same start,
 * and each page tells the other its score and combo. The messages go through Supabase Realtime Broadcast, on the
 * client that the online board has signed in (LeaderboardService.js); nothing is stored. There is no Phaser in
 * here, so tests/race.test.mjs plays whole races in Node. What a race looks like is in RaceView.js.
 *
 *   phase: connecting → open (host) | asking (guest) → seated → race → over
 *          …and from anywhere → closed, with the reason in `why` (WHY has the words for it)
 *
 * THE OTHER PLAYER IS A STRANGER. The channel is public: whoever knows the code can listen in and send anything.
 * readMessage() is the only way in. It takes the few fields this game knows, checks their type and size, and
 * leaves the rest. What a stranger can still do is lie about the score, so it is shown and never saved.
 *
 * Every message is { v, t: what it is, id: who sends it, n: 1, 2, 3… } and
 *   hello  guest → room   name                                      "is the seat free?", until somebody answers
 *   seat   host → guest   to, name, song, seed, timing, nofail      "it is yours, and this is what we play"
 *   no     host → guest   to, why                                   the room is full, another version, other song files
 *   ready  guest → host   len (ms of song), c (its clock)           "I have the song", until the start is near
 *   go     host → guest   in (ms to the start), c + held, bpm, off  c comes back, so the guest knows how long this took
 *   state  both ways      s(core), k (combo), p(aused), d(one), h   h = "I have your final score"
 *   bye    both ways
 */
export const RACE_VERSION = 1;                           // goes up when an old and a new game could not race each other
const TICK_MS = 250;
const SEND_MS = 500;                                     // a new score goes out twice a second at most (Supabase counts every message)…
const ALIVE_MS = 2000;                                   // …and something at least this often, so that the other page knows we are there
const QUIET_MS = 4500;                                   // nothing heard for this long: the score on the screen is an old one…
const LOST_MS = 12000;                                   // …and for this long: the race is off. (supabase-js takes up to 8 s to come back from a short drop)
const PATIENT_MS = 30000;                                // while a page loads its songs, or its player has paused: a phone sleeps when it is put down
const SLEPT_MS = 2000;                                   // a tick that comes this late: the page was asleep
const LINK_MS = 15000;
const ASK_MS = 1500, ASK_FOR_MS = 120000;                // the host may still be in another app, sending the code
const COUNTDOWN_MS = 4000;
const SAME_SONG_MS = 1500;                               // browsers read the same file a few ms longer or shorter
const FLOOD = 60;                                        // messages in one second: an honest page sends three

/** Why there is no race (any more), for the player. */
export const WHY = Object.freeze({
  off: 'LIVE RACES ARE NOT SWITCHED ON YET', offline: 'NO CONNECTION', nobody: 'NOBODY ANSWERS IN THIS ROOM', full: 'THIS ROOM IS FULL',
  version: 'THE OTHER GAME IS ANOTHER VERSION', song: 'YOUR TWO GAMES HAVE DIFFERENT SONG FILES', lost: 'CONNECTION LOST', left: 'THE OTHER PLAYER HAS LEFT', quit: 'YOU LEFT THE RACE'
});

// ── codes and dice ───────────────────────────────────────────────────────────────────
// No vowels, so no words by accident. Of two that look alike only one is in it: S not 5, Z not 2, B not 8, G not 6.
const LETTERS = 'BCDFGHJKMNPQRSTVWXYZ3479', ALIKE = { 5: 'S', 2: 'Z', 8: 'B', 6: 'G' };
export const CODE_LENGTH = 5;                            // 8 million rooms
const pick = (from, n) => {
  const out = [], byte = new Uint8Array(1), fair = 256 - 256 % from.length;
  while (out.length < n) { globalThis.crypto.getRandomValues(byte); if (byte[0] < fair) out.push(from[byte[0] % from.length]); }
  return out;
};
export const newCode = () => pick(LETTERS, CODE_LENGTH).join('');
/** What somebody typed → a code, or null. Small letters, spaces and dashes are fine. */
export function cleanCode(typed) {
  const code = [...String(typed ?? '').slice(0, 40).toUpperCase().replace(/[\s\-–—.]/g, '')].map(c => ALIKE[c] || c);
  return code.length === CODE_LENGTH && code.every(c => LETTERS.includes(c)) ? code.join('') : null;
}
/**
 * The dice of a race, 0 to 1: the same throw at the same place on both pages, whatever has happened before it. So both
 * get the same notes (RaceRun.noteAt) and the same power-ups.
 */
export function raceDice(seed, place, nth) {
  let h = (seed ^ Math.imul(place, 0x9e3779b1) ^ Math.imul(nth + 1, 0x27d4eb2f)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ── what comes in ────────────────────────────────────────────────────────────────────
const ID = /^[a-z0-9]{12}$/, newId = () => pick('abcdefghijklmnopqrstuvwxyz0123456789', 12).join('');
const whole = (x, min, max) => Number.isInteger(x) && x >= min && x <= max, between = (x, min, max) => typeof x === 'number' && x >= min && x <= max;
const flag = (x) => x === 0 || x === 1, person = (x) => (typeof x === 'string' && ID.test(x) ? x : null);
/** Whoever has no name yet. (Not RIVAL: that is the dancer on the other side of the stage.) */
export const NO_NAME = 'PLAYER 2';
/** A name as the other player gets to see it: cleaned like those on the online board. */
export const nameOf = (x) => (typeof x === 'string' && x.length <= 64 && sanitizeName(x)) || NO_NAME;
const DAY = 86400000, CLOCK = 1e12;

/** A message as it arrived → only what this game knows, within limits. null: not one of ours. */
export function readMessage(raw) {
  if (!raw || typeof raw !== 'object' || !person(raw.id) || !whole(raw.n, 1, 1e7)) return null;
  const { t, id, n } = raw, to = person(raw.to), m = { t, id, n };
  if (raw.v !== RACE_VERSION) {                          // an older or newer game: these two words must stay as they are for good
    if (!whole(raw.v, 1, 1e6)) return null;
    return t === 'hello' ? { ...m, t: 'stranger' } : t === 'no' && to ? { ...m, to, why: 'version' } : null;
  }
  switch (t) {
    case 'hello': return { ...m, name: nameOf(raw.name) };
    case 'seat': return to && typeof raw.song === 'string' && raw.song.length <= 64 && whole(raw.seed, 0, 0xffffffff) && SCORE_RULES.timingModes.includes(raw.timing) && flag(raw.nofail)
      ? { ...m, to, name: nameOf(raw.name), song: raw.song, seed: raw.seed, rules: { timingMode: raw.timing, noFail: raw.nofail === 1 } } : null;
    case 'no': return to && ['full', 'version', 'song'].includes(raw.why) ? { ...m, to, why: raw.why } : null;
    case 'ready': return whole(raw.len, 0, DAY) && whole(raw.c, 0, CLOCK) ? { ...m, len: raw.len, c: raw.c } : null;
    case 'go': return whole(raw.in, -DAY, COUNTDOWN_MS) && whole(raw.c, 0, CLOCK) && whole(raw.held, 0, DAY) && between(raw.bpm, 40, 300) && between(raw.off, 0, 2)
      ? { ...m, in: raw.in, c: raw.c, held: raw.held, grid: { bpm: raw.bpm, offset: raw.off, confidence: 1 } } : null;
    case 'state': return whole(raw.s, 0, CHECK_LIMITS.maxScore) && whole(raw.k, 0, CHECK_LIMITS.maxEvents) && [raw.p, raw.d, raw.h].every(flag)
      ? { ...m, score: raw.s, combo: raw.k, paused: raw.p === 1, done: raw.d === 1, knows: raw.h === 1 } : null;
    case 'bye': return m;
    default: return null;
  }
}

// ── the way to the other page ────────────────────────────────────────────────────────
/** A room on Supabase Realtime. onLink(true | false): the room can be reached, or not; supabase-js comes back by itself. */
export function realtimeRoom(client, code, { onMessage, onLink }) {
  const channel = client.channel('shuffle-rush-race:' + code, { config: { broadcast: { ack: false, self: false } } });
  channel.on('broadcast', { event: 'race' }, (m) => onMessage(m && m.payload));
  channel.subscribe((status, err) => { if (err) console.warn('race: ' + status + ' (' + (err.message || err) + ')'); onLink(status === 'SUBSCRIBED'); });
  return {
    // asked first: a channel that is not joined would send every message as a web request of its own, seconds late
    send(payload) {
      if (channel.state !== 'joined' || !client.realtime.isConnected()) return false;
      Promise.resolve(channel.send({ type: 'broadcast', event: 'race', payload })).catch(() => {});
      return true;
    },
    close() { Promise.resolve(client.removeChannel(channel)).catch(() => {}); }
  };
}

const repeat = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); };

export default class LiveRace {
  /**
   * connect(code, { onMessage, onLink }) → { send(message) → went out?, close() }, or a promise of it (see realtimeRoom).
   * songs: the keys both games know. rules: { timingMode, noFail } of the one who opens the room; they count for both.
   * Everything after that is read from the fields: phase, why, linked, code, song, rules, seed, rival, msToStart, result.
   */
  constructor({ connect, songs, name = '', rules = {}, now = () => performance.now(), every = repeat, onChange = null }) {
    this.connect = connect; this.songs = songs; this.name = nameOf(name); this.now = now; this.every = every; this.onChange = onChange;
    this.rules = { timingMode: SCORE_RULES.timingModes.includes(rules.timingMode) ? rules.timingMode : 'normal', noFail: !!rules.noFail };
    this.id = newId(); this.n = 0; this.phase = 'idle'; this.why = null;
    this.host = false; this.code = null; this.song = null; this.seed = 0;
    this.mine = { score: 0, combo: 0, paused: false, done: false, ready: null };         // ready: { len, grid } once this page has the song
    this.rival = null;                                                                   // { id, name, score, combo, paused, done, … } once both are there
    this.grid = null; this.startAt = null; this._way = Infinity;                         // the start on this page's own clock (now), and how well it is known
    this.linked = false; this._line = null; this._stop = null; this._news = false;
    this._since = this._ticked = this._said = this._second = this._heard = 0; this._asked = this._refused = -Infinity;
  }
  /** Opens a room: a new code, a song by chance, the same dice for both. */
  open() { this.host = true; this.song = pick(this.songs, 1)[0]; this.seed = globalThis.crypto.getRandomValues(new Uint32Array(1))[0]; return this._enter(newCode()); }
  /** Asks for the seat in somebody's room. */
  join(code) { return this._enter(code); }
  /** This page's run is part of a race: until it ends, or until the other page is gone. */
  get on() { return (this.phase === 'seated' || this.phase === 'race') && !this.mine.done; }
  /** The start is agreed: how many ms until then (negative: it has begun). null = not yet. */
  get msToStart() { return this.startAt === null ? null : this.startAt - this.now(); }
  /** Nothing heard from the other page for a while. A final score does not get old. */
  get quiet() { return !!this.rival && !this.rival.done && this.now() - this.rival.heardAt > QUIET_MS; }
  /** 1 = won, -1 = lost, 0 = the same score; null as long as one of the two still plays. */
  get result() { return this.phase === 'over' ? Math.sign(this.mine.score - this.rival.score) : null; }
  /**
   * The beat this page plays to: the one it found itself, since no two browsers begin a sound file at quite the same place.
   * But both have to call the same beat number one, because the dice go by that number. When the tempos differ, the host's.
   */
  gridFor(own) {
    const g = this.grid; if (!g || !own) return g || own;
    if (Math.abs(own.bpm / g.bpm - 1) > 0.001) return g;
    const beat = 60 / own.bpm;
    return { ...own, offset: own.offset + Math.round((g.offset - own.offset) / beat) * beat };
  }

  /** This page has the song and knows its beat. The race starts when both do. lengthMs 0: it does not have the song. */
  ready({ lengthMs, grid }) {
    const bpm = Math.max(40, Math.min(300, grid.bpm || 120)), beat = 60 / bpm;
    this.mine.ready = { len: Math.max(0, Math.round(lengthMs) || 0), grid: { ...grid, bpm, offset: (((grid.offset || 0) % beat) + beat) % beat } };
    if (this.host) this._go(); else this._tick();
  }
  /** How the run stands. Call it as often as you like: it is sent when it is news, and not too often. */
  play({ score = 0, combo = 0, paused = false }) {
    const m = this.mine; if (m.done || (m.score === score && m.combo === combo && m.paused === paused)) return;
    const turned = m.paused !== paused; Object.assign(m, { score, combo, paused }); this._news = true;
    if (turned) this._say();                             // at once: a phone may put the page to sleep right after this
  }
  /** This page's run is over: the score is final. The race is over when the other one's is too. */
  finish(score) { if (this.mine.done) return; Object.assign(this.mine, { score, combo: 0, paused: false, done: true }); this._say(); this._settle(); }
  /** Leaves the room. A final score still counts for the other one, and a result stays. */
  leave() {
    if (this.phase === 'closed') return;
    if (this.mine.done) this._say();
    this._send('bye');
    if (this.phase === 'over') this._hangUp(); else this._close('quit');
  }

  // ── inside ───────────────────────────────────────────────────────────────────────
  _set(phase) { this.phase = phase; this.onChange?.(this); }
  async _enter(code) {
    this.code = code; this._since = this._ticked = this.now(); this._stop = this.every(() => this._tick(), TICK_MS); this._set('connecting');
    try {
      const line = await this.connect(code, { onMessage: (raw) => this._hear(raw), onLink: (up) => this._link(up) });
      if (this.phase === 'closed') { line.close(); return; }                             // left while it was connecting
      this._line = line; this._tick();
    } catch (e) {
      const off = e && (e.code === 'local' || e.code === 'anon_disabled');
      if (!off) console.warn('race: no way to the room (' + (e && e.message || e) + ')');
      this._close(off ? 'off' : 'offline');
    }
  }
  _link(up) { if (!this._stop || this.linked === up) return; this.linked = up; this.onChange?.(this); this._tick(); }
  _hangUp() { this._stop?.(); this._stop = null; this.linked = false; const line = this._line; this._line = null; line?.close(); }
  _close(why) { if (this.phase === 'closed') return; this.why = why; this.phase = 'closed'; this._hangUp(); this.onChange?.(this); }
  _send(t, fields = {}) { return !!this._line && this._line.send({ v: RACE_VERSION, t, id: this.id, n: ++this.n, ...fields }); }
  _say() {
    const m = this.mine, r = this.rival; if (!r) return;
    if (this._send('state', { s: m.score, k: m.combo, p: m.paused ? 1 : 0, d: m.done ? 1 : 0, h: r.done ? 1 : 0 })) { this._said = this.now(); this._news = false; }
  }

  _tick() {
    const t = this.now(), slept = t - this._ticked, r = this.rival; this._ticked = t;
    if (r && slept > SLEPT_MS) r.heardAt = Math.min(t, r.heardAt + slept);              // this page stood still, so it could not listen either
    if (this.phase === 'connecting') {
      if (this.linked && this._line) { this._since = t; this._asked = -Infinity; this._set(this.host ? 'open' : 'asking'); }
      else if (t - this._since > LINK_MS) this._close('offline');
    }
    if (this.phase === 'asking') {
      if (t - this._since > ASK_FOR_MS) this._close('nobody');
      else if (t - this._asked >= ASK_MS && this._send('hello', { name: this.name })) this._asked = t;
    }
    if (!r || !this._line) return;                                                      // an open room waits for as long as its page is there
    if (this.phase === 'over') { if (r.knows || t - r.heardAt > LOST_MS) { this._say(); this._hangUp(); return; } }
    else if (!r.done && t - r.heardAt > (this.startAt === null || r.paused ? PATIENT_MS : LOST_MS)) { this._send('bye'); this._close('lost'); return; }
    // the guest asks until it knows the start, and then a dozen times more: the quickest of the answers tells the time best
    const asks = !this.host && this.mine.ready && (this.phase === 'seated' ? t - this._asked >= SEND_MS : this.phase === 'race' && this.msToStart > 1000);
    if (asks && this._send('ready', { len: this.mine.ready.len, c: Math.round(t) })) this._asked = t;
    if (t - this._said >= (this._news ? SEND_MS : ALIVE_MS)) this._say();
  }

  _hear(raw) {
    if (!this._line) return;
    const t = this.now(); if (t - this._second >= 1000) { this._second = t; this._heard = 0; }
    if (++this._heard > FLOOD) { this._send('bye'); this._close('lost'); return; }       // whoever does that is not playing. Out of the room it stops
    const m = readMessage(raw), r = this.rival; if (!m || m.id === this.id || (m.to && m.to !== this.id)) return;
    if (this.host && (m.t === 'hello' || m.t === 'stranger')) { this._asks(m, t); return; }
    if (!r) { if (this.phase === 'asking') this._answer(m, t); return; }
    if (m.id !== r.id || m.n <= r.n) return;                                             // somebody else, or older than what is known
    r.n = m.n; r.heardAt = t;
    if (m.t === 'state') this._told(m);
    else if (m.t === 'ready' && this.host) { r.len = m.len; r.clock = { c: m.c, at: t }; this._go(); }
    else if (m.t === 'go' && !this.host) this._start(m, t);
    else if (m.t === 'no' && !this.host && this.phase === 'seated') this._close(m.why);
    else if (m.t === 'bye' && !r.done) this._close('left');
  }
  /** The host: somebody asks for the seat. The first one gets it… */
  _asks(m, t) {
    if (this.phase === 'open' && m.t === 'hello') this._sit(m, t);
    if (this.rival && m.id === this.rival.id) {                                          // …and hears it again if the answer got lost
      this.rival.n = Math.max(this.rival.n, m.n); this.rival.heardAt = t;
      this._send('seat', { to: m.id, name: this.name, song: this.song, seed: this.seed, timing: this.rules.timingMode, nofail: this.rules.noFail ? 1 : 0 });
    } else if (t - this._refused >= SEND_MS) { this._refused = t; this._send('no', { to: m.id, why: m.t === 'stranger' ? 'version' : 'full' }); }
  }
  /** The guest: an answer from the room. */
  _answer(m, t) {
    if (m.t === 'no') this._close(m.why);
    if (m.t !== 'seat') return;
    if (!this.songs.includes(m.song)) { this._send('bye'); this._close('version'); return; }
    this.song = m.song; this.seed = m.seed; this.rules = m.rules; this._sit(m, t);
  }
  _sit(m, t) { this.rival = { id: m.id, n: m.n, name: m.name, score: 0, combo: 0, paused: false, done: false, knows: false, heardAt: t, len: 0, clock: null }; this._asked = -Infinity; this._set('seated'); }
  /** The host, once both have the song: this is when we start. Said again for as long as the guest keeps asking. */
  _go() {
    const r = this.rival, mine = this.mine.ready; if (!mine || !r || !r.clock || (this.phase !== 'seated' && this.phase !== 'race')) return;
    if (this.phase === 'seated') {
      if (!mine.len || Math.abs(mine.len - r.len) > SAME_SONG_MS) { this._send('no', { to: r.id, why: 'song' }); this._close('song'); return; }
      this.startAt = this.now() + COUNTDOWN_MS; this.grid = mine.grid; this._set('race');
    }
    const t = this.now();
    this._send('go', { in: Math.round(this.startAt - t), c: r.clock.c, held: Math.max(0, Math.round(t - r.clock.at)), bpm: mine.grid.bpm, off: mine.grid.offset });
  }
  /** The guest: the start comes in the host's time, less half of the way there and back. The quickest answer tells it best. */
  _start(m, t) {
    const way = t - m.c - m.held;
    if (!this.mine.ready || !(way > -50 && way < 60000)) return;                         // not an answer to anything this page has asked
    if (this.phase !== 'seated' && !(this.phase === 'race' && way < this._way && this.msToStart > 500)) return;      // known better already, or too close to move it now
    this._way = way; this.startAt = t + m.in - Math.max(0, way) / 2; this.grid = m.grid;
    if (this.phase === 'seated') this._set('race');
  }
  _told(m) {
    const r = this.rival; if (this.startAt === null) return;                             // before the start: a sign of life, nothing more
    r.knows = r.knows || m.knows;
    if (r.done) return;                                                                  // final is final
    r.score = Math.max(r.score, m.score); r.combo = m.combo; r.paused = m.paused; r.done = m.done;      // a score never goes down
    if (r.done) { this._say(); this._settle(); }                                         // the answer: we have your final score
  }
  _settle() { if (this.phase === 'race' && this.mine.done && this.rival.done) { this._set('over'); this._tick(); } }
}
