import Phaser from 'phaser';
import { TourRun, Tour, STAGES } from './Tour.js';
import { showStageCard, showStageEnd } from './TourView.js';
import RhythmSystem from './RhythmSystem.js';
import { ConductorMath, inputAge } from './Conductor.js';
import Player from './Player.js';
import Enemy from './Enemy.js';
import BeatDetector, { FALLBACK_GRID, UNSURE_BELOW } from './BeatDetector.js';
import ThemeManager from './ThemeManager.js';
import Juice from './Juice.js';
import PowerupManager, { POWERUP_DEFS } from './Powerups.js';
import { PowerupBadges } from './PowerupView.js';
import MediaLibrary from './MediaLibrary.js';
import VideoActor from './VideoActor.js';
import { useStandIns } from './StandIns.js';
import { ROLES, ensureDancers, ensureSong, videoBlob } from './Uploads.js';
import Backdrop from './Backdrop.js';
import StageFX from './StageFX.js';
import { SpeedWatch, liteShow } from './Quality.js';
import Callouts from './Callouts.js';
import GlassUI from './GlassUI.js';
import TouchPads from './TouchPads.js';
import Leaderboard, { ReplayRecorder, rulesHash } from './LeaderboardService.js';
import { installCameraSafety, beatStride } from './SafetyFX.js';
import { search } from './SearchIndex.js';
import { createOverlayInput } from './DomInput.js';
import { store } from './SafeStorage.js';
import TapTempo, { gridKvKey } from './TapTempo.js';
import { ChartRecorder, ChartSpawner, chartBoard, chartKvKey, storeChart, validateChart, CHART_INDEX_KEY, CHART_LIMITS } from './Charts.js';
import { RaceRun } from './RaceView.js';
/** The shortest time a note is on its way down, however fast the run gets. */
const MIN_FALL_MS = 600;
/** The songs that come with the game. A live race is about one of these: both players have them. */
export const BUILT_IN_SONGS = [
  { key: 'rave-planet', title: 'Rave Planet', artist: 'Matrika' },
  { key: 'guns-n-drive', title: 'Guns and Drive', artist: 'INPLUSMUSIC' },
  { key: 'supercell', title: 'Supercell', artist: 'Tatami' },
  { key: 'dont-stop-me', title: "Don't Stop Me", artist: 'Tatami' },
  { key: 'find-home', title: 'Find Home', artist: 'Arenas' },
  { key: 'fast-light', title: 'Fast and Light Technology', artist: 'Audio Tape' }
];
/** What stands under RECORDED! once the world's board has answered. saved: Leaderboard.submitScore's answer. */
const worldLine = (saved) => {
  if (saved?.remote === 'sent') return saved.remoteRank ? `WORLD RANK #${saved.remoteRank}` : 'ON THE WORLD BOARD';
  if (saved?.remote === 'queued') return saved.reason ? 'KEEP THIS PAGE OPEN:\nSENT LATER' : 'SENT TO THE\nWORLD LATER';      // a reason: the browser did not store the run
  return 'NOT ON THE\nWORLD BOARD';                    // a chart's own board, or a run that did not pass the score check
};

export default class GameScene extends Phaser.Scene {
  constructor() {
    super({ key: 'GameScene' });
  }
  
  
  init(data) {
    // Simplified - no stage progression yet
    // this.currentStage = data.stage || 1;
    // this.checkpoint = data.checkpoint || null;
    // this.totalDeaths = data.totalDeaths || 0;
    // v2.5: a live race comes along with one start. Phaser hands the same data over again on a restart, so it is taken out.
    const race = data?.race; if (race) data.race = null;
    this.race = race ? new RaceRun(this, race, BUILT_IN_SONGS) : null;
    // v2.6: a stage of the tour comes along the same way. Without one everything below plays the endless run.
    const stage = race ? 0 : data?.stage || 0; if (data?.stage) data.stage = null;
    this.tour = STAGES[stage - 1] ? new TourRun(stage) : null; this._stageEnded = false; this._stageKept = null;
  }

  preload() {
    this.load.image('gradient-bg', 'assets/gradientbackground.png');
    this.load.image('dancer-1', 'assets/ipod_1.png');
    this.load.image('dancer-3', 'assets/3416ffd35c26a1752542c0bc288ff84f.png');
    // dancer-5 removed
    // dancer-6 removed
    // dancer-7 removed
    this.load.image('dancer-8', 'assets/48e6419460e1089bfbbf469f66d5b857.png');
    this.load.image('dancer-9', 'assets/openart-image_5h9r7rhc_1766769844463_raw.png');
    this.load.image('dancer-11', 'assets/openart-image_cj7r3if8_1766772364490_raw.png');
    this.load.image('dancer-12', 'assets/openart-image_ec_nokeu_1766772858600_raw.png');
    this.load.image('dancer-13', 'assets/openart-image_bovz_q4e_1766769708364_raw.png');
    this.load.image('dancer-14', 'assets/openart-image_ej6hcmyk_1766773004301_raw.png');
    // dancer-15 removed
    this.load.image('dancer-16', 'assets/openart-image_l0o4fc_g_1766769308945_raw.png');
    this.load.image('dancer-17', 'assets/openart-image_fn9nwtak_1766769352930_raw.png');
    this.load.image('dancer-18', 'assets/openart-image_nhn1g02r_1766769862487_raw.png');
    this.load.image('dancer-19', 'assets/openart-image_najwctbh_1766769722191_raw.png');
    this.load.image('dancer-20', 'assets/openart-image_n16k-ofj_1766769295833_raw.png');
    // dancer-21 removed
    this.load.image('dancer-22', 'assets/openart-image_oa5ytai5_1766772352539_raw.png');
    // dancer-23 removed
    // dancer-24 removed
    this.load.image('dancer-25', 'assets/openart-image_vrprs7pd_1766769720970_raw.png');
    // dancer-26 removed
    // dancer-27 removed
    this.load.image('dancer-29', 'assets/openart-image_1_akyk0s_1766769096571_raw.png');
    this.load.image('dancer-30', 'assets/e868c390b62d4df3bb1bdd17395fe41e.png');
    this.load.image('dancer-32', 'assets/metro-girl.png');
    this.load.image('dancer-33', 'assets/openart-image_k-mxai4w_1766769199781_raw.png');
    this.load.image('dancer-34', 'assets/openart-image_s1am0xlb_1766769052493_raw.png');
    this.load.image('dancer-35', 'assets/openart-image_vrqgo9cg_1766768971563_raw.png');
    this.load.image('dancer-36', 'assets/openart-image_zazypc3u_1766768967253_raw.png');
    this.load.image('dancer-37', 'assets/1ef1da67fdd7c4342f74ffd5dcee1c4c-1.png');
    this.load.image('dancer-38', 'assets/openart-image_c28fk6gg_1766802182766_raw.png');
    this.load.image('dancer-39', 'assets/openart-image_l2s8r2yu_1766801528984_raw.png');
    this.load.image('dancer-40', 'assets/openart-image_qm4ezqai_1766803187306_raw.png');
    this.load.image('attack-burst', 'assets/hiteffectburst.png');
    this.load.image('beat-circle', 'assets/beatcircleui.png');
    
    // Load Gameplay Music - All URLs properly encoded
    this.load.audio('rave-planet', encodeURI('assets/rave-planet-by-matrika.mp3'));
    this.load.audio('guns-n-drive', encodeURI('assets/guns-and-drive-by-inplusmusic.mp3'));
    this.load.audio('supercell', encodeURI('assets/supercell-by-tatami.mp3'));
    this.load.audio('dont-stop-me', encodeURI("assets/dont-stop-me-by-tatami.mp3"));
    this.load.audio('find-home', encodeURI('assets/find-home-by-arenas.mp3'));
    this.load.audio('fast-light', encodeURI('assets/fast-and-light-technology-by-audio-tape.mp3'));
    // back-2-back is only for menu, not loaded in GameScene
    this.load.audio('menu-click', encodeURI('assets/menu-click-by-leszek_szary-of-freesound_community.mp3'));
    this.load.audio('successful-hit', encodeURI('assets/successful-hit-video-game-bonus-by-universfield.mp3'));
    this.load.audio('missed-hit', encodeURI('assets/missed-hit-babyscratch-by-nobodyyouknowof-freesound-of-freesound_community.mp3'));
    this.load.audio('healing', encodeURI('assets/healing-magic-6-by-yodguard.mp3'));
    this.load.audio('counterattack', encodeURI('assets/counterattack-game-over-arcade-by-myfox14-freesound-of-freesound_community.mp3'));
    this.load.audio('enemy-death', encodeURI('assets/enemy-death-sfx12-boss_damage1-by-data_pion.mp3'));
    this.load.audio('player-death', encodeURI('assets/player-death-game-explosion-by-soundreality.mp3'));
    this.load.audio('game-over', encodeURI('assets/game-over-by-ivan_luzan.mp3'));
    this.load.audio('severe-warning', encodeURI('assets/severe-warning-alarm-by-freesound_community.mp3'));
    useStandIns(this);
  }
  create() {
    const { width, height } = this.scale;
    // v2.2: every camera flash/shake in this scene goes through the WCAG 2.3.1 limiter
    // and the REDUCED MOTION setting (patched per scene; scenes restart often).
    installCameraSafety(this, this.registry);
    
    // Detect mobile device for difficulty adjustment
    this.isMobile = !this.sys.game.device.os.desktop;
    
    
    // Restore custom audio from localStorage
    this.restoreCustomAudio();
    
    // Track current BPM and enemy count for endless mode
    this.currentBPM = 120;           // the tempo the run asks for: the song's own, +10 per defeat and per 50 combo
    // v2.4 — see _applyTempo(): the music speeds up with the run, so the notes stay on its beat
    this.songGrid = null;            // { bpm, offset, confidence } of the song that is playing; null = not known yet
    this.songRate = 1;               // playback speed of the music
    this.subdivide = 1;              // notes per song beat: 2 = double time
    this._gridReady = true;          // false while a new song's beat is being found: notes wait for it
    this._trackToken = null;         // changes with every song; a late answer about an older song is dropped
    this.enemiesDefeated = 0;
    this._enemyRespawning = false;   // v2.3: true for the 500 ms between a defeat and the next enemy
    this._nextEnemy = null;          // who comes after that gap, and when: see _enemyArrives()
    // v2.3 charts — 'off': random markers (default) · 'play': a saved chart drives the markers ·
    // 'record': tap along to a song to make its chart. chartRun: null = looking for this song's
    // chart (no random markers meanwhile) · false = none, random markers · object = playing one.
    this.chartMode = this.race || this.tour ? 'off' : this.registry.get('chartMode') || 'off';     // no charts in a live race: both get the same notes
    this.chartRun = null;
    this._chartToken = this._ghostToken = null;      // the chart or the ghost that the run before had asked for may still come: it is not for this one
    this.chartRecorder = null;
    this.chartIndex = [];
    this.runBoard = 'endless';
    this._chartSongsUsed = new Set();
    this.events.once('shutdown', () => this._saveChartRecording());
    this.isPaused = false;
    this.highScoreCelebrated = false; // Track if we've celebrated this session
    this._bestBefore = this.tour ? 0 : store.int('shuffleRushHighScore');   // the score to beat: the best from BEFORE this run
    this.time.addEvent({ delay: 3000, loop: true, callback: () => this._saveHighScore() });

    // Ensure all sounds stop when leaving scene (fixes persistent low health alarm bug)
    this.events.once('shutdown', () => {
        this.race?.leave();
        this._saveHighScore();
        this._trackToken = null;
        this._tapTempo?.close();
        this._nameInput?.remove(); this._nameInput = null;
        this._dropTrack();
        this.warningAlarm?.destroy(); this.warningAlarm = null;
        this.sound.stopAll();
    });
    // v2.4: when the page goes out of sight (another tab, the phone's home screen, a locked screen) the
    // run pauses itself. Coming back shows the pause menu, not notes that fell while nobody looked.
    const onHidden = () => { if (document.hidden && !this.isPaused && !this.isDying && !this._tapTempo) this.togglePause(); };
    document.addEventListener('visibilitychange', onHidden);
    this.events.once('shutdown', () => document.removeEventListener('visibilitychange', onHidden));
    
    this.neonColors = [];            // the theme fills it in: ThemeManager.applyToGameScene(), below
    this.currentColorIndex = 0;

    // Black void; the show itself is StageFX, below
    this.add.rectangle(width / 2, height / 2, width, height, 0x000000).setDepth(-100);

    // Simple rhythm system - 120 BPM
    if (this.rhythmSystem) this.rhythmSystem.destroy();   // v2.1: never leave a previous conductor alive
    this.rhythmSystem = new RhythmSystem(this, 120);
    // ── v2 systems: theme, juice, powerups, video layers ──
    ThemeManager.init(this.registry);
    if (this.tour) { const own = ThemeManager.currentId; ThemeManager.currentId = this.tour.stage.theme; this.events.once('shutdown', () => { ThemeManager.currentId = own; }); }      // a stage has its own colours; the player's come back after it
    this.juice = new Juice(this);
    this.juice.startFloaters();
    this.powerups = new PowerupManager(this, {
      nowFn: () => this._runMs(),
      roll: (nth) => this.race?.on ? this.race.dice(-1 - this.enemiesDefeated, nth) : Math.random(),      // a race: the same star after the same defeat
      onApply: (id, def) => {
        this.showFeedback(`${def.label}: ${def.desc}`.toUpperCase(), def.color, true);      // v2.6: and what it does
        if (id === 'double_down') this._recordFx('D');   // v2.3: the score check needs DOUBLE DOWN moments
      }
    });
    this.badges = new PowerupBadges(this, POWERUP_DEFS);
    ThemeManager.applyToGameScene(this);
    // v2.1 accessibility + feel settings
    const { timingMode, noFail } = this._rules();
    this.timingScale = ({ relaxed: 1.3, normal: 1, strict: 0.7 })[timingMode] || 1;
    this.noFail = noFail;
    this._sfx = () => ((this.registry.get('sfxVol') ?? 0.5) / 0.5);
    this.backdrop = Backdrop.create(this, this._backdropStyle());
    this._setupVideoLayers();
    this.events.once('shutdown', () => {
      // v2.1 fix: the Conductor runs on raw setInterval/setTimeout (not Phaser timers), so it
      // MUST be destroyed here — otherwise it keeps emitting beats into a stopped scene
      // (TypeErrors) and every scene.restart() stacks another conductor (beats multiply).
      this.rhythmSystem?.destroy();
      this.juice?.destroy();
      this.backdrop?.destroy();
      this.videoBg?.destroy();
      this.videoGuest?.destroy();
      this._roleVideos?.forEach(v => v.destroy()); this._roleVideos = null;
    });
    
    this.player = this.enemy = null;                 // from the last run: this scene object is reused
    this.stage = new StageFX(this);
    this.speedWatch = liteShow(this) ? null : new SpeedWatch();
    this.callouts = new Callouts(this, width / 2, 100);

    this._cornerButtons = [];
    this.createPauseButton();
    this.createMusicToggleButton();
    
    // Low Health Warning Effect
    this.createLowHealthEffect();
    
    // Player and Enemy with fixed health
    this.player = new Player(this, width * 0.25, height * 0.52);
    this.enemy = new Enemy(this, width * 0.75, height * 0.52, this.tour ? this.tour.health(0) : 100);
    if (this.tour) { this.player._hpTo(this.tour.startHealth); this.player._colourBar(); }
    // normally the menu has loaded these already
    // recast() knows pictures only: a video that was ready first has to be put back on both dancers
    ensureDancers(this.game).then(() => { if (this.sys.isActive() && !this.isDying) { this.player?.recast(); this.enemy?.recast(); this._dressRival(true); } });
    this._startRoleVideos();
    // Simple UI
    this.scoreText = this.add.text(20, 18, 'SCORE: 0', {
      fontSize: '32px',
      fontFamily: 'Arial',
      fontStyle: 'bold',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 5
    }).setDepth(20);
    this.scoreText.setInteractive({ useHandCursor: true });
    this.scoreText.on('pointerover', () => {
        this.tweens.add({ targets: this.scoreText, scale: 1.1, duration: 150, ease: 'Back.easeOut' });
        this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
    });
    this.scoreText.on('pointerout', () => {
        this.tweens.add({ targets: this.scoreText, scale: 1, duration: 150, ease: 'Back.easeOut' });
    });
    
    const outline = { fontFamily: 'Arial', stroke: '#000000', strokeThickness: 4 };
    this.instructionsText = this.add.text(width / 2, height - 42, this.isMobile ? 'TAP the shape when the note lands in it!' : 'Press the key on the note (or tap the shape) when it lands!', { ...outline, fontSize: '22px', color: '#ffffff' });
    this.instructionsText.setOrigin(0.5).setDepth(20);
    this.instructionsText.setInteractive({ useHandCursor: true });
    this.instructionsText.on('pointerover', () => {
        this.tweens.add({ targets: this.instructionsText, scale: 1.1, duration: 150, ease: 'Back.easeOut' });
        this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
    });
    this.instructionsText.on('pointerout', () => {
        this.tweens.add({ targets: this.instructionsText, scale: 1, duration: 150, ease: 'Back.easeOut' });
    });
    
    // Enemy count display
    this.enemyCountText = this.add.text(width / 2, 60, this._defeatLine(), {
      fontSize: '24px',
      fontFamily: 'Arial',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 4
    });
    this.enemyCountText.setOrigin(0.5).setDepth(20).setY(34);
    this.enemyCountText.setInteractive({ useHandCursor: true });
    this.enemyCountText.on('pointerover', () => {
        this.tweens.add({ targets: this.enemyCountText, scale: 1.1, duration: 150, ease: 'Back.easeOut' });
        this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
    });
    this.enemyCountText.on('pointerout', () => {
        this.tweens.add({ targets: this.enemyCountText, scale: 1, duration: 150, ease: 'Back.easeOut' });
    });
    
    // Keyboard shortcuts hint
    const shortcutsHint = this.add.text(width / 2, height - 17, (this.race ? '' : '[–] next song   [;] playlist   ') + '[=] pause   [`] give up   [enter] catch a power-up', { ...outline, fontSize: '15px', color: '#cfcfe6' })
      .setOrigin(0.5).setAlpha(0.7).setDepth(20).setVisible(!this.isMobile);
    shortcutsHint.setInteractive({ useHandCursor: true });
    shortcutsHint.on('pointerover', () => {
        this.tweens.add({ targets: shortcutsHint, alpha: 1, scale: 1.05, duration: 150, ease: 'Back.easeOut' });
        this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
    });
    shortcutsHint.on('pointerout', () => {
        this.tweens.add({ targets: shortcutsHint, alpha: 0.7, scale: 1, duration: 150, ease: 'Back.easeOut' });
    });
    
    // Keyboard shortcut for playlist (; key)
    this.input.keyboard.on('keydown-SEMICOLON', () => {
      if (this.isDying || this._tapTempo || this._songIsSet()) return; // Prevent input if dying
      
      // If we are showing playlist, just hide it
      if (this.playlistDisplayVisible) {
          this.hidePlaylistDisplay();
      } else {
          // If not paused, pause first to show pause menu
          if (!this.isPaused) {
              this.togglePause();
          }
          this.showPlaylistDisplay();
      }
    });
    
    // Input
    this.input.keyboard.on('keydown', (event) => {
        // a held key repeats by itself: without this check, holding one down hit every note of a streak
        if (this.isDying || event.repeat) return;
        if (this._catchStar(event)) return;
        this.onHitInput(event);
    });
    this.input.on('pointerdown', (pointer) => {
      if (this.isDying) return;
      // Check if clicking pause button
      if (this.pauseButton && this.pauseButton.getBounds().contains(pointer.x, pointer.y)) {
        return; // Let pause button handle it
      }
      
      // Only register taps in the target zone area (bottom of screen)
      const { width, height } = this.scale;
      const targetZoneY = height * 0.85;
      const targetZoneRadius = 80; // Wider hit area for touch
      const targetZoneMinY = targetZoneY - targetZoneRadius;
      const targetZoneMaxY = targetZoneY + targetZoneRadius;
      
      // Check if tap is within vertical range of target zones
      if (pointer.y < targetZoneMinY || pointer.y > targetZoneMaxY) {
        return; // Tap outside target zone area - ignore
      }
      
      // Determine which lane was tapped based on horizontal position
      let tappedLaneIdx = -1;
      let minDistance = Infinity;
      
      this.laneConfig.forEach((lane, idx) => {
        const distance = Math.abs(pointer.x - lane.x);
        if (distance < targetZoneRadius && distance < minDistance) {
          minDistance = distance;
          tappedLaneIdx = idx;
        }
      });
      
      // If no lane was close enough, ignore the tap
      if (tappedLaneIdx === -1) {
        return;
      }
      
      // Pass the tapped lane to onHitInput for lane-specific matching
      this.onHitInput(null, tappedLaneIdx, inputAge(pointer));
    });
    
    // Keyboard shortcuts for music, pause and DEV KILL - more robust key detection
    this.input.keyboard.on('keydown', (event) => {
        if (this.isDying || event.repeat || this._tapTempo) return;
        if (event.key === '-' || event.code === 'Minus') {
            this.toggleMusicMode();
        } else if (event.code === 'Escape' && this.playlistDisplayVisible) {
            this.hidePlaylistDisplay();
        } else if (event.key === '=' || event.code === 'Equal' || event.code === 'Escape') {
            this.togglePause();
        } else if (event.key === '`' || event.key === '~' || event.code === 'Backquote') {   // not the quote key: it sits next to L and the arrows
            // INSTANT KILL (DEV)
            if (!this.isDying && !this.isPaused) {
                console.log('DEV KILL TRIGGERED');
                this.isDying = true;
                
                // Immediately empty health UI and internal value
                if (this.player) {
                    this.player.health = 0;
                    // Directly update the visual health bar width to 0
                    if (this.player.healthBar) {
                        this.player.healthBar.width = 0;
                    }
                    // Trigger the setLowHealthState via checkLowHealth or direct call
                    if (this.setLowHealthState) {
                        this.setLowHealthState(true);
                    }
                }
                
                this.playPlayerDeath();
            }
        }
    });
    // Game state - simplified
    this.score = 0;
    this.combo = 0;
    this.totalHits = 0; // Track cumulative successful hits
    this.totalMisses = 0; // Track cumulative misses
    this.feverMode = false;
    this.beatMarkers = [];
    this.beatCount = 0;
    this.lastSelectedKey = null; // Track last key for repetition
    this.streakCount = 0; // Track current streak length
    this.nextSpawnBeat = 0; // Initialize spawn tracking
    this.isDying = false; // Reset death state

    // Combo, under the score (it used to hide behind the song and pause buttons)
    this.comboText = this.add.text(20, 84, '', {
      fontSize: '40px',
      fontFamily: 'Impact, Arial',
      color: '#ffff00',
      stroke: '#000000',
      strokeThickness: 7
    });
    this.comboText.setOrigin(0, 0).setDepth(20);
    this.comboText.setVisible(false);
    // Target zone indicators (3 Lanes)
    this.laneConfig = [
        { 
            x: width * 0.35, 
            color: 0x00ffff, 
            keys: ['1', '2', '3', 'Q', 'W', 'E', 'A', 'S', 'D', 'Z', 'X', 'LEFT'] 
        }, // Left - Cyan
        { 
            x: width * 0.5,  
            color: 0xff00ff, 
            keys: ['4', '5', '6', '7', 'R', 'T', 'Y', 'U', 'F', 'G', 'H', 'C', 'V', 'B', 'SPACE', 'UP', 'DOWN'] 
        }, // Center - Magenta
        { 
            x: width * 0.65, 
            color: 0xffff00, 
            keys: ['8', '9', '0', 'I', 'O', 'P', 'J', 'K', 'L', 'N', 'M', 'RIGHT'] 
        }  // Right - Yellow
    ];
    // v2.2 Block 4: lanes (and so markers/target zones) follow the theme; NEON RUSH keeps v1's cyan/magenta/yellow.
    if (ThemeManager.currentId !== 'neonRush') {
      this.laneConfig.forEach((lane, i) => { const c = ThemeManager.current.lanes[i]; if (c != null) lane.color = c; });
    }
    
    this.targetZones = this.stage.buildLanes(this.laneConfig, height * 0.2, height * 0.85);
    if (this.isMobile) {                                   // upright phone: big pads in the empty room under the stage
      this.pads = new TouchPads(this, this.laneConfig, (lane, event) => { if (!this.isDying) this.onHitInput(null, lane, inputAge(event)); });
      this.events.once('shutdown', () => { this.pads.destroy(); this.pads = null; });
    }
    this.detectedBPMs = this.detectedBPMs || new Map(); // song key → { bpm, offset, confidence }; kept across restarts
    this.rhythmSystem.start();
    this.rhythmSystem.on('beat', (info) => this.onBeat(info));
    this._startReplayAndGhost();
    if (this.tour) showStageCard(this, this.tour);
    
    // Music Playlist System - Setup and start music AFTER rhythm system is initialized
    this.setupMusicPlaylist();
    
    this.cameras.main.fadeIn(500, 0, 0, 0);
  }

