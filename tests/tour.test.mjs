/** Shuffle Rush: the tour (v2.6). Its rules, its progress, and what a stage changes in GameScene, run in Node on stand-ins for Phaser.
 *  node tests/tour.test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replaceAll('\r\n', '\n');
let pass = 0, fail = 0;
function t(name, cond, detail = '') { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name} ${detail}`); } }
const say = console.log, warn = console.warn, quiet = async (fn) => { console.log = console.warn = () => {}; try { return await fn(); } finally { console.log = say; console.warn = warn; } };
const disk = {}; let blocked = false; const shut = () => { if (blocked) throw new Error('storage is blocked'); };
globalThis.localStorage = { getItem: k => { shut(); return k in disk ? disk[k] : null; }, setItem: (k, v) => { shut(); disk[k] = String(v); }, removeItem: k => { shut(); delete disk[k]; } };
const clean = () => { for (const k of Object.keys(disk)) delete disk[k]; };
/** Dice that always fall the same way. */
const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };

const { STAGES, TWISTS, TIPS, NOTE_SKINS, TourRun, Tour, NoteSkin, CLEAN, EXACT, READ_MS } = await import('../Tour.js');
const { THEMES } = await quiet(() => import('../ThemeManager.js')), { BACKDROP_STYLES } = await quiet(() => import('../Backdrop.js')), { bakeNotes, NOTE_SHAPES } = await quiet(() => import('../StageArt.js'));
const { default: GameScene } = await quiet(() => import('../GameScene.js'));

const FULL = +src('Player.js').match(/health: (\d+)/)[1];      // what the player has in the game
console.log('── the nine stages ──');
{
  t('nine stages, every one with a name, a look and a crew of its own', STAGES.length === 9 && new Set(STAGES.map(s => s.name)).size === 9 && new Set(STAGES.flatMap(s => s.crew.map(c => c[0]))).size === STAGES.reduce((n, s) => n + s.crew.length, 0));
  t('every theme of the game is played once', STAGES.map(s => s.theme).sort().join() === Object.keys(THEMES).sort().join(), STAGES.map(s => s.theme).join());
  t('every backdrop exists and is a moving one', STAGES.every(s => BACKDROP_STYLES.includes(s.backdrop) && s.backdrop !== 'off'), STAGES.map(s => s.backdrop).join());
  const meant = [...src('StageManager.js').matchAll(/name: ['"]([^'"]+)['"]/g)].map(m => m[1]), names = STAGES.map(s => s.name);
  t('the five stages the game was meant to have are there, in their order', meant.length === 5 && meant.every((n, i) => names.includes(n) && (!i || names.indexOf(n) > names.indexOf(meant[i - 1]))) && names[0] === meant[0] && names[8] === meant[4], meant.join());
  t('GLASS FLOOR: half the health the player has in this game', new TourRun(5).startHealth === FULL / 2);
  t('every twist has a sentence for the card, and every sentence is used', STAGES.every(s => s.twists.every(x => TWISTS[x])) && Object.keys(TWISTS).every(x => STAGES.some(s => s.twists.includes(x))));
  t('…and a tip for who loses to it', ['none', ...Object.keys(TWISTS)].every(x => /\w/.test(TIPS[x] || '')) && Object.keys(TIPS).length === Object.keys(TWISTS).length + 1);
  const numbers = (r) => JSON.stringify([r.crowd, r.stay, r.step, r.feed, r.startHealth, Array.from({ length: 50 }, (_, i) => r.alpha(i / 49))]), plain = new TourRun(1), alone = (x) => { const r = new TourRun(1); r.stage = { ...r.stage, twists: [x] }; return numbers(r); };
  t('…and every twist changes something in the game', Object.keys(TWISTS).every(x => alone(x) !== numbers(plain)) && new Set(Object.keys(TWISTS).map(alone)).size === Object.keys(TWISTS).length);
  t('a stage without a twist plays by the numbers of the endless run', numbers(plain) === JSON.stringify([1, 0.8, 10, 0, FULL, Array(50).fill(1)]) && FULL > 0, FULL);
  t('whatever hides the notes, the last quarter of the way is seen, and never more than half is hidden', STAGES.every((_, i) => { const r = new TourRun(i + 1), way = Array.from({ length: 101 }, (_, k) => r.alpha(k / 100)); return way.every(a => a >= 0 && a <= 1) && way.slice(75).every(a => a === 1) && way.filter(a => a < 0.5).length <= 50; }));
  t('the crew gets tougher to the end, and the boss is the toughest', STAGES.every(s => s.crew.every((c, i) => !i || c[1] > s.crew[i - 1][1])));
}

