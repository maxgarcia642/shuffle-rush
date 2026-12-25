

import Phaser from 'phaser';
import { search } from './SearchIndex.js';
import { createOverlayInput } from './DomInput.js';
import { LIMITS, validateFile } from './MediaPipeline.js';
import { ensureStageArt } from './StageArt.js';
import PixelEditor, { pixelPictures } from './PixelEditor.js';
import { makePack, readPack, addPack } from './DancerPack.js';
import { ensureDancer, ensureDancers, forgetDancer, dropDancerArt, shrinkPicture, gifPictures, saveVideo, deleteVideo, videoThumb, videoRole, clearRoles, clock, ONLY_HERE, CANT_PLAY, decodeSong, ensureSong } from './Uploads.js';
import { parseGIF, decompressFrames } from 'https://cdn.jsdelivr.net/npm/gifuct-js@2.1.2/+esm';
import LZString from 'https://cdn.jsdelivr.net/npm/lz-string@1.5.0/+esm';

export default class ImageUploadScene extends Phaser.Scene {
  constructor() {
    super({ key: 'ImageUploadScene' });
  }

  create() {
    const { width, height } = this.scale;

    this.isProcessingBatch = false; // Prevent overlapping batch uploads
    ensureStageArt(this);    
    // Per-file limits come from MediaPipeline.LIMITS, the one place that sets them. This screen used
    // to accept 1 GB: files that size are held in memory as base64 and crash the tab.    
    // Debounced gallery refresh to prevent excessive rebuilding during batch uploads
    this.galleryRefreshTimer = null;
    
    // Track if storage warning has been shown to avoid spam
    this.storageWarningShown = false;
    
    // Restore custom assets; cards appear as soon as their pictures have loaded
    this.restoreCustomAssets().then(() => { if (this.sys.isActive()) this.refreshGallery(); });

    // --- 1. Vibrant Background (Soda Theme) ---
    this.colors = [
      { main: 0x00ffff, dark: 0x0099cc }, // Cyan Soda
      { main: 0x0000ff, dark: 0x000099 }, // Blue Soda
      { main: 0x9900ff, dark: 0x6600cc }, // Purple Soda
      { main: 0xff00ff, dark: 0x990099 }  // Pink Soda
    ];
    this.currentColorIndex = 0;
    
    // Liquid Wave Variables
    this.wavePhase = 0;
    this.bgGraphics = this.add.graphics();
    
    // Cycle target colors
    this.time.addEvent({
      delay: 3000,
      callback: () => {
        this.currentColorIndex = (this.currentColorIndex + 1) % this.colors.length;
      },
      loop: true
    });
    
    // Add light beams (God rays through the soda)
    this.createLightBeams();
    
    // Add Fizz (Bubbles)
    this.createFizzBubbles();
    // --- 2. Title & UI ---
    const title = this.add.text(width / 2, 50, 'DANCER LAB', {
      fontSize: '64px',
      fontFamily: 'Impact, Arial',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 6
    }).setOrigin(0.5);

    // Store pulse tween reference
    this.titlePulse = this.tweens.add({
      targets: title,
      scale: { from: 1, to: 1.05 },
      duration: 1500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
    // Add interactive hover effect
    title.setInteractive();
    title.on('pointerover', () => {
        if (this.titlePulse) this.titlePulse.pause();
        this.tweens.add({ targets: title, scale: 1.2, duration: 150, ease: 'Back.easeOut' });
        this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    title.on('pointerout', () => {
        this.tweens.add({ 
            targets: title, 
            scale: 1, 
            duration: 150, 
            ease: 'Back.easeOut',
            onComplete: () => { if (this.titlePulse) this.titlePulse.resume(); }
        });
    });

    const isMobile = !this.sys.game.device.os.desktop;
    
    const subTextContent = isMobile 
      ? 'Upload pictures, GIFs, videos and songs, then tap YOU or RIVAL to choose who dances.\n(Tip: phones manage about 45 pictures and 5 songs.)'
      : 'Upload pictures, GIFs, videos and songs, then click YOU or RIVAL to choose who dances.';
    
    const subText = this.add.text(width / 2, isMobile ? 100 : 104, subTextContent, {
      fontSize: isMobile ? '18px' : '20px',
      fontFamily: 'Arial',
      color: isMobile ? '#ffff00' : '#ffffff',
      stroke: '#000000',
      strokeThickness: 3,
      align: 'center',
      wordWrap: { width: width * 0.9 }
    }).setOrigin(0.5);
    // Add hover effect to subText (Visual only, no click)
    subText.setInteractive();
    subText.on('pointerover', () => {
        this.tweens.add({ targets: subText, scale: 1.1, duration: 150, ease: 'Back.easeOut' });
        this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    subText.on('pointerout', () => {
        this.tweens.add({ targets: subText, scale: 1, duration: 150, ease: 'Back.easeOut' });
    });
    
    // --- 3. Interaction Buttons (Moved Above Gallery) ---
    const buttonY = 210;
    
    // Packs: everything you made in one file (left: take one in, right: save yours)
    this._smallButton(width / 2 - 170, buttonY - 63, 'OPEN A PACK', '#0077aa', () => this.importDancerPack());
    this._smallButton(width / 2 + 170, buttonY - 63, 'SAVE AS PACK', '#0077aa', () => this.exportDancerPack());
    // CREATE button (small, above Back to Menu)
    const createImageBtn = this.add.text(width / 2, buttonY - 63, 'DRAW A DANCER', {
        fontSize: '18px',
        fontFamily: 'Impact',
        color: '#ffffff',
        backgroundColor: '#9900ff',
        padding: { x: 15, y: 8 },
        stroke: '#000000',
        strokeThickness: 3
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    
    // Add black outline to button background
    const btnOutline = this.add.rectangle(width / 2, buttonY - 63,  
      createImageBtn.width, createImageBtn.height, 0x000000, 0);
    btnOutline.setStrokeStyle(3, 0x000000);
    btnOutline.setDepth(createImageBtn.depth - 1);
    
    createImageBtn.on('pointerover', () => {
        this.tweens.add({ targets: createImageBtn, scale: 1.1, duration: 100 });
        this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    createImageBtn.on('pointerout', () => {
        this.tweens.add({ targets: createImageBtn, scale: 1.0, duration: 100 });
    });
    createImageBtn.on('pointerdown', () => {
        this.sound.play('menu-click', { volume: 0.5 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
        this.openPixelArtEditor();
    });
    
    // UPLOAD IMAGES BUTTON (Uses DOM overlay for mobile compatibility)
    const uploadImageBtn = this.createButton(width / 2 - 300, buttonY, 'UPLOAD IMAGES', 0x00ff00, () => {
        // Fallback for desktop/trusted contexts
        this.triggerFileUpload();
    });
    this.setupMobileFileUpload(
        uploadImageBtn, 
        'image/*,image/gif,image/png,image/jpeg,video/*,.gif,.png,.jpg,.jpeg,.mp4,.mov,.webm',
        (e) => this.handleImageUpload(e)
    );

    // BACK TO MENU BUTTON
    this.createButton(width / 2, buttonY, 'BACK TO MENU', 0xff0066, () => {
        this.scene.start('MenuScene');
    });
    
    // UPLOAD MUSIC BUTTON (Uses DOM overlay for mobile compatibility)
    const uploadMusicBtn = this.createButton(width / 2 + 300, buttonY, 'UPLOAD MUSIC', 0x00ffff, () => {
        // Fallback for desktop/trusted contexts
        this.triggerMusicUpload();
    });
    this.setupMobileFileUpload(
        uploadMusicBtn,
        'audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,audio/mpeg,audio/mp3,audio/wav,audio/ogg',
        (e) => this.handleMusicUpload(e)
    );
    
    // BUILT-IN ASSETS TOGGLE BUTTONS (Below other buttons, side by side)
    const toggleY = buttonY + 70;
    
    // Initialize states
    this.builtInAssetsEnabled = this.registry.get('builtInAssetsEnabled');
    if (this.builtInAssetsEnabled === undefined) {
      this.builtInAssetsEnabled = true;
      this.registry.set('builtInAssetsEnabled', true);
    }
    
    this.builtInMusicEnabled = this.registry.get('builtInMusicEnabled');
    if (this.builtInMusicEnabled === undefined) {
      this.builtInMusicEnabled = true;
      this.registry.set('builtInMusicEnabled', true);
    }
    
    // IMAGE ASSETS TOGGLE (Left)
    const customDancers = this.registry.get('customDancers') || [];
    const hasCustomImages = customDancers.length > 0;
    
    this.imageToggleButton = this.createToggleButton(
      width / 2 - 210, 
      toggleY, 
      'BUILT-IN IMAGE ASSETS',
      this.builtInAssetsEnabled,
      () => {
        this.toggleBuiltInAssets();
      },
      !hasCustomImages // disabled if no custom images
    );
    
    // MUSIC ASSETS TOGGLE (Right)
    const customTracks = this.registry.get('customTracks') || [];
    const hasCustomMusic = customTracks.length > 0;
    
    this.musicToggleButton = this.createToggleButton(
      width / 2 + 210, 
      toggleY, 
      'BUILT-IN MUSIC ASSETS',
      this.builtInMusicEnabled,
      () => {
        this.toggleBuiltInMusic();
      },
      !hasCustomMusic // disabled if no custom music
    );

    
    // CLEAR BUTTON (Top Right) - Black background with red text, centered
    const clearBtnBg = this.add.rectangle(width - 30, 30, 280, 40, 0x000000, 1).setOrigin(1, 0);
    clearBtnBg.setStrokeStyle(3, 0xff0000, 1);
    clearBtnBg.setInteractive({ useHandCursor: true });
    clearBtnBg.setDepth(10000); // Make sure it's on top
    
    const clearBtn = this.add.text(width - 170, 50, 'CLEAR ALL CUSTOM CONTENT', {
        fontSize: '18px',
        fontFamily: 'Impact',
        color: '#ff0000',
        padding: { x: 10, y: 5 }
    }).setOrigin(0.5);
    clearBtn.setDepth(10001); // Text on top of background
    
    // Hover effects
    clearBtnBg.on('pointerover', () => {
        this.tweens.add({ targets: [clearBtnBg, clearBtn], scale: 1.1, duration: 150, ease: 'Back.easeOut' });
        this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    
    clearBtnBg.on('pointerout', () => {
        this.tweens.add({ targets: [clearBtnBg, clearBtn], scale: 1, duration: 150, ease: 'Back.easeOut' });
    });

    clearBtnBg.on('pointerdown', (pointer) => {
        pointer.event.stopPropagation();
        this.sound.play('menu-click', { volume: 0.5 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
        
        // Flash the button
        this.tweens.add({
            targets: clearBtnBg,
            alpha: 0.5,
            duration: 100,
            yoyo: true,
            repeat: 2
        });
        
        this.clearCustomDancers();
    });
    
    // --- 4. Scrollable Gallery Area (Separate for Images and Music) ---
    this.galleryViewportY = 330;
    this.galleryViewportHeight = height - this.galleryViewportY - 20;
    
    // LEFT COLUMN - Image Gallery
    const leftMaskShape = this.make.graphics();
    leftMaskShape.fillStyle(0xffffff);
    leftMaskShape.fillRect(0, this.galleryViewportY, width / 2, this.galleryViewportHeight);
    const leftMask = leftMaskShape.createGeometryMask();
    
    this.imageGalleryContainer = this.add.container(0, 0);
    this.imageGalleryContainer.setMask(leftMask);
    
    // RIGHT COLUMN - Music Gallery
    const rightMaskShape = this.make.graphics();
    rightMaskShape.fillStyle(0xffffff);
    rightMaskShape.fillRect(width / 2, this.galleryViewportY, width / 2, this.galleryViewportHeight);
    const rightMask = rightMaskShape.createGeometryMask();
    
    this.musicGalleryContainer = this.add.container(0, 0);
    this.musicGalleryContainer.setMask(rightMask);
    
    // Scroll controls for both galleries
    this.imageScrollY = 0;
    this.musicScrollY = 0;
    this.maxImageScrollY = 0;
    this.maxMusicScrollY = 0;
    
    // Mouse wheel scrolling - detect which side
    this.input.on('wheel', (pointer, gameObjects, deltaX, deltaY) => {
        if (pointer.y > this.galleryViewportY) {
            if (pointer.x < width / 2) {
                // Left side - scroll images
                this.scrollImageGallery(deltaY * 0.5);
            } else {
                // Right side - scroll music
                this.scrollMusicGallery(deltaY * 0.5);
            }
        }
    });
    
    // Touch/drag scrolling
    this.isDragging = false;
    this.lastPointerY = 0;
    this.dragSide = null; // 'left' or 'right'
    
    this.input.on('pointerdown', (pointer) => {
        if (pointer.y > this.galleryViewportY) {
            this.isDragging = true;
            this.lastPointerY = pointer.y;
            this.dragSide = pointer.x < width / 2 ? 'left' : 'right';
        }
    });
    
    this.input.on('pointermove', (pointer) => {
        if (this.isDragging) {
            const deltaY = this.lastPointerY - pointer.y;
            
            if (this.dragSide === 'left') {
                this.scrollImageGallery(deltaY);
            } else {
                this.scrollMusicGallery(deltaY);
            }
            
            this.lastPointerY = pointer.y;
        }
    });
    
    this.input.on('pointerup', () => {
        this.isDragging = false;
        this.dragSide = null;
    });
    
    // --- 5. Drag and Drop Setup ---
    this.setupDragAndDrop();
    
    this.events.once('shutdown', () => this.shutdown());   // v2.2: remove the DOM upload overlays on exit
    // v2.2 Block 5: Dancer Lab search (top-left, clear of the title and buttons)
    this._labQuery = '';
    this._labSearch = createOverlayInput(this, {
      x: 165, y: 44, width: 280, height: 34, placeholder: 'Search dancers & tracks…', accent: '#00ffff',
      onInput: (q) => { this._labQuery = q; this.imageScrollY = 0; this.musicScrollY = 0; this.refreshGallery(); }
    });
    this.refreshGallery();
    
    // Update toggle button states on initial load
    this.updateToggleButtonStates();
  }
  
  setupDragAndDrop() {
    const { width, height } = this.scale;
    
    // Create drop zone overlay (hidden by default)
    this.dropZone = this.add.container(width / 2, height / 2);
    this.dropZone.setDepth(3000);
    this.dropZone.setVisible(false);
    
    // Semi-transparent background
    const dropBg = this.add.rectangle(0, 0, width * 0.8, height * 0.6, 0x000000, 0.9);
    dropBg.setStrokeStyle(6, 0x00ffff, 1);
    
    // Animated border glow
    const dropGlow = this.add.rectangle(0, 0, width * 0.8, height * 0.6, 0x00ffff, 0);
    dropGlow.setStrokeStyle(12, 0x00ffff, 0.5);
    
    // Drop icon
    const dropIcon = this.add.text(0, -80, '📁', {
      fontSize: '120px'
    }).setOrigin(0.5);
    
    // Drop text
    const dropText = this.add.text(0, 40, 'DROP FILES HERE', {
      fontSize: '48px',
      fontFamily: 'Impact, Arial',
      color: '#00ffff',
      stroke: '#000000',
      strokeThickness: 6
    }).setOrigin(0.5);
    
    // Supported formats text
    const formatText = this.add.text(0, 100, 'Pictures, GIFs, videos and songs · they stay in this browser', {
      fontSize: '20px',
      fontFamily: 'Arial',
      color: '#ffffff',
      alpha: 0.8
    }).setOrigin(0.5);
    
    this.dropZone.add([dropGlow, dropBg, dropIcon, dropText, formatText]);
    
    // Pulsing animation for drop zone
    this.dropZoneGlow = dropGlow;
    
    // Get canvas element
    const canvas = this.game.canvas;
    // The canvas outlives this scene: each handler is noted here and removed in shutdown(). Before,
    // every visit added another set, and one drop ran them all.
    this._canvasDragHandlers = [];
    const on = (eventName, fn) => { canvas.addEventListener(eventName, fn, false); this._canvasDragHandlers.push([eventName, fn]); };

    // Keep the browser from opening the dropped file
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
      on(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
    });
    
    // Show drop zone when dragging files over
    on('dragenter', (e) => {
      if (e.dataTransfer.types.includes('Files')) {
        this.showDropZone();
      }
    });
    
    // Keep drop zone visible while hovering
    on('dragover', (e) => {
      if (e.dataTransfer.types.includes('Files')) {
        this.showDropZone();
      }
    });
    
    // Hide drop zone when leaving
    on('dragleave', (e) => {
      // Only hide if we're leaving the canvas entirely
      const rect = canvas.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX >= rect.right ||
          e.clientY < rect.top || e.clientY >= rect.bottom) {
        this.hideDropZone();
      }
    });
    
    // Handle file drop
    on('drop', (e) => {
      this.hideDropZone();
      
      const files = Array.from(e.dataTransfer.files);
      if (files.length > 0) this.addFiles(files);
    });
  }
  
  showDropZone() {
    if (!this.dropZone.visible) {
      this.dropZone.setVisible(true);
      this.dropZone.setAlpha(0);
      this.dropZone.setScale(0.8);
      
      this.tweens.add({
        targets: this.dropZone,
        alpha: 1,
        scale: 1,
        duration: 200,
        ease: 'Back.easeOut'
      });
      
      // Start glow pulse
      if (this.dropZoneGlowTween) this.dropZoneGlowTween.stop();
      this.dropZoneGlowTween = this.tweens.add({
        targets: this.dropZoneGlow,
        alpha: { from: 0.2, to: 0.8 },
        scaleX: { from: 1, to: 1.05 },
        scaleY: { from: 1, to: 1.05 },
        duration: 600,
        yoyo: true,
        repeat: -1
      });
    }
  }
  
  hideDropZone() {
    if (this.dropZone.visible) {
      this.tweens.add({
        targets: this.dropZone,
        alpha: 0,
        scale: 0.8,
        duration: 200,
        ease: 'Back.easeIn',
        onComplete: () => {
          this.dropZone.setVisible(false);
          if (this.dropZoneGlowTween) {
            this.dropZoneGlowTween.stop();
            this.dropZoneGlowTween = null;
          }
        }
      });
    }
  }
  
  maxSizeFor(file, isAudio = false) {
      if (isAudio) return LIMITS.audio;
      return file.type === 'image/gif' || /\.gif$/i.test(file.name || '') ? LIMITS.gif : LIMITS.image;
  }
  validateFileSize(file, isAudio = false) {
      return file.size > 0 && file.size <= this.maxSizeFor(file, isAudio);
  }
  sizeProblem(file, isAudio = false) {
      return file.size > 0 ? `exceeds ${this.formatFileSize(this.maxSizeFor(file, isAudio))} limit` : 'the file is empty';
  }
  
  formatFileSize(bytes) {
      if (bytes === 0) return '0 Bytes';
      const k = 1024;
      const sizes = ['Bytes', 'KB', 'MB', 'GB'];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  }
  
  /**
   * Dropped or picked, every file comes through here, one after another: a phone never has to hold a
   * whole batch in memory. (Before, a drop read all files at once, and videos were refused although
   * the picker offered them.)
   */
  async addFiles(files) {
    if (this.isProcessingBatch) { this.showFeedback('STILL WORKING ON THE LAST FILES', 0xff6600); return; }
    const jobs = [], problems = [];
    for (const file of files) {
      const check = validateFile(file);
      if (check.ok) jobs.push({ file, kind: check.kind }); else problems.push(`${file.name}: ${check.reason}`);
    }
    const done = { image: 0, gif: 0, video: 0, audio: 0 }, uploads = [];
    if (jobs.length) {
      for (let i = 0; i < jobs.length; i++) {
        const { file, kind } = jobs[i];
        this.isProcessingBatch = true;             // for each file: create() clears it when the player left and is back before the rest is in
        this.showUploadProgress(i, jobs.length, file.name.slice(0, 48));
        try {
          let key = null;
          if (kind === 'gif') key = await this.addCustomGif(await this.readFileAsync(file, 'arraybuffer'), file.name);
          else if (kind === 'video') { const v = await saveVideo(this.game, file); if (!v.stored) problems.push(`${file.name}: ${ONLY_HERE}`); }
          else if (kind === 'audio') key = await this.addCustomTrack(await this.readFileAsync(file), file.name);
          else key = await this.loadImageAsync(await this.readFileAsync(file));
          if (key) uploads.push({ name: file.name, key, song: kind === 'audio' });
          done[kind]++;
        } catch (e) {
          console.error(`Could not add ${file.name}:`, e);
          problems.push(`${file.name}: ${(e && e.message) || 'this file can not be read'}`);
        }
        if (!this.sys.isActive()) { this.isProcessingBatch = false; return; }      // left the Lab; what was added is saved
      }
      this.showUploadProgress(jobs.length, jobs.length);
      problems.push(...(await this._notStored(uploads)).map(name => `${name}: ${ONLY_HERE}`));
      this.isProcessingBatch = false; if (!this.sys.isActive()) return;
      this.hideUploadProgress();
      this.refreshGallery();
      this.updateToggleButtonStates();
    }
    const added = [['image', 'PICTURE'], ['gif', 'GIF'], ['video', 'VIDEO'], ['audio', 'SONG']].filter(([k]) => done[k]).map(([k, name]) => `${done[k]} ${name}${done[k] > 1 ? 'S' : ''}`);
    if (added.length) this.showFeedback(`${added.join(' + ')} ADDED!`, 0x00ff00);
    if (problems.length) this.showFeedback(problems.slice(0, 2).join('\n') + (problems.length > 2 ? `\n+ ${problems.length - 2} more` : ''), 0xff6600);
  }
  /** uploads: [{ name, key, song }]. → the names of those that the browser did not store (main.js knows). */
  async _notStored(uploads) {
    const names = [];
    for (const { name, key, song } of uploads) if ((await (song ? this.game.trackStored?.(key) : this.game.dancerStored?.(key))) === false) names.push(name);
    return names;
  }
  scrollImageGallery(delta) {
      this.imageScrollY = Phaser.Math.Clamp(this.imageScrollY + delta, 0, this.maxImageScrollY);
      this.imageGalleryContainer.y = this.galleryViewportY - this.imageScrollY;
      this._hideOutside(this.imageGalleryContainer, 60);
  }
  /** Cards that scrolled out of the window still caught clicks, over the buttons above it. */
  _hideOutside(gallery, half) {
      for (const card of gallery.list) card.setVisible(gallery.y + card.y + half > this.galleryViewportY && gallery.y + card.y - half < this.galleryViewportY + this.galleryViewportHeight);
  }
  
  scrollMusicGallery(delta) {
      this.musicScrollY = Phaser.Math.Clamp(this.musicScrollY + delta, 0, this.maxMusicScrollY);
      this.musicGalleryContainer.y = this.galleryViewportY - this.musicScrollY;
      this._hideOutside(this.musicGalleryContainer, 30);
  }


  drawLiquidBackground() {
    const { width, height } = this.scale;
    this.wavePhase += 0.02;
    
    const color = this.colors[this.currentColorIndex];
    
    this.bgGraphics.clear();
    
    // Base Gradient
    this.bgGraphics.fillGradientStyle(color.dark, color.dark, color.main, color.main, 1, 1, 1, 1);
    this.bgGraphics.fillRect(0, 0, width, height);
    
    // Draw 5 layers of waves for deeper liquid effect
    for(let i = 0; i < 5; i++) {
        // Alpha decreases for back layers, increases for front
        const alpha = 0.1 + (i * 0.05); 
        // Alternate fills slightly for depth
        const fillColor = i % 2 === 0 ? 0xffffff : 0xccffff;
        this.bgGraphics.fillStyle(fillColor, alpha);
        
        this.bgGraphics.beginPath();
        // Varied wave height
        const waveHeight = 30 + (i * 15) + Math.sin(this.wavePhase * 0.5) * 10;
        // Spread waves to cover more screen but keeping them distinct
        const yOffset = height * 0.15 + (i * 120); 
        
        const frequency = 0.008 + (i * 0.004);
        const speed = this.wavePhase * (0.8 + i * 0.3);
        const phaseOffset = i * 2; // Offset waves so they don't align
        
        this.bgGraphics.moveTo(0, height);
        
        // Draw wave with sine + cosine for complexity
        for(let x = 0; x <= width; x += 15) {
            const y = Math.sin(x * frequency + speed + phaseOffset) * waveHeight 
                    + Math.cos(x * frequency * 1.5 - speed) * (waveHeight * 0.3)
                    + yOffset;
            this.bgGraphics.lineTo(x, y);
        }
        
        this.bgGraphics.lineTo(width, height);
        this.bgGraphics.lineTo(0, height);
        this.bgGraphics.closePath();
        this.bgGraphics.fillPath();
    }
  }
  createButton(x, y, text, color, callback) {
    const btn = this.add.container(x, y);
    
    const bg = this.add.rectangle(0, 0, 260, 60, color).setInteractive({ useHandCursor: true });
    bg.setStrokeStyle(4, 0xffffff);
    
    const label = this.add.text(0, 0, text, {
        fontSize: '24px',
        fontFamily: 'Impact',
        color: '#000000'
    }).setOrigin(0.5);
    
    btn.add([bg, label]);
    
    bg.on('pointerover', () => {
        this.tweens.add({ targets: btn, scale: 1.1, duration: 100 });
        this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    
    bg.on('pointerout', () => {
        this.tweens.add({ targets: btn, scale: 1.0, duration: 100 });
    });
    
    bg.on('pointerdown', () => {
        this.sound.play('menu-click', { volume: 0.5 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
        callback();
    });
    
    return btn;
  }
  
  createToggleButton(x, y, labelPrefix, isEnabled, callback, isDisabled = false) {
    const btn = this.add.container(x, y);
    
    // Change appearance if disabled
    const bgColor = isDisabled ? 0x222222 : 0x333333;
    const bgAlpha = isDisabled ? 0.5 : 0.8;
    const bg = this.add.rectangle(0, 0, 400, 50, bgColor, bgAlpha);
    bg.setStrokeStyle(3, isDisabled ? 0x666666 : 0xffffff, 0.6);
    
    // Always make interactive (to show warning if disabled)
    bg.setInteractive({ useHandCursor: !isDisabled });
    
    let labelText, labelColor;
    if (isDisabled) {
      labelText = `${labelPrefix}: LOCKED`;
      labelColor = '#666666';
    } else {
      labelText = isEnabled 
        ? `${labelPrefix}: ENABLED` 
        : `${labelPrefix}: DISABLED`;
      labelColor = isEnabled ? '#00ff00' : '#ff6600';
    }
    
    const toggleLabel = this.add.text(0, 0, labelText, {
        fontSize: '18px',
        fontFamily: 'Impact',
        color: labelColor,
        stroke: '#000000',
        strokeThickness: 3
    }).setOrigin(0.5);
    
    // Store references on the button container
    btn.toggleLabel = toggleLabel;
    btn.labelPrefix = labelPrefix;
    btn.isDisabled = isDisabled;
    btn.bg = bg;
    
    btn.add([bg, toggleLabel]);
    
    // Only add interactivity if not disabled
    if (!isDisabled) {
      bg.on('pointerover', () => {
          this.tweens.add({ targets: btn, scale: 1.05, duration: 100 });
          this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
      });
      
      bg.on('pointerout', () => {
          this.tweens.add({ targets: btn, scale: 1.0, duration: 100 });
      });
      
      bg.on('pointerdown', () => {
          this.sound.play('menu-click', { volume: 0.5 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
          callback();
      });
    } else {
      // Show warning when trying to click disabled button
      bg.on('pointerdown', () => {
          const isImageToggle = labelPrefix.includes('IMAGE');
          const message = isImageToggle 
            ? 'UPLOAD CUSTOM IMAGES TO UNLOCK THIS TOGGLE'
            : 'UPLOAD CUSTOM MUSIC TO UNLOCK THIS TOGGLE';
          this.showFeedback(message, 0xff6600);
      });
    }
    
    return btn;
  }
  
  setupMobileFileUpload(buttonContainer, acceptString, callback) {
    // Robust Mobile File Upload Strategy: DOM Overlay
    // Creates a transparent file input that exactly covers the Phaser button
    
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    
    // ═══════════════════════════════════════════════════════════════════════════
    // iOS/MOBILE SAFARI FIX for File Upload Issues:
    // ═══════════════════════════════════════════════════════════════════════════
    // Problem: iOS Safari has strict limitations on file picker:
    //   1. Photo Library selection limited to ~24 images at a time
    //   2. Files app struggles with 'accept' attribute filtering
    //   3. Audio files sometimes fail to upload with accept="audio/*"
    //
    // Solution: Remove 'accept' attribute entirely on iOS Safari
    //   - Allows Files app to work properly for all file types
    //   - User can manually select correct files (validation happens in handlers)
    //   - Desktop/Android keeps filtering for better UX
    //   - Users can tap upload button multiple times for more batches (24+24+24...)
    // ═══════════════════════════════════════════════════════════════════════════
    const isMobileSafari = /iPhone|iPad|iPod/i.test(navigator.userAgent) && /WebKit/i.test(navigator.userAgent) && !/CriOS|FxiOS|OPiOS|mercury/i.test(navigator.userAgent);
    
    if (!isMobileSafari) {
        // Desktop/Android - use accept attribute for filtering
        fileInput.accept = acceptString;
    }
    // iOS - no accept attribute (allows Files app to work, manual filtering in handler)
    
    fileInput.multiple = true;
    
    // Add capture attribute for direct camera access on mobile (optional)
    // Uncomment if you want camera shortcut: fileInput.setAttribute('capture', 'environment');
    
    // Style to be invisible but clickable
    fileInput.style.position = 'absolute';
    fileInput.style.opacity = '0';
    fileInput.style.zIndex = '1000'; // High z-index to be on top of canvas
    fileInput.style.cursor = 'pointer';
    fileInput.style.pointerEvents = 'auto'; // CRITICAL: Ensure it receives pointer events
    
    // Add to body
    document.body.appendChild(fileInput);
    
    // Proxy Hover Effects
    fileInput.addEventListener('mouseenter', () => {
        this.tweens.add({ targets: buttonContainer, scale: 1.1, duration: 100 });
        this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    
    fileInput.addEventListener('mouseleave', () => {
        this.tweens.add({ targets: buttonContainer, scale: 1.0, duration: 100 });
    });
    
    fileInput.addEventListener('mousedown', () => {
        this.sound.play('menu-click', { volume: 0.5 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    
    // Store reference for update/cleanup
    if (!this.fileInputs) this.fileInputs = [];
    this.fileInputs.push({
        element: fileInput,
        target: buttonContainer
    });
    
    // Handle File Selection
    fileInput.onchange = (e) => {
        callback(e);
        // Reset value so same file can be selected again if needed
        fileInput.value = '';
    };
    
    // Initial Position Update
    this.updateDOMButtonPosition(fileInput, buttonContainer);
  }
  
  updateDOMButtonPosition(element, target) {
    if (!this.scale || !this.scale.canvas) return;
    
    const canvas = this.scale.canvas;
    const canvasBounds = canvas.getBoundingClientRect();
    
    // Get Phaser object bounds (in game pixels)
    // Note: getBounds() returns global coordinates if container is at 0,0, which it is
    const targetBounds = target.getBounds();
    
    // Calculate scale ratio (Canvas CSS size vs Game Resolution)
    const scaleX = canvasBounds.width / this.scale.width;
    const scaleY = canvasBounds.height / this.scale.height;
    
    // Calculate Screen Coordinates
    // Left = Canvas Left + (Game X - OriginOffset) * Scale
    // Top = Canvas Top + (Game Y - OriginOffset) * Scale
    
    const left = canvasBounds.left + targetBounds.x * scaleX;
    const top = canvasBounds.top + targetBounds.y * scaleY;
    const width = targetBounds.width * scaleX;
    const height = targetBounds.height * scaleY;
    
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
    element.style.width = `${width}px`;
    element.style.height = `${height}px`;
  }

  update(time, delta) {
    // Draw animated liquid background
    this.drawLiquidBackground();
    this._moveBubbles(delta);
        
    // Sync DOM button positions every frame (handles resize/orientation changes)
    if (this.fileInputs) {
        this.fileInputs.forEach(item => {
            if (item.element && item.target && item.target.active) {
                this.updateDOMButtonPosition(item.element, item.target);
            }
        });
    }
  }

  // Clean up the DOM upload overlays when the scene shuts down.
  // v2.2 fix: Phaser 3 never calls a Scene's own shutdown() method (it emits a 'shutdown'
  // event instead) and Phaser.Scene has no shutdown() for super to call — so before v2.2 these
  // invisible file inputs stayed on the page, over the next screen, after every Dancer Lab
  // visit (two more per visit). create() now runs this on the scene's shutdown event.
  shutdown() {
    for (const [eventName, fn] of this._canvasDragHandlers || []) this.game.canvas.removeEventListener(eventName, fn, false);
    this._canvasDragHandlers = [];
    // Phaser destroys the progress window with the visit, but this scene object stays. The next upload
    // wrote into the old window and failed, and so did every upload after it until the page was reloaded.
    this.uploadProgressContainer = null;
      if (this.fileInputs) {
          this.fileInputs.forEach(item => {
              if (item.element && item.element.parentNode) {
                  item.element.parentNode.removeChild(item.element);
              }
          });
          this.fileInputs = [];
      }
  }

  updateToggleButtonStates() {
    // Check if custom content exists
    const customDancers = this.registry.get('customDancers') || [];
    const customTracks = this.registry.get('customTracks') || [];
    const hasCustomImages = customDancers.length > 0;
    const hasCustomMusic = customTracks.length > 0;
    
    // Update image toggle button
    if (this.imageToggleButton) {
      const wasDisabled = this.imageToggleButton.isDisabled;
      const shouldBeDisabled = !hasCustomImages;
      
      if (wasDisabled !== shouldBeDisabled) {
        // State changed - recreate button
        const x = this.imageToggleButton.x;
        const y = this.imageToggleButton.y;
        this.imageToggleButton.destroy();
        
        this.imageToggleButton = this.createToggleButton(
          x, y,
          'BUILT-IN IMAGE ASSETS',
          this.builtInAssetsEnabled,
          () => { this.toggleBuiltInAssets(); },
          shouldBeDisabled
        );
      }
    }
    
    // Update music toggle button
    if (this.musicToggleButton) {
      const wasDisabled = this.musicToggleButton.isDisabled;
      const shouldBeDisabled = !hasCustomMusic;
      
      if (wasDisabled !== shouldBeDisabled) {
        // State changed - recreate button
        const x = this.musicToggleButton.x;
        const y = this.musicToggleButton.y;
        this.musicToggleButton.destroy();
        
        this.musicToggleButton = this.createToggleButton(
          x, y,
          'BUILT-IN MUSIC ASSETS',
          this.builtInMusicEnabled,
          () => { this.toggleBuiltInMusic(); },
          shouldBeDisabled
        );
      }
    }
  }
  
  toggleBuiltInAssets() {
    this.builtInAssetsEnabled = !this.builtInAssetsEnabled;
    this.registry.set('builtInAssetsEnabled', this.builtInAssetsEnabled);
    
    // Update toggle button appearance
    const labelText = this.builtInAssetsEnabled 
      ? `${this.imageToggleButton.labelPrefix}: ENABLED` 
      : `${this.imageToggleButton.labelPrefix}: DISABLED`;
    const labelColor = this.builtInAssetsEnabled ? '#00ff00' : '#ff6600';
    
    this.imageToggleButton.toggleLabel.setText(labelText);
    this.imageToggleButton.toggleLabel.setColor(labelColor);
    
    // Show feedback
    const message = this.builtInAssetsEnabled 
      ? 'BUILT-IN IMAGE DANCERS ENABLED' 
      : 'ONLY CUSTOM IMAGE DANCERS WILL APPEAR';
    this.showFeedback(message, this.builtInAssetsEnabled ? 0x00ff00 : 0xff6600);
  }
  
  toggleBuiltInMusic() {
    this.builtInMusicEnabled = !this.builtInMusicEnabled;
    this.registry.set('builtInMusicEnabled', this.builtInMusicEnabled);
    
    // Update toggle button appearance
    const labelText = this.builtInMusicEnabled 
      ? `${this.musicToggleButton.labelPrefix}: ENABLED` 
      : `${this.musicToggleButton.labelPrefix}: DISABLED`;
    const labelColor = this.builtInMusicEnabled ? '#00ff00' : '#ff6600';
    
    this.musicToggleButton.toggleLabel.setText(labelText);
    this.musicToggleButton.toggleLabel.setColor(labelColor);
    
    // Show feedback
    const message = this.builtInMusicEnabled 
      ? 'BUILT-IN MUSIC TRACKS ENABLED' 
      : 'ONLY CUSTOM MUSIC WILL BE AVAILABLE';
    this.showFeedback(message, this.builtInMusicEnabled ? 0x00ff00 : 0xff6600);
  }

  createLightBeams() {
    const { width, height } = this.scale;
    for (let i = 0; i < 6; i++) {
        const beam = this.add.rectangle(
            Phaser.Math.Between(0, width), 
            height / 2, 
            Phaser.Math.Between(20, 100), 
            height * 1.5, 
            0xffffff, 
            0.1
        );
        beam.setRotation(Phaser.Math.FloatBetween(-0.5, 0.5));
        beam.setBlendMode(Phaser.BlendModes.ADD);
        
        this.tweens.add({
            targets: beam,
            rotation: beam.rotation + 0.2,
            alpha: { from: 0.1, to: 0 },
            duration: Phaser.Math.Between(3000, 6000),
            yoyo: true,
            repeat: -1
        });
    }
  }

  createFizzBubbles() {
      const { width, height } = this.scale, rnd = Phaser.Math.FloatBetween;
      const kind = (n, size, alpha, speed, sway) => Array.from({ length: n }, () => {
          const r = rnd(...size), img = this.add.image(0, 0, 'sr-disc').setScale(r / 16).setAlpha(rnd(...alpha));
          return { img, x: rnd(0, width), y: rnd(0, height), r, speed: rnd(...speed), sway, pace: rnd(1.5, 5), phase: rnd(0, 6.3) };
      });
      this.bubbles = [...kind(150, [0.7, 1.6], [0.1, 0.4], [320, 800], 0), ...kind(80, [2, 5], [0.3, 0.7], [130, 270], 8), ...kind(15, [8, 20], [0.1, 0.2], [80, 130], 20)];
  }
  _moveBubbles(ms) {
      const { width, height } = this.scale, pace = this.registry.get('reducedMotion') === true ? 0.4 : 1, dt = Math.min(0.1, ms / 1000) * pace, t = this.time.now / 1000 * pace;
      for (const b of this.bubbles) {
          b.y -= b.speed * dt;
          if (b.y < -30) { b.y = height + 30; b.x = Phaser.Math.Between(0, width); }
          b.img.setPosition(b.x + b.sway * Math.sin(t * b.pace + b.phase), b.y);
      }
  }

  handleImageUpload(e) { return this.addFiles(Array.from(e.target.files)); }
  
  // Helper: Read file as Promise
  readFileAsync(file, type = 'dataurl') {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = reject;
        
        if (type === 'arraybuffer') {
            reader.readAsArrayBuffer(file);
        } else {
            reader.readAsDataURL(file);
        }
    });
  }
  
  /** A picture file, as a data URL → a dancer. */
  loadImageAsync(dataUrl) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => this.addCustomTexture(dataUrl, img).then(resolve, reject);
        img.onerror = () => reject(new Error('this picture can not be read'));
        img.src = dataUrl;
    });
  }

  // Legacy method kept for fallback but delegating to new handler
  triggerFileUpload() {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    
    // Mobile Safari fix: Remove accept attribute on iOS for better Files app compatibility
    const isMobileSafari = /iPhone|iPad|iPod/i.test(navigator.userAgent) && /WebKit/i.test(navigator.userAgent) && !/CriOS|FxiOS|OPiOS|mercury/i.test(navigator.userAgent);
    if (!isMobileSafari) {
        fileInput.accept = 'image/*,image/gif,image/png,image/jpeg,video/*,.gif,.png,.jpg,.jpeg,.mp4,.mov,.webm';
    }
    
    fileInput.multiple = true;
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);
    fileInput.click();
    fileInput.onchange = (e) => {
        this.handleImageUpload(e);
        document.body.removeChild(fileInput);
    };
  }
  async handleMusicUpload(e) {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;
    
    // ═══════════════════════════════════════════════════════════════════════════
    // MOBILE AUDIO UPLOAD HANDLER - Enhanced for FLAC and large files
    // ═══════════════════════════════════════════════════════════════════════════
    // Features:
    //   - Sequential processing to prevent mobile memory crashes
    //   - 60-second timeout per file to catch stalled reads
    //   - Detailed progress updates showing current file being processed
    //   - Enhanced error handling with specific feedback
    //   - Support for FLAC, MP3, WAV, OGG, M4A, AAC, OPUS, etc.
    //   - Automatic delays between files (longer for large files)
    //   - Success/fail tracking with detailed final report
    // ═══════════════════════════════════════════════════════════════════════════
    
    // Mobile detection and limits
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    const MAX_BATCH = isMobile ? 1000 : 1000; // Max 1000 audio files at once (same for mobile/desktop)
    
    // Separate files by type
    const audioFiles = [];
    const rejectedFiles = [];
    let totalSize = 0;
    
    files.forEach(file => {
        // Expanded audio detection for better mobile compatibility
        const fileName = file.name.toLowerCase();
        const audioExtensions = ['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.wma', '.opus', '.webm', '.aiff', '.ape'];
        const hasAudioExtension = audioExtensions.some(ext => fileName.endsWith(ext));
        const isAudio = file.type.startsWith('audio/') || hasAudioExtension;
        
        if (isAudio) {
            if (!this.validateFileSize(file, true)) {
                rejectedFiles.push({
                    name: file.name,
                    reason: this.sizeProblem(file, true)
                });
            } else {
                audioFiles.push(file);
                totalSize += file.size;
            }
        } else {
            rejectedFiles.push({
                name: file.name,
                reason: 'unsupported file type'
            });
        }
    });
    
    // Mobile batch limit warning
    if (audioFiles.length > MAX_BATCH) {
        this.showFeedback(`MOBILE LIMIT: Processing first ${MAX_BATCH} tracks only`, 0xff6600);
        audioFiles.splice(MAX_BATCH); // Keep only first MAX_BATCH files
    }
    
    // Check total size
    if (totalSize > this.MAX_TOTAL_UPLOAD) {
        this.showFeedback(`BATCH EXCEEDS ${this.formatFileSize(this.MAX_TOTAL_UPLOAD)} LIMIT`, 0xff0000);
        return;
    }
    
    // Show rejection feedback if any
    if (rejectedFiles.length > 0) {
        const rejectMsg = rejectedFiles.length === 1 
            ? `${rejectedFiles[0].name}: ${rejectedFiles[0].reason}`
            : `${rejectedFiles.length} files rejected`;
        this.showFeedback(rejectMsg, 0xff6600);
    }
    
    // SEQUENTIAL processing for mobile (prevents memory crash)
    if (audioFiles.length > 0) {
        // Warn about large files
        const largeFiles = audioFiles.filter(f => f.size > 50 * 1024 * 1024); // >50MB
        if (largeFiles.length > 0) {
            const largeFileNames = largeFiles.map(f => `${f.name} (${this.formatFileSize(f.size)})`).join(', ');
            console.warn(`⚠️ Large files detected: ${largeFileNames}`);
            this.showFeedback(`Processing ${largeFiles.length} large file(s) - This may take a while...`, 0xff6600);
            await new Promise(resolve => setTimeout(resolve, 2000)); // Brief pause to show message
        }
        
        this.showUploadProgress(0, audioFiles.length);
        
        let successCount = 0;
        let failCount = 0;
        const uploads = [];
        
        for (let i = 0; i < audioFiles.length; i++) {
            if (!this.sys.isActive()) return;                     // left the Lab in the pause between two songs
            const file = audioFiles[i];
            
            // Log file info for debugging
            console.log(`📀 Processing audio ${i + 1}/${audioFiles.length}: ${file.name} (${this.formatFileSize(file.size)})`);
            
            try {
                // Show which file is being processed
                this.showUploadProgress(i, audioFiles.length, `Processing: ${file.name.substring(0, 30)}...`);
                
                // Read as DataURL for audio with timeout protection
                const dataUrl = await Promise.race([
                    this.readFileAsync(file, 'dataurl'),
                    new Promise((_, reject) => 
                        setTimeout(() => reject(new Error('File read timeout (60s)')), 60000)
                    )
                ]);
                
                // Validate dataUrl before processing
                if (!dataUrl || !dataUrl.startsWith('data:')) {
                    throw new Error('Invalid data URL generated');
                }
                
                console.log(`✓ File read successfully: ${file.name} (${dataUrl.length} chars)`);
                
                // Add to game with error handling (the browser decodes it first: a file it can not play is not added)
                uploads.push({ name: file.name, key: await this.addCustomTrack(dataUrl, file.name), song: true });
                if (!this.sys.isActive()) return;                 // left the Lab meanwhile; what was added is saved
                successCount++;
                
                // Update progress after each file
                this.showUploadProgress(i + 1, audioFiles.length);
                
                // Longer delay for mobile, especially for large files
                if (isMobile) {
                    const delayTime = file.size > 10 * 1024 * 1024 ? 500 : 200; // 500ms for files >10MB
                    if (i < audioFiles.length - 1) {
                        await new Promise(resolve => setTimeout(resolve, delayTime));
                    }
                }
                
            } catch (error) {
                console.error(`❌ Failed to process ${file.name}:`, error);
                failCount++;
                
                // Show specific error message
                if (!this.sys.isActive()) return;
                const errorMsg = error.message.includes('timeout')
                    ? `${file.name}: File too large or slow to read`
                    : error.message === CANT_PLAY ? `${file.name}: ${CANT_PLAY}` : `${file.name}: Processing failed`;
                this.showFeedback(errorMsg, 0xff0000);
                
                // Update progress anyway to keep moving
                this.showUploadProgress(i + 1, audioFiles.length);
                
                // Brief pause before continuing
                await new Promise(resolve => setTimeout(resolve, 300));
            }
        }
        
        // Final feedback with detailed results
        let msg;
        if (audioFiles.length === 1) {
            msg = successCount > 0 ? "TRACK ADDED!" : "TRACK FAILED TO UPLOAD";
        } else {
            if (failCount === 0) {
                msg = `${successCount} TRACKS ADDED!`;
            } else if (successCount === 0) {
                msg = `ALL ${failCount} TRACKS FAILED - Try smaller files or different formats`;
            } else {
                msg = `${successCount} TRACKS ADDED, ${failCount} FAILED`;
            }
        }
        
        const lost = await this._notStored(uploads);
        if (!this.sys.isActive()) return;
        const feedbackColor = successCount > 0 ? 0x00ff00 : 0xff0000;
        this.showFeedback(msg, feedbackColor);
        if (lost.length) this.showFeedback(`${lost[0]}${lost.length > 1 ? ` + ${lost.length - 1} more` : ''}: ${ONLY_HERE}`, 0xff6600);
        this.hideUploadProgress();
        
        // Refresh UI components immediately if any succeeded
        if (successCount > 0) {
            this.updateToggleButtonStates();
        }
    }
  }

  // Legacy method kept for fallback but delegating to new handler
  triggerMusicUpload() {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    
    // Mobile Safari fix: Remove accept attribute on iOS for better Files app compatibility
    const isMobileSafari = /iPhone|iPad|iPod/i.test(navigator.userAgent) && /WebKit/i.test(navigator.userAgent) && !/CriOS|FxiOS|OPiOS|mercury/i.test(navigator.userAgent);
    if (!isMobileSafari) {
        fileInput.accept = 'audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,audio/mpeg,audio/mp3,audio/wav,audio/ogg';
    }
    
    fileInput.multiple = true;
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);
    
    fileInput.click();
    
    fileInput.onchange = (e) => {
        this.handleMusicUpload(e);
        document.body.removeChild(fileInput);
    };
  }
  /**
   * Adds a song (or replaces the one with the same title). → its key.
   * v2.4: the browser decodes it first. A file it can not read is refused with CANT_PLAY and nothing is
   * kept of it; it used to be reported as added, stayed in the list and never played. A song of the
   * same title is only replaced by one that can be played.
   */
  async addCustomTrack(base64Data, fileName) {
      const title = fileName.replace(/\.[^/.]+$/, "");

      console.log(`🎵 Adding track to registry: ${fileName} (data length: ${base64Data.length})`);
      const sound = await decodeSong(this.sound, base64Data);
      if (!sound) throw new Error(CANT_PLAY);

      // Check if a track with this title already exists
      let customTracks = this.registry.get('customTracks') || [];
      const audioData = this.registry.get('customAudioData') || {};

      const existingTrack = customTracks.find(t => t.title === title);
      let key;

      if (existingTrack) {
          // Replace existing track with same name
          key = existingTrack.key;
          console.log(`🔄 Replacing existing track: ${title}`);
      } else {
          // Generate unique key for new track
          const timestamp = new Date().getTime();
          const random = Math.floor(Math.random() * 10000);
          key = `custom-track-${timestamp}-${random}`;
          
          // Add new track metadata
          customTracks.push({
              key: key,
              title: title,
              artist: 'Custom Upload'
          });
          console.log(`✓ New track key generated: ${key}`);
      }
      
      // Store updated track list
      try {
          this.registry.set('customTracks', customTracks);
          console.log(`✓ Track metadata saved to registry (${customTracks.length} total tracks)`);
      } catch (e) {
          console.error('❌ Failed to save track metadata:', e);
          throw new Error(`Failed to save track metadata: ${e.message}`);
      }
      
      // Store audio data (replacing if duplicate)
      audioData[key] = base64Data;
      
      try {
          this.registry.set('customAudioData', audioData);
          console.log(`✓ Audio data saved to registry for ${key}`);
      } catch (e) {
          console.error('❌ Failed to persist audio data to registry:', e);
          // Don't throw - track is still in customTracks, data will be in memory
          console.warn(`⚠️ Track ${key} will be available this session only (not persisted)`);
      }
      
      this.cache.audio.add(key, sound);                 // ready to play; a song of the same title is replaced here
      this._deadSongs?.delete(key);

      // Refresh gallery (debounced for batch uploads)
      if (this.sys.isActive()) this.refreshGalleryDebounced();          // decoding takes a while: the Lab may have been left

      console.log(`✅ Track processing complete: ${fileName}`);
      return key;
  }
  
  _newKey() { return `custom-dancer-${Date.now()}-${Math.floor(Math.random() * 1e6)}`; }
  _addDancer(key) { this.registry.set('customDancers', [...(this.registry.get('customDancers') || []), key]); }

  /** Adds a still picture, at the size it is needed. The very same picture is not added twice. */
  async addCustomTexture(dataUrl, img = null) {
      const data = img ? shrinkPicture(img) : dataUrl, images = this.registry.get('customImageData') || {};
      const twin = (this.registry.get('customDancers') || []).find(k => images[k] === data);
      if (twin) return twin;
      const key = this._newKey();
      this.registry.set('customImageData', { ...images, [key]: data });
      this._addDancer(key);
      await ensureDancer(this.game, key);
      this.refreshGalleryDebounced();
      return key;
  }
  
  async addCustomGif(arrayBuffer, fileName) {
      const gif = parseGIF(arrayBuffer);
      return this._addAnimation(await gifPictures(gif, decompressFrames(gif, true)), fileName);
  }
  /** pictures: [{ data, ms }] — from a GIF, or drawn here. */
  async _addAnimation(pictures, fileName) {
      if (pictures.length < 2) return this.addCustomTexture(pictures[0].data);
      const anims = this.registry.get('customAnimations') || {};
      // the same pictures at another speed are another animation (the speed of the first one used to stay)
      const same = (a) => a && a.frameData && a.frameData.length === pictures.length && a.frameData.every((f, i) => f.base64 === pictures[i].data && f.ms === pictures[i].ms);
      const twin = (this.registry.get('customDancers') || []).find(k => same(anims[k]));
      if (twin) return twin;
      const key = this._newKey(), frameData = pictures.map((p, i) => ({ key: `${key}-frame-${i}`, base64: p.data, ms: p.ms }));
      this.registry.set('customAnimations', { ...anims, [key]: { fileName, frameKeys: frameData.map(f => f.key), frameData, frameRate: 1000 / pictures[0].ms } });
      this._addDancer(key);
      await ensureDancer(this.game, key);
      this.refreshGalleryDebounced();
      return key;
  }
  
  
  removeCustomDancer(key) {
      const gif = forgetDancer(this.game, key);              // also frees a GIF's frames, which used to stay behind
      this.refreshGallery();                                 // nothing may show the picture when it goes
      this.updateToggleButtonStates();
      this.time.delayedCall(300, () => dropDancerArt(this.game, key, gif));
      this.showFeedback('DANCER REMOVED');
  }

  clearCustomDancers() {
      const customDancers = this.registry.get('customDancers') || [], customTracks = this.registry.get('customTracks') || [], videos = this.registry.get('customVideos') || [];
      const total = customDancers.length + customTracks.length + videos.length;
      if (!total) { this.showFeedback('NO CONTENT TO CLEAR', 0xff6600); return; }
      this.showDeleteConfirmation(total, customDancers, this.registry.get('customAnimations') || {}, customTracks, videos);
  }
  
  showDeleteConfirmation(total, customDancers, customAnims, customTracks, videos) {
      const { width, height } = this.scale;
      this._pageInputs(false);      
      // Create confirmation overlay
      const confirmOverlay = this.add.container(width / 2, height / 2);
      confirmOverlay.setDepth(25000);
      
      const bgOverlay = this.add.rectangle(0, 0, width, height, 0x000000, 0.8);
      bgOverlay.setInteractive(); // Block clicks behind
      
      const confirmBg = this.add.rectangle(0, 0, 600, 300, 0x222222, 1);
      confirmBg.setStrokeStyle(6, 0xff0000, 1);
      
      const title = this.add.text(0, -100, '⚠️ DELETE ALL CONTENT? ⚠️', {
          fontSize: '32px',
          fontFamily: 'Impact',
          color: '#ff0000',
          stroke: '#000000',
          strokeThickness: 5
      }).setOrigin(0.5);
      
      // Count text centered between title and warning
      const countText = this.add.text(0, -40, `${customDancers.length} pictures and GIFs, ${videos.length} videos\n${customTracks.length} songs`, {
          fontSize: '24px',
          fontFamily: 'Arial',
          color: '#ffff00',
          align: 'center',
          lineSpacing: 5
      }).setOrigin(0.5);
      
      // Warning text lower down
      const warningText = this.add.text(0, 10, 'This CANNOT be undone!', {
          fontSize: '22px',
          fontFamily: 'Impact',
          color: '#ff0000',
          stroke: '#000000',
          strokeThickness: 3
      }).setOrigin(0.5);
      
      // YES button
      const yesBg = this.add.rectangle(-130, 80, 200, 60, 0xff0000, 1);
      yesBg.setStrokeStyle(3, 0xffffff, 1);
      yesBg.setInteractive({ useHandCursor: true });
      
      const yesText = this.add.text(-130, 80, 'YES, DELETE', {
          fontSize: '24px',
          fontFamily: 'Impact',
          color: '#ffffff'
      }).setOrigin(0.5);
      
      // NO button
      const noBg = this.add.rectangle(130, 80, 200, 60, 0x333333, 1);
      noBg.setStrokeStyle(3, 0xffffff, 1);
      noBg.setInteractive({ useHandCursor: true });
      
      const noText = this.add.text(130, 80, 'CANCEL', {
          fontSize: '24px',
          fontFamily: 'Impact',
          color: '#ffffff'
      }).setOrigin(0.5);
      
      confirmOverlay.add([bgOverlay, confirmBg, title, countText, warningText, yesBg, yesText, noBg, noText]);
      
      // Hover effects
      yesBg.on('pointerover', () => {
          this.tweens.add({ targets: [yesBg, yesText], scale: 1.1, duration: 100 });
          this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
      });
      yesBg.on('pointerout', () => {
          this.tweens.add({ targets: [yesBg, yesText], scale: 1.0, duration: 100 });
      });
      
      noBg.on('pointerover', () => {
          this.tweens.add({ targets: [noBg, noText], scale: 1.1, duration: 100 });
          this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
      });
      noBg.on('pointerout', () => {
          this.tweens.add({ targets: [noBg, noText], scale: 1.0, duration: 100 });
      });
      
      // YES clicked - DELETE
      yesBg.on('pointerdown', () => {
          this.sound.play('menu-click', { volume: 0.5 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
          
          confirmOverlay.destroy();
          this._pageInputs(true);
          // a video leaves the list once its file is deleted, a moment later: the gallery is drawn again then
          Promise.all(videos.map(v => deleteVideo(this.game, v.key))).then((gone) => {
              if (!this.sys.isActive()) return;
              this.refreshGallery();
              if (gone.includes(false)) this.showFeedback('A VIDEO WAS NOT REMOVED — TRY AGAIN', 0xff6600);
          });
          this.showDeletionProgress(customDancers.length + customTracks.length, customDancers, customAnims, customTracks);
      });
      
      // NO clicked - CANCEL
      noBg.on('pointerdown', () => {
          this.sound.play('menu-click', { volume: 0.5 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
          
          confirmOverlay.destroy();
          this._pageInputs(true);
          this.showFeedback("DELETION CANCELLED", 0xff6600);
      });
  }
  
  showDeletionProgress(total, customDancers, customAnims, customTracks) {
      const { width, height } = this.scale;
      
      // IMMEDIATELY clear gallery to stop rendering old textures
      this.imageGalleryContainer.removeAll(true);
      this.musicGalleryContainer.removeAll(true);
      if (this.emptyText) {
          this.emptyText.destroy();
          this.emptyText = null;
      }
      
      // Create progress overlay
      const overlay = this.add.container(width / 2, height / 2);
      overlay.setDepth(20000);
      
      const bg = this.add.rectangle(0, 0, 500, 200, 0x000000, 0.95);
      bg.setStrokeStyle(4, 0xff0000, 1);
      
      const title = this.add.text(0, -60, '🗑️ DELETING ALL CONTENT 🗑️', {
          fontSize: '28px',
          fontFamily: 'Impact',
          color: '#ff0000',
          stroke: '#000000',
          strokeThickness: 4
      }).setOrigin(0.5);
      
      const progressBg = this.add.rectangle(0, 0, 400, 30, 0x333333, 1);
      progressBg.setStrokeStyle(2, 0xffffff, 0.5);
      
      const progressBar = this.add.rectangle(-200, 0, 0, 26, 0xff0000, 1);
      progressBar.setOrigin(0, 0.5);
      
      const progressText = this.add.text(0, 50, '0 / ' + total, {
          fontSize: '24px',
          fontFamily: 'Arial',
          color: '#ffffff'
      }).setOrigin(0.5);
      
      overlay.add([bg, title, progressBg, progressBar, progressText]);
      
      // Delete items one by one with progress
      let deleted = 0;
      
      // Clear registry FIRST
      customDancers.forEach(key => clearRoles(this.game, key));
      this.registry.set('customDancers', []);
      this.registry.set('customImageData', {});
      this.registry.set('customAnimations', {});
      this.registry.set('customTracks', []);
      this.registry.set('customAudioData', {});
      
      // Clear localStorage
      try {
          localStorage.removeItem('shuffleRushCustomDancers');
          localStorage.removeItem('shuffleRushCustomDancers_lz');
          localStorage.removeItem('shuffleRushCustomImageData');
          localStorage.removeItem('shuffleRushCustomImageData_lz');
          localStorage.removeItem('shuffleRushCustomAnimations');
          localStorage.removeItem('shuffleRushCustomAnimations_lz');
          localStorage.removeItem('shuffleRushCustomTracks');
          localStorage.removeItem('shuffleRushCustomTracks_lz');
          localStorage.removeItem('shuffleRushCustomAudioData');
          localStorage.removeItem('shuffleRushCustomAudioData_lz');
      } catch (e) {
          console.error('Failed to clear localStorage:', e);
      }
      
      // Delete textures with progress bar
      const deleteNext = () => {
          if (deleted < total) {
              // Delete dancers
              if (deleted < customDancers.length) {
                  try { dropDancerArt(this.game, customDancers[deleted], customAnims[customDancers[deleted]]); } catch (e) { console.warn('Could not free', customDancers[deleted], e); }
              } else {
                  // Delete tracks
                  const trackIndex = deleted - customDancers.length;
                  if (trackIndex < customTracks.length) {
                      const track = customTracks[trackIndex];
                      if (this.cache.audio.exists(track.key)) {
                          try {
                              this.cache.audio.remove(track.key);
                          } catch (e) {
                              console.warn(`Failed to remove audio ${track.key}:`, e);
                          }
                      }
                  }
              }
              
              deleted++;
              
              // Update progress bar
              const progress = deleted / total;
              progressBar.width = 400 * progress;
              progressText.setText(deleted + ' / ' + total);
              
              // Continue deletion
              this.time.delayedCall(10, deleteNext);
          } else {
              // All done!              
              // Update UI to show success
              title.setText('✅ DELETION COMPLETE! ✅');
              title.setColor('#00ff00');
              progressBar.setFillStyle(0x00ff00);
              
              // Refresh gallery to show empty state
              this.refreshGallery();
              
              // Update toggle buttons after deletion
              this.updateToggleButtonStates();
              
              // Close overlay after 1 second
              this.time.delayedCall(1000, () => {
                  this.tweens.add({
                      targets: overlay,
                      alpha: 0,
                      duration: 300,
                      onComplete: () => overlay.destroy()
                  });
                  
                  this.showFeedback(`ALL ${total} ITEMS DELETED!`, 0x00ff00);
              });
          }
      };
      
      // Start deletion
      deleteNext();
  }

  removeCustomTrack(keyToRemove) {
      console.log(`🗑️ Removing track: ${keyToRemove}`);
      let customTracks = this.registry.get('customTracks') || [];
      customTracks = customTracks.filter(track => track.key !== keyToRemove);
      
      // Remove from persistent storage
      const audioData = this.registry.get('customAudioData') || {};
      delete audioData[keyToRemove];
      
      this.registry.set('customTracks', customTracks);
      this.registry.set('customAudioData', audioData);
      
      // Immediately refresh UI
      this.refreshGallery();
      
      // Update toggle buttons after removing content
      this.updateToggleButtonStates();
      
      // Cleanup audio after delay
      this.time.delayedCall(300, () => {
          if (this.cache.audio.exists(keyToRemove)) {
              this.cache.audio.remove(keyToRemove);
              console.log(`✓ Audio removed from cache: ${keyToRemove}`);
          }
      });
      
      this.showFeedback("TRACK REMOVED");
  }
  
  async restoreCustomAssets() {
      // The registry already holds everything: main.js reads it from IndexedDB before the game starts
      const audioData = this.registry.get('customAudioData') || {}, customTracks = this.registry.get('customTracks') || [];      
      // Entries without any data left are dropped; a picture that only fails to load this time is kept.
      const imageData = this.registry.get('customImageData') || {}, gifs = this.registry.get('customAnimations') || {};
      for (const key of await ensureDancers(this.game)) if (!imageData[key] && !(gifs[key] && gifs[key].frameData)) forgetDancer(this.game, key);

      // Restore custom audio - also clean up ghost entries. A song this browser can not read is kept and
      // marked (v2.4): it used to be deleted from storage when decoding threw, and to look fine when it failed later.
      const failedTracks = [];
      this._deadSongs = this._deadSongs || new Set();
      customTracks.forEach(track => {
          if (audioData[track.key]) {
              ensureSong(this.game, track.key).then((ok) => {
                  if (ok !== this._deadSongs.has(track.key)) return;          // the card says so already
                  if (ok) this._deadSongs.delete(track.key); else this._deadSongs.add(track.key);        // ok: a second try (importing a pack asks again) can work
                  if (this.sys.isActive()) this.refreshGalleryDebounced();
              });
          } else {
              // Ghost track entry
              console.warn('👻 Ghost track detected (no data):', track.key);
              failedTracks.push(track.key);
          }
      });
      
      // Clean up ghost tracks
      if (failedTracks.length > 0) {
          console.log(`🧹 Cleaning up ${failedTracks.length} ghost tracks...`);
          const cleanedTracks = customTracks.filter(t => !failedTracks.includes(t.key));
          this.registry.set('customTracks', cleanedTracks);
          
          failedTracks.forEach(key => {
              delete audioData[key];
          });
          this.registry.set('customAudioData', audioData);
          
          console.log(`✓ Cleaned up ${failedTracks.length} ghost tracks`);
      }
      
      console.log('=== Custom Assets Restored ===');
  }
  
  showUploadProgress(current, total, statusMessage = null) {
      if (!this.uploadProgressContainer) {
          const { width, height } = this.scale;
          
          // Create container for progress UI
          this.uploadProgressContainer = this.add.container(width / 2, height / 2);
          this.uploadProgressContainer.setDepth(3000);
          
          // Semi-transparent background (slightly taller for status message)
          const bg = this.add.rectangle(0, 0, 500, 150, 0x000000, 0.85);
          bg.setStrokeStyle(3, 0x00ffff, 1);
          
          // Title text
          this.uploadProgressTitle = this.add.text(0, -50, 'PROCESSING FILES...', {
              fontSize: '24px',
              fontFamily: 'Impact',
              color: '#00ffff',
              stroke: '#000000',
              strokeThickness: 3
          }).setOrigin(0.5);
          
          // Status message text (for current file being processed)
          this.uploadProgressStatus = this.add.text(0, -20, '', {
              fontSize: '14px',
              fontFamily: 'Arial',
              color: '#ffff00',
              wordWrap: { width: 480 },
              align: 'center'
          }).setOrigin(0.5);
          
          // Progress bar background
          const barBg = this.add.rectangle(0, 15, 300, 20, 0x222222, 1);
          barBg.setStrokeStyle(2, 0x00ffff, 0.5);
          
          // Progress bar fill
          this.uploadProgressBar = this.add.rectangle(-150, 15, 0, 16, 0x00ff00, 1);
          
          // Progress text (X / Y)
          this.uploadProgressText = this.add.text(0, 50, `${current} / ${total}`, {
              fontSize: '18px',
              fontFamily: 'Arial',
              color: '#ffffff'
          }).setOrigin(0.5);
          
          // Store total for updates
          this.uploadProgressTotal = total;
          
          this.uploadProgressContainer.add([bg, this.uploadProgressTitle, this.uploadProgressStatus, barBg, this.uploadProgressBar, this.uploadProgressText]);
          
          // Pulse animation
          this.tweens.add({
              targets: this.uploadProgressTitle,
              scale: { from: 1, to: 1.05 },
              duration: 800,
              yoyo: true,
              repeat: -1,
              ease: 'Sine.easeInOut'
          });
      }
      
      // Update progress bar
      const progress = (current / total);
      const barWidth = 300 * progress;
      
      // Fix: Set origin to Left-Center so it grows from left
      this.uploadProgressBar.setOrigin(0, 0.5);
      this.uploadProgressBar.setPosition(-150, 15);
      this.uploadProgressBar.width = barWidth;
      
      // Update text
      this.uploadProgressText.setText(`${current} / ${total}`);
      
      // Update status message if provided
      if (this.uploadProgressStatus && statusMessage) {
          this.uploadProgressStatus.setText(statusMessage);
      }
      
      // Animate progress bar fill color based on progress
      const hue = progress < 0.5 ? 0xff0000 : progress < 0.8 ? 0xffff00 : 0x00ff00;
      this.uploadProgressBar.setFillStyle(hue);
  }
  
  hideUploadProgress() {
      if (this.uploadProgressContainer) {
          this.tweens.add({
              targets: this.uploadProgressContainer,
              alpha: 0,
              scale: 0.8,
              duration: 300,
              ease: 'Back.easeIn',
              onComplete: () => {
                  if (this.uploadProgressContainer) {
                      this.uploadProgressContainer.destroy();
                      this.uploadProgressContainer = null;
                      this.uploadProgressBar = null;
                      this.uploadProgressText = null;
                  }
              }
          });
      }
  }

  showFeedback(text, color = 0xffff00) {
      if (!this.activeFeedbacks) this.activeFeedbacks = [];
      // Clean up inactive messages
      this.activeFeedbacks = this.activeFeedbacks.filter(m => m.active);

      const colorHex = '#' + color.toString(16).padStart(6, '0');
      
      // Create text object first to measure height
      const msg = this.add.text(this.scale.width/2, 0, text, {
          fontSize: '42px',
          fontFamily: 'Impact',
          color: colorHex,
          stroke: '#000000',
          strokeThickness: 6,
          align: 'center',
          wordWrap: { width: this.scale.width * 0.8 }
      }).setOrigin(0.5).setDepth(3100);

      // Calculate vertical position to stack messages
      let targetY = this.scale.height * 0.55;
      if (this.activeFeedbacks.length > 0) {
          const lastMsg = this.activeFeedbacks[this.activeFeedbacks.length - 1];
          // Stack below the last message with padding
          targetY = lastMsg.y + (lastMsg.displayHeight / 2) + (msg.displayHeight / 2) + 40;
      }
      msg.y = targetY;
      
      this.activeFeedbacks.push(msg);

      // Entrance Animation
      msg.setScale(0);
      this.tweens.add({
          targets: msg,
          scale: 1,
          duration: 400,
          ease: 'Back.easeOut'
      });
      
      // Stay visible for 3 seconds then fade out
      this.time.delayedCall(3000, () => {
          if (msg.active) {
              this.tweens.add({
                  targets: msg,
                  alpha: 0,
                  y: msg.y - 30,
                  duration: 500,
                  onComplete: () => msg.destroy()
              });
          }
      });
  }

  // Debounced refresh to prevent excessive rebuilding during batch operations
  refreshGalleryDebounced(delay = 100) {
      // Don't schedule refresh if we're processing a batch
      if (this.isProcessingBatch) {
          return;
      }
      
      if (this.galleryRefreshTimer) {
          this.galleryRefreshTimer.remove();
      }
      this.galleryRefreshTimer = this.time.delayedCall(delay, () => {
          this.refreshGallery();
          this.galleryRefreshTimer = null;
      });
  }
  
  refreshGallery() {
      // Safety check - don't refresh during batch processing
      if (this.isProcessingBatch) {
          return;
      }
      
      // Stop all tweens on children before destroying to prevent onUpdate callbacks on destroyed objects
      try {
          this.imageGalleryContainer.each(child => {
              this.tweens.getTweensOf(child).forEach(tween => tween.stop());
              if (child.list) {
                  child.each(subChild => {
                      this.tweens.getTweensOf(subChild).forEach(tween => tween.stop());
                  });
              }
          });
          
          this.musicGalleryContainer.each(child => {
              this.tweens.getTweensOf(child).forEach(tween => tween.stop());
              if (child.list) {
                  child.each(subChild => {
                      this.tweens.getTweensOf(subChild).forEach(tween => tween.stop());
                  });
              }
          });
      } catch (e) {
          console.warn('Error stopping tweens:', e);
      }
      
      this.imageGalleryContainer.removeAll(true);
      this.musicGalleryContainer.removeAll(true);
      
      if (this.emptyText) {
          this.emptyText.destroy();
          this.emptyText = null;
      }
      
      const allDancers = this.registry.get('customDancers') || [];
      const allTracks = this.registry.get('customTracks') || [];
      // v2.2 Block 5: live search (empty query = everything, exactly as before)
      const q = String(this._labQuery || '').trim();
      const customDancers = q ? search(allDancers, q) : allDancers;
      const customTracks = q ? search(allTracks, q, [{ name: 'title', weight: 2 }, { name: 'name', weight: 2 }, { name: 'artist', weight: 1 }, { name: 'key', weight: 1 }]) : allTracks;
      const allVideos = this.registry.get('customVideos') || [], videos = q ? search(allVideos, q, [{ name: 'name', weight: 1 }]) : allVideos;
      this.labShown = { dancers: customDancers.length, tracks: customTracks.length, videos: videos.length };
      const { width, height } = this.scale;
      
      if (q && !customDancers.length && !customTracks.length && !videos.length && (allDancers.length || allTracks.length || allVideos.length)) {
          this.emptyText = this.add.text(width / 2, this.galleryViewportY + 70, `No matches for "${q}"`, {
              fontSize: '26px', fontFamily: 'Arial', color: '#ffffff', align: 'center'
          }).setOrigin(0.5);
          return;
      }
      if (!customDancers.length && !customTracks.length && !videos.length) {
          // Add to scene directly (not masked container)
          this.emptyText = this.add.text(width/2, this.galleryViewportY + this.galleryViewportHeight/2, "Nothing here yet.\nDrop pictures, GIFs, videos and songs anywhere, or draw a dancer.\nThey stay in this browser: nothing is sent anywhere.", {
              fontSize: '28px',
              fontFamily: 'Arial',
              color: '#ffffff', stroke: '#00384d', strokeThickness: 6,
              align: 'center',
              wordWrap: { width: width * 0.6 }
          }).setOrigin(0.5);
          
          // Add hover effect to empty gallery text
          this.emptyText.setInteractive();
          this.emptyText.on('pointerover', () => {
              this.tweens.add({ targets: this.emptyText, scale: 1.1, duration: 150, ease: 'Back.easeOut' });
              this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
          });
          this.emptyText.on('pointerout', () => {
              this.tweens.add({ targets: this.emptyText, scale: 1, duration: 150, ease: 'Back.easeOut' });
          });
          
          return;
      }
      
      // TWO COLUMN LAYOUT: Images on left, Music on right
      const leftColumnX = 150;
      const rightColumnX = width / 2 + 50;
      const startY = 0; // Start at 0 since container handles positioning
      
      // Helper to handle unified hover scaling with sub-elements (like delete btn)
      const setupItemHover = (container, hitAreas, scaleTarget = 1.05) => {
          let isHovered = false;
          let scaleTimer = null;
          
          const scaleUp = () => {
              isHovered = true;
              if (scaleTimer) {
                  scaleTimer.remove();
                  scaleTimer = null;
              }
              this.tweens.add({
                  targets: container,
                  scale: scaleTarget,
                  duration: 150,
                  ease: 'Back.easeOut'
              });
              
              // Find glow in container children if it exists and boost it
              const glow = container.list.find(c => c.isGlow);
              if (glow) {
                   this.tweens.add({ targets: glow, alpha: 0.3, duration: 150 });
              }
          };
          
          const scaleDown = () => {
              isHovered = false;
              // Delay scale down slightly to prevent flickering when moving between elements
              scaleTimer = this.time.delayedCall(50, () => {
                  if (!isHovered) {
                      this.tweens.add({
                          targets: container,
                          scale: 1.0,
                          duration: 150,
                          ease: 'Back.easeOut'
                      });
                      const glow = container.list.find(c => c.isGlow);
                      if (glow) {
                           this.tweens.add({ targets: glow, alpha: 0.1, duration: 150 });
                      }
                  }
              });
          };
          
          hitAreas.forEach(area => {
              area.on('pointerover', () => {
                  // Only play sound if transitioning from non-hovered state
                  if (!isHovered) this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
                  scaleUp();
              });
              area.on('pointerout', scaleDown);
          });
      };
      // --- LEFT COLUMN: PICTURES, GIFS AND VIDEOS ---
      this._badges = [];
      const cards = [...videos.map(video => ({ video })), ...customDancers.filter(key => this.textures.exists(key)).map(key => ({ key }))];
      cards.forEach((card, i) => this.imageGalleryContainer.add(this._dancerCard(card, leftColumnX + i % 3 * 110, startY + 62 + Math.floor(i / 3) * 110, setupItemHover)));
      this._paintBadges();

      // --- RIGHT COLUMN: MUSIC GALLERY ---
      if (customTracks.length > 0) {
          const musicStartY = startY + 60;
          const trackGapY = 60;
          const maxVisibleTracks = 8;
          
          customTracks.forEach((track, index) => {
              const trackY = musicStartY + (index * trackGapY);
              
              // Create item container at center of track slot
              const itemContainer = this.add.container(rightColumnX + 150, trackY);
              
              // Track Container Background with glow (Local coords 0,0)
              const trackBg = this.add.rectangle(0, 0, 380, 50, 0x000000, 0.7);
              trackBg.setStrokeStyle(2, 0xff00ff, 0.8);
              
              const trackGlow = this.add.rectangle(0, 0, 380, 50, 0xff00ff, 0.1);
              trackGlow.isGlow = true;
              
              // Interactive hit area for track hover
              const trackHitArea = this.add.rectangle(0, 0, 380, 50, 0x000000, 0).setInteractive({ useHandCursor: true });
              
              itemContainer.add([trackGlow, trackBg]);
              
              // Calculate offsets relative to center (rightColumnX + 150)
              // Original Text X was rightColumnX + 10. Center is rightColumnX + 150. Diff is -140.
              const textOffsetX = -140;
              
              // Music icon and title
              const trackText = this.add.text(textOffsetX, 0, `♫ ${track.title}`, {
                  fontSize: '18px',
                  fontFamily: 'Arial',
                  color: '#ffffff',
                  fontStyle: 'bold'
              }).setOrigin(0, 0.5);
              
              // Check if text is too long
              const maxWidth = 260;
              const hoverElements = [trackHitArea];
              
              if (trackText.width > maxWidth) {
                  // Crop text to fit box
                  trackText.setCrop(0, 0, maxWidth, trackText.height);
                  
                  // Add interactive area for scrolling (Local coords)
                  const scrollHitArea = this.add.rectangle(textOffsetX, 0, maxWidth, 30, 0x000000, 0);
                  scrollHitArea.setOrigin(0, 0.5);
                  scrollHitArea.setInteractive({ useHandCursor: true });
                  
                  hoverElements.push(scrollHitArea);
                  
                  // Initialize custom scroll property
                  trackText.scrollValue = 0;
                  const totalScroll = trackText.width - maxWidth + 20;
                  const originalX = trackText.x;
                  
                  // Scroll on hover
                  scrollHitArea.on('pointerover', () => {
                      if (trackText.scrollTween) trackText.scrollTween.stop();
                      
                      trackText.scrollTween = this.tweens.add({
                          targets: trackText,
                          scrollValue: totalScroll,
                          duration: totalScroll * 20,
                          ease: 'Linear',
                          onUpdate: () => {
                              const scroll = trackText.scrollValue;
                              trackText.x = originalX - scroll;
                              trackText.setCrop(scroll, 0, maxWidth, trackText.height);
                          }
                      });
                  });
                  
                  // Reset on hover out
                  scrollHitArea.on('pointerout', () => {
                      if (trackText.scrollTween) trackText.scrollTween.stop();
                      
                      trackText.scrollTween = this.tweens.add({
                          targets: trackText,
                          scrollValue: 0,
                          duration: 500,
                          ease: 'Cubic.easeOut',
                          onUpdate: () => {
                              const scroll = trackText.scrollValue;
                              trackText.x = originalX - scroll;
                              trackText.setCrop(scroll, 0, maxWidth, trackText.height);
                          }
                      });
                  });
                  
                  itemContainer.add(scrollHitArea);
              }
              
              // Artist/source text; a song this browser can not read says so (it can only be removed)
              const dead = !!(this._deadSongs && this._deadSongs.has(track.key));
              const artistText = this.add.text(textOffsetX, 15, dead ? CANT_PLAY : track.artist, {
                  fontSize: '14px',
                  fontFamily: 'Arial',
                  color: dead ? '#ffaa00' : '#cccccc'
              }).setOrigin(0, 0.5);
              
              // Delete Button (Offset: 300 - 150 = 150)
              const deleteBtn = this.add.text(150, 0, '×', {
                  fontSize: '28px',
                  fontFamily: 'Arial',
                  color: '#ff0000',
                  fontStyle: 'bold',
                  backgroundColor: 'rgba(0,0,0,0.8)',
                  padding: { x: 8, y: 2 }
                  }).setOrigin(0.5).setInteractive({ useHandCursor: true });
                  
                  hoverElements.push(deleteBtn);
                  deleteBtn.on('pointerdown', (pointer) => {
                      pointer.event.stopPropagation();
                      this.sound.play('menu-click', { volume: 0.5 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
                      this.removeCustomTrack(track.key);
                  });
              
              itemContainer.add([trackText, artistText, deleteBtn, trackHitArea]);
              
              // Re-order trackHitArea to be behind interactive elements if needed, 
              // or just rely on unified hover logic.
              itemContainer.sendToBack(trackHitArea);
              itemContainer.sendToBack(trackBg);
              itemContainer.sendToBack(trackGlow);
              setupItemHover(itemContainer, hoverElements);
              this.musicGalleryContainer.add(itemContainer);
          });
          
          // Add scroll indicator if too many tracks
          if (customTracks.length > maxVisibleTracks) {
              const scrollHint = this.add.text(rightColumnX + 150, musicStartY + (maxVisibleTracks * trackGapY) + 20, 
                  '↓ More tracks below ↓', {
                  fontSize: '16px',
                  fontFamily: 'Arial',
                  color: '#ffff00',
                  alpha: 0.7
              }).setOrigin(0.5);
              
              this.tweens.add({
                  targets: scrollHint,
                  alpha: { from: 0.4, to: 1 },
                  y: scrollHint.y + 5,
                  duration: 800,
                  yoyo: true,
                  repeat: -1
              });
              
              this.musicGalleryContainer.add(scrollHint);
          }
      }
      
      // Calculate content heights for independent scrolling
      const imageRows = Math.ceil(cards.length / 3);
      const imageContentHeight = cards.length > 0 ? (startY + 16 + imageRows * 110) : 0;
      const trackContentHeight = customTracks.length > 0 ? (startY + 60 + customTracks.length * 60) : 0;
      
      // Update max scroll for each gallery independently
      this.maxImageScrollY = Math.max(0, imageContentHeight - this.galleryViewportHeight);
      this.maxMusicScrollY = Math.max(0, trackContentHeight - this.galleryViewportHeight);
      
      // Stay where the player was (deleting one card used to jump back to the top)
      this.scrollImageGallery(0);
      this.scrollMusicGallery(0);
  }

  /** One card: the picture (GIFs move), delete, and two badges that pick who dances with it. */
  _dancerCard({ key, video }, x, y, onHover) {
      const card = this.add.container(x, y), value = video ? videoRole(video.key) : key, edge = video ? 0xffcc00 : 0x00ffff;
      const glow = this.add.rectangle(0, 0, 104, 104, edge, 0.1); glow.isGlow = true;
      const frame = this.add.rectangle(0, 0, 104, 104, 0x000000, 0.7).setStrokeStyle(3, edge, 0.8);
      const hit = this.add.rectangle(0, 0, 104, 104, 0x000000, 0).setInteractive({ useHandCursor: true });
      card.add([glow, frame]);
      const show = (texture) => {
          const img = this.add.sprite(0, -9, texture);
          img.setScale(Math.min(94 / img.width, 76 / img.height));
          card.addAt(img, 2);
          if (this.anims.exists(texture + '-anim')) img.play(texture + '-anim');
      };
      if (!video) show(key);
      else {
          card.add(this.add.text(0, -9, '▶', { fontSize: '30px', color: '#ffcc00' }).setOrigin(0.5));
          const length = clock(video.duration);          // how long it is, in the corner: two videos can look alike in one frame
          if (length) card.add(this.add.text(-48, -48, length, { fontSize: '12px', fontFamily: 'Arial, sans-serif', fontStyle: 'bold', color: '#ffcc00', backgroundColor: 'rgba(0,0,0,0.8)', padding: { x: 4, y: 2 } }));
          videoThumb(this.game, video.key).then(ok => { if (ok && card.active) { show('vthumb-' + video.key); } });
      }
      card.add(hit);
      const badge = (bx, role, label, colour) => {
          const bg = this.add.rectangle(bx, 41, 49, 19, 0x000000, 0.85).setStrokeStyle(1, colour, 0.9).setInteractive({ useHandCursor: true });
          const text = this.add.text(bx, 41, label, { fontSize: '12px', fontFamily: 'Arial, sans-serif', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5);
          bg.on('pointerdown', (pointer) => { pointer.event.stopPropagation(); this._chooseDancer(role, value); });
          this._badges.push({ role, value, bg, text, colour });
          card.add([bg, text]);
          return bg;
      };
      const you = badge(-26, 'playAs', 'YOU', 0x00ff88), rival = badge(26, 'playAgainst', 'RIVAL', 0xff4477);
      const del = this.add.text(42, -42, '×', { fontSize: '24px', fontFamily: 'Arial', color: '#ff0000', fontStyle: 'bold', backgroundColor: 'rgba(0,0,0,0.8)', padding: { x: 6, y: 2 } }).setOrigin(0.5).setInteractive({ useHandCursor: true });
      del.on('pointerdown', (pointer) => {
          pointer.event.stopPropagation();
          this.sound.play('menu-click', { volume: 0.5 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
          if (video) deleteVideo(this.game, video.key).then((gone) => { if (this.sys.isActive()) { this.refreshGallery(); if (gone) this.showFeedback('VIDEO REMOVED'); else this.showFeedback('VIDEO NOT REMOVED — TRY AGAIN', 0xff6600); } });
          else this.removeCustomDancer(key);
      });
      card.add(del);
      onHover(card, [hit, del, you, rival]);
      return card;
  }
  /** Tap once to choose, again to go back to everybody taking turns. */
  _chooseDancer(role, value) {
      const on = this.registry.get(role) !== value;
      this.registry.set(role, on ? value : null);
      this.sound.play('menu-click', { volume: 0.5 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
      this._paintBadges();
      const you = role === 'playAs';
      this.showFeedback(on ? (you ? 'THIS IS YOU NOW!' : 'THIS IS YOUR RIVAL NOW!') : (you ? 'YOU: ALL DANCERS TAKE TURNS' : 'RIVAL: ALL DANCERS TAKE TURNS'), you ? 0x00ff88 : 0xff4477);
  }
  _paintBadges() {
      for (const b of this._badges) {
          const on = this.registry.get(b.role) === b.value;
          b.bg.setFillStyle(on ? b.colour : 0x000000, on ? 1 : 0.85);
          b.text.setColor(on ? '#000000' : '#ffffff');
      }
  }
  
  _smallButton(x, y, label, colour, onClick) {
    const b = this.add.text(x, y, label, { fontSize: '16px', fontFamily: 'Impact, Arial', color: '#ffffff', backgroundColor: colour, padding: { x: 12, y: 7 }, stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    b.on('pointerover', () => this.tweens.add({ targets: b, scale: 1.08, duration: 100 }));
    b.on('pointerout', () => this.tweens.add({ targets: b, scale: 1, duration: 100 }));
    b.on('pointerdown', () => { this.sound.play('menu-click', { volume: 0.5 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) }); onClick(); });
    return b;
  }
  /** The invisible upload buttons and the search box lie on top of the game: out of the way while something is open. */
  _pageInputs(on) {
    for (const { element } of this.fileInputs || []) element.style.display = on ? '' : 'none';
    if (this._labSearch) this._labSearch.el.style.display = on ? '' : 'none';
  }

  openPixelArtEditor() {
    if (this._editor) return;
    this._pageInputs(false);
    this._editor = new PixelEditor(this, {
      onClose: () => { this._editor = null; this._pageInputs(true); },
      onSave: (book, perSecond) => {
        this._addAnimation(pixelPictures(book).map(data => ({ data, ms: 1000 / perSecond })), 'drawing').then((key) => {
          if (this.sys.isActive()) this.updateToggleButtonStates();
          return this.game.dancerStored?.(key);                 // main.js: did the browser store it?
        }).then((stored) => {
          if (!this.sys.isActive()) return;
          const what = book.frames.length > 1 ? 'ANIMATION' : 'DRAWING';
          if (stored !== false) this.showFeedback(what + ' SAVED!', 0x00ff00);
          else this.showFeedback(what + ' ADDED — HERE UNTIL YOU CLOSE THE PAGE (THE BROWSER DID NOT STORE IT)', 0xff6600);
        });
      }
    });
  }
  
  




  
  
  
  


  
  exportDancerPack() {
    const count = (k) => (this.registry.get(k) || []).length;
    if (!count('customDancers') && !count('customTracks')) { this.showFeedback('ADD SOMETHING FIRST', 0xff6600); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([makePack(this.registry)], { type: 'application/json' }));
    a.download = 'my-shuffle-rush-pack.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    this.showFeedback('PACK SAVED TO YOUR DOWNLOADS', 0x00ff00);
  }

  importDancerPack() {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.json,.txt,application/json'; input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('cancel', () => input.remove());
    input.onchange = async () => {
      const file = input.files && input.files[0]; input.remove();
      if (!file) return;
      try {
        const pack = readPack(await file.text(), (s) => LZString.decompressFromEncodedURIComponent(s)), added = addPack(this.registry, pack);
        await this.restoreCustomAssets();
        const lost = await this._notStored([...pack.customDancers.map(key => ({ name: key, key })), ...pack.customTracks.map(t => ({ name: t.title, key: t.key, song: true }))]);
        if (!this.sys.isActive()) return;
        this.refreshGallery(); this.updateToggleButtonStates();
        this.showFeedback(added.dancers + added.tracks ? `${added.dancers} DANCERS + ${added.tracks} SONGS ADDED!` : 'YOU ALREADY HAVE ALL OF THIS', 0x00ff00);
        if (lost.length) this.showFeedback(`${lost.length} of them: ${ONLY_HERE}`, 0xff6600);
      } catch (e) { console.error('Pack:', e); this.showFeedback(String(e.message || 'THIS FILE CAN NOT BE READ').toUpperCase(), 0xff0000); }
    };
    input.click();
  }

}

