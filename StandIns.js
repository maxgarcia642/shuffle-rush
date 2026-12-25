import { bake } from './StageArt.js';
import { BUILT_IN_DANCERS } from './Dancer.js';
import { bakeDancer, PEOPLE } from './DrawnDancer.js';
import { synthesize } from './Synth.js';

/**
 * StandIns (v2.4) — something for every asset file that is missing.
 *
 * assets/ is not in the GitHub repo (the pictures and the licensed songs live in Rosebud). Playing a
 * sound that never loaded throws, so a fresh clone stopped at the first click. Call this as the LAST
 * line of preload(): whatever has not arrived when loading ends gets a drawn dancer or a made-up sound.
 */
const TAU = Math.PI * 2;
const PROPS = {
  'attack-burst': (scene) => bake(scene, 'attack-burst', 256, 256, (ctx) => {
    ctx.translate(128, 128); ctx.fillStyle = '#ffffff';
    for (let ring = 0; ring < 2; ring++) { ctx.globalAlpha = ring ? 1 : 0.45; ctx.beginPath(); for (let i = 0; i < 24; i++) { const r = i % 2 ? 44 - ring * 12 : (i % 4 ? 122 : 96) - ring * 34, a = i / 24 * TAU; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); }
  }),
  'beat-circle': (scene) => bake(scene, 'beat-circle', 256, 256, (ctx) => { ctx.strokeStyle = '#ffffff'; for (const [r, w, a] of [[104, 22, 0.18], [104, 9, 1], [74, 4, 0.6]]) { ctx.globalAlpha = a; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(128, 128, r, 0, TAU); ctx.stroke(); } }),
  'gradient-bg': (scene) => bake(scene, 'gradient-bg', 64, 48, (ctx) => { const g = ctx.createLinearGradient(0, 0, 64, 48); g.addColorStop(0, '#ff00cc'); g.addColorStop(1, '#3300aa'); ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 48); })
};
let drawn = 0;                                           // ten people are enough for a party; each takes 2.4 MB

export function useStandIns(scene) {
  const wanted = scene.load.list.entries.map(file => [file.type, file.key]);
  scene.load.once('complete', () => {
    let count = 0;
    for (const [type, key] of wanted) {
      if (type === 'image' && !scene.textures.exists(key)) {
        if (PROPS[key]) PROPS[key](scene);
        else if (BUILT_IN_DANCERS.includes(key) && drawn < PEOPLE.length) bakeDancer(scene.textures, key, drawn++);
        count++;
      } else if (type === 'audio' && !scene.cache.audio.exists(key)) {
        const context = scene.sound.context, made = context && synthesize(key, context.sampleRate);
        if (!made) continue;
        const buffer = context.createBuffer(1, made.samples.length, made.rate);
        buffer.getChannelData(0).set(made.samples); scene.cache.audio.add(key, buffer); count++;
      }
    }
    if (count) console.info(`${count} asset files are missing: drawn dancers and made-up sounds fill in (see README, "Assets").`);
  });
}
