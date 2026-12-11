/**
 * Server side of report freezing (migration 0041). Takes the service-role
 * client because only the server may write `report_snapshot` — the database
 * refuses it from anyone carrying a user identity.
 *
 * Never import this from a Client Component.
 */
import { snapshotFromRow } from "@/lib/branding";
import { itemsFromRows, type Row as ItemRow } from "@/lib/item-bank";
import { resolveReportContact } from "@/lib/report-contact";
import {
  assembleSnapshot,
  parseSnapshot,
  type FrozenRecord,
  type ReportSnapshot,
} from "@/lib/report-snapshot";
import type { ResponseValue } from "@/lib/types";

// The generated Database types do not cover every table this reads
// (cms_blocks, the new report columns), as elsewhere in the code base.
type Service = any;

/** The assessment, its child, answers and the page-1 contact — exactly as the report reads them. */
export async function loadFrozenRecord(service: Service, assessmentId: string): Promise<{
  record: FrozenRecord;
  status: string;
  snapshot: ReportSnapshot | null;
  pdfUrl: string | null;
} | null> {
  const { data: a } = await service
    .from("assessments")
    .select("*, children(*)")
    .eq("id", assessmentId)
    .maybeSingle();
  if (!a) return null;

  const { data: rows, error } = await service
    .from("responses")
    .select("item_id, value")
    .eq("assessment_id", assessmentId);
  if (error) throw new Error(`Could not read answers: ${error.message}`);
  const responses: Record<string, ResponseValue> = {};
  for (const r of rows ?? []) responses[r.item_id] = r.value as ResponseValue;

  const child = Array.isArray(a.children) ? a.children[0] : a.children;
  const { data: owner } = await service
    .from("profiles")
    .select("account_type, phone, email")
    .eq("id", child.profile_id)
    .maybeSingle();
  const contact = resolveReportContact(
    owner ? { accountType: owner.account_type, phone: owner.phone ?? "", email: owner.email ?? "" } : null,
    { parentPhone: child.parent_phone ?? undefined, parentEmail: child.parent_email ?? undefined },
  );

  return {
    status: a.status,
    snapshot: parseSnapshot(a.report_snapshot),
    pdfUrl: a.report_pdf_url ?? null,
    record: {
      id: a.id,
      child: {
        id: child.id,
        name: child.name,
        dob: child.dob,
        gender: child.gender,
        gestationalWeeks: child.gestational_weeks ?? undefined,
        city: child.city ?? undefined,
        parentName: child.parent_name ?? undefined,
        parentPhone: child.parent_phone ?? undefined,
        parentEmail: child.parent_email ?? undefined,
        photoUrl: child.photo_url ?? undefined,
        reference: child.reference ?? undefined,
      },
      contact,
      assessedOn: a.assessed_on,
      stagesByDomain: a.stages_by_domain,
      responses,
      details: a.details ?? {},
      bankVersion: a.bank_version,
      completedAt: a.completed_at ?? undefined,
      brand: snapshotFromRow(a.brand),
    },
  };
}

export type FreezeOutcome =
  | { ok: true; snapshot: ReportSnapshot; alreadyFrozen: boolean }
  | { ok: false; reason: "not-found" | "not-complete" };

/**
 * Freeze a completed assessment's report. Idempotent: a report that is
 * already frozen is returned as it is and is never rebuilt.
 */
export async function freezeReport(service: Service, assessmentId: string): Promise<FreezeOutcome> {
  const loaded = await loadFrozenRecord(service, assessmentId);
  if (!loaded) return { ok: false, reason: "not-found" };
  if (loaded.snapshot) return { ok: true, snapshot: loaded.snapshot, alreadyFrozen: true };
  if (loaded.status !== "complete") return { ok: false, reason: "not-complete" };

  const [bank, cms, videos, courses] = await Promise.all([
    service.from("item_overrides").select("*"),
    service.from("cms_blocks").select("id, content"),
    service.from("milestone_videos").select("*"),
    service.from("course_recommendations").select("*"),
  ]);
  for (const r of [bank, cms, videos, courses]) {
    if (r.error) throw new Error(`Could not gather report sources: ${r.error.message}`);
  }
  if (!bank.data?.length) throw new Error("The question bank is empty; refusing to freeze a report against it.");

  const cmsMap: Record<string, string> = {};
  for (const b of cms.data ?? []) cmsMap[b.id] = b.content;

  const snapshot = assembleSnapshot({
    record: loaded.record,
    items: itemsFromRows(bank.data as ItemRow[]),
    cms: cmsMap,
    videos: videos.data ?? [],
    courses: courses.data ?? [],
    now: new Date(),
  });

  // Write-once, twice over: this filter, and the trigger behind it.
  const { error } = await service
    .from("assessments")
    .update({ report_snapshot: snapshot })
    .eq("id", assessmentId)
    .is("report_snapshot", null);
  if (error) throw new Error(`Could not freeze the report: ${error.message}`);

  // Another request may have frozen it first; whatever is stored is the truth.
  const again = await loadFrozenRecord(service, assessmentId);
  return { ok: true, snapshot: again?.snapshot ?? snapshot, alreadyFrozen: false };
}
