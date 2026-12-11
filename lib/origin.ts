/**
 * How a student or a parent came to the platform. Shown as a small tag on
 * profiles (never on a report): the school's student list, a child's profile,
 * the parents table and the account page.
 *
 *   school_added  the school's own account added them (a student it owns)
 *   school_link   a parent signed up through the school's link; so are their children
 *   direct        signed up on their own, no school
 */
export type Origin = "school_added" | "school_link" | "direct";

export const ORIGIN_LABEL: Record<Origin, string> = {
  school_added: "Added by school",
  school_link: "Via school link",
  direct: "Direct sign-up",
};

export function originOf(input: {
  /** The profile that owns the child, or the parent themself. */
  ownerId: string;
  /** The school account looking at it, if the viewer is one. */
  schoolId?: string | null;
  /** The owner joined a school through its link (a parent with a school brand / membership). */
  ownerIsMember?: boolean;
}): Origin {
  if (input.schoolId && input.ownerId === input.schoolId) return "school_added";
  if (input.ownerIsMember) return "school_link";
  return "direct";
}
