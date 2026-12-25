import * as g from 'gifuct-js';
const m = g.default && g.default.parseGIF ? g.default : g;
export const parseGIF = m.parseGIF; export const decompressFrames = m.decompressFrames;
