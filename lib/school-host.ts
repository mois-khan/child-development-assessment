/**
 * The school host (white-label franchise portal) — routing rules, kept pure
 * so middleware.ts stays thin and every rule is unit-tested.
 *
 * One host for every franchise school (spec approach A):
 *   school.<domain>/            → school landing page       (/school-portal)
 *   school.<domain>/join        → school staff sign-in      (/school-portal/sign-in)
 *   school.<domain>/<slug>      → that school's parent page (/s/<slug>)
 *   school.<domain>/<slug>/join → parent sign-up            (/s/<slug>/join)
 * Everything else (/dashboard, /school, /report/…) is the same app, rendered
 * with the signed-in account's brand.
 *
 * NEXT_PUBLIC_SCHOOL_HOST unset → the feature is dormant: no rewrites, no
 * redirects, KDSP behaves exactly as before.
 */

import { isValidSlug } from "@/lib/branding";

export function configuredSchoolHost(): string | null {
  const h = process.env.NEXT_PUBLIC_SCHOOL_HOST?.trim().toLowerCase();
  return h ? h : null;
}

const stripPort = (h: string) => h.replace(/:\d+$/, "");

/** Does this request's Host header belong to the school portal? */
export function isSchoolHost(host: string | null, schoolHost: string | null = configuredSchoolHost()): boolean {
  if (!host || !schoolHost) return false;
  const h = host.trim().toLowerCase();
  const s = schoolHost.trim().toLowerCase();
  // An explicit port in the config (dev: school.localhost:3000) must match;
  // otherwise compare host names only (proxies add :443).
  return /:\d+$/.test(s) ? h === s : stripPort(h) === s;
}

/** Internal path to serve for a school-host path, or null to pass through. */
export function routeSchoolHost(pathname: string): { rewrite: string } | null {
  if (pathname === "/") return { rewrite: "/school-portal" };
  if (pathname === "/join") return { rewrite: "/school-portal/sign-in" };
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0 || parts.length > 2) return null;
  const [slug, rest] = parts;
  if (!isValidSlug(slug)) return null;
  if (rest === undefined) return { rewrite: `/s/${slug}` };
  if (rest === "join") return { rewrite: `/s/${slug}/join` };
  return null;
}

/**
 * Where a signed-in account found on the MAIN host belongs on the school
 * host, or null when it is a KDSP account. School users never see KDSP.
 */
export function mainHostRedirect(account: { isSchool: boolean; memberSlug: string | null }): string | null {
  if (account.isSchool) return "/school";
  if (account.memberSlug) return `/${account.memberSlug}`;
  return null;
}

/** Absolute URL on the school host; null when no school host is configured. */
export function schoolHostUrl(path: string, schoolHost: string | null = configuredSchoolHost()): string | null {
  if (!schoolHost) return null;
  const local = /^(?:[^.]+\.)?localhost(?::\d+)?$/.test(schoolHost);
  return `${local ? "http" : "https"}://${schoolHost}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * The public school-host path for an internal school page reached directly
 * (e.g. on the main host), or null when the path is not a school page.
 */
export function publicSchoolPath(pathname: string): string | null {
  if (pathname === "/school-portal") return "/";
  if (pathname === "/school-portal/sign-in") return "/join";
  const m = pathname.match(/^\/s\/([^/]+)(\/join)?\/?$/);
  if (!m || !isValidSlug(m[1])) return null;
  return `/${m[1]}${m[2] ?? ""}`;
}