console.log('── stars ──');
{
  const run = (hits, perfects, misses, over = {}) => { const r = new TourRun(1); for (let i = 0; i < misses; i++) r.count('MISS', 0); for (let i = 0; i < hits; i++) r.count(i < perfects ? 'PERFECT!' : i % 2 ? 'GOOD!' : 'HIT!', i + 1); return r.result({ won: true, score: 1, ...over }); };
  t(`one star for clearing it, the second from ${CLEAN * 100} % of the notes, the third from ${EXACT * 100} % of the hits PERFECT`, run(84, 84, 16).stars === 1 && run(85, 50, 15).stars === 2 && run(85, 51, 15).stars === 3 && run(100, 59, 0).stars === 2 && run(100, 60, 0).stars === 3);
  t('a lost stage has none, NO-FAIL never more than one', run(100, 100, 0, { won: false }).stars === 0 && run(100, 100, 0, { noFail: true }).stars === 1);
  t('no note at all is no division by zero', JSON.stringify(new TourRun(1).result({ won: false })) === JSON.stringify({ won: false, score: 0, clean: 0, exact: 0, bestCombo: 0, noFail: false, stars: 0 }));
  const r = new TourRun(1); for (const [word, combo] of [['HIT!', 1], ['GOOD!', 2], ['PERFECT!', 3], ['MISS', 0], ['HIT!', 1], ['HIT!', 2]]) r.count(word, combo); t('the best combo is the longest one the game has counted', r.bestCombo === 3 && r.hits === 5 && r.perfects === 1 && r.misses === 1);
}

t('no rival has the name of a power-up', STAGES.every(s => s.crew.every(([name]) => !src('Powerups.js').includes(`label: '${name}'`))));

console.log('── progress ──');
{
  clean(); t('at first only stage 1 is open', STAGES.filter((_, i) => Tour.open(i + 1)).length === 1 && Tour.open(1) && Tour.next() === 1 && Tour.total() === 0 && !Tour.open(0) && !Tour.open(10));
  let s = Tour.save(1, { won: false, stars: 0, score: 9000 }); t('a lost stage opens nothing and leaves nothing', !s.opened && !s.record && Tour.next() === 1 && !disk.shuffleRushTour);
  s = Tour.save(1, { won: true, stars: 2, score: 500 }); t('a cleared one opens the next, once', s.opened === 2 && !s.record && Tour.open(2) && !Tour.open(3) && Tour.next() === 2);
  s = Tour.save(1, { won: true, stars: 1, score: 800 }); t('the stars stay when it goes worse, and a better score is a record', !s.opened && s.record && Tour.read()[0].stars === 2 && Tour.read()[0].score === 800);
  s = Tour.save(1, { won: true, stars: 3, score: 100 }); t('…and the other way round', !s.record && s.better && Tour.read()[0].stars === 3 && Tour.read()[0].score === 800);
  s = Tour.save(2, { won: true, stars: 2, score: 10 }); t('the star that reaches 5 brings the first new notes, once', s.notes?.id === 'cards' && Tour.save(2, { won: true, stars: 3, score: 10 }).notes === null, JSON.stringify(s));
  t('notes can be chosen when the stars are there, and not before', NoteSkin.set('cards') && NoteSkin.get().id === 'cards' && !NoteSkin.set('royal') && NoteSkin.get().id === 'cards' && !NoteSkin.set('nonsense'));
  disk.shuffleRushNoteSkin = 'royal'; t('notes somebody has no stars for are not shown', NoteSkin.get().id === 'classic');
  for (let n = 3; n <= 9; n++) s = Tour.save(n, { won: true, stars: 3, score: 10 }); t('the last stage finishes the tour, and all 27 stars open every set of notes', s.finished && !s.opened && Tour.total() === 27 && Tour.next() === 9 && NOTE_SKINS.every(k => NoteSkin.set(k.id)) && !Tour.save(9, { won: true, stars: 3, score: 11 }).finished);
  const rubbish = ['', '{', 'null', '7', '"x"', '[]', '{"stages":7}', '{"stages":[null,{"stars":"3"},{"stars":-4,"score":-1},{"stars":99,"score":1e300},{"stars":2.9,"score":"a"}]}'];
  t('whatever stands in the storage, the tour can be read', rubbish.every(x => { disk.shuffleRushTour = x; const all = Tour.read(); return all.length === 9 && all.every(a => Number.isInteger(a.stars) && a.stars >= 0 && a.stars <= 3 && Number.isInteger(a.score) && a.score >= 0) && Tour.open(1) && Tour.next() >= 1; }));
  blocked = true; let ok = true; try { ok = Tour.total() >= 0 && !!Tour.save(1, { won: true, stars: 1, score: 1 }) && !!NoteSkin.get(); NoteSkin.set('classic'); } catch (e) { ok = String(e); } blocked = false; t('a browser that blocks its storage can still play', ok === true, ok);
  clean(); blocked = true; Tour.save(1, { won: true, stars: 3, score: 5 }); Tour.save(2, { won: true, stars: 2, score: 5 }); const inside = [Tour.open(3), Tour.total(), NoteSkin.set('cards') && NoteSkin.get().id].join(); blocked = false;
  t('…and its tour goes on until the page is closed: the next stage is open and the new notes are there', inside === 'true,5,cards' && !disk.shuffleRushTour, inside);
  Tour.save(1, { won: true, stars: 1, score: 1 }); NoteSkin.set('classic'); t('as soon as it can be saved, it is', JSON.parse(disk.shuffleRushTour).stages[1].stars === 2 && disk.shuffleRushNoteSkin === 'classic'); clean();
}

