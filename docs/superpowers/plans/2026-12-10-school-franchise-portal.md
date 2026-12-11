# School Franchise Portal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** White-label the Genius Kid Program for franchise schools: a school subdomain with a link per school, school-branded parent sign-up, and school-branded reports.

**Architecture:** Schema first (0037): `school_brands` (public face), `school_memberships` (parent → school), and a brand snapshot stamped on each assessment by trigger. Pure TS modules (`lib/branding.ts`, `lib/school-host.ts`) hold every rule so pages and middleware stay thin. UI reads one `BrandProvider`; `null` brand renders today's KDSP UI unchanged.

**Tech Stack:** Next.js 15 App Router, TypeScript, Tailwind, Supabase (Postgres, RLS, Storage, Auth), SendGrid, `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-10-school-franchise-portal-design.md`

## Global Constraints

- Migrations append-only: `0037_school_franchise.sql`, `0038_school_report_cms.sql`.
- Never trust client metadata for privilege (0017). Slug from metadata only creates a membership whose status the server decides.
- Every internal `security definer` function: `revoke execute … from public, anon, authenticated`.
- Report stays 6 A4 pages; `brand === null` renders byte-for-byte today's report.
- All report text through `getCmsText()`; new keys seeded in `scripts/seed_cms.js` and 0038.
- No KDSP / Kaushalya / KECCTR mark on any school-host screen or branded report.
- Only new env var: `NEXT_PUBLIC_SCHOOL_HOST` (prod `school.kaushalyageniuskidprogram.com`, dev `school.localhost:3000`).
- Slug regex `^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$`; reserved list as in spec §5.2.
- Logos: bucket `school-logos`, path `<school_id>/logo-<epoch>.<ext>`, ≤ 1 MiB, svg/png/jpeg/webp, rendered only via `<img>`.
- `npm run build` and `npm run test` pass after every task.

## Review Focus

- A slug equal to a real top-level route (e.g. `dashboard`) or a static file — must be rejected by DB and by `isValidSlug`; test in Task 1 (SQL) and Task 3 (TS) iterates every `app/` top-level folder.
- Sign-up with an unknown, suspended, or differently-cased slug — must create a plain parent, never error; SQL test in Task 1.
- A school without a logo — UI and report show the display name as text, never a broken image or the KDSP logo; test in Task 3 (`brandMarkFor`) and Task 10.
- A school member signing in on the main host — must land on `/<slug>` on the school host, not the KDSP dashboard; test in Task 4.
- Editing a logo or suspending a school after reports exist — old reports unchanged; SQL test in Task 1 (snapshot survives `school_brands` update).

---

### Task 1: Migration 0037 — schema, RLS, functions, backfill

**Files:**
- Create: `supabase/migrations/0037_school_franchise.sql`
- Create: `supabase/tests/0037_school_franchise.test.sql`
- Modify: `lib/supabase/database.types.ts` (regenerate or hand-add new tables/columns)

**Interfaces:**
- Produces (DB): tables `school_brands`, `school_memberships`; columns `schools.status|parent_payment|invited_at|invited_by`, `assessments.school_id|brand`; functions `school_for_child(uuid)`, `my_school_members()`, `decide_membership(uuid,text)`; redefined `is_school()` (requires active), `handle_new_user()`, `enforce_assessment_payment_gate()`; bucket `school-logos`.
- `assessments.brand` JSON shape: `{display_name, logo_path, coordinator_name, coordinator_phone, intro_talk_url}`.

- [ ] **Step 1: Write the SQL test** — a single transaction of `DO` blocks that `raise exception` on failure, ending in `rollback`. Assertions:
  - `insert into school_brands … slug 'dashboard'` fails (check violation); `'ab'` fails; `'vip-intl'` succeeds.
  - Signup (insert into `auth.users` with `raw_user_meta_data = {"school_slug":"VIP-INTL"}`) creates membership `approved` for a `parent_pays` school; `pending` for `school_covers`; none for `'nope'` and none for a suspended school; lead `source = 'school:vip-intl'`.
  - As anon (`set local role anon`), `select from school_brands` returns active brands only.
  - As a school user (`set local request.jwt.claims`), updating own `schools.parent_payment` raises `42501`; updating own `school_brands.slug` raises `42501`; `decide_membership` on another school's member raises `42501`.
  - Insert assessment for a member's child → `school_id` and `brand.display_name` set; then `update school_brands set display_name='New'` → assessment `brand.display_name` unchanged; client `update assessments set brand = null` → unchanged.
  - Payment gate: approved member of `school_covers` inserts assessment with no payment; pending member is rejected with `42501`.
  - `select school_for_child(...)` as `authenticated` raises permission denied.
