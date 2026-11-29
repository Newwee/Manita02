# Chaos Canvas (Manita02)

Real-time collaborative infinite whiteboard — no login, no password, direct room links, sticky notes, freehand drawing, live cursors, and PNG export.

## Structure

- `index.html` — Application shell
- `styles/main.css` — Canvas grid & animations
- `js/config.js` — Colors, memes, chaos items
- `js/state.js` — Client state & session persistence
- `js/backend.js` — Supabase Realtime + Postgres sync (with automatic `localStorage` + `BroadcastChannel` multi-tab fallback)
- `js/canvas.js` — Konva canvas, sticky notes, freehand drawing, zoom/pan, pinch-to-zoom, PNG export
- `js/presence.js` — Real-time user cursors, online counter, and 24h room expiration countdown
- `js/inspector.js` — Live Event Stream & Database State monitor
- `js/ui.js` — Modals, toolbar, theme switcher
- `js/app.js` — Entry point & event wiring
- `api/config.js` — Vercel Serverless Function returning public Supabase URL + Publishable Key
- `api/vip.js` — Vercel Serverless Function using `SUPABASE_SECRET_KEY` on the server to upgrade rooms to permanent VIP
- `supabase/schema.sql` — Postgres tables, RLS policies, and Realtime publication setup

## Deploy to Vercel

1. Import `https://github.com/Newwee/Manita02` into Vercel.
2. Run `supabase/schema.sql` in your Supabase SQL Editor.
3. Add these Environment Variables in **Vercel → Project Settings → Environment Variables**:
   - `SUPABASE_URL` (e.g. `https://<project-ref>.supabase.co`)
   - `SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`)
   - `SUPABASE_SECRET_KEY` (`sb_secret_...`)
4. Deploy — `/api/config` and `/api/vip` connect automatically.