  /** This song's beat is known. The run's tempo starts again at the song's own. */
  _useGrid(grid) {
    this.songGrid = grid;
    this.currentBPM = grid.bpm + (this.tour ? this.tour.stage.push : 0);
    this._gridReady = true;
    this._applyTempo();
    console.log(`🥁 ${this.currentTrackKey}: ${grid.bpm} BPM, first beat at ${grid.offset.toFixed(3)} s, confidence ${grid.confidence.toFixed(2)}${grid.tapped ? ' (tapped by the player)' : ''}`);
    if (grid.confidence < UNSURE_BELOW && !this.race?.on) this.showFeedback('BEAT UNCLEAR: PAUSE ▸ TAP TEMPO', 0xffaa00);
    else this.showFeedback(`${Math.round(grid.bpm)} BPM`, 0x00ffff);
  }

  /** Charts are written for the song at its own speed. */
  _playsAsWritten() { return this.chartMode === 'record' || (this.chartMode === 'play' && this.chartRun !== false); }

  /**
   * v2.4 — the one place that sets the speed. The run asks for a tempo (currentBPM, a little more in
   * fever) and the MUSIC speeds up to meet it, so notes stay on the beat you hear however fast the run
   * gets. Before, only the notes sped up: after the first defeat they no longer matched the song.
   * Notes already falling keep their place in the song.
   */
  _applyTempo() {
    const grid = this.songGrid, ask = Math.min(300, this.currentBPM * (this.feverMode ? 1.1 : 1));
    const plan = grid ? ConductorMath.tempoPlan(grid.bpm, this._playsAsWritten() ? grid.bpm : ask) : { rate: 1, subdivide: 1, bpm: ask };
    const ratio = this.songRate / plan.rate, track = this.currentTrack;
    this.songRate = plan.rate; this.subdivide = plan.subdivide;
    if (track && track.rate !== plan.rate) track.setRate(plan.rate);
    this.rhythmSystem.setBPM(plan.bpm);
    if (this.isPaused) return;                         // resuming re-syncs
    if (grid) this._syncBeat();
    if (ratio !== 1) {
      const now = this.rhythmSystem.now() * 1000;
      for (const m of this.beatMarkers) {
        if (m.targetTime <= now) continue;
        m.targetTime = ConductorMath.retime(m.targetTime, now, ratio);
        m.travelTime *= ratio;                         // same place on screen, new speed
      }
    }
  }
  /** Put the beat grid back on the song (after a start, a resume or a change of speed). */
  _syncBeat() {
    const t = this.currentTrack;
    if (t && t.isPlaying) this.rhythmSystem.syncToPhaserSound(t, this.songGrid ? this.songGrid.offset : 0, { rate: this.songRate });
  }
  /** +10 BPM for the run, 300 at most. → { bpm, doubleTime } when the player will hear it, else null. */
  _raiseTempo() {
    const heard = this.rhythmSystem.bpm, notes = this.subdivide;
    this.currentBPM = Math.min(this.currentBPM + (this.tour ? this.tour.step : 10), 300);
    this._applyTempo();
    const now = this.rhythmSystem.bpm;
    return now > heard + 0.5 ? { bpm: Math.round(now), doubleTime: this.subdivide > notes } : null;
  }

  onBeat(info) {
    // v2.3 fix: the RAW audio-clock time of the beat. v2.1–v2.2 subtracted the calibration offset
    // here as well as in Conductor.nowMs(), so the two cancelled and calibration changed nothing.
    // Marker targets are raw audio times; judgment compares them with nowMs() = raw − offset.
    this._lastBeatAtMs = info && typeof info.atTime === 'number' ? info.atTime * 1000 : null;
    // in double time the stage still moves on the song's own beats; only the notes come in between
    if (this.subdivide === 1 || !info || info.beat % this.subdivide === 0) this._stageBeat();
    if (this.race && info) this._place = Math.round(info.beat * 4 / this.subdivide);       // where in the song this is, in quarter beats: the same number on both pages
    this.beatCount++;
    this._spawnOnBeat();
  }

  /** This device can't keep up: fewer lights for the rest of the visit (see Quality.js). */
  _useLiteShow() {
    this.registry.set('liteShow', true); this.speedWatch = null; this.stage.goLite();
    this.backdrop?.destroy(); this.backdrop = Backdrop.create(this, this._backdropStyle());
    console.log('slow device: fewer lights from now on');
  }
  /** Everything on stage that moves with the beat. */
  _stageBeat() {
    this.stage.step();                                 // the dancers (and the notes) keep every beat
    // The lights answer the beat fewer than three times a second (SafetyFX.beatStride): from 180 BPM
    // on, every second beat. A run reaches 300 BPM, and that was five pulses a second across the screen.
    if (this.stage.beats % beatStride(this.rhythmSystem.bpm / (this.subdivide || 1))) return;
    if (!this.stage.calm) {                            // the camera leans in on the beat
      this.cameras.main.setZoom(this.feverMode ? 1.02 : 1.01);
      this.tweens.add({ targets: this.cameras.main, zoom: 1.0, duration: 150, ease: 'Sine.easeOut' });
    }
    this.stage.onBeat();
    this.juice?.onBeat();
    this.backdrop?.onBeat();
    if (this.feverMode) this.cameras.main.shake(100, 0.004);
  }
  /** Which beat of the song we are in, and how far through it: the dancers move to this. */
  _songBeat() {
    const len = this.rhythmSystem.beatInterval * this.subdivide / 1000;
    return { n: this.stage.beats, phase: this.stage.sinceStep / len };
  }

