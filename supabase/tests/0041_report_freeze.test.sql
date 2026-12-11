-- ═══════════════════════════════════════════════════════════════════════════
-- 0041: a frozen report can never change again.
--   report_snapshot is write-once, report_pdf_url is write-once, and a frozen
--   assessment's answers, date and completion can no longer be edited.
-- ═══════════════════════════════════════════════════════════════════════════

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'p@test');
insert into public.children (id, profile_id, name, dob) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'One', '2025-01-01');
alter table public.assessments disable trigger user;
insert into public.assessments (id, child_id, start_stage, status, assessed_on) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d1', 's5', 'complete', '2026-01-01'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000d1', 's5', 'in_progress', '2026-01-01'),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000d1', 's5', 'complete', '2026-01-01');
alter table public.assessments enable trigger user;
insert into public.responses (assessment_id, item_id, value) values
  ('00000000-0000-0000-0000-0000000000e1', 'v1', 1),
  ('00000000-0000-0000-0000-0000000000e2', 'v1', 1);

-- A signed-in user (even the owner) cannot write a snapshot or a PDF url:
-- only the server (service role, no end-user identity) freezes a report.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  begin
    update public.assessments set report_snapshot = '{"version":1,"result":{"overallDq":999}}'::jsonb
     where id = '00000000-0000-0000-0000-0000000000e3';
  exception when sqlstate '42501' then null; end;
  begin
    update public.assessments set report_pdf_url = 'https://evil.test/x.pdf'
     where id = '00000000-0000-0000-0000-0000000000e3';
  exception when sqlstate '42501' then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '{}', false);
do $$ begin
  assert (select report_snapshot is null and report_pdf_url is null
            from public.assessments where id = '00000000-0000-0000-0000-0000000000e3'),
    'a signed-in user could not freeze their own report';
end $$;

-- An unfrozen assessment is editable as before.
update public.assessments set assessed_on = '2026-01-02' where id = '00000000-0000-0000-0000-0000000000e1';
update public.responses set value = 0 where assessment_id = '00000000-0000-0000-0000-0000000000e1';

-- Freezing sets the snapshot and stamps the time and version.
update public.assessments
   set report_snapshot = '{"version":1,"result":{"overallDq":105}}'::jsonb
 where id = '00000000-0000-0000-0000-0000000000e1';
do $$ begin
  assert (select report_snapshot_at from public.assessments where id = '00000000-0000-0000-0000-0000000000e1') is not null,
    'freezing stamps report_snapshot_at';
end $$;

-- The snapshot cannot be replaced, cleared or edited — by anyone.
do $$ begin
  begin
    update public.assessments set report_snapshot = '{"version":1,"result":{"overallDq":999}}'::jsonb
     where id = '00000000-0000-0000-0000-0000000000e1';
    raise exception 'snapshot was replaced';
  exception when sqlstate '42501' then null; end;
  begin
    update public.assessments set report_snapshot = null where id = '00000000-0000-0000-0000-0000000000e1';
    raise exception 'snapshot was cleared';
  exception when sqlstate '42501' then null; end;
  begin
    update public.assessments set report_snapshot_at = now() + interval '1 day' where id = '00000000-0000-0000-0000-0000000000e1';
    raise exception 'frozen time was changed';
  exception when sqlstate '42501' then null; end;
end $$;

-- The frozen assessment's own inputs are locked too.
do $$ begin
  begin
    update public.assessments set assessed_on = '2030-01-01' where id = '00000000-0000-0000-0000-0000000000e1';
    raise exception 'assessed_on changed after freeze';
  exception when sqlstate '42501' then null; end;
  begin
    update public.assessments set details = '{"x":1}'::jsonb where id = '00000000-0000-0000-0000-0000000000e1';
    raise exception 'details changed after freeze';
  exception when sqlstate '42501' then null; end;
  begin
    update public.assessments set stages_by_domain = '{"vision":["s1"]}'::jsonb where id = '00000000-0000-0000-0000-0000000000e1';
    raise exception 'stages changed after freeze';
  exception when sqlstate '42501' then null; end;
end $$;

-- Answers of a frozen assessment cannot be written, changed or removed.
do $$ begin
  begin
    update public.responses set value = 1 where assessment_id = '00000000-0000-0000-0000-0000000000e1';
    raise exception 'answer changed after freeze';
  exception when sqlstate '42501' then null; end;
  begin
    insert into public.responses (assessment_id, item_id, value)
      values ('00000000-0000-0000-0000-0000000000e1', 'v2', 1);
    raise exception 'answer added after freeze';
  exception when sqlstate '42501' then null; end;
  begin
    delete from public.responses where assessment_id = '00000000-0000-0000-0000-0000000000e1';
    raise exception 'answer deleted after freeze';
  exception when sqlstate '42501' then null; end;
end $$;

-- The PDF URL is write-once: set after freezing, never replaced.
update public.assessments set report_pdf_url = 'https://r2.test/a.pdf'
 where id = '00000000-0000-0000-0000-0000000000e1';
do $$ begin
  begin
    update public.assessments set report_pdf_url = 'https://r2.test/b.pdf'
     where id = '00000000-0000-0000-0000-0000000000e1';
    raise exception 'pdf url replaced';
  exception when sqlstate '42501' then null; end;
  begin
    update public.assessments set report_pdf_url = null where id = '00000000-0000-0000-0000-0000000000e1';
    raise exception 'pdf url cleared';
  exception when sqlstate '42501' then null; end;
end $$;

-- Other assessments stay editable; share_token and other columns are not locked.
update public.responses set value = 0 where assessment_id = '00000000-0000-0000-0000-0000000000e2';
update public.assessments set share_token = 'abcdef123456' where id = '00000000-0000-0000-0000-0000000000e1';

-- An in-progress assessment cannot be frozen: only completed ones.
do $$ begin
  begin
    update public.assessments set report_snapshot = '{"version":1}'::jsonb
     where id = '00000000-0000-0000-0000-0000000000e2';
    raise exception 'incomplete assessment was frozen';
  exception when sqlstate '42501' then null; end;
end $$;

-- Deleting a child still removes its frozen assessments (cascade is allowed).
delete from public.children where id = '00000000-0000-0000-0000-0000000000d1';
do $$ begin
  assert (select count(*) from public.assessments) = 0, 'cascade delete still works';
end $$;