- [ ] **Step 2: Run it, expect failure** — `npx supabase db reset` then `psql "$LOCAL_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/0037_school_franchise.test.sql`. Expected: error, relation `school_brands` does not exist.
- [ ] **Step 3: Write `0037_school_franchise.sql`** from spec §5.1–5.9 verbatim, plus: `schools` column guard trigger; `schools after update of status` trigger syncing `school_brands.is_active`; `is_school()` redefined with `and status = 'active'`; `handle_new_user()` keeps 0017's body and appends §5.5 (lowercase the slug; update lead source on membership insert); payment gate = 0030 body plus §5.6 branch; backfill per §5.9 with `alter table assessments disable trigger assessments_stamp_school` around the backfill update. Header comment in the style of 0007/0017.
- [ ] **Step 4: Run test, expect pass** — same command; exits 0.
- [ ] **Step 5: Update `database.types.ts`** (`npx supabase gen types typescript --local > lib/supabase/database.types.ts`), `npm run build`.
- [ ] **Step 6: Commit** — `feat(db): school franchise schema (0037)`.

### Task 2: Migration 0038 — school report CMS keys

**Files:**
- Create: `supabase/migrations/0038_school_report_cms.sql`
- Modify: `scripts/seed_cms.js`

**Interfaces:**
- Produces CMS keys (variables): `report_title_school` (`{name}`, `{phase}`), `report_guide_5_school` (`{name}`, `{school}`, `{coordinator_phone}`), `report_school_recommendation` (`{name}`, `{school}`, `{coordinator_phone}`), `report_disclaimer_school` (`{school}`), `report_milestone_source_school`.
- Default copy (spec §2 goal 5, meeting wording):
  - `report_guide_5_school`: "While working to cover up the lags, parents can join {name} in the age-appropriate class at any branch of {school} by contacting the Admissions Coordinator ({coordinator_phone}), while details are given on the last page under Recommendation. You can also scan the QR code there to listen to the introductory talk about the school."
  - `report_school_recommendation`: "For further enhancement of {name}'s IQ and all-round growth, you may join {name} in the appropriate grade at {school}. Admissions Coordinator: {coordinator_phone}. Scan the QR code for an introductory talk."
  - `report_title_school`: "{name}'S ECCTRACTION PLAN (PHASE {phase})".

- [ ] **Step 1:** Add the five rows to `seed_cms.js` and to 0038 as `insert … on conflict (id) do nothing`, with `description` naming the variables.
- [ ] **Step 2:** `npx supabase db reset` succeeds; `select count(*) from cms_blocks where id like '%school%'` = 5.
- [ ] **Step 3: Commit** — `feat(cms): school report copy (0038)`.

### Task 3: `lib/branding.ts` — brand types and rules

**Files:**
- Create: `lib/branding.ts`
- Test: `tests/branding.test.ts`

**Interfaces:**
- Produces:
  - `type Brand = { schoolId: string; slug: string; displayName: string; logoPath: string | null; coordinatorName: string; coordinatorPhone: string; introTalkUrl: string | null }`
  - `type BrandSnapshot = { displayName: string; logoPath: string | null; coordinatorName: string; coordinatorPhone: string; introTalkUrl: string | null }`
  - `RESERVED_SLUGS: readonly string[]` (same list as SQL)
  - `isValidSlug(slug: string): boolean`
  - `suggestSlug(name: string, taken: ReadonlySet<string>): string`
  - `logoUrl(logoPath: string | null): string | null` (public URL from `NEXT_PUBLIC_SUPABASE_URL`)
  - `snapshotFromRow(json: unknown): BrandSnapshot | null` (null-safe parse of `assessments.brand`)
  - `brandMarkFor(b: BrandSnapshot | null): { kind: "kdsp" } | { kind: "logo"; src: string; alt: string } | { kind: "text"; text: string }`
  - `logoObjectPath(schoolId: string, ext: "svg"|"png"|"jpg"|"webp", now?: number): string`

