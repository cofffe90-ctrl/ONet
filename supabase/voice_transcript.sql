-- ONet: сохранять расшифровку вместе с голосовым сообщением
alter table public.messages
add column if not exists voice_transcript text;
