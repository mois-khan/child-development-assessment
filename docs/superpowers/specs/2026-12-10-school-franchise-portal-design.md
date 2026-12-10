# School Franchise Portal — Design

Date: 10 Dec 2026 · Source: "School Franchise Portal Update" meeting (9 Dec 2026)

## 1. Intent

Kaushalya sells the Genius Kid Program to other schools as a franchise. A
franchise school must be able to run the program **as its own**: its staff
sign in, its parents sign up, and every screen and every report shows the
school's name and logo — never KDSP or Kaushalya Global.

The client asked for "login only" for now (no CMS, no custom domains). The
design keeps that scope but is shaped so custom domains or per-school
subdomains can be added later without a data migration.

## 2. Goals, non-goals, anti-goals

**Goals**
1. Admin onboards a school (name, slug, coordinator, payment mode); the
   school gets its credentials by email.
2. School staff sign in on the school subdomain and manage their branding:
   logo, display name, admissions coordinator name + phone, intro-talk link.
3. Each school has a public link `school.<domain>/<slug>` where its parents
   sign up / sign in and see the school's branding.
4. Schools can assess their own students (exists today) **and** their
   parents can assess their own children.
5. The report for any child that belongs to a school (directly, or through a
   parent of that school) is white-labelled:
   - Page 1: school logo replaces the KECCTR/KDSP logo; "Kids program" label
     removed; title reads ECCTR (Early Childhood Competency Tracking Report).
   - Page 2, point 5: "…in the age-appropriate class at any branch of
     **{school}** by contacting the admissions coordinator (**{phone}**)…"
   - Last page: paragraph 2 under Recommendation replaced with the
     enhancement / IQ / all-round-growth text, school name, coordinator
     number and a QR code to the intro talk.
6. A school decides whether its parents pay for assessments themselves or the
   school covers them.

**Non-goals (this round)**
- Per-school subdomains, custom domains, school CMS / landing-page builder.
- Moving an existing KDSP parent into a school after signup.
- A school seeing its parents' children's reports (see §8 open question).
- A public "franchise program" marketing page.

**Anti-goals (would be a failure even if it works)**
- Any KDSP / Kaushalya Global mark visible to a school or its parents.
- A parent getting free assessments by signing up through a school link they
  were not meant to use.
- Old reports changing branding when a school edits its logo or a parent
  changes school (report immutability, AGENTS.md §2.6).
- Weakening RLS on any PII table.

## 3. Constraints

- Next.js 15 App Router + Supabase. Single Vercel deployment serves both the
  main domain and `school.<domain>`.
- `handle_new_user()` must not grant privilege from client metadata (0017).
- Migrations append-only; next number is **0037**.
- Report stays 6 A4 pages. Report text stays in CMS (`getCmsText`).
- Existing SendGrid helper (`lib/email/send.ts`) for credential emails.

## 4. Approaches considered

| | Approach | Trade-off | Verdict |
|-|-|-|-|
| A | One school subdomain, a path per school (`school.<domain>/<slug>`) | One DNS record + one Vercel domain; all schools share the host | **Picked** — matches the meeting decision and "login only" scope |
| B | Subdomain per school (`<slug>.<domain>`) | Wildcard DNS, wildcard Vercel domain, host routing; more setup and failure modes | Later; A's `slug` makes it a routing-only change |
| C | School code typed in on the main site | Parent sees KDSP before the school | Dropped — breaks white-label |

Within A, two choices about where branding is resolved:

- **Live lookup** (report asks "who owns this child now?") — simple, but old
  reports change when a logo or membership changes.
- **Stamped on the assessment** (`assessments.school_id` set once at
  creation) — **picked**: reports are immutable, the share page needs only a
  public join, and it costs one trigger.

## 5. Data model (migration `0037_school_franchise.sql`)

```
profiles ──1:1── schools ──1:1── school_brands   (public, non-PII)
   │                │
   │                └──1:N── school_memberships ──N:1── profiles (parents)
   │
   └──1:N── children ──1:N── assessments.school_id  (stamped at insert)
```

