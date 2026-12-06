-- Adding is its own permission, apart from editing: volunteers.add and students.add.
-- Given to the roles that could edit, so nothing changes until a role is edited.

update public.roles set permissions = permissions || array['volunteers.add']
 where 'volunteers.edit' = any (permissions) and not 'volunteers.add' = any (permissions);
update public.roles set permissions = permissions || array['students.add']
 where 'students.edit' = any (permissions) and not 'students.add' = any (permissions);

-- volunteers: add a new one, and fill its national ID if it has none yet
drop policy if exists volunteers_insert on public.volunteers;
create policy volunteers_insert on public.volunteers for insert to authenticated
  with check ((select app.has_perm('volunteers.add')));
create or replace function public.set_new_volunteer_national_id(p_volunteer uuid, p_nid text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if not (app.has_perm('volunteers.add') or app.has_perm('national_id.edit')) then
    raise exception 'محتاج صلاحية إضافة متطوعين' using errcode = '42501';
  end if;
  -- only to fill an empty one: changing a national ID is editing
  perform app.begin_internal();
  update public.volunteer_private set national_id = p_nid
   where volunteer_id = p_volunteer and (national_id is null or app.has_perm('national_id.edit'));
  get diagnostics n = row_count;
  perform app.end_internal();
  if n = 0 then
    raise exception 'المتطوع ده ليه رقم قومي متسجل، وتغييره محتاج صلاحية التعديل' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.set_new_volunteer_national_id(uuid, text) from public, anon;
grant execute on function public.set_new_volunteer_national_id(uuid, text) to authenticated;

-- students: a new student with his family, phones and admission form
drop policy if exists students_insert on students.students;
create policy students_insert on students.students for insert to authenticated
  with check ((select app.has_perm('students.add')) or (select app.has_perm('students.edit')));
create policy guardians_add on students.guardians for insert to authenticated with check ((select app.has_perm('students.add')));
create policy private_add on students.student_private for insert to authenticated with check ((select app.has_perm('students.add')));
create policy phones_add on students.phones for insert to authenticated with check ((select app.has_perm('students.add')));
create policy family_finance_add on students.family_finance for insert to authenticated with check ((select app.has_perm('students.add')));
create policy care_notes_add on students.care_notes for insert to authenticated with check ((select app.has_perm('students.add')));
create policy applications_add on students.applications for insert to authenticated with check ((select app.has_perm('students.add')));

-- finding a student or guardian by national ID while adding (so nobody is added twice)
do $$
declare
  f text;
  def text;
begin
  foreach f in array array['students.student_by_national_id(text)', 'students.guardian_by_national_id(text)'] loop
    def := pg_get_functiondef(f::regprocedure);
    if position('app.has_perm(''students.edit''' in def) = 0 then
      raise exception '%: permission check not found', f;
    end if;
    execute regexp_replace(def, 'app\.has_perm\(''students\.edit''(::text)?\)', '(app.has_perm(''students.edit'') or app.has_perm(''students.add''))', 'g');
  end loop;
end $$;
