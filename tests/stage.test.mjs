/** Shuffle Rush: what the show is made of — equalizer, colours, lightning, dance moves, themes, made-up music.
 *  node tests/stage.test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MIN_COLOUR_S, bandLevels } from '../StageFX.js';
import { hex, inColour, mix, rgb, NOTE_SHAPES } from '../StageArt.js';
import { lightning } from '../Lightning.js';
import { MOVES, BUILT_IN_DANCERS } from '../Dancer.js';
import { DANCES, DANCE_FRAMES, PEOPLE, joints } from '../DrawnDancer.js';
import { EFFECTS, SONGS, synthesize } from '../Synth.js';
import ThemeManager, { THEMES } from '../ThemeManager.js';
import { BACKDROP_STYLES } from '../Backdrop.js';
import BeatDetector from '../BeatDetector.js';
import { SpeedWatch, liteShow } from '../Quality.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let pass = 0, fail = 0;
const t = (name, cond, detail = '') => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name} ${detail}`); } };

console.log('── equalizer and colours ──');
{
  const quiet = bandLevels(new Uint8Array(1024), 44100), loud = bandLevels(new Uint8Array(1024).fill(255), 44100);
  t('silence is 0, full volume is close to 1, never above', quiet.every(v => v === 0) && loud.every(v => v >= 0.85 && v <= 1));
  const bass = new Uint8Array(1024); bass.fill(255, 1, 6); const b = bandLevels(bass, 44100), half = b.length / 2, sum = (a) => a.reduce((x, y) => x + y, 0);
  t('bass moves the left side, not the right', sum(b.slice(0, half)) > 1 && sum(b.slice(half)) === 0);
  t('colours mix channel by channel', mix(0x000000, 0xffffff, 0.5) === 0x808080 && mix(0xff0000, 0x0000ff, 0) === 0xff0000 && mix(0xff0000, 0x0000ff, 1) === 0x0000ff && hex(rgb(0x12ab9f)) === 0x12ab9f);
  t('the stage changes colour at most three times a second, at any tempo', 1 / MIN_COLOUR_S <= 3 && /this\.sinceColour >= MIN_COLOUR_S/.test(src('StageFX.js')));
  t('lanes can be told apart without their colours: each has its own shape, for the notes and for the targets', NOTE_SHAPES.length === 3 && new Set(NOTE_SHAPES).size === 3 && /this\.notes = NoteSkin\.get\(\)\.shapes/.test(src('StageFX.js')) && /shape = this\.notes\[laneIdx % this\.notes\.length\]/.test(src('StageFX.js')) && /const shape = this\.notes\[i % this\.notes\.length\]/.test(src('StageFX.js')), NOTE_SHAPES.join());
}

console.log('── flashes: one budget for the camera and the lanes; the lights on the beat ──');
{
  const { default: StageFX, DIM_LANE, LIT_LANE } = await import('../StageFX.js'), { FlashLimiter } = await import('../SafetyFX.js'), { default: Juice } = await import('../Juice.js');
  let at = 0; const limiter = new FlashLimiter({ now: () => at }), lane = () => ({ flash: 0, pop: 0, bright: false, colour: 0x00ffff, shown: 0x00ffff, light: { tint: 0x00ffff, setTint(c) { this.tint = c; } } });
  const stage = { lanes: [lane(), lane(), lane()], scene: { safetyFX: { limiter } }, calm: false }, hit = (i, miss) => StageFX.prototype.flashLane.call(stage, i, miss);
  let lit = 0, answered = 0;
  for (at = 0; at < 1000; at += 100) { const l = stage.lanes[(at / 100) % 3]; Object.assign(l, { flash: 0, pop: 0, bright: false }); hit((at / 100) % 3); if (l.bright) lit++; if (l.flash === 1 && l.pop === 1) answered++; }
  t('ten hits in a second: every one is answered, two light their lane fully', answered === 10 && lit === 2, `${answered} answered, ${lit} lit`);
  at = 950; t('and a camera flash still finds room in that second, a second one does not', limiter.allow() === true && limiter.allow() === false);
  const fading = stage.lanes[0]; Object.assign(fading, { flash: 0.6, bright: true, pop: 0 }); hit(0);
  t('a lane that is fading from a full light is not cut short by a hit that may not flash', fading.bright === true && fading.flash === 0.6 && fading.pop === 1);
  const red = 0xff3355, now = (l) => `${l.bright ? 'bright' : 'dim'} ${l.light.tint === red ? 'red' : l.light.tint === l.colour ? 'own' : '?'} ${l.flash}`;
  hit(0, true); const missed = now(fading); hit(0, true); Object.assign(fading, { flash: 0.6, bright: true }); hit(0); const back = now(fading);
  t('with the budget used up a bright lane goes dim before it changes its colour: a miss is shown dim and red, and a hit after a bright miss dim and its own', missed === 'dim red 1' && back === 'dim own 1', `${missed}, ${back}`);
  at = 30000; hit(0); const own = now(fading); hit(0, true); const turned = now(fading); hit(0);
  t('with room in the budget a miss turns a bright lane red, and that counts as a flash: the next hit finds no room', own === 'bright own 1' && turned === 'bright red 1' && now(fading) === 'dim own 1', `${own}, ${turned}, ${now(fading)}`);
  stage.calm = true; at = 60000; const calmLane = stage.lanes[1]; Object.assign(calmLane, { flash: 0, bright: false, pop: 0 }); hit(1, true);
  t('REDUCED MOTION: a lane answers, and never lights up fully', calmLane.flash === 1 && calmLane.pop === 1 && calmLane.bright === false);
  t('what a lane shows when it may not flash is under a tenth of full brightness', DIM_LANE > 0 && DIM_LANE < 0.1 && LIT_LANE >= 0.3);
  t('without a limiter (a scene that has none) a lane lights as before', (() => { const l = lane(); StageFX.prototype.flashLane.call({ lanes: [l], scene: {}, calm: false }, 0); return l.bright && l.flash === 1; })());
  let made = 0; const thing = { setStrokeStyle: () => thing, setFillStyle: () => thing, setDepth: () => thing };
  const scene = (calm) => ({ registry: { get: (k) => (k === 'reducedMotion' ? calm : undefined) }, scale: { width: 100, height: 100 }, add: { rectangle: () => { made++; return thing; } }, tweens: { add() {} } });
  Juice.prototype.onBeat.call({ enabled: true, scene: scene(true) }); const calmMade = made; Juice.prototype.onBeat.call({ enabled: true, scene: scene(false) });
  t('the border on the beat is not drawn with REDUCED MOTION', calmMade === 0 && made === 1, `${calmMade} ${made}`);
  t('the stage asks how many beats apart its lights may come', /_stageBeat\(\) \{[\s\S]{0,500}beatStride\(this\.rhythmSystem\.bpm \/ \(this\.subdivide \|\| 1\)\)/.test(src('GameScene.js')));
  // A run reaches 300 BPM: five beats a second. The lights (rings, glow, border, bars, the camera's lean) answer
  // every second one from 180 BPM; the dancers and the notes keep every beat.
  const { default: GameScene } = await import('../GameScene.js');
  const beatsAt = (bpm, subdivide = 1) => {
    const show = { beats: 0, pulses: 0, calm: true, step: StageFX.prototype.step, onBeat() { this.pulses++; } };
    for (let i = 0; i < 12; i++) GameScene.prototype._stageBeat.call({ stage: show, rhythmSystem: { bpm }, subdivide, cameras: { main: { shake() {} } } });
    return `${show.pulses} of ${show.beats}`;
  };
  t('lights: every beat up to 179 BPM, every second beat from 180, also at 300; in double time they follow the song; the dancers get every beat',
    beatsAt(120) === '12 of 12' && beatsAt(179) === '12 of 12' && beatsAt(180) === '6 of 12' && beatsAt(300) === '6 of 12' && beatsAt(300, 2) === '12 of 12', [120, 179, 180, 300].map(b => beatsAt(b)).join(', '));
  t('the dancers read the song\'s beat, not the lights\'', /phase: this\.stage\.sinceStep \/ len/.test(src('GameScene.js')) && /step\(\) \{ this\.sinceStep = 0; this\.beats\+\+; \}/.test(src('StageFX.js')) && /this\.sinceStep \+= ms \/ 1000/.test(src('StageFX.js')));
}

console.log('── the light show, for devices that can\'t keep up ──');
{
  /** Frames of ms each for a number of seconds; → after how many seconds the watch said "slow" (null: never). */
  const run = (watch, ms, seconds, from = 0) => { for (let at = from; at <= from + seconds * 1000; at += typeof ms === 'function' ? ms(at) : ms) if (watch.frame(at)) return (at - from) / 1000; return null; };
  t('60 and 30 frames a second are fine', run(new SpeedWatch(), 1000 / 60, 60) === null && run(new SpeedWatch(), 1000 / 30, 60) === null);
  const slow = new SpeedWatch(), after = run(slow, 50, 60);
  t('20 frames a second: fewer lights after about five seconds, and it says so once', after > 4.5 && after < 6 && run(slow, 50, 60, 1e6) === null, String(after));
  t('one long hitch changes nothing', run(new SpeedWatch(), (at) => (at > 9000 && at < 9020 ? 900 : 1000 / 60), 30) === null);
  const hidden = new SpeedWatch(); run(hidden, 1000 / 60, 10); let odd = false; for (let i = 1; i <= 20; i++) odd = hidden.frame(10000 + i * 5000) || odd;
  t('a hidden tab is not a slow device', odd === false);
  const scene = (type, on) => ({ registry: { get: () => on }, sys: { game: { renderer: { type } } } });
  t('always on without WebGL, on request otherwise', liteShow(scene(1)) === true && liteShow(scene(2)) === false && liteShow(scene(2, true)) === true);
}