  /** The random note generator: at most one note per beat. */
  _spawnOnBeat() {
    // v2.3: while recording a chart, or playing one (or still looking for it), no random markers
    if (this._playsAsWritten()) return;
    if (this.tour && (this.isDying || this.tour.reading(this._runMs()))) return;      // v2.6: the boss is beaten, or the card of the stage is still being read
    if (!this._gridReady) return;                      // v2.4: no notes until we know where the beat is
        
    // Dynamic Spawn Logic: vary the gap between beats
    if (this.nextSpawnBeat === undefined) this.nextSpawnBeat = 0;
    
    let note;
    if (this.race?.on) {
      note = this.race.noteAt(this._place);            // v2.5: a live race throws its own dice, so that both players get the same notes
      if (!note) return;
    } else {
      // Wait until we reach the next scheduled spawn beat
      if (this.beatCount < this.nextSpawnBeat) return;
      note = this._rollNote(this, Math.random);
    }
    const { laneIdx, selectedKey } = note;
    
    // Mobile devices get faster falling circles for increased difficulty (1.4x speed)
    // Desktop uses standard speed (tapping is easier than typing)
    const speedMultiplier = this.isMobile ? 1.4 : 2.0;
    const beatMs = this.rhythmSystem.beatInterval;
    // v2.4: at least MIN_FALL_MS to read the letter and find the key (at 300 BPM it was 400 ms, on phones 280)
    const travelTime = Math.max(MIN_FALL_MS, beatMs * speedMultiplier) * (this.powerups ? this.powerups.travelScale() : 1);

    // v2.1: anchor the marker to the conductor's SCHEDULED beat time (not the moment the
    // beat callback happened to run).
    const rawNow = this.rhythmSystem.now() * 1000;
    // v2.4: a beat handed over late (a slow frame) is still a beat: count on from it, never from "now".
    const anchorMs = this._lastBeatAtMs == null ? rawNow : Math.abs(this._lastBeatAtMs - rawNow) < 150 ? this._lastBeatAtMs : this._lastBeatAtMs + Math.round((rawNow - this._lastBeatAtMs) / beatMs) * beatMs;
    // v2.4: every note LANDS on a beat. A fall of 1.4 beats (phones) or 2.5 (SLOW GROOVE) ended between
    // two beats; now it starts a little later instead, and stays hidden until then.
    const targetMs = anchorMs + ConductorMath.beatsAhead(travelTime, beatMs) * beatMs;
    this._spawnMarker(laneIdx, selectedKey, targetMs, travelTime);
  }
  /**
   * The dice for one note: its lane, its key, and how many beats until the next.
   * run: what has come before it (alone that is this scene, in a live race see RaceRun.noteAt). dice(nth) → 0 to 1.
   */
  _rollNote(run, dice) {
    // Determine gap to next beat (Randomize for variety)
    let gap = 3; // Default comfortable gap
    const chance = dice(0) * (this.tour ? this.tour.crowd : 1);
    
    // Fever Mode = Higher density / Faster pace feel
    if (run.feverMode) {
        if (chance < 0.4) gap = 1;       // 40% chance for rapid fire (1 beat gap)
        else if (chance < 0.7) gap = 2;  // 30% chance for medium (2 beat gap)
    } else {
        // Normal Mode = mostly 3, occasionally 2 for surprise
        if (chance < 0.05) gap = 1;      // 5% chance for rapid fire (v2.4: was tested second, so it never came up)
        else if (chance < 0.25) gap = 2; // 20% chance for closer beats
    }
    
    run.nextSpawnBeat = run.beatCount + gap;
    // Create a beat marker that falls down
    // Logic for High Repetition Streaks
    let laneIdx;
    let selectedKey;
    const maxStreak = 8; // Increased streak limit significantly
    // Try to repeat the previous key and lane (80% chance if within streak limit)
    if (run.lastLaneIdx !== undefined && run.lastSelectedKey && run.streakCount < maxStreak && dice(1) < (this.tour ? this.tour.stay : 0.8)) {
        laneIdx = run.lastLaneIdx;
        selectedKey = run.lastSelectedKey;
        run.streakCount++;
    } else {
        // Otherwise pick a new random lane and key
        laneIdx = Math.floor(dice(2) * 3);
        const { keys } = this.laneConfig[laneIdx];
        selectedKey = keys[Math.floor(dice(3) * keys.length)];
        run.streakCount = 1;
    }
    
    run.lastSelectedKey = selectedKey;
    run.lastLaneIdx = laneIdx;
    return { laneIdx, selectedKey };
  }

  /**
   * One falling marker (v2.3: shared by the random generator and charts).
   * targetTime = RAW audio-clock ms when its note sounds; judgment compares it with nowMs().
   */
  _spawnMarker(laneIdx, selectedKey, targetTime, travelTime) {
    const { height } = this.scale;
    const lane = this.laneConfig[laneIdx];
    if (!lane) return null;
    const isFever = this.feverMode;                    // white and bigger in fever; the shape still tells the lane
    const markerContainer = this.stage.note(lane.x, height * 0.2, laneIdx, isFever ? 0xffffff : lane.color, selectedKey, isFever).setVisible(false);   // _renderMarkers shows it
    const markerData = {
      sprite: markerContainer,
      targetTime,
      travelTime,
      spawnY: height * 0.2,
      targetY: height * 0.85,
      requiredKey: selectedKey,
      lane: laneIdx,
      laneX: lane.x,
      laneColor: lane.color,
      hit: false
    };
    this.beatMarkers.push(markerData);
    // v2.1: marker position is driven from the audio clock in update() (see
    // _renderMarkers), so visuals and judgment share ONE clock. No tween.
    // Background pulse (More intense in Fever Mode) handled above now
    return markerData;
  }
  
  /** v2.6: a star without the mouse. A key without a letter hits any note, so ENTER that takes a star must not go on to one. → true: it took a star */
  _catchStar(event) { return (event.code === 'Enter' || event.code === 'NumpadEnter') && !this.isPaused && !!this.powerups?.catchOldest(); }

  /** Maps a keyboard event to the game's key IDs ('A', '7', 'UP', 'SPACE', …); 'WILDCARD' for taps. */
  _inputKeyOf(event) {
    let inputKey = 'WILDCARD'; // Default for pointer/touch
    if (event) {
        const code = event.code || '';               // some phone keyboards send no code
        // Map event.code to our internal key IDs
        if (code === 'ArrowUp') inputKey = 'UP';
        else if (code === 'ArrowDown') inputKey = 'DOWN';
        else if (code === 'ArrowLeft') inputKey = 'LEFT';
        else if (code === 'ArrowRight') inputKey = 'RIGHT';
        else if (code === 'Space') inputKey = 'SPACE';
        else if (code.startsWith('Key')) inputKey = code.replace('Key', '');
        else if (code.startsWith('Digit')) inputKey = code.replace('Digit', '');
        else {
            const specialMap = {
                'Minus': '-', 'Equal': '=', 'BracketLeft': '[', 'BracketRight': ']',
                'Backslash': '\\', 'Semicolon': ';', 'Quote': "'", 'Comma': ',',
                'Period': '.', 'Slash': '/'
            };
            if (specialMap[code]) inputKey = specialMap[code];
        }
    }
    return inputKey;
  }

  /** ageMs: how long ago the key or finger went down. The hit is judged at that moment, not at the frame that gets to it. */
  onHitInput(event, tappedLaneIdx = null, ageMs = inputAge(event)) {
    if (this.isPaused) return; // Don't allow input when paused
    const pressedAt = this.rhythmSystem.nowMs() - ageMs;
    
    const { height } = this.scale;
    const inputKey = this._inputKeyOf(event);
    if (this.chartMode === 'record') { this._recordChartTap(inputKey, tappedLaneIdx, ageMs); return; }   // v2.3
    // Find closest marker to target that MATCHES the input key (or any if wildcard)
    let closestMarker = null;
    let closestDiff = Infinity;
    
    // Filter markers that are within hit window AND match the key/lane
    const hittableMarkers = this.beatMarkers.filter(marker => {
        if (marker.hit) return false;
        const diff = Math.abs(marker.targetTime - pressedAt);
        // Basic window 300ms
        if (diff >= 300 * (this.powerups ? this.powerups.windowScale() : 1) * (this.timingScale || 1)) return false;
        
        // If tap input with specific lane, only hit markers in that lane
        if (tappedLaneIdx !== null) {
            const tappedLane = this.laneConfig[tappedLaneIdx];
            if (marker.laneX !== tappedLane.x) {
                return false; // Wrong lane
            }
        }
        
        // Strict Key Check: Marker must match input key (unless wildcard tap)
        if (inputKey !== 'WILDCARD' && marker.requiredKey !== inputKey) {
            return false;
        }
        return true;
    });
    // Find the absolute closest among the valid candidates
    hittableMarkers.forEach(marker => {
        const diff = Math.abs(marker.targetTime - pressedAt);
        if (diff < closestDiff) {
            closestDiff = diff;
            closestMarker = marker;
        }
    });
    if (closestMarker) {
      closestMarker.hit = true;
      closestMarker.sprite.destroy();
      
      const index = this.beatMarkers.indexOf(closestMarker);
      if (index > -1) this.beatMarkers.splice(index, 1);
      
      // Determine hit quality
      let feedback = 'HIT!';
      let points = 100;
      let damage = 20;
      const wScale = (this.powerups ? this.powerups.windowScale() : 1) * (this.timingScale || 1);
      if (closestDiff < 100 * wScale) {
        feedback = 'PERFECT!';
        points = 200;
        damage = 30;
      } else if (closestDiff < 200 * wScale) {
        feedback = 'GOOD!';
        points = 150;
        damage = 25;
      }
      points = Math.round(points * (this.powerups ? this.powerups.scoreMult() : 1));
      this.score += points;
      
      // Celebrate once, on passing the best score from before this run. (It was read back from storage
      // after every hit, so a new player's second hit already "beat" the first one.)
      if (this._bestBefore > 0 && this.score > this._bestBefore && !this.highScoreCelebrated) {
          this.highScoreCelebrated = true;
          this.celebrateHighScore();
      }
      
      this.combo++;
      this.totalHits++;
      
      // Speed up every 50 combo hits
      if (this.combo > 0 && this.combo % 50 === 0) {
          this.increaseTempo();
      }
      // Heal every 40 cumulative hits (regardless of combo)
      const healThreshold = 40;
      if (this.totalHits > 0 && this.totalHits % healThreshold === 0) {
          if (this.player) {
            this.player.heal(10);
            this.showFeedback('+10 HP', 0x00ff00);
            
            // Play healing sound
            this.sound.play('healing', { volume: 0.5 * this._sfx() });
          }
      }
      
      // Update heal progress visual
      if (this.player) {
          // If we hit the threshold, show it as full (logic handles reset on next hit)
          let progress = this.totalHits % healThreshold;
          this.player.updateHealProgress(progress, healThreshold);
      }
      this.updateComboVisuals();
      
      this.scoreText.setText(`SCORE: ${this.score}`);
      this.callouts?.judge(closestMarker.laneX, height * 0.85 - 74, feedback, this.rhythmSystem.nowMs() - closestMarker.targetTime);
      this._recordJudgment(closestMarker, feedback);
      
      // Play successful hit sound
      this.sound.play('successful-hit', { volume: 0.25 * this._sfx() });
      
      // Visual Impact - Use the lane position of the hit marker
      this.stage?.shockwave(closestMarker.laneX, height * 0.85, closestMarker.laneColor);
      this.stage?.flashLane(closestMarker.lane);
      if (this.feverMode && this.enemy?.sprite) this.stage?.bolt(closestMarker.laneX, height * 0.85, this.enemy.sprite.x, this.enemy.sprite.y, closestMarker.laneColor);
      this.juice?.burst(closestMarker.laneX, height * 0.85, closestMarker.laneColor);
      if (feedback === 'PERFECT!') this.juice?.hitstop(60, 0.3);
      
      this.player.attack();
      // v2.3 fix: while the next enemy is on its way (500 ms), the defeated one stays on screen
      // with 0 HP. Before, every hit in that gap counted as ANOTHER defeat (extra BPM jumps and
      // power-up rolls, inflated ENEMIES DEFEATED). Now hits in the gap deal no damage.
      this._enemyArrives();                            // the gap may be over and no frame has come since
      if (!this._enemyRespawning) {
        this.enemy.takeDamage(damage);
        if (this.tour?.turnsUp(this.enemiesDefeated, this.enemy)) { this.enemy.rage(); this.showFeedback(`${this.tour.rival(this.enemiesDefeated)} TURNS IT UP!`, 0xff8a5c, true); this.juice?.shake(0.008, 260); }
        // Check if enemy defeated - spawn new one for endless mode
        if (this.enemy.health <= 0) {
          if (this.enemy.sprite && !this.tour?.won(this.enemiesDefeated + 1)) this.powerups?.onEnemyDefeated(this.enemy.sprite.x, this.enemy.sprite.y);
          this.spawnNewEnemy();
        }
      }
    }
  }
  handleMiss(markerData) {
      if (this.isDying) return;                          // the run is over: nothing more to lose
      // v2: powerup interception before any penalty
      if (this.powerups && this.powerups.consumeShield()) {
          this.showFeedback('SHIELDED!', 0x05ffa1);
          if (markerData.sprite) markerData.sprite.destroy();
          const si = this.beatMarkers.indexOf(markerData);
          if (si > -1) this.beatMarkers.splice(si, 1);
          return;
      }
      const keepCombo = this.powerups ? this.powerups.consumeComboKeeper() : false;
      // Missed the beat (or wrong key)
      if (!keepCombo) { this.combo = 0; } else { this.showFeedback('COMBO KEPT!', 0xb967ff); }
      this.totalMisses++;
      this.updateComboVisuals();
      this.callouts?.judge(markerData.laneX, markerData.targetY - 74, 'MISS');
      this.stage?.flashLane(markerData.lane, true);
      this._recordJudgment(markerData, 'MISS');
      if (this.tour?.feed && this.enemy && !this._enemyRespawning) { this.enemy._hpTo(this.enemy.health + this.tour.feed); this.enemy._floatText(`+${this.tour.feed}`, '#ff9c8a'); }
      
      // Play miss sound
      this.sound.play('missed-hit', { volume: 0.8 * this._sfx() });
      
      // Update Enemy Miss Bar (Enemy attacks every 10 misses)
      const missThreshold = 10;
      if (this.enemy) {
          if (this.totalMisses > 0 && this.totalMisses % missThreshold === 0) {
              if (this.player) {
                  // v2.1 fix: NO-FAIL must also cover the every-10th-miss counter attack
                  // (the visual attack still plays; only the HP penalty is skipped).
                  if (!this.noFail) this.player.takeDamage(5); // Extra damage penalty
                  this.enemy.attack(); // Visual attack
                  this.showFeedback('COUNTER ATTACK!', 0xff5544);
                  
                  // Play counter-attack sound
                  this.sound.play('counterattack', { volume: 0.85 * this._sfx() });
                  
                  // Intense Counter-Attack Effects
                  this.cameras.main.shake(400, 0.025);
                  this.cameras.main.flash(300, 255, 0, 0); // Red screen flash
                  if (this.enemy && this.enemy.sprite) {
                      this.stage?.shockwave(this.enemy.sprite.x, this.enemy.sprite.y, 0xff3344);
                  }
              }
          }
          
          let progress = this.totalMisses % missThreshold;
          this.enemy.updateMissProgress(progress, missThreshold);
      }
      
      // Apply penalty: Player loses 1/100th of health (1 point)
      if (this.player && !this.noFail) {
          this.player.takeDamage(this.tour ? this.tour.stage.miss : 1);
          // Check for game over
          if (this.player.health <= 0 && !this.isDying) {
              this.playPlayerDeath();
          }
      }
      
      if (markerData.sprite) {
          markerData.sprite.destroy();
      }
      const index = this.beatMarkers.indexOf(markerData);
      if (index > -1) this.beatMarkers.splice(index, 1);
  }