### 5.1 `schools` — extended (private: admin + the school itself)

```sql
alter table public.schools
  add column if not exists status text not null default 'active'
    check (status in ('active', 'suspended')),
  add column if not exists parent_payment text not null default 'parent_pays'
    check (parent_payment in ('parent_pays', 'school_covers')),
  add column if not exists invited_at timestamptz,
  add column if not exists invited_by uuid references public.profiles (id) on delete set null;
```

`status = 'suspended'`: the school can't sign in to its portal or start
assessments (`is_school()` is redefined to require `status = 'active'`), its
public page 404s, new member signups through its link become plain KDSP
parents, and its members' **new** assessments are unbranded and paid
normally. Existing reports keep their branding (snapshot, §5.4).

The 0007 policy `schools_self_update` has no column limit, so 0037 adds a
`before update` guard: unless the caller is an admin with the `schools` page
grant, `status`, `parent_payment`, `invited_at`, `invited_by` must be
unchanged (`raise exception … errcode '42501'`).

### 5.2 `school_brands` — new (public read; the face of the school)

Split from `schools` so it can be readable by anyone (landing page, share
links, anonymous report viewers) without exposing the school's private
contact/address fields.

```sql
create table public.school_brands (
  school_id          uuid primary key references public.schools (id) on delete cascade,
  slug               text not null,
  is_active          boolean not null default true,  -- mirror of schools.status, kept by trigger
  display_name       text not null,
  logo_path          text,                       -- object path in bucket 'school-logos'
  coordinator_name   text not null default '',
  coordinator_phone  text not null default '',
  intro_talk_url     text,                       -- QR target; null → no QR printed
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint school_brands_slug_format
    check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  -- Every top-level route and static file on the school host, plus room to grow.
  -- Builder: regenerate from `app/` and `public/` at build time and keep a
  -- test that fails if a new top-level route is missing from this list.
  constraint school_brands_slug_not_reserved
    check (slug not in ('admin','api','auth','join','login','logout','school',
                        'school-portal','schools','s','report','share','settings',
                        'dashboard','children','assessment','parent','profile','start',
                        'assets','static','_next','public','www','app','favicon-ico',
                        'robots-txt','sitemap-xml','manifest','sw','icons')),
  constraint school_brands_intro_url_https
    check (intro_talk_url is null or intro_talk_url ~ '^https://')
);

create unique index school_brands_slug_key on public.school_brands (slug);

create trigger school_brands_touch before update on public.school_brands
  for each row execute function public.touch_updated_at();
```

Slug is lowercase-only by the check, so a plain unique index is enough.
Slugs never contain `.`, so `/favicon.ico`-style paths can't match; middleware
also only rewrites paths whose first segment passes the same regex.

`is_active` exists so the public read policy needs no subquery into
`schools` (whose RLS would hide the row from anon/parents). A trigger on
`schools` (`after update of status`) sets `school_brands.is_active`.

### 5.3 `school_memberships` — new (a parent belongs to at most one school)

```sql
create table public.school_memberships (
  profile_id   uuid primary key references public.profiles (id) on delete cascade,
  school_id    uuid not null references public.schools (id) on delete cascade,
  status       text not null check (status in ('pending', 'approved', 'removed')),
  created_at   timestamptz not null default now(),
  decided_at   timestamptz,
  decided_by   uuid references public.profiles (id) on delete set null
);

create index school_memberships_by_school
  on public.school_memberships (school_id, status, created_at desc);
```

- `profile_id` as PK enforces one school per parent.
- **Branding** applies to `pending` and `approved` (cosmetic, harmless).
- **Payment cover** applies only to `approved` members of a
  `school_covers` school. A `parent_pays` school's members are created
  `approved`; a `school_covers` school's members start `pending` until the
  school approves them. This closes the "sign up through someone else's
  link for free assessments" hole without trusting client metadata for
  privilege.

### 5.4 `assessments.school_id` + `assessments.brand` — stamped branding

