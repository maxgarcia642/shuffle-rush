// Builds an offline test copy of Shuffle Rush. Node port of make_test_app.sh + patch_index.py + gen_assets.py,
// so it also runs on Windows (no bash, no python).
//   node build-test-app.mjs <gameDir> <outDir> [--support <dir>] [--no-assets]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const support = path.resolve(flag('--support') || HERE);
const noAssets = args.includes('--no-assets'); if (noAssets) args.splice(args.indexOf('--no-assets'), 1);
const [gameDir, outDir] = args.map(a => path.resolve(a));
if (!gameDir || !outDir) { console.error('usage: node build-test-app.mjs <gameDir> <outDir>'); process.exit(2); }

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'vendor'), { recursive: true });
for (const f of fs.readdirSync(gameDir)) if (/\.js$/.test(f) || f === 'index.html') fs.copyFileSync(path.join(gameDir, f), path.join(outDir, f));

// 1. vendored libraries (the CDN copies are remapped to these in the test copy only)
const phaserPkg = path.dirname(require.resolve('phaser/package.json'));
fs.copyFileSync(path.join(phaserPkg, 'dist', 'phaser.esm.js'), path.join(outDir, 'vendor', 'phaser.esm.js'));
fs.copyFileSync(path.join(support, 'phaser-spy.js'), path.join(outDir, 'vendor', 'phaser-spy.js'));
const esbuild = require('esbuild');
for (const [entry, out] of [['lz-entry.js', 'lz-string.js'], ['gif-entry.js', 'gifuct-js.js'], ['sb-entry.js', 'supabase-js.js']]) {
  await esbuild.build({ entryPoints: [path.join(support, entry)], bundle: true, format: 'esm', outfile: path.join(outDir, 'vendor', out), logLevel: 'error', nodePaths: [path.join(phaserPkg, '..')] });
}

// 2. index.html: CDN import map → vendored files, Rosebud's hosted scripts dropped (they 404 locally)
const idx = path.join(outDir, 'index.html');
let html = fs.readFileSync(idx, 'utf8');
const anchor = '"phaser": "https://esm.sh/phaser@3.70.0"';
if (!html.includes(anchor)) throw new Error('import map anchor not found in index.html');
html = html.replace(anchor, `"phaser": "/vendor/phaser-spy.js",
          "https://cdn.jsdelivr.net/npm/lz-string@1.5.0/+esm": "/vendor/lz-string.js",
          "https://cdn.jsdelivr.net/npm/gifuct-js@2.1.2/+esm": "/vendor/gifuct-js.js"`)
  .replace(/\s*<script src="https:\/\/storage\.googleapis\.com\/rosebud_staticfiles\/[^"]+"><\/script>/g, '');
fs.writeFileSync(idx, html);

// 3. placeholder assets under the game's exact file names (WAV bytes even under .mp3 names)
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); o.write(t, 4, 'ascii'); d.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + d.length)), 8 + d.length); return o; };
const png = (w, h, rgba) => {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgba, y * (1 + w * 4) + 1 + x * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};
const wav = (seconds, { bpm = 0, tone = 440, sr = 44100 } = {}) => {
  const n = Math.floor(sr * seconds), a = new Int16Array(n);
  if (bpm) { for (let t = 0.25; t < seconds; t += 60 / bpm) { const s0 = Math.floor(t * sr); for (let j = 0; j < Math.min(900, n - s0); j++) a[s0 + j] = 28000 * (1 - j / 900) * Math.sin(2 * Math.PI * 80 * j / sr); } }
  else for (let i = 0; i < n; i++) a[i] = 9000 * Math.sin(2 * Math.PI * tone * i / sr) * (1 - i / n);
  const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + n * 2, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n * 2, 40);
  return Buffer.concat([h, Buffer.from(a.buffer)]);
};
const palette = [[255, 0, 200, 255], [0, 255, 255, 255], [204, 255, 0, 255], [255, 51, 0, 255], [157, 0, 255, 255], [255, 255, 255, 255]];
const MUSIC = new Set(['rave-planet', 'guns-n-drive', 'supercell', 'dont-stop-me', 'find-home', 'fast-light', 'back-2-back', 'menu-music', 'bgm-menu']);
let img = 0, aud = 0;
if (!noAssets) for (const line of fs.readFileSync(path.join(support, 'assets_manifest.txt'), 'utf8').split(/\r?\n/).filter(Boolean)) {
  const [kind, key, rel] = line.split('|');
  const full = path.join(outDir, rel); fs.mkdirSync(path.dirname(full), { recursive: true });
  if (kind === 'image') fs.writeFileSync(full, png(64, 64, palette[img++ % palette.length]));
  else { fs.writeFileSync(full, MUSIC.has(key) ? wav(14, { bpm: 128 }) : wav(0.4, { tone: 600 + aud * 40 })); aud++; }
}
console.log(`built ${outDir}: ${img} images, ${aud} audio placeholders`);
