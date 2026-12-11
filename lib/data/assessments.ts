import { snapshotFromRow, type BrandSnapshot } from "@/lib/branding";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { BANK_VERSION } from "@/content/items";
import { parseSnapshot, type ReportSnapshot } from "@/lib/report-snapshot";
import { resolveReportContact, type ReportContact } from "@/lib/report-contact";
import type { Assessment, Child, DomainCode, ResponseValue } from "@/lib/types";

export interface StoredAssessment extends Assessment {
  stagesByDomain: Record<DomainCode, string[]>;
  id: string;
  shareToken?: string;
  /** Immutable PDF URL stored in Cloudflare R2. NULL means use dynamic render. */
  reportPdfUrl?: string | null;
  /** School brand captured at creation (0037); null = KDSP report. */
  brand?: BrandSnapshot | null;
  /** Mobile and email for page 1: the parent's, or the guardian's for a school-owned child. */
  contact?: ReportContact;
  /** The frozen report (0041). When present the report renders from this and nothing live. */
  frozen?: ReportSnapshot;
}


export async function createAssessment(
  child: Child & { id: string },
  assessedOn: string,
  stagesByDomain: Record<DomainCode, string[]>
): Promise<StoredAssessment> {
  const supabase = getSupabaseBrowserClient();
  const startStage = Object.values(stagesByDomain)[0]?.[0] || ""; // Assuming all start at the same calculated stage
  
  const { data, error } = await supabase
    .from("assessments")
    .insert({
      child_id: child.id,
      assessed_on: assessedOn,
      start_stage: startStage,
      stages_by_domain: stagesByDomain,
      bank_version: BANK_VERSION,
      details: {}
    })
    .select()
    .single();

  if (error) {
    const err = new Error(error.message || "Failed to create assessment");
    (err as any).code = error.code;
    (err as any).details = error.details;
    throw err;
  }
  
  return {
    id: data.id,
    child,
    assessedOn: data.assessed_on,
    stagesByDomain: data.stages_by_domain,
    responses: {},
    details: data.details,
    bankVersion: data.bank_version,
    shareToken: (data as any).share_token,
    brand: snapshotFromRow((data as any).brand),
    completedAt: data.completed_at ?? undefined
  };
}

export async function getAssessment(id: string): Promise<StoredAssessment | null> {
  const supabase = getSupabaseBrowserClient();
  
  const { data: a, error: aError } = await supabase
    .from("assessments")
    .select("*, children(*)")
    .eq("id", id)
    .maybeSingle();

  if (aError || !a) return null;

  const { data: rData, error: rError } = await supabase
    .from("responses")
    .select("*")
    .eq("assessment_id", id);
    
  if (rError) throw rError;

  const responses: Record<string, ResponseValue> = {};
  for (const r of rData) {
    responses[r.item_id] = r.value as ResponseValue;
  }

  const child = Array.isArray(a.children) ? a.children[0] : a.children;

  // The owner's mobile/email live on their profile, which a school or admin
  // can't read directly — report_contact (0040) hands over just these two.
  const { data: contactRows } = await supabase.rpc("report_contact", { p_assessment_id: id });
  const owner = contactRows?.[0];
  const contact = resolveReportContact(
    owner ? { accountType: owner.account_type, phone: owner.phone, email: owner.email } : null,
    { parentPhone: child.parent_phone ?? undefined, parentEmail: child.parent_email ?? undefined },
  );

  return {
    id: a.id,
    child: {
      id: child.id,
      name: child.name,
      dob: child.dob,
      gender: child.gender as any,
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
    details: a.details,
    bankVersion: a.bank_version,
    shareToken: (a as any).share_token,
    brand: snapshotFromRow((a as any).brand),
    completedAt: a.completed_at ?? undefined,
    // report_pdf_url is added in migration 0027; cast until Supabase types are regenerated
    reportPdfUrl: (a as any).report_pdf_url ?? null,
    frozen: parseSnapshot((a as any).report_snapshot) ?? undefined,
  };
}

export async function saveResponse(id: string, itemId: string, value: ResponseValue): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase
    .from("responses")
    .upsert({
      assessment_id: id,
      item_id: itemId,
      value
    }, { onConflict: "assessment_id, item_id" });
    
  if (error) {
    const err = new Error(error.message || "Failed to save response");
    (err as any).code = error.code;
    (err as any).details = error.details;
    throw err;
  }
}

let detailQueue = Promise.resolve();

export async function saveDetail(id: string, itemId: string, value: string): Promise<void> {
  detailQueue = detailQueue.then(async () => {
    const supabase = getSupabaseBrowserClient();
    
    const { data, error: getErr } = await supabase
      .from("assessments")
      .select("details")
      .eq("id", id)
      .single();
      
    if (getErr) throw getErr;

    const newDetails = { ...(data.details || {}), [itemId]: value };

    const { error: updErr } = await supabase
      .from("assessments")
      .update({ details: newDetails })
      .eq("id", id);
      
    if (updErr) throw updErr;
  });
  return detailQueue;
}

let stageQueue = Promise.resolve();

export async function appendStage(id: string, domain: DomainCode, stage: string): Promise<void> {
  stageQueue = stageQueue.then(async () => {
    const supabase = getSupabaseBrowserClient();
    
    const { data, error: getErr } = await supabase
      .from("assessments")
      .select("stages_by_domain")
      .eq("id", id)
      .single();
      
    if (getErr) throw getErr;

    const existing = data.stages_by_domain[domain] ?? [];
    if (existing.includes(stage)) return;

    const newStages = { ...data.stages_by_domain, [domain]: [...existing, stage] };

    const { error: updErr } = await supabase
      .from("assessments")
      .update({ stages_by_domain: newStages })
      .eq("id", id);
      
    if (updErr) throw updErr;
  });
  return stageQueue;
}