`school_id` records which school the assessment belongs to (billing,
analytics). `brand` is a **snapshot** of the brand at the moment the
assessment is created: `{display_name, logo_path, coordinator_name,
coordinator_phone, intro_talk_url}`. The report renders from `brand`, never
from live `school_brands`, so later edits, suspension or a parent leaving
never change an existing report (AGENTS.md §2.6). Logo uploads use a new
object name every time (`<school_id>/logo-<epoch>.<ext>`) and old objects are
never deleted by the app, so a snapshotted `logo_path` stays valid.

```sql
alter table public.assessments
  add column if not exists school_id uuid references public.schools (id) on delete set null,
  add column if not exists brand jsonb;

create index if not exists assessments_by_school on public.assessments (school_id)
  where school_id is not null;
```

Set by a `before insert` trigger, never by the client:

```sql
create or replace function public.stamp_assessment_school()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.school_id := public.school_for_child(new.child_id);
    new.brand := (
      select jsonb_build_object(
               'display_name', b.display_name, 'logo_path', b.logo_path,
               'coordinator_name', b.coordinator_name,
               'coordinator_phone', b.coordinator_phone,
               'intro_talk_url', b.intro_talk_url)
        from public.school_brands b where b.school_id = new.school_id);
  else
    -- Never editable from the client (assessments_update in 0026 has no column limit).
    new.school_id := old.school_id;
    new.brand := old.brand;
  end if;
  return new;
end;
$$;

create trigger assessments_stamp_school
  before insert or update on public.assessments
  for each row execute function public.stamp_assessment_school();
```

```sql
-- One place that answers "which school does this child belong to?"
create or replace function public.school_for_child(p_child_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  with owner as (
    select c.profile_id
    from public.children c
    where c.id = p_child_id
  )
  select coalesce(
    -- 1. the child is owned by a school account directly
    (select s.id
       from owner o
       join public.schools s on s.id = o.profile_id
      where s.status = 'active'),
    -- 2. the child's parent is a (non-removed) member of a school
    (select m.school_id
       from owner o
       join public.school_memberships m on m.profile_id = o.profile_id
       join public.schools s on s.id = m.school_id
      where m.status in ('pending', 'approved')
        and s.status = 'active')
  );
$$;

-- Internal helper: no direct calls from clients.
revoke execute on function public.school_for_child(uuid) from public, anon, authenticated;
```

The same `revoke execute … from public, anon, authenticated` applies to every
internal `security definer` helper in 0037 (`stamp_assessment_school`,
guards). `my_school_members()` stays callable by `authenticated` and filters by
`auth.uid()`.

### 5.5 Signup → membership

`handle_new_user()` is extended to read `raw_user_meta_data ->> 'school_slug'`.
This is safe because membership status is decided **server-side** from the
school's `parent_payment`, not from anything the client sends:

```sql
-- inside handle_new_user(), after the profile + lead inserts
v_slug := lower(nullif(new.raw_user_meta_data ->> 'school_slug', ''));
if v_slug is not null then
  insert into public.school_memberships (profile_id, school_id, status)
  select new.id,
         b.school_id,
         case s.parent_payment when 'parent_pays' then 'approved' else 'pending' end
    from public.school_brands b
    join public.schools s on s.id = b.school_id
   where b.slug = v_slug
     and s.status = 'active'
  on conflict (profile_id) do nothing;
end if;
```

An unknown or suspended slug silently creates a plain parent (no error on
signup). When a membership row is created, the trigger also sets the lead's
`source = 'school:<slug>'` from the **verified** slug (not the client's
`source` field), so admin analytics by school are trustworthy.

A `pending` member of a `school_covers` school is not blocked: until the
school approves them they can pay like any parent. Their report is branded
either way.

### 5.6 Payment gate

`enforce_assessment_payment_gate()` (0030) gains one branch, after the
existing school-owner check:

