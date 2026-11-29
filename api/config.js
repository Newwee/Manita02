/**
 * Vercel Serverless Function: /api/config
 * Returns public Supabase URL and Publishable Key to the frontend.
 * Never exposes SUPABASE_SECRET_KEY.
 */
module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  res.status(200).json({
    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseAnonKey:
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      'sb_publishable_221zMl3quy2UAXQlCoz1pg_8wzEx-t6',
  });
};
