-- School-branded report copy (franchise schools, see 0037). Used only when
-- an assessment carries a brand snapshot; KDSP reports keep the existing
-- keys. Variables: {name} child, {phase} roman phase, {school} the school's
-- display name, {coordinator_phone} its admissions coordinator number.
-- Edit in /admin/content. Mirrored in seed_cms.js.
insert into public.cms_blocks (id, content, description)
values
  ('report_title_school',
   '{name}''S ECCTRACTION PLAN (PHASE {phase})',
   'Page 1 heading on a school-branded report. Variables: {name}, {phase}.'),
  ('report_guide_title_school',
   'UNDERSTANDING ECCT REPORT',
   'Heading of the parent guide on page 2 of a school-branded report.'),
  ('report_guide_5_school',
   'While working to cover up the lag/s, the parents can join {name} in the age-appropriate class at any branch of {school} by contacting the Admissions Coordinator ({coordinator_phone}). Details are given on the last page of this report under the recommendation, where you can also scan the QR code to listen to the introductory talk about the school.',
   'Parent guide point 5 (page 2) on a school-branded report. Variables: {name}, {school}, {coordinator_phone}.'),
  ('report_school_recommendation',
   'For further enhancement of {name}''s IQ and all-round growth, you may join {name} in the appropriate grade at {school}. Please contact the Admissions Coordinator on {coordinator_phone}, or scan the QR code to listen to the introductory talk about the school.',
   'Replaces the course paragraph under Recommendation (last page) on a school-branded report. Variables: {name}, {school}, {coordinator_phone}.')
on conflict (id) do nothing;