console.log('── lightning ──');
{
  let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const from = { x: 100, y: 0 }, to = { x: 300, y: 500 }, bolt = lightning(from, to, { random }), trunk = bolt.filter(s => s.level === 1);
  t('the bolt starts and ends where it should', bolt.some(s => s.x1 === 100 && s.y1 === 0) && bolt.some(s => s.x2 === 300 && s.y2 === 500));
  t('its trunk has no gaps', trunk.length >= 8 && trunk.every((s, i) => i === 0 || (s.x1 === trunk[i - 1].x2 && s.y1 === trunk[i - 1].y2)), String(trunk.length));
  t('it stays a sane size', bolt.length < 400 && bolt.every(s => [s.x1, s.y1, s.x2, s.y2].every(Number.isFinite)), String(bolt.length));
}

console.log('── dance moves ──');
{
  const rest = (p) => Math.abs(Math.sin((p.rot || 0) / 2)) < 1e-6 && Math.abs(p.y || 0) < 1e-6 && Math.abs((p.sx ?? 1) - 1) < 1e-6 && Math.abs((p.size ?? 1) - 1) < 1e-6;
  t('every move ends exactly as it began', MOVES.every(m => [1, -1].every(d => rest(m.pose(0, d)) && rest(m.pose(1, d)))));
  t('no jumps on the way', MOVES.every(m => { let worst = 0; for (let k = 0; k < 1; k += 0.01) { const a = m.pose(k, 1), b = m.pose(k + 0.01, 1); worst = Math.max(worst, Math.abs((b.y || 0) - (a.y || 0)) / 100, Math.abs((b.sx ?? 1) - (a.sx ?? 1)), Math.abs((b.rot || 0) - (a.rot || 0)) / 4); } return worst < 0.1; }));
}

