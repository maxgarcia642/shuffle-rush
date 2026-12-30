import Phaser from 'phaser';
import MenuScene from './MenuScene.js';
import GameScene from './GameScene.js';
import CreditsScene from './CreditsScene.js';
import ImageUploadScene from './ImageUploadScene.js';
import SettingsScene from './SettingsScene.js';
import TourScene from './TourScene.js';
import LZString from 'https://cdn.jsdelivr.net/npm/lz-string@1.5.0/+esm';
import MediaLibrary, { base64ToBlob } from './MediaLibrary.js';
import ThemeManager from './ThemeManager.js';
import Leaderboard from './LeaderboardService.js';
import { SUPABASE_CONFIG } from './LeaderboardConfig.js';
import { adoptOldBoards, chartKvKey, storeChart, validateChart, CHART_INDEX_KEY } from './Charts.js';
import { prefersReducedMotion } from './SafetyFX.js';
import { turnHint } from './TouchPads.js';

/**
 * SHUFFLE RUSH v2 boot.
 * WHAT CHANGED (and what deliberately didn't):
 * - The Phaser REGISTRY CONTRACT is untouched — every scene still reads/writes
 *   customDancers / customTracks / customImageData / customAudioData /
 *   customAnimations / builtInAssetsEnabled / builtInMusicEnabled exactly as
 *   before. Zero scene-side persistence changes required.
 * - PERSISTENCE moved from localStorage (5–10MB quota → the "lost on refresh"
 *   bug) to IndexedDB via MediaLibrary. Legacy localStorage data migrates
 *   once, automatically. localStorage keeps only small metadata as a cache.
 * - New registry keys: customVideos, videoBgEnabled, videoBgSound,
 *   videoOpponentEnabled, themeId, juiceOn, particleDensity, latencyOffsetMs,
 *   musicVol, sfxVol — persisted through the same bridge.
 * - Boot is async (top-level await, valid in this ESM/import-map build): IDB
 *   opens and hydrates BEFORE Phaser boots, so preBoot stays synchronous.
 */

// Legacy storage helper — retained as the MIGRATION SOURCE and small-metadata
// cache. Big payloads no longer go through here (that was the quota bug).
window.ShuffleRushStorage = {
    _failedKeys: new Set(),
    set(key, value) {
        if (this._failedKeys.has(key)) return false;
        try {
            const stringValue = JSON.stringify(value);
            if (stringValue.length > 100000) {
                const compressed = LZString.compressToUTF16(stringValue);
                localStorage.setItem(key + '_lz', compressed);
                localStorage.removeItem(key);
            } else {
                localStorage.setItem(key, stringValue);
                localStorage.removeItem(key + '_lz');
            }
            return true;
        } catch (e) {
            if (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
                console.warn(`⚠️ Storage quota exceeded for ${key} - continuing without localStorage cache`);
                this._failedKeys.add(key);
                return false;
            }
            console.error(`Failed to save ${key}:`, e.message || e);
            this._failedKeys.add(key);
            return false;
        }
    },
    get(key) {
        try {
            const compressed = localStorage.getItem(key + '_lz');
            if (compressed) return JSON.parse(LZString.decompressFromUTF16(compressed));
            const uncompressed = localStorage.getItem(key);
            return uncompressed ? JSON.parse(uncompressed) : null;
        } catch (e) {
            console.error(`Storage Retrieval Error [${key}]:`, e);
            return null;
        }
    }
};
const Storage = window.ShuffleRushStorage;

// ── Async hydrate BEFORE Phaser boots ────────────────────────────────────────
console.log('=== SHUFFLE RUSH v2: Opening MediaLibrary (IndexedDB) ===');
await MediaLibrary.open();
await MediaLibrary.migrateFromLocalStorage(Storage);
// v2.2: local-first leaderboard; the online adapter connects in the background only if configured.
Leaderboard.init({ kv: MediaLibrary, config: SUPABASE_CONFIG });
adoptOldBoards(MediaLibrary).catch(e => console.warn('charts: the runs of v2.3 were not taken over', e));

