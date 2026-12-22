import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { verifyGoogleToken } from '@/lib/googleToken';
import { cleanCampaignId, cleanSource } from '@/lib/utm';

// Saves a Google-signed-in user into the shared `users` table (same one the app
// backend + Mac read by email). The website sends the signed token it got from
// Google; the email comes from that token after we verify it, never from the
// request itself. Same-origin HTTPS route -> no mixed content. Does NOT change plan — new users default to 'free'.

export const runtime = 'nodejs';

let ready = false;
async function ensure() {
  if (ready) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      email TEXT PRIMARY KEY, name TEXT, plan TEXT DEFAULT 'free', google_id TEXT,
      free_tasks_used INTEGER DEFAULT 0, paid_tasks_remaining INTEGER DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT now(), last_seen TIMESTAMPTZ DEFAULT now())`);
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS plan TEXT DEFAULT 'free'`);
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id TEXT`);
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS paid_tasks_remaining INTEGER DEFAULT 0`);
  ready = true;
}

// Which ad campaign brought a NEW user (for the ads dashboard).
// - Only digits-only campaign IDs are accepted (checked again here, not just in the browser).
// - ON CONFLICT DO NOTHING: the first campaign recorded for an email wins.
// - Any failure (e.g. the signup_attribution table not created yet) is logged and
//   ignored, so sign-in always still works.
async function saveAttribution(email: string, utmSource: unknown, campaignId: unknown) {
  const id = cleanCampaignId(campaignId);
  const source = cleanSource(utmSource);
  if (!id || !source) return;
  try {
    await pool.query(
      `INSERT INTO signup_attribution (email, utm_source, campaign_id) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING`,
      [email, source, id]
    );
  } catch (err: unknown) {
    console.error('[auth] attribution not saved:', err instanceof Error ? err.message : 'unknown');
  }
}

export async function POST(req: Request) {
  try {
    const b = await req.json().catch(() => ({}));
    const user = await verifyGoogleToken(b?.credential);
    if (!user) return NextResponse.json({ ok: false, error: 'Please sign in with Google again.' }, { status: 401 });
    const { email, name, googleId } = user;
    await ensure();
    // Is this a brand-new user? (Checked before the upsert below adds them.)
    const existing = await pool.query('SELECT 1 FROM users WHERE email = $1', [email]);
    const isNewUser = existing.rowCount === 0;
    const r = await pool.query(
      `INSERT INTO users (email, name, google_id, last_seen) VALUES ($1,$2,$3, now())
       ON CONFLICT (email) DO UPDATE SET
         name = COALESCE(NULLIF(EXCLUDED.name, ''), users.name),
         google_id = COALESCE(NULLIF(EXCLUDED.google_id, ''), users.google_id),
         last_seen = now()
       RETURNING plan, paid_tasks_remaining`,
      [email, name, googleId]
    );
    const u = r.rows[0];
    if (isNewUser) await saveAttribution(email, b?.utmSource, b?.campaignId);
    return NextResponse.json({ ok: true, email, plan: u.plan, isPaid: (u.paid_tasks_remaining || 0) > 0 || u.plan === 'paid' });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'unknown';
    console.error('[auth]', message);
    return NextResponse.json({ ok: false, error: 'auth failed' }, { status: 500 });
  }
}
