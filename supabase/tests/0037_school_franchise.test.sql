-- ═══════════════════════════════════════════════════════════════════════════
-- 0037 school franchise: schema, signup → membership, RLS, brand snapshot,
-- payment gate, suspension, logo storage. Run with `npm run test:db -- 0037`.
--
-- Identity: act as a user with set_config('request.jwt.claims') + set role
-- (see harness/supabase_stubs.sql); `reset role` returns to postgres.
-- Fixed ids keep failures readable.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── fixtures (as postgres) ────────────────────────────────────────────────
--   A  admin (super_admin)
--   S1 school "VIP International", parent_pays,   slug vip-intl
--   S2 school "Green Valley",      school_covers, slug green-valley
--   S3 school "Closed School",     suspended,     slug closed-school

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test'),
  ('00000000-0000-0000-0000-0000000000b1', 's1@test'),
  ('00000000-0000-0000-0000-0000000000b2', 's2@test'),
  ('00000000-0000-0000-0000-0000000000b3', 's3@test');

insert into public.admin_users (id, email, role)
values ('00000000-0000-0000-0000-0000000000a1', 'admin@test', 'super_admin');
delete from public.profiles where id = '00000000-0000-0000-0000-0000000000a1';

update public.profiles set account_type = 'school'
 where id in ('00000000-0000-0000-0000-0000000000b1',
              '00000000-0000-0000-0000-0000000000b2',
              '00000000-0000-0000-0000-0000000000b3');

insert into public.schools (id, school_name, parent_payment, status) values
  ('00000000-0000-0000-0000-0000000000b1', 'VIP International', 'parent_pays',   'active'),
  ('00000000-0000-0000-0000-0000000000b2', 'Green Valley',      'school_covers', 'active'),
  ('00000000-0000-0000-0000-0000000000b3', 'Closed School',     'parent_pays',   'active');

-- slug rules
do $$ begin
  begin
    insert into public.school_brands (school_id, slug, display_name)
    values ('00000000-0000-0000-0000-0000000000b1', 'dashboard', 'x');
    raise exception 'reserved slug "dashboard" was accepted';
  exception when check_violation then null; end;
  begin
    insert into public.school_brands (school_id, slug, display_name)
    values ('00000000-0000-0000-0000-0000000000b1', 'ab', 'x');
    raise exception 'two-letter slug was accepted';
  exception when check_violation then null; end;
  begin
    insert into public.school_brands (school_id, slug, display_name)
    values ('00000000-0000-0000-0000-0000000000b1', 'VIP', 'x');
    raise exception 'uppercase slug was accepted';
  exception when check_violation then null; end;
  begin
    insert into public.school_brands (school_id, slug, display_name, intro_talk_url)
    values ('00000000-0000-0000-0000-0000000000b1', 'vip-intl', 'x', 'http://insecure');
    raise exception 'non-https intro_talk_url was accepted';
  exception when check_violation then null; end;
end $$;

insert into public.school_brands (school_id, slug, display_name, coordinator_phone, intro_talk_url) values
  ('00000000-0000-0000-0000-0000000000b1', 'vip-intl',      'VIP International', '+91 90000 00001', 'https://vip.example/intro'),
  ('00000000-0000-0000-0000-0000000000b2', 'green-valley',  'Green Valley',      '+91 90000 00002', null),
  ('00000000-0000-0000-0000-0000000000b3', 'closed-school', 'Closed School',     '',                null);

update public.schools set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000b3';

do $$ begin
  assert (select not is_active from public.school_brands where slug = 'closed-school'),
    'suspending a school did not mark its brand inactive';
end $$;