  /** Announce something, above the lanes. big = a moment of the run: a defeat, fever, a new record. */
  showFeedback(text, color, big = false) {
    if (!this.callouts) return;
    this.callouts.line.setDepth(this.isDying ? 2100 : 1200);           // over GAME OVER once that is up
    this.callouts.say(text, color, { big });
  }
  
  spawnNewEnemy() {
    this._enemyRespawning = true;    // v2.3: cleared when the next enemy appears
    this.enemiesDefeated++;
    this.enemyCountText.setText(this._defeatLine());
    if (this.tour?.won(this.enemiesDefeated)) { this._stageClear(); return; }
    
    // Flash effect with NEON color
    const flashColor = Phaser.Display.Color.ValueToColor(this.neonColors[this.currentColorIndex]);
    this.cameras.main.flash(200, flashColor.r, flashColor.g, flashColor.b);
    
    this.showFeedback('ENEMY DEFEATED!', 0x4dff88, true);
        
    // Increase BPM for next enemy (gets faster!)
    const tempo = this._raiseTempo();
    
    // Every enemy has more health than the one before, and comes half a second after it
    this._nextEnemy = { at: this._runMs() + 500, health: this.tour ? this.tour.health(this.enemiesDefeated) : 100 + (this.enemiesDefeated * 20), tempo };
  }

  /** How long this run has been played, pauses left out: the clock of the replay, so of the score check too. */
  _runMs() {
    const now = this.isPaused && this._pausedAtMs != null ? this._pausedAtMs : this.rhythmSystem.nowMs();
    return this.replay ? this.replay.elapsed(now) : now;
  }

  /**
   * Brings in the next enemy once its half second is over. Every frame asks, and every hit, so a hit after the gap
   * always meets the next enemy. (v2.4: this was a Phaser timer, and that clock slows down with the picture. On a
   * struggling device the gap grew past the 2.5 s the score check allows for: the check counted more defeats than
   * the game had, and an honest run was kept off the online board.)
   */
  _enemyArrives() {
    const next = this._nextEnemy;
    if (!next || this._runMs() < next.at) return;
    this._nextEnemy = null;
    if (this.enemy) this.enemy.destroy();

    const { width, height } = this.scale;
    this.enemy = new Enemy(this, width * 0.75, height * 0.52, next.health);
    this._enemyRespawning = false;
    this._dressRival();

    // Persist miss meter visual state
    if (this.totalMisses > 0) this.enemy.updateMissProgress(this.totalMisses % 10, 10);
    // Update color to match current theme
    this.enemy.setThemeColor(Phaser.Utils.Array.GetRandom(this.neonColors.filter((_, i) => i !== this.currentColorIndex)));

    if (this.tour?.boss(this.enemiesDefeated) && !this.isDying) { this.showFeedback(`BOSS: ${this.tour.rival(this.enemiesDefeated)}`, 0xffd84a, true); return; }
    if (!next.tempo || this.isDying) return;           // already as fast as this song goes
    this.showFeedback(`${next.tempo.doubleTime ? 'DOUBLE TIME' : 'TEMPO UP'}!  ${next.tempo.bpm} BPM`, 0xff66ff, true);
  }

  updateComboVisuals() {
    // Check for Fever Mode Threshold (20 Combo)
    const FEVER_THRESHOLD = 20;
    
    if (this.combo >= FEVER_THRESHOLD && !this.feverMode) {
      // ENTER FEVER MODE
      this.feverMode = true;
      this._applyTempo();              // a tenth faster, from wherever the run is (was: always 150 BPM)
      
      this.showFeedback('FEVER MODE!', 0xff4dff, true);
      this.stage?.shockwave(this.scale.width / 2, this.scale.height / 2, 0xff4dff);
            
    } else if (this.combo < FEVER_THRESHOLD && this.feverMode) {
      // EXIT FEVER MODE
      this.feverMode = false;
      this._applyTempo();              // back to the run's own tempo (was: always 120 BPM)
    }
    // Visual text update
    if (this.combo > 1) {
      this.comboText.setText(`${this.combo} COMBO!`);
      this.comboText.setVisible(true);
      this.comboText.setScale(1.5);
      
      // Color based on combo tier
      if (this.combo >= 30) this.comboText.setColor('#00ffff'); // Cyan for Godlike
      else if (this.combo >= 15) this.comboText.setColor('#ff00ff'); // Magenta for Epic
      else this.comboText.setColor('#ffff00'); // Yellow for Good
      
      this.tweens.add({
        targets: this.comboText,
        scale: 1,
        duration: 150,
        ease: 'Back.easeOut'
      });
    } else {
      this.comboText.setVisible(false);
    }
    // Calculate intensity (0.0 to 1.0) based on combo (max effect at 30 combo)
    const intensity = Math.min(this.combo / 30, 1.0);
    
    // Update entities
    if (this.player) this.player.setComboIntensity(intensity);
    if (this.enemy) this.enemy.setComboIntensity(intensity);
  }
  // Removed: onDefeat, showDefeatOptions
  // Removed: Stage progression system
  // Removed: Ad manager integration
  // Removed: Dodge mechanics
  // Removed: Complex combo system
  /**
   * Makes the player's own songs playable. decodingAudio: the keys still being decoded; deadSongs: the
   * ones this browser can not read, or that have no data left. Those leave this run's playlist.
   * (v2.4: a song that failed to decode stayed "decoding" for good. Chosen from the playlist it said
   * LOADING THE SONG… twice a second with no music and no notes, and a timer asked ten times a second
   * whether it had arrived.)
   */
  restoreCustomAudio() {
    const decoding = this.decodingAudio = new Set(), dead = this.deadSongs = new Set();        // this run's own: an answer that comes after it says nothing about the next one
    this._saidNoMusic = this._saidLoading = null;      // what a run before this one said does not count
    const audioData = this.registry.get('customAudioData') || {};
    for (const track of this.registry.get('customTracks') || []) {
      if (this.cache.audio.exists(track.key)) continue;
      if (!audioData[track.key]) { dead.add(track.key); continue; }
      decoding.add(track.key);
      ensureSong(this.game, track.key).then((ok) => {
        decoding.delete(track.key);
        if (ok || this.deadSongs !== dead) return;
        console.warn('This song can not be played here:', track.title, `(${track.key})`);
        dead.add(track.key);
        if (this.playlist) this.playlist = this.playlist.filter(t => t.key !== track.key);
      });
    }
  }
  
  /** PLAY AS / PLAY AGAINST a video: it loops, live, as the body of the dancer. */
  async _startRoleVideos() {
    this._roleVideos = new Map();                        // video key → actor; one can play both parts
    const started = this._roleVideos;
    for (const role of ROLES) {
      const value = this.registry.get(role), key = value && value.startsWith('video:') ? value.slice(6) : null;
      if (!key || started.has(key)) continue;
      try {
        const blob = await videoBlob(key);
        if (this._roleVideos !== started || !this.sys.isActive()) return;                         // a new run has begun
        if (!blob) continue;
        const actor = new VideoActor(this, blob, { key: 'vdancer-' + key, maxDim: 420, fps: 24 });
        actor.onReady = () => { if (this.registry.get('playAs') === value || this.registry.get('playAgainst') === value) this._dressRival(true); };
        actor.onError = () => { this.showFeedback('THIS VIDEO WILL NOT PLAY', 0xffaa00); };
        started.set(key, actor);
      } catch (e) { console.warn('video dancer unavailable:', e); }
    }
  }
  /** Gives a dancer the video that was chosen for it. New rivals need it too. */
  _dressRival(both = false) {
    for (const [role, who] of [['playAgainst', this.enemy], ...(both ? [['playAs', this.player]] : [])]) {
      const value = this.registry.get(role), actor = value && value.startsWith('video:') && this._roleVideos?.get(value.slice(6));
      if (actor && actor.ready && who && !this.isDying) who.play(actor.key);
    }
  }

  async _setupVideoLayers() {
    const vids = this.registry.get('customVideos') || [];
    if (!vids.length) return;
    // v2.2: the video picked in Settings → VIDEOS wins; otherwise the latest upload (v2.1 behaviour).
    const picked = this.registry.get('selectedVideoKey');
    const latest = vids.find(v => v.key === picked) || vids[vids.length - 1];
    this.videoKeyInUse = latest.key;
    const { width, height } = this.scale;
    try {
      if (this.registry.get('videoBgEnabled')) {
        const blob = await videoBlob(latest.key);
        if (blob) {
          this.videoBg = new VideoActor(this, blob, {
            key: 'vbg-' + latest.key, sound: !!this.registry.get('videoBgSound'), maxDim: 1024, fps: 24
          });
          this.videoBg.onReady = () => {
            const img = this.add.image(width / 2, height / 2, this.videoBg.key).setDepth(-5).setAlpha(0.35);
            img.setScale(Math.max(width / img.width, height / img.height));
            this.videoBgImage = img;
          };
        }
      }
      if (this.registry.get('videoOpponentEnabled')) {
        const blob = await videoBlob(latest.key);
        if (blob) {
          this.videoGuest = new VideoActor(this, blob, { key: 'vguest-' + latest.key, sound: false, maxDim: 360, fps: 24 });
          this.videoGuest.onReady = () => {
            // v2.1: bottom-right — below the enemy, right of the lanes, above the instruction
            // line (the top-right slot overlapped the song-info panel; seen in a real run).
            const gx = width * 0.88, gy = height * 0.72;
            this.videoGuestFrame = this.add.rectangle(gx, gy, 200, 132, 0x000000, 0.55)
              .setStrokeStyle(3, ThemeManager.current.beam).setDepth(6);
            const img = this.add.image(gx, gy, this.videoGuest.key).setDepth(7);
            img.setScale(Math.min(192 / img.width, 124 / img.height));
            this.videoGuestImage = img;
          };
        }
      }
    } catch (e) { console.warn('video layers unavailable:', e); }
  }

