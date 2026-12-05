-- Building the whole backup as one jsonb inside the database is too heavy for the free
-- plan once the data grew (it stalled the server). The site now reads it table by table,
-- a page at a time, and builds the file in the browser (same file format as before).

create or replace function public.backup_table_names()
returns text[]
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not app.has_perm('backup.manage') then
    raise exception 'محتاج صلاحية النسخ الاحتياطي' using errcode = '42501';
  end if;
  return app.backup_tables();
end;
$$;

create or replace function public.export_backup_part(p_table text, p_offset int default 0, p_limit int default 2000)
returns jsonb
language plpgsql stable security definer
set search_path = ''
set statement_timeout = '60s'
as $$
declare
  rows jsonb;
begin
  if not app.has_perm('backup.manage') then
    raise exception 'محتاج صلاحية النسخ الاحتياطي' using errcode = '42501';
  end if;
  if not p_table = any (app.backup_tables()) then
    raise exception 'جدول مش في النسخة: %', p_table using errcode = '22023';
  end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from (select * from %s order by ctid offset $1 limit $2) x', app.backup_rel(p_table))
    into rows using greatest(p_offset, 0), least(greatest(p_limit, 1), 5000);
  return rows;
end;
$$;

revoke all on function public.backup_table_names() from public, anon;
revoke all on function public.export_backup_part(text, int, int) from public, anon;
grant execute on function public.backup_table_names() to authenticated;
grant execute on function public.export_backup_part(text, int, int) to authenticated;
