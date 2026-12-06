-- The reset of 4 Dec left «الحدث» with only some of the «أحداث أخرى» kinds: the main events
-- (تنظيم، تدريس، اداريات ...) were gone, so they were missing from every picker and filter
-- even though the uploaded follow-up uses them. Bring them back with their form and content
-- preparation, in their old order; system-made ones (اجتماع، انترفيو، يوم عائلي، تحضير
-- محتوى) stay hidden from the manual picker as before. Any other event already in the data
-- is added at the end, so nothing in use is missing.

insert into public.lookups (list, value, form, with_content, is_active, sort_order)
select 'الحدث', v, f, c, a, s
  from (values
    ('تنظيم', 'none', false, true, 10), ('تدريس', 'teaching', true, true, 20), ('تأسيس', 'teaching', true, true, 30),
    ('امتحان شهري', 'teaching', true, true, 40), ('كورس', 'teaching', true, true, 50), ('تحضير محتوى', 'optional', false, false, 70),
    ('ميديا', 'optional', false, true, 80), ('اداريات', 'optional', false, true, 90), ('ديني', 'optional', false, true, 95),
    ('أجتماع', 'optional', false, false, 100), ('انترفيو', 'optional', false, false, 110), ('اتصالات', 'calls', false, true, 115),
    ('ندوة', 'optional', false, true, 120), ('يوم عائلي', 'optional', false, false, 130), ('أحداث أخرى', 'optional', false, true, 140)
  ) as d(v, f, c, a, s)
on conflict on constraint lookups_unique do update
  set form = excluded.form, with_content = excluded.with_content, sort_order = excluded.sort_order,
      is_active = excluded.is_active;

insert into public.lookups (list, value, form, sort_order)
select distinct 'الحدث', p.event, 'optional', 300
  from public.participations p
 where nullif(btrim(p.event), '') is not null
   and not exists (select 1 from public.lookups l where l.list = 'الحدث' and l.value = p.event)
on conflict on constraint lookups_unique do nothing;

update public.lookups l set sort_order = r.n * 10
  from (select id, row_number() over (order by sort_order, value) n from public.lookups where list = 'الحدث') r
 where r.id = l.id;
