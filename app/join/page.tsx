"use client";

import { Suspense } from "react";
import { AuthForm } from "@/components/auth/AuthForm";

/**
 * One page, two modes. Creating an account and signing in are the same
 * decision from the parent's side — "let me in" — and splitting them across
 * two routes just adds a navigation between someone and the thing they came
 * to do. The form itself lives in components/auth/AuthForm.tsx, shared with
 * the school-host pages.
 */
export default function JoinPage() {
  return (
    <Suspense fallback={null}>
      <AuthForm />
    </Suspense>
  );
}