  createPauseButton() {
    this.pauseButton = this._roundButton(this.scale.width - 40, 0xffffff, 'pause', '#ffffff', () => this.togglePause());
    this.pauseIcon = [-7, 7].map(dx => this.add.rectangle(this.scale.width - 40 + dx, 40, 6, 20, 0x000000).setDepth(3001));
    this._cornerButtons.push(...this.pauseIcon);
  }
  /** The ring skips to the next song, the ♫ in it opens the playlist (and pauses). */
  createMusicToggleButton() {
    const x = this.scale.width - 120;
    this.musicToggleButton = this._roundButton(x, 0xffff00, 'songs', '#ffff00', () => this.toggleMusicMode());
    const note = this.add.text(x, 40, '♫', { fontSize: '32px', fontFamily: 'Arial', color: '#000000', fontStyle: 'bold' }).setOrigin(0.5).setDepth(3001).setInteractive({ useHandCursor: true });
    note.on('pointerdown', () => {
      this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
      if (this._songIsSet()) return;
      if (!this.isPaused) this.togglePause();
      this.togglePlaylistDisplay();
    });
    this._cornerButtons.push(note);
    this.playlistDisplayVisible = false;
  }
  /** A round button in the top right corner; above the menus (3000), and gone once the run is over. */
  _roundButton(x, colour, label, textColour, onClick) {
    const button = this.add.circle(x, 40, 25, colour, 0.8).setStrokeStyle(3, 0x000000).setInteractive({ useHandCursor: true }).setDepth(3000);
    const text = this.add.text(x, 77, label, { fontSize: '14px', fontFamily: 'Arial', fontStyle: 'bold', color: textColour, stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5).setDepth(3001);
    const grow = (scale) => this.tweens.add({ targets: button, scale, duration: 150, ease: 'Back.easeOut' });
    button.on('pointerover', () => { grow(1.15); this.sound.play('menu-click', { volume: 0.2 * this._sfx() }); });
    button.on('pointerout', () => grow(1));
    button.on('pointerdown', () => { this.sound.play('menu-click', { volume: 0.3 * this._sfx() }); onClick(); });
    (this._cornerButtons = this._cornerButtons || []).push(button, text);
    return button;
  }

  /** → true in a live race: both play the same song, so nobody can change it. */
  _songIsSet() {
    if (!this.race?.on) return false;
    if (!this.isPaused) this.showFeedback('IN A RACE THE SONG STAYS', 0xffaa00);
    return true;
  }
  toggleMusicMode() {
    if (this.isDying || this._tapTempo || this._songIsSet()) return;
    if (this.isPaused) { this.showPlaylistDisplay(); return; }   // paused: pick one, nothing starts behind the menu
    // Skip to next track
    // Pulse animation on the button
    this.tweens.add({
      targets: this.musicToggleButton,
      scale: 1.3,
      duration: 150,
      yoyo: true,
      ease: 'Back.easeOut'
    });
    
    // Play next track immediately
    this.playRandomTrack();
  }

  togglePause() {
    if (this.isDying || this._tapTempo) return;
    this.isPaused = !this.isPaused;
    this.pads?.show(!this.isPaused);
    this.race?.tell();                                 // now, not with the next frame: a page that goes out of sight gets none
        
    if (this.isPaused) {
      // Pause the game
      this._pausedAtMs = this.rhythmSystem.nowMs();
      this.rhythmSystem.stop();
      this.physics.pause();
      this.tweens.pauseAll();
      if (this.currentTrack && this.currentTrack.isPlaying) {
          this.currentTrack.pause();
      }
      this.videoBg?.pause(); this.videoGuest?.pause(); this._roleVideos?.forEach(v => v.pause());

      // Stop Warning Alarm if playing
      if (this.warningAlarm && this.warningAlarm.isPlaying) {
          this.warningAlarm.pause();
      }
      
      // Hide low health UI elements while paused
      if (this.isLowHealth) {
          this.lowHealthOverlay.setVisible(false);
          this.lowHealthText.setVisible(false);
      }
      
      // Show pause menu
      this.showPauseMenu();
    } else {
      // Resume the game — shift every marker by the pause length (the audio
      // clock kept running) and re-anchor the beat grid to the track.
      const pausedFor = this._pausedAtMs != null ? (this.rhythmSystem.nowMs() - this._pausedAtMs) : 0;
      if (pausedFor > 0 && this.beatMarkers) this.beatMarkers.forEach(m => { m.targetTime += pausedFor; });
      this.replay?.addPause(pausedFor);                 // v2.2: replay/ghost time excludes pauses
      this._pausedAtMs = null;
      this.rhythmSystem.start();
      this.physics.resume();
      this.tweens.resumeAll();
      if (this.currentTrack && this.currentTrack.isPaused) {
          this.currentTrack.resume();
      }
      this._syncBeat();
      this.videoBg?.resume(); this.videoGuest?.resume(); this._roleVideos?.forEach(v => v.resume());
      
      // Resume Warning Alarm if it was active
      if (this.isLowHealth && this.warningAlarm) {
          this.warningAlarm.resume();
          this.lowHealthOverlay.setVisible(true);
          this.lowHealthText.setVisible(true);
      }
      
      // Hide pause menu
      this.hidePauseMenu();
      this.hidePlaylistDisplay();                      // the pause button lies above it: the run used to go on behind the open list
    }
  }
  
  setupMusicPlaylist() {
    // Check if built-in music is enabled
    const builtInMusicEnabled = this.registry.get('builtInMusicEnabled');
    const shouldUseBuiltInMusic = builtInMusicEnabled !== false; // Default to true if not set
    
    this.playlist = [];
    
    // Add built-in tracks only if enabled
    if (shouldUseBuiltInMusic) {
        this.playlist = [...BUILT_IN_SONGS];
    }
    
    // Check for custom tracks uploaded in Dancer Lab
    const customTracks = this.registry.get('customTracks') || [];
    if (customTracks.length > 0) {
        // Add custom tracks to the playlist (not the ones this browser can not play)
        this.playlist = [...this.playlist, ...customTracks.filter(t => !this.deadSongs.has(t.key))];
        console.log('Added custom tracks to playlist:', customTracks.length);
    }
    
    // Log available tracks for debugging
    console.log('Available music tracks:');
    this.playlist.forEach(track => {
        const exists = this.cache.audio.exists(track.key);
        console.log(`  - ${track.title} by ${track.artist} (${track.key}): ${exists ? 'LOADED' : 'MISSING'}`);
    });
    
    if (this.race) this.race.prepare();                // v2.5: its song, when both players are ready
    else if (this.chartMode === 'play') {
      // v2.3: start on a song that has a chart (the index lives in IndexedDB)
      this._loadChartIndex().then(() => { if (this.sys && this.sys.isActive()) this.playRandomTrack(); });
    } else {
      this.playRandomTrack();
    }
  }
  /**
   * Start a song. Its beat comes from this session's cache, from the player's own TAP TEMPO, or from the
   * detector; notes wait until it is known. A newer choice of song makes all of this stale (_trackToken).
   */
  async playSpecificTrack(track) {
    const token = (this._trackToken = {});
    const current = () => token === this._trackToken;  // a newer song, or leaving the scene, makes it false
    this._dropTrack();
    this._clearMarkers();                              // the old song's notes would be off the new beat
    this.currentTrackKey = track.key;

    if (!this.cache.audio.exists(track.key)) {
        const decoding = !!(this.decodingAudio && this.decodingAudio.has(track.key)), dead = !!(this.deadSongs && this.deadSongs.has(track.key));
        if (!decoding || this._saidLoading !== track.key) {          // said once for a song, not twice a second while it loads
            console.warn(`Audio "${track.key}" ${decoding ? 'is still decoding' : 'is missing'}`);
            this.showFeedback(decoding ? 'LOADING THE SONG…' : dead ? 'THIS SONG CAN NOT BE PLAYED HERE' : 'SONG NOT LOADED', decoding ? 0xffaa00 : 0xff0000);
        }
        this._saidLoading = decoding ? track.key : null;
        // try the same song again shortly, or move on to another when it will never arrive
        this.time.delayedCall(decoding ? 500 : 1500, () => { if (current()) { if (decoding) this.playSpecificTrack(track); else this.playRandomTrack(); } });
        return;
    }
    this._saidLoading = null;

    console.log('♪ Playing', track.title, 'by', track.artist, `(${track.key})`);
    const sound = this.currentTrack = this.sound.add(track.key, { volume: this.registry.get('musicVol') ?? 0.4 });
    this.songGrid = null; this.songRate = 1; this.subdivide = 1;
    sound.play();
    this._onTrackStarted(track);   // v2.3 charts
    // When track ends, play another one (v2.3: a chart being played loops instead)
    sound.once('complete', () => { if (current() && !this._onTrackComplete(track)) this.playRandomTrack(); });
    this.showNowPlaying(track);

    let grid = this.detectedBPMs.get(track.key);
    if (!grid) {
        this._gridReady = false;
        this.time.delayedCall(4000, () => { if (current()) this._gridReady = true; });   // a very slow device plays on without it
        this.showFeedback('FINDING THE BEAT…', 0xffffff);
        grid = await this._findGrid(track, sound.audioBuffer);
        this.detectedBPMs.set(track.key, grid);
        if (!current()) return;
    }
    this._useGrid(this.race?.on ? this.race.gridFor(grid) : grid);
  }
  /** What the player tapped for this song wins over what the detector hears. */
  async _findGrid(track, audioBuffer) {
    const tapped = await MediaLibrary.getKV(gridKvKey(track.key), null);
    if (tapped && tapped.bpm > 0) return { bpm: tapped.bpm, offset: Number(tapped.offset) || 0, confidence: 1, tapped: true };
    return audioBuffer ? BeatDetector.detectBeatGrid(audioBuffer) : { ...FALLBACK_GRID };
  }
  _dropTrack() {
    const t = this.currentTrack;
    this.currentTrack = null;
    if (t) { t.stop(); t.destroy(); }                  // stopped songs used to pile up in the sound manager
  }
  /** Takes the notes on their way down off the stage; nobody is charged for them. */
  _clearMarkers() {
    for (const m of (this.beatMarkers || []).splice(0)) { m.hit = true; m.sprite?.destroy(); }
  }

  playRandomTrack() {
    if (this.isDying) return;                          // (no isActive() here: the first song starts from create(), before that is true)
    const ready = this.playlist.filter(t => this.cache.audio.exists(t.key));
    let choices = ready.filter(t => t.key !== this.currentTrackKey);
    if (!choices.length) choices = ready;              // a one-song playlist plays its song again (it used to fall silent)
    if (!choices.length) {
        const say = (this.decodingAudio && this.decodingAudio.size) ? 'LOADING YOUR MUSIC…' : 'NO MUSIC: ADD SOME IN DANCER LAB';
        if (this._saidNoMusic !== say) this.showFeedback(say, 0xffaa00);      // each once: first that it loads, then (if nothing could be played) that there is none
        this._saidNoMusic = say;
        this._waitForMusic?.remove();
        this._waitForMusic = this.time.delayedCall(1000, () => this.playRandomTrack());
        return;
    }
    if (this.isPaused) { this._waitForMusic?.remove(); this._waitForMusic = this.time.delayedCall(500, () => this.playRandomTrack()); return; }
    this._saidNoMusic = false;
    // v2.3: in CHARTS = PLAY, prefer songs that have a chart
    const charted = (this.chartMode === 'play' && this.chartRun !== false) ? choices.filter(t => this.chartIndex.includes(t.key)) : [];
    this.playSpecificTrack(Phaser.Utils.Array.GetRandom(charted.length ? charted : choices));
  }
  showNowPlaying(track) {
      const { width } = this.scale;
      
      // Position moved down to 150 to sit below the pause button
      const container = this.add.container(width, 150), room = 278;

      const bg = this.add.rectangle(0, 0, room, 70, 0x000000, 0.7);
      bg.setStrokeStyle(2, 0x00ffff);
      bg.setOrigin(1, 0.5);
      
      // Truncate title if too long (max 30 characters)
      let displayTitle = track.title;
      if (displayTitle.length > 30) {
          displayTitle = displayTitle.substring(0, 27) + '...';
      }
      
      const titleText = this.add.text(-14, -14, '♪ ' + displayTitle, {
          fontSize: '20px',
          fontFamily: 'Arial',
          color: '#00ffff',
          fontStyle: 'bold'
      }).setOrigin(1, 0.5);
      
      // Truncate artist if too long (max 25 characters)
      let displayArtist = track.artist;
      if (displayArtist.length > 25) {
          displayArtist = displayArtist.substring(0, 22) + '...';
      }
      
      const artistText = this.add.text(-14, 14, displayArtist, {
          fontSize: '16px',
          fontFamily: 'Arial',
          color: '#cccccc'
      }).setOrigin(1, 0.5);
      for (const t of [titleText, artistText]) t.setScale(Math.min(1, (room - 28) / t.width));
      
      container.add([bg, titleText, artistText]);
      container.setDepth(2000);
      
      // Add hover interactions to the container (using bg as the hit area)
      bg.setInteractive({ useHandCursor: true });
      bg.on('pointerover', () => {
          this.tweens.add({
              targets: container,
              scale: 1.05,
              duration: 200,
              ease: 'Back.easeOut'
          });
          this.sound.play('menu-click', { volume: 0.3 * this._sfx() });
      });
      bg.on('pointerout', () => {
          this.tweens.add({
              targets: container,
              scale: 1,
              duration: 200,
              ease: 'Back.easeOut'
          });
      });
      
      // Slide in
      this.tweens.add({
          targets: container,
          x: width - 14,
          duration: 1000,
          ease: 'Power2',
          onComplete: () => {
              // Slide out after delay
              this.time.delayedCall(4000, () => {
                  this.tweens.add({
                      targets: container,
                      x: width + 400,
                      duration: 1000,
                      ease: 'Power2',
                      onComplete: () => container.destroy()
                  });
              });
          }
      });
  }
  showPauseMenu() {
    const { width, height } = this.scale;
    
    // Dark overlay
    this.pauseOverlay = this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.8);
    this.pauseOverlay.setDepth(1500);
    
    // Pause title
    this.pauseTitle = this.add.text(width / 2, height * 0.3, 'PAUSED', {
      fontSize: '80px',
      fontFamily: 'Impact, Arial',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 8
    });
    this.pauseTitle.setOrigin(0.5);
    this.pauseTitle.setDepth(1501);
    this.pauseTitle.setInteractive({ useHandCursor: true });
    this.pauseTitle.on('pointerover', () => {
        this.tweens.add({ targets: this.pauseTitle, scale: 1.1, duration: 150, ease: 'Back.easeOut' });
        this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
    });
    this.pauseTitle.on('pointerout', () => {
        this.tweens.add({ targets: this.pauseTitle, scale: 1, duration: 150, ease: 'Back.easeOut' });
    });
    
    // Resume button
    const resumeButton = this.add.ellipse(width / 2, height * 0.45, 280, 70, 0x00ff00).setSmoothness(96);
    resumeButton.setInteractive({ useHandCursor: true });
    resumeButton.setDepth(1501);
    
    const resumeText = this.add.text(width / 2, height * 0.45, 'RESUME', {
      fontSize: '36px',
      fontFamily: 'Impact, Arial',
      color: '#000000',
      fontStyle: 'bold'
    });
    resumeText.setOrigin(0.5);
    resumeText.setDepth(1502);
    
    resumeButton.on('pointerover', () => {
      this.tweens.add({ targets: [resumeButton, resumeText], scale: 1.1, duration: 150, ease: 'Back.easeOut' });
      this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
    });
    resumeButton.on('pointerout', () => {
      this.tweens.add({ targets: [resumeButton, resumeText], scale: 1, duration: 150, ease: 'Back.easeOut' });
    });
    resumeButton.on('pointerdown', () => {
      this.sound.play('menu-click', { volume: 0.3 * this._sfx() });
      this.togglePause();
    });
    // Restart button
    const restartButton = this.add.ellipse(width / 2, height * 0.575, 280, 70, 0x00ffff).setSmoothness(96);
    restartButton.setInteractive({ useHandCursor: true });
    restartButton.setDepth(1501);
    
    const restartText = this.add.text(width / 2, height * 0.575, 'RESTART', {
      fontSize: '36px',
      fontFamily: 'Impact, Arial',
      color: '#000000',
      fontStyle: 'bold'
    });
    restartText.setOrigin(0.5);
    restartText.setDepth(1502);
    
    restartButton.on('pointerover', () => {
      this.tweens.add({ targets: [restartButton, restartText], scale: 1.1, duration: 150, ease: 'Back.easeOut' });
      this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
    });
    restartButton.on('pointerout', () => {
      this.tweens.add({ targets: [restartButton, restartText], scale: 1, duration: 150, ease: 'Back.easeOut' });
    });
    restartButton.on('pointerdown', () => {
      this.sound.play('menu-click', { volume: 0.3 * this._sfx() });
      this.scene.restart(this.tour ? { stage: this.tour.n } : undefined);
    });
    
    // Main Menu button
    const menuButton = this.add.ellipse(width / 2, height * 0.70, 280, 70, 0xff0066).setSmoothness(96);
    menuButton.setInteractive({ useHandCursor: true });
    menuButton.setDepth(1501);
    
    const menuText = this.add.text(width / 2, height * 0.70, this.tour ? 'TOUR MAP' : 'MAIN MENU', {
      fontSize: '36px',
      fontFamily: 'Impact, Arial',
      color: '#ffffff',
      fontStyle: 'bold'
    });
    menuText.setOrigin(0.5);
    menuText.setDepth(1502);
    
    menuButton.on('pointerover', () => {
      this.tweens.add({ targets: [menuButton, menuText], scale: 1.1, duration: 150, ease: 'Back.easeOut' });
      this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
    });
    menuButton.on('pointerout', () => {
      this.tweens.add({ targets: [menuButton, menuText], scale: 1, duration: 150, ease: 'Back.easeOut' });
    });
    menuButton.on('pointerdown', () => {
      this.sound.play('menu-click', { volume: 0.3 * this._sfx() });
      
      // Stop warning alarm immediately
      if (this.warningAlarm) this.warningAlarm.stop();
      
      this.cameras.main.fadeOut(400, 0, 0, 0);
      this.time.delayedCall(400, () => {
        this.scene.start(this.tour ? 'TourScene' : 'MenuScene');
      });
    });
    
    this.pauseMenuElements = [
        this.pauseOverlay, this.pauseTitle,
        resumeButton, resumeText,
        restartButton, restartText,
        menuButton, menuText
    ];
    const racing = !!this.race?.on;                    // a live race can't be started over, and its beat is the same for both
    for (const part of [restartButton, restartText]) part.setVisible(!racing);
    // v2.4: which song this is, how fast it goes, and a way to put the beat right by hand
    const song = (this.playlist || []).find(t => t.key === this.currentTrackKey), grid = this.songGrid;
    if (song && this.currentTrack && !racing) {
        const line = `♪ ${song.title}${grid ? ` · ${Math.round(grid.bpm)} BPM${grid.tapped ? ' (yours)' : grid.confidence < UNSURE_BELOW ? ' (a guess)' : ''}` : ''}`;
        this.pauseMenuElements.push(
            this.add.text(width / 2, height * 0.8, line, { fontSize: '20px', fontFamily: 'Arial', color: '#ffffff' }).setOrigin(0.5).setDepth(1502),
            GlassUI.button(this, width / 2, height * 0.865, 280, 46, 'TAP TEMPO', { color: 0x9d00ff, fontSize: '20px', onClick: () => this._openTapTempo(song) }).setDepth(1501)
        );
    }
    
    // Resume tweens so hover effects work on pause menu
    this.tweens.resumeAll();
  }
  
