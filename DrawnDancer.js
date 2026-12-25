/**
 * DrawnDancer (v2.4) — dancers made of code, for when the pictures are missing (a fresh clone has none).
 *
 * Each is a skeleton: the feet are placed and the knees bend to suit, so nobody slides over the floor.
 * One beat is 12 pictures; the next beat is the same 12 in a mirror, so left and right take turns.
 */
export const DANCE_FRAMES = 12;
const W = 200, H = 250, GROUND = 240, MID = W / 2, TAU = Math.PI * 2, RAD = Math.PI / 180;
const THIGH = 50, SHIN = 50, TORSO = 60, UPPER = 34, FORE = 33;
const sin = (u) => Math.sin(Math.PI * u), cos = (u) => Math.cos(Math.PI * u);
/** 1 on the beat, 0 half-way to the next. */
const onBeat = (u) => (1 + Math.cos(TAU * u)) / 2;
const lift = (u) => Math.max(0, sin(u)) ** 1.5;

/**
 * u = time in beats, 0..2. Everything is said for the LEFT side; the right side does the same a beat later.
 * hips: x (left/right), drop · lean, head: degrees · foot: out from the middle, up from the floor ·
 * arm: [upper, forearm] in degrees from hanging down, outwards; the forearm counts from hanging down too.
 */
export const DANCES = {
  step:  { hips: (u) => ({ x: 9 * sin(u), drop: 1 + 8 * onBeat(u), lean: 5 * sin(u), head: -7 * sin(u) }), foot: (u) => ({ out: 20 + 4 * lift(u), up: 15 * lift(u) }), arm: (u) => [38 + 26 * cos(u), 118 + 28 * cos(u)] },
  pogo:  { hips: (u) => ({ x: 0, drop: 9 * onBeat(u) - 13 * Math.abs(sin(u)), lean: 3 * cos(u), head: 6 * cos(u) }), foot: (u) => ({ out: 15 + 6 * Math.abs(sin(u)), up: 17 * Math.abs(sin(u)) }), arm: (u) => [138 + 12 * onBeat(u), 166 - 26 * onBeat(u)] },
  point: { hips: (u) => ({ x: -13 * cos(u), drop: 3 + 5 * onBeat(u + 0.5), lean: 9 * cos(u), head: 9 * cos(u) }), foot: (u) => ({ out: 30, up: 0 }), arm: (u) => { const k = (1 + cos(u)) / 2; return [40 + 104 * k, -34 + 180 * k]; } },
  run:   { hips: (u) => ({ x: 4 * sin(u), drop: 3 + 7 * onBeat(u), lean: 3 * sin(u), head: 4 * sin(u) }), foot: (u) => ({ out: 13 + 15 * cos(u), up: 32 * lift(u) }), arm: (u) => [30 - 34 * cos(u), 96 - 26 * cos(u)] },
  wave:  { hips: (u) => ({ x: 8 * sin(u), drop: 1 + 6 * onBeat(u), lean: 4 * sin(u), head: -5 * sin(u) }), foot: () => ({ out: 23, up: 0 }), arm: (u) => [92 + 22 * sin(u), 92 + 44 * sin(u - 0.35)] },
  kick:  { hips: (u) => ({ x: 7 * sin(u), drop: 2 + 7 * onBeat(u), lean: 8 * sin(u), head: -6 * sin(u) }), foot: (u) => ({ out: 17 + 38 * lift(u), up: 34 * lift(u) }), arm: (u) => [78 - 26 * cos(u), 62 - 48 * cos(u)] },
  twist: { hips: (u) => ({ x: 10 * cos(u), drop: 8 + 9 * onBeat(u), lean: -7 * cos(u), head: 8 * cos(u) }), foot: () => ({ out: 13, up: 0 }), arm: (u) => [46 + 24 * cos(u), 128 - 30 * cos(u)] },
  cans:  { hips: (u) => ({ x: 8 * cos(u), drop: 2 + 8 * onBeat(u), lean: 6 * cos(u), head: 12 * cos(u) }), foot: (u) => ({ out: 22 + 3 * lift(u), up: 8 * lift(u) }), arm: (u) => { const k = (1 + cos(u)) / 2; return [98 + 58 * k, 226 - 54 * k]; } }
};
/** Ten people. hair: short, tail, afro, cap, long, spikes, buns. */
export const PEOPLE = [
  { dance: 'step', hair: 'tail' }, { dance: 'cans', hair: 'short', flare: 1 }, { dance: 'pogo', hair: 'spikes' }, { dance: 'point', hair: 'afro', flare: 1 }, { dance: 'wave', hair: 'long', skirt: 1 },
  { dance: 'run', hair: 'cap' }, { dance: 'kick', hair: 'buns', skirt: 1 }, { dance: 'twist', hair: 'short' }, { dance: 'step', hair: 'afro', skirt: 1 }, { dance: 'cans', hair: 'cap', flare: 1 }
];

