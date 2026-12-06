-- Permissions, as asked on 6 Dec:
-- * deleting is its own permission: volunteers.delete, students.delete, meetings.delete
--   (given to the roles that could edit, so nothing changes until a role is edited);
-- * the national ID is part of the volunteer's data: whoever sees / edits the data sees / edits it;
-- * interview data (result, grade, date, interviewer) shows with the volunteer's data;
--   only the HR notes stay behind hr.notes;
-- * meetings.own: record a meeting for one's own committee only (meetings.manage = any committee);
-- * a certificate request must say who it is for.

update public.roles set permissions = permissions || array['volunteers.delete']
 where 'volunteers.edit' = any (permissions) and not 'volunteers.delete' = any (permissions);
update public.roles set permissions = permissions || array['students.delete']
 where 'students.edit' = any (permissions) and not 'students.delete' = any (permissions);
update public.roles set permissions = permissions || array['meetings.delete']
 where 'meetings.manage' = any (permissions) and not 'meetings.delete' = any (permissions);

create or replace function app.has_perm(p text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p = any (mine)
      or (p = 'national_id.view' and 'volunteers.view_all' = any (mine))
      or (p = 'national_id.edit' and 'volunteers.edit' = any (mine))
  from (select app.my_permissions() as mine) x
$$;

-- delete
drop policy if exists volunteers_delete on public.volunteers;
create policy volunteers_delete on public.volunteers for delete to authenticated
  using ((select app.has_perm('volunteers.delete')));

drop policy if exists students_write on students.students;
create policy students_insert on students.students for insert to authenticated
  with check ((select app.has_perm('students.edit')));
create policy students_update on students.students for update to authenticated
  using ((select app.has_perm('students.edit'))) with check ((select app.has_perm('students.edit')));
create policy students_delete on students.students for delete to authenticated
  using ((select app.has_perm('students.delete')));

-- interview data with the volunteer's data; the notes only with hr.notes
create or replace view public.volunteer_hr_read
with (security_barrier = true)
as
select h.volunteer_id, h.acceptance, h.interview_date, h.interviewer,
       case when (select app.has_perm('hr.notes')) then h.hr_notes end as hr_notes,
       h.status_changed_at, h.interviewer_id
from public.volunteer_hr h
where (select app.has_perm('hr.view')) or (select app.has_perm('volunteers.view_all'));

-- meetings: any committee, or one's own committee(s)
create or replace function app.can_meet(p_committee text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select app.has_perm('meetings.manage')
      or exists (select 1 from public.committee_leaders cl where cl.email = app.email() and cl.committee = p_committee)
      or (app.has_perm('meetings.own') and exists (
            select 1 from public.volunteers v
             where v.email = app.email() and p_committee in (v.main_committee, v.sub_committee)))
$$;
revoke all on function app.can_meet(text) from public, anon;
grant execute on function app.can_meet(text) to authenticated;

drop policy if exists meetings_write on public.meetings;
drop policy if exists meetings_read on public.meetings;
create policy meetings_read on public.meetings for select to authenticated
  using ((select app.has_perm('attendance.view_all')) or (select app.has_perm('attendance.register')) or app.can_meet(committee));
create policy meetings_insert on public.meetings for insert to authenticated
  with check (app.can_meet(committee));
create policy meetings_update on public.meetings for update to authenticated
  using (app.can_meet(committee)) with check (app.can_meet(committee));
create policy meetings_delete on public.meetings for delete to authenticated
  using ((select app.has_perm('meetings.delete')) and app.can_meet(committee));

do $$
declare
  def text := pg_get_functiondef('public.save_meeting(jsonb, uuid[])'::regprocedure);
  fixed text;
begin
  fixed := regexp_replace(def,
    'if not \(app\.has_perm\(''meetings\.manage''(::text)?\)\s+or exists \(select 1 from public\.committee_leaders cl where cl\.email = app\.email\(\) and cl\.committee = p ->> ''committee''(::text)?\)\) then',
    'if not app.can_meet(p ->> ''committee'') then');
  if fixed = def then
    raise exception 'save_meeting: permission check not found';
  end if;
  execute fixed;
end $$;

-- a certificate says who it is for (new requests; old ones stay as they are)
alter table public.certificate_requests
  add constraint certificate_requests_purpose_required check (nullif(btrim(purpose), '') is not null) not valid;
