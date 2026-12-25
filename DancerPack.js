/**
 * DancerPack (v2.4) — all of a player's pictures, GIFs and songs in one file, to keep or to share.
 *
 * The Lab had the code for this but no button that called it, and it went through the clipboard and a
 * prompt() box, which is no way to move megabytes. A pack comes from somebody else's computer, so
 * readPack() takes over only what it recognises. Videos are left out: they would make the file huge.
 */
import { keepFrames } from './GifFrames.js';

export const PACK_VERSION = 2;
/** The most frames a GIF from a pack may have. The Lab keeps fewer today; older versions kept every one. */
const MOST_FRAMES = 240;
/** The longest that a frame may stay: an hour. A GIF can say 655 s for one, and a GIF that is thinned out adds some up. */
const LONGEST_MS = 3600000;
const DANCER = /^custom-dancer-[\w-]{1,60}$/, TRACK = /^custom-[\w-]{1,60}$/;
const isPicture = (s) => typeof s === 'string' && /^data:image\/(png|webp|jpe?g);base64,[\w+/=]+$/.test(s);
const isSound = (s) => typeof s === 'string' && /^data:[\w.+-]+\/[\w.+-]+;base64,[\w+/=]+$/.test(s) && !/^data:(image|text)\//.test(s);
const text = (s, fallback) => (typeof s === 'string' && s.trim() ? s.trim().slice(0, 120) : fallback);
const own = (o, k) => (o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

export function makePack(registry) {
  const get = (k, none) => registry.get(k) || none;
  return JSON.stringify({ shuffleRushPack: PACK_VERSION, customDancers: get('customDancers', []), customImageData: get('customImageData', {}), customAnimations: get('customAnimations', {}), customTracks: get('customTracks', []), customAudioData: get('customAudioData', {}) });
}

function readGif(key, gif) {
  const all = own(gif, 'frameData');
  if (!Array.isArray(all) || !all.length || !all.every(f => isPicture(own(f, 'base64')))) return null;
  const rate = Number(own(gif, 'frameRate')), frameRate = rate > 0 && rate <= 100 ? rate : 10;
  const ms = (f) => (Number(f.ms) >= 10 && Number(f.ms) <= LONGEST_MS ? Number(f.ms) : null);
  // A long GIF of an older version is thinned out, not left out, and takes as long as it did: each frame that stays also stands for the ones after it.
  const frames = all.length <= MOST_FRAMES ? all.map(f => ({ base64: f.base64, ms: ms(f) }))
    : keepFrames(all.map(f => ms(f) ?? 1000 / frameRate), MOST_FRAMES).map(k => ({ base64: all[k.index].base64, ms: Math.min(LONGEST_MS, k.ms) }));
  const frameData = frames.map((f, i) => ({ key: `${key}-frame-${i}`, base64: f.base64, ...(f.ms ? { ms: f.ms } : {}) }));
  return { fileName: text(own(gif, 'fileName'), 'dancer.gif'), frameKeys: frameData.map(f => f.key), frameData, frameRate };
}

/** The text of a pack file → what it holds, checked. unpack: LZString's decompressFromEncodedURIComponent, for packs of older versions. */
export function readPack(source, unpack = null) {
  const raw = String(source || '').trim(), json = raw.startsWith('{') ? raw : (unpack && unpack(raw)) || '';
  let pack; try { pack = JSON.parse(json); } catch (e) { throw new Error('this is not a Shuffle Rush pack'); }
  const out = { customDancers: [], customImageData: {}, customAnimations: {}, customTracks: [], customAudioData: {} };
  for (const key of new Set(Array.isArray(own(pack, 'customDancers')) ? pack.customDancers : [])) {
    if (typeof key !== 'string' || !DANCER.test(key)) continue;
    const gif = readGif(key, own(own(pack, 'customAnimations'), key)), still = own(own(pack, 'customImageData'), key);
    if (gif) out.customAnimations[key] = gif; else if (isPicture(still)) out.customImageData[key] = still; else continue;
    out.customDancers.push(key);
  }
  for (const t of Array.isArray(own(pack, 'customTracks')) ? pack.customTracks : []) {
    const key = own(t, 'key'), sound = own(own(pack, 'customAudioData'), key);
    if (typeof key !== 'string' || !TRACK.test(key) || !isSound(sound) || key in out.customAudioData) continue;
    out.customAudioData[key] = sound; out.customTracks.push({ key, title: text(t.title, 'Song'), artist: text(t.artist, 'Custom Upload') });
  }
  if (!out.customDancers.length && !out.customTracks.length) throw new Error('there is nothing in this pack');
  return out;
}

/** Adds a pack to what the player has. What is already there stays as it is. → how much is new */
export function addPack(registry, pack) {
  const old = (k, none) => registry.get(k) || none, have = new Set(old('customDancers', [])), songs = new Set(old('customTracks', []).map(t => t.key));
  const dancers = pack.customDancers.filter(k => !have.has(k)), tracks = pack.customTracks.filter(t => !songs.has(t.key));
  const pickKeys = (map, keys) => Object.fromEntries(keys.filter(k => k in map).map(k => [k, map[k]]));
  if (dancers.length) {
    registry.set('customImageData', { ...old('customImageData', {}), ...pickKeys(pack.customImageData, dancers) });
    registry.set('customAnimations', { ...old('customAnimations', {}), ...pickKeys(pack.customAnimations, dancers) });
    registry.set('customDancers', [...old('customDancers', []), ...dancers]);
  }
  if (tracks.length) {
    registry.set('customAudioData', { ...old('customAudioData', {}), ...pickKeys(pack.customAudioData, tracks.map(t => t.key)) });
    registry.set('customTracks', [...old('customTracks', []), ...tracks]);
  }
  return { dancers: dancers.length, tracks: tracks.length };
}