```sql
-- 2b. Approved member of a school that covers its parents
if exists (
  select 1
    from public.children c
    join public.school_memberships m on m.profile_id = c.profile_id
    join public.schools s on s.id = m.school_id
   where c.id = new.child_id
     and m.status = 'approved'
     and s.parent_payment = 'school_covers'
     and s.status = 'active'
) then
  return new;
end if;
```

### 5.7 RLS

```sql
alter table public.school_brands enable row level security;
alter table public.school_memberships enable row level security;

-- Brands: public face, readable by anyone (anon included) for active schools.
-- No subquery into `schools` — its RLS would hide the row from anon/parents.
create policy school_brands_public_read on public.school_brands
  for select using (
    is_active
    or school_id = auth.uid()
    or (public.is_admin() and public.has_page_access('schools'))
  );
-- The school edits its own brand except the slug; admins edit everything.
create policy school_brands_self_update on public.school_brands
  for update using (school_id = auth.uid()) with check (school_id = auth.uid());
create policy school_brands_admin_write on public.school_brands
  for all using (public.is_admin() and public.has_page_access('schools'))
  with check (public.is_admin() and public.has_page_access('schools'));

-- Slug is admin-only: links already printed/shared must not break.
create or replace function public.guard_school_brand_slug()
returns trigger language plpgsql as $$
begin
  if (new.slug is distinct from old.slug or new.is_active is distinct from old.is_active
      or new.school_id is distinct from old.school_id)
     and not (public.is_admin() and public.has_page_access('schools'))
     and current_user not in ('postgres', 'service_role') then
    raise exception 'Only an admin can change a school''s link or status' using errcode = '42501';
  end if;
  return new;
end; $$;
create trigger school_brands_guard_slug before update on public.school_brands
  for each row execute function public.guard_school_brand_slug();

-- Memberships: the parent sees their own; the school sees and decides its own;
-- admins see all. No client inserts (only handle_new_user, security definer).
create policy memberships_read on public.school_memberships
  for select using (
    profile_id = auth.uid()
    or school_id = auth.uid()
    or (public.is_admin() and public.has_page_access('schools'))
  );
-- No direct client UPDATE policy: a school changes a member only through
-- decide_membership(), which can touch status/decided_* and nothing else.
create or replace function public.decide_membership(p_profile_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if p_status not in ('approved', 'removed') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  update public.school_memberships m
     set status = p_status, decided_at = now(), decided_by = auth.uid()
   where m.profile_id = p_profile_id
     and (m.school_id = auth.uid()
          or (public.is_admin() and public.has_page_access('schools')));
  if not found then
    raise exception 'not your member' using errcode = '42501';
  end if;
end; $$;
revoke execute on function public.decide_membership(uuid, text) from public, anon;
grant execute on function public.decide_membership(uuid, text) to authenticated;
```

A `removed` member is a plain KDSP parent from then on (no brand on new
assessments, no cover); a removed parent cannot rejoin through the link
(`on conflict do nothing` keeps the row) — an admin can re-approve.

The school's member list needs the parent's name/email/phone, which lives in
`profiles` (not readable by the school). It is served by one
`security definer` function scoped to the caller's own school:

```sql
create or replace function public.my_school_members()
returns table (profile_id uuid, full_name text, email text, phone text,
               status text, joined_at timestamptz, children_count bigint,
               completed_assessments bigint)
language sql stable security definer set search_path = public
as $$
  select m.profile_id, p.full_name, p.email, p.phone, m.status, m.created_at,
         (select count(*) from public.children c where c.profile_id = m.profile_id),
         (select count(*) from public.assessments a
            join public.children c on c.id = a.child_id
           where c.profile_id = m.profile_id and a.status = 'complete')
    from public.school_memberships m
    join public.profiles p on p.id = m.profile_id
   where m.school_id = auth.uid()
   order by m.created_at desc;
$$;
```

### 5.8 Logo storage