export async function completeAssessment(id: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase
    .from("assessments")
    .update({
      status: "complete",
      completed_at: new Date().toISOString()
    })
    .eq("id", id);

  if (error) {
    const err = new Error(error.message || "Failed to complete assessment");
    (err as any).code = error.code;
    (err as any).details = error.details;
    throw err;
  }

  // Best-effort: the report existing is the actual outcome of this
  // function, and a failed or slow notification call must never turn into
  // a failed completion. See app/api/notifications/report-ready for why
  // this can't just be a second Supabase write from here.
  fetch("/api/notifications/report-ready", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ assessmentId: id }),
    // The page navigates to the report a second later; keepalive stops the
    // browser from cancelling this request when it does.
    keepalive: true,
  }).catch(() => {});
}

export async function deleteAssessment(id: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase
    .from("assessments")
    .delete()
    .eq("id", id);
    
  if (error) {
    const err = new Error(error.message || "Failed to delete assessment");
    (err as any).code = error.code;
    (err as any).details = error.details;
    throw err;
  }
}

export async function assessmentsForChild(childId: string): Promise<StoredAssessment[]> {
  const supabase = getSupabaseBrowserClient();
  const { data: aData, error: aError } = await supabase
    .from("assessments")
    .select("*, children(*)")
    .eq("child_id", childId)
    .order("created_at", { ascending: false });
    
  if (aError) throw aError;
  if (!aData || aData.length === 0) return [];
  
  const { data: rData, error: rError } = await supabase
    .from("responses")
    .select("*")
    .in("assessment_id", aData.map(a => a.id));
    
  if (rError) throw rError;
  
  const responsesByAssessment: Record<string, Record<string, ResponseValue>> = {};
  for (const r of rData) {
    if (!responsesByAssessment[r.assessment_id]) {
      responsesByAssessment[r.assessment_id] = {};
    }
    responsesByAssessment[r.assessment_id][r.item_id] = r.value as ResponseValue;
  }
  
  return aData.map(a => {
    const child = Array.isArray(a.children) ? a.children[0] : a.children;
    return {
      id: a.id,
      child: {
        id: child.id,
        name: child.name,
        dob: child.dob,
        gender: child.gender as any,
        gestationalWeeks: child.gestational_weeks ?? undefined,
        city: child.city ?? undefined,
        parentName: child.parent_name ?? undefined,
        parentPhone: child.parent_phone ?? undefined,
        parentEmail: child.parent_email ?? undefined,
        photoUrl: child.photo_url ?? undefined,
        reference: child.reference ?? undefined,
      },
      assessedOn: a.assessed_on,
      stagesByDomain: a.stages_by_domain,
      responses: responsesByAssessment[a.id] || {},
      details: a.details,
      bankVersion: a.bank_version,
      shareToken: (a as any).share_token,
      brand: snapshotFromRow((a as any).brand),
      reportPdfUrl: (a as any).report_pdf_url ?? null,
      completedAt: a.completed_at ?? undefined
    };
  });
}

export async function latestAssessmentForChild(childId: string): Promise<StoredAssessment | null> {
  const all = await assessmentsForChild(childId);
  return all.find((a) => a.completedAt) ?? all[0] ?? null;
}

export async function listAssessments(): Promise<StoredAssessment[]> {
  const supabase = getSupabaseBrowserClient();
  const { data: aData, error: aError } = await supabase
    .from("assessments")
    .select("*, children(*)")
    .order("created_at", { ascending: false });
    
  if (aError) throw new Error("listAssessments (assessments) failed: " + (aError.message || JSON.stringify(aError)));
  if (!aData || aData.length === 0) return [];
  
  const { data: rData, error: rError } = await supabase
    .from("responses")
    .select("*")
    .in("assessment_id", aData.map((a: any) => a.id));
    
  if (rError) throw new Error("listAssessments (responses) failed: " + (rError.message || JSON.stringify(rError)));
  
  const responsesByAssessment: Record<string, Record<string, ResponseValue>> = {};
  for (const r of rData) {
    if (!responsesByAssessment[r.assessment_id]) {
      responsesByAssessment[r.assessment_id] = {};
    }
    responsesByAssessment[r.assessment_id][r.item_id] = r.value as ResponseValue;
  }
  
  return aData.map((a: any) => {
    const child = Array.isArray(a.children) ? a.children[0] : a.children;
    return {
      id: a.id,
      child: {
        id: child.id,
        name: child.name,
        dob: child.dob,
        gender: child.gender as any,
        gestationalWeeks: child.gestational_weeks ?? undefined,
        city: child.city ?? undefined,
        parentName: child.parent_name ?? undefined,
        parentPhone: child.parent_phone ?? undefined,
        parentEmail: child.parent_email ?? undefined,
        photoUrl: child.photo_url ?? undefined,
        reference: child.reference ?? undefined,
      },
      assessedOn: a.assessed_on,
      stagesByDomain: a.stages_by_domain,
      responses: responsesByAssessment[a.id] || {},
      details: a.details,
      bankVersion: a.bank_version,
      shareToken: (a as any).share_token,
      brand: snapshotFromRow((a as any).brand),
      reportPdfUrl: (a as any).report_pdf_url ?? null,
      completedAt: a.completed_at ?? undefined
    };
  });
}
