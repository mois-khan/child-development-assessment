-- ═══════════════════════════════════════════════════════════════════════════
-- 0042: wording for "Excellent" (a score above 140%).
--
-- Above 140% the report prints the word "Excellent" instead of a grade and a
-- figure (11 Dec review). It now has its own editable text: one note per
-- competence, and one overall summary. Until they are edited the report uses
-- the same default wording, so nothing changes on screen.
-- ═══════════════════════════════════════════════════════════════════════════

insert into public.cms_blocks (id, content, description)
select
  'domain_note_' || d.code || '_excellent',
  '{name} shows excellent, far-beyond-age progress in the {domain} competence.',
  d.label || ' · Excellent — shown when score is above 140%'
from (values
  ('vision',   'Visual Competence'),
  ('auditory', 'Auditory Competence'),
  ('tactile',  'Tactile Competence'),
  ('mobility', 'Mobility Competence'),
  ('language', 'Language Competence'),
  ('hand',     'Manual Competence')
) as d(code, label)
on conflict (id) do nothing;

insert into public.cms_blocks (id, content, description)
values (
  'report_overall_summary_excellent',
  'The KECCTRA report indicates that {name} is developing excellently, far beyond expectation for his/her age.',
  'The overall summary sentence when the overall score is above 140% ("Excellent"). Variables: {name}, {age}.'
)
on conflict (id) do nothing;