New public bucket `school-logos`; each school writes only under its own
folder (`<school_id>/logo.<ext>`). Unlike the existing `thumbnails` bucket,
writes are path-scoped.

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('school-logos', 'school-logos', true, 1048576,
        array['image/svg+xml','image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy school_logos_read on storage.objects
  for select using (bucket_id = 'school-logos');
-- Insert only: every upload is a new object name, so no update/delete
-- policies are needed (and none means snapshotted logos can't be destroyed).
-- Only an active school writes to its own folder; admins write anywhere.
create policy school_logos_write on storage.objects
  for insert with check (bucket_id = 'school-logos' and (
    ((storage.foldername(name))[1] = auth.uid()::text and public.is_school())
    or (public.is_admin() and public.has_page_access('schools'))));
```

### 5.9 Backfill

Every existing `schools` row gets a `school_brands` row
(`display_name = school_name`, `coordinator_* = contact_*`). Slug: lowercase
name, non-`[a-z0-9]` runs → `-`, trimmed to 40; if the result is shorter
than 3, reserved, or empty (non-ASCII name) use `school-<first 8 of id>`;
de-duplicate with `-2`, `-3`…. Backfilled brands start `is_active = true`
(existing schools are already live customers); the admin can rename slugs.

Existing assessments whose child is school-owned get `school_id` and a
`brand` snapshot (done in the migration with the stamp trigger disabled for
the backfill statement). There are no members yet, so nothing else to fill.

## 6. Application flow

### 6.1 Hosts and routing (`middleware.ts`)

- `NEXT_PUBLIC_SCHOOL_HOST` (e.g. `school.kaushalyageniuskidprogram.com`;
  `school.localhost:3000` in dev) is the only new env var.
- On the school host, middleware rewrites:
  - `/` → `/school-portal` (school staff sign-in; neutral, no KDSP marks)
  - `/<slug>` → `/s/<slug>` (school's parent landing: logo, name, sign in /
    sign up)
  - `/<slug>/join` → parent sign-up carrying `school_slug`
- After sign-in on the school host, a school account goes to `/school`, a
  parent to `/dashboard`; both render with the brand.
- On the main host nothing changes for KDSP parents.
- A school account, or a parent with a non-removed membership, signing in on
  the main host is signed out there and sent to the school host
  (`/<slug>` for parents) — school users are pinned to the school host and
  never see KDSP. Sessions stay per host (no shared cookie domain); they
  sign in once on the school host.
- Auth emails and redirects: sign-up / reset on the school host pass
  `emailRedirectTo` on the school host. Supabase's email templates are
  project-wide, so they are rewritten to be neutral ("Genius Kid Program",
  no Kaushalya mark) — builder updates them in the Supabase dashboard and
  records the text in `docs/`.

### 6.2 Brand context (`lib/branding.ts` + `BrandProvider`)

One module answers "what brand is this screen in?":

- `getBrandBySlug(slug)`, `getBrandForSchool(schoolId)`,
  `getMyBrand()` (school account → own brand; parent → membership's brand;
  else `null` = KDSP default).
- `logoUrl(brand)` builds the public storage URL.
- `BrandProvider` puts the brand in React context; `Wordmark`, `TopBar`,
  `Footer`, `main-nav` read it and swap the KDSP wordmark for the school's
  logo + name. With `null` they render exactly as today.

### 6.3 Admin: franchisee section (`/admin/schools`)

- Onboarding form adds: slug (auto-suggested from name, editable), parent
  payment mode, coordinator name/phone.
- `/api/admin/invite-school` creates auth user + profile + schools +
  school_brands in one server call, then emails the credentials (SendGrid,
  neutral template, school-host sign-in URL). If the email fails the account
  still exists and the admin sees the password once to share manually
  (current behaviour).
- School detail page: edit brand, change slug, suspend/reactivate, see
  member counts.

### 6.4 School portal (`/school`)

- Existing roster of the school's own students (unchanged).
- **Branding** tab: upload logo, display name, coordinator, intro-talk URL;
  live preview of the report cover.
- **Parents** tab: list from `my_school_members()`; approve / remove
  (approve only matters for `school_covers`). Shows the school's parent
  sign-up link with copy + QR.

### 6.5 Report (`components/ReportDocument.tsx`)

- Reads the `assessment.brand` snapshot. `null` → today's report,
  byte-for-byte.
- `/share/[token]` and every other report chrome (`Wordmark`, footer) use
  the same snapshot, not the viewer's brand.
- Branded variant changes only:
  - page 1 heading at `ReportDocument.tsx:413` ("KAUSHALYA ECCTRACTION
    PLAN") drops "KAUSHALYA" — moved behind a CMS key with a school variant;
  - page 1 logo + title (ECCTR), "Kids program" label removed;
  - page 2 point 5 via CMS key `report_guide_5_school`
    (`{name}`, `{school}`, `{coordinator_phone}`);
  - last page paragraph 2 via CMS key `report_school_recommendation`
    (`{name}`, `{school}`, `{coordinator_phone}`) + QR to `intro_talk_url`
    (omitted if empty);
  - disclaimer/source lines that name Kaushalya get school variants via CMS
    keys `report_disclaimer_school`, `report_milestone_source_school`.
- Page count stays 6. Share page (`/share/[token]`) uses the same path.
- New CMS keys go in `scripts/seed_cms.js` and the migration.

## 7. Modules (file map)

```
supabase/migrations/0037_school_franchise.sql   schema, RLS, functions, backfill
supabase/migrations/0038_school_report_cms.sql  new CMS keys
lib/branding.ts                                 brand types + lookups + logoUrl
lib/data/schools.ts                             + brand CRUD, members, approve/remove
lib/auth/provider.tsx                           + membership → brand on profile
components/brand/BrandProvider.tsx              context
components/brand/BrandMark.tsx                  logo/name or KDSP wordmark
middleware.ts                                   school host rewrites + redirects
app/s/[slug]/page.tsx, app/s/[slug]/join/...    parent landing + signup
app/school-portal/page.tsx                      school staff sign-in
app/school/branding, app/school/parents         school portal tabs
app/api/admin/invite-school/route.ts            + brand row + email
components/ReportDocument.tsx                   brand-aware variant
tests/                                          school_for_child, gate, report variant
```

## 8. Decisions recorded

- Approach A (one subdomain, path per school) — chosen by Mois, 10 Dec.
- School parents exist and sign up via the school's link — chosen by Mois.
- **My calls (correct if wrong):**
  - Per-school `parent_payment` (parent pays vs school covers) because the
    meeting said schools may mandate or merely promote assessments.
  - `school_covers` members need school approval; `parent_pays` members are
    auto-approved.
  - Branding stamped on each assessment for immutability.
  - Slug changes are admin-only.
  - Schools see a member summary (name, contact, counts), not children's
    reports. **Open (client to confirm):** should a school see its parents'
    children's reports? Built default: no. A yes is additive (new RLS
    branch on children/assessments/responses via membership).
  - **Open (client to confirm):** for school parents, KDSP's Razorpay account
    collects `parent_pays` money and page 6 course + milestone video QR codes
    keep their current KDSP links. Built default: as now. Per-school payment
    accounts or links would be additive columns on `school_brands`.
  - QR target is the school's `intro_talk_url`; client still to confirm
    what it should be.
  - Brand is snapshotted per assessment; logos are never overwritten.
  - Suspension: school locked out, its parents revert to plain KDSP for new
    assessments; old reports unchanged.
  - Pending members of a covering school may pay themselves meanwhile.
  - School users are pinned to the school host.
  - No cap or billing ledger on "school covers" this round; admin sees
    assessments-per-school counts (from `assessments.school_id`) to invoice
    manually.

## 9. Left to the builder

- Exact UI layout of the new screens (follow existing `components/ui`).
- Whether `assessments.school_id` is protected by column grants or an
  update trigger.
- Slug suggestion algorithm and backfill de-duplication detail.
- Email template wording (neutral, no KDSP marks).
- Local dev host setup (`school.localhost`).
