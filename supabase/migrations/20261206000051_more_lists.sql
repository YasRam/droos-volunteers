-- More choices become lists you can change in «القوائم» (they were fixed in the code).
insert into public.lookups (list, value, sort_order)
select l, v, o * 10
  from (values
    ('مكان الاجتماع', 'الفرع', 1), ('مكان الاجتماع', 'اونلاين', 2), ('مكان الاجتماع', 'اوفلاين', 3),
    ('مقاس التيشيرت', 'S', 1), ('مقاس التيشيرت', 'M', 2), ('مقاس التيشيرت', 'L', 3), ('مقاس التيشيرت', 'XL', 4),
    ('مقاس التيشيرت', 'XXL', 5), ('مقاس التيشيرت', '3XL', 6),
    ('صلة ولي الأمر', 'عم', 1), ('صلة ولي الأمر', 'خال', 2), ('صلة ولي الأمر', 'جد', 3), ('صلة ولي الأمر', 'جدة', 4),
    ('صلة ولي الأمر', 'أخ', 5), ('صلة ولي الأمر', 'أخت', 6), ('صلة ولي الأمر', 'أخرى', 7),
    ('نوع المجموعة', 'تأسيس', 1), ('نوع المجموعة', 'ولاد', 2), ('نوع المجموعة', 'بنات', 3), ('نوع المجموعة', 'ورشة', 4), ('نوع المجموعة', 'أخرى', 5)
  ) x(l, v, o)
on conflict on constraint lookups_unique do nothing;

-- the meeting place was a fixed choice
alter table public.meetings drop constraint if exists meetings_meeting_type_check;
