-- 1) Coming back «تحت المتابعة» only for a recent activity.
--    Uploading the old follow-ups made everyone who's out come back, and the interview record
--    of an out volunteer (رفض الانترفيو / معتذر...) tried to bring him back in the middle of saving
--    his interview, which failed with "tuple to be updated was already modified".
create or replace function app.participation_after_write()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.volunteers;
  became_accepted boolean :=
    new.status = 'accepted' and (tg_op = 'INSERT' or old.status is distinct from 'accepted');
begin
  select * into v from public.volunteers where id = new.volunteer_id;

  if became_accepted then
    perform app.begin_internal();
    if app.is_camp(new.event) then
      -- camps (ميني كامب / كامب) mark attendance but never change the status
      update public.volunteers
         set attended_minicamp = true,
             minicamp_date = coalesce(minicamp_date, new.activity_date)
       where id = new.volunteer_id;
    elsif v.status = 'خارج المتابعة'
          -- an old activity (an upload of past follow-ups) or the interview record doesn't bring anyone back
          and new.activity_date >= app.today() - 90
          and coalesce(new.auto_ref, '') not like 'interview:%' then
      update public.volunteers set status = 'تحت المتابعة' where id = new.volunteer_id;
      perform app.notify(
        array[v.email] || app.emails_with('volunteers.edit'),
        'رجوع تحت المتابعة',
        v.full_name_ar || ' رجع تحت المتابعة بعد مشاركة ' || new.event,
        '/volunteers/' || v.id);
    end if;
    perform app.end_internal();
  end if;

  if tg_op = 'INSERT' and new.status = 'pending' then
    perform app.notify(
      app.emails_with('attendance.review'),
      'طلب حضور مستني موافقة',
      v.full_name_ar || ' سجّل ' || new.event || ' يوم ' || to_char(new.activity_date, 'DD/MM'),
      '/requests');
  end if;

  if tg_op = 'UPDATE' and old.status = 'pending' and new.status <> 'pending' then
    perform app.notify(
      array[v.email],
      case new.status when 'accepted' then 'طلب الحضور اتقبل' else 'طلب الحضور اترفض' end,
      new.event || ' يوم ' || to_char(new.activity_date, 'DD/MM'),
      '/me/activities');
  end if;

  return null;
end;
$$;

