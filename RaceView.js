import Leaderboard from './LeaderboardService.js';
import LiveRace, { WHY, CODE_LENGTH, NO_NAME, cleanCode, nameOf, raceDice, realtimeRoom } from './LiveRace.js';
import GlassUI from './GlassUI.js';
import { createOverlayInput } from './DomInput.js';
import { store } from './SafeStorage.js';

/**
 * RaceView (v2.5) — what a live race looks like. LiveRace.js runs the race and talks to the other page.
 *   openRaceRoom()  the window in the menu: open a room and get its code, or join a room with a code
 *   RaceRun         the race inside GameScene: waiting, 3-2-1, the other player's score, and at the end who has won
 */
export const RACE_COLOUR = 0x05ffa1;
const GREEN = '#05ffa1', AMBER = '#ffb347', GREY = 0x555577;
/** No notes on the first four beats of a race (in quarter beats). The pages start a few hundredths of a second apart: one could miss a beat that the other has. */
const FIRST_NOTE = 16;

/** The race this page is in. When the page is closed it still says goodbye there, so that the other player knows at once. */
let here = null;
// From the start, not with each race: supabase-js hangs up on this same event, and a browser calls whoever has listened longest first.
globalThis.addEventListener?.('pagehide', () => here?.leave());

/** songs: the keys of the songs a race can be about. onStart(race): both players are there, the menu starts the game with it. */
export function openRaceRoom(menu, { songs, onStart }) {
  const { width, height } = menu.scale, x = width / 2, y = height / 2, box = menu.add.container(0, 0).setDepth(2000), parts = menu.add.container(0, 0);
  box.add([menu.add.rectangle(x, y, width, height, 0x000000, 0.85).setInteractive(), menu.add.rectangle(x, y, 620, 500, 0x111111).setStrokeStyle(4, RACE_COLOUR), parts]);
  const name = nameOf(store.get('shuffleRushPlayerName'));
  let race = null, field = null;
  const text = (dy, words, size, color = '#dddddd', fontFamily = 'Arial') => {
    const line = menu.add.text(x, y + dy, words, { fontSize: `${size}px`, fontFamily, color, align: 'center', wordWrap: { width: 560 } }).setOrigin(0.5);
    parts.add(line); return line;
  };
  const button = (dx, dy, w, label, onClick, color = 0x00a86b) => parts.add(GlassUI.button(menu, x + dx, y + dy, w, 56, label, { color, fontSize: '22px', onClick }));
  const fresh = () => { field?.destroy(); field = null; parts.removeAll(true); text(-200, 'LIVE RACE', 52, GREEN, 'Impact, sans-serif'); };
  const drop = () => { const mine = race; race = null; mine?.leave(); };
  const close = () => { drop(); field?.destroy(); field = null; box.destroy(); };

  const choose = () => {
    drop(); fresh();
    text(-138, 'Two players, the same song, the same notes.\nWhoever has more points at the end wins.', 19);
    button(0, -58, 320, 'OPEN A ROOM', () => enter(null));
    text(4, 'or join a room with its code', 18, '#aaaaaa');
    field = createOverlayInput(menu, { x: x - 90, y: y + 56, width: 180, height: 56, placeholder: 'CODE', accent: GREEN });
    Object.assign(field.el, { type: 'text', maxLength: 12 }); field.el.setAttribute('autocapitalize', 'characters'); field.el.setAttribute('autocorrect', 'off');
    Object.assign(field.el.style, { textAlign: 'center', textTransform: 'uppercase' });
    const hint = text(112, '', 18, AMBER);
    const join = () => { const code = cleanCode(field.value); if (code) enter(code); else hint.setText(`A code has ${CODE_LENGTH} letters and digits.`); };
    field.el.addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
    button(95, 56, 150, 'JOIN', join);
    text(146, name === NO_NAME ? `Until you save a score with a name, you are called ${NO_NAME}.` : `The other player sees your name: ${name}`, 16, '#999999');
    button(0, 200, 160, 'CLOSE', close, GREY);
  };
  /** code null: a room of your own. */
  const enter = (code) => {
    const mine = race = here = new LiveRace({
      songs, name, rules: { timingMode: menu.registry.get('timingMode'), noFail: menu.registry.get('noFail') },
      connect: async (room, on) => realtimeRoom(await Leaderboard.onlineClient(), room, on), onChange: () => { if (race === mine) show(); }
    });
    if (code) mine.join(code); else mine.open();
  };
  const show = () => {
    const { phase, host, code, linked, why, rival } = race; fresh();
    if (phase === 'seated') { const ready = race; race = null; text(0, `${rival.name} IS HERE!`, 40, '#ffffff', 'Impact, sans-serif'); onStart(ready); return; }
    if (phase === 'closed') {
      text(-20, WHY[why], 32, AMBER, 'Impact, sans-serif');
      button(-95, 200, 160, 'BACK', choose); button(95, 200, 160, 'CLOSE', close, GREY); return;
    }
    if (phase === 'connecting') text(-10, 'CONNECTING…', 28);
    else {
      text(-124, host ? 'YOUR ROOM' : 'ROOM', 20, '#aaaaaa');
      text(-52, code, 104, '#ffffff', 'Impact, sans-serif').setLetterSpacing(10);
      if (host) text(48, 'Tell the other player this code.\nThey enter it under LIVE RACE in their menu.', 19);
      text(118, !linked ? 'NO CONNECTION, TRYING AGAIN…' : host ? 'WAITING FOR THE OTHER PLAYER…' : 'LOOKING FOR THIS ROOM…', 20, linked ? GREEN : AMBER);
    }
    button(0, 200, 160, 'CLOSE', close, GREY);
  };
  menu.events.once('shutdown', drop);
  choose();
}

