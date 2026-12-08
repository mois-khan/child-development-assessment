-- Parent guide ("Understanding the report") printed at the bottom of report page 2.
-- The grade legend is the wording supplied by the client; edit it in /admin/content.
insert into public.cms_blocks (id, content, description)
values
  ('report_guide_title', 'UNDERSTANDING KECCT REPORT', 'Heading of the parent guide on report page 2.'),
  ('report_guide_1', 'Please check the details on page 1 and ensure the same are correct.', 'Parent guide point 1 (page 2).'),
  ('report_guide_2', 'The child’s age is marked on the report as the dotted line. The competencies derived from the answers to the questionnaire are displayed as the coloured / shaded portions under related competency column.', 'Parent guide point 2 (page 2).'),
  ('report_guide_3', 'Page 2 shows the overall competencies spectrum of the child. The score of all the six competencies is given in the last row under the individual competency. The combined overall score and grade is given on the right side top corner, as per the following legend.', 'Parent guide point 3 (page 2); the legend below it comes from report_guide_legend.'),
  ('report_guide_legend', 'A++|120-140%
A+|100-120%
A|100%
A-|80-100%
A- -|60-80%', 'Grade legend printed under parent guide point 3. One "grade|range" pair per line.'),
  ('report_guide_4', 'Wherever a lag is detected in any competency milestone/s, the relevant QR is given in the summary. Scanning the QR will open the video which explains the activities to be done to cover up the lag.', 'Parent guide point 4 (page 2).'),
  ('report_guide_5', 'While working to cover up the lag/s, the parents can join the child in the relevant Kaushalya Genius Kid Program course by scanning the QR code on the last page of this report under the recommendation. The course begins with a 7 days free demo.', 'Parent guide point 5 (page 2).')
on conflict (id) do nothing;
