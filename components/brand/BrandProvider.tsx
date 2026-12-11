"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/auth/provider";
import { SCHOOL_PORTAL_BRAND, screenBrand, type BrandSnapshot } from "@/lib/branding";
import { setBrandTitle } from "@/lib/document-title";

export { SCHOOL_PORTAL_BRAND };

/**
 * Which brand this screen is in.
 *
 * By default it is the signed-in account's (a school's own, a member
 * parent's school, or null = KDSP — see getMyBrand). A page that knows better
 * wraps itself in <BrandOverride>: a school's public landing page (no one is
 * signed in yet), the neutral school sign-in, and reports, which always show
 * the brand captured on their assessment — never the viewer's.
 */

const OVERRIDE_NONE = Symbol("no-override");
type OverrideValue = BrandSnapshot | null | typeof OVERRIDE_NONE;

const BrandContext = createContext<OverrideValue>(OVERRIDE_NONE);

/** Set once by the root layout from the request's host (server-side). */
const SchoolHostContext = createContext(false);

export function SchoolHostProvider({ onSchoolHost, children }: { onSchoolHost: boolean; children: ReactNode }) {
  return <SchoolHostContext.Provider value={onSchoolHost}>{children}</SchoolHostContext.Provider>;
}

export function BrandOverride({ brand, children }: { brand: BrandSnapshot | null; children: ReactNode }) {
  return <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>;
}

export function useBrand(): BrandSnapshot | null {
  const override = useContext(BrandContext);
  const onSchoolHost = useContext(SchoolHostContext);
  const { profile } = useAuth();
  return screenBrand({
    override: override === OVERRIDE_NONE ? undefined : override,
    profileBrand: profile?.brand,
    onSchoolHost,
  });
}

/**
 * Keeps the browser tab white-label: the root metadata title names KDSP, so a
 * branded screen replaces it with the school's name.
 */
export function BrandTitle() {
  const brand = useBrand();
  useEffect(() => {
    if (brand) setBrandTitle(brand.displayName);
  }, [brand]);
  return null;
}