  /** TAP TEMPO: the player taps along, and the beat they mean is kept for this song. */
  _openTapTempo(track) {
    if (this._tapTempo || !this.currentTrack) return;
    this._tapTempo = new TapTempo(this, {
      track, from: this.currentTrack.seek || 0,
      buffer: this.currentTrack.audioBuffer, latencyMs: this.rhythmSystem.userLatencyMs || 0,
      onClose: (grid) => {
        this._tapTempo = null;
        if (!grid) return;
        this.detectedBPMs.set(track.key, grid);
        if (track.key === this.currentTrackKey) { this._clearMarkers(); this._useGrid(grid); }
        this.hidePauseMenu(); this.showPauseMenu();     // with the new tempo on it
      }
    });
  }

  hidePauseMenu() {
    if (this.pauseMenuElements) {
      this.pauseMenuElements.forEach(element => element.destroy());
      this.pauseMenuElements = null;
    }
  }
  
  togglePlaylistDisplay() {
    if (this.playlistDisplayVisible) {
      this.hidePlaylistDisplay();
    } else {
      this.showPlaylistDisplay();
    }
  }
  
  showPlaylistDisplay() {
    if (this.playlistDisplayVisible) return;
    this.playlistDisplayVisible = true;
    
    const { width, height } = this.scale;
    
    // Create container for playlist
    this.playlistContainer = this.add.container(0, 0);
    this.playlistContainer.setDepth(2500);
    
    // Semi-transparent backdrop
    const backdrop = this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.75);
    backdrop.setInteractive();
    backdrop.on('pointerdown', () => this.hidePlaylistDisplay());
    this.playlistContainer.add(backdrop);
    
    // Playlist panel
    const panelWidth = Math.min(550, width - 40);
    const panelHeight = Math.min(650, height - 80);
    const panelX = width / 2;
    const panelY = height / 2;
    
    const panelBg = this.add.rectangle(panelX, panelY, panelWidth, panelHeight, 0x050505, 0.98);
    panelBg.setStrokeStyle(3, 0x9d00ff);
    this.playlistContainer.add(panelBg);
    
    // Title
    const titleText = this.add.text(panelX, panelY - panelHeight / 2 + 35, 'Playlist Tracklist', {
      fontSize: '32px',
      fontFamily: 'Impact, Arial',
      color: '#9d00ff',
      fontStyle: 'bold',
      shadow: { blur: 10, color: '#9d00ff', fill: true }
    });
    titleText.setOrigin(0.5);
    titleText.setInteractive({ useHandCursor: true });
    this.playlistContainer.add(titleText);
    
    // Title Hover Effect
    titleText.on('pointerover', () => {
        this.tweens.add({
            targets: titleText,
            scale: 1.1,
            duration: 150,
            ease: 'Back.easeOut'
        });
        this.sound.play('menu-click', { volume: 0.3 * this._sfx() });
    });
    titleText.on('pointerout', () => {
        this.tweens.add({
            targets: titleText,
            scale: 1,
            duration: 150,
            ease: 'Back.easeOut'
        });
    });
    
    // Close button (X)
    const closeBtn = this.add.text(panelX + panelWidth / 2 - 25, panelY - panelHeight / 2 + 25, '✕', {
      fontSize: '32px',
      fontFamily: 'Arial',
      color: '#ffffff',
      fontStyle: 'bold'
    });
    closeBtn.setOrigin(0.5);
    closeBtn.setInteractive({ useHandCursor: true });
    closeBtn.on('pointerdown', () => this.hidePlaylistDisplay());
    this.playlistContainer.add(closeBtn);
    
    // Track list area (v2.2: starts lower to make room for the search box)
    const listStartY = panelY - panelHeight / 2 + 126;
    const trackSpacing = 48;
    
    // v2.2 Block 5: rows are (re)built from a filtered list as the player types.
    const renderRows = (tracks) => {
      (this._playlistRowObjs || []).forEach(o => o.destroy());
      const before = this.playlistContainer.length;
      if (!tracks.length) {
        this.playlistContainer.add(this.add.text(panelX, listStartY + 20, 'No matches', { fontSize: '20px', fontFamily: 'Arial', color: '#aaaaaa' }).setOrigin(0.5));
      }
      tracks.forEach((track, index) => {
        const trackY = listStartY + (index * trackSpacing);
      
        // Basic vertical overflow check
        if (trackY > panelY + panelHeight / 2 - 50) return;
      
        const isCurrentTrack = track.key === this.currentTrackKey;
        const trackColor = isCurrentTrack ? '#00ff00' : '#ffffff';
        const trackBgColor = isCurrentTrack ? 0x00ff00 : 0x222222;
        const trackBgAlpha = isCurrentTrack ? 0.35 : 0.15;
      
        // Track background highlight (larger hit area)
        const trackBg = this.add.rectangle(panelX, trackY, panelWidth - 40, 42, trackBgColor, trackBgAlpha);
        trackBg.setStrokeStyle(isCurrentTrack ? 2 : 1, isCurrentTrack ? 0x00ff00 : 0x444444);
        this.playlistContainer.add(trackBg);
      
        // Now Playing indicator
        let displayText = isCurrentTrack ? '▶ ' : '  ';
        displayText += track.title;
      
        const trackText = this.add.text(panelX - panelWidth / 2 + 40, trackY - 9, displayText, {
          fontSize: '16px',
          fontFamily: 'Arial',
          color: trackColor,
          fontStyle: isCurrentTrack ? 'bold' : 'normal'
        });
        trackText.setOrigin(0, 0.5);
        this.playlistContainer.add(trackText);
      
        // Artist name
        const artistText = this.add.text(panelX - panelWidth / 2 + 55, trackY + 11, track.artist, {
          fontSize: '12px',
          fontFamily: 'Arial',
          color: isCurrentTrack ? '#00ff00' : '#888888'
        });
        artistText.setOrigin(0, 0.5);
        this.playlistContainer.add(artistText);
      
        // Input handling
        trackBg.setInteractive({ useHandCursor: true });
        trackBg.on('pointerover', () => {
          if (!isCurrentTrack) {
              trackBg.setFillStyle(0x9d00ff, 0.25);
              this.tweens.add({
                  targets: [trackBg, trackText, artistText],
                  scaleX: 1.02,
                  duration: 100,
                  ease: 'Power1'
              });
          }
          this.sound.play('menu-click', { volume: 0.15 * this._sfx() });
        });
        trackBg.on('pointerout', () => {
          trackBg.setFillStyle(trackBgColor, trackBgAlpha);
          this.tweens.add({
              targets: [trackBg, trackText, artistText],
              scaleX: 1,
              duration: 100,
              ease: 'Power1'
          });
        });
        trackBg.on('pointerdown', () => {
          this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
          this.playSpecificTrack(track);
          this.hidePlaylistDisplay();
          // Resume game if it was paused to open playlist
          if (this.isPaused) {
             this.togglePause();
          }
        });
      });
      this._playlistRowObjs = this.playlistContainer.list.slice(before);
      this.playlistShownKeys = tracks.map(t => t.key);
    };
    this._playlistRowObjs = [];
    renderRows(this.playlist);
    this._playlistSearch?.destroy();
    this._playlistSearch = createOverlayInput(this, {
      x: panelX, y: panelY - panelHeight / 2 + 76, width: panelWidth - 80, height: 32,
      placeholder: 'Search title or artist…',
      onInput: (q) => { if (this.playlistContainer) renderRows(search(this.playlist, q, [{ name: 'title', weight: 2 }, { name: 'artist', weight: 1 }])); }
    });
    
