/**
 * Validation for onboarding a franchise school (POST /api/admin/invite-school).
 * Pure so the route stays thin and the rules are unit-tested.
 */
import { isValidSlug, type Result } from "@/lib/branding";
import type { ParentPayment } from "@/lib/supabase/database.types";

export interface InviteSchoolRequest {
  email: string;
  password: string;
  schoolName: string;
  contactName: string;
  contactPhone: string;
  /** null → the server suggests one from the school name. */
  slug: string | null;
  parentPayment: ParentPayment;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function parseInviteSchool(body: unknown): Result<InviteSchoolRequest> {
  if (!body || typeof body !== "object") return { ok: false, error: "Invalid request." };
  const b = body as Record<string, unknown>;

  const email = text(b.email).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "A valid email is required." };

  const password = typeof b.password === "string" ? b.password : "";
  if (password.length < 8) return { ok: false, error: "Password must be at least 8 characters." };

  const schoolName = text(b.schoolName);
  if (!schoolName) return { ok: false, error: "School name is required." };
  if (schoolName.length > 120) return { ok: false, error: "School name is too long." };

  const slugRaw = text(b.slug);
  if (slugRaw && !isValidSlug(slugRaw)) {
    return { ok: false, error: "The school link must be 3–40 lowercase letters, digits or hyphens, and not a reserved word." };
  }

  const mode = b.parentPayment ?? "parent_pays";
  if (mode !== "parent_pays" && mode !== "school_covers") {
    return { ok: false, error: "Payment mode must be parent_pays or school_covers." };
  }

  return {
    ok: true,
    value: {
      email,
      password,
      schoolName,
      contactName: text(b.contactName).slice(0, 120),
      contactPhone: text(b.contactPhone).slice(0, 40),
      slug: slugRaw || null,
      parentPayment: mode,
    },
  };
}
