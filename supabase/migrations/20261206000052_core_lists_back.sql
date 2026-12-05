-- The reset of 4 Dec kept only some lists. Committees, school years, places and the two
-- status lists came back empty, so they vanished from «القوائم» and from every picker
-- (e.g. choosing a committee leader). Fill each one from the defaults plus whatever the
-- data already uses, without touching a list that has values.

insert into public.lookups (list, value, sort_order)
select l, v, row_number() over (partition by l order by o)
from (
  -- committees: the defaults, then any other one a volunteer is in
  select 'اللجنة' l, v, o from unnest(array['تدريس','تنظيم','علمية','دينية','سلوكية','ترفيهية','ميديا','HR','اتصالات']) with ordinality as t(v, o)
  union all
  select distinct 'اللجنة', c, 100 from public.volunteers, unnest(array[main_committee, sub_committee]) c
   where nullif(btrim(c), '') is not null and c <> 'مسئول نشاط'
  union all
  select 'السنة الدراسية', v, o from unnest(array['1 ب','2 ب','3 ب','4 ب','5 ب','6 ب','1 ع','2 ع','3 ع']) with ordinality as t(v, o)
  union all
  select 'المكان', v, o from unnest(array['الفرع','اونلاين','خارج الفرع']) with ordinality as t(v, o)
  union all
  select distinct 'المكان', place, 100 from public.participations where nullif(btrim(place), '') is not null
  union all
  select 'حالة المتطوع', v::text, o from unnest(enum_range(null::public.volunteer_status)) with ordinality as t(v, o)
  union all
  select 'حالة القبول', v::text, o from unnest(enum_range(null::public.acceptance_grade)) with ordinality as t(v, o)
) s(l, v, o)
where not exists (select 1 from public.lookups x where x.list = s.l)
on conflict on constraint lookups_unique do nothing;
