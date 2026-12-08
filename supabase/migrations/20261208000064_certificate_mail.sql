-- شهادة التطوع: after «موافقة» the reviewer can email it to the management. Unlike the other
-- management emails it may start a new email when none has the subject they wrote.
alter table public.mail_settings add column if not exists certificate_subject text not null default 'شهادات التطوع - نشاط دروس التقوية';
alter table public.mail_log drop constraint if exists mail_log_kind_check;
alter table public.mail_log add constraint mail_log_kind_check
  check (kind in ('followup', 'meetings', 'edits', 'access', 'updates', 'requests', 'certificate'));
alter table public.certificate_requests add column if not exists mailed_at timestamptz;
alter table public.certificate_requests add column if not exists mailed_subject text;

-- Where it goes; only for a request that was approved.
create or replace function public.certificate_mail_info(p_request uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.mail_settings; st text;
begin
  if not app.has_perm('certificates.review') then
    raise exception 'محتاج صلاحية شهادات التطوع' using errcode = '42501';
  end if;
  select status into st from public.certificate_requests where id = p_request;
  if st is null then raise exception 'الطلب مش موجود'; end if;
  if st <> 'accepted' then raise exception 'وافق على الشهادة الأول'; end if;
  select * into s from public.mail_settings limit 1;
  return jsonb_build_object('to', s.management_email, 'subject', s.certificate_subject);
end;
$$;

-- The script reports back: the request remembers it, and «اللي اتبعت» lists it.
create or replace function public.certificate_mailed(p_request uuid, p_subject text, p_ok boolean,
                                                     p_error text default null, p_body text default null, p_new boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.has_perm('certificates.review') then
    raise exception 'محتاج صلاحية شهادات التطوع' using errcode = '42501';
  end if;
  if p_ok then
    update public.certificate_requests set mailed_at = now(), mailed_subject = p_subject where id = p_request;
  end if;
  insert into public.mail_log (kind, subject, ok, error, rows, body, sent_by)
  values ('certificate', p_subject || case when p_ok and p_new then ' (إيميل جديد)' else '' end, p_ok,
          left(p_error, 1000), 1, left(p_body, 20000), app.email()::text);
end;
$$;

revoke execute on function public.certificate_mail_info(uuid), public.certificate_mailed(uuid, text, boolean, text, text, boolean) from public, anon;
grant execute on function public.certificate_mail_info(uuid), public.certificate_mailed(uuid, text, boolean, text, text, boolean) to authenticated;

-- «الشهادة جاهزة» is now «موافقة»: the volunteer is told it was approved.
create or replace function app.certificate_changed()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.volunteers;
begin
  select * into v from public.volunteers where id = new.volunteer_id;
  if tg_op = 'INSERT' then
    perform app.notify(app.emails_with('certificates.review'),
      'طلب شهادة تطوع', v.full_name_ar || ' طالب شهادة تطوع', '/certificates');
  elsif new.status is distinct from old.status and new.status <> 'pending' then
    perform app.notify(array[v.email],
      case new.status when 'accepted' then 'اتوافق على شهادة التطوع' else 'طلب شهادة التطوع اترفض' end,
      new.review_note, '/me');
  end if;
  return null;
end;
$$;
