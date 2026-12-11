/**
 * A frozen report (migration 0041).
 *
 * Until now a report was re-scored and re-worded from live data on every
 * view, so changing the scoring rules, the CMS text, the video cards or the
 * child's profile silently rewrote reports that had already been given to
 * families. Completing an assessment now freezes everything the report is
 * drawn from into `assessments.report_snapshot`, and a frozen report renders
 * from that and nothing else. The database makes the column write-once
 * (supabase/migrations/0041_report_freeze.sql).
 *
 * This file is pure — no network, no browser, no Supabase — so the server
 * builds snapshots with it (lib/report-snapshot-server.ts) and the report page
 * reads them with it.
 */
import type { BrandSnapshot } from "@/lib/branding";
import { seedItemBank } from "@/lib/item-bank";
import type { ReportContact } from "@/lib/report-contact";
import { scoreAssessment } from "@/lib/scoring";
import type {
  AssessmentResult,
  Child,
  DomainCode,
  Item,
  ResponseValue,
} from "@/lib/types";
import type { CourseRecommendation, MilestoneVideo } from "@/lib/types/recommendations";

/** Bump when the shape changes; readers refuse versions they do not know. */
export const REPORT_SNAPSHOT_VERSION = 1;

/** The assessment as it was reported — copied, so editing the child later changes nothing. */
export interface FrozenRecord {
  id: string;
  child: Child;
  contact?: ReportContact;
  assessedOn: string;
  stagesByDomain: Record<DomainCode, string[]>;
  responses: Record<string, ResponseValue>;
  details: Record<string, string>;
  bankVersion: string;
  completedAt?: string;
  brand: BrandSnapshot | null;
}

export interface ReportSnapshot {
  version: number;
  /** ISO time the snapshot was built. */
  frozenAt: string;
  record: FrozenRecord;
  /** The scored result, exactly as it was when the report was given. */
  result: AssessmentResult;
  /** Every CMS block at that moment: the wording the report was drawn from. */
  cms: Record<string, string>;
  /** Every milestone-video card at that moment (active ones are picked at read time). */
  videos: MilestoneVideo[];
  /** Every course card at that moment. */
  courses: CourseRecommendation[];
}

export interface SnapshotSources {
  record: FrozenRecord;
  /** The question bank to score with — fetched by the server, not the live cache. */
  items: Item[];
  cms: Record<string, string>;
  videos: MilestoneVideo[];
  courses: CourseRecommendation[];
  now: Date;
}

/** Score the record against the given bank and gather everything it is drawn from. */
export function assembleSnapshot(src: SnapshotSources): ReportSnapshot {
  seedItemBank(src.items);
  const { record } = src;
  const result = scoreAssessment({
    child: record.child,
    assessedOn: record.assessedOn,
    responses: record.responses,
    details: record.details,
    stagesByDomain: record.stagesByDomain,
  });
  return {
    version: REPORT_SNAPSHOT_VERSION,
    frozenAt: src.now.toISOString(),
    record,
    result,
    cms: { ...src.cms },
    videos: src.videos.map((v) => ({ ...v })),
    courses: src.courses.map((c) => ({ ...c })),
  };
}

/**
 * Read a snapshot back from the database. Anything that is not a snapshot of
 * a version this code understands comes back null, so the caller can say so
 * instead of drawing half a report.
 */
export function parseSnapshot(raw: unknown): ReportSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Partial<ReportSnapshot>;
  if (s.version !== REPORT_SNAPSHOT_VERSION) return null;
  if (!s.record || !s.result || !s.cms) return null;
  return {
    version: s.version,
    frozenAt: s.frozenAt ?? "",
    record: s.record,
    result: s.result,
    cms: s.cms,
    videos: s.videos ?? [],
    courses: s.courses ?? [],
  };
}

/** Same rule as the live query: active cards for the cell, lowest sort_order first. */
export function frozenVideosFor(snap: ReportSnapshot, stageId: string, domain: string): MilestoneVideo[] {
  return snap.videos
    .filter((v) => v.stage_id === stageId && v.domain === domain && v.is_active)
    .sort((a, b) => a.sort_order - b.sort_order);
}

/** Same rule as the live query: active cards for the stage, lowest sort_order first. */
export function frozenCoursesFor(snap: ReportSnapshot, stageId: string): CourseRecommendation[] {
  return snap.courses
    .filter((c) => c.stage_id === stageId && c.is_active)
    .sort((a, b) => a.sort_order - b.sort_order);
}