console.log('── drawn dancers ──');
{
  const near = (a, b, d = 1e-6) => Math.hypot(a.x - b.x, a.y - b.y) < d, names = Object.keys(DANCES), W = 200, H = 250;
  const poses = names.flatMap(n => Array.from({ length: 48 }, (_, i) => joints(n, i / 24)));
  const flip = (p, centre) => ({ x: 2 * centre - p.x, y: p.y });
  t('the second beat is the first one mirrored, so two beats loop', names.every(n => [0, 0.2, 0.5, 0.8].every(u => { const a = joints(n, u), b = joints(n, u + 1), mid = (a.hip.x + b.hip.x) / 2; return near(flip(a.left.hand, mid), b.right.hand, 0.5) && near(flip(a.left.foot, mid), b.right.foot, 0.5); })));
  t('hands, feet and head stay inside the picture', poses.every(j => [j.left.hand, j.right.hand, j.left.foot, j.right.foot, j.head].every(p => p.x > -W / 2 && p.x < W * 1.5 && p.y > -H * 1.2 && p.y < H + 5 && Number.isFinite(p.x + p.y))));
  t('there are enough different people and dances', PEOPLE.length >= 8 && names.length >= 6 && DANCE_FRAMES >= 8 && BUILT_IN_DANCERS.length >= PEOPLE.length);
}

console.log('── announcements ──');
{
  const { default: Callouts } = await import('../Callouts.js'), thing = { width: 100 };
  for (const m of ['setDepth', 'setVisible', 'setOrigin', 'setText', 'setColor', 'setAlpha', 'setScale', 'setPosition', 'setTexture']) thing[m] = () => thing;
  const c = new Callouts({ add: { image: () => thing, text: () => thing } }, 0, 0), big = { big: true }, line = () => c.queue.map(q => q.text).join();
  c.say('b1', 0, big); c.say('small'); c.say('b2', 0, big); c.say('b3', 0, big); c.say('b4', 0, big); const one = line();
  c.say('b5', 0, big); t('when too many wait the oldest small one goes; when all are big, the oldest', one === 'b1,b2,b3,b4' && line() === 'b2,b3,b4,b5', one + ' ' + line());
}

