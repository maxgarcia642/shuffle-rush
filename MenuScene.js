import Phaser from 'phaser';
import ThemeManager from './ThemeManager.js';
import { store } from './SafeStorage.js';
import MenuShow from './MenuShow.js';
import { useStandIns } from './StandIns.js';
import { ensureDancers } from './Uploads.js';
import Leaderboard from './LeaderboardService.js';
import { BUILT_IN_SONGS } from './GameScene.js';
import { openRaceRoom, RACE_COLOUR } from './RaceView.js';
import GlassUI from './GlassUI.js';
import { STAGES, Tour } from './Tour.js';
export default class MenuScene extends Phaser.Scene {
  constructor() {
    super({ key: 'MenuScene' });
  }
  
  
  
  
  preload() {
    // Load multiple silhouette variations for dynamic swapping
    this.load.image('beat-circle', 'assets/beatcircleui.png');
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
    this.load.audio('bgm-menu', 'assets/back-2-back-by-one-wave.mp3');
    this.load.audio('menu-click', 'assets/menu-click-by-leszek_szary-of-freesound_community.mp3');
    useStandIns(this);
  }
  create() {
    // Seamless Music Logic
    let music = this.sound.get('bgm-menu');
    if (!music) {
        music = this.sound.add('bgm-menu', { loop: true, volume: 0.5 });
        music.play();
    } else if (!music.isPlaying) {
        music.play();
        music.volume = 0.5; // Reset volume in case it was faded out previously
    }
    const { width, height } = this.scale;
    ThemeManager.init(this.registry);
    this.colors = ThemeManager.menuPalette();
    // the sky, the lights and the dancers, on the beat of the menu song
    this.show = new MenuShow(this, { dancers: true });
    // your own pictures and GIFs join in as soon as they are ready
    ensureDancers(this.game);

    // Big bold title - SHUFFLE RUSH
    const titleStyle = {
      fontSize: '120px',
      fontFamily: 'Impact, "Helvetica Neue", sans-serif',
      color: '#ffffff',
      fontStyle: 'bold',
      letterSpacing: '4px'
    };
    this.title = this.add.text(width / 2, height * 0.25, 'SHUFFLE\nRUSH', titleStyle);
    this.title.setOrigin(0.5);
    this.title.setAlign('center');
    this.title.setLineSpacing(10);
    this.title.setPadding(24, 24, 24, 24).setShadow(0, 7, 'rgba(0,0,0,0.35)', 16, false, true);
    this.title.setInteractive({ useHandCursor: true });
    
    // Title hover effect
    this.title.on('pointerover', () => {
        this.tweens.add({ targets: this.title, scale: 1.15, duration: 150, ease: 'Back.easeOut' });
        this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    this.title.on('pointerout', () => {
        this.tweens.add({ targets: this.title, scale: 1, duration: 150, ease: 'Back.easeOut' });
    });
    
    // Subtle title pulse
    this.tweens.add({
      targets: this.title,
      scale: { from: 1, to: 1.02 },
      duration: 1200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
    // Tagline
    const taglineStyle = {
      fontSize: '28px',
      fontFamily: '"Helvetica Neue", Arial, sans-serif',
      color: '#ffffff',
      fontStyle: 'normal'
    };
    
    this.tagline = this.add.text(width / 2, height * 0.45, 'Dodge to the Beat. Rush the Rhythm.', taglineStyle);
    this.tagline.setOrigin(0.5);
    this.tagline.setPadding(10, 8, 10, 8).setShadow(0, 2, 'rgba(0,0,0,0.45)', 6, false, true);
    
    // Interactive hover pop for Tagline
    this.tagline.setInteractive();
    this.tagline.on('pointerover', () => {
        this.tweens.add({ targets: this.tagline, scale: 1.15, duration: 150, ease: 'Back.easeOut' });
        this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    this.tagline.on('pointerout', () => {
        this.tweens.add({ targets: this.tagline, scale: 1, duration: 150, ease: 'Back.easeOut' });
    });
    // Add smooth 3D levitation to tagline
    this.tweens.add({
      targets: this.tagline,
      y: this.tagline.y - 5,
      duration: 3500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
    this.tweens.add({
      targets: this.tagline,
      x: this.tagline.x + 5,
      rotation: 0.02,
      duration: 4500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
      delay: 500
    });
    // Glossy white button with pink text (iPod style)
    const buttonBg = this.add.ellipse(width / 2, height * 0.65, 280, 75, 0xffffff).setSmoothness(96);
    buttonBg.setInteractive({ useHandCursor: true });
    // Glossy highlight on button
    const buttonHighlight = this.add.ellipse(width / 2, height * 0.65 - 8, 240, 30, 0xffffff, 0.4).setSmoothness(96);
    const buttonText = this.add.text(width / 2, height * 0.65, 'START', {
      fontSize: '42px',
      fontFamily: 'Impact, sans-serif',
      color: '#ff0066',
      fontStyle: 'bold'
    });
    buttonText.setOrigin(0.5);

    // Button interactions
    buttonBg.on('pointerover', () => {
      this.tweens.add({
        targets: [buttonBg, buttonHighlight, buttonText],
        scale: 1.08,
        duration: 150,
        ease: 'Back.easeOut'
      });
      this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    buttonBg.on('pointerout', () => {
      this.tweens.add({
        targets: [buttonBg, buttonHighlight, buttonText],
        scale: 1,
        duration: 150
      });
    });
    buttonBg.on('pointerdown', () => {
      this.sound.play('menu-click', { volume: 0.3 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
      this._startGame();
    });
    
    // Credits button
    const creditsButton = this.add.text(width - 20, height - 20, 'CREDITS', {
      fontSize: '20px',
      fontFamily: '"Helvetica Neue", sans-serif',
      color: '#ffffff',
      fontStyle: 'bold'
    });
    creditsButton.setOrigin(1, 1);
    creditsButton.setInteractive({ useHandCursor: true });
    creditsButton.setAlpha(0.7);
    
    creditsButton.on('pointerover', () => {
      creditsButton.setAlpha(1);
      this.tweens.add({
        targets: creditsButton,
        scale: 1.1,
        duration: 150
      });
    });
    
    creditsButton.on('pointerout', () => {
      creditsButton.setAlpha(0.7);
      this.tweens.add({
        targets: creditsButton,
        scale: 1,
        duration: 150
      });
    });
    
    creditsButton.on('pointerdown', () => {
      this.sound.play('menu-click', { volume: 0.3 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
      this.cameras.main.fadeOut(400, 255, 0, 102);
      this.time.delayedCall(400, () => {
        this.scene.start('CreditsScene');
      });
    });
    
    // Instructions at bottom
    // Stats display
    const highScore = store.int('shuffleRushHighScore');
    const totalEnemies = store.int('shuffleRushTotalEnemies');
    
    const statsStyle = {
      fontSize: '22px',
      fontFamily: '"Helvetica Neue", Arial, sans-serif',
      color: '#ffffff',
      align: 'center',
      stroke: '#000000',
      strokeThickness: 3
    };
    
    this.statsText = this.add.text(
      width / 2,
      height * 0.835,
      `HIGH SCORE: ${highScore}\nENEMIES DEFEATED: ${totalEnemies}`,
      statsStyle
    );
    this.statsText.setOrigin(0.5);
    this.statsText.setLineSpacing(8);
    this.statsText.setAlpha(0.9);
    
    // Pulse effect for stats (store reference to pause/resume)
    this.statsPulse = this.tweens.add({
      targets: this.statsText,
      scale: { from: 1, to: 1.05 },
      duration: 2000,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
    
    // Interactive hover pop for Stats
    this.statsText.setInteractive();
    this.statsText.on('pointerover', () => {
        if (this.statsPulse) this.statsPulse.pause();
        this.tweens.add({ targets: this.statsText, scale: 1.2, duration: 150, ease: 'Back.easeOut' });
        this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    this.statsText.on('pointerout', () => {
        this.tweens.add({ 
            targets: this.statsText, 
            scale: 1, 
            duration: 150, 
            ease: 'Back.easeOut',
            onComplete: () => { if (this.statsPulse) this.statsPulse.resume(); }
        });
    });
    
    const instructionsStyle = {
      fontSize: '18px',
      fontFamily: '"Helvetica Neue", Arial, sans-serif',
      color: '#ffffff',
      align: 'center'
    };
    
    this.instructions = this.add.text(
      width / 2,
      height * 0.915,
      'Press ANY KEY or TAP to hit the beat!' + (this.sys.game.device.os.desktop ? '\nENTER: start      T: the tour' : ''),
      instructionsStyle
    );
    this.instructions.setOrigin(0.5);
    this.instructions.setAlpha(0.85);
    
    // Interactive hover pop for Instructions
    this.instructions.setInteractive();
    this.instructions.on('pointerover', () => {
        this.tweens.add({ targets: this.instructions, scale: 1.15, duration: 150, ease: 'Back.easeOut' });
        this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    this.instructions.on('pointerout', () => {
        this.tweens.add({ targets: this.instructions, scale: 1, duration: 150, ease: 'Back.easeOut' });
    });
    // DANCER LAB Button (Bottom Left) - Redesigned Hexagon
    // Positions are where v1 VISIBLY drew these hexes (its polygon maths rendered them
    // 60×70 px up-left of the nominal point — see createHexButton). Layout unchanged.
    // v2.6: the tour, under START
    GlassUI.button(this, width / 2, height * 0.65 + 70, 270, 50, `THE TOUR  ${Tour.total()}/${STAGES.length * 3} ★`, { color: 0x5a2bd0, fontSize: '24px', onClick: () => this._openTour() });
    // v2.6: the menu from the keyboard. Not while a window is open: those lie at depth 2000.
    this.input.keyboard?.on('keydown', (e) => {
      if (e.repeat || this.children.list.some(o => o.depth >= 2000)) return;
      if (e.code === 'Enter' || e.code === 'NumpadEnter') { this.sound.play('menu-click', { volume: 0.3 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) }); this._startGame(); } else if (e.code === 'KeyT') this._openTour();
    });
    this.createHexButton(90, height - 140, 'DANCER\nLAB', 0x00ffff, () => {
      this.cameras.main.fadeOut(400, 0, 255, 255);
      this.time.delayedCall(400, () => {
        this.scene.start('ImageUploadScene');
      });
    });
    
    // SETTINGS Button (next to Dancer Lab) — v2
    this.createHexButton(240, height - 140, 'SETTINGS', 0xb967ff, () => {
      this.cameras.main.fadeOut(400, 185, 103, 255);
      this.time.delayedCall(400, () => {
        this.scene.start('SettingsScene');
      });
    });
    
    // LEADERBOARD Button (Bottom Right) - Rectangle Design
    this.createLeaderboardButton(width - 100, height - 120);
    
    // v2.5: LIVE RACE goes through the online board's connection, so it is there only when one is set up
    if (Leaderboard.isRemoteConfigured) {
      this.createLeaderboardButton(width - 260, height - 120, 'LIVE RACE', RACE_COLOUR, () =>
        openRaceRoom(this, { songs: BUILT_IN_SONGS.map(s => s.key), onStart: (race) => this._startGame({ race }) }));
    }

    // DONATE Button (Top Right)
    this.createDonateButton(width - 120, 40);
    
    // Fade in
    this.cameras.main.fadeIn(500, 255, 0, 102); // Fade from pink
  }
  
  _openTour() {
    this.sound.play('menu-click', { volume: 0.3 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    this.cameras.main.fadeOut(300, 0, 0, 0); this.time.delayedCall(300, () => this.scene.start('TourScene'));
  }

  /** Fades the menu and its music out and starts a run. data: { race } for a live race, nothing for a run alone. */
  _startGame(data) {
    this.cameras.main.fadeOut(400, 255, 0, 102); // Fade to pink

    // Fade out music when starting game
    const music = this.sound.get('bgm-menu');
    if (music && music.isPlaying) {
        this.tweens.add({
            targets: music,
            volume: 0,
            duration: 400
        });
    }

    this.time.delayedCall(400, () => {
      if (music) music.stop();
      this.scene.start('GameScene', data);
    });
  }

  createHexButton(x, y, label, color, callback) {
    // Hexagon dimensions
    const hexRadius = 70;
    const hexPoints = [];
    // v2.1 fix: Phaser Polygon points are relative to the shape's TOP-LEFT, not its centre.
    // v1 passed centred points, so every hex rendered 60×70 px up-left of (x, y) while its
    // bounds/label/hit-area maths assumed (x, y). Points now span 0..width/0..height, so the
    // hexagon is drawn centred on (x, y) and the same points serve as the hit area.
    const hexHalfW = Math.cos(Math.PI / 6) * hexRadius;   // 60.62
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 3) * i - Math.PI / 2;
      hexPoints.push({
        x: Math.cos(angle) * hexRadius + hexHalfW,
        y: Math.sin(angle) * hexRadius + hexRadius
      });
    }
    
    const glow = this.add.polygon(x, y, hexPoints, color, 0.4);
    glow.setScale(1.15);
    glow.setBlendMode(Phaser.BlendModes.ADD);
    glow.setDepth(9);
    
    this.tweens.add({
      targets: glow,
      alpha: { from: 0.3, to: 0.6 },
      scale: { from: 1.15, to: 1.25 },
      duration: 1500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
    
    const bg = this.add.polygon(x, y, hexPoints, 0x000000, 0.8);
    bg.setStrokeStyle(4, color, 1);
    bg.setDepth(10);
    // Hit area = the same top-left-relative points (Phaser tests hit areas in local space).
    bg.setInteractive(new Phaser.Geom.Polygon(hexPoints), Phaser.Geom.Polygon.Contains);
    bg.input.cursor = 'pointer';
    
    const accent = this.add.polygon(x, y, hexPoints, color, 0.15);
    accent.setScale(0.85);
    accent.setDepth(10);
    
    // (v1 offset the DANCER LAB label by -55/-70 to chase the mis-rendered hex; with the
    // polygon now drawn at (x, y) every label is simply centred on its hexagon.)
    const text = this.add.text(x, y, label, {
      fontSize: (label === 'DANCER\nLAB') ? '28px' : '20px',
      fontFamily: 'Impact, sans-serif',
      color: '#ffffff', stroke: '#0b0616', strokeThickness: 4,      // v2.6: white on dark; in the colour of its frame it was hard to read
      fontStyle: 'bold',
      align: 'center',
      lineSpacing: -2
    });
    text.setOrigin(0.5);
    text.setDepth(11);
    
    bg.on('pointerover', () => {
      this.tweens.add({ targets: [bg, accent, text], scale: 1.1, duration: 200, ease: 'Back.easeOut' });
      this.tweens.add({ targets: glow, scale: 1.35, alpha: 0.8, duration: 200 });
      bg.setFillStyle(color, 0.3);
      bg.setStrokeStyle(5, 0xffffff, 1);
      text.setColor('#ffffff');
      this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    
    bg.on('pointerout', () => {
      this.tweens.add({ targets: [bg, accent, text], scale: 1, duration: 200 });
      this.tweens.add({ targets: glow, scale: 1.15, alpha: 0.4, duration: 200 });
      bg.setFillStyle(0x000000, 0.8);
      bg.setStrokeStyle(4, color, 1);
      text.setColor('#ffffff');
    });
    
    bg.on('pointerdown', () => {
      this.sound.play('menu-click', { volume: 0.3 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
      callback();
    });
  }

  createLeaderboardButton(x, y, label = 'LEADERBOARD', color = 0xff00ff, onClick = () => this.showLeaderboard()) {
    const width = 140;
    const height = 80;
    const textColor = '#ffffff';                       // v2.6: see createHexButton
    
    // Glow layer
    const glow = this.add.rectangle(x, y, width + 10, height + 10, color, 0.4);
    glow.setBlendMode(Phaser.BlendModes.ADD);
    glow.setDepth(9);
    
    this.tweens.add({
      targets: glow,
      alpha: { from: 0.3, to: 0.6 },
      scaleX: { from: 1, to: 1.1 },
      scaleY: { from: 1, to: 1.1 },
      duration: 1500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
    
    // Main background
    const bg = this.add.rectangle(x, y, width, height, 0x000000, 0.8);
    bg.setStrokeStyle(4, color, 1);
    bg.setDepth(10);
    bg.setInteractive({ useHandCursor: true });
    
    // Inner accent
    const accent = this.add.rectangle(x, y, width - 10, height - 10, color, 0.15);
    accent.setDepth(10);
    
    const text = this.add.text(x, y, label, {
      fontSize: '20px',
      fontFamily: 'Impact, sans-serif',
      color: textColor,
      fontStyle: 'bold',
      align: 'center',
      lineSpacing: -2
    });
    text.setOrigin(0.5);
    text.setDepth(11);
    
    bg.on('pointerover', () => {
      this.tweens.add({ targets: [bg, accent, text], scale: 1.1, duration: 200, ease: 'Back.easeOut' });
      this.tweens.add({ targets: glow, scaleX: 1.2, scaleY: 1.2, alpha: 0.8, duration: 200 });
      bg.setFillStyle(color, 0.3);
      bg.setStrokeStyle(5, 0xffffff, 1);
      text.setColor('#ffffff');
      this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    
    bg.on('pointerout', () => {
      this.tweens.add({ targets: [bg, accent, text], scale: 1, duration: 200 });
      this.tweens.add({ targets: glow, scaleX: 1, scaleY: 1, alpha: 0.4, duration: 200 });
      bg.setFillStyle(0x000000, 0.8);
      bg.setStrokeStyle(4, color, 1);
      text.setColor(textColor);
    });
    
    bg.on('pointerdown', () => {
      this.sound.play('menu-click', { volume: 0.3 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
      onClick();
    });
  }

  /** The best runs of this device. v2.5.1: with an online board, the world's ten best stand next to them. */
  showLeaderboard() {
    const { width, height } = this.scale;
    const online = Leaderboard.isRemoteConfigured;
    const listWidth = 350, mineX = online ? width/2 - 400 : width/2 - listWidth/2, worldX = width/2 + 50;      // x: a list's left edge
    const container = this.add.container(0, 0).setDepth(2000);
    
    const overlay = this.add.rectangle(width/2, height/2, width, height, 0x000000, 0.85).setInteractive();
    container.add(overlay);
    
    const panelWidth = online ? 940 : 550;
    const panelHeight = 650;
    const panel = this.add.rectangle(width/2, height/2, panelWidth, panelHeight, 0x111111);
    panel.setStrokeStyle(4, 0xff00ff);
    container.add(panel);
    
    const title = this.add.text(width/2, height/2 - panelHeight/2 + 50, 'HALL OF FAME', {
        fontSize: '48px',
        fontFamily: 'Impact, sans-serif',
        color: '#ff00ff'
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    
    title.on('pointerover', () => {
        this.tweens.add({ targets: title, scale: 1.1, duration: 150, ease: 'Back.easeOut' });
        this.sound.play('menu-click', { volume: 0.3 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    title.on('pointerout', () => {
        this.tweens.add({ targets: title, scale: 1, duration: 150, ease: 'Back.easeOut' });
    });
    
    container.add(title);
    
    // List Mask Area
    const listY = height/2 - panelHeight/2 + 120;
    const listHeight = panelHeight - 220;
    const listMask = this.add.graphics();
    listMask.fillStyle(0xffffff);
    listMask.fillRect(width/2 - panelWidth/2, listY, panelWidth, listHeight);
    listMask.setVisible(false); // Hide the source graphics
    const mask = listMask.createGeometryMask();

    const listContainer = this.add.container(0, 0);
    listContainer.setMask(mask);
    container.add([listMask, listContainer]);

    const row = (x, i, entry) => {
        const y = listY + (i * 45);
        const rankText = this.add.text(x, y, `${i+1}.`, { fontSize: '20px', color: '#ff00ff', fontFamily: 'Impact' });
        const nameText = this.add.text(x + 50, y, entry.name.toUpperCase(), { fontSize: '20px', color: '#ffffff', fontFamily: 'Arial' });
        const scoreText = this.add.text(x + listWidth, y, entry.score.toLocaleString(), { fontSize: '20px', color: '#00ffff', fontFamily: 'Impact' }).setOrigin(1, 0);
        nameText.setScale(Math.min(1, (listWidth - 62 - scoreText.width) / Math.max(1, nameText.width)), 1);     // a name from elsewhere can be wide: it never runs into the score
        return [rankText, nameText, scoreText];
    };
    const note = (x, words) => this.add.text(x + listWidth/2, height/2, words, { fontSize: '24px', fontFamily: 'Arial', color: '#888888' }).setOrigin(0.5);

    const refreshList = () => {
        listContainer.removeAll(true);
        const saved = store.json('shuffleRushLeaderboard', []), known = new Set(saved.map(e => `${e && e.name}|${e && e.score}`));
        // the runs of this device: the old list, and what Settings shows (they can differ)
        const leaderboard = [...saved, ...recent.filter(e => !known.has(`${e.name}|${e.score}`))]
            .filter(e => e && Number.isFinite(Number(e.score)))
            .map(e => ({ ...e, name: String(e.name || 'PLAYER'), score: Number(e.score) }))
            .sort((x, y) => y.score - x.score).slice(0, 20);
        
        if (leaderboard.length === 0) {
            listContainer.add(note(mineX, 'NO RECORDS YET'));
            return 0;
        } else {
            leaderboard.forEach((entry, i) => listContainer.add(row(mineX, i, entry)));
            return leaderboard.length * 45;
        }
    };

    let recent = [], totalListHeight = 0, cleared = false;     // cleared: CLEAR was tapped before the list had been read
    totalListHeight = refreshList();
    Leaderboard.top10('endless').then(rows => { if (!container.scene || !rows.length || cleared) return; recent = rows; totalListHeight = refreshList(); }).catch(() => {});

    if (online) {
        const heading = (x, words) => this.add.text(x + listWidth/2, listY - 26, words, { fontSize: '22px', fontFamily: 'Impact, sans-serif', color: '#ffe27a' }).setOrigin(0.5);
        const waiting = note(worldX, 'LOADING…');
        container.add([heading(mineX, 'THIS DEVICE'), heading(worldX, 'WORLD'), this.add.rectangle(width/2, listY + listHeight/2, 2, listHeight, 0xff00ff, 0.35), waiting]);
        Leaderboard.top10('endless', { source: 'remote' }).then(rows => {
            if (!container.scene) return;              // closed before the answer came
            waiting.setText(rows.length ? '' : { online: 'NO RECORDS YET', disabled: 'COMING SOON' }[Leaderboard.status] || 'NO CONNECTION');
            rows.forEach((entry, i) => container.add(row(worldX, i, entry)));       // ten at most: they fit without scrolling
        });
    }

    // Scrolling Logic
    let isDragging = false;
    let startY = 0;
    let startScrollY = 0;

    const onPointerMove = (pointer) => {
        if (!isDragging || totalListHeight <= listHeight) return;
        const diff = pointer.y - startY;
        let newY = startScrollY + diff;
        
        const minY = -(totalListHeight - listHeight);
        if (newY > 0) newY = 0;
        if (newY < minY) newY = minY;
        
        listContainer.y = newY;
    };

    const onPointerUp = () => {
        isDragging = false;
    };

    overlay.on('pointerdown', (pointer) => {
        isDragging = true;
        startY = pointer.y;
        startScrollY = listContainer.y;
    });

    this.input.on('pointermove', onPointerMove);
    this.input.on('pointerup', onPointerUp);

    // Mouse Wheel
    const onWheel = (pointer, gameObjects, deltaX, deltaY, deltaZ) => {
        if (totalListHeight <= listHeight) return;
        let newY = listContainer.y - deltaY;
        const minY = -(totalListHeight - listHeight);
        if (newY > 0) newY = 0;
        if (newY < minY) newY = minY;
        listContainer.y = newY;
    };
    this.input.on('wheel', onWheel);
    
    // Buttons
    const btnY = height/2 + panelHeight/2 - 50;
    
    const closeBtn = this.add.text(online ? width/2 : width/2 - 80, btnY, 'CLOSE', {
        fontSize: '32px',
        fontFamily: 'Impact',
        color: '#ffffff'
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    
    closeBtn.on('pointerover', () => {
        closeBtn.setScale(1.1);
        this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    closeBtn.on('pointerout', () => closeBtn.setScale(1));
    closeBtn.on('pointerdown', () => {
        this.sound.play('menu-click', { volume: 0.3 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
        // Clean up all listeners
        this.input.off('wheel', onWheel);
        this.input.off('pointermove', onPointerMove);
        this.input.off('pointerup', onPointerUp);
        container.destroy();
    });
    
    // next to the world's list it stands under the one that it clears
    const clearBtn = this.add.text(online ? mineX + listWidth/2 : width/2 + 80, btnY, 'CLEAR', {
        fontSize: '32px',
        fontFamily: 'Impact',
        color: '#ff0000'
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    
    let confirmClear = false;
    let clearTimer = null;

    clearBtn.on('pointerover', () => {
        clearBtn.setScale(1.1);
        this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    clearBtn.on('pointerout', () => clearBtn.setScale(1));
    clearBtn.on('pointerdown', () => {
        this.sound.play('menu-click', { volume: 0.3 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
        
        if (!confirmClear) {
            confirmClear = true;
            clearBtn.setText('SURE?');
            clearBtn.setColor('#ffff00');
            
            // Reset after 3 seconds if not clicked again
            if (clearTimer) clearTimer.remove();
            clearTimer = this.time.delayedCall(3000, () => {
                confirmClear = false;
                if (clearBtn.scene) {
                    clearBtn.setText('CLEAR');
                    clearBtn.setColor('#ff0000');
                }
            });
        } else {
            // Actually clear
            store.remove('shuffleRushLeaderboard'); recent = []; cleared = true;
            Leaderboard.clearLocal('endless');
            totalListHeight = refreshList();
            listContainer.y = 0;
            confirmClear = false;
            clearBtn.setText('CLEARED!');
            clearBtn.setColor('#00ff00');
            clearBtn.disableInteractive();
            
            if (clearTimer) clearTimer.remove();
            this.time.delayedCall(2000, () => {
                if (clearBtn.scene) {
                    clearBtn.setText('CLEAR');
                    clearBtn.setColor('#ff0000');
                    clearBtn.setInteractive();
                }
            });
        }
    });

    container.add([closeBtn, clearBtn]);
  }
  
  
  
  
  
  
  
  
  update(time, delta) { this.show?.update(delta); }

  createDonateButton(x, y) {
    const color = 0xffff00; // Yellow
    const width = 200;
    const height = 40;
    
    const container = this.add.container(x, y);
    
    // Glow layer
    const glow = this.add.rectangle(0, 0, width + 8, height + 8, color, 0.4);
    glow.setBlendMode(Phaser.BlendModes.ADD);
    glow.setDepth(9);
    
    this.tweens.add({
      targets: glow,
      alpha: { from: 0.2, to: 0.5 },
      scaleX: { from: 1, to: 1.05 },
      scaleY: { from: 1, to: 1.05 },
      duration: 2000,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
    
    const bg = this.add.rectangle(0, 0, width, height, 0x000000, 0.8);
    bg.setStrokeStyle(2, color, 1);
    bg.setDepth(10);
    bg.setInteractive({ useHandCursor: true });
    
    const text = this.add.text(0, 0, '☕ DONATE / BUY TEA', {
      fontSize: '14px',
      fontFamily: 'Impact, sans-serif',
      color: '#ffff00',
      fontStyle: 'bold'
    });
    text.setOrigin(0.5);
    text.setDepth(11);
    
    container.add([glow, bg, text]);
    
    bg.on('pointerover', () => {
      this.tweens.add({ targets: [bg, text], scale: 1.05, duration: 150, ease: 'Back.easeOut' });
      this.tweens.add({ targets: glow, scale: 1.15, alpha: 0.7, duration: 150 });
      bg.setFillStyle(color, 0.2);
      bg.setStrokeStyle(4, 0xffffff, 1);
      text.setColor('#ffffff');
      this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    
    bg.on('pointerout', () => {
      this.tweens.add({ targets: [bg, text], scale: 1, duration: 150 });
      this.tweens.add({ targets: glow, scale: 1, alpha: 0.4, duration: 150 });
      bg.setFillStyle(0x000000, 0.8);
      bg.setStrokeStyle(2, color, 1);
      text.setColor('#ffff00');
    });
    
    bg.on('pointerdown', (pointer) => {
      pointer.event.stopPropagation();
      this.sound.play('menu-click', { volume: 0.3 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    
    // Use pointerup for better mobile compatibility
    bg.on('pointerup', (pointer) => {
      pointer.event.stopPropagation();
      
      const url = 'https://buymeacoffee.com/maxgarcia642';
      const copyToClipboard = (text) => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          return navigator.clipboard.writeText(text);
        } else {
          // Fallback
          const textArea = document.createElement("textarea");
          textArea.value = text;
          textArea.style.position = "fixed";
          document.body.appendChild(textArea);
          textArea.focus();
          textArea.select();
          return new Promise((resolve, reject) => {
            try {
              document.execCommand('copy');
              resolve();
            } catch (err) {
              reject(err);
            } finally {
              document.body.removeChild(textArea);
            }
          });
        }
      };

      copyToClipboard(url).then(() => {
          // Show "COPIED!" feedback
          const originalText = text.text;
          text.setText('LINK COPIED!');
          text.setColor('#00ff00');
          bg.setStrokeStyle(4, 0x00ff00, 1);
          
          this.time.delayedCall(2000, () => {
              if (text.scene) {
                  text.setText(originalText);
                  text.setColor('#ffff00');
                  bg.setStrokeStyle(2, 0xffff00, 1);
              }
          });
      }).catch(err => {
          console.error('Failed to copy', err);
          // If copy fails, fallback to open (last resort) but only on desktop to be safe
          if (!this.sys.game.device.os.android && !this.sys.game.device.os.iOS) {
              window.open(url, '_blank');
          }
      });
    });
  }
}
