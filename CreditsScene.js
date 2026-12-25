

import Phaser from 'phaser';
import ThemeManager from './ThemeManager.js';
import MenuShow from './MenuShow.js';
import { useStandIns } from './StandIns.js';

export default class CreditsScene extends Phaser.Scene {
  constructor() {
    super({ key: 'CreditsScene' });
  }

  preload() {
    this.load.audio('menu-click', 'assets/menu-click-by-leszek_szary-of-freesound_community.mp3');
    useStandIns(this);
  }
  create() {
    const { width, height } = this.scale;
    // Dynamic color-changing background (Vibrant like Menu!)
    ThemeManager.init(this.registry);
    this.colors = ThemeManager.menuPalette();
    this.show = new MenuShow(this);
    // Title
    const titleStyle = {
      fontSize: '80px',
      fontFamily: 'Impact, "Helvetica Neue", sans-serif',
      color: '#ffffff',
      fontStyle: 'bold',
      stroke: '#000000',
      strokeThickness: 6
    };

    const title = this.add.text(width / 2, height * 0.15, 'CREDITS', titleStyle);
    title.setOrigin(0.5);

    // Game Title
    const gameInfoStyle = {
      fontSize: '36px',
      fontFamily: '"Helvetica Neue", sans-serif',
      color: '#ffffff',
      align: 'center'
    };

    const gameInfo = this.add.text(
      width / 2,
      height * 0.3,
      'SHUFFLE RUSH\nRhythm Battle Game',
      gameInfoStyle
    );
    gameInfo.setOrigin(0.5);
    gameInfo.setLineSpacing(10);

    // Creator Section with LinkedIn placeholder
    const creatorStyle = {
      fontSize: '28px',
      fontFamily: '"Helvetica Neue", Arial, sans-serif',
      color: '#ffffff',
      align: 'center',
      lineSpacing: 15
    };

    const creatorText = this.add.text(
      width / 2,
      height * 0.48,
      'Created by Maximiliano Garcia\nwith help from Rosebud AI',
      creatorStyle
    );
    creatorText.setOrigin(0.5);
    creatorText.setLineSpacing(15);
    // LinkedIn Button (Clickable)
    const linkedInIcon = this.add.text(width / 2, height * 0.60, 'in', {
      fontSize: '44px',
      fontFamily: 'Arial Black, sans-serif',
      color: '#0077b5',
      fontStyle: 'bold',
      backgroundColor: '#ffffff',
      padding: { x: 12, y: 8 }
    });
    linkedInIcon.setOrigin(0.5);
    linkedInIcon.setInteractive({ useHandCursor: true });
    
    // Button interactions
    linkedInIcon.on('pointerover', () => {
        this.tweens.add({ targets: linkedInIcon, scale: 1.1, duration: 100 });
        this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    linkedInIcon.on('pointerout', () => {
        this.tweens.add({ targets: linkedInIcon, scale: 1, duration: 100 });
    });
    linkedInIcon.on('pointerdown', (pointer) => {
        pointer.event.stopPropagation();
        this.sound.play('menu-click', { volume: 0.3 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });
    
    // Use pointerup for better mobile compatibility
    linkedInIcon.on('pointerup', (pointer) => {
        pointer.event.stopPropagation();
        
        const url = 'https://www.linkedin.com/in/maximiliano-garcia642/';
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
             // Visual feedback
             const originalColor = linkedInIcon.style.color;
             const originalText = connectText.text;
             
             linkedInIcon.setColor('#00ff00');
             connectText.setText('LINK COPIED TO CLIPBOARD!');
             connectText.setColor('#00ff00');
             
             this.time.delayedCall(2000, () => {
                 if (linkedInIcon.scene) {
                     linkedInIcon.setColor('#0077b5');
                     connectText.setText(originalText);
                     connectText.setColor('#ffffff');
                 }
             });
        }).catch(err => {
            console.error('Failed to copy', err);
            // Fallback for desktop only
            if (!this.sys.game.device.os.android && !this.sys.game.device.os.iOS) {
                window.open(url, '_blank');
            }
        });
    });
    // "Connect on LinkedIn" text below button
    const connectText = this.add.text(
        width / 2,
        height * 0.68,
        'Connect with Me on LinkedIn',
        {
            fontSize: '20px',
            fontFamily: '"Helvetica Neue", Arial, sans-serif',
            color: '#ffffff',
            align: 'center'
        }
    );
    connectText.setOrigin(0.5);
    // Additional credits
    const additionalStyle = {
      fontSize: '16px',
      fontFamily: 'Arial, sans-serif',
      color: '#cccccc',
      align: 'center',
      wordWrap: { width: width * 0.8 }
    };
    // Music/SFX Credits
    const musicCreditsText = this.add.text(
      width / 2,
      height * 0.75,
      'Community-made royalty free music (like the menu theme - Back 2 Back by One Wave) and sound effects from premiumbeat.com and pixabay.com.',
      additionalStyle
    );
    musicCreditsText.setOrigin(0.5);
    musicCreditsText.setLineSpacing(6);
    // Second line: whose open-source code is in the game (the licences are in THIRD_PARTY_NOTICES.md and in the files).
    const disclaimerText = 'The assets generated for this project were done so in good faith and inspiration from the frutiger metro era.\nOpen-source code: Phaser, ZzFX (Frank Force), phaser3-lightning-plugin (R. Davey, P. Sletvold).';
    const additionalCredits = this.add.text(
      width / 2,
      height * 0.83,
      disclaimerText,
      additionalStyle
    );
    additionalCredits.setOrigin(0.5);
    additionalCredits.setLineSpacing(8);
    // Back button
    const backButton = this.add.ellipse(width / 2, height * 0.92, 200, 60, 0xffffff).setSmoothness(96);
    backButton.setInteractive({ useHandCursor: true });
    const backHighlight = this.add.ellipse(width / 2, height * 0.92 - 6, 170, 25, 0xffffff, 0.4).setSmoothness(96);
    const backText = this.add.text(width / 2, height * 0.92, 'BACK', {
      fontSize: '32px',
      fontFamily: 'Impact, sans-serif',
      color: '#ff0066',
      fontStyle: 'bold'
    });
    backText.setOrigin(0.5);

    // Button interactions
    backButton.on('pointerover', () => {
      this.tweens.add({
        targets: [backButton, backHighlight, backText],
        scale: 1.08,
        duration: 150,
        ease: 'Back.easeOut'
      });
      this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
    });

    backButton.on('pointerout', () => {
      this.tweens.add({
        targets: [backButton, backHighlight, backText],
        scale: 1,
        duration: 150
      });
    });

    backButton.on('pointerdown', () => {
      this.sound.play('menu-click', { volume: 0.3 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
      this.cameras.main.fadeOut(400, 255, 0, 102);
      this.time.delayedCall(400, () => {
        this.scene.start('MenuScene');
      });
    });
    
    // Add 3D Levitation Effect to text elements
    const floatingElements = [
      { target: title, depth: 1.0 },
      { target: gameInfo, depth: 0.8 },
      { target: creatorText, depth: 0.8 },
      { target: linkedInIcon, depth: 0.6 },
      { target: connectText, depth: 0.6 },
      { target: musicCreditsText, depth: 0.5 },
      { target: additionalCredits, depth: 0.4 }
    ];
    floatingElements.forEach((item, index) => {
      const { target, depth } = item;
      const startY = target.y;
      // Vertical "Breathing" motion
      this.tweens.add({
        targets: target,
        y: startY - (12 * depth),
        duration: 3500 + (index * 600), // Slower, smoother duration
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
        delay: index * 250
      });
      // Avoid scaling/rotating the interactive button to prevent hit area issues/conflicts
      if (target !== linkedInIcon && target !== backButton) {
        // Subtle horizontal sway for 3D feel
        this.tweens.add({
          targets: target,
          x: target.x + (index % 2 === 0 ? 6 : -6) * depth,
          rotation: (index % 2 === 0 ? 0.025 : -0.025) * depth,
          duration: 5000 + (index * 800), // Slower, more graceful sway
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
          delay: index * 300
        });
      }
    });
    // Add interactive hover effects to non-button text elements (Fun "Pop" effect)
    const interactiveTexts = [title, gameInfo, creatorText, connectText, musicCreditsText, additionalCredits];
    
    interactiveTexts.forEach(text => {
        text.setInteractive();
        text.on('pointerover', () => {
            this.tweens.add({ targets: text, scale: 1.1, duration: 150, ease: 'Back.easeOut' });
            this.sound.play('menu-click', { volume: 0.2 * ((this.registry.get('sfxVol') ?? 0.5) / 0.5) });
        });
        text.on('pointerout', () => {
            this.tweens.add({ targets: text, scale: 1, duration: 150, ease: 'Back.easeOut' });
        });
    });
    // Fade in
    this.cameras.main.fadeIn(500, 255, 0, 102);
  }
  update(time, delta) { this.show?.update(delta); }
}
