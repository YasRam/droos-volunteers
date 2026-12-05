-- Uploading old camps: what really happened is recorded as is.
-- The journey rules (no camp before the mini camp, the camp only for «مشروع مسئول»...) are for what
-- happens from now on; an old camp from the sheet can break them, so its upload skips them.

-- a trigger function can't be called directly, so the rules move into one that takes the rows
create or replace function app.guard_journey_inner(new public.volunteers, old public.volunteers)
returns public.volunteers
language plpgsql
set search_path = ''
as $$
declare
  s1 public.volunteer_status := app.status_at(1);   -- تحت المتابعة
  s2 public.volunteer_status := app.status_at(2);   -- مشروع مسئول
  s3 public.volunteer_status := app.status_at(3);   -- مسئول
begin
  -- only what changed is checked, so older records that break the rules can still be edited elsewhere
  if new.status is distinct from old.status then
    if new.status = s2 and not new.attended_minicamp then
      raise exception 'مينفعش يبقى «%» قبل ما يحضر الميني كامب', s2 using errcode = '23514', constraint = 'journey';
    end if;
    if new.status = s3 and not (new.attended_minicamp and new.attended_camp and new.attended_graduation) then
      raise exception 'مينفعش يبقى «%» قبل الميني كامب والكامب وحفلة التخرج', s3 using errcode = '23514', constraint = 'journey';
    end if;
  end if;
  if new.attended_camp and not old.attended_camp then
    if not new.attended_minicamp then
      raise exception 'مينفعش يحضر الكامب قبل الميني كامب' using errcode = '23514', constraint = 'journey';
    end if;
    if new.status in (s1) then
      raise exception 'الكامب لـ «%» بس', s2 using errcode = '23514', constraint = 'journey';
    end if;
  end if;
  if new.attended_graduation and not old.attended_graduation and not new.attended_camp then
    raise exception 'مينفعش يحضر حفلة التخرج قبل الكامب' using errcode = '23514', constraint = 'journey';
  end if;
  -- taking a step back
  if old.attended_minicamp and not new.attended_minicamp and (new.attended_camp or new.status in (s2, s3)) then
    raise exception 'مينفعش تشيل الميني كامب وهو «%» أو حضر الكامب', new.status using errcode = '23514', constraint = 'journey';
  end if;
  if old.attended_camp and not new.attended_camp and (new.attended_graduation or new.status = s3) then
    raise exception 'مينفعش تشيل الكامب وهو حضر حفلة التخرج أو «%»', s3 using errcode = '23514', constraint = 'journey';
  end if;
  if old.attended_graduation and not new.attended_graduation and new.status = s3 then
    raise exception 'مينفعش تشيل حفلة التخرج وهو «%»', s3 using errcode = '23514', constraint = 'journey';
  end if;
  return new;
end;
$$;

create or replace function app.guard_journey()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('app.history_import', true) = 'on' then
    return new;
  end if;
  return app.guard_journey_inner(new, old);
end;
$$;

-- Upload of an old camp: who attended, confirmed, without the journey rules.
create or replace function public.import_camp_attendance(p_camp uuid, p_volunteers uuid[])
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v uuid;
  n int := 0;
begin
  if not app.has_perm('data.import') then
    raise exception 'رفع البيانات محتاج صلاحية «رفع بيانات»' using errcode = '42501';
  end if;
  perform set_config('app.history_import', 'on', true);
  foreach v in array coalesce(p_volunteers, '{}') loop
    perform public.set_camp_attendance(p_camp, v, true);
    n := n + 1;
  end loop;
  perform set_config('app.history_import', 'off', true);
  return n;
end;
$$;
revoke execute on function public.import_camp_attendance(uuid, uuid[]) from public, anon;
grant execute on function public.import_camp_attendance(uuid, uuid[]) to authenticated;
