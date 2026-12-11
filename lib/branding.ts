/**
 * School branding (franchise white-label) — the one module that knows what a
 * brand is and the rules around it. Pages, middleware and the report read
 * brands through here; none of them decide a rule themselves.
 *
 * Two shapes:
 *   - Brand: a school's live public face (school_brands row), used by the
 *     school host's pages and the school portal.
 *   - BrandSnapshot: what an assessment captured at creation
 *     (assessments.brand). Reports render ONLY the snapshot, so a later logo
 *     change never alters an issued report (AGENTS.md §2.6).
 * `null` everywhere means "no school": the standard KDSP experience.
 *
 * Schema: supabase/migrations/0037_school_franchise.sql.
 */

export interface BrandSnapshot {
  displayName: string;
  logoPath: string | null;
  coordinatorName: string;
  coordinatorPhone: string;
  introTalkUrl: string | null;
}

export interface Brand extends BrandSnapshot {
  schoolId: string;
  slug: string;
}

/** Bucket that holds school logos (public read, insert-only). */
export const LOGO_BUCKET = "school-logos";

export const LOGO_MAX_BYTES = 1024 * 1024;

export const LOGO_TYPES = {
  "image/svg+xml": "svg",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
} as const;

export type LogoExt = (typeof LOGO_TYPES)[keyof typeof LOGO_TYPES];

/**
 * Slugs that would shadow a route or file on the school host. Must equal the
 * list in public.is_reserved_school_slug() (0037) — tests/branding.test.ts
 * checks both that and that every app/ and public/ folder is listed.
 */
export const RESERVED_SLUGS: readonly string[] = [
  "admin", "api", "auth", "join", "login", "logout", "school", "school-portal",
  "schools", "s", "report", "share", "settings", "dashboard", "children",
  "assessment", "parent", "profile", "start", "assets", "static", "_next",
  "public", "www", "app", "favicon-ico", "robots-txt", "sitemap-xml",
  "manifest", "sw", "icons", "images",
];

const SLUG_SHAPE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

export function isValidSlug(slug: string): boolean {
  return SLUG_SHAPE.test(slug) && !RESERVED_SLUGS.includes(slug);
}

/**
 * A link name for a new school: its name lowercased and hyphenated; when the
 * name has no usable latin letters (e.g. written in Devanagari), is too short
 * or reserved, `school-<first 8 of fallbackId>`; `-2`, `-3`… when taken.
 * Mirrors the backfill in 0037.
 */
export function suggestSlug(name: string, taken: ReadonlySet<string>, fallbackId?: string): string {
  let base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36)
    .replace(/-+$/g, "");
  if (!isValidSlug(base)) {
    const id = (fallbackId ?? randomHex(8)).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8);
    base = `school-${id}`;
  }
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

function randomHex(length: number): string {
  let out = "";
  while (out.length < length) out += Math.floor(Math.random() * 16).toString(16);
  return out;
}

