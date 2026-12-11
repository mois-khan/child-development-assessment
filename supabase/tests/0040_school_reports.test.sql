-- ═══════════════════════════════════════════════════════════════════════════
-- 0040: a school reads the reports it owns — and nothing else.
-- ═══════════════════════════════════════════════════════════════════════════

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'school-a@test'),
  ('00000000-0000-0000-0000-0000000000b2', 'school-b@test');
update public.profiles set account_type = 'school'
 where id in ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2');
insert into public.schools (id, school_name, parent_payment) values
  ('00000000-0000-0000-0000-0000000000b1', 'A', 'school_covers'),
  ('00000000-0000-0000-0000-0000000000b2', 'B', 'parent_pays');
insert into public.school_brands (school_id, slug, display_name) values
  ('00000000-0000-0000-0000-0000000000b1', 'school-a', 'A'),
  ('00000000-0000-0000-0000-0000000000b2', 'school-b', 'B');

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c1', 'm1@test', '{"school_slug":"school-a"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'plain@test', '{}');
update public.profiles set phone = '9990001111' where id = '00000000-0000-0000-0000-0000000000c1';
insert into public.children (id, profile_id, name, dob, reference) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'One',   '2025-01-01', 'ADM-17'),
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000c3', 'Three', '2025-01-01', null);

-- A covers its parents once it approves them
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', false);
set role authenticated;
select public.decide_membership('00000000-0000-0000-0000-0000000000c1', 'approved');
reset role;

-- the owner creates the assessments (stamped with school A for member c1)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', false);
set role authenticated;
insert into public.assessments (id, child_id, start_stage) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d1', 's5');
reset role;
alter table public.assessments disable trigger user;
insert into public.assessments (id, child_id, start_stage) values
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000d3', 's5');
alter table public.assessments enable trigger user;
insert into public.responses (assessment_id, item_id, value) values
  ('00000000-0000-0000-0000-0000000000e1', 'v1', 1),
  ('00000000-0000-0000-0000-0000000000e3', 'v1', 1);

do $$ begin
  assert (select reference from public.children where id = '00000000-0000-0000-0000-0000000000d1') = 'ADM-17',
    'reference is stored on the child';
  assert (select school_id from public.assessments where id = '00000000-0000-0000-0000-0000000000e1')
       = '00000000-0000-0000-0000-0000000000b1', 'member assessment is stamped with the school';
end $$;

-- ─── school A sees its own member's report and only that ───────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  assert (select count(*) from public.assessments) = 1, 'school A reads exactly its assessment';
  assert (select count(*) from public.children) = 1, 'and that assessment''s child';
  assert (select count(*) from public.responses) = 1, 'and its answers';
  assert (select count(*) from public.report_contact('00000000-0000-0000-0000-0000000000e1')) = 1,
    'school A gets the contact for its report';
  assert (select phone from public.report_contact('00000000-0000-0000-0000-0000000000e1')) = '9990001111',
    'the parent''s mobile';
  assert (select count(*) from public.report_contact('00000000-0000-0000-0000-0000000000e3')) = 0,
    'but not for a report of another family';
  assert (select count(*) from public.profiles where id = '00000000-0000-0000-0000-0000000000c1') = 0,
    'profiles stay private to the school';
end $$;
reset role;

-- ─── school B sees nothing of A's ──────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  assert (select count(*) from public.assessments) = 0, 'school B reads none of A''s reports';
  assert (select count(*) from public.children) = 0, 'nor its children';
  assert (select count(*) from public.responses) = 0, 'nor its answers';
  assert (select count(*) from public.report_contact('00000000-0000-0000-0000-0000000000e1')) = 0,
    'nor its contact details';
end $$;
reset role;

-- ─── a stranger parent gets no contact either ──────────────────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  assert (select count(*) from public.report_contact('00000000-0000-0000-0000-0000000000e1')) = 0,
    'another parent cannot read this contact';
  assert (select count(*) from public.report_contact('00000000-0000-0000-0000-0000000000e3')) = 1,
    'but the owner can read their own';
end $$;
reset role;

-- ─── a suspended school reads nothing ──────────────────────────────────────
update public.schools set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000b1';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  assert (select count(*) from public.assessments) = 0, 'a suspended school sees no reports';
end $$;
reset role;