/** A race as GameScene sees it. Alone there is none, so the scene asks with `this.race?.…` everywhere. */
export class RaceRun {
  constructor(scene, race, songs) {
    this.scene = scene; this.race = race; this.song = songs.find(s => s.key === race.song);
    this.started = false;                              // the song plays
    this.ended = false;                                // this player is done, and the race was still on then
    this.goneAt = null;                                // since when the player knows that the race is off
    this.runs = {}; this.heard = 0; this.owed = [];    // see noteAt
    this.words = this.line = this.title = this.verdict = null;
  }
  /** While this is true both play by the rules, the song and the dice of the race. */
  get on() { return this.race.on; }
  get rules() { return this.race.rules; }
  gridFor(own) { return this.race.gridFor(own); }
  dice(place, nth) { return raceDice(this.race.seed, place, nth); }
  /**
   * The note for this beat, or null. place: where in the song it is, in quarter beats. The dice are thrown for the whole song from its
   * start, whatever this page has heard or shown of it, because the two players do not speed up together. A page that speeds up can also
   * lose a beat (about one time in four). The note on that one comes with the next beat, and if that has one too, it moves on by a beat
   * as well: one note per beat, and nobody gets fewer than the other.
   * Fever and double time bring more notes, so they have a row of their own. Whoever is back from there is back in the row of the other.
   */
  noteAt(place) {
    if (place <= this.heard) return null;              // a beat this page hears twice
    const s = this.scene, step = 4 / s.subdivide;
    const run = this.runs[step + (s.feverMode ? ' fever' : '')] ??= { place: FIRST_NOTE - step, beatCount: 0, nextSpawnBeat: 0, streakCount: 0, feverMode: s.feverMode };
    while (run.place < place) {
      run.place += step; run.beatCount++;
      const due = run.beatCount < run.nextSpawnBeat ? null : s._rollNote(run, (nth) => this.dice(run.place, nth));
      if (due && run.place > this.heard) this.owed.push(due);
    }
    this.heard = place;
    return this.owed.shift() || null;
  }
  leave() { this.race.leave(); }

