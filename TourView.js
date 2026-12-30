/**
 * TourView.js (v2.6) — what is seen of the tour during a run: the card at the start of a stage, and the stars at its end.
 * The map with the nine stages is TourScene.js, the rules are in Tour.js.
 */
import Phaser from 'phaser';
import GlassUI from './GlassUI.js';
import { STAGES, TWISTS, TIPS, CLEAN, EXACT, READ_MS } from './Tour.js';

export const GOLD = 0xffd84a;
const DIM = 0x4a4560, WORDS = 'Arial Black, Arial, sans-serif', BIG = 'Impact, "Arial Black", sans-serif';

/** Text in the middle of (x, y), white with a dark edge unless told otherwise, and never wider than wide. */
export function words(scene, x, y, text, size, { color = '#ffffff', font = WORDS, wide = 0, edge = Math.max(3, Math.round(size / 9)), align = 'center' } = {}) {
  const t = scene.add.text(x, y, text, { fontSize: `${size}px`, fontFamily: font, color, stroke: '#0b0616', strokeThickness: edge, align }).setOrigin(0.5);
  if (wide && t.width > wide) t.setScale(wide / t.width);
  return t;
}
/** Three stars in a row, so many of them won. → the star shapes */
export function starRow(scene, x, y, won, r, gap = r * 2.3) {
  return [0, 1, 2].map(i => scene.add.star(x + (i - 1) * gap, y, 5, r * 0.46, r, i < won ? GOLD : DIM).setStrokeStyle(Math.max(2, r / 9), i < won ? 0x7a4b00 : 0x221d33));
}

/** The card of a stage: it slides in while the song is looked up, lies behind the notes, and goes by itself. */
export function showStageCard(scene, tour) {
  const { width, height } = scene.scale, { stage, n } = tour, y = height * 0.4, calm = !!scene.stage?.calm;
  const card = scene.add.container(calm ? 0 : -width, 0, [
    scene.add.rectangle(width / 2, y, width, 190, 0x07040f, 0.78), scene.add.rectangle(width / 2, y - 95, width, 4, GOLD), scene.add.rectangle(width / 2, y + 95, width, 4, GOLD),
    words(scene, width / 2, y - 66, `STAGE ${n} OF ${STAGES.length}`, 24, { color: '#ffd84a' }), words(scene, width / 2, y - 18, stage.name, 62, { font: BIG, wide: width - 80 }),
    words(scene, width / 2, y + 36, stage.twists.length ? stage.twists.map(t => TWISTS[t]).join(' ') : 'Find the beat and keep it.', 24, { wide: width - 60 }),
    words(scene, width / 2, y + 72, `BEAT ${tour.size} RIVALS. THE BOSS IS ${tour.rival(tour.size - 1)}.`, 20, { color: '#cfe8ff', wide: width - 60 })
  ]).setDepth(9);                                                                                       // the notes fall in front of it (they are at 10)
  if (calm) { card.setAlpha(0); scene.tweens.add({ targets: card, alpha: 1, duration: 300 }); } else scene.tweens.add({ targets: card, x: 0, duration: 420, ease: 'Cubic.easeOut' });
  scene.time.delayedCall(READ_MS, () => scene.tweens.add({ targets: card, ...(calm ? { alpha: 0 } : { x: width }), duration: 380, ease: 'Cubic.easeIn', onComplete: () => card.destroy() }));
  return card;
}

const percent = (v) => `${Math.floor(v * 100)}%`;

/**
 * The end of a stage. result: TourRun.result(). saved: Tour.save(). go: { again, next, map }, what the buttons do; next is null when there is no next stage.
 * ENTER is the first button, R is AGAIN, ESC is the map. The keys wait a second, for the player's hands are still on the notes.
 */
