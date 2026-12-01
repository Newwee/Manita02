# Chaos Canvas (Manita02)

Real-time collaborative infinite whiteboard — no login, no password, direct room links, sticky notes, freehand drawing, live cursors, and PNG export.

## Structure

- `index.html` — Application shell
- `styles/main.css` — Canvas grid & animations
- `js/config.js` — Colors, brush heads (`pen`, `marker`, `neon`, `spray`), line styles (`solid`, `dashed`, `dotted`, `dashdot`), meme stickers, chaos modes
- `js/state.js` — Client state, active layer, brush settings & session persistence
- `js/audio.js` — Web Audio API sound effects (pop, erase, splat, airhorn, success)
- `js/colorwheel.js` — Circular HSV/RGB color wheel picker popover
- `js/backend.js` — Supabase Realtime + Postgres sync (with automatic `localStorage` + `BroadcastChannel` multi-tab fallback)
- `js/canvas.js` — Konva multi-layer canvas, brush heads/line styles, spray tool, brush/object eraser, sticky notes, stickers, chaos effects, zoom/pan, pinch-to-zoom, PNG export
- `js/presence.js` — Real-time user cursors, online counter, and 24h room expiration countdown
- `js/inspector.js` — Live Event Stream, Database State & Room Activity timeline ("ใครทำอะไร")
- `js/history.js` — Undo / Redo command stack (`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`)
- `js/contextmenu.js` — Right-click context menu (inspect author/last editor, color, copy/paste, layer order, tools)
- `js/ui.js` — Header, contextual tool subpanel, modals, dock, theme switcher
- `js/app.js` — Entry point, event wiring & keyboard shortcuts (`Ctrl+C/X/V/D/Z/Y`, `Del`, `V/P/E/N/S/C`)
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
