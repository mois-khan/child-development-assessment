-- ═══════════════════════════════════════════════════════════════════════════
-- 0040 — client review of 11 Dec
--
--  1. children.reference: free-text "Reference" printed on page 1 of the report.
--  2. A school can read the assessments stamped with its id (the parents'
--     reports it covered or branded), together with the child and answers the
--     report needs. Nothing else of a parent's data opens up: profiles stay
--     private, and a suspended school sees nothing.
--  3. report_contact(): the parent's (or, for a school-owned child, the
--     guardian's) mobile and email for page 1, readable by the owner, an admin
--     and the school that owns the assessment.
--  4. The parent guide's legend gains the "Excellent" line (above 140%), only
--     where the stored legend is still the shipped default.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. Reference ──────────────────────────────────────────────────────────
alter table public.children add column if not exists reference text;
comment on column public.children.reference is
  'Optional free-text reference entered when the child is created (for example an admission number or referrer); printed on page 1 of the report.';

-- ─── 2. School read access ─────────────────────────────────────────────────
-- Helpers are security definer so the policies below never re-enter each
-- other's RLS (assessments_read already looks at children).
create or replace function public.school_owns_assessment(p_assessment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_school()
     and exists (select 1 from public.assessments a
                  where a.id = p_assessment_id and a.school_id = auth.uid());
$$;

create or replace function public.school_owns_child(p_child_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_school()
     and exists (select 1 from public.assessments a
                  where a.child_id = p_child_id and a.school_id = auth.uid());
$$;

grant execute on function public.school_owns_assessment(uuid) to authenticated;
grant execute on function public.school_owns_child(uuid)      to authenticated;

create policy assessments_school_read on public.assessments
  for select using (public.school_owns_assessment(id));

create policy children_school_read on public.children
  for select using (public.school_owns_child(id));

create policy responses_school_read on public.responses
  for select using (public.school_owns_assessment(assessment_id));

-- ─── 3. Contact details for page 1 ─────────────────────────────────────────
create or replace function public.report_contact(p_assessment_id uuid)
returns table (account_type text, phone text, email text)
language sql
stable
security definer
set search_path = public
as $$
  select p.account_type, p.phone, p.email
    from public.assessments a
    join public.children c on c.id = a.child_id
    join public.profiles p on p.id = c.profile_id
   where a.id = p_assessment_id
     and (   c.profile_id = auth.uid()
          or (public.is_admin() and public.has_page_access('assessments'))
          or public.school_owns_assessment(a.id));
$$;

revoke execute on function public.report_contact(uuid) from public, anon;
grant  execute on function public.report_contact(uuid) to authenticated;

-- ─── 4. Legend ─────────────────────────────────────────────────────────────
update public.cms_blocks
   set content = E'Excellent|above 140%\n' || content
 where id = 'report_guide_legend'
   and content not like 'Excellent|%'
   and content like E'A++|120-140%%';