export function showStageEnd(scene, tour, result, saved, go) {
  const { width, height } = scene.scale, mid = width / 2, calm = !!scene.stage?.calm, { stage, n } = tour, top = height * 0.13, sfx = scene._sfx ? scene._sfx() : 1, on = (o) => o.setDepth(2002);
  const veil = scene.add.rectangle(mid, height / 2, width, height, 0x05030c, 0.86).setDepth(2000).setInteractive().setAlpha(0); scene.tweens.add({ targets: veil, alpha: 1, duration: 300 });
  on(words(scene, mid, top, result.won ? 'STAGE CLEAR!' : 'STAGE FAILED', 74, { font: BIG, color: result.won ? '#7dffa6' : '#ff6b7d' })); on(words(scene, mid, top + 62, `STAGE ${n}: ${stage.name}`, 26, { wide: width - 80 }));
  const row = starRow(scene, mid, top + 160, result.stars, 54, 150); row.forEach((star, i) => {
    on(star); if (i >= result.stars) return; star.setScale(0);
    scene.tweens.add({ targets: star, scale: 1, ...(calm ? {} : { angle: { from: -140, to: 0 } }), delay: 450 + i * 380, duration: calm ? 1 : 420, ease: 'Back.easeOut', onStart: () => { scene.sound.play('successful-hit', { volume: 0.45 * sfx, rate: 1 + i * 0.18 }); if (!calm) scene.juice?.burst(star.x, star.y, GOLD, 14, { reach: 170, ms: 700, size: 0.3, depth: 2001 }); } });
  });
  const facts = [['NOTES HIT', percent(result.clean)], ['PERFECT', percent(result.exact)], ['BEST COMBO', String(result.bestCombo)], ['SCORE', result.score.toLocaleString('en-US')]];
  facts.forEach(([name, value], i) => { const x = mid + (i - 1.5) * 200; on(words(scene, x, top + 262, value, 36, { font: BIG, wide: 190 })); on(words(scene, x, top + 298, name, 17, { color: '#cfe8ff' })); });
  const left = tour.size - scene.enemiesDefeated, tip = !result.won ? `${left} RIVAL${left === 1 ? '' : 'S'} LEFT. ${TIPS[stage.twists[0] || 'none']}` : result.stars === 3 ? 'ALL THREE STARS.' : result.noFail ? 'NO-FAIL IS ON: ONE STAR A STAGE.' : result.stars === 1 ? `SECOND STAR: HIT ${percent(CLEAN)} OF THE NOTES.` : `THIRD STAR: ${percent(EXACT)} OF THE HITS PERFECT.`;
  on(words(scene, mid, top + 344, tip, 20, { color: '#ffe9a6', wide: width - 60 }));
  const news = [saved.finished && 'THE WHOLE TOUR IS CLEARED. THE HOUSE IS STILL DANCING.', saved.notes && `NEW NOTES: ${saved.notes.label}. CHOOSE THEM ON THE TOUR MAP.`, saved.record && 'YOUR BEST SCORE ON THIS STAGE.', saved.opened && `STAGE ${saved.opened} IS OPEN: ${STAGES[saved.opened - 1].name}.`].filter(Boolean)[0]; if (news) on(words(scene, mid, top + 378, news, 20, { color: '#7dffa6', wide: width - 60 }));
  let done = false; const once = (act) => () => { if (done) return; done = true; scene.sound.play('menu-click', { volume: 0.3 * sfx }); act(); };
  const list = [result.won && go.next && ['NEXT STAGE', once(go.next), 0x18b85c], ['AGAIN', once(go.again), result.won ? 0x4b3aa8 : 0x18b85c], ['TOUR MAP', once(go.map), 0x4b3aa8]].filter(Boolean);
  list.forEach(([label, act, color], i) => on(GlassUI.button(scene, mid + (i - (list.length - 1) / 2) * 240, top + 452, 220, 66, label, { color, fontSize: '24px', onClick: act })));
  on(words(scene, mid, top + 510, `ENTER: ${list[0][0]}   R: AGAIN   ESC: TOUR MAP`, 16, { color: '#b9b2cf' }));
  scene.time.delayedCall(1000, () => scene.input.keyboard?.on('keydown', (e) => { if (e.repeat) return; if (e.code === 'Enter' || e.code === 'NumpadEnter') list[0][1](); else if (e.code === 'KeyR') list.find(b => b[0] === 'AGAIN')[1](); else if (e.code === 'Escape') list[list.length - 1][1](); }));
}
