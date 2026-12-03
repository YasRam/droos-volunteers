-- =====================================================================
-- 45) Who can call the functions.
--
-- Supabase gives every new function to anon (not signed in) and authenticated.
-- Most check the permission inside, but a few internal helpers did not, e.g.
-- students.notify_family let anyone send a notice to any family.
--  * anon (not signed in) keeps only the join form (/join) and my_context.
--  * Internal helpers, used only inside other functions, are not callable from outside.
--  * New functions are no longer given to anon / public by default.
-- =====================================================================
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname in ('public', 'students') and p.prokind = 'f'
  loop
    execute format('revoke execute on function %s from anon, public', f.sig);
  end loop;
end $$;

grant execute on function public.join_form() to anon;
grant execute on function public.join_activity(jsonb) to anon;
grant execute on function public.my_context() to anon;

revoke execute on function students.notify_family(uuid[], text, text, boolean) from authenticated;
revoke execute on function students.family_emails(uuid[], boolean) from authenticated;
revoke execute on function students.sync_participation(uuid) from authenticated;
revoke execute on function students.session_for(uuid, date) from authenticated;

alter default privileges in schema public revoke execute on functions from anon, public;
alter default privileges in schema students revoke execute on functions from anon, public;
