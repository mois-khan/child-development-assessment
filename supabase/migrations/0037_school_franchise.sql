-- ═══════════════════════════════════════════════════════════════════════════
-- School franchise: white-labelled schools, their parents, branded reports
--
-- THE SHAPE  (docs/superpowers/specs/2026-12-10-school-franchise-portal-design.md)
--
--   profiles ──1:1── schools ──1:1── school_brands        public face, non-PII
--      │                │
--      │                └──1:N── school_memberships ──N:1── profiles (parents)
--      │
--      └──1:N── children ──1:N── assessments.school_id + .brand (snapshot)
--
--   * school_brands is split from schools so anyone (anon on the landing
--     page, share-link viewers) can read it without exposing the school's
--     private contact/address columns. RLS is per row, not per column.
--   * A parent belongs to at most one school (school_memberships PK). The
--     school link (school.<domain>/<slug>) passes `school_slug` in signup
--     metadata; handle_new_user() turns it into a membership whose STATUS
--     the server decides from the school's parent_payment — the client can
--     choose a school, never a privilege (see 0017 for why that matters).
--   * Each assessment is stamped at insert with the school it belongs to and
--     a snapshot of that school's brand. Reports render the snapshot, so a
--     later logo change, suspension or membership change never alters a
--     report already issued (AGENTS.md §2.6).
--   * Suspending a school (schools.status) locks the school out (is_school()
--     is now active-only), hides its public page, and turns its parents
--     into plain parents for NEW assessments. Old reports keep their brand.
-- ═══════════════════════════════════════════════════════════════════════════


-- ─── helpers ────────────────────────────────────────────────────────────────

-- "Is the caller an admin who may manage schools?" — the one predicate every
-- policy and guard below uses for the admin path.
create or replace function public.is_school_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin() and public.has_page_access('schools');
$$;