/** The joints of one moment, in the coordinates of a 200 × 250 picture. */
export function joints(dance, u) {
  const d = DANCES[dance], b = d.hips(u), hip = { x: MID + b.x, y: GROUND - 5 - THIGH - SHIN + 4 + b.drop }, lean = b.lean * RAD;
  const chest = { x: hip.x + Math.sin(lean) * TORSO, y: hip.y - Math.cos(lean) * TORSO };
  const side = (s, t) => {
    const f = d.foot(t), a = d.arm(t), foot = { x: MID + s * f.out, y: GROUND - 5 - f.up }, root = { x: hip.x + s * 8, y: hip.y };
    // the knee: where a 50 px thigh and a 50 px shin meet, bent outwards
    let dx = foot.x - root.x, dy = foot.y - root.y, far = Math.hypot(dx, dy); const reach = THIGH + SHIN - 0.5;
    if (far > reach) { foot.x = root.x + dx / far * reach; foot.y = root.y + dy / far * reach; dx = foot.x - root.x; dy = foot.y - root.y; far = reach; }
    const bend = Math.sqrt(Math.max(0, THIGH ** 2 - (far / 2) ** 2)), knee = { x: root.x + dx / 2 + s * bend * Math.abs(dy) / far, y: root.y + dy / 2 - bend * Math.abs(dx) / far * (dx * s > 0 ? 1 : -1) };
    const shoulder = { x: chest.x + s * 14 * Math.cos(lean), y: chest.y + 6 + s * 14 * Math.sin(lean) };
    const elbow = { x: shoulder.x + s * Math.sin(a[0] * RAD) * UPPER, y: shoulder.y + Math.cos(a[0] * RAD) * UPPER }, hand = { x: elbow.x + s * Math.sin(a[1] * RAD) * FORE, y: elbow.y + Math.cos(a[1] * RAD) * FORE };
    return { root, knee, foot, shoulder, elbow, hand };
  };
  const tilt = lean + b.head * RAD;
  return { hip, chest, lean, tilt, head: { x: chest.x + Math.sin(tilt) * 25, y: chest.y - Math.cos(tilt) * 25 }, left: side(-1, u), right: side(1, u + 1), swing: -b.x };
}

