// Test-only: bundles the real supabase-js so the remote-leaderboard checks run offline
// (Playwright intercepts the Supabase HTTP calls). The shipped game loads it from esm.sh.
export * from '@supabase/supabase-js';
