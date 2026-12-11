"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/provider";
import { decideMember, listMySchoolMembers, type SchoolMember } from "@/lib/data/school-brand";
import { memberActions, summariseMembers } from "@/lib/school-members";
import type { MembershipStatus } from "@/lib/supabase/database.types";
import { SchoolTabs, SuspendedNotice } from "@/components/school/SchoolTabs";
import { Badge, Button, Card, Footer, LoadError, Section, Shell, TopBar } from "@/components/ui";

const STATUS: Record<MembershipStatus, { label: string; tone: "warn" | "success" | "neutral" }> = {
  pending: { label: "Awaiting approval", tone: "warn" },
  approved: { label: "Approved", tone: "success" },
  removed: { label: "Removed", tone: "neutral" },
};

/**
 * Parents who signed up through the school's link. The school sees who they
 * are and how far they've got — not their children's reports (those stay
 * between the parent and the programme; see the design doc, open question b).
 * When the school covers payment, it approves each parent before their
 * assessments are free.
 */
export default function SchoolParentsPage() {
  const { profile } = useAuth();
  const payment = profile?.school?.parentPayment ?? "parent_pays";
  const suspended = profile?.school?.status === "suspended";

  const [members, setMembers] = useState<SchoolMember[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    listMySchoolMembers()
      .then(setMembers)
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    if (profile) load();
  }, [profile, load]);

  async function decide(m: SchoolMember, status: "approved" | "removed") {
    if (status === "removed" && !window.confirm(`Remove ${m.fullName || m.email} from your school? Their new reports will no longer carry your branding.`)) {
      return;
    }
    setBusy(m.profileId);
    setError(null);
    try {
      await decideMember(m.profileId, status);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't update this parent.");
    } finally {
      setBusy(null);
    }
  }

  const counts = members ? summariseMembers(members) : null;

  return (
    <>
      <TopBar />
      <main className="pb-4">
        <SchoolTabs />
        {suspended && <SuspendedNotice />}
        <Section size="sm">
          <Shell width="wide">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2>Parents</h2>
                <p className="mt-2 max-w-[60ch] text-sm text-ink-2">
                  {payment === "school_covers"
                    ? "Your school covers these parents' assessments. Approve each parent you recognise; until then they can still pay for themselves."
                    : "Parents pay for their own assessments. Everyone who signs up through your link is listed here."}
                </p>
              </div>
              {counts && (
                <div className="flex gap-2">
                  {counts.pending > 0 && <Badge tone="warn">{counts.pending} awaiting approval</Badge>}
                  <Badge tone="success">{counts.approved} approved</Badge>
                </div>
              )}
            </div>

            {error && (
              <p role="alert" className="mt-4 text-sm font-semibold" style={{ color: "var(--st-consult)" }}>
                {error}
              </p>
            )}

            <Card variant="clay" className="mt-6 overflow-x-auto p-0">
              {failed ? (
                <div className="p-6">
                  <LoadError onRetry={load} />
                </div>
              ) : members === null ? (
                <p className="p-6 text-ink-2">Loading…</p>
              ) : members.length === 0 ? (
                <p className="p-6 text-ink-2">
                  No parents yet. Share your sign-up link from the Branding tab.
                </p>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line text-xs uppercase tracking-wide text-ink-3">
                    <tr>
                      <th className="px-4 py-3">Parent</th>
                      <th className="px-4 py-3">Phone</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Children</th>
                      <th className="px-4 py-3 text-right">Reports</th>
                      <th className="px-4 py-3">Joined</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => {
                      const can = memberActions(m.status, payment);
                      const disabled = busy === m.profileId || suspended;
                      return (
                        <tr key={m.profileId} className="border-b border-line last:border-0">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-ink">{m.fullName || "—"}</div>
                            <div className="text-ink-3">{m.email}</div>
                          </td>
                          <td className="px-4 py-3">{m.phone || "—"}</td>
                          <td className="px-4 py-3">
                            <Badge tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Badge>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">{m.childrenCount}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{m.completedAssessments}</td>
                          <td className="px-4 py-3 text-ink-3">
                            {new Date(m.joinedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex justify-end gap-2">
                              {can.approve && (
                                <Button size="sm" disabled={disabled} onClick={() => decide(m, "approved")}>
                                  Approve
                                </Button>
                              )}
                              {can.restore && (
                                <Button size="sm" variant="secondary" disabled={disabled} onClick={() => decide(m, "approved")}>
                                  Restore
                                </Button>
                              )}
                              {can.remove && (
                                <Button size="sm" variant="ghost" disabled={disabled} onClick={() => decide(m, "removed")}>
                                  Remove
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </Card>
          </Shell>
        </Section>
      </main>
      <Footer />
    </>
  );
}
