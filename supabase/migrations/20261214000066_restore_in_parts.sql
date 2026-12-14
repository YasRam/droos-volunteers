-- Restore in parts: one call held the whole file (30 MB with the audit log) and timed out on the
-- free plan without restoring anything. The site now sends the file table by table, in pages.
--   restore_begin(tables)            empties the tables that the file holds
--   restore_part(table, rows)        adds one page of rows (triggers off while it inserts)
--   restore_finish(tables, ...)      sequences, the admin's backup.manage, the audit line
-- Tables go in app.backup_tables() order, so a parent's rows are in before its children's.
-- restore_begin empties staff_roles too, so the one who began is let finish for 2 hours.

create table if not exists app.restore_session (email text primary key, started_at timestamptz not null default now());
revoke all on app.restore_session from public, anon, authenticated;

create or replace function app.may_restore()
returns boolean language sql stable security definer set search_path = '' as $$
  select app.has_perm('backup.manage')
      or exists (select 1 from app.restore_session where email = app.email()::text and started_at > now() - interval '2 hours')
$$;

create or replace function public.restore_begin(p_tables text[])
returns void language plpgsql security definer set search_path = '' as $$
declare t text; present text[];
begin
  if not app.has_perm('backup.manage') then
    raise exception 'محتاج صلاحية النسخ الاحتياطي' using errcode = '42501';
  end if;
  insert into app.restore_session (email) values (app.email()::text)
    on conflict (email) do update set started_at = now();
  if not ('volunteers' = any (p_tables)) then
    raise exception 'النسخة دي مفيهاش متطوعين، مش هسترجعها' using errcode = '22023';
  end if;
  if not ('students.students' = any (p_tables)) and exists (select 1 from students.students) then
    raise exception 'النسخة دي من قبل الطلاب، واسترجاعها هيمسح حصص الطلاب. استرجع نسخة أحدث' using errcode = '22023';
  end if;
  select array_agg(x) into present from unnest(app.backup_tables()) x where x = any (p_tables);
  foreach t in array present loop
    execute format('alter table %s disable trigger user', app.backup_rel(t));
  end loop;
  execute 'truncate ' || (select string_agg(app.backup_rel(x), ', ') from unnest(present) x) || ' cascade';
  foreach t in array present loop
    execute format('alter table %s enable trigger user', app.backup_rel(t));
  end loop;
end;
$$;

create or replace function public.restore_part(p_table text, p_rows jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare cols text; n bigint; r record; lax jsonb;
begin
  if not app.may_restore() then
    raise exception 'محتاج صلاحية النسخ الاحتياطي' using errcode = '42501';
  end if;
  if not (p_table = any (app.backup_tables())) then
    raise exception 'جدول مش معروف: %', p_table using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('name', conname, 'def', pg_get_constraintdef(oid))), '[]')
    into lax from pg_constraint
   where contype = 'c' and not convalidated and conrelid = app.backup_rel(p_table)::regclass;
  for r in select * from jsonb_to_recordset(lax) as (name text, def text) loop
    execute format('alter table %s drop constraint %I', app.backup_rel(p_table), r.name);
  end loop;
  execute format('alter table %s disable trigger user', app.backup_rel(p_table));

  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
   where table_schema = app.backup_schema(p_table) and table_name = app.backup_name(p_table) and is_generated = 'NEVER';
  execute format(
    'insert into %s (%s) overriding system value select %s from jsonb_populate_recordset(null::%s, $1)',
    app.backup_rel(p_table), cols, cols, app.backup_rel(p_table)) using p_rows;
  get diagnostics n = row_count;

  execute format('alter table %s enable trigger user', app.backup_rel(p_table));
  for r in select * from jsonb_to_recordset(lax) as (name text, def text) loop
    execute format('alter table %s add constraint %I %s not valid', app.backup_rel(p_table), r.name, r.def);
  end loop;
  return n;
end;
$$;

create or replace function public.restore_finish(p_tables text[], p_exported_at text, p_counts jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if not app.may_restore() then
    raise exception 'محتاج صلاحية النسخ الاحتياطي' using errcode = '42501';
  end if;
  for r in select c.table_schema, c.table_name, c.column_name from information_schema.columns c
            where c.is_identity = 'YES'
              and (c.table_schema, c.table_name) in (select app.backup_schema(x), app.backup_name(x)
                                                       from unnest(app.backup_tables()) x where x = any (p_tables)) loop
    execute format('select setval(pg_get_serial_sequence(%L, %L), coalesce((select max(%I) from %I.%I), 0) + 1, false)',
                   format('%I.%I', r.table_schema, r.table_name), r.column_name, r.column_name, r.table_schema, r.table_name);
  end loop;
  -- An older copy must not lock admins out of restoring again.
  update public.roles set permissions = array(select distinct unnest(permissions || array['backup.manage'])) where key = 'admin';
  insert into public.audit_log (actor_email, table_name, action, record_id, old_row, new_row)
  values (app.email(), 'backup', 'INSERT', null, null, jsonb_build_object('exported_at', p_exported_at, 'counts', p_counts));
  delete from app.restore_session where email = app.email()::text;
end;
$$;

alter function public.restore_begin(text[]) set statement_timeout = '120s';
alter function public.restore_part(text, jsonb) set statement_timeout = '120s';
alter function public.restore_finish(text[], text, jsonb) set statement_timeout = '120s';
revoke execute on function app.may_restore() from public, anon;
grant execute on function app.may_restore() to authenticated;
revoke execute on function public.restore_begin(text[]), public.restore_part(text, jsonb), public.restore_finish(text[], text, jsonb) from public, anon;
grant execute on function public.restore_begin(text[]), public.restore_part(text, jsonb), public.restore_finish(text[], text, jsonb) to authenticated;
