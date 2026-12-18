-- ONet group live rooms
create table if not exists public.onet_live_rooms (
  id uuid primary key default gen_random_uuid(),
  room_name text not null unique,
  host_user_id uuid not null references auth.users(id) on delete cascade,
  host_short_id text not null,
  host_name text not null,
  title text not null default 'Прямой эфир',
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  is_active boolean not null default true
);

create index if not exists onet_live_rooms_active_created_idx
  on public.onet_live_rooms (is_active, created_at desc);

alter table public.onet_live_rooms enable row level security;

drop policy if exists "Authenticated users can view active ONet live rooms"
  on public.onet_live_rooms;

create policy "Authenticated users can view active ONet live rooms"
  on public.onet_live_rooms
  for select
  to authenticated
  using (is_active = true);

-- Inserts, updates and room-token issuance are performed only by the
-- livekit-token Edge Function using the service role key.