async function hydrate() {
    const boot = {};
    // Small metadata: IDB kv first, legacy localStorage fallback.
    boot.customTracks = (await MediaLibrary.getKV('shuffleRushCustomTracks'))
        || Storage.get('shuffleRushCustomTracks') || [];
    boot.customDancers = (await MediaLibrary.getKV('shuffleRushCustomDancers'))
        || Storage.get('shuffleRushCustomDancers') || [];
    boot.customAnimations = (await MediaLibrary.getKV('customAnimations'))
        || Storage.get('shuffleRushCustomAnimations') || {};
    boot.customVideos = ((await MediaLibrary.getKV('customVideos')) || []).filter(v => v && !v.onlyHere);   // those are gone
    // Big payloads: rebuild the base64 maps scenes expect, from stored blobs.
    const blobKeys = await MediaLibrary.listBlobKeys();
    const audioKeys = blobKeys.filter(k => String(k).startsWith('audio:')).map(k => String(k).slice(6));
    const imageKeys = blobKeys.filter(k => String(k).startsWith('image:')).map(k => String(k).slice(6));
    boot.customAudioData = await MediaLibrary.readBase64Map('audio:', audioKeys);
    boot.customImageData = await MediaLibrary.readBase64Map('image:', imageKeys);
    // Legacy fallback if IDB was empty but localStorage still has data.
    if (!Object.keys(boot.customAudioData).length) {
        boot.customAudioData = Storage.get('shuffleRushCustomAudioData') || {};
    }
    if (!Object.keys(boot.customImageData).length) {
        boot.customImageData = Storage.get('shuffleRushCustomImageData') || {};
    }
    // Flags + settings.
    const b1 = await MediaLibrary.getKV('builtInAssetsEnabled');
    boot.builtInAssetsEnabled = b1 !== null ? b1 : (Storage.get('shuffleRushBuiltInAssetsEnabled') ?? true);
    const b2 = await MediaLibrary.getKV('builtInMusicEnabled');
    boot.builtInMusicEnabled = b2 !== null ? b2 : (Storage.get('shuffleRushBuiltInMusicEnabled') ?? true);
    boot.settings = (await MediaLibrary.getKV('settings')) || {};
    return boot;
}
const BOOT = await hydrate();
console.log(`✓ Hydrated: ${BOOT.customTracks.length} tracks, ${BOOT.customDancers.length} dancers, ` +
    `${Object.keys(BOOT.customAudioData).length} audio blobs, ${Object.keys(BOOT.customImageData).length} image blobs, ` +
    `${BOOT.customVideos.length} videos`);

const SETTINGS_DEFAULTS = {
    themeId: 'neonRush', juiceOn: true, particleDensity: 1, latencyOffsetMs: 0,
    musicVol: 0.4, sfxVol: 0.5, videoBgEnabled: false, videoBgSound: false, videoOpponentEnabled: false,
    timingMode: 'normal', noFail: false, backdropStyle: 'aurora',
    // v2.2 — reducedMotion follows the OS setting until the player changes it; ghostMode:
    // 'off' | 'local' (race your best run) | 'world' (race the online #1); selectedVideoKey:
    // the video the game uses (null = the latest upload).
    reducedMotion: prefersReducedMotion(), ghostMode: 'local', selectedVideoKey: null,
    // v2.3 — chartMode: 'off' (random markers) | 'play' (saved charts) | 'record' (tap along to make one)
    chartMode: 'off',
    // v2.4 — who dances: a picture's key, 'video:<key>', or null = everybody takes turns
    playAs: null, playAgainst: null
};

