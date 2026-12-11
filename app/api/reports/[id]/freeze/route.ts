import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { freezeReport } from "@/lib/report-snapshot-server";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Freeze a completed report (migration 0041). Idempotent: an already-frozen
 * report is returned untouched. Anyone who can read the assessment may ask —
 * the owner, their school, an admin — but the snapshot itself is always built
 * here from the database, never from anything the caller sends.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => cookieStore.getAll(), setAll: () => {} } },
  );
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Row-level security decides who may see this assessment.
  const { data: visible } = await supabase.from("assessments").select("id").eq("id", id).maybeSingle();
  if (!visible) return NextResponse.json({ error: "Not found" }, { status: 404 });

  try {
    const outcome = await freezeReport(getSupabaseServiceRoleClient(), id);
    if (!outcome.ok) {
      return NextResponse.json({ error: outcome.reason }, { status: outcome.reason === "not-found" ? 404 : 409 });
    }
    return NextResponse.json({ frozen: true, alreadyFrozen: outcome.alreadyFrozen });
  } catch (err: any) {
    console.error("[freeze] failed:", err);
    return NextResponse.json({ error: err.message || "Could not freeze the report" }, { status: 500 });
  }
}
