/**
 * Online leaderboard — OPTIONAL. Leave SUPABASE_CONFIG as null and the game stays in local
 * mode: scores and ghost replays live in this browser only, and nothing is sent anywhere.
 *
 * To turn the online board on:
 *   1. Create a Supabase project (free plan: two active projects; it pauses after a week
 *      without activity, and the game then quietly falls back to local mode).
 *   2. In the project's SQL editor, run docs/leaderboard.sql (table + row-level security;
 *      v2.3: the browser can only READ — scores are written by the Edge Function below).
 *   3. Deploy the Edge Function supabase/functions/submit-score (verify_jwt = true). It
 *      re-checks every run with ScoreRules.js before it stores it.
 *   4. Authentication → Sign In / Providers: enable "Allow anonymous sign-ins".
 *      Leave CAPTCHA protection off: the game can't answer one yet, so nobody new could sign in.
 *   5. Paste the Project URL and the PUBLISHABLE key (starts with sb_publishable_) below.
 *      The publishable key is designed to be public; row-level security decides what it
 *      can reach. NEVER paste a secret key (sb_secret_…) or a service_role key here —
 *      LeaderboardService refuses them and stays local.
 */
// v2.3 (7 Dec 2026): the live "Shuffle Rush" project (us-east-1). Both values are public by design:
// the publishable key only lets a browser read scores and sign in anonymously; the database rules
// and the submit-score function do the guarding. Set this back to null to go local-only.
export const SUPABASE_CONFIG = {
  url: 'https://ytspdwpkwusgynjetnap.supabase.co',
  publishableKey: 'sb_publishable_Shej_cFh8z6xeuI9p6QE3Q_fC0WRggA'
};

// Example:
// export const SUPABASE_CONFIG = {
//   url: 'https://YOUR-PROJECT-REF.supabase.co',
//   publishableKey: 'sb_publishable_XXXXXXXXXXXXXXXXXXXXXXXX'
// };
