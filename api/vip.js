/**
 * Vercel Serverless Function: /api/vip
 * Uses SUPABASE_SECRET_KEY on the server side only to upgrade a room to permanent VIP.
 */
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!supabaseUrl || !secretKey) {
    return res.status(503).json({ error: 'Server Supabase configuration is missing' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (e) {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
  }

  const roomSlug = typeof body?.roomSlug === 'string' ? body.roomSlug.trim() : '';
  if (!roomSlug || roomSlug.length > 64) {
    return res.status(400).json({ error: 'Invalid roomSlug' });
  }

  try {
    const endpoint = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/rooms?slug=eq.${encodeURIComponent(roomSlug)}`;
    const response = await fetch(endpoint, {
      method: 'PATCH',
      headers: {
        apikey: secretKey,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        is_vip: true,
        max_users: 100,
        expires_at: null,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return res.status(response.status).json({ error: errText || 'Failed to upgrade room' });
    }

    const rows = await response.json();
    return res.status(200).json({ ok: true, room: rows[0] || null });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
};
