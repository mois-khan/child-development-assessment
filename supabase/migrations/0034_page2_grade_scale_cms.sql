-- Grade scale from the report's parent guide: A is exactly 100%, A- is above 80%,
-- and the 60-80% band becomes "A- -". The guide now has its own page, so the
-- spectrum chart moves to page 3.

-- 1. The 60-80% band keeps whatever wording it has today (admin edits included).
--    These ids still hold a retired "needs immediate support" tier (see 0031), so
--    those rows are replaced. Matching on the old description keeps re-runs safe.
insert into public.cms_blocks (id, content, description)
select id || '_minus',
       content,
       split_part(description, ' · ', 1) || ' · Grade: A- - (Mild Gap) — shown when score >60–80%'
from public.cms_blocks
where id ~ '^domain_note_[a-z]+_a_minus$'
on conflict (id) do update
  set content = excluded.content,
      description = excluded.description,
      updated_at = now()
  where public.cms_blocks.description like '%A-- (Needs Focus)%';

-- 2. A- now covers above 80% and below 100%. Only unedited blocks get new wording.
update public.cms_blocks
set content = '{name} is slightly below age appropriate progress in the {domain} competence, with a few milestones still to cover. Consistent practice at home will help close the gap. Please scan the QR code here to access the FREE video.',
    updated_at = now()
where id ~ '^domain_note_[a-z]+_a_minus$'
  and content like '%falls under a mild developmental gap category%';

update public.cms_blocks
set description = split_part(description, ' · ', 1) || ' · Grade: A- (Slightly Below) — shown when score >80% and below 100%'
where id ~ '^domain_note_[a-z]+_a_minus$';

update public.cms_blocks
set description = split_part(description, ' · ', 1) || ' · Grade: A (On Track) — shown when score is exactly 100%'
where id ~ '^domain_note_[a-z]+_a$';

-- 3. Point 3 of the parent guide refers to the spectrum chart's page number.
update public.cms_blocks
set content = replace(content, 'Page 2 shows', 'Page 3 shows'),
    updated_at = now()
where id = 'report_guide_3';