- [ ] **Step 1: Write tests**: `isValidSlug("vip-intl")` true; `"VIP"`, `"ab"`, `"-a-b"`, `"a.b"`, `"dashboard"` false; every directory name under `app/` (read with `fs.readdirSync`) that is a valid-shape slug is in `RESERVED_SLUGS`; `suggestSlug("VIP International School!", new Set())` = `"vip-international-school"`; `suggestSlug("विद्या", new Set())` matches `/^school-/`; `suggestSlug("VIP", new Set(["vip"]))` = `"vip-2"`; `brandMarkFor(null).kind` = `"kdsp"`; with `logoPath: null` → `{kind:"text", text: displayName}`; `snapshotFromRow({display_name:"A",logo_path:null,…})` maps fields; `snapshotFromRow("junk")` = null; `logoObjectPath("id","png",1)` = `"id/logo-1.png"`.
- [ ] **Step 2:** `npm run test` — fails (module missing).
- [ ] **Step 3:** Implement. Fallback slug in `suggestSlug` takes a `fallbackId` default of a random 8-char hex when no id given.
- [ ] **Step 4:** `npm run test` passes.
- [ ] **Step 5: Commit** — `feat(branding): brand types, slug rules`.

### Task 4: `lib/school-host.ts` + middleware routing

**Files:**
- Create: `lib/school-host.ts`
- Modify: `middleware.ts`
- Test: `tests/school-host.test.ts`

**Interfaces:**
- Consumes: `isValidSlug`, `RESERVED_SLUGS` (Task 3).
- Produces:
  - `isSchoolHost(host: string | null): boolean` (compares to `NEXT_PUBLIC_SCHOOL_HOST`, port-insensitive when env has none)
  - `routeSchoolHost(pathname: string): { rewrite: string } | null` — `/` → `/school-portal`; `/<slug>` → `/s/<slug>`; `/<slug>/join` → `/s/<slug>/join`; anything else null.
  - `mainHostRedirect(account: { isSchool: boolean; memberSlug: string | null }): string | null` — school → `/school` on school host; member → `/<memberSlug>` on school host; else null.

- [ ] **Step 1: Tests**: rewrites above; `/dashboard` → null; `/_next/x` → null; `/favicon.ico` → null; `/vip-intl/other` → null; `mainHostRedirect({isSchool:false, memberSlug:"vip-intl"})` = `"/vip-intl"`; plain parent → null.
- [ ] **Step 2:** fail. **Step 3:** implement. **Step 4:** pass.
- [ ] **Step 5: Wire middleware**: on school host apply `routeSchoolHost` via `NextResponse.rewrite` before the existing auth gates; on main host, for a signed-in user hitting a parent/school page, look up `schools` row and own `school_memberships` (+ `school_brands.slug`) and, if `mainHostRedirect` returns a path, sign out on this host and redirect to `https://${SCHOOL_HOST}${path}`. Existing `/dashboard` ↔ `/school` logic unchanged.
- [ ] **Step 6:** `npm run build`; manual: `http://school.localhost:3000/` renders the school sign-in (after Task 7).
- [ ] **Step 7: Commit** — `feat(routing): school host rewrites`.

### Task 5: Data layer + invite route

**Files:**
- Modify: `lib/data/schools.ts`, `lib/data/assessments.ts` (map `brand` → `StoredAssessment.brand: BrandSnapshot | null` via `snapshotFromRow` at all three mapping sites, and `school_id`)
- Modify: `app/api/admin/invite-school/route.ts`
- Create: `lib/email/school-invite.ts`
- Modify: `lib/types.ts` if `StoredAssessment` lives there