-- ─── signup → membership ───────────────────────────────────────────────────
--   M1 joins via "VIP-INTL" (mixed case)  → approved (parent_pays)
--   M2 joins via "green-valley"           → pending  (school_covers)
--   P0 joins via "nope"                   → plain parent
--   P3 joins via "closed-school"          → plain parent (suspended)

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c1', 'm1@test', '{"school_slug":"VIP-INTL","source":"forged"}'),
  ('00000000-0000-0000-0000-0000000000c2', 'm2@test', '{"school_slug":"green-valley"}'),
  ('00000000-0000-0000-0000-0000000000c0', 'p0@test', '{"school_slug":"nope"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'p3@test', '{"school_slug":"closed-school"}');

do $$ begin
  assert (select status from public.school_memberships
           where profile_id = '00000000-0000-0000-0000-0000000000c1') = 'approved',
    'parent_pays member should be approved';
  assert (select school_id from public.school_memberships
           where profile_id = '00000000-0000-0000-0000-0000000000c1') = '00000000-0000-0000-0000-0000000000b1',
    'M1 should belong to S1';
  assert (select status from public.school_memberships
           where profile_id = '00000000-0000-0000-0000-0000000000c2') = 'pending',
    'school_covers member should be pending';
  assert not exists (select 1 from public.school_memberships
                      where profile_id in ('00000000-0000-0000-0000-0000000000c0',
                                           '00000000-0000-0000-0000-0000000000c3')),
    'unknown or suspended slug must not create a membership';
  assert exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000000c0'),
    'unknown slug must still create a plain parent';
  assert (select source from public.leads
           where profile_id = '00000000-0000-0000-0000-0000000000c1') = 'school:vip-intl',
    'member lead source must come from the verified slug';
end $$;

-- ─── anon sees active brands only ──────────────────────────────────────────
select set_config('request.jwt.claims', '{"role":"anon"}', false);
set role anon;
do $$ begin
  assert (select count(*) from public.school_brands) = 2,
    'anon should see exactly the 2 active brands';
  assert not exists (select 1 from public.school_brands where slug = 'closed-school'),
    'anon must not see a suspended school';
  assert not exists (select 1 from public.school_memberships),
    'anon must not see memberships';
end $$;
reset role;

-- ─── a school cannot escalate itself ──────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  assert public.is_school(), 'active school should be a school';

  begin
    update public.schools set parent_payment = 'school_covers'
     where id = '00000000-0000-0000-0000-0000000000b1';
    raise exception 'school changed its own parent_payment';
  exception when insufficient_privilege then null; end;

  begin
    update public.schools set status = 'suspended'
     where id = '00000000-0000-0000-0000-0000000000b1';
    raise exception 'school changed its own status';
  exception when insufficient_privilege then null; end;

  begin
    update public.school_brands set slug = 'vip-new'
     where school_id = '00000000-0000-0000-0000-0000000000b1';
    raise exception 'school changed its own slug';
  exception when insufficient_privilege then null; end;

  update public.school_brands set display_name = 'VIP 2'
   where school_id = '00000000-0000-0000-0000-0000000000b1';
  assert (select display_name from public.school_brands
           where school_id = '00000000-0000-0000-0000-0000000000b1') = 'VIP 2',
    'school should edit its own display name';

  begin
    perform public.decide_membership('00000000-0000-0000-0000-0000000000c2', 'approved');
    raise exception 'school decided another school''s member';
  exception when insufficient_privilege then null; end;

  assert (select count(*) from public.school_memberships) = 1,
    'school should see only its own members';

  -- direct updates are closed: no UPDATE policy on memberships
  update public.school_memberships set school_id = '00000000-0000-0000-0000-0000000000b1'
   where profile_id = '00000000-0000-0000-0000-0000000000c2';
  assert (select count(*) from public.school_memberships) = 1,
    'school took over another school''s member by direct update';

  begin
    perform public.school_for_child('00000000-0000-0000-0000-000000000000');
    raise exception 'school_for_child is callable by clients';
  exception when insufficient_privilege then null; end;

  assert (select count(*) from public.my_school_members()) = 1,
    'my_school_members should list M1';
end $$;
reset role;

-- ─── brand snapshot on an assessment (M1, parent_pays → pays) ──────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', false);
set role authenticated;
insert into public.children (id, profile_id, name, dob)
values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Anu', '2025-01-01');
reset role;

insert into public.payments (profile_id, child_id, razorpay_order_id, amount_paise, status)
values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1', 'order_1', 100, 'paid');

set role authenticated;
insert into public.assessments (id, child_id, start_stage, school_id, brand)
values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d1', 's5',
        '00000000-0000-0000-0000-0000000000b2', '{"display_name":"forged"}');
reset role;

do $$
declare a record;
begin
  select school_id, brand into a from public.assessments where id = '00000000-0000-0000-0000-0000000000e1';
  assert a.school_id = '00000000-0000-0000-0000-0000000000b1', 'school_id must be stamped from M1''s school, not the client';
  assert a.brand ->> 'display_name' = 'VIP 2', 'brand snapshot must hold the current display name';
  assert a.brand ->> 'coordinator_phone' = '+91 90000 00001', 'brand snapshot must hold the coordinator phone';
  assert a.brand ->> 'intro_talk_url' = 'https://vip.example/intro', 'brand snapshot must hold the intro url';
end $$;

update public.school_brands set display_name = 'VIP 3', logo_path = 'x/logo-9.png'
 where school_id = '00000000-0000-0000-0000-0000000000b1';

set role authenticated;
update public.assessments set brand = null, school_id = null
 where id = '00000000-0000-0000-0000-0000000000e1';
reset role;

do $$ begin
  assert (select brand ->> 'display_name' from public.assessments
           where id = '00000000-0000-0000-0000-0000000000e1') = 'VIP 2',
    'snapshot must survive brand edits and client updates';
  assert (select school_id from public.assessments
           where id = '00000000-0000-0000-0000-0000000000e1') = '00000000-0000-0000-0000-0000000000b1',
    'client must not clear school_id';
