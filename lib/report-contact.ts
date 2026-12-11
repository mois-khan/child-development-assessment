/**
 * Whose mobile number and email go on page 1 of a report (client, 11 Dec):
 * a parent's report carries the parent's own; a school-owned child's report
 * carries the guardian's, because the school's login is not the family.
 */
export interface ReportAccount {
  accountType: string;
  phone: string;
  email: string;
}

export interface ReportContact {
  phone: string;
  email: string;
}

export function resolveReportContact(
  account: ReportAccount | null,
  child: { parentPhone?: string; parentEmail?: string },
): ReportContact {
  const guardian = { phone: child.parentPhone ?? "", email: child.parentEmail ?? "" };
  // The owner's profile is unreadable to some viewers; use what the child row carries.
  if (!account || account.accountType === "school") return guardian;
  return { phone: account.phone ?? "", email: account.email ?? "" };
}
