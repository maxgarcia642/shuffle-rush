import Phaser from 'phaser';
import ThemeManager from './ThemeManager.js';

/**
 * Backdrop — themed animated backgrounds (v2.1).
 * Three Frutiger Metro / Vectordelia styles, all pure Phaser Graphics (no
 * assets, no shaders, buildless-safe), each returning a controller with
 * onBeat() and destroy(). Sits at depth -90: above GameScene's black void
 * (-100), below every existing effect layer, so the shipped look stays on top.
 *   aurora — soft drifting color blobs over a themed vertical gradient
 *   vector — slow-rotating glossy rings + arcs (iPod-ad silhouette energy)
 *   metro  — scrolling diagonal gradient stripes
 *   off    — gradient only
 */
export const BACKDROP_STYLES = ['aurora', 'vector', 'metro', 'off'];

function gradientRect(scene, t, depth) {
  const { width, height } = scene.scale;
  const g = scene.add.graphics().setDepth(depth);
  g.fillGradientStyle(t.bgTop, t.bgTop, t.bgBottom, t.bgBottom, 1, 1, 1, 1);
  g.fillRect(0, 0, width, height);
  return g;
}

const Backdrop = {
  create(scene, style) {
    const t = ThemeManager.current;
    const kind = BACKDROP_STYLES.includes(style) ? style : 'aurora';
    const { width, height } = scene.scale;
    const objs = [gradientRect(scene, t, -95)];
    const beatTargets = [];
    const density = Number(scene.registry?.get('particleDensity'));
    const dens = Number.isFinite(density) ? Math.max(0.25, density) : 1;

    if (kind === 'aurora') {
      const n = Math.round(6 * dens);
      for (let i = 0; i < n; i++) {
        const color = t.neon[i % t.neon.length];
        const r = Phaser.Math.Between(180, 340);
        const blob = scene.add.circle(
          Phaser.Math.Between(0, width), Phaser.Math.Between(0, height), r, color, 0.10
        ).setBlendMode(Phaser.BlendModes.ADD).setDepth(-90);
        scene.tweens.add({
          targets: blob,
          x: Phaser.Math.Between(0, width), y: Phaser.Math.Between(0, height),
          scale: { from: 0.8, to: 1.25 },
          duration: Phaser.Math.Between(9000, 16000), yoyo: true, repeat: -1, ease: 'Sine.easeInOut'
        });
        objs.push(blob); beatTargets.push(blob);
      }
    } else if (kind === 'vector') {
      const n = Math.round(7 * dens);
      for (let i = 0; i < n; i++) {
        const g = scene.add.graphics().setDepth(-90).setBlendMode(Phaser.BlendModes.ADD);
        const color = t.neon[i % t.neon.length];
        const R = Phaser.Math.Between(90, 260);
        g.lineStyle(Phaser.Math.Between(6, 18), color, 0.14);
        if (i % 3 === 0) { g.strokeCircle(0, 0, R); }
        else if (i % 3 === 1) { g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 1.3, false); g.strokePath(); }
        else { g.fillStyle(color, 0.10); g.fillTriangle(-R, R * 0.7, R, R * 0.7, 0, -R); }
        g.x = Phaser.Math.Between(0, width); g.y = Phaser.Math.Between(0, height);
        scene.tweens.add({ targets: g, angle: i % 2 ? 360 : -360, duration: Phaser.Math.Between(30000, 60000), repeat: -1 });
        scene.tweens.add({
          targets: g, x: Phaser.Math.Between(0, width), y: Phaser.Math.Between(0, height),
          duration: Phaser.Math.Between(12000, 22000), yoyo: true, repeat: -1, ease: 'Sine.easeInOut'
        });
        objs.push(g); beatTargets.push(g);
      }
    } else if (kind === 'metro') {
      const stripes = scene.add.container(0, 0).setDepth(-90);
      const stripeW = 90, gap = 70, count = Math.ceil((width + height) / (stripeW + gap)) + 3;
      for (let i = 0; i < count; i++) {
        const color = t.neon[i % t.neon.length];
        const s = scene.add.rectangle(i * (stripeW + gap) - height, height / 2, stripeW, height * 2.2, color, 0.07)
          .setAngle(-28).setBlendMode(Phaser.BlendModes.ADD);
        stripes.add(s); beatTargets.push(s);
      }
      scene.tweens.add({ targets: stripes, x: stripeW + gap, duration: 6000, repeat: -1, ease: 'Linear' });
      objs.push(stripes);
    }

    return {
      kind,
      onBeat() {
        if (!beatTargets.length) return;
        const pick = beatTargets[Math.floor(Math.random() * beatTargets.length)];
        if (!pick || !pick.active) return;
        const base = pick.alpha;
        scene.tweens.add({ targets: pick, alpha: Math.min(1, base + 0.22), duration: 90, yoyo: true });
      },
      destroy() { objs.forEach(o => { try { o.destroy(); } catch (e) { /* ignore */ } }); objs.length = 0; beatTargets.length = 0; }
    };
  }
};
export default Backdrop;
