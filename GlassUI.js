import Phaser from 'phaser';
import ThemeManager from './ThemeManager.js';
import { bake } from './StageArt.js';

/**
 * GlassUI — Frutiger-gloss buttons and panels (v2.1).
 * A rounded base with a vertical gradient, a top highlight ellipse (the "wet
 * gloss"), a stroke, and a label. Buttons get hover/press tweens and a hand
 * cursor. Containers are returned so scenes can position, scale, and destroy
 * them like any game object.
 * v2.6: buttons and arrows are painted once and used as pictures. As Graphics,
 * Phaser worked out their curves anew in every frame, for every button.
 */
function hexToStr(hex) { return '#' + hex.toString(16).padStart(6, '0'); }
function lighten(hex, f = 0.35) {
  const c = Phaser.Display.Color.IntegerToRGB(hex);
  const l = (v) => Math.min(255, Math.round(v + (255 - v) * f));
  return Phaser.Display.Color.GetColor(l(c.r), l(c.g), l(c.b));
}
function darken(hex, f = 0.45) {
  const c = Phaser.Display.Color.IntegerToRGB(hex);
  const d = (v) => Math.max(0, Math.round(v * (1 - f)));
  return Phaser.Display.Color.GetColor(d(c.r), d(c.g), d(c.b));
}

const css = (hex, alpha = 1) => { const c = Phaser.Display.Color.IntegerToRGB(hex); return `rgba(${c.r},${c.g},${c.b},${alpha})`; };
/** A picture around (0, 0), painted when the first one of its kind is needed. Its sides are even, so that its middle lies on a pixel. */
function painted(scene, key, w, h, draw) {
  const W = 2 * Math.ceil(w / 2) + 14, H = 2 * Math.ceil(h / 2) + 14;
  return scene.add.image(0, 0, bake(scene, key, W, H, (g) => { g.translate(W / 2, H / 2); draw(g); }));
}
function roundRect(g, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2), right = x + w, bottom = y + h;
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(right, y, right, bottom, r); g.arcTo(right, bottom, x, bottom, r); g.arcTo(x, bottom, x, y, r); g.arcTo(x, y, right, y, r); g.closePath();
}

const GlassUI = {
  /** Glossy pill button. opts: { color, textColor, fontSize, radius, onClick, width, height } */
  button(scene, x, y, w, h, label, opts = {}) {
    const t = ThemeManager.current;
    const color = opts.color ?? t.beam;
    const radius = opts.radius ?? Math.min(h / 2, 22);
    const c = scene.add.container(x, y);

    const pill = painted(scene, `glass-${w}-${h}-${radius}-${color}`, w, h, (g) => {
      g.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(g, -w / 2 + 3, -h / 2 + 5, w, h, radius); g.fill();                            // shadow
      const down = g.createLinearGradient(0, -h / 2, 0, h / 2); down.addColorStop(0, css(lighten(color, 0.25))); down.addColorStop(1, css(darken(color, 0.35)));
      g.fillStyle = down; roundRect(g, -w / 2, -h / 2, w, h, radius); g.fill();
      g.strokeStyle = css(lighten(color, 0.6), 0.9); g.lineWidth = 2; g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.32)'; roundRect(g, -w / 2 + 4, -h / 2 + 3, w - 8, h * 0.42, radius * 0.8); g.fill();       // gloss
    });

    const text = scene.add.text(0, 0, label, {
      fontSize: opts.fontSize || '20px', fontFamily: 'Arial Black, Impact, sans-serif',
      color: opts.textColor || '#ffffff', stroke: hexToStr(darken(color, 0.6)), strokeThickness: 3
    }).setOrigin(0.5);

    const hit = scene.add.rectangle(0, 0, w, h, 0x000000, 0).setInteractive({ useHandCursor: true });
    c.add([pill, text, hit]);
    c.setSize(w, h);

    hit.on('pointerover', () => scene.tweens.add({ targets: c, scale: 1.06, duration: 120, ease: 'Back.easeOut' }));
    hit.on('pointerout', () => scene.tweens.add({ targets: c, scale: 1, duration: 120 }));
    hit.on('pointerdown', () => {
      scene.tweens.add({ targets: c, scale: 0.96, duration: 60, yoyo: true });
      if (scene.cache.audio.exists('menu-click')) scene.sound.play('menu-click', { volume: 0.25 * ((scene.registry.get('sfxVol') ?? 0.5) / 0.5) });
      if (opts.onClick) opts.onClick();
    });

    const fit = () => text.setScale(Math.min(1, (w - 16) / Math.max(1, text.width)));   // a long label shrinks, it never spills out
    c.setLabel = (s) => { text.setText(s); fit(); return c; };
    fit();
    c.labelText = text;
    return c;
  },

  /** Glass panel (translucent card with gloss band). */
  panel(scene, x, y, w, h, opts = {}) {
    const t = ThemeManager.current;
    const color = opts.color ?? t.bgTop;
    const radius = opts.radius ?? 18;
    const c = scene.add.container(x, y);
    const base = scene.add.graphics();
    base.fillStyle(color, opts.alpha ?? 0.55);
    base.fillRoundedRect(-w / 2, -h / 2, w, h, radius);
    base.lineStyle(2, lighten(t.beam, 0.3), 0.6);
    base.strokeRoundedRect(-w / 2, -h / 2, w, h, radius);
    const gloss = scene.add.graphics();
    gloss.fillStyle(0xffffff, 0.12);
    gloss.fillRoundedRect(-w / 2 + 6, -h / 2 + 4, w - 12, h * 0.25, radius * 0.7);
    c.add([base, gloss]);
    c.setSize(w, h);
    return c;
  },

  /** Small ◀ ▶ stepper arrow (glossy circle). */
  arrow(scene, x, y, glyph, onClick, opts = {}) {
    const t = ThemeManager.current;
    const color = opts.color ?? t.glow;
    const r = opts.radius ?? 20;
    const c = scene.add.container(x, y);
    const disc = painted(scene, `glass-arrow-${r}-${color}`, 2 * r, 2 * r, (g) => {
      g.fillStyle = css(darken(color, 0.3)); g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = css(lighten(color, 0.6), 0.9); g.lineWidth = 2; g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.3)'; g.beginPath(); g.ellipse(0, -r * 0.4, r * 0.65, r * 0.35, 0, 0, Math.PI * 2); g.fill();
    });
    const text = scene.add.text(0, 1, glyph, { fontSize: `${r}px`, color: '#ffffff', fontFamily: 'Arial Black' }).setOrigin(0.5);
    const hit = scene.add.circle(0, 0, r, 0, 0).setInteractive({ useHandCursor: true });
    c.add([disc, text, hit]);
    hit.on('pointerover', () => scene.tweens.add({ targets: c, scale: 1.12, duration: 100 }));
    hit.on('pointerout', () => scene.tweens.add({ targets: c, scale: 1, duration: 100 }));
    hit.on('pointerdown', () => { scene.tweens.add({ targets: c, scale: 0.9, duration: 60, yoyo: true }); onClick && onClick(); });
    return c;
  }
};
export default GlassUI;
