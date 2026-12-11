# AGENTS.md — KGKP Platform: Agent Working Instructions
> Read this file **completely** before making any change to this codebase.
> This applies whether you are Claude Code, Antigravity, Cursor, Copilot, or any AI agent.

---

## 1. WHAT THIS PROJECT IS

**Kaushalya Genius Kid Program (KGKP)** — a child developmental screening platform.

Parents/schools assess children aged 0–6 across **6 competences** (Visual, Auditory, Tactile, Mobility, Language, Manual) over **9 brain stages** (Phase I through VII-B). The system scores them, generates an **A4 PDF report** (the ECCTRACTION Plan), and recommends next-phase courses.

**Stack:** Next.js 15 (App Router) · TypeScript · Tailwind CSS · Supabase (Postgres + Auth + RLS + Storage)

---

## 2. ARCHITECTURE — READ BEFORE TOUCHING ANYTHING

### 2.1 The Three Sacred Layers

```
content/          ← STATIC clinical data (stages.ts, domains.ts, items.ts)
                     These are the source of truth for the 9-stage × 6-competence chart.
                     DO NOT change numbers here without clinical approval.

lib/              ← Business logic (scoring.ts, stage.ts, age.ts, cms.ts, narrative.ts)
                     All scoring, grading, CMS text resolution happens here.

app/ + components/ ← UI only. Must never contain business logic.
                     Business logic belongs in lib/, not in page components.
```

### 2.2 Data Flow for a Report

```
Child DOB + Assessment Date
        ↓
lib/age.ts::summariseAge()         → assessedMonths (corrected for prematurity)
        ↓
lib/stage.ts::stageForAge()        → startStage (the expected phase for this age)
        ↓
Assessment walk (app/assessment/[id]/page.tsx)
  - Asks questions stage by stage (up/down ladder)
  - Saves responses to Supabase `responses` table
  - Saves stages asked to `assessments.stages_by_domain`
  - On complete: sets status='complete', completed_at=now()
        ↓
lib/scoring.ts::scoreAssessment()  → AssessmentResult (A++, A+, A, A-, A- -, Very weak, Extremely weak, Severely weak)
        ↓
lib/narrative.ts::domainNote()     → reads lib/cms.ts::getCmsText() for per-domain summaries
                                   ← cms_blocks table in Supabase (admin-editable)
        ↓
components/ReportDocument.tsx      → renders the 6-page A4 PDF
```

### 2.3 The Scoring Model (DO NOT CHANGE without client approval)

