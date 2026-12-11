import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  LOGO_BUCKET,
  brandFromRow,
  checkLogoFile,
  logoObjectPath,
  validateBrandPatch,
  type Brand,
  type BrandPatch,
} from "@/lib/branding";
import { BRAND_COLUMNS, fetchBrandBySlug } from "./school-brand-public";
import type { Database, MembershipStatus, ParentPayment, SchoolStatus } from "@/lib/supabase/database.types";
import type { SchoolReport } from "@/lib/school-members";

/**
 * Brands and school memberships (franchise white-label, 0037). Thin Supabase
 * calls; every rule lives in lib/branding.ts or in the database (RLS,
 * guards, decide_membership()).
 */

/** The public brand behind a school link, or null (unknown or suspended). */
export async function getBrandBySlug(slug: string): Promise<Brand | null> {
  return fetchBrandBySlug(getSupabaseBrowserClient(), slug);
}

async function brandForSchool(schoolId: string): Promise<Brand | null> {
  const supabase = getSupabaseBrowserClient();
  const { data } = await supabase
    .from("school_brands")
    .select(`${BRAND_COLUMNS}, is_active`)
    .eq("school_id", schoolId)
    .maybeSingle();
  return data && data.is_active ? brandFromRow(data) : null;
}

/**
 * The brand the signed-in account lives under: a school's own, a member
 * parent's school, or null for a KDSP parent (and for suspended schools).
 */
export async function getMyBrand(userId: string, accountType: "parent" | "school"): Promise<Brand | null> {
  if (accountType === "school") return brandForSchool(userId);

  const supabase = getSupabaseBrowserClient();
  const { data: membership } = await supabase
    .from("school_memberships")
    .select("school_id, status")
    .eq("profile_id", userId)
    .maybeSingle();
  if (!membership || membership.status === "removed") return null;
  return brandForSchool(membership.school_id);
}

/** A school editing its own brand (slug excluded — admin only). */
export async function updateMyBrand(schoolId: string, patch: Omit<BrandPatch, "slug">): Promise<void> {
  const checked = validateBrandPatch(patch);
  if (!checked.ok) throw new Error(checked.error);
  await writeBrand(schoolId, checked.value);
}

async function writeBrand(schoolId: string, patch: BrandPatch): Promise<void> {
  const row: Database["public"]["Tables"]["school_brands"]["Update"] = {};
  if (patch.slug !== undefined) row.slug = patch.slug;
  if (patch.displayName !== undefined) row.display_name = patch.displayName;
  if (patch.coordinatorName !== undefined) row.coordinator_name = patch.coordinatorName;
  if (patch.coordinatorPhone !== undefined) row.coordinator_phone = patch.coordinatorPhone;
  if (patch.introTalkUrl !== undefined) row.intro_talk_url = patch.introTalkUrl;
  if (Object.keys(row).length === 0) return;

  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase.from("school_brands").update(row).eq("school_id", schoolId);
  if (error) {
    if (error.code === "23505") throw new Error("That link is already used by another school.");
    throw new Error(`Failed to save branding: ${error.message}`);
  }
}

/**
 * Uploads a new logo under the school's folder and points the brand at it.
 * Each upload is a new object, so reports that captured the old logo keep it.
 */
export async function uploadLogo(schoolId: string, file: File): Promise<string> {
  const checked = checkLogoFile(file);
  if (!checked.ok) throw new Error(checked.error);

  const supabase = getSupabaseBrowserClient();
  const path = logoObjectPath(schoolId, checked.ext);
  const { error: uploadError } = await supabase.storage
    .from(LOGO_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false, cacheControl: "31536000" });
  if (uploadError) throw new Error(`Logo upload failed: ${uploadError.message}`);

  const { error } = await supabase.from("school_brands").update({ logo_path: path }).eq("school_id", schoolId);
  if (error) throw new Error(`Logo uploaded but not saved: ${error.message}`);
  return path;
}

export interface SchoolMember {
  profileId: string;
  fullName: string;
  email: string;
  phone: string;
  status: MembershipStatus;
  joinedAt: string;
  childrenCount: number;
  completedAssessments: number;
}

/** The signed-in school's parents (my_school_members(), scoped to auth.uid()). */
export async function listMySchoolMembers(): Promise<SchoolMember[]> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.rpc("my_school_members");
  if (error) throw new Error(`Failed to load parents: ${error.message}`);
  return (data ?? []).map((m: any) => ({
    profileId: m.profile_id,
    fullName: m.full_name,
    email: m.email,
    phone: m.phone,
    status: m.status,
    joinedAt: m.joined_at,
    childrenCount: Number(m.children_count),
    completedAssessments: Number(m.completed_assessments),
  }));
}

/**
 * Reports of the school's parents. RLS (0040) limits this to assessments
 * stamped with this school, so no filter is needed here beyond "finished".
 */
export async function listMySchoolReports(): Promise<SchoolReport[]> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("assessments")
    .select("id, assessed_on, completed_at, children(id, name, profile_id)")
    .not("completed_at", "is", null)
    .order("completed_at", { ascending: false });
  if (error) throw new Error(`Failed to load reports: ${error.message}`);
  return (data ?? []).flatMap((a: any) => {
    const child = Array.isArray(a.children) ? a.children[0] : a.children;
    if (!child) return [];
    return [{
      assessmentId: a.id,
      childId: child.id,
      childName: child.name,
      parentId: child.profile_id,
      assessedOn: a.assessed_on,
      completedAt: a.completed_at,
    }];
  });
}

/** Approve or remove one of the school's parents (also used by admins). */
export async function decideMember(profileId: string, status: "approved" | "removed"): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase.rpc("decide_membership", { p_profile_id: profileId, p_status: status });
  if (error) throw new Error(`Failed to update parent: ${error.message}`);
}

// ─── admin ──────────────────────────────────────────────────────────────────

/** Admin edit of any school's brand, slug included. */
export async function adminUpdateBrand(schoolId: string, patch: BrandPatch): Promise<void> {
  const checked = validateBrandPatch(patch);
  if (!checked.ok) throw new Error(checked.error);
  await writeBrand(schoolId, checked.value);
}

export async function adminGetBrand(schoolId: string): Promise<(Brand & { isActive: boolean }) | null> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("school_brands")
    .select(`${BRAND_COLUMNS}, is_active`)
    .eq("school_id", schoolId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load branding: ${error.message}`);
  return data ? { ...brandFromRow(data), isActive: data.is_active } : null;
}

export async function setSchoolStatus(schoolId: string, status: SchoolStatus): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  // .select() so an update RLS silently filters out (0 rows) is an error, not a no-op.
  const { data, error } = await supabase.from("schools").update({ status }).eq("id", schoolId).select("id");
  if (error) throw new Error(`Failed to update school status: ${error.message}`);
  if (!data?.length) throw new Error("Failed to update school status: not permitted or school not found.");
}

export async function setParentPayment(schoolId: string, parentPayment: ParentPayment): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("schools")
    .update({ parent_payment: parentPayment })
    .eq("id", schoolId)
    .select("id");
  if (error) throw new Error(`Failed to update payment mode: ${error.message}`);
  if (!data?.length) throw new Error("Failed to update payment mode: not permitted or school not found.");
}