    // Slide in animation
    this.playlistContainer.setAlpha(0);
    this.playlistContainer.setScale(0.95);
    this.tweens.add({
      targets: this.playlistContainer,
      alpha: 1,
      scale: 1,
      duration: 300,
      ease: 'Back.easeOut'
    });
  }
  
  hidePlaylistDisplay() {
    if (!this.playlistDisplayVisible) return;
    this.playlistDisplayVisible = false;
    this._playlistSearch?.destroy();               // v2.2: remove the DOM search box
    this._playlistSearch = null;
    this._playlistRowObjs = [];
    
    const list = this.playlistContainer;           // the one that fades out: opened again meanwhile, playlistContainer is the new one
    this.playlistContainer = null;
    if (!list) return;
    this.tweens.add({ targets: list, alpha: 0, duration: 300, ease: 'Back.easeIn' });
    this.time.delayedCall(300, () => list.destroy());   // not by the tween: a death ends them all, and the list stayed over GAME OVER
  }
  
  createLowHealthEffect() {
    const { width, height } = this.scale;
    
    // Red vignette for low health
    this.lowHealthOverlay = this.add.graphics();
    this.lowHealthOverlay.fillGradientStyle(0xff0000, 0xff0000, 0xff0000, 0xff0000, 0.6, 0, 0, 0.6);
    this.lowHealthOverlay.fillRect(0, 0, width, height);
    this.lowHealthOverlay.setBlendMode(Phaser.BlendModes.ADD);
    this.lowHealthOverlay.setDepth(1900); // Below pause menu/game over but above game
    this.lowHealthOverlay.setAlpha(0);
    
    // Warning Text
    this.lowHealthText = this.add.text(width / 2, 63, '⚠ LOW HEALTH ⚠', {
        fontSize: '24px',
        fontFamily: 'Impact, Arial',
        color: '#ff0000',
        stroke: '#ffffff',
        strokeThickness: 4
    });
    this.lowHealthText.setOrigin(0.5);
    this.lowHealthText.setDepth(1901);
    this.lowHealthText.setAlpha(0);
    this.lowHealthText.setInteractive({ useHandCursor: true });
    
    // Low Health Text Interactions
    this.lowHealthText.on('pointerover', () => {
        this.tweens.add({
            targets: this.lowHealthText,
            scale: 1.2,
            duration: 150,
            ease: 'Back.easeOut'
        });
        this.sound.play('menu-click', { volume: 0.3 * this._sfx() });
    });
    
    this.lowHealthText.on('pointerout', () => {
        this.tweens.add({
            targets: this.lowHealthText,
            scale: 1,
            duration: 150,
            ease: 'Back.easeOut'
        });
    });
    
    this.lowHealthText.on('pointerdown', () => {
        this.sound.play('menu-click', { volume: 0.4 * this._sfx() });
        // Maybe some additional effect when clicking warning? 
        this.cameras.main.shake(200, 0.01);
    });
    
    // Create alarm sound (don't play yet)
    this.warningAlarm = this.sound.add('severe-warning', { loop: true, volume: 0.65 });
    
    // Pulse animation
    this.lowHealthTween = this.tweens.add({
        targets: this.lowHealthOverlay,
        alpha: { from: 0.1, to: 0.4 },
        duration: 500,
        yoyo: true,
        repeat: -1,
        paused: true
    });
    
    this.lowHealthTextTween = this.tweens.add({
        targets: this.lowHealthText,
        alpha: { from: 0.5, to: 1 },
        scale: { from: 1, to: 1.1 },
        duration: 500,
        yoyo: true,
        repeat: -1,
        paused: true
    });
  }
  setLowHealthState(active) {
      if (this.isLowHealth === active) return;
      this.isLowHealth = active;
      
      if (active) {
          if (this.lowHealthTween) this.lowHealthTween.play();
          if (this.lowHealthTextTween) this.lowHealthTextTween.play();
          this.lowHealthOverlay.setVisible(true);
          this.lowHealthText.setVisible(true);
          
          // Start Warning Alarm on loop
          if (this.warningAlarm && !this.warningAlarm.isPlaying) {
              this.warningAlarm.play();
          }
          
          // Initial alert shake
          this.cameras.main.shake(300, 0.01);
      } else {
          // Check if tweens are playing before pausing to prevent errors after killAll()
          if (this.lowHealthTween && this.lowHealthTween.isPlaying()) this.lowHealthTween.pause();
          if (this.lowHealthTextTween && this.lowHealthTextTween.isPlaying()) this.lowHealthTextTween.pause();
          
          this.lowHealthOverlay.setAlpha(0);
          this.lowHealthText.setAlpha(0);
          this.lowHealthOverlay.setVisible(false);
          this.lowHealthText.setVisible(false);
          
          // Stop Warning Alarm
          if (this.warningAlarm && this.warningAlarm.isPlaying) {
              this.warningAlarm.stop();
          }
      }
  }
  
  playPlayerDeath() {
      this.isDying = true; this.pads?.show(false);
      this._overMs = this._runMs();      // when the run ended, for the ghost's score
      this.race?.finish();               // the score is final
      this._clearMarkers();              // they used to fall on, and count as misses, behind GAME OVER

      // Close playlist display if open
      this.hidePlaylistDisplay();
      
      // Play death sound
      this.sound.play('player-death', { volume: 0.6 * this._sfx() });
      
      // Stop gameplay systems immediately
      this.rhythmSystem.stop();
      this.physics.pause();
      
      // Disable low health effect safely BEFORE killing all tweens
      this.setLowHealthState(false);
      
      // Kill all existing tweens to clear the stage for the death sequence
      this.tweens.killAll(); 
      
      if (this.currentTrack) {
          this.currentTrack.stop();
      }
      
      // Dramatic Death Sound Simulation
      this.cameras.main.flash(500, 255, 0, 0); // Red flash
      this.cameras.main.shake(500, 0.02);
      
      this.callouts?.clear();
      this.player.fall();                               // from here on the tweens below move the dancer, not the beat
      const playerSprite = this.player.sprite;
      const playerGlow = this.player.glow, calm = this.stage?.calm;
      
      // Ensure player is on top for the finale
      playerSprite.setDepth(2000);
      playerGlow.setDepth(1999);
      
      // --- PHASE 1: The Ascension (0s - 1.5s) ---
      // Player turns red and floats up slowly
      this.tweens.add({
          targets: [playerSprite, playerGlow],
          y: playerSprite.y - 150,
          rotation: 0.5,
          scale: this.player.size * 1.5,
          duration: 1500,
          ease: 'Sine.easeInOut'
      });
      
      // --- PHASE 2: Destabilization (1.5s - 3.0s) ---
      // Rapid shaking and flickering to simulate data corruption
      this.time.delayedCall(1500, () => {
          if (!calm) this.tweens.add({
              targets: [playerSprite, playerGlow],
              x: '+=15',
              yoyo: true,
              duration: 50,
              repeat: 14 // 1.5 seconds of shaking
          });

          // Flicker: under three times a second (WCAG 2.3.1)
          this.tweens.add({
              targets: [playerSprite, playerGlow],
              alpha: 0.35,
              yoyo: true,
              duration: 180,
              repeat: 3
          });
      });
      
      // --- PHASE 3: The Shatter (3.0s - 4.0s) ---
      // Explode into particles and vanish
      this.time.delayedCall(3000, () => {
          this.juice?.burst(playerSprite.x, playerSprite.y, 0xff3344, 40, { reach: 420, ms: 1000, size: 0.45, depth: 2001 });
          
          // Collapse into a singularity (shrink to 0 with fast spin)
          this.tweens.add({
              targets: [playerSprite, playerGlow],
              scale: 0,
              rotation: 10, // Fast spin
              alpha: 0,
              duration: 900,
              ease: 'Back.easeIn',
              onComplete: () => {
                  // Final death confirmed - show game over screen
                  this.gameOver();
              }
          });
      });
  }
  gameOver() {
      // Clear low health effect
      this.setLowHealthState(false);
      
      // Ensure systems are stopped (redundant safety if coming from playPlayerDeath)
      this.rhythmSystem.stop();
      this.physics.pause();
      
      // Don't pause tweens here if we just finished the death animation, 
      // but we do want to stop any lingering effects
      // this.tweens.pauseAll(); 
      
      if (this.currentTrack && this.currentTrack.isPlaying) {
          this.currentTrack.stop();
      }
      // Save high score and total enemies
      this._saveHighScore();
      store.set('shuffleRushTotalEnemies', store.int('shuffleRushTotalEnemies') + this.enemiesDefeated);
      if (this.tour) { this._stageOver(false); return; }
      
      const { width, height } = this.scale;
      
      // Play game over sound
      this.sound.play('game-over', { volume: 0.5 * this._sfx() });
      this._cornerButtons.forEach(b => b.setVisible(false));      // nothing left to pause
      
      // Dark overlay
      const overlay = this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.85);
      overlay.setDepth(2000);
      const gameOverText = this.add.text(width / 2, height * 0.3, 'GAME OVER', {
          fontSize: '80px',
          fontFamily: 'Impact, Arial',
          color: '#ff0000',
          stroke: '#ffffff',
          strokeThickness: 6
      });
      gameOverText.setOrigin(0.5);
      gameOverText.setDepth(2001);
      gameOverText.setInteractive({ useHandCursor: true });
      gameOverText.on('pointerover', () => {
          this.tweens.add({ targets: gameOverText, scale: 1.1, duration: 150, ease: 'Back.easeOut' });
          this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
      });
      gameOverText.on('pointerout', () => {
          this.tweens.add({ targets: gameOverText, scale: 1, duration: 150, ease: 'Back.easeOut' });
      });
      this.race?.showEnd(gameOverText);
      
      const finalScoreText = this.add.text(width / 2, height * 0.45, `FINAL SCORE: ${this.score}`, {
          fontSize: '40px',
          fontFamily: 'Arial',
          color: '#ffffff'
      });
      finalScoreText.setOrigin(0.5);
      finalScoreText.setDepth(2001);
      finalScoreText.setInteractive({ useHandCursor: true });
      finalScoreText.on('pointerover', () => {
          this.tweens.add({ targets: finalScoreText, scale: 1.1, duration: 150, ease: 'Back.easeOut' });
          this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
      });
      finalScoreText.on('pointerout', () => {
          this.tweens.add({ targets: finalScoreText, scale: 1, duration: 150, ease: 'Back.easeOut' });
      });
      
      // Show if new high score
      if (this.score > this._bestBefore) {
          const newHighScoreText = this.add.text(width / 2, height * 0.52, '★ NEW HIGH SCORE! ★', {
              fontSize: '36px',
              fontFamily: 'Impact, Arial',
              color: '#ffff00',
              stroke: '#ff0000',
              strokeThickness: 4
          });
          newHighScoreText.setOrigin(0.5);
          newHighScoreText.setDepth(2001);
          
          this.tweens.add({
              targets: newHighScoreText,
              scale: { from: 1, to: 1.15 },
              duration: 500,
              yoyo: true,
              repeat: -1
          });
      }
      
      const restartButton = this.add.ellipse(width / 2, height * 0.65, 280, 70, 0x00ff00).setSmoothness(96);
      restartButton.setInteractive({ useHandCursor: true });
      restartButton.setDepth(2001);
      const restartText = this.add.text(width / 2, height * 0.65, 'TRY AGAIN', {
          fontSize: '36px',
          fontFamily: 'Impact, Arial',
          color: '#000000',
          fontStyle: 'bold'
      });
      restartText.setOrigin(0.5);
      restartText.setDepth(2002);
      
      restartButton.on('pointerover', () => {
          this.tweens.add({ targets: [restartButton, restartText], scale: 1.1, duration: 150, ease: 'Back.easeOut' });
          this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
      });
      restartButton.on('pointerout', () => {
          this.tweens.add({ targets: [restartButton, restartText], scale: 1, duration: 150, ease: 'Back.easeOut' });
      });
      
    restartButton.on('pointerdown', () => {
      this.sound.play('menu-click', { volume: 0.3 * this._sfx() });
      this.scene.restart(this.tour ? { stage: this.tour.n } : undefined);
      });
      const menuButton = this.add.ellipse(width / 2, height * 0.8, 280, 70, 0xff0066).setSmoothness(96);
      menuButton.setInteractive({ useHandCursor: true });
      menuButton.setDepth(2001);
      const menuText = this.add.text(width / 2, height * 0.8, 'MAIN MENU', {
          fontSize: '36px',
          fontFamily: 'Impact, Arial',
          color: '#ffffff',
          fontStyle: 'bold'
      });
      menuText.setOrigin(0.5);
      menuText.setDepth(2002);
      
      menuButton.on('pointerover', () => {
          this.tweens.add({ targets: [menuButton, menuText], scale: 1.1, duration: 150, ease: 'Back.easeOut' });
          this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
      });
      menuButton.on('pointerout', () => {
          this.tweens.add({ targets: [menuButton, menuText], scale: 1, duration: 150, ease: 'Back.easeOut' });
      });
      
    menuButton.on('pointerdown', () => {
      this.sound.play('menu-click', { volume: 0.3 * this._sfx() });
      
      // Stop warning alarm immediately
      if (this.warningAlarm) this.warningAlarm.stop();
      
      this.scene.start('MenuScene');
      });
      
      // --- LEADERBOARD SUBMISSION (RIGHT SIDE) ---
      const rightX = width * 0.85;
      const submissionTitle = this.add.text(rightX, height * 0.42, 'LEADERBOARD NAME HERE', {
          fontSize: '24px',
          fontFamily: 'Impact, sans-serif',
          color: '#ffff00',
          stroke: '#ff00ff',
          strokeThickness: 4
      }).setOrigin(0.5).setDepth(2001);

      // Arcade-style glowing box
      const nameBg = this.add.rectangle(rightX, height * 0.52, 200, 60, 0x000000).setDepth(2001);
      nameBg.setStrokeStyle(4, 0x00ffff);
      
      // Box glow effect
      this.tweens.add({
          targets: nameBg,
          lineWidth: 6,
          alpha: 0.8,
          duration: 500,
          yoyo: true,
          repeat: -1
      });
      
      let playerName = store.get('shuffleRushPlayerName') || 'PLAYER';
      const nameDisplay = this.add.text(rightX, height * 0.52, playerName, {
          fontSize: '32px',
          fontFamily: 'Impact, Arial',
          color: '#ffffff',
          letterSpacing: 4
      }).setOrigin(0.5).setDepth(2002);
      
      // Cursor for arcade feel
      const cursor = this.add.text(rightX, height * 0.52 + 25, '_', {
          fontSize: '24px',
          color: '#00ffff'
      }).setOrigin(0.5).setDepth(2002);
      
      this.tweens.add({
          targets: cursor,
          alpha: 0,
          duration: 400,
          yoyo: true,
          repeat: -1
      });

      let isEditing = false;
      
      // Create HTML Input Helper
      const createHTMLInput = (x, y, width, height, initialValue) => {
          const input = document.createElement('input');
          input.type = 'text';
          input.value = initialValue === 'PLAYER' ? '' : initialValue;
          input.placeholder = 'ENTER NAME';
          input.maxLength = 10;
          
          // Style to match game aesthetic
          input.style.position = 'absolute';
          input.style.left = `${x - width/2}px`;
          input.style.top = `${y - height/2}px`;
          input.style.width = `${width}px`;
          input.style.height = `${height}px`;
          input.style.background = '#000000';
          input.style.color = '#ffffff';
          input.style.border = '2px solid #00ffff';
          input.style.fontFamily = 'Impact, sans-serif';
          input.style.fontSize = '24px';
          input.style.textAlign = 'center';
          input.style.outline = 'none';
          input.style.zIndex = '10000';
          input.style.textTransform = 'uppercase';
          
          // typing a name must not press the game's own keys ('-' changed the song behind GAME OVER)
          for (const type of ['keydown', 'keyup', 'keypress']) input.addEventListener(type, (e) => e.stopPropagation());
          document.body.appendChild(input);
          this._nameInput = input;                       // removed with the scene if it is still open then

          // Force focus immediately
          setTimeout(() => {
              input.focus();
              input.click(); // Help trigger keyboard on some mobile browsers
          }, 10);
          
          return input;
      };

      nameBg.setInteractive({ useHandCursor: true });
      nameBg.on('pointerdown', () => {
          if (isEditing) return;
          isEditing = true;
          this.sound.play('menu-click', { volume: 0.3 * this._sfx() });
          nameBg.setStrokeStyle(4, 0xff00ff); // Highlight editing
          nameDisplay.setVisible(false); // Hide Phaser text while editing
          cursor.setVisible(false);
          
          // Calculate screen position for DOM element
          // We need to account for canvas scaling/positioning in the DOM
          const canvas = this.game.canvas;
          const rect = canvas.getBoundingClientRect();
          const scaleX = rect.width / this.scale.width;
          const scaleY = rect.height / this.scale.height;
          
          const domX = rect.left + (rightX * scaleX);
          const domY = rect.top + (height * 0.52 * scaleY);
          const domWidth = 200 * scaleX;
          const domHeight = 60 * scaleY;
          
          const inputElement = createHTMLInput(domX, domY, domWidth, domHeight, playerName);
          
          // Handle blur/enter to finish editing
          const finishEditing = () => {
              if (!isEditing) return; // Already finished
              
              const val = inputElement.value.toUpperCase().substring(0, 10).trim();
              playerName = val === '' ? 'PLAYER' : val;
              nameDisplay.setText(playerName);
              if (val) store.set('shuffleRushPlayerName', playerName);

              // Cleanup
              if (document.body.contains(inputElement)) {
                  document.body.removeChild(inputElement);
              }
              
              isEditing = false;
              nameDisplay.setVisible(true);
              nameBg.setStrokeStyle(4, 0x00ffff);
              cursor.setVisible(false); // Hide cursor when done
          };
          
          inputElement.addEventListener('blur', () => {
              // Small delay to allow click events on submit button to register first
              setTimeout(finishEditing, 200);
          });
          
          inputElement.addEventListener('keydown', (e) => {
              if (e.key === 'Enter') {
                  inputElement.blur();
              }
          });
      });

      const submitBtn = this.add.rectangle(rightX, height * 0.65, 180, 50, 0xff00ff).setDepth(2001);
      submitBtn.setStrokeStyle(3, 0xffffff);
      submitBtn.setInteractive({ useHandCursor: true });
      
      const submitText = this.add.text(rightX, height * 0.65, 'SAVE SCORE', {
          fontSize: '22px',
          fontFamily: 'Impact',
          color: '#ffffff'
      }).setOrigin(0.5).setDepth(2002);

      submitBtn.on('pointerover', () => {
          this.tweens.add({ targets: [submitBtn, submitText], scale: 1.1, duration: 100 });
          this.sound.play('menu-click', { volume: 0.2 * this._sfx() });
      });
      submitBtn.on('pointerout', () => {
          this.tweens.add({ targets: [submitBtn, submitText], scale: 1, duration: 100 });
      });
      submitBtn.on('pointerdown', () => {
          if (isEditing) return;
          this.sound.play('successful-hit', { volume: 0.5 * this._sfx() });
          
          // Save to Leaderboard
          const leaderboard = store.json('shuffleRushLeaderboard', []);
          leaderboard.push({
              name: playerName,
              score: this.score,
              enemies: this.enemiesDefeated,
              date: new Date().toLocaleDateString()
          });
          
          // Sort and keep top 10
          leaderboard.sort((a, b) => b.score - a.score);
          store.set('shuffleRushLeaderboard', JSON.stringify(leaderboard.slice(0, 10)));
          const saved = this._submitRun(playerName);    // v2.2: per-board top 10 + ghost replay (local, and online if configured)
          if (saved && Leaderboard.isRemoteConfigured) {      // v2.5.1: what the world's board says, under the button
              const line = this.add.text(rightX, height * 0.65 + 36, 'SENDING…', {
                  fontSize: '24px',
                  fontFamily: 'Impact, sans-serif',
                  color: '#ffff00',
                  align: 'center'
              }).setOrigin(0.5, 0).setDepth(2002);
              saved.then(r => { if (line.active) line.setText(worldLine(r)); });      // after TRY AGAIN this line is gone, and the answer is not for the new run
          }

          // Visual feedback
          submitText.setText('RECORDED!');
          submitBtn.setFillStyle(0x00ff00);
          submitBtn.disableInteractive();
          nameBg.disableInteractive();
          cursor.destroy();
          
        this.showFeedback('ARCADE LEGEND!', 0x00ff00);
    });
}

