import Phaser from 'phaser';
/**
 * StageArt (v2.4) — the stage's shapes, drawn once into textures. No image files.
 *
 * A circle that Phaser draws as a shape is about a hundred triangles, worked out again every frame;
 * a picture of a circle is two. The stage has hundreds of them. Everything here is white, so each use
 * picks its own colour with a tint.
 */
const TAU = Math.PI * 2;
export const rgb = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
export const hex = ([r, g, b]) => (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
/** The colour a part k (0..1) of the way from a to b. */
export const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * k)); };

/** The rings around the middle of the stage: radius and line width on screen. */
export const SPEAKER_RINGS = Array.from({ length: 8 }, (_, i) => ({ radius: 100 + i * 80, line: 15 - i }));
/** Radius of the ring drawn in 'sr-ring' at scale 1. */
export const RING_RADIUS = 236;
/** One shape per lane (left, middle, right), so lanes can be told apart without their colours. */
export const NOTE_SHAPES = ['circle', 'diamond', 'square'];
/** Radius of a note in its texture; the game shows it at 40 px (50 in fever). */
export const NOTE_RADIUS = 50;
const NOTE_SIZE = 160;

export function bake(scene, key, w, h, draw) {
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, w, h);
  if (texture) { draw(texture.getContext(), w, h); texture.refresh(); }
  return key;
}