  /** In place of the first song. Whether this page has the song, and where its beat is, is settled before the start: nobody waits for it then. */
  async prepare() {
    const s = this.scene, { key } = this.song; let lengthMs = 0, grid = null;
    s._gridReady = false;                              // no notes before the start
    try {
      if (s.cache.audio.exists(key)) {
        const sound = s.sound.add(key);
        grid = s.detectedBPMs.get(key) || await s._findGrid(this.song, sound.audioBuffer);
        s.detectedBPMs.set(key, grid); lengthMs = sound.duration * 1000; sound.destroy();
      }
    } catch (e) { console.warn('race: this page can not play the song (' + (e && e.message || e) + ')'); }      // the length stays 0: both are told, and nobody waits
    this.race.ready({ lengthMs, grid: grid || {} });
  }
  /** Every frame, in a pause too. */
  step() {
    const s = this.scene, r = this.race;
    if (this.started) this.tell();
    if (s.isDying) { if (this.title) this._showEnd(); return; }
    if (this.started) { this._showRival(); return; }
    if (r.phase === 'closed') {                        // no race: the reason, for as long as it takes to read it, then a run of your own by your own settings
      this.goneAt ??= r.now(); this._say(`${WHY[r.why]}\nYOU PLAY ALONE`, 44);
      if (r.now() - this.goneAt > 3000 && !s.isPaused) s.scene.restart();
      return;
    }
    const left = r.msToStart;
    if (left === null) this._say(r.mine.ready ? `WAITING FOR ${r.rival.name}…` : 'GETTING THE SONG READY…', 44);
    else if (left > 3000) this._say('GET READY!', 64);
    else if (left > 0) this._say(String(Math.ceil(left / 1000)), 170);
    else if (!s.isPaused) this._start();
  }
  /** Tells the other page how this run stands. */
  tell() { const s = this.scene; this.race.play({ score: s.score, combo: s.combo, paused: s.isPaused }); }
  _start() {
    const s = this.scene; this.started = true; this._say(null);
    s.replay.start(s.rhythmSystem.nowMs());            // the waiting was no part of the run
    s.playSpecificTrack(this.song); s.showFeedback('GO!', RACE_COLOUR, true);
  }
  /** This player's run is over: the song has ended, or their health has. */
  finish() {
    if (this.started && this.on) this.ended = true;
    this._say(null); this._write(null);
    if (this.started) this.race.finish(this.scene.score); else this.race.leave();
  }
  /** The end screen is up. title: its big line. */
  showEnd(title) {
    if (!this.ended) return;                           // the race was off before: this is the end of an ordinary run
    const s = this.scene; this.title = title;
    if (s.player.health > 0) title.setText('FINISH!').setColor(GREEN);
    this.verdict = s.add.text(s.scale.width / 2, s.scale.height * 0.385, '', { fontSize: '26px', fontFamily: 'Arial Black, Arial, sans-serif', color: '#cfe8ff', stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5).setDepth(2001);
    this._showEnd();
  }

  /** Big words in the middle while nothing falls there yet. null: gone. */
  _say(words, size) {
    if (words === null) { this.words?.destroy(); this.words = null; return; }
    const { width, height } = this.scene.scale;
    if (!this.words) this.words = this.scene.add.text(width / 2, height * 0.42, '', { fontFamily: 'Impact, Arial, sans-serif', color: '#ffffff', stroke: '#000000', strokeThickness: 9, align: 'center' }).setOrigin(0.5).setDepth(1200);
    if (this.words.text !== words) this.words.setFontSize(size).setText(words);
  }
  /** The small line under the score, where the ghost's is in a run alone. null: gone. */
  _write(words, color) {
    if (words === null) { this.line?.destroy(); this.line = null; return; }
    if (!this.line) this.line = this.scene.add.text(20, 62, '', { fontSize: '18px', fontFamily: 'Arial Black, Arial, sans-serif', stroke: '#000000', strokeThickness: 4 }).setDepth(3000);
    if (this.line.text !== words) this.line.setText(words).setColor(color);
  }
  /** The other player's score and combo. */
  _showRival() {
    const s = this.scene, r = this.race, v = r.rival;
    if (r.phase === 'closed') {                        // the run goes on as one of your own; the line says why, and is gone after a while
      if (this.goneAt === null) { this.goneAt = r.now(); s.showFeedback(WHY[r.why], 0xffb347, true); }
      this._write(r.now() - this.goneAt < 10000 ? `${WHY[r.why]}. YOU PLAY ON ALONE` : null, AMBER); return;
    }
    const lead = s.score - v.score, state = v.done ? 'FINISHED' : v.paused ? 'PAUSED' : r.quiet ? 'NO SIGNAL' : `COMBO ${v.combo}`;
    this._write(`${v.name}: ${v.score}  ${state}  (${lead > 0 ? `+${lead} AHEAD` : lead < 0 ? `${lead} BEHIND` : 'TIED'})`, lead >= 0 ? '#9dffb0' : '#ffb3b3');
  }
  _showEnd() {
    const r = this.race, v = r.rival, score = `${v.name}: ${v.score}`;
    const words = r.phase === 'over' ? score : r.phase === 'closed' ? `${WHY[r.why]}: NO WINNER  (${score})` : `${score}  ${v.paused ? 'PAUSED' : r.quiet ? 'NO SIGNAL' : 'STILL PLAYING…'}`;
    if (this.verdict.text === words) return;
    this.verdict.setText(words);
    if (r.phase === 'over') this.title.setText(r.result > 0 ? 'YOU WIN!' : r.result < 0 ? 'YOU LOSE' : 'A DRAW!').setColor(r.result > 0 ? '#4dff88' : r.result < 0 ? '#ff5577' : '#ffee33');
  }
}
