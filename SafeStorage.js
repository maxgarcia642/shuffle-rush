/**
 * localStorage that never throws. Inside someone else's page (itch.io, Rosebud) a browser that blocks
 * third-party storage throws on the first touch, and that used to stop the menu and the first hit.
 * Blocked or full just means that nothing is remembered.
 */
export const store = {
  get(key, fallback = null) {
    try { const v = localStorage.getItem(key); return v === null ? fallback : v; } catch (e) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, String(value)); return true; } catch (e) { return false; }
  },
  remove(key) { try { localStorage.removeItem(key); } catch (e) { /* blocked */ } },
  /** A whole number, 0 when it is missing or damaged. */
  int(key) { const n = parseInt(this.get(key, '0'), 10); return Number.isFinite(n) ? n : 0; },
  /** Parsed JSON, or the fallback when it is missing, damaged, or not of the fallback's kind. */
  json(key, fallback) {
    try {
      const v = JSON.parse(this.get(key, 'null'));
      return v === null || Array.isArray(v) !== Array.isArray(fallback) ? fallback : v;
    } catch (e) { return fallback; }
  }
};
