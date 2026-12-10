-- 0038: the school report copy exists, carries its variables, and never
-- names Kaushalya / KDSP (white-label anti-goal).
do $$
declare k text;
begin
  foreach k in array array['report_title_school','report_guide_title_school',
                           'report_guide_5_school','report_school_recommendation'] loop
    assert exists (select 1 from public.cms_blocks where id = k), 'missing CMS block ' || k;
  end loop;
  assert not exists (select 1 from public.cms_blocks
                      where (id like '%\_school' or id = 'report_school_recommendation')
                        and (content ilike '%kaushalya%' or content ilike '%kdsp%' or content ~ 'KECCT')),
    'school CMS copy must not name Kaushalya';
  assert (select content like '%{school}%' and content like '%{coordinator_phone}%'
            from public.cms_blocks where id = 'report_guide_5_school'), 'guide 5 needs {school} and {coordinator_phone}';
  assert (select content like '%{school}%' and content like '%{coordinator_phone}%'
            from public.cms_blocks where id = 'report_school_recommendation'), 'recommendation needs {school} and {coordinator_phone}';
end $$;