end $$;

-- ─── payment gate for school_covers (M2 pending → approved) ────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated"}', false);
set role authenticated;
insert into public.children (id, profile_id, name, dob)
values ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Ravi', '2025-01-01');
do $$ begin
  begin
    insert into public.assessments (child_id, start_stage)
    values ('00000000-0000-0000-0000-0000000000d2', 's5');
    raise exception 'pending member got a free assessment';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', false);
set role authenticated;
select public.decide_membership('00000000-0000-0000-0000-0000000000c2', 'approved');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated"}', false);
set role authenticated;
insert into public.assessments (id, child_id, start_stage)
values ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000d2', 's5');
reset role;

do $$ begin
  assert (select school_id from public.assessments where id = '00000000-0000-0000-0000-0000000000e2')
           = '00000000-0000-0000-0000-0000000000b2', 'covered assessment should be stamped to S2';
  assert (select decided_by from public.school_memberships
           where profile_id = '00000000-0000-0000-0000-0000000000c2') = '00000000-0000-0000-0000-0000000000b2',
    'decide_membership should record who decided';
end $$;

-- ─── suspension ────────────────────────────────────────────────────────────
update public.schools set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000b2';

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  assert not public.is_school(), 'suspended school must not pass is_school()';
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  begin
    insert into public.assessments (child_id, start_stage)
    values ('00000000-0000-0000-0000-0000000000d2', 's5');
    raise exception 'member of a suspended school still got cover';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

do $$ begin
  assert (select brand ->> 'display_name' from public.assessments
           where id = '00000000-0000-0000-0000-0000000000e2') = 'Green Valley',
    'suspension must not change an existing report''s brand';
end $$;

-- ─── removed member gets no brand on new assessments ───────────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', false);
set role authenticated;
select public.decide_membership('00000000-0000-0000-0000-0000000000c1', 'removed');
reset role;

insert into public.payments (profile_id, child_id, razorpay_order_id, amount_paise, status)
values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1', 'order_2', 100, 'paid');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', false);
set role authenticated;
insert into public.assessments (id, child_id, start_stage)
values ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000d1', 's5');
reset role;

do $$ begin
  assert (select school_id is null and brand is null from public.assessments
           where id = '00000000-0000-0000-0000-0000000000e3'),
    'removed member''s new assessment must be unbranded';
end $$;

-- ─── a school can restore a removed parent (the portal's Restore button) ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', false);
set role authenticated;
select public.decide_membership('00000000-0000-0000-0000-0000000000c1', 'approved');
reset role;
do $$ begin
  assert (select status from public.school_memberships
           where profile_id = '00000000-0000-0000-0000-0000000000c1') = 'approved',
    'a removed parent must be restorable by their school';
end $$;

-- ─── logo storage ──────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', false);
set role authenticated;
insert into storage.objects (bucket_id, name)
values ('school-logos', '00000000-0000-0000-0000-0000000000b1/logo-1.png');
do $$ begin
  begin
    insert into storage.objects (bucket_id, name)
    values ('school-logos', '00000000-0000-0000-0000-0000000000b3/logo-1.png');
    raise exception 'school wrote into another school''s folder';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  begin
    insert into storage.objects (bucket_id, name)
    values ('school-logos', '00000000-0000-0000-0000-0000000000c1/logo-1.png');
    raise exception 'a parent uploaded a school logo';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', false);
set role authenticated;
-- admin can change a slug and upload for any school
update public.school_brands set slug = 'vip-new' where school_id = '00000000-0000-0000-0000-0000000000b1';
insert into storage.objects (bucket_id, name)
values ('school-logos', '00000000-0000-0000-0000-0000000000b2/logo-5.png');
reset role;

do $$ begin
  assert exists (select 1 from public.school_brands where slug = 'vip-new'), 'admin should change a slug';
end $$;

-- ─── admin actions run as an authenticated admin, through RLS (review C1) ──
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', false);
set role authenticated;
update public.schools set parent_payment = 'school_covers' where id = '00000000-0000-0000-0000-0000000000b1';
update public.schools set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000b2';
reset role;
do $$ begin
  assert (select parent_payment from public.schools where id = '00000000-0000-0000-0000-0000000000b1') = 'school_covers',
    'an admin must be able to change a school''s payment mode';
  assert (select status from public.schools where id = '00000000-0000-0000-0000-0000000000b2') = 'suspended',
    'an admin must be able to suspend a school';
  assert not (select is_active from public.school_brands where school_id = '00000000-0000-0000-0000-0000000000b2'),
    'suspending must turn the school''s link off';
end $$;
