-- ONet: закрепления, реакции и удаление собственных сообщений
create table if not exists public.onet_chat_pins (
  scope_key text primary key,
  message_id text not null,
  username text not null default 'Пользователь',
  content_preview text not null default '',
  pinned_by text not null,
  updated_at timestamptz not null default now()
);
alter table public.onet_chat_pins enable row level security;
drop policy if exists "ONet users can read chat pins" on public.onet_chat_pins;
create policy "ONet users can read chat pins" on public.onet_chat_pins
  for select to authenticated using (true);
drop policy if exists "ONet users can manage chat pins" on public.onet_chat_pins;
create policy "ONet users can manage chat pins" on public.onet_chat_pins
  for all to authenticated
  using (pinned_by = (select p.short_id from public.profiles p where p.user_id = auth.uid() limit 1))
  with check (pinned_by = (select p.short_id from public.profiles p where p.user_id = auth.uid() limit 1));

create table if not exists public.onet_message_reactions (
  message_id text not null,
  user_short_id text not null,
  emoji text not null check (emoji in ('❤️','👍','😂','🔥','😍','👏','😮','😢')),
  updated_at timestamptz not null default now(),
  primary key (message_id, user_short_id)
);
alter table public.onet_message_reactions enable row level security;
drop policy if exists "ONet users can read message reactions" on public.onet_message_reactions;
create policy "ONet users can read message reactions" on public.onet_message_reactions
  for select to authenticated using (true);
drop policy if exists "ONet users can manage own reactions" on public.onet_message_reactions;
create policy "ONet users can manage own reactions" on public.onet_message_reactions
  for all to authenticated
  using (user_short_id = (select p.short_id from public.profiles p where p.user_id = auth.uid() limit 1))
  with check (user_short_id = (select p.short_id from public.profiles p where p.user_id = auth.uid() limit 1));

drop policy if exists "ONet users can delete own messages" on public.messages;
create policy "ONet users can delete own messages" on public.messages
  for delete to authenticated
  using (sender_id = (select p.short_id from public.profiles p where p.user_id = auth.uid() limit 1));

-- ONet: явные права для авторизованных пользователей (RLS-политики выше продолжают ограничивать строки).
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.onet_chat_pins to authenticated;
grant select, insert, update, delete on table public.onet_message_reactions to authenticated;
grant delete on table public.messages to authenticated;
