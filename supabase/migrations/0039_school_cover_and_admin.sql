-- ═══════════════════════════════════════════════════════════════════════════
-- 0039 — fixes from the franchise portal's final review
--
--  C1  Admins could not update public.schools at all (0007/0009 give admins
--      insert only), so Suspend and the payment-mode switch matched 0 rows.
--  C2  "Is this child's next assessment free?" now has one answer, owned by
--      the database: assessment_cover() is used by the insert gate and, via
--      assessment_access(), by the pay page.
--  I5  An assessment the gate let through for free is marked
--      covered_by_school and never counts against paid credits, so a parent
--      whose cover ends pays once per assessment, not N+1 times.
--  I6  Switching a school to school_covers moves parents who were approved
--      automatically (decided_by is null) back to pending: the school pays
--      only for parents it approved.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── C1 ────────────────────────────────────────────────────────────────────
create policy schools_admin_update on public.schools
  for update using (public.is_school_admin()) with check (public.is_school_admin());

-- ─── I5: the cover flag ────────────────────────────────────────────────────
alter table public.assessments
  add column if not exists covered_by_school boolean not null default false;

comment on column public.assessments.covered_by_school is
  'Set by the payment gate when the assessment was free (admin, school, school-owned child, or approved member of a covering school). Never counts against paid credits. Pinned on update.';

-- assessments_update (0026) has no column limit: pin the flag so a parent
-- cannot clear it to turn a covered assessment into "unpaid" and back.
create or replace function public.pin_assessment_cover()
returns trigger
language plpgsql
as $$
begin
  new.covered_by_school := old.covered_by_school;
  return new;
end;
$$;

create trigger assessments_pin_cover
  before update on public.assessments
  for each row execute function public.pin_assessment_cover();

-- ─── C2: one answer for "is it free?" ──────────────────────────────────────
create or replace function public.assessment_cover(p_child_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
      or public.is_school()
      or exists (select 1
                   from public.children c
                   join public.schools s on s.id = c.profile_id
                  where c.id = p_child_id and s.status = 'active')
      or exists (select 1
                   from public.children c
                   join public.school_memberships m on m.profile_id = c.profile_id
                   join public.schools s on s.id = m.school_id
                  where c.id = p_child_id
                    and m.status = 'approved'
                    and s.parent_payment = 'school_covers'
                    and s.status = 'active');
$$;

-- Paid payments not yet used by an uncovered assessment.
create or replace function public.unused_paid_credits(p_child_id uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select (select count(*) from public.payments p
           where p.child_id = p_child_id and p.status = 'paid')
       - (select count(*) from public.assessments a
           where a.child_id = p_child_id and not a.covered_by_school);
$$;

create or replace function public.enforce_assessment_payment_gate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.assessment_cover(new.child_id) then
    new.covered_by_school := true;
    return new;
  end if;

  new.covered_by_school := false;
  if public.unused_paid_credits(new.child_id) <= 0 then
    raise exception 'No unconsumed paid payment for this child'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- For the pay page: 'covered' | 'credit' | 'pay'. Only the child's owner
-- (or an admin) may ask — it is security definer and would otherwise leak
-- whether any child id exists.
create or replace function public.assessment_access(p_child_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.is_admin()
          or exists (select 1 from public.children c
                      where c.id = p_child_id and c.profile_id = auth.uid())) then
    raise exception 'Not your child' using errcode = '42501';
  end if;
  if public.assessment_cover(p_child_id) then return 'covered'; end if;
  if public.unused_paid_credits(p_child_id) > 0 then return 'credit'; end if;
  return 'pay';
end;
$$;

revoke execute on function public.assessment_cover(uuid)    from public, anon, authenticated;
revoke execute on function public.unused_paid_credits(uuid) from public, anon, authenticated;
revoke execute on function public.assessment_access(uuid)   from public, anon;
grant  execute on function public.assessment_access(uuid)   to authenticated;

-- ─── I6 ────────────────────────────────────────────────────────────────────
create or replace function public.repend_on_school_covers()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.parent_payment = 'school_covers' and old.parent_payment is distinct from 'school_covers' then
    update public.school_memberships
       set status = 'pending', decided_at = null
     where school_id = new.id
       and status = 'approved'
       and decided_by is null;
  end if;
  return new;
end;
$$;
revoke execute on function public.repend_on_school_covers() from public, anon, authenticated;

create trigger schools_repend_on_covers
  after update of parent_payment on public.schools
  for each row execute function public.repend_on_school_covers();
