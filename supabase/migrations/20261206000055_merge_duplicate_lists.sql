-- Two pairs of lists were the same thing twice:
--   «مكان الاجتماع» = «المكان»  → one list «المكان» (participations, meetings)
--   «نوع المجموعة» = «لمين»     → one list «لمين» (classes, student groups)
-- Values only in the merged-away list are added, records are renamed to the kept spelling,
-- and renaming/replacing a value now also updates meetings and groups.

insert into public.lookups (list, value, sort_order, is_active)
select 'المكان', m.value, 100 + m.sort_order, m.is_active
  from public.lookups m
 where m.list = 'مكان الاجتماع'
on conflict on constraint lookups_unique do nothing;
delete from public.lookups where list = 'مكان الاجتماع';

update students.groups set kind = 'ولاد بس' where kind = 'ولاد';
update students.groups set kind = 'بنات بس' where kind = 'بنات';
insert into public.lookups (list, value, sort_order, is_active)
select 'لمين', m.value, 100 + m.sort_order, m.is_active
  from public.lookups m
 where m.list = 'نوع المجموعة' and m.value not in ('ولاد', 'بنات')
on conflict on constraint lookups_unique do nothing;
delete from public.lookups where list = 'نوع المجموعة';
alter table students.groups alter column kind set default 'الكل';

-- keep each list numbered 1..n
update public.lookups l set sort_order = r.n
  from (select id, row_number() over (partition by list order by sort_order, id) n from public.lookups where list in ('المكان', 'لمين')) r
 where r.id = l.id;

create or replace function app.lookup_move(p_list text, p_parent text, p_old text, p_new text)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  n int := 0;
  c int;
  e text := app.list_enum(p_list);
begin
  if e = 'volunteer_status' then
    execute format('update public.volunteers set status = %L::public.volunteer_status where status::text = %L', p_new, p_old);
    get diagnostics n = row_count;
    return n;
  elsif e = 'acceptance_grade' then
    execute format('update public.volunteer_hr set acceptance = %L::public.acceptance_grade where acceptance::text = %L', p_new, p_old);
    get diagnostics n = row_count;
    return n;
  end if;
  case p_list
    when 'اللجنة' then
      update public.volunteers set main_committee = p_new where main_committee = p_old; get diagnostics c = row_count; n := n + c;
      update public.volunteers set sub_committee = p_new where sub_committee = p_old; get diagnostics c = row_count; n := n + c;
      update public.committee_leaders set committee = p_new where committee = p_old; get diagnostics c = row_count; n := n + c;
      update public.meetings set committee = p_new where committee = p_old; get diagnostics c = row_count; n := n + c;
    when 'الحدث' then
      update public.participations set event = p_new where event = p_old; get diagnostics c = row_count; n := n + c;
      update public.group_activities set event = p_new where event = p_old; get diagnostics c = row_count; n := n + c;
      update public.lookups set parent = p_new where list = 'نوع الحدث' and parent = p_old;
    when 'نوع الحدث' then
      update public.participations set subject = p_new where subject = p_old and (p_parent is null or event = p_parent); get diagnostics c = row_count; n := n + c;
      update public.group_activities set subject = p_new where subject = p_old and (p_parent is null or event = p_parent); get diagnostics c = row_count; n := n + c;
      update public.schedule_slots set subject = p_new where subject = p_old; get diagnostics c = row_count; n := n + c;
    when 'السنة الدراسية' then
      update public.participations set grade = p_new where grade = p_old; get diagnostics c = row_count; n := n + c;
      update public.group_activities set grade = p_new where grade = p_old; get diagnostics c = row_count; n := n + c;
      update public.schedule_slots set grade = p_new where grade = p_old; get diagnostics c = row_count; n := n + c;
    when 'المكان' then
      update public.participations set place = p_new where place = p_old; get diagnostics c = row_count; n := n + c;
      update public.group_activities set place = p_new where place = p_old; get diagnostics c = row_count; n := n + c;
      update public.meetings set meeting_type = p_new where meeting_type = p_old; get diagnostics c = row_count; n := n + c;
    when 'القائم على المقابلة' then
      update public.volunteer_hr set interviewer = p_new where interviewer = p_old; get diagnostics c = row_count; n := n + c;
    when 'نوع الحصة' then
      update public.schedule_slots set kind = p_new where kind = p_old; get diagnostics c = row_count; n := n + c;
    when 'لمين' then
      update public.schedule_slots set audience = p_new where audience = p_old; get diagnostics c = row_count; n := n + c;
      update students.groups set kind = p_new where kind = p_old; get diagnostics c = row_count; n := n + c;
    when 'سبب الخروج' then
      update public.volunteers set out_reason = p_new where out_reason = p_old; get diagnostics c = row_count; n := n + c;
    when 'السنة الدراسية للمتطوع' then
      update public.volunteers set study_year = p_new where study_year = p_old; get diagnostics c = row_count; n := n + c;
    when 'عرفتنا منين' then
      update public.volunteers set referral_source = p_new where referral_source = p_old; get diagnostics c = row_count; n := n + c;
    else
      null;
  end case;
  return n;
end;
$$;

create or replace function public.lookup_usage(p_id bigint)
returns int
language plpgsql stable security definer
set search_path = ''
as $$
declare
  l public.lookups;
begin
  if not app.has_perm('settings.manage') then
    return 0;
  end if;
  select * into l from public.lookups where id = p_id;
  if l is null then
    return 0;
  end if;
  return case l.list
    when 'حالة المتطوع' then (select count(*) from public.volunteers where status::text = l.value)
    when 'حالة القبول' then (select count(*) from public.volunteer_hr where acceptance::text = l.value)
    when 'اللجنة' then (select count(*) from public.volunteers where main_committee = l.value or sub_committee = l.value)
    when 'الحدث' then (select count(*) from public.participations where event = l.value)
    when 'نوع الحدث' then (select count(*) from public.participations where subject = l.value) + (select count(*) from public.schedule_slots where subject = l.value)
    when 'السنة الدراسية' then (select count(*) from public.participations where grade = l.value) + (select count(*) from public.schedule_slots where grade = l.value)
    when 'المكان' then (select count(*) from public.participations where place = l.value) + (select count(*) from public.meetings where meeting_type = l.value)
    when 'القائم على المقابلة' then (select count(*) from public.volunteer_hr where interviewer = l.value)
    when 'نوع الحصة' then (select count(*) from public.schedule_slots where kind = l.value)
    when 'لمين' then (select count(*) from public.schedule_slots where audience = l.value) + (select count(*) from students.groups where kind = l.value)
    when 'سبب الخروج' then (select count(*) from public.volunteers where out_reason = l.value)
    when 'السنة الدراسية للمتطوع' then (select count(*) from public.volunteers where study_year = l.value)
    when 'عرفتنا منين' then (select count(*) from public.volunteers where referral_source = l.value)
    else 0
  end;
end;
$$;
