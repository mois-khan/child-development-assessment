"use client";

import { Suspense, use } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { schoolHostUrl } from "@/lib/school-host";

/**
 * school.<domain>/<slug>/join — a parent signs up (or in) under this school.
 * The layout has already resolved the brand (or 404'd).
 */
export default function SchoolJoin({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return (
    <Suspense fallback={null}>
      <AuthForm schoolSlug={slug} emailRedirectTo={schoolHostUrl(`/${slug}`) ?? undefined} nav={false} />
    </Suspense>
  );
}