- **Expected position** = determined by `stageForAge(assessedExact)` — the child's exact corrected age picks both the expected phase and their position inside its box.
- **Age line** = filling the chart exactly up to the red age line = 100%. Each box above it adds 20 (partial boxes in proportion).
- **Below the line** = up to 1 month, the share of that space which is filled (4 Dec 2026); from 2.5 months, 100 − 20 per missed box (6 Dec 2026); blended by age in between. Nothing achieved = 0%; never negative. The blend awaits client confirmation.
- **Formula** = `measureAgainstAgeLine()` + `combineLinePercent()` in `lib/scoring.ts`.
- **Grade thresholds** (the parent guide's scale, 8 Dec 2026): graded on the rounded percentage; boundaries belong to the weaker tier — A++ > 120%, A+ > 100–120%, A = 100%, A- > 80% and < 100%, A- - > 60–80%, Very weak > 40–60%, Extremely weak > 20–40%, Severely weak 0–20%.
- **Display above 140%** (11 Dec): a rounded percentage above 140 prints the word "Excellent" instead of the grade and figure — always through `scoreDisplay()`, never by printing `STATUSES[...].code` and `Math.round(percent)` directly.
- **Overall grade** = the arithmetic average of the six competence percentages.
- **Precision** = retain partial-box decimals for the overall average; round only when grading or displaying a percentage. See `docs/grading/grading_logic.md` for the full approved contract.

### 2.4 Stage-for-Age Rule (CLIENT-SPECIFIED — DO NOT CHANGE)

The client rule: *"If the child's age in months is less than even 1 month of the starting month of any phase, they should be assessed on the lower phase."*

This means **strict bracket assignment**, NOT nearest-average:
```
Phase I:    0 ≤ age < 1 months     (Start: 0,   averageMonths = 1)
Phase II:   1 ≤ age < 2.5 months   (Start: 1,   averageMonths = 2.5)
Phase III:  2.5 ≤ age < 7 months   (Start: 2.5, averageMonths = 7)
Phase IV:   7 ≤ age < 12 months    (Start: 7,   averageMonths = 12)
Phase V:    12 ≤ age < 18 months   (Start: 12,  averageMonths = 18)
Phase VI-A: 18 ≤ age < 27 months   (Start: 18,  averageMonths = 27)
Phase VI-B: 27 ≤ age < 36 months   (Start: 27,  averageMonths = 36)
Phase VII-A:36 ≤ age < 54 months   (Start: 36,  averageMonths = 54)
Phase VII-B:54 ≤ age ≤ 72 months   (Start: 54,  averageMonths = 72)
```
Implementation: `stageForAge()` in `lib/stage.ts` uses `assessedExact >= stageStartMonths(stage)`
iterating from highest to lowest. This correctly returns the highest phase whose starting month
the child has reached or exceeded (e.g. 3 months -> Phase III; 28 months -> Phase VI-B). **This is correct and should NOT be changed.**

### 2.5 CMS System (CRITICAL — Must Prime Before Use)

All report text (domain summaries, recommendations, disclaimer) lives in Supabase `cms_blocks` table.
Admin edits at `/admin/content`. Format: `domain_note_{domain}_{grade}` e.g. `domain_note_vision_a_plus`.

**RULE:** Every page that reads CMS text MUST call `primeCmsBank()` from `lib/cms.ts` before rendering.
The CMS cache is a module-level singleton. Without priming, `getCmsText()` returns only hardcoded defaults.

**Variables in CMS text:** `{name}` = child's name, `{domain}` = competence name.

### 2.6 Report Immutability (migration 0041 — CRITICAL)

A completed report is **frozen**: `assessments.report_snapshot` (jsonb, write-once) holds the child as reported,
the scored result, the whole CMS text bank and the video/course cards. A frozen report renders from that and
**nothing live** — changing scoring, CMS text, cards or the child's profile never touches it.
- Built only by the server (`lib/report-snapshot-server.ts::freezeReport`, service role); the database refuses
  `report_snapshot` / `report_pdf_url` from any user identity, makes both write-once, and locks a frozen
  assessment's date, answers, stages, details and status (`guard_report_freeze`, `guard_frozen_responses`).
- When: `/api/notifications/report-ready` freezes first (no browser needed), then archives the PDF. A report
  that was never frozen is frozen the first time anyone opens it (`POST /api/reports/[id]/freeze`), or in bulk
  with `npx tsx scripts/freeze-reports.ts --apply`.
- The archived PDF (`report_pdf_url`, R2) is the frozen *design*: once it exists the A4 view shows it.
- `ReportDocument` seeds the CMS cache from `snapshot.cms` and reads cards through `FrozenReportContext`.
  Never add a new live read (CMS, bank, cards, profile) to the report without adding it to the snapshot
  (bump `REPORT_SNAPSHOT_VERSION` if the shape changes).
- Known limit: the narrative *templates* in `lib/narrative.ts` and the summary-card layout still run today's code
  over the frozen data; only the PDF freezes layout.

---

## 3. THE DATABASE SCHEMA (Key Tables)

```sql
children (id, profile_id, name, dob, gender, gestational_weeks, parent_name, parent_phone, parent_email, photo_url)
assessments (id, child_id, assessed_on, start_stage, stages_by_domain jsonb, details jsonb, status, completed_at, share_token)
responses (assessment_id, item_id, value 0|1)
cms_blocks (id text PK, content, description, updated_at)
course_recommendations (id, stage_id, title, subtitle, age_label, thumbnail_url, redirect_url, is_active, sort_order)
milestone_videos (id, stage_id, domain, title, description, redirect_url, thumbnail_url, is_active, sort_order)
-- franchise white-label (0037)
schools (+ status active|suspended, parent_payment parent_pays|school_covers, invited_at, invited_by)
school_brands (school_id PK, slug unique, is_active, display_name, logo_path, coordinator_name, coordinator_phone, intro_talk_url)
school_memberships (profile_id PK, school_id, status pending|approved|removed, decided_at, decided_by)
assessments (+ school_id, brand jsonb)   -- brand snapshot stamped on insert, never changed
assessments (+ covered_by_school)        -- 0039: set by the payment gate; free assessments never use a paid credit
children (+ reference)                   -- 0040: free text, printed on report page 1
-- 0040: a school SELECTs assessments where school_id = its id (plus that child and answers) via
--       school_owns_assessment()/school_owns_child(); report_contact(assessment) gives page 1's mobile/email.
```

**RLS Notes:**
- `assessments` UPDATE policy: user must own the child AND assessment must be `in_progress`.
  Migration `0022` fixed a bug where `status='in_progress'` check in `USING` prevented completing.
  The USING clause should NOT restrict to `in_progress` — only the WITH CHECK should.
- `cms_blocks`: Anyone can SELECT (public); only admins can INSERT/UPDATE.
- `children` table has `parent_name`, `parent_phone`, `parent_email` columns added in migration `0004`.
- `school_brands` is the public face of a school (anyone reads active rows); `schools` stays private.
  Only admins change `slug`/`is_active`/`status`/`parent_payment` (guard triggers, errcode 42501).
- `school_memberships` has no write policies: memberships are created by `handle_new_user()` from the
  sign-up's `school_slug` and decided only through `decide_membership()`.
- `assessments.brand` is set by the `stamp_assessment_school` trigger on insert and kept on update —
  that snapshot is what makes a school report immutable (§2.6). Never write it from the app.
- Payment (0039): `assessment_access(child_id)` → `covered | credit | pay` is the one answer the pay page uses,
  the same rule the insert gate applies. Never count payments against assessments in the app.
- Tests for these rules: `npm run test:db` (PGlite; `supabase/tests/*.test.sql`).

---

## 4. KNOWN BUGS & THEIR FIXES (Track status here)

| ID | Bug | File | Fix Status |
|----|-----|------|------------|
| B1 | Resume shows on completed assessments (RLS blocks UPDATE) | `supabase/migrations/0023_fix_completion_rls.sql` | ✅ Fixed — policy now allows owner + admin to update without status restriction |
| B2 | Red age line snapped to a phase boundary instead of the child's exact age | `components/ReportDocument.tsx`, `lib/stage.ts` | ✅ Fixed — exact corrected age is placed proportionally inside its chart box |
| B3 | CMS summaries never load in report | `components/ReportDocument.tsx`, `lib/cms.ts` | ✅ Fixed — `primeCmsBank()` now called with `cmsLoaded` state gate |
| B3b | CMS block IDs in DB were wrong (generic, not domain-specific) | `seed_cms.js`, `supabase/migrations/0024_seed_cms_blocks.sql` | ✅ Fixed — all 31 correct IDs seeded; run migration 0024 or `node seed_cms.js` |
| B4 | parentName not fetched from DB join | `lib/data/assessments.ts` | ✅ Fixed — all 3 mapping locations updated |
| B5 | Cell shading hardcoded at 50% instead of proportional | `components/ReportDocument.tsx` | ✅ Fixed — uses `score.percent * 100` clamped to 0-99 |
| B6 | MilestoneVideoRow never rendered in report | `components/ReportDocument.tsx` | ✅ Fixed — rendered after the domain summary when that competence is below its exact-age expectation |
| B7 | Duplicate buttons in CourseRow | `components/report/CourseRow.tsx` | ✅ Fixed — removed second button, added null fallback |
| B8 | Assessments showing A-- (0%) across all domains due to question bank ID mismatch and RLS lock | `lib/item-bank.ts`, `lib/scoring.ts`, `supabase/migrations/0029_fix_item_overrides_read_rls.sql` | ✅ Fixed — RLS unlocked for public select, dual-lookup logic in scoring engine matches both legacy & new bank IDs |
| B9 | Starting phase mapped to descending phase for all child ages (e.g. 3mo -> Phase II instead of III; 28mo -> Phase VIA instead of VIB) | `lib/stage.ts` | ✅ Fixed — evaluated against `stageStartMonths(stage)` instead of upper `averageMonths` |
| B10 | Overall grade demoted to A- or A despite high DQ (>100% or 122%) due to aggressive `worstDomain === "A--"` override | `lib/scoring.ts` | ✅ Fixed — overall status driven by overall percentage with 1-tier guardrail softening, never crashing >100% DQ to A- |
| B11 | Report typo "raise the DQ" instead of "raise the IQ" and squished ECCTRACTION PLAN banner | `components/ReportDocument.tsx`, `public/ECCTR.svg` | ✅ Fixed — corrected wording to "raise the IQ.", SVG viewBox cropped to artwork bounding box with `object-contain` |
| B12 | Security & UX improvements: /admin/content RBAC gate, school payment exemption, Razorpay load strategy, image downscaling, accessible toggle switches | `middleware.ts`, `supabase/migrations/0030_admin_content_and_schools.sql`, `app/layout.tsx`, `app/children/page.tsx`, `app/admin/(protected)/users/page.tsx` | ✅ Fixed — migration 0030 created, middleware updated, afterInteractive script, canvas compression, aria-labels |
| B13 | School assessment paywall blocker, JSONB write race conditions, and CMS stale cache | `app/children/[id]/pay/page.tsx`, `lib/data/assessments.ts`, `lib/cms.ts`, `components/ReportDocument.tsx` | ✅ Fixed — school accounts and active credits bypass paywall, async write queues serialize responses, cache invalidation wired |
| B14 | Age-relative scores and charts disagreed; overall grades could be demoted below their average | `lib/scoring.ts`, `components/ReportDocument.tsx` | ✅ Fixed — proportional 20-point box scoring, truthful cell fills, direct overall average |
| B15 | Low competency grades and summaries collapsed into one status; partial scores were rounded before averaging | `lib/scoring.ts`, `lib/narrative.ts`, CMS | ✅ Fixed — seven-tier age-line scale, unrounded calculation, dedicated CMS notes and migration 0031 |
| B16 | Zero-milestone competences still scored 72% (A-) because each missing box below the age line only cost 20 points | `lib/scoring.ts`, `docs/grading/grading_logic.md` | ✅ Fixed — space below the red line normalised to 100%; above-line boxes still +20 |

| B17 | 4 Dec review: recommendation did not name lagging milestones; disclaimer credited CDC/WHO instead of Glenn Doman; summary + QR fell below the chart when printed from narrow screens | `lib/scoring.ts::laggingMilestones()`, `lib/narrative.ts`, `components/ReportDocument.tsx`, `supabase/migrations/0032_report_recommendation_and_source_cms.sql`, `docs/printing-reports.md` | ✅ Fixed — CMS keys `report_lagging_recommendation` + `report_milestone_source`, box numbers on the chart, `print:flex-row` |
| B18 | 6 Dec review: share rule scored older children too harshly (each missed box weighed more than 20 points) | `lib/scoring.ts::combineLinePercent()`, `docs/grading/grading_logic.md` | ✅ Fixed — 20 points per missed box from 2.5 months, blended from 1 month; nothing achieved stays 0% |
| B19 | 6 Dec review: video cards pointed at achieved milestones; no consultation line for Very weak; recommendation listed milestones without a QR | `lib/scoring.ts::videoMilestones()`, `components/report/MilestoneVideoRow.tsx`, `lib/narrative.ts`, migration 0035 | ✅ Fixed — lowest unfilled boxes get the cards, with consultation and order lines |

### ⚠️ Action Required After These Fixes
1. **Apply migration 0023**: `npx supabase db push` — fixes the RLS policy
2. **Apply migration 0024**: `npx supabase db push` — seeds all correct CMS block IDs
3. **Apply migration 0030**: `npx supabase db push` — registers /admin/content and exempts schools from assessment payment gate
4. **Apply migration 0032**: `npx supabase db push` — seeds `report_lagging_recommendation` and `report_milestone_source` (the report falls back to the same default text until then)
5. **Apply migration 0033**: seeds the page-2 parent guide (`report_guide_title`, `report_guide_1`..`5`, `report_guide_legend`); the report falls back to the same default text until then
6. **Apply migration 0034**: adds the `domain_note_{domain}_a_minus_minus` blocks and updates the guide's page number
7. **Apply migration 0035**: seeds the two video-section notes (the report falls back to the same default text until then)
7a000. **Apply migration 0042** (seeds the Excellent wording; the report uses the same default text until then).
7a00. **Apply migration 0041**, deploy, then run `npx tsx scripts/freeze-reports.ts --apply` to freeze existing reports.
7a0. **Apply migration 0040**: `children.reference`, school read access to its own parents' reports, `report_contact()`, and the legend's "Excellent" line. The new code needs it.
7a. **Apply migrations 0037, 0038 + 0039 BEFORE deploying the franchise portal**: the admin Schools page and the
    auth provider read the new columns. Then follow `docs/school-portal-setup.md` (DNS, Vercel, env, auth redirect URLs).
8. **OR run**: `SUPABASE_SERVICE_ROLE_KEY=<key> node seed_cms.js` to seed CMS blocks directly
9. After seeding, edit block content in admin at `/admin/content`

---

## 5. RULES EVERY AGENT MUST FOLLOW

### 5.1 Security Rules
- **NEVER** write Supabase service-role key or any secret into any `.ts`/`.tsx`/`.js` file.
- All secrets live ONLY in `.env.local` (gitignored). Use `lib/supabase/env.ts` to access env vars.
- **NEVER** disable RLS on any table.
- **NEVER** add `for select using (true)` to a table containing PII (children, profiles, assessments, responses).
- **NEVER** bypass the `is_admin()` check for admin routes. All `/admin/*` routes must go through `app/admin/(protected)/layout.tsx`.
- Validate all user inputs server-side. The assessment page saves responses directly to Supabase — item IDs should match known item IDs from the bank.

### 5.2 Consistency Rules
- **NEVER** duplicate business logic between `lib/` and UI components. If you catch yourself computing a score or grade in a `.tsx` file, move it to `lib/`.
- **NEVER** hardcode report text in `.tsx` files. All editable text goes through `getCmsText()` with a sensible default fallback.
- **NEVER** change the scoring thresholds without updating `docs/grading/grading_logic.md`, `lib/scoring.ts`, CMS block descriptions, regression tests, and this scoring model section.
- **ALWAYS** use `stageForAge()` from `lib/stage.ts` — never implement stage-for-age inline in a component.
- **ALWAYS** use `summariseAge()` from `lib/age.ts` for age calculations — never compute months inline.
- Domain codes (`vision`, `auditory`, `tactile`, `mobility`, `language`, `hand`) are the canonical keys everywhere — in DB, in CMS block IDs, in scoring, in the report. Never introduce aliases.

- **Every** destructive or hard-to-undo action (delete, remove, suspend, reset a password) goes through the shared modal: `ConfirmDeleteButton` for a button, `useConfirm()` for a handler — both in `components/ui/ConfirmDialog.tsx`. Never `window.confirm()` (`tests/no-native-confirm.test.ts` enforces it).
- **NEVER** use images or raster graphics for UI components (like thumbnails or icons). **ALWAYS** use inline SVG icons to ensure crisp printing, scalability, and professional design.

### 5.3 Report Rules
- The report is **6 pages** of A4 (210mm × 297mm, `height: 297mm`). Never change the page count without design approval.
- Every page carries a "Page n of 6" footer (`A4Page pageNumber`). Page 1 lists Reference, Mobile Number and Email ID (`resolveReportContact()`: parent's own, or the guardian's for a school-owned child).
- Page 1: Cover + a compact details card (name header, then a two-column grid) · Page 2: Overall Spectrum Chart with the parent guide below it · Pages 3-5: Per-Competence (2 per page; the chart stretches to the milestone video cards) · Page 6: Overall result + recommended course + Disclaimer
- The **red dashed age line** must use `stageForAge(age.assessedMonths)` to find which row to draw on.
- The **spectrum chart shading** must be proportional to `score.percent` for the partial (current) phase — NOT hardcoded to 50%.
- The **mini-chart** on pages 4-6 must show Phase, Brain Stage name, and Time Frame columns.
- `MilestoneVideoRow` shows the boxes chosen by `videoMilestones()`: unfilled below the age line, lowest first, two at most (only the lowest for Very weak or worse). The overall recommendation names the same numbers.
- `CourseRow` appears only on page 6 (final recommendation).
- **School-branded variant** (`record.brand` set — the snapshot, never the viewer's brand): school logo and
  `public/ECCTR.svg` on page 1, `reportTitle()` without KAUSHALYA, `guidePoint5()` on page 2, and on page 6
  `schoolRecommendation()` + intro-talk QR replace the KGKP paragraph and `CourseRow`. Every text on a branded
  report passes through `whiteLabel()` in `lib/narrative.ts`. KDSP and Kaushalya must never appear on it.

### 5.4 CMS Rules
- All domain notes are keyed as: `domain_note_{domainCode}_{grade}` where grade is `a_plus_plus`, `a_plus`, `a`, `a_minus`, `a_minus_minus`, `very_weak`, `extremely_weak`, or `severely_weak`.
- The disclaimer is keyed as: `report_disclaimer`; its milestone-source line as `report_milestone_source`.
- The per-competence video notes are keyed `report_medical_consultation` (`{name}`, `{domain}`) and `report_milestone_order` (`{lower}`, `{higher}`).
- The lagging-milestones recommendation is keyed as `report_lagging_recommendation` (variables `{name}`, `{milestones}`, `{plural}`).
- School report keys (0038): `report_title_school` (`{name}`, `{phase}`), `report_guide_title_school`,
  `report_guide_5_school` and `report_school_recommendation` (`{name}`, `{school}`, `{coordinator_phone}`).
- **Excellent** (a score above 140%, 0042): `domain_note_{domainCode}_excellent` per competence and
  `report_overall_summary_excellent` overall. `domainNote()` / `overallSummary()` pick them whenever
  `scoreDisplay()` says `excellent`; the stored status stays A++.
- The admin "Report Narratives" page never shows a raw key: titles, groups and "where this prints" come from
  `lib/admin/cms-labels.ts::describeBlock()`. A new CMS key needs an entry there too (unknown keys fall back
  to a sentence-cased title under "Other").
- The overall headline is generated by `lib/narrative.ts::headline()` — NOT from CMS (it's too dynamic).
- **Before adding a new CMS key**, add the seed row to `scripts/seed_cms.js` AND to a new migration.
- CMS variables: `{name}` and `{domain}` are always available. Add others only if you update `getCmsText()`.

### 5.5 Migration Rules
- **NEVER** edit existing migrations. Always add a new migration file with the next sequence number.
- Migration files live in `supabase/migrations/`. Format: `NNNN_description.sql`.
- After adding a migration, update this file's "Database Schema" section if the schema changed.
- Always test migrations against the local Supabase instance before pushing.

---

## 6. FILE MAP (Where Things Live)

```
lib/stage.ts              → stageForAge() — stage from child age
lib/age.ts                → summariseAge() — age calculation with prematurity correction
lib/scoring.ts            → scoreAssessment() — the eight-tier age-line scoring engine
lib/narrative.ts          → headline(), domainNote(), DISCLAIMER — reads CMS via getCmsText()
lib/cms.ts                → primeCmsBank(), getCmsText() — CMS cache singleton
lib/naming.ts             → reportName(), phaseLabel() — display strings
lib/item-bank.ts          → liveItemsFor(), primeItemBank() — live question bank with DB overrides
lib/store.ts              → re-exports lib/data/assessments.ts and lib/data/children.ts
lib/data/assessments.ts   → getAssessment(), createAssessment(), completeAssessment(), etc.
lib/data/children.ts      → getChild(), createChild(), listChildren(), etc.
lib/data/course-recommendations.ts → getCourseRecommendations(), admin CRUD
lib/data/milestone-videos.ts       → getMilestoneVideos(), admin CRUD

content/stages.ts         → BRAIN_STAGES (9 stages, their averageMonths, superiorMonths, slowMonths)
content/domains.ts        → DOMAINS (6 competences), INPUT_DOMAINS, OUTPUT_DOMAINS
content/items.ts          → shipped item bank (overrideable via DB)

components/ReportDocument.tsx      → The full 6-page A4 report renderer
components/report/CourseRow.tsx    → Course recommendation card (page 6 only)
components/report/MilestoneVideoRow.tsx → Video recommendation with QR (pages 3-5)

app/assessment/[id]/page.tsx       → The question walk (intro → questions → finish)
app/children/[id]/page.tsx         → Child profile + assessment history
app/children/page.tsx              → Family roster
app/report/[id]/page.tsx           → Report viewer (wraps ReportDocument)
app/admin/(protected)/content/page.tsx   → CMS editor for domain notes
app/admin/(protected)/courses/page.tsx   → Course recommendation CMS
app/admin/(protected)/milestone-videos/page.tsx → Video recommendation CMS

supabase/migrations/      → ALL schema changes (append only, never edit)
supabase/tests/           → SQL tests run by `npm run test:db` (PGlite + Supabase stubs in tests/harness)

lib/origin.ts             → originOf(): school_added | school_link | direct — the profile tag (components/OriginTag.tsx), never on a report
lib/branding.ts           → brand types, slug rules (RESERVED_SLUGS mirrors SQL), validation, logo paths (whiteLabel() is in lib/narrative.ts)
lib/school-host.ts        → school host detection, rewrites (/ → /school-portal, /<slug> → /s/<slug>), redirects
lib/data/school-brand.ts  → brand + membership calls (getMyBrand, updateMyBrand, uploadLogo, decideMember, admin*)
lib/school-invite.ts      → invite request validation; lib/email/school-invite.ts → white-label invite email
components/brand/         → BrandOverride/useBrand (screen's brand), BrandMark, school footer
app/school-portal/        → school landing page (school host /); sign-in at app/school-portal/sign-in (school host /join)
app/s/[slug]/             → a school's parent landing + join (school host /<slug>); brand resolved server-side
app/school/branding|parents → school portal tabs
components/admin/SchoolFranchisePanel.tsx → admin brand, payment mode, suspend
```

---

## 7. ENVIRONMENT VARIABLES

```bash
NEXT_PUBLIC_SUPABASE_URL=       # Supabase project URL
NEXT_PUBLIC_SUPABASE_ANON_KEY=  # Supabase anon/public key
SUPABASE_SERVICE_ROLE_KEY=      # Server-only, never expose to client
RAZORPAY_KEY_ID=                # Payment gateway
RAZORPAY_KEY_SECRET=            # Server-only
R2_ACCOUNT_ID=                  # Cloudflare account ID (from R2 dashboard)
R2_ACCESS_KEY_ID=               # R2 API token "Access Key ID"
R2_SECRET_ACCESS_KEY=           # R2 API token "Secret Access Key"
R2_BUCKET_NAME=                 # R2 bucket name (e.g. "kgkp-reports")
R2_PUBLIC_DOMAIN=               # Public custom domain for bucket (e.g. "https://reports.kaushalya.in")
NEXT_PUBLIC_SCHOOL_HOST=        # Franchise school host, e.g. "school.kaushalyageniuskid.com" (unset = off)
SENDGRID_API_KEY=               # School invite emails (server-only)
SENDGRID_FROM_EMAIL=
```

---

## 8. RUNNING THE PROJECT

```bash
npm run dev          # Start dev server at localhost:3000
npm run build        # Production build (must pass before any PR)
npm run test         # Run tests in tests/
npm run test:db      # Run SQL tests (supabase/tests) against every migration, in PGlite
npx supabase db push # Apply pending migrations to linked Supabase project
npx supabase start   # Start local Supabase (Docker required)
```

---

## 9. CURRENT SPRINT — ACTIVE WORK

**Goal:** Fix all 7 bugs (B1-B7), wire up CMS end-to-end, make reports immutable-ready.

**Do NOT:**
- Change the scoring algorithm without explicit user instruction
- Add new pages/routes without explicit user instruction
- Change BRAIN_STAGES data without clinical approval
- Remove the `primeCmsBank()` call from ReportDocument — it must stay

**DO:**
- Always run `npm run build` and verify it passes after changes
- Keep AGENTS.md updated as bugs are fixed (update the Fix Status column above)
