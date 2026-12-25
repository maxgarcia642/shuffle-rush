import MediaLibrary from './MediaLibrary.js';
import { validateFile, prepareVideo } from './MediaPipeline.js';
import { wholeFrames, keepFrames, frameMs, fitSize, GIF_LIMITS } from './GifFrames.js';

/**
 * Uploads (v2.4) — the player's own dancers, for every scene: pictures, GIFs and videos.
 *
 * The menu, the game and the Lab each had their own copy of this. All three started a GIF's animation
 * before its frames had loaded, so after a page refresh GIFs stood still until the next scene change.
 *
 * Registry (saved by main.js): customDancers [key] · customImageData {key: data URL} ·
 * customAnimations {key: {fileName, frameKeys, frameData: [{key, base64, ms}], frameRate}} ·
 * customVideos [{key, name, duration, w, h}] · playAs / playAgainst: a dancer's key, 'video:<key>' or null.
 */
export const ROLES = ['playAs', 'playAgainst'];
export const videoRole = (key) => 'video:' + key;
const gifOf = (game, key) => { const a = (game.registry.get('customAnimations') || {})[key]; return a && a.frameData && a.frameData.length ? a : null; };

function loadTexture(game, key, dataUrl) {
  if (game.textures.exists(key)) return Promise.resolve(true);
  return new Promise((done) => {
    const img = new Image();
    img.onload = () => { if (!game.textures.exists(key)) game.textures.addImage(key, img); done(true); };
    img.onerror = () => done(false);
    img.src = dataUrl;
  });
}

/** The looping animation of a GIF, each frame for as long as the GIF says. */
export function gifAnimation(game, key) {
  const gif = gifOf(game, key), name = key + '-anim';
  if (!gif || game.anims.exists(name)) return;
  const base = Math.min(...gif.frameData.map(f => f.ms || 1000 / (gif.frameRate || 10)));
  game.anims.create({ key: name, frameRate: 1000 / base, repeat: -1, frames: gif.frameData.map(f => ({ key: f.key, frame: '__BASE', duration: (f.ms || base) - base })) });
}

const loading = new Map();                                   // key → promise, so scenes do not load one twice
/** Makes the textures (and the GIF animation) of one uploaded dancer. → false when its data is gone or broken. */
export function ensureDancer(game, key) {
  if (loading.has(key)) return loading.get(key);
  const work = (async () => {
    const gif = gifOf(game, key), still = (game.registry.get('customImageData') || {})[key];
    if (!gif) return still && still.startsWith('data:image/') ? loadTexture(game, key, still) : game.textures.exists(key);
    const ok = await Promise.all(gif.frameData.map(f => loadTexture(game, f.key, f.base64)));
    if (ok.includes(false) || !await loadTexture(game, key, gif.frameData[0].base64)) return false;
    gifAnimation(game, key);
    return true;
  })().catch(e => { console.error('Upload could not be shown:', key, e); return false; }).finally(() => loading.delete(key));
  loading.set(key, work);
  return work;
}
/** All of them. → the keys that have nothing left to show. */
export async function ensureDancers(game) {
  const lost = [];
  for (const key of [...(game.registry.get('customDancers') || [])]) if (!await ensureDancer(game, key)) lost.push(key);
  return lost;
}

/** Frees a dancer's textures and animation. Wait until nothing on screen uses them. */
export function dropDancerArt(game, key, gif = null) {
  if (game.anims.exists(key + '-anim')) game.anims.remove(key + '-anim');
  for (const k of [key, 'fit:' + key, ...((gif && gif.frameKeys) || [])]) if (game.textures.exists(k)) game.textures.remove(k);
}
/** Nobody plays as, or against, something that was deleted. */
export function clearRoles(game, value) { for (const role of ROLES) if (game.registry.get(role) === value) game.registry.set(role, null); }

/** Takes a dancer out of the saved lists. → its GIF data, for dropDancerArt(). */
export function forgetDancer(game, key) {
  const r = game.registry, gif = gifOf(game, key), images = { ...(r.get('customImageData') || {}) }, anims = { ...(r.get('customAnimations') || {}) };
  r.set('customDancers', (r.get('customDancers') || []).filter(k => k !== key));
  if (key in images) { delete images[key]; r.set('customImageData', images); }
  if (key in anims) { delete anims[key]; r.set('customAnimations', anims); }
  clearRoles(game, key);
  return gif;
}

