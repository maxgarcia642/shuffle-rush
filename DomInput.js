/**
 * DomInput (v2.2) — a real <input> positioned over the Phaser canvas (game coordinates),
 * used by the search boxes. A DOM input gives the phone keyboard, paste, IME and
 * accessibility for free, which a Phaser text-entry imitation does not.
 *  - Positioned with position:fixed from ScaleManager.canvasBounds/displayScale, re-placed on resize.
 *  - While it has focus, Phaser's keyboard is disabled and its global key capture is
 *    switched off, and key + pointer events stop at the input, so typing never fires game hits
 *    and clicking the box never clicks the game object under it.
 *  - Removed automatically when the scene shuts down (scenes restart often).
 */
export function createOverlayInput(scene, { x, y, width, height = 34, placeholder = 'Search…', onInput, debounceMs = 120, accent = '#9d00ff' } = {}) {
  const el = document.createElement('input');
  el.type = 'search';
  el.placeholder = placeholder;
  el.autocomplete = 'off';
  el.spellcheck = false;
  el.setAttribute('aria-label', placeholder);
  el.dataset.srSearch = '1';
  Object.assign(el.style, {
    position: 'fixed', zIndex: '1000', boxSizing: 'border-box', padding: '2px 12px', margin: '0',
    border: `2px solid ${accent}`, borderRadius: '999px', background: 'rgba(8,8,20,0.92)', color: '#ffffff',
    fontFamily: 'Arial, sans-serif', outline: 'none'
  });
  document.body.appendChild(el);

  const place = () => {
    const sm = scene.scale;
    if (!sm || !sm.canvasBounds) return;
    const b = sm.canvasBounds, sx = 1 / sm.displayScale.x, sy = 1 / sm.displayScale.y;
    el.style.left = Math.round(b.x + (x - width / 2) * sx) + 'px';
    el.style.top = Math.round(b.y + (y - height / 2) * sy) + 'px';
    el.style.width = Math.round(width * sx) + 'px';
    el.style.height = Math.round(height * sy) + 'px';
    el.style.fontSize = Math.max(12, Math.round(16 * sy)) + 'px';
  };
  place();
  scene.scale.on('resize', place);

  const kb = scene.input && scene.input.keyboard;
  const onFocus = () => { if (kb) { kb.enabled = false; kb.disableGlobalCapture(); } };
  const onBlur = () => { if (kb) { kb.enabled = true; kb.enableGlobalCapture(); } };
  el.addEventListener('focus', onFocus);
  el.addEventListener('blur', onBlur);
  el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' || e.key === 'Enter') el.blur(); });
  el.addEventListener('keyup', (e) => e.stopPropagation());
  // Phaser also listens for mouse/touch on window (to track presses outside the canvas) and would
  // hit-test them against the game objects underneath the box — e.g. the playlist backdrop, whose
  // pointerdown closes the overlay. Stop pointer events at the box so they never reach the game.
  ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'wheel']
    .forEach(type => el.addEventListener(type, (e) => e.stopPropagation(), { passive: true }));
  let timer = null;
  el.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (onInput) onInput(el.value); }, debounceMs);
  });

  let destroyed = false;
  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    clearTimeout(timer);
    scene.scale.off('resize', place);
    if (document.activeElement === el) el.blur();
    onBlur();
    el.remove();
  };
  scene.events.once('shutdown', destroy);
  return { el, destroy, place, get value() { return el.value; } };
}
