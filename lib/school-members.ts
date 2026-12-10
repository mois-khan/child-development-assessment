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
