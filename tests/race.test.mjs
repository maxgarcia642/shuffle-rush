/** Shuffle Rush: live races. Whole races between two made-up pages, on a made-up network and clock, and what a stranger can send.
 *  node tests/race.test.mjs   (the same with two real browser pages: group L of runtime-test/) */
import { rng } from './songs.mjs';
let pass = 0, fail = 0;
function t(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name} ${detail}`); }
}
const say = console.log, warn = console.warn;
const quiet = async (fn) => { console.log = console.warn = () => {}; try { return await fn(); } finally { console.log = say; console.warn = warn; } };
const { default: LiveRace, NO_NAME, RACE_VERSION, WHY, cleanCode, newCode, raceDice, readMessage, realtimeRoom } = await import('../LiveRace.js');
const SONGS = ['rave-planet', 'supercell', 'find-home'];

/**
 * Pages, each with a clock of its own, and a channel between them. Nothing here takes real time.
 * way(page) → ms from that page to the server or back · page.net: 'up', 'silent' (it looks fine, nothing arrives) or 'closed'
 */
function world({ way = () => 40, loss = () => false } = {}) {
  let now = 0, id = 0; const jobs = [], rooms = new Map(), log = [];
  const at = (ms, fn, every = 0) => { const j = { at: now + ms, fn, every, id: ++id }; jobs.push(j); return () => { const i = jobs.indexOf(j); if (i >= 0) jobs.splice(i, 1); }; };
  const w = {
    log, get now() { return now; },
    /** One browser page. started: what its clock said when the world began. */
    page(name, { started = 0, songs = SONGS, rules, open = null } = {}) {
      const p = { name, net: 'up', asleep: false, heard: [], closed: 0 };
      p.race = new LiveRace({
        songs, name, rules, now: () => now + started,
        every: (fn, ms) => at(ms, () => { if (!p.asleep) fn(); }, ms),
        connect: async (code, { onMessage, onLink }) => {
          if (open) await open();
          const room = rooms.get(code) || rooms.set(code, new Set()).get(code), me = { p, onMessage }; room.add(me); p.onLink = onLink;
          at(way(p) * 2, () => { if (p.net === 'up') onLink(true); });
          return {
            send(m) {
              if (p.net === 'closed') return false;
              const text = JSON.stringify(m); log.push({ at: now, from: name, ...m });
              if (p.net === 'up') at(way(p), () => { for (const you of room) if (you !== me && !loss()) at(way(you.p), () => { if (you.p.net === 'up' && room.has(you)) { you.p.heard.push(text); you.onMessage(JSON.parse(text)); } }); });
              return true;
            },
            close() { room.delete(me); p.closed++; onLink(false); }
          };
        }
      });
      return p;
    },
    cut(p, how) { p.net = how; if (how === 'closed') p.onLink(false); if (how === 'up') p.onLink(true); },
    /** Somebody else in the room, who sends what they like. */
    stranger(code) { return (m) => { for (const you of rooms.get(code)) you.onMessage(m); }; },
    async run(ms, each = null) {
      const end = now + ms;
      for (;;) {
        jobs.sort((a, b) => a.at - b.at || a.id - b.id);
        const j = jobs[0]; if (!j || j.at > end) break;
        jobs.shift(); now = Math.max(now, j.at); if (j.every) { j.at = now + j.every; jobs.push(j); }
        j.fn(); each?.(); for (let i = 0; i < 4; i++) await null;
      }
      now = end; await new Promise(done => setImmediate(done));                          // whatever still waits for a promise gets its turn
    }
  };
  return w;
}
const HOUSE = { bpm: 128, offset: 0.25, confidence: 1 }, SONG = { lengthMs: 180000, grid: HOUSE };
/** Two pages in one room. go: also with the song ready and the race under way. */
async function pair(w, { go = true, a = {}, b = {}, song = SONG, song2 = song } = {}) {
  const A = w.page('ANNA', { started: 5000, ...a }), B = w.page('BEN', { started: 1234567, ...b });
  A.race.open(); await w.run(500); B.race.join(A.race.code); await w.run(1500);
  if (go) { A.race.ready(song); await w.run(300); B.race.ready(song2); await w.run(4500); }
  return { A, B, a: A.race, b: B.race };
}

say('── codes ──');
{
  const codes = Array.from({ length: 3000 }, newCode);
  t('a code has five signs, no vowels, and reads back as itself', codes.every(c => /^[BCDFGHJKMNPQRSTVWXYZ3479]{5}$/.test(c) && cleanCode(c) === c), codes.find(c => cleanCode(c) !== c));
  t('codes do not repeat themselves (3000 of 8 million)', new Set(codes).size > 2980, String(new Set(codes).size));
  t('typed in small letters, with spaces and dashes', cleanCode(' kx-3 fp ') === 'KX3FP');
  t('5, 2, 8 and 6 are read as S, Z, B and G, which look the same', cleanCode('52864') === 'SZBG4');
  const no = ['', null, undefined, 'KX3F', 'KX3FPQ', 'AEIOU', 'KX3F!', '<b>KX', {}, [], 12, 'K'.repeat(1e6)];
  t('anything else is no code', no.every(x => cleanCode(x) === null), JSON.stringify(no.map(cleanCode)));
}

say('── the dice of a race ──');
{
  const box = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; let same = 0;
  for (let place = 0; place < 4000; place++) for (let nth = 0; nth < 4; nth++) { const x = raceDice(123456789, place, nth); box[Math.floor(x * 10)]++; if (x === raceDice(123456789, place, (nth + 1) % 4)) same++; }
  t('16,000 throws: between 0 and 1, and every tenth comes up about as often', box.reduce((x, y) => x + y) === 16000 && Math.min(...box) > 1450 && Math.max(...box) < 1750, box.join(' '));
  t('the same place gives the same throw, another seed or place another one', raceDice(7, 40, 2) === raceDice(7, 40, 2) && raceDice(7, 40, 2) !== raceDice(8, 40, 2) && raceDice(7, 40, 2) !== raceDice(7, 41, 2) && same === 0);
}

say('── what a stranger can send ──');
{
  const id = 'abcdefghijkl', ok = { v: RACE_VERSION, t: 'state', id, n: 3, s: 1200, k: 7, p: 0, d: 0, h: 0 };
  t('a state in order is taken', JSON.stringify(readMessage(ok)) === JSON.stringify({ t: 'state', id, n: 3, score: 1200, combo: 7, paused: false, done: false, knows: false }), JSON.stringify(readMessage(ok)));
  const odd = [null, undefined, 0, 'hello', [], [ok], {}, () => ok, { ...ok, id: 'short' }, { ...ok, id: { toString: () => id } }, { ...ok, id: 'ABCDEFGHIJKL' }, { ...ok, n: 0 }, { ...ok, n: NaN }, { ...ok, n: '3' }, { ...ok, n: 1e9 }, { ...ok, v: '1' }, { ...ok, v: 2 }, { ...ok, t: 'toString' }, { ...ok, t: '__proto__' }, { ...ok, t: null }];
  const values = ['1200', NaN, Infinity, -1, 1.5, 1e15, null, {}, [5], true];
  for (const s of values) odd.push({ ...ok, s }, { ...ok, k: s }); for (const p of [2, '1', true, null]) odd.push({ ...ok, p }, { ...ok, d: p }, { ...ok, h: p });
  const seat = { v: RACE_VERSION, t: 'seat', id, n: 1, to: 'mnopqrstuvwx', name: 'ANNA', song: 'supercell', seed: 5, timing: 'normal', nofail: 0 }, go = { v: RACE_VERSION, t: 'go', id, n: 1, in: 4000, c: 100, held: 0, bpm: 128, off: 0.25 };
  for (const x of [{ to: 'x' }, { to: undefined }, { song: 5 }, { song: 'x'.repeat(65) }, { seed: -1 }, { seed: 2 ** 32 }, { timing: 'easy' }, { timing: ['normal'] }, { nofail: true }]) odd.push({ ...seat, ...x });
  for (const x of [{ in: 4001 }, { in: '4000' }, { c: -1 }, { held: null }, { bpm: 1e9 }, { bpm: NaN }, { bpm: '128' }, { off: -1 }, { off: 1e6 }]) odd.push({ ...go, ...x });
  const through = odd.filter(m => readMessage(m) !== null);
  t(`${odd.length} messages with something wrong in them: not one is taken`, readMessage(seat) && readMessage(go) && through.length === 0, JSON.stringify(through[0]));
  const name = (x) => readMessage({ v: RACE_VERSION, t: 'hello', id, n: 1, name: x }).name;
  t('a name is cleaned like the ones on the board: no tags, 16 signs at most', !/[<>="'()/]/.test(name('<img src=x onerror=alert(1)>')) && name('<img src=x onerror=alert(1)>').length <= 16 && name('  Max  ') === 'Max', name('<img src=x onerror=alert(1)>'));
  t('no name, a very long one or no text at all: PLAYER 2', ['', 'x', 'y'.repeat(65), 5, null, undefined, { a: 1 }, ['Max'], NO_NAME].every(x => name(x) === 'PLAYER 2'));
  t('another version of the game: its question and its no are understood, the rest is not', readMessage({ v: 9, t: 'hello', id, n: 1, name: 5 }).t === 'stranger' && readMessage({ v: 9, t: 'no', id, n: 1, to: id, why: 'soup' }).why === 'version' && !readMessage({ ...seat, v: 9 }) && !readMessage({ ...ok, v: 9 }));
  const r = rng(41), any = () => [null, '', 'x'.repeat(200), -1, 0, 1, 0.5, 1e20, NaN, true, {}, [], id, 'supercell', 'normal', 128][Math.floor(r() * 16)], known = new Set(['t', 'id', 'n', 'to', 'why', 'name', 'song', 'seed', 'rules', 'len', 'c', 'in', 'held', 'grid', 'score', 'combo', 'paused', 'done', 'knows']);
  let threw = '', extra = 0;
  for (let i = 0; i < 40000 && !threw; i++) {
    const m = { ...[ok, seat, go][i % 3], evil: 'x' }; for (const k of Object.keys(m)) if (r() < 0.15) m[k] = any();
    try { const got = readMessage(m); if (got && Object.keys(got).some(k => !known.has(k))) extra++; } catch (e) { threw = e.message + ' ' + JSON.stringify(m); }
  }
  t('40,000 messages with things swapped at random: no error, and nothing gets in that this game does not know', !threw && extra === 0, threw || String(extra));
}

say('── a race ──');
await quiet(async () => {
  const w = world(), { A, B, a, b } = await pair(w, { a: { rules: { timingMode: 'strict', noFail: true } }, b: { rules: { timingMode: 'relaxed', noFail: false } } });
  console.log = say;
  t('both play the same song with the same dice, by the rules of the one who opened the room', a.phase === 'race' && b.phase === 'race' && a.song === b.song && SONGS.includes(a.song) && a.seed === b.seed && b.rules.timingMode === 'strict' && b.rules.noFail === true && a.code === b.code, JSON.stringify([a.phase, b.phase, a.song, b.song]));
  t('each knows the name of the other', a.rival.name === 'BEN' && b.rival.name === 'ANNA');
  const startA = a.startAt - 5000, startB = b.startAt - 1234567;
  t('…and starts at the same moment, though their clocks are 20 minutes apart', Math.abs(startA - startB) <= 1 && a.msToStart < 0, `${startA} ${startB}`);
  a.play({ score: 1500, combo: 7 }); b.play({ score: 900, combo: 4 }); await w.run(700);
  t('each sees the score and the combo of the other', a.rival.score === 900 && a.rival.combo === 4 && b.rival.score === 1500 && b.rival.combo === 7, JSON.stringify([a.rival, b.rival]));
  b.play({ score: 900, combo: 4, paused: true }); await w.run(90);
  t('a pause is told at once', a.rival.paused === true); b.play({ score: 900, combo: 4 }); console.log = () => {};
  const from = w.now; let score = 1500; for (let i = 0; i < 300; i++) { score += 100; a.play({ score, combo: i }); await w.run(200); }
  const sent = w.log.filter(m => m.at > from && m.from === 'ANNA').length, idle = w.log.filter(m => m.at > from && m.from === 'BEN').length;
  console.log = say; t('60 s with a hit every 0.2 s: two messages a second, and one every two seconds from the page where nothing happens', sent <= 122 && sent >= 100 && idle >= 28 && idle <= 32, `${sent} and ${idle}`); console.log = () => {};
  a.finish(score); await w.run(3000);
  console.log = say; t('who is done first waits: no winner while the other one still plays', a.phase === 'race' && a.result === null && b.result === null && b.rival.done && b.rival.score === score && !a.on && b.on); console.log = () => {};
  b.play({ score: 40000, combo: 60 }); await w.run(5000); b.finish(40100); await w.run(3000);
  console.log = say;
  t('the end: one has won, the other has lost, and both pages say so', a.phase === 'over' && b.phase === 'over' && a.result === -1 && b.result === 1 && a.rival.score === 40100, JSON.stringify([a.result, b.result, a.rival.score]));
  t('…then both leave the room, and the result stays', A.closed === 1 && B.closed === 1 && (a.leave(), b.leave(), a.result === -1 && b.result === 1)); console.log = () => {};
  const d = await pair(world()); d.a.finish(500); d.b.finish(500); await d.a; console.log = say;
});
await quiet(async () => {
  const w = world(), { a, b } = await pair(w); a.play({ score: 500 }); a.finish(500); b.finish(500); await w.run(1000);
  console.log = say; t('the same score: a draw', a.result === 0 && b.result === 0); console.log = () => {};
  const w2 = world(), p = await pair(w2); p.b.play({ score: 9000, combo: 3 }); await w2.run(800); p.b.finish(100); await w2.run(800); p.a.finish(5000); await w2.run(800);
  console.log = say; t('a final score below what was seen before does not count', p.a.rival.score === 9000 && p.a.result === -1, JSON.stringify(p.a.rival));
});
await quiet(async () => {
  const off = [], r = rng(12);
  for (let i = 0; i < 150; i++) { const w = world({ way: () => 5 + r() * 120 }), { a, b } = await pair(w); off.push(Math.abs((a.startAt - 5000) - (b.startAt - 1234567))); }
  off.sort((x, y) => x - y);
  console.log = say; t(`150 races on a shaky network (10 to 250 ms from page to page): the starts lie ${Math.round(off[75])} ms apart as a rule, ${Math.round(off[149])} at worst`, off[75] < 30 && off[149] < 100, off.slice(-5).join()); console.log = () => {};
  let ok = 0, seen = 0; for (let i = 0; i < 40; i++) { const w = world({ loss: () => r() < 0.3 }), { a, b } = await pair(w, { go: false }); await w.run(8000); a.ready(SONG); b.ready(SONG); await w.run(9000); if (a.phase === 'race' && b.phase === 'race') seen++; a.play({ score: 700 }); b.play({ score: 900 }); await w.run(4000); a.finish(700); b.finish(900); await w.run(12000); if (a.result === -1 && b.result === 1) ok++; }
  console.log = say; t('three messages in ten get lost, 40 races: all of them start, and end the same on both pages', seen === 40 && ok === 40, `${seen} started, ${ok} ended`);
});

say('── the connection goes ──');
await quiet(async () => {
  for (const how of ['silent', 'closed']) {
    const w = world(), { A, a, b } = await pair(w); a.play({ score: 300, combo: 2 }); b.play({ score: 200, combo: 1 }); await w.run(2000);
    w.cut(A, how); await w.run(5500); const early = [a.phase, b.phase, a.quiet, b.quiet]; a.play({ score: 800, combo: 5 }); w.cut(A, 'up'); await w.run(2600);
    console.log = say; t(`gone for five seconds (${how}): the score is marked as old, then the race goes on`, early.join() === 'race,race,true,true' && a.phase === 'race' && b.phase === 'race' && b.rival.score === 800 && !a.quiet && !b.quiet, JSON.stringify([early, b.rival])); console.log = () => {};
    w.cut(A, how); await w.run(9000); const still = a.phase === 'race' && b.phase === 'race'; await w.run(5500);
    console.log = say; t(`gone for good (${how}): after 12 seconds both pages stop waiting`, still && a.phase === 'closed' && b.phase === 'closed' && a.why === 'lost' && b.why === 'lost' && !a.on && a.result === null, JSON.stringify([still, a.phase, a.why, b.phase, b.why])); console.log = () => {};
  }
  const w = world(), { A, a, b } = await pair(w); a.play({ score: 300, paused: true }); await w.run(1000); w.cut(A, 'silent'); await w.run(25000); const kept = b.phase; await w.run(8000);
  const w1 = world(), u = await pair(w1, { go: false }); w1.cut(u.A, 'silent'); await w1.run(25000); const waits = u.b.phase; await w1.run(8000);
  console.log = say; t('30 seconds for a player who has paused, and before the start: a phone goes to sleep when it is put down, and songs can take long to load', kept === 'race' && b.phase === 'closed' && b.why === 'lost' && waits === 'seated' && u.b.phase === 'closed' && u.b.why === 'lost', JSON.stringify([kept, b.phase, waits, u.b.phase, u.b.why])); console.log = () => {};
  const w2 = world(), p = await pair(w2); p.A.asleep = true; await w2.run(8000); p.A.asleep = false; await w2.run(600); const awake = p.a.phase === 'race' && p.b.phase === 'race';
  console.log = say; t('a page that stood still for eight seconds does not take the other one for lost', awake, JSON.stringify([p.a.phase, p.a.why, p.b.phase, p.b.why])); console.log = () => {};
  const w3 = world(), q = await pair(w3); q.b.finish(400); await w3.run(600); w3.cut(q.B, 'silent'); await w3.run(60000); q.a.play({ score: 350 }); q.a.finish(350); await w3.run(600);
  console.log = say; t('the other one was done before the connection went: the race still has a winner', q.a.phase === 'over' && q.a.result === -1); console.log = () => {};
  const w4 = world(), s = await pair(w4); s.b.play({ score: 400, combo: 9 }); await w4.run(700); s.a.finish(350); await w4.run(700); w4.cut(s.B, 'silent'); await w4.run(20000);
  console.log = say; t('it goes while the other one still plays: nobody has won, the last score is known', s.a.phase === 'closed' && s.a.why === 'lost' && s.a.result === null && s.a.rival.score === 400);
});

say('── leaving, and those who come too late ──');
await quiet(async () => {
  const w = world(), { A, a, b } = await pair(w); a.leave(); await w.run(100);
  console.log = say; t('who leaves in the middle: the other one is told at once', a.phase === 'closed' && a.why === 'quit' && A.closed === 1 && b.phase === 'closed' && b.why === 'left'); console.log = () => {};
  const w1 = world(), e = await pair(w1, { go: false }); e.b.leave(); await w1.run(200);
  console.log = say; t('…before the start too', e.a.phase === 'closed' && e.a.why === 'left'); console.log = () => {};
  const w2 = world(), p = await pair(w2); p.a.finish(700); p.a.leave(); await w2.run(300); p.b.finish(600); await w2.run(300);
  console.log = say; t('who leaves after the last note: the score counts', p.b.phase === 'over' && p.b.result === -1); console.log = () => {};
  const w3 = world(), q = await pair(w3), C = w3.page('CARL', { started: 9 }); C.race.join(q.a.code); await w3.run(2000);
  console.log = say; t('a third player is told that the room is full, and the race goes on', C.race.phase === 'closed' && C.race.why === 'full' && q.a.phase === 'race' && q.b.phase === 'race'); console.log = () => {};
  const send = w3.stranger(q.a.code), id = 'zzzzzzzzzzzz'; q.b.play({ score: 100, combo: 1 }); await w3.run(700);
  for (const m of [{ t: 'state', s: 99999, k: 5, p: 0, d: 1, h: 1 }, { t: 'bye' }, { t: 'no', to: q.b.id, why: 'full' }, { t: 'go', in: 0, c: 0, held: 0, bpm: 60, off: 0 }]) send({ v: RACE_VERSION, id, n: 1, ...m }); await w3.run(300);
  console.log = say; t('somebody else in the room can not speak for one of the two', q.a.phase === 'race' && q.a.rival.score === 100 && q.b.phase === 'race'); console.log = () => {};
  for (let i = 0; i < 200; i++) send({ v: RACE_VERSION, t: 'hello', id, n: i + 1 });
  console.log = say; t('a flood of messages: both leave the room and play on alone', q.a.phase === 'closed' && q.a.why === 'lost' && q.A.closed === 1 && q.b.phase === 'closed'); console.log = () => {};
  const w4 = world(), H = w4.page('HOST'); H.race.open(); await w4.run(300); const old = w4.stranger(H.race.code); w4.log.length = 0; old({ v: 7, t: 'hello', id, n: 1, name: 'x' }); await w4.run(100);
  console.log = say; t('a game of another version is told so, and the seat stays free', H.race.phase === 'open' && w4.log[0].t === 'no' && w4.log[0].why === 'version' && w4.log[0].to === id); console.log = () => {};
  const G = w4.page('GUEST'); G.race.join('KX3FP'); await w4.run(300); w4.stranger('KX3FP')({ v: 7, t: 'no', id, n: 1, to: G.race.id }); await w4.run(50);
  console.log = say; t('…and the other way round', G.race.phase === 'closed' && G.race.why === 'version'); console.log = () => {};
  const w5 = world(), s = await pair(w5, { song2: { ...SONG, lengthMs: 171000 } }), w6 = world(), m = await pair(w6, { song2: { ...SONG, lengthMs: 0 } }), w7 = world(), u = await pair(w7, { go: false, b: { songs: ['something-else'] } });
  console.log = say;
  t('another file under the same name, or none: no race, and both know why', [s, m].every(x => x.a.why === 'song' && x.b.why === 'song'), JSON.stringify([s.a.why, s.b.why, m.a.why, m.b.why]));
  t('a song this game does not have: another version', u.b.why === 'version' && u.a.why === 'left', JSON.stringify([u.a.why, u.b.why])); console.log = () => {};
  const w8 = world(), lone = w8.page('LONE'); lone.race.join('KX3FP'); await w8.run(100000); const waits = lone.race.phase; await w8.run(25000);
  console.log = say; t('nobody in the room: it asks for two minutes, then says so', waits === 'asking' && lone.race.why === 'nobody', waits); console.log = () => {};
  const w9 = world(), broken = w9.page('X', { open: async () => { throw new Error('no net'); } }), offL = w9.page('Y', { open: async () => { throw Object.assign(new Error('x'), { code: 'anon_disabled' }); } }), none = w9.page('Z', { open: async () => { throw Object.assign(new Error('x'), { code: 'local' }); } });
  for (const p of [broken, offL, none]) p.race.open(); await w9.run(10);
  const dead = w9.page('D'); dead.net = 'silent'; dead.race.open(); await w9.run(16000);
  console.log = say; t('no way to the room: NO CONNECTION. Not switched on by the owner: that is what it says', broken.race.why === 'offline' && dead.race.why === 'offline' && offL.race.why === 'off' && none.race.why === 'off' && Object.values(WHY).every(x => x.length <= 40), JSON.stringify([broken.race.why, dead.race.why, offL.race.why, none.race.why])); console.log = () => {};
  let go; const slow = w9.page('S', { open: () => new Promise(res => { go = res; }) }); slow.race.open(); await w9.run(100); slow.race.leave(); go(); await w9.run(100);
  console.log = say; t('left while it was still connecting: the line that comes later is closed again', slow.race.phase === 'closed' && slow.closed === 1);
});

say('── the beat ──');
await quiet(async () => {
  const w = world(), beat = 60 / 128, { a, b } = await pair(w, { song: { lengthMs: 180000, grid: { bpm: 128, offset: 0.01, confidence: 1 } }, song2: { lengthMs: 180030, grid: { bpm: 128, offset: beat - 0.02, confidence: 0.9 } } });
  const mine = a.gridFor({ bpm: 128, offset: 0.01, confidence: 1 }), yours = b.gridFor({ bpm: 128, offset: beat - 0.02, confidence: 0.9 });
  console.log = say;
  t('a browser that reads the file 30 ms earlier keeps its own beat, but counts it like the other page', mine.offset === 0.01 && Math.abs(yours.offset + 0.02) < 1e-9 && yours.confidence === 0.9, JSON.stringify([mine, yours]));
  t('another tempo (one of the two has tapped it, or heard half of it): the one of the host counts', b.gridFor({ bpm: 120, offset: 0.1 }).bpm === 128 && Math.abs(b.gridFor({ bpm: 120, offset: 0.1 }).offset - 0.01) < 1e-9);
  const far = new LiveRace({ connect: () => {}, songs: SONGS }); far.ready({ lengthMs: 1000, grid: { bpm: 128, offset: 3 * beat + 0.1 } });
  t('a first beat given some beats later is brought back to the first', Math.abs(far.mine.ready.grid.offset - 0.1) < 1e-9 && far.gridFor(HOUSE) === HOUSE);
});

say('── the way through Supabase Realtime ──');
await quiet(async () => {
  const calls = [], heard = [], links = []; let status, on;
  const channel = { state: 'joining', on: (...x) => { on = x; return channel; }, subscribe: (fn) => { status = fn; }, send: async (m) => { calls.push(m); } };
  const client = { realtime: { isConnected: () => client.up }, up: true, channel: (...x) => { client.made = x; return channel; }, removeChannel: async (c) => { client.gone = c; } };
  const room = realtimeRoom(client, 'KX3FP', { onMessage: (m) => heard.push(m), onLink: (up) => links.push(up) });
  const early = room.send({ a: 1 }); channel.state = 'joined'; status('SUBSCRIBED'); const sent = room.send({ a: 2 }); client.up = false; const cut = room.send({ a: 3 });
  on[2]({ payload: { b: 1 } }); on[2](null); status('CHANNEL_ERROR', new Error('gone')); room.close();
  console.log = say;
  t('its own channel for every code, and nothing comes back to the sender', client.made[0] === 'shuffle-rush-race:KX3FP' && client.made[1].config.broadcast.self === false && on[0] === 'broadcast' && on[1].event === 'race');
  t('nothing is sent while the channel is not joined or the line is down (supabase-js would send each one as a web request)', early === false && sent === true && cut === false && calls.length === 1 && calls[0].event === 'race' && calls[0].payload.a === 2, JSON.stringify(calls));
  t('what comes in is handed on, the line is reported, and leaving gives the channel back', heard[0].b === 1 && heard.length === 2 && links.join() === 'true,false' && client.gone === channel);
});

say(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