/** Public URL of a logo object, or null when the brand has none. */
export function logoUrl(logoPath: string | null): string | null {
  if (!logoPath) return null;
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  return `${base}/storage/v1/object/public/${LOGO_BUCKET}/${logoPath
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

/** A fresh object name per upload, so a snapshotted logo is never overwritten. */
export function logoObjectPath(schoolId: string, ext: LogoExt, now: number = Date.now()): string {
  return `${schoolId}/logo-${now}.${ext}`;
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const optional = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

/** assessments.brand (snake_case JSON) → BrandSnapshot; null if absent or malformed. */
export function snapshotFromRow(json: unknown): BrandSnapshot | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const r = json as Record<string, unknown>;
  const displayName = str(r.display_name).trim();
  if (!displayName) return null;
  return {
    displayName,
    logoPath: optional(r.logo_path),
    coordinatorName: str(r.coordinator_name),
    coordinatorPhone: str(r.coordinator_phone),
    introTalkUrl: optional(r.intro_talk_url),
  };
}

/** school_brands row → Brand. */
export function brandFromRow(row: {
  school_id: string;
  slug: string;
  display_name: string;
  logo_path: string | null;
  coordinator_name: string;
  coordinator_phone: string;
  intro_talk_url: string | null;
}): Brand {
  return {
    schoolId: row.school_id,
    slug: row.slug,
    displayName: row.display_name,
    logoPath: row.logo_path || null,
    coordinatorName: row.coordinator_name,
    coordinatorPhone: row.coordinator_phone,
    introTalkUrl: row.intro_talk_url || null,
  };
}

export type BrandMark =
  | { kind: "kdsp" }
  | { kind: "logo"; src: string; alt: string }
  | { kind: "text"; text: string };

/** What to draw where the app/report shows its mark. */
export function brandMarkFor(b: BrandSnapshot | null): BrandMark {
  if (!b) return { kind: "kdsp" };
  const src = logoUrl(b.logoPath);
  return src ? { kind: "logo", src, alt: b.displayName } : { kind: "text", text: b.displayName };
}

// ─── validation shared by the school portal, admin UI and API ──────────────

export interface BrandPatch {
  slug?: string;
  displayName?: string;
  coordinatorName?: string;
  coordinatorPhone?: string;
  introTalkUrl?: string | null;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const LIMITS = { displayName: 120, coordinatorName: 120, coordinatorPhone: 40, introTalkUrl: 500 } as const;

/** Trim and check a brand edit; `introTalkUrl: ""` clears it. */
export function validateBrandPatch(patch: BrandPatch): Result<BrandPatch> {
  const out: BrandPatch = {};
  if (patch.slug !== undefined) {
    const slug = patch.slug.trim();
    if (!isValidSlug(slug)) {
      return { ok: false, error: "The link must be 3–40 lowercase letters, digits or hyphens, and not a reserved word." };
    }
    out.slug = slug;
  }
  for (const key of ["displayName", "coordinatorName", "coordinatorPhone"] as const) {
    const v = patch[key];
    if (v === undefined) continue;
    const t = v.trim();
    if (t.length > LIMITS[key]) return { ok: false, error: `${label(key)} is too long.` };
    if (key === "displayName" && !t) return { ok: false, error: "School name can't be empty." };
    out[key] = t;
  }
  if (patch.introTalkUrl !== undefined) {
    const t = (patch.introTalkUrl ?? "").trim();
    if (!t) out.introTalkUrl = null;
    else if (t.length > LIMITS.introTalkUrl || !/^https:\/\/[^\s]+$/.test(t)) {
      return { ok: false, error: "The intro talk link must be a full https:// address." };
    } else out.introTalkUrl = t;
  }
  return { ok: true, value: out };
}

function label(key: "displayName" | "coordinatorName" | "coordinatorPhone"): string {
  return { displayName: "School name", coordinatorName: "Coordinator name", coordinatorPhone: "Coordinator phone" }[key];
}

/** Mirrors the bucket limits so a bad file is refused before upload. */
export function checkLogoFile(file: { type: string; size: number }): { ok: true; ext: LogoExt } | { ok: false; error: string } {
  const ext = (LOGO_TYPES as Record<string, LogoExt | undefined>)[file.type];
  if (!ext) return { ok: false, error: "Use an SVG, PNG, JPEG or WebP image." };
  if (file.size <= 0) return { ok: false, error: "That file is empty." };
  if (file.size > LOGO_MAX_BYTES) return { ok: false, error: "The logo must be 1 MB or smaller." };
  return { ok: true, ext };
}

/** Neutral mark for school-host screens when no school is known. */
export const SCHOOL_PORTAL_BRAND: BrandSnapshot = {
  displayName: "School Portal",
  logoPath: null,
  coordinatorName: "",
  coordinatorPhone: "",
  introTalkUrl: null,
};

/**
 * Which brand a screen is in. `override` is undefined when the page sets
 * none (null = an explicit KDSP override). The school host is white-label
 * whoever is signed in — and while no one is loaded yet — so KDSP (null) is
 * a fallback only on the main host.
 */
export function screenBrand(input: {
  override: BrandSnapshot | null | undefined;
  profileBrand: BrandSnapshot | null | undefined;
  onSchoolHost: boolean;
}): BrandSnapshot | null {
  if (input.override !== undefined) return input.override;
  return input.profileBrand ?? (input.onSchoolHost ? SCHOOL_PORTAL_BRAND : null);
}
