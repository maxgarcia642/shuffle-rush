/**
 * SafetyFX (v2.2) — photosensitivity and motion safety for camera effects.
 *
 * WCAG 2.2 SC 2.3.1 (Three Flashes or Below Threshold): nothing may flash more than three
 * times in any one-second period unless it stays below the general and red flash thresholds.
 * A Phaser camera flash covers the whole screen, so it is always over the area threshold —
 * the only safe budget is the count. This module:
 *   1. caps camera flashes at 3 in any rolling 1000 ms window (extra flashes are dropped);
 *   2. replaces saturated red flashes (R/(R+G+B) >= 0.8, the WCAG "saturated red" working
 *      definition) with a lighter red that is below that ratio;
 *   3. honours a REDUCED MOTION setting (default: the OS prefers-reduced-motion choice):
 *      no camera flashes, no camera shake.
 * It patches cameras.main.flash/shake per scene, so every existing call site is covered,
 * including Juice.shake.
 * v2.4: the same budget now also counts a lane that lights up (StageFX.flashLane), and the lights
 * on the beat have a rule of their own (beatStride).
 */
export const FLASH_LIMIT = 3;
export const FLASH_WINDOW_MS = 1000;

export class FlashLimiter {
  constructor({ limit = FLASH_LIMIT, windowMs = FLASH_WINDOW_MS, now = () => performance.now() } = {}) {
    this.limit = limit; this.windowMs = windowMs; this.now = now; this.times = [];
    this.allowed = 0; this.dropped = 0;
  }
  /**
   * reserve: how many of the limit to leave for others. A lane that lights up asks with 1 (v2.4), so of
   * three flashes in a second the lanes take two at most and a camera flash still finds room.
   */
  allow(reserve = 0) {
    const t = this.now();
    // strict '>' so even a closed 1-second interval can never hold limit+1 flash starts
    while (this.times.length && t - this.times[0] > this.windowMs) this.times.shift();
    if (this.times.length >= this.limit - reserve) { this.dropped++; return false; }
    this.times.push(t); this.allowed++;
    return true;
  }
}

/**
 * v2.4 — the lights that answer the beat (the border, the rings, the glow in the middle, the backdrop)
 * are no camera flashes, so the cap above does not see them. They answer every `stride`-th beat, so
 * that fewer than `limit` of them fall into any second: every beat below 180 BPM, every second beat
 * from 180 BPM (a run reaches 300).
 */
export function beatStride(beatsPerMinute, limit = FLASH_LIMIT) {
  const perSecond = Math.max(0, Number(beatsPerMinute) || 0) / 60;
  return Math.floor(perSecond / limit + 1e-9) + 1;
}

export function isSaturatedRed(r, g, b) {
  const s = r + g + b;
  return s > 0 && r / s >= 0.8;
}

/** Keep the hue family, drop below the saturated-red ratio (255,0,0 → 255,77,77: ratio 0.62). */
export function safeFlashColor(r, g, b) {
  if (!isSaturatedRed(r, g, b)) return [r, g, b];
  const k = Math.max(g, b, Math.ceil(r * 0.3));
  return [r, Math.max(g, k), Math.max(b, k)];
}

export function prefersReducedMotion() {
  try { return !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  catch (e) { return false; }
}

/**
 * Patch scene.cameras.main so flash() and shake() go through the safety rules.
 * registry: Phaser registry (reads 'reducedMotion' on every call, so the setting is live).
 * Returns the stats object (also at scene.safetyFX) for tests and debugging.
 */
export function installCameraSafety(scene, registry, { limiter = new FlashLimiter() } = {}) {
  const cam = scene && scene.cameras && scene.cameras.main;
  if (!cam) return null;
  if (cam.__safetyFX) return cam.__safetyFX;
  const stats = { flashesShown: 0, flashesDropped: 0, flashesRecoloured: 0, shakesShown: 0, shakesSkipped: 0, limiter };
  const rawFlash = cam.flash.bind(cam);
  const rawShake = cam.shake.bind(cam);
  const reduced = () => !!(registry && registry.get('reducedMotion'));
  cam.flash = function (duration, red = 255, green = 255, blue = 255, force, callback, context) {
    if (reduced() || !limiter.allow()) { stats.flashesDropped++; return cam; }
    const [r, g, b] = safeFlashColor(red, green, blue);
    if (r !== red || g !== green || b !== blue) stats.flashesRecoloured++;
    stats.flashesShown++;
    return rawFlash(duration, r, g, b, force, callback, context);
  };
  cam.shake = function (duration, intensity, force, callback, context) {
    if (reduced()) { stats.shakesSkipped++; return cam; }
    stats.shakesShown++;
    return rawShake(duration, intensity, force, callback, context);
  };
  cam.__safetyFX = stats;
  scene.safetyFX = stats;
  return stats;
}