const config = {
  type: Phaser.AUTO,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    parent: 'phaser-game-container',
    width: 1024,
    height: 768
  },
  physics: {
    default: 'arcade',
    arcade: { gravity: { y: 0 }, debug: false }
  },
  scene: [MenuScene, GameScene, CreditsScene, ImageUploadScene, SettingsScene, TourScene],
  callbacks: {
    preBoot: (game) => {
      console.log('=== SHUFFLE RUSH v2: Seeding registry ===');
      game.registry.set('customDancers', BOOT.customDancers);
      game.registry.set('customTracks', BOOT.customTracks);
      game.registry.set('customImageData', BOOT.customImageData);
      game.registry.set('customAudioData', BOOT.customAudioData);
      game.registry.set('customAnimations', BOOT.customAnimations);
      game.registry.set('customVideos', BOOT.customVideos);
      game.registry.set('builtInAssetsEnabled', BOOT.builtInAssetsEnabled);
      game.registry.set('builtInMusicEnabled', BOOT.builtInMusicEnabled);
      for (const [k, def] of Object.entries(SETTINGS_DEFAULTS)) {
        game.registry.set(k, BOOT.settings[k] !== undefined ? BOOT.settings[k] : def);
      }
      ThemeManager.init(game.registry);
      console.log('=== Registry ready (theme:', ThemeManager.currentId + ') ===');
    }
  }
};

/**
 * Phaser's loop ends for good when a single frame throws: one broken picture and the game stood still
 * until the page was reloaded. Now the error is reported once, whatever can not be drawn is taken off
 * the screen, and the next frame comes as usual.
 */
class Game extends Phaser.Game {
  step(time, delta) {
    try { super.step(time, delta); } catch (e) {
      const what = String((e && e.stack) || e);
      this._reported = this._reported || new Set();
      if (!this._reported.has(what) && this._reported.size < 50) { this._reported.add(what); console.error('A frame failed, the game goes on:', e); }
      const gone = (list) => { for (const o of list) { if (o.list) gone(o.list); const f = o.frame; if (f && (!f.source || !f.texture || !f.texture.manager)) o.setVisible(false); } };
      for (const scene of this.scene.getScenes(true)) gone(scene.children.list);
    }
  }
}
const game = new Game(config);
turnHint(game);

// ── Write-through persistence: registry → IndexedDB (+ small localStorage cache)
/** What IndexedDB holds: 'audio:<key>' or 'image:<key>' → the data URL stored there. */
const persistedBlobs = new Map((await MediaLibrary.listBlobKeys()).map(String).map(k => [k, (k.startsWith('audio:') ? BOOT.customAudioData : BOOT.customImageData)[k.slice(6)]]));

async function syncBlobMap(prefix, map, mimeFallback) {
    const wanted = new Set(Object.keys(map || {}).map(k => prefix + k));
    for (const k of Object.keys(map || {})) {
        const full = prefix + k;
        // a song uploaded again under the same name keeps its key: looked up by key alone, the old file came back after a reload
        if (persistedBlobs.get(full) !== map[k]) {
            try {
                const data = map[k], ok = await MediaLibrary.putBlob(full, base64ToBlob(data, mimeFallback));
                if (ok) { persistedBlobs.set(full, data); console.log('✓ IDB stored', full); }
            } catch (e) { console.error('IDB store failed', full, e); }
        }
    }
    for (const full of [...persistedBlobs.keys()]) {
        if (full.startsWith(prefix) && !wanted.has(full)) {
            await MediaLibrary.deleteBlob(full);
            persistedBlobs.delete(full);
            console.log('✓ IDB removed', full);
        }
    }
}

// Syncs of one kind run one after another, each reading the registry as it is when its turn comes.
// Side by side, an older snapshot could delete a blob that a newer one had just stored.
const blobSyncChains = new Map();
function queueBlobSync(prefix, registryKey, mimeFallback) {
    const next = (blobSyncChains.get(prefix) || Promise.resolve())
        .then(() => syncBlobMap(prefix, game.registry.get(registryKey), mimeFallback))
        .catch(e => console.error('blob sync failed for', prefix, e));
    blobSyncChains.set(prefix, next);
}

// Nobody waits for these writes. What became of the latest one (a promise of true: stored) is kept for the
// lists of uploads, so the Lab can ask before it says that something is saved.
const lastWrite = new Map();
/**
 * → true when this dancer is in IndexedDB as the registry has it: its picture or its GIF frames, and the list.
 * All GIFs are one record. That one may have found no room, and a small picture after it is stored all the same.
 */
