-- ONet: хранилище голосовых сообщений
-- Выполнить один раз в Supabase → SQL Editor → Run.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-voice',
  'chat-voice',
  false,
  104857600,
  array['audio/mp4','audio/m4a','audio/webm','audio/ogg','audio/mpeg','audio/wav','audio/x-m4a','video/mp4','video/webm','video/quicktime']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 104857600,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "ONet voice: authenticated can read" on storage.objects;
create policy "ONet voice: authenticated can read"
on storage.objects for select to authenticated
using (bucket_id = 'chat-voice');

drop policy if exists "ONet voice: upload own files" on storage.objects;
create policy "ONet voice: upload own files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'chat-voice'
  and (storage.foldername(name))[2] = auth.uid()::text
);

drop policy if exists "ONet voice: delete own files" on storage.objects;
create policy "ONet voice: delete own files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'chat-voice'
  and (storage.foldername(name))[2] = auth.uid()::text
);


-- Поле формы видеозаметки (круг, сердце или квадрат).
alter table public.messages
  add column if not exists video_shape text not null default 'circle';

alter table public.messages
  drop constraint if exists messages_video_shape_check;

alter table public.messages
  add constraint messages_video_shape_check
  check (video_shape in ('circle', 'heart', 'square'));
