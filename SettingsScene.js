import Phaser from 'phaser';
import ThemeManager, { THEMES } from './ThemeManager.js';
import Calibration from './Calibration.js';
import MediaLibrary from './MediaLibrary.js';
import { validateFile, prepareVideo } from './MediaPipeline.js';
import Backdrop, { BACKDROP_STYLES } from './Backdrop.js';
import GlassUI from './GlassUI.js';
import Leaderboard from './LeaderboardService.js';

/**
 * SettingsScene (v2.2) — Frutiger-gloss settings on GlassUI, over a live themed
 * Backdrop so every theme/backdrop change previews instantly.
 * Page 1 (v2.1, unchanged): THEME · BACKDROP · JUICE FX · PARTICLES · TIMING · NO-FAIL ·
 *   MUSIC VOL · SFX VOL · LATENCY (tap-calibration) · VIDEO BG · VIDEO SOUND · VIDEO GUEST,
 *   plus VIDEO upload (MP4/WEBM, iOS-safe input) and BACK.
 * Page 2 (v2.2, "MORE ▶"; CHARTS v2.3): MOTION (reduced-motion safety) · GHOST RACE · VIDEO IN USE ·
 *   STORAGE (persistence status + "keep my uploads") · ONLINE BOARD status, plus the
 *   VIDEO GALLERY (thumbnail · use · delete) and the LEADERBOARD view.
 */
const GHOST_MODES = ['off', 'local', 'world'];
const CHART_MODES = ['off', 'play', 'record'];
const shorten = (s, n = 18) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const mb = (bytes) => (bytes / 1048576).toFixed(bytes > 104857600 ? 0 : 1) + ' MB';

export default class SettingsScene extends Phaser.Scene {
  constructor() { super({ key: 'SettingsScene' }); }

  preload() {
    if (!this.cache.audio.exists('menu-click')) {
      this.load.audio('menu-click', encodeURI('assets/menu-click-by-leszek_szary-of-freesound_community.mp3'));
    }
  }

  create(data) {
    ThemeManager.init(this.registry);
    this._rows = [];
    this._page = (data && data.page) || 1;
    this._overlay = null;
    this._storage = null;
    this._calibrating = false; this._calText = null;     // the scene object is reused between visits
    this._build();
    this._offStatus = Leaderboard.onStatus(() => { if (this.sys.isActive()) this._refresh(); });
    this._refreshStorage();
    this.events.once('shutdown', () => { this._removeInput(); this.backdrop?.destroy(); this._offStatus?.(); this._closeOverlay(); });
  }

