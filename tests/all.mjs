/** Every test that needs only Node, side by side: node tests/all.mjs
 *  (The browser suite is runtime-test/; the SQL, Deno and live Supabase checks have their own needs, see their headers.) */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SUITES = ['run.mjs', 'engine.test.mjs', 'game.test.mjs', 'rhythm.test.mjs', 'stage.test.mjs', 'uploads.test.mjs', 'function_handler.test.mjs', 'race.test.mjs', 'tour.test.mjs'];
const one = (file) => new Promise((done) => {
  let out = ''; const p = spawn(process.execPath, [path.join(HERE, file)]);
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
  p.on('close', (code, signal) => done({ file, ok: code === 0, end: signal ? `stopped by ${signal}` : `exit code ${code}`, out }));      // a killed suite has no code
});
let failed = 0;
for (const { file, ok, end, out } of await Promise.all(SUITES.map(one))) {
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${file.padEnd(28)} ${(out.match(/RESULT:.*/g) || ['no result line']).pop()}${ok ? '' : ` (${end})`}`);
  if (!ok) console.log(out.split('\n').filter(l => /✗|Error|at .*\.m?js/.test(l)).slice(0, 25).join('\n'));
}
console.log(failed ? `\n${failed} suite(s) failed` : '\nall suites passed');
process.exit(failed ? 1 : 0);
