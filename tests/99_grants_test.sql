\set ON_ERROR_STOP 1
do $$ begin
  if has_function_privilege('anon', 'students.notify_family(uuid[], text, text, boolean)', 'execute') then raise exception 'FAIL: anon can notify families'; end if;
  if has_function_privilege('authenticated', 'students.notify_family(uuid[], text, text, boolean)', 'execute') then raise exception 'FAIL: users can notify families'; end if;
  if has_function_privilege('anon', 'public.register_activity(jsonb, uuid[])', 'execute') then raise exception 'FAIL: anon registers activity'; end if;
  if not has_function_privilege('anon', 'public.join_form()', 'execute') then raise exception 'FAIL: join form closed'; end if;
  if not has_function_privilege('authenticated', 'students.session_roster(uuid)', 'execute') then raise exception 'FAIL: teachers lost the roster'; end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname in ('public','students') and p.prokind = 'f'
                and has_function_privilege('anon', p.oid, 'execute')
                and p.proname not in ('join_form', 'join_activity', 'my_context', 'report_error')) then
    raise exception 'FAIL: other functions open to anon';
  end if;
  raise notice 'ALL GRANTS TESTS PASSED';
end $$;
-- not signed in: the pre-request hook and the /join form work
set role anon;
select app.pre_request();
select public.join_form();
reset role;
