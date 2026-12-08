-- Wording from the 6 Dec 2026 review for the per-competence video section.
insert into public.cms_blocks (id, content, description)
values
  ('report_medical_consultation',
   'We recommend an immediate medical consultation for {name}''s {domain} competence.',
   'Shown under a competence graded Very weak or lower. Variables: {name}, {domain}.'),
  ('report_milestone_order',
   'First cover the lag of milestone {lower}, then move on to cover the lag of milestone {higher}.',
   'Shown when a competence has two milestone videos. Variables: {lower}, {higher}.')
on conflict (id) do nothing;