  /** Full rebuild — called on create, page change and whenever theme/backdrop changes (live preview). */
  _build() {
    this.tweens.killAll();
    this._overlay = null;
    this.children.removeAll(true);
    this.backdrop?.destroy();
    const { width, height } = this.scale;
    const t = ThemeManager.current;
    this.add.rectangle(width / 2, height / 2, width, height, 0x000000).setDepth(-100);
    this.backdrop = Backdrop.create(this, this.registry.get('backdropStyle'));

    this.add.text(width / 2, 44, this._page === 1 ? 'SETTINGS' : 'SETTINGS · MORE', {
      fontSize: '46px', fontFamily: 'Impact, Arial Black, sans-serif', color: '#ffffff',
      stroke: '#' + t.glow.toString(16).padStart(6, '0'), strokeThickness: 5
    }).setOrigin(0.5).setDepth(5);
    this._pageBtn = GlassUI.button(this, width - 112, 44, 180, 40, this._page === 1 ? 'MORE ▶' : '◀ BASICS', {
      fontSize: '17px', color: t.glow, onClick: () => { this._page = this._page === 1 ? 2 : 1; this._build(); }
    }).setDepth(6);

    GlassUI.panel(this, width / 2, 392, 760, 560, { alpha: 0.5 }).setDepth(1);

    const defs = this._page === 1 ? this._defsPage1() : this._defsPage2();
    let y = 132;
    const gap = this._page === 1 ? 44 : 56;
    this._rows = defs.map(([label, getter, action]) => {
      this.add.text(width / 2 - 330, y, label, {
        fontSize: '21px', fontFamily: 'Arial Black, sans-serif', color: '#ffffff', stroke: '#000000', strokeThickness: 3
      }).setOrigin(0, 0.5).setDepth(5);
      const pill = GlassUI.button(this, width / 2 + 120, y, 230, 36, getter(), {
        fontSize: '18px', color: t.beam, onClick: () => { action(1); this._refresh(); }
      }).setDepth(5);
      GlassUI.arrow(this, width / 2 - 30, y, '◀', () => { action(-1); this._refresh(); }, { radius: 16 }).setDepth(5);
      GlassUI.arrow(this, width / 2 + 270, y, '▶', () => { action(1); this._refresh(); }, { radius: 16 }).setDepth(5);
      y += gap;
      return { pill, getter, label };
    });

    if (this._page === 1) {
      GlassUI.button(this, width / 2 - 150, 686, 280, 46, '⬆ UPLOAD VIDEO', {
        color: t.glow, onClick: () => this._pickVideo()
      }).setDepth(5);
    } else {
      GlassUI.button(this, width / 2 - 300, 686, 250, 46, '🎬 VIDEO GALLERY', {
        color: t.glow, onClick: () => this._openGallery()
      }).setDepth(5);
      GlassUI.button(this, width / 2, 686, 250, 46, '🏆 LEADERBOARD', {
        color: t.neon[2] || t.glow, onClick: () => this._openBoard()
      }).setDepth(5);
    }
    GlassUI.button(this, this._page === 1 ? width / 2 + 150 : width / 2 + 300, 686, this._page === 1 ? 280 : 250, 46, '◀ BACK TO MENU', {
      color: t.neon[1] || t.beam, onClick: () => this.scene.start('MenuScene')
    }).setDepth(5);
    this._videoStatus = this.add.text(width / 2, 736, '', {
      fontSize: this._page === 1 ? '16px' : '14px', color: '#dddddd', stroke: '#000000', strokeThickness: 2,
      align: 'center', wordWrap: { width: 940 }
    }).setOrigin(0.5).setDepth(5);
    if (this._page === 1) this._refreshVideoStatus(); else this._refreshTip();
    this.cameras.main.fadeIn(300, 0, 0, 0);
  }

  _defsPage1() {
    const r = this.registry;
    return [
      ['THEME', () => ThemeManager.current.label, (d) => this._cycleTheme(d)],
      ['BACKDROP', () => String(r.get('backdropStyle') || 'aurora').toUpperCase(), (d) => this._cycleList('backdropStyle', BACKDROP_STYLES, d, true)],
      ['JUICE FX', () => (r.get('juiceOn') !== false ? 'ON' : 'OFF'), () => this._toggle('juiceOn')],
      ['PARTICLES', () => ({ 0: 'OFF', 0.5: 'LOW', 1: 'FULL', 1.5: 'MAX' })[Number(r.get('particleDensity'))] || 'FULL', (d) => this._cycleList('particleDensity', [0, 0.5, 1, 1.5], d)],
      ['TIMING', () => String(r.get('timingMode') || 'normal').toUpperCase(), (d) => this._cycleList('timingMode', ['relaxed', 'normal', 'strict'], d)],
      ['NO-FAIL', () => (r.get('noFail') ? 'ON' : 'OFF'), () => this._toggle('noFail')],
      ['MUSIC VOL', () => Math.round((r.get('musicVol') ?? 0.4) * 100) + '%', (d) => this._cycleList('musicVol', [0, 0.2, 0.4, 0.6, 0.8, 1], d)],
      ['SFX VOL', () => Math.round((r.get('sfxVol') ?? 0.5) * 100) + '%', (d) => this._cycleList('sfxVol', [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1], d)],
      ['LATENCY', () => (this._calText || ((r.get('latencyOffsetMs') || 0) + ' ms')), () => this._runCalibration()],
      ['VIDEO BG', () => (r.get('videoBgEnabled') ? 'ON' : 'OFF'), () => this._toggle('videoBgEnabled')],
      ['VIDEO SOUND', () => (r.get('videoBgSound') ? 'ON' : 'OFF'), () => this._toggle('videoBgSound')],
      ['VIDEO GUEST', () => (r.get('videoOpponentEnabled') ? 'ON' : 'OFF'), () => this._toggle('videoOpponentEnabled')]
    ];
  }