/** A neon tube: the same line drawn wide and faint, then narrow and bright. */
function neon(ctx, line, path) {
  ctx.strokeStyle = '#ffffff'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [width, alpha] of [[3.4, 0.06], [2.4, 0.10], [1.6, 0.22], [1, 0.95]]) {
    ctx.globalAlpha = alpha; ctx.lineWidth = line * width;
    ctx.beginPath(); path(ctx); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function notePath(ctx, shape, c, r) {
  if (shape === 'circle') { ctx.arc(c, c, r, 0, TAU); return; }
  const k = shape === 'diamond' ? r * 1.24 : r * 0.92, round = r * 0.3;
  const corners = shape === 'diamond' ? [[c, c - k], [c + k, c], [c, c + k], [c - k, c]] : [[c - k, c - k], [c + k, c - k], [c + k, c + k], [c - k, c + k]];
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  ctx.moveTo(...mid(corners[3], corners[0]));
  corners.forEach((p, i) => { const m = mid(p, corners[(i + 1) % 4]); ctx.arcTo(p[0], p[1], m[0], m[1], round); ctx.lineTo(m[0], m[1]); });
  ctx.closePath();
}

const SHAPES = [
  (c) => { c.moveTo(64, 22); c.lineTo(104, 102); c.lineTo(24, 102); c.closePath(); },                                  // triangle
  (c) => { c.moveTo(34, 64); c.lineTo(94, 64); c.moveTo(64, 34); c.lineTo(64, 94); },                                  // cross
  (c) => { c.moveTo(24, 64); c.lineTo(94, 64); c.moveTo(70, 40); c.lineTo(94, 64); c.lineTo(70, 88); },                // arrow
  (c) => { c.arc(64, 64, 32, 0, TAU); c.moveTo(68, 64); c.arc(64, 64, 4, 0, TAU); }                                    // target
];
export const SHAPE_COUNT = SHAPES.length;

/**
 * Phaser's Canvas renderer ignores tints: without WebGL the whole stage came out white. There, setTint()
 * on one of our own pictures swaps in a coloured copy. Colours are rounded and copies are limited.
 */
let copies = 0;
/** One of our own pictures in this colour, rounded to steps. → the key of the copy, or null when there are too many. */
function copyIn(scene, base, colour, step) {
  const near = hex(rgb(colour).map(v => Math.min(255, Math.round(v / step) * step))), key = near === 0xffffff ? base : base + '@' + near.toString(16), all = scene.textures;
  if (!all.exists(key) && copies < 240) {
    const source = all.get(base).getSourceImage(); copies++;
    bake(scene, key, source.width, source.height, (ctx, w, h) => { ctx.drawImage(source, 0, 0); ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = '#' + near.toString(16).padStart(6, '0'); ctx.fillRect(0, 0, w, h); });
  }
  return all.exists(key) ? key : null;
}
const noWebGL = (scene) => !!scene.sys.renderer && scene.sys.renderer.type === Phaser.CANVAS;
/** The picture to use for something that is no Image (a blitter, a tile sprite) in this colour. With WebGL it is the white one, and the tint does the rest. */
export const inColour = (scene, key, colour) => (noWebGL(scene) && copyIn(scene, key, colour, 0x11)) || key;
function tintWithoutWebGL() {
  const proto = Phaser.GameObjects.Image.prototype, plain = proto.setTint;
  if (proto.srTints) return;
  proto.srTints = true;
  proto.setTint = function (colour = 0xffffff) {
    const [base] = String(this.texture && this.texture.key).split('@');
    const key = base.startsWith('sr-') && this.scene ? copyIn(this.scene, base, colour, this.width > 160 ? 0x33 : 0x11) : null;
    if (key && key !== this.texture.key) this.setTexture(key);
    return plain.call(this, colour);
  };
}

/** Make whatever is missing. Textures belong to the game, so this does work only once. */
export function ensureStageArt(scene) {
  if (!scene.textures || scene.textures.exists('sr-ready')) return;
  if (noWebGL(scene)) tintWithoutWebGL();
  const disc = (ctx, w) => { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(w / 2, w / 2, w / 2 - 1.5, 0, TAU); ctx.fill(); };
  bake(scene, 'sr-dot', 8, 8, disc);
  bake(scene, 'sr-disc', 32, 32, disc);

  bake(scene, 'sr-glow', 256, 256, (ctx) => {
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [at, a] of [[0, 1], [0.15, 0.78], [0.35, 0.42], [0.6, 0.15], [0.82, 0.03], [1, 0]]) g.addColorStop(at, `rgba(255,255,255,${a})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  });
  bake(scene, 'sr-ring', 512, 512, (ctx) => neon(ctx, 6, c => c.arc(256, 256, RING_RADIUS, 0, TAU)));
  // drawn at half size and shown at double: soft edges, a quarter of the memory
  SPEAKER_RINGS.forEach(({ radius, line }, i) => {
    const size = radius + 48;
    bake(scene, 'sr-speaker-' + i, size, size, (ctx) => neon(ctx, line / 2, c => c.arc(size / 2, size / 2, radius / 2, 0, TAU)));
  });
  SHAPES.forEach((path, i) => bake(scene, 'sr-shape-' + i, 128, 128, (ctx) => neon(ctx, 4, path)));

  // a light beam from the middle (left edge) outwards, fading with distance
  bake(scene, 'sr-beam', 512, 216, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 108); ctx.lineTo(512, 2); ctx.lineTo(512, 214); ctx.closePath(); ctx.fill();
  });
  bake(scene, 'sr-streak', 160, 8, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 160, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.8, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(154, 1); ctx.arc(155, 4, 4, -Math.PI / 2, Math.PI / 2); ctx.closePath(); ctx.fill();
  });
  // darker corners; the middle, where the notes are, stays clear
  bake(scene, 'sr-vignette', 256, 192, (ctx) => {
    const g = ctx.createRadialGradient(128, 96, 60, 128, 96, 160);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.55, 'rgba(0,0,0,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0.9)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 192);
  });
  bake(scene, 'sr-lane', 4, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.35, 'rgba(255,255,255,0.35)'); g.addColorStop(0.88, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 4, 256);
  });

  const c = NOTE_SIZE / 2;
  for (const shape of NOTE_SHAPES) {
    bake(scene, 'sr-note-' + shape, NOTE_SIZE, NOTE_SIZE, (ctx) => { ctx.fillStyle = '#ffffff'; ctx.beginPath(); notePath(ctx, shape, c, NOTE_RADIUS); ctx.fill(); });
    // over the coloured note: a white rim, and light from above (this part is never tinted)
    bake(scene, 'sr-gloss-' + shape, NOTE_SIZE, NOTE_SIZE, (ctx) => {
      ctx.save(); ctx.beginPath(); notePath(ctx, shape, c, NOTE_RADIUS); ctx.clip();
      const g = ctx.createLinearGradient(0, c - NOTE_RADIUS * 1.2, 0, c + 4);
      g.addColorStop(0, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0.08)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(c, c - NOTE_RADIUS * 0.62, NOTE_RADIUS * 1.05, NOTE_RADIUS * 0.62, 0, 0, TAU); ctx.fill(); ctx.restore();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5; ctx.beginPath(); notePath(ctx, shape, c, NOTE_RADIUS); ctx.stroke();
    });
    bake(scene, 'sr-target-' + shape, NOTE_SIZE, NOTE_SIZE, (ctx) => {
      ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.beginPath(); notePath(ctx, shape, c, NOTE_RADIUS); ctx.fill();
      neon(ctx, 5, p => notePath(p, shape, c, NOTE_RADIUS));
    });
  }
  bake(scene, 'sr-ready', 1, 1, () => {});
}

const middle = (ctx, font) => { ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; };
const SYMBOLS = { UP: '↑', DOWN: '↓', LEFT: '←', RIGHT: '→', SPACE: '␣' };
/** The letter on a note. Each is drawn once, not again for every note that falls. */
export function keyTexture(scene, key) {
  return bake(scene, 'sr-key-' + key, 72, 72, (ctx) => {
    middle(ctx, 'bold 46px Arial, sans-serif');
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.strokeText(SYMBOLS[key] || key, 36, 38);
    ctx.fillStyle = '#0a0012'; ctx.fillText(SYMBOLS[key] || key, 36, 38);
  });
}
/** One white character (♪ ✦ ♥ …) to tint. */
export function glyphTexture(scene, glyph) {
  return bake(scene, 'sr-glyph-' + glyph, 56, 56, (ctx) => { middle(ctx, '40px Arial, sans-serif'); ctx.fillStyle = '#ffffff'; ctx.fillText(glyph, 28, 30); });
}
/** A judgment ("GOOD!", with "LATE" under it), drawn once per word and colour. */
export function wordTexture(scene, word, note, colour) {
  return bake(scene, `sr-word-${word}-${note}-${colour}`, 220, 84, (ctx) => {
    const line = (text, y, size, width) => { middle(ctx, `${size}px Impact, Arial, sans-serif`); ctx.lineWidth = width; ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.strokeText(text, 110, y); ctx.fillText(text, 110, y); };
    ctx.fillStyle = '#' + colour.toString(16).padStart(6, '0');
    line(word, 32, 38, 8); if (note) line(note, 66, 18, 5);
  });
}
/** A copy of a big picture at about twice the size it is shown: drawn straight from 1000 px down to 150, it shimmers. */
export function picture(scene, key) {
  const name = 'fit:' + key;
  if (scene.textures.exists(name)) return name;
  const source = scene.textures.exists(key) ? scene.textures.get(key).getSourceImage() : null;
  if (!source || !(source.height > 640)) return key;
  return bake(scene, name, Math.max(1, Math.round(source.width * 420 / source.height)), 420, (ctx, w, h) => { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(source, 0, 0, w, h); });
}
