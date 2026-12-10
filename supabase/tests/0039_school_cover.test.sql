-- ═══════════════════════════════════════════════════════════════════════════
-- 0039: who pays for a school parent's assessment (final review C2, I5, I6).
--   covered assessments never consume a paid credit;
--   assessment_access() tells the pay page the same answer the gate gives;
--   switching a school to school_covers re-pends auto-approved parents.
-- ═══════════════════════════════════════════════════════════════════════════

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test'),
  ('00000000-0000-0000-0000-0000000000b1', 'covers@test'),
  ('00000000-0000-0000-0000-0000000000b2', 'pays@test');
insert into public.admin_users (id, email, role)
values ('00000000-0000-0000-0000-0000000000a1', 'admin@test', 'super_admin');
delete from public.profiles where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set account_type = 'school'
 where id in ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2');
insert into public.schools (id, school_name, parent_payment) values
  ('00000000-0000-0000-0000-0000000000b1', 'Covers', 'school_covers'),
  ('00000000-0000-0000-0000-0000000000b2', 'Pays',   'parent_pays');
insert into public.school_brands (school_id, slug, display_name) values
  ('00000000-0000-0000-0000-0000000000b1', 'covers-school', 'Covers'),
  ('00000000-0000-0000-0000-0000000000b2', 'pays-school',   'Pays');

-- M1 member of Covers (pending), M2 member of Pays (auto-approved), P plain parent
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c1', 'm1@test', '{"school_slug":"covers-school"}'),
  ('00000000-0000-0000-0000-0000000000c2', 'm2@test', '{"school_slug":"pays-school"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'p@test',  '{}');
insert into public.children (id, profile_id, name, dob) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'One',   '2025-01-01'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Two',   '2025-01-01'),
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000c3', 'Three', '2025-01-01');

-- ─── assessment_access: pending member must pay ────────────────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  assert public.assessment_access('00000000-0000-0000-0000-0000000000d1') = 'pay',
    'a pending member has no cover and no credit';
end $$;
reset role;

-- the school approves M1 → covered
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', false);
set role authenticated;
select public.decide_membership('00000000-0000-0000-0000-0000000000c1', 'approved');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  assert public.assessment_access('00000000-0000-0000-0000-0000000000d1') = 'covered',
    'an approved member of a covering school is covered';
end $$;
insert into public.assessments (id, child_id, start_stage) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d1', 's5'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000d1', 's5');
-- a parent cannot flip the flag to free up a paid credit later
update public.assessments set covered_by_school = false
 where id = '00000000-0000-0000-0000-0000000000e1';
reset role;

do $$ begin
  assert (select bool_and(covered_by_school) from public.assessments
           where child_id = '00000000-0000-0000-0000-0000000000d1'),
    'covered assessments must be marked covered, and stay so';
end $$;

-- ─── I5: after the cover ends, ONE payment buys ONE assessment ─────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', false);
set role authenticated;
select public.decide_membership('00000000-0000-0000-0000-0000000000c1', 'removed');
reset role;

insert into public.payments (profile_id, child_id, razorpay_order_id, amount_paise, status)
values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1', 'order_c1', 9900, 'paid');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  assert public.assessment_access('00000000-0000-0000-0000-0000000000d1') = 'credit',
    'a payment must count as a credit even after covered assessments';
end $$;
insert into public.assessments (id, child_id, start_stage)
values ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000d1', 's5');
do $$ begin
  assert public.assessment_access('00000000-0000-0000-0000-0000000000d1') = 'pay',
    'the credit is used once';
end $$;
reset role;

-- ─── access is private: another parent cannot probe someone's child ───────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  begin
    perform public.assessment_access('00000000-0000-0000-0000-0000000000d1');
    raise exception 'assessment_access answered for another parent''s child';
  exception when insufficient_privilege then null; end;
  assert public.assessment_access('00000000-0000-0000-0000-0000000000d3') = 'pay',
    'a plain parent with no payment must pay';
end $$;
reset role;

-- ─── I6: switching to school_covers re-pends auto-approved members ────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', false);
set role authenticated;
update public.schools set parent_payment = 'school_covers' where id = '00000000-0000-0000-0000-0000000000b2';
reset role;
do $$ begin
  assert (select status from public.school_memberships
           where profile_id = '00000000-0000-0000-0000-0000000000c2') = 'pending',
    'members auto-approved under parent_pays must wait for approval once the school covers';
end $$;
