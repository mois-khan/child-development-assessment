-- The report is now 6 pages: the parent guide shares page 2 with the overall
-- spectrum chart, so point 3 of the guide points back to page 2.
update public.cms_blocks
set content = replace(content, 'Page 3 shows', 'Page 2 shows'),
    updated_at = now()
where id = 'report_guide_3';