/** Paints a figure in white. Thin gaps (cut out again) separate the headphones, the wire and the player. */
export function drawFigure(ctx, j, look) {
  const { hip, chest, head, left, right } = j;
  ctx.fillStyle = ctx.strokeStyle = '#ffffff'; ctx.lineCap = ctx.lineJoin = 'round';
  const limb = (a, b, from, to) => {                                                           // a tapered capsule
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, at = Math.atan2(ny, nx);
    ctx.beginPath(); ctx.arc(a.x, a.y, from, at, at + Math.PI); ctx.arc(b.x, b.y, to, at + Math.PI, at + TAU); ctx.closePath(); ctx.fill();
  };
  for (const [s, leg] of [[-1, left], [1, right]]) {
    const { knee, foot } = leg; limb(leg.root, knee, 10.5, 8); limb(knee, foot, 8, 5.5);
    if (look.flare) { const l = Math.hypot(foot.x - knee.x, foot.y - knee.y), ux = (foot.x - knee.x) / l, uy = (foot.y - knee.y) / l; ctx.beginPath(); ctx.moveTo(knee.x + ux * 8 - uy * 7.5, knee.y + uy * 8 + ux * 7.5); ctx.lineTo(foot.x - ux * 3 - uy * 12, foot.y - uy * 3 + ux * 12); ctx.lineTo(foot.x - ux * 3 + uy * 12, foot.y - uy * 3 - ux * 12); ctx.lineTo(knee.x + ux * 8 + uy * 7.5, knee.y + uy * 8 - ux * 7.5); ctx.closePath(); ctx.fill(); }
    ctx.save(); ctx.translate(leg.foot.x, leg.foot.y); ctx.rotate(s * -Math.max(0, (GROUND - 5 - leg.foot.y) / 60));
    ctx.beginPath(); ctx.moveTo(-s * 6, -6); ctx.quadraticCurveTo(s * 5, -7, s * 17, 0); ctx.quadraticCurveTo(s * 20, 5, s * 14, 5); ctx.lineTo(-s * 7, 5); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  // body: shoulders, waist, hips
  ctx.save(); ctx.translate(hip.x, hip.y); ctx.rotate(j.lean);
  ctx.beginPath(); ctx.moveTo(-14, -TORSO + 2); ctx.quadraticCurveTo(0, -TORSO - 7, 14, -TORSO + 2); ctx.quadraticCurveTo(18, -TORSO + 9, 15, -TORSO + 20);
  ctx.quadraticCurveTo(8, -24, 15, 2); ctx.quadraticCurveTo(0, 14, -15, 2); ctx.quadraticCurveTo(-8, -24, -15, -TORSO + 20); ctx.quadraticCurveTo(-18, -TORSO + 9, -14, -TORSO + 2); ctx.fill();
  if (look.skirt) { const w = j.swing * 0.9; ctx.beginPath(); ctx.moveTo(-11, -17); ctx.lineTo(11, -17); ctx.quadraticCurveTo(21, 6, 28 + w, 31); ctx.quadraticCurveTo(w, 41, -28 + w, 31); ctx.quadraticCurveTo(-21, 6, -11, -17); ctx.fill(); }
  ctx.restore();
  for (const arm of [left, right]) { limb(arm.shoulder, arm.elbow, 6.5, 5); limb(arm.elbow, arm.hand, 5, 3.6); ctx.beginPath(); ctx.arc(arm.hand.x, arm.hand.y, 5, 0, TAU); ctx.fill(); }
  limb({ x: chest.x, y: chest.y + 2 }, head, 6, 6);

  ctx.save(); ctx.translate(head.x, head.y); ctx.rotate(j.tilt);
  ctx.beginPath(); ctx.ellipse(0, 0, 13.5, 16.5, 0, 0, TAU); ctx.fill();
  const drift = -j.swing * 0.9;
  if (look.hair === 'afro') { ctx.beginPath(); ctx.arc(0, -6, 24, 0, TAU); ctx.fill(); }
  else if (look.hair === 'cap') { ctx.beginPath(); ctx.arc(0, -5, 15.5, Math.PI, TAU); ctx.closePath(); ctx.fill(); }
  else if (look.hair === 'spikes') { ctx.beginPath(); ctx.moveTo(-15, 2); for (let i = 0; i <= 6; i++) { const a = Math.PI + i / 6 * Math.PI; ctx.lineTo(Math.cos(a) * 28, Math.sin(a) * 28 - 2); if (i < 6) { const m = a + Math.PI / 12; ctx.lineTo(Math.cos(m) * 16, Math.sin(m) * 17); } } ctx.lineTo(15, 2); ctx.closePath(); ctx.fill(); }
  else if (look.hair === 'long') { ctx.beginPath(); ctx.moveTo(-15, -6); ctx.quadraticCurveTo(0, -27, 15, -6); ctx.quadraticCurveTo(21 + drift * 0.6, 14, 17 + drift, 36); ctx.quadraticCurveTo(9 + drift * 0.6, 30, 9, 14); ctx.lineTo(-9, 14); ctx.quadraticCurveTo(-9 + drift * 0.6, 30, -17 + drift, 36); ctx.quadraticCurveTo(-21 + drift * 0.6, 14, -15, -6); ctx.fill(); }
  else if (look.hair === 'buns') { for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * 13, -15, 8, 0, TAU); ctx.fill(); } ctx.beginPath(); ctx.arc(0, -4, 14.8, Math.PI, TAU); ctx.fill(); }
  else { ctx.beginPath(); ctx.arc(0, -4, 15.5, Math.PI * 0.95, Math.PI * 2.05); ctx.fill(); if (look.hair === 'tail') { ctx.beginPath(); ctx.moveTo(-4, -17); ctx.quadraticCurveTo(-26 + drift, -26, -30 + drift * 1.6, 12); ctx.quadraticCurveTo(-20 + drift, 0, -8, -4); ctx.fill(); } }
  // headphones: a gap around them makes them readable in one colour
  const over = look.hair === 'afro' ? 20 : 17.5, cups = () => { for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 15, 1, 5.5, 8, 0, 0, TAU); ctx.fill(); } }, band = () => { ctx.beginPath(); ctx.arc(0, 0, over, Math.PI * 1.04, Math.PI * 1.96); ctx.stroke(); };
  ctx.globalCompositeOperation = 'destination-out'; ctx.lineWidth = 8; band(); for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 15, 1, 8, 10.5, 0, 0, TAU); ctx.fill(); }
  ctx.globalCompositeOperation = 'source-over'; ctx.lineWidth = 4; band(); cups();
  if (look.hair === 'cap') { ctx.beginPath(); ctx.moveTo(-3, -12); ctx.quadraticCurveTo(16, -15, 31, -6); ctx.quadraticCurveTo(33, -2, 27, -3); ctx.quadraticCurveTo(14, -8, -3, -6); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  // the player on the hip, and its wire
  ctx.save(); ctx.translate(hip.x, hip.y); ctx.rotate(j.lean); ctx.globalCompositeOperation = 'destination-out';
  ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(-9, -TORSO + 3); ctx.quadraticCurveTo(4 + j.swing * 0.5, -34, 5, -13); ctx.stroke();
  ctx.lineWidth = 1.6; ctx.strokeRect(1, -13, 9, 13); ctx.beginPath(); ctx.arc(5.5, -4, 2, 0, TAU); ctx.fill();
  ctx.restore();
}

/** Makes texture `key`: 12 pictures of one person dancing. Draw frame floor(phase × 12), mirrored on every other beat. */
export function bakeDancer(textures, key, person) {
  const look = PEOPLE[person % PEOPLE.length], cols = 4, rows = DANCE_FRAMES / cols, texture = textures.createCanvas(key, cols * W, rows * H), ctx = texture.getContext();
  for (let i = 0; i < DANCE_FRAMES; i++) {
    const x = i % cols * W, y = Math.floor(i / cols) * H;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, W, H); ctx.clip(); ctx.translate(x, y); drawFigure(ctx, joints(look.dance, i / DANCE_FRAMES), look); ctx.restore();
    texture.add(i, 0, x, y, W, H);
  }
  texture.refresh();
  texture.customData.dance = true;
  return texture;
}
