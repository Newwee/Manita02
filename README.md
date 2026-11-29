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
- `api/config.js` — Vercel Serverless Function serving public Supabase config from env vars
- `supabase/schema.sql` — Postgres tables, RLS policies, and Realtime publication setup

## Deploy to Vercel

1. Import `https://github.com/Newwee/Manita02` into Vercel.
2. (Optional for multi-device real-time sync) Create a Supabase project, run `supabase/schema.sql` in the SQL Editor, and add these Environment Variables in Vercel:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY` (or `SUPABASE_PUBLISHABLE_KEY`)
3. Deploy — Vercel automatically serves `index.html` and `/api/config`.
