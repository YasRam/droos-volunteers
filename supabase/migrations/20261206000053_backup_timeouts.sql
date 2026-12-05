-- The site backup stopped working once the data grew (13k participations, 21k audit rows):
-- export_backup ran past the 8s statement timeout of the `authenticated` role.
-- 1) build the result once instead of copying the growing object for every table;
-- 2) give export and restore their own time limit (PostgREST applies a function's
--    statement_timeout to the call).

create or replace function public.export_backup()
returns jsonb
language plpgsql stable security definer
set search_path = ''
set statement_timeout = '180s'
as $$
declare
  t text;
  rows jsonb;
  names text[] := '{}';
  parts jsonb[] := '{}';
  sizes int[] := '{}';
begin
  if not app.has_perm('backup.manage') then
    raise exception 'محتاج صلاحية النسخ الاحتياطي' using errcode = '42501';
  end if;
  foreach t in array app.backup_tables() loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from %s x', app.backup_rel(t)) into rows;
    names := names || t;
    parts := parts || rows;
    sizes := sizes || jsonb_array_length(rows);
  end loop;
  return jsonb_build_object(
    'app', 'droos-volunteers', 'schema', 32, 'exported_at', now(), 'exported_by', app.email(),
    'counts', (select jsonb_object_agg(n, s) from unnest(names, sizes) as u(n, s)),
    'rows', (select coalesce(sum(s), 0) from unnest(sizes) s),
    'tables', (select jsonb_object_agg(n, v) from unnest(names, parts) as u(n, v)));
end;
$$;
revoke all on function public.export_backup() from public, anon;
grant execute on function public.export_backup() to authenticated;

alter function public.restore_backup(jsonb) set statement_timeout = '300s';
