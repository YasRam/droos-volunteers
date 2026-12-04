-- 47) The association page families see: how to reach the activity and the branch.
alter table students.org_info
  add column if not exists whatsapp text,
  add column if not exists facebook text,
  add column if not exists map_link text,
  add column if not exists hours    text;
comment on column students.org_info.hours is 'مواعيد النشاط (نص حر).';
insert into students.org_info default values on conflict do nothing;
