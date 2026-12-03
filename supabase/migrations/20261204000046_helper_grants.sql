-- 46) Helpers that run inside policies and column defaults as the signed-in user:
--     45 took them from "public", so signed-in users get them back explicitly.
grant execute on function students.weekday_ar(date), students.is_paused(uuid, text, date),
  students.norm_name(text), students.digits(text) to authenticated;

-- ---------------------------------------------------------------------
-- Errors the site hits on people's phones, so they are seen and fixed.
-- Written only through report_error (trimmed, at most 30 an hour per person),
-- read with log.view, kept 30 days.
-- ---------------------------------------------------------------------
create table if not exists public.client_errors (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  email      text,
  path       text,
  message    text not null,
  stack      text,
  user_agent text,
  version    text
);
create index if not exists client_errors_at on public.client_errors (at desc);
alter table public.client_errors enable row level security;
drop policy if exists client_errors_read on public.client_errors;
create policy client_errors_read on public.client_errors for select to authenticated
  using ((select app.has_perm('log.view')));

create or replace function public.report_error(p_message text, p_stack text, p_path text, p_user_agent text, p_version text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  who text := app.email()::text;
begin
  if (select count(*) from public.client_errors
       where at > now() - interval '1 hour' and email is not distinct from who) >= 30 then
    return;
  end if;
  insert into public.client_errors (email, path, message, stack, user_agent, version)
  values (who, left(p_path, 300), left(coalesce(nullif(p_message, ''), 'خطأ'), 1000), left(p_stack, 4000),
          left(p_user_agent, 300), left(p_version, 40));
end;
$$;
revoke all on function public.report_error(text, text, text, text, text) from public;
grant execute on function public.report_error(text, text, text, text, text) to anon, authenticated;

do $$ begin
  perform cron.schedule('client-errors-cleanup', '20 3 * * *', $c$delete from public.client_errors where at < now() - interval '30 days'$c$);
exception when others then null;
end $$;

-- PostgREST runs app.pre_request() before every request, also for people who are not
-- signed in (the /join form). Without usage on schema app those requests failed with
-- "permission denied for schema app". The app schema is not exposed through the API,
-- so this only lets anon run the functions it is already granted.
grant usage on schema app to anon;
