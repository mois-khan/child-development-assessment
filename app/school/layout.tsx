"use client";

import type { ReactNode } from "react";
import { BrandOverride, SCHOOL_PORTAL_BRAND } from "@/components/brand/BrandProvider";
import { Button, Shell, TopBar } from "@/components/ui";
import { useAuth } from "@/lib/auth/provider";
import { schoolLocked } from "@/lib/school-members";

/**
 * A suspended school is locked out of its whole portal: students, parents
 * and branding. Its brand is already off (getMyBrand returns null), so the
 * locked screen wears the neutral portal mark — never KDSP's.
 */
export default function SchoolLayout({ children }: { children: ReactNode }) {
  const { profile, signOut } = useAuth();
  if (!schoolLocked(profile)) return <>{children}</>;
  return (
    <BrandOverride brand={SCHOOL_PORTAL_BRAND}>
      <TopBar />
      <main>
        <Shell width="narrow">
          <div role="alert" className="mt-16 text-center">
            <h1>This school account is paused</h1>
            <p className="mt-3 text-[color:var(--ink-soft)]">
              Please contact the programme team to reactivate it.
            </p>
            <div className="mt-8">
              <Button variant="secondary" onClick={() => void signOut()}>Sign out</Button>
            </div>
          </div>
        </Shell>
      </main>
    </BrandOverride>
  );
}
