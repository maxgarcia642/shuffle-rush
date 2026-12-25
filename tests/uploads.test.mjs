/** Shuffle Rush: the player's own dancers — GIF frames, sizes, packs, the drawing board, thumbnails.
 *  node tests/uploads.test.mjs   (real files in a real browser: runtime-test/, group U) */
import { GIF_LIMITS, fitSize, frameMs, keepFrames, wholeFrames } from '../GifFrames.js';
import { PACK_VERSION, addPack, makePack, readPack } from '../DancerPack.js';
import { EMPTY, GRID, MAX_FRAMES, PixelBook, palette } from '../PixelEditor.js';
let pass = 0, fail = 0;
const t = (name, cond, detail = '') => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name} ${detail}`); } };
const throws = (fn) => { try { fn(); return false; } catch (e) { return e instanceof Error; } };
const registry = (start = {}) => { const m = new Map(Object.entries(start)); return { get: (k) => m.get(k), set: (k, v) => m.set(k, v) }; };

console.log('── GIF: whole pictures from patches ──');
{
  const R = [255, 0, 0, 255], G = [0, 255, 0, 255], B = [0, 0, 255, 255], _ = [9, 9, 9, 0];
  const patch = (left, top, width, height, pixels, disposalType = 1, delay = 50) => ({ dims: { left, top, width, height }, patch: Uint8ClampedArray.from(pixels.flat()), disposalType, delay });
  const run = (frames, w = 3, h = 1) => Array.from(wholeFrames(frames, w, h), f => f.rgba.slice()), names = new Map([[String(R), 'R'], [String(G), 'G'], [String(B), 'B']]);
  const read = (rgba) => { let s = ''; for (let i = 0; i < rgba.length; i += 4) s += rgba[i + 3] ? names.get(String([...rgba.slice(i, i + 4)])) || '?' : '.'; return s; };
  const base = patch(0, 0, 3, 1, [R, R, R]);
  t('a patch goes on top of the picture before it', run([base, patch(1, 0, 1, 1, [G])]).map(read).join(' ') === 'RRR RGR');
  t('see-through pixels leave what was there', run([base, patch(0, 0, 3, 1, [_, B, _])]).map(read).join(' ') === 'RRR RBR');
  t('disposal 2 clears the patch before the next one', run([base, patch(1, 0, 1, 1, [G], 2), patch(2, 0, 1, 1, [B])]).map(read).join(' ') === 'RRR RGR R.B');
  t('disposal 3 puts back what was under the patch', run([base, patch(1, 0, 1, 1, [G], 3), patch(2, 0, 1, 1, [B])]).map(read).join(' ') === 'RRR RGR RRB');
  t('a patch that sticks out of the picture is cut off, not wrapped around', run([base, patch(2, 0, 2, 2, [G, G, G, G]), patch(-1, 0, 2, 1, [B, B])]).map(read).join(' ') === 'RRR RRG BRG');
  t('delays of 0 and 10 ms count as 100 ms, like in browsers', frameMs(0) === 100 && frameMs(10) === 100 && frameMs(undefined) === 100 && frameMs(20) === 20 && frameMs(500) === 500);
}

console.log('── GIF: long ones, big ones ──');
{
  const ms = Array.from({ length: 200 }, (_, i) => 20 + i % 7 * 10), kept = keepFrames(ms), sum = (a) => a.reduce((x, y) => x + y, 0);
  t(`200 frames become ${GIF_LIMITS.frames} and take exactly as long`, kept.length === GIF_LIMITS.frames && sum(kept.map(k => k.ms)) === sum(ms));
  t('in order, each frame once', kept.every((k, i) => i === 0 || k.index > kept[i - 1].index) && kept[0].index === 0);
  t('a short GIF is left alone', JSON.stringify(keepFrames([70, 80])) === JSON.stringify([{ index: 0, ms: 70 }, { index: 1, ms: 80 }]));
  const big = fitSize(3000, 2000), tall = fitSize(100, 9000), small = fitSize(60, 90);
  t('sizes: shrunk to fit, never blown up, never 0', big.width === 400 && big.height === 267 && tall.height === 320 && tall.width >= 1 && small.width === 60 && small.height === 90, JSON.stringify([big, tall, small]));
}

console.log('── packs ──');
{
  const png = 'data:image/png;base64,iVBORw0KGgo=', webp = 'data:image/webp;base64,UklGRg==', mp3 = 'data:audio/mpeg;base64,SUQz';
  const mine = registry({ customDancers: ['custom-dancer-1', 'custom-dancer-2'], customImageData: { 'custom-dancer-1': png }, customAnimations: { 'custom-dancer-2': { fileName: 'a.gif', frameKeys: ['x', 'y'], frameData: [{ key: 'x', base64: webp, ms: 40 }, { key: 'y', base64: png, ms: 200 }], frameRate: 10 } }, customTracks: [{ key: 'custom-song-1', title: 'Mine', artist: 'Me' }], customAudioData: { 'custom-song-1': mp3 } });
  const pack = readPack(makePack(mine)), theirs = registry({ customDancers: ['custom-dancer-1'], customImageData: { 'custom-dancer-1': webp } }), added = addPack(theirs, pack);
  t('out and in again: pictures, GIF with its timing, song', pack.customDancers.length === 2 && pack.customAnimations['custom-dancer-2'].frameData.map(f => f.ms).join() === '40,200' && pack.customAudioData['custom-song-1'] === mp3);
  t('what you already have stays yours', added.dancers === 1 && added.tracks === 1 && theirs.get('customImageData')['custom-dancer-1'] === webp && theirs.get('customDancers').length === 2);
  t('the same pack twice adds nothing', addPack(theirs, pack).dancers === 0);
  const long = (n, extra) => readPack(JSON.stringify({ customDancers: ['custom-dancer-9'], customAnimations: { 'custom-dancer-9': { fileName: 'l.gif', frameRate: 20, frameData: Array.from({ length: n }, () => ({ base64: png, ...extra })) } } })).customAnimations['custom-dancer-9'], time = (g) => g.frameData.reduce((sum, f) => sum + f.ms, 0);
  const old = long(1000, {}), timed = long(600, { ms: 40 });
  t('a very long GIF from an older version is thinned out, not left out, and takes as long as before', old.frameData.length === 240 && time(old) === 50000 && timed.frameData.length === 240 && time(timed) === 24000 && old.frameKeys.length === 240 && new Set(old.frameKeys).size === 240, JSON.stringify([old.frameData.length, time(old), time(timed)]));
  // Frames that stay for minutes: 60 s was the most a frame could have, so a GIF with two of 40 s next to each other got shorter, and one of 120 s lost its time altogether.
  const gifOf = (ms) => readPack(JSON.stringify({ customDancers: ['custom-dancer-9'], customAnimations: { 'custom-dancer-9': { frameRate: 20, frameData: ms.map(m => ({ base64: png, ms: m })) } } })).customAnimations['custom-dancer-9'];
  const again = (gif) => readPack(makePack(registry({ customDancers: ['custom-dancer-9'], customAnimations: { 'custom-dancer-9': gif } }))).customAnimations['custom-dancer-9'];
  const board = gifOf([...Array(239).fill(40), 40000, 40000]), slow = gifOf([120000, 655350, 5, 3600001]).frameData.map(f => f.ms ?? 'none').join();
  t('frames that stay for minutes keep their time: when two of them become one, and when the pack goes out and in once more', board.frameData.length === 240 && time(board) === 89560 && time(again(board)) === 89560, JSON.stringify([board.frameData.length, time(board), time(again(board))]));
  t('one of 655 s, the longest a GIF can say, is kept; what no GIF can say is left out', slow === '120000,655350,none,none', slow);
  t('packs of older versions still open', readPack('OLD', (s) => (s === 'OLD' ? makePack(mine) : null)).customDancers.length === 2);
  for (const [what, junk] of [['nothing', ''], ['text', 'hello'], ['half a file', makePack(mine).slice(0, 90)], ['null', 'null'], ['an empty pack', '{}'], ['a number', '7']]) t(`${what} is refused with a message`, throws(() => readPack(junk)));
  const evil = JSON.stringify({ shuffleRushPack: PACK_VERSION, customDancers: ['__proto__', 'constructor', 'custom-dancer-ok', 'custom-dancer-url', 'custom-dancer-svg', 'custom-dancer-<img>', 5, null], customImageData: { 'custom-dancer-ok': png, 'custom-dancer-url': 'https://example.com/x.png', 'custom-dancer-svg': 'data:image/svg+xml;base64,PHN2Zz4=' }, customTracks: [{ key: 'custom-a', title: { evil: 1 }, artist: 'x'.repeat(9999) }, { key: 'custom-b' }], customAudioData: { 'custom-a': mp3, 'custom-b': 'data:text/html;base64,PGI+' } });
  const safe = readPack(evil);
  t('only real pictures and sounds get in: no links, no SVG, no HTML, no strange keys', safe.customDancers.join() === 'custom-dancer-ok' && safe.customTracks.length === 1 && safe.customTracks[0].title === 'Song' && safe.customTracks[0].artist.length === 120, JSON.stringify(safe.customDancers));
}

console.log('── drawing ──');
{
  const b = new PixelBook(), count = () => b.frame.reduce((n, c) => n + (c !== EMPTY), 0);
  t('a new page is empty, not white', count() === 0 && b.bounds() === null);
  b.begin(); b.line(0, 0, 40, 13, 1);
  const cells = [...b.frame.keys()].filter(i => b.frame[i] !== EMPTY).map(i => [i % GRID, Math.floor(i / GRID)]);
  t('a fast stroke has no gaps', cells.every(([x, y]) => (x === 40 && y === 13) || cells.some(([u, v]) => u === x + 1 && Math.abs(v - y) <= 1)));
  const one = count(); b.begin(); b.line(5, 30, 5, 45, 2); const two = count();
  b.undo(); const back = count(); b.redo();
  t('UNDO takes back one stroke, REDO brings it back', back === one && count() === two && two > one);
  b.undo(); b.begin(); b.set(49, 49, 3); t('a new stroke ends the REDO line', b.redo() === false);
  b.set(-1, 5, 3); b.set(50, 5, 3); t('pixels outside the page are ignored', b.frame.length === GRID * GRID && b.frame[5 * GRID - 1] === EMPTY && b.frame[5 * GRID + GRID] === EMPTY);
  const c = new PixelBook(); c.begin(); c.line(10, 10, 20, 10, 1); c.line(20, 10, 20, 20, 1); c.line(20, 20, 10, 20, 1); c.line(10, 20, 10, 10, 1); c.begin(); c.fill(15, 15, 2);
  t('FILL stays inside its outline', c.frame[15 * GRID + 15] === 2 && c.frame[5 * GRID + 5] === EMPTY && c.frame.filter(v => v === 2).length === 81);
  c.fill(15, 15, 2); t('filling with the same colour ends', true);
  const f = new PixelBook(); f.begin(); f.set(1, 1, 7); f.addFrame(); f.begin(); f.set(2, 2, 7);
  t('a new frame is a copy, and changes do not leak back', f.frames.length === 2 && f.frames[1][GRID + 1] === 7 && f.frames[0][2 * GRID + 2] === EMPTY);
  t('the crop is the same for every frame', JSON.stringify(f.bounds()) === JSON.stringify({ x: 1, y: 1, width: 2, height: 2 }));
  while (f.addFrame()); t(`at most ${MAX_FRAMES} frames, at least one`, f.frames.length === MAX_FRAMES && (() => { while (f.removeFrame()); return f.frames.length === 1; })());
  t('100 different colours to choose from', palette().length === 100 && new Set(palette()).size >= 97 && palette().every(v => v >= 0 && v <= 0xffffff), String(new Set(palette()).size));
}

console.log('── thumbs ──');
{
  const { padArea } = await import('../TouchPads.js'), { inputAge } = await import('../Conductor.js');
  const up = padArea({ bottom: 568 }, { width: 390, height: 844 });
  t('an upright phone gets pads under the stage, inside the screen', up && up.top >= 568 && up.height >= 200 && up.left + up.width <= 390 && up.top + up.height <= 844, JSON.stringify(up));
  t('a phone held sideways, a tablet and a small window get none', padArea({ bottom: 390 }, { width: 844, height: 390 }) === null && padArea({ bottom: 896 }, { width: 1024, height: 900 }) === null && padArea({ bottom: 500 }, { width: 400, height: 560 }) === null);
  t('an input counts from the moment it was made, unless its time makes no sense', inputAge({ timeStamp: 1000 }, 1080) === 80 && inputAge({ timeStamp: 1000 }, 990) === 0 && inputAge({ timeStamp: 1000 }, 9000) === 0 && inputAge({}, 50) === 0 && inputAge(null, 50) === 0);
}

console.log('── thumbnails ──');
{
  // Two refreshes in a row used to make two thumbnails; the slower one threw away a texture on screen, and Phaser stopped.
  const media = await import('../MediaLibrary.js'), textures = new Map(), game = { textures: { exists: (k) => textures.has(k), addCanvas: (k, c) => textures.set(k, c), remove: () => { throw new Error('a texture in use was removed'); } }, registry: registry({ customVideos: [{ key: 'v1' }] }) };
  const real = media.default.getBlob; media.default.getBlob = async () => new Blob(['x']);
  globalThis.document = { createElement: (kind) => (kind === 'canvas' ? { getContext: () => ({ drawImage() {} }) } : { videoWidth: 320, videoHeight: 240, duration: 4, removeAttribute() {}, load() {}, set src(v) { setTimeout(() => this.onloadeddata && this.onloadeddata(), 5); }, set currentTime(v) { setTimeout(() => this.onseeked && this.onseeked(), 5); } }) };
  const { videoThumb } = await import('../Uploads.js'), a = videoThumb(game, 'v1'), b = videoThumb(game, 'v1');
  t('one job per video, however often it is asked for', a === b && await a === true && textures.has('vthumb-v1'));
  game.registry.set('customVideos', []); textures.clear();
  t('a video deleted meanwhile leaves no thumbnail behind', await videoThumb(game, 'v1') === false && textures.size === 0);
  media.default.getBlob = real; delete globalThis.document;
  const { clock } = await import('../Uploads.js');
  t('a video card shows how long the video is; nothing when the file does not say', [14, 75, 59.6, 3599.6, 0.6].map(clock).join() === '0:14,1:15,1:00,60:00,0:01' && [Infinity, NaN, null, undefined, 0, 0.2, '12'].every(v => clock(v) === ''), [14, 75, 59.6, 3599.6, 0.6, Infinity, 0].map(clock).join());
}

console.log('── songs: only what the browser can play ──');
{
  // Phaser's decodeAudio() writes a failure to the console and nothing else: the Lab said ADDED for a file
  // that would never play, and a run waited for it for good.
  const { dataUrlBytes, decodeSong, ensureSong, CANT_PLAY } = await import('../Uploads.js'), { readFileSync } = await import('node:fs');
  const wav = 'data:audio/wav;base64,' + Buffer.from([82, 73, 70, 70, 0, 255, 7]).toString('base64'), good = { duration: 3 }, sound = (decodeAudioData) => ({ context: { decodeAudioData } });
  t('a kept song gives back its bytes', [...new Uint8Array(dataUrlBytes(wav))].join() === '82,73,70,70,0,255,7' && new Uint8Array(dataUrlBytes('data:text/plain,a%20b')).length === 3);
  t('decoded, by callback (old Safari) or by promise: the sound', await decodeSong(sound((bytes, ok) => { setTimeout(() => ok(good), 1); }), wav) === good && await decodeSong(sound(() => Promise.resolve(good)), wav) === good);
  t('a file the browser can not read: no sound, and nothing is thrown', await decodeSong(sound((bytes, ok, no) => { no(new Error('EncodingError')); }), wav) === null && await decodeSong(sound(() => Promise.reject(new Error('EncodingError'))), wav) === null && await decodeSong(sound(() => { throw new Error('boom'); }), wav) === null);
  t('no Web Audio, no data, or a link in place of the data: no sound', await decodeSong({}, wav) === null && await decodeSong(null, wav) === null && await decodeSong(sound(() => Promise.resolve(good)), undefined) === null && await decodeSong(sound(() => Promise.resolve(good)), 'https://example.com/a.mp3') === null);
  t('a decoder that never answers does not hold the Lab for good', await decodeSong(sound(() => new Promise(() => {})), wav, 20) === null);
  t('callback and promise both answering count as one answer', await decodeSong(sound((bytes, ok) => { ok(good); return Promise.resolve({ duration: 9 }); }), wav) === good);
  const cache = new Map(); let decoded = 0;
  const game = (decodeAudioData, tracks) => ({ cache: { audio: { exists: (k) => cache.has(k), add: (k, b) => cache.set(k, b) } }, sound: sound(decodeAudioData), registry: registry({ customTracks: tracks, customAudioData: { s1: wav, s2: wav } }) });
  const slow = () => { decoded++; return new Promise(r => setTimeout(() => r(good), 5)); };
  const g = game(slow, [{ key: 's1' }]), a = ensureSong(g, 's1'), b = ensureSong(g, 's1');
  t('a stored song is decoded once, however many scenes ask for it, and is then ready to play', a === b && await a === true && cache.get('s1') === good && decoded === 1 && await ensureSong(g, 's1') === true && decoded === 1);
  cache.clear();
  t('one that can not be read is reported as such, and nothing waits for it', await ensureSong(game(() => Promise.reject(new Error('EncodingError')), [{ key: 's1' }]), 's1') === false && !cache.has('s1'));
  const gone = game(slow, [{ key: 's2' }]), waiting = ensureSong(gone, 's2'); gone.registry.set('customTracks', []);
  t('a song deleted while it was being decoded leaves nothing behind', await waiting === false && !cache.has('s2'));
  // The player replaces a song (same title, same key) while the old file is still being decoded.
  const other = { duration: 8 }, late = (fails) => () => new Promise((ok, no) => setTimeout(() => (fails ? no(new Error('EncodingError')) : ok(good)), 5));
  cache.clear(); const swapped = game(late(true), [{ key: 's1' }]), old = ensureSong(swapped, 's1'); swapped.cache.audio.add('s1', other);
  t('a song replaced by a playable one while its old file was still being decoded can be played, though the old file could not', await old === true && cache.get('s1') === other);
  cache.clear(); const swapped2 = game(late(false), [{ key: 's1' }]), old2 = ensureSong(swapped2, 's1'); swapped2.cache.audio.add('s1', other);
  t('and an old file that could be read does not push the new one out', await old2 === true && cache.get('s1') === other);
  // A run that ends while a song is still being decoded, and the next one: the late answer is only about the first.
  const { default: GameScene } = await import('../GameScene.js'), warn = console.warn; cache.clear(); console.warn = () => {};
  const list = [{ key: 's1', title: 'One' }, { key: 's2', title: 'Two' }], g3 = game(late(true), list), scene = { game: g3, cache: g3.cache, registry: g3.registry, playlist: [...list] }, begin = () => { GameScene.prototype.restoreCustomAudio.call(scene); return { decoding: scene.decodingAudio, dead: scene.deadSongs }; };
  const run1 = begin(), waited = [...run1.decoding].join(); cache.set('s1', other); const run2 = begin(); scene.playlist = [...list]; await new Promise(ok => setTimeout(ok, 30)); console.warn = warn;
  t('a song that can not be read leaves the run that is on, one that was replaced meanwhile stays in it, and nothing is left "decoding" in either run', waited === 's1,s2' && scene.playlist.map(x => x.key).join() === 's1' && [...run2.dead].join() === 's2' && run1.dead.size === 0 && run1.decoding.size === 0 && run2.decoding.size === 0, JSON.stringify({ waited, playlist: scene.playlist, dead1: [...run1.dead], dead2: [...run2.dead] }));
  const run = readFileSync(new URL('../GameScene.js', import.meta.url), 'utf8'), labSource = readFileSync(new URL('../ImageUploadScene.js', import.meta.url), 'utf8');
  t('neither the Lab nor a run leaves decoding to Phaser', !/sound\.decodeAudio\(/.test(run) && !/sound\.decodeAudio\(/.test(labSource) && /ensureSong\(this\.game, track\.key\)/.test(run) && /ensureSong\(this\.game, track\.key\)/.test(labSource));
  t('the Lab adds a song only after the browser decoded it, and says why not', /async addCustomTrack\([^)]*\) \{[\s\S]{0,300}await decodeSong\(this\.sound, base64Data\);\s*if \(!sound\) throw new Error\(CANT_PLAY\)/.test(labSource) && /can not play/.test(CANT_PLAY));
}
console.log(`\nRESULT: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