console.log('── themes and backdrops ──');
{
  const ids = Object.keys(THEMES), colour = (c) => Number.isInteger(c) && c >= 0 && c <= 0xffffff;
  t(`${ids.length} themes, each complete`, ids.length >= 9 && ids.every(id => { const h = THEMES[id]; return h.label && h.neon.length >= 5 && h.neon.every(colour) && h.lanes.length === 3 && new Set(h.lanes).size === 3 && [h.bgTop, h.bgBottom, h.beam, h.glow, h.particle].every(colour) && h.floaters.length >= 3; }));
  t('NEON RUSH is the first and the default, with the lanes of the first release', ids[0] === 'neonRush' && ThemeManager.currentId === 'neonRush' && THEMES.neonRush.neon[0] === 0xff00ff);
  t('every theme gives the menu at least four skies', ids.every(id => { ThemeManager.currentId = id; const p = ThemeManager.menuPalette(); return p.length >= 4 && p.every(c => colour(c.main) && colour(c.dark)); })); ThemeManager.currentId = 'neonRush';
  t('"off" and the default are among the backdrops', BACKDROP_STYLES.includes('off') && BACKDROP_STYLES[0] === 'aurora' && new Set(BACKDROP_STYLES).size === BACKDROP_STYLES.length);
}

console.log('── without WebGL ──');
{
  const { default: Phaser } = await import('phaser'); Phaser.CANVAS ??= 1; Phaser.WEBGL ??= 2;
  const made = new Map([['sr-dot', 'the white one']]), textures = { exists: (k) => made.has(k), get: () => ({ getSourceImage: () => ({ width: 8, height: 8 }) }), createCanvas: (k) => { const ctx = { drawImage() {}, fillRect() {} }; made.set(k, ctx); return { getContext: () => ctx, refresh() {} }; } };
  const dot = (type, colour) => inColour({ sys: { renderer: { type } }, textures }, 'sr-dot', colour), gl = dot(Phaser.WEBGL, 0x8800cc), flat = dot(Phaser.CANVAS, 0x8800cc);
  t('the halftone dots get a copy in their colour, made once, because nothing tints them there; with WebGL the white ones are used', gl === 'sr-dot' && flat === 'sr-dot@8800cc' && made.get(flat).fillStyle === '#8800cc' && dot(Phaser.CANVAS, 0x8800cc) === flat && dot(Phaser.CANVAS, 0xffffff) === 'sr-dot' && made.size === 2, `${gl} ${flat} ${made.size}`);
}

console.log('── made-up sounds, for a clone without assets/ ──');
{
  const missing = [...new Set([...src('GameScene.js').matchAll(/this\.load\.audio\('([\w-]+)'/g), ...src('MenuScene.js').matchAll(/this\.load\.audio\('([\w-]+)'/g)].map(m => m[1]))].filter(k => !(k in EFFECTS) && !(k in SONGS));
  t('there is one for every sound the scenes load', missing.length === 0, missing.join());
  t('effects are short and end quietly', Object.keys(EFFECTS).every(k => { const { rate, samples } = synthesize(k, 44100); let end = 0; for (let i = samples.length - 200; i < samples.length; i++) end = Math.max(end, Math.abs(samples[i])); return samples.length / rate < 3 && end < 0.12 && samples.every(v => v >= -1 && v <= 1); }));
  let worst = 0, wrong = [];
  for (const [key, song] of Object.entries(SONGS)) {
    const { rate, samples } = synthesize(key), grid = await BeatDetector.detectBeatGrid({ sampleRate: rate, length: samples.length, duration: samples.length / rate, numberOfChannels: 1, getChannelData: () => samples });
    worst = Math.max(worst, Math.abs(grid.bpm - song.bpm)); if (Math.abs(grid.bpm - song.bpm) > 0.5) wrong.push(`${key}: ${grid.bpm}`);
  }
  t('the game hears the right tempo in every song', wrong.length === 0, wrong.join(' ')); console.log(`    worst: ${worst.toFixed(2)} BPM off`);
  t('unknown keys give nothing', synthesize('no-such-sound') === null);
}
console.log(`\nRESULT: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