// ── turning files into something small enough to keep ───────────────────────────────────
const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
/** WebP keeps transparency at about a tenth of the size of PNG. Where it can't be written, browsers give PNG. */
const toData = (canvas) => canvas.toDataURL('image/webp', 0.92);

/** A picture at the size it is needed: at most 1000 px (it used to be blown UP to 1000 px). */
export function shrinkPicture(img, most = { width: 1000, height: 1000 }) {
  const { width, height } = fitSize(img.naturalWidth || img.width, img.naturalHeight || img.height, most), c = canvasOf(width, height), ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);
  return toData(c);
}

/** GIF frames (gifuct-js) → [{ data, ms }], whole pictures. Lets the page breathe between frames. */
export async function gifPictures(parsed, frames) {
  frames = frames.filter(f => f && f.patch && f.dims);
  if (!frames.length) throw new Error('no pictures in this GIF');
  const W = parsed.lsd?.width || frames[0].dims.width, H = parsed.lsd?.height || frames[0].dims.height, size = fitSize(W, H);
  const keep = new Map(keepFrames(frames.map(f => frameMs(f.delay)), GIF_LIMITS.frames).map(k => [k.index, k.ms])), out = [];
  const whole = canvasOf(W, H), wctx = whole.getContext('2d'), small = canvasOf(size.width, size.height), sctx = small.getContext('2d');
  sctx.imageSmoothingEnabled = true; sctx.imageSmoothingQuality = 'high';
  let i = -1;
  for (const { rgba } of wholeFrames(frames, W, H)) {
    if (!keep.has(++i)) continue;
    wctx.putImageData(new ImageData(rgba, W, H), 0, 0);
    sctx.clearRect(0, 0, size.width, size.height); sctx.drawImage(whole, 0, 0, size.width, size.height);
    out.push({ data: toData(small), ms: keep.get(i) });
    if (out.length % 6 === 0) await new Promise(r => setTimeout(r, 0));
  }
  return out;
}

// ── songs ───────────────────────────────────────────────────────────────────────────────
/** What the player reads after the name of a song that this browser can not read. */
export const CANT_PLAY = 'this browser can not play this file';
/** A decoder that never answers must not hold the Lab for good. */
const SONG_DECODE_MS = 90000;
/** The bytes of a data URL (a song as it is kept). */
export function dataUrlBytes(dataUrl) {
  const comma = dataUrl.indexOf(','), body = dataUrl.slice(comma + 1);
  const text = /;base64$/i.test(dataUrl.slice(0, comma)) ? atob(body) : decodeURIComponent(body);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes.buffer;
}
/**
 * A song as sound that can be played. → null when the browser can not read it (a broken file, a kind of
 * sound it does not know), or when the game has no Web Audio. It never throws and always answers.
 */
export function decodeSong(sound, dataUrl, patienceMs = SONG_DECODE_MS) {
  return new Promise((done) => {
    const context = sound && sound.context;
    if (!context || typeof context.decodeAudioData !== 'function' || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) { done(null); return; }
    let said = false, timer = null;
    const say = (buffer) => { if (said) return; said = true; clearTimeout(timer); done(buffer || null); };
    timer = setTimeout(() => say(null), patienceMs);
    try {
      const waiting = context.decodeAudioData(dataUrlBytes(dataUrl), say, () => say(null));     // old Safari knows only the callbacks
      if (waiting && typeof waiting.then === 'function') waiting.then(say, () => say(null));
    } catch (e) { say(null); }
  });
}
/**
 * Makes a stored song playable (decoded, in the audio cache). → can it be played now? Not the same as "was
 * this file read": while it was being decoded, a playable file of the same title may have taken its place.
 * Phaser's own decodeAudio() only writes a failure to the console: the Lab said ADDED for a file that
 * would never play, and a run waited for it for good.
 */
