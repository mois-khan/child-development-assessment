import type { MembershipStatus, ParentPayment } from "@/lib/supabase/database.types";

/**
 * What a school may do with one of its parents. The database enforces the
 * same rules (decide_membership(), 0037); this only decides which buttons
 * to show. Approval matters only when the school pays — a parent_pays
 * school's parents are approved on sign-up.
 */
export function memberActions(
  status: MembershipStatus,
  parentPayment: ParentPayment,
): { approve: boolean; remove: boolean; restore: boolean } {
  return {
    approve: status === "pending" && parentPayment === "school_covers",
    remove: status !== "removed",
    restore: status === "removed",
  };
}

export function summariseMembers(members: { status: MembershipStatus }[]): Record<MembershipStatus, number> {
  const out: Record<MembershipStatus, number> = { pending: 0, approved: 0, removed: 0 };
  for (const m of members) out[m.status] += 1;
  return out;
}

/** A suspended school may not use its portal (it sees a locked screen). */
export function schoolLocked(
  account: { accountType: string; school: { status: string } | null } | null,
): boolean {
  return account?.accountType === "school" && account.school?.status === "suspended";
}

/** One finished report a school may open (assessments the school owns, 0040). */
export interface SchoolReport {
  assessmentId: string;
  childId: string;
  childName: string;
  /** The owning parent's profile id. */
  parentId: string;
  assessedOn: string;
  completedAt: string | null;
}

/**
 * Finished reports grouped under their parent, newest first. The school's own
 * students (children it owns itself) are not "parents' reports" and are left
 * out, as is anything not yet completed.
 */
export function reportsByParent(reports: SchoolReport[], schoolId: string): Record<string, SchoolReport[]> {
  const grouped: Record<string, SchoolReport[]> = {};
  for (const r of reports) {
    if (!r.completedAt || r.parentId === schoolId) continue;
    (grouped[r.parentId] ??= []).push(r);
  }
  for (const list of Object.values(grouped)) {
    list.sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  }
  return grouped;
}