console.log('── notes ──');
{
  t('every set has three different shapes, so the lanes can be told apart without their colours; the first is the one the game always had', NOTE_SKINS.every(s => new Set(s.shapes).size === 3) && NOTE_SKINS[0].shapes.join() === NOTE_SHAPES.join() && NOTE_SKINS[0].stars === 0 && NOTE_SKINS.at(-1).stars <= 27);
  const drawn = {}, pen = (key) => { const at = drawn[key] = []; return new Proxy({}, { get: (_, k) => (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : (...a) => { if (/To$|^arc$/.test(String(k))) at.push(a); }), set: () => true }); };
  bakeNotes({ textures: { exists: () => false, createCanvas: (key) => ({ getContext: () => pen(key), refresh() {} }) } }, [...new Set(NOTE_SKINS.flatMap(s => s.shapes))]);
  const shapes = [...new Set(NOTE_SKINS.flatMap(s => s.shapes))], inside = (key) => drawn[key].flat().every(v => Number.isFinite(v) && v >= -20 && v <= 180);
  t('every shape is drawn, as a note and as its target, inside its picture', shapes.every(s => ['note', 'gloss', 'target'].every(k => drawn[`sr-${k}-${s}`]?.length && inside(`sr-${k}-${s}`))), shapes.filter(s => !drawn['sr-note-' + s]?.length).join());
}

console.log('── how hard it is ──');
{
  // a made-up player: hits so many of the notes, and so many of the hits are PERFECT
  const play = (n, skill, roll) => {
    const r = new TourRun(n), at = { hp: r.startHealth, i: 0, hits: 0, misses: 0 }; let foe = { health: r.health(0), maxHealth: r.health(0) };
    while (at.hp > 0) {
      if (roll() < skill) { at.hits++; if (at.hits % 40 === 0) at.hp = Math.min(FULL, at.hp + 10); const x = roll(), word = x < skill * 0.7 ? 'PERFECT!' : x < 0.9 ? 'GOOD!' : 'HIT!'; r.count(word, 0); foe.health -= { 'PERFECT!': 30, 'GOOD!': 25, 'HIT!': 20 }[word]; r.turnsUp(at.i, foe); if (foe.health <= 0) { if (r.won(++at.i)) return true; foe = { health: r.health(at.i), maxHealth: r.health(at.i) }; } }
      else { r.count('MISS', 0); at.misses++; at.hp -= r.stage.miss + (at.misses % 10 ? 0 : 5); foe.health = Math.min(foe.maxHealth, foe.health + r.feed); }
    }
    return false;
  };
  const rate = (skill) => STAGES.map((_, i) => { const roll = dice(i + 1); let won = 0; for (let k = 0; k < 300; k++) if (play(i + 1, skill, roll)) won++; return Math.round(won / 3); });
  const good = rate(0.95), new_ = rate(0.6), half = rate(0.4);
  t('who hits 95 % clears every stage', good.every(x => x >= 95), good.join()); t('who hits 60 % gets through the first more often than not, and not through the last', new_[0] > 50 && new_[8] < 5, new_.join()); t('who hits 40 % clears none for sure', half.every(x => x < 15), half.join());
}