**Interfaces:**
- Consumes: `Brand`, `suggestSlug`, `isValidSlug`, `logoObjectPath`.
- Produces:
  - `getBrandBySlug(slug: string): Promise<Brand | null>`
  - `getMyBrand(): Promise<Brand | null>` (school → own; member non-removed → school's; else null)
  - `updateMyBrand(patch: Partial<Pick<Brand,"displayName"|"coordinatorName"|"coordinatorPhone"|"introTalkUrl">>): Promise<void>`
  - `uploadMyLogo(file: File): Promise<string>` (uploads, sets `logo_path`, returns path)
  - `listMySchoolMembers(): Promise<SchoolMember[]>` (rpc `my_school_members`)
  - `decideMember(profileId: string, status: "approved"|"removed"): Promise<void>` (rpc)
  - Admin: `updateSchoolBrand(schoolId, patch & {slug?})`, `setSchoolStatus(schoolId, "active"|"suspended")`, `setParentPayment(schoolId, mode)`, `AdminSchool` gains `slug`, `status`, `parentPayment`, `memberCount`, `assessmentCount`.
  - `InviteSchoolInput` gains `slug`, `parentPayment`, `coordinatorName`, `coordinatorPhone`.
  - `sendSchoolInviteEmail({ to, schoolName, signInUrl, email, password }): Promise<boolean>` — neutral copy, no KDSP mark; returns false when SendGrid unset/failed.

- [ ] **Step 1:** Implement data functions (thin Supabase calls; validation via `isValidSlug` before writes; `introTalkUrl` must start with `https://`).
- [ ] **Step 2:** Invite route: validate slug (or `suggestSlug` from name against existing slugs), insert `school_brands` after `schools` with service role, set `invited_at/by`, call `sendSchoolInviteEmail`; response `{ ok, emailed: boolean }` so the admin UI keeps showing the password when `emailed` is false. Roll back (delete auth user) if any insert fails.
- [ ] **Step 3:** `npm run build`; `npm run test`.
- [ ] **Step 4: Commit** — `feat(schools): brand + membership data layer, invite email`.

### Task 6: Brand context in the app chrome

**Files:**
- Create: `components/brand/BrandProvider.tsx`, `components/brand/BrandMark.tsx`
- Modify: `lib/auth/provider.tsx` (profile gains `brand: Brand | null` via `getMyBrand`)
- Modify: `components/ui/layout.tsx` (`Wordmark` → `BrandMark` where it renders the app logo), `components/main-nav.tsx`, `app/layout.tsx` (wrap in provider)

**Interfaces:**
- Consumes: `brandMarkFor`, `logoUrl`, `getMyBrand`.
- Produces: `useBrand(): Brand | null`; `<BrandProvider brand={Brand|null}>` (explicit brand overrides the signed-in one — used by `/s/[slug]` and reports); `<BrandMark height?: number />`.

- [ ] **Step 1:** Implement; `BrandMark` renders `Wordmark` for `kdsp`, `<img>` for logo, styled text for text.
- [ ] **Step 2:** Manual: KDSP parent on main host sees unchanged header (screenshot compare); school account sees its logo/name.
- [ ] **Step 3:** `npm run build`. **Commit** — `feat(ui): brand-aware chrome`.

### Task 7: School-host pages — staff sign-in, parent landing, parent join

**Files:**
- Create: `app/school-portal/page.tsx` (school staff sign-in; neutral "School sign in")
- Create: `app/s/[slug]/page.tsx` (brand landing: logo, display name, Sign in / Create account)
- Create: `app/s/[slug]/join/page.tsx` (parent sign-up)
- Modify: `app/join/page.tsx` — extract the sign-up form into `components/auth/SignUpForm.tsx` taking `{ schoolSlug?: string; emailRedirectTo: string }` and reuse it in both places

**Interfaces:**
- Consumes: `getBrandBySlug`, `BrandProvider`, `isValidSlug`.
- Produces: signup passes `options.data.school_slug`; `emailRedirectTo` = `https://${SCHOOL_HOST}/${slug}`.

- [ ] **Step 1:** `/s/[slug]`: invalid or unknown slug → `notFound()`. After sign-in: school account → `/school`, else `/dashboard`.
- [ ] **Step 2:** Manual on `school.localhost:3000`: `/vip-intl` shows the brand; `/vip-intl/join` creates a parent whose `school_memberships` row exists; `/nope` → 404.
- [ ] **Step 3:** `npm run build`. **Commit** — `feat(school-host): staff sign-in, parent landing and join`.

### Task 8: School portal — Branding and Parents tabs

**Files:**
- Create: `app/school/branding/page.tsx`, `app/school/parents/page.tsx`
- Modify: `app/school/page.tsx` (tab links)
- Modify: `middleware.ts` `SCHOOL_ONLY` already covers `/school/*` — confirm

**Interfaces:**
- Consumes: `getMyBrand`, `updateMyBrand`, `uploadMyLogo`, `listMySchoolMembers`, `decideMember`.

- [ ] **Step 1:** Branding: form for display name, coordinator name/phone, intro-talk URL (https only), logo upload (type/size checked client-side before upload, mirroring bucket limits), slug shown read-only with the parent link `https://${SCHOOL_HOST}/${slug}` + copy button + QR (reuse the report's QR component).
- [ ] **Step 2:** Parents: table of members (name, email, phone, status, children, completed); Approve shown only for `pending` when the school is `school_covers`; Remove with confirm.
- [ ] **Step 3:** Manual: approve a pending member, then that member creates an assessment without payment.
- [ ] **Step 4:** `npm run build`. **Commit** — `feat(school): branding and parents tabs`.

### Task 9: Admin franchisee section

**Files:**
- Modify: `app/admin/(protected)/schools/page.tsx` (invite form fields, list columns slug/status/members/assessments)
- Modify: `app/admin/(protected)/schools/[id]/page.tsx` (edit brand incl. slug, logo upload, payment mode, suspend/reactivate)
- Modify: `lib/export/schools-xlsx.ts` (add the new columns)

**Interfaces:**
- Consumes: Task 5 admin functions.

- [ ] **Step 1:** Invite form: slug auto-filled from `suggestSlug(name)` and live-validated with `isValidSlug`; parent payment radio (default "Parents pay"); show password only when response `emailed === false`.
- [ ] **Step 2:** Detail page actions; slug change warns that printed/shared links stop working.
- [ ] **Step 3:** `npm run build`. **Commit** — `feat(admin): franchisee onboarding and management`.

### Task 10: Branded report

**Files:**
- Modify: `components/ReportDocument.tsx`
- Modify: `lib/narrative.ts`
- Modify: `app/share/[token]/page.tsx`, `app/report/[id]/page.tsx` (wrap in `BrandProvider brand={snapshot}`)
- Test: `tests/report-branding.test.ts`

**Interfaces:**
- Consumes: `StoredAssessment.brand: BrandSnapshot | null`, `brandMarkFor`, CMS keys from Task 2.
- Produces in `lib/narrative.ts`:
  - `reportTitle(name: string, phaseRoman: string, brand: BrandSnapshot | null): string`
  - `guidePoint5(name: string, brand: BrandSnapshot | null): string | null` (null → use existing `report_guide_5`)
  - `schoolRecommendation(name: string, brand: BrandSnapshot): string`
  - `disclaimerFor(brand: BrandSnapshot | null): string`

- [ ] **Step 1: Tests** (CMS unprimed → defaults): `reportTitle("ANU","IV",null)` = today's `"ANU'S KAUSHALYA ECCTRACTION PLAN (PHASE IV)"`; with a brand → contains no `"KAUSHALYA"`; `guidePoint5("Anu", brand)` contains `brand.displayName` and `brand.coordinatorPhone`; `guidePoint5("Anu", null)` = null; `schoolRecommendation` contains school name and phone; `disclaimerFor(brand)` contains no `"Kaushalya"`.
- [ ] **Step 2:** fail → implement → pass.
- [ ] **Step 3:** `ReportDocument`: when `brand` set — page 1 logo via `brandMarkFor` (text fallback), "Kids program" label hidden, title from `reportTitle`; page 2 point 5 from `guidePoint5`; last page: paragraph 2 under Recommendation replaced by `schoolRecommendation` + QR to `introTalkUrl` (omitted when null); disclaimer/source from school variants; KECCTR wordmark/assessment-tool label read "ECCTR". When `brand` is null nothing changes.
- [ ] **Step 4:** Manual print preview of one KDSP and one branded report: both 6 pages; branded has no Kaushalya text (`get_page_text` search).
- [ ] **Step 5:** `npm run test && npm run build`. **Commit** — `feat(report): school-branded variant`.

### Task 11: Docs and final verification

**Files:**
- Modify: `AGENTS.md` (schema section: new tables/columns; CMS keys in §5.4; migrations 0037/0038 in "Action Required"; file map), `.env.example` (`NEXT_PUBLIC_SCHOOL_HOST`)
- Create: `docs/school-portal-setup.md` (DNS CNAME for `school.` → Vercel, add domain in Vercel, set env var, neutral Supabase auth email templates text, add school host to Supabase Auth redirect allow-list)

- [ ] **Step 1:** Write docs.
- [ ] **Step 2:** Full run: `npx supabase db reset`, SQL test, `npm run test`, `npm run build`, manual walk: admin invites school → school signs in on school host → uploads logo → parent joins via link → assessment → branded report; KDSP parent flow unchanged.
- [ ] **Step 3: Commit** — `docs: school portal setup and AGENTS update`.