-- Trusted server contexts: migrations (postgres / supabase_admin) and the
-- service-role API used by app/api/admin/*.
create or replace function public.is_trusted_role()
returns boolean
language sql
stable
as $$
  select current_user in ('postgres', 'supabase_admin', 'service_role');
$$;

-- One list of slugs that would collide with a route or file on the school
-- host. lib/branding.ts RESERVED_SLUGS must match (tests/branding.test.ts).
create or replace function public.is_reserved_school_slug(p_slug text)
returns boolean
language sql
immutable
as $$
  select p_slug = any (array[
    'admin','api','auth','join','login','logout','school','school-portal',
    'schools','s','report','share','settings','dashboard','children',
    'assessment','parent','profile','start','assets','static','_next',
    'public','www','app','favicon-ico','robots-txt','sitemap-xml',
    'manifest','sw','icons','images'
  ]);
$$;


-- ─── schools: status, payment mode, invite tracking ───────────────────────

alter table public.schools
  add column if not exists status text not null default 'active'
    check (status in ('active', 'suspended')),
  add column if not exists parent_payment text not null default 'parent_pays'
    check (parent_payment in ('parent_pays', 'school_covers')),
  add column if not exists invited_at timestamptz,
  add column if not exists invited_by uuid references auth.users (id) on delete set null;

comment on column public.schools.parent_payment is
  'parent_pays: the school''s parents pay per assessment like any parent. '
  'school_covers: parents the school has approved assess without paying.';

-- schools_self_update (0007) has no column limit. A school may edit its own
-- contact details, never its status, payment mode or invite record.
create or replace function public.guard_school_admin_columns()
returns trigger
language plpgsql
as $$
begin
  if (new.status         is distinct from old.status
      or new.parent_payment is distinct from old.parent_payment
      or new.invited_at     is distinct from old.invited_at
      or new.invited_by     is distinct from old.invited_by)
     and not (public.is_school_admin() or public.is_trusted_role()) then
    raise exception 'Only an admin can change a school''s status or payment mode'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists schools_guard_admin_columns on public.schools;
create trigger schools_guard_admin_columns
  before update on public.schools
  for each row execute function public.guard_school_admin_columns();

-- A suspended school is not a school for any privilege check.
create or replace function public.is_school()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.schools
                  where id = auth.uid() and status = 'active');
$$;


-- ─── school_brands: the public face ───────────────────────────────────────

create table public.school_brands (
  school_id          uuid primary key references public.schools (id) on delete cascade,
  slug               text not null,
  -- Mirror of schools.status = 'active', kept by trigger, so the public read
  -- policy needs no subquery into schools (whose RLS hides it from anon).
  is_active          boolean not null default true,
  display_name       text not null,
  logo_path          text,            -- object path in bucket 'school-logos'
  coordinator_name   text not null default '',
  coordinator_phone  text not null default '',
  intro_talk_url     text,            -- report QR target; null → no QR
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint school_brands_slug_format
    check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  constraint school_brands_slug_not_reserved
    check (not public.is_reserved_school_slug(slug)),
  constraint school_brands_display_name_present
    check (length(btrim(display_name)) > 0),
  constraint school_brands_intro_url_https
    check (intro_talk_url is null or intro_talk_url ~ '^https://')
);

create unique index school_brands_slug_key on public.school_brands (slug);

create trigger school_brands_touch before update on public.school_brands
  for each row execute function public.touch_updated_at();

-- Slugs are printed on flyers and shared as links: only an admin changes one.
-- is_active and school_id follow schools, never the school's own edits.
create or replace function public.guard_school_brand_columns()
returns trigger
language plpgsql
as $$
begin
  if (new.slug      is distinct from old.slug
      or new.is_active is distinct from old.is_active
      or new.school_id is distinct from old.school_id)
     and not (public.is_school_admin() or public.is_trusted_role()) then
    raise exception 'Only an admin can change a school''s link or status'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger school_brands_guard_columns
  before update on public.school_brands
  for each row execute function public.guard_school_brand_columns();

-- schools.status → school_brands.is_active. SECURITY DEFINER so the guard
-- above sees the trusted owner, whoever suspended the school.
create or replace function public.sync_school_brand_active()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.school_brands
     set is_active = (new.status = 'active')
   where school_id = new.id;
  return new;
end;
$$;

create trigger schools_sync_brand_active
  after update of status on public.schools
  for each row execute function public.sync_school_brand_active();

alter table public.school_brands enable row level security;

create policy school_brands_read on public.school_brands
  for select using (is_active or school_id = auth.uid() or public.is_school_admin());
create policy school_brands_self_update on public.school_brands
  for update using (school_id = auth.uid() and public.is_school())
  with check (school_id = auth.uid());
create policy school_brands_admin_insert on public.school_brands
  for insert with check (public.is_school_admin());
create policy school_brands_admin_update on public.school_brands
  for update using (public.is_school_admin()) with check (public.is_school_admin());
create policy school_brands_admin_delete on public.school_brands
  for delete using (public.is_school_admin());


-- ─── school_memberships: a parent belongs to at most one school ───────────

create table public.school_memberships (
  profile_id  uuid primary key references public.profiles (id) on delete cascade,
  school_id   uuid not null references public.schools (id) on delete cascade,
  status      text not null check (status in ('pending', 'approved', 'removed')),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  decided_by  uuid references auth.users (id) on delete set null
);

create index school_memberships_by_school
  on public.school_memberships (school_id, status, created_at desc);

alter table public.school_memberships enable row level security;

-- Read only. Rows are written by handle_new_user() and decide_membership(),
-- both SECURITY DEFINER; there is no client INSERT/UPDATE/DELETE policy, so
-- nobody can point a membership at a different parent or school.
create policy school_memberships_read on public.school_memberships
  for select using (
    profile_id = auth.uid() or school_id = auth.uid() or public.is_school_admin()
  );

create or replace function public.decide_membership(p_profile_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_status not in ('approved', 'removed') then
    raise exception 'status must be approved or removed' using errcode = '22023';
  end if;

  update public.school_memberships m
     set status = p_status, decided_at = now(), decided_by = auth.uid()
   where m.profile_id = p_profile_id
     and ((m.school_id = auth.uid() and public.is_school())
          or public.is_school_admin());

  if not found then
    raise exception 'Not a member of your school' using errcode = '42501';
  end if;
end;
$$;

-- The school's parents, with the contact details a school needs to follow
-- up. Parents' profiles are not readable by the school, so this is the one
-- door, and it only ever opens onto the caller's own members.
create or replace function public.my_school_members()
returns table (
  profile_id             uuid,
  full_name              text,
  email                  text,
  phone                  text,
  status                 text,
  joined_at              timestamptz,
  children_count         bigint,
  completed_assessments  bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select m.profile_id, p.full_name, p.email, p.phone, m.status, m.created_at,
         (select count(*) from public.children c where c.profile_id = m.profile_id),
         (select count(*)
            from public.assessments a
            join public.children c on c.id = a.child_id
           where c.profile_id = m.profile_id and a.status = 'complete')
    from public.school_memberships m
    join public.profiles p on p.id = m.profile_id
   where m.school_id = auth.uid()
     and public.is_school()
   order by m.created_at desc;
$$;


-- ─── which school does a child belong to? ─────────────────────────────────

create or replace function public.school_for_child(p_child_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  with owner as (
    select c.profile_id from public.children c where c.id = p_child_id
  )
  select coalesce(
    -- 1. the child is a school's own student
    (select s.id
       from owner o
       join public.schools s on s.id = o.profile_id
      where s.status = 'active'),
    -- 2. the child's parent is a pending/approved member of an active school
    (select m.school_id
       from owner o
       join public.school_memberships m on m.profile_id = o.profile_id
       join public.schools s on s.id = m.school_id
      where m.status in ('pending', 'approved')
        and s.status = 'active')
  );
$$;


-- ─── assessments: stamped school + brand snapshot ─────────────────────────

alter table public.assessments
  add column if not exists school_id uuid references public.schools (id) on delete set null,
  add column if not exists brand jsonb;

comment on column public.assessments.brand is
  'Snapshot of school_brands at creation: {display_name, logo_path, '
  'coordinator_name, coordinator_phone, intro_talk_url}. Null = KDSP report. '
  'Set by trigger only; never changes after insert.';

create index if not exists assessments_by_school
  on public.assessments (school_id) where school_id is not null;

create or replace function public.brand_snapshot(p_school_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'display_name',      b.display_name,
           'logo_path',         b.logo_path,
           'coordinator_name',  b.coordinator_name,
           'coordinator_phone', b.coordinator_phone,
           'intro_talk_url',    b.intro_talk_url)
    from public.school_brands b
   where b.school_id = p_school_id;
$$;

create or replace function public.stamp_assessment_school()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.school_id := public.school_for_child(new.child_id);
    new.brand     := public.brand_snapshot(new.school_id);
  else
    -- assessments_update (0026) has no column limit: pin both columns.
    new.school_id := old.school_id;
    new.brand     := old.brand;
  end if;
  return new;
end;
$$;

create trigger assessments_stamp_school
  before insert or update on public.assessments
  for each row execute function public.stamp_assessment_school();


-- ─── signup: a school link creates a membership ───────────────────────────
-- 0017's body, unchanged, plus the membership block. The slug only chooses
-- WHICH school; whether the parent is covered is the school's setting.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug   text;
  v_school uuid;
  v_mode   text;
begin
  insert into public.profiles (id, full_name, phone, email)
  values (new.id,
          coalesce(new.raw_user_meta_data ->> 'full_name', ''),
          coalesce(new.raw_user_meta_data ->> 'phone', ''),
          coalesce(new.email, ''))
  on conflict (id) do nothing;

  insert into public.leads (profile_id, status, source)
  values (new.id,
          'new',
          coalesce(nullif(new.raw_user_meta_data ->> 'source', ''), 'signup'))
  on conflict (profile_id) do nothing;

  v_slug := lower(btrim(coalesce(new.raw_user_meta_data ->> 'school_slug', '')));
  if v_slug <> '' then
    select b.school_id, s.parent_payment
      into v_school, v_mode
      from public.school_brands b
      join public.schools s on s.id = b.school_id
     where b.slug = v_slug and s.status = 'active';

    if v_school is not null then
      insert into public.school_memberships (profile_id, school_id, status)
      values (new.id, v_school,
              case v_mode when 'parent_pays' then 'approved' else 'pending' end)
      on conflict (profile_id) do nothing;

      -- Verified source, overriding whatever the client put in metadata.
      update public.leads set source = 'school:' || v_slug where profile_id = new.id;
    end if;
  end if;

  return new;
end;
$$;


-- ─── payment gate: 0030 + active-school checks + covered members ──────────

create or replace function public.enforce_assessment_payment_gate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- 1. Admins always bypass payment gate
  if public.is_admin() then
    return new;
  end if;

  -- 2. Active school accounts assess their own students without payment
  --    (is_school() is active-only as of 0037)
  if public.is_school() then
    return new;
  end if;

  -- 2a. The child is owned by an active school
  if exists (select 1
               from public.children c
               join public.schools s on s.id = c.profile_id
              where c.id = new.child_id and s.status = 'active') then
    return new;
  end if;

  -- 2b. Approved member of an active school that covers its parents
  if exists (select 1
               from public.children c
               join public.school_memberships m on m.profile_id = c.profile_id
               join public.schools s on s.id = m.school_id
              where c.id = new.child_id
                and m.status = 'approved'
                and s.parent_payment = 'school_covers'
                and s.status = 'active') then
    return new;
  end if;

  -- 3. Everyone else: must have an unconsumed paid payment
  if (
    select count(*) from public.payments p
    where p.child_id = new.child_id and p.status = 'paid'
  ) <= (
    select count(*) from public.assessments a2
    where a2.child_id = new.child_id
  ) then
    raise exception 'No unconsumed paid payment for this child'
      using errcode = '42501';
  end if;

  return new;
end;
$$;


-- ─── logo storage ──────────────────────────────────────────────────────────
-- Public read (logos print on reports and share links). Insert only, into
-- the school's own folder; every upload is a new object name
-- (<school_id>/logo-<epoch>.<ext>) and there is no update/delete policy, so
-- a logo a report snapshotted can never be overwritten or removed.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('school-logos', 'school-logos', true, 1048576,
        array['image/svg+xml', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy school_logos_read on storage.objects
  for select using (bucket_id = 'school-logos');
create policy school_logos_insert on storage.objects
  for insert with check (
    bucket_id = 'school-logos'
    and (((storage.foldername(name))[1] = auth.uid()::text and public.is_school())
         or public.is_school_admin())
  );


-- ─── internal functions are not client endpoints ──────────────────────────

revoke execute on function public.school_for_child(uuid)              from public, anon, authenticated;
revoke execute on function public.brand_snapshot(uuid)                from public, anon, authenticated;
revoke execute on function public.stamp_assessment_school()           from public, anon, authenticated;
revoke execute on function public.sync_school_brand_active()          from public, anon, authenticated;
revoke execute on function public.decide_membership(uuid, text)       from public, anon;
revoke execute on function public.my_school_members()                 from public, anon;
grant  execute on function public.decide_membership(uuid, text)       to authenticated;
grant  execute on function public.my_school_members()                 to authenticated;


-- ─── backfill ──────────────────────────────────────────────────────────────

-- A brand for every existing school. Slug from the name; too short, reserved
-- or non-ASCII names fall back to school-<id prefix>; duplicates get -2, -3…
do $$
declare
  r      record;
  v_base text;
  v_slug text;
  v_n    int;
begin
  for r in
    select s.id, s.school_name, s.contact_name, s.contact_phone, s.status
      from public.schools s
     where not exists (select 1 from public.school_brands b where b.school_id = s.id)
     order by s.created_at
  loop
    v_base := btrim(left(btrim(regexp_replace(lower(r.school_name), '[^a-z0-9]+', '-', 'g'), '-'), 36), '-');
    if v_base !~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$' or public.is_reserved_school_slug(v_base) then
      v_base := 'school-' || left(r.id::text, 8);
    end if;
    v_slug := v_base;
    v_n := 1;
    while exists (select 1 from public.school_brands where slug = v_slug) loop
      v_n := v_n + 1;
      v_slug := v_base || '-' || v_n;
    end loop;

    insert into public.school_brands
      (school_id, slug, is_active, display_name, coordinator_name, coordinator_phone)
    values
      (r.id, v_slug, r.status = 'active',
       coalesce(nullif(btrim(r.school_name), ''), 'School'),
       r.contact_name, r.contact_phone);
  end loop;
end $$;

-- Existing assessments of school-owned students. No memberships exist yet,
-- so nothing else to fill. The stamp trigger would pin old values on
-- update, so it is bypassed for this one statement.
alter table public.assessments disable trigger assessments_stamp_school;
update public.assessments a
   set school_id = c.profile_id,
       brand     = public.brand_snapshot(c.profile_id)
  from public.children c
  join public.schools s on s.id = c.profile_id
 where c.id = a.child_id
   and a.school_id is null;
alter table public.assessments enable trigger assessments_stamp_school;
