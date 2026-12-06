-- The access list sent to the management stays the same from one email to the next:
-- keep it, so it is edited and sent again instead of picked from scratch every time.
alter table public.mail_settings add column if not exists access_ids uuid[] not null default '{}';
-- The last words sent in each hand-sent email stay in its box, to edit and send again.
alter table public.mail_settings add column if not exists last_texts jsonb not null default '{}';