console.log('── in the game ──');
const any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : any), apply: () => any, set: () => true });
const { default: Phaser } = await import('phaser'); Phaser.Display ??= any; Phaser.Utils ??= any;      // the stand-in has no colours
function scene(over = {}) {
  const s = Object.create(GameScene.prototype), timers = [], said = [], hurt = [], started = [];
  Object.assign(s, { sys: { isActive: () => true }, textures: any, add: any, tweens: any, cameras: any, physics: any, input: any, events: any, scale: { width: 1024, height: 768 }, registry: { get: () => undefined }, stage: any, juice: any, replay: null, powerups: null, race: null, tour: null, noFail: false, currentTrack: null,
    scene: { isActive: () => true, restart: (d) => started.push(['again', d]), start: (k, d) => started.push([k, d]) }, time: { delayedCall: (ms, fn) => { timers.push({ ms, fn }); return { remove() {} }; }, addEvent: () => any }, sound: { add: () => any, play() {} }, _sfx: () => 1,
    player: { health: 80, takeDamage: (n) => hurt.push(n), die() {}, setComboIntensity() {}, updateHitProgress() {}, updateMissProgress() {} }, enemy: { health: 100, maxHealth: 200, _hpTo(h) { this.health = Math.min(this.maxHealth, h); }, _floatText() {}, attack() {}, dance() {}, setComboIntensity() {}, updateMissProgress() {} }, ms: 1e6,
    chartMode: 'off', chartRun: null, chartIndex: [], isMobile: false, beatMarkers: [], beatCount: 0, nextSpawnBeat: 0, score: 0, combo: 0, totalHits: 0, totalMisses: 0, enemiesDefeated: 0, currentBPM: 120, songRate: 1, subdivide: 1, _gridReady: true, currentColorIndex: 0, neonColors: [1, 2, 3], _cornerButtons: [],
    enemyCountText: { setText(x) { this.text = x; } }, scoreText: any, comboText: any, laneConfig: [0, 1, 2].map(i => ({ x: i, color: 0, keys: ['A', 'B', 'C'] })), showFeedback: (x) => said.push(x), setLowHealthState() {}, updateComboVisuals() {}, _clearMarkers() { this.beatMarkers = []; } }, over);
  s.rhythmSystem = { bpm: 120, get beatInterval() { return 60000 / this.bpm; }, now: () => s.ms / 1000, nowMs: () => s.ms, setBPM(b) { this.bpm = b; }, start() {}, stop() {} };
  return Object.assign(s, { timers, said, hurt, started });
}
await quiet(async () => {
  const tell = (...a) => { console.log = say; t(...a); console.log = () => {}; };
  const roll = (tour, count = 6000) => { const s = scene({ tour }), d = dice(7), out = { gap: 0, same: 0 }; let last = null; for (let i = 0; i < count; i++) { s.beatCount = 0; const n = s._rollNote(s, d), now = n.laneIdx + n.selectedKey; out.gap += s.nextSpawnBeat; if (now === last) out.same++; last = now; } return { gap: out.gap / count, same: out.same / count }; };
  const free = roll(null), first = roll(new TourRun(1)), crowd = roll(new TourRun(2)), roam = roll(new TourRun(3)), up = new TourRun(1); up.up = true;
  tell('stage 1 throws the same notes as the endless run, stage 2 throws them closer together, stage 3 changes lanes more often', free.gap === first.gap && free.same === first.same && crowd.gap < free.gap - 0.25 && roam.same < free.same - 0.25, JSON.stringify({ free, first, crowd, roam }));
  tell('a boss that turns it up brings the notes closer together too', roll(up).gap < free.gap - 0.2);
  const r = new TourRun(1), foe = { health: 161, maxHealth: 320 }; tell('…once, at half its health, and only the boss does', !r.turnsUp(2, foe) && !r.turnsUp(1, { health: 1, maxHealth: 240 }) && r.turnsUp(2, { ...foe, health: 160 }) && !r.turnsUp(2, { ...foe, health: 100 }));

  const early = scene({ tour: new TourRun(1), ms: READ_MS - 1 }); early._spawnOnBeat(); const before = early.beatMarkers.length; early.ms = READ_MS; early._spawnOnBeat(); const other = scene({ ms: 0 }); other._spawnOnBeat();
  tell('no note falls while the card of the stage is read; the endless run does not wait', before === 0 && early.beatMarkers.length === 1 && other.beatMarkers.length === 1, [before, early.beatMarkers.length, other.beatMarkers.length].join());
  early.beatMarkers = []; early.beatCount = early.nextSpawnBeat; early.isDying = true; early._spawnOnBeat(); const after = early.beatMarkers.length; early.isDying = false; early._spawnOnBeat();
  tell('no note falls any more when the boss is beaten, and the last rival leaves no power-up behind', after === 0 && early.beatMarkers.length === 1 && /!this\.tour\?\.won\(this\.enemiesDefeated \+ 1\)\) this\.powerups\?\.onEnemyDefeated\(/.test(src('GameScene.js')), [after, early.beatMarkers.length].join());

  const s = scene({ tour: new TourRun(1) }); let cleared = 0; s._stageClear = () => { cleared++; }; const next = []; for (let i = 0; i < 3; i++) { s._nextEnemy = null; s.spawnNewEnemy(); next.push(s._nextEnemy?.health ?? null); }
  tell('the crew comes one after the other with its own health, and after the boss the stage is cleared', next.join() === '240,320,' && cleared === 1 && s.enemyCountText.text === 'STAGE 1   RIVALS 3/3', next.join() + ' ' + s.enemyCountText.text);
  const e = scene(); e.spawnNewEnemy(); tell('the endless run goes on as it was: 120 health for the second rival, and its own words', e._nextEnemy.health === 120 && e.enemyCountText.text === 'ENEMIES DEFEATED: 1' && e.currentBPM === 130, JSON.stringify(e._nextEnemy) + e.enemyCountText.text);
  const fast = scene({ tour: new TourRun(7) }); fast._stageClear = () => {}; fast.spawnNewEnemy(); tell('SUGAR CRASH: a beaten rival speeds the song up twice as much', fast.currentBPM === 140, fast.currentBPM);
  const g = scene({ tour: new TourRun(4) }); g._applyTempo = () => {}; g._useGrid({ bpm: 128, offset: 0, confidence: 1 }); const h = scene(); h._applyTempo = () => {}; h._useGrid({ bpm: 128, offset: 0, confidence: 1 }); tell('a stage plays the song faster by its push, the endless run at its own speed', g.currentBPM === 138 && h.currentBPM === 128, [g.currentBPM, h.currentBPM].join());

  const mark = () => ({ sprite: any, targetTime: 0, travelTime: 1, lane: 0, laneX: 0, laneColor: 0, requiredKey: 'A' });
  const m = scene({ tour: new TourRun(4) }); m.handleMiss(mark()); const n = scene(); n.handleMiss(mark());
  tell('a miss costs what the stage says and heals the rival where the card says so; in the endless run it costs 1 and heals nobody', m.hurt[0] === STAGES[3].miss && m.enemy.health === 112 && m.tour.misses === 1 && n.hurt[0] === 1 && n.enemy.health === 100, JSON.stringify([m.hurt, m.enemy.health, m.tour.misses, n.hurt, n.enemy.health]));
  const saver = scene({ tour: new TourRun(1), powerups: { consumeShield: () => false, consumeComboKeeper: () => true } }), hit = (at, word) => { at.combo++; at._recordJudgment(mark(), word); }; for (let i = 0; i < 3; i++) hit(saver, 'HIT!'); saver.handleMiss(mark()); hit(saver, 'HIT!');
  tell('a combo that COMBO KEEPER saves goes on for the stage too, and the miss counts all the same', saver.combo === 4 && saver.tour.bestCombo === 4 && saver.tour.hits === 4 && saver.tour.misses === 1, JSON.stringify([saver.combo, saver.tour]));
  const stars = (perfects, others, misses) => { const at = scene({ tour: new TourRun(1) }); for (let i = 0; i < perfects; i++) hit(at, 'PERFECT!'); for (let i = 0; i < others; i++) hit(at, 'GOOD!'); for (let i = 0; i < misses; i++) at.handleMiss(mark()); return at.tour.result({ won: true }).stars; };
  tell('the stars come from what the game itself has judged', stars(84, 0, 16) === 1 && stars(50, 35, 15) === 2 && stars(51, 34, 15) === 3, [stars(84, 0, 16), stars(50, 35, 15), stars(51, 34, 15)].join());

  clean(); const over = scene({ tour: new TourRun(2), score: 5000, enemiesDefeated: 1 }); over._saveHighScore(); over.gameOver(); const lost = { high: disk.shuffleRushHighScore, tour: disk.shuffleRushTour, total: disk.shuffleRushTotalEnemies, ended: over._stageEnded };
  tell('a lost stage ends on its own panel: no high score, no stars, and the rivals that were beaten count', lost.high === undefined && lost.tour === undefined && lost.total === '1' && lost.ended === true, JSON.stringify(lost));
  clean(); const won = scene({ tour: new TourRun(1), score: 7000, enemiesDefeated: 3 }); won.tour.hits = 40; won.tour.perfects = 30; won._stageClear(); const atOnce = disk.shuffleRushTour, early2 = !won._stageEnded; won.timers.find(x => x.ms === 1800).fn(); won._stageOver(true); const kept = JSON.parse(disk.shuffleRushTour).stages[0];
  tell('a stage is won the moment its boss falls, not only when the stars are shown', early2 && won._stageEnded && !!atOnce && atOnce === disk.shuffleRushTour, atOnce);
  tell('a cleared one keeps its stars and its score, once, and touches no high score', kept.stars === 3 && kept.score === 7000 && disk.shuffleRushTotalEnemies === '3' && disk.shuffleRushHighScore === undefined, JSON.stringify(disk));
  const looks = scene({ tour: new TourRun(3), registry: { get: () => 'metro' } }), off = scene({ tour: new TourRun(3), registry: { get: () => 'off' } }), own = scene({ registry: { get: () => 'metro' } }); tell('a stage brings its backdrop, except to who has turned backdrops off', looks._backdropStyle() === 'grid' && off._backdropStyle() === 'off' && own._backdropStyle() === 'metro');
});
console.log('── power-ups ──');
await quiet(async () => {
  const tell = (...a) => { console.log = say; t(...a); console.log = () => {}; }; const { default: PowerupManager, POWERUP_DEFS } = await import('../Powerups.js'), { LOOKS } = await import('../PowerupView.js');
  tell('every power-up has a shape of its own, and all but the shield a sign on it', Object.keys(LOOKS).join() === Object.keys(POWERUP_DEFS).join() && new Set(Object.values(LOOKS).map(l => l[1])).size === 6 && new Set(Object.values(LOOKS).map(l => l[0])).size === 6 && Object.entries(LOOKS).every(([id, l]) => !l[1] === (id === 'groove_shield')));
  let now = 0, th = 0; const got = [], gone = [], c = (n) => new Proxy({}, { get: (_, k) => (k === 'destroy' ? () => gone.push(n) : (...a) => c(n)), set: () => true }); let made = 0;
  const p = new PowerupManager({ isMobile: false, textures: any, tweens: any, scale: { width: 1024 }, player: { heal() {} }, add: new Proxy({}, { get: (_, k) => (k === 'container' ? () => c(++made) : () => any) }) }, { nowFn: () => now, roll: (n) => (n ? [0.2, 0.4][th++ % 2] : 0), onApply: (id) => got.push(id) });
  tell('ENTER without a star does nothing', p.catchOldest() === null && !got.length);
  p.onEnemyDefeated(768, 400); now = 1000; p.onEnemyDefeated(768, 400); const first = p.catchOldest(), second = p.catchOldest();
  tell('ENTER catches the star that has waited longest, then the next, each one once', first === 'groove_shield' && second === 'double_down' && got.join() === 'groove_shield,double_down' && gone.join() === '1,2' && p.stars.size === 0 && p.catchOldest() === null, JSON.stringify({ first, second, got, gone }));
  const at = (ms) => { now = ms; return p.active().map(a => a.id + ' ' + a.left.toFixed(2)).join(); };
  tell('what is at work is told with the time it has left; a shield stays until it is used', at(1000) === 'double_down 1.00,groove_shield 1.00' && at(10000) === 'double_down 0.25,groove_shield 1.00' && at(13000) === 'groove_shield 1.00' && p.consumeShield() && at(13001) === '', at(10000));
  const star = (calm) => {
    const alphas = new Set(); let moves = 0, at = null, clock = 0; const c = new Proxy({}, { get: (_, k) => (k === 'setX' ? (x) => { at = x; return c; } : k === 'setAlpha' ? (a) => { alphas.add(a.toFixed(2)); return c; } : () => c) });
    const q = new PowerupManager({ isMobile: false, textures: any, registry: { get: (k) => k === 'reducedMotion' && calm }, tweens: { add() { moves++; } }, add: new Proxy({}, { get: (_, k) => (k === 'container' ? () => c : () => any) }) }, { nowFn: () => clock, roll: (n) => (n ? 0.2 : 0) });
    q.onEnemyDefeated(768, 400); for (clock = 4600; clock < 6000; clock += 50) q.update(); return { moves, at, alphas: alphas.size };
  }, still = star(true), usual = star(false);
  tell('REDUCED MOTION: a star stands still beside the rival and turns pale before it goes; otherwise it floats there and blinks', still.moves === 0 && still.at === 930 && still.alphas === 1 && usual.moves === 2 && usual.at === null && usual.alphas > 5, JSON.stringify([still, usual]));
  const { default: Enemy } = await import('../Enemy.js'), crown = (calm) => { const did = []; let y = null; Enemy.prototype.die.call({ calm, baseY: 400, _leave() {}, crown: { setY(v) { y = v; return this; }, setAlpha() { return this; } }, scene: { sound: { play() {} }, tweens: { add: (o) => did.push(['x', 'y', 'angle', 'alpha'].filter(k => k in o).join('+')) } } }); return did.join() + ' ' + y; };
  tell('…and the crown of a beaten boss does not tumble, it fades in where it would have come to rest', crown(true) === 'alpha 472' && crown(false) === 'y+angle null', crown(true) + ' / ' + crown(false));
  let stars = 1; const k = scene({ powerups: { catchOldest: () => (stars > 0 ? (stars--, 'second_wind') : null) } }), press = (code) => k._catchStar({ code });
  tell('ENTER takes a star and is then no key for a note; without a star, in a pause and for every other key nothing changes', press('KeyA') === false && stars === 1 && press('Enter') === true && press('Enter') === false && (stars = 1, k.isPaused = true, press('NumpadEnter')) === false && stars === 1 && /if \(this\._catchStar\(event\)\) return;\n\s*this\.onHitInput\(event\);/.test(src('GameScene.js')));
});
console.log('── glass buttons ──');
await quiet(async () => {
  const tell = (...a) => { console.log = say; t(...a); console.log = () => {}; }, { default: GlassUI } = await import('../GlassUI.js'), painted = new Set(), curves = [];
  const page = { tweens: any, textures: { exists: (key) => painted.has(key), createCanvas: (key) => { painted.add(key); return { getContext: () => any, refresh() {} }; } }, add: new Proxy({}, { get: (_, k) => (k === 'graphics' ? () => { curves.push(k); return any; } : () => any) }) };
  for (let i = 0; i < 12; i++) { GlassUI.button(page, 0, i, 230, 36, 'OFF', { color: 0x123456 }); for (const glyph of '◀▶') GlassUI.arrow(page, 0, i, glyph, () => {}, { radius: 16, color: 0x123456 }); }
  tell('twelve rows of glass buttons are two pictures, painted once; Phaser has no curve to work out in every frame', painted.size === 2 && !curves.length, [...painted].join() + ' ' + curves.length);
});
t('nothing of the tour can reach a leaderboard: its files do not know the service, and a stage has a board of its own that is not an online one', !/Leaderboard/.test(src('Tour.js') + src('TourView.js') + src('TourScene.js')) && /this\.runBoard = this\.replay\.board = 'tour:' \+ this\.tour\.n; return;/.test(src('GameScene.js')) && !/tour/.test(src('ScoreRules.js')));
t('a start without a stage is an endless run, although Phaser hands the old data over again', /if \(data\?\.stage\) data\.stage = null;/.test(src('GameScene.js')));

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
