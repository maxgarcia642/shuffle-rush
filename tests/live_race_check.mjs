/**
 * LIVE check of the races: one whole race between two made-up players over the real Supabase Realtime. Run it once anonymous
 * sign-ins are on, before anybody is told about live races ("npm install" in runtime-test/ once before).
 *   node tests/live_race_check.mjs        the project in LeaderboardConfig.js; SB_URL and SB_KEY (the PUBLISHABLE key) name another one
 * It uses the real supabase-js and the game's own LeaderboardService.js and LiveRace.js. Nothing is written to a table;
 * Auth gets two anonymous users, as with any two players.
 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SUPABASE_CONFIG } from '../LeaderboardConfig.js';
import { SupabaseAdapter, isForbiddenKey } from '../LeaderboardService.js';
import LiveRace, { WHY, realtimeRoom } from '../LiveRace.js';
const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'runtime-test', 'package.json'));
const url = process.env.SB_URL || SUPABASE_CONFIG?.url, publishableKey = process.env.SB_KEY || SUPABASE_CONFIG?.publishableKey;
if (!url || !publishableKey || isForbiddenKey(publishableKey)) { console.log('no project, or not a publishable key'); process.exit(2); }

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => { if (cond) pass++; else fail++; console.log(`  ${cond ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };
const end = () => { a.leave(); b.leave(); console.log(`\nRESULT: ${pass} passed, ${fail} failed`); setTimeout(() => process.exit(fail ? 1 : 0), 500); };
const until = async (what, ms) => { const last = Date.now() + ms; while (!what() && Date.now() < last) await new Promise(r => setTimeout(r, 25)); return !!what(); };
const player = (name) => {
  const board = new SupabaseAdapter({ url, publishableKey }, { importer: () => import(pathToFileURL(require.resolve('@supabase/supabase-js')).href) });
  return new LiveRace({ songs: ['a-song'], name, connect: async (code, on) => { await board.ready(); return realtimeRoom(board.client, code, on); } });
};
const HELP = {
  off: 'Turn on "Allow anonymous sign-ins" (Authentication → Sign In / Providers)',
  offline: 'The line above says why. "fetch failed": the project is paused (press "Resume project" in the dashboard), or this computer is offline. "PrivateOnly": turn on "Allow public access" (Realtime → Settings)'
};
const why = (r) => (r.why ? `${WHY[r.why]}. ${HELP[r.why] || ''}` : r.phase);

console.log(`live race · ${url}`);
const a = player('CheckA'), b = player('CheckB'), song = { lengthMs: 60000, grid: { bpm: 128, offset: 0.25 } };
a.open(); await until(() => a.phase === 'open' || a.why, 30000);
ok('one player signs in and opens a room', a.phase === 'open', a.phase === 'open' ? a.code : why(a));
if (a.phase !== 'open') end();
else {
  b.join(a.code); await until(() => (a.phase === 'seated' && b.phase === 'seated') || a.why || b.why, 30000);
  ok('the other one joins with the code', a.phase === 'seated' && b.phase === 'seated', `${why(a)} / ${why(b)}`);
  a.ready(song); b.ready(song); await until(() => (a.msToStart < 0 && b.msToStart < 0) || a.why || b.why, 15000);
  ok('both start at the same moment', a.phase === 'race' && b.phase === 'race' && Math.abs(a.startAt - b.startAt) < 100, `${Math.round(Math.abs(a.startAt - b.startAt))} ms apart, ${Math.round(b._way)} ms there and back`);
  a.play({ score: 900, combo: 4 }); b.play({ score: 500, combo: 2 });
  ok('each sees the score and the combo of the other', await until(() => a.rival?.score === 500 && a.rival.combo === 2 && b.rival?.score === 900 && b.rival.combo === 4, 5000), JSON.stringify([a.rival, b.rival].map(r => r && [r.name, r.score, r.combo])));
  a.finish(1200); b.finish(700);
  ok('the end: one has won, the other has lost, and both know it', await until(() => a.result === 1 && b.result === -1, 8000), `${why(a)} / ${why(b)}`);
  end();
}
