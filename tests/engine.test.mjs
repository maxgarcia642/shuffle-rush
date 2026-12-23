/** Shuffle Rush: the parts under the scenes (clock, juice, video, storage), driven in Node with small fakes.
 *  node tests/engine.test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const wait = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function t(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name} ${detail}`); }
}
/** An AudioContext whose clock is the real one. */
const fakeCtx = () => { const t0 = performance.now(); return { state: 'running', closed: 0, get currentTime() { return (performance.now() - t0) / 1000; }, resume() {}, close() { this.closed++; } }; };

console.log('── Conductor: life cycle ──');
{
  const { default: Conductor } = await import('../Conductor.js');
  const ctx = fakeCtx();
  const c = new Conductor({ sound: { context: ctx } }, 120);
  const beats = []; c.on('beat', b => beats.push(b));
  c.start();                                             // first beat in 100 ms: already queued (120 ms look-ahead)
  await wait(30); c.stop(); c.start();                   // pause and resume inside that window
  await wait(190);
  t('pause + resume inside the look-ahead window: the beat queued before the pause does not fire as well', beats.length === 1, `beats=${beats.length}`);
  c.destroy();
  t("destroy() leaves Phaser's AudioContext open", ctx.closed === 0);
  const own = []; globalThis.AudioContext = class { constructor() { Object.defineProperties(this, Object.getOwnPropertyDescriptors(fakeCtx())); own.push(this); } };
  const d = new Conductor({ time: { now: 0 } }, 120); d.start(); d.destroy();
  t('destroy() closes a context the Conductor made itself (browsers allow only a few)', own.length === 1 && own[0].closed === 1, `made=${own.length} closed=${own[0] && own[0].closed}`);
  delete globalThis.AudioContext;
}

console.log('── Juice: hit-stop ──');
{
  const { default: Juice } = await import('../Juice.js');
  const scene = () => ({ registry: { get: () => undefined }, time: { timeScale: 1 }, tweens: { timeScale: 1 } });
  const s = scene(), j = new Juice(s);
  j.hitstop(40, 0.3);
  t('slows time and tweens', s.time.timeScale === 0.3 && s.tweens.timeScale === 0.3);
  await wait(70);
  t('gives both back', s.time.timeScale === 1 && s.tweens.timeScale === 1 && s._juiceStopped === false);
  j.hitstop(60, 0.3); j.destroy();
  t('leaving the scene mid-hit-stop gives them back at once (the scene object is reused by the next run)', s.time.timeScale === 1 && s._juiceStopped === false);
  s.time.timeScale = 0.5; await wait(80);
  t('…and its timer does not touch the next run', s.time.timeScale === 0.5);
}

console.log('── VideoActor ──');
{
  const video = { style: {}, readyState: 4, videoWidth: 64, videoHeight: 32, plays: 0, pauses: 0, setAttribute() {}, play() { this.plays++; return Promise.resolve(); }, pause() { this.pauses++; }, remove() {} };
  globalThis.document = { createElement: () => video, body: { appendChild() {} } };
  let draws = 0; const textures = { exists: () => false, remove() {}, createCanvas: () => ({ getContext: () => ({ drawImage() { draws++; } }), refresh() {} }) };
  const { default: VideoActor } = await import('../VideoActor.js');
  const a = new VideoActor({ textures, input: { once() {} } }, 'clip.webm', { fps: 100 });
  video.onloadedmetadata(); await wait(50);
  a.pause(); const at = draws; await wait(50);
  t('paused: the clip stops and no more frames are copied', at > 0 && draws === at && video.pauses === 1, `draws ${at} → ${draws}`);
  a.resume(); a.resume(); await wait(50);
  t('resumed: frames flow again', draws > at && video.plays >= 2);
  let told = null; a.onError = (x) => { told = x; }; const err = console.error; console.error = () => {}; video.onerror(); console.error = err;
  t('a clip that cannot be read tells its owner', told === a);
  a.destroy(); const end = draws; await wait(40);
  t('destroy() stops everything', draws === end);
  delete globalThis.document;
}

console.log('── MediaLibrary: moving old uploads out of localStorage ──');
{
  const { default: ML } = await import('../MediaLibrary.js');
  const real = { open: ML.open, putBlob: ML.putBlob, setKV: ML.setKV, getKV: ML.getKV }, warn = console.warn, log = console.log;
  const old = { shuffleRushCustomAudioData: { a: 'data:audio/wav;base64,AAAA', b: 'data:audio/wav;base64,BBBB' }, shuffleRushCustomImageData: { p: 'data:image/png;base64,CCCC', broken: '%%not base64%%' }, shuffleRushCustomAnimations: { g: { frameKeys: ['g-0'] } } };
  const Storage = { get: (k) => old[k] || null };
  globalThis.localStorage = { removeItem(k) { delete old[k]; } };
  const kv = {}, blobs = new Set(); let refuse = 'audio:b';
  Object.assign(ML, { open: async () => ({}), putBlob: async (k) => { if (k === refuse) return false; blobs.add(k); return true; }, setKV: async (k, v) => { kv[k] = v; return true; }, getKV: async (k, d = null) => (k in kv ? kv[k] : d) });
  console.warn = console.log = () => {};
  const one = await ML.migrateFromLocalStorage(Storage);
  const kept = { audio: !!old.shuffleRushCustomAudioData, images: !!old.shuffleRushCustomImageData, anims: !!old.shuffleRushCustomAnimations, done: kv['migration-v1-done'] };
  refuse = null; old.shuffleRushCustomImageData.broken = 'data:image/png;base64,DDDD';
  const two = await ML.migrateFromLocalStorage(Storage);
  const three = await ML.migrateFromLocalStorage(Storage);
  console.warn = warn; console.log = log;
  t('one bad upload does not stop the others', blobs.has('audio:a') && blobs.has('image:p') && one.failures === 2, JSON.stringify(one));
  t('old copies stay until everything in them is stored; finished ones are freed', kept.audio && kept.images && !kept.anims && !kept.done, JSON.stringify(kept));
  t('the next start finishes the job, then never runs again', two.failures === 0 && blobs.has('audio:b') && blobs.has('image:broken') && !old.shuffleRushCustomAudioData && !old.shuffleRushCustomImageData && kv['migration-v1-done'] === true && three.already === true, JSON.stringify({ two, three }));
  Object.assign(ML, real); delete globalThis.localStorage;
}

console.log('── scenes and boot (source checks: these files need a browser) ──');
{
  const lab = src('ImageUploadScene.js'), main = src('main.js'), set = src('SettingsScene.js');
  t('Dancer Lab takes its size limits from MediaPipeline and refuses empty files', !/1024 \* 1024 \* 1024/.test(lab) && /return LIMITS\.audio;/.test(lab) && /file\.size > 0 && file\.size <= this\.maxSizeFor/.test(lab));
  const adds = (lab.match(/canvas\.addEventListener\(/g) || []).length;
  t('Dancer Lab removes every canvas drag handler it adds', adds === 1 && /for \(const \[eventName, fn\] of this\._canvasDragHandlers \|\| \[\]\) this\.game\.canvas\.removeEventListener/.test(lab), `direct adds=${adds}`);
  t('uploads are written one after another, each from the newest list', /queueBlobSync\('audio:', 'customAudioData'/.test(main) && /queueBlobSync\('image:', 'customImageData'/.test(main) && (main.match(/syncBlobMap\(/g) || []).length === 2);
  t('a second click cannot start a second calibration', /if \(this\._calibrating\) return;/.test(set));
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
