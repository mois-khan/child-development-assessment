"use client";

import { use, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { EditChildDialog } from "@/components/EditChildDialog";
import { OriginTag } from "@/components/OriginTag";
import { originOf } from "@/lib/origin";
import { useAuth } from "@/lib/auth/provider";
import { DOMAIN_BY_CODE } from "@/content/domains";
import { stageForAge } from "@/lib/stage";
import { formatAge, summariseAge, todayISO } from "@/lib/age";
import { STATUSES, scoreAssessment } from "@/lib/scoring";
import {
  assessmentsForChild,
  getChild,
  type SavedChild,
  type StoredAssessment,
} from "@/lib/store";
import type { AssessmentResult } from "@/lib/types";
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  Footer,
  IconArrowRight,
  IconCalendar,
  IconDownload,
  IconRefresh,
  IconSparkle,
  IconStarFilled,
  LoadError,
  Mascot,
  Meter,
  Section,
  SectionTile,
  Shell,
  StatusChip,
  TopBar,
  domainColor,
} from "@/components/ui";

export default function ChildProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { profile } = useAuth();
  const isSchool = profile?.accountType === "school";
  const [child, setChild] = useState<SavedChild | null | undefined | "error">(undefined);
  const [assessments, setAssessments] = useState<StoredAssessment[]>([]);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    let active = true;
    setChild(undefined);
    Promise.all([
      getChild(id),
      assessmentsForChild(id)
    ]).then(([c, a]) => {
      if (!active) return;
      setChild(c);
      setAssessments(a);
    }).catch(() => {
      if (active) setChild("error");
    });
    return () => { active = false; };
  }, [id, loadAttempt]);

  const latest = useMemo(
    () => assessments.find(a => a.completedAt) ?? assessments[0] ?? null,
    [assessments],
  );

  const result = useMemo<AssessmentResult | null>(() => {
    if (!latest?.completedAt) return null;
    return scoreAssessment({
      child: latest.child,
      assessedOn: latest.assessedOn,
      responses: latest.responses,
      details: latest.details,
      stagesByDomain: latest.stagesByDomain,
    });
  }, [latest]);

  if (child === undefined) {
    return (
      <>
        <TopBar />
        <Shell>
          <p className="pt-24 text-center font-semibold text-ink-3">Loading…</p>
        </Shell>
      </>
    );
  }

  if (child === "error") {
    return (
      <>
        <TopBar />
        <Shell width="narrow">
          <LoadError onRetry={() => setLoadAttempt((n) => n + 1)} />
        </Shell>
      </>
    );
  }

  if (child === null) {
    return (
      <>
        <TopBar />
        <Shell width="narrow">
          <div className="pt-20 text-center">
            <Mascot size={92} mood="think" className="mx-auto" />
            <h1 className="mt-6">We couldn&rsquo;t find that child</h1>
            <p className="prose-read mx-auto mt-3 max-w-[40ch]">
              This profile doesn&rsquo;t exist, or isn&rsquo;t linked to your account.
            </p>
            <ButtonLink href="/children" className="mt-8">
              Go to your children
            </ButtonLink>
          </div>
        </Shell>
      </>
    );
  }

  const age = summariseAge(child.dob, todayISO(), child.gestationalWeeks);
  const stage = stageForAge(age.assessedExact);
  const completed = assessments.filter((a) => a.completedAt).length;

  return (
    <>
      <TopBar
        right={
          <ButtonLink href={`/children/${child.id}/pay`} size="sm" iconRight={<IconArrowRight size={16} />}>
            New assessment
          </ButtonLink>
        }
      />

      <main className="pb-8">
        {/* ══ profile hero ═══════════════════════════════════════════════ */}
        <Shell width="wide">
          <div
            className="relative mt-7 overflow-hidden px-6 py-8 sm:px-10 sm:py-10"
            style={{
              borderRadius: "var(--radius-xl)",
              background: "linear-gradient(150deg, var(--brand-600), var(--brand-800))",
              boxShadow:
                "0 2px 5px rgba(69, 77, 93, 0.14), 0 40px 70px -28px color-mix(in srgb, var(--brand-600) 60%, transparent)",
            }}
          >
            <span
              aria-hidden="true"
              className="bloom"
              style={{ width: 300, height: 300, top: -140, right: "6%", "--bloom-color": "var(--sun-400)", opacity: 0.3 } as React.CSSProperties}
            />
            <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
              <div className="flex items-center gap-4 sm:gap-5">
                <div className="shrink-0 sm:hidden"><Avatar name={child.name} photoUrl={child.photoUrl} size={64} ring /></div>
                <div className="hidden shrink-0 sm:block"><Avatar name={child.name} photoUrl={child.photoUrl} size={88} ring /></div>
                <div className="min-w-0">
                  <h1 className="break-words text-[1.75rem] leading-tight text-white sm:text-[length:inherit]">{child.name}</h1>
                  <p className="mt-1 text-sm font-semibold text-white/80 sm:mt-1.5 sm:text-base">
                    {Math.floor(age.chronologicalMonths / 12) > 0 ? formatAge(age.chronologicalMonths) : `${age.chronologicalMonths} month${age.chronologicalMonths === 1 ? "" : "s"}`}
                    {" · "}
                    {child.gender === "girl" ? "Girl" : child.gender === "boy" ? "Boy" : "—"}
                  </p>
                  <p className="text-xs text-white/65 sm:text-sm">Born {formatDate(child.dob)}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm font-bold leading-none text-white backdrop-blur">
                  <IconSparkle size={14} className="shrink-0" />
                  Phase {stage.roman}
                </span>
                <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-1.5 text-sm font-bold leading-none text-white backdrop-blur">
                  {completed} {completed === 1 ? "report" : "reports"}
                </span>
                <OriginTag
                  onDark
                  className="!py-1.5 !text-sm"
                  origin={originOf({
                    ownerId: child.profile_id,
                    schoolId: isSchool ? profile?.id : null,
                    ownerIsMember: isSchool ? child.profile_id !== profile?.id : Boolean(profile?.brand),
                  })}
                />
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="rounded-full border border-white/30 px-3 py-1.5 text-sm font-bold leading-none text-white/90 backdrop-blur transition-colors hover:bg-white/15 hover:text-white"
                >
                  Edit details
                </button>
              </div>
            </div>
          </div>
        </Shell>

        {/* ══ 1. assessments done (tabular format) ════════════════════════ */}
        <Section size="sm">
          <Shell width="wide">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="eyebrow eyebrow-accent">Tracked progress</p>
                <h2 className="mt-1">Assessments &amp; Reports</h2>
              </div>
              <ButtonLink
                href={`/children/${child.id}/pay`}
                size="sm"
                iconRight={<IconArrowRight size={16} />}
              >
                Start new assessment
              </ButtonLink>
            </div>

            {assessments.length === 0 ? (
              <Card variant="clay" className="mt-6 p-8 text-center sm:p-12">
                <Mascot size={88} mood="wave" className="mx-auto" />
                <h3 className="mt-5 text-xl">No assessments done yet</h3>
                <p className="mx-auto mt-2 max-w-[40ch] text-base leading-relaxed text-ink-2">
                  Run {child.name}&rsquo;s first milestone assessment, about ten minutes, and their
                  report will live right here.
                </p>
                <ButtonLink
                  href={`/children/${child.id}/pay`}
                  size="lg"
                  className="mt-7"
                  iconRight={<IconArrowRight size={18} />}
                >
                  Start the assessment
                </ButtonLink>
              </Card>
            ) : (
              <div className="mt-6 overflow-hidden rounded-[var(--radius-xl)] border border-line bg-[var(--surface)] shadow-[var(--clay-sm)]">
                {/* ── cards, below md ── */}
                <div className="divide-y divide-line-soft md:hidden">
                  {assessments.map((a) => (
                    <div key={a.id} className="p-5">
                      <div className="flex items-center gap-3">
                        <span
                          className="grid size-10 shrink-0 place-items-center rounded-xl"
                          style={{
                            background: a.completedAt ? "var(--st-on-track-soft)" : "var(--sun-100)",
                            color: a.completedAt ? "var(--st-on-track)" : "var(--sun-700)",
                          }}
                        >
                          {a.completedAt ? <IconStarFilled size={18} /> : <IconRefresh size={18} />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-base font-extrabold text-ink">Genius Milestone Assessment</p>
                          <p className="text-xs font-semibold text-ink-2">
                            {formatDateTime(a.completedAt || (a as any).createdAt || a.assessedOn)}
                          </p>
                        </div>
                        <Badge tone={a.completedAt ? "success" : "sun"}>
                          {a.completedAt ? "Completed" : "In progress"}
                        </Badge>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2.5">
                        {a.completedAt ? (
                          <>
                            <ButtonLink href={`/report/${a.id}`} variant="secondary" size="sm" className="flex-1">
                              View Report
                            </ButtonLink>
                            <ButtonLink
                              href={`/report/${a.id}?download=1`}
                              size="sm"
                              iconLeft={<IconDownload size={15} />}
                              className="flex-1"
                            >
                              Download
                            </ButtonLink>
                          </>
                        ) : (
                          <ButtonLink href={`/assessment/${a.id}`} size="sm" className="w-full">
                            Resume Assessment
                          </ButtonLink>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* ── table, md and up ── */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-line bg-[var(--surface-2)]">
                        <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider text-ink-3">
                          Assessment Name
                        </th>
                        <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider text-ink-3">
                          Time
                        </th>
                        <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider text-ink-3">
                          Status
                        </th>
                        <th className="px-6 py-4 text-right text-xs font-bold uppercase tracking-wider text-ink-3">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-soft">
                      {assessments.map((a) => (
                        <tr key={a.id} className="hover:bg-[var(--surface-2)]/60 transition-colors">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <span
                                className="grid size-10 shrink-0 place-items-center rounded-xl"
                                style={{
                                  background: a.completedAt ? "var(--st-on-track-soft)" : "var(--sun-100)",
                                  color: a.completedAt ? "var(--st-on-track)" : "var(--sun-700)",
                                }}
                              >
                                {a.completedAt ? <IconStarFilled size={18} /> : <IconRefresh size={18} />}
                              </span>
                              <p className="font-extrabold text-ink text-base">
                                Genius Milestone Assessment
                              </p>
                            </div>
                          </td>
                          <td className="px-6 py-4 text-sm font-semibold text-ink-2 whitespace-nowrap">
                            {formatDateTime(a.completedAt || (a as any).createdAt || a.assessedOn)}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <Badge tone={a.completedAt ? "success" : "sun"}>
                              {a.completedAt ? "Completed" : "In progress"}
                            </Badge>
                          </td>
                          <td className="px-6 py-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-2.5">
                              {a.completedAt ? (
                                <>
                                  <ButtonLink href={`/report/${a.id}`} variant="secondary" size="sm">
                                    View Report
                                  </ButtonLink>
                                  <ButtonLink
                                    href={`/report/${a.id}?download=1`}
                                    size="sm"
                                    iconLeft={<IconDownload size={15} />}
                                  >
                                    Download Report
                                  </ButtonLink>
                                </>
                              ) : (
                                <ButtonLink href={`/assessment/${a.id}`} size="sm">
                                  Resume Assessment
                                </ButtonLink>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </Shell>
        </Section>

        {/* ══ 2. latest report breakdown ═══════════════════════════════════ */}
        {latest && result && (
          <Section size="sm">
            <Shell width="wide">
              {/* No View/Download buttons here — the "Completed" row for this
                  same assessment in the table above already has them. This card's
                  job is the domain-by-domain numbers, not a second set of
                  the same two links. */}
              <div>
                <p className="eyebrow eyebrow-accent">Latest evaluation</p>
                <h2 className="mt-1">Recent assessment breakdown</h2>
              </div>

              <Card variant="clay" className="mt-5 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line-soft p-6">
                  <div className="flex items-center gap-3">
                    <StatusChip
                      status={result.overallStatus}
                      label={STATUSES[result.overallStatus].label}
                      solid
                      size="lg"
                    />
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-ink-3">
                      <IconCalendar size={15} />
                      {formatDate(latest.assessedOn)}
                    </span>
                  </div>
                </div>

                <div className="grid gap-x-8 gap-y-5 p-6 sm:grid-cols-2">
                  {result.domainScores.map((s) => {
                    const d = DOMAIN_BY_CODE[s.domain];
                    const value = s.dq === null ? s.percent * 100 : s.dq;
                    return (
                      <div key={s.domain} className="flex items-center gap-3.5">
                        <SectionTile code={s.domain} size={40} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="truncate text-sm font-bold text-ink">
                              {d.name}
                            </span>
                            <span className="tnum text-sm font-extrabold text-ink-3">
                              {Math.round(value)}
                            </span>
                          </div>
                          <Meter
                            value={Math.min(100, value)}
                            color={domainColor(s.domain)}
                            className="mt-1.5 !h-2.5"
                            label={`${d.name}: ${Math.round(value)} out of an expected 100`}
                            animate
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            </Shell>
          </Section>
        )}

      </main>

      {editing && (
        <EditChildDialog
          child={child}
          isSchool={isSchool}
          onClose={() => setEditing(false)}
          onSaved={(updated) => {
            setChild(updated);
            setEditing(false);
          }}
          /* Their profile page is the thing that was just deleted, so there
             is nowhere to stay — go back to the list. */
          onDeleted={() => router.replace("/children")}
        />
      )}

      <Footer />
    </>
  );
}

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(isoOrDate?: string | null): string {
  if (!isoOrDate) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) {
    return new Date(`${isoOrDate}T00:00:00`).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }
  const d = new Date(isoOrDate);
  if (isNaN(d.getTime())) return isoOrDate;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