  _defsPage2() {
    const r = this.registry;
    return [
      ['MOTION', () => (r.get('reducedMotion') ? 'REDUCED' : 'FULL'), () => this._toggle('reducedMotion')],
      ['GHOST RACE', () => this._ghostLabel(), (d) => this._cycleList('ghostMode', GHOST_MODES, d)],
      ['VIDEO IN USE', () => this._videoLabel(), (d) => this._cycleVideo(d)],
      ['STORAGE', () => this._storageLabel(), () => this._keepUploads()],
      ['ONLINE BOARD', () => this._boardLabel(), () => { Leaderboard.flushPending().then(() => this._refresh()); }],
      ['CHARTS', () => ({ off: 'OFF (RANDOM)', play: 'PLAY SAVED', record: 'RECORD' })[r.get('chartMode') || 'off'] || 'OFF (RANDOM)', (d) => this._cycleList('chartMode', CHART_MODES, d)]
    ];
  }

  _refresh() {
    this._rows.forEach(({ pill, getter }) => pill.setLabel(getter()));
    if (this._page === 2) this._refreshTip();
  }

  // ── page 2 labels ───────────────────────────────────────────────────────────
  _ghostLabel() {
    const m = this.registry.get('ghostMode') || 'local';
    if (m === 'off') return 'OFF';
    if (m === 'local') return 'BEST RUN';
    return Leaderboard.isRemoteConfigured ? 'WORLD #1' : 'WORLD (NOT SET UP)';
  }
  _videoLabel() {
    const vids = this.registry.get('customVideos') || [];
    if (!vids.length) return 'NO VIDEOS';
    const picked = vids.find(v => v.key === this.registry.get('selectedVideoKey'));
    return picked ? shorten(picked.name) : 'LATEST: ' + shorten(vids[vids.length - 1].name, 10);
  }
  _storageLabel() {
    const s = this._storage;
    if (!s) return 'CHECKING…';
    if (!s.supported) return 'UNKNOWN';
    return (s.persisted ? 'PROTECTED' : 'MAY BE CLEARED') + (s.usage ? ' · ' + mb(s.usage) : '');
  }
  _boardLabel() {
    if (!Leaderboard.isRemoteConfigured) return 'LOCAL ONLY';
    return { connecting: 'CONNECTING…', online: 'ONLINE ✓', offline: 'OFFLINE', disabled: 'COMING SOON' }[Leaderboard.status] || 'LOCAL ONLY';
  }
  _refreshTip() {
    if (!this._videoStatus) return;
    const s = this._storage;
    let tip = 'REDUCED MOTION turns off screen shake and flashes. Flashes are always capped at 3 per second.';
    if (s && s.ios && !s.standalone) {
      tip = 'iPhone/iPad: Safari can clear uploads after 7 days without a visit. Share → Add to Home Screen keeps them — the Home Screen app has its own storage, so add your uploads there.';
    } else if (s && s.supported && !s.persisted) {
      tip = 'Tap STORAGE to ask the browser to keep your uploads. Until then it may clear them when space runs low.';
    }
    const cm = this.registry.get('chartMode') || 'off';
    if (cm === 'record') tip = 'CHARTS · RECORD: start a run and tap along — each song you finish (or leave) is saved as its chart. No score while recording.';
    else if (cm === 'play') tip = 'CHARTS · PLAY: songs with a saved chart use it instead of random notes and loop until the run ends. Chart scores stay on this device.';
    this._videoStatus.setText(tip);
  }

