"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/provider";
import { decideMember, listMySchoolMembers, listMySchoolReports, type SchoolMember } from "@/lib/data/school-brand";
import { memberActions, reportsByParent, summariseMembers, type SchoolReport } from "@/lib/school-members";
import Link from "next/link";
import type { MembershipStatus } from "@/lib/supabase/database.types";
import { SchoolTabs, SuspendedNotice } from "@/components/school/SchoolTabs";
import { OriginTag } from "@/components/OriginTag";
import { Badge, Button, Card, Footer, LoadError, Section, Shell, TopBar, useConfirm } from "@/components/ui";

const fmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

const STATUS: Record<MembershipStatus, { label: string; tone: "warn" | "success" | "neutral" }> = {
  pending: { label: "Awaiting approval", tone: "warn" },
  approved: { label: "Approved", tone: "success" },
  removed: { label: "Removed", tone: "neutral" },
};

/**
 * Parents who signed up through the school's link: who they are, how far
 * they've got, and the reports their children's assessments produced (the
 * client asked for this on 11 Dec; 0040 opens exactly those reports to the
 * school and nothing else of a parent's data).
 * When the school covers payment, it approves each parent before their
 * assessments are free.
 */
export default function SchoolParentsPage() {
  const { profile } = useAuth();
  const payment = profile?.school?.parentPayment ?? "parent_pays";
  const suspended = profile?.school?.status === "suspended";

  const [members, setMembers] = useState<SchoolMember[] | null>(null);
  const [reports, setReports] = useState<Record<string, SchoolReport[]>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  const load = useCallback(() => {
    setFailed(false);
    listMySchoolMembers()
      .then(setMembers)
      .catch(() => setFailed(true));
    if (profile) {
      // The list is a convenience: a failure here must not hide the parents.
      listMySchoolReports()
        .then((all) => setReports(reportsByParent(all, profile.id)))
        .catch(() => setReports({}));
    }
  }, [profile]);

  useEffect(() => {
    if (profile) load();
  }, [profile, load]);

  async function decide(m: SchoolMember, status: "approved" | "removed") {
    if (
      status === "removed" &&
      !(await confirm({
        title: `Remove ${m.fullName || m.email}?`,
        description: "They leave your school. Their new reports will no longer carry your branding; reports already completed keep it.",
        confirmLabel: "Remove",
      }))
    ) {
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
      {dialog}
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

            <Card variant="clay" className="mt-6 overflow-x-auto p-0 max-md:hidden">
              {failed ? (
                <div className="p-6">
                  <LoadError onRetry={load} />
                </div>
              ) : members === null ? (
                <p className="p-6 text-ink-2">Loading…</p>
              ) : members.length === 0 ? (
                <p className="p-6 text-ink-2">
                  No parents yet. Share your sign-up link from your account page.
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
                      const mine = reports[m.profileId] ?? [];
                      return (
                        <Fragment key={m.profileId}>
                        <tr className="border-b border-line last:border-0">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-ink">{m.fullName || "—"}</div>
                            <div className="text-ink-3">{m.email}</div>
                            <OriginTag origin="school_link" className="mt-1" />
                          </td>
                          <td className="px-4 py-3">{m.phone || "—"}</td>
                          <td className="px-4 py-3">
                            <Badge tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Badge>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">{m.childrenCount}</td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {mine.length > 0 ? (
                              <button
                                type="button"
                                aria-expanded={open === m.profileId}
                                className="font-semibold text-accent underline-offset-2 hover:underline"
                                onClick={() => setOpen(open === m.profileId ? null : m.profileId)}
                              >
                                {mine.length} · {open === m.profileId ? "Hide" : "View"}
                              </button>
                            ) : (
                              m.completedAssessments
                            )}
                          </td>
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
                        {open === m.profileId && mine.length > 0 && (
                          <tr className="border-b border-line bg-[var(--surface-2)]">
                            <td colSpan={7} className="px-4 py-3">
                              <ul className="divide-y divide-line">
                                {mine.map((r) => (
                                  <li key={r.assessmentId} className="flex flex-wrap items-center justify-between gap-3 py-2">
                                    <span>
                                      <span className="font-semibold text-ink">{r.childName}</span>
                                      <span className="ml-2 text-ink-3">
                                        {new Date(r.completedAt ?? r.assessedOn).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                                      </span>
                                    </span>
                                    <Link
                                      href={`/report/${r.assessmentId}`}
                                      className="text-sm font-semibold text-accent underline-offset-2 hover:underline"
                                    >
                                      Open report
                                    </Link>
                                  </li>
                                ))}
                              </ul>
                            </td>
                          </tr>
                        )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </Card>

            {/* Phones: one card per parent that opens to show the rest — no sideways scrolling. */}
            <div className="mt-6 space-y-3 md:hidden">
              {failed ? (
                <LoadError onRetry={load} />
              ) : members === null ? (
                <p className="text-ink-2">Loading…</p>
              ) : members.length === 0 ? (
                <p className="text-ink-2">No parents yet. Share your sign-up link from your account page.</p>
              ) : (
                members.map((m) => {
                  const can = memberActions(m.status, payment);
                  const disabled = busy === m.profileId || suspended;
                  const mine = reports[m.profileId] ?? [];
                  const isOpen = open === m.profileId;
                  return (
                    <Card key={m.profileId} variant="clay" className="!p-0">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpen(isOpen ? null : m.profileId)}
                        className="flex w-full items-center gap-3 p-4 text-left"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-ink">{m.fullName || m.email}</span>
                          <span className="mt-1 block">
                            <Badge tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Badge>
                          </span>
                        </span>
                        <svg
                          width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
                          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                          className={`shrink-0 text-ink-3 transition-transform ${isOpen ? "rotate-180" : ""}`}
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </button>
                      {isOpen && (
                        <div className="space-y-4 border-t border-line p-4 text-sm">
                          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                            <dt className="text-ink-3">Email</dt>
                            <dd className="min-w-0 break-words text-ink">{m.email}</dd>
                            <dt className="text-ink-3">Phone</dt>
                            <dd className="text-ink">{m.phone || "—"}</dd>
                            <dt className="text-ink-3">Joined</dt>
                            <dd className="text-ink">{fmt(m.joinedAt)}</dd>
                            <dt className="text-ink-3">Children</dt>
                            <dd className="text-ink">{m.childrenCount}</dd>
                            <dt className="text-ink-3">Reports</dt>
                            <dd className="text-ink">{mine.length > 0 ? mine.length : m.completedAssessments}</dd>
                            <dt className="text-ink-3">Came in</dt>
                            <dd><OriginTag origin="school_link" /></dd>
                          </dl>
                          {mine.length > 0 && (
                            <ul className="divide-y divide-line rounded-xl bg-[var(--surface-2)] px-3">
                              {mine.map((r) => (
                                <li key={r.assessmentId} className="flex items-center justify-between gap-3 py-2.5">
                                  <span className="min-w-0">
                                    <span className="block truncate font-semibold text-ink">{r.childName}</span>
                                    <span className="text-xs text-ink-3">{fmt(r.completedAt ?? r.assessedOn)}</span>
                                  </span>
                                  <Link href={`/report/${r.assessmentId}`} className="shrink-0 font-semibold text-accent">
                                    Open report
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          )}
                          <div className="flex flex-wrap gap-2">
                            {can.approve && <Button size="sm" disabled={disabled} onClick={() => decide(m, "approved")}>Approve</Button>}
                            {can.restore && <Button size="sm" variant="secondary" disabled={disabled} onClick={() => decide(m, "approved")}>Restore</Button>}
                            {can.remove && <Button size="sm" variant="ghost" disabled={disabled} onClick={() => decide(m, "removed")}>Remove</Button>}
                          </div>
                        </div>
                      )}
                    </Card>
                  );
                })
              )}
            </div>
          </Shell>
        </Section>
      </main>
      <Footer />
    </>
  );
}
