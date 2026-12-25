/**
 * GifFrames (v2.4) — whole pictures from the patches of a GIF.
 *
 * Most GIFs store only what changed since the frame before, so a patch means nothing by itself: it goes
 * on top of the picture so far, and afterwards the picture is left (disposal 1), cleared where the patch
 * was (2) or put back as it was (3). The Lab used to draw every patch on an empty canvas, which turned
 * most GIFs into scraps, and it blew every frame up to 1000 px.
 *
 * No Phaser and no canvas here, so tests can run it in Node. Frames have the shape gifuct-js gives them.
 */
/** A dancer is about 200 px tall on screen: this is as big as a stored frame needs to be. */
export const GIF_LIMITS = { frames: 60, width: 400, height: 320 };

/** How long a frame stays. Browsers show 0 and 1 (hundredths) as a tenth of a second; so does this. */
export const frameMs = (delay) => (Number(delay) >= 20 ? Number(delay) : 100);

/** Yields { rgba, ms } per frame. rgba is one buffer that is used again: copy it if you keep it. */
export function* wholeFrames(frames, width, height) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (const frame of frames) {
    const { left, top, width: w, height: h } = frame.dims, before = frame.disposalType === 3 ? rgba.slice() : null;
    const x0 = Math.max(0, left), x1 = Math.min(width, left + w), y0 = Math.max(0, top), y1 = Math.min(height, top + h);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const from = ((y - top) * w + x - left) * 4, to = (y * width + x) * 4;
      if (frame.patch[from + 3] === 0) continue;                       // transparent: what was there stays
      rgba[to] = frame.patch[from]; rgba[to + 1] = frame.patch[from + 1]; rgba[to + 2] = frame.patch[from + 2]; rgba[to + 3] = 255;
    }
    yield { rgba, ms: frameMs(frame.delay) };
    if (before) rgba.set(before);
    else if (frame.disposalType === 2) for (let y = y0; y < y1; y++) rgba.fill(0, (y * width + x0) * 4, (y * width + x1) * 4);
  }
}

/** Which frames to keep when there are more than `most`: evenly spread, and the GIF takes as long as before. */
export function keepFrames(ms, most = GIF_LIMITS.frames) {
  const n = ms.length, kept = Math.min(n, most), out = [];
  for (let k = 0; k < kept; k++) {
    const from = Math.floor(k * n / kept), to = Math.floor((k + 1) * n / kept);
    out.push({ index: from, ms: ms.slice(from, to).reduce((a, b) => a + b, 0) });
  }
  return out;
}

/** The size to store a picture at: never bigger than it is, never bigger than the limits. */
export function fitSize(width, height, most = GIF_LIMITS) {
  const k = Math.min(1, most.width / width, most.height / height);
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}
