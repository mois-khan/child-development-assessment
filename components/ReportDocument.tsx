"use client";

import { Fragment, use, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { DOMAINS, DOMAIN_BY_CODE, INPUT_DOMAINS, OUTPUT_DOMAINS } from "@/content/domains";
import { formatAge, formatExactAge, summariseAge } from "@/lib/age";
import { PLATFORM_NAME, PLATFORM_SHORT, phaseLabel, reportName } from "@/lib/naming";
import { claimDocumentTitle } from "@/lib/document-title";
import { DISCLAIMER, disclaimerFor, milestoneSourceFor, domainNote, getReportGuide, headline, laggingRecommendation, medicalConsultationNote, milestoneOrderNote, nextSteps, summary, overallSummary, reportTitle, schoolRecommendation } from "@/lib/narrative";
import { qrImageUrl } from "@/lib/qr";
import { BrandMark } from "@/components/brand/BrandMark";
import { BrandOverride } from "@/components/brand/BrandProvider";
import { STATUS_SEVERITY, STATUSES, scoreAssessment, scoreDisplay, videoMilestones } from "@/lib/scoring";
import { itemBankReady, primeItemBank } from "@/lib/item-bank";
import { primeCmsBank, cmsReady, seedCmsBank, invalidateCmsCache } from "@/lib/cms";
import { FrozenReportProvider } from "@/components/report/FrozenReportContext";
import { stageForAge, stageProgressForAge } from "@/lib/stage";
import { getAssessment, type StoredAssessment } from "@/lib/store";
import type {
  AssessmentResult,
  BrainStage,
  Child,
  DomainCode,
  DomainScore,
  StatusCode,
} from "@/lib/types";
import { BRAIN_STAGES, cellFor } from "@/content/stages";
import { MilestoneVideoRow } from "@/components/report/MilestoneVideoRow";
import { CourseRow } from "@/components/report/CourseRow";
import { ReportCardViewer } from "@/components/report/ReportCardViewer";
import { safeShare } from "@/lib/utils/share";
import { Avatar, LoadError, TopBar, Wordmark, Button } from "@/components/ui";

const STAGE_COLORS: Record<string, string> = {
  s1: "#EF4444",
  s2: "#F97316",
  s3: "#F59E0B",
  s4: "#22C55E",
  s5: "#0EA5E9",
  s6a: "#6366F1",
  s6b: "#6366F1",
  s7a: "#A855F7",
  s7b: "#A855F7",
};

/** The report is always six A4 pages (AGENTS.md §5.3); the footer counts against it. */
const REPORT_PAGE_COUNT = 6;

const A4Page = ({
  children,
  className = "",
  isFirstPage = false,
  isLastPage = false,
  pageNumber,
  pageCount = REPORT_PAGE_COUNT,
}: {
  children: React.ReactNode;
  className?: string;
  isFirstPage?: boolean;
  isLastPage?: boolean;
  pageNumber: number;
  pageCount?: number;
}) => (
  <div
    className={`a4-page ${isFirstPage ? "a4-page-first" : ""} ${isLastPage ? "a4-page-last" : ""} w-full max-w-[210mm] mx-auto bg-white sm:my-8 sm:shadow-lg print:m-0 print:shadow-none relative overflow-hidden text-black flex flex-col p-4 sm:p-[10mm] print:p-[8mm] border border-gray-200 print:border-none min-h-screen sm:min-h-[296mm] h-auto ${className}`}
  >
    {children}
    <div className="mt-auto pt-2 text-center text-[10px] font-semibold tracking-wide text-gray-500 print:text-[9px]">
      Page {pageNumber} of {pageCount}
    </div>
  </div>
);

export function ReportDocument({
  id,
  isAdmin = false,
  initialAssessment,
}: {
  id: string;
  isAdmin?: boolean;
  initialAssessment?: StoredAssessment | null;
}) {
  const searchParams = useSearchParams();
  const [liveRecord, setRecord] = useState<StoredAssessment | null | undefined>(initialAssessment ?? undefined);
  // A frozen report (0041) is drawn from its own copy of the child, the scored
  // result, the CMS text and the cards — nothing that can change afterwards.
  const frozen = liveRecord?.frozen ?? null;
  const record = useMemo<StoredAssessment | null | undefined>(
    () =>
      liveRecord && frozen
        ? { ...liveRecord, ...frozen.record, shareToken: liveRecord.shareToken, reportPdfUrl: liveRecord.reportPdfUrl, frozen }
        : liveRecord,
    [liveRecord, frozen],
  );
  // Seed during render so every string below reads the frozen wording; hand
  // the cache back to the live blocks when this report goes away.
  useMemo(() => {
    if (frozen) seedCmsBank(frozen.cms);
  }, [frozen]);
  useEffect(() => () => { if (frozen) invalidateCmsCache(); }, [frozen]);
  const freezeAsked = useRef(false);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [bankReady, setBankReady] = useState(itemBankReady());
  const [cmsLoaded, setCmsLoaded] = useState(cmsReady());
  const [copied, setCopied] = useState(false);
  const [viewMode, setViewMode] = useState<"cards" | "a4">("cards");

  const handleShare = () => {
    if (!record) return;
    const shareUrl = record.shareToken
      ? `${window.location.origin}/share/${record.shareToken}`
      : window.location.href;
    safeShare(
      shareUrl,
      `${record.child.name}'s Developmental Assessment Report`,
      `View the official ECCTRACTION Report for ${record.child.name}`,
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      }
    );
  };

  useEffect(() => {
    let active = true;
    primeItemBank().finally(() => {
      if (active) setBankReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    primeCmsBank().finally(() => {
      if (active) setCmsLoaded(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (initialAssessment) {
      setRecord(initialAssessment);
      return;
    }
    let active = true;
    setLoadError(false);
    getAssessment(id)
      .then(async found => {
        // A report finished before freezing existed (or whose freeze failed)
        // is frozen the first time anyone opens it. The server builds it; we
        // only ask.
        if (found && found.completedAt && !found.frozen && !freezeAsked.current) {
          freezeAsked.current = true;
          const res = await fetch(`/api/reports/${id}/freeze`, { method: "POST" }).catch(() => null);
          if (res?.ok) found = (await getAssessment(id)) ?? found;
        }
        if (active) setRecord(found);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => { active = false; };
  }, [id, initialAssessment, loadAttempt]);

  const result = useMemo<AssessmentResult | null>(() => {
    if (!record) return null;
    if (frozen) return frozen.result;
    if (!bankReady) return null;
    return scoreAssessment({
      child: record.child,
      assessedOn: record.assessedOn,
      responses: record.responses,
      details: record.details,
      stagesByDomain: record.stagesByDomain,
    });
  }, [record, bankReady, frozen]);

  useEffect(() => {
    if (!record || !result) return;
    const stage = stageForAge(
      summariseAge(record.child.dob, record.assessedOn, record.child.gestationalWeeks)
        .assessedExact,
    );
    return claimDocumentTitle(reportName(record.child.name, stage, record.brand ?? null));
  }, [record, result]);

  useEffect(() => {
    if (result && searchParams.get("download") === "1") {
      const t = window.setTimeout(() => window.print(), 400);
      return () => window.clearTimeout(t);
    }
  }, [result, searchParams]);

  useEffect(() => {
    if (searchParams.get("view") === "a4") setViewMode("a4");
  }, [searchParams]);

  if (loadError) return <div className="p-8 text-red-500">Failed to load report.</div>;
  if (record === undefined || (!frozen && (!bankReady || !cmsLoaded))) return <div className="p-8 text-gray-500">Loading...</div>;
  if (record === null || result === null) return <div className="p-8 text-gray-500">Report not found.</div>;

  const child = record.child;
  // The brand captured when this assessment was created (0037) — never the
  // viewer's. null = a KDSP report, rendered exactly as before.
  const brand = record.brand ?? null;
  const age = summariseAge(child.dob, record.assessedOn, child.gestationalWeeks);
  const startStage = stageForAge(age.assessedExact);
  const overallShown = scoreDisplay(result.overallDq ?? 0);
  // The archived PDF is the frozen design (0041): once it exists the A4 view
  // shows it instead of re-drawing the pages with today's layout.
  const archivedPdf = frozen ? record.reportPdfUrl ?? null : null;
  const contact = record.contact ?? { phone: child.parentPhone ?? "", email: child.parentEmail ?? "" };

  const formatDate = (d: string) => {
    if (!d) return "-";
    return new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  };

  const reversedStages = [...BRAIN_STAGES].reverse();
  const lagging = laggingRecommendation(result, child);
  const inputDomainCodes = INPUT_DOMAINS;
  const outputDomainCodes = OUTPUT_DOMAINS;
  
  const getAgeTopPercent = (months: number) => {
    const { stage, progress } = stageProgressForAge(months);
    // The chart runs from VII-B at the top to I at the bottom. Move upward
    // within the child's exact-age row instead of snapping to its top border.
    return ((BRAIN_STAGES.length - stage.order) + (1 - progress)) / BRAIN_STAGES.length * 100;
  };

  const getFillHeight = (stage: BrainStage, score: DomainScore) => {
    return Math.round(Math.max(0, Math.min(1, score.stageProgress[stage.id] ?? 0)) * 100);
  };

  const renderCellFill = (stage: BrainStage, score: DomainScore) => {
    const fillHeight = getFillHeight(stage, score);
    const cell = cellFor(stage.id, score.domain as any);
    // Milestone number in the box corner, as on the printed chart, so the
    // recommendation's "milestones 7 and 8" can be found on the page.
    const number = (
      <span className="absolute top-[1px] left-[2px] z-20 text-[6px] font-bold text-gray-500 leading-none">{cell?.number}</span>
    );
    if (fillHeight === 0) return number;
    const color = STAGE_COLORS[stage.id];
    return (
      <>
        {number}
        <div 
          className="absolute bottom-0 left-0 w-full" 
          style={{ 
            height: `${fillHeight}%`,
            background: `repeating-linear-gradient(45deg, ${color}40, ${color}40 4px, ${color}80 4px, ${color}80 8px)`
          }} 
        />
        <div className="absolute inset-0 p-[2px] flex flex-col justify-center items-center text-center z-10 overflow-hidden">
          <p 
            className="text-[7px] sm:text-[7.5px] leading-[1.15] font-bold text-gray-900 drop-shadow-md"
            style={{ textShadow: "0 0 2px white, 0 0 3px white, 0 0 4px white" }}
          >
            {cell?.description}
          </p>
        </div>
      </>
    );
  };

  return (
    <FrozenReportProvider value={frozen}>
    <BrandOverride brand={brand}>
      <style dangerouslySetInnerHTML={{__html: `
        @media print {
          @page {
            size: A4 portrait;
            margin: 0 !important;
          }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            width: 210mm !important;
            background: #fff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          header, nav, footer, .no-print {
            display: none !important;
            height: 0 !important;
            width: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: hidden !important;
          }
          main {
            margin: 0 !important;
            padding: 0 !important;
            min-height: 0 !important;
            display: block !important;
            width: 210mm !important;
            background: #fff !important;
          }
          .a4-page {
            width: 210mm !important;
            max-width: 210mm !important;
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            box-sizing: border-box !important;
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            overflow: visible !important;
            margin: 0 !important;
            border: none !important;
          }
          .a4-page-first {
            page-break-before: avoid !important;
            break-before: avoid !important;
            margin-top: 0 !important;
          }
          .a4-page-last {
            page-break-after: avoid !important;
            break-after: avoid !important;
            height: auto !important;
            min-height: auto !important;
            max-height: none !important;
          }
        }
      `}} />
      {!isAdmin && (
        <div className="hidden sm:block no-print">
          <TopBar />
        </div>
      )}

      {/* Minimal mobile header */}
      <div className="sm:hidden no-print sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-gray-200 px-4 py-2.5 flex items-center justify-between shadow-sm">
        <a
          href={`/children/${child.id}`}
          className="text-xs font-bold text-gray-700 flex items-center gap-1 hover:text-black"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          Back
        </a>
        <span className="text-xs font-extrabold text-[#4D1435] truncate max-w-[170px]">
          {child.name}&rsquo;s Report
        </span>
        <button
          type="button"
          onClick={handleShare}
          className="text-xs font-bold text-gray-700 flex items-center gap-1 hover:text-black"
        >
          {copied ? "Copied!" : "Share"}
        </button>
      </div>

      {/* data-report-ready tells the PDF snapshotter (lib/pdf/generate.ts)
          that data, question bank and CMS text have all loaded. */}
      <main data-report-ready="true" className="bg-gray-100 min-h-screen py-4 sm:py-8 print:py-0 print:bg-white flex flex-col items-center print:block print:min-h-0">
        {/* Desktop View Mode Switcher */}
        <div className="no-print hidden sm:flex items-center justify-center mb-6 gap-2">
          <div className="inline-flex rounded-full bg-gray-200/90 p-1 shadow-inner border border-gray-300">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-bold transition-all ${
                viewMode === "cards"
                  ? "bg-[#4D1435] text-white shadow-sm"
                  : "text-gray-700 hover:text-black"
              }`}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 7h10"/><path d="M7 12h10"/><path d="M7 17h10"/></svg>
              <span>Virtual Summary</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("a4")}
              className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-bold transition-all ${
                viewMode === "a4"
                  ? "bg-[#4D1435] text-white shadow-sm"
                  : "text-gray-700 hover:text-black"
              }`}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>
              <span>A4 Clinical Sheet</span>
            </button>
          </div>
        </div>

        {/* ── Virtual Interactive Story Cards (Default on mobile and when viewMode === 'cards') ── */}
        <div className={`w-full px-3 py-2 ${viewMode === "cards" ? "block no-print" : "hidden no-print"}`}>
          <ReportCardViewer
            child={child}
            result={result}
            startStage={startStage}
            ageExactMonths={age.assessedExact}
            brand={brand}
            onShare={handleShare}
            onViewSheet={() => setViewMode("a4")}
            onDownload={() => {
              if (archivedPdf) {
                window.open(archivedPdf, "_blank", "noopener,noreferrer");
                return;
              }
              setViewMode("a4");
              window.setTimeout(() => window.print(), 100);
            }}
            copied={copied}
          />
        </div>

        {/* ── A4 Clinical Document (for Print and when viewMode === 'a4') ── */}
        {archivedPdf && viewMode === "a4" && (
          <div className="no-print mx-auto w-full max-w-[850px] px-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <button type="button" onClick={() => setViewMode("cards")} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-bold text-gray-700 sm:hidden">
                Back to summary
              </button>
              <a href={archivedPdf} target="_blank" rel="noopener noreferrer" className="ml-auto rounded-lg bg-[#4D1435] px-3 py-2 text-xs font-bold text-white">
                Open PDF
              </a>
            </div>
            <iframe src={`${archivedPdf}#toolbar=1&view=FitH`} title="Archived report" className="h-[80vh] min-h-[560px] w-full rounded-lg border border-gray-200 bg-white" />
            <p className="mt-2 text-center text-xs text-gray-400">This is the report exactly as it was issued on completion.</p>
          </div>
        )}
        <div className={`w-full ${archivedPdf ? "hidden" : viewMode === "a4" ? "block" : "hidden sm:block"} ${archivedPdf ? "" : "print:block"}`}>
        {viewMode === "a4" && (
          <div className="sm:hidden no-print mb-3 flex items-center justify-between gap-2 px-3">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-bold text-gray-700"
            >
              Back to summary
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-lg bg-[#4D1435] px-3 py-2 text-xs font-bold text-white"
            >
              Save as PDF
            </button>
          </div>
        )}

        {/* Page 1: Cover */}
        <A4Page isFirstPage pageNumber={1}>
          <div className="text-center mt-2 sm:mt-4 mb-3 sm:mb-4 flex justify-center">
             {brand ? <BrandMark height={90} /> : <Wordmark height={140} className="h-[45px] sm:h-[100px] print:h-[90px] w-auto" />}
          </div>
          <div className="w-full mt-2 sm:mt-4 mb-2 sm:mb-4">
            {brand ? (
              <img src="/ECCTR.svg" alt="ECCTR — Early Childhood Competence Tracking Report: Action Plan" className="block w-full h-auto object-contain object-center" />
            ) : (
              <img src="/KECCTR-report-logo.svg" alt="KECCTR — Kaushalya Early Childhood Competence Tracking Report: Action Plan" className="block w-full h-auto object-contain object-center" />
            )}
          </div>
          
          <p className="mt-3 sm:mt-4 text-[0.85rem] sm:text-[1rem] print:text-[13px] leading-relaxed text-[#1D1D1B] text-justify font-medium">
            Competency tracking is a broad term that involves assessment of essential milestones in the areas of 6 human Competencies achieved in any child along the seven phases of brain development in the first six years of age. Major portion of the IQ is developed during this time span. Brain development is a cohesive all-competencies-inclusive process. No competency domain exists in isolation.
          </p>

          <div className="mt-8 sm:mt-10 print:mt-6">
            <h3 className="text-base sm:text-lg font-bold uppercase mb-4 sm:mb-6 print:mb-4 tracking-wider text-gray-500 text-center">THIS REPORT IS GENERATED FOR:</h3>
            <div className="space-y-2.5 sm:space-y-4 print:space-y-2.5 text-[0.85rem] sm:text-[1rem] print:text-[13px] max-w-lg mx-auto">
               <div className="flex border-b border-gray-300 pb-1.5 print:pb-1.5"><span className="font-bold w-32 sm:w-48 print:w-48 text-[#4D1435] shrink-0">Name:</span> <span className="font-medium text-gray-800">{child.name}</span></div>
               <div className="flex border-b border-gray-300 pb-1.5 print:pb-1.5"><span className="font-bold w-32 sm:w-48 print:w-48 text-[#4D1435] shrink-0">Date of Birth:</span> <span className="font-medium text-gray-800">{formatDate(child.dob)}</span></div>
               <div className="flex border-b border-gray-300 pb-1.5 print:pb-1.5"><span className="font-bold w-32 sm:w-48 print:w-48 text-[#4D1435] shrink-0">Gender:</span> <span className="font-medium capitalize text-gray-800">{child.gender === 'boy' ? 'Male' : child.gender === 'girl' ? 'Female' : child.gender}</span></div>
               <div className="flex border-b border-gray-300 pb-1.5 print:pb-1.5"><span className="font-bold w-32 sm:w-48 print:w-48 text-[#4D1435] shrink-0">School/Clinic/Parent:</span> <span className="font-medium text-gray-800">{child.parentName || "-"}</span></div>
               <div className="flex border-b border-gray-300 pb-1.5 print:pb-1.5"><span className="font-bold w-32 sm:w-48 print:w-48 text-[#4D1435] shrink-0">Assessment Date:</span> <span className="font-medium text-gray-800">{formatDate(record.assessedOn)}</span></div>
               <div className="flex border-b border-gray-300 pb-1.5 print:pb-1.5"><span className="font-bold w-32 sm:w-48 print:w-48 text-[#4D1435] shrink-0">Reference:</span> <span className="font-medium text-gray-800">{child.reference || "-"}</span></div>
               <div className="flex border-b border-gray-300 pb-1.5 print:pb-1.5"><span className="font-bold w-32 sm:w-48 print:w-48 text-[#4D1435] shrink-0">Mobile Number:</span> <span className="font-medium text-gray-800">{contact.phone || "-"}</span></div>
               <div className="flex border-b border-gray-300 pb-1.5 print:pb-1.5"><span className="font-bold w-32 sm:w-48 print:w-48 text-[#4D1435] shrink-0">Email ID:</span> <span className="font-medium text-gray-800 break-all">{contact.email || "-"}</span></div>
               <div className="flex border-b border-gray-300 pb-1.5 print:pb-1.5"><span className="font-bold w-32 sm:w-48 print:w-48 text-[#4D1435] shrink-0">Assessment Tool:</span> <span className="font-medium text-gray-800">{brand ? "ECCTR" : "KECCTR"} (Phase {startStage.roman})</span></div>
            </div>
          </div>
        </A4Page>

        {/* Page 2: How to read this report (CMS-editable guide) below the overall spectrum */}
        <A4Page pageNumber={2}>
          <div className="border-b-[2px] border-[#4D1435] pb-2 mb-4">
               <h2 className="text-[8px] sm:text-[12px] print:text-[12px] font-extrabold uppercase text-[#4D1435] tracking-tight">
                 {reportTitle(child.name, startStage.roman, brand)}
               </h2>
            </div>
            <div className="flex flex-row justify-between items-center mb-4 gap-3 sm:gap-6">
               <div className="flex-1">
                  <h3 className="text-[0.75rem] sm:text-base print:text-base font-bold uppercase mb-1 sm:mb-2 text-[#4D1435] tracking-wide">CHILD'S OVERALL DEVELOPMENT ({child.name})</h3>
                  <p className="text-[0.8rem] sm:text-sm print:text-sm text-[#1D1D1B] font-medium leading-relaxed">{headline(result, child)}</p>
               </div>
               <div className="flex-shrink-0">
                <div className="flex flex-col items-center justify-center min-w-[80px] sm:min-w-[100px] px-3 py-1.5 sm:px-4 sm:py-2.5 rounded-xl border-[3px] border-[#4D1435] bg-[#4D1435] text-white shadow-md">
                  <span className={`${overallShown.excellent ? "text-base sm:text-lg" : "text-xl sm:text-2xl"} font-black tracking-tight leading-none`}>{overallShown.grade}</span>
                  {!overallShown.excellent && <span className="text-xs sm:text-xs font-bold mt-0.5 opacity-80">{overallShown.percent}</span>}
                </div>
             </div>
          </div>

          <p className="text-xs sm:text-sm font-bold text-[#4D1435] mb-3 tracking-wide">
            Following are the milestones achieved corresponding to {child.name}'s age.
          </p>

          <div className="w-full flex-1 flex flex-col items-center">
             <h4 className="text-center font-bold uppercase tracking-widest mb-3 text-[#4D1435] text-base sm:text-lg">
               {child.name}'S COMPETENCIES SPECTRUM
             </h4>
             
             {/* Spectrum Chart */}
             <div className="w-full flex-1 flex flex-col overflow-x-auto overflow-y-hidden [&::-webkit-scrollbar]:h-[4px] [&::-webkit-scrollbar-thumb]:bg-gray-400 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-track]:bg-transparent pb-2" style={{ scrollbarWidth: 'thin' }}>
               <div className="relative min-w-[700px] flex-1 min-h-0 w-full border-[2px] border-[#4D1435] flex flex-col font-sans text-xs mb-4 print:min-w-0">
              
              {/* Headers */}
              <div className="flex border-b-[2px] border-[#4D1435] font-extrabold text-[#ffffff] text-[8px] uppercase text-center bg-[#4d4d4d]">
                 <div className="w-[100px] border-r-[2px] border-[#4D1435] flex items-center justify-center py-2">BRAIN STAGE</div>
                   <div className="w-[80px] border-r-[2px] border-[#4D1435] flex items-center justify-center py-2">TIME FRAME</div>
                 {inputDomainCodes.map(c => (
                   <div key={c} className="flex-1 border-r-[2px] border-[#4D1435] py-2">{DOMAIN_BY_CODE[c].name}</div>
                 ))}
                 
                 {outputDomainCodes.map((c, i) => (
                   <div key={c} className={`flex-1 py-2 ${i !== outputDomainCodes.length - 1 ? 'border-r-[2px] border-[#4D1435]' : ''}`}>{DOMAIN_BY_CODE[c].name}</div>
                 ))}
              </div>

              {/* Rows */}
              <div className="flex-1 flex flex-col relative">
                {/* Red dotted line for age */}
              <div 
                className="absolute left-0 w-full border-t-2 border-red-500 border-dashed z-10 flex items-center"
                style={{ top: `${getAgeTopPercent(age.assessedExact)}%` }}
              >
                <span className="absolute left-0 -translate-y-full text-red-600 font-bold flex-wrap sm:flex-nowrap text-[10px] bg-white px-1 leading-none">
                  {formatExactAge(age.assessedExact)}
                </span>
              </div>
                {reversedStages.map((stage, idx) => {
                  const isLastRow = idx === reversedStages.length - 1;
                  return (
                    <div key={stage.id} className={`flex-1 flex ${!isLastRow ? 'border-b border-gray-400' : ''}`}>
                      {/* Brain Stage column */}
                        <div className="w-[100px] border-r-[2px] border-[#4D1435] flex flex-col items-center justify-center text-[9px] font-extrabold text-center px-1" style={{ backgroundColor: STAGE_COLORS[stage.id], color: (stage.id === 's3' || stage.id === 's2' || stage.id === 's4') ? '#000' : '#fff' }}>
                           <span className="text-[11px] mb-0.5">{stage.roman}</span>
                           <span>{stage.name}</span>
                        </div>
                        {/* Time Frame column */}
                        <div className="w-[80px] border-r-[2px] border-[#4D1435] flex flex-col items-start justify-center text-[8px] font-medium px-2 leading-tight" style={{ backgroundColor: STAGE_COLORS[stage.id], color: (stage.id === 's3' || stage.id === 's2' || stage.id === 's4') ? '#000' : '#fff' }}>
                           <div className="w-full flex justify-between"><i className="font-serif">Superior</i><span>{stage.superiorMonths} Mon.</span></div>
                           <div className="w-full flex justify-between"><i className="font-serif">Average</i><span>{stage.averageMonths} Mon.</span></div>
                           <div className="w-full flex justify-between"><i className="font-serif">Slow</i><span>{stage.slowMonths} Mon.</span></div>
                        </div>
                      
                      {/* Input Domains */}
                      {inputDomainCodes.map(c => {
                        const score = result.domainScores.find(d => d.domain === c)!;
                        return (
                          <div key={c} className="flex-1 border-r border-gray-300 relative">
                             {renderCellFill(stage, score)}
                          </div>
                        )
                      })}
                        {/* Output Domains */}

                      {outputDomainCodes.map((c, i) => {
                        const score = result.domainScores.find(d => d.domain === c)!;
                        return (
                          <div key={c} className={`flex-1 relative ${i !== outputDomainCodes.length - 1 ? 'border-r border-gray-300' : ''}`}>
                             {renderCellFill(stage, score)}
                          </div>
                        )
                      })}
                    </div>
                  )
                })}
              </div>

              {/* Score row: one score per competence, aligned to its column.
                  The overall score top-right is the average of these six. */}
              <div className="flex border-t-[2px] border-[#4D1435] text-center">
                 <div className="w-[180px] border-r-[2px] border-[#4D1435] flex items-center justify-center py-1.5 bg-[#4d4d4d] text-white text-[8px] font-extrabold uppercase">
                   Score
                 </div>
                 {[...inputDomainCodes, ...outputDomainCodes].map((c, i, all) => {
                   const score = result.domainScores.find(d => d.domain === c)!;
                   const shown = scoreDisplay(score.percent * 100);
                   return (
                     <div key={c} className={`flex-1 flex flex-col items-center justify-center py-1.5 ${i !== all.length - 1 ? 'border-r border-gray-300' : ''}`}>
                       <span className="text-[11px] font-black text-[#4D1435] leading-none">{shown.excellent ? shown.grade : shown.percent}</span>
                       {!shown.excellent && <span className="text-[8px] font-bold text-[#1D1D1B] mt-0.5 leading-none">{shown.grade}</span>}
                     </div>
                   )
                 })}
              </div>
           </div>
           </div>
        </div>


          {(() => {
            const guide = getReportGuide(brand, child.name);
            return (
              <div className="mt-4">
                <h2 className="border-b-[3px] border-[#4D1435] pb-1.5 mb-2.5 text-[1rem] sm:text-xl print:text-xl font-extrabold uppercase text-[#4D1435] tracking-wide">
                  {guide.title}
                </h2>
                <ol className="list-decimal pl-5 space-y-1.5 text-[11px] sm:text-[11.5px] print:text-[11.5px] leading-snug text-[#1D1D1B] font-medium marker:font-bold marker:text-[#4D1435]">
                  {guide.points.map((p, i) => (
                    <li key={i} className="pl-1">
                      {p}
                      {i === 2 && guide.legend.length > 0 && (
                        <div className="mt-1.5 grid grid-flow-col auto-cols-max w-fit border-[1.5px] border-[#4D1435] text-[10.5px] font-bold text-[#4D1435]">
                          {guide.legend.map((l) => (
                            <div key={l.grade} className="flex gap-2 border-b border-r border-gray-300 px-2.5 py-0.5 whitespace-pre">
                              <span>{l.grade}</span>
                              <span className="font-semibold">{l.range}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            );
          })()}
      </A4Page>

        {/* Pages 4-6: Breakdowns */}
        {(() => {
           // We will split the 6 domains into 2 per page to fit A4 nicely without squishing.
           const orderedScores = [...result.domainScores].sort((a, b) => DOMAIN_BY_CODE[a.domain].order - DOMAIN_BY_CODE[b.domain].order);
           const pages = [];
           for (let i = 0; i < orderedScores.length; i += 2) {
             pages.push(orderedScores.slice(i, i + 2));
           }

           return pages.map((pair, pIdx) => (
             <A4Page key={pIdx} pageNumber={3 + pIdx}>
               <div className="flex-1 flex flex-col justify-between gap-3">
                 {pair.map((score) => {
                   const domain = DOMAIN_BY_CODE[score.domain];
                   const romanDomain = ["I", "II", "III", "IV", "V", "VI"][domain.order - 1];

                   return (
                     <div key={score.domain} className="flex flex-col border-b border-gray-200 pb-3 last:border-0 last:pb-0 break-inside-avoid">
                        <div className="flex flex-row justify-between items-center mb-2.5 border-b border-[#4D1435] pb-1.5 gap-2">
                             <h2 className="text-[12px] sm:text-[14px] font-bold uppercase text-[#4D1435] tracking-tight flex items-center min-w-0 flex-1">
                               <span className="mr-2 border-2 border-[#4D1435] rounded-full w-4 h-4 sm:w-5 sm:h-5 inline-flex items-center justify-center text-[8px] sm:text-[9.5px] shrink-0 font-bold">{romanDomain}</span>
                               <span className="truncate">{domain.name}</span>
                             </h2>
                              <div className="flex flex-col items-center justify-center min-w-[55px] sm:min-w-[70px] px-2.5 py-1 rounded-lg border-[2px] sm:border-[3px] border-[#4D1435] bg-[#4D1435] text-white shadow-md shrink-0">
                              {(() => {
                                const shown = scoreDisplay(score.percent * 100);
                                return (
                                  <>
                                    <span className={`${shown.excellent ? "text-[11px] sm:text-[13px]" : "text-[15px] sm:text-[18px]"} font-black tracking-tight leading-none`}>{shown.grade.replace(/-/g, '\u2212')}</span>
                                    {!shown.excellent && <span className="text-[8px] sm:text-[10px] font-bold mt-0.5 opacity-80">{shown.percent}</span>}
                                  </>
                                );
                              })()}
                            </div>
                          </div>

                        {/* items-stretch: the narrative column is as tall as the chart, so the video cards can sit on the section's bottom edge */}
                        <div className="flex flex-col sm:flex-row print:flex-row gap-5 sm:items-stretch print:items-stretch">
                           {/* Mini Chart — h-fit self-start ensures border hugs rows tightly with no extra white space */}
                           <div className="w-[290px] shrink-0 border-[2px] border-[#4D1435] flex flex-col font-sans text-[9px] relative">
                              <div className="flex border-b-[2px] border-[#4D1435] text-center font-extrabold text-white py-1 bg-[#4d4d4d] uppercase text-[7.5px] tracking-wide">
                                  <div className="w-[84px] border-r-[2px] border-[#4D1435] flex items-center justify-center shrink-0">BRAIN STAGE</div>
                                  <div className="w-[76px] border-r-[2px] border-[#4D1435] flex items-center justify-center shrink-0">TIME FRAME</div>
                                  <div className="flex-1 flex items-center justify-center">{domain.short} COMPETENCE</div>
                              </div>
                              <div className="flex flex-col relative flex-1">
                                {/* Age Line */}
                                <div 
                                  className="absolute left-0 w-full border-t border-red-500 border-dashed z-10 flex items-center"
                                  style={{ top: `${getAgeTopPercent(age.assessedExact)}%` }}
                                >
                                  <span className="absolute left-0 -translate-y-full text-red-600 font-bold flex-wrap sm:flex-nowrap text-[8px] bg-white px-1 leading-none">
                                    {formatExactAge(age.assessedExact)}
                                  </span>
                                </div>
                                {reversedStages.map((stage, sIdx) => {
                                  const isLast = sIdx === reversedStages.length - 1;
                                  return (
                                    <div key={stage.id} className={`flex flex-1 min-h-[35px] ${!isLast ? 'border-b border-gray-400' : ''}`}>
                                       <div className="w-[84px] border-r border-[#4D1435] flex flex-col items-center justify-center font-bold text-[7px] text-center px-1 leading-tight shrink-0" style={{ backgroundColor: STAGE_COLORS[stage.id], color: (stage.id === 's3' || stage.id === 's2' || stage.id === 's4') ? '#000' : '#fff' }}>
                                           <span className="text-[9px] mb-0.5 font-extrabold">{stage.roman}</span>
                                           <span className="truncate max-w-full font-bold">{stage.name}</span>
                                       </div>
                                       <div className="w-[76px] border-r border-[#4D1435] flex flex-col items-start justify-center font-medium text-[6.5px] px-1.5 leading-[1.15] shrink-0" style={{ backgroundColor: STAGE_COLORS[stage.id], color: (stage.id === 's3' || stage.id === 's2' || stage.id === 's4') ? '#000' : '#fff' }}>
                                          <div className="w-full flex justify-between"><i>Superior</i><span>{stage.superiorMonths} Mon.</span></div>
                                          <div className="w-full flex justify-between"><i>Average</i><span>{stage.averageMonths} Mon.</span></div>
                                          <div className="w-full flex justify-between"><i>Slow</i><span>{stage.slowMonths} Mon.</span></div>
                                       </div>
                                       <div className="flex-1 relative border-r border-[#4D1435]">
                                         {renderCellFill(stage, score)}
                                       </div>
                                    </div>
                                  )
                                })}
                              </div>
                           </div>

                           {/* Narrative */}
                           <div className="flex-1 flex flex-col min-w-0">
                              <div>
                                <h3 className="text-[13px] sm:text-[14px] font-bold text-[#4D1435] mb-1.5 uppercase tracking-wide">Summary:</h3>
                                <div className="text-[11.5px] sm:text-[12px] leading-relaxed text-gray-800 border-b border-gray-300 pb-2.5">
                                  {domainNote(score, child)}
                                </div>
                              </div>
                              {medicalConsultationNote(score, child) && (
                                <p className="mt-2.5 text-[11.5px] sm:text-[12px] font-bold leading-snug text-red-700">
                                  {medicalConsultationNote(score, child)}
                                </p>
                              )}
                              {milestoneOrderNote(score, age.assessedExact) && (
                                <p className="mt-2.5 text-[11.5px] sm:text-[12px] font-semibold leading-snug text-[#4D1435]">
                                  {milestoneOrderNote(score, age.assessedExact)}
                                </p>
                              )}
                              {/* Milestone QR video cards */}
                              <MilestoneVideoRow
                                milestones={videoMilestones(score, age.assessedExact)}
                                domain={score.domain}
                              />
                           </div>
                        </div>
                     </div>
                   );
                 })}
               </div>
             </A4Page>
           ));
        })()}

        {/* Page 6: Overall result, course and disclaimer */}
        <A4Page isLastPage pageNumber={REPORT_PAGE_COUNT}>
           <div className="border-b-[3px] border-[#4D1435] pb-4 mb-8 flex flex-row justify-between items-center gap-4">
             <h2 className="text-[1.15rem] sm:text-2xl font-extrabold uppercase text-[#4D1435] tracking-wide">OVERALL RESULT:</h2>
               <div className="flex flex-col items-center justify-center min-w-[80px] sm:min-w-[140px] px-4 sm:px-8 py-2 sm:py-4 rounded-xl sm:rounded-2xl border-[3px] sm:border-[5px] border-[#4D1435] bg-[#4D1435] text-white shadow-xl shrink-0">
               <span className={`${overallShown.excellent ? "text-2xl sm:text-4xl" : "text-3xl sm:text-5xl"} font-black tracking-tight leading-none`}>{overallShown.grade}</span>
               {!overallShown.excellent && <span className="text-xs sm:text-lg font-bold mt-1 sm:mt-1.5 opacity-80">{overallShown.percent}</span>}
             </div>
           </div>

           <div className="space-y-5">
             <div>
               <p className="text-[16px] leading-relaxed text-gray-800 font-medium">{overallSummary(result, child, brand)}</p>
             </div>

             <div>
               <h3 className="text-lg font-bold uppercase text-[#4D1435] tracking-wider mb-3">Recommendation:</h3>
               {lagging && (
                 <p className="text-[16px] leading-relaxed text-gray-800 font-medium mb-3">{lagging}</p>
               )}
               {brand ? (
                 <SchoolRecommendation childName={child.name} brand={brand} afterLagging={!!lagging} />
               ) : (
                 <>
                   <p className="text-[16px] leading-relaxed text-gray-800 font-medium">
                      {lagging && "Thereafter, "}<span className="font-bold underline px-1">{child.name}</span> needs to join <span className="font-bold">Phase {startStage.roman} Course 1</span> of the KGKP for further enhancement of his/her Competencies to raise the IQ. Please use the link below to explore the Course to help you make a decision to continue further.
                   </p>

                   <div className="mt-6">
                        <CourseRow stageId={startStage.id} childName={child.name} />
                      </div>
                 </>
               )}
             </div>
           </div>

           {/* Disclaimer sits under the recommended course */}
           <div className="mt-auto pt-6">
             <h4 className="text-sm font-bold uppercase text-[#4D1435] tracking-wider mb-1.5">Disclaimer:</h4>
             <p className="text-[10.5px] leading-snug text-gray-600 text-justify whitespace-pre-wrap">
               {disclaimerFor(brand)}
             </p>
             <p className="mt-2 text-[10.5px] text-gray-500 font-medium">
                {milestoneSourceFor(brand)}
             </p>
           </div>
        </A4Page>

        </div>

        {/* Floating actions: Share & Download PDF */}
        <div className={`no-print fixed bottom-5 right-4 sm:bottom-8 sm:right-8 z-50 flex flex-col items-end gap-2.5 sm:gap-3 pointer-events-none ${viewMode === "a4" ? "" : "hidden"}`}>
          {/* Share Button: Icon-only on mobile; expands on hover on large screens */}
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share Report"
            className="pointer-events-auto group flex items-center justify-center rounded-full bg-white text-gray-800 shadow-xl border border-gray-200 transition-all duration-300 hover:shadow-2xl hover:bg-gray-50 h-12 w-12 sm:h-12 sm:w-auto sm:px-4"
          >
            {copied ? (
              <span className="flex items-center gap-2 text-emerald-600 font-bold text-sm">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><polyline points="20 6 9 17 4 12"/></svg>
                <span className="hidden sm:inline">Copied!</span>
              </span>
            ) : (
              <span className="flex items-center gap-2 text-gray-800 font-bold text-sm">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                <span className="hidden sm:group-hover:inline max-w-0 sm:group-hover:max-w-xs transition-all duration-300 overflow-hidden whitespace-nowrap">Share Report</span>
              </span>
            )}
          </button>

          {/* Download PDF Button: Icon-only on mobile; expands on hover on large screens */}
          <button
            type="button"
            onClick={() => window.print()}
            aria-label="Download PDF"
            className="pointer-events-auto group flex items-center justify-center rounded-full bg-[#4D1435] text-white shadow-xl transition-all duration-300 hover:bg-[#3a0f28] hover:shadow-2xl h-12 w-12 sm:h-12 sm:w-auto sm:px-4"
          >
            <span className="flex items-center gap-2 font-bold text-sm">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              <span className="hidden sm:group-hover:inline max-w-0 sm:group-hover:max-w-xs transition-all duration-300 overflow-hidden whitespace-nowrap">Download PDF</span>
            </span>
          </button>
        </div>

      </main>
    </BrandOverride>
    </FrozenReportProvider>
  );
}

/**
 * Last page, school reports: replaces the KGKP course paragraph and course
 * card with the school's admissions invitation and a QR to its intro talk
 * (omitted when the school hasn't set one).
 */
function SchoolRecommendation({
  childName,
  brand,
  afterLagging,
}: {
  childName: string;
  brand: NonNullable<StoredAssessment["brand"]>;
  afterLagging: boolean;
}) {
  const text = schoolRecommendation(childName, brand);
  return (
    <div className="flex items-start gap-5">
      <p className="flex-1 text-[16px] leading-relaxed text-gray-800 font-medium">
        {afterLagging ? `Thereafter, ${text.charAt(0).toLowerCase()}${text.slice(1)}` : text}
      </p>
      {brand.introTalkUrl && (
        <div className="flex w-[110px] shrink-0 flex-col items-center">
          <img
            src={qrImageUrl(brand.introTalkUrl)}
            alt={`Scan to listen to the introductory talk about ${brand.displayName}`}
            className="h-[96px] w-[96px] border border-gray-200 bg-white p-1"
            crossOrigin="anonymous"
          />
          <span className="mt-1 text-center text-[8px] font-bold uppercase leading-tight tracking-widest text-gray-700">
            Scan for the intro talk
          </span>
        </div>
      )}
    </div>
  );
}
