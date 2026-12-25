// Shuffle Rush — Edge Function entrypoint (Deno). Deploy with verify_jwt = true (see supabase/config.toml).
// All logic lives in handler.js (plain JS, tested in Node); ScoreRules.js is a copy of game/ScoreRules.js.
import { makeHandler } from './handler.js';

Deno.serve(makeHandler({ env: (k: string) => Deno.env.get(k) }));
