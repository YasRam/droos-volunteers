-- Which column of «شيت التقييم» each event counts in. The events brought back after the reset
-- (migration 57) came without it, so they all fell into «أخرى» and the sheet showed zeros.
update public.lookups l set report_column = m.col
  from (values
    ('تدريس', 'classes'), ('تأسيس', 'foundation'), ('تحضير محتوى', 'content'), ('امتحان شهري', 'exam'),
    ('تنظيم', 'organizers'), ('اداريات', 'admin'), ('انترفيو', 'admin'), ('أجتماع', 'meetings'), ('اجتماع', 'meetings'),
    ('كامب', 'camps'), ('ميني كامب', 'camps'), ('ورشة فنية', 'workshop'), ('ورشة', 'workshop'), ('يوم رياضي', 'sports'),
    ('رحلة', 'trips'), ('حصة سلوكية', 'behavior'), ('ندوة دينية', 'religious'), ('تربية دينية', 'religious'), ('ديني', 'religious'),
    ('تحفيظ قرآن وسيرة', 'quran'), ('اتصالات', 'calls'), ('ميديا', 'media'), ('كرنفال ودعاية', 'media'), ('كورس', 'courses'),
    ('ايفينت', 'events'), ('ندوة', 'events')
  ) as m(value, col)
 where l.list = 'الحدث' and l.value = m.value and l.report_column is null;