celebrateHighScore() {
      this.cameras.main.shake(500, 0.008);              // was 0.8 s at twice this: the next notes were a blur
      this.showFeedback('★ NEW HIGH SCORE! ★', 0xffee33, true);
      this.stage?.confetti(this.scale.width / 2, this.scale.height * 0.3);
            
      // Flash effect with bright colors
      this.cameras.main.flash(300, 255, 255, 0);
  }
  
  // ── v2.6: a stage of the tour ───────────────────────────────────────────────────
  /** A stage has its own backdrop; a player who has turned backdrops off keeps them off. */
  _backdropStyle() { const own = this.registry.get('backdropStyle'); return this.tour && own !== 'off' ? this.tour.stage.backdrop : own; }
  _defeatLine() { return this.tour ? this.tour.title(this.enemiesDefeated) : `ENEMIES DEFEATED: ${this.enemiesDefeated}`; }
  /** The boss is beaten: no more notes, the lights go up, the music goes out, and then the stars. */
  _stageClear() {
    this.isDying = true; this._stageKept = this._keepStage(true); this._clearMarkers(); this._cornerButtons.forEach(b => b.setVisible(false)); this.setLowHealthState(false);
    this.showFeedback('STAGE CLEAR!', 0x7dffa6, true); this.sound.play('healing', { volume: 0.5 * this._sfx() });
    const { width, height } = this.scale; for (let i = 0; i < 6; i++) this.time.delayedCall(i * 200, () => this.juice?.burst(width * (0.12 + 0.152 * i), height * (i % 2 ? 0.26 : 0.4), this.neonColors[i % this.neonColors.length], 20, { reach: 280, ms: 1100, size: 0.4 }));
    if (this.currentTrack) this.tweens.add({ targets: this.currentTrack, volume: 0, duration: 1600 });
    this.time.delayedCall(1800, () => this._stageOver(true));
  }
  /** What a go at a stage leaves behind. A win is kept the moment the boss falls: who closes the page before the stars are shown has won all the same. */
  _keepStage(won) {
    if (won) store.set('shuffleRushTotalEnemies', store.int('shuffleRushTotalEnemies') + this.enemiesDefeated);
    const result = this.tour.result({ won, score: this.score, noFail: this.noFail }); return { result, kept: Tour.save(this.tour.n, result) };
  }
  /** The stars, and where to go from here. */
  _stageOver(won) {
    if (this._stageEnded) return; this._stageEnded = true; this.rhythmSystem.stop(); if (this.currentTrack?.isPlaying) this.currentTrack.stop(); this._cornerButtons.forEach(b => b.setVisible(false));
    if (!won) this.sound.play('game-over', { volume: 0.5 * this._sfx() });
    const { n } = this.tour, { result, kept } = this._stageKept || this._keepStage(won), out = (act) => () => { this.cameras.main.fadeOut(250, 0, 0, 0); this.time.delayedCall(260, act); };
    showStageEnd(this, this.tour, result, kept, { again: out(() => this.scene.restart({ stage: n })), next: n < STAGES.length ? out(() => this.scene.restart({ stage: n + 1 })) : null, map: out(() => this.scene.start('TourScene')) });
  }

  increaseTempo() {
      const tempo = this._raiseTempo();
      if (!tempo) return;
      
      this.showFeedback(`${tempo.doubleTime ? 'DOUBLE TIME' : 'SPEED UP'}!  ${tempo.bpm} BPM`, 0x66ffff, true);
            
      // Sound effect visual (Screen flash)
      this.cameras.main.flash(200, 0, 255, 255);
  }
  _saveHighScore() {
    if (this.tour) return;                             // the endless run's own; a stage keeps its score on the tour's map
    if (this.score > store.int('shuffleRushHighScore')) store.set('shuffleRushHighScore', this.score);
  }
  // ── v2.2: replay recording, ghost race, leaderboard submit ──────────────────────
  /** TIMING and NO-FAIL for this run: from Settings, or (v2.5) in a live race those of the player who opened the room. */
  _rules() { return this.race ? this.race.rules : { timingMode: this.registry.get('timingMode') || 'normal', noFail: this.registry.get('noFail') === true }; }
  _currentRules() { return rulesHash(this._rules()); }

  _startReplayAndGhost() {
    this.replay = new ReplayRecorder({ board: 'endless', rules: this._currentRules() });
    this.replay.start(this.rhythmSystem.nowMs());
    this.ghost = null; this.ghostText = null; this._runSubmitted = false; this._overMs = null;   // the scene instance is reused across restarts
    this.runBoard = 'endless';
    if (this.tour) { this.runBoard = this.replay.board = 'tour:' + this.tour.n; return; }      // no board and no ghost for a stage: nothing of it is sent or stored as a run
    this._loadGhost('endless');
  }

  /** Race the best run on this board (v2.3: chart boards are per song, and local only). */
  _loadGhost(board) {
    if (this.ghostText && this.ghostText.active) this.ghostText.destroy();
    this.ghost = null; this.ghostText = null;
    const mode = this.registry.get('ghostMode') || 'local';
    if (mode === 'off' || this.race) return;           // in a live race the other player's line is there instead
    const source = mode === 'world' && board === 'endless' ? 'remote' : 'local';
    const token = (this._ghostToken = {});              // ignore a late answer after a restart
    Leaderboard.ghost(board, 1, { source, rules: this.replay.rules }).then(g => {
      if (token !== this._ghostToken || !this.sys || !this.sys.isActive() || !g) return;
      this.ghost = g;
      this.ghostText = this.add.text(20, 62, '', {
        fontSize: '18px', fontFamily: 'Arial Black, Arial, sans-serif', color: '#cfe8ff', stroke: '#000000', strokeThickness: 4
      }).setDepth(3000);
      this._ghostShown = null;
      this._updateGhost(true);
    }).catch(() => {});
  }

  /** v2.3: power-up moments for the replay ('D' = DOUBLE DOWN). A pick-up during a pause counts at the pause. */
  _recordFx(code) {
    if (!this.replay || !this.rhythmSystem) return;
    const at = (this.isPaused && this._pausedAtMs != null) ? this._pausedAtMs : this.rhythmSystem.nowMs();
    this.replay.recordFx(at, code);
  }

  _recordJudgment(marker, judgment) {
    this.tour?.count(judgment, this.combo);
    if (!this.replay || !marker) return;
    let lane = this.laneConfig ? this.laneConfig.findIndex(l => l.x === marker.laneX) : 0;
    if (lane < 0) lane = 0;
    this.replay.record(this.rhythmSystem.nowMs(), lane, judgment, this.score);
  }

  _updateGhost(force = false) {
    if (!this.ghost || !this.ghostText || this.isPaused || !this.replay) return;
    const gScore = this.ghost.advance(this._overMs ?? this._runMs());      // your run is over: the ghost's score is the one it had then, also when it loads after that (v2.5.1)
    const lead = this.ghost.lead(this.score);
    const key = gScore + '|' + lead;
    if (!force && key === this._ghostShown) return;     // only touch the text when it changes
    this._ghostShown = key;
    const who = this.ghost.source === 'remote' ? 'WORLD #1' : 'BEST RUN';
    const vs = lead > 0 ? `+${lead} AHEAD` : lead < 0 ? `${lead} BEHIND` : 'TIED';
    this.ghostText.setText(`GHOST · ${who} ${this.ghost.name}: ${gScore}  (${vs})`);
    this.ghostText.setColor(lead >= 0 ? '#9dffb0' : '#ffb3b3');
  }

  /** → a promise of Leaderboard.submitScore's answer (null if it failed), or null when there is no run to save. */
  _submitRun(playerName) {
    if (this._runSubmitted) return null;
    this._runSubmitted = true;
    if (this.chartMode === 'record') { this._saveChartRecording(); return null; }   // v2.3: a recording session isn't ranked
    const replay = this.replay ? this.replay.toJSON(this.rhythmSystem.nowMs()) : null;
    return Leaderboard.submitScore({ name: playerName, score: this.score, enemies: this.enemiesDefeated, board: this.runBoard || 'endless', replay })
      .then(r => { this.lastSubmit = r; console.log(`leaderboard: run saved (local rank ${r.rank || '—'}, online: ${r.remote}${r.remoteRank ? ', world rank #' + r.remoteRank : ''})`); return r; })
      .catch(e => { console.warn('leaderboard: submit failed', e); return null; });
  }

  update(time, delta) {
    this._updateChartSpawns();
    this._renderMarkers();
    this._updateGhost();
    this.race?.step();
    if (this.isPaused || !this.stage) return;
    this._enemyArrives();
    this.powerups?.update(); this.badges?.update();
    if (this.speedWatch?.frame(performance.now())) this._useLiteShow();
    const slow = this.tweens.timeScale;                // hit-stop
    this.stage.update(delta, slow * (this.isDying ? 0.35 : 1));
    const beat = this._songBeat();
    this.player?.update(delta * slow, beat); this.enemy?.update(delta * slow, beat);
    this.callouts.update(delta);
  }

  // ── v2.3: charts (see Charts.js) ─────────────────────────────────────────────────
  /** Song position in ms of the playing track (Phaser computes seek from the audio clock). */
  _songMs() {
    const s = this.currentTrack;
    if (!s || !s.isPlaying || typeof s.seek !== 'number') return null;
    return s.seek * 1000;
  }
  async _loadChartIndex() {
    try { this.chartIndex = (await MediaLibrary.getKV(CHART_INDEX_KEY, [])) || []; } catch (e) { this.chartIndex = []; }
    const playable = (this.playlist || []).filter(t => this.chartIndex.includes(t.key));
    if (!playable.length) {
      this.chartRun = false;
      this.showFeedback('NO CHARTS YET — RANDOM NOTES', 0xffaa00);
      console.log('charts: no saved charts for these songs — Settings ▸ MORE ▸ CHARTS = RECORD to make one');
    }
    return playable.length;
  }
  _onTrackStarted(track) {
    if (this.chartMode === 'record') {
      this._saveChartRecording();                     // the previous song's taps, if any
      this.chartRecorder = new ChartRecorder({ songKey: track.key, title: track.title, artist: track.artist });
      this.showFeedback('● RECORDING A CHART — TAP ALONG', 0xff4466);
      return;
    }
    if (this.chartMode !== 'play') return;
    if (this.chartRun === false && !this.chartIndex.includes(track.key)) { this._chartSongsUsed.add('random'); this._applyRunBoard(); return; }
    this.chartRun = null;                             // no random markers while we look
    const token = (this._chartToken = {});
    MediaLibrary.getKV(chartKvKey(track.key), null).then(chart => {
      if (token !== this._chartToken || !this.sys || !this.sys.isActive()) return;
      const check = chart ? validateChart(chart, this.laneConfig.map(l => l.keys)) : { ok: false, reason: 'no chart for this song' };
      if (!check.ok) {
        this.chartRun = false;                        // random markers for this song
        this._chartSongsUsed.add('random');
        this._applyRunBoard();
        this.showFeedback(chart ? 'CHART UNUSABLE — RANDOM NOTES' : 'NO CHART — RANDOM NOTES', 0xffaa00);
        if (chart) console.warn('charts: ' + track.key + ' — ' + check.reason);
        return;
      }
      const spawner = new ChartSpawner(chart);
      const songMs = this._songMs();
      spawner.reset(songMs != null ? songMs : 0);
      this.chartRun = { key: track.key, chart, spawner, travelMs: (60000 / chart.meta.bpm) * (this.isMobile ? 1.4 : 2.0) };
      this._chartSongsUsed.add(track.key);
      this._applyRunBoard();
      console.log(`charts: playing "${chart.meta.title}" — ${chart.notes.length} notes on ${this.runBoard}`);
    }).catch(() => { if (token === this._chartToken) this.chartRun = false; });
  }
  /** → true when the scene handled it (a chart being played loops until the run ends; a live race is over with its song). */
  _onTrackComplete(track) {
    if (this.race?.on) {
      this.race.finish(); this.isDying = true; this.pads?.show(false);
      this._clearMarkers(); this.callouts?.clear();
      this.gameOver(); return true;
    }
    if (this.chartMode === 'record') { this._saveChartRecording(); return false; }
    if (this.chartMode === 'play' && this.chartRun && this.chartRun.key === track.key) { this.playSpecificTrack(track); return true; }
    return false;
  }
  /** One song from start to finish on its chart → 'chart:<song>'; a mix → 'chart:mixed'. */
  _applyRunBoard() {
    const used = [...this._chartSongsUsed];
    const charts = used.filter(k => k !== 'random');
    const board = !charts.length ? 'endless' : (used.length === 1 ? chartBoard(charts[0]) : 'chart:mixed');
    if (board === this.runBoard) return;
    const fresh = this.runBoard === 'endless' && this.replay && this.replay.events.length === 0;
    this.runBoard = board;
    if (this.replay) this.replay.board = board;
    if (fresh) this._loadGhost(board);
  }
  _updateChartSpawns() {
    const run = this.chartRun;
    if (!run || this.isPaused || this.currentTrackKey !== run.key) return;
    const songMs = this._songMs();
    if (songMs == null) return;
    const travel = run.travelMs * (this.powerups ? this.powerups.travelScale() : 1);
    const due = run.spawner.due(songMs, travel);
    if (!due.length) return;
    const rawNow = this.rhythmSystem.now() * 1000;
    for (const [t, lane, key] of due) {
      if (t < songMs - 200) continue;                 // after a stall: too late to show, skip it
      this._spawnMarker(lane, key, rawNow + (t - songMs), travel);
    }
  }
  _recordChartTap(inputKey, tappedLaneIdx, ageMs = 0) {
    const rec = this.chartRecorder;
    const songMs = this._songMs();
    if (!rec || songMs == null) return;
    let lane = tappedLaneIdx;
    if (lane == null) lane = this.laneConfig.findIndex(l => l.keys.includes(inputKey));
    if (lane == null || lane < 0 || !this.laneConfig[lane]) return;
    const key = inputKey !== 'WILDCARD' && this.laneConfig[lane].keys.includes(inputKey) ? inputKey : this.laneConfig[lane].keys[0];
    // what the player HEARD: the song position minus the calibration offset
    const heard = songMs - ageMs - (this.rhythmSystem.userLatencyMs || 0);
    if (!rec.tap(heard, lane, key)) {
      if (heard > 0 && !rec.fullSaid) { rec.fullSaid = true; this.showFeedback('THE CHART IS FULL — NO MORE NOTES', 0xffaa00); }   // 30 minutes or 20,000 notes
      return;
    }
    const { height } = this.scale;
    this.stage?.shockwave(this.laneConfig[lane].x, height * 0.85, this.laneConfig[lane].color); this.stage?.flashLane(lane);
    if (!this._recText || !this._recText.active) {
      this._recText = this.add.text(20, 100, '', { fontSize: '18px', fontFamily: 'Arial Black, Arial, sans-serif', color: '#ff6688', stroke: '#000000', strokeThickness: 4 }).setDepth(3000);
    }
    this._recText.setText(`● REC ${rec.count} NOTES`);
  }
  /** Saves the current song's taps as its chart (quantised to the detected beat grid). */
  _saveChartRecording() {
    const rec = this.chartRecorder;
    this.chartRecorder = null;
    if (!rec || rec.count < CHART_LIMITS.minNotesToSave) return null;
    const cached = this.detectedBPMs && this.detectedBPMs.get(rec.songKey);
    const grid = cached && typeof cached === 'object' ? cached : null;
    const chart = rec.toChart({ bpm: grid ? grid.bpm : (this.currentBPM || 120), offset: grid ? grid.offset : 0, quantize: grid ? { division: 4 } : null });
    const check = validateChart(chart, this.laneConfig.map(l => l.keys));
    if (!check.ok) { console.warn('charts: recording not saved — ' + check.reason); return null; }
    // SAVED is said once the chart and the list of charts are stored, not before (setKV answers false, it does not throw)
    const run = this._chartSongsUsed;                 // a new one for every run: an answer that comes after a restart changes nothing there
    storeChart(MediaLibrary, rec.songKey, chart).catch(e => { console.warn('charts: save failed', e); return false; }).then(stored => {
      const here = this.sys && this.sys.isActive() && run === this._chartSongsUsed;
      if (stored) {
        console.log(`charts: saved ${chart.notes.length} notes for "${chart.meta.title}" (${chartKvKey(rec.songKey)})`);
        if (here) this.showFeedback(`CHART SAVED · ${chart.notes.length} NOTES`, 0x00ffcc);
        return;
      }
      console.warn(`charts: the browser did not store the recording for "${chart.meta.title}"`);
      if (!here) return;
      // the taps are not lost yet: unless the next song has begun, they go back and the next save tries again
      if (!this.chartRecorder && this.chartMode === 'record') this.chartRecorder = rec;
      this.showFeedback('CHART NOT SAVED — THE BROWSER DID NOT STORE IT', 0xffaa00);
    });
    return chart;
  }

  /** v2.1 — position every live marker from the conductor clock; sweep misses. */
  _renderMarkers() {
    if (this.isPaused || this.isDying || !this.beatMarkers || !this.beatMarkers.length) return;
    const now = this.rhythmSystem.nowMs();
    const missAfterMs = 300 * (this.powerups ? this.powerups.windowScale() : 1) * (this.timingScale || 1);
    for (let i = this.beatMarkers.length - 1; i >= 0; i--) {
      const m = this.beatMarkers[i];
      if (m.hit || !m.sprite || !m.sprite.active) continue;
      const remaining = m.targetTime - now;
      if (remaining < -missAfterMs) {
        this.handleMiss(m);
        if (this.isDying) return;                        // it ended the run, and the notes this loop goes through are gone
        continue;
      }
      const p = ConductorMath.markerProgress(m.targetTime, now, m.travelTime);
      m.sprite.setVisible(p > 0);                        // not on its way yet: see the landing beat in _spawnOnBeat
      m.sprite.setScale(Math.min(1, 0.55 + p * 4));      // pops in over the first tenth of the fall
      m.sprite.y = m.spawnY + (m.targetY - m.spawnY) * p;
      if (this.tour) m.sprite.setAlpha(this.tour.alpha(p));
    }
  }
}