game.dancerStored = async (key) => {
    await blobSyncChains.get('image:');                    // every picture write that has begun or is waiting
    const has = (list) => key in (game.registry.get(list) || {});
    if ((await lastWrite.get('customDancers')) === false || (has('customAnimations') && (await lastWrite.get('customAnimations')) === false)) return false;
    return !has('customImageData') || persistedBlobs.has('image:' + key);
};
/** → true when this song is: its file, and the list. */
game.trackStored = async (key) => {
    await blobSyncChains.get('audio:');
    return (await lastWrite.get('customTracks')) !== false && persistedBlobs.has('audio:' + key)
        && persistedBlobs.get('audio:' + key) === (game.registry.get('customAudioData') || {})[key];
};
game.registry.events.on('changedata-customDancers', (p, value) => {
    lastWrite.set('customDancers', MediaLibrary.setKV('shuffleRushCustomDancers', value));
    Storage.set('shuffleRushCustomDancers', value);
});
game.registry.events.on('changedata-customTracks', (p, value) => {
    lastWrite.set('customTracks', MediaLibrary.setKV('shuffleRushCustomTracks', value));
    Storage.set('shuffleRushCustomTracks', value);
});
game.registry.events.on('changedata-customImageData', () => queueBlobSync('image:', 'customImageData', 'image/png'));
game.registry.events.on('changedata-customAudioData', () => queueBlobSync('audio:', 'customAudioData', 'audio/mpeg'));
game.registry.events.on('changedata-customAnimations', (p, value) => {
    lastWrite.set('customAnimations', MediaLibrary.setKV('customAnimations', value));
});
game.registry.events.on('changedata-customVideos', (p, value) => {
    MediaLibrary.setKV('customVideos', value);
});
game.registry.events.on('changedata-builtInAssetsEnabled', (p, value) => {
    MediaLibrary.setKV('builtInAssetsEnabled', value);
    Storage.set('shuffleRushBuiltInAssetsEnabled', value);
});
game.registry.events.on('changedata-builtInMusicEnabled', (p, value) => {
    MediaLibrary.setKV('builtInMusicEnabled', value);
    Storage.set('shuffleRushBuiltInMusicEnabled', value);
});
// reducedMotion follows the system until the player changes it, so it is saved only from then on. Saved along
// with any other setting, the value of that day stayed for good and a later change in the system did nothing.
let motionChosen = BOOT.settings.reducedMotion !== undefined;
game.registry.events.on('changedata-reducedMotion', () => { motionChosen = true; });   // before the writer below: listeners run in this order
// Settings bundle — one kv record, updated on any settings key change.
for (const key of Object.keys(SETTINGS_DEFAULTS)) {
    game.registry.events.on('changedata-' + key, async () => {
        const bundle = {};
        for (const k of Object.keys(SETTINGS_DEFAULTS)) bundle[k] = game.registry.get(k);
        if (!motionChosen) delete bundle.reducedMotion;
        await MediaLibrary.setKV('settings', bundle);
    });
}
// v2.3 — chart import/export from the browser console (dev tool; see Charts.js for the format):
//   await ShuffleRushCharts.list() · .get(songKey) · .download(songKey) · .import(songKey, chartJson) · .remove(songKey)
window.ShuffleRushCharts = {
    async list() { return (await MediaLibrary.getKV(CHART_INDEX_KEY, [])) || []; },
    async get(songKey) { return MediaLibrary.getKV(chartKvKey(songKey), null); },
    // import and remove → false when the browser did not store the change (they used to answer true whatever happened)
    async import(songKey, chart) {
        const v = validateChart(chart);
        if (!v.ok) throw new Error('chart rejected: ' + v.reason);
        return storeChart(MediaLibrary, songKey, chart);
    },
    async remove(songKey) { return storeChart(MediaLibrary, songKey, null); },
    async download(songKey) {
        const chart = await this.get(songKey);
        if (!chart) return false;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(chart)], { type: 'application/json' }));
        a.download = 'chart-' + songKey + '.json';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        return true;
    }
};
console.log('=== SHUFFLE RUSH v2 boot complete ===');