export function ensureSong(game, key) {
  const cache = game.cache.audio, name = 'song:' + key;
  if (cache.exists(key)) return Promise.resolve(true);
  if (!loading.has(name)) {
    loading.set(name, decodeSong(game.sound, (game.registry.get('customAudioData') || {})[key]).then((buffer) => {
      const kept = (game.registry.get('customTracks') || []).some(t => t.key === key);          // not deleted meanwhile
      if (buffer && kept && !cache.exists(key)) cache.add(key, buffer);
      return kept && cache.exists(key);
    }).finally(() => loading.delete(name)));
  }
  return loading.get(name);
}

/** How long a video is, as its card shows it: 75 → '1:15'. '' when the file does not say (some recordings don't). */
export const clock = (seconds) => (Number.isFinite(seconds) && seconds >= 0.5 ? `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}` : '');

/** What the player reads after the name of an upload that the browser did not store. */
export const ONLY_HERE = 'here until you close the page (the browser did not store it)';
const onlyHere = new Map();                                  // key → file, when the browser would not store it
export const videoBlob = async (key) => (await MediaLibrary.getBlob('video:' + key)) || onlyHere.get(key) || null;
/** Saves a video. → { key, name, stored }; stored = false means it lasts until the page is closed. */
export async function saveVideo(game, file) {
  const check = validateFile(file);
  if (!check.ok || check.kind !== 'video') throw new Error(check.reason || 'not a video');
  const { blob, meta } = await prepareVideo(file), key = `custom-video-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
  const stored = await MediaLibrary.putBlob('video:' + key, blob, meta);
  if (!stored) onlyHere.set(key, blob);
  game.registry.set('customVideos', [...(game.registry.get('customVideos') || []), { key, name: file.name, duration: Math.round(meta.duration), w: meta.width, h: meta.height, ...(stored ? {} : { onlyHere: true }) }]);
  return { key, name: file.name, seconds: Math.round(meta.duration), stored };
}
/**
 * Takes a video away. → false: the browser could not delete its stored file. The video then stays in the
 * list and can be removed again; taken off the list first, its file stayed behind where nothing reached it.
 */
export async function deleteVideo(game, key) {
  const deleted = await MediaLibrary.deleteBlob('video:' + key);
  if (!deleted && MediaLibrary.available() && !onlyHere.has(key)) return false;     // no storage, or never stored: nothing is left behind
  onlyHere.delete(key);
  game.registry.set('customVideos', (game.registry.get('customVideos') || []).filter(v => v.key !== key));
  if (game.registry.get('selectedVideoKey') === key) game.registry.set('selectedVideoKey', null);
  clearRoles(game, videoRole(key));
  if (game.textures.exists('vthumb-' + key)) game.textures.remove('vthumb-' + key);
  return true;
}

/**
 * One frame of a stored video as the texture 'vthumb-<key>'. There is one job per video: with two, the
 * slower one replaced a texture that a card was already showing, and drawing that card threw.
 */
export function videoThumb(game, key) {
  const name = 'vthumb-' + key;
  if (game.textures.exists(name)) return Promise.resolve(true);
  if (!loading.has(name)) loading.set(name, makeThumb(game, key, name).finally(() => loading.delete(name)));
  return loading.get(name);
}
async function makeThumb(game, key, name) {
  const blob = await videoBlob(key);
  if (!blob) return false;
  const url = URL.createObjectURL(blob), v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  try {
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('decode')); setTimeout(() => rej(new Error('timeout')), 6000); });
    const target = Math.min(0.5, (v.duration || 1) / 2);
    if (target > 0.01) await new Promise((res) => { v.onseeked = res; v.currentTime = target; setTimeout(res, 1500); });
    const { width, height } = fitSize(v.videoWidth || 160, v.videoHeight || 100, { width: 160, height: 100 }), c = canvasOf(width, height);
    c.getContext('2d').drawImage(v, 0, 0, width, height);
    if (!(game.registry.get('customVideos') || []).some(v => v.key === key)) return false;       // deleted meanwhile
    if (!game.textures.exists(name)) game.textures.addCanvas(name, c);
    return true;
  } catch (e) { return false; } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}
