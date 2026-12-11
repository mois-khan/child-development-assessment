"use client";

import { DOMAIN_BY_CODE } from "@/content/domains";
import { STAGE_BY_ID } from "@/content/stages";
import { medicalConsultationNote, milestoneOrderNote, overallSummary } from "@/lib/narrative";
import type { BrandSnapshot } from "@/lib/branding";
import { STATUSES, scoreDisplay, videoMilestones } from "@/lib/scoring";
import type { AssessmentResult, BrainStage, Child, DomainScore } from "@/lib/types";
import { MilestoneVideoRow } from "@/components/report/MilestoneVideoRow";
import { formatExactAge } from "@/lib/age";

type Tone = "ahead" | "onTrack" | "support";

function toneFor(score: DomainScore): Tone {
  if (score.status === "A++" || score.status === "A+") return "ahead";
  if (score.status === "A" || score.status === "A-") return "onTrack";
  return "support";
}

const TONE_STYLES: Record<Tone, { label: string; card: string; badge: string; dot: string }> = {
  ahead: { label: "Ahead", card: "border-emerald-200 bg-emerald-50/70", badge: "bg-emerald-600 text-white", dot: "bg-emerald-500" },
  onTrack: { label: "On track", card: "border-amber-200 bg-amber-50/70", badge: "bg-amber-500 text-white", dot: "bg-amber-500" },
  support: { label: "Needs support", card: "border-rose-200 bg-rose-50/70", badge: "bg-rose-600 text-white", dot: "bg-rose-500" },
};

function SheetIcon() {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" /><polyline points="14 2 14 8 20 8" /><path d="M8 13h8M8 17h6" /></svg>;
}

function ShareIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" /></svg>;
}

function DownloadIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>;
}

export function ReportCardViewer({
  child,
  result,
  startStage,
  ageExactMonths,
  onShare,
  onDownload,
  onViewSheet,
  copied = false,
  brand = null,
}: {
  child: Child;
  result: AssessmentResult;
  startStage: BrainStage;
  ageExactMonths: number;
  onShare: () => void;
  onDownload: () => void;
  onViewSheet: () => void;
  copied?: boolean;
  /** The report's school brand, if any (white-labels the summary text). */
  brand?: BrandSnapshot | null;
}) {
  const scores = [...result.domainScores].sort((a, b) => DOMAIN_BY_CODE[a.domain].order - DOMAIN_BY_CODE[b.domain].order);
  const supportScores = scores.filter((score) => videoMilestones(score, ageExactMonths).length > 0);
  const overall = scoreDisplay(result.overallDq ?? 0);

  return (
    <section className="calm-type mx-auto w-full max-w-3xl">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 px-5 py-5 sm:px-7 sm:py-6">
          <p className="text-xs font-medium text-slate-500">Development snapshot</p>
          <h1 className="mt-1 break-words text-slate-900">{child.name}&rsquo;s report</h1>
          <p className="mt-1 text-sm text-slate-500">{formatExactAge(ageExactMonths)} · Expected phase {startStage.roman}</p>
          <p className="mt-4 flex flex-wrap items-baseline gap-x-2 text-slate-900">
            <span className="text-xs font-medium text-slate-500">Overall</span>
            <span className="text-lg font-semibold text-[#4D1435]">{overall.excellent ? overall.grade : overall.grade.replace(/-/g, "−")}</span>
            {!overall.excellent && <span className="text-sm text-slate-500">{overall.percent}</span>}
          </p>
        </header>

        <div className="px-5 py-5 sm:px-7 sm:py-6">
          <p className="text-[15px] leading-relaxed text-slate-700">{overallSummary(result, child, brand)}</p>
          

          <h2 className="mt-7 text-slate-900">Six competencies</h2>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {scores.map((score) => {
              const domain = DOMAIN_BY_CODE[score.domain];
              const stage = STAGE_BY_ID[score.achievedStage];
              const tone = TONE_STYLES[toneFor(score)];
              const shown = scoreDisplay(score.percent * 100);
              return (
                <li key={score.domain} className="flex items-center gap-3 px-4 py-3">
                  <span className={`size-2.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900">{domain.short}</span>
                    <span className="block text-xs text-slate-500">Phase {stage?.roman ?? startStage.roman} · {tone.label}</span>
                  </span>
                  <span className="shrink-0 text-right text-sm font-semibold text-slate-900">
                    {shown.excellent ? shown.grade : <>{shown.grade.replace(/-/g, "−")} <span className="font-normal text-slate-500">{shown.percent}</span></>}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="mt-5"><button type="button" onClick={onViewSheet} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#4D1435] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#3a0f28]"><SheetIcon /> View detailed report</button></div>

          {supportScores.length > 0 && (
            <>
              <h2 className="mt-7 text-slate-900">Activities to help</h2>
              <p className="mt-0.5 text-xs text-slate-500">For competencies still below the age expectation. Open one to see its videos.</p>
              <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                {supportScores.map((score) => (
                  <details key={score.domain} className="group">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-slate-900 [&::-webkit-details-marker]:hidden">
                      {DOMAIN_BY_CODE[score.domain].name}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-slate-400 transition-transform group-open:rotate-180"><polyline points="6 9 12 15 18 9" /></svg>
                    </summary>
                    <div className="space-y-2 px-4 pb-4 text-sm text-slate-600">
                      {medicalConsultationNote(score, child) && <p className="font-medium text-slate-800">{medicalConsultationNote(score, child)}</p>}
                      {milestoneOrderNote(score, ageExactMonths) && <p>{milestoneOrderNote(score, ageExactMonths)}</p>}
                      <MilestoneVideoRow milestones={videoMilestones(score, ageExactMonths)} domain={score.domain} />
                    </div>
                  </details>
                ))}
              </div>
            </>
          )}

          <div className="mt-7 flex flex-col gap-2 sm:flex-row sm:items-center">
            
            <div className="flex gap-2">
              <button type="button" onClick={onDownload} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 sm:flex-none"><DownloadIcon /> Save PDF</button>
              <button type="button" onClick={onShare} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 sm:flex-none"><ShareIcon /> {copied ? "Link copied" : "Share"}</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
