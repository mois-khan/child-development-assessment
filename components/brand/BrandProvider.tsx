"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/auth/provider";
import type { BrandSnapshot } from "@/lib/branding";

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

/** Neutral mark for school-host screens before a school is known. */
export const SCHOOL_PORTAL_BRAND: BrandSnapshot = {
  displayName: "School Portal",
  logoPath: null,
  coordinatorName: "",
  coordinatorPhone: "",
  introTalkUrl: null,
};

export function BrandOverride({ brand, children }: { brand: BrandSnapshot | null; children: ReactNode }) {
  return <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>;
}

export function useBrand(): BrandSnapshot | null {
  const override = useContext(BrandContext);
  const { profile } = useAuth();
  return override === OVERRIDE_NONE ? (profile?.brand ?? null) : override;
}

/**
 * Keeps the browser tab white-label: the root metadata title names KDSP, so a
 * branded screen replaces it with the school's name.
 */
export function BrandTitle() {
  const brand = useBrand();
  useEffect(() => {
    if (brand) document.title = brand.displayName;
  }, [brand]);
  return null;
}
