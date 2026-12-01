-- Chaos Canvas (Manita02) — Production Supabase Schema
-- Run this SQL in Supabase SQL Editor to enable real-time multi-user persistence.

create table if not exists public.rooms (
  slug text primary key,
  title text not null,
  is_vip boolean not null default false,
  max_users integer not null default 15,
  created_at timestamptz not null default now(),
  expires_at timestamptz default (now() + interval '24 hours')
);

create table if not exists public.canvas_items (
  id text primary key,
  room_slug text not null references public.rooms(slug) on delete cascade,
  type text not null,
  data jsonb not null,
  author text not null default 'Anonymous',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  alter table public.canvas_items drop constraint if exists canvas_items_type_check;
  alter table public.canvas_items
    add constraint canvas_items_type_check
    check (type in ('note', 'stroke', 'eraser_stroke', 'sticker', 'chaos', 'layer_config', 'room_meta'));
end $$;

create index if not exists idx_canvas_items_room_created
  on public.canvas_items (room_slug, created_at asc);

-- Enable Row Level Security
alter table public.rooms enable row level security;
alter table public.canvas_items enable row level security;

-- Grant Data API access to anon & authenticated roles
grant usage on schema public to anon, authenticated;
grant select, insert, delete on public.rooms to anon, authenticated;
grant select, insert, update, delete on public.canvas_items to anon, authenticated;

-- Rooms policies
drop policy if exists "rooms_select_all" on public.rooms;
create policy "rooms_select_all"
  on public.rooms for select
  to anon, authenticated
  using (true);

drop policy if exists "rooms_insert_all" on public.rooms;
create policy "rooms_insert_all"
  on public.rooms for insert
  to anon, authenticated
  with check (is_vip = false or slug = 'public-plaza');

drop policy if exists "rooms_delete_non_public" on public.rooms;
create policy "rooms_delete_non_public"
  on public.rooms for delete
  to anon, authenticated
  using (slug <> 'public-plaza');

-- Canvas items policies (only allow writes while room is active / VIP)
drop policy if exists "items_select_all" on public.canvas_items;
create policy "items_select_all"
  on public.canvas_items for select
  to anon, authenticated
  using (true);

drop policy if exists "items_insert_active_room" on public.canvas_items;
create policy "items_insert_active_room"
  on public.canvas_items for insert
  to anon, authenticated
  with check (
    exists (
      select 1 from public.rooms r
      where r.slug = room_slug
        and (r.is_vip = true or r.expires_at is null or r.expires_at > now())
    )
  );

drop policy if exists "items_update_active_room" on public.canvas_items;
create policy "items_update_active_room"
  on public.canvas_items for update
  to anon, authenticated
  using (
    exists (
      select 1 from public.rooms r
      where r.slug = room_slug
        and (r.is_vip = true or r.expires_at is null or r.expires_at > now())
    )
  )
  with check (
    exists (
      select 1 from public.rooms r
      where r.slug = room_slug
        and (r.is_vip = true or r.expires_at is null or r.expires_at > now())
    )
  );

drop policy if exists "items_delete_active_room" on public.canvas_items;
create policy "items_delete_active_room"
  on public.canvas_items for delete
  to anon, authenticated
  using (
    exists (
      select 1 from public.rooms r
      where r.slug = room_slug
        and (r.is_vip = true or r.expires_at is null or r.expires_at > now())
    )
  );

-- Enable Realtime replication
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'canvas_items'
  ) then
    alter publication supabase_realtime add table public.canvas_items;
  end if;
end $$;

-- Seed empty default public room record (no seed notes — starts 100% empty)
insert into public.rooms (slug, title, is_vip, max_users, expires_at)
values ('public-plaza', '🌐 ห้องสาธารณะกลาง', true, 100, null)
on conflict (slug) do nothing;