  async _refreshStorage() {
    this._storage = await MediaLibrary.storageStatus();
    if (this.sys.isActive()) this._refresh();
  }
  async _keepUploads() {
    // a click is a user gesture — Firefox shows its permission prompt here
    const ok = await MediaLibrary.requestPersist();
    await this._refreshStorage();
    if (this._videoStatus && this._page === 2) {
      this._videoStatus.setText(ok ? '✓ The browser agreed to keep your uploads.' : ok === false
        ? 'The browser said no for now (it decides from how often you play). Your uploads are still saved.'
        : 'This browser has no storage-persistence option.');
    }
  }
  _cycleVideo(dir) {
    const vids = this.registry.get('customVideos') || [];
    const keys = [null, ...vids.map(v => v.key)];
    let i = keys.indexOf(this.registry.get('selectedVideoKey') ?? null); if (i < 0) i = 0;
    this.registry.set('selectedVideoKey', keys[(i + (dir || 1) + keys.length) % keys.length]);
  }

  // ── overlays: video gallery + leaderboard ────────────────────────────────────
  _openOverlay(title) {
    this._closeOverlay();
    const { width, height } = this.scale;
    const items = [];
    const dim = this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.72).setDepth(50).setInteractive();
    items.push(dim, GlassUI.panel(this, width / 2, 392, 820, 600, { alpha: 0.85 }).setDepth(51));
    items.push(this.add.text(width / 2, 120, title, {
      fontSize: '34px', fontFamily: 'Impact, Arial Black, sans-serif', color: '#ffffff', stroke: '#000000', strokeThickness: 5
    }).setOrigin(0.5).setDepth(52));
    items.push(GlassUI.button(this, width / 2, 664, 220, 44, '✕ CLOSE', { color: ThemeManager.current.beam, onClick: () => this._closeOverlay() }).setDepth(53));
    this._overlay = items;
    return items;
  }
  _closeOverlay() {
    if (this._overlay) { this._overlay.forEach(o => { try { o.destroy(); } catch (e) { /* already gone */ } }); }
    this._overlay = null;
  }

  _openGallery(page = 0) {
    const items = this._openOverlay('VIDEO GALLERY');
    this._galleryPage = page;
    const { width } = this.scale;
    const vids = this.registry.get('customVideos') || [];
    if (!vids.length) {
      items.push(this.add.text(width / 2, 380, 'No videos yet.\nUse ⬆ UPLOAD VIDEO on the first settings page.', {
        fontSize: '22px', color: '#ffffff', align: 'center', stroke: '#000000', strokeThickness: 3
      }).setOrigin(0.5).setDepth(52));
      return;
    }
    const per = 5, pages = Math.ceil(vids.length / per);
    const slice = vids.slice(page * per, page * per + per);
    const picked = this.registry.get('selectedVideoKey');
    const inUse = (vids.find(v => v.key === picked) || vids[vids.length - 1]).key;
    slice.forEach((v, i) => {
      const y = 186 + i * 88;
      items.push(this.add.rectangle(width / 2 - 300, y, 112, 70, 0x111122).setStrokeStyle(2, 0xffffff, 0.4).setDepth(52));
      const thumbKey = 'vthumb-' + v.key;
      const placeThumb = () => {
        if (this._overlay !== items || !this.textures.exists(thumbKey)) return;   // gallery re-opened or closed meanwhile
        const img = this.add.image(width / 2 - 300, y, thumbKey).setDepth(53);
        img.setScale(Math.min(108 / img.width, 66 / img.height));
        items.push(img);
      };
      if (this.textures.exists(thumbKey)) placeThumb(); else this._makeThumb(v.key).then(ok => { if (ok) placeThumb(); });
      const mark = v.key === inUse ? '  ✓ IN USE' : '';
      items.push(this.add.text(width / 2 - 228, y - 14, shorten(v.name, 26) + mark, {
        fontSize: '19px', fontFamily: 'Arial Black, sans-serif', color: v.key === inUse ? '#9dffb0' : '#ffffff', stroke: '#000000', strokeThickness: 3
      }).setOrigin(0, 0.5).setDepth(52));
      items.push(this.add.text(width / 2 - 228, y + 16, `${v.duration || '?'} s · ${v.w || '?'}×${v.h || '?'}`, {
        fontSize: '15px', color: '#cccccc'
      }).setOrigin(0, 0.5).setDepth(52));
      items.push(GlassUI.button(this, width / 2 + 200, y, 120, 38, 'USE', {
        fontSize: '16px', color: ThemeManager.current.glow,
        onClick: () => { this.registry.set('selectedVideoKey', v.key); this._openGallery(this._galleryPage); }
      }).setDepth(53));
      let del = null;                                         // two taps: DELETE → SURE? → gone
      del = GlassUI.button(this, width / 2 + 330, y, 120, 38, 'DELETE', {
        fontSize: '16px', color: 0xff5566, onClick: () => {
          if (this._confirmDelete === v.key) { this._confirmDelete = null; this._deleteVideo(v.key); return; }
          this._confirmDelete = v.key; del.setLabel('SURE?');
          this.time.delayedCall(2500, () => { if (this._confirmDelete === v.key) { this._confirmDelete = null; if (del.active) del.setLabel('DELETE'); } });
        }
      }).setDepth(53);
      items.push(del);
    });
    if (pages > 1) {
      items.push(this.add.text(width / 2, 620, `page ${page + 1} / ${pages}`, { fontSize: '16px', color: '#dddddd' }).setOrigin(0.5).setDepth(52));
      items.push(GlassUI.arrow(this, width / 2 - 110, 620, '◀', () => this._openGallery((page - 1 + pages) % pages), { radius: 16 }).setDepth(53));
      items.push(GlassUI.arrow(this, width / 2 + 110, 620, '▶', () => this._openGallery((page + 1) % pages), { radius: 16 }).setDepth(53));
    }
  }

  /** One frame from the stored video → small canvas texture. Revokes its object URL either way. */
  async _makeThumb(key) {
    const blob = await MediaLibrary.getBlob('video:' + key);
    if (!blob) return false;
    const url = URL.createObjectURL(blob);
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    try {
      await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('decode')); setTimeout(() => rej(new Error('timeout')), 6000); });
      const target = Math.min(0.5, (v.duration || 1) / 2);
      if (target > 0.01) await new Promise((res) => { v.onseeked = res; v.currentTime = target; setTimeout(res, 1500); });
      const c = document.createElement('canvas');
      const s = Math.min(160 / (v.videoWidth || 160), 100 / (v.videoHeight || 100));
      c.width = Math.max(1, Math.round((v.videoWidth || 160) * s)); c.height = Math.max(1, Math.round((v.videoHeight || 100) * s));
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      if (!this.sys || !this.textures) return false;
      if (this.textures.exists('vthumb-' + key)) this.textures.remove('vthumb-' + key);
      this.textures.addCanvas('vthumb-' + key, c);
      return true;
    } catch (e) {
      return false;
    } finally {
      v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url);
    }
  }

  async _deleteVideo(key) {
    const list = (this.registry.get('customVideos') || []).filter(v => v.key !== key);
    this.registry.set('customVideos', list);                  // main.js persists the list
    if (this.registry.get('selectedVideoKey') === key) this.registry.set('selectedVideoKey', null);
    await MediaLibrary.deleteBlob('video:' + key);
    if (this.textures.exists('vthumb-' + key)) this.textures.remove('vthumb-' + key);
    const pages = Math.max(1, Math.ceil(list.length / 5));
    this._openGallery(Math.min(this._galleryPage || 0, pages - 1));
    this._refresh();
  }

  async _openBoard() {
    const items = this._openOverlay('LEADERBOARD · ENDLESS');
    const { width } = this.scale;
    const col = (x, rows, heading) => {
      items.push(this.add.text(x, 172, heading, { fontSize: '20px', fontFamily: 'Arial Black, sans-serif', color: '#ffe27a', stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5).setDepth(52));
      const lines = rows.length ? rows.map(r => `${String(r.rank).padStart(2)}. ${shorten(r.name, 12).padEnd(12)} ${String(r.score).padStart(8)}`).join('\n') : '— no runs yet —';
      const tx = this.add.text(x, 200, lines, { fontSize: '18px', fontFamily: 'Courier New, monospace', color: '#ffffff', stroke: '#000000', strokeThickness: 3, lineSpacing: 8 }).setOrigin(0.5, 0).setDepth(52);
      items.push(tx);
      return tx;
    };
    const local = await Leaderboard.top10('endless');
    if (this._overlay !== items) return;                       // closed meanwhile
    col(Leaderboard.isRemoteConfigured ? width / 2 - 200 : width / 2, local, 'THIS DEVICE');
    if (Leaderboard.isRemoteConfigured) {
      const pending = col(width / 2 + 200, [], 'WORLD');
      pending.setText('loading…');
      const world = await Leaderboard.top10('endless', { source: 'remote' });
      if (this._overlay !== items) return;
      pending.setText(world.length ? world.map(r => `${String(r.rank).padStart(2)}. ${shorten(r.name, 12).padEnd(12)} ${String(r.score).padStart(8)}`).join('\n')
        : (Leaderboard.status === 'online' ? '— no runs yet —' : 'offline — showing this device only'));
    }
  }

  // ── actions ───────────────────────────────────────────────────────────────
  _cycleTheme(dir) {
    const ids = ThemeManager.ids();
    const idx = (ids.indexOf(ThemeManager.currentId) + dir + ids.length) % ids.length;
    ThemeManager.set(ids[idx], this.registry);
    this._build();                                     // live preview: full re-skin
  }
  _cycleList(key, list, dir, rebuild = false) {
    const cur = this.registry.get(key);
    let idx = list.indexOf(cur); if (idx < 0) idx = list.indexOf(key === 'particleDensity' ? 1 : list[0]);
    this.registry.set(key, list[(idx + (dir || 1) + list.length) % list.length]);
    if (rebuild) this._build();
  }
  _toggle(key) { this.registry.set(key, !this.registry.get(key)); }

  _runCalibration() {
    if (this._calibrating) return;                       // the taps of a running calibration also land on this row
    this._calibrating = true;
    this._calText = 'TAP THE CLICKS…'; this._refresh();
    const cal = new Calibration(this);
    const ok = cal.start((offset, err) => {
      this._calibrating = false;
      this._calText = err ? 'FAILED — RETRY' : null;
      this._refresh();
    });
    if (!ok) { this._calibrating = false; this._calText = 'NO AUDIO CTX'; this._refresh(); }
  }

  _pickVideo() {
    this._removeInput();
    const input = document.createElement('input');
    input.type = 'file';
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    if (!isIOS) input.accept = 'video/*';               // iOS Files-app quirk: no accept attr
    input.style.display = 'none';
    document.body.appendChild(input);
    this._fileInput = input;
    input.onchange = async () => {
      const file = input.files && input.files[0];
      this._removeInput();
      if (!file) return;
      const check = validateFile(file);
      if (!check.ok || check.kind !== 'video') { this._videoStatus.setText('✗ ' + (check.reason || 'not a video')); return; }
      this._videoStatus.setText('probing video…');
      try {
        const { blob, meta } = await prepareVideo(file);
        const key = `custom-video-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
        const stored = await MediaLibrary.putBlob('video:' + key, blob, meta);
        const list = (this.registry.get('customVideos') || []).slice();
        list.push({ key, name: file.name, duration: Math.round(meta.duration), w: meta.width, h: meta.height });
        this.registry.set('customVideos', list);
        this._videoStatus.setText(stored
          ? `✓ ${file.name} saved (${Math.round(meta.duration)}s) — turn on VIDEO BG or VIDEO GUEST`
          : `✓ ${file.name} loaded (session only — storage unavailable)`);
      } catch (e) {
        this._videoStatus.setText('✗ video failed: ' + (e.message || 'unreadable'));
      }
    };
    input.click();
  }

  _refreshVideoStatus() {
    const vids = this.registry.get('customVideos') || [];
    if (vids.length) this._videoStatus?.setText(`${vids.length} video(s) in library — latest: ${vids[vids.length - 1].name}`);
  }

  _removeInput() { if (this._fileInput) { this._fileInput.remove(); this._fileInput = null; } }
}
