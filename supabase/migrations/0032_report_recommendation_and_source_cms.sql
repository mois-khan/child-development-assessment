-- 4 Dec 2026 report review:
--   * the overall recommendation names the lagging milestones (chart box
--     numbers) and points families to the competence videos;
--   * the disclaimer's second paragraph credits the Glenn Doman Brain
--     Development Profile as the source of the milestones.
insert into public.cms_blocks (id, content, description)
values
  (
    'report_lagging_recommendation',
    '{name} needs to urgently work on milestone{plural} {milestones} to cover up the lag using the videos given in the summary of the relevant competence.',
    'Opening sentence of the overall recommendation (final page), shown only when milestones below the age line are unfilled. Variables: {name}, {milestones} (e.g. "7, 13 and 19"), {plural} ("s" when more than one).'
  ),
  (
    'report_milestone_source',
    'Milestones adopted from the Glenn Doman Brain Development Profile.',
    'Second paragraph of the report disclaimer: where the milestones come from.'
  )
on conflict (id) do nothing;
