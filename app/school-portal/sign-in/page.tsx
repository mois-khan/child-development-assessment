"use client";

import { Suspense } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { BrandOverride, SCHOOL_PORTAL_BRAND } from "@/components/brand/BrandProvider";

/**
 * school.<domain>/join — sign-in for school staff accounts. Neutral: no school
 * is known yet, and KDSP is never shown on the school host.
 */
export default function SchoolPortalSignIn() {
  return (
    <BrandOverride brand={SCHOOL_PORTAL_BRAND}>
      <Suspense fallback={null}>
        <AuthForm allowSignUp={false} nav={false} />
      </Suspense>
    </BrandOverride>
  );
}
