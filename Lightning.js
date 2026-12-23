/**
 * Lightning — line segments that look like a bolt between two points.
 *
 * Adapted from LightningGenerator in phaser3-lightning-plugin (https://github.com/16patsle/phaser3-lightning-plugin):
 *   MIT License. Copyright (c) 2016-2018 Richard Davey. Copyright (c) 2018 Patrick Sletvold.
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 *   documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
 *   rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
 *   persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and
 *   this permission notice shall be included in all copies or substantial portions of the Software.
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
 *   WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 *   COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 *   OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 *
 * Changed for this game: one plain function without Phaser, so that it runs in tests, and a branch leaves at an
 * angle to its own piece of the bolt. Branches still grow on the first and the third split only.
 */
const between = (a, b, random) => a + random() * (b - a);

/** → [{ x1, y1, x2, y2, level }]; level 1 = the bolt itself, 2 and up = its branches. */
export function lightning(from, to, { splits = 5, jitter = 40, branch = 0.7, random = Math.random } = {}) {
  let lines = [{ x1: from.x, y1: from.y, x2: to.x, y2: to.y, level: 1 }], offset = jitter;
  for (let i = 0; i < splits; i++) {
    const next = [];
    for (const l of lines) {
      const angle = Math.atan2(l.y2 - l.y1, l.x2 - l.x1), off = between(-offset, offset, random);
      const mx = (l.x1 + l.x2) / 2 + Math.sin(angle) * off, my = (l.y1 + l.y2) / 2 - Math.cos(angle) * off;
      next.push({ ...l, x2: mx, y2: my }, { ...l, x1: mx, y1: my });
      if (i === 0 || i === 2) {
        const turn = angle + between(0.2, 0.8, random) * (random() < 0.5 ? -1 : 1), len = branch * Math.hypot(mx - l.x1, my - l.y1);
        next.push({ x1: mx, y1: my, x2: mx + Math.cos(turn) * len, y2: my + Math.sin(turn) * len, level: l.level + 1 });
      }
    }
    offset /= 2; lines = next;
  }
  return lines;
}
